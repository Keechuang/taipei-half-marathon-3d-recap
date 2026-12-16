// Editorial durations are screen seconds. Segment from/to always use the watch clock.
globalThis.PersonalFilmPlan = (() => {
  const fps = 30;
  const frameLimit = 119 * fps;
  const targetMaxFrames = 100 * fps;
  const maxGapMs = 15 * 60 * 1000;
  const bridgeHalfWindowMs = 30 * 1000;

  function isLandmark(part, runner) {
    return (part.pass && part.pass !== runner.startPass && part.pass !== runner.finish) ||
      ['poi', 'turn'].includes(part.event?.kind);
  }

  function create(runner, owner) {
    const points = runner.points;
    if (!points?.length) throw new Error('個人影片需要至少一筆定位');
    const first = points[0][0], last = points[points.length - 1][0];
    const intro = {phase: 'intro', desiredSeconds: 8, minSeconds: 8, floorSeconds: 6, frames: 8 * fps, from: first, to: first};
    const outro = {phase: 'outro', desiredSeconds: 7, minSeconds: 7, floorSeconds: 6, frames: 7 * fps, from: last, to: last};
    const scenes = [];
    const usedParts = new Set();
    const startLeadMs = 8000;
    const finishTailMs = 7500;
    const minStart = runner.startPass?.crossed != null ? Math.min(first, runner.startPass.crossed - startLeadMs) : first;
    const maxEnd = runner.finish?.crossed != null ? Math.max(last, runner.finish.crossed + finishTailMs) : last;
    const candidates = (runner.clips ?? []).flatMap(clip => clip.parts).filter(part =>
      part.owner === owner && Number.isFinite(part.from) && Number.isFinite(part.to) &&
      part.to > minStart && part.from < maxEnd && part.to > part.from);

    // Keep the instant being featured if an adjacent higher-priority shot takes
    // some of its approach or departure. A duel keeps its whole source interval.
    function reserve(part, {desiredSeconds, minSeconds, floorSeconds = Math.max(3, minSeconds - 2), kind = 'scene'}) {
      if (usedParts.has(part)) return false;
      const limitStart = part.pass && part.pass === runner.startPass ? minStart : first;
      const limitEnd = part.pass && part.pass === runner.finish ? maxEnd : last;
      let from = Math.max(limitStart, part.from), to = Math.min(limitEnd, part.to);
      const instant = part.event?.time ?? part.pass?.crossed ?? (from + to) / 2;
      if (instant < from || instant > to) return false;
      for (const scene of scenes) {
        if (from >= scene.to || to <= scene.from) continue;
        if (part.event?.kind === 'pass') return false;
        if (scene.to <= instant) from = Math.max(from, scene.to);
        else if (scene.from >= instant) to = Math.min(to, scene.from);
        else return false;
      }
      if (to <= from) return false;
      usedParts.add(part);
      const clip = {from, to, parts: [part]};
      scenes.push({
        phase: 'scene',
        kind,
        desiredSeconds,
        minSeconds,
        floorSeconds,
        frames: Math.round(desiredSeconds * fps),
        from,
        to,
        clip,
        event: part.event
      });
      return true;
    }

    // 1. Overtakes: feature up to two distinct peers first; a later rematch can fill the second slot.
    const duels = candidates.filter(p => p.event?.kind === 'pass').sort((a, b) => a.from - b.from);
    const peers = new Set();
    let duelCount = 0;
    for (const rematch of [false, true]) {
      for (const part of duels) {
        if (duelCount >= 2) break;
        if (peers.has(part.event.other) !== rematch) continue;
        if (!reserve(part, {desiredSeconds: 11, minSeconds: 8, floorSeconds: 5, kind: 'duel'})) continue;
        peers.add(part.event.other);
        duelCount++;
      }
    }

    // 2. Start & finish gates.
    for (const [pass, spec] of [
      [runner.startPass, {desiredSeconds: 12, minSeconds: 8, floorSeconds: 6, kind: 'gate'}],
      [runner.finish, {desiredSeconds: 13, minSeconds: 9, floorSeconds: 7, kind: 'gate'}]
    ]) {
      if (!pass) continue;
      const part = candidates.find(p => p.pass === pass);
      if (part) reserve(part, spec);
    }

    // 3. Featured 15km water station if present.
    const station = candidates.find(p => p.event?.site?.id === 'water15');
    if (station) reserve(station, {desiredSeconds: 10, minSeconds: 6, floorSeconds: 4, kind: 'landmark'});

    // 4. Personal peaks (heart rate, fastest pace, steepest grade), up to 2.
    let metrics = 0;
    for (const kind of ['heart', 'speed', 'grade']) {
      const part = candidates.find(p => p.event?.kind === kind);
      if (part && reserve(part, {desiredSeconds: 7, minSeconds: 5, floorSeconds: 3, kind: 'metric'}) && ++metrics === 2) break;
    }

    // 5. Space representative landmarks across the recorded route (target at least 3 landmarks total).
    const sites = candidates.filter(p => isLandmark(p, runner));
    for (const fraction of [0.2, 0.5, 0.8]) {
      const target = first + fraction * (last - first);
      const distance = p => Math.abs((p.event?.time ?? (p.from + p.to) / 2) - target);
      sites.sort((a, b) => distance(a) - distance(b));
      for (const part of sites) {
        if (reserve(part, {desiredSeconds: 8, minSeconds: 5, floorSeconds: 3, kind: 'landmark'})) break;
      }
    }

    // 6. Without a start/finish gate, show recorded start / last fix.
    function recordedEdge(atStart) {
      const i = atStart ? 0 : points.length - 1;
      const direction = atStart ? 1 : -1;
      let j = i;
      while (points[j + direction] &&
             Math.abs(points[j + direction][0] - points[j][0]) <= 15000 &&
             Math.abs(points[j][0] - points[i][0]) < 6000) j += direction;
      let from = atStart ? first : Math.max(points[j][0], last - 6000);
      let to = atStart ? Math.min(points[j][0], first + 6000) : last;
      for (const scene of scenes) {
        if (from > scene.to || to < scene.from) continue;
        if (atStart) to = Math.min(to, scene.from);
        else from = Math.max(from, scene.to);
      }
      if (to < from || (to === from && scenes.some(s => from >= s.from && from <= s.to))) return;
      const desiredSeconds = atStart ? 5 : 6;
      const minSeconds = atStart ? 3 : 4;
      const clip = {from, to, parts: [], overview: atStart ? '開始紀錄' : '最後定位'};
      scenes.push({
        phase: 'scene',
        kind: 'edge',
        desiredSeconds,
        minSeconds,
        floorSeconds: 3,
        frames: desiredSeconds * fps,
        from,
        to,
        clip
      });
    }
    if (last > first) {
      if (!runner.startPass) recordedEdge(true);
      if (!runner.finish) recordedEdge(false);
    }

    // 7. Enforce <= 15-minute real-time gap between consecutive scenes.
    // Prefer unused landmarks/events inside the gap (greedy farthest reachable within 15 min,
    // falling back to minimax split); if no candidate fits, insert panoramic route-progress bridges.
    function findGapCandidate(gapStart, gapEnd) {
      const inside = candidates.filter(p =>
        !usedParts.has(p) &&
        p.event?.kind !== 'pass' &&
        p.from > gapStart && p.to < gapEnd);
      if (!inside.length) return null;
      const reachable = inside.filter(p => p.from - gapStart <= maxGapMs);
      if (reachable.length) {
        reachable.sort((a, b) => {
          const score = p => (gapEnd - p.to) - (isLandmark(p, runner) ? 30000 : 0);
          return score(a) - score(b);
        });
        return reachable[0];
      }
      inside.sort((a, b) => {
        const worst = p => Math.max(p.from - gapStart, gapEnd - p.to) - (isLandmark(p, runner) ? 30000 : 0);
        return worst(a) - worst(b);
      });
      return inside[0];
    }

    function insertBridge(gapStart, gapEnd) {
      const gap = gapEnd - gapStart;
      const needed = Math.max(1, Math.ceil(gap / maxGapMs) - 1);
      const step = gap / (needed + 1);
      const target = gapStart + step;
      const minCenter = gapStart + 1000;
      const maxCenter = Math.min(gapEnd - 1000, gapStart + maxGapMs);
      let center = Math.max(minCenter, Math.min(maxCenter, target));

      // Snap to an actual recorded GPS timestamp near target when available,
      // without violating the 15-minute bound on the left or wasting a bridge slot on the right.
      const slack = Math.min(step * 0.25, 2 * 60 * 1000);
      const lo = Math.max(minCenter, target - slack);
      const hi = Math.min(maxCenter, target + slack);
      let bestPoint = null, bestDist = Infinity;
      for (const pt of points) {
        const t = pt[0];
        if (t < lo) continue;
        if (t > hi) break;
        const d = Math.abs(t - target);
        if (d < bestDist) { bestDist = d; bestPoint = t; }
      }
      if (bestPoint !== null) center = bestPoint;

      const from = Math.max(gapStart + 1000, Math.min(gapEnd - 1000, Math.round(center - bridgeHalfWindowMs)));
      const to = Math.max(from, Math.min(gapEnd - 1000, Math.round(center + bridgeHalfWindowMs)));
      if (from <= gapStart || to >= gapEnd) return false;
      scenes.push({
        phase: 'scene',
        kind: 'bridge',
        desiredSeconds: 4,
        minSeconds: 3,
        floorSeconds: 2,
        frames: 4 * fps,
        from,
        to,
        clip: {from, to, parts: [], overview: '賽道推進'}
      });
      return true;
    }

    scenes.sort((a, b) => a.from - b.from);
    let safety = 0;
    while (safety++ < 64) {
      let split = false;
      for (let i = 0; i < scenes.length - 1; i++) {
        const gapStart = scenes[i].to;
        const gapEnd = scenes[i + 1].from;
        if (gapEnd - gapStart <= maxGapMs) continue;
        const cand = findGapCandidate(gapStart, gapEnd);
        if (cand && reserve(cand, {
          desiredSeconds: isLandmark(cand, runner) ? 7 : 6,
          minSeconds: 4,
          floorSeconds: 3,
          kind: isLandmark(cand, runner) ? 'landmark' : 'metric'
        })) {
          scenes.sort((a, b) => a.from - b.from);
          split = true;
          break;
        }
        if (insertBridge(gapStart, gapEnd)) {
          scenes.sort((a, b) => a.from - b.from);
          split = true;
          break;
        }
      }
      if (!split) break;
    }

    // 8. Fit screen durations to the 90–100s editorial target and strict 119s hard ceiling.
    const allSegments = [intro, ...scenes, outro];
    function fitDurations(budgetFrames, useFloor) {
      const current = allSegments.reduce((sum, s) => sum + s.frames, 0);
      if (current <= budgetFrames) return;
      const mins = allSegments.map(s => Math.round((useFloor ? s.floorSeconds : s.minSeconds) * fps));
      const minTotal = mins.reduce((sum, m) => sum + m, 0);
      const flexTotal = allSegments.reduce((sum, s, i) => sum + Math.max(0, s.frames - mins[i]), 0);
      if (flexTotal <= 0) return;
      if (minTotal >= budgetFrames) {
        allSegments.forEach((s, i) => { s.frames = Math.min(s.frames, mins[i]); });
        return;
      }
      const keepRatio = (budgetFrames - minTotal) / flexTotal;
      allSegments.forEach((s, i) => {
        const flex = Math.max(0, s.frames - mins[i]);
        s.frames = mins[i] + Math.floor(flex * keepRatio);
      });
    }

    fitDurations(targetMaxFrames, false);
    if (allSegments.reduce((sum, s) => sum + s.frames, 0) > frameLimit) {
      fitDurations(frameLimit, true);
    }
    // Final strict clamp if an extreme multi-hour track still exceeds frameLimit.
    let totalFrames = allSegments.reduce((sum, s) => sum + s.frames, 0);
    if (totalFrames > frameLimit) {
      const scale = frameLimit / totalFrames;
      for (const s of allSegments) s.frames = Math.max(fps, Math.floor(s.frames * scale));
      totalFrames = allSegments.reduce((sum, s) => sum + s.frames, 0);
      for (let i = allSegments.length - 1; totalFrames > frameLimit && i >= 0; i--) {
        const cut = Math.min(totalFrames - frameLimit, Math.max(0, allSegments[i].frames - 1));
        allSegments[i].frames -= cut;
        totalFrames -= cut;
      }
    }

    const segments = allSegments.map(({phase, frames, from, to, clip, event}) => {
      const out = {phase, frames, from, to};
      if (clip) out.clip = clip;
      if (event !== undefined) out.event = event;
      return out;
    });
    return {segments, totalFrames};
  }

  return {create, maxGapMs};
})();
