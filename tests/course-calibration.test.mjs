import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import '../src/modules/map-matching.js';
import '../src/modules/golden-pacer.js';
const ref=JSON.parse(fs.readFileSync(new URL('../src/assets/taipei-half-reference.json',import.meta.url)));
const course=MapMatcher.createCourse(ref.route);
const start=1700000000000,goal=7200000;
function fix(t,metres){
 const p=course.pointAtS(metres);
 return [start+t*1000,p.lat,p.lon];
}
test('calibrated route ends on the two timing longitudes and heads west',()=>{
 assert.equal(course.pointAtS(0).lon,121.56235);
 assert.equal(course.pointAtS(21097.5).lon,121.55386);
 assert.ok(course.pointAtS(0).tx<-.9&&course.pointAtS(21097.5).tx<-.9);
 assert.ok(course.rawLength>21097&&course.rawLength<21500);
});
test('a two-hour pacer stays aligned through turns on a clean run',()=>{
 const points=Array.from({length:3601},(_,i)=>fix(i*2,21097.5*i/3600));
 const runner={points,startPass:{crossed:start},finish:{crossed:start+goal}};
 const dog=GoldenPacer.create(runner,course,120);
 const steps=points.map(p=>dog.at(p[0]));
 assert.ok(steps.every(s=>s.delta!==null&&Math.abs(s.delta)<10000));
 assert.equal(steps.at(-1).delta,0);
 assert.ok(steps.slice(1).every((s,i)=>s.runnerS>=steps[i].runnerS&&s.runnerS-steps[i].runnerS<12));
});
test('no interpolation across lost GPS, impossible jumps or off-course fixes',()=>{
 const points=[fix(0,0),fix(1,3),fix(24,75),fix(25,122),[start+26000,25.1,121.5],fix(27,128)];
 const dog=GoldenPacer.create({points,startPass:{crossed:start}},course,120);
 for(const sec of [12,24.5,25.5,26,26.5])assert.equal(dog.at(start+sec*1000).delta,null);
});
