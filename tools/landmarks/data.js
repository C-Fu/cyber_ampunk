// Landmark table — the SINGLE source of truth for every landmark the Ampang map
// registers: names in all four name spaces (GLB node, kit.json lods, map.json
// assets, minimap dot), authoring scripts, hulls, palette bands and placements.
// merge-into-kit, generate-map, generate-minimap and the checkers all read THIS.
// Rows are only ever appended (plans 12-03/12-04 add the other KL landmarks).
const fs = require('node:fs');
const path = require('node:path');

// PALETTE: the kit palette indices this table cites, snapshotted from the overlay
// kit.json at authoring time. (index 0 = Black Painted Plaster [structure],
// 1 = window, 16 = Blue_Neon.001 [dim neon], 46 = Blue_Neon, 47 = Pink_Neon.)
const PALETTE = {
  0: 'Black Painted Plaster',
  1: 'window',
  16: 'Blue_Neon.001',
  46: 'Blue_Neon',
  47: 'Pink_Neon',
};

// The two Petronas towers, reproduced verbatim from the captured overlay kit.json so
// the overlay tower list is reproducible from this table alone.
const KLCC_TOWERS = [
  {
    name: 'twr_klcc_1',
    source: 'twr_klcc_1',
    model: 'klcc_towers',
    sourceNode: 'twr_klcc_1',
    width: 95,
    depth: 75,
    height: 150,
    hull: [[-47.5, 0, -37.5, 47.5, 8, 37.5], [-28.5, 0, -11, -6.5, 150, 11]],
    lods: [
      { node: 'twr_klcc_1', tris: 420 },
      { node: 'twr_klcc_1_lod1', tris: 120 },
      { node: 'twr_klcc_1_lod2', tris: 12 },
    ],
    placement: { x: -21, z: -500, yOff: 0, scale: 1.2, rotY: 0 },
    kind: 'twin',
  },
  {
    name: 'twr_klcc_2',
    source: 'twr_klcc_2',
    model: 'klcc_towers',
    sourceNode: 'twr_klcc_2',
    width: 95,
    depth: 75,
    height: 150,
    hull: [[-47.5, 0, -37.5, 47.5, 8, 37.5], [6.5, 0, -11, 28.5, 150, 11]],
    lods: [
      { node: 'twr_klcc_2', tris: 420 },
      { node: 'twr_klcc_2_lod1', tris: 120 },
      { node: 'twr_klcc_2_lod2', tris: 12 },
    ],
    placement: { x: 21, z: -500, yOff: 0, scale: 1.2, rotY: 0 },
    kind: 'twin',
  },
];

// One row per forma-authored landmark.
//   palette: vertical bands [minY, maxY, matid] in MODEL units (metres before scale);
//   the normalizer assigns each primitive the band containing its POSITION max.y.
//   clearance: radius (world metres) kept free of procedural fillers.
const LANDMARKS = [
  {
    name: 'twr_kl_tower',
    kind: 'tower',
    source: 'twr_kl_tower',
    script: 'tools/landmarks/kl-tower.forma',
    lod1Script: 'tools/landmarks/kl-tower-lod1.forma',
    part: 'kl_tower',
    width: 46,
    depth: 46,
    height: 402,
    hull: [[-23, 0, -23, 23, 402.4, 23]],
    // tris are back-filled by the build (merge reads lods[].tris for kit.json)
    lods: [
      { node: 'twr_kl_tower', tris: 3734 },
      { node: 'twr_kl_tower_lod1', tris: 1554 },
    ],
    placement: { x: -95, z: -380, yOff: 0, scale: 1, rotY: 0 },
    // shaft (plaster) 0..166, pods (window) 166..197, spire (blue neon) 197..394,
    // crown + beacon (blue neon .001) 394..402.4
    palette: [
      [0, 166, 0],
      [166, 197, 1],
      [197, 394, 46],
      [394, 403, 16],
    ],
    clearance: 90,
  },
];

function byName(name) {
  return LANDMARKS.find((l) => l.name === name) || KLCC_TOWERS.find((t) => t.name === name) || null;
}

// kit.json-shaped entry (towers[] row) for a landmark. `tris` come from `lods`.
function kitEntry(l) {
  return {
    name: l.name,
    source: l.source,
    width: l.width,
    depth: l.depth,
    height: l.height,
    hull: l.hull,
    lods: l.lods.map((x) => ({ node: x.node, tris: x.tris })),
  };
}

// Every name merge may accept: twins + landmarks.
function entryNames() {
  return KLCC_TOWERS.map((t) => t.name).concat(LANDMARKS.map((l) => l.name));
}

// Stride-6 landmark placement rows in asset order: [assetIdx, x, yOff, z, rotY, scale].
// The engine's placement reader (bundle `Dd`) puts rotation at +4 and scale at +5 for
// stride 6 — the captured `signs` rows confirm it (`[idx, x, y, z, rotY, scale]`).
function placements() {
  const rows = [];
  const all = KLCC_TOWERS.concat(LANDMARKS);
  all.forEach((e, i) => {
    const p = e.placement;
    rows.push(i, p.x, p.yOff, p.z, p.rotY, p.scale);
  });
  return rows;
}

// Every entry's persisted model-unit GLB (assets-src). Landmarks live under `landmarks/`;
// the KLCC twins share ONE GLB under `klcc/`.
function sourceFiles() {
  const files = LANDMARKS.map((l) => path.posix.join('assets-src', 'landmarks', `${l.source}.opt.glb`));
  const twins = [...new Set(KLCC_TOWERS.map((t) => t.model))]
    .map((s) => path.posix.join('assets-src', 'klcc', `${s}.opt.glb`))
    .filter((f) => fs.existsSync(f));
  return twins.concat(files);
}

function assets() {
  return KLCC_TOWERS.map((t) => t.name).concat(LANDMARKS.map((l) => l.name));
}

// Re-read tris from a forma observation and persist them into this table is NOT done
// automatically (the table is source); this helper only reports drift for the checkers.
function observedTris(observation, part) {
  const p = observation && observation.parts ? observation.parts[part] : null;
  return p ? p.tris : null;
}

const OVERLAY_KIT = path.join('mods', 'ampang', 'overlay', 'models', 'game', 'city', 'kit.json');

// Minified names in the captured entry that a capture-time probe may rely on. These are
// bundle-derived and version-pinned (see docs/engine/map-city-kit.md): they map to three's
// `Camera` class and `Scene` class as emitted by the 3.15.0 build. A live-site rebuild will
// change them; `tools/check-probe.js` re-derives + verifies them so the failure is loud.
const PROBE = {
  camera: 'Zk',
  scene: 'xg',
  module: '/__lm-probe.js',
};

module.exports = {
  LANDMARKS,
  KLCC_TOWERS,
  PALETTE,
  OVERLAY_KIT,
  PROBE,
  byName,
  kitEntry,
  entryNames,
  placements,
  assets,
  sourceFiles,
  observedTris,
};
