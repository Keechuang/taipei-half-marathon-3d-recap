import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import '../src/modules/track-parser.js';

const TrackParser = globalThis.TrackParser;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const FIXTURE_DIR = path.join(ROOT, "tests", "fixtures");

function latestAt(points, targetMs) {
  let lo = 0;
  let hi = points.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid][0] <= targetMs) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans >= 0 ? points[ans] : null;
}

test('TrackParser exports expected API and ACCEPT', () => {
  assert.equal(typeof TrackParser.parseFile, 'function');
  assert.equal(typeof TrackParser.parseTCX, 'function');
  assert.equal(typeof TrackParser.parseGPX, 'function');
  assert.equal(typeof TrackParser.haversine, 'function');
  assert.equal(TrackParser.ACCEPT, '.tcx,.gpx');
});

test('haversine computes accurate spherical distances', () => {
  assert.equal(TrackParser.haversine(25.03772, 121.56235, 25.03772, 121.56235), 0);
  // 1 degree of latitude is ~111,195 m on R=6371000
  const oneDegLat = TrackParser.haversine(25, 121, 26, 121);
  assert.ok(Math.abs(oneDegLat - 111194.9266) < 1, `Expected ~111195m, got ${oneDegLat}`);
  // ~100m step along longitude near Taipei
  const step = TrackParser.haversine(25.03772, 121.56235, 25.03772, 121.56335);
  assert.ok(step > 95 && step < 105, `Expected ~100.8m, got ${step}`);
});

test('parses all 4 existing simulation TCX fixtures accurately', () => {
  const specs = [
    {
      file: '模擬A.tcx',
      name: '模擬A',
      id: 'A',
      count: 7597,
      start: '2026-12-20T07:00:00.000+08:00',
      end: '2026-12-20T09:06:35.100+08:00',
      endDist: 21097.5,
      hasHR: true,
    },
    {
      file: '模擬B.tcx',
      name: '模擬B',
      id: 'B',
      count: 3166,
      start: '2026-12-20T07:03:00.000+08:00',
      end: '2026-12-20T08:48:29.250+08:00',
      endDist: 21097.5,
      hasHR: false,
    },
    {
      file: '模擬C.tcx',
      name: '模擬C',
      id: 'C',
      count: 1634,
      start: '2026-12-20T07:05:00.000+08:00',
      end: '2026-12-20T09:22:08.025+08:00',
      endDist: 21097.5,
      hasHR: true,
    },
    {
      file: '模擬D.tcx',
      name: '模擬D',
      id: 'D',
      count: 3376,
      start: '2026-12-20T07:07:00.000+08:00',
      end: '2026-12-20T08:03:15.000+08:00',
      endDist: 9000,
      hasHR: true,
    },
  ];

  const parsed = specs.map((spec, idx) => {
    const xml = fs.readFileSync(path.join(FIXTURE_DIR, spec.file), 'utf8');
    const runner = TrackParser.parseFile(xml, spec.file, idx);

    assert.equal(runner.name, spec.name);
    assert.equal(runner.id, spec.id);
    assert.equal(runner.format, 'tcx');
    assert.deepEqual(runner.warnings, []);
    assert.equal(runner.points.length, spec.count);
    assert.equal(runner.samples.length, spec.count);
    assert.equal(runner.points[0][0], Date.parse(spec.start));
    assert.equal(runner.points[runner.points.length - 1][0], Date.parse(spec.end));
    assert.equal(runner.points[runner.points.length - 1][3], spec.endDist);

    const hrCount = runner.points.filter((p) => p[4] != null).length;
    if (spec.hasHR) {
      assert.equal(hrCount, spec.count);
    } else {
      assert.equal(hrCount, 0);
    }

    // Verify chronological monotonic ordering
    for (let i = 1; i < runner.points.length; i++) {
      assert.ok(runner.points[i][0] >= runner.points[i - 1][0]);
    }
    return runner;
  });

  // Verify 07:18:00 checkpoint from 樣本與驗收.md
  const t0718 = Date.parse('2026-12-20T07:18:00+08:00');
  const pA = latestAt(parsed[0].points, t0718);
  const pB = latestAt(parsed[1].points, t0718);
  const pC = latestAt(parsed[2].points, t0718);
  const pD = latestAt(parsed[3].points, t0718);
  assert.equal(pA[3], 3000);
  assert.equal(pA[4], 158);
  assert.equal(pB[3], 3000);
  assert.equal(pB[4], null);
  assert.equal(pC[3], 2000);
  assert.equal(pD[3], 1760);

  // Verify 07:25:30 gap checkpoint for C
  const t072530 = Date.parse('2026-12-20T07:25:30+08:00');
  const pCgap = latestAt(parsed[2].points, t072530);
  assert.equal(pCgap[0], Date.parse('2026-12-20T07:24:55+08:00'));
  assert.equal(pCgap[3], 3064.103);
});

