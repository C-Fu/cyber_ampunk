// Pure self-check for the drive-route helpers (Phase 18, GATE-01): every
// control (a real crossing/circling/route must be recognized) AND every mutant
// (half span, oscillation, end touches with no traversal, half circle, straight
// pass-by, three separate pass-bys that only add up to a circle, non-circular
// ring, oversized ring, empty graph, oneway=-1 traversed backwards claimed as
// directed, undirected fallback claimed as directed) must behave.
// Usage: node tools/check-drive-route.js --self-check
// Exit codes: 0 all controls hold and all mutants are rejected, 1 otherwise, 2 harness error.
// Prints exactly one JSON line: { ok, verdict, cases }.
const {
  findBridgeTarget,
  findRoundaboutRing,
  routeTo,
  bridgeSpan,
  ringProgress,
  ringLoopPoints,
  deckFrame,
  pointAtFraction,
  dwellSpan,
  dwellCrossed,
  DWELL_ALIGN,
  DWELL_ENTRY,
  lateralOffsetM,
  dwellAlignDecision,
  dwellEntryHold,
  dwellApproachGovernor,
  bridgeRouteAimFraction,
  BRIDGE_NEAR_GOVERNOR,
} = require('../toolkit/lib/drive-route.js');
const fs = require('node:fs');
const path = require('node:path');

const round = (v, n = 4) => Math.round(v * 10 ** n) / 10 ** n;

function circlePoints(cx, cz, r, n = 32) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([round(cx + r * Math.cos(a)), round(cz + r * Math.sin(a))]);
  }
  pts.push([pts[0][0], pts[0][1]]); // exact closure
  return pts;
}

function ellipsePoints(cx, cz, rx, rz, n = 32) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([round(cx + rx * Math.cos(a)), round(cz + rz * Math.sin(a))]);
  }
  pts.push([pts[0][0], pts[0][1]]);
  return pts;
}

// Synthetic graph: one 100 m bridge, a small junction, a self-loop ring of
// radius 10, a one-way chain, a oneway=-1 edge and a directed-fallback pocket.
const nodes = [
  [0, 0], // 0
  [0, 100], // 1
  [50, 0], // 2
  [50, 50], // 3
  [200, 210], // 4
  [300, 0], // 5
  [300, 50], // 6
  [400, 50], // 7
  [700, 50], // 8
  [700, 0], // 9
  [800, 50], // 10
  [700, 100], // 11
  [700, 150], // 12
  [700, 200], // 13
];
const edges = [
  { points: [[0, 0], [0, 100]], a: 0, b: 1, oneway: 0, brunnel: 'bridge', closed: false, osm_id: 900 },
  { points: [[0, 0], [50, 0]], a: 0, b: 2, oneway: 0, brunnel: null, closed: false, osm_id: 901 },
  { points: [[50, 0], [50, 50]], a: 2, b: 3, oneway: 1, brunnel: null, closed: false, osm_id: 902 },
  { points: [[50, 50], [0, 100]], a: 3, b: 1, oneway: 0, brunnel: null, closed: false, osm_id: 903 },
  { points: circlePoints(200, 200, 10), a: 4, b: 4, oneway: 0, brunnel: null, closed: true, osm_id: 904 },
  { points: [[300, 0], [300, 50]], a: 5, b: 6, oneway: 1, brunnel: null, closed: false, osm_id: 905 },
  { points: [[300, 50], [400, 50]], a: 6, b: 7, oneway: 0, brunnel: null, closed: false, osm_id: 906 },
  { points: [[700, 50], [700, 0]], a: 8, b: 9, oneway: -1, brunnel: null, closed: false, osm_id: 907 },
  { points: [[700, 50], [800, 50]], a: 8, b: 10, oneway: 0, brunnel: null, closed: false, osm_id: 908 },
  { points: [[700, 100], [700, 150]], a: 11, b: 12, oneway: 1, brunnel: null, closed: false, osm_id: 909 },
  { points: [[700, 150], [700, 200]], a: 12, b: 13, oneway: 0, brunnel: null, closed: false, osm_id: 910 },
];
const graph = { nodes, edges };

