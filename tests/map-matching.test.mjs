import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import '../src/modules/map-matching.js';

const MapMatcher = globalThis.MapMatcher;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const EAST_METRES = 100850;
const NORTH_METRES = 111200;

const BRIDGES = [
  { name: '中山橋', lon: 121.5236, lat: 25.075, deck: [[76, 158], [84, 149], [130, 118], [191, 77]], height: 10, lane: 0, tolerance: 55 },
  { name: '麥帥一橋', lon: 121.5738, lat: 25.0578, deck: [[-40, 553], [-60, 565], [-151, 619], [-230, 666]], height: 16, lane: 5, tolerance: 45 }
];

const START_SITE = { name: '市府起跑', height: 0, deck: [[123, 18], [53, 18], [-230, 17]] };
const FINISH_SITE = { name: '南京東路四段終點', height: 0, deck: [[-20, -24], [-80, -24], [-116, -24]] };

function loadRoute() {
  const payloadPath = path.join(ROOT, 'src/assets/demo-payload.json');
  if (fs.existsSync(payloadPath)) {
    return JSON.parse(fs.readFileSync(payloadPath, 'utf8')).route;
  }
  const html = fs.readFileSync(path.join(ROOT, "dist/index.html"), 'utf8');
  const m = html.match(/<script id="payload" type="application\/json">([\s\S]*?)<\/script>/);
  return JSON.parse(m[1]).route;
}

function parseTCXPoints(filePath) {
  const xml = fs.readFileSync(filePath, 'utf8');
  const points = [];
  const tpRe = /<Trackpoint>([\s\S]*?)<\/Trackpoint>/g;
  let m;
  while ((m = tpRe.exec(xml))) {
    const block = m[1];
    const timeM = block.match(/<Time>([^<]+)<\/Time>/);
    const latM = block.match(/<LatitudeDegrees>([^<]+)<\/LatitudeDegrees>/);
    const lonM = block.match(/<LongitudeDegrees>([^<]+)<\/LongitudeDegrees>/);
    if (!timeM || !latM || !lonM) continue;
    const distM = block.match(/<DistanceMeters>([^<]+)<\/DistanceMeters>/);
    const hrM = block.match(/<HeartRateBpm>[\s\S]*?<Value>([^<]+)<\/Value>/);
    const altM = block.match(/<AltitudeMeters>([^<]+)<\/AltitudeMeters>/);
    points.push([
      Date.parse(timeM[1]),
      Number(latM[1]),
      Number(lonM[1]),
      distM ? Number(distM[1]) : null,
      hrM ? Number(hrM[1]) : 0,
      altM ? Number(altM[1]) : null
    ]);
  }
  return points;
}

function taipeiClock(ms) {
  return new Date(ms + 8 * 3600000).toISOString().slice(11, 23);
}

// Deterministic PRNG (Mulberry32) for reproducible synthetic noise tests.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function addDrift(points, course, lateralBiasMeters, jitterMeters, seed = 42) {
  const rand = mulberry32(seed);
  const matched = MapMatcher.matchTrack(points, course);
  return points.map((p, idx) => {
    const m = matched[idx];
    // Normal vector (left of travel): (-ty, tx)
    const nx = -m.ty;
    const ny = m.tx;
    const jx = (rand() - 0.5) * 2 * jitterMeters;
    const jy = (rand() - 0.5) * 2 * jitterMeters;
    const dx = nx * lateralBiasMeters + jx;
    const dy = ny * lateralBiasMeters + jy;
    return [
      p[0],
      p[1] + dy / NORTH_METRES,
      p[2] + dx / EAST_METRES,
      p[3],
      p[4],
      p[5]
    ];
  });
}

const route = loadRoute();
const course = MapMatcher.createCourse(route, 21097.5);

const simRunners = ['A', 'B', 'C', 'D'].map((id) => {
  const points = parseTCXPoints(path.join(ROOT, "tests/fixtures", `模擬${id}.tcx`));
  return { id, name: `模擬${id}`, points };
});

