// Ampang map.json v1 generator (MAP-01): builds the map object programmatically
// in the game's exact flat-array format. Placement builders are added by later
// tasks (06-02: streets/LRT/density; 06-03: KLCC landmarks).
// Usage: node tools/generate-map.js
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');

// ---------------- parameters ----------------
const BOUNDS = { minX: -1200, maxX: 1200, minZ: -1000, maxZ: 1000 };
const SCALE = 4;
const IMAGE = [600, 500]; // aspect matches bounds
const GROUND_Y = -5.4;
const WATER_Y = -7.2;
const KLCC = { x: 0, z: -500 }; // downtown centerpiece (north end of the strip)
const MOD = 'mods/ampang';

// ---------------- road graph ----------------
function buildRoads() {
  const nodes = []; // [x, z, w]
  const roads = [];

  const addNode = (x, z, w) => (nodes.push([r2(x), r2(z), w]), nodes.length - 1);

  // Jalan Ampang spine: boulevard (width 17) running the map's long axis with a
  // gentle sine curve — the main driving strip from south spawn to KLCC north.
  const spineNodes = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const x = -1000 + 2000 * t;
    const z = 400 - 900 * t + Math.sin(t * Math.PI * 2.2) * 60;
    spineNodes.push(addNode(x, z, 17));
  }
  roads.push({ points: spineNodes.map((i) => [nodes[i][0], nodes[i][1]]), width: 17, type: 'boulevard', a: spineNodes[0], b: spineNodes[spineNodes.length - 1] });
  const spine = roads[0];

  // Crossing streets (width 9-12) at intervals along the spine.
  for (let c = 0; c < 7; c++) {
    const idx = 3 + c * 5; // spine node indices spread along the strip
    const [cx, cz] = [nodes[spineNodes[idx]][0], nodes[spineNodes[idx]][1]];
    const perp = c % 2 === 0 ? 1 : -1;
    const length = 500;
    const pts = [];
    const a = addNode(cx, cz, 12);
    pts.push([nodes[a][0], nodes[a][1]]);
    for (let s = 1; s <= 4; s++) {
      const t = s / 4;
      const x = cx + perp * length * t;
      const z = cz + Math.sin(t * Math.PI) * 40 * (c % 2 ? -1 : 1);
      const n = addNode(x, z, 12);
      pts.push([nodes[n][0], nodes[n][1]]);
    }
    roads.push({ points: pts, width: c % 2 ? 9 : 12, type: 'street', a, b: nodes.length - 1 });
  }

  // Parallel avenue (width 12) west of the spine.
  const aveNodes = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const spineIdx = Math.round(2 + t * 36);
    const [sx, sz] = [nodes[spineNodes[spineIdx]][0], nodes[spineNodes[spineIdx]][1]];
    const x = sx - 180;
    const z = sz + 20;
    aveNodes.push(addNode(x, z, 12));
  }
  roads.push({ points: aveNodes.map((i) => [nodes[i][0], nodes[i][1]]), width: 12, type: 'avenue', a: aveNodes[0], b: aveNodes[aveNodes.length - 1] });

  // KLCC ring road (width 12) around the downtown center.
  const ringHalf = 140;
  const ring = [
    [KLCC.x - ringHalf, KLCC.z - ringHalf],
    [KLCC.x + ringHalf, KLCC.z - ringHalf],
    [KLCC.x + ringHalf, KLCC.z + ringHalf],
    [KLCC.x - ringHalf, KLCC.z + ringHalf],
    [KLCC.x - ringHalf, KLCC.z - ringHalf],
  ];
  const ringIdx = ring.map(([x, z]) => addNode(x, z, 12));
  roads.push({ points: ring, width: 12, type: 'street', a: ringIdx[0], b: ringIdx[4] });

  return { nodes, roads, spine, spineNodes };
}

// ---------------- helpers ----------------
const r2 = (v) => Math.round(v * 100) / 100;
// Deterministic PRNG so the map is reproducible.
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pointOnSpine(roadGraph, t) {
  const pts = roadGraph.spine.points;
  const fi = t * (pts.length - 1);
  const i = Math.min(Math.floor(fi), pts.length - 2);
  const f = fi - i;
  return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f];
}

function spineAngle(roadGraph, t) {
  const pts = roadGraph.spine.points;
  const fi = t * (pts.length - 1);
  const i = Math.min(Math.floor(fi), pts.length - 2);
  return Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]);
}

// ---------------- map assembly ----------------
function buildMap() {
  const roadGraph = buildRoads();
  const map = {
    version: 1,
    name: 'ampang',
    scale: SCALE,
    image: IMAGE,
    bounds: { ...BOUNDS },
    texture: {
      url: 'landuse.png',
      bounds: { minX: -1200, maxX: 1200, minZ: -1200, maxZ: 1200 },
      size: 2048,
      roadRange: 24,
      landRange: 48,
    },
    minimap: { url: 'minimap.png', bounds: { ...BOUNDS } },
    groundY: GROUND_Y,
    waterY: WATER_Y,
    spawn: { position: [pointOnSpine(roadGraph, 0.02)[0], pointOnSpine(roadGraph, 0.02)[1]], yaw: 0.5, road: 0 },
    downtown: [KLCC.x, KLCC.z],
    nodes: roadGraph.nodes,
    roads: roadGraph.roads,
    // Placement arrays — filled by the placement builders (06-02/06-03).
    buildings: [],
    towers: [],
    fillers: [],
    highways: [],
    bridges: [],
    seawalls: [],
    guardrails: [],
    lamps: [],
    props: [],
    wires: [],
    signs: [],
    screens: [],
    landmarks: { assets: [], placements: [] },
  };
  return map;
}

function main() {
  const map = buildMap();
  const outDir = path.join(MOD, 'overlay', 'maps', 'ampang');
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(path.join(MOD, 'overlay', 'maps', 'metro'), { recursive: true });
  const json = JSON.stringify(map);
  // Emit the ampang copy AND the metro-path copy (dual-path: the game fetches
  // /maps/metro/ until the 06-05 router takes over).
  fs.writeFileSync(path.join(outDir, 'map.json'), json);
  fs.writeFileSync(path.join(MOD, 'overlay', 'maps', 'metro', 'map.json'), json);
  fs.writeFileSync(path.join(MOD, 'mod.json'), JSON.stringify({ name: 'ampang', version: '0.1.0' }, null, 2) + '\n');
  // Round-trip gate: the emitted file must be byte-stable.
  if (JSON.stringify(JSON.parse(json)) !== json) {
    console.error('GENERATOR ERROR: output not byte-stable');
    process.exit(2);
  }
  console.log(`ampang map.json written (${json.length} bytes): ${map.nodes.length} nodes, ${map.roads.length} roads (placements pending)`);
}

try { main(); } catch (e) { console.error('HARNESS ERROR:', e); process.exit(2); }
