// Ampang map.json v3 generator: complete Kuala Lumpur Ampang & KLCC urban grid
// with 180+ connected road segments, AKLEH elevated highway, bridges,
// Petronas Twin Towers landmark, and full cyberpunk city kit density.
// Usage: node tools/generate-map.js
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const LM = require('./landmarks/data.js');

// ---------------- parameters ----------------
const BOUNDS = { minX: -1200, maxX: 1200, minZ: -1000, maxZ: 1000 };
const SCALE = 4;
const IMAGE = [600, 500];
const GROUND_Y = -5.4;
const WATER_Y = -7.2;
const KLCC = { x: 0, z: -500 }; // Downtown centerpiece
const MOD = 'mods/ampang';

const r2 = (v) => Math.round(v * 100) / 100;

function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------- road network graph ----------------
function buildRoads() {
  const nodes = []; // [x, z, lanes]
  const roads = [];

  function findOrAddNode(x, z, lanes = 2) {
    const rx = r2(x), rz = r2(z);
    for (let i = 0; i < nodes.length; i++) {
      if (Math.hypot(nodes[i][0] - rx, nodes[i][1] - rz) < 3.0) {
        return i;
      }
    }
    nodes.push([rx, rz, lanes]);
    return nodes.length - 1;
  }

  function addSegment(x0, z0, x1, z1, width, type = 'street') {
    const a = findOrAddNode(x0, z0, width >= 14 ? 2 : 1);
    const b = findOrAddNode(x1, z1, width >= 14 ? 2 : 1);
    const pts = [
      [nodes[a][0], nodes[a][1]],
      [nodes[b][0], nodes[b][1]]
    ];
    const road = { points: pts, width, type, a, b };
    roads.push(road);
    return road;
  }

  // 1. JALAN TUN RAZAK (Central North-South Arterial Backbone at x = -150)
  const trZ = [-750, -650, -550, -450, -350, -250, -150, 0, 120, 260, 400, 550, 700];
  for (let i = 0; i < trZ.length - 1; i++) {
    addSegment(-150, trZ[i], -150, trZ[i + 1], 16, 'boulevard');
  }

  // 2. WEST GOLDEN TRIANGLE (West of Tun Razak: x = -450..-150)
  const westX = [-450, -300, -150];
  const westZ = [-750, -650, -550, -450, -350, -250, -150, 0, 120, 260, 400, 550, 700];
  // Horizontal streets
  for (const z of westZ) {
    for (let i = 0; i < westX.length - 1; i++) {
      const isMain = z === -450 || z === 0;
      addSegment(westX[i], z, westX[i + 1], z, isMain ? 14 : 12, isMain ? 'avenue' : 'street');
    }
  }
  // Vertical avenues (Jalan Sultan Ismail at x=-450, Jalan Perak at x=-300)
  for (const x of [-450, -300]) {
    for (let i = 0; i < westZ.length - 1; i++) {
      addSegment(x, westZ[i], x, westZ[i + 1], x === -450 ? 14 : 10, x === -450 ? 'avenue' : 'street');
    }
  }

  // 3. EAST AMPANG GRID & EMBASSY ROW (x = -150..910, z = -150..700)
  const eastX = [-150, -50, 70, 190, 310, 430, 550, 670, 790, 910];
  const eastZ = [-150, 0, 120, 260, 400, 550, 700];

  // Horizontal avenues (z=0 is Jalan Ampang Spine, z=120 is Jalan U-Thant, z=260/400 Ampang Hilir)
  for (const z of eastZ) {
    for (let i = 0; i < eastX.length - 1; i++) {
      const isSpine = z === 0;
      const isAvenue = z === 120 || z === -150 || z === 400;
      addSegment(
        eastX[i], z, eastX[i + 1], z,
        isSpine ? 18 : isAvenue ? 14 : 12,
        isSpine ? 'boulevard' : isAvenue ? 'avenue' : 'street'
      );
    }
  }
  // Vertical cross streets (Jalan Wickham, Jalan Madge, Jalan Ritchie, Jalan Jelatek, etc.)
  for (const x of eastX.slice(1)) {
    for (let i = 0; i < eastZ.length - 1; i++) {
      const isArterial = x === 790; // Jalan Jelatek
      addSegment(x, eastZ[i], x, eastZ[i + 1], isArterial ? 14 : 10, isArterial ? 'avenue' : 'street');
    }
  }

  // 4. KLCC DOWNTOWN CENTERPIECE & PARK RINGS
  // Persiaran KLCC Ring around the Petronas Twin Towers
  const klccRing = [
    [-120, -620], [120, -620], [120, -380], [-120, -380], [-120, -620]
  ];
  for (let i = 0; i < klccRing.length - 1; i++) {
    addSegment(klccRing[i][0], klccRing[i][1], klccRing[i + 1][0], klccRing[i + 1][1], 14, 'boulevard');
  }
  // Connectors linking KLCC ring into the surrounding city grid
  addSegment(-150, -450, -120, -450, 14, 'boulevard'); // Jalan Ampang to KLCC
  addSegment(120, -450, 190, -450, 12, 'avenue');
  addSegment(0, -620, 0, -750, 12, 'avenue');          // Jalan Yap Kwan Seng North
  addSegment(-150, -650, -120, -620, 12, 'street');
  addSegment(-150, -350, -120, -380, 12, 'street');     // Jalan Pinang to KLCC
  addSegment(0, -380, 0, -250, 12, 'street');          // KLCC Park South connector

  // Identify spawn road: KLCC approach connector
  let spawnRoadIdx = 0;
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    if (Math.abs(r.points[0][0]) < 5 && Math.abs(r.points[0][1] - (-250)) < 15) {
      spawnRoadIdx = i;
      break;
    }
  }

  return { nodes, roads, spawnRoadIdx };
}

