// forma GLB → kit node normalizer. Reads one or more forma exports, keeps their
// primitives, drops every material, renames the nodes to `<name>` / `<name>_lod1`, and
// writes `_MATID` per TRIANGLE, in this precedence: an explicit source face row, then a
// per-landmark `materialRows` entry for the primitive's forma material name, then the
// palette-band partition (band = [minY, maxY, kitPaletteIndex], matched on each triangle's
// centroid y in MODEL space) as the fallback for unmapped materials. Output is one scene,
// one mesh per LOD, one buffer, byte-deterministic (dedup only — meshopt/quantize stay
// in merge). Uses @gltf-transform only; NEVER imports forma.
//
//   node tools/landmarks/normalize.js --manifest
//   node tools/landmarks/normalize.js --src builds/landmarks/x.raw.glb --name twr_x
//        [--lod1 builds/landmarks/x-lod1.raw.glb] --bands "0,166,0;166,197,1" --out ...
//        [--material-rows "StairGold:43;StairGreen:48"]
//   node tools/landmarks/normalize.js --selftest
// Exit codes: 0 ok, 1 a check failed, 2 harness error.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const process = require('node:process');
const { Document, NodeIO } = require('@gltf-transform/core');
const { dedup } = require('@gltf-transform/functions');

const { LANDMARKS } = require('./data.js');
const { exportStrict } = require('./forma.js');

const io = () => new NodeIO();

function parseMaterialRows(s) {
  const out = {};
  for (const part of String(s || '').split(';').map((x) => x.trim()).filter(Boolean)) {
    const i = part.lastIndexOf(':');
    const row = Number(part.slice(i + 1));
    if (i <= 0 || !Number.isFinite(row)) throw new Error(`bad material row "${part}" (want Name:row)`);
    out[part.slice(0, i)] = row;
  }
  return out;
}

function parseBands(s) {
  return String(s || '')
    .split(';')
    .map((b) => b.trim())
    .filter(Boolean)
    .map((b) => {
      const [minY, maxY, matid] = b.split(',').map(Number);
      if (![minY, maxY, matid].every(Number.isFinite)) throw new Error(`bad band "${b}"`);
      return [minY, maxY, matid];
    });
}

function topY(prim) {
  const pos = prim.getAttribute('POSITION');
  const mn = pos.getMin([]);
  const mx = pos.getMax([]);
  return { minY: mn[1], maxY: mx[1], min: mn, max: mx };
}

function bandFor(bands, yMax) {
  for (const [minY, maxY, matid] of bands) if (yMax >= minY && yMax < maxY) return matid;
  // Above every band's upper edge (float drift) → last band; below the first → first.
  if (bands.length && yMax < bands[0][0]) return bands[0][2];
  if (bands.length) return bands[bands.length - 1][2];
  return 0;
}

// Each forma primitive carries exactly ONE material (forma writes one primitive per `mat()`
// call's name AND colour), so every triangle of that primitive takes the kit row its material
// names - resolved through `rowOf`. forma's kit palette rows run COLOUR + (the material brings
// its own colour and the base-colour factor is ignored), so two mat() calls with one name but
// different colours are two materials of the same row. Returns -1 when the primitive has no
// material (an un-matted part), which falls back to the y-band of the authored centroid.
function faceMatid(prim, rowOf) {
  const material = prim.getMaterial();
  if (!material) return -1;
  const id = rowOf(material.getName());
  return id === undefined ? -1 : id;
}

function triCount(doc, primitive) {
  const idx = primitive.getIndices();
  if (idx) return Math.floor(idx.getCount() / 3);
  return Math.floor(primitive.getAttribute('POSITION').getCount() / 3);
}

