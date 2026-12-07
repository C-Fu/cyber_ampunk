// Synthetic building-footprint fixtures (Phase 17, Wave 0): plain game-metre
// rings and road edges exercising the paths the active pin cannot (holes,
// MultiPolygon, 77-vertex stress, 1.1 m2 degenerate, sliver, NaN ring,
// road/bridge clearance). Coordinates are already game metres (x=east,
// z=-north) so tests never project. Deterministic literals only (no RNG,
// no Date) so the suite is byte-stable across runs. Pure CJS, zero imports.

// 40x40 square ring (closed, GeoJSON-style).
const square = [[0, 0], [40, 0], [40, 40], [0, 40], [0, 0]];

// L-shaped ring: 40x40 minus the top-right 25x25 quadrant.
const lShape = [[0, 0], [40, 0], [40, 15], [15, 15], [15, 40], [0, 40], [0, 0]];

// U-shaped ring: 40x40 minus a 20x30 notch (area 1000 m2).
const uShape = [[0, 0], [40, 0], [40, 40], [30, 40], [30, 10], [10, 10], [10, 40], [0, 40], [0, 0]];

// 40x40 outer ring with a 10x10 courtyard hole (the pin has zero holes, so
// this path is only exercised here).
const courtyard = {
  outer: square,
  holes: [[[10, 10], [20, 10], [20, 20], [10, 20], [10, 10]]],
};

// Two disjoint 20x20 square parts (the pin has zero MultiPolygons).
const multiPolygon = [
  [[0, 0], [20, 0], [20, 20], [0, 20], [0, 0]],
  [[30, 0], [50, 0], [50, 20], [30, 20], [30, 0]],
];

// 77-vertex star-ish ring spanning ~60 m: strictly increasing angle with a
// deterministic radius pattern, so the ring is simple (non-self-intersecting)
// but adversarial for median splits.
const stress77 = (() => {
  const pts = [];
  const n = 77;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = 30 * (i % 7 === 0 ? 1 : 0.55 + 0.4 * (((i * 37) % 11) / 11));
    pts.push([30 + r * Math.cos(a), 30 + r * Math.sin(a)]);
  }
  pts.push([pts[0][0], pts[0][1]]);
  return pts;
})();

// 1.1 m2 triangle-ish ring: below the 4 m2 decomposition floor.
const degenerate = [[0, 0], [1.5, 0], [0, 1.4667], [0, 0]];

// 2x60 sliver.
const sliver = [[0, 0], [2, 0], [2, 60], [0, 60], [0, 0]];

// Straight road edges for clearance: a width-20 avenue at z=0 and a bridge
// edge at z=50 (bridge decks are exempt from building clearance).
const roadCorridor = {
  avenue: { points: [[-100, 0], [100, 0]], width: 20, type: 'avenue', brunnel: null },
  bridge: { points: [[-100, 50], [100, 50]], width: 20, type: 'avenue', brunnel: 'bridge' },
};

// Ring with one non-finite vertex: must be dropped, never projected.
const nanRing = [[0, 0], [NaN, 0], [10, 10], [0, 0]];

// 400x400 outer ring with `n` disjoint 1x1 m square holes on a 19 m grid
// (inside the ring). The pin has zero holes, so the hole-split cap is only
// reachable synthetically.
function manyHoles(n) {
  const outer = [[-200, -200], [200, -200], [200, 200], [-200, 200], [-200, -200]];
  const holes = [];
  for (let i = 0; i < n; i++) {
    const cx = -190 + (i % 20) * 19;
    const cz = -190 + Math.floor(i / 20) * 19;
    holes.push([[cx, cz], [cx + 1, cz], [cx + 1, cz + 1], [cx, cz + 1], [cx, cz]]);
  }
  return { outer, holes };
}

// Convex n-gon of radius r centred at (r, r): hull size equals n, so n above
// the OBB hull cap exercises the axis-aligned fallback.
function convexRing(n, r) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([r + r * Math.cos(a), r + r * Math.sin(a)]);
  }
  pts.push(pts[0].slice());
  return pts;
}

// Axis-aligned rectangle ring helper (game metres, closed).
function rect(cx, cz, w, d) {
  const hw = w / 2, hd = d / 2;
  return [
    [cx - hw, cz - hd],
    [cx + hw, cz - hd],
    [cx + hw, cz + hd],
    [cx - hw, cz + hd],
    [cx - hw, cz - hd],
  ];
}

module.exports = {
  square,
  lShape,
  uShape,
  courtyard,
  multiPolygon,
  stress77,
  degenerate,
  sliver,
  roadCorridor,
  nanRing,
  rect,
  manyHoles,
  convexRing,
};
