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
    height: 278,
    hull: [[-23, 0, -23, 23, 278.4, 23]],
    // tris are the last `forma-build` observation (merge reads lods[].tris for kit.json);
    // `check-landmarks` reports drift against the GLB if an edit changes geometry.
    lods: [
      { node: 'twr_kl_tower', tris: 1702 },
      { node: 'twr_kl_tower_lod1', tris: 560 },
    ],
    // Model is 278.4 m tall; the table scales it ×1.525 so the mast lands at 276 m and the
    // beacon at 421 m — KL Tower's real proportions against the 150 m twin towers.
    placement: { x: 230, z: -880, yOff: 0, scale: 1.525, rotY: 0 },
    // shaft (plaster) 0..166, pod (window) 166..178, lattice bays + mast (blue neon) 178..274,
    // crown ring + beacon (blue neon .001) 268..278.4
    palette: [
      [0, 166, 0],
      [166, 178, 1],
      [178, 267.9, 46],
      [267.9, 279, 16],
    ],
    clearance: 90,
  },
  {
    // Saloma Link: the deck crosses the canal corridor at z ≈ -230, rotated 90° so the model's
    // long X axis runs along world Z. Two approaches rest on the ground, the crown is the arch.
    // Hull rows are the forma part bboxes in MODEL units (x, y, z) — deck slab, then the full
    // canopy band (parapets, ribs, lattice, LEDs).
    name: 'twr_saloma_link',
    // `plaza`: the bridge shares the KL Tower plaza (the orbital crosses the tower's footprint
    // at a tenth of its height), so a footprint overlap with the plaza is deliberate.
    kind: 'plaza',
    source: 'twr_saloma_link',
    script: 'tools/landmarks/saloma.forma',
    lod1Script: 'tools/landmarks/saloma-lod1.forma',
    part: 'saloma',
    width: 84,
    depth: 9.65,
    height: 12.65,
    hull: [
      [-42, 0, -4.5, 42, 6.4, 4.5],
      [-42, 6.4, -7.16, 42, 12.65, 7.16],
    ],
    lods: [
      { node: 'twr_saloma_link', tris: 4970 },
      { node: 'twr_saloma_link_lod1', tris: 286 },
    ],
    placement: { x: -150, z: -230, yOff: 0, scale: 1, rotY: 90 },
    // deck (plaster) 0..6.4, parapets/ribs/posts (plaster) 6.4..10.1, lattice slats (blue neon)
    // 10.1..12.0, crown strip (pink) 12.2..12.85 — thresholds sit in the clear gaps between the
    // bands. The pink crown is what makes the bridge legible from street level, where the plaster
    // deck and parapets read as a dark silhouette against the generated city.
    palette: [
      [0, 6.4, 0],
      [6.4, 10.1, 0],
      [10.1, 12.1, 46],
      [12.1, 13, 47],
    ],
    // The deck spans x -192..-108 at z -230 (84 m long, 15 m wide), so the plaza that keeps the
    // generated city off it must be wider than the deck, not a point: `clearance: 55` cut the
    // footprint down to 55 m around the centre and left generated towers standing on the deck
    // (a 55 m radius cannot dissolve an 84 m bridge).
    clearance: 130,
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
