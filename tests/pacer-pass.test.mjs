import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/modules/golden-pacer.js';
const pacer=fn=>({start:0,goal:200000,at:t=>({gap:fn(t/1000),delta:fn(t/1000)*340})});
const pair=pacer(t=>Math.max(-12,Math.min(12,t-40,130-t)));
test('pacer exchanges interpolate both directions and keep chronological order',()=>{
 const segments=[{from:0,to:0},{from:80000,to:85000},{from:190000,to:190000}];
 GoldenPacer.insertExchanges(segments,pair,190000);
 assert.deepEqual(segments.flatMap(s=>s.exchange?[s.exchange]:[]),[{time:40000,dog:false},{time:130000,dog:true}]);
 for(let i=1;i<segments.length;i++)assert.ok(segments[i].from>segments[i-1].to);
});
test('near ties, missing fixes, early stops and post-goal motion cannot manufacture passes',()=>{
 for(const fn of [t=>Math.sin(t),t=>t<30?-7:t<42?null:9,t=>t>199?9:-8,t=>t<60||t>63?8:-8]){
  assert.deepEqual(GoldenPacer.exchanges(pacer(fn),240000),[]);
 }
 assert.deepEqual(GoldenPacer.exchanges(pair,43000),[]);
});
test('reserved scenes are not overwritten',()=>{
 const segments=[{from:0,to:55000},{from:120000,to:160000}];
 GoldenPacer.insertExchanges(segments,pair,180000);
 assert.equal(segments.length,2);
});
test('map holds the lead then advances to chase without a time reversal',()=>{
 const segments=[{from:0,to:0},{from:71000,to:85000,clip:{overview:'map'}},{from:190000,to:190000}];
 GoldenPacer.insertExchanges(segments,pair,190000);
 const map=segments.find(s=>s.clip);
 assert.ok(map.hold>=map.from&&map.hold<map.to);
 assert.equal(map.to,segments.find(s=>s.exchange?.dog).from);
});
test('pacer glances toward the runner and cheers only after its own pass',()=>{
 const pose=GoldenPacer.reaction;
 const glance=pose(false,.57,.3),cheer=pose(true,.74,-2);
 assert.ok(glance.yaw < -1 && glance.joy>.9 && !glance.cheer);
 assert.ok(cheer.yaw < -Math.PI/2 && cheer.cheer>.9 && cheer.joy>.9);
 assert.equal(pose(true,.52,.4).look,0);
 for(const dog of [true,false]){
  for(const u of [0,1]){
   const {look,cheer,joy,yaw}=pose(dog,u,3);
   assert.equal(look+cheer+joy+Math.abs(yaw),0);
  }
 }
 assert.deepEqual(pose(true,.74,-2),cheer);
});
test('runner returns the glance, then answers the dog with a fist pump and drive',()=>{
 const pose=GoldenPacer.runnerReply;
 const grin=pose(false,.56);
 assert.equal(grin.glance,1);
 assert.equal(grin.smile,1);
 assert.equal(grin.pump+grin.drive,0);
 assert.equal(pose(true,.55).pump,0);
 assert.ok(pose(true,.65).glance>.95);
 assert.equal(pose(true,.74).pump,1);
 assert.ok(GoldenPacer.reaction(true,.74,-2).cheer>.9);
 assert.deepEqual(pose(true,.92),{smile:0,glance:0,pump:0,drive:1});
 assert.deepEqual(pose(false,.56),grin);
});
test('finish greeting keeps hand contact through two strokes and releases before the sign',()=>{
 const at=GoldenPacer.finishGreeting;
 assert.equal(at(0).bend,0);
 assert.equal(at(0).cheer,1);
 for(const t of [2.1,2.8,3.4,3.9]){
  assert.equal(at(t).pat,1);
  assert.equal(at(t).bend,1);
  assert.ok(at(t).pose<3.15);
 }
 assert.ok(at(2.29).stroke>.99&&at(2.79).stroke<-.99);
 assert.equal(at(5).pat,0);
 assert.ok(at(7.6).pose>5.85);
 assert.ok(Math.abs(at(7.6).facing)<1e-8);
 assert.deepEqual(at(2.8),at(2.8));
});
test('souvenir camera settles before one flash and holds the captured pose',()=>{
 const beat=GoldenPacer.photoBeat;
 assert.equal(beat(0).camera,0);
 assert.equal(beat(.56).settle,1);
 assert.equal(beat(.58).camera,1);
 assert.equal(beat(.67).flash,1);
 assert.equal(beat(.67).time,beat(1).time);
 assert.equal(beat(1).flash+beat(1).camera,0);
 assert.equal(beat(1).print,1);
 assert.equal(GoldenPacer.hms(7200000),'02:00:00');
});
