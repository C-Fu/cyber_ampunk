// Deploy a landmark: forma export (LOD0 + optional LOD1) → normalizer → persisted
// assets-src/<dir>/<name>.opt.glb, then (optionally) merge + kit.json.
// Never imports forma; the forma driver in ./forma.js spawns the pinned CLI.
//
//   node tools/landmarks/build.js --name twr_kl_tower [--no-merge] [--mod mods/ampang]
// Exit codes: 0 ok, 1 a check failed, 2 harness error.
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const { NodeIO } = require('@gltf-transform/core');
const { KHRMeshQuantization, EXTMeshoptCompression } = require('@gltf-transform/extensions');
const { weld, dedup } = require('@gltf-transform/functions');
const { MeshoptEncoder, MeshoptDecoder } = require('meshoptimizer');

const { LANDMARKS, byName, extraByName } = require('./data.js');
const { exportStrict } = require('./forma.js');
const { normalize } = require('./normalize.js');
// The landmark triangle budget has ONE definition, shared with the admission gate, and so has
// the post-merge proof that the published kit.json carries what this build actually produced.
const { kitTrisStep } = require('../check-landmarks.js');

function arg(name, def) {
  const i = process.argv.indexOf(name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const BUILD = path.join('builds', 'landmarks');

async function optimize(srcGlb, outGlb) {
  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions([KHRMeshQuantization, EXTMeshoptCompression])
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(srcGlb);
  const ext = doc.createExtension(EXTMeshoptCompression);
  ext.setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.EXT_meshopt });
  // No document-level quantize(): the kit's contract is meshopt only (see merge-into-kit).
  await doc.transform(weld(), dedup());
  fs.mkdirSync(path.dirname(outGlb), { recursive: true });
  await io.write(outGlb, doc);
  return fs.statSync(outGlb).size;
}

async function main() {
  const name = arg('--name', null);
  if (!name) {
    console.error(`usage: node tools/landmarks/build.js --name <${LANDMARKS.map((l) => l.name).join('|')}>`);
    process.exit(2);
  }
  const l = byName(name) || extraByName(name);
  if (!l || !l.script) { console.error(`ERROR: "${name}" is not a forma-authored landmark in tools/landmarks/data.js`); process.exit(1); }

  fs.mkdirSync(BUILD, { recursive: true });
  const steps = [];

  const lod0 = exportStrict({ script: l.script, outGlb: path.join(BUILD, `${path.basename(l.script, '.forma')}.raw.glb`) });
  steps.push({ step: 'forma-lod0', ok: lod0.ok, code: lod0.exit, tris: lod0.observation?.tris ?? null });
  if (!lod0.ok) { console.log(JSON.stringify({ verdict: 'FAIL', name, steps }, null, 1)); process.exit(1); }

  const sources = [{ file: lod0.outGlb, nodeName: name }];
  if (l.lod1Script) {
    const lod1 = exportStrict({ script: l.lod1Script, outGlb: path.join(BUILD, `${path.basename(l.lod1Script, '.forma')}.raw.glb`) });
    steps.push({ step: 'forma-lod1', ok: lod1.ok, code: lod1.exit, tris: lod1.observation?.tris ?? null });
    if (!lod1.ok) { console.log(JSON.stringify({ verdict: 'FAIL', name, steps }, null, 1)); process.exit(1); }
    sources.push({ file: lod1.outGlb, nodeName: `${name}_lod1` });
  }

  const normalized = path.join(BUILD, `${name}.normalized.glb`);
  const n = await normalize({ sources, bands: l.palette, out: normalized, materialRows: l.materialRows || null });
  steps.push({ step: 'normalize', ok: true, nodes: n.report.nodes.map((x) => ({ name: x.name, tris: x.tris })), matid: n.report.matid });
  if (l.materialRows) {
    // A declared feature material with no faces in the forma source must be loud here, not
    // silently plastered in the kit (the deployed-kit gate, tools/check-batu-caves.js, is
    // the fail-closed authority; this step names the same gap at build time).
    const mr = n.report.matid.materialRows || { declared: l.materialRows, seen: {}, missing: Object.keys(l.materialRows) };
    steps.push({ step: 'material-rows', ok: mr.missing.length === 0, declared: mr.declared, seen: mr.seen, missing: mr.missing });
  }

  const optDir = l.source === name ? path.join('assets-src', 'landmarks') : path.join('assets-src', 'klcc');
  const opt = path.join(optDir, `${l.source}.opt.glb`);
  const bytes = await optimize(normalized, opt);
  steps.push({ step: 'optimize', ok: true, opt, bytes });

  const obsTris = n.report.nodes.map((x) => x.tris);
  const tableTris = l.lods.map((x) => x.tris);
  // The normalizer's own per-node count against the table's declaration. (merge-into-kit
  // repeats this on the kit it emits and refuses to publish on drift; this step names the
  // drift before a merge is even attempted.)
  const trisMatch = obsTris.every((t, i) => tableTris[i] === undefined || tableTris[i] === t);
  steps.push({ step: 'tris-vs-table', ok: trisMatch, observed: obsTris, table: tableTris });

  // The merge publishes into THIS mod's overlay. Read the kit.json it wrote there — never the
  // default `mods/ampang` one, which would prove the wrong kit when --mod points elsewhere.
  const modArg = arg('--mod', 'mods/ampang');
  const modKitJson = path.join(modArg, 'overlay', 'models', 'game', 'city', 'kit.json');
  if (!arg('--no-merge', null)) {
    const { execFileSync } = require('node:child_process');
    try {
      const out = execFileSync(process.execPath,
        ['tools/merge-into-kit.js', '--mod', modArg],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      steps.push({ step: 'merge', ok: true, out: out.trim().split('\n') });
    } catch (e) {
      steps.push({ step: 'merge', ok: false, out: String(e.stdout || '').trim(), err: String(e.stderr || '').trim().slice(-2000) });
    }
    // What actually shipped. kit.json's `lods[].tris` is written by the merge FROM the emitted
    // kit.glb (never from the table), so re-read the published file and prove it equals what
    // this build's own normalized nodes draw, and that lod0 is inside the landmark budget.
    if (steps[steps.length - 1].ok) {
      steps.push(kitTrisStep({ kitJson: JSON.parse(fs.readFileSync(modKitJson, 'utf8')), name, nodes: n.report.nodes }));
    }
  }

  const ok = steps.every((s) => s.ok);
  if (ok) {
    const kit = JSON.parse(fs.readFileSync(modKitJson, 'utf8'));
    const hits = kit.towers.filter((t) => t.name === name || t.name === l.source).length;
    if (hits !== 1) { steps.push({ step: 'kit.json-entry', ok: false, hits }); }
  }
  console.log(JSON.stringify({ verdict: steps.every((s) => s.ok) ? 'PASS' : 'FAIL', name, steps }, null, 1));
  process.exit(steps.every((s) => s.ok) ? 0 : 1);
}

main().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
