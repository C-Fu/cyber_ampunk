// Offline replay of a recorded bridge approach (23-05 diagnosis): projects the
// probe samples of builds/18-drive-route/bridge.json onto the recorded deck
// frame and re-applies the REAL entry rule (dwellEntryHold / dwellAlignDecision)
// and the REAL dwellSpan contract, so "could any honest entry rule have started
// on this trajectory?" is answered from the artifact instead of from a guess.
// It also compares the recorded waypoint-chase bearing with the per-sample deck
// axis pursuit point (t + 0.2) that the route phase now steers at.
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

  // Projected span: even a hypothetical dwell start at the first in-band sample
  // is fed through the real dwellSpan contract over the samples that follow.
  let projected = null;
  if (firstInBand !== null) {
    const from = rows.slice(rows.indexOf(firstInBand)).map((r) => ({ pos: r.s.pos, dwell: true }));
    projected = dwellSpan(from, points, 8);
  }

  // Approach target comparison over the recorded approach (along-track -18..14):
  // the bearing the waypoint chase actually commanded vs the bearing to the
  // deck axis point at t + 0.2 (the route-phase pursuit target).
  const approach = rows.filter((r) => r.along >= -18 && r.along <= 14);
  const meanAbs = (f) => (approach.length ? approach.reduce((a, r) => a + Math.abs(f(r)), 0) / approach.length : null);
  const recordedDeg = meanAbs((r) => wrapDeg(r.s.bearingDeg - r.s.headingDeg));
  const pursuitDeg = meanAbs((r) => {
    const p = pointAtFraction(points, Math.min(1, Math.max(0, r.t) + 0.2));
    return wrapDeg(Math.atan2(p[0] - r.s.pos[0], p[1] - r.s.pos[1]) * (180 / Math.PI) - r.s.headingDeg);
  });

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
    projectedSpanFromFirstInBand: projected ? round(projected.span, 4) : null,
    projectedBestRun: projected ? projected.bestRun : null,
    windowEndAlongM: round(DWELL_ALIGN.maxT * frame.lengthM, 2),
    approachSamples: approach.length,
    approachMeanAbsErrRecordedDeg: round(recordedDeg, 2),
    approachMeanAbsErrPursuitDeg: round(pursuitDeg, 2),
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
