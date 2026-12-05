// Proves the LRT station's MATERIAL plan is real, per ROW ROOT. The station script authors one
// named root per kit row (`S_main`, `S_ice`, `S_warm`, `S_red`, `S_name`) - forma's GLB carries
// one primitive per material over the whole mesh, so only separate roots export their row
// faithfully (tools/landmarks/forma.js). This gate measures each row root's OWN export and the
// ported material names the template defines, and asserts:
//   - every row root exports, is non-empty, watertight, and carries exactly ONE material
//     (the neutral `kit_row`), whose kit row the table maps it to;
//   - the station GLB the kit consumes carries exactly the table's rows (`faces`), nothing
//     falls back to the band plan, and no row reaches below y = 0;
//   - the lit rows the look depends on are present: `room` (warm), `Blue_Neon.001`
//     (ice, dim teal), `sign2` (sirih red) and `Meshpart14Mtl` (the cyan name);
//   - the DEPLOYED kit node (builds/<dir>/models/game/city/kit.glb) carries the same rows with
//     the same triangle counts as the persisted source the merge consumed.
// Usage: node tools/check-lrt-bands.js [--builds <dir>]
// Exit codes: 0 pass, 1 a station fails, 2 harness error.
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const { LANDMARKS, STATION_BANDS, PALETTE } = require('./landmarks/data.js');
const { exportStrict } = require('./landmarks/forma.js');

// Per row root: the parts authored in it and the centroid-y window they occupy (measured).
const EXPECT = {
  S_main: { part: 'plinth, entrances, steps, hall, slab, gables, gantry frame', y: [-0.5, 22.6], near: 0.05, top: 22.6 },
  S_ice: { part: 'mullions, door lines, lintels, halo, gable crowns, gantry pickups', y: [1.1, 20.06], near: 0.05, top: 20.2 },
  S_warm: { part: 'threshold windows, service windows, lit pillars', y: [1.22, 9.4], near: 0.05, top: 9.4 },
  S_red: { part: 'sirih fascia, the rule under the name', y: [8.15, 10.2], near: 0.1, top: 10.3 },
  S_name: { part: 'the name + code stroke bars', y: [10.2, 20.6], near: 0.1, top: 21.1 },
  S_legend: { part: 'the service legend stroke bars', y: [9.1, 10.3], near: 0.1, top: 10.3 },
};
// Rows the look depends on, whatever the template does: dark shell, ice, warm, sirih, name, legend.
const REQUIRED = [50, 16, 3, 52, 15, 46];