test('createCourse & projectPoint compute valid 21097.5m Frenet centerline', () => {
  assert.equal(course.segments.length, route.length - 1);
  assert.equal(course.totalMeters, 21097.5);
  assert.ok(course.rawLength > 21000 && course.rawLength < 21600);

  const pStart = MapMatcher.projectPoint(route[0][0], route[0][1], course);
  assert.ok(Math.abs(pStart.s) < 1e-6);
  assert.ok(Math.abs(pStart.d) < 1e-6);

  const last = route[route.length - 1];
  const pEnd = MapMatcher.projectPoint(last[0], last[1], course);
  assert.ok(Math.abs(pEnd.s - 21097.5) < 1e-3);
  assert.ok(Math.abs(pEnd.d) < 1e-6);
});

test('Regression: 模擬A~D.tcx start, finish, bridges, Hangzhou turn, and overtakes match baseline exactly', () => {
  const runners = simRunners.map((r) => ({ ...r }));
  for (const r of runners) {
    r.startPass = MapMatcher.findStart(r.points, course, { site: START_SITE });
    r.finish = MapMatcher.findFinish(r.points, course, { site: FINISH_SITE });
    r.passages = BRIDGES.flatMap((b) => MapMatcher.findPassages(r.points, b, course));
  }

  // Exact start times & site references
  assert.equal(taipeiClock(runners[0].startPass.crossed), '07:00:00.000');
  assert.equal(runners[0].startPass.bridge, START_SITE);
  assert.equal(taipeiClock(runners[1].startPass.crossed), '07:03:00.000');
  assert.equal(taipeiClock(runners[2].startPass.crossed), '07:05:00.000');
  assert.equal(taipeiClock(runners[3].startPass.crossed), '07:07:00.000');

  // Exact finish times (D is DNF -> null)
  assert.equal(taipeiClock(runners[0].finish.crossed), '09:06:35.100');
  assert.equal(runners[0].finish.bridge, FINISH_SITE);
  assert.equal(taipeiClock(runners[1].finish.crossed), '08:48:29.250');
  assert.equal(taipeiClock(runners[2].finish.crossed), '09:22:08.025');
  assert.equal(runners[3].finish, null);

  // Bridges: A, B, C each cross 中山橋 and 麥帥一橋; D crosses none
  for (const idx of [0, 1, 2]) {
    assert.equal(runners[idx].passages.length, 2, `Runner ${runners[idx].id} should cross 2 bridges`);
    assert.equal(runners[idx].passages[0].bridge.name, '中山橋');
    assert.equal(runners[idx].passages[1].bridge.name, '麥帥一橋');
  }
  assert.equal(runners[3].passages.length, 0);

  // Hangzhou turnaround
  const turns = runners.map((r, idx) => MapMatcher.hangzhouTurn(r, idx, course));
  assert.equal(taipeiClock(turns[0].time), '07:32:26.000');
  assert.equal(taipeiClock(turns[1].time), '07:30:02.000');
  assert.equal(taipeiClock(turns[2].time), '07:40:10.000');
  assert.equal(taipeiClock(turns[3].time), '07:40:47.000');

  // Dual-runner overtakes: B>A at 07:18:00.000, D>C at 07:57:00.000, no false positives
  const passes = [];
  for (let i = 0; i < runners.length; i++) {
    for (let j = i + 1; j < runners.length; j++) {
      passes.push(...MapMatcher.passingMoments(runners, i, j, course));
    }
  }
  assert.equal(passes.length, 2, `Expected 2 overtakes, got ${passes.length}: ${JSON.stringify(passes)}`);

  const bOverA = passes.find((e) => e.index === 1 && e.other === 0);
  const dOverC = passes.find((e) => e.index === 3 && e.other === 2);
  assert.ok(bOverA, 'Expected B > A overtake');
  assert.ok(dOverC, 'Expected D > C overtake');
  assert.equal(taipeiClock(bOverA.time), '07:18:00.000');
  assert.equal(taipeiClock(dOverC.time), '07:57:00.000');
});