test('TCX: merges multiple Activity and Lap elements chronologically', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2">
  <Activities>
    <Activity Sport="Running">
      <Lap StartTime="2026-12-20T07:00:10+08:00">
        <Track>
          <Trackpoint>
            <Time>2026-12-20T07:00:10+08:00</Time>
            <Position><LatitudeDegrees>25.0378</LatitudeDegrees><LongitudeDegrees>121.5620</LongitudeDegrees></Position>
            <DistanceMeters>50</DistanceMeters>
            <HeartRateBpm><Value>150</Value></HeartRateBpm>
            <AltitudeMeters>12.5</AltitudeMeters>
          </Trackpoint>
        </Track>
      </Lap>
      <Lap StartTime="2026-12-20T07:00:00+08:00">
        <Track>
          <Trackpoint>
            <Time>2026-12-20T07:00:00+08:00</Time>
            <Position><LatitudeDegrees>25.0377</LatitudeDegrees><LongitudeDegrees>121.5623</LongitudeDegrees></Position>
            <DistanceMeters>0</DistanceMeters>
            <HeartRateBpm><Value>142</Value></HeartRateBpm>
            <AltitudeMeters>10</AltitudeMeters>
          </Trackpoint>
        </Track>
      </Lap>
    </Activity>
    <Activity Sport="Running">
      <Lap StartTime="2026-12-20T07:00:20+08:00">
        <Track>
          <Trackpoint>
            <Time>2026-12-20T07:00:20+08:00</Time>
            <Position><LatitudeDegrees>25.0379</LatitudeDegrees><LongitudeDegrees>121.5617</LongitudeDegrees></Position>
            <DistanceMeters>100</DistanceMeters>
            <HeartRateBpm><Value>155</Value></HeartRateBpm>
            <AltitudeMeters>15</AltitudeMeters>
          </Trackpoint>
        </Track>
      </Lap>
    </Activity>
  </Activities>
</TrainingCenterDatabase>`;

  const res = TrackParser.parseFile(xml, 'multi-activity.tcx', 1);
  assert.equal(res.name, 'multi-activity');
  assert.equal(res.id, 'B');
  assert.equal(res.format, 'tcx');
  assert.equal(res.points.length, 3);
  assert.deepEqual(
    res.points.map((p) => p[3]),
    [0, 50, 100]
  );
  assert.deepEqual(
    res.points.map((p) => p[4]),
    [142, 150, 155]
  );
  assert.deepEqual(
    res.points.map((p) => p[5]),
    [10, 12.5, 15]
  );
});

test('TCX: missing timezone falls back to +08:00 with non-fatal warning', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2">
  <Activities>
    <Activity Sport="Running">
      <Lap StartTime="2026-12-20T07:00:00">
        <Track>
          <Trackpoint>
            <Time>2026-12-20T07:00:00</Time>
            <Position><LatitudeDegrees>25.0377</LatitudeDegrees><LongitudeDegrees>121.5623</LongitudeDegrees></Position>
            <DistanceMeters>0</DistanceMeters>
          </Trackpoint>
          <Trackpoint>
            <Time>2026-12-20T07:00:05.500</Time>
            <Position><LatitudeDegrees>25.0378</LatitudeDegrees><LongitudeDegrees>121.5620</LongitudeDegrees></Position>
            <DistanceMeters>32</DistanceMeters>
          </Trackpoint>
        </Track>
      </Lap>
    </Activity>
  </Activities>
</TrainingCenterDatabase>`;

  const res = TrackParser.parseTCX(xml, 'no-tz.tcx', 0);
  assert.equal(res.points.length, 2);
  assert.equal(res.points[0][0], Date.parse('2026-12-20T07:00:00+08:00'));
  assert.equal(res.points[1][0], Date.parse('2026-12-20T07:00:05.500+08:00'));
  assert.equal(res.warnings.length, 1);
  assert.match(res.warnings[0], /\+08:00/);
});

