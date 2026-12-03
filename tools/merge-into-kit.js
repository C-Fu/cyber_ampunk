// Merge authored GLBs into a copy of the captured kit as tower entries — the entry-name
// merge contract (Phase 12). Names come from tools/landmarks/data.js (twins + landmarks),
// NOT from a regex allow-list: a mesh outside the set is a hard error.
//   node tools/merge-into-kit.js --mod <moddir> --src <glb> [--src <glb>...]
//        [--names a,b,c] [--entries <json-file>]
//   model-unit LODs are scaled to their kit hull: scale.x = hull width / POSITION width,
//   y offset = hull base − POSITION min.y, x/z centre = hull centre.
// Default (no args): the cube-gate fixture (Phase 5 behavior preserved).
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const { NodeIO } = require('@gltf-transform/core');
const { KHRMeshQuantization, EXTMeshoptCompression } = require('@gltf-transform/extensions');
const { weld, quantize, mergeDocuments, dedup } = require('@gltf-transform/functions');
const { MeshoptEncoder, MeshoptDecoder } = require('meshoptimizer');
const { KLCC_TOWERS, LANDMARKS, kitEntry, sourceFiles } = require('./landmarks/data.js');

function arg(name, def) {
  const i = process.argv.indexOf(name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
function argAll(name) {
  const out = [];
  process.argv.forEach((a, i) => { if (a === name && process.argv[i + 1]) out.push(process.argv[i + 1]); });
  return out;
}

const MOD = arg('--mod', 'mods/cube-gate');
const SRCS = argAll('--src');
const ENTRIES = arg('--entries', null);
const NAMES = arg('--names', null);

function entrySet() {
  if (NAMES) {
    const out = [];
    for (const n of NAMES.split(',').map((s) => s.trim()).filter(Boolean)) out.push(n, `${n}_lod1`, `${n}_lod2`);
    return out;
  }
  // Entry names plus their LOD node names (`<name>_lod1`, `<name>_lod2`, ...) — the
  // normalized GLB carries both nodes, and both are legal kit names.
  const base = KLCC_TOWERS.map((t) => t.name).concat(LANDMARKS.map((l) => l.name));
  const out = [];
  for (const n of base) out.push(n, `${n}_lod1`, `${n}_lod2`);
  return out;
}

// Snap the model onto its hull box: centre x/z on the hull, ground on hull y0, uniform
// scale from the HULL height (kit.json height is the hull top; the model's own bbox
// carries float drift). Returned in model units for the merge's per-LOD transform.
function fitToHull(mn, mx, box) {
  const modelW = Math.max(mx[0] - mn[0], 1e-6);
  const modelH = Math.max(mx[1] - mn[1], 1e-6);
  const s = box.h / modelH;
  const TRS_EPS = 1e-3;
  const snap = (v) => (Math.abs(v) < TRS_EPS ? 0 : Math.round(v * 1e5) / 1e5);
  const t = [
    (box.x0 + box.x1) / 2 - ((mn[0] + mx[0]) / 2) * s,
    box.y0 - mn[1] * s,
    (box.z0 + box.z1) / 2 - ((mn[2] + mx[2]) / 2) * s,
  ].map(snap); // an exact 0 serializes as `"translation": 0` — valid glTF, valid Three.js
  return { t, s: [s, s, s], modelWidth: modelW, scale: s };
}

function hullBoxOf(hull) {
  // union of the hull's [x0,y0,z0,x1,y1,z1] boxes
  const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity };
  for (const h of hull) {
    b.x0 = Math.min(b.x0, h[0]); b.y0 = Math.min(b.y0, h[1]); b.z0 = Math.min(b.z0, h[2]);
    b.x1 = Math.max(b.x1, h[3]); b.y1 = Math.max(b.y1, h[4]); b.z1 = Math.max(b.z1, h[5]);
  }
  b.w = b.x1 - b.x0;
  b.d = b.z1 - b.z0;
  b.h = b.y1 - b.y0;
  return b;
}

async function main() {
  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;

  const io = new NodeIO()
    .registerExtensions([KHRMeshQuantization, EXTMeshoptCompression])
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

  const sources = SRCS.length ? SRCS
    : NAMES ? ['assets-src/unit-cube/twr_cube.opt.glb']
      // No --src: the persisted landmark sources (twins' glb first, then the forma kit).
      : sourceFiles().filter((f) => fs.existsSync(f));
  const entries = ENTRIES
    ? JSON.parse(fs.readFileSync(ENTRIES, 'utf8'))
    : NAMES
      ? [{
          name: 'twr_cube', source: 'twr_cube', width: 30, depth: 30, height: 30,
          hull: [[-15, 0, -15, 15, 15, 15]],
          lods: [{ node: 'twr_cube', tris: 12 }, { node: 'twr_cube_lod1', tris: 12 }, { node: 'twr_cube_lod2', tris: 12 }],
        }]
      : KLCC_TOWERS.concat(LANDMARKS).map(kitEntry);
  const names = entrySet();
  const byName = new Map(entries.map((e) => [e.name, e]));

  const kit = await io.read('captures/live/models/game/city/kit.glb');
  const scene = kit.getRoot().listScenes()[0];
  const fitted = [];
  const fittedTransforms = [];
  const fittedInfo = [];
  for (const src of sources) {
    const srcDoc = await io.read(src);
    for (const node of srcDoc.getRoot().listNodes()) {
      if (node.getParentNode()) { console.error(`ERROR: "${node.getName()}" is nested; kit entries must be root nodes`); process.exit(1); }
    }
    for (const node of srcDoc.getRoot().listNodes()) {
      const name = node.getName();
      if (!names.includes(name)) {
        console.error(`ERROR: mesh "${name}" (from ${src}) is not in the entry set [${names.join(', ')}]`);
        process.exit(1);
      }
      const mesh = node.getMesh();
      if (!mesh) { console.error(`ERROR: node "${name}" has no mesh`); process.exit(1); }
      const baseName = name.replace(/_lod\d+$/, '');
      const entry = byName.get(baseName);
      if (!entry) { console.error(`ERROR: no kit.json entry for "${name}"`); process.exit(1); }
      // kit-space transform from the entry hull (only when it is the primary LOD node).
      if (name === baseName) {
        // Snapshot ORIGINAL primitives before mergeDocuments consumes the source graph.
        const pos = mesh.listPrimitives()[0].getAttribute('POSITION');
        const fit = fitToHull(pos.getMin([]), pos.getMax([]), hullBoxOf(entry.hull));
        fittedTransforms.push({ name, ...fit });
        fittedInfo.push({ name, modelWidth: fit.modelWidth, scale: fit.scale });
      }
    }
    mergeDocuments(kit, srcDoc);
  }

  // The kit is ONE scene ("CityKit"). mergeDocuments appends the source's scene(s);
  // drop every scene but the first and re-parent orphans into it.
  const root0 = kit.getRoot();
  for (const s of root0.listScenes().slice(1)) s.dispose();

  // Apply the hull fit on the MERGED nodes by exact name.
  for (const ft of fittedTransforms) {
    const n = root0.listNodes().find((x) => x.getName() === ft.name);
    if (!n) { console.error(`ERROR: merged node "${ft.name}" not found`); process.exit(1); }
    n.setTranslation(ft.t);
    n.setScale(ft.s);
    FITTED_NAMES.add(ft.name);
  }

  // Shared material + preserve a normalizer-written _MATID (fill 0 only if absent).
  // Refs are assigned AFTER the merge so they resolve inside the kit's graph.
  const kitMaterial = kit.getRoot().listMaterials()[0];
  for (const node of kit.getRoot().listNodes()) {
    if (!names.includes(node.getName()) || !node.getMesh()) continue;
    for (const prim of node.getMesh().listPrimitives()) {
      if (kitMaterial && prim.getMaterial() === null) prim.setMaterial(kitMaterial);
      if (!prim.getAttribute('_MATID')) {
        const count = prim.getAttribute('POSITION').getCount();
        prim.setAttribute('_MATID', kit.createAccessor()
          .setType('SCALAR').setArray(new Float32Array(count).fill(0)));
      }
    }
  }

  // Scene linkage: add EVERY root node that belongs to an entry (the old code only
  // re-attached nodes that already had a scene parent — i.e. it only worked by luck).
  // Any root node that is now unattached but still names an entry must be linked BEFORE
  // transforms, or dedup() garbage-collects its mesh ("unit meshes" prune).
  for (const node of kit.getRoot().listNodes()) {
    if (node.getParentNode()) continue;
    if (!names.includes(node.getName())) continue;
    if (!scene.listChildren().includes(node)) scene.addChild(node);
  }
  if (kit.getRoot().listNodes().some((n) => n.getMesh() && n.getParentNode() === null && scene.listChildren().includes(n) === false)) {
    console.error('ERROR: unlinked mesh node before transform — refusing to continue');
    process.exit(1);
  }

  // Buffer consolidation (GLB needs one).
  const root = kit.getRoot();
  if (root.listBuffers().length > 1) {
    const [keep, ...rest] = root.listBuffers();
    for (const accessor of root.listAccessors()) {
      if (accessor.getBuffer() && accessor.getBuffer() !== keep) accessor.setBuffer(keep);
    }
    for (const b of rest) b.dispose();
  }

  const meshopt = kit.createExtension(EXTMeshoptCompression);
  meshopt.setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.EXT_meshopt });
  // weld + dedup only. Quantization is deliberately NOT applied: document-level
  // `quantize()` throws on this kit (matrix-provider node path) and `_MATID` palette
  // indices must stay exact. The captured kit is already quantized; meshopt compresses
  // the rest. `_MATID` stays intact for both new and captured meshes.
  await kit.transform(weld(), dedup());
  // Validate the fit maths (scale/t from hull size) separately from the writer; then
  // apply TRS per LOD node. NOTE: glTF-transform's writer silently omits a node's TRS
  // on this kit — the fit-on-disk step below proves what actually landed.
  for (const ft of fittedTransforms) {
    for (const l of [ft.name, `${ft.name}_lod1`, `${ft.name}_lod2`]) {
      const n = root0.listNodes().find((x) => x.getName() === l);
      if (!n) continue;
      n.setTranslation(ft.t);
      n.setScale(ft.s);
    }
  }

  const outDir = path.join(MOD, 'overlay', 'models', 'game', 'city');
  fs.mkdirSync(outDir, { recursive: true });
  const glbOut = path.join(outDir, 'kit.glb');
  await io.write(glbOut, kit);
  console.log('merged kit.glb written →', glbOut);

  // kit.json overlay: captured kit.json + entries in table order (reproducible).
  const kitJson = JSON.parse(fs.readFileSync('captures/live/models/game/city/kit.json', 'utf8'));
  for (const e of entries) kitJson.towers.push(e);
  const jsonOut = path.join(outDir, 'kit.json');
  fs.writeFileSync(jsonOut, JSON.stringify(kitJson, null, 1));
  console.log('kit.json overlay written (towers:', kitJson.towers.length + ')');

  // Post-write assertion: re-read the GLB and prove node/lod/_MATID integrity.
  const check = await io.read(glbOut);
  const r = check.getRoot();
  const nodesByName = new Map(r.listNodes().map((n) => [n.getName(), n]));
  const towerNames = kitJson.towers.map((t) => t.name);
  const dupes = towerNames.filter((n, i) => towerNames.indexOf(n) !== i);
  if (dupes.length) { console.error(`ERROR: duplicate tower names: ${dupes.join(',')}`); process.exit(1); }
  let nodeCount = 0;
  let matidPrims = 0;
  for (const e of entries) {
    if (!FITTED_NAMES.has(e.name)) continue; // entry not part of this merge pass
    for (const lod of e.lods) {
      const n = nodesByName.get(lod.node);
      if (!n || !n.getMesh()) { console.error(`ERROR: lod node "${lod.node}" missing from kit.glb`); process.exit(1); }
      nodeCount += 1;
      for (const p of n.getMesh().listPrimitives()) {
        if (!p.getAttribute('_MATID')) { console.error(`ERROR: ${lod.node} primitive without _MATID`); process.exit(1); }
        matidPrims += 1;
      }
    }
  }
  console.log(`assertions: ${entries.length} entries, ${nodeCount} lod nodes, ${matidPrims} primitives with _MATID, scenes=${r.listScenes().length}`);
  if (fittedInfo.length) console.log('fitted:', JSON.stringify(fittedInfo));
  {
    const b2 = fs.readFileSync(glbOut);
    const j2 = JSON.parse(b2.slice(20, 20 + b2.readUInt32LE(12)).toString('utf8'));
    for (const ft of fittedInfo) {
      const n = j2.nodes.find((x) => x.name === ft.name);
      const num = (v) => (Array.isArray(v) ? v.every((k) => k === v[0]) && v[0] : v);
      const ok = n && Math.abs(num(n.scale) - ft.scale) < 1e-6;
      console.log(`fit-on-disk ${ft.name}: ${ok ? 'ok' : 'FAIL'} ${JSON.stringify(n)}`);
      if (!ok) process.exitCode = 1;
    }
  }
}

const FITTED_NAMES = new Set();

main().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