// Whether a node can be reached at all when oneway is ignored (the reachability
// a wrong "directed" claim would ride on).
function undirectedReachable(g, from, to) {
  const seen = new Set([from]);
  const queue = [from];
  while (queue.length) {
    const u = queue.shift();
    if (u === to) return true;
    for (const e of g.edges) {
      const v = e.a === u ? e.b : e.b === u ? e.a : null;
      if (v === null || seen.has(v)) continue;
      seen.add(v);
      queue.push(v);
    }
  }
  return false;
}

const cases = {};
const record = (name, kind, pass, detail = {}) => {
  cases[name] = { kind, pass: pass === true, ...detail };
};

// ------------------------------------------------------------------ controls --
{
  const target = findBridgeTarget(graph, [0, 0]);
  record('bridgeTargetFound', 'control', target.target !== null && target.edgeIndex === 0 && target.osm_id === 900,
    { edgeIndex: target.edgeIndex, osm_id: target.osm_id, distanceM: round(target.distanceM), midpoint: target.midpoint && target.midpoint.map((v) => round(v)) });
}
{
  const ring = findRoundaboutRing(graph, [200, 210]);
  record('roundaboutRingFound', 'control',
    ring.target !== null && ring.perimeterM >= 30 && ring.perimeterM <= 160 && ring.circularity >= 0.6,
    { edgeIndexes: ring.edgeIndexes, perimeterM: ring.target !== null ? round(ring.perimeterM, 2) : null, radiusM: ring.target !== null ? round(ring.radiusM, 2) : null, circularity: ring.target !== null ? round(ring.circularity, 3) : null, reason: ring.reason });
}
{
  const loop = ringLoopPoints(graph, [4], 4);
  record('ringLoopWalks', 'control', loop.complete === true && loop.points.length > 2 && loop.points[0][0] === loop.points[loop.points.length - 1][0] && loop.points[0][1] === loop.points[loop.points.length - 1][1],
    { edgeCount: loop.edgeCount, pointCount: loop.points.length });
}
{
  const route = routeTo(graph, 5, 6);
  record('directedRouteRespectsOneway', 'control',
    route.respectsOneway === true && route.directedFound === true && route.fallbackReason === null && route.waypoints.length >= 2 && round(route.lengthM, 2) === 50,
    { waypoints: route.waypoints.length, lengthM: round(route.lengthM, 2), destinationNode: route.destinationNode });
}
{
  // A pinned destination chooses the legal (upstream) end of a one-way edge;
  // the default still picks the nearest end to the start point.
  const pinned = routeTo(graph, 0, 0, { destNode: 1 });
  const nearest = routeTo(graph, 0, 0);
  record('routePinnedDestination', 'control',
    pinned.destinationNode === 1 && pinned.destinationChoice === 'pinned' && round(pinned.lengthM, 2) === 100 && pinned.waypoints.length >= 2,
    { destinationNode: pinned.destinationNode, destinationChoice: pinned.destinationChoice, lengthM: round(pinned.lengthM, 2), waypoints: pinned.waypoints.length });
  record('routeNearestDefault', 'control',
    nearest.destinationNode === 0 && nearest.destinationChoice === 'nearest' && nearest.waypoints.length === 1 && round(nearest.lengthM, 2) === 0,
    { destinationNode: nearest.destinationNode, destinationChoice: nearest.destinationChoice, waypoints: nearest.waypoints.length });
}
{
  // Dense samples along the deck (every 5 m of a 100 m bridge): a real drive.
  const dense = [];
  for (let z = 5; z <= 95; z += 5) dense.push([0, z]);
  const span = bridgeSpan(dense, edges[0].points);
  record('bridgeFullTraversal', 'control', span.span >= 0.8, { span: round(span.span, 4), onBridgeSamples: span.onBridgeSamples, runs: span.runs, bestRun: span.bestRun && { ...span.bestRun, span: round(span.bestRun.span, 4), minT: round(span.bestRun.minT, 4), maxT: round(span.bestRun.maxT, 4) } });
}
{
  const prog = ringProgress(circlePoints(0, 0, 10, 36), [0, 0], 10);
  record('ringFullCircle', 'control', Math.abs(prog.maxRunDegrees) >= 300, { degrees: round(prog.degrees, 2), maxRunDegrees: round(prog.maxRunDegrees, 2), laps: round(prog.laps, 3), samplesInBand: prog.samplesInBand });
}

