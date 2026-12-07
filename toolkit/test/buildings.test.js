// Plain-Node fixture suite for toolkit/lib/geo/rectify.js (Phase 17, Wave 0).
// No test runner, no dependencies: `node toolkit/test/buildings.test.js`
// runs every test; an optional argv[2] substring filters by test name
// (names are prefixed `decompose:` or `clearance:`). Exit codes: 0 all pass,
// 1 any failure, 2 a filter matched zero tests (a filtered run must never
// pass vacuously). Assertions use node:assert only; geometry helpers are
// re-implemented here on purpose so the suite checks the module independently.
const assert = require('node:assert');
const path = require('node:path');
const fixtures = require(path.join(__dirname, 'fixtures', 'buildings.js'));
const { decomposeFootprint, clearancePieces, unionCoverageGrid, fnv1a32 } = require('../lib/geo/rectify.js');

// --- harness ---------------------------------------------------------------
const filter = process.argv[2] || '';
let matched = 0;
let failures = 0;

function test(name, fn) {
  if (filter && !name.includes(filter)) return;
  matched++;
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    failures++;
    console.log(`FAIL ${name}: ${err && err.message ? err.message : err}`);
  }
}

// --- independent geometry helpers (assertions only) ------------------------
function ringArea(ring) {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(s) / 2;
}

function pointInRing(pt, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], zi = ring[i][1];
    const xj = ring[j][0], zj = ring[j][1];
    const crosses = ((zi > pt[1]) !== (zj > pt[1])) &&
      (pt[0] < (xj - xi) * (pt[1] - zi) / (zj - zi) + xi);
    if (crosses) inside = !inside;
  }
  return inside;
}

// Four corners of an emitted rect {x, z, w, d, yaw}, yaw = atan2(-uz, ux).
function rectCorners(r) {
  const ux = Math.cos(r.yaw), uz = -Math.sin(r.yaw);
  const vx = -uz, vz = ux;
  const hw = r.w / 2, hd = r.d / 2;
  return [
    [r.x - hw * ux - hd * vx, r.z - hw * uz - hd * vz],
    [r.x + hw * ux - hd * vx, r.z + hw * uz - hd * vz],
    [r.x + hw * ux + hd * vx, r.z + hw * uz + hd * vz],
    [r.x - hw * ux + hd * vx, r.z - hw * uz + hd * vz],
  ];
}

function distancePointSegment(px, pz, x0, z0, x1, z1) {
  const dx = x1 - x0, dz = z1 - z0;
  const len2 = dx * dx + dz * dz;
  let t = len2 > 0 ? ((px - x0) * dx + (pz - z0) * dz) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x0 + t * dx), pz - (z0 + t * dz));
}

function segmentsProperlyCross(a, b, c, d) {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const o1 = o(a, b, c), o2 = o(a, b, d), o3 = o(c, d, a), o4 = o(c, d, b);
  return ((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0));
}

function distanceSegmentSegment(a, b, c, d) {
  if (segmentsProperlyCross(a, b, c, d)) return 0;
  return Math.min(
    distancePointSegment(a[0], a[1], c[0], c[1], d[0], d[1]),
    distancePointSegment(b[0], b[1], c[0], c[1], d[0], d[1]),
    distancePointSegment(c[0], c[1], a[0], a[1], b[0], b[1]),
    distancePointSegment(d[0], d[1], a[0], a[1], b[0], b[1]),
  );
}

// Minimum distance between a rect OBB and one road segment, over every edge.
function rectDistanceToSegment(r, p0, p1) {
  const corners = rectCorners(r);
  let min = Infinity;
  for (let i = 0; i < corners.length; i++) {
    const d = distanceSegmentSegment(corners[i], corners[(i + 1) % corners.length], p0, p1);
    if (d < min) min = d;
  }
  return min;
}

// --- decompose: fixtures ---------------------------------------------------
test('decompose: square emits one exact rect', () => {
  const r = decomposeFootprint(fixtures.square, []);
  assert.strictEqual(r.rects.length, 1);
  const rect = r.rects[0];
  assert.ok(Math.abs(rect.w - 40) < 1e-6, `w ${rect.w}`);
  assert.ok(Math.abs(rect.d - 40) < 1e-6, `d ${rect.d}`);
  const overfill = (rect.w * rect.d - rect.covered) / (rect.w * rect.d);
  assert.ok(overfill <= 1e-6, `overfill ${overfill}`);
  assert.strictEqual(unionCoverageGrid(r.rects, fixtures.square, []), 1);
});

