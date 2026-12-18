#!/usr/bin/env node
/**
 * Zero-dependency single-file offline HTML bundler for 臺北半馬賽事回顧.
 *
 * Usage:
 *   node scripts/build.mjs
 *   node scripts/build.mjs --out path/to/output.html
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const args = process.argv.slice(2);
let outPath = path.join(ROOT, "dist", "index.html");
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--out' && args[i + 1]) {
    outPath = path.resolve(ROOT, args[++i]);
  }
}

function readUtf8(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function replaceLiteral(source, token, replacement) {
  const idx = source.indexOf(token);
  if (idx === -1) {
    throw new Error(`Placeholder not found in template: ${token}`);
  }
  return source.slice(0, idx) + replacement + source.slice(idx + token.length);
}

const MODULE_FILES = [
  'src/modules/track-parser.js',
  'src/modules/map-matching.js',
  'src/modules/video-exporter.js',
  'src/modules/course-landmarks.js',
  'src/modules/landmark-scenes.js',
  'src/modules/broadcast-graphics.js',
  'src/modules/personal-film-plan.js',
  'src/modules/pace-chart.js',
  'src/modules/personal-route-film.js',
  'src/modules/golden-pacer.js',
  'scripts/story-preview.js',
];

function build() {
  const startTime = Date.now();
  const template = readUtf8('src/index.html');
  const css = readUtf8('src/styles.css');
  const threeJs = readUtf8('src/assets/three.min.js');
  const payload = JSON.parse(readUtf8('src/assets/demo-payload.json'));
  payload.reference = JSON.parse(readUtf8('src/assets/taipei-half-reference.json'));
  // Pre-encoded original soundtrack: one AAC chunk, 14 seconds at movie timescale 90000.
  // Regenerate with node scripts/story-sound.mjs | ffmpeg -f f32le -ar 48000 -ac 1 -i pipe:0 -c:a aac -b:a 160k -movie_timescale 90000 src/assets/story-score.m4a
  const score=fs.readFileSync(path.join(ROOT,'src/assets/story-score.m4a'));
  function atom(parent,name,start=0){
    for(let i=start;i+8<=parent.length;){
      const size=parent.readUInt32BE(i);
      if(size<8||i+size>parent.length)break;
      if(parent.toString('ascii',i+4,i+8)===name)return parent.subarray(i,i+size);
      i+=size;
    }
    throw Error('Invalid story audio atom '+name);
  }
  const moov=atom(score,'moov'),track=atom(moov,'trak',8),header=atom(moov,'mvhd',8);
  const chunk=['mdia','minf','stbl','stco'].reduce((a,k)=>atom(a,k,8),track);
  const samples=atom(score,'mdat').subarray(8);
  if(header.readUInt32BE(20)!==90000||header.readUInt32BE(24)!==1260000||
     chunk.readUInt32BE(12)!==1||chunk.readUInt32BE(16)!==samples.byteOffset-score.byteOffset)throw Error('Unexpected story audio layout');
  atom(track,'tkhd',8).writeUInt32BE(2,20);
  payload.storyAudio={track:track.toString('base64'),samples:samples.toString('base64'),offset:chunk.byteOffset-track.byteOffset+16};
  const payloadJson = JSON.stringify(payload).replaceAll('<', '\\u003c');
  const basemapB64 = readUtf8('src/assets/basemap.webp.b64').trim();
  const appJsRaw = readUtf8('src/app.js');

  // Validate demo payload JSON before embedding
  JSON.parse(payloadJson);

  // Inject basemap WebP data URI into app.js
  const appJs = replaceLiteral(appJsRaw, '__BASEMAP_WEBP_B64__', basemapB64);

  // Collect inline modules (gracefully skip if not yet generated)
  const moduleTags = [];
  const loadedModules = [];
  const skippedModules = [];
  for (const rel of MODULE_FILES) {
    const abs = path.join(ROOT, rel);
    if (fs.existsSync(abs)) {
      const code = fs.readFileSync(abs, 'utf8');
      moduleTags.push(`<script data-module="${path.basename(rel)}">\n${code}\n</script>`);
      loadedModules.push(rel);
    } else {
      skippedModules.push(rel);
    }
  }

  let html = template;
  html = replaceLiteral(html, '<!--INLINE_CSS-->', css);
  html = replaceLiteral(html, '<!--INLINE_THREE-->', threeJs);
  html = replaceLiteral(html, '<!--INLINE_PAYLOAD-->', payloadJson);
  html = replaceLiteral(html, '<!--INLINE_MODULES-->', moduleTags.join('\n'));
  html = replaceLiteral(html, '<!--INLINE_APP-->', appJs);

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, html, 'utf8');

  const bytes = Buffer.byteLength(html, 'utf8');
  const mb = (bytes / (1024 * 1024)).toFixed(2);
  console.log(`Built ${path.relative(ROOT, outPath)} (${bytes.toLocaleString()} bytes / ${mb} MB) in ${Date.now() - startTime}ms`);
  console.log(`  Modules included (${loadedModules.length}/${MODULE_FILES.length}): ${loadedModules.join(', ') || 'none'}`);
  if (skippedModules.length) {
    console.log(`  Modules not yet present: ${skippedModules.join(', ')}`);
  }
}

build();
