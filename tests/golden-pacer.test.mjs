import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import '../src/modules/map-matching.js';
import '../src/modules/golden-pacer.js';
const data=JSON.parse(fs.readFileSync(new URL('../src/assets/demo-payload.json',import.meta.url),'utf8'));
const course=MapMatcher.createCourse(data.route,21097.5);
function sample(i){
 const {points}=data.runners[i];
 return {points,startPass:MapMatcher.findStart(points,course),finish:MapMatcher.findFinish(points,course)};
}
const b=sample(1),start=b.startPass.crossed;
for(const m of [100,110,120,140])test('pacer '+m+' minutes follows race clock',()=>{
 const pacer=GoldenPacer.create({...b,finish:null,points:[...b.points,[start+150*60000,25.05145,121.55386]]},course,m);
 assert.equal(pacer.at(start-1).waiting,true);
 assert.equal(pacer.at(start).s,0);
 for(const f of [.25,.5,.75,1,1.01]){
  const state=pacer.at(start+m*60000*f);
  assert.equal(state.s,Math.min(f,1)*21097.5);
  assert.deepEqual(state.point,course.pointAtS(state.s));
  assert.equal(state.done,f>=1);
 }
});
test('B target comparison freezes at actual finish, not stop button',()=>{
 for(const [target,delta] of [[100,-329250],[110,270750]]){
  const pacer=GoldenPacer.create(b,course,target);
  const end=pacer.at(b.finish.crossed+30000);
  assert.equal(end.delta,delta);assert.equal(end.finished,true);
  assert.equal(end.done,target===100);
  assert.equal(Math.sign(pacer.at(start+900000).gap),Math.sign(delta));
 }
});
test('no phantom start or finish; reject unsupported settings',()=>{
 const d=sample(3);
 assert.equal(GoldenPacer.create({...d,startPass:null},course,100),null);
 for(const value of [0,90,150])assert.equal(GoldenPacer.create(d,course,value),null);
 const pacer=GoldenPacer.create(d,course,120);
 const last=d.points.at(-1)[0];
 assert.equal(pacer.at(last).stopped,true);
 assert.equal(pacer.at(last).finished,false);
 assert.deepEqual(pacer.at(last),pacer.at(last+3600000));
});
test('C GPS gap: keep pacer moving without inventing a lead',()=>{
 const c=sample(2),j=c.points.findIndex((p,i)=>i&&p[0]-c.points[i-1][0]>15000);
 assert.ok(j>0);
 const time=c.points[j-1][0]+10000,pacer=GoldenPacer.create(c,course,120);
 assert.equal(pacer.at(time).delta,null);
 assert.ok(pacer.at(time).s>pacer.at(time-5000).s);
});
test('finish comparison subtracts displayed durations without changing the live gap',()=>{
 for(const [elapsed,text] of [[6937222,'達標 · 快 00:04:23'],[7230071,'比目標慢 00:00:30'],[7200400,'準時達標！']]){
  const state={elapsed,goal:7200000,finished:true,delta:7200000-elapsed};
  assert.equal(GoldenPacer.caption(state),text);
  assert.equal(state.delta,7200000-elapsed);
 }
});
