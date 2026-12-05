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
    // p.rotY is radians (engine convention since the 13-02 Saloma fix).
    const alongZ = Math.abs(Math.sin(p.rotY)) > 0.5;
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
  // Phase 13 (13-03): buildings get their own RNG stream. The legacy loop below
  // still runs on the shared stream (result discarded) so towers/fillers/lamps
  // downstream consume exactly the same draws as before and do not re-roll.
  // IN-03: the legacy loop below runs ONLY to consume the shared rand()
  // stream in the original order (its placements were always discarded).
  // Do not delete the draws: downstream towers/fillers/lamps re-roll.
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
          void idx; void rotY; // IN-03: dead accumulation removed; draws preserved
        }
      }
    }
  }
  // (IN-03: formerly `void legacyBuildings;` — no accumulation remains.)

  // 1b. BUILDINGS (Phase 13 density: own stream, denser, adjacency-disciplined,
  // district index-order assignment). Buildings re-roll once (see plan 13-03).
  {
    const brand = mulberry32(20261124 ^ 0x424c4443);
    const nearestRoadOf = (px, pz) => {
      let best = null;
      map.roads.forEach((road, ri) => {
        const [x0, z0] = road.points[0], [x1, z1] = road.points[1];
        const { d, along } = (() => {
          const dx = x1 - x0, dz = z1 - z0;
          const l2 = dx * dx + dz * dz;
          const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - x0) * dx + (pz - z0) * dz) / l2));
          return { d: Math.hypot(px - (x0 + t * dx), pz - (z0 + t * dz)), along: t * Math.hypot(dx, dz) };
        })();
        const side = Math.sign((x1 - x0) * (pz - z0) - (z1 - z0) * (px - x0)) || 1;
        if (!best || d < best.d) best = { d, along, road: ri, side, type: road.type };
      });
      return best;
    };
    const assignedHistory = new Map(); // "road:side" -> last variants in emission order
    for (const road of map.roads) {
      const spacing = road.width >= 16 ? 24 : 30;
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
            if (brand() < 0.12) continue; // alleyway openings
            let placed = false;
            for (let attempt = 0; attempt < 9 && !placed; attempt++) {
              const idx = Math.floor(brand() * kitBuildings);
              const bldAsset = KIT_SIZES.buildings[idx];
              const dK = Math.hypot(cx - KLCC.x, cz - KLCC.z);
              const nearDowntown = dK < 350;
              const scale = Math.min(0.75 + brand() * 0.4 + (nearDowntown ? 0.25 : 0), 1.25);
              const bldRad = Math.hypot(bldAsset.width / 2, bldAsset.depth / 2) * scale;
              const offset = road.width / 2 + bldRad + 3.5 + brand() * 4;
              const bx = cx + Math.sin(ang) * offset * side;
              const bz = cz - Math.cos(ang) * offset * side;
              if (Math.hypot(bx - map.spawn.position[0], bz - map.spawn.position[1]) < 40) break;
              if (inClearing(bx, bz)) break;
              if (minClearanceToAllRoads(bx, bz, bldRad) < 1.2) break;
              const assign = nearestRoadOf(bx, bz);
              const key = `${assign.road}:${assign.side}`;
              const hist = assignedHistory.get(key) || [];
              if (hist.slice(-5).includes(idx)) continue; // adjacency redraw
              const rotY = ((-ang + Math.PI / 2) + Math.PI * 2) % (Math.PI * 2);
              buildings.push(idx, r2(bx), r2(bz), r2(rotY), r2(scale));
              hist.push(idx);
              assignedHistory.set(key, hist);
              placed = true;
            }
          }
        }
      }
    }

    // Adjacency repair in checker-derivation space (nearest road+side, along
    // order): any remaining repeat within six consecutive facades gets its
    // variant redrawn (radius-compatible, clearance rechecked).
    const buildingRows = () => {
      const out = [];
      for (let i = 0; i < buildings.length; i += 5) out.push({ row: i / 5, idx: buildings[i], x: buildings[i + 1], z: buildings[i + 2], rotY: buildings[i + 3], scale: buildings[i + 4] });
      return out;
    };
    for (let pass = 0; pass < 40; pass++) {
      const rowsNow = buildingRows();
      const groups = new Map();
      for (const r of rowsNow) {
        const a = nearestRoadOf(r.x, r.z);
        const key = `${a.road}:${a.side}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push({ ...r, along: a.along });
      }
      let violation = null;
      for (const list of groups.values()) {
        list.sort((p, q) => p.along - q.along);
        for (let j = 0; j < list.length && !violation; j++) {
          const window = list.slice(Math.max(0, j - 5), j + 1);
          if (window.filter((w) => w.idx === list[j].idx).length > 1) violation = list[j];
        }
        if (violation) break;
      }
      if (!violation) break;
      let fixed = false;
      for (let tries = 0; tries < 12 && !fixed; tries++) {
        const cand = Math.floor(brand() * kitBuildings);
        if (cand === violation.idx) continue;
        const asset = KIT_SIZES.buildings[cand];
        const rad = Math.hypot(asset.width / 2, asset.depth / 2) * violation.scale;
        if (minClearanceToAllRoads(violation.x, violation.z, rad) < 1.2) continue;
        // WR-09: the replacement variant must also respect the placement
        // clearings (position-only checks — no-ops for rows the placer
        // already accepted, loud if placer filters ever change).
        if (inClearing(violation.x, violation.z)) continue;
        if (Math.hypot(violation.x - map.spawn.position[0], violation.z - map.spawn.position[1]) < 40) continue;
        buildings[violation.row * 5] = cand;
        fixed = true;
      }
      if (!fixed) buildings.splice(violation.row * 5, 5);
    }
    // WR-09: the repair loop gives up after 40 passes — assert, never emit
    // silently. Recompute violations on the final rows and throw naming the
    // count (the committed map passes with 0; this guards future density edits).
    {
      const rowsFinal = buildingRows();
      const groupsFinal = new Map();
      for (const r of rowsFinal) {
        const a = nearestRoadOf(r.x, r.z);
        const key = `${a.road}:${a.side}`;
        if (!groupsFinal.has(key)) groupsFinal.set(key, []);
        groupsFinal.get(key).push({ ...r, along: a.along });
      }
      let unresolved = 0;
      for (const list of groupsFinal.values()) {
        list.sort((p, q) => p.along - q.along);
        for (let j = 0; j < list.length; j++) {
          const window = list.slice(Math.max(0, j - 5), j + 1);
          if (window.filter((w) => w.idx === list[j].idx).length > 1) unresolved++;
        }
      }
      if (unresolved > 0) {
        throw new Error(`generate-map: adjacency repair gave up with ${unresolved} unresolved adjacent-variant violation(s) after 40 passes — refusing to emit a map that breaks the adjacency rule`);
      }
    }

    // District index-order assignment: the engine hashes ev(index) into the
    // window family (dark s<=0.18; else pink/cool/warm by sin(s*7.31)). Row
    // order is the only per-instance palette lever available from data.
    const evB = (r) => {
      let e = Math.imul(r ^ -1640531527, 2246822507);
      e ^= e >>> 13;
      e = Math.imul(e, 3266489909);
      e ^= e >>> 16;
      return (e >>> 0) / 4294967296;
    };
    const classOf = (i) => {
      const s = evB(i);
      if (s <= 0.18) return 'dark';
      const R = Math.sin(s * 7.31);
      return R > 0.9 ? 'pink' : R >= 0.62 ? 'cool' : 'warm';
    };
    const rowsNow = buildingRows();
    const N = rowsNow.length;
    const pools = { dark: [], pink: [], cool: [], warm: [] };
    for (let i = 0; i < N; i++) pools[classOf(i)].push(i);
    const districts = { corridor: [], downtown: [], rest: [] };
    for (const r of rowsNow) {
      const a = nearestRoadOf(r.x, r.z);
      if (a.type === 'avenue' || a.type === 'boulevard') districts.corridor.push(r.row);
      else if (Math.hypot(r.x - KLCC.x, r.z - KLCC.z) < 350) districts.downtown.push(r.row);
      else districts.rest.push(r.row);
    }
    const finalBuildings = new Array(N);
    const take = (pool, k) => pool.splice(0, k);
    const assignRows = (rowList, darkCount, coolPinkFirst) => {
      const plan = [];
      plan.push(...take(pools.dark, darkCount).map((i) => [i, 'dark']));
      let rest = rowList.length - plan.length;
      if (coolPinkFirst) {
        const wantCP = Math.max(0, Math.ceil(0.4 * rowList.length) - 0);
        const cp = Math.min(rest, wantCP, pools.pink.length + pools.cool.length);
        plan.push(...take(pools.pink, Math.min(cp, pools.pink.length)).map((i) => [i, 'pink']));
        plan.push(...take(pools.cool, cp - plan.filter((p) => p[1] === 'pink').length).map((i) => [i, 'cool']));
        rest = rowList.length - plan.length;
      }
      plan.push(...take(pools.warm, Math.min(rest, pools.warm.length)).map((i) => [i, 'warm']));
      rest = rowList.length - plan.length;
      if (rest > 0 && pools.pink.length) plan.push(...take(pools.pink, Math.min(rest, pools.pink.length)).map((i) => [i, 'pink']));
      rest = rowList.length - plan.length;
      if (rest > 0 && pools.cool.length) plan.push(...take(pools.cool, Math.min(rest, pools.cool.length)).map((i) => [i, 'cool']));
      // WR-09: named generator error instead of a raw TypeError dereference
      // when the global pools cannot fill this district.
      if (plan.length !== rowList.length) {
        throw new Error(`generate-map: district assignment underfilled (plan ${plan.length} indices for ${rowList.length} rows; global pools exhausted — dark=${pools.dark.length} pink=${pools.pink.length} cool=${pools.cool.length} warm=${pools.warm.length})`);
      }
      rowList.forEach((rowIdx, k) => {
        const [finalIdx] = plan[k];
        finalBuildings[finalIdx] = rowsNow[rowIdx];
      });
    };
    assignRows(districts.corridor, Math.floor(0.04 * districts.corridor.length), true);
    assignRows(districts.downtown, Math.floor(0.10 * districts.downtown.length), false);
    assignRows(districts.rest, pools.dark.length, false);
    buildings.length = 0;
    for (const r of finalBuildings) buildings.push(r.idx, r.x, r.z, r.rotY, r.scale);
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

  // 4b. STREET PROPS + CABLES (Phase 13, 13-03 Task 2). Own streams.
  // Trees (Task 3) reserve positions BEFORE props: treePositions is filled by
  // the tree pass inserted above this section (empty until then), and every
  // prop keeps 2.5m clear of a tree.
  const propRand = mulberry32(20261124 ^ 0x50524f50);
  const kitOverlaySigns = JSON.parse(fs.readFileSync(path.join(MOD, 'overlay', 'models', 'game', 'city', 'kit.json'), 'utf8').replace(/^\uFEFF/, ''));
  const wires = [];
  const treePositions = [];
  const mod2pi = (v) => ((v % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const sideOf = (x0, z0, x1, z1, px, pz) => Math.sign((x1 - x0) * (pz - z0) - (z1 - z0) * (px - x0)) || 1;
  const propIdxOf = (name) => kitOverlaySigns.props.findIndex((p) => p.name === name);
  const lampPositions = [];
  for (let i = 0; i < lamps.length; i += 4) lampPositions.push([lamps[i], lamps[i + 1]]);
  const propRadOf = (idx) => {
    const p = kitOverlaySigns.props[idx];
    return p ? Math.hypot(p.width / 2, p.depth / 2) : 1;
  };
  // Object-returning segment distance (the shared distToSegment returns a bare number).
  const segDist = (px, pz, x0, z0, x1, z1) => {
    const dx = x1 - x0, dz = z1 - z0;
    const l2 = dx * dx + dz * dz;
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - x0) * dx + (pz - z0) * dz) / l2));
    return { d: Math.hypot(px - (x0 + t * dx), pz - (z0 + t * dz)), along: t * Math.hypot(dx, dz) };
  };
  function propOk(px, pz, idx) {
    const rad = propRadOf(idx);
    for (const road of map.roads) {
      const [x0, z0] = road.points[0], [x1, z1] = road.points[1];
      const d = distToSegment(px, pz, x0, z0, x1, z1);
      if (d < road.width / 2 + 0.6 + rad + 0.1) return false; // +0.1 margin for output rounding
    }
    if (Math.hypot(px - map.spawn.position[0], pz - map.spawn.position[1]) < 40) return false;
    if (inClearing(px, pz)) return false;
    for (const [lx, lz] of lampPositions) {
      if (Math.hypot(lx - px, lz - pz) < 1.5) return false;
    }
    for (const [tx, tz] of treePositions) {
      if (Math.hypot(tx - px, tz - pz) < 2.5) return false;
    }
    return true;
  }
  function nearestRoadOf2(px, pz) {
    let best = null;
    map.roads.forEach((road, ri) => {
      const [x0, z0] = road.points[0], [x1, z1] = road.points[1];
      const { d, along } = segDist(px, pz, x0, z0, x1, z1);
      const side = Math.sign((x1 - x0) * (pz - z0) - (z1 - z0) * (px - x0)) || 1;
      if (!best || d < best.d) best = { d, along, road: ri, side, type: road.type, width: road.width, x0, z0, x1, z1 };
    });
    return best;
  }
  const finalBuildings = [];
  for (let i = 0; i < buildings.length; i += 5) {
    const idx = buildings[i];
    const asset = kitOverlaySigns.buildings[idx];
    finalBuildings.push({
      idx, x: buildings[i + 1], z: buildings[i + 2], rotY: buildings[i + 3], scale: buildings[i + 4],
      width: asset ? asset.width : 10, depth: asset ? asset.depth : 10,
      rad: asset ? Math.hypot(asset.width / 2, asset.depth / 2) * buildings[i + 4] : 10,
    });
  }
  function flankingRotY(px, pz, side, x0, z0, x1, z1, roadFacadeRotY) {
    let best = null;
    for (const b of finalBuildings) {
      if (sideOf(x0, z0, x1, z1, b.x, b.z) !== side) continue;
      const d = Math.hypot(b.x - px, b.z - pz);
      if (d <= 30 && (!best || d < best.d)) best = { d, rotY: b.rotY };
    }
    return best ? best.rotY : roadFacadeRotY;
  }
  // Trees (D-10a): reserved BEFORE props (props keep 2.5m clear). One tree per
  // 30m alternating sides on avenue/boulevard roads, kerb band. TREES=false is
  // the D-10b fallback when the budget proof fails (see 13-03 Task 3).
  const TREES = true; // restored 13-04: D-10b was caused by a byName() extension bug (pack landmark test), fixed in data.js
  const treeIdx = TREES ? kitOverlaySigns.towers.findIndex((t) => t.name === 'twr_tree') : -1;
  if (TREES && treeIdx < 0) throw new Error('twr_tree missing from overlay kit.json towers[] — build it first: node tools/landmarks/build.js --name twr_tree');
  if (TREES) {
    const treeOk = (px, pz) => {
      for (const road of map.roads) {
        const [x0, z0] = road.points[0], [x1, z1] = road.points[1];
        if (distToSegment(px, pz, x0, z0, x1, z1) < road.width / 2 + 0.6 + 0.4 + 0.1) return false;
      }
      if (Math.hypot(px - map.spawn.position[0], pz - map.spawn.position[1]) < 40) return false;
      if (inClearing(px, pz)) return false;
      for (const [lx, lz] of lampPositions) {
        if (Math.hypot(lx - px, lz - pz) < 1.5) return false;
      }
      return true;
    };
    map.roads.forEach((road) => {
      if (road.type !== 'avenue' && road.type !== 'boulevard') return;
      for (let i = 0; i < road.points.length - 1; i++) {
        const [x0, z0] = road.points[i];
        const [x1, z1] = road.points[i + 1];
        const len = Math.hypot(x1 - x0, z1 - z0);
        const ang = Math.atan2(z1 - z0, x1 - x0);
        const roadFacadeRotY = mod2pi(-ang + Math.PI / 2);
        let seq = 0;
        for (let along = 15; along <= len - 15; along += 30, seq++) {
          const side = seq % 2 === 0 ? 1 : -1;
          const off = road.width / 2 + 1.6;
          const px = x0 + Math.cos(ang) * along + Math.sin(ang) * off * side;
          const pz = z0 + Math.sin(ang) * along - Math.cos(ang) * off * side;
          if (!treeOk(px, pz)) continue;
          treePositions.push([px, pz]);
          towers.push(treeIdx, r2(px), r2(pz), r2(roadFacadeRotY), 1);
        }
      }
    });
  }
  // Static consists at each LRT platform (D-12 accept-static, recorded in
  // 13-04): one per platform side, bed between road and platform, on
  // lit/steady tower indices (seedOffset 100000).
  const TRAINS = true;
  const trainIdx = TRAINS ? kitOverlaySigns.towers.findIndex((t) => t.name === 'twr_lrt_train') : -1;
  if (TRAINS && trainIdx < 0) throw new Error('twr_lrt_train missing from overlay kit.json towers[] — build it first: node tools/landmarks/build.js --name twr_lrt_train');
  if (TRAINS) {
    for (const l of LM.LANDMARKS.filter((x) => x.name.startsWith('twr_lrt_'))) {
      for (const side of [-1, 1]) {
        // Depth ±19.5: outside the platform slab (15.5..18.5). At the plan's
        // ±8.9 the consist sits inside the solid hall box (depth ±16) and is
        // invisible — measured in the first motion capture (13-05).
        towers.push(trainIdx, r2(l.placement.x), r2(l.placement.z + side * 19.5), 0, 1);
      }
    }
    const towerRows = [];
    for (let i = 0; i < towers.length; i += 5) towerRows.push(towers.slice(i, i + 5));
    const evT = (r) => {
      let e = Math.imul(r ^ -1640531527, 2246822507);
      e ^= e >>> 13;
      e = Math.imul(e, 3266489909);
      e ^= e >>> 16;
      return (e >>> 0) / 4294967296;
    };
    const goodTowerIdx = (i) => {
      const s = evT(i + 100000);
      const fr = (v) => v - Math.floor(v);
      return fr(s * 13.7) > 0.06 && fr(s * 29.3) <= 0.9;
    };
    const trainRows = towerRows.filter((r) => r[0] === trainIdx);
    const otherRows = towerRows.filter((r) => r[0] !== trainIdx);
    const finalT = new Array(towerRows.length);
    const usedIdx = new Set();
    let gi = 0;
    for (const tr of trainRows) {
      while (gi < towerRows.length && !goodTowerIdx(gi)) gi++;
      if (gi >= towerRows.length) throw new Error('no lit/steady tower index left for a consist');
      finalT[gi] = tr;
      usedIdx.add(gi);
      gi++;
    }
    let oi = 0;
    for (let i = 0; i < towerRows.length; i++) if (!usedIdx.has(i)) finalT[i] = otherRows[oi++];
    towers.length = 0;
    for (const r of finalT) towers.push(...r);
  }
  const KERB_VARIANTS = ['trash_cart', 'trash_cart_big', 'dumpster', 'barrel', 'bag'].map(propIdxOf);
  const WALL_VARIANTS = ['crate', 'crate_big', 'bag'].map(propIdxOf);
  const BLOCK_VARIANTS = ['crate_big', 'dumpster', 'truck'].map(propIdxOf);
  // Kerb band: 15m cells per side, 25% empty.
  map.roads.forEach((road) => {
    for (let i = 0; i < road.points.length - 1; i++) {
      const [x0, z0] = road.points[i];
      const [x1, z1] = road.points[i + 1];
      const len = Math.hypot(x1 - x0, z1 - z0);
      const ang = Math.atan2(z1 - z0, x1 - x0);
      const roadFacadeRotY = mod2pi(-ang + Math.PI / 2);
      const cells = Math.max(1, Math.floor(len / 15));
      for (let c = 0; c < cells; c++) {
        const along = Math.min((c + 0.5) * 15, len - 1);
        const cx = x0 + Math.cos(ang) * along;
        const cz = z0 + Math.sin(ang) * along;
        for (const side of [-1, 1]) {
          if (propRand() < 0.25) continue;
          for (let attempt = 0; attempt < 6; attempt++) {
            const idx = KERB_VARIANTS[Math.floor(propRand() * KERB_VARIANTS.length)];
            const off = road.width / 2 + 1.2 + propRand() * 1.2;
            // Deterministic escape shifts: inward from the nearer segment end,
            // stepping along past lamp posts (random jitter rarely escapes both).
            const inward = along <= len / 2 ? 1 : -1;
            const shift = [0, 3, -3, 6, -6, 9][attempt] * inward;
            const jx = Math.cos(ang) * shift;
            const jz = Math.sin(ang) * shift;
            const px = cx + jx + Math.sin(ang) * off * side;
            const pz = cz + jz - Math.cos(ang) * off * side;
            if (!propOk(px, pz, idx)) continue;
            props.push(idx, r2(px), r2(pz), r2(flankingRotY(px, pz, side, x0, z0, x1, z1, roadFacadeRotY)), 1);
            break;
          }
        }
      }
      // stop_sign once at the B end of the segment, 3m before the junction.
      {
        const side = (map.roads.indexOf(road) % 2 === 0) ? 1 : -1;
        const idx = propIdxOf('stop_sign');
        const along = Math.max(0, len - 3);
        const cx = x0 + Math.cos(ang) * along;
        const cz = z0 + Math.sin(ang) * along;
        const off = road.width / 2 + 1.2;
        const px = cx + Math.sin(ang) * off * side;
        const pz = cz - Math.cos(ang) * off * side;
        if (propOk(px, pz, idx)) props.push(idx, r2(px), r2(pz), r2(roadFacadeRotY), 1);
      }
    }
  });
  // Wall band: only where a facade stands; 40% of facade cells empty.
  {
    const cells = new Map(); // "road:side:cell" -> {buildings:[], along}
    for (const b of finalBuildings) {
      const a = nearestRoadOf2(b.x, b.z);
      const key = `${a.road}:${a.side}:${Math.floor(a.along / 15)}`;
      if (!cells.has(key)) cells.set(key, { buildings: [], road: a.road, side: a.side, along: a.along });
      cells.get(key).buildings.push(b);
    }
    const lastHatchAlong = new Map();
    for (const [key, cell] of [...cells.entries()].sort()) {
      if (propRand() < 0.4) continue;
      const b = cell.buildings[0];
      const a = nearestRoadOf2(b.x, b.z);
      let dirx = a.x0 - b.x, dirz = a.z0 - b.z;
      // direction from building centre toward its nearest road point
      const dx = a.x1 - a.x0, dz = a.z1 - a.z0;
      const l2 = dx * dx + dz * dz;
      const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((b.x - a.x0) * dx + (b.z - a.z0) * dz) / l2));
      dirx = a.x0 + t * dx - b.x;
      dirz = a.z0 + t * dz - b.z;
      const dl = Math.hypot(dirx, dirz) || 1;
      dirx /= dl; dirz /= dl;
      const px = b.x + dirx * (b.rad + 0.8);
      const pz = b.z + dirz * (b.rad + 0.8);
      const hatchKey = `${cell.road}:${cell.side}`;
      const lastHatch = lastHatchAlong.get(hatchKey) ?? -Infinity;
      let idx;
      if (cell.along - lastHatch >= 60 && propRand() < 0.5) {
        idx = propIdxOf('hatch');
        lastHatchAlong.set(hatchKey, cell.along);
      } else {
        idx = WALL_VARIANTS[Math.floor(propRand() * WALL_VARIANTS.length)];
      }
      if (propOk(px, pz, idx)) props.push(idx, r2(px), r2(pz), r2(b.rotY), 1);
    }
    // lamp_wall on filled facades wider than 12m: centred, 0.4m proud.
    for (const b of finalBuildings) {
      if (b.width * b.scale <= 12) continue;
      const a = nearestRoadOf2(b.x, b.z);
      const dx = a.x1 - a.x0, dz = a.z1 - a.z0;
      const l2 = dx * dx + dz * dz;
      const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((b.x - a.x0) * dx + (b.z - a.z0) * dz) / l2));
      let dirx = a.x0 + t * dx - b.x, dirz = a.z0 + t * dz - b.z;
      const dl = Math.hypot(dirx, dirz) || 1;
      dirx /= dl; dirz /= dl;
      const px = b.x + dirx * (b.rad + 0.4);
      const pz = b.z + dirz * (b.rad + 0.4);
      const idx = propIdxOf('lamp_wall');
      if (propOk(px, pz, idx)) props.push(idx, r2(px), r2(pz), r2(b.rotY), 1);
    }
  }
  // Block band: around each filler block; 30% of blocks empty.
  {
    const truckPositions = [];
    const perimeterPoint = (f, u) => {
      // u in [0,1) around the rect perimeter; returns world point + outward normal.
      const w = f.w, d = f.d;
      const per = 2 * (w + d);
      let s = ((u % 1) + 1) % 1 * per;
      let lx, lz, nx, nz;
      if (s < w) { lx = -w / 2 + s; lz = -d / 2; nx = 0; nz = -1; }
      else if ((s -= w) < d) { lx = w / 2; lz = -d / 2 + s; nx = 1; nz = 0; }
      else if ((s -= d) < w) { lx = w / 2 - s; lz = d / 2; nx = 0; nz = 1; }
      else { s -= w; lx = -w / 2; lz = d / 2 - s; nx = -1; nz = 0; }
      const c = Math.cos(f.yaw), sn = Math.sin(f.yaw);
      return {
        x: f.x + lx * c + lz * sn, z: f.z - lx * sn + lz * c,
        nx: nx * c + nz * sn, nz: -nx * sn + nz * c,
      };
    };
    for (let i = 0; i < fillers.length; i += 7) {
      const f = { x: fillers[i], z: fillers[i + 1], yaw: fillers[i + 2], w: fillers[i + 3], d: fillers[i + 4] };
      if (propRand() < 0.3) continue;
      const count = propRand() < 0.7 ? 2 : 1;
      for (let k = 0; k < count; k++) {
        const pt = perimeterPoint(f, propRand() + k * 0.37);
        const px = pt.x + pt.nx * 1.5;
        const pz = pt.z + pt.nz * 1.5;
        let idx = BLOCK_VARIANTS[Math.floor(propRand() * BLOCK_VARIANTS.length)];
        if (idx === propIdxOf('truck') && truckPositions.some(([tx, tz]) => Math.hypot(tx - px, tz - pz) < 120)) {
          idx = propIdxOf('crate_big');
        }
        if (!propOk(px, pz, idx)) continue;
        props.push(idx, r2(px), r2(pz), r2(propRand() * Math.PI * 2), 1);
        if (idx === propIdxOf('truck')) truckPositions.push([px, pz]);
      }
    }
  }
  // Cables: one wire between consecutive lamp posts on street/avenue roads.
  {
    const wireRand = mulberry32(20261124 ^ 0x57495245);
    map.roads.forEach((road) => {
      if (road.type !== 'street' && road.type !== 'avenue') return;
      const spacing = road.width >= 16 ? 40 : 50;
      for (let i = 0; i < road.points.length - 1; i++) {
        const [x0, z0] = road.points[i];
        const [x1, z1] = road.points[i + 1];
        const len = Math.hypot(x1 - x0, z1 - z0);
        const steps = Math.max(1, Math.floor(len / spacing));
        const ang = Math.atan2(z1 - z0, x1 - x0);
        for (const side of [-1, 1]) {
          let prev = null;
          for (let s = 0; s < steps; s++) {
            const t = (s + 0.5) / steps;
            const cx = x0 + (x1 - x0) * t;
            const cz = z0 + (z1 - z0) * t;
            const off = road.width / 2 + 2.2;
            const lx = r2(cx + Math.sin(ang) * off * side);
            const lz = r2(cz - Math.cos(ang) * off * side);
            if (prev && Math.hypot(lx - prev[0], lz - prev[1]) <= 55) {
              wires.push(prev[0], 7.0, prev[1], lx, 7.0, lz, r2(0.6 + wireRand() * 0.6));
            }
            prev = [lx, lz];
          }
        }
      }
    });
  }

  // 5. CYBERPUNK NEON SIGNS (Phase 13, 13-02: tiered, mount-pinned,
  // street-facing, index-ordered). Own RNG stream so signs/screens never
  // re-roll the earlier sections; the main rand() stream ends at §4.
  // Stride 6 rows are [assetIdx, x, yOff, z, rotY, scale] (engine Dd, live-proven).
  const signRand = mulberry32(20261124 ^ 0x5249474e);
  const SIGN_TIERS = {
    2: [8, 15],
    3: [0, 1, 2, 3, 5, 6, 10, 11, 13, 18, 19, 20, 21, 22],
    4: [4, 7, 9, 12, 16, 17],
  };
  const SIGN_BAND = {};
  for (const i of [0, 3, 5, 10, 18, 22]) SIGN_BAND[i] = 'cyan';
  for (const i of [1, 6, 8, 11, 12, 13, 15, 16, 19, 21]) SIGN_BAND[i] = 'pink';
  for (const i of [4, 9]) SIGN_BAND[i] = 'amber';
  for (const i of [2, 7, 17, 20]) SIGN_BAND[i] = 'green'; // sign_20 glow is green; the plan band list omitted it
  const FALLBACK_FACADE_H = 21;
  // The bundle's per-instance seed hash (kit material gates emissive on
  // ev(index + seedOffset); signs seedOffset = 300000). Copied from the bundle:
  //   function ev(r){let e=Math.imul(r^-1640531527,2246822507);e^=e>>>13;
  //   e=Math.imul(e,3266489909);e^=e>>>16;return (e>>>0)/4294967296;}
  const evHash = (r) => {
    let e = Math.imul(r ^ -1640531527, 2246822507);
    e ^= e >>> 13;
    e = Math.imul(e, 3266489909);
    e ^= e >>> 16;
    return (e >>> 0) / 4294967296;
  };
  const fract = (v) => v - Math.floor(v);
  const isGoodSignIndex = (i) => {
    const s = evHash(i + 300000);
    return fract(s * 13.7) > 0.06 && fract(s * 29.3) <= 0.9 && fract(s * 5.9) * 0.6 + 0.55 >= 0.7;
  };
  const placedBuildings = [];
  for (let i = 0; i < buildings.length; i += 5) {
    const bIdx = buildings[i];
    const bk = kitOverlaySigns.buildings[bIdx];
    placedBuildings.push({
      x: buildings[i + 1], z: buildings[i + 2], rotY: buildings[i + 3], scale: buildings[i + 4],
      h: (bk ? bk.height : 21) * buildings[i + 4],
      hw: ((bk ? bk.width : 0) * buildings[i + 4]) / 2,
      hd: ((bk ? bk.depth : 0) * buildings[i + 4]) / 2,
    });
  }
  // WR-04: a sign whose (x,z) lies inside a building footprint is buried in
  // the building mesh — never emit it (rotated-rect test, scaled half-extents).
  function insideBuildingFootprint(px, pz) {
    for (const b of placedBuildings) {
      if (!b.hw || !b.hd) continue;
      const dx = px - b.x, dz = pz - b.z;
      if (Math.abs(dx) > b.hw + b.hd || Math.abs(dz) > b.hw + b.hd) continue;
      const cr = Math.cos(b.rotY), sr = Math.sin(b.rotY);
      const lx = dx * cr - dz * sr, lz = dx * sr + dz * cr;
      if (Math.abs(lx) <= b.hw && Math.abs(lz) <= b.hd) return true;
    }
    return false;
  }
  const signCandidates = [];
  let signSkipped = 0;
  const lastTier2At = new Map(); // variant -> {x,z} for the 200m big-board rule
  function facadeFor(px, pz, x0, z0, x1, z1, side, roadFacadeRotY) {
    // WR-04 side bug: the slot `side` parameter is the perpendicular offset
    // sign in emitSign's placement formula, whose cross-product sideOf() is
    // its NEGATIVE — the old comparison searched for facades on the OPPOSITE
    // side of the road from the sign, so 459/474 signs fell back to the
    // fictional 21m facade. Match buildings to the sign's own side.
    const signSide = sideOf(x0, z0, x1, z1, px, pz);
    let best = null;
    for (const b of placedBuildings) {
      if (sideOf(x0, z0, x1, z1, b.x, b.z) !== signSide) continue;
      // Distance to the building RECTANGLE (centre distance misses big
      // buildings whose walls are right at the sign): local-frame clamp.
      const dx = px - b.x, dz = pz - b.z;
      const cr = Math.cos(b.rotY), sr = Math.sin(b.rotY);
      const lx = dx * cr - dz * sr, lz = dx * sr + dz * cr;
      const ex = Math.max(Math.abs(lx) - b.hw, 0), ez = Math.max(Math.abs(lz) - b.hd, 0);
      const d = Math.hypot(ex, ez);
      if (d <= 30 && (!best || d < best.d)) best = { d, h: b.h, rotY: b.rotY };
    }
    void side;
    return best
      ? { height: best.h, rotY: best.rotY, source: 'building' }
      : { height: FALLBACK_FACADE_H, rotY: roadFacadeRotY, source: 'fallback21' };
  }
  function pickVariant(tier, scale, facadeH, x, z, bandCounts, bandCap) {
    const pool = [...SIGN_TIERS[tier]];
    for (let round = 0; round < 4; round++) {
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(signRand() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      for (const v of pool) {
        const s = kitOverlaySigns.signs[v];
        const hh = s.height * scale;
        if (hh > 0.34 * facadeH) continue;
        // Mount pinning needs the clamp window [lo,hi] to reach mount±1.45.
        if (s.mount - 1.4 > facadeH - hh / 2 - 0.05) continue;
        if (s.mount + 1.4 < hh / 2 + 0.55) continue;
        if (bandCounts && (bandCounts[SIGN_BAND[v]] || 0) >= bandCap) continue;
        let near = 0;
        for (const c of signCandidates) {
          if (c.idx === v && Math.hypot(c.x - x, c.z - z) <= 24) near++;
        }
        // Stricter than the checker's anchored count (<=2 within 24m of any
        // anchor): forbid any same-variant pair within 24m at emission.
        if (near >= 1) continue;
        return v;
      }
    }
    return -1;
  }
  // Emit one sign; returns the tier actually used (Tier-2 falls back to Tier-3
  // when the 200m big-board rule blocks it), or 0 when the slot is skipped.
  function emitSign(wantTier, x, z, roadIdx, side, facadeRotY, facadeH, bandCounts, bandCap, facadeSource = 'fallback21') {
    // WR-04: never emit a sign buried inside a building footprint.
    if (insideBuildingFootprint(x, z)) { signSkipped++; return 0; }
    let tier = wantTier;
    if (tier === 2) {
      const bothBlocked = SIGN_TIERS[2].every((v) => {
        const last = lastTier2At.get(v);
        return last && Math.hypot(last.x - x, last.z - z) < 200;
      });
      if (bothBlocked) tier = 3;
    }
    const scale = 0.7 + signRand() * 0.6;
    // WR-04 scoped fallback: a real facade too low for every variant in the
    // tier reclassifies the sign as free-standing (fallback21) instead of
    // dropping the slot — the class is explicit in meta and counted by the
    // checker. (Plaza/ring roads have no buildings at all by design.)
    let fh = facadeH, fsrc = facadeSource;
    let v = pickVariant(tier, scale, fh, x, z, bandCounts, bandCap);
    if (v < 0 && tier === 2) { tier = 3; v = pickVariant(tier, scale, fh, x, z, bandCounts, bandCap); }
    if (v < 0 && fsrc === 'building') {
      fh = FALLBACK_FACADE_H; fsrc = 'fallback21';
      v = pickVariant(tier, scale, fh, x, z, bandCounts, bandCap);
      if (v < 0 && tier === 2) { tier = 3; v = pickVariant(tier, scale, fh, x, z, bandCounts, bandCap); }
    }
    if (v < 0) { signSkipped++; return 0; }
    if (tier === 2) {
      const last = lastTier2At.get(v);
      if (last && Math.hypot(last.x - x, last.z - z) < 200) {
        tier = 3;
        v = pickVariant(tier, scale, fh, x, z, bandCounts, bandCap);
        if (v < 0) { signSkipped++; return 0; }
      }
    }
    const s = kitOverlaySigns.signs[v];
    const h = s.height * scale;
    const lo = h / 2 + 0.55;
    const hi = fh - h / 2 - 0.05;
    const want = s.mount + (signRand() * 2 - 1) * 1.45;
    const yOff = Math.min(Math.max(want, lo), hi);
    const rotY = s.style === 'blade' ? mod2pi(facadeRotY - Math.PI / 2) : mod2pi(facadeRotY + Math.PI / 2);
    const row = [v, r2(x), r2(yOff), r2(z), r2(rotY), r2(scale)];
    signCandidates.push({ idx: v, x: row[1], z: row[3], row, tier, band: SIGN_BAND[v], road: roadIdx, side, facadeHeight: fh, facadeSource: fsrc });
    if (tier === 2) lastTier2At.set(v, { x: row[1], z: row[3] });
    if (bandCounts) bandCounts[SIGN_BAND[v]] = (bandCounts[SIGN_BAND[v]] || 0) + 1;
    return tier;
  }

  // KLCC ring segments (both endpoints on the ring rectangle from buildRoads).
  const RING_PTS = [[-120, -620], [120, -620], [120, -380], [-120, -380]];
  const isRingPt = (x, z) => RING_PTS.some(([px, pz]) => Math.abs(px - x) < 0.01 && Math.abs(pz - z) < 0.01);
  const ringRoadIdx = new Set();
  map.roads.forEach((road, ri) => {
    const [a, b] = road.points;
    if (isRingPt(a[0], a[1]) && isRingPt(b[0], b[1])) ringRoadIdx.add(ri);
  });
  // Ring slot count first (determines how many road clusters fill the total).
  const RING_STEP = 4.5;
  let ringTotal = 0;
  for (const ri of ringRoadIdx) {
    const road = map.roads[ri];
    const len = Math.hypot(road.points[1][0] - road.points[0][0], road.points[1][1] - road.points[0][1]);
    ringTotal += Math.max(0, Math.floor((len - 10) / RING_STEP) + 1);
  }
  const wideIdx = [];
  map.roads.forEach((road, ri) => {
    const segLen = Math.hypot(road.points[1][0] - road.points[0][0], road.points[1][1] - road.points[0][1]);
    // Len>=60 keeps cluster midpoints clear of junction assignment ambiguity
    // (signs must unambiguously belong to their own segment in the checker).
    if (road.width >= 12 && !ringRoadIdx.has(ri) && segLen >= 60) wideIdx.push(ri);
  });
  // Slot target raised 488 -> 532 (2026-12-06, WR-04): inside-footprint
  // skips and real-facade rejections cost ~35-50 slots; the emitted count
  // must stay inside the plan's 450-520 band (checker marker unchanged).
  const clusterCount = Math.max(0, Math.round((532 - ringTotal) / 6));
  const shuffledWide = [...wideIdx];
  for (let i = shuffledWide.length - 1; i > 0; i--) {
    const j = Math.floor(signRand() * (i + 1));
    [shuffledWide[i], shuffledWide[j]] = [shuffledWide[j], shuffledWide[i]];
  }
  const clusterRoads = shuffledWide.slice(0, Math.min(clusterCount, shuffledWide.length)).sort((a, b) => a - b);

  // Road clusters: six slots around the segment midpoint (span 20m), tiers
  // 4/3/4/3/4/3 (every 4th cluster swaps a Tier-3 slot for a Tier-2 big board).
  clusterRoads.forEach((ri, clusterSeq) => {
    const road = map.roads[ri];
    const [x0, z0] = road.points[0], [x1, z1] = road.points[1];
    const ang = Math.atan2(z1 - z0, x1 - x0);
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    const roadFacadeRotY = mod2pi(-ang + Math.PI / 2);
    const slots = [
      [-10, -1, 4], [-6, 1, 3], [-2, -1, 4], [2, 1, 3], [6, -1, 4], [10, 1, 3],
    ];
    if (clusterSeq % 4 === 3) slots[3][2] = 2;
    const bandCounts = {};
    const beforeCluster = signCandidates.length;
    const tier2Snapshot = new Map(lastTier2At);
    for (const [offAlong, side, tier] of slots) {
      const off = road.width / 2 + 4.5 + signRand() * 5;
      const px = mx + Math.cos(ang) * offAlong + Math.sin(ang) * off * side;
      const pz = mz + Math.sin(ang) * offAlong - Math.cos(ang) * off * side;
      const fac = facadeFor(px, pz, x0, z0, x1, z1, side, roadFacadeRotY);
      let used = emitSign(tier, px, pz, ri, side, fac.rotY, fac.height, bandCounts, 2, fac.source);
      if (!used) used = emitSign(tier, px, pz, ri, side, fac.rotY, fac.height, bandCounts, 3, fac.source);
      if (!used) used = emitSign(tier === 3 ? 4 : 3, px, pz, ri, side, fac.rotY, fac.height, bandCounts, 3, fac.source);
    }
    const clusterTiers = () => {
      const c = { 2: 0, 3: 0, 4: 0 };
      for (let i = beforeCluster; i < signCandidates.length; i++) c[signCandidates[i].tier]++;
      return c;
    };
    let ct = clusterTiers();
    if (!(ct[4] >= 3 && (ct[2] >= 1 || ct[3] >= 3))) {
      // Repair: one centre sign of the missing tier inside the same window.
      const need = ct[4] < 3 ? 4 : 3;
      const off = road.width / 2 + 4.5 + signRand() * 5;
      const px = mx + Math.sin(ang) * off;
      const pz = mz - Math.cos(ang) * off;
      const fac = facadeFor(px, pz, x0, z0, x1, z1, 1, roadFacadeRotY);
      emitSign(need, px, pz, ri, 1, fac.rotY, fac.height, bandCounts, 3, fac.source);
      ct = clusterTiers();
    }
    if (!(ct[4] >= 3 && (ct[2] >= 1 || ct[3] >= 3))) {
      // Unrepairable cluster (e.g. every facade too low for Tier-3): drop it
      // whole rather than emit a window that cannot pass.
      signSkipped += signCandidates.length - beforeCluster;
      signCandidates.length = beforeCluster;
      lastTier2At.clear();
      for (const [k, v] of tier2Snapshot) lastTier2At.set(k, v);
    }
  });

  // KLCC ring signs: alternating sides/tiers every 4.5m along the ring roads.
  for (const ri of [...ringRoadIdx].sort((a, b) => a - b)) {
    const road = map.roads[ri];
    const [x0, z0] = road.points[0], [x1, z1] = road.points[1];
    const ang = Math.atan2(z1 - z0, x1 - x0);
    const len = Math.hypot(x1 - x0, z1 - z0);
    const roadFacadeRotY = mod2pi(-ang + Math.PI / 2);
    const recentBands = [];
    let slotSeq = 0;
    for (let along = 5; along <= len - 5; along += RING_STEP, slotSeq++) {
      const side = slotSeq % 2 === 0 ? -1 : 1;
      const tier = slotSeq % 2 === 0 ? 4 : 3;
      const bandCounts = {};
      for (const b of recentBands.slice(-10)) bandCounts[b] = (bandCounts[b] || 0) + 1;
      const off = road.width / 2 + 4.5 + signRand() * 5;
      const px = x0 + Math.cos(ang) * along + Math.sin(ang) * off * side;
      const pz = z0 + Math.sin(ang) * along - Math.cos(ang) * off * side;
      const fac = facadeFor(px, pz, x0, z0, x1, z1, side, roadFacadeRotY);
      // WR-04 fallout: a tier-3 ring slot rejected on band/facade grounds
      // retries with the band cap relaxed (same tier) so 40m ring windows
      // keep their tier-3 minimum; inside-footprint slots still skip.
      let used = emitSign(tier, px, pz, ri, side, fac.rotY, fac.height, bandCounts, 4, fac.source);
      if (!used) used = emitSign(tier, px, pz, ri, side, fac.rotY, fac.height, bandCounts, 8, fac.source);
      if (used) {
        const c = signCandidates[signCandidates.length - 1];
        recentBands.push(c.band);
      }
    }
  }

  // WR-04 fallout repair: inside-footprint skips near the ring corners can
  // starve a 40m ring window of tier-3 signs (checker windows marker).
  // Insert one tier-3 sign on the opposite side of the failing anchor's
  // along-position (never inside a footprint, same emitSign path).
  {
    const ringCum = [];
    let ringPerim = 0;
    for (const s of [...ringRoadIdx].sort((a, b) => a - b).map((ri) => {
      const road = map.roads[ri];
      return { ri, len: Math.hypot(road.points[1][0] - road.points[0][0], road.points[1][1] - road.points[0][1]) };
    })) { ringCum.push({ ...s, start: ringPerim }); ringPerim += s.len; }
    const ringAlongOf = (c) => {
      const seg = ringCum.find((s) => s.ri === c.road);
      const road = map.roads[c.road];
      const [x0, z0] = road.points[0], [x1, z1] = road.points[1];
      const dx = x1 - x0, dz = z1 - z0;
      const l2 = dx * dx + dz * dz;
      const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((c.x - x0) * dx + (c.z - z0) * dz) / l2));
      return seg.start + t * seg.len;
    };
    const ringPointAt = (alongCum, offSigned) => {
      const a = ((alongCum % ringPerim) + ringPerim) % ringPerim;
      const seg = ringCum.find((s) => a <= s.start + s.len) || ringCum[ringCum.length - 1];
      const road = map.roads[seg.ri];
      const [x0, z0] = road.points[0], [x1, z1] = road.points[1];
      const ang = Math.atan2(z1 - z0, x1 - x0);
      const alongSeg = a - seg.start;
      return {
        ri: seg.ri, ang, x0, z0, x1, z1, width: road.width,
        px: x0 + Math.cos(ang) * alongSeg + Math.sin(ang) * offSigned,
        pz: z0 + Math.sin(ang) * alongSeg - Math.cos(ang) * offSigned,
      };
    };
    const circDist = (a, b) => { const d = Math.abs(a - b); return Math.min(d, ringPerim - d); };
    let ringEmitted = signCandidates.filter((c) => ringRoadIdx.has(c.road));
    for (let attempt = 0; attempt < 24; attempt++) {
      const withAlong = ringEmitted.map((c) => ({ c, along: ringAlongOf(c) }));
      let repaired = false;
      for (const { c: anchor, along } of withAlong) {
        const win = withAlong.filter((w) => circDist(w.along, along) <= 20);
        const t3 = win.filter((w) => w.c.tier === 3).length;
        const t2 = win.filter((w) => w.c.tier === 2).length;
        if (t2 >= 1 || t3 >= 3) continue;
        const segHere = ringCum.find((s) => s.ri === anchor.road);
        void segHere;
        for (const sideSign of [1, -1]) {
          const probePt = ringPointAt(along, 0);
          const pt = ringPointAt(along, sideSign * (probePt.width / 2 + 7));
          const fac = facadeFor(pt.px, pt.pz, pt.x0, pt.z0, pt.x1, pt.z1, sideSign, mod2pi(-pt.ang + Math.PI / 2));
          const usedTier = emitSign(3, pt.px, pt.pz, pt.ri, sideSign, fac.rotY, fac.height, null, 99, fac.source);
          if (usedTier) {
            ringEmitted = signCandidates.filter((cc) => ringRoadIdx.has(cc.road));
            repaired = true;
            break;
          }
        }
        if (repaired) break;
      }
      if (!repaired) break;
    }
  }

  // Index-order assignment: Tier-2/Tier-3 signs take lit, steady, not-dim
  // indices (the generator's only per-instance brightness lever is row order).
  const totalSigns = signCandidates.length;
  const goodIdx = [], badIdx = [];
  for (let i = 0; i < totalSigns; i++) (isGoodSignIndex(i) ? goodIdx : badIdx).push(i);
  const heroes = signCandidates.filter((c) => c.tier === 2 || c.tier === 3);
  const rest = signCandidates.filter((c) => c.tier === 4);
  const finalRows = new Array(totalSigns);
  const usedIdx = new Set();
  heroes.forEach((c, k) => {
    const i = goodIdx[k];
    finalRows[i] = c;
    usedIdx.add(i);
  });
  const remainingIdx = [];
  for (let i = 0; i < totalSigns; i++) if (!usedIdx.has(i)) remainingIdx.push(i);
  rest.forEach((c, k) => { finalRows[remainingIdx[k]] = c; });
  const signMetaRows = [];
  for (const c of finalRows) {
    signs.push(...c.row);
    signMetaRows.push({ x: c.row[1], z: c.row[3], road: c.road, side: c.side, facadeHeight: r2(c.facadeHeight), facadeSource: c.facadeSource || 'fallback21', tier: c.tier, band: c.band });
  }
  const signMeta = { rows: signMetaRows, skipped: signSkipped, heroes: heroes.length, goodIndices: goodIdx.length, total: totalSigns };

  // 6. AD SCREENS: real billboards (the old push wrote 0.16-0.85m widths into
  // metre fields). Stride 7: [shape, x, yOff, z, rotY, width, height].
  const screenSpots = [
    [KLCC.x - 110, KLCC.z + 100], [KLCC.x + 110, KLCC.z + 100],
    [KLCC.x - 110, KLCC.z - 100], [KLCC.x + 110, KLCC.z - 100],
    [KLCC.x, KLCC.z + 130], [KLCC.x, KLCC.z - 130],
    [-150, -450], [-150, -250], [-150, 0], [310, 0],
    [790, 0], [790, 260],
  ];
  for (const [x, z] of screenSpots) {
    let bestAng = 0, bestD = Infinity;
    for (const road of map.roads) {
      const [x0, z0] = road.points[0], [x1, z1] = road.points[1];
      const d = distToSegment(x, z, x0, z0, x1, z1);
      if (d < bestD) { bestD = d; bestAng = Math.atan2(z1 - z0, x1 - x0); }
    }
    let rotY = Math.PI - bestAng;
    rotY = ((rotY + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    screens.push(1, r2(x), 6, r2(z), r2(rotY), 6, 8);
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
  map.wires = wires;
  map.guardrails = guardrails;
  return { signMeta };
}

function main() {
  const { map, roadGraph } = buildMap();
  const { signMeta } = buildPlacements(map, roadGraph);

  const outDir = path.join(MOD, 'overlay', 'maps', 'ampang');
  const metroDir = path.join(MOD, 'overlay', 'maps', 'metro');
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(metroDir, { recursive: true });

  const json = JSON.stringify(map);
  fs.writeFileSync(path.join(outDir, 'map.json'), json);
  fs.writeFileSync(path.join(metroDir, 'map.json'), json);
  const metaJson = JSON.stringify(signMeta);
  fs.writeFileSync(path.join(outDir, 'sign-meta.json'), metaJson);
  fs.writeFileSync(path.join(metroDir, 'sign-meta.json'), metaJson);
  if (process.argv.includes('--print-sign-meta')) console.log(metaJson);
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
    const sha256 = require('node:crypto').createHash('sha256').update(json).digest('hex');
    console.log(JSON.stringify({ ok: missing.length === 0 && strideOk, verdict: missing.length === 0 && strideOk ? 'PASS' : 'FAIL', bytes: json.length, sha256, landmarks: map.landmarks.assets, missing, strideOk }));
  }
}

try { main(); } catch (e) { console.error('HARNESS ERROR:', e); process.exit(2); }
