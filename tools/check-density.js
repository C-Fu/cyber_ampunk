// Density gate (Phase 13, DENSITY-02/04): static proof over the committed
// Ampang map — building variation (count, scale cap, district window-family
// shares via the engine seed hash, facade adjacency), street-prop bands and
// exclusion zones, and lamp-to-lamp cable wires. All derivations are recomputed
// from map.json + kit.json (never from generator notes).
//
//   node tools/check-density.js [--buildings|--props|--wires] [--build <dir>]
//   node tools/check-density.js --self-check
// Exit 0 iff PASS.
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const LM = require('./landmarks/data.js');

const ROOT = path.resolve(__dirname, '..');
const argv = process.argv;
const buildDir = (() => { const i = argv.indexOf('--build'); return i !== -1 && argv[i + 1] ? argv[i + 1] : null; })();
const MAP_PATH = buildDir ? path.join(buildDir, 'maps', 'ampang', 'map.json') : path.join(ROOT, 'mods', 'ampang', 'overlay', 'maps', 'ampang', 'map.json');
const KIT_PATH = buildDir ? path.join(buildDir, 'models', 'game', 'city', 'kit.json') : path.join(ROOT, 'mods', 'ampang', 'overlay', 'models', 'game', 'city', 'kit.json');

function evHash(r) {
  let e = Math.imul(r ^ -1640531527, 2246822507);
  e ^= e >>> 13;
  e = Math.imul(e, 3266489909);
  e ^= e >>> 16;
  return (e >>> 0) / 4294967296;
}
function buildingClass(index) {
  const s = evHash(index);
  if (s <= 0.18) return 'dark';
  const R = Math.sin(s * 7.31);
  return R > 0.9 ? 'pink' : R >= 0.62 ? 'cool' : 'warm';
}
function distToSegment(px, pz, x0, z0, x1, z1) {
  const dx = x1 - x0, dz = z1 - z0;
  const l2 = dx * dx + dz * dz;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - x0) * dx + (pz - z0) * dz) / l2));
  return { d: Math.hypot(px - (x0 + t * dx), pz - (z0 + t * dz)), along: t * Math.hypot(dx, dz) };
}
function nearestRoad(map, px, pz) {
  let best = null;
  (map.roads || []).forEach((road, ri) => {
    for (let k = 0; k < road.points.length - 1; k++) {
      const [x0, z0] = road.points[k], [x1, z1] = road.points[k + 1];
      const { d, along } = distToSegment(px, pz, x0, z0, x1, z1);
      const side = Math.sign((x1 - x0) * (pz - z0) - (z1 - z0) * (px - x0)) || 1;
      if (!best || d < best.d) best = { d, along, road: ri, side, type: road.type, width: road.width, segLen: Math.hypot(x1 - x0, z1 - z0) };
    }
  });
  return best;
}
// Landmark clearings mirror tools/generate-map.js §1 exactly (same table logic),
// so the exclusion zone is the generator's own predicate, recomputed here.
function buildClearings(map) {
  const clearings = LM.KLCC_TOWERS.length
    ? [{ x: LM.KLCC_TOWERS[0].placement.x, z: LM.KLCC_TOWERS[0].placement.z, r: 180 }]
    : [];
  for (const l of LM.LANDMARKS) {
    const p = l.placement;
    if (l.kind === 'mountain') { clearings.push({ x: p.x, z: p.z, r: Math.max(l.clearance || 90, 24) }); continue; }
    const alongZ = Math.abs(Math.sin(p.rotY)) > 0.5;
    const hullBox = (l.hull || []).reduce((b, h) => [Math.min(b[0], h[0]), Math.min(b[2], h[2]), Math.max(b[1], h[3]), Math.max(b[3], h[5])], [Infinity, Infinity, -Infinity, -Infinity]);
    const halfX = (hullBox[3] - hullBox[0]) * p.scale / 2;
    const halfZ = (hullBox[1] - hullBox[2]) * p.scale / 2;
    const half = Math.max(alongZ ? halfZ : halfX, alongZ ? halfX : halfZ);
    const samples = alongZ ? 7 : 1;
    const pad = half + Math.max(l.clearance || 90, 24);
    for (let k = 0; k < samples; k++) {
      const off = samples === 1 ? 0 : (k / (samples - 1) - 0.5) * 2 * half;
      clearings.push({ x: p.x, z: p.z + off, r: pad });
    }
    const rowStep = Math.max(alongZ ? halfX : halfZ, 12);
    const rowSpan = alongZ ? halfX : halfZ;
    for (let off = -rowSpan; off <= rowSpan; off += rowStep) {
      if (Math.abs(off) < 1e-6) continue;
      const rowPad = Math.max(l.clearance || 90, 24) + Math.min(half, 40);
      clearings.push({ x: p.x + (alongZ ? off : 0), z: p.z + (alongZ ? 0 : off), r: rowPad });
    }
    const across = alongZ ? (l.hull || []).reduce((m, b) => Math.max(m, b[3] - b[0]), 0) * p.scale / 2 : 0;
    for (const side of across > 6 ? [-across, across] : [0]) {
      for (let k = 0; k < samples; k++) {
        const off = samples === 1 ? 0 : (k / (samples - 1) - 0.5) * 2 * half;
        clearings.push({ x: p.x + side, z: p.z + off, r: Math.max(l.clearance || 90, 24) });
      }
    }
    if (l.kind !== 'plaza' && l.kind !== 'sign') {
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        clearings.push({ x: p.x + Math.cos(a) * (half + 70), z: p.z + Math.sin(a) * (half + 70), r: 70 });
      }
    }
  }
  void map;
  return (x, z) => clearings.some((c) => Math.hypot(x - c.x, z - c.z) < c.r);
}