test('decompose: courtyard keeps the hole open', () => {
  const { outer, holes } = fixtures.courtyard;
  const r = decomposeFootprint(outer, holes);
  assert.ok(r.rects.length >= 1);
  const hole = holes[0];
  for (const rect of r.rects) {
    const ux = Math.cos(rect.yaw), uz = -Math.sin(rect.yaw);
    const vx = -uz, vz = ux;
    for (let a = -rect.w / 2 + 0.125; a < rect.w / 2; a += 0.25) {
      for (let b = -rect.d / 2 + 0.125; b < rect.d / 2; b += 0.25) {
        const p = [rect.x + a * ux + b * vx, rect.z + a * uz + b * vz];
        assert.ok(!pointInRing(p, hole), `rect ${JSON.stringify(rect)} contains hole cell ${p}`);
      }
    }
  }
  assert.ok(r.holesExcluded >= 1, 'hole must be counted as excluded');
  const cov = unionCoverageGrid(r.rects, outer, holes);
  assert.ok(cov >= 0.99, `courtyard coverage ${cov}`);
});

test('decompose: uShape splits with bounded overfill and >=85% rect area', () => {
  const r = decomposeFootprint(fixtures.uShape, []);
  assert.ok(r.rects.length >= 2);
  const area = ringArea(fixtures.uShape);
  let sum = 0;
  for (const rect of r.rects) {
    const a = rect.w * rect.d;
    const overfill = (a - rect.covered) / a;
    assert.ok(overfill <= 0.15 + 1e-6, `overfill ${overfill}`);
    sum += a;
  }
  assert.ok(sum >= 0.85 * area, `rect area ${sum} < 85% of ${area}`);
});

test('decompose: multiPolygon parts each decompose and the cap is per call', () => {
  const [a, b] = fixtures.multiPolygon;
  const ra = decomposeFootprint(a, []);
  const rb = decomposeFootprint(b, []);
  assert.ok(ra.rects.length >= 1 && rb.rects.length >= 1);
  assert.ok(ra.rects.length + rb.rects.length >= 2);
  const capped = decomposeFootprint(a, [], { cap: 1 });
  assert.ok(capped.rects.length <= 1);
});

test('decompose: stress77 completes under the guard', () => {
  const r = decomposeFootprint(fixtures.stress77, []);
  assert.ok(r.rects.length >= 1);
  assert.ok(r.rects.length <= 8);
  assert.ok(r.iterations <= 10000, `iterations ${r.iterations}`);
});

test('decompose: degenerate footprint is skipped and counted', () => {
  const r = decomposeFootprint(fixtures.degenerate, []);
  assert.strictEqual(r.rects.length, 0);
  assert.ok(r.skipped >= 1);
});

test('decompose: sliver is deterministic and capped', () => {
  const r1 = decomposeFootprint(fixtures.sliver, []);
  const r2 = decomposeFootprint(fixtures.sliver, []);
  assert.ok(r1.rects.length >= 1);
  assert.ok(r1.rects.length <= 8);
  assert.strictEqual(JSON.stringify(r1), JSON.stringify(r2));
});

test('decompose: nanRing is dropped without throwing', () => {
  const r = decomposeFootprint(fixtures.nanRing, []);
  assert.strictEqual(r.rects.length, 0);
  assert.strictEqual(r.skipped, 'nonfinite');
});

test('decompose: two runs are byte-identical', () => {
  assert.strictEqual(
    JSON.stringify(decomposeFootprint(fixtures.uShape, [])),
    JSON.stringify(decomposeFootprint(fixtures.uShape, [])),
  );
});

test('decompose: cap is never exceeded', () => {
  assert.ok(decomposeFootprint(fixtures.uShape, [], { cap: 2 }).rects.length <= 2);
  assert.ok(decomposeFootprint(fixtures.stress77, []).rects.length <= 8);
});