// ------------------------------------------------------------------- mutants --
{
  const span = bridgeSpan([[0, 20], [0, 50]], edges[0].points);
  record('halfApproachRejected', 'mutant', span.span < 0.8, { span: round(span.span, 4) });
}
{
  const span = bridgeSpan([[0, 10], [0, 15], [0, 10], [0, 15]], edges[0].points);
  record('oscillationNearOneEndRejected', 'mutant', span.span < 0.8, { span: round(span.span, 4) });
}
{
  // WR-06 mutant: two isolated samples AT the bridge ends. The old max-min span
  // accepted this (0.9) with the deck never driven between the ends.
  const span = bridgeSpan([[0, 5], [0, 95]], edges[0].points);
  record('bridgeEndTouchesRejected', 'mutant', span.span < 0.8, { span: round(span.span, 4), onBridgeSamples: span.onBridgeSamples, runs: span.runs });
}
{
  const half = [];
  for (let i = 0; i <= 18; i++) {
    const a = (i / 18) * Math.PI; // 0 .. 180 degrees
    half.push([10 * Math.cos(a), 10 * Math.sin(a)]);
  }
  const prog = ringProgress(half, [0, 0], 10);
  record('halfCircleRejected', 'mutant', Math.abs(prog.maxRunDegrees) < 300, { degrees: round(prog.degrees, 2), maxRunDegrees: round(prog.maxRunDegrees, 2) });
}
{
  const line = [];
  for (let x = -100; x <= 100; x += 5) line.push([x, 10]);
  const prog = ringProgress(line, [0, 0], 10);
  record('straightPassByRejected', 'mutant', Math.abs(prog.maxRunDegrees) < 300, { degrees: round(prog.degrees, 2), maxRunDegrees: round(prog.maxRunDegrees, 2), samplesInBand: prog.samplesInBand });
}
{
  // WR-07 mutant: THREE separate straight pass-bys along z=5. Their total angle
  // exceeds 300 but no single contiguous run does -- the old cross-run total
  // "proved" circling without ever circling the ring.
  const three = [];
  for (let pass = 0; pass < 3; pass++) {
    for (let x = -30; x <= 30; x += 2) three.push([x, 5]);
    three.push([-30, 5]); // the jump back is out of band: the run must break
  }
  const prog = ringProgress(three, [0, 0], 10);
  record('threePassesByRingNotCircled', 'mutant',
    Math.abs(prog.degrees) >= 300 && Math.abs(prog.maxRunDegrees) < 300,
    { degrees: round(prog.degrees, 2), maxRunDegrees: round(prog.maxRunDegrees, 2), samplesInBand: prog.samplesInBand });
}
{
  const ellipseGraph = { nodes: [[0, 0]], edges: [{ points: ellipsePoints(0, 0, 12.5, 2.5), a: 0, b: 0, oneway: 0, brunnel: null, closed: true, osm_id: 950 }] };
  const ring = findRoundaboutRing(ellipseGraph, [0, 0]);
  record('nonCircularRingRejected', 'mutant', ring.target === null && /circularity/.test(String(ring.reason)),
    { reason: ring.reason });
}
{
  const bigGraph = { nodes: [[0, 0]], edges: [{ points: circlePoints(0, 0, 79.6), a: 0, b: 0, oneway: 0, brunnel: null, closed: true, osm_id: 951 }] };
  const ring = findRoundaboutRing(bigGraph, [0, 0]);
  record('oversizedRingRejected', 'mutant', ring.target === null, { reason: ring.reason });
}
{
  const empty = { nodes: [], edges: [] };
  const b = findBridgeTarget(empty, [0, 0]);
  const r = findRoundaboutRing(empty, [0, 0]);
  record('emptyGraphRejected', 'mutant', b.target === null && typeof b.reason === 'string' && r.target === null && typeof r.reason === 'string',
    { bridgeReason: b.reason, roundaboutReason: r.reason });
}
{
  // oneway=-1: stored a -> b IS travel direction. Routing 9 -> node 8 must not be
  // claimed directed; a wrong implementation would ride the undirected
  // reachability and call it a directed route.
  const route = routeTo(graph, 9, 8);
  const reachable = undirectedReachable(graph, 9, 8);
  record('onewayMinusOneBackwardsNotDirected', 'mutant',
    reachable === true && route.respectsOneway === false && route.directedFound === false,
    { undirectedReachable: reachable, respectsOneway: route.respectsOneway, directedFound: route.directedFound });
  record('undirectedFallbackRecorded', 'mutant',
    route.respectsOneway === false && typeof route.fallbackReason === 'string' && route.fallbackReason.length > 0 && route.waypoints.length >= 2,
    { fallbackReason: route.fallbackReason, waypoints: route.waypoints.length, lengthM: round(route.lengthM, 2) });
}

