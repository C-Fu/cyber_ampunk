// Merge authored GLBs into a copy of the captured kit as tower entries — the entry-name
// merge contract (Phase 12). Names come from tools/landmarks/data.js (twins + landmarks),
// NOT from a regex allow-list: a mesh outside the set is a hard error.
//   node tools/merge-into-kit.js --mod <moddir> --src <glb> [--src <glb>...]
//        [--names a,b,c] [--entries <json-file>]
//   model-unit LODs are scaled to their kit hull: scale.x = hull width / POSITION width,
//   y offset = hull base − POSITION min.y, x/z centre = hull centre.
// The kit is STAGED, re-read from disk and proven; kit.glb / kit.json are replaced only when
// every assertion passes, so a failed merge never leaves a kit behind (exit 1, --out untouched).
// Default (no args): the cube-gate fixture (Phase 5 behavior preserved).
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const { NodeIO, Document } = require('@gltf-transform/core');
const { KHRMeshQuantization, EXTMeshoptCompression } = require('@gltf-transform/extensions');
const { weld, quantize, mergeDocuments } = require('@gltf-transform/functions');
const { MeshoptEncoder, MeshoptDecoder } = require('meshoptimizer');
const { KLCC_TOWERS, LANDMARKS, KIT_EXTRAS, kitEntry, sourceFiles, byName: tableByName } = require('./landmarks/data.js');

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

// Entry names whose persisted source is ALREADY in kit model units (the Phase-5 twin
// GLBs): they keep their authored node TRS and are never hull-fitted.
const KIT_UNITS = new Set(['twr_klcc_1', 'twr_klcc_2']);

