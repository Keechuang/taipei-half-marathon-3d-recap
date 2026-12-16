import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import '../src/modules/video-exporter.js';

const { isWebCodecsSupported, MP4Muxer, exportOffline } = globalThis.VideoExporter;

// ---------------------------------------------------------------------------
// MP4 box parser helper for structural assertions
// ---------------------------------------------------------------------------

const CONTAINER_BOXES = new Set(['moov', 'trak', 'mdia', 'minf', 'dinf', 'stbl']);

function readFourCC(bytes, offset) {
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3]
  );
}

function parseBoxes(bytes, start = 0, end = bytes.byteLength) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const boxes = [];
  let offset = start;

  while (offset < end) {
    assert.ok(offset + 8 <= end, `Truncated box header at offset ${offset}`);
    let size = view.getUint32(offset, false);
    const type = readFourCC(bytes, offset + 4);
    let headerSize = 8;

    if (size === 1) {
      assert.ok(offset + 16 <= end, `Truncated extended box header at offset ${offset}`);
      const hi = view.getUint32(offset + 8, false);
      const lo = view.getUint32(offset + 12, false);
      size = hi * 0x100000000 + lo;
      headerSize = 16;
    } else if (size === 0) {
      size = end - offset;
    }

    assert.ok(size >= headerSize, `Invalid box size ${size} for ${type}`);
    assert.ok(offset + size <= end, `Box ${type} overflows parent bounds`);

    const box = {
      type,
      offset,
      size,
      headerSize,
      payloadStart: offset + headerSize,
      payloadEnd: offset + size,
      children: [],
    };

    if (CONTAINER_BOXES.has(type)) {
      box.children = parseBoxes(bytes, box.payloadStart, box.payloadEnd);
    } else if (type === 'stsd') {
      // FullBox (4) + entry_count (4) + sample entries
      box.children = parseBoxes(bytes, box.payloadStart + 8, box.payloadEnd);
    } else if (type === 'avc1') {
      // VisualSampleEntry fixed header is 78 bytes, followed by child boxes (e.g. avcC)
      box.children = parseBoxes(bytes, box.payloadStart + 78, box.payloadEnd);
    }

    boxes.push(box);
    offset += size;
  }

  assert.equal(offset, end, 'Boxes did not fill parent cleanly');
  return boxes;
}

function findBox(boxes, boxPath) {
  const parts = boxPath.split('/');
  let currentList = boxes;
  let found = null;
  for (const name of parts) {
    found = currentList.find((b) => b.type === name) || null;
    if (!found) return null;
    currentList = found.children;
  }
  return found;
}

