import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import '../src/modules/course-landmarks.js';
import '../src/modules/map-matching.js';
import '../src/modules/personal-film-plan.js';

const {create, maxGapMs} = globalThis.PersonalFilmPlan;
const FPS = 30;
const FIFTEEN_MIN = 15 * 60 * 1000;

function assertTimelineInvariants(plan, {requireMaxGap = true, hardLimitSeconds = 119} = {}) {
  const {segments, totalFrames} = plan;
  assert.equal(segments[0].phase, 'intro');
  assert.equal(segments.at(-1).phase, 'outro');
  assert.equal(totalFrames, segments.reduce((sum, s) => sum + s.frames, 0));
  assert.ok(totalFrames <= hardLimitSeconds * FPS, `expected <= ${hardLimitSeconds}s, got ${(totalFrames / FPS).toFixed(2)}s`);
  const scenes = segments.filter(s => s.phase === 'scene');
  for (let i = 0; i < scenes.length; i++) {
    assert.ok(scenes[i].frames > 0, `scene ${i} must have positive frames`);
    assert.ok(scenes[i].to >= scenes[i].from, `scene ${i} has inverted clock`);
    if (i > 0) {
      const gap = scenes[i].from - scenes[i - 1].to;
      assert.ok(gap >= 0, `scenes ${i - 1} and ${i} overlap by ${-gap}ms`);
      if (requireMaxGap) {
        assert.ok(gap <= FIFTEEN_MIN, `gap between scene ${i - 1} and ${i} is ${(gap / 60000).toFixed(2)}m (> 15m)`);
      }
    }
  }
  return scenes;
}

test('a personal cut keeps the selected overtaker’s full approach and departure', () => {
  const duel = {owner:1, from:18000, to:32000, event:{kind:'pass', time:25000, other:0}};
  const peerHeart = {owner:0, from:33000, to:35000, event:{kind:'heart', time:34000}};
  const landmark = {owner:1, from:24000, to:28000, event:{kind:'poi', time:26000}};
  const runner = {points:[[0],[60000]], clips:[{parts:[landmark, peerHeart, duel]}]};
  const {segments,totalFrames} = create(runner, 1);
  assert.equal(segments[0].phase, 'intro');
  assert.equal(segments.at(-1).phase, 'outro');
  assert.deepEqual(segments.filter(s => s.event).map(s => [s.event,s.from,s.to]), [[duel.event,18000,32000]]);
  assert.equal(totalFrames, segments.reduce((sum,s) => sum+s.frames, 0));
  assert.ok(totalFrames <= 120*30);
});

test('an unfinished recording ends at the last fix even across a long GPS gap', () => {
  const {segments} = create({points:[[0],[3000],[80000]], clips:[]}, 0);
  assert.deepEqual(segments.filter(s => s.clip).map(s => [s.from,s.to]), [[0,3000],[80000,80000]]);
  assert.equal(segments.at(-1).from, 80000);
  assert.equal(segments.at(-1).to, 80000);
});

test('prefers unused landmarks inside a 35-minute gap before inserting overview bridges', () => {
  const min = 60 * 1000;
  const points = [];
  for (let t = 0; t <= 50 * min; t += 10000) points.push([t, 25.04, 121.55, t * 3]);
  const startPass = Object.assign([[0, 0], [12000, 30]], {crossed: 1000});
  const finish = Object.assign([[49 * min, 0], [50 * min, 30]], {crossed: 49 * min + 50000});
  const parts = [
    {owner: 0, pass: startPass, from: 0, to: 12000},
    {owner: 0, from: 12 * min, to: 12 * min + 12000, event: {kind: 'poi', time: 12 * min + 6000, label: '地標一'}},
    {owner: 0, from: 25 * min, to: 25 * min + 12000, event: {kind: 'poi', time: 25 * min + 6000, label: '地標二'}},
    {owner: 0, from: 38 * min, to: 38 * min + 12000, event: {kind: 'poi', time: 38 * min + 6000, label: '地標三'}},
    {owner: 0, pass: finish, from: 49 * min + 40000, to: 50 * min}
  ];
  const plan = create({points, startPass, finish, clips: [{parts}]}, 0);
  const scenes = assertTimelineInvariants(plan);
  const poiLabels = scenes.filter(s => s.event?.kind === 'poi').map(s => s.event.label);
  assert.deepEqual(poiLabels, ['地標一', '地標二', '地標三']);
  assert.equal(scenes.filter(s => s.clip?.overview === '賽道推進').length, 0);
});

