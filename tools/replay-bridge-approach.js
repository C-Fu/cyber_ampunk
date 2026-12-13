// Offline replay of a recorded bridge approach (23-05/23-06 diagnosis): projects
// the probe samples of builds/18-drive-route/bridge.json onto the recorded deck
// frame and re-applies the REAL entry rule (dwellEntryHold / dwellAlignDecision)
// and the REAL dwellSpan contract, so "could any honest entry rule have started
// on this trajectory?" is answered from the artifact instead of from a guess.
// It sweeps a lateral-tightening grid to find the smallest earlier convergence
// that would make a start feasible, projects the span from that start inside the
// real 18 s dwell window, and compares the recorded waypoint-chase bearing with
// the per-sample deck axis aim (t + 0.2) and the proposed wide aim (t + 0.08
// while more than half the proof band off axis, else t + 0.2).
// Usage: node tools/replay-bridge-approach.js builds/18-drive-route/bridge.json
// Prints exactly one JSON line; exit 0 (a failed replay is data, not an error).
const fs = require('node:fs');
const path = require('node:path');
const {
  deckFrame,
  pointAtFraction,
  dwellEntryHold,
  dwellAlignDecision,
  dwellSpan,
  DWELL_ALIGN,
  DWELL_ENTRY,
} = require('../toolkit/lib/drive-route.js');

// The controlled dwell window is owned by verify.js (DRIVE_ROUTE_DWELL_MS =
// 18000): sampling stops once the dwell has run that long, so a projection may
// only count rows inside it.
const DWELL_WINDOW_MS = 18000;
// The feasible-start sweep: how much earlier lateral convergence (metres,
// uniformly tightened toward the centreline) would the entry rule need?
const SWEEP_STEP_M = 0.01;
const SWEEP_MAX_M = 2;

const round = (v, n) => (v === null || v === undefined || !Number.isFinite(v) ? v : Math.round(v * 10 ** n) / 10 ** n);
const wrapDeg = (deg) => ((deg + 180) % 360 + 360) % 360 - 180;