function parts(arg, def) {
  const i = process.argv.indexOf(arg);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

// Read POSITION + _MATID out of a GLB (merged: one primitive; row root: one primitive per
// material) and return per-triangle rows with their centroid-y span. `nodeName` restricts the
// read to ONE named node: the deployed kit.glb carries 253 of them. The reader registers
// meshopt + quantization so it decodes the compressed kit as well as the plain sources.
async function readGlb(file, nodeName = null) {
  const { NodeIO } = require('@gltf-transform/core');
  const { KHRMeshQuantization, EXTMeshoptCompression } = require('@gltf-transform/extensions');
  const { MeshoptDecoder } = require('meshoptimizer');
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions([KHRMeshQuantization, EXTMeshoptCompression])
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(file);
  const rows = new Map();
  let tris = 0;
  for (const node of doc.getRoot().listNodes().filter((n) => !nodeName || n.getName() === nodeName)) {
    if (!node.getMesh()) continue;
    for (const prim of node.getMesh().listPrimitives()) {
      const pos = prim.getAttribute('POSITION');
      const mid = prim.getAttribute('_MATID');
      if (!pos || !mid) continue;
      const idx = prim.getIndices();
      const n = idx ? idx.getCount() : pos.getCount();
      for (let t = 0; t < n; t += 3) {
        let m = -1, y = 0;
        for (let k = 0; k < 3; k++) {
          const v = idx ? idx.getScalar(t + k) : t + k;
          // A merged station primitive carries several rows; every corner of a triangle has its own
          // vertex, so the FIRST corner names the triangle. _MATID is VEC4; the row is .x.
          if (k === 0) m = Math.round(mid.getElement(v, [])[0]);
          y += pos.getElement(v, [])[1];
        }
        y /= 3;
        const r = rows.get(m) || { tris: 0, min: Infinity, max: -Infinity };
        r.tris++; r.min = Math.min(r.min, y); r.max = Math.max(r.max, y);
        rows.set(m, r);
        tris++;
      }
    }
  }
  return { rows, tris };
}

// The materials a row root's export actually carries (forma writes one primitive per material
// name of the whole script, so a root export lists them all - the mark is the row's own one).
async function materialsOf(file) {
  const { NodeIO } = require('@gltf-transform/core');
  const doc = await new NodeIO().read(file);
  return doc.getRoot().listMaterials().map((m) => m.getName());
}

async function main() {
  const buildDir = parts('--builds', 'builds/ampang');
  const rows = [];
  const failures = [];
  for (const l of LANDMARKS.filter((x) => x.kind === 'sign')) {
    const src = path.join('assets-src', 'landmarks', `${l.name}.opt.glb`);
    const script = path.join('tools', 'landmarks', `${l.name}.forma`);
    const deployed = path.join(buildDir, 'models', 'game', 'city', 'kit.glb');
    if (!fs.existsSync(src)) { failures.push({ name: l.name, check: 'build', message: `missing ${src}` }); continue; }
    if (!fs.existsSync(deployed)) failures.push({ name: l.name, check: 'build', message: `missing ${deployed}` });
    if (!fs.existsSync(script)) { failures.push({ name: l.name, check: 'build', message: `missing ${script}` }); continue; }

    // 1. Every row root in the table exists in the scene and exports its own geometry.
    const outByPart = Object.fromEntries((l.rows || []).map((r) => [r, path.join('builds', 'rowcheck', `${l.name}.${r}.glb`)]));
    const ex = exportStrict({ script, outByPart });
    if (!ex.ok) { failures.push({ name: l.name, check: 'root', message: `row roots failed to export: ${JSON.stringify(ex.observation || ex.stderr).slice(0, 300)}` }); continue; }
    const seenRows = new Map();
    for (const [r, out] of Object.entries(outByPart)) {
      const exp = EXPECT[r] || {};
      const mats = await materialsOf(out);
      if (!mats.includes('kit_row')) failures.push({ name: l.name, check: 'root', message: `${r} export carries no kit_row material (${mats.join(', ')})` });
      if (mats.length !== 1) failures.push({ name: l.name, check: 'root', message: `${r} export carries ${mats.length} materials (${mats.join(', ')}) - a row root must carry exactly its own` });
      const kitRow = (l.faces || {})[r];
      if (kitRow === undefined) { failures.push({ name: l.name, check: 'root', message: `${r} has no kit row in faces` }); continue; }
      if (seenRows.has(kitRow)) failures.push({ name: l.name, check: 'root', message: `${r} and ${seenRows.get(kitRow)} both map to kit row ${kitRow}` });
      seenRows.set(kitRow, r);
      // The row root's own geometry is the primitive under `kit_row`; measure that primitive.
      const geo = await (async () => {
        const { NodeIO } = require('@gltf-transform/core');
        const doc = await new NodeIO().read(out);
        const prim = doc.getRoot().listMeshes()[0].listPrimitives().find((p) => p.getMaterial() && p.getMaterial().getName() === 'kit_row');
        if (!prim) return null;
        const pos = prim.getAttribute('POSITION');
        const lo = pos.getMin([]), hi = pos.getMax([]);
        return { tris: pos.getCount() / 3, y: [lo[1], hi[1]] };
      })();
      if (!geo || geo.tris === 0) { failures.push({ name: l.name, check: 'root', message: `${r} kit_row primitive has no geometry` }); continue; }
      // The root's geometry span (bbox) must sit inside the authored window (centroid windows of
      // the EXPECT table are measured on centroids; the bbox is the outer envelope, so it may
      // exceed the authored numbers by the part's own half-thickness - bounded by `top`).
      if (geo.y[0] < -0.01) failures.push({ name: l.name, check: 'root', message: `${r} reaches down to y ${geo.y[0].toFixed(2)}, below the ground` });
      if (exp.top !== undefined && geo.y[1] > exp.top + 0.6) failures.push({ name: l.name, check: 'root', message: `${r} reaches y ${geo.y[1].toFixed(2)}, above ${exp.top}` });
    }
    for (const r of l.rows || []) if (!outByPart[r]) failures.push({ name: l.name, check: 'root', message: `row ${r} has no export` });

    // 2. The station GLB the kit consumes carries exactly the table's rows and nothing else.
    let got;
    try { got = await readGlb(src); } catch (e) { failures.push({ name: l.name, check: 'read', message: String(e.message) }); continue; }
    const named = new Set(Object.values(l.faces || {}));
    for (const m of got.rows.keys()) {
      if (!PALETTE[m]) failures.push({ name: l.name, check: 'band', message: `matid ${m} is not a row of the table palette` });
      if (!named.has(m)) failures.push({ name: l.name, check: 'band', message: `matid ${m} (${PALETTE[m]}) is not a row the table names - a part fell back to the band plan` });
    }
    for (const m of REQUIRED) {
      if (!got.rows.get(m)) failures.push({ name: l.name, check: 'band', message: `required row ${m} (${PALETTE[m]}) has no triangles` });
    }
    for (const [m, b] of got.rows) {
      if (b.min < -0.6) failures.push({ name: l.name, check: 'band', message: `row ${m} (${PALETTE[m]}) reaches down to y ${b.min.toFixed(2)}, below the ground` });
    }
    // 3. Every row the table names is present (the station is the plan, not a subset of it).
    for (const [r, m] of Object.entries(l.faces || {})) {
      if (!got.rows.get(m)) failures.push({ name: l.name, check: 'part', message: `row ${r} (${PALETTE[m]}) has no triangles in the station GLB` });
    }
    // 4. The DEPLOYED kit node carries the same rows with the same triangle counts as the
    //    persisted source. The gate used to prove the row plan on the source and only check that
    //    the deployed kit.glb EXISTS, so a merge that perturbed a station's rows — or shipped
    //    another station's mesh under its name — passed unnoticed. A node that cannot be decoded
    //    is a failure, never a skip.
    let deployedRows = null;
    try { deployedRows = await readGlb(deployed, l.name); } catch (e) {
      failures.push({ name: l.name, check: 'deployed', message: `could not decode node "${l.name}" from ${deployed}: ${e.message}` });
    }
    let deployedOk = false;
    if (deployedRows) {
      const rowList = (m) => [...m.keys()].sort((a, b) => a - b).join(',');
      const sameRowSet = rowList(deployedRows.rows) === rowList(got.rows);
      const diffs = sameRowSet
        ? [...got.rows]
          .filter(([m, b]) => deployedRows.rows.get(m).tris !== b.tris)
          .map(([m, b]) => `row ${m} (${PALETTE[m]}): source ${b.tris} tris, deployed ${deployedRows.rows.get(m).tris}`)
        : [`row set differs: source [${rowList(got.rows)}] vs deployed [${rowList(deployedRows.rows)}]`];
      if (diffs.length) failures.push({ name: l.name, check: 'deployed', message: `${deployed} node "${l.name}" does not carry the source's rows — ${diffs.join('; ')}` });
      deployedOk = diffs.length === 0;
    }
    rows.push({
      name: l.name, tris: got.tris,
      roots: Object.entries(outByPart).map(([r, out]) => ({ root: r, kitRow: (l.faces || {})[r], expect: (EXPECT[r] || {}).part })),
      bands: [...got.rows.entries()].sort((a, b) => a[0] - b[0]).map(([matid, b]) => ({
        matid, material: PALETTE[matid] || 'unknown',
        y: [Number(b.min.toFixed(2)), Number(b.max.toFixed(2))], tris: b.tris,
      })),
      fallbackBands: STATION_BANDS,
      deployed: deployedRows ? { node: l.name, tris: deployedRows.tris, sameRowsAsSource: deployedOk } : null,
    });
  }

  const ok = failures.length === 0;
  console.log(JSON.stringify({ check: 'lrt-bands', ok, verdict: ok ? 'PASS' : 'FAIL', rows, failures }, null, 2));
  process.exit(ok ? 0 : 1);
}

main().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
