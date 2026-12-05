// LANDMARK-05 gate: Batu Caves' defining features — a gold Murugan statue, a gold stair
// ribbon/gopuram and rainbow stair stringers — must actually carry their palette rows in
// the DEPLOYED kit, not just be "in frame" (the overclaim this gate replaces).
//
// It decodes the deployed kit.glb (builds/ampang by default) and asserts, for
// `twr_batu_caves`, measured from the geometry itself:
//   - every row the landmark table's `materialRows` declares (StairGold->43, StairRed->26,
//     StairOrange->25, StairGreen->18, StairBlue->16, StairPurple->17) is present, with
//     triangles in the foot region (authored height < 60, the band that used to plaster
//     everything below it to row 0);
//   - gold (43) is present in each of its authored regions (statue, gopuram, stair piers)
//     and each rainbow row is present in its authored stringer box;
//   - the rock/town fallback rows still behave: row 0 (plaster) carries the unmapped foot
//     rock, row 24 (hull curtain wall) carries only the >= 60 town band;
//   - the drawn triangle count equals the landmark table's measured declaration.
// Region boxes are in DEPLOYED kit-model coordinates (x, height, z): the merge fits the
// authored GLB to the table hull (scale 1, z translation -3 for this entry), so a deployed
// z is `-formaY - 3` and a deployed y is the authored height. Boxes are the forma parts'
// bboxes (tools/landmarks/batu-caves.forma) carried through that fit. The rainbow bands
// (re-authored 2026-12-05) are full-width stripes across the cave mouth: deployed
// z 18.4..20.8 (south face 20.8), x ±10.4, stacked y 0.15..8.85 in ascending colour order.
//
// `--self-check` additionally proves the gate can FAIL, on temp copies of the deployed kit:
// (a) every foot face forced to row 0 (the pre-closure build), (b) the green row
// remapped to row 0, (c) the gold row remapped to row 0. Each mutant must fail.
// Usage: node tools/check-batu-caves.js [--builds <dir>] [--kit <path>] [--self-check]
// Exit codes: 0 pass, 1 a case fails, 2 harness error. One JSON verdict on stdout.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const process = require('node:process');
const { byName } = require('./landmarks/data.js');

const NODE = 'twr_batu_caves';
const EPS = 0.6; // centroid-in-box tolerance, metres (box faces are split by the CSG union)

// Authored sub-regions in deployed model coordinates (see header). Paired stringer boxes
// are keyed by |x|; the gopuram/piers/statue boxes are full boxes.
const REGIONS = {
  statue: { x: [11, 20], y: [0, 28], z: [14, 20] },
  gopuram: { x: [-10.5, 10.5], y: [0, 17.1], z: [20, 24] },
  piers: { absx: [8.2, 10.8], y: [0, 16.6], z: [18.3, 19.7] },
  band_red: { x: [-10.4, 10.4], y: [0.375, 1.375], z: [18.4, 20.8] },
  band_orange: { x: [-10.4, 10.4], y: [1.825, 2.825], z: [18.4, 20.8] },
  band_gold: { x: [-10.4, 10.4], y: [3.275, 4.275], z: [18.4, 20.8] },
  band_green: { x: [-10.4, 10.4], y: [4.725, 5.725], z: [18.4, 20.8] },
  band_blue: { x: [-10.4, 10.4], y: [6.175, 7.175], z: [18.4, 20.8] },
  band_purple: { x: [-10.4, 10.4], y: [7.625, 8.625], z: [18.4, 20.8] },
};
// Which regions each declared material must show its row in.
const MATERIAL_REGIONS = {
  StairGold: ['statue', 'gopuram', 'piers', 'band_gold'],
  StairRed: ['band_red'],
  StairOrange: ['band_orange'],
  StairGreen: ['band_green'],
  StairBlue: ['band_blue'],
  StairPurple: ['band_purple'],
};
// Minimum drawn triangles per feature row, set from the measured emit of the final
// gapped bands (2026-12-05 normalize report: gold 512 incl. statue/gopuram/piers/yellow
// band, red 52, orange 55, green 55, blue 55, purple 53). Minima are half the measured
// counts (rounded down): a row that collapsed to a sliver fails here even if > 0. Row
// indices follow `materialRows` (see data.js for the kind-5/kind-2 choices per colour).
const FEATURE_MIN_TRIS = { 43: 256, 26: 26, 25: 27, 18: 27, 16: 27, 17: 26 };

