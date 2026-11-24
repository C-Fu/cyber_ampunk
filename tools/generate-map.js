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

  const addNode = (x, z, lanes) => (nodes.push([r2(x), r2(z), lanes]), nodes.length - 1);

  // Jalan Ampang spine: boulevard (width 17) running the map's long axis with a
  // gentle sine curve — the main driving strip from south spawn to KLCC north.
  const spineNodes = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const x = -1000 + 2000 * t;
    const z = 400 - 900 * t + Math.sin(t * Math.PI * 2.2) * 60;
    spineNodes.push(addNode(x, z, 2));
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
    const a = addNode(cx, cz, 2);
    pts.push([nodes[a][0], nodes[a][1]]);
    for (let s = 1; s <= 4; s++) {
      const t = s / 4;
      const x = cx + perp * length * t;
      const z = cz + Math.sin(t * Math.PI) * 40 * (c % 2 ? -1 : 1);
      const n = addNode(x, z, 1);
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
    aveNodes.push(addNode(x, z, 2));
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
  const ringIdx = ring.map(([x, z]) => addNode(x, z, 1));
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
    spawn: {
      position: [pointOnSpine(roadGraph, 0.02)[0], pointOnSpine(roadGraph, 0.02)[1]],
      yaw: Math.atan2(
        pointOnSpine(roadGraph, 0.05)[1] - pointOnSpine(roadGraph, 0.02)[1],
        pointOnSpine(roadGraph, 0.05)[0] - pointOnSpine(roadGraph, 0.02)[0]
      ),
      road: 0,
    },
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

// ---------------- placement builders (06-02) ----------------
const KIT_SIZES = JSON.parse(fs.readFileSync('captures/live/models/game/city/kit.json', 'utf8'));

function buildPlacements(map, roadGraph) {
  const rand = mulberry32(20261124);
  const buildings = [];
  const towers = [];
  const lamps = [];
  const props = [];
  const fillers = [];
  const signs = [];
  const screens = [];
  const guardrails = [];

  const kitBuildings = KIT_SIZES.buildings.length; // 21
  const kitTowers = KIT_SIZES.towers.length; // 24
  const kitProps = KIT_SIZES.props.length; // 11
  const kitSigns = KIT_SIZES.signs.length; // 23

  // Buildings flanking roads: sample along every road, offset perpendicular.
  for (const road of map.roads) {
    const spacing = road.width > 14 ? 26 : 34;
    for (let i = 0; i < road.points.length - 1; i++) {
      const [x0, z0] = road.points[i];
      const [x1, z1] = road.points[i + 1];
      const len = Math.hypot(x1 - x0, z1 - z0);
      const steps = Math.max(1, Math.floor(len / spacing));
      const ang = Math.atan2(z1 - z0, x1 - x0);
      for (let s = 0; s < steps; s++) {
        const t = (s + 0.5) / steps;
        const cx = x0 + (x1 - x0) * t;
        const cz = z0 + (z1 - z0) * t;
        for (const side of [-1, 1]) {
          if (rand() < 0.25) continue; // gaps
          const offset = road.width / 2 + 14 + rand() * 10;
          const bx = cx + Math.sin(ang) * offset * side;
          const bz = cz - Math.cos(ang) * offset * side;
          // Density: near KLCC downtown or near the spine = taller/denser.
          const dK = Math.hypot(bx - KLCC.x, bz - KLCC.z);
          const nearDowntown = dK < 260;
          const idx = Math.floor(rand() * kitBuildings);
          const scale = 0.7 + rand() * 0.5 + (nearDowntown ? 0.4 : 0);
          buildings.push(idx, r2(bx), r2(bz), r2(scale), r2(((-ang + Math.PI / 2) + Math.PI * 2) % (Math.PI * 2)));
        }
      }
    }
  }

  // Background skyline towers (away from spine + KLCC clearing for plan 06-03).
  for (let i = 0; i < 240; i++) {
    const x = BOUNDS.minX + 100 + rand() * (BOUNDS.maxX - BOUNDS.minX - 200);
    const z = BOUNDS.minZ + 100 + rand() * (BOUNDS.maxZ - BOUNDS.minZ - 200);
    if (Math.hypot(x - KLCC.x, z - KLCC.z) < 220) continue; // KLCC clearing
    if (Math.abs(z - 0) < 60 && Math.abs(x) < 1100) continue; // keep spine corridor clear-ish
    const idx = Math.floor(rand() * kitTowers);
    towers.push(idx, r2(x), r2(z), r2(0.8 + rand() * 0.7), r2(rand() * Math.PI * 2));
  }

  // Lamps along the spine (stride 4: x, y, z, glowFlag).
  for (let i = 0; i < roadGraph.spine.points.length - 1; i++) {
    const [x0, z0] = roadGraph.spine.points[i];
    const [x1, z1] = roadGraph.spine.points[i + 1];
    const mid = [(x0 + x1) / 2, (z0 + z1) / 2];
    const ang = Math.atan2(z1 - z0, x1 - x0);
    for (const side of [-1, 1]) {
      const lx = mid[0] + Math.sin(ang) * 14 * side;
      const lz = mid[1] - Math.cos(ang) * 14 * side;
      lamps.push(r2(lx), 0, r2(lz), 1);
    }
  }
  // Lamps on the KLCC ring.
  const ring = map.roads[map.roads.length - 1];
  for (const [x, z] of ring.points) lamps.push(r2(x), 0, r2(z), 1);

  const distanceToAnyRoad = (x, z) => {
    let best = Infinity;
    for (const road of map.roads) {
      for (const p of road.points) {
        const d = Math.hypot(p[0] - x, p[1] - z);
        if (d < best) best = d;
      }
    }
    return best;
  };
  // Props near intersections (stride 5) — offset off the road corridor (props
  // carry static colliders that jam vehicles).
  for (let c = 0; c < 40; c++) {
    const road = map.roads[1 + (c % (map.roads.length - 2))];
    const p = road.points[Math.floor(rand() * road.points.length)];
    let x = p[0] + (rand() - 0.5) * 30;
    let z = p[1] + (rand() - 0.5) * 30;
    if (distanceToAnyRoad(x, z) < 16) { // push off the corridor
      x += (x > p[0] ? 1 : -1) * 20;
      z += (z > p[1] ? 1 : -1) * 20;
    }
    props.push(Math.floor(rand() * kitProps), r2(x), r2(z), r2(0.8 + rand() * 0.4), r2(rand() * Math.PI * 2));
  }

  // Fillers (stride 7: x, z, yaw, width, depth, height, seed) — city texture blocks
  // between roads, denser near the spine. Fillers are PHYSICS blocks: keep them
  // off every road (corridor check) and off the KLCC plaza.

  for (let i = 0; i < 3000; i++) {
    const x = BOUNDS.minX + 40 + rand() * (BOUNDS.maxX - BOUNDS.minX - 80);
    const z = BOUNDS.minZ + 40 + rand() * (BOUNDS.maxZ - BOUNDS.minZ - 80);
    const dK = Math.hypot(x - KLCC.x, z - KLCC.z);
    if (dK < 170) continue; // KLCC plaza clearing
    if (distanceToAnyRoad(x, z) < 26) continue; // road corridor (physics!)
    fillers.push(r2(x), r2(z), r2(rand() * Math.PI * 2), r2(4 + rand() * 18), r2(4 + rand() * 18), r2(3 + rand() * 20 * (dK < 300 ? 1.4 : 1)), Math.floor(rand() * 1000000));
  }

  // Sign density hotspots (stride 6: idx, x, yOff, z, scale, rotY):
  // concentrated along the spine + around KLCC (the aesthetic decision).
  const addSign = (x, z) => {
    const idx = Math.floor(rand() * kitSigns);
    const yOff = 3 + rand() * 12;
    signs.push(idx, r2(x), r2(yOff), r2(z), r2(0.7 + rand() * 0.6), r2(rand() * Math.PI * 2));
  };
  for (let i = 0; i < roadGraph.spine.points.length - 1; i++) {
    const [x0, z0] = roadGraph.spine.points[i];
    const [x1, z1] = roadGraph.spine.points[i + 1];
    const ang = Math.atan2(z1 - z0, x1 - x0);
    for (let s = 0; s < 3; s++) {
      const t = (s + 0.5) / 3;
      const cx = x0 + (x1 - x0) * t;
      const cz = z0 + (z1 - z0) * t;
      for (const side of [-1, 1]) {
        const off = 12 + rand() * 6;
        addSign(cx + Math.sin(ang) * off * side, cz - Math.cos(ang) * off * side);
      }
    }
  }
  // KLCC hotspot ring of signs.
  for (let i = 0; i < 160; i++) {
    const a = rand() * Math.PI * 2;
    const r = 90 + rand() * 120;
    addSign(KLCC.x + Math.cos(a) * r, KLCC.z + Math.sin(a) * r);
  }

  // Screens (stride 7: ad-screen placements) at KLCC + spine intersections.
  // Metro's screens: [kind, x, y, z, ...] — index the atlas run structure; keep
  // 10 screens: [1, x, y, z, u, v, phase] pattern approximated from captured data.
  const screenSpots = [
    [KLCC.x - 100, 6, KLCC.z + 90], [KLCC.x + 100, 6, KLCC.z + 90],
    [KLCC.x - 100, 6, KLCC.z - 90], [KLCC.x + 100, 6, KLCC.z - 90],
    [KLCC.x, 6, KLCC.z + 120], [KLCC.x, 6, KLCC.z - 120],
  ];
  for (let i = 0; i < 6; i++) {
    const [x, y, z] = screenSpots[i];
    screens.push(1, r2(x), y, r2(z), r2(rand()), r2(rand()), Math.floor(rand() * 10));
  }

  // LRT corridor: guardrails indexed to the spine road (run = spine road index 0,
  // start/count = spine node ranges) + pylon fillers + a station platform.
  guardrails.push([0, 0, 20]);  // elevated rail run along spine nodes 0-20
  guardrails.push([0, 20, 21]); // second run nodes 20-41
  // Pylons: filler boxes (2×2×8) every ~40 units along the spine offset.
  for (let i = 0; i < roadGraph.spine.points.length; i += 2) {
    const [x, z] = roadGraph.spine.points[i];
    const ang = spineAngle(roadGraph, i / (roadGraph.spine.points.length - 1));
    const px = x + Math.sin(ang) * -15;
    const pz = z - Math.cos(ang) * -15;
    fillers.push(r2(px), r2(pz), 0, 2, 2, 8, Math.floor(rand() * 1000000));
  }
  // Station platform: a 30×10×6 filler beside the spine near map center.
  const [stx, stz] = pointOnSpine(roadGraph, 0.5);
  fillers.push(r2(stx + 20), r2(stz + 8), 0, 30, 10, 6, 4242);

  // KLCC landmarks (06-03): two tower entries at the downtown centerpiece.
  map.landmarks.assets = ['twr_klcc_1', 'twr_klcc_2'];
  map.landmarks.placements = [
    0, r2(KLCC.x - 26), 0, r2(KLCC.z), 1.6, 0,
    1, r2(KLCC.x + 26), 0, r2(KLCC.z), 1.6, 0,
  ];

  map.buildings = buildings;
  map.towers = towers;
  map.lamps = lamps;
  map.props = props;
  map.fillers = fillers;
  map.signs = signs;
  map.screens = screens;
  map.guardrails = guardrails;
}

function main() {
  const MINIMAL = process.argv.includes("--minimal");
  const map = buildMap();
  if (!MINIMAL) {
    const roadGraph = { spine: map.roads[0], spineNodes: null };
    buildPlacements(map, roadGraph);
  }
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