// ---------------- 3D elevated highway builder (AKLEH) ----------------
function buildHighways() {
  const aklehKeyframes = [
    { x: 920, y: 0.05, z: -80 },  // East Ampang on-ramp (ground)
    { x: 860, y: 1.8,  z: -95 },
    { x: 800, y: 4.8,  z: -110 },
    { x: 730, y: 7.8,  z: -125 },
    { x: 650, y: 9.0,  z: -145 }, // Elevated cruising altitude at 9m
    { x: 500, y: 9.0,  z: -185 },
    { x: 350, y: 9.0,  z: -235 },
    { x: 200, y: 9.0,  z: -290 },
    { x: 50,  y: 9.0,  z: -350 },
    { x: -100, y: 9.0, z: -415 },
    { x: -250, y: 9.0, z: -490 },
    { x: -400, y: 9.0, z: -570 },
    { x: -520, y: 7.2, z: -630 }, // West off-ramp descending
    { x: -600, y: 4.2, z: -670 },
    { x: -680, y: 1.2, z: -710 },
    { x: -750, y: 0.05, z: -740 } // West off-ramp ground
  ];

  const densePoints = [];
  for (let i = 0; i < aklehKeyframes.length - 1; i++) {
    const p0 = aklehKeyframes[i];
    const p1 = aklehKeyframes[i + 1];
    const segDist = Math.hypot(p1.x - p0.x, p1.z - p0.z);
    const steps = Math.max(2, Math.round(segDist / 8));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const yt = t * t * (3 - 2 * t);
      densePoints.push([
        r2(p0.x + (p1.x - p0.x) * t),
        r2(p0.y + (p1.y - p0.y) * yt),
        r2(p0.z + (p1.z - p0.z) * t)
      ]);
    }
  }
  const last = aklehKeyframes[aklehKeyframes.length - 1];
  densePoints.push([r2(last.x), r2(last.y), r2(last.z)]);

  return [{
    name: 'AKLEH Elevated Highway',
    width: 17,
    points: densePoints
  }];
}

// ---------------- bridges builder ----------------
function buildBridges() {
  return [
    {
      width: 16,
      points: [
        [-150, -250],
        [-150, -210],
        [-150, -170]
      ]
    },
    {
      width: 14,
      points: [
        [790, -170],
        [790, -140],
        [790, -110]
      ]
    }
  ];
}

