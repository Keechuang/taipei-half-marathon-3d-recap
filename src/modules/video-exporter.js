(function (global) {
  'use strict';

  const CODEC_CANDIDATES = [
    'avc1.42E01E',
    'avc1.4d002a',
    'avc1.42E01F',
    'avc1.640028',
  ];

  const HIGH_PROFILES = new Set([100, 110, 122, 144]);
  const UNITY_MATRIX = [
    0x00010000, 0, 0,
    0, 0x00010000, 0,
    0, 0, 0x40000000,
  ];

  // ---------------------------------------------------------------------------
  // Binary & ISO BMFF box helpers
  // ---------------------------------------------------------------------------

  function toUint8Array(input) {
    if (input instanceof Uint8Array) return input;
    if (ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    throw new TypeError('Expected Uint8Array, ArrayBufferView, or ArrayBuffer');
  }

  function concatBytes(arrays) {
    let total = 0;
    for (let i = 0; i < arrays.length; i++) total += arrays[i].byteLength;
    const out = new Uint8Array(total);
    let offset = 0;
    for (let i = 0; i < arrays.length; i++) {
      out.set(arrays[i], offset);
      offset += arrays[i].byteLength;
    }
    return out;
  }

  function writeFourCC(view, offset, str) {
    view.setUint8(offset, str.charCodeAt(0));
    view.setUint8(offset + 1, str.charCodeAt(1));
    view.setUint8(offset + 2, str.charCodeAt(2));
    view.setUint8(offset + 3, str.charCodeAt(3));
  }

  function writeUint64(view, offset, value) {
    const hi = Math.floor(value / 0x100000000);
    const lo = value >>> 0;
    view.setUint32(offset, hi, false);
    view.setUint32(offset + 4, lo, false);
  }

  function makeBox(type, payloads) {
    const parts = Array.isArray(payloads) ? payloads : [payloads];
    let payloadSize = 0;
    for (let i = 0; i < parts.length; i++) payloadSize += parts[i].byteLength;

    const totalSize = 8 + payloadSize;
    if (totalSize <= 0xffffffff) {
      const out = new Uint8Array(totalSize);
      const view = new DataView(out.buffer);
      view.setUint32(0, totalSize, false);
      writeFourCC(view, 4, type);
      let offset = 8;
      for (let i = 0; i < parts.length; i++) {
        out.set(parts[i], offset);
        offset += parts[i].byteLength;
      }
      return out;
    }

    // 64-bit extended size box
    const extTotalSize = 16 + payloadSize;
    const out = new Uint8Array(extTotalSize);
    const view = new DataView(out.buffer);
    view.setUint32(0, 1, false);
    writeFourCC(view, 4, type);
    writeUint64(view, 8, extTotalSize);
    let offset = 16;
    for (let i = 0; i < parts.length; i++) {
      out.set(parts[i], offset);
      offset += parts[i].byteLength;
    }
    return out;
  }

  function makeFullBox(type, version, flags, payloads) {
    const header = new Uint8Array(4);
    header[0] = version & 0xff;
    header[1] = (flags >>> 16) & 0xff;
    header[2] = (flags >>> 8) & 0xff;
    header[3] = flags & 0xff;
    const parts = Array.isArray(payloads) ? [header, ...payloads] : [header, payloads];
    return makeBox(type, parts);
  }

  // ---------------------------------------------------------------------------
  // H.264 Annex-B <-> AVCC helpers
  // ---------------------------------------------------------------------------

  function hasAnnexBStartCode(bytes) {
    if (bytes.byteLength >= 4 && bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 0 && bytes[3] === 1) {
      return true;
    }
    if (bytes.byteLength >= 3 && bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1) {
      return true;
    }
    return false;
  }

  function isValidAvccSample(bytes) {
    if (bytes.byteLength < 5) return false;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let offset = 0;
    let nalCount = 0;
    while (offset < bytes.byteLength) {
      if (offset + 4 > bytes.byteLength) return false;
      const len = view.getUint32(offset, false);
      if (len === 0 || offset + 4 + len > bytes.byteLength) return false;
      offset += 4 + len;
      nalCount++;
    }
    return nalCount > 0 && offset === bytes.byteLength;
  }

  function splitAnnexBNalus(bytes) {
    const nalus = [];
    const len = bytes.byteLength;
    let i = 0;

    function findStartCode(from) {
      for (let pos = from; pos < len - 2; pos++) {
        if (bytes[pos] === 0 && bytes[pos + 1] === 0) {
          if (bytes[pos + 2] === 1) {
            return { pos, size: 3 };
          }
          if (pos + 3 < len && bytes[pos + 2] === 0 && bytes[pos + 3] === 1) {
            return { pos, size: 4 };
          }
        }
      }
      return null;
    }

    let current = findStartCode(i);
    while (current) {
      const naluStart = current.pos + current.size;
      const next = findStartCode(naluStart);
      const naluEnd = next ? next.pos : len;
      if (naluEnd > naluStart) {
        nalus.push(bytes.subarray(naluStart, naluEnd));
      }
      current = next;
    }
    return nalus;
  }

  function bytesEqual(a, b) {
    if (a.byteLength !== b.byteLength) return false;
    for (let i = 0; i < a.byteLength; i++) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }

  function annexBToAvcc(input) {
    const bytes = toUint8Array(input);
    const nalus = splitAnnexBNalus(bytes);
    const sps = [];
    const pps = [];
    const dataNalus = [];
    let isKeyFrame = false;

    for (let i = 0; i < nalus.length; i++) {
      const nalu = nalus[i];
      const nalType = nalu[0] & 0x1f;
      if (nalType === 7) {
        if (!sps.some((s) => bytesEqual(s, nalu))) sps.push(nalu.slice());
      } else if (nalType === 8) {
        if (!pps.some((p) => bytesEqual(p, nalu))) pps.push(nalu.slice());
      } else {
        if (nalType === 5) isKeyFrame = true;
        dataNalus.push(nalu);
      }
    }

    let outSize = 0;
    for (let i = 0; i < dataNalus.length; i++) {
      outSize += 4 + dataNalus[i].byteLength;
    }
    const data = new Uint8Array(outSize);
    const view = new DataView(data.buffer);
    let offset = 0;
    for (let i = 0; i < dataNalus.length; i++) {
      const nalu = dataNalus[i];
      view.setUint32(offset, nalu.byteLength, false);
      data.set(nalu, offset + 4);
      offset += 4 + nalu.byteLength;
    }

    return { data, sps, pps, isKeyFrame };
  }

  function buildAvcC(spsList, ppsList) {
    if (!spsList.length || !ppsList.length) {
      throw new Error('Cannot build avcC: missing SPS or PPS');
    }
    const firstSps = spsList[0];
    if (firstSps.byteLength < 4) {
      throw new Error('Invalid SPS: too short to extract profile/level');
    }

    const profileIdc = firstSps[1];
    const profileCompat = firstSps[2];
    const levelIdc = firstSps[3];
    const needsHighExt = HIGH_PROFILES.has(profileIdc);

    let size = 7 + (needsHighExt ? 4 : 0);
    for (let i = 0; i < spsList.length; i++) size += 2 + spsList[i].byteLength;
    for (let i = 0; i < ppsList.length; i++) size += 2 + ppsList[i].byteLength;

    const out = new Uint8Array(size);
    const view = new DataView(out.buffer);
    let offset = 0;

    out[offset++] = 1; // configurationVersion
    out[offset++] = profileIdc;
    out[offset++] = profileCompat;
    out[offset++] = levelIdc;
    out[offset++] = 0xff; // 6 reserved 1-bits + lengthSizeMinusOne (3 => 4 bytes)
    out[offset++] = 0xe0 | (spsList.length & 0x1f);

    for (let i = 0; i < spsList.length; i++) {
      const sps = spsList[i];
      view.setUint16(offset, sps.byteLength, false);
      offset += 2;
      out.set(sps, offset);
      offset += sps.byteLength;
    }

    out[offset++] = ppsList.length & 0xff;
    for (let i = 0; i < ppsList.length; i++) {
      const pps = ppsList[i];
      view.setUint16(offset, pps.byteLength, false);
      offset += 2;
      out.set(pps, offset);
      offset += pps.byteLength;
    }

    if (needsHighExt) {
      out[offset++] = 0xfc | 1; // chroma_format = 1 (4:2:0)
      out[offset++] = 0xf8 | 0; // bit_depth_luma_minus8 = 0
      out[offset++] = 0xf8 | 0; // bit_depth_chroma_minus8 = 0
      out[offset++] = 0x00; // numOfSequenceParameterSetExt = 0
    }

    return out;
  }

  // ---------------------------------------------------------------------------
  // MP4Muxer (ISO BMFF, H.264 video-only)
  // ---------------------------------------------------------------------------

  class MP4Muxer {
    constructor(options = {}) {
      const { width, height, fps = 30, timescale = 90000 } = options;
      if (!width || !height || width <= 0 || height <= 0) {
        throw new Error('MP4Muxer requires positive width and height');
      }
      this.width = Math.round(width);
      this.height = Math.round(height);
      this.fps = fps > 0 ? fps : 30;
      this.timescale = timescale > 0 ? Math.round(timescale) : 90000;

      this.samples = [];
      this.avcC = null;
      this._sps = [];
      this._pps = [];
      this._finalized = false;
    }

    setAvcC(description) {
      const bytes = toUint8Array(description);
      if (bytes.byteLength === 0) return;

      if (bytes[0] === 0x01 && bytes.byteLength >= 7) {
        this.avcC = bytes.slice();
        return;
      }

      if (hasAnnexBStartCode(bytes)) {
        const parsed = annexBToAvcc(bytes);
        this._mergeParameterSets(parsed.sps, parsed.pps);
        if (this._sps.length && this._pps.length) {
          this.avcC = buildAvcC(this._sps, this._pps);
        }
      }
    }

    _mergeParameterSets(spsList, ppsList) {
      for (let i = 0; i < spsList.length; i++) {
        if (!this._sps.some((s) => bytesEqual(s, spsList[i]))) {
          this._sps.push(spsList[i]);
        }
      }
      for (let i = 0; i < ppsList.length; i++) {
        if (!this._pps.some((p) => bytesEqual(p, ppsList[i]))) {
          this._pps.push(ppsList[i]);
        }
      }
    }

    addVideoChunk(chunk, meta) {
      if (this._finalized) {
        throw new Error('MP4Muxer already finalized');
      }
      if (!chunk) {
        throw new Error('addVideoChunk requires a chunk');
      }

      if (meta && meta.decoderConfig && meta.decoderConfig.description) {
        this.setAvcC(meta.decoderConfig.description);
      }

      let rawBytes;
      if (typeof chunk.copyTo === 'function') {
        rawBytes = new Uint8Array(chunk.byteLength);
        chunk.copyTo(rawBytes);
      } else if (chunk.data) {
        rawBytes = toUint8Array(chunk.data);
      } else {
        throw new TypeError('Chunk must have copyTo() or a data buffer');
      }

      let sampleData = rawBytes;
      let inferredKey = false;

      // Convert Annex-B to AVCC if needed
      if (hasAnnexBStartCode(rawBytes) && (!this.avcC || !isValidAvccSample(rawBytes))) {
        const converted = annexBToAvcc(rawBytes);
        this._mergeParameterSets(converted.sps, converted.pps);
        if (!this.avcC && this._sps.length && this._pps.length) {
          this.avcC = buildAvcC(this._sps, this._pps);
        }
        sampleData = converted.data;
        inferredKey = converted.isKeyFrame;
        if (sampleData.byteLength === 0) {
          // Parameter-set-only chunk (SPS/PPS only); nothing to emit into mdat
          return;
        }
      }

      const isKey = chunk.type === 'key' || (chunk.type == null && inferredKey);
      const timestamp = typeof chunk.timestamp === 'number' && Number.isFinite(chunk.timestamp)
        ? chunk.timestamp
        : null;
      const duration = typeof chunk.duration === 'number' && Number.isFinite(chunk.duration) && chunk.duration > 0
        ? chunk.duration
        : null;

      this.samples.push({
        data: sampleData,
        size: sampleData.byteLength,
        isKey,
        timestamp,
        duration,
      });
    }

    _computeDurations() {
      const count = this.samples.length;
      const defaultDelta = Math.max(1, Math.round(this.timescale / this.fps));
      const deltas = new Array(count);

      // Compute cumulative ticks from timestamps when available to prevent rounding drift
      const firstTs = count > 0 ? this.samples[0].timestamp : null;
      let prevTick = 0;

      for (let i = 0; i < count; i++) {
        const cur = this.samples[i];
        const next = i + 1 < count ? this.samples[i + 1] : null;

        if (next && cur.timestamp !== null && next.timestamp !== null && firstTs !== null) {
          const nextTick = Math.round(((next.timestamp - firstTs) * this.timescale) / 1000000);
          const delta = nextTick - prevTick;
          if (delta >= 1) {
            deltas[i] = delta;
            prevTick = nextTick;
            continue;
          }
        }

        if (cur.duration !== null) {
          deltas[i] = Math.max(1, Math.round((cur.duration * this.timescale) / 1000000));
        } else {
          deltas[i] = defaultDelta;
        }
        prevTick += deltas[i];
      }

      let totalDuration = 0;
      for (let i = 0; i < count; i++) totalDuration += deltas[i];
      return { deltas, totalDuration };
    }

    _buildFtyp() {
      const payload = new Uint8Array(24);
      const view = new DataView(payload.buffer);
      writeFourCC(view, 0, 'isom'); // major_brand
      view.setUint32(4, 0x00000200, false); // minor_version
      writeFourCC(view, 8, 'isom');
      writeFourCC(view, 12, 'iso2');
      writeFourCC(view, 16, 'avc1');
      writeFourCC(view, 20, 'mp41');
      return makeBox('ftyp', payload);
    }

    _buildMvhd(totalDuration, nextID=2) {
      const useV1 = totalDuration > 0xffffffff;
      const payload = new Uint8Array(useV1 ? 108 : 96);
      const view = new DataView(payload.buffer);
      let o = 0;

      if (useV1) {
        writeUint64(view, o, 0); o += 8; // creation_time
        writeUint64(view, o, 0); o += 8; // modification_time
        view.setUint32(o, this.timescale, false); o += 4;
        writeUint64(view, o, totalDuration); o += 8;
      } else {
        view.setUint32(o, 0, false); o += 4; // creation_time
        view.setUint32(o, 0, false); o += 4; // modification_time
        view.setUint32(o, this.timescale, false); o += 4;
        view.setUint32(o, totalDuration >>> 0, false); o += 4;
      }

      view.setUint32(o, 0x00010000, false); o += 4; // rate = 1.0
      view.setUint16(o, 0x0100, false); o += 2; // volume = 1.0
      o += 10; // reserved
      for (let i = 0; i < 9; i++) {
        view.setUint32(o, UNITY_MATRIX[i], false);
        o += 4;
      }
      o += 24; // pre_defined
      view.setUint32(o, nextID, false); // next_track_ID

      return makeFullBox('mvhd', useV1 ? 1 : 0, 0, payload);
    }

    _buildTkhd(totalDuration) {
      const useV1 = totalDuration > 0xffffffff;
      const payload = new Uint8Array(useV1 ? 92 : 80);
      const view = new DataView(payload.buffer);
      let o = 0;

      if (useV1) {
        writeUint64(view, o, 0); o += 8; // creation_time
        writeUint64(view, o, 0); o += 8; // modification_time
        view.setUint32(o, 1, false); o += 4; // track_ID
        o += 4; // reserved
        writeUint64(view, o, totalDuration); o += 8;
      } else {
        view.setUint32(o, 0, false); o += 4;
        view.setUint32(o, 0, false); o += 4;
        view.setUint32(o, 1, false); o += 4;
        o += 4;
        view.setUint32(o, totalDuration >>> 0, false); o += 4;
      }

      o += 8; // reserved
      view.setUint16(o, 0, false); o += 2; // layer
      view.setUint16(o, 0, false); o += 2; // alternate_group
      view.setUint16(o, 0, false); o += 2; // volume (video = 0)
      o += 2; // reserved
      for (let i = 0; i < 9; i++) {
        view.setUint32(o, UNITY_MATRIX[i], false);
        o += 4;
      }
      view.setUint32(o, (this.width << 16) >>> 0, false); o += 4;
      view.setUint32(o, (this.height << 16) >>> 0, false);

      // flags = 0x000003 (track_enabled | track_in_movie)
      return makeFullBox('tkhd', useV1 ? 1 : 0, 0x000003, payload);
    }

    _buildMdhd(totalDuration) {
      const useV1 = totalDuration > 0xffffffff;
      const payload = new Uint8Array(useV1 ? 32 : 20);
      const view = new DataView(payload.buffer);
      let o = 0;

      if (useV1) {
        writeUint64(view, o, 0); o += 8;
        writeUint64(view, o, 0); o += 8;
        view.setUint32(o, this.timescale, false); o += 4;
        writeUint64(view, o, totalDuration); o += 8;
      } else {
        view.setUint32(o, 0, false); o += 4;
        view.setUint32(o, 0, false); o += 4;
        view.setUint32(o, this.timescale, false); o += 4;
        view.setUint32(o, totalDuration >>> 0, false); o += 4;
      }

      view.setUint16(o, 0x55c4, false); o += 2; // language = 'und'
      view.setUint16(o, 0, false); // pre_defined

      return makeFullBox('mdhd', useV1 ? 1 : 0, 0, payload);
    }

    _buildHdlr() {
      const name = 'VideoHandler\0';
      const payload = new Uint8Array(20 + name.length);
      const view = new DataView(payload.buffer);
      // pre_defined = 0 (4 bytes)
      writeFourCC(view, 4, 'vide');
      // reserved = 0 (12 bytes)
      for (let i = 0; i < name.length; i++) {
        payload[20 + i] = name.charCodeAt(i);
      }
      return makeFullBox('hdlr', 0, 0, payload);
    }

    _buildVmhd() {
      const payload = new Uint8Array(8); // graphicsmode(2) + opcolor(6) = 0
      return makeFullBox('vmhd', 0, 1, payload);
    }

    _buildDinf() {
      const urlBox = makeFullBox('url ', 0, 1, new Uint8Array(0));
      const countBuf = new Uint8Array(4);
      new DataView(countBuf.buffer).setUint32(0, 1, false);
      const dref = makeFullBox('dref', 0, 0, [countBuf, urlBox]);
      return makeBox('dinf', dref);
    }

    _buildStsd() {
      if (!this.avcC) {
        if (this._sps.length && this._pps.length) {
          this.avcC = buildAvcC(this._sps, this._pps);
        } else {
          throw new Error('Missing AVC decoder configuration (avcC / SPS+PPS)');
        }
      }

      const avcCBox = makeBox('avcC', this.avcC);
      const avc1Header = new Uint8Array(78);
      const view = new DataView(avc1Header.buffer);
      // reserved (6 bytes) = 0
      view.setUint16(6, 1, false); // data_reference_index = 1
      // pre_defined(2), reserved(2), pre_defined(12) = 0
      view.setUint16(24, this.width, false);
      view.setUint16(26, this.height, false);
      view.setUint32(28, 0x00480000, false); // horizresolution = 72 dpi
      view.setUint32(32, 0x00480000, false); // vertresolution = 72 dpi
      // reserved(4) = 0
      view.setUint16(40, 1, false); // frame_count = 1
      // compressorname(32) = 0
      view.setUint16(74, 0x0018, false); // depth = 24
      view.setUint16(76, 0xffff, false); // pre_defined = -1

      const avc1Box = makeBox('avc1', [avc1Header, avcCBox]);
      const countBuf = new Uint8Array(4);
      new DataView(countBuf.buffer).setUint32(0, 1, false);
      return makeFullBox('stsd', 0, 0, [countBuf, avc1Box]);
    }

    _buildStts(deltas) {
      const entries = [];
      for (let i = 0; i < deltas.length; i++) {
        const d = deltas[i];
        if (entries.length && entries[entries.length - 1].delta === d) {
          entries[entries.length - 1].count++;
        } else {
          entries.push({ count: 1, delta: d });
        }
      }

      const payload = new Uint8Array(4 + entries.length * 8);
      const view = new DataView(payload.buffer);
      view.setUint32(0, entries.length, false);
      let o = 4;
      for (let i = 0; i < entries.length; i++) {
        view.setUint32(o, entries[i].count, false);
        view.setUint32(o + 4, entries[i].delta, false);
        o += 8;
      }
      return makeFullBox('stts', 0, 0, payload);
    }

    _buildStss() {
      const syncSamples = [];
      for (let i = 0; i < this.samples.length; i++) {
        if (this.samples[i].isKey) syncSamples.push(i + 1); // 1-based
      }
      if (!syncSamples.length) return null;

      const payload = new Uint8Array(4 + syncSamples.length * 4);
      const view = new DataView(payload.buffer);
      view.setUint32(0, syncSamples.length, false);
      for (let i = 0; i < syncSamples.length; i++) {
        view.setUint32(4 + i * 4, syncSamples[i], false);
      }
      return makeFullBox('stss', 0, 0, payload);
    }

    _buildStsc() {
      // 1 sample per chunk
      const payload = new Uint8Array(16);
      const view = new DataView(payload.buffer);
      view.setUint32(0, 1, false); // entry_count = 1
      view.setUint32(4, 1, false); // first_chunk = 1
      view.setUint32(8, 1, false); // samples_per_chunk = 1
      view.setUint32(12, 1, false); // sample_description_index = 1
      return makeFullBox('stsc', 0, 0, payload);
    }

    _buildStsz() {
      const count = this.samples.length;
      const payload = new Uint8Array(8 + count * 4);
      const view = new DataView(payload.buffer);
      view.setUint32(0, 0, false); // variable sample_size
      view.setUint32(4, count, false);
      for (let i = 0; i < count; i++) {
        view.setUint32(8 + i * 4, this.samples[i].size, false);
      }
      return makeFullBox('stsz', 0, 0, payload);
    }

    _buildChunkOffsets(offsets) {
      const useCo64 = offsets.length > 0 && offsets[offsets.length - 1] > 0xffffffff;
      if (useCo64) {
        const payload = new Uint8Array(4 + offsets.length * 8);
        const view = new DataView(payload.buffer);
        view.setUint32(0, offsets.length, false);
        for (let i = 0; i < offsets.length; i++) {
          writeUint64(view, 4 + i * 8, offsets[i]);
        }
        return makeFullBox('co64', 0, 0, payload);
      }

      const payload = new Uint8Array(4 + offsets.length * 4);
      const view = new DataView(payload.buffer);
      view.setUint32(0, offsets.length, false);
      for (let i = 0; i < offsets.length; i++) {
        view.setUint32(4 + i * 4, offsets[i] >>> 0, false);
      }
      return makeFullBox('stco', 0, 0, payload);
    }

    finalize(audio=null) {
      if (this.samples.length === 0) {
        throw new Error('Cannot finalize MP4Muxer with 0 video samples');
      }

      const ftyp = this._buildFtyp();

      let mdatPayloadSize = 0;
      for (let i = 0; i < this.samples.length; i++) {
        mdatPayloadSize += this.samples[i].size;
      }

      const mdatHeaderSize = 8 + mdatPayloadSize <= 0xffffffff ? 8 : 16;
      const mdatDataOffset = ftyp.byteLength + mdatHeaderSize;

      const sampleChunks = new Array(this.samples.length);
      const offsets = new Array(this.samples.length);
      let cursor = mdatDataOffset;
      for (let i = 0; i < this.samples.length; i++) {
        offsets[i] = cursor;
        sampleChunks[i] = this.samples[i].data;
        cursor += this.samples[i].size;
      }

      if(audio){
        if(this.timescale!==90000||this.fps!==30||this.samples.length!==420||cursor+audio.samples.length>0xffffffff)
          throw Error('Story audio requires a 14 second, 30 fps MP4');
        new DataView(audio.track.buffer,audio.track.byteOffset,audio.track.length).setUint32(audio.offset,cursor);
        sampleChunks.push(audio.samples);
      }
      const mdat = makeBox('mdat', sampleChunks);
      const { deltas, totalDuration } = this._computeDurations();

      const stblChildren = [
        this._buildStsd(),
        this._buildStts(deltas),
      ];
      const stss = this._buildStss();
      if (stss) stblChildren.push(stss);
      stblChildren.push(
        this._buildStsc(),
        this._buildStsz(),
        this._buildChunkOffsets(offsets)
      );

      const stbl = makeBox('stbl', stblChildren);
      const minf = makeBox('minf', [
        this._buildVmhd(),
        this._buildDinf(),
        stbl,
      ]);
      const mdia = makeBox('mdia', [
        this._buildMdhd(totalDuration),
        this._buildHdlr(),
        minf,
      ]);
      const trak = makeBox('trak', [
        this._buildTkhd(totalDuration),
        mdia,
      ]);
      const moov = makeBox('moov', [
        this._buildMvhd(totalDuration,audio?3:2),
        trak,...(audio?[audio.track]:[]),
      ]);

      this._finalized = true;
      return concatBytes([ftyp, mdat, moov]);
    }

    toBlob() {
      return new Blob([this.finalize()], { type: 'video/mp4' });
    }
  }

  MP4Muxer.annexBToAvcc = annexBToAvcc;
  MP4Muxer.buildAvcC = buildAvcC;

  // ---------------------------------------------------------------------------
  // WebCodecs support detection & offline export pipeline
  // ---------------------------------------------------------------------------

  async function selectH264Config(width = 1280, height = 720, fps = 30, bitrate = 5000000) {
    const VideoEncoderCtor = global.VideoEncoder;
    const VideoFrameCtor = global.VideoFrame;
    if (
      typeof VideoEncoderCtor !== 'function' ||
      typeof VideoFrameCtor !== 'function' ||
      typeof VideoEncoderCtor.isConfigSupported !== 'function'
    ) {
      return null;
    }

    for (let i = 0; i < CODEC_CANDIDATES.length; i++) {
      const codec = CODEC_CANDIDATES[i];
      const baseConfig = {
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
        avc: { format: 'avc' },
      };
      try {
        const res = await VideoEncoderCtor.isConfigSupported(baseConfig);
        if (res && res.supported) {
          return res.config || baseConfig;
        }
      } catch (_) {
        // Try next candidate
      }

      // Fallback without explicit avc container option
      const plainConfig = { codec, width, height, bitrate, framerate: fps };
      try {
        const res = await VideoEncoderCtor.isConfigSupported(plainConfig);
        if (res && res.supported) {
          return res.config || plainConfig;
        }
      } catch (_) {
        // Try next candidate
      }
    }

    return null;
  }

  async function isWebCodecsSupported(width = 1280, height = 720, fps = 30, bitrate = 5000000) {
    const config = await selectH264Config(width, height, fps, bitrate);
    return config !== null;
  }

  function yieldToEventLoop() {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }

  function createCancelError() {
    const err = new Error('Video export cancelled');
    err.name = 'AbortError';
    err.cancelled = true;
    return err;
  }

  async function exportOffline({
    canvas,
    width = 1280,
    height = 720,
    fps = 30,
    bitrate = 5000000,
    stepFrame,
    audio=null,
    onProgress,
    shouldCancel,
  } = {}) {
    if (!canvas) {
      throw new Error('exportOffline requires a canvas');
    }
    if (typeof stepFrame !== 'function') {
      throw new Error('exportOffline requires a stepFrame(frameIndex, dtMs) function');
    }

    const config = await selectH264Config(width, height, fps, bitrate);
    if (!config) {
      throw new Error('WebCodecs H.264 encoding is not supported in this environment');
    }

    const VideoEncoderCtor = global.VideoEncoder;
    const VideoFrameCtor = global.VideoFrame;

    const muxer = new MP4Muxer({ width, height, fps });
    let encodeError = null;

    const encoder = new VideoEncoderCtor({
      output(chunk, meta) {
        try {
          muxer.addVideoChunk(chunk, meta);
        } catch (err) {
          encodeError = err;
        }
      },
      error(err) {
        encodeError = err instanceof Error ? err : new Error(String(err));
      },
    });

    const dtMs = 1000 / fps;
    const frameDurationUs = Math.round(1000000 / fps);
    const keyFrameInterval = Math.max(1, Math.round(fps * 2));
    const maxQueueSize = 8;
    let frameIndex = 0;

    try {
      encoder.configure(config);

      while (true) {
        if (encodeError) throw encodeError;
        if (typeof shouldCancel === 'function' && shouldCancel()) {
          throw createCancelError();
        }

        const shouldContinue = await stepFrame(frameIndex, dtMs);
        if (shouldContinue === false) break;

        if (encodeError) throw encodeError;
        if (typeof shouldCancel === 'function' && shouldCancel()) {
          throw createCancelError();
        }

        const timestampUs = Math.round((frameIndex * 1000000) / fps);
        const frame = new VideoFrameCtor(canvas, {
          timestamp: timestampUs,
          duration: frameDurationUs,
        });

        try {
          encoder.encode(frame, { keyFrame: frameIndex % keyFrameInterval === 0 });
        } finally {
          frame.close();
        }

        frameIndex++;

        if (typeof onProgress === 'function') {
          onProgress({
            frameIndex,
            elapsedSec: frameIndex / fps,
            queueSize: encoder.encodeQueueSize,
          });
        }

        // Backpressure and event-loop yielding so UI remains responsive
        if (encoder.encodeQueueSize > maxQueueSize) {
          while (encoder.encodeQueueSize > maxQueueSize) {
            if (encodeError) throw encodeError;
            if (typeof shouldCancel === 'function' && shouldCancel()) {
              throw createCancelError();
            }
            await yieldToEventLoop();
          }
        } else if (frameIndex % 4 === 0) {
          await yieldToEventLoop();
        }
      }

      if (encodeError) throw encodeError;
      await encoder.flush();
      if (encodeError) throw encodeError;
    } finally {
      if (encoder.state !== 'closed') {
        try {
          encoder.close();
        } catch (_) {
          // Ignore close errors during teardown
        }
      }
    }

    const mp4Bytes = muxer.finalize(audio);
    const blob = new Blob([mp4Bytes], { type: 'video/mp4' });

    return {
      blob,
      extension: 'mp4',
      frameCount: frameIndex,
      durationSec: frameIndex / fps,
      mode: 'webcodecs',
    };
  }

  const VideoExporter = {
    isWebCodecsSupported,
    MP4Muxer,
    exportOffline,
  };

  global.VideoExporter = VideoExporter;
  if (typeof module === 'object' && module.exports) {
    module.exports = VideoExporter;
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