// ------------------------------------------------------- deck dwell (dwell) --
// The dwell proof: the crossing span must come from dwell-window samples and
// the run must travel entry -> exit. Controls accept a real forward dwell
// traversal; mutants reject no-dwell, reversed, non-contiguous and partial
// runs. dwellCrossed() is the SAME predicate the gate's bridge marker uses.
const dwellSamples = (fromZ, toZ, step, dwell = true) => {
  const out = [];
  const lo = Math.min(fromZ, toZ), hi = Math.max(fromZ, toZ);
  const dir = toZ >= fromZ ? Math.abs(step) : -Math.abs(step);
  for (let z = fromZ; dir > 0 ? z <= hi : z >= lo; z += dir) out.push({ pos: [0, z], dwell });
  return out;
};
{
  const frame = deckFrame(edges[0].points);
  record('deckFrameOrdered', 'control',
    frame !== null && round(frame.lengthM, 2) === 100 && round(frame.bearingDeg, 2) === 0
      && frame.start[0] === 0 && frame.start[1] === 0 && frame.end[0] === 0 && frame.end[1] === 100,
    { lengthM: round(frame.lengthM, 2), bearingDeg: round(frame.bearingDeg, 2), dir: frame.dir.map((v) => round(v)) });
}
{
  const p = pointAtFraction(edges[0].points, 0.25);
  record('pointAtFractionQuarter', 'control', round(p[0], 4) === 0 && round(p[1], 4) === 25, { point: p.map((v) => round(v)) });
}
{
  const dwell = dwellSpan(dwellSamples(5, 95, 5), edges[0].points, 8);
  record('dwellFullTraversal', 'control',
    dwell.span >= 0.8 && dwell.direction === 'increasing' && dwell.windowSamples >= 4 && dwellCrossed(dwell, 5) === true,
    { span: round(dwell.span, 4), direction: dwell.direction, windowSamples: dwell.windowSamples, inBand: dwell.onBridgeSamples });
}
{
  // Same full traversal, but none of it happened inside the dwell window: the
  // proof must be scoped to the controlled run, so this cannot count.
  const dwell = dwellSpan(dwellSamples(5, 95, 5, false), edges[0].points, 8);
  record('dwellNoDwellRejected', 'mutant',
    dwell.span < 0.8 && dwellCrossed(dwell, 5) === false,
    { span: round(dwell.span, 4), direction: dwell.direction, windowSamples: dwell.windowSamples });
}
{
  // Backward run across the whole deck: span alone would accept it (0.9);
  // the direction term must reject it.
  const dwell = dwellSpan(dwellSamples(95, 5, 5), edges[0].points, 8);
  record('dwellReversedDirectionRejected', 'mutant',
    dwell.span >= 0.8 && dwell.direction === 'decreasing' && dwellCrossed(dwell, 5) === false,
    { span: round(dwell.span, 4), direction: dwell.direction });
}
{
  // Two dwell stretches with a > 0.2 arc gap: no single contiguous run.
  const samples = [...dwellSamples(5, 40, 5), ...dwellSamples(70, 95, 5)];
  const dwell = dwellSpan(samples, edges[0].points, 8);
  record('dwellNonContiguousRejected', 'mutant',
    dwell.span < 0.8 && dwellCrossed(dwell, 5) === false,
    { span: round(dwell.span, 4), runs: dwell.runs, windowSamples: dwell.windowSamples });
}
{
  // Half the deck inside the dwell: contiguous and forward, but not a crossing.
  const dwell = dwellSpan(dwellSamples(50, 95, 5), edges[0].points, 8);
  record('dwellHalfTraversalRejected', 'mutant', dwell.span < 0.8 && dwellCrossed(dwell, 5) === false, { span: round(dwell.span, 4), direction: dwell.direction });
}