test('inserts panoramic route-progress bridges across a 45-minute sparse stretch', () => {
  const min = 60 * 1000;
  const points = [];
  for (let t = 0; t <= 45 * min; t += 15000) points.push([t, 25.04, 121.55, t * 3]);
  const startPass = Object.assign([[0, 0], [12000, 30]], {crossed: 1000});
  const finish = Object.assign([[44 * min + 50000, 0], [45 * min, 30]], {crossed: 44 * min + 55000});
  const parts = [
    {owner: 0, pass: startPass, from: 0, to: 12000},
    {owner: 0, pass: finish, from: 44 * min + 50000, to: 45 * min}
  ];
  const plan = create({points, startPass, finish, clips: [{parts}]}, 0);
  const scenes = assertTimelineInvariants(plan);
  const bridges = scenes.filter(s => s.clip?.overview === '賽道推進');
  assert.ok(bridges.length >= 2, `expected >= 2 bridges across 45m gap, got ${bridges.length}`);
  assert.equal(maxGapMs, FIFTEEN_MIN);
});

test('clamps an extreme 3.5-hour slow race within 119s while keeping all gaps <= 15 minutes', () => {
  const min = 60 * 1000;
  const totalMs = 210 * min;
  const points = [];
  for (let t = 0; t <= totalMs; t += 30000) points.push([t, 25.04, 121.55, t * 1.6]);
  const startPass = Object.assign([[0, 0], [12000, 20]], {crossed: 1000});
  const finish = Object.assign([[totalMs - 10000, 0], [totalMs, 20]], {crossed: totalMs - 2000});
  const parts = [
    {owner: 0, pass: startPass, from: 0, to: 12000},
    {owner: 0, from: 15 * min, to: 15 * min + 18000, event: {kind: 'pass', time: 15 * min + 9000, other: 1}},
    {owner: 0, from: 35 * min, to: 35 * min + 12000, event: {kind: 'heart', time: 35 * min + 6000}},
    {owner: 0, from: 60 * min, to: 60 * min + 12000, event: {kind: 'poi', time: 60 * min + 6000, label: '地標 A'}},
    {owner: 0, from: 120 * min, to: 120 * min + 12000, event: {kind: 'poi', time: 120 * min + 6000, label: '地標 B'}},
    {owner: 0, from: 170 * min, to: 170 * min + 12000, event: {kind: 'poi', time: 170 * min + 6000, label: '地標 C'}},
    {owner: 0, pass: finish, from: totalMs - 10000, to: totalMs}
  ];
  const plan = create({points, startPass, finish, clips: [{parts}]}, 0);
  const scenes = assertTimelineInvariants(plan, {hardLimitSeconds: 119});
  assert.ok(scenes.some(s => s.event?.kind === 'pass'));
  assert.ok(scenes.filter(s => s.event?.kind === 'poi').length >= 3);
});

