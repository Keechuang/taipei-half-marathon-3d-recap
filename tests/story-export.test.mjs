import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import '../src/modules/video-exporter.js';

const html=fs.readFileSync(new URL("../dist/index.html",import.meta.url),'utf8');
function soundtrack(){
 const {storyAudio:a}=JSON.parse(html.match(/<script id="payload" type="application\/json">([\s\S]*?)<\/script>/)[1]);
 return {track:Buffer.from(a.track,'base64'),offset:a.offset,samples:Buffer.from(a.samples,'base64')};
}
function movie(n){
 const mux=new VideoExporter.MP4Muxer({width:1080,height:1920,fps:30});
 const description=Buffer.from('0142e01effe100046742e01e01000268ce','hex');
 for(let i=0;i<n;i++)mux.addVideoChunk({data:Buffer.from('0000000465888401','hex'),
  type:'key',timestamp:Math.round(i*1e6/30),duration:33333},i===0?{decoderConfig:{description}}:undefined);
 return mux;
}
test('bundled story score is a second track pointing to the full AAC chunk',()=>{
 const audio=soundtrack(),file=Buffer.from(movie(420).finalize(audio));
 const track=file.lastIndexOf('trak')-4;
 assert.equal(file.readUInt32BE(file.indexOf('tkhd',track)+16),2);
 const offset=file.readUInt32BE(track+audio.offset);
 assert.equal(offset+audio.samples.length,file.indexOf('moov',offset)-4);
 assert.deepEqual(file.subarray(offset,offset+audio.samples.length),audio.samples);
 assert.equal(file.readUInt32BE(file.indexOf('mvhd',offset)+20),1260000);
});
test('a truncated story cannot be exported with the complete score',()=>{
 assert.throws(()=>movie(419).finalize(soundtrack()),/14 second/);
});