function argVal(name, def) {
  const i = process.argv.indexOf(name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

async function kitIO() {
  const { NodeIO } = require('@gltf-transform/core');
  const { KHRMeshQuantization, EXTMeshoptCompression } = require('@gltf-transform/extensions');
  const { MeshoptDecoder, MeshoptEncoder } = require('meshoptimizer');
  await MeshoptDecoder.ready;
  await MeshoptEncoder.ready;
  return new NodeIO().registerExtensions([KHRMeshQuantization, EXTMeshoptCompression])
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
}

// Every drawn triangle of NODE as {row, centroid:[x,y,z]} (deployed model units).
async function readBatuTris(io, file) {
  const doc = await io.read(file);
  const node = doc.getRoot().listNodes().find((n) => n.getName() === NODE);
  if (!node || !node.getMesh()) throw new Error(`node "${NODE}" is not a mesh node in ${file}`);
  const tris = [];
  for (const prim of node.getMesh().listPrimitives()) {
    const pos = prim.getAttribute('POSITION');
    const mid = prim.getAttribute('_MATID');
    if (!pos || !mid) throw new Error(`${file}: "${NODE}" primitive without POSITION/_MATID`);
    const idx = prim.getIndices();
    const n = idx ? idx.getCount() : pos.getCount();
    for (let t = 0; t < n; t += 3) {
      let row = -1;
      const c = [0, 0, 0];
      for (let k = 0; k < 3; k++) {
        const v = idx ? idx.getScalar(t + k) : t + k;
        if (k === 0) row = Math.round(mid.getElement(v, [])[0]);
        const e = pos.getElement(v, []);
        for (let i = 0; i < 3; i++) c[i] += e[i] / 3;
      }
      tris.push({ row, centroid: c });
    }
  }
  return tris;
}

function inRegion(c, b) {
  if (b.absx) {
    const ax = Math.abs(c[0]);
    if (ax < b.absx[0] - EPS || ax > b.absx[1] + EPS) return false;
  } else if (c[0] < b.x[0] - EPS || c[0] > b.x[1] + EPS) return false;
  return c[1] >= b.y[0] - EPS && c[1] <= b.y[1] + EPS && c[2] >= b.z[0] - EPS && c[2] <= b.z[1] + EPS;
}

function evaluate(tris, entry) {
  const failures = [];
  const materialRows = entry.materialRows || {};
  const rows = {};
  const bump = (row, t) => {
    const r = rows[row] || (rows[row] = { tris: 0, foot: 0, hi: 0, regions: {} });
    r.tris++;
    if (t.centroid[1] < 60) r.foot++; else r.hi++;
  };
  for (const t of tris) bump(t.row, t);
  for (const t of tris) {
    const r = rows[t.row];
    if (!r) continue;
    for (const [name, box] of Object.entries(REGIONS)) {
      if (inRegion(t.centroid, box)) r.regions[name] = (r.regions[name] || 0) + 1;
    }
  }
  // Declared feature rows: present overall, present at the foot, absent above the foot
  // band (they are foot pieces), and present in each authored region.
  for (const [material, row] of Object.entries(materialRows)) {
    const r = rows[row];
    if (!r || r.tris === 0) {
      failures.push({ check: 'feature-row', material, row, message: `declared material ${material} -> row ${row} has no triangles on ${NODE}` });
      continue;
    }
    const minTris = FEATURE_MIN_TRIS[row] || 0;
    if (r.tris < minTris) failures.push({ check: 'feature-min-tris', material, row, message: `row ${row} (${material}) has ${r.tris} triangles, below the stated minimum ${minTris} (measured emit documented at FEATURE_MIN_TRIS)` });
    if (r.foot === 0) failures.push({ check: 'feature-foot', material, row, message: `row ${row} (${material}) has no triangles in the foot region (centroid height < 60)` });
    if (r.hi > 0) failures.push({ check: 'feature-hi', material, row, message: `row ${row} (${material}) has ${r.hi} triangles at/above height 60 (foot pieces only)` });
    for (const region of MATERIAL_REGIONS[material] || []) {
      if (!r.regions[region]) failures.push({ check: 'feature-region', material, row, region, message: `row ${row} (${material}) has no triangles in region ${region}` });
    }
  }
  // Fallback rows still behave.
  if (!rows[0] || rows[0].tris === 0) failures.push({ check: 'rock-row', row: 0, message: 'row 0 (Black Painted Plaster) carries no triangles — the unmapped foot rock is gone' });
  if (!rows[24] || rows[24].tris === 0) failures.push({ check: 'town-row', row: 24, message: 'row 24 (hull curtain wall) carries no triangles — the >= 60 town band is gone' });
  else if (rows[24].foot > 0) failures.push({ check: 'town-band', row: 24, message: `row 24 has ${rows[24].foot} triangles below height 60 (its band starts at 60)` });
  const declaredTris = entry.lods && entry.lods[0] ? entry.lods[0].tris : null;
  if (declaredTris !== null && tris.length !== declaredTris) {
    failures.push({ check: 'tris', message: `${NODE} draws ${tris.length} triangles, the landmark table declares ${declaredTris}` });
  }
  return { ok: failures.length === 0, tris: tris.length, rows, failures };
}

// Write a temp copy of `file` with NODE's _MATID remapped by `remap(row, centroidY) -> row|null`.
async function remappedCopy(io, file, out, remap) {
  const doc = await io.read(file);
  const node = doc.getRoot().listNodes().find((n) => n.getName() === NODE);
  if (!node || !node.getMesh()) throw new Error(`node "${NODE}" is not a mesh node in ${file}`);
  for (const prim of node.getMesh().listPrimitives()) {
    const pos = prim.getAttribute('POSITION');
    const mid = prim.getAttribute('_MATID');
    const idx = prim.getIndices();
    const n = idx ? idx.getCount() : pos.getCount();
    for (let t = 0; t < n; t += 3) {
      let row = -1; let cy = 0;
      const corners = [];
      for (let k = 0; k < 3; k++) {
        const v = idx ? idx.getScalar(t + k) : t + k;
        corners.push(v);
        if (k === 0) row = Math.round(mid.getElement(v, [])[0]);
        cy += pos.getElement(v, [])[1] / 3;
      }
      const next = remap(row, cy);
      if (next === null || next === undefined || next === row) continue;
      for (const v of corners) {
        const el = mid.getElement(v, []);
        el[0] = next;
        mid.setElement(v, el);
      }
    }
  }
  await io.write(out, doc);
}

async function main() {
  const selfCheck = process.argv.includes('--self-check');
  const kitPath = argVal('--kit', null) || path.join(argVal('--builds', 'builds/ampang'), 'models', 'game', 'city', 'kit.glb');
  const entry = byName(NODE);
  if (!entry || !entry.materialRows) { console.error(`HARNESS ERROR: ${NODE} has no materialRows in tools/landmarks/data.js`); return 2; }
  if (!fs.existsSync(kitPath)) { console.error(`HARNESS ERROR: deployed kit not found: ${kitPath}`); return 2; }

  const io = await kitIO();
  const deployed = evaluate(await readBatuTris(io, kitPath), entry);
  const cases = [{ name: 'deployed', expect: 'pass', ok: deployed.ok, failures: deployed.failures }];

  if (selfCheck) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'batu-gate-'));
    try {
      const greenRow = entry.materialRows.StairGreen;
      const goldRow = entry.materialRows.StairGold;
      const mutants = [
        { name: 'mutant-foot-to-plaster', remap: (row, cy) => (cy < 60 ? 0 : null), mustMentionRow: null },
        { name: 'mutant-green-to-plaster', remap: (row) => (row === greenRow ? 0 : null), mustMentionRow: greenRow },
        { name: 'mutant-gold-to-plaster', remap: (row) => (row === goldRow ? 0 : null), mustMentionRow: goldRow },
      ];
      for (const m of mutants) {
        const out = path.join(tmp, `${m.name}.glb`);
        await remappedCopy(io, kitPath, out, m.remap);
        const ev = evaluate(await readBatuTris(io, out), entry);
        const mentions = m.mustMentionRow === null
          || ev.failures.some((f) => f.row === m.mustMentionRow);
        cases.push({
          name: m.name, expect: 'fail', ok: !ev.ok && mentions,
          failures: ev.failures,
          ...(m.mustMentionRow !== null && !mentions ? { reason: `failure does not name row ${m.mustMentionRow}` } : {}),
        });
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }

  const ok = cases.every((c) => c.ok);
  const out = {
    check: 'batu-caves',
    ok,
    verdict: ok ? 'PASS' : 'FAIL',
    kit: kitPath,
    node: NODE,
    tris: deployed.tris,
    rows: deployed.rows,
    failures: deployed.failures,
    cases,
  };
  console.log(JSON.stringify(out));
  return ok ? 0 : 1;
}

main().then((code) => { process.exitCode = code; }, (e) => { console.error('HARNESS ERROR:', e); process.exitCode = 2; });
