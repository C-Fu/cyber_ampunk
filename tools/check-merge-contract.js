// Merge contract gate (TOOL-03): a NORMALIZED forma GLB merges into a temp copy of the
// kit as a named entry — nodes, preserved `_MATID`, the single shared kit material,
// meshopt + KHR_mesh_quantization — deterministically — and an UNNORMALIZED
// `forma_mesh` source is refused (T-12-02: the game would silently drop it).
//
//   node tools/check-merge-contract.js
// Exit codes: 0 all assertions hold, 1 a failure, 2 harness error.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { NodeIO } = require('@gltf-transform/core');
const { KHRMeshQuantization, EXTMeshoptCompression } = require('@gltf-transform/extensions');
const { MeshoptDecoder } = require('meshoptimizer');

const { exportStrict } = require('../tools/landmarks/forma.js');
const { normalize } = require('../tools/landmarks/normalize.js');

const NAME = 'twr_merge_fixture';
const KIT_DIR = path.join('captures', 'live', 'models', 'game', 'city');

function makeIo() {
  return new NodeIO()
    .registerExtensions([KHRMeshQuantization, EXTMeshoptCompression])
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
}

function merge(mod, src, entries, extra) {
  const r = spawnSync(process.execPath, ['tools/merge-into-kit.js', '--mod', mod, '--src', src, '--entries', entries, ...(extra || [])], { encoding: 'utf8' });
  return { exit: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

function glbJson(file) {
  const b = fs.readFileSync(file);
  return JSON.parse(b.slice(20, 20 + b.readUInt32LE(12)).toString('utf8'));
}

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'merge-contract-'));
  const assertions = [];
  const hold = (name, holds, detail) => assertions.push({ name, holds: !!holds, detail });

  // Temp mod whose kit image is the captured kit (the merge only rewrites the overlay).
  const mod = path.join(tmp, 'mod');
  const kitOut = path.join(mod, 'overlay', 'models', 'game', 'city');
  fs.mkdirSync(kitOut, { recursive: true });
  fs.copyFileSync(path.join(KIT_DIR, 'kit.glb'), path.join(kitOut, 'kit.glb'));
  fs.copyFileSync(path.join(KIT_DIR, 'kit.json'), path.join(kitOut, 'kit.json'));

  // A two-LOD forma source (LOD1 strictly lighter), then normalize to kit node names.
  const s0 = path.join(tmp, 'fixture.forma');
  const s1 = path.join(tmp, 'fixture-lod1.forma');
  fs.writeFileSync(s0, [
    'low = box(20,20,60, z0=0) | mat("structure", color=(0.2,0.2,0.2))',
    'top = box(10,10,10, z0=60) | mat("neon", color=(0.1,0.5,0.9))',
    'part = low | add(top)', ''].join('\n'));
  fs.writeFileSync(s1, 'part = box(20,20,60, z0=0) | mat("structure", color=(0.2,0.2,0.2))\n');
  const r0 = exportStrict({ script: s0, outGlb: path.join(tmp, 'fixture.raw.glb') });
  const r1 = exportStrict({ script: s1, outGlb: path.join(tmp, 'fixture-lod1.raw.glb') });
  hold('forma fixture exports (lod0 + lod1)', r0.ok && r1.ok, { lod0: r0.exit, lod1: r1.exit });

  const normalized = path.join(tmp, `${NAME}.glb`);
  const n = await normalize({
    sources: [{ file: r0.outGlb, nodeName: NAME }, { file: r1.outGlb, nodeName: `${NAME}_lod1` }],
    bands: [[0, 60, 0], [60, 70, 46]],
    out: normalized,
  });
  hold('normalizer writes two LOD nodes', n.report.nodes.length === 2 && n.report.nodes[0].name === NAME && n.report.nodes[1].name === `${NAME}_lod1`,
    n.report.nodes.map((x) => x.name));

  const tris0 = n.report.nodes[0].tris;
  const tris1 = n.report.nodes[1].tris;
  const entriesFile = path.join(tmp, 'entries.json');
  const entry = {
    name: NAME, source: NAME, width: 20, depth: 20, height: 70,
    hull: [[-10, 0, -10, 10, 70, 10]],
    lods: [{ node: NAME, tris: tris0 }, { node: `${NAME}_lod1`, tris: tris1 }],
  };
  fs.writeFileSync(entriesFile, JSON.stringify([entry]));

  // 1. Merge it. `--names` opts the generic merge into an explicit name set (the same
  //    name→LOD expansion the default table set uses), so a fixture entry is accepted
  //    by name exactly like a table entry — never by a regex.
  const m1 = merge(mod, normalized, entriesFile, ['--names', NAME]);
  hold('merge exits 0', m1.exit === 0, { stderr: m1.stderr.slice(-300) });
  const glb = path.join(kitOut, 'kit.glb');
  const json = glbJson(glb);
  const nodes = json.nodes.filter((x) => x.name === NAME || x.name === `${NAME}_lod1`);
  hold('both entry nodes present in kit.glb', nodes.length === 2, nodes.map((x) => x.name));
  hold('each entry node has one primitive', nodes.every((x) => (json.meshes[x.mesh].primitives || []).length === 1),
    nodes.map((x) => (json.meshes[x.mesh].primitives || []).length));
  hold('every primitive carries _MATID and TEXCOORD_0',
    nodes.every((x) => json.meshes[x.mesh].primitives.every((p) => p.attributes._MATID !== undefined && p.attributes.TEXCOORD_0 !== undefined && p.indices !== undefined)),
    nodes.map((x) => Object.keys(json.meshes[x.mesh].primitives[0].attributes)));
  const matIds = new Set(nodes.flatMap((x) => json.meshes[x.mesh].primitives.map((p) => p.material)));
  hold('single shared kit material', matIds.size === 1 && json.materials[0] !== undefined,
    { materialIndexes: [...matIds], materialCount: json.materials.length });
  hold('extensionsUsed has meshopt + quantization',
    (json.extensionsUsed || []).includes('EXT_meshopt_compression') && (json.extensionsUsed || []).includes('KHR_mesh_quantization'),
    json.extensionsUsed);
  const kitJ = JSON.parse(fs.readFileSync(path.join(kitOut, 'kit.json'), 'utf8'));
  const kj = kitJ.towers.filter((t) => t.name === NAME);
  hold('kit.json has the entry with both LODs', kj.length === 1 && kj[0].lods.length === 2, kj);

  // The `_MATID` values survive decode (not just the accessor name).
  const ioRead = makeIo();
  await MeshoptDecoder.ready;
  const doc = await ioRead.read(glb);
  const byNode = new Map(doc.getRoot().listNodes().map((x) => [x.getName(), x]));
  const matidValues = new Set();
  let matidOk = true;
  for (const nm of [NAME, `${NAME}_lod1`]) {
    const prim = byNode.get(nm) && byNode.get(nm).getMesh().listPrimitives();
    if (!prim || prim.length !== 1) { matidOk = false; continue; }
    const a = prim[0].getAttribute('_MATID');
    if (!a) { matidOk = false; continue; }
    for (const v of a.getArray()) matidValues.add(Math.round(v));
  }
  hold('_MATID decodes with the normalizer\'s band values', matidOk && matidValues.has(0) && matidValues.has(46), [...matidValues]);

  // 2. Determinism: the same merge twice gives byte-identical kit.glb + kit.json.
  const glbOnce = fs.readFileSync(glb);
  const jsonOnce = fs.readFileSync(path.join(kitOut, 'kit.json'));
  const m2 = merge(mod, normalized, entriesFile, ['--names', NAME]);
  hold('second merge exits 0', m2.exit === 0, { stderr: m2.stderr.slice(-300) });
  hold('kit.glb byte-identical on second run', fs.readFileSync(glb).equals(glbOnce), null);
  hold('kit.json byte-identical on second run', fs.readFileSync(path.join(kitOut, 'kit.json')).equals(jsonOnce), null);

  // 3. Negative: an unnormalized source (node `forma_mesh`) is refused by name.
  const raw = path.join(tmp, 'raw-forma.glb');
  fs.copyFileSync(r0.outGlb, raw);
  const rawNodes = glbJson(raw).nodes.map((x) => x.name);
  const m3 = merge(mod, raw, entriesFile, ['--names', NAME]);
  hold('unnormalized forma_mesh merge exits 1', m3.exit === 1, { exit: m3.exit });
  hold('error names the offending node', /forma_mesh/.test(m3.stderr), m3.stderr.split('\n')[0]);
  hold('source really is an unnormalized forma export', rawNodes.includes('forma_mesh'), rawNodes);

  fs.rmSync(tmp, { recursive: true, force: true });
  const ok = assertions.every((a) => a.holds);
  console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', entry: NAME, assertions }));
  process.exit(ok ? 0 : 1);
}

main().catch((e) => {
  console.error('HARNESS ERROR:', e);
  process.exit(2);
});
