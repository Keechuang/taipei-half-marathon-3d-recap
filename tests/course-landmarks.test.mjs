import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import '../src/modules/course-landmarks.js';

const {sites,passage,followsFixture}=globalThis.CourseLandmarks;
const cinema=sites.find(site=>site.id==='cinema');
const [lat,lon]=cinema.gates[0];
const point=(time,north,east=0)=>[time,lat+north/111200,lon+east/100850];
const window=[0,30000];
test('interpolates a northbound street crossing, ignores distance on the watch',()=>{
  const p=[point(1100,-8),point(4100,-2),point(7100,4),point(10100,10)];
  const event=passage(p,cinema,0,window,false);
  assert.deepEqual([event.from,event.time,event.to],[1100,5100,10100]);
  assert.equal(passage(p,cinema,0,[5500,10000],false),null);
});
test('denies absent, reverse, transverse, distant, discontinuous and impossible fixes',()=>{
  for(const p of [
    [point(0,3),point(2000,10)], [point(0,6),point(3000,-6)],
    [point(0,-4,-24),point(6000,4,24)], [point(0,-8,90),point(3000,8,90)],
    [point(0,-8),point(16000,8)], [point(0,-90),point(1000,90)]
  ])assert.equal(passage(p,cinema,0,window,false),null);
});
test('ends the shot at a GPS gap and emits one passage per site',()=>{
  const p=[point(0,-6),point(3000,3),point(19000,9),point(22000,-6),point(25000,5)];
  const event=passage(p,cinema,1,window,false);
  assert.deepEqual([event.from,event.time,event.to],[0,2000,3000]);
});
test('embedded fixtures use the mock alignment, D stops before the museum and the levee',()=>{
  const data=JSON.parse(readFileSync(new URL('../src/assets/demo-payload.json',import.meta.url)));
  for(const runner of data.runners){
    const pts=runner.points;
    assert.equal(followsFixture(pts),true);
    const events=sites.map(s=>passage(pts,s,0,[pts[0][0],pts.at(-1)[0]],true)).filter(Boolean);
    assert.deepEqual(events.map(e=>e.site.id),runner.id==='D'?['circle','viaduct','theatre','eastGate','cinema']:['circle','viaduct','theatre','eastGate','cinema','museum','meiti','water15']);
    assert.ok(events.every((e,i)=>i===0||e.time>events[i-1].time));
  }
  assert.equal(followsFixture([point(0,-8),point(3000,8)]),false);
});
