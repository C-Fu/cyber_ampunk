// forma GLB → kit node normalizer. Reads one or more forma exports (each a single
// `forma_mesh` node with one material per mat() band), keeps their primitives, drops
// every material, renames the nodes to `<name>` / `<name>_lod1`, and writes `_MATID`
// from the palette-band partition (band = [minY, maxY, kitPaletteIndex], matched on
// the primitive's POSITION max.y in MODEL space). Output is one scene, one mesh per
// LOD, one buffer, byte-deterministic (dedup only — meshopt/quantize stay in merge).
// Uses @gltf-transform only; NEVER imports forma.
//
//   node tools/landmarks/normalize.js --manifest
//   node tools/landmarks/normalize.js --src builds/landmarks/x.raw.glb --name twr_x
//        [--lod1 builds/landmarks/x-lod1.raw.glb] --bands "0,166,0;166,197,1" --out ...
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

function triCount(doc, primitive) {
  const idx = primitive.getIndices();
  if (idx) return Math.floor(idx.getCount() / 3);
  return Math.floor(primitive.getAttribute('POSITION').getCount() / 3);
}

// Normalize `sources` ([{file, nodeName}]) into one kit-ready GLB.
async function normalize({ sources, bands, out }) {
  const doc = new Document();
  const scene = doc.createScene('kit');
  const buffer = doc.createBuffer('landmarks');
  const report = { nodes: [], matid: { primitives: 0, distribution: {} }, materials: 0 };

  for (const src of sources) {
    const inDoc = await io().read(src.file);
    const inMesh = inDoc.getRoot().listMeshes()[0];
    if (!inMesh) throw new Error(`${src.file}: no mesh`);
    const primitives = inMesh.listPrimitives();
    if (!primitives.length) throw new Error(`${src.file}: no primitives`);

    const mesh = doc.createMesh(src.nodeName);
    let tris = 0;
    let min = [Infinity, Infinity, Infinity];
    let max = [-Infinity, -Infinity, -Infinity];
    for (const p of primitives) {
      const n = p.getAttribute('POSITION').getCount();
      const idxArr = p.getIndices() ? p.getIndices().getArray() : null;
      const triCountP = idxArr ? Math.floor(idxArr.length / 3) : Math.floor(n / 3);
      // Classify each triangle by the band of its centroid y, then build one
      // sub-primitive per band (forma merges all mat() bands into shared primitives,
      // so the partition has to happen per triangle).
      const groups = new Map();
      for (let t = 0; t < triCountP; t++) {
        const ia = idxArr ? idxArr[t * 3] : t * 3;
        const ib = idxArr ? idxArr[t * 3 + 1] : t * 3 + 1;
        const ic = idxArr ? idxArr[t * 3 + 2] : t * 3 + 2;
        const pa = p.getAttribute('POSITION').getElement(ia, []);
        const pb = p.getAttribute('POSITION').getElement(ib, []);
        const pc = p.getAttribute('POSITION').getElement(ic, []);
        const cy = (pa[1] + pb[1] + pc[1]) / 3;
        const matid = bandFor(bands, cy);
        if (!groups.has(matid)) groups.set(matid, []);
        groups.get(matid).push(ia, ib, ic);
      }
      for (const [matid, remapArr] of [...groups.entries()].sort((a, b) => a[0] - b[0])) {
        // Compact: keep only referenced vertices, remap indices.
        const remap = new Map();
        const used = [];
        const newIdx = new Uint32Array(remapArr.length);
        for (let k = 0; k < remapArr.length; k++) {
          const v = remapArr[k];
          if (!remap.has(v)) { remap.set(v, used.length); used.push(v); }
          newIdx[k] = remap.get(v);
        }
        const prim = doc.createPrimitive();
        const tag = `${src.nodeName}_${tris}`;
        for (const sem of ['POSITION', 'NORMAL', 'TEXCOORD_0', '_MATID']) {
          const a = sem === '_MATID' ? null : p.getAttribute(sem);
          if (sem === '_MATID') {
            const acc = doc.createAccessor(`${tag}_MATID`)
              .setType('SCALAR').setArray(new Float32Array(used.length).fill(matid)).setBuffer(buffer);
            prim.setAttribute('_MATID', acc);
            continue;
          }
          if (!a) continue;
          const srcArr = a.getArray();
          const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.getType()];
          const out = new srcArr.constructor(used.length * comps);
          for (let j = 0; j < used.length; j++) {
            for (let c = 0; c < comps; c++) out[j * comps + c] = srcArr[used[j] * comps + c];
          }
          const acc = doc.createAccessor(`${tag}_${sem}`).setType(a.getType()).setArray(out).setBuffer(buffer);
          prim.setAttribute(sem, acc);
        }
        prim.setIndices(doc.createAccessor(`${tag}_IDX`).setType('SCALAR').setArray(newIdx).setBuffer(buffer));
        prim.setMaterial(null); // the kit has ONE shared material; merge assigns it
        mesh.addPrimitive(prim);
        report.matid.primitives += 1;
        report.matid.distribution[matid] = (report.matid.distribution[matid] || 0) + 1;
      }
      tris += triCountP;
      const y = topY(p);
      for (let i = 0; i < 3; i++) {
        min[i] = Math.min(min[i], y.min[i]);
        max[i] = Math.max(max[i], y.max[i]);
      }
    }
    const node = doc.createNode(src.nodeName).setMesh(mesh).setTranslation(0, 0, 0);
    scene.addChild(node);
    report.nodes.push({ name: src.nodeName, tris, primitives: mesh.listPrimitives().length, min, max });
  }

  await doc.transform(dedup());
  report.materials = doc.getRoot().listMaterials().length;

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
  const sources = [{ file: src, nodeName: name }];
  if (lod1 && fs.existsSync(lod1)) sources.push({ file: lod1, nodeName: `${name}_lod1` });
  const r = await normalize({ sources, bands, out });
  console.log(JSON.stringify({ ok: true, verdict: 'PASS', out, ...r.report }));
}

module.exports = { normalize, parseBands, bandFor };

if (require.main === module) main().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