test('decompose: fnv1a32 is deterministic FNV-1a', () => {
  assert.strictEqual(fnv1a32(''), 0x811c9dc5);
  assert.strictEqual(fnv1a32('a'), 0xe40c292c);
  assert.strictEqual(fnv1a32('foobar'), 0xbf9cf968);
});

test('decompose: overfill rule holds unless the cap was reached', () => {
  // Every emitted rect must be within the 0.15 ratio unless the per-building
  // cap is the recorded reason (17-01 must-have). Checked on the adversarial
  // fixtures that exercise the forced area-halving split.
  for (const [name, ring] of [['uShape', fixtures.uShape], ['stress77', fixtures.stress77], ['sliver', fixtures.sliver]]) {
    const r = decomposeFootprint(ring, []);
    if (r.capReached) continue;
    for (const rect of r.rects) {
      const a = rect.w * rect.d;
      const overfill = a > 0 ? (a - rect.covered) / a : 1;
      assert.ok(overfill <= 0.15 + 1e-9, `${name}: rect ${JSON.stringify(rect)} overfill ${overfill} without the cap`);
    }
  }
});

test('decompose: many holes are capped with a recorded reason', () => {
  const { outer, holes } = fixtures.manyHoles(300);
  const r = decomposeFootprint(outer, holes);
  assert.strictEqual(r.rects.length, 0);
  assert.strictEqual(r.skipped, 'holeCap');
});

test('decompose: hole splitting stays bounded under the cap', () => {
  const { outer, holes } = fixtures.manyHoles(32);
  const r = decomposeFootprint(outer, holes);
  assert.ok(r.rects.length >= 1);
  // No emitted rect may contain hole area (sample the hole centres).
  for (const rect of r.rects) {
    const ux = Math.cos(rect.yaw), uz = -Math.sin(rect.yaw);
    const vx = -uz, vz = ux;
    for (const h of holes) {
      const c = [(h[0][0] + h[2][0]) / 2, (h[0][1] + h[2][1]) / 2];
      const dx = c[0] - rect.x, dz = c[1] - rect.z;
      const inRect = Math.abs(dx * ux + dz * uz) <= rect.w / 2 && Math.abs(dx * vx + dz * vz) <= rect.d / 2;
      assert.ok(!inRect, `rect ${JSON.stringify(rect)} contains hole centre ${c}`);
    }
  }
});

test('decompose: oversized ring is capped at entry', () => {
  const r = decomposeFootprint(fixtures.convexRing(5000, 30), []);
  assert.strictEqual(r.rects.length, 0);
  assert.strictEqual(r.skipped, 'vertexCap');
});

test('decompose: hull above the OBB cap uses the AABB fallback and counts it', () => {
  const r = decomposeFootprint(fixtures.convexRing(600, 30), []);
  assert.ok(r.rects.length >= 1);
  assert.ok(r.hullCapped >= 1, `hullCapped ${r.hullCapped}`);
});

test('coverage: oversized raster is capped with a recorded skip', () => {
  const stats = { remaining: Infinity, capped: 0 };
  const huge = [[-50000, -50000], [50000, -50000], [50000, 50000], [-50000, 50000], [-50000, -50000]];
  const cov = unionCoverageGrid([], huge, [], 0.5, stats);
  assert.strictEqual(cov, 0);
  assert.strictEqual(stats.capped, 1);
});

// --- clearance: fixtures ---------------------------------------------------
test('clearance: rect straddling avenue keeps two halves', () => {
  const rect = fixtures.rect(0, 0, 40, 60);
  const road = fixtures.roadCorridor.avenue;
  const r = clearancePieces(rect, [road]);
  assert.strictEqual(r.pieces.length, 2);
  for (const p of r.pieces) {
    assert.ok(Math.abs(p.w * p.d - 776) < 0.5, `piece area ${p.w * p.d}`);
    assert.ok(rectDistanceToSegment(p, road.points[0], road.points[1]) >= 10.6 - 1e-6,
      `piece ${JSON.stringify(p)} violates the corridor`);
  }
  assert.strictEqual(r.byRoadType.avenue.violatingRects, 1);
  assert.strictEqual(r.violatingRects, 1);
  assert.strictEqual(r.dropped, 0);
});