// ---------------- map assembly ----------------
function buildMap() {
  const roadGraph = buildRoads();
  const highways = buildHighways();
  const bridges = buildBridges();

  // Spawn on Persiaran KLCC South Approach facing North directly towards KLCC Twin Towers!
  // Position: x = 0, z = -320, heading north (yaw = Math.PI)
  const spawnX = 0;
  // On the KLCC connectors (x = 0 runs -620..-750 and -380..-250). The old -320 was the
  // midpoint of the gap between those two connectors, and it put the car 60 m from any road
  // (check-map-bounds: "spawn 60 units from nearest road"), i.e. off the drivable network.
  const spawnZ = -250;
  const spawnYaw = Math.PI; // Facing North straight towards KLCC Petronas Twin Towers!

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
      position: [spawnX, spawnZ],
      yaw: spawnYaw,
      road: roadGraph.spawnRoadIdx,
    },
    downtown: [KLCC.x, KLCC.z],
    nodes: roadGraph.nodes,
    roads: roadGraph.roads,
    buildings: [],
    towers: [],
    fillers: [],
    highways,
    bridges,
    seawalls: [],
    guardrails: [],
    lamps: [],
    props: [],
    wires: [],
    signs: [],
    screens: [],
    landmarks: { assets: [], placements: [] },
  };

  return { map, roadGraph };
}