function main() {
  const file = process.argv[2];
  if (!file) throw new Error('usage: node tools/replay-bridge-approach.js <probe.json>');
  const probe = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));
  const deck = probe.deck;
  if (!deck || !Array.isArray(deck.start) || !Array.isArray(deck.end)) throw new Error('probe has no deck frame');
  const points = [deck.start, deck.end];
  const frame = deckFrame(points);

  // The dwellSpan contract's projection: the deck is one segment, so t is the
  // clamped along-track fraction and the distance is to that clamped point.
  const project = (pos) => {
    const vx = pos[0] - frame.start[0];
    const vz = pos[1] - frame.start[1];
    const along = vx * frame.dir[0] + vz * frame.dir[1];
    const lateral = vx * frame.dir[1] - vz * frame.dir[0];
    const t = Math.max(0, Math.min(1, along / frame.lengthM));
    const cx = frame.start[0] + frame.dir[0] * t * frame.lengthM;
    const cz = frame.start[1] + frame.dir[1] * t * frame.lengthM;
    return { along, lateral, t, distance: Math.hypot(pos[0] - cx, pos[1] - cz) };
  };

  // The deck phase starts when the follower's waypoint index reaches the first
  // ordered deck waypoint (recorded in each sample as `waypoint`).
  const rows = [];
  for (const s of probe.samples || []) {
    if (!s || !Array.isArray(s.pos) || s.waypoint === null || s.waypoint === undefined) continue;
    if (s.waypoint < probe.deckStartIdx) continue;
    rows.push({ s, ...project(s.pos), headingErr: wrapDeg(s.headingDeg - frame.bearingDeg) });
  }

  // Replay the entry rule exactly as verify.js applies it per deck sample: a
  // 3-deep trailing window feeds dwellEntryHold, then dwellAlignDecision.
  const recent = [];
  let firstInBand = null;
  let firstEntryHold = null;
  let firstStart = null;
  for (const r of rows) {
    recent.push({ pos: [r.s.pos[0], r.s.pos[1]], lateralM: r.lateral });
    while (recent.length > 3) recent.shift();
    const entry = dwellEntryHold(recent, { alongTrackM: r.along });
    const align = dwellAlignDecision({
      t: r.t,
      lateralM: r.lateral,
      headingErrorDeg: r.headingErr,
      attempts: 0,
      entry: { alongTrackM: r.along, recent: recent.slice() },
    });
    if (firstInBand === null && r.along >= 0 && Math.abs(r.lateral) <= DWELL_ALIGN.maxLateralM) firstInBand = r;
    if (firstEntryHold === null && entry.hold === true) firstEntryHold = r;
    if (firstStart === null && align.start === true) firstStart = r;
  }

  // One projection helper: from the given row on, the rows count as dwell
  // samples for at most DWELL_WINDOW_MS of tMs, fed through the real dwellSpan
  // contract over the 8 m proof band.
  const projectFrom = (index) => {
    const startMs = rows[index].s.tMs;
    const window = rows
      .slice(index)
      .filter((r) => r.s.tMs - startMs <= DWELL_WINDOW_MS)
      .map((r) => ({ pos: r.s.pos, dwell: true }));
    const span = dwellSpan(window, points, 8);
    return { span: span.span, bestRun: span.bestRun, windowSamples: span.windowSamples, direction: span.direction };
  };

  // Feasible-start sweep: tighten every row's |lateral| toward zero by delta
  // (sign preserved) and re-run the REAL entry rule; the first delta at which a
  // row inside the deck-start window holds is the required earlier convergence.
  const sweepFeasibleStart = () => {
    for (let step = 0; step * SWEEP_STEP_M <= SWEEP_MAX_M + 1e-9; step++) {
      const delta = step * SWEEP_STEP_M;
      const trailing = [];
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const sign = Math.sign(r.lateral);
        const shifted = sign * Math.max(0, Math.abs(r.lateral) - delta);
        trailing.push({ pos: [r.s.pos[0], r.s.pos[1]], lateralM: shifted });
        while (trailing.length > 3) trailing.shift();
        const hold = dwellEntryHold(trailing, { alongTrackM: r.along });
        if (hold.hold === true && r.t <= DWELL_ALIGN.maxT) return { delta, index: i, projection: projectFrom(i) };
      }
    }
    return null;
  };

  // The proposed wide aim: while the car is more than HALF the proof band off
  // axis, aim 0.08 of the deck ahead instead of 0.2 so the lateral converges
  // before the deck-start window closes. The identical rule ships in
  // toolkit/lib/drive-route.js as bridgeRouteAimFraction (Task 2 of 23-06);
  // this local copy is the diagnosis-side model of it.
  const proposedAim = (t, lateralM) => Math.min(1, Math.max(0, t) + (Math.abs(lateralM) > DWELL_ALIGN.maxLateralM / 2 ? 0.08 : 0.2));

  const projectedFromFirstInBand = firstInBand ? projectFrom(rows.indexOf(firstInBand)) : null;
  const feasible = sweepFeasibleStart();

  // Approach target comparison over the recorded approach (along-track -18..14):
  // the bearing the waypoint chase actually commanded vs the bearing to the
  // deck axis point at t + 0.2 (the route-phase pursuit target) and to the
  // proposed wide aim.
  const approach = rows.filter((r) => r.along >= -18 && r.along <= 14);
  const bearingTo = (r, t) => {
    const p = pointAtFraction(points, t);
    return wrapDeg(Math.atan2(p[0] - r.s.pos[0], p[1] - r.s.pos[1]) * (180 / Math.PI) - r.s.headingDeg);
  };
  const meanAbs = (f) => (approach.length ? approach.reduce((a, r) => a + Math.abs(f(r)), 0) / approach.length : null);
  const recordedDeg = meanAbs((r) => wrapDeg(r.s.bearingDeg - r.s.headingDeg));
  const pursuitDeg = meanAbs((r) => bearingTo(r, Math.min(1, Math.max(0, r.t) + 0.2)));
  const wideAimDeg = meanAbs((r) => bearingTo(r, proposedAim(r.t, r.lateral)));
  const swingRows = [38795, 39320]
    .map((tMs) => rows.find((r) => r.s.tMs === tMs))
    .filter(Boolean)
    .map((r) => ({
      tMs: r.s.tMs,
      currentErrDeg: round(bearingTo(r, Math.min(1, Math.max(0, r.t) + 0.2)), 2),
      wideAimErrDeg: round(bearingTo(r, proposedAim(r.t, r.lateral)), 2),
    }));

  const first = rows[0] || null;
  return {
    deck: { lengthM: round(frame.lengthM, 2), bearingDeg: round(frame.bearingDeg, 2) },
    firstDeckSampleMs: first ? first.s.tMs : null,
    alongAtFirstDeck: first ? round(first.along, 2) : null,
    lateralAtFirstDeck: first ? round(first.lateral, 2) : null,
    firstInBandMs: firstInBand ? firstInBand.s.tMs : null,
    firstInBandT: firstInBand ? round(firstInBand.t, 4) : null,
    firstEntryHoldMs: firstEntryHold ? firstEntryHold.s.tMs : null,
    firstEntryHoldT: firstEntryHold ? round(firstEntryHold.t, 4) : null,
    firstStartMs: firstStart ? firstStart.s.tMs : null,
    projectedSpanFromFirstInBand: projectedFromFirstInBand ? round(projectedFromFirstInBand.span, 4) : null,
    projectedBestRun: projectedFromFirstInBand ? projectedFromFirstInBand.bestRun : null,
    projectedWindowSamples: projectedFromFirstInBand ? projectedFromFirstInBand.windowSamples : null,
    projectedDirection: projectedFromFirstInBand ? projectedFromFirstInBand.direction : null,
    minLateralTighteningM: feasible ? round(feasible.delta, 2) : null,
    firstFeasibleStartMs: feasible ? rows[feasible.index].s.tMs : null,
    firstFeasibleStartT: feasible ? round(rows[feasible.index].t, 4) : null,
    projectedSpanFromFirstFeasibleStart: feasible ? round(feasible.projection.span, 4) : null,
    projectedFromFirstFeasibleStart: feasible
      ? {
          span: round(feasible.projection.span, 4),
          bestRun: feasible.projection.bestRun,
          windowSamples: feasible.projection.windowSamples,
          direction: feasible.projection.direction,
        }
      : null,
    windowEndAlongM: round(DWELL_ALIGN.maxT * frame.lengthM, 2),
    approachSamples: approach.length,
    approachMeanAbsErrRecordedDeg: round(recordedDeg, 2),
    approachMeanAbsErrPursuitDeg: round(pursuitDeg, 2),
    approachMeanAbsErrWideAimDeg: round(wideAimDeg, 2),
    wideAimSwingOut: swingRows,
    rules: { DWELL_ALIGN, DWELL_ENTRY },
  };
}

let result;
try {
  result = main();
} catch (e) {
  console.error('HARNESS ERROR:', e);
  process.exit(2);
}
console.log(JSON.stringify(result));