function checkBuildings(map, kit, errors) {
  const markers = {};
  const rows = [];
  const b = map.buildings || [];
  markers.stride = b.length % 5 === 0;
  if (!markers.stride) errors.push(`buildings stride: length ${b.length} not multiple of 5`);
  const n = Math.floor(b.length / 5);
  for (let i = 0; i < n; i++) rows.push({ i, idx: b[i * 5], x: b[i * 5 + 1], z: b[i * 5 + 2], rotY: b[i * 5 + 3], scale: b[i * 5 + 4] });
  markers.buildingsCount = n >= 760;
  if (!markers.buildingsCount) errors.push(`building count ${n} below 760`);
  markers.buildingScales = rows.every((r) => r.scale >= 0.75 - 1e-9 && r.scale <= 1.25 + 1e-9);
  if (!markers.buildingScales) {
    const bad = rows.find((r) => r.scale < 0.75 - 1e-9 || r.scale > 1.25 + 1e-9);
    errors.push(`scale over cap: row ${bad.i} scale ${bad.scale} outside [0.75, 1.25]`);
  }
  for (const r of rows) r.assign = nearestRoad(map, r.x, r.z);
  const districtOf = (r) => {
    if (r.assign.type === 'avenue' || r.assign.type === 'boulevard') return 'corridor';
    if (Math.hypot(r.x - 0, r.z - (-500)) < 350) return 'downtown';
    return 'rest';
  };
  const stats = {};
  for (const d of ['corridor', 'downtown', 'rest']) {
    const list = rows.filter((r) => districtOf(r) === d);
    const dark = list.filter((r) => buildingClass(r.i) === 'dark').length;
    const cp = list.filter((r) => buildingClass(r.i) === 'cool' || buildingClass(r.i) === 'pink').length;
    stats[d] = { count: list.length, darkPct: list.length ? (dark / list.length) * 100 : 0, coolPinkPct: list.length ? (cp / list.length) * 100 : 0 };
  }
  markers.districtShares =
    stats.corridor.darkPct <= 6 && stats.corridor.coolPinkPct >= 38 &&
    stats.downtown.darkPct <= 12 && stats.rest.darkPct >= 22;
  if (!markers.districtShares) {
    errors.push(`district shares out of band: corridor dark ${stats.corridor.darkPct.toFixed(1)}% (<=6) cool+pink ${stats.corridor.coolPinkPct.toFixed(1)}% (>=38); downtown dark ${stats.downtown.darkPct.toFixed(1)}% (<=12); rest dark ${stats.rest.darkPct.toFixed(1)}% (>=22)`);
  }
  // Facade adjacency in checker-derivation space.
  markers.facadeAdjacency = true;
  const groups = new Map();
  for (const r of rows) {
    const key = `${r.assign.road}:${r.assign.side}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  for (const [key, list] of groups) {
    list.sort((p, q) => p.assign.along - q.assign.along);
    for (let j = 0; j < list.length; j++) {
      const win = list.slice(Math.max(0, j - 5), j + 1);
      if (win.filter((w) => w.idx === list[j].idx).length > 1) {
        markers.facadeAdjacency = false;
        errors.push(`facade repeat: variant ${list[j].idx} repeats within six consecutive facades on road ${key} (row ${list[j].i})`);
        break;
      }
    }
    if (!markers.facadeAdjacency) break;
  }
  return { markers, stats: { buildings: n, districts: stats } };
}

function propRadius(kit, idx) {
  const p = (kit.props || [])[idx];
  return p ? Math.hypot(p.width / 2, p.depth / 2) : 1;
}

function checkProps(map, kit, errors) {
  const markers = {};
  const props = map.props || [];
  markers.stride = props.length % 5 === 0;
  if (!markers.stride) errors.push(`props stride: length ${props.length} not multiple of 5`);
  const n = Math.floor(props.length / 5);
  const rows = [];
  for (let i = 0; i < n; i++) rows.push({ i, idx: props[i * 5], x: props[i * 5 + 1], z: props[i * 5 + 2], rotY: props[i * 5 + 3], scale: props[i * 5 + 4] });
  markers.propCount = n >= 2500 && n <= 8000;
  if (!markers.propCount) errors.push(`prop count ${n} outside 2500-8000`);
  markers.propScales = rows.every((r) => r.scale === 1 && Number.isInteger(r.idx) && r.idx >= 0 && r.idx < (kit.props || []).length);
  if (!markers.propScales) errors.push('prop scale/variant invalid: every prop must have scale 1 and a valid kit variant');
  const inClearing = buildClearings(map);
  const lampPos = [];
  for (let i = 0; i < (map.lamps || []).length; i += 4) lampPos.push([map.lamps[i], map.lamps[i + 1]]);
  markers.propExclusions = true;
  const spawn = map.spawn && map.spawn.position ? map.spawn.position : [0, -250];
  for (const r of rows) {
    const a = nearestRoad(map, r.x, r.z);
    const rad = propRadius(kit, r.idx) * r.scale;
    if (a && a.d < a.width / 2 + 0.6 + rad - 1e-9) {
      markers.propExclusions = false;
      if (errors.length < 80) errors.push(`prop on carriageway: row ${r.i} variant ${r.idx} at ${a.d.toFixed(2)}m from centreline (need >= ${(a.width / 2 + 0.6 + rad).toFixed(2)})`);
      break;
    }
    if (Math.hypot(r.x - spawn[0], r.z - spawn[1]) < 40) {
      markers.propExclusions = false;
      errors.push(`prop in spawn clearing: row ${r.i}`);
      break;
    }
    if (inClearing(r.x, r.z)) {
      markers.propExclusions = false;
      errors.push(`prop in landmark clearing: row ${r.i}`);
      break;
    }
    if (lampPos.some(([lx, lz]) => Math.hypot(lx - r.x, lz - r.z) < 1.5)) {
      markers.propExclusions = false;
      errors.push(`prop within 1.5m of a lamp post: row ${r.i}`);
      break;
    }
  }
  // Caps: truck <= 1 per 120m (euclidean nearest-neighbour), hatch spacing along roads.
  markers.propCaps = true;
  const nameOf = (idx) => (kit.props || [])[idx] && kit.props[idx].name;
  const trucks = rows.filter((r) => nameOf(r.idx) === 'truck');
  outer: for (let i = 0; i < trucks.length; i++) {
    for (let j = i + 1; j < trucks.length; j++) {
      if (Math.hypot(trucks[i].x - trucks[j].x, trucks[i].z - trucks[j].z) < 120) {
        markers.propCaps = false;
        errors.push(`truck over cap: rows ${trucks[i].i}/${trucks[j].i} within 120m`);
        break outer;
      }
    }
  }
  const hatches = rows.filter((r) => nameOf(r.idx) === 'hatch');
  const hatchByRoadSide = new Map();
  for (const r of hatches) {
    const a = nearestRoad(map, r.x, r.z);
    const key = `${a.road}:${a.side}`;
    if (!hatchByRoadSide.has(key)) hatchByRoadSide.set(key, []);
    hatchByRoadSide.get(key).push(a.along);
  }
  if (markers.propCaps) {
    for (const [key, list] of hatchByRoadSide) {
      list.sort((x, y) => x - y);
      for (let k = 1; k < list.length; k++) {
        if (list[k] - list[k - 1] < 60) {
          markers.propCaps = false;
          errors.push(`hatch over cap: two hatches within 60m on road ${key}`);
          break;
        }
      }
    }
  }
  // Band densities (checker derivation documented in checkProps header):
  // kerb = within 3.4m of the carriageway surface; wall = near a building front;
  // block = near a filler rect perimeter. Cells: kerb/wall per road+side 15m;
  // block per filler.
  markers.propBands = true;
  const bandStats = {};
  {
    const kerbCells = new Map(); // "road:side:cell" -> occupied?
    let kerbCellsTotal = 0;
    // Denominator = PLACEABLE cells: cells whose centre is not inside a
    // landmark clearing or the spawn radius (no prop may legally stand there,
    // so they cannot contribute to density or emptiness — the generator's
    // 25% design-empty applies to attempted cells only).
    const spawnPos = (map.spawn && map.spawn.position) || [0, -250];
    (map.roads || []).forEach((road, ri) => {
      for (let k = 0; k < road.points.length - 1; k++) {
        const [x0, z0] = road.points[k], [x1, z1] = road.points[k + 1];
        const len = Math.hypot(x1 - x0, z1 - z0);
        const cells = Math.max(1, Math.floor(len / 15));
        for (let c = 0; c < cells; c++) {
          const along = Math.min((c + 0.5) * 15, len - 1);
          const t = len > 0 ? along / len : 0;
          const cx = x0 + (x1 - x0) * t, cz = z0 + (z1 - z0) * t;
          if (inClearing(cx, cz)) continue;
          if (Math.hypot(cx - spawnPos[0], cz - spawnPos[1]) < 40) continue;
          kerbCellsTotal += 2;
          for (const side of [-1, 1]) kerbCells.set(`${ri}:${side}:${c}`, false);
        }
      }
    });
    const buildings = [];
    for (let i = 0; i < (map.buildings || []).length; i += 5) {
      const idx = map.buildings[i];
      const asset = (kit.buildings || [])[idx];
      buildings.push({
        x: map.buildings[i + 1], z: map.buildings[i + 2], scale: map.buildings[i + 4],
        rad: asset ? Math.hypot(asset.width / 2, asset.depth / 2) * map.buildings[i + 4] : 10,
      });
    }
    const fillers = [];
    for (let i = 0; i < (map.fillers || []).length; i += 7) {
      fillers.push({ x: map.fillers[i], z: map.fillers[i + 1], yaw: map.fillers[i + 2], w: map.fillers[i + 3], d: map.fillers[i + 4] });
    }
    const nearFillerPerimeter = (px, pz) => {
      for (const f of fillers) {
        const dx = px - f.x, dz = pz - f.z;
        // Inverse of three Ry(yaw): lx = dx*cos - dz*sin; lz = dx*sin + dz*cos.
        const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
        const lx = dx * c - dz * s, lz = dx * s + dz * c;
        const ex = Math.max(Math.abs(lx) - f.w / 2, 0), ez = Math.max(Math.abs(lz) - f.d / 2, 0);
        const outside = Math.hypot(ex, ez);
        const inside = lx >= -f.w / 2 && lx <= f.w / 2 && lz >= -f.d / 2 && lz <= f.d / 2;
        if (!inside && outside <= 4) return f;
      }
      return null;
    };
    let kerbProps = 0, wallProps = 0, blockProps = 0;
    const wallCells = new Map();
    for (const r of rows) {
      const a = nearestRoad(map, r.x, r.z);
      const dSurf = a.d - a.width / 2;
      if (dSurf <= 3.4) {
        kerbProps++;
        const cell = Math.floor(a.along / 15);
        kerbCells.set(`${a.road}:${a.side}:${cell}`, true);
      } else {
        const nearB = buildings.some((b) => Math.hypot(b.x - r.x, b.z - r.z) - b.rad <= 2.0);
        const nearF = nearFillerPerimeter(r.x, r.z);
        // Both-near ties break by variant family (crate/bag are wall-band;
        // truck/dumpster are block-band; crate_big goes to the nearer anchor).
        let band = null;
        if (nearB && nearF) {
          const nm = nameOf(r.idx);
          if (nm === 'truck' || nm === 'dumpster') band = 'block';
          else if (nm === 'crate' || nm === 'bag') band = 'wall';
          else band = 'wall';
        } else if (nearB) band = 'wall';
        else if (nearF) band = 'block';
        if (band === 'wall') {
          // lamp_wall is its own facade fixture (plan step 5), not wall-band clutter.
          if (nameOf(r.idx) !== 'lamp_wall') {
            wallProps++;
            const cell = Math.floor(a.along / 15);
            wallCells.set(`${a.road}:${a.side}:${cell}`, true);
          }
        } else if (band === 'block') blockProps++;
      }
    }
    // wall cells denominator: road+side 15m cells containing a building front
    const wallDenom = new Set();
    for (const b of buildings) {
      const a = nearestRoad(map, b.x, b.z);
      wallDenom.add(`${a.road}:${a.side}:${Math.floor(a.along / 15)}`);
    }
    const kerbOccupied = [...kerbCells.values()].filter(Boolean).length;
    const kerbDensity = kerbCellsTotal ? kerbProps / kerbCellsTotal : 0;
    const kerbEmpty = kerbCellsTotal ? ((kerbCellsTotal - kerbOccupied) / kerbCellsTotal) * 100 : 0;
    const wallDensity = wallDenom.size ? wallProps / wallDenom.size : 0;
    const wallEmpty = wallDenom.size ? ((wallDenom.size - wallCells.size) / wallDenom.size) * 100 : 0;
    const blockDensity = fillers.length ? blockProps / fillers.length : 0;
    bandStats.kerb = { props: kerbProps, cells: kerbCellsTotal, density: kerbDensity, emptyPct: kerbEmpty };
    bandStats.wall = { props: wallProps, cells: wallDenom.size, density: wallDensity, emptyPct: wallEmpty };
    bandStats.block = { props: blockProps, cells: fillers.length, density: blockDensity };
    const inBand = (v, target, tol) => v >= target - tol && v <= target + tol;
    if (!inBand(kerbDensity, 1.0, 0.3) || Math.abs(kerbEmpty - 25) > 15) {
      markers.propBands = false;
      errors.push(`kerb band density ${kerbDensity.toFixed(2)} (want 1.0±0.3), empty ${kerbEmpty.toFixed(1)}% (want 25±15)`);
    }
    if (!inBand(wallDensity, 0.6, 0.25) || Math.abs(wallEmpty - 40) > 15) {
      markers.propBands = false;
      errors.push(`wall band density ${wallDensity.toFixed(2)} (want 0.6±0.25), empty ${wallEmpty.toFixed(1)}% (want 40±15)`);
    }
    if (!inBand(blockDensity, 1.2, 0.4)) {
      markers.propBands = false;
      errors.push(`block band density ${blockDensity.toFixed(2)} (want 1.2±0.4 props/filler)`);
    }
  }
  return { markers, stats: { props: n, bands: bandStats } };
}

function checkWires(map, errors) {
  const markers = {};
  const wires = map.wires || [];
  markers.wireStride = wires.length % 7 === 0;
  if (!markers.wireStride) errors.push(`wires stride: length ${wires.length} not multiple of 7`);
  const lampSet = new Set();
  for (let i = 0; i < (map.lamps || []).length; i += 4) lampSet.add(`${map.lamps[i]},${map.lamps[i + 1]}`);
  markers.wiresGeometry = markers.wireStride;
  const seenPairs = new Set();
  for (let i = 0; i < wires.length / 7; i++) {
    const [x0, y0, z0, x1, y1, z1, sag] = wires.slice(i * 7, i * 7 + 7);
    const key = [`${x0},${z0}`, `${x1},${z1}`].sort().join('|');
    const bad = [];
    if (!(sag >= 0.6 && sag <= 1.2)) bad.push(`sag ${sag} outside [0.6, 1.2]`);
    if (Math.abs(y0 - 7.0) > 0.01 || Math.abs(y1 - 7.0) > 0.01) bad.push(`endpoint height ${y0}/${y1} != 7.0`);
    if (!lampSet.has(`${x0},${z0}`)) bad.push('endpoint 0 is not a lamp');
    if (!lampSet.has(`${x1},${z1}`)) bad.push('endpoint 1 is not a lamp');
    const span = Math.hypot(x1 - x0, z1 - z0);
    if (span > 55) bad.push(`span ${span.toFixed(1)} > 55`);
    if (seenPairs.has(key)) bad.push('duplicate wire for lamp pair');
    seenPairs.add(key);
    if (bad.length) {
      markers.wiresGeometry = false;
      errors.push(`wire ${i}: ${bad.join('; ')}`);
      break;
    }
  }
  return { markers, stats: { wires: wires.length / 7 } };
}

function checkAll(map, kit, sections) {
  const errors = [];
  const markers = {};
  const stats = {};
  if (sections.buildings) { const r = checkBuildings(map, kit, errors); Object.assign(markers, r.markers); Object.assign(stats, r.stats); }
  if (sections.props) { const r = checkProps(map, kit, errors); Object.assign(markers, r.markers); Object.assign(stats, r.stats); }
  if (sections.wires) { const r = checkWires(map, errors); Object.assign(markers, r.markers); Object.assign(stats, r.stats); }
  const ok = Object.values(markers).every((v) => v === true);
  return { ok, verdict: ok ? 'PASS' : 'FAIL', markers, errors, stats };
}

function readJson(p) { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); }

function selfCheck() {
  const map = readJson(MAP_PATH);
  const kit = readJson(KIT_PATH);
  const cases = [];
  const run = (name, mutate, keyword) => {
    const copy = JSON.parse(JSON.stringify(map));
    mutate(copy);
    const r = checkAll(copy, kit, { buildings: true, props: true, wires: true });
    const pass = r.verdict === 'FAIL' && r.errors.some((e) => e.includes(keyword));
    cases.push({ name, pass, verdict: r.verdict, keyword, sample: r.errors.find((e) => e.includes(keyword)) || r.errors[0] || '' });
  };
  run('prop-on-carriageway', (m) => {
    const road = m.roads[0];
    m.props[1] = (road.points[0][0] + road.points[1][0]) / 2;
    m.props[2] = (road.points[0][1] + road.points[1][1]) / 2;
  }, 'carriageway');
  run('prop-in-spawn-clearing', (m) => {
    // 15m east of spawn: inside the 40m spawn radius, off the carriageway.
    m.props[1] = m.spawn.position[0] + 15;
    m.props[2] = m.spawn.position[1];
  }, 'spawn clearing');
  run('truck-over-cap', (m) => {
    const road = m.roads[10];
    const [x0, z0] = road.points[0], [x1, z1] = road.points[1];
    const truckIdx = kit.props.findIndex((p) => p.name === 'truck');
    for (let k = 0; k < 3; k++) {
      m.props.push(truckIdx, x0 + (x1 - x0) * (0.2 + k * 0.1), z0 + (z1 - z0) * (0.2 + k * 0.1), 0, 1);
    }
  }, 'truck over cap');
  run('wire-sag-out-of-range', (m) => { m.wires[6] = 2.0; }, 'sag');
  run('facade-repeat', (m) => {
    const rows = [];
    for (let i = 0; i < m.buildings.length / 5; i++) rows.push(i);
    const a = nearestRoad(m, m.buildings[1], m.buildings[2]);
    let mate = -1;
    for (const i of rows) {
      if (i === 0) continue;
      const b = nearestRoad(m, m.buildings[i * 5 + 1], m.buildings[i * 5 + 2]);
      if (b.road === a.road && b.side === a.side) { mate = i; break; }
    }
    if (mate < 0) throw new Error('no facade mate found');
    m.buildings[mate * 5] = m.buildings[0];
  }, 'facade repeat');
  run('scale-over-cap', (m) => { m.buildings[4] = 1.4; }, 'scale');
  const ok = cases.every((c) => c.pass);
  console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', cases }));
  return ok ? 0 : 1;
}

function main() {
  if (argv.includes('--self-check')) { process.exitCode = selfCheck(); return; }
  const only = argv.includes('--buildings') ? 'buildings' : argv.includes('--props') ? 'props' : argv.includes('--wires') ? 'wires' : null;
  const sections = only ? { buildings: only === 'buildings', props: only === 'props', wires: only === 'wires' } : { buildings: true, props: true, wires: true };
  const map = readJson(MAP_PATH);
  const kit = readJson(KIT_PATH);
  const r = checkAll(map, kit, sections);
  console.log(JSON.stringify({ ok: r.ok, verdict: r.verdict, markers: r.markers, errors: r.errors.slice(0, 20), stats: r.stats }));
  process.exitCode = r.ok ? 0 : 1;
}

try { main(); } catch (e) { console.error('HARNESS ERROR:', e); process.exit(2); }