// ---------------- placements builder ----------------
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

  const distToSegment = (px, pz, x0, z0, x1, z1) => {
    const dx = x1 - x0, dz = z1 - z0;
    const l2 = dx * dx + dz * dz;
    if (l2 === 0) return Math.hypot(px - x0, pz - z0);
    const t = Math.max(0, Math.min(1, ((px - x0) * dx + (pz - z0) * dz) / l2));
    return Math.hypot(px - (x0 + t * dx), pz - (z0 + t * dz));
  };

  const distanceToAnyRoad = (x, z) => {
    let best = Infinity;
    for (const road of map.roads) {
      for (let i = 0; i < road.points.length - 1; i++) {
        const [x0, z0] = road.points[i];
        const [x1, z1] = road.points[i + 1];
        const d = distToSegment(x, z, x0, z0, x1, z1);
        if (d < best) best = d;
      }
    }
    return best;
  };

  const minClearanceToAllRoads = (x, z, radius) => {
    let minClr = Infinity;
    for (const road of map.roads) {
      for (let i = 0; i < road.points.length - 1; i++) {
        const [x0, z0] = road.points[i];
        const [x1, z1] = road.points[i + 1];
        const d = distToSegment(x, z, x0, z0, x1, z1);
        const clr = d - road.width / 2 - radius;
        if (clr < minClr) minClr = clr;
      }
    }
    return minClr;
  };

  // 1. BUILDINGS FLANKING ALL 180+ STREETS
  // Stride 5: [idx, x, z, rotY, scale]
  // Landmark clearings come from the single table (twins share one downtown zone).
  const clearings = LM.KLCC_TOWERS.length
    ? [{ x: LM.KLCC_TOWERS[0].placement.x, z: LM.KLCC_TOWERS[0].placement.z, r: 180 }]
    : [];
  for (const l of LM.LANDMARKS) {
    const p = l.placement;
    // A mountain is a landscape feature: the procedural city is generated *over* its slopes,
    // so it gets one clearing for its base (no sightline ring, no per-row pads that would
    // bulldoze the whole northern third of the map).
    if (l.kind === 'mountain') {
      clearings.push({ x: p.x, z: p.z, r: Math.max(l.clearance || 90, 24) });
      continue;
    }
    // A rotated landmark's world footprint is the table hull swapped (rotY 90), so its
    // clearing samples the deck axis, not the model axis.
    const alongZ = Math.abs(Math.sin((p.rotY * Math.PI) / 180)) > 0.5;
    const hullBox = (l.hull || []).reduce(
      (b, h) => [Math.min(b[0], h[0]), Math.min(b[2], h[2]), Math.max(b[1], h[3]), Math.max(b[3], h[5])],
      [Infinity, Infinity, -Infinity, -Infinity]
    );
    const halfX = (hullBox[3] - hullBox[0]) * p.scale / 2;
    const halfZ = (hullBox[1] - hullBox[2]) * p.scale / 2;
    const half = Math.max(alongZ ? halfZ : halfX, alongZ ? halfX : halfZ);
    const samples = alongZ ? 7 : 1;
    // The pad extends to the hull edge (half) plus the table clearance, so no generated filler
    // can stand on the deck itself (a radius that only reaches `clearance` still leaves the deck
    // tips inside the seam of two sampling circles).
    const pad = half + Math.max(l.clearance || 90, 24);
    for (let k = 0; k < samples; k++) {
      const off = samples === 1 ? 0 : (k / (samples - 1) - 0.5) * 2 * half;
      clearings.push({ x: p.x, z: p.z + off, r: pad });
    }
    // A wide landmark (a mall, a massif) is cleared across its short axis too: sample a grid
    // over the hull so every part of the footprint — not only its centre line — is free.
    const rowStep = Math.max(alongZ ? halfX : halfZ, 12);
    const rowSpan = alongZ ? halfX : halfZ;
    for (let off = -rowSpan; off <= rowSpan; off += rowStep) {
      if (Math.abs(off) < 1e-6) continue;
      const rowPad = Math.max(l.clearance || 90, 24) + Math.min(half, 40);
      clearings.push({ x: p.x + (alongZ ? off : 0), z: p.z + (alongZ ? 0 : off), r: rowPad });
    }
    // The deck is 15 m wide across its axis: a second row offset sideways keeps the whole
    // footprint (not only its centre line) clear of generated fillers.
    const across = alongZ ? (l.hull || []).reduce((m, b) => Math.max(m, b[3] - b[0]), 0) * p.scale / 2 : 0;
    for (const side of across > 6 ? [-across, across] : [0]) {
      for (let k = 0; k < samples; k++) {
        const off = samples === 1 ? 0 : (k / (samples - 1) - 0.5) * 2 * half;
        clearings.push({ x: p.x + side, z: p.z + off, r: Math.max(l.clearance || 90, 24) });
      }
    }
    // Sightline: a low landmark is genuinely invisible if generated city sits between every
    // reachable road and the landmark's own footprint. The KL Tower orbital intentionally
    // crosses the tower plaza (kind 'plaza', it flies over), so it is exempt; a street set
    // (kind 'sign', an LRT station spanning its road) is visible from that road by
    // construction. Any other landmark gets a wider clearing in every direction.
    if (l.kind !== 'plaza' && l.kind !== 'sign') {
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        clearings.push({ x: p.x + Math.cos(a) * (half + 70), z: p.z + Math.sin(a) * (half + 70), r: 70 });
      }
    }
  }
  const inClearing = (x, z) => clearings.some((c) => Math.hypot(x - c.x, z - c.z) < c.r);
  for (const road of map.roads) {
    const spacing = road.width >= 16 ? 26 : 32;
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
          if (rand() < 0.20) continue; // alleyway openings
          const idx = Math.floor(rand() * kitBuildings);          const bldAsset = KIT_SIZES.buildings[idx];
          const dK = Math.hypot(cx - KLCC.x, cz - KLCC.z);
          const nearDowntown = dK < 350;
          const scale = 0.75 + rand() * 0.4 + (nearDowntown ? 0.35 : 0);
          const bldRad = Math.hypot(bldAsset.width / 2, bldAsset.depth / 2) * scale;
          const offset = road.width / 2 + bldRad + 3.5 + rand() * 4;
          const bx = cx + Math.sin(ang) * offset * side;
          const bz = cz - Math.cos(ang) * offset * side;

          // Spawn clearing: 40m clear
          if (Math.hypot(bx - map.spawn.position[0], bz - map.spawn.position[1]) < 40) continue;
          // Landmark plaza / clearance zone
          if (inClearing(bx, bz)) continue;
          // Must not encroach on any other road
          if (minClearanceToAllRoads(bx, bz, bldRad) < 1.2) continue;

          const rotY = ((-ang + Math.PI / 2) + Math.PI * 2) % (Math.PI * 2);
          buildings.push(idx, r2(bx), r2(bz), r2(rotY), r2(scale));
        }
      }
    }
  }

  // 2. BACKGROUND TOWERS (Skyline in deep block courtyards)
  const validTowerIndices = [0, 2, 3, 4, 5, 6, 8, 10, 11, 12, 13, 15, 16, 17, 18, 19, 20];
  for (let i = 0; i < 450; i++) {
    const x = BOUNDS.minX + 60 + rand() * (BOUNDS.maxX - BOUNDS.minX - 120);
    const z = BOUNDS.minZ + 60 + rand() * (BOUNDS.maxZ - BOUNDS.minZ - 120);
    if (inClearing(x, z)) continue; // landmark keep-out zones
    if (Math.hypot(x - map.spawn.position[0], z - map.spawn.position[1]) < 50) continue;

    const idx = validTowerIndices[Math.floor(rand() * validTowerIndices.length)];
    const towerAsset = KIT_SIZES.towers[idx];
    const scale = 0.85 + rand() * 0.5;
    const towerRadius = Math.hypot(towerAsset.width / 2, towerAsset.depth / 2) * scale;

    if (distanceToAnyRoad(x, z) < towerRadius + 14) continue;
    const rotY = rand() * Math.PI * 2;
    towers.push(idx, r2(x), r2(z), r2(rotY), r2(scale));
  }

  // 3. STREET LAMPS (along all boulevards, avenues, and major streets)
  for (const road of map.roads) {
    const spacing = road.width >= 16 ? 40 : 50;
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
          const off = road.width / 2 + 2.2;
          const lx = cx + Math.sin(ang) * off * side;
          const lz = cz - Math.cos(ang) * off * side;
          const lampRotY = ((-ang + Math.PI / 2) + Math.PI * 2) % (Math.PI * 2);
          lamps.push(r2(lx), r2(lz), r2(lampRotY), 1);
        }
      }
    }
  }

  // 4. FILLERS (City block infill between roads)
  for (let i = 0; i < 4000; i++) {
    const x = BOUNDS.minX + 30 + rand() * (BOUNDS.maxX - BOUNDS.minX - 60);
    const z = BOUNDS.minZ + 30 + rand() * (BOUNDS.maxZ - BOUNDS.minZ - 60);
    const dK = Math.hypot(x - KLCC.x, z - KLCC.z);
    if (dK < 160) continue; // KLCC plaza
    if (Math.hypot(x - map.spawn.position[0], z - map.spawn.position[1]) < 45) continue;
    if (distanceToAnyRoad(x, z) < 22) continue; // keep off roads

    fillers.push(
      r2(x), r2(z),
      r2(rand() * Math.PI * 2),
      r2(5 + rand() * 16), r2(5 + rand() * 16),
      r2(3 + rand() * 18 * (dK < 350 ? 1.5 : 1)),
      Math.floor(rand() * 1000000)
    );
  }

  // 5. CYBERPUNK NEON SIGNS (lining all major thoroughfares and KLCC plaza)
  const addSign = (x, z) => {
    const idx = Math.floor(rand() * kitSigns);
    const yOff = 3 + rand() * 12;
    const rotY = rand() * Math.PI * 2;
    const scale = 0.7 + rand() * 0.6;
    signs.push(idx, r2(x), r2(yOff), r2(z), r2(rotY), r2(scale));
  };

  for (const road of map.roads) {
    if (road.width < 12) continue;
    for (let i = 0; i < road.points.length - 1; i++) {
      const [x0, z0] = road.points[i];
      const [x1, z1] = road.points[i + 1];
      const ang = Math.atan2(z1 - z0, x1 - x0);
      for (const side of [-1, 1]) {
        if (rand() < 0.45) {
          const off = road.width / 2 + 4.5 + rand() * 5;
          const sx = (x0 + x1) / 2 + Math.sin(ang) * off * side;
          const sz = (z0 + z1) / 2 - Math.cos(ang) * off * side;
          addSign(sx, sz);
        }
      }
    }
  }

  // KLCC hotspot neon ring
  for (let i = 0; i < 220; i++) {
    const a = rand() * Math.PI * 2;
    const r = 85 + rand() * 125;
    addSign(KLCC.x + Math.cos(a) * r, KLCC.z + Math.sin(a) * r);
  }

  // 6. AD SCREENS
  const screenSpots = [
    [KLCC.x - 110, 6, KLCC.z + 100], [KLCC.x + 110, 6, KLCC.z + 100],
    [KLCC.x - 110, 6, KLCC.z - 100], [KLCC.x + 110, 6, KLCC.z - 100],
    [KLCC.x, 6, KLCC.z + 130], [KLCC.x, 6, KLCC.z - 130],
    [-150, 6, -450], [-150, 6, -250], [-150, 6, 0], [310, 6, 0],
    [790, 6, 0], [790, 6, 260]
  ];
  for (let i = 0; i < screenSpots.length; i++) {
    const [x, y, z] = screenSpots[i];
    screens.push(1, r2(x), y, r2(z), r2(rand()), r2(rand()), Math.floor(rand() * 10));
  }

  // 7. LANDMARKS (table-driven: twins + forma-built KL landmarks).
  // Stride 6: [assetIndex, x, yOff, z, rotY, scale] — D-11. Values come from
  // tools/landmarks/data.js so the map, the minimap and the kit cannot drift apart.
  map.landmarks.assets = LM.assets();
  map.landmarks.placements = LM.placements();
  if (map.landmarks.placements.length !== 6 * map.landmarks.assets.length) {
    throw new Error(`landmark placements must be stride 6 (got ${map.landmarks.placements.length} for ${map.landmarks.assets.length} assets)`);
  }
  // Each landmark's footprint must resolve inside the kit that ships with the overlay.
  {
    const kitPath = path.join(MOD, 'overlay', 'models', 'game', 'city', 'kit.json');
    const kit = JSON.parse(fs.readFileSync(kitPath, 'utf8').replace(/^\uFEFF/, ''));
    const kitNames = new Set(kit.towers.map((t) => t.name));
    const missing = map.landmarks.assets.filter((a) => !kitNames.has(a));
    if (missing.length) throw new Error(`landmark asset(s) missing from ${kitPath}: ${missing.join(', ')}`);
  }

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
  const { map, roadGraph } = buildMap();
  buildPlacements(map, roadGraph);

  const outDir = path.join(MOD, 'overlay', 'maps', 'ampang');
  const metroDir = path.join(MOD, 'overlay', 'maps', 'metro');
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(metroDir, { recursive: true });

  const json = JSON.stringify(map);
  fs.writeFileSync(path.join(outDir, 'map.json'), json);
  fs.writeFileSync(path.join(metroDir, 'map.json'), json);
  fs.writeFileSync(path.join(MOD, 'mod.json'), JSON.stringify({ name: 'ampang', version: '0.3.0' }, null, 2) + '\n');

  console.log(`ampang map.json written (${json.length} bytes):`);
  // The LAST stdout line is a one-line verdict so `inspect-verdict --run` can gate this.
  const summary = {
    'nodes': map.nodes.length,
    'roads': map.roads.length,
    'highways': map.highways.length,
    'buildings': map.buildings.length / 5,
    'towers': map.towers.length / 5,
    'lamps': map.lamps.length / 4,
    'landmarks': map.landmarks.assets.length,
    'placements': map.landmarks.placements.length,
    'signs': map.signs.length / 6,
    'fillers': map.fillers.length / 7,
  };
  for (const [k, v] of Object.entries(summary)) console.log(`  - ${k}: ${v}`);
  {
    const kitPath = path.join(MOD, 'overlay', 'models', 'game', 'city', 'kit.json');
    const kit = JSON.parse(fs.readFileSync(kitPath, 'utf8').replace(/^\uFEFF/, ''));
    const kitNames = new Set(kit.towers.map((t) => t.name));
    const missing = map.landmarks.assets.filter((a) => !kitNames.has(a));
    const strideOk = map.landmarks.placements.length === 6 * map.landmarks.assets.length;
    console.log(JSON.stringify({ ok: missing.length === 0 && strideOk, verdict: missing.length === 0 && strideOk ? 'PASS' : 'FAIL', bytes: json.length, landmarks: map.landmarks.assets, missing, strideOk }));
  }
}

try { main(); } catch (e) { console.error('HARNESS ERROR:', e); process.exit(2); }