// ------------------------------------------------ dwell alignment (align) --
// The dwell-start alignment gate (DWELL_ALIGN): the dwell may only begin when
// the car is at the deck start AND laterally within the 8 m proof band AND
// heading within 40 deg of the deck. Controls accept an aligned start and an
// under-cap rejection; mutants are the measured misaligned starts (10.2 m
// lateral, 46 deg heading) and the retry-cap exhaustion path.
{
  const d = dwellAlignDecision({ t: 0.05, lateralM: 3, headingErrorDeg: 5, attempts: 0 });
  record('dwellAlignAcceptsAlignedStart', 'control', d.start === true && d.reject === false && d.exhausted === false,
    { lateralM: d.lateralM, headingErrorDeg: d.headingErrorDeg, t: d.t });
}
{
  const d = dwellAlignDecision({ t: 0.05, lateralM: 10.24, headingErrorDeg: 2, attempts: 0 });
  record('dwellAlignLateralRejected', 'mutant', d.start === false && d.reject === true && d.exhausted === false,
    { lateralM: d.lateralM, headingErrorDeg: d.headingErrorDeg, attempts: d.attempts, reason: d.reason });
}
{
  const d = dwellAlignDecision({ t: 0.05, lateralM: 2, headingErrorDeg: 46.3, attempts: 0 });
  record('dwellAlignHeadingRejected', 'mutant', d.start === false && d.reject === true,
    { lateralM: d.lateralM, headingErrorDeg: d.headingErrorDeg, reason: d.reason });
}
{
  // The retry cap: one more rejection than the cap allows must report the
  // exhaustion honestly (and never start the dwell).
  const d = dwellAlignDecision({ t: 0.1, lateralM: 12, headingErrorDeg: 50, attempts: DWELL_ALIGN.maxAttempts - 1 });
  record('dwellAlignRetryExhausted', 'mutant',
    d.start === false && d.reject === true && d.exhausted === true && /EXHAUSTED/.test(String(d.reason)) && d.attempts === DWELL_ALIGN.maxAttempts,
    { attempts: d.attempts, reason: d.reason });
}
{
  // Perfect alignment past the start window cannot start a dwell: the proof
  // would have no room left to cover the 0.8 span.
  const d = dwellAlignDecision({ t: 0.3, lateralM: 0, headingErrorDeg: 0, attempts: 0 });
  record('dwellAlignPastStartWindowRejected', 'mutant', d.start === false && d.reject === false, { t: d.t, reason: d.reason });
}
{
  // Lateral is perpendicular offset, not endpoint distance: a point 5 m before
  // the deck start but on the centreline is 0 m lateral (projectOnPolyline
  // would say 5 m), and a point 10.24 m beside it stays 10.24 m.
  const deck = deckFrame(edges[0].points);
  const on = lateralOffsetM([0, -5], deck);
  const off = lateralOffsetM([10.24, -5], deck);
  record('lateralOffsetIgnoresLongitudinal', 'control', round(on, 2) === 0 && round(off, 2) === 10.24, { on: round(on, 2), off: round(off, 2) });
}