test('clearance: 40x40 rect on avenue keeps both halves (fraction rule removed)', () => {
  // 9.4x40 = 376 m2 per half (23.5% of the original 1600 m2): above minArea 4,
  // below the retired 25% fraction rule - kept by the 2026-12-07 amendment.
  const r = clearancePieces(fixtures.rect(0, 0, 40, 40), [fixtures.roadCorridor.avenue]);
  assert.strictEqual(r.pieces.length, 2);
  for (const p of r.pieces) assert.ok(Math.abs(p.w * p.d - 376) < 0.5, `piece area ${p.w * p.d}`);
  assert.strictEqual(r.dropped, 0);
  assert.strictEqual(r.droppedByCause.fraction, 0);
});

test('clearance: rect fully inside corridor is dropped', () => {
  const r = clearancePieces(fixtures.rect(0, 0, 3, 3), [fixtures.roadCorridor.avenue]);
  assert.strictEqual(r.pieces.length, 0);
  assert.ok(r.dropped >= 1);
  assert.ok(r.droppedByCause.area >= 1);
});

test('clearance: bridge edge is exempt and counted', () => {
  const r = clearancePieces(fixtures.rect(0, 50, 40, 40), [fixtures.roadCorridor.bridge]);
  assert.strictEqual(r.pieces.length, 1);
  assert.strictEqual(r.bridgesExemptEdges, 1);
  assert.strictEqual(r.violatingRects, 0);
  assert.ok(Math.abs(r.pieces[0].w - 40) < 1e-6 && Math.abs(r.pieces[0].d - 40) < 1e-6);
});

test('clearance: piece count never exceeds 8 and every piece clears', () => {
  const roads = [
    { points: [[-25, -100], [-25, 100]], width: 20, type: 'avenue', brunnel: null },
    { points: [[25, -100], [25, 100]], width: 20, type: 'avenue', brunnel: null },
    { points: [[-100, -25], [100, -25]], width: 20, type: 'avenue', brunnel: null },
    { points: [[-100, 25], [100, 25]], width: 20, type: 'avenue', brunnel: null },
  ];
  const r = clearancePieces(fixtures.rect(0, 0, 100, 100), roads, { minFrac: 0.01 });
  assert.ok(r.pieces.length <= 8, `pieces ${r.pieces.length}`);
  for (const p of r.pieces) {
    for (const road of roads) {
      const d = rectDistanceToSegment(p, road.points[0], road.points[1]);
      assert.ok(d >= 10.6 - 1e-6, `piece ${JSON.stringify(p)} at ${d} from road ${JSON.stringify(road.points)}`);
    }
  }
});

test('clearance: byRoadType and droppedByCause sums are consistent', () => {
  const r = clearancePieces(fixtures.rect(0, 0, 40, 60), [fixtures.roadCorridor.avenue]);
  const sumCause = Object.values(r.droppedByCause).reduce((a, b) => a + b, 0);
  assert.strictEqual(sumCause, r.dropped);
  const sumType = Object.values(r.byRoadType).reduce((a, e) => a + e.violatingRects, 0);
  assert.strictEqual(sumType, r.violatingRects);
});

test('clearance: missing width falls back to the locked width table', () => {
  const edge = (width) => [{ points: [[-100, 0], [100, 0]], width, type: 'primary', brunnel: null }];
  const explicit = clearancePieces(fixtures.rect(0, 0, 40, 60), edge(14));
  const fallback = clearancePieces(fixtures.rect(0, 0, 40, 60), edge(NaN));
  assert.strictEqual(JSON.stringify(explicit), JSON.stringify(fallback));
});

test('clearance: two runs are byte-identical', () => {
  const roads = [fixtures.roadCorridor.avenue];
  assert.strictEqual(
    JSON.stringify(clearancePieces(fixtures.rect(0, 0, 40, 60), roads)),
    JSON.stringify(clearancePieces(fixtures.rect(0, 0, 40, 60), roads)),
  );
});

// --- exit ------------------------------------------------------------------
if (filter && matched === 0) {
  console.log(`0 tests matched ${filter}`);
  process.exit(2);
}
process.exit(failures ? 1 : 0);
