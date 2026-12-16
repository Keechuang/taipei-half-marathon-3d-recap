(function (root) {
  'use strict';

  const EAST_METRES = 100850;
  const NORTH_METRES = 111200;
  const TWO_PI = Math.PI * 2;

  const DEFAULT_START_LINE = { lat: 25.03772, lon: 121.56235, halfWidth: 12.5 };
  const DEFAULT_FINISH_LINE = { lat: 25.05145, lon: 121.55386, halfWidth: 14.5 };
  const DEFAULT_START_SITE = { name: '市府起跑', height: 0, deck: [[123, 18], [53, 18], [-230, 17]] };
  const DEFAULT_FINISH_SITE = { name: '南京東路四段終點', height: 0, deck: [[-20, -24], [-80, -24], [-116, -24]] };
  const HANGZHOU_CENTER = [0, 25.03125, 121.52012];

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function absAngleDiff(a, b) {
    let diff = Math.abs(a - b) % TWO_PI;
    return diff > Math.PI ? TWO_PI - diff : diff;
  }

  function trackStep(a, b) {
    const dx = (b[2] - a[2]) * EAST_METRES;
    const dy = (b[1] - a[1]) * NORTH_METRES;
    return { dx, dy, length: Math.hypot(dx, dy), seconds: (b[0] - a[0]) / 1000 };
  }

  function continuous(a, b) {
    const elapsed = b[0] - a[0];
    return elapsed > 0 && elapsed <= 15000 && Math.hypot(b[1] - a[1], b[2] - a[2]) <= (12 * elapsed) / 1000 + 3;
  }

  function continuousLatLon(a, b, maxSpeed = 12, padMeters = 3) {
    const step = trackStep(a, b);
    return step.seconds > 0 && step.seconds <= 15 && step.length <= maxSpeed * step.seconds + padMeters;
  }

  function raceWindow(runner) {
    const pts = runner.points || [];
    const samples = runner.samples || pts;
    const startMs = runner.startPass && runner.startPass.crossed != null ? runner.startPass.crossed : pts[0][0];
    const endMs = runner.finish && runner.finish.crossed != null ? runner.finish.crossed : samples[samples.length - 1][0];
    return [startMs, endMs];
  }

  /**
   * Precompute local ENU geometry, segment tangents, headings, and cumulative Frenet s
   * for a polyline of [lat, lon] coordinates.
   */
  function createCourse(routeLatLon, totalMeters = 21097.5) {
    if (!Array.isArray(routeLatLon) || routeLatLon.length < 2) {
      throw new Error('createCourse requires at least 2 [lat, lon] points');
    }
    const refLat = routeLatLon[0][0];
    const refLon = routeLatLon[0][1];

    function toENU(lat, lon) {
      return {
        x: (lon - refLon) * EAST_METRES,
        y: (lat - refLat) * NORTH_METRES
      };
    }

    const rawVertices = routeLatLon.map(([lat, lon]) => {
      const { x, y } = toENU(lat, lon);
      return { lat, lon, x, y, rawS: 0, s: 0 };
    });

    const segments = [];
    let cumRaw = 0;
    for (let i = 0; i < rawVertices.length - 1; i++) {
      const a = rawVertices[i];
      const b = rawVertices[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      const tx = len > 1e-9 ? dx / len : 1;
      const ty = len > 1e-9 ? dy / len : 0;
      const nx = -ty;
      const ny = tx;
      const heading = Math.atan2(dy, dx);
      segments.push({
        index: i,
        ax: a.x,
        ay: a.y,
        bx: b.x,
        by: b.y,
        dx,
        dy,
        len,
        tx,
        ty,
        nx,
        ny,
        heading,
        rawS0: cumRaw,
        rawS1: cumRaw + len,
        s0: 0,
        s1: 0
      });
      cumRaw += len;
      b.rawS = cumRaw;
    }

    const rawLength = cumRaw;
    const scale = rawLength > 0 && totalMeters > 0 ? totalMeters / rawLength : 1;
    for (const v of rawVertices) v.s = v.rawS * scale;
    for (const seg of segments) {
      seg.s0 = seg.rawS0 * scale;
      seg.s1 = seg.rawS1 * scale;
    }

    function pointAtS(s) {
      const clampedS = clamp(s, 0, totalMeters > 0 ? totalMeters : rawLength);
      let seg = segments[segments.length - 1];
      for (let i = 0; i < segments.length; i++) {
        if (clampedS <= segments[i].s1 || i === segments.length - 1) {
          seg = segments[i];
          break;
        }
      }
      const span = seg.s1 - seg.s0;
      const f = span > 1e-9 ? clamp((clampedS - seg.s0) / span, 0, 1) : 0;
      const x = seg.ax + seg.dx * f;
      const y = seg.ay + seg.dy * f;
      return {
        lat: refLat + y / NORTH_METRES,
        lon: refLon + x / EAST_METRES,
        x,
        y,
        tx: seg.tx,
        ty: seg.ty,
        heading: seg.heading,
        segIndex: seg.index,
        s: clampedS,
        rawS: seg.rawS0 + seg.len * f
      };
    }

    return {
      route: routeLatLon,
      refLat,
      refLon,
      eastMetres: EAST_METRES,
      northMetres: NORTH_METRES,
      rawLength,
      totalMeters: totalMeters > 0 ? totalMeters : rawLength,
      scale,
      vertices: rawVertices,
      segments,
      toENU,
      pointAtS
    };
  }

  /**
   * Project a single (lat, lon) onto a course segment or range of segments.
   */
  function projectToSegment(px, py, seg, scale) {
    const vx = px - seg.ax;
    const vy = py - seg.ay;
    const proj = clamp(vx * seg.tx + vy * seg.ty, 0, seg.len);
    const cx = seg.ax + seg.tx * proj;
    const cy = seg.ay + seg.ty * proj;
    const rx = px - cx;
    const ry = py - cy;
    const dist = Math.hypot(rx, ry);
    const cross = vx * seg.nx + vy * seg.ny;
    const d = cross >= 0 ? dist : -dist;
    const rawS = seg.rawS0 + proj;
    return {
      s: rawS * scale,
      rawS,
      d,
      dist,
      segIndex: seg.index,
      tx: seg.tx,
      ty: seg.ty,
      heading: seg.heading,
      x: cx,
      y: cy
    };
  }

  function projectPoint(lat, lon, course, options = {}) {
    const { x: px, y: py } = course.toENU(lat, lon);
    const segs = course.segments;
    const minSeg = options.minSeg != null ? Math.max(0, options.minSeg) : 0;
    const maxSeg = options.maxSeg != null ? Math.min(segs.length - 1, options.maxSeg) : segs.length - 1;
    const heading = options.heading != null ? options.heading : null;
    const headingWeight = options.headingWeight != null ? options.headingWeight : 45;
    const minS = options.minS != null ? options.minS : -Infinity;
    const maxS = options.maxS != null ? options.maxS : Infinity;

    let best = null;
    let bestCost = Infinity;

    for (let i = minSeg; i <= maxSeg; i++) {
      const seg = segs[i];
      if (seg.s1 < minS || seg.s0 > maxS) continue;
      const cand = projectToSegment(px, py, seg, course.scale);
      if (cand.s < minS - 1e-6 || cand.s > maxS + 1e-6) continue;
      let cost = cand.dist;
      let headingDiff = null;
      if (heading != null) {
        headingDiff = absAngleDiff(heading, seg.heading);
        cost += headingWeight * (1 - Math.cos(headingDiff));
        if (headingDiff > (2 * Math.PI) / 3) cost += 60;
      }
      if (cost < bestCost) {
        bestCost = cost;
        best = cand;
        best.headingDiff = headingDiff;
      }
    }

    if (!best) return null;
    best.lat = course.refLat + best.y / NORTH_METRES;
    best.lon = course.refLon + best.x / EAST_METRES;
    return best;
  }

  /**
   * Compute smoothed local GPS headings for each point in a track.
   * Uses a short multi-point window (~12m) so 20-40m urban-canyon jitter does not
   * scramble the instantaneous direction, while preserving crisp U-turns.
   */
  function computeTrackHeadings(points) {
    const n = points.length;
    const headings = new Array(n).fill(null);
    if (n < 2) return headings;

    for (let i = 0; i < n; i++) {
      let back = i;
      for (let k = i - 1; k >= Math.max(0, i - 6); k--) {
        if (!continuousLatLon(points[k], points[k + 1], 18, 12)) break;
        back = k;
        if (trackStep(points[back], points[i]).length >= 14) break;
      }
      let fwd = i;
      for (let k = i + 1; k <= Math.min(n - 1, i + 6); k++) {
        if (!continuousLatLon(points[k - 1], points[k], 18, 12)) break;
        fwd = k;
        if (trackStep(points[i], points[fwd]).length >= 14) break;
      }

      const inStep = back < i ? trackStep(points[back], points[i]) : null;
      const outStep = fwd > i ? trackStep(points[i], points[fwd]) : null;

      // Near a sharp U-turn (dot < 0), avoid cancelling out by using the stronger one-sided leg.
      if (inStep && outStep && inStep.length >= 6 && outStep.length >= 6) {
        const dot = (inStep.dx * outStep.dx + inStep.dy * outStep.dy) / (inStep.length * outStep.length);
        if (dot < 0) {
          const chosen = outStep.length >= inStep.length ? outStep : inStep;
          headings[i] = Math.atan2(chosen.dy, chosen.dx);
          continue;
        }
      }

      const span = back < fwd ? trackStep(points[back], points[fwd]) : null;
      if (span && span.length >= 2) {
        headings[i] = Math.atan2(span.dy, span.dx);
      } else if (outStep && outStep.length >= 0.5) {
        headings[i] = Math.atan2(outStep.dy, outStep.dx);
      } else if (inStep && inStep.length >= 0.5) {
        headings[i] = Math.atan2(inStep.dy, inStep.dx);
      }
    }
    return headings;
  }

  /**
   * Map-match an entire GPS track onto the course centerline using windowed monotonic
   * progression + heading-angle consistency penalty.
   */
  function matchTrack(points, course, options = {}) {
    if (!Array.isArray(points) || !points.length) return [];
    const maxLateral = options.maxLateral != null ? options.maxLateral : 65;
    const headingWeight = options.headingWeight != null ? options.headingWeight : 45;
    const headings = computeTrackHeadings(points);
    const segs = course.segments;
    const result = new Array(points.length);

    let lastS = null;
    let lastTime = null;

    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const ptHeading = headings[i];
      const { x: px, y: py } = course.toENU(p[1], p[2]);
      const dt = lastTime != null ? Math.max(0, (p[0] - lastTime) / 1000) : 0;

      let best = null;
      let bestCost = Infinity;

      if (lastS == null || dt > 120) {
        // Global search on first fix or after a very long recording gap.
        for (let sIdx = 0; sIdx < segs.length; sIdx++) {
          const seg = segs[sIdx];
          const cand = projectToSegment(px, py, seg, course.scale);
          let cost = cand.dist;
          let headingDiff = null;
          if (ptHeading != null) {
            headingDiff = absAngleDiff(ptHeading, seg.heading);
            cost += headingWeight * (1 - Math.cos(headingDiff));
            if (headingDiff > (2 * Math.PI) / 3) cost += 60;
          }
          if (cost < bestCost) {
            bestCost = cost;
            best = cand;
            best.headingDiff = headingDiff;
          }
        }
      } else {
        const backTol = Math.min(80, 35 + 1.5 * dt);
        const fwdTol = Math.max(150, dt * 10 + 120);
        const minS = lastS - backTol;
        const maxS = lastS + fwdTol;
        const expectedDelta = Math.min(fwdTol, dt * 3.2);

        for (let sIdx = 0; sIdx < segs.length; sIdx++) {
          const seg = segs[sIdx];
          if (seg.s1 < minS || seg.s0 > maxS) continue;
          const cand = projectToSegment(px, py, seg, course.scale);
          const deltaS = cand.s - lastS;
          if (deltaS < -backTol || deltaS > fwdTol) continue;

          let cost = cand.dist;
          let headingDiff = null;
          if (ptHeading != null) {
            headingDiff = absAngleDiff(ptHeading, seg.heading);
            cost += headingWeight * (1 - Math.cos(headingDiff));
            if (headingDiff > (2 * Math.PI) / 3) cost += 60;
          }
          if (deltaS < -2) {
            cost += Math.abs(deltaS) * 1.2;
          }
          cost += 0.06 * Math.abs(deltaS - expectedDelta);

          if (cost < bestCost) {
            bestCost = cost;
            best = cand;
            best.headingDiff = headingDiff;
          }
        }

        // Fallback to global search if windowed match failed or drifted extremely far.
        if (!best || best.dist > 160) {
          const globalCand = projectPoint(p[1], p[2], course, { heading: ptHeading, headingWeight });
          if (globalCand && (!best || globalCand.dist + 35 < best.dist)) {
            best = globalCand;
          }
        }
      }

      const matched = !!best && best.dist <= maxLateral;
      if (best && best.dist <= 160) {
        lastS = best.s;
        lastTime = p[0];
      }

      result[i] = {
        s: best ? best.s : 0,
        rawS: best ? best.rawS : 0,
        d: best ? best.d : Infinity,
        segIndex: best ? best.segIndex : 0,
        heading: ptHeading != null ? ptHeading : best ? best.heading : 0,
        courseHeading: best ? best.heading : 0,
        headingDiff: best ? best.headingDiff : null,
        tx: best ? best.tx : 1,
        ty: best ? best.ty : 0,
        matched,
        time: p[0],
        lat: p[1],
        lon: p[2]
      };
    }

    return result;
  }

  // ---- Start & Finish Gate Detectors ----

  function toGatePoint(p, line) {
    return [p[0], (p[2] - line.lon) * EAST_METRES, (line.lat - p[1]) * NORTH_METRES];
  }

  function makeStartPass(points, approach, index, crossed, kind, startLine, startSite, maxLateral, clampLateral) {
    const pass = approach.map((q) => (clampLateral ? [q[0], q[1], clamp(q[2], -startLine.halfWidth, startLine.halfWidth)] : q));
    pass.bridge = startSite;
    pass.crossed = crossed;
    pass.kind = kind;
    pass.visibleFrom = pass[0][0];
    if (pass[0][0] > crossed - 8000) pass.unshift([crossed - 8000, pass[0][1], pass[0][2]]);
    let prevRaw = approach[approach.length - 1];
    for (let j = index; j < points.length; j++) {
      const raw = toGatePoint(points[j], startLine);
      if (!continuous(prevRaw, raw) || Math.abs(raw[2]) > maxLateral || raw[1] < -280) break;
      pass.push(clampLateral ? [raw[0], raw[1], clamp(raw[2], -startLine.halfWidth, startLine.halfWidth)] : raw);
      prevRaw = raw;
      if (raw[0] >= crossed + 22000) break;
    }
    return pass;
  }

  function findStartExact(points, startLine, startSite) {
    if (!points || !points.length) return null;
    const first = toGatePoint(points[0], startLine);
    const before = [];
    let lineFirst = Math.abs(first[1]) <= 0.1 && Math.abs(first[2]) <= startLine.halfWidth;
    let departure = first[0];
    let prev = null;

    for (let i = 0; i < points.length; i++) {
      const p = toGatePoint(points[i], startLine);
      if (prev && !continuous(prev, p)) {
        before.length = 0;
        lineFirst = false;
      }
      const a = before[before.length - 1];
      if (a && a[1] > 0 && p[1] <= 0 && before.some((q) => q[1] >= 2)) {
        const f = a[1] / (a[1] - p[1]);
        if (Math.abs(a[2] + f * (p[2] - a[2])) <= startLine.halfWidth) {
          return makeStartPass(points, before, i, Math.round(a[0] + f * (p[0] - a[0])), 'crossing', startLine, startSite, 24, false);
        }
      }
      if (lineFirst) {
        if (Math.abs(p[2]) > startLine.halfWidth || p[1] > 0.1) lineFirst = false;
        else if (Math.abs(p[1]) <= 0.1) departure = p[0];
        else if (p[1] <= -3) return makeStartPass(points, before, i, departure, 'lineFix', startLine, startSite, 24, false);
      }
      if ((lineFirst || p[1] > 0) && p[1] <= 70 && Math.abs(p[2]) <= 24) before.push(p);
      else before.length = 0;
      prev = p;
    }
    return null;
  }

  function findStart(points, course, options = {}) {
    if (!points || !points.length) return null;
    const startLine = options.startLine || DEFAULT_START_LINE;
    const startSite = options.site || DEFAULT_START_SITE;

    // Pass 1: exact clean crossing / lineFix (preserves exact ms regression).
    const exact = findStartExact(points, startLine, startSite);
    if (exact) return exact;

    // Pass 2: drift-resilient detection using heading alignment + expanded lateral tolerance.
    const driftHalfWidth = options.driftHalfWidth != null ? options.driftHalfWidth : 55;
    const courseStartHeading = course && course.segments.length ? course.segments[0].heading : Math.PI;
    const headings = computeTrackHeadings(points);

    const first = toGatePoint(points[0], startLine);
    const before = [];
    let lineFirst = Math.abs(first[1]) <= 15 && Math.abs(first[2]) <= driftHalfWidth;
    let departure = first[0];
    let prev = null;

    for (let i = 0; i < points.length; i++) {
      const p = toGatePoint(points[i], startLine);
      if (prev && !continuous(prev, p)) {
        before.length = 0;
        lineFirst = false;
      }
      const h = headings[i];
      const headingAligned = h == null || absAngleDiff(h, courseStartHeading) <= Math.PI / 3;

      const a = before[before.length - 1];
      if (a && a[1] > 0 && p[1] <= 0 && before.some((q) => q[1] >= 2) && headingAligned) {
        const f = a[1] / (a[1] - p[1]);
        const lateral = a[2] + f * (p[2] - a[2]);
        if (Math.abs(lateral) <= driftHalfWidth) {
          const pass = makeStartPass(
            points,
            before,
            i,
            Math.round(a[0] + f * (p[0] - a[0])),
            'crossing',
            startLine,
            startSite,
            driftHalfWidth + 15,
            true
          );
          pass.driftMatched = true;
          return pass;
        }
      }

      if (lineFirst) {
        if (Math.abs(p[2]) > driftHalfWidth || p[1] > 15) {
          lineFirst = false;
        } else if (Math.abs(p[1]) <= 0.1) {
          departure = p[0];
        } else if (p[1] <= first[1] - 3 && p[1] <= -3 && headingAligned) {
          let crossed = departure;
          if (first[1] > 0.1) {
            const dt = p[0] - first[0];
            const dx = p[1] - first[1];
            if (dx < -0.1 && dt > 0) crossed = Math.round(first[0] + ((0 - first[1]) / dx) * dt);
          }
          const approach = before.length ? before : [first];
          const pass = makeStartPass(points, approach, i, crossed, 'lineFix', startLine, startSite, driftHalfWidth + 15, true);
          pass.driftMatched = true;
          return pass;
        }
      }

      if ((lineFirst || p[1] > 0) && p[1] <= 90 && Math.abs(p[2]) <= driftHalfWidth + 15) before.push(p);
      else before.length = 0;
      prev = p;
    }

    return null;
  }

  function buildFinishPass(points, before, index, crossed, finishLine, finishSite, clampLateral) {
    const pass = before.map((q) => (clampLateral ? [q[0], q[1], clamp(q[2], -finishLine.halfWidth, finishLine.halfWidth)] : q));
    pass.bridge = finishSite;
    pass.crossed = crossed;
    const tail = crossed + 10000;
    let last = before[before.length - 1];
    for (let j = index; j < points.length; j++) {
      const q = toGatePoint(points[j], finishLine);
      if (!continuous(last, q)) break;
      if (q[0] > tail) {
        const f = (tail - last[0]) / (q[0] - last[0]);
        const z = last[2] + f * (q[2] - last[2]);
        pass.push([tail, last[1] + f * (q[1] - last[1]), clampLateral ? clamp(z, -finishLine.halfWidth, finishLine.halfWidth) : z]);
        break;
      }
      pass.push(clampLateral ? [q[0], q[1], clamp(q[2], -finishLine.halfWidth, finishLine.halfWidth)] : q);
      last = q;
      if (q[0] === tail) break;
    }
    const endPt = pass[pass.length - 1];
    if (endPt[0] < tail) pass.push([tail, endPt[1], endPt[2]]);
    return pass;
  }

  function findFinishExact(points, finishLine, finishSite) {
    if (!points || !points.length) return null;
    const before = [];
    let previous = null;
    for (let i = 0; i < points.length; i++) {
      const p = toGatePoint(points[i], finishLine);
      if (previous && !continuous(previous, p)) before.length = 0;
      const a = before[before.length - 1];
      if (a && a[1] > 0 && p[1] <= 0) {
        const fraction = a[1] / (a[1] - p[1]);
        const lateral = a[2] + fraction * (p[2] - a[2]);
        if (Math.abs(lateral) <= finishLine.halfWidth && before.some((v) => v[1] >= 6)) {
          const crossed = Math.round(a[0] + fraction * (p[0] - a[0]));
          return buildFinishPass(points, before, i, crossed, finishLine, finishSite, false);
        }
      }
      if (p[1] > 0 && p[1] <= 70 && Math.abs(p[2]) <= 24) before.push(p);
      else before.length = 0;
      previous = p;
    }
    return null;
  }

  function findFinish(points, course, options = {}) {
    if (!points || !points.length) return null;
    const finishLine = options.finishLine || DEFAULT_FINISH_LINE;
    const finishSite = options.site || DEFAULT_FINISH_SITE;

    // Pass 1: exact clean crossing (preserves exact ms regression).
    const exact = findFinishExact(points, finishLine, finishSite);
    if (exact) return exact;

    // Pass 2: drift-resilient finish detection using heading alignment + expanded lateral tolerance.
    const driftHalfWidth = options.driftHalfWidth != null ? options.driftHalfWidth : 55;
    const courseEndHeading =
      course && course.segments.length ? course.segments[course.segments.length - 1].heading : Math.PI;
    const headings = computeTrackHeadings(points);

    const before = [];
    let previous = null;
    for (let i = 0; i < points.length; i++) {
      const p = toGatePoint(points[i], finishLine);
      if (previous && !continuous(previous, p)) before.length = 0;
      const a = before[before.length - 1];
      const h = headings[i];
      const headingAligned = h == null || absAngleDiff(h, courseEndHeading) <= Math.PI / 3;

      if (a && a[1] > 0 && p[1] <= 0 && headingAligned) {
        const fraction = a[1] / (a[1] - p[1]);
        const lateral = a[2] + fraction * (p[2] - a[2]);
        if (Math.abs(lateral) <= driftHalfWidth && before.some((v) => v[1] >= 6)) {
          const crossed = Math.round(a[0] + fraction * (p[0] - a[0]));
          const pass = buildFinishPass(points, before, i, crossed, finishLine, finishSite, true);
          pass.driftMatched = true;
          return pass;
        }
      }
      if (p[1] > 0 && p[1] <= 90 && Math.abs(p[2]) <= driftHalfWidth + 15) before.push(p);
      else before.length = 0;
      previous = p;
    }

    return null;
  }

  // ---- Bridge Passage Detector ----

  function ensureBridgeGeom(bridge) {
    if (bridge.axis != null && bridge.length != null && bridge.dx != null && bridge.dz != null) return;
    const deck = bridge.deck;
    bridge.legs = deck.slice(1).map(([x, z], i) => Math.hypot(x - deck[i][0], z - deck[i][1]));
    bridge.length = bridge.legs.reduce((sum, n) => sum + n, 0);
    bridge.dx = deck[deck.length - 1][0] - deck[0][0];
    bridge.dz = deck[deck.length - 1][1] - deck[0][1];
    bridge.axis = Math.hypot(bridge.dx, bridge.dz);
  }

  function findPassages(points, bridge, course, options = {}) {
    if (!points || !points.length || !bridge) return [];
    ensureBridgeGeom(bridge);

    const bridgeHeading = Math.atan2(-bridge.dz, bridge.dx);
    const maxHeadingDiff = options.maxHeadingDiff != null ? options.maxHeadingDiff : (75 * Math.PI) / 180;
    const driftTol = Math.max(bridge.tolerance, options.driftTolerance != null ? options.driftTolerance : 65);
    const headings = computeTrackHeadings(points);

    let bridgeS0 = null;
    let bridgeS1 = null;
    let matched = options.matched || null;
    if (course) {
      const startLat = bridge.lat - bridge.deck[0][1] / NORTH_METRES;
      const startLon = bridge.lon + bridge.deck[0][0] / EAST_METRES;
      const endLat = bridge.lat - bridge.deck[bridge.deck.length - 1][1] / NORTH_METRES;
      const endLon = bridge.lon + bridge.deck[bridge.deck.length - 1][0] / EAST_METRES;
      const p0 = projectPoint(startLat, startLon, course, { heading: bridgeHeading });
      const p1 = projectPoint(endLat, endLon, course, { heading: bridgeHeading });
      if (p0 && p1 && p1.s > p0.s + 10) {
        bridgeS0 = p0.s;
        bridgeS1 = p1.s;
      }
      if (!matched) matched = matchTrack(points, course);
    }

    const result = [];
    let group = [];

    function finishGroup() {
      if (group.length >= 2 && group[group.length - 1][1] - group[0][1] > 8) {
        group.bridge = bridge;
        result.push(group);
      }
      group = [];
    }

    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const x = (p[2] - bridge.lon) * EAST_METRES - bridge.deck[0][0];
      const z = (bridge.lat - p[1]) * NORTH_METRES - bridge.deck[0][1];
      const along = (bridge.dx * x + bridge.dz * z) / bridge.axis;
      const across = (bridge.dz * x - bridge.dx * z) / bridge.axis;
      const h = headings[i];
      const headingOk = h == null || absAngleDiff(h, bridgeHeading) <= maxHeadingDiff;

      let m = null;
      if (headingOk && along >= 0 && along <= bridge.axis && Math.abs(across) <= bridge.tolerance) {
        m = (along / bridge.axis) * bridge.length;
      } else if (
        matched &&
        bridgeS0 != null &&
        matched[i].s >= bridgeS0 &&
        matched[i].s <= bridgeS1 &&
        Math.abs(matched[i].d) <= driftTol &&
        (h == null || absAngleDiff(h, bridgeHeading) <= Math.PI / 3)
      ) {
        m = clamp((matched[i].s - bridgeS0) / (bridgeS1 - bridgeS0), 0, 1) * bridge.length;
      } else if (
        headingOk &&
        along >= 0 &&
        along <= bridge.axis &&
        Math.abs(across) <= driftTol &&
        (h == null || absAngleDiff(h, bridgeHeading) <= Math.PI / 3)
      ) {
        m = (along / bridge.axis) * bridge.length;
      }

      if (group.length && (m === null || p[0] - group[group.length - 1][0] > 15000)) finishGroup();
      if (m !== null) group.push([p[0], m]);
    }
    finishGroup();
    return result;
  }

  // ---- Hangzhou South Rd Turnaround Detector ----

  function hangzhouTurnExact(runner, index) {
    const points = runner.points;
    if (!points || points.length < 3) return null;
    const [from, to] = raceWindow(runner);
    let group = [];

    function inspect() {
      if (group.length < 3) return null;
      const tip = group.reduce((best, p) => (p[1] < best[1] ? p : best));
      const entry = trackStep(group[0], tip);
      const exit = trackStep(tip, group[group.length - 1]);
      if (
        trackStep(HANGZHOU_CENTER, tip).length > 80 ||
        entry.length < 12 ||
        exit.length < 12 ||
        entry.dy / entry.length > -0.65 ||
        exit.dy / exit.length < 0.65 ||
        (entry.dx * exit.dx + entry.dy * exit.dy) / (entry.length * exit.length) > -0.7
      ) {
        return null;
      }
      return {
        kind: 'turn',
        index,
        time: tip[0],
        origin: tip,
        heading: [entry.dx / entry.length, entry.dy / entry.length],
        from: Math.max(group[0][0], tip[0] - 8000),
        to: Math.min(group[group.length - 1][0], tip[0] + 8000),
        label: '金華街口以南'
      };
    }

    for (const point of points) {
      const near = point[0] >= from && point[0] <= to && trackStep(HANGZHOU_CENTER, point).length <= 110;
      const step = group.length ? trackStep(group[group.length - 1], point) : null;
      if (!near || (step && (step.seconds <= 0 || step.seconds > 15 || step.length > 12 * step.seconds + 3))) {
        const event = inspect();
        if (event) return event;
        group = [];
      }
      if (near) group.push(point);
    }
    return inspect();
  }

  function hangzhouTurn(runner, index, course, options = {}) {
    if (!runner || !runner.points || runner.points.length < 3) return null;

    // Pass 1: exact detection for clean tracks.
    const exact = hangzhouTurnExact(runner, index);
    if (exact) return exact;

    // Pass 2: drift- and jitter-resilient detection using wider radius + smoothed tip + Frenet check.
    const points = runner.points;
    const [from, to] = raceWindow(runner);
    const radius = options.radius != null ? options.radius : 155;
    let group = [];

    function inspectDrift() {
      if (group.length < 3) return null;
      // Smooth latitude with a 3-point window to resist single-point GPS spikes.
      let bestIdx = 0;
      let bestLat = Infinity;
      for (let k = 0; k < group.length; k++) {
        const prevLat = k > 0 ? group[k - 1][1] : group[k][1];
        const nextLat = k < group.length - 1 ? group[k + 1][1] : group[k][1];
        const smoothed = (prevLat + 2 * group[k][1] + nextLat) / 4;
        if (smoothed < bestLat) {
          bestLat = smoothed;
          bestIdx = k;
        }
      }
      const tip = group[bestIdx];
      if (trackStep(HANGZHOU_CENTER, tip).length > 120) return null;

      // Average entry/exit endpoints over first/last few points to suppress jitter.
      const entryStart = group[0];
      const exitEnd = group[group.length - 1];
      const entry = trackStep(entryStart, tip);
      const exit = trackStep(tip, exitEnd);
      if (entry.length < 12 || exit.length < 12) return null;

      const inNy = entry.dy / entry.length;
      const outNy = exit.dy / exit.length;
      const dot = (entry.dx * exit.dx + entry.dy * exit.dy) / (entry.length * exit.length);
      if (inNy > -0.45 || outNy < 0.45 || dot > -0.5) return null;

      return {
        kind: 'turn',
        index,
        time: tip[0],
        origin: tip,
        heading: [entry.dx / entry.length, entry.dy / entry.length],
        from: Math.max(group[0][0], tip[0] - 8000),
        to: Math.min(group[group.length - 1][0], tip[0] + 8000),
        label: '金華街口以南',
        driftMatched: true
      };
    }

    for (const point of points) {
      const near = point[0] >= from && point[0] <= to && trackStep(HANGZHOU_CENTER, point).length <= radius;
      const dt = group.length ? (point[0] - group[group.length - 1][0]) / 1000 : 0;
      if (!near || (group.length && (dt <= 0 || dt > 15))) {
        const event = inspectDrift();
        if (event) return event;
        group = [];
      }
      if (near) group.push(point);
    }
    return inspectDrift();
  }

  // ---- Dual-Runner Overtaking Detector ----

  function passingMomentsFallback(list, i, j) {
    const p = list[i].points;
    const q = list[j].points;
    const wi = raceWindow(list[i]);
    const wj = raceWindow(list[j]);
    const events = [];
    let a = 1;
    let b = 1;
    let side = 0;
    let crossing = null;
    let lastEnd = null;
    let sideAt = null;

    while (a < p.length && b < q.length) {
      const p0 = p[a - 1];
      const p1 = p[a];
      const q0 = q[b - 1];
      const q1 = q[b];
      if (p1[0] <= q1[0]) a++;
      if (q1[0] <= p1[0]) b++;
      const left = Math.max(p0[0], q0[0], wi[0], wj[0]);
      const right = Math.min(p1[0], q1[0], wi[1], wj[1]);
      if (left >= right) continue;
      const u = trackStep(p0, p1);
      const v = trackStep(q0, q1);
      if (left !== lastEnd) {
        side = 0;
        crossing = null;
      }
      lastEnd = null;
      if (u.seconds > 15 || v.seconds > 15 || u.length < 0.1 || v.length < 0.1 || u.length > 12 * u.seconds + 3 || v.length > 12 * v.seconds + 3) {
        continue;
      }
      if ((u.dx * v.dx + u.dy * v.dy) / (u.length * v.length) < 0.85) continue;
      const tx = u.dx / u.length + v.dx / v.length;
      const ty = u.dy / u.length + v.dy / v.length;
      const n = Math.hypot(tx, ty);
      const separation = (t) => {
        const f = (t - p0[0]) / (p1[0] - p0[0]);
        const g = (t - q0[0]) / (q1[0] - q0[0]);
        const x = (p0[2] - q0[2]) * EAST_METRES + f * u.dx - g * v.dx;
        const y = (p0[1] - q0[1]) * NORTH_METRES + f * u.dy - g * v.dy;
        return Math.hypot(x, y) <= 55 && Math.abs(x * ty - y * tx) / n <= 12 ? (x * tx + y * ty) / n : null;
      };
      const before = separation(left);
      const after = separation(right);
      if (before == null || after == null) continue;
      lastEnd = right;
      if (!side && Math.abs(before) >= 5) {
        side = Math.sign(before);
        sideAt = left;
      }
      if (side && side * before >= 0 && side * after <= 0 && before !== after) {
        crossing = Math.round(left + ((right - left) * before) / (before - after));
      }
      if (Math.abs(after) < 5) continue;
      const next = Math.sign(after);
      if (side && next !== side && crossing != null) {
        const index = next > 0 ? i : j;
        const other = next > 0 ? j : i;
        events.push({
          kind: 'pass',
          time: crossing,
          index,
          other,
          from: sideAt,
          to: right,
          heading: [tx / n, ty / n],
          label: '超越' + list[other].name
        });
      }
      side = next;
      sideAt = right;
      crossing = null;
    }
    return events;
  }

  function getMatchedTrack(runner, course) {
    if (runner._matched && runner._matchedCourse === course && runner._matchedLength === runner.points.length) {
      return runner._matched;
    }
    const matched = matchTrack(runner.points, course);
    runner._matched = matched;
    runner._matchedCourse = course;
    runner._matchedLength = runner.points.length;
    return matched;
  }

  function passingMoments(list, i, j, course, options = {}) {
    if (!course) return passingMomentsFallback(list, i, j);

    const p = list[i].points;
    const q = list[j].points;
    if (!p || !q || p.length < 2 || q.length < 2) return [];

    const mp = options.matchedI || getMatchedTrack(list[i], course);
    const mq = options.matchedJ || getMatchedTrack(list[j], course);
    const wi = raceWindow(list[i]);
    const wj = raceWindow(list[j]);

    const maxHeadingDiff = options.maxHeadingDiff != null ? options.maxHeadingDiff : Math.PI / 3; // 60 deg
    const maxLateral = options.maxLateral != null ? options.maxLateral : 65;
    const maxLateralSep = options.maxLateralSep != null ? options.maxLateralSep : 85;
    const maxAlongSep = options.maxAlongSep != null ? options.maxAlongSep : 60;
    const threshold = options.threshold != null ? options.threshold : 5;

    const events = [];
    let a = 1;
    let b = 1;
    let side = 0;
    let crossing = null;
    let lastEnd = null;
    let sideAt = null;

    while (a < p.length && b < q.length) {
      const a0 = a - 1;
      const a1 = a;
      const b0 = b - 1;
      const b1 = b;
      const p0 = p[a0];
      const p1 = p[a1];
      const q0 = q[b0];
      const q1 = q[b1];
      if (p1[0] <= q1[0]) a++;
      if (q1[0] <= p1[0]) b++;

      const left = Math.max(p0[0], q0[0], wi[0], wj[0]);
      const right = Math.min(p1[0], q1[0], wi[1], wj[1]);
      if (left >= right) continue;

      if (lastEnd != null && left - lastEnd > 15000) {
        side = 0;
        crossing = null;
      }

      const dtP = (p1[0] - p0[0]) / 1000;
      const dtQ = (q1[0] - q0[0]) / 1000;
      if (dtP <= 0 || dtP > 15 || dtQ <= 0 || dtQ > 15) continue;

      const mp0 = mp[a0];
      const mp1 = mp[a1];
      const mq0 = mq[b0];
      const mq1 = mq[b1];

      // Both runners must be reasonably close to the course centerline.
      if (
        Math.abs(mp0.d) > maxLateral ||
        Math.abs(mp1.d) > maxLateral ||
        Math.abs(mq0.d) > maxLateral ||
        Math.abs(mq1.d) > maxLateral
      ) {
        continue;
      }

      // Check progress speed along course (prevent teleport jumps, allow mild GPS jitter).
      const dsP = mp1.rawS - mp0.rawS;
      const dsQ = mq1.rawS - mq0.rawS;
      if (Math.abs(dsP) > 16 * dtP + 25 || Math.abs(dsQ) > 16 * dtQ + 25) continue;

      // Same-direction check using matched course headings.
      const hP = mp1.courseHeading;
      const hQ = mq1.courseHeading;
      if (absAngleDiff(hP, hQ) >= maxHeadingDiff) continue;

      const tx = mp1.tx + mq1.tx;
      const ty = mp1.ty + mq1.ty;
      const n = Math.hypot(tx, ty);
      if (n < 1e-6) continue;

      const separation = (t) => {
        const f = (t - p0[0]) / (p1[0] - p0[0]);
        const g = (t - q0[0]) / (q1[0] - q0[0]);
        const sP = mp0.rawS + f * dsP;
        const sQ = mq0.rawS + g * dsQ;
        const dP = mp0.d + f * (mp1.d - mp0.d);
        const dQ = mq0.d + g * (mq1.d - mq0.d);
        const alongDiff = sP - sQ;
        if (Math.abs(alongDiff) > maxAlongSep || Math.abs(dP - dQ) > maxLateralSep) return null;
        return alongDiff;
      };

      const before = separation(left);
      const after = separation(right);
      if (before == null || after == null) continue;

      lastEnd = right;
      if (!side && Math.abs(before) >= threshold) {
        side = Math.sign(before);
        sideAt = left;
      }
      if (side && side * before >= 0 && side * after <= 0 && before !== after) {
        crossing = Math.round(left + ((right - left) * before) / (before - after));
      }
      if (Math.abs(after) < threshold) continue;

      const next = Math.sign(after);
      if (side && next !== side && crossing != null) {
        const index = next > 0 ? i : j;
        const other = next > 0 ? j : i;
        const prevEvt = events[events.length - 1];
        if (!prevEvt || crossing - prevEvt.time > 20000 || prevEvt.index !== index) {
          events.push({
            kind: 'pass',
            time: crossing,
            index,
            other,
            from: sideAt,
            to: right,
            heading: [tx / n, ty / n],
            label: '超越' + list[other].name
          });
        }
      }
      side = next;
      sideAt = right;
      crossing = null;
    }

    return events;
  }

  // Match in both directions for replay. A nearest-segment switch on a bend
  // must not move the athlete tens of metres in a single stride. Keep raw
  // projections for lateral confidence, timing lines and overtake detection.
  function raceProgress(points, course, start, finish) {
    const fixes = matchTrack(points, course);
    const speedBound = new Float64Array(fixes.length);
    const forward = new Float64Array(fixes.length);
    const total = course.totalMeters;
    for (let i=0;i<fixes.length;i++) {
      const f=fixes[i];
      if (f.time<=start) f.s=0;
      if (Number.isFinite(finish) && f.time>=finish) f.s=total;
      if (!i || !f.matched || !fixes[i-1].matched || !continuousLatLon(points[i-1],points[i])) {
        f.breakBefore=true;
        forward[i]=f.s;
        continue;
      }
      const step=trackStep(points[i-1],points[i]);
      speedBound[i]=Math.min(step.seconds*10,step.length*1.45);
      forward[i]=clamp(f.s,forward[i-1],forward[i-1]+speedBound[i]);
    }
    let backward=0;
    for(let i=fixes.length-1;i>=0;i--){
      const f=fixes[i], next=fixes[i+1];
      backward=!next||next.breakBefore?f.s:clamp(f.s,backward-speedBound[i+1],backward);
      f.s=(forward[i]+backward)/2;
    }
    return fixes;
  }

  const MapMatcher = {
    raceProgress,
    createCourse,
    matchTrack,
    projectPoint,
    findStart,
    findFinish,
    findPassages,
    hangzhouTurn,
    passingMoments
  };

  if (typeof globalThis !== 'undefined') {
    globalThis.MapMatcher = MapMatcher;
  } else if (root) {
    root.MapMatcher = MapMatcher;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = MapMatcher;
  }
})(typeof self !== 'undefined' ? self : this);
