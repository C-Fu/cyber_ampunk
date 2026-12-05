// LRT statics gate (Phase 13, DENSITY-03): station platform/canopy/stairs in
// the deployed kit, open carriageway colliders, and the static consists.
// Reads the DEPLOYED build (kit.glb + kit.json + map.json); mutants run on
// copies. NOTE: the bundle clones geometries[0] per node, so a station node
// ships ONE primitive carrying all six kit rows in _MATID — the gate asserts
// the row set, not six primitives (the plan's "six primitives" wording vs the
// one-primitive kit contract; see 13-04-SUMMARY).
//   node tools/check-lrt-statics.js [--build <dir>]
//   node tools/check-lrt-statics.js --self-check
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const process = require('node:process');
const LM = require('./landmarks/data.js');

const ROOT = path.resolve(__dirname, '..');
const argv = process.argv;
const buildDir = (() => { const i = argv.indexOf('--build'); return i !== -1 && argv[i + 1] ? argv[i + 1] : path.join(ROOT, 'builds', 'ampang'); })();
const STATIONS = ['twr_lrt_cempaka', 'twr_lrt_cahaya', 'twr_lrt_pandan_indah'];
const STATION_ROWS = new Set([3, 16, 46, 50, 52, 15]);
const TRAIN_ROWS = new Set([50, 46, 15, 58, 47]);

function evHash(r) {
  let e = Math.imul(r ^ -1640531527, 2246822507);
  e ^= e >>> 13;
  e = Math.imul(e, 3266489909);
  e ^= e >>> 16;
  return (e >>> 0) / 4294967296;
}
const fract = (v) => v - Math.floor(v);
const towerLitSteady = (i) => {
  const s = evHash(i + 100000);
  return fract(s * 13.7) > 0.06 && fract(s * 29.3) <= 0.9;
};

let ioInstance = null;
async function readGlb(file) {
  if (!ioInstance) {
    const { NodeIO } = require('@gltf-transform/core');
    const { KHRMeshQuantization, EXTMeshoptCompression } = require('@gltf-transform/extensions');
    const { MeshoptDecoder } = require('meshoptimizer');
    await MeshoptDecoder.ready;
    ioInstance = new NodeIO().registerExtensions([KHRMeshQuantization, EXTMeshoptCompression])
      .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  }
  return ioInstance.read(file);
}

function nodeInfo(doc, name) {
  const node = doc.getRoot().listNodes().find((n) => n.getName() === name);
  if (!node || !node.getMesh()) return null;
  const prims = node.getMesh().listPrimitives();
  const rows = new Set();
  let tris = 0;
  for (const p of prims) {
    const idx = p.getIndices();
    const pos = p.getAttribute('POSITION');
    const mid = p.getAttribute('_MATID');
    tris += Math.floor((idx ? idx.getCount() : pos.getCount()) / 3);
    if (mid) {
      const arr = mid.getArray();
      const wide = mid.getType && mid.getType() === 'VEC4';
      for (let v = 0; v < arr.length; v += wide ? 4 : 1) rows.add(Math.round(arr[v]));
    }
  }
  return { primitives: prims.length, tris, rows };
}