test('matchTrack keeps outbound vs return legs separate at Hangzhou South Rd under 35m drift', () => {
  const driftedA = addDrift(simRunners[0].points, course, 35, 6, 101);
  const matched = MapMatcher.matchTrack(driftedA, course);

  // Check monotonic progression across the Hangzhou South Rd turnaround (~5000m..6000m)
  // Outbound along Hangzhou South Rd is seg 11..12 (s ~ 4850..5405), return is seg 13 (s ~ 5405..5692)
  const turnIdx = simRunners[0].points.findIndex((p) => taipeiClock(p[0]) === '07:32:26.000');
  assert.ok(turnIdx > 100);

  // 30 seconds before turn: must be on outbound leg (segIndex <= 12)
  const before = matched[turnIdx - 30];
  assert.ok(before.segIndex <= 12, `Expected outbound seg <= 12, got ${before.segIndex} (s=${before.s.toFixed(1)})`);
  assert.ok(before.matched, 'Point with 35m drift should still be marked matched');

  // 30 seconds after turn: must be on return leg (segIndex >= 13)
  const after = matched[turnIdx + 30];
  assert.ok(after.segIndex >= 13, `Expected return seg >= 13, got ${after.segIndex} (s=${after.s.toFixed(1)})`);
  assert.ok(after.s > before.s + 50, `Expected s to advance across turn (${before.s.toFixed(1)} -> ${after.s.toFixed(1)})`);
});

test('Drift-resilient findStart & findFinish handle 35m urban-canyon lateral drift', () => {
  // Shift Runner A by +35m laterally (north/south) with 4m jitter.
  // Also prepend a 20m east approach before the start line to test crossing mode under drift.
  const driftedA = addDrift(simRunners[0].points, course, 35, 4, 202);
  const startPass = MapMatcher.findStart(driftedA, course, { site: START_SITE });
  assert.ok(startPass, 'findStart should detect start under 35m lateral drift');
  assert.equal(startPass.bridge, START_SITE);
  assert.ok(
    Math.abs(startPass.crossed - simRunners[0].points[0][0]) <= 5000,
    `Start time drift too large: ${taipeiClock(startPass.crossed)}`
  );

  const finishPass = MapMatcher.findFinish(driftedA, course, { site: FINISH_SITE });
  assert.ok(finishPass, 'findFinish should detect finish under 35m lateral drift');
  assert.equal(finishPass.bridge, FINISH_SITE);
  assert.ok(
    Math.abs(finishPass.crossed - simRunners[0].points.at(-1)[0]) <= 3000,
    `Finish time drift too large: ${taipeiClock(finishPass.crossed)}`
  );

  // Runner D (DNF at 9km) with 35m drift must still NOT trigger finish
  const driftedD = addDrift(simRunners[3].points, course, 35, 4, 203);
  assert.equal(MapMatcher.findFinish(driftedD, course, { site: FINISH_SITE }), null);
});

test('Drift-resilient findPassages detects bridges under 40-50m drift and rejects opposite-direction decks', () => {
  // 48m lateral drift on Runner A (exceeds 麥帥一橋 tolerance of 45m, tests Frenet drift fallback)
  const driftedA = addDrift(simRunners[0].points, course, 48, 3, 303);
  const matched = MapMatcher.matchTrack(driftedA, course);
  const zhongshan = MapMatcher.findPassages(driftedA, BRIDGES[0], course, { matched });
  const macArthur = MapMatcher.findPassages(driftedA, BRIDGES[1], course, { matched });
  assert.equal(zhongshan.length, 1, 'Should detect 中山橋 under 48m lateral drift');
  assert.equal(macArthur.length, 1, 'Should detect 麥帥一橋 under 48m lateral drift');

  // Opposite-direction track running backwards across 中山橋 must be rejected
  const reversedPoints = simRunners[0].points
    .slice(3700, 3900)
    .reverse()
    .map((p, idx) => [simRunners[0].points[3700][0] + idx * 1000, p[1], p[2], idx * 2.7, p[4], p[5]]);
  const wrongWay = MapMatcher.findPassages(reversedPoints, BRIDGES[0], course);
  assert.equal(wrongWay.length, 0, 'Opposite-direction parallel bridge traffic must not trigger passage');
});