test('demo runners A–D satisfy >=3 landmarks, peaks/overtakes, <=15m gaps, and 90–100s target', () => {
  const payload = JSON.parse(fs.readFileSync(path.resolve('src/assets/demo-payload.json'), 'utf8'));
  const course = globalThis.MapMatcher.createCourse(payload.route, 21097.5);
  const bridges = [
    {name:'中山橋', lat:25.0725, lon:121.5246, height:4.5, lane:3.2, tolerance:55, deck:[[24,-438],[22,-279],[19,-188],[15,-95],[10,0],[5,115],[-2,216],[-12,304],[-21,384]]},
    {name:'麥帥一橋', lat:25.0526, lon:121.57369, height:7.2, lane:-3.1, tolerance:45, deck:[[240,-280],[150,-175],[60,-70],[-30,35],[-120,140],[-210,245]]}
  ];
  for (const b of bridges) {
    b.legs = b.deck.slice(1).map(([x,z],i)=>Math.hypot(x-b.deck[i][0],z-b.deck[i][1]));
    b.length = b.legs.reduce((s,n)=>s+n,0);
    b.dx = b.deck.at(-1)[0]-b.deck[0][0]; b.dz = b.deck.at(-1)[1]-b.deck[0][1];
    b.axis = Math.hypot(b.dx, b.dz);
  }
  const startSite = {name:'市府起跑'}, finishSite = {name:'南京東路終點'};
  const overtakes = [
    {kind:'pass', index:1, other:0, time:Date.parse('2026-12-20T07:18:00+08:00'), from:Date.parse('2026-12-20T07:17:51+08:00'), to:Date.parse('2026-12-20T07:18:09+08:00')},
    {kind:'pass', index:3, other:2, time:Date.parse('2026-12-20T07:57:00+08:00'), from:Date.parse('2026-12-20T07:56:11+08:00'), to:Date.parse('2026-12-20T07:57:10+08:00')}
  ];

  payload.runners.forEach((raw, idx) => {
    const pts = raw.points;
    const startPass = globalThis.MapMatcher.findStart(pts, course);
    if (startPass) startPass.bridge = startSite;
    const finish = globalThis.MapMatcher.findFinish(pts, course);
    if (finish) finish.bridge = finishSite;
    const passages = [startPass, ...bridges.flatMap(b => globalThis.MapMatcher.findPassages(pts, b, course)), finish].filter(Boolean);
    const demo = globalThis.CourseLandmarks.followsFixture(pts);
    const range = [pts[0][0], pts.at(-1)[0]];
    const events = [
      ...globalThis.CourseLandmarks.sites.map(site => globalThis.CourseLandmarks.passage(pts, site, idx, range, demo)).filter(Boolean),
      globalThis.MapMatcher.hangzhouTurn(pts, idx, range, course),
      ...overtakes.filter(o => o.index === idx)
    ].filter(Boolean);

    const parts = [];
    for (const pass of passages) {
      let from = pass[0][0], to = pass.at(-1)[0];
      if (pass === startPass) { from = Math.max(from, pass.crossed - 8000); to = Math.min(to, pass.crossed + 12000); }
      else if (pass === finish) { from = Math.max(from, pass.crossed - 8000); to = Math.min(to, pass.crossed + 10000); }
      if (to > from) parts.push({pass, from, to, owner: idx});
    }
    for (const e of events) {
      parts.push({event: e, owner: idx, from: e.from ?? Math.max(range[0], e.time - 6000), to: e.to ?? Math.min(range[1], e.time + 6500)});
    }
    parts.push({event: {kind: 'speed', time: pts[10][0]}, owner: idx, from: pts[0][0], to: pts[15][0]});
    if (pts.some(p => p[4] != null)) {
      const mid = Math.floor(pts.length * 0.25);
      parts.push({event: {kind: 'heart', time: pts[mid][0]}, owner: idx, from: pts[mid][0] - 6000, to: pts[mid][0] + 6500});
    }

    const plan = create({points: pts, startPass, finish, clips: [{parts}]}, idx);
    const scenes = assertTimelineInvariants(plan, {hardLimitSeconds: 119});
    const landmarkCount = scenes.filter(s => {
      const p = s.clip?.parts?.[0];
      return p && ((p.pass && p.pass !== startPass && p.pass !== finish) || ['poi', 'turn'].includes(p.event?.kind));
    }).length;
    assert.ok(landmarkCount >= 3, `Runner ${raw.id}: expected >=3 landmarks, got ${landmarkCount}`);
    const peakCount = scenes.filter(s => ['heart', 'speed', 'grade'].includes(s.event?.kind)).length;
    assert.ok(peakCount >= 1, `Runner ${raw.id}: expected >=1 personal peak`);
    if (overtakes.some(o => o.index === idx)) {
      assert.ok(scenes.some(s => s.event?.kind === 'pass'), `Runner ${raw.id}: expected overtake scene`);
    }
    if (startPass) {
      const startScene = scenes.find(s => s.clip?.parts?.[0]?.pass === startPass);
      assert.ok(startScene, `Runner ${raw.id}: expected start scene`);
      assert.ok(startScene.from <= startPass.crossed - 6000, `Runner ${raw.id}: start scene must retain aerial zoom-in lead-in`);
    }
    if (finish) {
      const secs = plan.totalFrames / FPS;
      assert.ok(secs >= 90 && secs <= 100, `Runner ${raw.id}: expected 90–100s, got ${secs.toFixed(2)}s`);
      const finishScene = scenes.find(s => s.clip?.parts?.[0]?.pass === finish);
      assert.ok(finishScene, `Runner ${raw.id}: expected finish scene`);
      assert.ok(finishScene.to >= finish.crossed + 6000, `Runner ${raw.id}: finish scene must retain post-crossing celebration window`);
    } else {
      assert.ok(scenes.some(s => s.clip?.overview === '最後定位'), `Runner ${raw.id}: unfinished run must end with 最後定位`);
    }
  });
});