function formaStatics() {
  const out = {};
  for (const name of STATIONS) {
    const text = fs.readFileSync(path.join(ROOT, 'tools', 'landmarks', `${name}.forma`), 'utf8');
    const ribLine = text.split(/\r?\n/).find((l) => l.includes('canopy_ribs'));
    let ribs = 0;
    if (ribLine) {
      const m = ribLine.match(/at=\[([^\]]*)\]/);
      if (m) ribs = (m[1].match(/\(/g) || []).length;
    }
    let riserBoxes = 0;
    for (const line of text.split(/\r?\n/)) {
      if (/stairs_/.test(line)) riserBoxes += (line.match(/box\(/g) || []).length;
    }
    let lip = null;
    const lipLine = text.split(/\r?\n/).find((l) => l.includes('platform_lips'));
    if (lipLine) {
      const m = lipLine.match(/box\(([\d.]+)/);
      if (m) lip = Number(m[1]);
    }
    out[name] = { ribsPerSide: ribs / 2, risersPerStair: riserBoxes / 4, lip };
  }
  return out;
}

function trainsEnabled() {
  const src = fs.readFileSync(path.join(ROOT, 'tools', 'generate-map.js'), 'utf8');
  const m = src.match(/const TRAINS = (true|false)/);
  return m ? m[1] === 'true' : null;
}

function hullIntersectsCarriageway(hull) {
  // Station-local carriageway volume: x in [-27.55, 27.55], depth in [-7, 7], y in [0, 5].
  for (const b of hull || []) {
    const [x0, y0, z0, x1, y1, z1] = b;
    if (x0 < 27.55 && x1 > -27.55 && z0 < 7 && z1 > -7 && y0 < 5 && y1 > 0) return true;
  }
  return false;
}

async function checkAll({ glbPath, kit, map, statics }) {
  const errors = [];
  const markers = {};
  const doc = await readGlb(glbPath);
  const towers = new Map((kit.towers || []).map((t) => [t.name, t]));
  const forma = formaStatics();

  markers.stationNodes = true;
  markers.stationTris = true;
  markers.openCarriageway = true;
  for (const name of STATIONS) {
    const info = nodeInfo(doc, name);
    const tower = towers.get(name);
    if (!info || !tower) {
      markers.stationNodes = false;
      errors.push(`station ${name}: node/tower missing in deployed kit`);
      continue;
    }
    if (info.primitives !== 1) {
      markers.stationNodes = false;
      errors.push(`station ${name}: ${info.primitives} primitives, expected exactly 1 (bundle clones geometries[0])`);
    }
    const rowSetOk = info.rows.size === STATION_ROWS.size && [...STATION_ROWS].every((r) => info.rows.has(r));
    if (!rowSetOk) {
      markers.stationNodes = false;
      errors.push(`station ${name}: _MATID rows {${[...info.rows].sort((a, b) => a - b).join(',')}} != {${[...STATION_ROWS].sort((a, b) => a - b).join(',')}}`);
    }
    const declared = (tower.lods || []).map((l) => l.tris);
    if (declared.length !== 1 || declared[0] !== info.tris) {
      markers.stationTris = false;
      errors.push(`station ${name}: kit.json tris ${JSON.stringify(declared)} != measured ${info.tris}`);
    }
    if (hullIntersectsCarriageway(tower.hull)) {
      markers.openCarriageway = false;
      errors.push(`station ${name}: a hull box intersects the carriageway volume (avenue walled)`);
    }
  }

  markers.staticsCounts = STATIONS.every((name) => {
    const f = forma[name];
    return f.ribsPerSide === statics.ribs && f.risersPerStair === statics.risers && f.lip != null && Math.abs(f.lip - statics.lipLength) < 0.01;
  });
  if (!markers.staticsCounts) {
    errors.push(`statics counts mismatch: table ${JSON.stringify(statics)} vs forma ${JSON.stringify(forma)} (ribs must be per-side, risers per stair)`);
  }

  // Train consist.
  const trainTower = towers.get('twr_lrt_train');
  const trainInfo = nodeInfo(doc, 'twr_lrt_train');
  markers.trainNode = !!(trainTower && trainInfo);
  if (!markers.trainNode) {
    errors.push('twr_lrt_train: node missing in deployed kit');
  } else {
    if (trainInfo.primitives !== 1) {
      markers.trainNode = false;
      errors.push(`twr_lrt_train: ${trainInfo.primitives} primitives, expected 1`);
    }
    const rowSetOk = trainInfo.rows.size === TRAIN_ROWS.size && [...TRAIN_ROWS].every((r) => trainInfo.rows.has(r));
    if (!rowSetOk) {
      markers.trainNode = false;
      errors.push(`twr_lrt_train: _MATID rows {${[...trainInfo.rows].sort((a, b) => a - b).join(',')}} != {${[...TRAIN_ROWS].sort((a, b) => a - b).join(',')}}`);
    }
    const declared = (trainTower.lods || []).map((l) => l.tris);
    if (declared.length !== 1 || declared[0] !== trainInfo.tris) {
      markers.trainNode = false;
      errors.push(`twr_lrt_train: kit.json tris ${JSON.stringify(declared)} != measured ${trainInfo.tris}`);
    }
  }

  const trainIdx = (kit.towers || []).findIndex((t) => t.name === 'twr_lrt_train');
  const tw = map.towers || [];
  const trainRows = [];
  for (let i = 0; i < tw.length / 5; i++) {
    if (tw[i * 5] === trainIdx && trainIdx >= 0) trainRows.push({ i, x: tw[i * 5 + 1], z: tw[i * 5 + 2] });
  }
  const expectTrains = trainsEnabled() ? 6 : 0;
  markers.trainPlacements = trainRows.length === expectTrains;
  if (!markers.trainPlacements) errors.push(`train placements ${trainRows.length}, expected ${expectTrains} (TRAINS constant)`);
  markers.trainLitIndices = trainRows.every((r) => towerLitSteady(r.i));
  if (!markers.trainLitIndices) {
    const bad = trainRows.find((r) => !towerLitSteady(r.i));
    errors.push(`dead/strobe train index ${bad && bad.i} (towers seedOffset 100000)`);
  }
  const stations = LM.LANDMARKS.filter((l) => l.name.startsWith('twr_lrt_'));
  markers.trainPlacementGeometry = true;
  for (const r of trainRows) {
    const st = stations.reduce((best, l) => {
      const d = Math.abs(r.x - l.placement.x);
      return !best || d < best.d ? { d, l } : best;
    }, null);
    if (!st || st.d > 3) {
      markers.trainPlacementGeometry = false;
      errors.push(`train row ${r.i} x ${r.x} is not within 3m of a station centre x`);
      break;
    }
    // 0.6m clear of the carriageway (avenue z -157..-143 at these stations):
    // train depth span is z ± 1.3 (hull 2.6 deep at scale 1).
    const dz = Math.abs(r.z - st.l.placement.z);
    if (dz - 1.3 < 7 + 0.6 - 1e-9) {
      markers.trainPlacementGeometry = false;
      errors.push(`train row ${r.i} bed is <0.6m clear of the carriageway (centre offset ${dz})`);
      break;
    }
  }
  // Same-side spacing >=120m (opposite-side consists are different tracks).
  if (markers.trainPlacementGeometry) {
    for (let a = 0; a < trainRows.length; a++) {
      for (let b = a + 1; b < trainRows.length; b++) {
        const za = Math.sign(trainRows[a].z - (-150)), zb = Math.sign(trainRows[b].z - (-150));
        if (za === zb && Math.hypot(trainRows[a].x - trainRows[b].x, trainRows[a].z - trainRows[b].z) < 120) {
          markers.trainPlacementGeometry = false;
          errors.push(`same-side consists rows ${trainRows[a].i}/${trainRows[b].i} closer than 120m`);
        }
      }
    }
  }
  markers.trainNotLandmark = !(map.landmarks && map.landmarks.assets || []).includes('twr_lrt_train');
  if (!markers.trainNotLandmark) errors.push('twr_lrt_train must not be in landmarks.assets (no minimap dot)');

  const ok = Object.values(markers).every((v) => v === true);
  return { ok, verdict: ok ? 'PASS' : 'FAIL', markers, errors, stats: { stations: STATIONS.length, trains: trainRows.length, forma } };
}

function readJson(p) { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); }

async function selfCheck() {
  const glbPath = path.join(buildDir, 'models', 'game', 'city', 'kit.glb');
  const kit = readJson(path.join(buildDir, 'models', 'game', 'city', 'kit.json'));
  const map = readJson(path.join(buildDir, 'maps', 'ampang', 'map.json'));
  const cases = [];
  const run = async (name, mutate, keyword) => {
    const ctx = { glbPath, kit: JSON.parse(JSON.stringify(kit)), map: JSON.parse(JSON.stringify(map)), statics: { ...LM.STATION_STATICS } };
    await mutate(ctx);
    const r = await checkAll(ctx);
    const pass = r.verdict === 'FAIL' && r.errors.some((e) => e.includes(keyword));
    cases.push({ name, pass, verdict: r.verdict, keyword, sample: r.errors.find((e) => e.includes(keyword)) || r.errors[0] || '' });
  };
  await run('carriageway-blocked', async (ctx) => {
    const t = ctx.kit.towers.find((x) => x.name === 'twr_lrt_cempaka');
    t.hull = [[-27.55, 0, -18.6, 27.55, 21.8, 18.6]];
  }, 'carriageway');
  await run('dead-train-index', async (ctx) => {
    const trainIdx = ctx.kit.towers.findIndex((t) => t.name === 'twr_lrt_train');
    let trainRow = -1, deadRow = -1;
    for (let i = 0; i < ctx.map.towers.length / 5; i++) {
      if (trainRow < 0 && ctx.map.towers[i * 5] === trainIdx) trainRow = i;
      if (trainRow >= 0 && !towerLitSteady(i) && ctx.map.towers[i * 5] !== trainIdx) { deadRow = i; break; }
    }
    if (trainRow < 0 || deadRow < 0) throw new Error('no train/dead pair');
    const a = ctx.map.towers.slice(trainRow * 5, trainRow * 5 + 5);
    const b = ctx.map.towers.slice(deadRow * 5, deadRow * 5 + 5);
    ctx.map.towers.splice(trainRow * 5, 5, ...b);
    ctx.map.towers.splice(deadRow * 5, 5, ...a);
  }, 'train index');
  await run('missing-ribs', async (ctx) => { ctx.statics.ribs = 5; }, 'statics counts');
  await run('unmeasured-tris', async (ctx) => {
    const t = ctx.kit.towers.find((x) => x.name === 'twr_lrt_cempaka');
    t.lods[0].tris += 1;
  }, 'tris');
  await run('extra-primitive', async (ctx) => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lrt-extra-prim-'));
    const doc = await readGlb(glbPath);
    const { NodeIO } = require('@gltf-transform/core');
    const { KHRMeshQuantization, EXTMeshoptCompression } = require('@gltf-transform/extensions');
    const { MeshoptDecoder, MeshoptEncoder } = require('meshoptimizer');
    await MeshoptEncoder.ready;
    const io2 = new NodeIO().registerExtensions([KHRMeshQuantization, EXTMeshoptCompression]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
    const node = doc.getRoot().listNodes().find((n) => n.getName() === 'twr_lrt_cempaka');
    const prim = node.getMesh().listPrimitives()[0];
    node.getMesh().addPrimitive(prim.clone());
    const out = path.join(tmp, 'kit.glb');
    await io2.write(out, doc);
    ctx.glbPath = out;
    ctx._tmp = tmp;
  }, 'primitives');
  for (const c of cases) { /* temp dirs cleaned by OS */ }
  const ok = cases.every((c) => c.pass);
  console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', cases }));
  return ok ? 0 : 1;
}

async function main() {
  if (argv.includes('--self-check')) { process.exitCode = await selfCheck(); return; }
  const kit = readJson(path.join(buildDir, 'models', 'game', 'city', 'kit.json'));
  const map = readJson(path.join(buildDir, 'maps', 'ampang', 'map.json'));
  const r = await checkAll({
    glbPath: path.join(buildDir, 'models', 'game', 'city', 'kit.glb'),
    kit, map, statics: LM.STATION_STATICS,
  });
  console.log(JSON.stringify({ ok: r.ok, verdict: r.verdict, markers: r.markers, errors: r.errors.slice(0, 20), stats: r.stats }));
  process.exitCode = r.ok ? 0 : 1;
}

main().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