test('Drift-resilient hangzhouTurn detects turnaround under 35m urban-canyon drift + jitter', () => {
  const driftedA = addDrift(simRunners[0].points, course, 35, 8, 404);
  const runnerA = { id: 'A', name: '模擬A', points: driftedA };
  const turn = MapMatcher.hangzhouTurn(runnerA, 0, course);
  assert.ok(turn, 'hangzhouTurn should detect turnaround under 35m drift + 8m jitter');
  assert.equal(turn.kind, 'turn');
  const expectedMs = Date.parse('2026-12-20T07:32:26+08:00');
  assert.ok(
    Math.abs(turn.time - expectedMs) <= 8000,
    `Turn time too far off: got ${taipeiClock(turn.time)}, expected ~07:32:26`
  );
});

test('Drift-resilient passingMoments detects B>A overtake with 45m lateral separation and rejects opposite-direction encounters', () => {
  // Drift A +25m left, B -20m right => 45m lateral separation (old 12m threshold would completely miss this!)
  const driftedA = addDrift(simRunners[0].points, course, 25, 5, 505);
  const driftedB = addDrift(simRunners[1].points, course, -20, 5, 506);

  const list = [
    { id: 'A', name: '模擬A', points: driftedA },
    { id: 'B', name: '模擬B', points: driftedB }
  ];
  for (const r of list) {
    r.startPass = MapMatcher.findStart(r.points, course, { site: START_SITE });
    r.finish = MapMatcher.findFinish(r.points, course, { site: FINISH_SITE });
  }

  const events = MapMatcher.passingMoments(list, 0, 1, course);
  assert.equal(events.length, 1, `Expected 1 overtake under 45m lateral drift, got ${events.length}`);
  assert.equal(events[0].index, 1);
  assert.equal(events[0].other, 0);
  const expectedMs = Date.parse('2026-12-20T07:18:00+08:00');
  assert.ok(
    Math.abs(events[0].time - expectedMs) <= 10000,
    `Overtake time off: got ${taipeiClock(events[0].time)}, expected ~07:18:00`
  );

  // Opposite-direction encounter at Hangzhou South Rd:
  // Shift B's timestamps so B (returning north on Hangzhou South Rd) passes A (heading south) at the exact same time.
  const turnIdxA = simRunners[0].points.findIndex((p) => taipeiClock(p[0]) === '07:32:26.000');
  const turnIdxB = simRunners[1].points.findIndex((p) => taipeiClock(p[0]) === '07:30:02.000');
  const segA = simRunners[0].points.slice(turnIdxA - 80, turnIdxA - 5); // southbound only
  const tShift = segA[0][0] - simRunners[1].points[turnIdxB + 5][0];
  const segB = simRunners[1].points
    .slice(turnIdxB + 5, turnIdxB + 45) // northbound only
    .map((p) => [p[0] + tShift, p[1], p[2], p[3], p[4], p[5]]);

  const oppList = [
    { id: 'A', name: '模擬A', points: segA },
    { id: 'B', name: '模擬B', points: segB }
  ];
  const oppEvents = MapMatcher.passingMoments(oppList, 0, 1, course);
  assert.equal(oppEvents.length, 0, 'Opposite-direction runners on Hangzhou South Rd must not trigger overtake');
});