test('TCX: computes cumulative Haversine distance when DistanceMeters is missing', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<tcx:TrainingCenterDatabase xmlns:tcx="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2">
  <tcx:Activities>
    <tcx:Activity Sport="Running">
      <tcx:Lap StartTime="2026-12-20T07:00:00Z">
        <tcx:Track>
          <tcx:Trackpoint>
            <tcx:Time>2026-12-20T07:00:00Z</tcx:Time>
            <tcx:Position>
              <tcx:LatitudeDegrees>25.03772</tcx:LatitudeDegrees>
              <tcx:LongitudeDegrees>121.56235</tcx:LongitudeDegrees>
            </tcx:Position>
            <tcx:HeartRateBpm><tcx:Value>145</tcx:Value></tcx:HeartRateBpm>
          </tcx:Trackpoint>
          <tcx:Trackpoint>
            <tcx:Time>2026-12-20T07:00:10Z</tcx:Time>
            <tcx:Position>
              <tcx:LatitudeDegrees>25.03772</tcx:LatitudeDegrees>
              <tcx:LongitudeDegrees>121.56135</tcx:LongitudeDegrees>
            </tcx:Position>
            <tcx:HeartRateBpm><tcx:Value>148</tcx:Value></tcx:HeartRateBpm>
          </tcx:Trackpoint>
          <tcx:Trackpoint>
            <tcx:Time>2026-12-20T07:00:20Z</tcx:Time>
            <tcx:Position>
              <tcx:LatitudeDegrees>25.03772</tcx:LatitudeDegrees>
              <tcx:LongitudeDegrees>121.56035</tcx:LongitudeDegrees>
            </tcx:Position>
            <tcx:HeartRateBpm><tcx:Value>152</tcx:Value></tcx:HeartRateBpm>
          </tcx:Trackpoint>
        </tcx:Track>
      </tcx:Lap>
    </tcx:Activity>
  </tcx:Activities>
</tcx:TrainingCenterDatabase>`;

  const res = TrackParser.parseFile(xml, 'prefixed-no-dist.tcx', 2);
  assert.equal(res.id, 'C');
  assert.equal(res.points.length, 3);
  assert.equal(res.points[0][3], 0);
  const seg1 = TrackParser.haversine(25.03772, 121.56235, 25.03772, 121.56135);
  const seg2 = TrackParser.haversine(25.03772, 121.56135, 25.03772, 121.56035);
  assert.ok(Math.abs(res.points[1][3] - seg1) < 0.01);
  assert.ok(Math.abs(res.points[2][3] - (seg1 + seg2)) < 0.01);
  assert.deepEqual(
    res.points.map((p) => p[4]),
    [145, 148, 152]
  );
});

test('GPX 1.1: parses gpxtpx:hr, ns3:hr, elevation, and computes Haversine distance', () => {
  const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Garmin"
  xmlns="http://www.topografix.com/GPX/1/1"
  xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1"
  xmlns:ns3="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">
  <trk>
    <name>Taipei Run</name>
    <trkseg>
      <trkpt lat="25.03772" lon="121.56235">
        <ele>11.2</ele>
        <time>2026-12-20T07:00:00+08:00</time>
        <extensions>
          <gpxtpx:TrackPointExtension>
            <gpxtpx:hr>144</gpxtpx:hr>
          </gpxtpx:TrackPointExtension>
        </extensions>
      </trkpt>
      <trkpt lat="25.03772" lon="121.56135">
        <ele>14.8</ele>
        <time>2026-12-20T07:00:20+08:00</time>
        <extensions>
          <ns3:TrackPointExtension>
            <ns3:hr>156</ns3:hr>
          </ns3:TrackPointExtension>
        </extensions>
      </trkpt>
    </trkseg>
  </trk>
</gpx>`;

  const res = TrackParser.parseFile(gpx, '跑者二_阿哲.gpx', 1);
  assert.equal(res.name, '跑者二_阿哲');
  assert.equal(res.id, 'B');
  assert.equal(res.format, 'gpx');
  assert.deepEqual(res.warnings, []);
  assert.equal(res.points.length, 2);
  assert.equal(res.samples.length, 2);
  assert.equal(res.points[0][0], Date.parse('2026-12-20T07:00:00+08:00'));
  assert.equal(res.points[0][1], 25.03772);
  assert.equal(res.points[0][2], 121.56235);
  assert.equal(res.points[0][3], 0);
  assert.equal(res.points[0][4], 144);
  assert.equal(res.points[0][5], 11.2);
  assert.ok(res.points[1][3] > 95 && res.points[1][3] < 105);
  assert.equal(res.points[1][4], 156);
  assert.equal(res.points[1][5], 14.8);
});