// ------------------------------------------------------- dwell entry (entry) --
// The dwell ENTRY gate (DWELL_ENTRY): a dwell may only start when the approach
// is SETTLED - a trailing in-band streak whose lateral offset is not diverging
// per metre travelled - and the car is at or after the deck start. The measured
// rejected start (23-04 diagnosis): lateral 0.32 -> 4.51 -> 8.08 m while 12.1 m
// BEFORE the deck start. Controls accept a clean converging start; mutants
// reject the measured swing-out, a diverging but in-band start, a behind-start
// entry, a short streak, a burned attempt and any span-keyed restart.
const entrySamples = (laterals, stepM = 3) => laterals.map((lateralM, i) => ({ pos: [i * stepM, 0], lateralM }));
{
  const h = dwellEntryHold(entrySamples([2.0, 1.4, 0.6]), { alongTrackM: 1.5 });
  record('dwellEntryHoldAcceptsCleanStart', 'control',
    h.hold === true && h.streak === 3 && h.trendPerM < 0 && h.alongTrackM === 1.5,
    { streak: h.streak, trendPerM: round(h.trendPerM), pathM: round(h.pathM), reason: h.reason });
}
{
  const recent = entrySamples([2.0, 1.4, 0.6]);
  const settled = dwellAlignDecision({ t: 0.05, lateralM: 3, headingErrorDeg: 5, attempts: 0, entry: { alongTrackM: 1.5, recent } });
  const behind = dwellAlignDecision({ t: 0.05, lateralM: 3, headingErrorDeg: 5, attempts: 0, entry: { alongTrackM: -5, recent } });
  record('dwellAlignStartsOnlyWhenEntrySettled', 'control',
    settled.start === true && behind.start === false && behind.reject === false && behind.exhausted === false,
    { settledStart: settled.start, behindStart: behind.start, behindReject: behind.reject, behindReason: behind.reason });
}
{
  const settled = dwellApproachGovernor({ hold: true, lateralM: 2, headingErrorDeg: 5 });
  const unsettled = dwellApproachGovernor({ hold: false, lateralM: 6, headingErrorDeg: 30 });
  record('dwellApproachGovernorSlowsUnsettled', 'control',
    settled.releaseKmh === 20 && settled.resumeKmh === 10 && unsettled.releaseKmh === 15 && unsettled.resumeKmh === 10 && unsettled.releaseKmh < settled.releaseKmh,
    { settled, unsettled });
}
{
  // The near-bridge pair must be slower than the route pair: the car reached the
  // first deck point at 35 km/h under the old 35/15 and burned five lateral
  // rejections before the deck-start window closed (23-05 diagnosis).
  record('bridgeNearGovernorSlowerThanRoute', 'control',
    BRIDGE_NEAR_GOVERNOR.releaseKmh <= 20 && BRIDGE_NEAR_GOVERNOR.resumeKmh <= 10 && BRIDGE_NEAR_GOVERNOR.releaseKmh < 55,
    { near: BRIDGE_NEAR_GOVERNOR, route: { releaseKmh: 55, resumeKmh: 30 } });
}
{
  const h = dwellEntryHold(entrySamples([0.32, 4.51, 8.08]), { alongTrackM: 2 });
  record('dwellEntryHoldRejectsSwingOutStart', 'mutant', h.hold === false,
    { streak: h.streak, trendPerM: round(h.trendPerM), pathM: round(h.pathM), reason: h.reason });
}
{
  const h = dwellEntryHold(entrySamples([4.0, 6.0, 7.5]), { alongTrackM: 2 });
  record('dwellEntryHoldRejectsDivergingInBand', 'mutant',
    h.hold === false && h.streak === 3 && h.trendPerM > DWELL_ENTRY.maxLateralTrendPerM,
    { streak: h.streak, trendPerM: round(h.trendPerM), reason: h.reason });
}
{
  const h = dwellEntryHold(entrySamples([1, 1, 1]), { alongTrackM: -12.09 });
  record('dwellEntryHoldRejectsBehindStart', 'mutant', h.hold === false && h.alongTrackM === -12.09,
    { alongTrackM: h.alongTrackM, reason: h.reason });
}
{
  const h = dwellEntryHold(entrySamples([1, 1]), { alongTrackM: 2 });
  record('dwellEntryHoldRejectsShortStreak', 'mutant', h.hold === false && h.streak === 2,
    { streak: h.streak, reason: h.reason });
}
{
  // All but the newest sample are outside the 8 m band: the trailing streak is
  // 0, so the entry is refused on the band alone even though the newest sample
  // is inside it.
  const h = dwellEntryHold(entrySamples([9.5, 9.0, 8.6]), { alongTrackM: 2 });
  record('dwellEntryHoldRejectsOutOfBand', 'mutant', h.hold === false && h.streak === 0,
    { streak: h.streak, reason: h.reason });
}
{
  const d = dwellAlignDecision({ t: 0.05, lateralM: 3, headingErrorDeg: 5, attempts: 6, entry: { alongTrackM: -12.09, recent: entrySamples([1, 1, 1]) } });
  record('dwellEntryRejectDoesNotBurnAttempts', 'mutant',
    d.start === false && d.reject === false && d.exhausted === false && d.attempts === 6 && d.entry && d.entry.hold === false,
    { attempts: d.attempts, exhausted: d.exhausted, reason: d.reason });
}
{
  const grid = [];
  for (const hold of [true, false]) for (const lateralM of [0, 2, 4, 4.1, 7, 8.5]) for (const headingErrorDeg of [0, 10, 20, 20.1, 35, 48]) grid.push({ hold, lateralM, headingErrorDeg });
  const out = grid.map((g) => ({ g, o: dwellApproachGovernor(g) }));
  const ok = out.every(({ g, o }) => {
    const settled = g.hold === true && g.lateralM <= 4 && Math.abs(g.headingErrorDeg) <= 20;
    return settled ? o.releaseKmh === 20 && o.resumeKmh === 10 : o.releaseKmh <= 20 && o.resumeKmh <= 10 && o.releaseKmh >= 10;
  });
  record('dwellApproachGovernorNeverFasterWhenUnsettled', 'mutant', ok,
    { gridSize: grid.length, settledCount: out.filter(({ o }) => o.releaseKmh === 20).length });
}
{
  // A retry/restart keyed to the resulting span would show up as a different
  // decision when a span field is present. It must not: the decision ignores it.
  const recent = entrySamples([2.0, 1.4, 0.6]);
  const holdBase = JSON.stringify(dwellEntryHold(recent, { alongTrackM: 1.5 }));
  const alignBase = JSON.stringify(dwellAlignDecision({ t: 0.05, lateralM: 3, headingErrorDeg: 5, attempts: 0, entry: { alongTrackM: 1.5, recent } }));
  const variants = [0, 0.5, 1].map((span) => ({
    span,
    holdSame: JSON.stringify(dwellEntryHold(recent, { alongTrackM: 1.5, span })) === holdBase,
    alignSame: JSON.stringify(dwellAlignDecision({ t: 0.05, lateralM: 3, headingErrorDeg: 5, attempts: 0, entry: { alongTrackM: 1.5, recent }, span })) === alignBase,
  }));
  record('noSpanBasedDwellRestart', 'mutant', variants.every((v) => v.holdSame && v.alignSame), { variants });
}