// Normalize `sources` ([{file, nodeName}]) into one kit-ready GLB.
// `matNames`: optional { name: kitPaletteIndex } map - when given, every SOURCE NODE takes the
// kit row its `nodeName` names (a per-row root: `S_name` -> 22) instead of the y-band of its
// centroid. This is the only way to place two materials at the same height.
// `materialRows`: optional { formaMaterialName: kitPaletteIndex } map (a landmark's
// `materialRows` table entry). A primitive whose material name is mapped takes that kit row
// for every one of its triangles, before the height-band fallback; unmapped materials keep
// the band. Unlike `matNames` this does NOT widen `_MATID` to VEC4 (the deployed scalar
// form is preserved). The report lists declared-vs-seen mapped materials
// (`report.matid.materialRows.missing`) so a declared feature material with no faces in the
// source is visible in the build output instead of silently plastering.
// `sources[i].materialMark`: optional material name whose primitive is the source's own geometry
// (a per-row root export; primitives of the other material names are skipped).
async function normalize({ sources, bands, out, matNames, materialRows }) {
  // Row table lookup: first by the source NODE name, then by the forma material name.
  const rowOfNode = (nodeName) => (matNames ? matNames[nodeName] : undefined);
  const rowOf = (name) => (matNames ? matNames[name] : undefined);
  const materialRowOf = (name) => (materialRows && name ? materialRows[name] : undefined);
  const seenMaterialRows = {};
  const doc = new Document();
  const scene = doc.createScene('kit');
  const buffer = doc.createBuffer('landmarks');
  const report = { nodes: [], matid: { primitives: 0, distribution: {} }, materials: 0 };

  // Merged references must survive kit.load's re-serialization (Three's `load` output is
  // cloned per node and keyed by `mesh.name`), so normalizer tags must be distinct. Nodes
  // from separate source files are joined under the bundle's expected node name.
  const touched = [];
  const haveMesh = new Map();
  const haveNode = new Map();
  let haveFirst = null;
  // ONE primitive per LOD node. The bundle's kit loader keys geometry by `mesh.name` and
  // Three's GLTFLoader clones a multi-primitive mesh per node as `<name>_1..<name>_N`, so a
  // node with band-split primitives is keyed as several nodes and kit.json's `<node>` lookup
  // returns undefined - which kills the whole city build on `geometries[0]`. Bands are carried
  // per-vertex in `_MATID` inside a single primitive. `merged` lives OUTSIDE the source loop so
  // every source sharing a nodeName (a station's row roots) appends into the same tables and
  // the node ships as exactly one primitive.
  // One accumulator per node name: every source of that node appends into it.
  const mergedByNode = new Map();
  const mergedFor = (n) => { if (!mergedByNode.has(n)) mergedByNode.set(n, { POSITION: [], NORMAL: [], TEXCOORD_0: [], _MATID: [], index: [] }); return mergedByNode.get(n); };
  let vertexBase = 0; // per-node running vertex base (reset below)
  const baseByNode = new Map();
  let firstByMark = false;
  let trisWritten = 0;
  // Per-node triangle count for the sequential (non-shared) index stream: a second LOD
  // node must restart its corner offsets at 0, which the global `trisWritten` did not.
  const nodeTrisWritten = new Map();
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  for (const src of sources) {
    const rowFace = src.row ? rowOfNode(src.row) : undefined;
    const inDoc = await io().read(src.file);
    const inMesh = inDoc.getRoot().listMeshes()[0];
    if (!inMesh) throw new Error(`${src.file}: no mesh`);
    const primitives = inMesh.listPrimitives();
    if (!primitives.length) throw new Error(`${src.file}: no primitives`);

    // Sources sharing a nodeName are ONE kit node with one primitive (a station's row roots,
    // each exported with its own material, arrive here as five sources under the landmark name).
    const mesh = rowFace !== undefined && haveFirst ? haveFirst : (haveMesh.get(src.nodeName) || doc.createMesh(src.nodeName));
    haveMesh.set(src.nodeName, mesh);
    if (!haveFirst) haveFirst = mesh;
    // A shared-name source appends into the FIRST source's merged attribute table, so the node
    // ships as ONE primitive (the bundle clones `geometries[0]` per LOD - see below). A solo
    // source keeps its own table; an earlier source may already have written its primitive.
    // A row source CONCATENATES into the first source's primitive: every row root of one name
    // (a station's S_main/S_ice/...) must reach the engine as ONE primitive with per-vertex
    // `_MATID` (Dd clones `geometries[0]`), and `_MATID` is per VERTEX so the corners of every
    // appended triangle keep their own row. A source without a row keeps the exact old shape.
    const merged = mergedFor(src.nodeName);
    let vertexBase = baseByNode.get(src.nodeName) || 0;
    const materialMark = src.materialMark || null;
    const shared = rowFace !== undefined;
    let srcTriLimit = null;
    let tris = 0;
    let min = [Infinity, Infinity, Infinity];
    let max = [-Infinity, -Infinity, -Infinity];
    // Every source primitive is un-indexed, so POSITION verts are triangle corners in order (v = 3t .. 3t+2). `_MATID` is per VERTEX of the OUTPUT, so all three corners of a triangle must carry the same band - hence classify per triangle, write per corner.
    for (const p of primitives) {
      // A row source is a MATERIAL export: every row shares the neutral `kit_row` NAME, so the
      // export must carry exactly one primitive - a second one means the row colours stopped
      // being distinct and the stream would fold two rows together. Sources without the marker
      // (every other landmark) keep the exact previous behaviour.
      if (src.materialOfRow) {
        if (primitives.length !== 1) throw new Error(`${src.file}: row export carries ${primitives.length} materials (expected 1)`);
        firstByMark = true;
        // The row's own triangles END where its anchor root begins: the export is one stream, so
        // only triangles BEFORE the anchor's first vertex belong to the row.
        const ppos = p.getAttribute('POSITION');
        const pidx = p.getIndices() ? p.getIndices().getArray() : null;
        const pn = ppos.getCount();
        let vStart = pn;
        for (let v = 0; v < pn; v++) {
          if (ppos.getElement(v, [])[1] > 59) { vStart = v; break; }
        }
        let anchorTri = pidx ? Math.floor(pidx.length / 3) : Math.floor(pn / 3);
        if (pidx) {
          for (let t = 0; t < anchorTri; t++) { if (pidx[t * 3] >= vStart) { anchorTri = t; break; } }
        } else {
          anchorTri = Math.floor(vStart / 3);
        }
        srcTriLimit = anchorTri;
      } else if (materialMark) {
        if (!p.getMaterial()) continue;
        if (p.getMaterial().getName() !== materialMark) continue;
        firstByMark = true;
      }
      const n = p.getAttribute('POSITION').getCount();
      const idxArr = p.getIndices() ? p.getIndices().getArray() : null;
      // A row's material export ends with the row's OWN anchor root (a 1 cm box of its own
      // colour), so the row is every triangle before the anchor. `src.anchor` is that anchor's
      // triangle count; the export's stream is a superset that ends in it.
      const anchorTris = Number(src.anchor) || 0;
      const triAll = idxArr ? Math.floor(idxArr.length / 3) : Math.floor(n / 3);
      if (process.env.LM_DEBUG) process.stderr.write(`SRC ${src.row} anchor=${anchorTris} limit=${srcTriLimit} all=${triAll}\n`);
      const triCountP = srcTriLimit !== null ? Math.min(triAll, srcTriLimit) : (anchorTris > 0 && triAll >= anchorTris ? triAll - anchorTris : triAll);
      // Classify each primitive: the source NODE's row when the row table names it (a per-row
      // root export), else the landmark's materialRows entry for this primitive's forma
      // material name, else the matNames material lookup, else the y-band of each triangle's
      // centroid (the table band plan places anything un-matted, e.g. a part inside an add()
      // chain, and unmapped materials of a materialRows landmark).
      const primMaterial = p.getMaterial();
      const primMaterialName = primMaterial ? primMaterial.getName() : null;
      const matRow = materialRowOf(primMaterialName);
      if (matRow !== undefined) seenMaterialRows[primMaterialName] = (seenMaterialRows[primMaterialName] || 0) + triCountP;
      const face = src.face !== undefined ? Number(src.face) : (rowFace !== undefined ? rowFace : (matRow !== undefined ? matRow : faceMatid(p, rowOf)));
      const matids = new Float32Array(n);
      for (let v = 0; v < n; v++) matids[v] = -1;
      for (let t = 0; t < triCountP; t++) {
        const ia = idxArr ? idxArr[t * 3] : t * 3;
        const ib = idxArr ? idxArr[t * 3 + 1] : t * 3 + 1;
        const ic = idxArr ? idxArr[t * 3 + 2] : t * 3 + 2;
        let matid = face;
        if (matid < 0) {
          const pa = p.getAttribute('POSITION').getElement(ia, []);
          const pb = p.getAttribute('POSITION').getElement(ib, []);
          const pc = p.getAttribute('POSITION').getElement(ic, []);
          matid = bandFor(bands, (pa[1] + pb[1] + pc[1]) / 3);
        }
        matids[ia] = matid; matids[ib] = matid; matids[ic] = matid;
        // Shared-name sources (a station's row roots) concatenate into one primitive with one
        // index stream offset by `vertexBase`. A non-shared source gets ONLY the sequential
        // stream below: pushing the input indices here as well drew every triangle twice and
        // scrambled the first copy against the prim-grouped corner stream (the non-station
        // rebuild corruption recorded in 12-VERIFICATION.md §3). The shared/station path is
        // unchanged by design (its duplicate stream is a separate, out-of-scope defect).
        if (shared) merged.index.push(vertexBase + ia, vertexBase + ib, vertexBase + ic);
      }
      // A vertex no (indexed) triangle uses still needs a defined band.
      for (let v = 0; v < n; v++) if (matids[v] < 0) matids[v] = bandFor(bands, p.getAttribute('POSITION').getElement(v, [])[1]);
      // The output is un-indexed (one vertex set per triangle corner), so `_MATID` is
      // rewritten from the per-triangle classification, not copied from the input order.
      const posSrc = p.getAttribute('POSITION').getArray();
      const nrmSrc = p.getAttribute('NORMAL') ? p.getAttribute('NORMAL').getArray() : null;
      const uvSrc = p.getAttribute('TEXCOORD_0') ? p.getAttribute('TEXCOORD_0').getArray() : null;
      for (let t = 0; t < triCountP; t++) {
        for (let k = 0; k < 3; k++) {
          const v = idxArr ? idxArr[t * 3 + k] : t * 3 + k;
          merged.POSITION.push(posSrc[v * 3], posSrc[v * 3 + 1], posSrc[v * 3 + 2]);
          if (nrmSrc) merged.NORMAL.push(nrmSrc[v * 3], nrmSrc[v * 3 + 1], nrmSrc[v * 3 + 2]);
          if (uvSrc) merged.TEXCOORD_0.push(uvSrc[v * 2], uvSrc[v * 2 + 1]);
          merged._MATID.push(matids[v]);
        }
      }
      // Sequential re-index over the de-duplicated corner stream. Shared (station row)
      // sources keep the historical global offset; every other source offsets within its
      // OWN node's corner stream, so a lod1 node does not inherit lod0's offset.
      const corners = (shared ? trisWritten : (nodeTrisWritten.get(src.nodeName) || 0)) * 3;
      for (let k = 0; k < triCountP * 3; k++) merged.index.push(corners + k);
      vertexBase += n;
      baseByNode.set(src.nodeName, vertexBase);
      trisWritten += triCountP;
      nodeTrisWritten.set(src.nodeName, (nodeTrisWritten.get(src.nodeName) || 0) + triCountP);
      const dist = new Map();
      for (let t = 0; t < triCountP; t++) {
        const ia = idxArr ? idxArr[t * 3] : t * 3;
        const m = matids[ia];
        dist.set(m, (dist.get(m) || 0) + 1);
      }
      for (const [m, c] of dist) { report.matid.distribution[m] = (report.matid.distribution[m] || 0) + c; }
      tris += triCountP;
      const y = topY(p);
      for (let i = 0; i < 3; i++) {
        min[i] = Math.min(min[i], y.min[i]);
        max[i] = Math.max(max[i], y.max[i]);
      }
    }
    if (materialMark && !firstByMark) throw new Error(`${src.file}: no primitive carries material \"${materialMark}\" (a row root export must)`);
    // ONE primitive per node, built from the node's accumulated tables. A node's primitive is
    // (re)written on every source that contributes to it, so the LAST source leaves the
    // complete merged geometry (the primitive is rebuilt from `merged`, never appended to).
    if (mesh.listPrimitives().length) mesh.listPrimitives().forEach((q) => q.dispose());
    const prim = doc.createPrimitive();
    const tag = src.nodeName;
    for (const sem of ['NORMAL', 'TEXCOORD_0']) {
      if (!merged[sem].length) continue;
      prim.setAttribute(sem, doc.createAccessor(`${tag}_${sem}`).setType(sem === 'NORMAL' ? 'VEC3' : 'VEC2')
        .setArray(new Float32Array(merged[sem])).setBuffer(buffer));
    }
    prim.setAttribute('POSITION', doc.createAccessor(`${tag}_POSITION`).setType('VEC3')
      .setArray(new Float32Array(merged.POSITION)).setBuffer(buffer));
    // `_MATID` ships as VEC4 on a row-authorized landmark: the bundle's kit loader copies
    // `attributes._matid` verbatim and the shader reads `matid.x`, and a Float32 per-vertex
    // buffer carries arbitrary palette row indices (the captured kit uses normalized USHORT
    // attributes; clamping `_MATID` to the same would lose 0..53 exactly). `.y..w` = 0.
    const bufWide = Boolean(matNames);
    const midArr = bufWide ? (() => { const a = new Float32Array(merged._MATID.length * 4); for (let i = 0; i < merged._MATID.length; i++) a[i * 4] = merged._MATID[i]; return a; })() : new Float32Array(merged._MATID);
    prim.setAttribute('_MATID', doc.createAccessor(`${tag}_MATID`).setType(bufWide ? 'VEC4' : 'SCALAR')
      .setArray(midArr).setBuffer(buffer));
    prim.setIndices(doc.createAccessor(`${tag}_IDX`).setType('SCALAR')
      .setArray(new Uint32Array(merged.index)).setBuffer(buffer));
    prim.setMaterial(null); // the kit has ONE shared material; merge assigns it
    mesh.addPrimitive(prim);
    report.matid.primitives += 1;
    if (!haveNode.has(src.nodeName)) {
      const node = doc.createNode(src.nodeName).setMesh(mesh);
      scene.addChild(node);
      haveNode.set(src.nodeName, node);
    }    touched.push(mesh);
    // One record per node: a later source of the same name REPLACES the earlier record, because
    // the node's primitive was rebuilt from the full accumulated tables.
    const nodeTris = Math.floor(merged.index.length / 3);
    const rec = { name: src.nodeName, tris: nodeTris, primitives: 1, min, max };
    const at = report.nodes.findIndex((x) => x.name === src.nodeName);
    if (at >= 0) report.nodes[at] = rec;
    else report.nodes.push(rec);
  }

  // Forma exports world positions for every block, so the geometry can sit on whichever node
  // `kit.json` names. Every source stays its OWN node (`<name>` / `<name>_lod1`); extra root
  // nodes under one name would make the bundle's name-keyed lookup ambiguous.
  void touched;

  await doc.transform(dedup());
  report.materials = doc.getRoot().listMaterials().length;
  if (materialRows) {
    report.matid.materialRows = {
      declared: { ...materialRows },
      seen: { ...seenMaterialRows },
      missing: Object.keys(materialRows).filter((k) => !seenMaterialRows[k]),
    };
  }

  fs.mkdirSync(path.dirname(out), { recursive: true });
  await io().write(out, doc);
  const bytes = fs.readFileSync(out);
  report.bytes = bytes.length;
  return { glbBytes: bytes, report };
}