function hasFfmpeg() {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

test('globalThis.VideoExporter exposes expected API', () => {
  assert.equal(typeof isWebCodecsSupported, 'function');
  assert.equal(typeof MP4Muxer, 'function');
  assert.equal(typeof exportOffline, 'function');
});

test('MP4Muxer writes valid ISO BMFF box hierarchy for AVCC chunks with variable durations', () => {
  const fakeAvcC = new Uint8Array([
    0x01, 0x42, 0xe0, 0x1e, 0xff, 0xe1,
    0x00, 0x04, 0x67, 0x42, 0xe0, 0x1e,
    0x01,
    0x00, 0x02, 0x68, 0xce,
  ]);

  // 3 synthetic AVCC samples (4-byte length prefix + payload)
  const sample0 = new Uint8Array([0, 0, 0, 4, 0x65, 0x88, 0x84, 0x01]);
  const sample1 = new Uint8Array([0, 0, 0, 3, 0x41, 0x9a, 0x02]);
  const sample2 = new Uint8Array([0, 0, 0, 5, 0x41, 0x9a, 0x03, 0x04, 0x05]);

  const muxer = new MP4Muxer({ width: 1280, height: 720, fps: 30, timescale: 90000 });
  muxer.addVideoChunk(
    { data: sample0, type: 'key', timestamp: 0, duration: 33333 },
    { decoderConfig: { description: fakeAvcC } }
  );
  muxer.addVideoChunk({ data: sample1, type: 'delta', timestamp: 33333, duration: 66667 });
  muxer.addVideoChunk({ data: sample2, type: 'delta', timestamp: 100000, duration: 33333 });

  const mp4 = muxer.finalize();
  const top = parseBoxes(mp4);
  assert.deepEqual(
    top.map((b) => b.type),
    ['ftyp', 'mdat', 'moov']
  );

  // Verify ftyp brands
  const ftyp = findBox(top, 'ftyp');
  assert.equal(readFourCC(mp4, ftyp.payloadStart), 'isom');
  const compatBrands = [];
  for (let o = ftyp.payloadStart + 8; o < ftyp.payloadEnd; o += 4) {
    compatBrands.push(readFourCC(mp4, o));
  }
  assert.ok(compatBrands.includes('avc1'));

  // Verify required nested boxes exist
  for (const boxPath of [
    'moov/mvhd',
    'moov/trak/tkhd',
    'moov/trak/mdia/mdhd',
    'moov/trak/mdia/hdlr',
    'moov/trak/mdia/minf/vmhd',
    'moov/trak/mdia/minf/dinf',
    'moov/trak/mdia/minf/stbl/stsd/avc1/avcC',
    'moov/trak/mdia/minf/stbl/stts',
    'moov/trak/mdia/minf/stbl/stss',
    'moov/trak/mdia/minf/stbl/stsc',
    'moov/trak/mdia/minf/stbl/stsz',
    'moov/trak/mdia/minf/stbl/stco',
  ]) {
    assert.ok(findBox(top, boxPath), `Expected box ${boxPath}`);
  }

  const view = new DataView(mp4.buffer, mp4.byteOffset, mp4.byteLength);

  // Verify avcC payload matches exactly
  const avcCBox = findBox(top, 'moov/trak/mdia/minf/stbl/stsd/avc1/avcC');
  assert.deepEqual(mp4.subarray(avcCBox.payloadStart, avcCBox.payloadEnd), fakeAvcC);

  // Verify stsz sample sizes
  const stsz = findBox(top, 'moov/trak/mdia/minf/stbl/stsz');
  const sampleCount = view.getUint32(stsz.payloadStart + 8, false);
  assert.equal(sampleCount, 3);
  assert.equal(view.getUint32(stsz.payloadStart + 12, false), sample0.byteLength);
  assert.equal(view.getUint32(stsz.payloadStart + 16, false), sample1.byteLength);
  assert.equal(view.getUint32(stsz.payloadStart + 20, false), sample2.byteLength);

  // Verify stco chunk offsets point to exact sample payloads in mdat
  const stco = findBox(top, 'moov/trak/mdia/minf/stbl/stco');
  assert.equal(view.getUint32(stco.payloadStart + 4, false), 3);
  const off0 = view.getUint32(stco.payloadStart + 8, false);
  const off1 = view.getUint32(stco.payloadStart + 12, false);
  const off2 = view.getUint32(stco.payloadStart + 16, false);
  assert.deepEqual(mp4.subarray(off0, off0 + sample0.byteLength), sample0);
  assert.deepEqual(mp4.subarray(off1, off1 + sample1.byteLength), sample1);
  assert.deepEqual(mp4.subarray(off2, off2 + sample2.byteLength), sample2);

  // Verify stss sync sample table has sample #1
  const stss = findBox(top, 'moov/trak/mdia/minf/stbl/stss');
  assert.equal(view.getUint32(stss.payloadStart + 4, false), 1);
  assert.equal(view.getUint32(stss.payloadStart + 8, false), 1);

  // Verify stts encodes variable durations: 3000, 6000, 3000 ticks (at 90kHz)
  const stts = findBox(top, 'moov/trak/mdia/minf/stbl/stts');
  const entryCount = view.getUint32(stts.payloadStart + 4, false);
  assert.equal(entryCount, 3);
  assert.equal(view.getUint32(stts.payloadStart + 12, false), 3000);
  assert.equal(view.getUint32(stts.payloadStart + 20, false), 6000);
  assert.equal(view.getUint32(stts.payloadStart + 28, false), 3000);
});

test('Annex-B to AVCC conversion extracts SPS/PPS and prefixes 4-byte NALU lengths', () => {
  const sps = new Uint8Array([0x67, 0x42, 0xe0, 0x1e, 0xda, 0x05]);
  const pps = new Uint8Array([0x68, 0xce, 0x3c, 0x80]);
  const idr = new Uint8Array([0x65, 0x88, 0x84, 0x21, 0xaa, 0xbb]);

  // Mix 4-byte and 3-byte Annex-B start codes
  const annexB = new Uint8Array([
    0, 0, 0, 1, ...sps,
    0, 0, 1, ...pps,
    0, 0, 0, 1, ...idr,
  ]);

  const res = MP4Muxer.annexBToAvcc(annexB);
  assert.equal(res.isKeyFrame, true);
  assert.equal(res.sps.length, 1);
  assert.equal(res.pps.length, 1);
  assert.deepEqual(res.sps[0], sps);
  assert.deepEqual(res.pps[0], pps);

  // Output data should contain only the IDR NALU with 4-byte big-endian length prefix
  assert.equal(res.data.byteLength, 4 + idr.byteLength);
  const view = new DataView(res.data.buffer);
  assert.equal(view.getUint32(0, false), idr.byteLength);
  assert.deepEqual(res.data.subarray(4), idr);

  // Muxer should synthesize avcC automatically from Annex-B input
  const muxer = new MP4Muxer({ width: 640, height: 360, fps: 30 });
  muxer.addVideoChunk({ data: annexB, type: 'key', timestamp: 0 });
  const mp4 = muxer.finalize();
  const top = parseBoxes(mp4);
  const avcCBox = findBox(top, 'moov/trak/mdia/minf/stbl/stsd/avc1/avcC');
  assert.ok(avcCBox);
  assert.equal(mp4[avcCBox.payloadStart], 0x01); // configurationVersion
  assert.equal(mp4[avcCBox.payloadStart + 1], 0x42); // profileIdc
  assert.equal(mp4[avcCBox.payloadStart + 2], 0xe0); // profileCompat
  assert.equal(mp4[avcCBox.payloadStart + 3], 0x1e); // levelIdc
});

test('isWebCodecsSupported returns false when WebCodecs is unavailable', async () => {
  const prevEncoder = globalThis.VideoEncoder;
  const prevFrame = globalThis.VideoFrame;
  try {
    delete globalThis.VideoEncoder;
    delete globalThis.VideoFrame;
    const supported = await isWebCodecsSupported();
    assert.equal(supported, false);
  } finally {
    if (prevEncoder !== undefined) globalThis.VideoEncoder = prevEncoder;
    if (prevFrame !== undefined) globalThis.VideoFrame = prevFrame;
  }
});

test('exportOffline drives deterministic stepping, handles backpressure, and supports cancellation', async () => {
  const prevEncoder = globalThis.VideoEncoder;
  const prevFrame = globalThis.VideoFrame;

  const fakeAvcC = new Uint8Array([
    0x01, 0x42, 0xe0, 0x1e, 0xff, 0xe1,
    0x00, 0x04, 0x67, 0x42, 0xe0, 0x1e,
    0x01,
    0x00, 0x02, 0x68, 0xce,
  ]);

  let closedFrames = 0;

  class MockVideoFrame {
    constructor(source, init) {
      this.source = source;
      this.timestamp = init.timestamp;
      this.duration = init.duration;
      this.closed = false;
    }
    close() {
      this.closed = true;
      closedFrames++;
    }
  }

  class MockVideoEncoder {
    static async isConfigSupported(cfg) {
      // Simulate avc1.42E01E unsupported, falling back to avc1.4d002a
      if (cfg.codec === 'avc1.4d002a') return { supported: true, config: cfg };
      return { supported: false, config: cfg };
    }

    constructor({ output, error }) {
      this._output = output;
      this._error = error;
      this.state = 'unconfigured';
      this.encodeQueueSize = 0;
      this._emittedConfig = false;
      this._pending = [];
    }

    configure(cfg) {
      this.config = cfg;
      this.state = 'configured';
    }

    encode(frame, opts) {
      const ts = frame.timestamp;
      const dur = frame.duration;
      const isKey = Boolean(opts && opts.keyFrame);
      this.encodeQueueSize++;

      const job = setTimeout(() => {
        this.encodeQueueSize = Math.max(0, this.encodeQueueSize - 1);
        if (this.state === 'closed') return;
        const payload = new Uint8Array([0, 0, 0, 4, isKey ? 0x65 : 0x41, 0x88, 0x01, 0x02]);
        const chunk = {
          type: isKey ? 'key' : 'delta',
          timestamp: ts,
          duration: dur,
          byteLength: payload.byteLength,
          copyTo(dest) {
            dest.set(payload);
          },
        };
        const meta = !this._emittedConfig
          ? { decoderConfig: { description: fakeAvcC } }
          : undefined;
        this._emittedConfig = true;
        this._output(chunk, meta);
      }, 0);
      this._pending.push(job);
    }

    async flush() {
      await new Promise((r) => setTimeout(r, 15));
    }

    close() {
      this.state = 'closed';
      for (const t of this._pending) clearTimeout(t);
      this._pending = [];
    }
  }

  try {
    globalThis.VideoEncoder = MockVideoEncoder;
    globalThis.VideoFrame = MockVideoFrame;

    assert.equal(await isWebCodecsSupported(1280, 720, 30, 5000000), true);

    // 1. Successful deterministic export of 15 frames
    const progressEvents = [];
    const seenDt = [];
    const result = await exportOffline({
      canvas: { width: 1280, height: 720 },
      width: 1280,
      height: 720,
      fps: 30,
      bitrate: 5000000,
      stepFrame(frameIndex, dtMs) {
        seenDt.push(dtMs);
        return frameIndex < 15;
      },
      onProgress(p) {
        progressEvents.push(p);
      },
    });

    assert.equal(result.extension, 'mp4');
    assert.equal(result.mode, 'webcodecs');
    assert.equal(result.frameCount, 15);
    assert.equal(result.durationSec, 0.5);
    assert.equal(closedFrames, 15);
    assert.equal(progressEvents.length, 15);
    assert.ok(Math.abs(seenDt[0] - 1000 / 30) < 1e-6);

    const buf = new Uint8Array(await result.blob.arrayBuffer());
    const boxes = parseBoxes(buf);
    assert.deepEqual(
      boxes.map((b) => b.type),
      ['ftyp', 'mdat', 'moov']
    );

    // 2. Cancellation via shouldCancel
    let count = 0;
    await assert.rejects(
      () =>
        exportOffline({
          canvas: { width: 1280, height: 720 },
          fps: 30,
          stepFrame() {
            count++;
            return true;
          },
          shouldCancel: () => count >= 5,
        }),
      (err) => err && err.name === 'AbortError' && err.cancelled === true
    );
  } finally {
    if (prevEncoder !== undefined) globalThis.VideoEncoder = prevEncoder;
    else delete globalThis.VideoEncoder;
    if (prevFrame !== undefined) globalThis.VideoFrame = prevFrame;
    else delete globalThis.VideoFrame;
  }
});

test('ffmpeg decodes muxed real H.264 bitstream cleanly (Annex-B and AVCC)', { skip: !hasFfmpeg() }, () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mp4muxer-test-'));
  try {
    const rawH264Path = path.join(tmpDir, 'test.h264');
    const mp4AnnexBPath = path.join(tmpDir, 'out-annexb.mp4');
    const mp4AvccPath = path.join(tmpDir, 'out-avcc.mp4');

    // Generate 1 second of 320x180 @ 30fps baseline H.264 (no B-frames) in Annex-B format
    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-v', 'error',
        '-f', 'lavfi',
        '-i', 'testsrc=duration=1:size=320x180:rate=30',
        '-c:v', 'libx264',
        '-profile:v', 'baseline',
        '-pix_fmt', 'yuv420p',
        '-g', '15',
        '-bf', '0',
        '-f', 'h264',
        rawH264Path,
      ],
      { stdio: 'pipe' }
    );

    const rawBytes = new Uint8Array(fs.readFileSync(rawH264Path));

    // Split raw Annex-B stream into per-frame access units
    const startCodes = [];
    for (let i = 0; i < rawBytes.byteLength - 3; i++) {
      if (rawBytes[i] === 0 && rawBytes[i + 1] === 0) {
        if (rawBytes[i + 2] === 1) {
          startCodes.push({ pos: i, len: 3 });
          i += 2;
        } else if (rawBytes[i + 2] === 0 && rawBytes[i + 3] === 1) {
          startCodes.push({ pos: i, len: 4 });
          i += 3;
        }
      }
    }

    const nalUnits = startCodes.map((sc, idx) => {
      const naluStart = sc.pos + sc.len;
      const naluEnd = idx + 1 < startCodes.length ? startCodes[idx + 1].pos : rawBytes.byteLength;
      const sliceWithStart = rawBytes.subarray(sc.pos, naluEnd);
      const nalType = rawBytes[naluStart] & 0x1f;
      return { nalType, sliceWithStart };
    });

    // Group NAL units into access units (each slice type 1 or 5 ends an AU)
    const accessUnits = [];
    let current = [];
    for (const nu of nalUnits) {
      current.push(nu);
      if (nu.nalType === 1 || nu.nalType === 5) {
        const totalLen = current.reduce((sum, x) => sum + x.sliceWithStart.byteLength, 0);
        const auBytes = new Uint8Array(totalLen);
        let off = 0;
        for (const x of current) {
          auBytes.set(x.sliceWithStart, off);
          off += x.sliceWithStart.byteLength;
        }
        accessUnits.push({
          bytes: auBytes,
          isKey: current.some((x) => x.nalType === 5),
        });
        current = [];
      }
    }

    assert.equal(accessUnits.length, 30, 'Expected 30 H.264 access units from 1s @ 30fps');

    // 1. Mux directly from Annex-B chunks
    const muxerAnnexB = new MP4Muxer({ width: 320, height: 180, fps: 30 });
    accessUnits.forEach((au, idx) => {
      muxerAnnexB.addVideoChunk({
        data: au.bytes,
        type: au.isKey ? 'key' : 'delta',
        timestamp: Math.round((idx * 1000000) / 30),
        duration: Math.round(1000000 / 30),
      });
    });
    fs.writeFileSync(mp4AnnexBPath, muxerAnnexB.finalize());

    // Verify clean decode with ffmpeg
    const stderrAnnexB = execFileSync(
      'ffmpeg',
      ['-v', 'error', '-i', mp4AnnexBPath, '-f', 'null', '-'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
    );
    assert.equal(stderrAnnexB.trim(), '');

    // Verify stream metadata with ffprobe
    const probeJson = execFileSync(
      'ffprobe',
      [
        '-v', 'error',
        '-select_streams', 'v:0',
        '-show_entries', 'stream=codec_name,width,height,nb_frames',
        '-of', 'json',
        mp4AnnexBPath,
      ],
      { encoding: 'utf8' }
    );
    const stream = JSON.parse(probeJson).streams[0];
    assert.equal(stream.codec_name, 'h264');
    assert.equal(stream.width, 320);
    assert.equal(stream.height, 180);
    assert.equal(Number(stream.nb_frames), 30);

    // 2. Also mux pre-converted AVCC chunks with explicit avcC description
    const firstConverted = MP4Muxer.annexBToAvcc(accessUnits[0].bytes);
    const avcC = MP4Muxer.buildAvcC(firstConverted.sps, firstConverted.pps);
    const muxerAvcc = new MP4Muxer({ width: 320, height: 180, fps: 30 });
    accessUnits.forEach((au, idx) => {
      const conv = MP4Muxer.annexBToAvcc(au.bytes);
      muxerAvcc.addVideoChunk(
        {
          data: conv.data,
          type: au.isKey ? 'key' : 'delta',
          timestamp: Math.round((idx * 1000000) / 30),
          duration: Math.round(1000000 / 30),
        },
        idx === 0 ? { decoderConfig: { description: avcC } } : undefined
      );
    });
    fs.writeFileSync(mp4AvccPath, muxerAvcc.finalize());

    const stderrAvcc = execFileSync(
      'ffmpeg',
      ['-v', 'error', '-i', mp4AvccPath, '-f', 'null', '-'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
    );
    assert.equal(stderrAvcc.trim(), '');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