// ------------------------------------------------- bridge route aim (aim) --
// The route-phase aim (23-06): while the car is more than HALF the 8 m proof
// band off the deck axis, aim 0.08 of the deck ahead instead of 0.2 so the
// lateral converges before the deck-start window closes. The run-2 replay
// needed 0.55 m of earlier convergence; at the swing-out the 0.2 lookahead
// commanded -26.2 deg while the 0.08 aim commands -45.8 / -53.0.
{
  const pins = [[0, 4, 0.2], [0, 4.1, 0.08], [0, 9, 0.08], [0.5, 8.9, 0.58], [0.95, 9, 1], [1, 0, 1]];
  const got = pins.map(([t, lateralM, expected]) => ({ t, lateralM, expected, aim: bridgeRouteAimFraction({ t, lateralM }) }));
  record('bridgeRouteAimTightensWhenWide', 'control',
    got.every((g) => Math.abs(g.aim - g.expected) <= 1e-9) && Math.abs(bridgeRouteAimFraction({}) - 0.08) <= 1e-9,
    { pins: got, missingInput: bridgeRouteAimFraction({}) });
}
{
  // The aim may tighten while wide but never beyond the existing 0.2 pursuit
  // and never behind the car: aim >= t and aim <= min(1, t + 0.2) everywhere.
  const ts = [0, 0.05, 0.1, 0.2, 0.5, 0.9, 1];
  const laterals = [0, 4, 4.1, 8, 8.1, 12];
  const grid = [];
  for (const t of ts) for (const lateralM of laterals) grid.push({ t, lateralM, aim: bridgeRouteAimFraction({ t, lateralM }) });
  const ok = grid.every((g) => g.aim >= g.t - 1e-12 && g.aim <= Math.min(1, g.t + 0.2) + 1e-12);
  record('bridgeRouteAimNeverFurtherThanPursuit', 'mutant', ok, { gridSize: grid.length });
}
{
  // A span-keyed aim would change when a span field is present. It must not.
  const base = [bridgeRouteAimFraction({ t: 0.05, lateralM: 5 }), bridgeRouteAimFraction({ t: 0.5, lateralM: 2 }), bridgeRouteAimFraction({ t: 0.9, lateralM: 9 })];
  const variants = [0, 0.5, 1].map((span) => [
    bridgeRouteAimFraction({ t: 0.05, lateralM: 5, span }),
    bridgeRouteAimFraction({ t: 0.5, lateralM: 2, span }),
    bridgeRouteAimFraction({ t: 0.9, lateralM: 9, span }),
  ]);
  record('bridgeRouteAimIgnoresSpan', 'mutant',
    variants.every((v) => JSON.stringify(v) === JSON.stringify(base)),
    { base, variants });
}