test('GPX 1.0: parses without HR or extensions and sorts chronologically', () => {
  const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.0" xmlns="http://www.topografix.com/GPX/1/0">
  <trk>
    <trkseg>
      <trkpt lat="25.0380" lon="121.5600">
        <time>2026-12-20T07:01:00Z</time>
      </trkpt>
      <trkpt lat="25.0377" lon="121.5623">
        <time>2026-12-20T07:00:00Z</time>
      </trkpt>
    </trkseg>
  </trk>
</gpx>`;

  const res = TrackParser.parseGPX(gpx, 'simple.GPX', 0);
  assert.equal(res.name, 'simple');
  assert.equal(res.format, 'gpx');
  assert.equal(res.points.length, 2);
  assert.equal(res.points[0][0], Date.parse('2026-12-20T07:00:00Z'));
  assert.equal(res.points[1][0], Date.parse('2026-12-20T07:01:00Z'));
  assert.equal(res.points[0][3], 0);
  assert.ok(res.points[1][3] > 200);
  assert.equal(res.points[0][4], null);
  assert.equal(res.points[0][5], null);
});

test('DOMParser browser path works cleanly with a DOMParser shim', () => {
  const prevDOMParser = globalThis.DOMParser;

  // Lightweight browser-like DOMParser shim
  class MockDOMParser {
    parseFromString(str) {
      if (str.includes('<broken')) {
        const errNode = { localName: 'parsererror', tagName: 'parsererror', children: [] };
        return {
          documentElement: errNode,
          querySelector: (sel) => (sel === 'parsererror' ? errNode : null),
          getElementsByTagName: (tag) => (tag === 'parsererror' ? [errNode] : []),
        };
      }
      // Build a minimal DOM for a 1-point GPX document
      const timeEl = { localName: 'time', tagName: 'time', children: [], textContent: '2026-12-20T07:00:00+08:00' };
      const eleEl = { localName: 'ele', tagName: 'ele', children: [], textContent: '22.5' };
      const hrEl = { localName: 'hr', tagName: 'gpxtpx:hr', children: [], textContent: '160' };
      const extEl = { localName: 'extensions', tagName: 'extensions', children: [hrEl], textContent: '160' };
      const trkpt = {
        localName: 'trkpt',
        tagName: 'trkpt',
        children: [eleEl, timeEl, extEl],
        getAttribute: (k) => (k === 'lat' ? '25.03772' : k === 'lon' ? '121.56235' : null),
      };
      const root = { localName: 'gpx', tagName: 'gpx', children: [trkpt] };
      return {
        documentElement: root,
        querySelector: () => null,
        getElementsByTagName: () => [],
      };
    }
  }

  try {
    globalThis.DOMParser = MockDOMParser;
    const res = TrackParser.parseFile('<gpx/>', 'dom-test.gpx', 0);
    assert.equal(res.format, 'gpx');
    assert.equal(res.points.length, 1);
    assert.deepEqual(res.points[0], [
      Date.parse('2026-12-20T07:00:00+08:00'),
      25.03772,
      121.56235,
      0,
      160,
      22.5,
    ]);

    assert.throws(() => TrackParser.parseFile('<broken', 'bad.gpx', 0), /無法讀取 XML/);
  } finally {
    if (prevDOMParser === undefined) {
      delete globalThis.DOMParser;
    } else {
      globalThis.DOMParser = prevDOMParser;
    }
  }
});

test('error cases: invalid XML, empty input, no GPS points, unsupported format', () => {
  assert.throws(() => TrackParser.parseFile('', 'empty.tcx', 0), /無法讀取 XML/);
  assert.throws(() => TrackParser.parseFile('<gpx><trk></gpx>', 'mismatch.gpx', 0), /無法讀取 XML/);
  assert.throws(() => TrackParser.parseFile('not xml at all', 'junk.tcx', 0), /無法讀取 XML/);

  const noGpsTcx = `<?xml version="1.0"?>
<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2">
  <Activities>
    <Activity Sport="Running">
      <Lap StartTime="2026-12-20T07:00:00+08:00">
        <Track>
          <Trackpoint>
            <Time>2026-12-20T07:00:00+08:00</Time>
            <HeartRateBpm><Value>140</Value></HeartRateBpm>
          </Trackpoint>
        </Track>
      </Lap>
    </Activity>
  </Activities>
</TrainingCenterDatabase>`;
  assert.throws(() => TrackParser.parseFile(noGpsTcx, 'no-gps.tcx', 0), /缺少帶時間的 GPS 定位/);

  const noGpsGpx = `<?xml version="1.0"?>
<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">
  <trk><trkseg></trkseg></trk>
</gpx>`;
  assert.throws(() => TrackParser.parseFile(noGpsGpx, 'empty.gpx', 0), /缺少帶時間的 GPS 定位/);

  const unsupported = `<?xml version="1.0"?><kml><Document/></kml>`;
  assert.throws(() => TrackParser.parseFile(unsupported, 'route.kml', 0), /不支援的軌跡格式/);
});