function landmarkArgs(name) {
  const l = LANDMARKS.find((x) => x.name === name);
  if (!l) throw new Error(`unknown landmark ${name}`);
  return l;
}

async function selftest() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'normalize-selftest-'));
  const a = path.join(dir, 'a.forma');
  const b = path.join(dir, 'b.forma');
  fs.writeFileSync(a, 'low = box(10,10,20, z0=0) | mat("x", color=(0.2,0.2,0.2))\n' +
    'high = box(6,6,10, z0=20) | mat("y", color=(0.6,0.6,0.6))\npart = low | add(high)\n');
  fs.writeFileSync(b, 'part = box(10,10,30, z0=0) | mat("x", color=(0.2,0.2,0.2))\n');
  const ra = exportStrict({ script: a, outGlb: path.join(dir, 'a.raw.glb') });
  const rb = exportStrict({ script: b, outGlb: path.join(dir, 'b.raw.glb') });
  const assert = (label, ok) => {
    console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
    return ok;
  };
  const results = [assert('forma lod0 exports', ra.ok), assert('forma lod1 exports', rb.ok)];
  const bands = [[0, 20, 0], [20, 40, 46]];
  const out1 = path.join(dir, 'n1.glb');
  const out2 = path.join(dir, 'n2.glb');
  const r1 = await normalize({ sources: [{ file: ra.outGlb, nodeName: 'twr_selftest' }, { file: rb.outGlb, nodeName: 'twr_selftest_lod1' }], bands, out: out1 });
  await normalize({ sources: [{ file: ra.outGlb, nodeName: 'twr_selftest' }, { file: rb.outGlb, nodeName: 'twr_selftest_lod1' }], bands, out: out2 });
  const names = r1.report.nodes.map((n) => n.name);
  results.push(assert('two nodes named twr_selftest / twr_selftest_lod1',
    names.length === 2 && names[0] === 'twr_selftest' && names[1] === 'twr_selftest_lod1'));
  results.push(assert('0 materials', r1.report.materials === 0));
  const d = await io().read(out1);
  const everyPrim = d.getRoot().listMeshes().every((m) => m.listPrimitives().every((p) => !!p.getAttribute('_MATID') && p.getMaterial() === null));
  results.push(assert('_MATID on every primitive (and no material)', everyPrim));
  const banded = Object.keys(r1.report.matid.distribution).includes('46');
  results.push(assert('band partition produced a non-zero matid', banded));
  results.push(assert('byte-identical on second run', fs.readFileSync(out1).equals(fs.readFileSync(out2))));
  // Per-material rows beat the height bands (the Batu Caves foot case: a mapped material
  // below the first band boundary must not fall back to plaster), and a declared material
  // with no faces in the source is REPORTED missing, never silently dropped.
  const out3 = path.join(dir, 'n3.glb');
  const r3 = await normalize({ sources: [{ file: ra.outGlb, nodeName: 'twr_selftest' }], bands, out: out3, materialRows: { x: 43, nope: 48 } });
  const dist3 = r3.report.matid.distribution;
  results.push(assert('materialRows maps material x to row 43 (not its band)', dist3['43'] > 0 && dist3['0'] === undefined));
  results.push(assert('materialRows reports a declared-but-absent material as missing',
    JSON.stringify(r3.report.matid.materialRows.missing) === JSON.stringify(['nope'])
    && r3.report.matid.materialRows.seen.x > 0));
  fs.rmSync(dir, { recursive: true, force: true });
  return results.every(Boolean);
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--selftest')) {
    const ok = await selftest();
    console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL' }));
    process.exit(ok ? 0 : 1);
  }
  const arg = (n, d) => { const i = argv.indexOf(n); return i !== -1 && argv[i + 1] ? argv[i + 1] : d; };
  const name = arg('--name', 'twr_kl_tower');
  const l = landmarkArgs(name);
  const src = arg('--src', `builds/landmarks/${path.basename(l.script, '.forma')}.raw.glb`);
  const lod1 = arg('--lod1', l.lod1Script ? `builds/landmarks/${path.basename(l.lod1Script, '.forma')}.raw.glb` : null);
  const out = arg('--out', `builds/landmarks/${name}.normalized.glb`);
  const bands = parseBands(arg('--bands', (l.palette || []).map((b) => b.join(',')).join(';')));
  const materialRows = arg('--material-rows', null) ? parseMaterialRows(arg('--material-rows', null)) : (l.materialRows || null);
  const sources = [{ file: src, nodeName: name }];
  if (lod1 && fs.existsSync(lod1)) sources.push({ file: lod1, nodeName: `${name}_lod1` });
  const r = await normalize({ sources, bands, out, materialRows });
  console.log(JSON.stringify({ ok: true, verdict: 'PASS', out, ...r.report }));
}

module.exports = { normalize, parseBands, parseMaterialRows, bandFor, faceMatid };

if (require.main === module) main().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