function entrySet() {
  if (NAMES) {
    const out = [];
    for (const n of NAMES.split(',').map((s) => s.trim()).filter(Boolean)) out.push(n, `${n}_lod1`, `${n}_lod2`);
    return out;
  }
  // Entry names plus their LOD node names (`<name>_lod1`, `<name>_lod2`, ...) — the
  // normalized GLB carries both nodes, and both are legal kit names.
  const base = KLCC_TOWERS.map((t) => t.name).concat(LANDMARKS.map((l) => l.name)); // KIT_EXTRAS dormant (D-10b, see data.js)
  const out = [];
  for (const n of base) out.push(n, `${n}_lod1`, `${n}_lod2`);
  return out;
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

// Triangles a kit node DRAWS: its index triplets (POSITION corners when it is unindexed).
// This is the captured kit.json's own meaning of `lods[].tris` — every one of the 72 captured
// entries equals its node's index count / 3. It is NOT `POSITION.count / 3`: a vertex buffer
// can carry unreferenced or duplicated corners, and only the index decides what the GPU draws.
function drawnTris(node) {
  let tris = 0;
  for (const p of node.getMesh().listPrimitives()) {
    const idx = p.getIndices();
    tris += Math.floor((idx ? idx.getCount() : p.getAttribute('POSITION').getCount()) / 3);
  }
  return tris;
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
      : KLCC_TOWERS.concat(LANDMARKS).map(kitEntry); // KIT_EXTRAS dormant (D-10b)
  const names = entrySet();
  const byName = new Map(entries.map((e) => [e.name, e]));

  const kit = await io.read('captures/live/models/game/city/kit.glb');
  const scene = kit.getRoot().listScenes()[0];
  // The bundle's kit loader (`vj` in the captured bundle) keys EVERY mesh of the GLB
  // by its own `mesh.name` — NOT by node name — and bakes `matrixWorld` into the
  // geometry there. One mesh per node with a name equal to the node name is therefore
  // the contract; the pass after `kit.transform` enforces it on the written file.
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
    }
    mergeDocuments(kit, srcDoc);
  }
  const root0 = kit.getRoot();

  // Names that actually arrived with this merge (the overlay kit image still carries the
  // entries of earlier plans, and they are re-fitted only when they come with a source).
  const ARRIVED = new Set(kit.getRoot().listNodes().map((x) => x.getName()));

  // The kit is ONE scene ("CityKit"). mergeDocuments appends the source's scene(s);
  // drop every scene but the first and re-parent orphans into it.
  for (const s of root0.listScenes().slice(1)) s.dispose();

  // Fit pass over the MERGED nodes (a single global bbox per entry is the honest
  // measure). A source already authored in kit model units (the Phase-5 twin GLBs)
  // keeps its own TRS untouched.
  for (const name of names.filter((n) => !/_lod\d+$/.test(n) && !KIT_UNITS.has(n) && ARRIVED.has(n))) {
    const entry = byName.get(name);
    const base = root0.listNodes().find((x) => x.getName() === name);
    if (!entry || !base || !base.getMesh()) { console.error(`ERROR: fitted entry "${name}" missing after merge`); process.exit(1); }
    const mn = [Infinity, Infinity, Infinity];
    const mx = [-Infinity, -Infinity, -Infinity];
    for (const node of root0.listNodes().filter((x) => x === base || x.getName() === `${name}_lod1` || x.getName() === `${name}_lod2`)) {
      for (const p of node.getMesh().listPrimitives()) {
        const a = p.getAttribute('POSITION');
        const amn = a.getMin([]);
        const amx = a.getMax([]);
        for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], amn[k]); mx[k] = Math.max(mx[k], amx[k]); }
      }
    }
    const box = hullBoxOf(entry.hull);
    const s = box.w / Math.max(mx[0] - mn[0], 1e-6);
    const TRS_EPS = 1e-3;
    const snap = (v) => (Math.abs(v) < TRS_EPS ? 0 : Math.round(v * 1e5) / 1e5);
    const t = [
      (box.x0 + box.x1) / 2 - ((mn[0] + mx[0]) / 2) * s,
      box.y0 - mn[1] * s,
      (box.z0 + box.z1) / 2 - ((mn[2] + mx[2]) / 2) * s,
    ].map(snap); // an exact 0 serializes as `"translation": 0` — valid glTF, valid Three.js
    fittedTransforms.push({ name, t, s: [s, s, s], modelWidth: mx[0] - mn[0], scale: s });
  }

  // Apply the fit to every LOD node of the entry, then bake the fit TRS into the vertex data
  // so the written landmarks are float VEC3 POSITIONs at scale 1. The captured kit is
  // quantized (KHR_mesh_quantization); the authored landmarks are deliberately NOT, so any
  // consumer that honours quantization can never rescale them.
  for (const ft of fittedTransforms) {
    for (const l of [ft.name, `${ft.name}_lod1`, `${ft.name}_lod2`]) {
      const n = root0.listNodes().find((x) => x.getName() === l);
      if (!n) continue;
      n.setTranslation(ft.t);
      n.setScale(ft.s);
    }
    FITTED_NAMES.add(ft.name);
    fittedInfo.push({ name: ft.name, modelWidth: ft.modelWidth, scale: ft.scale });
  }
  const mergeGroup = new Set(fittedTransforms.map((f) => f.name));
  for (const node of kit.getRoot().listNodes()) {
    if (!node.getMesh() || !mergeGroup.has(node.getName())) continue;
    const t = Array.from(node.getTranslation());
    const s = Array.from(node.getScale());
    for (const prim of node.getMesh().listPrimitives()) {
      const pos = prim.getAttribute('POSITION');
      const arr = pos.getArray();
      const sc = pos.getNormalized() ? 1 / 32767 : 1;
      const out = new Float32Array(arr.length);
      for (let k = 0; k < arr.length; k += 3) {
        out[k] = arr[k] * sc * s[0] + t[0];
        out[k + 1] = arr[k + 1] * sc * s[1] + t[1];
        out[k + 2] = arr[k + 2] * sc * s[2] + t[2];
      }
      let ok = true;
      for (let k = 0; k < out.length; k++) if (!Number.isFinite(out[k])) { ok = false; break; }
      if (!ok) {
        console.error(`ERROR: "${node.getName()}" POSITION is non-finite after fit — refusing to write`);
        process.exit(1);
      }
      pos.setArray(out);
    }
    node.setTranslation([0, 0, 0]);
    node.setScale([1, 1, 1]);
    node.setRotation([0, 0, 0, 1]);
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
  // Do NOT run `weld()` over the whole document: it prunes merged nodes (their `_MATID`
  // primitives get merged/emptied) and, worse, rewrites *every* POSITION accessor of the
  // captured kit to normalized int16 read back as ±1 — the captured format is float VEC3
  // and the bundle expects that. `dedup()` is also deliberately not run (it merges
  // identical captured LOD meshes into one mesh, and the bundle keys geometry by
  // `mesh.name`). The forma-authored primitives already carry indices, normals, UVs and
  // `_MATID`; they are written as-is with the captured kit's float VEC3 positions.

  // Pin mesh names to their NODE names (see the comment at `meshNameBefore`). One mesh
  // per node keeps every kit.json LOD resolvable by the bundle's name-keyed lookup. The
  // whole mapping is snapshotted BEFORE any rename so a rename can never feed the next
  // node's lookup.
  const nodeNamesByMesh = new Map();
  for (const n of kit.getRoot().listNodes()) {
    const mesh = n.getMesh();
    if (mesh && n.getName() && !nodeNamesByMesh.has(mesh)) nodeNamesByMesh.set(mesh, n.getName());
  }
  for (const mesh of kit.getRoot().listMeshes()) mesh.setName(nodeNamesByMesh.get(mesh) || '');

  // The bundle's geometry converter (`Ej`) copies POSITION/NORMAL/UV/_matid and calls
  // `index.clone()` — an unindexed position-only primitive (e.g. a raw cube keyed in
  // with `_MATID`) would kill the whole city build with "boundingBox of undefined".
  // Every merged primitive must therefore carry an index, UV and _MATID.
  for (const entryName of names.filter((n) => !/_lod\d+$/.test(n) && ARRIVED.has(n))) {
    for (const lod of (byName.get(entryName) || { lods: [] }).lods) {
      const n = kit.getRoot().listNodes().find((x) => x.getName() === lod.node);
      if (!n || !n.getMesh()) { console.error(`ERROR: entry node "${lod.node}" missing after merge`); process.exit(1); }
      for (const p of n.getMesh().listPrimitives()) {
        const missing = ['indices', 'uv', 'matid'].filter((k) => !(k === 'indices' ? p.getIndices() : p.getAttribute(k === 'uv' ? 'TEXCOORD_0' : '_MATID')));
        if (missing.length) {
          console.error(`ERROR: "${lod.node}" primitive lacks ${missing.join('/')} — the bundle's kit loader would throw (Ej: index.clone / attributes.uv / attributes._matid)`);
          process.exit(1);
        }
      }
    }
  }

  const outDir = path.join(MOD, 'overlay', 'models', 'game', 'city');
  fs.mkdirSync(outDir, { recursive: true });
  const glbOut = path.join(outDir, 'kit.glb');
  const jsonOut = path.join(outDir, 'kit.json');

  // NOTHING in --out is replaced until every assertion below has passed. The kit is written to
  // a staging file beside its target, re-read FROM DISK and proven there; only a kit that
  // passes every check is renamed into place. A merge that fails one removes its staging file
  // and exits 1 with the previous kit.glb / kit.json exactly as they were — or still absent,
  // for a fresh overlay. (This used to publish first and set `exitCode` afterwards, so a kit
  // that had just failed the mesh-key or fitted-TRS assertion was left on disk.)
  // The staging name must KEEP the `.glb` extension: the writer picks its container by
  // extension, and `kit.glb.tmp-<pid>` would be written as a .gltf + .bin pair.
  const staging = path.join(outDir, `kit.tmp-${process.pid}.glb`);
  const problems = [];
  const fail = (message) => problems.push(message);
  let exitCode = 0;
  try {
    await io.write(staging, kit);

    // kit.json overlay: captured kit.json + entries in table order (reproducible).
    const kitJson = JSON.parse(fs.readFileSync('captures/live/models/game/city/kit.json', 'utf8'));
    for (const e of entries) kitJson.towers.push(e);

    // Prove the STAGED file: re-read it and assert node/lod/_MATID integrity.
    const check = await io.read(staging);
    const r = check.getRoot();
    const nodesByName = new Map(r.listNodes().map((n) => [n.getName(), n]));
    const towerNames = kitJson.towers.map((t) => t.name);
    const dupes = towerNames.filter((n, i) => towerNames.indexOf(n) !== i);
    if (dupes.length) fail(`duplicate tower names: ${[...new Set(dupes)].join(',')}`);
    let nodeCount = 0;
    let matidPrims = 0;
    let measuredLods = 0;
    for (const e of entries) {
      if (!names.includes(e.name) || !ARRIVED.has(e.name)) continue; // entry not part of this merge pass
      const table = tableByName(e.name); // the landmark table's own declaration, when it has one
      for (const lod of e.lods) {
        const n = nodesByName.get(lod.node);
        if (!n || !n.getMesh()) { fail(`lod node "${lod.node}" missing from kit.glb`); continue; }
        nodeCount += 1;
        for (const p of n.getMesh().listPrimitives()) {
          if (!p.getAttribute('_MATID')) { fail(`${lod.node} primitive without _MATID`); continue; }
          matidPrims += 1;
        }
        // `lods[].tris` is MEASURED here, on the kit about to ship: the triangles the node
        // draws (see drawnTris). A hand-declared number is never written to kit.json, and a
        // declaration that disagrees with the geometry fails the merge — so neither kit.json
        // nor the landmark table can drift from what the kit really draws.
        const drawn = drawnTris(n);
        lod.tris = drawn;
        measuredLods += 1;
        const declared = table && (table.lods || []).find((x) => x.node === lod.node);
        if (declared && declared.tris !== drawn) {
          fail(`triangle count drift on "${lod.node}": tools/landmarks/data.js declares ${declared.tris}, the merged kit draws ${drawn} (update the table to the measured count)`);
        }
      }
    }
    console.log(`assertions: ${entries.length} entries, ${nodeCount} lod nodes, ${matidPrims} primitives with _MATID, ${measuredLods} measured tri counts, scenes=${r.listScenes().length}`);
    if (fittedInfo.length) console.log('fitted:', JSON.stringify(fittedInfo));
    {
      const b2 = fs.readFileSync(staging);
      const j2 = JSON.parse(b2.slice(20, 20 + b2.readUInt32LE(12)).toString('utf8'));
      const bBase = fs.readFileSync('captures/live/models/game/city/kit.glb');
      const jBase = JSON.parse(bBase.slice(20, 20 + bBase.readUInt32LE(12)).toString('utf8'));
      // Bundle contract (`vj`): every mesh is keyed by `mesh.name`; a duplicate key
      // makes one kit.json LOD resolve to another node's geometry (or undefined).
      const keysOf = (j3) => {
        const owners = new Map();
        for (const n of j3.nodes) {
          if (n.mesh === undefined) continue;
          const key = (j3.meshes[n.mesh] && j3.meshes[n.mesh].name) || n.name;
          owners.set(key, (owners.get(key) || []).concat(n.name));
        }
        return owners;
      };
      const owners = keysOf(j2);
      const baseShares = new Set([...keysOf(jBase)].filter(([, v]) => v.length > 1).map(([k]) => k));
      // The captured kit itself shares two mesh names between LODs (twr_06/twr_17 — the
      // bundle tolerates them because both LODs are the same geometry); only NEW clashes
      // or a renamed captured mesh is a regression.
      const clashes = [...owners].filter(([k, v]) => v.length > 1 && !baseShares.has(k));
      const renamed = j2.nodes.filter((n) => n.mesh !== undefined && (owners.get(j2.meshes[n.mesh].name) || [])[0] !== n.name && !baseShares.has(j2.meshes[n.mesh].name));
      if (clashes.length || renamed.length) {
        fail(`kit.glb mesh names are not one-per-node (bundle key clash): ${JSON.stringify(clashes.slice(0, 5))}`);
      }
      console.log(`mesh-keys: ${owners.size} keys for ${j2.nodes.filter((n) => n.mesh !== undefined).length} mesh nodes; new clashes=${clashes.length}; capture-shared=${[...baseShares].join(',') || 'none'}`);
      for (const ft of fittedInfo) {
        const n = j2.nodes.find((x) => x.name === ft.name);
        const num = (v, d) => (Array.isArray(v) ? (v.every((k) => k === v[0]) ? v[0] : NaN) : (v === undefined || v === null ? d : v));
        // Identity TRS is omitted by the writer (valid glTF): absent scale/translation == 1 / 0.
        // A fitted node is baked to float POSITIONs at scale 1: its SCALE is therefore absent
        // by design, and only its TRANSLATION must be identity.
        const ok = n && Math.abs(num(n.scale, 1) - 1) < 1e-6 && [].concat(num(n.translation, [0, 0, 0])).every((v) => Math.abs(v) < 1e-6);
        console.log(`fit-on-disk ${ft.name}: ${ok ? 'ok' : 'FAIL'} ${JSON.stringify(n)}`);
        if (!ok) fail(`fitted node "${ft.name}" is not at identity on disk: ${JSON.stringify(n)}`);
      }
    }

    if (problems.length) {
      // Nothing has been published: say why, drop the staging file, fail.
      for (const problem of problems) console.error(`ERROR: ${problem}`);
      exitCode = 1;
    } else {
      // Publish. Both files are complete and proven; each rename is atomic on its own, and
      // the moment between the two is the only non-atomic step.
      const stagingJson = `${jsonOut}.tmp-${process.pid}`;
      fs.writeFileSync(stagingJson, JSON.stringify(kitJson, null, 1));
      fs.renameSync(stagingJson, jsonOut);
      fs.renameSync(staging, glbOut);
      console.log('merged kit.glb written →', glbOut);
      console.log('kit.json overlay written (towers:', kitJson.towers.length + ')');
    }
  } finally {
    // A published file has been renamed away, so this only ever removes UNPUBLISHED ones.
    for (const unpublished of [staging, `${jsonOut}.tmp-${process.pid}`]) {
      if (fs.existsSync(unpublished)) fs.rmSync(unpublished, { force: true });
    }
  }
  if (exitCode) process.exit(exitCode);
}

const FITTED_NAMES = new Set();

main().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