// ------------------------------------ no span-keyed restart (source scan) --
// Structural half of T-23-21: over the WHOLE of verify.js, exactly ONE
// bridgePhase route assignment and exactly ONE dwellStartedAt null assignment
// (both are the inits) - so a span-keyed restart at the proof moment, the
// window end or anywhere else would have to add a second one and cannot evade
// this proof. The transition block between its markers is scanned with its
// comments stripped: no span token and no route assignment may appear there.
{
  const src = fs.readFileSync(path.join(__dirname, '..', 'toolkit', 'lib', 'verify.js'), 'utf8');
  const routeAssigns = (src.match(/bridgePhase\s*=(?!=)[^;\n]*'route'/g) || []).length;
  const nullResets = (src.match(/dwellStartedAt\s*=\s*null/g) || []).length;
  const start = src.indexOf('// bridge-dwell-transition:start');
  const end = src.indexOf('// bridge-dwell-transition:end');
  const block = start >= 0 && end > start ? src.slice(start, end) : null;
  const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  const code = block === null ? null : strip(block);
  const spanInBlock = code === null ? null : /span/i.test(code);
  const routeInBlock = code === null ? null : /bridgePhase\s*=(?!=)[^;\n]*'route'/.test(code);
  record('noSpanKeyedRestartInSource', 'control',
    routeAssigns === 1 && nullResets === 1 && code !== null && spanInBlock === false && routeInBlock === false,
    { routeAssigns, nullResets, blockFound: code !== null, spanInBlock, routeInBlock });
}

const failures = Object.entries(cases).filter(([, c]) => !c.pass).map(([name]) => name);
const ok = failures.length === 0;
console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', cases }));
process.exitCode = ok ? 0 : 1;
