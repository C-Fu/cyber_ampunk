// Phase 18 reproducibility row (GATE-04), fully offline:
//   redecodeHashEqual - `bake-extract --redecode mods/putrajaya_test/extract`
//                       reproduces manifest.featuresSha256 from the pin's
//                       stored raw bytes (--redecode never fetches; no live
//                       re-bake, which Geofabrik drift makes non-reproducible)
//   mapHashEqual / landuseHashEqual / minimapHashEqual - a fresh
//                       `generate-world --from-pin` re-run into a tmp tree
//                       reproduces each output hash equal to BOTH the committed
//                       overlay file AND generation-record.outputsSha256 (never
//                       a file compared only to its own sidecar)
//   countsEqual / graphEqual / spawnEqual - the re-run sidecar fields equal the
//                       committed sidecar (path, splice and still-source fields
//                       excluded, as check-putrajaya-world documents)
// Usage: node tools/check-reproducibility.js [--self-check]
//   --self-check feeds mutated in-memory sidecar/hash inputs through the same
//   comparators: each mutation must fail with a named reason while the clean
//   control passes.
// Exit codes: 0 pass, 1 a marker failed, 2 harness error.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');

const REPO = path.join(__dirname, '..');
const ACTIVE_JSON_REL = 'mods/putrajaya_test/extract/active.json';
const OVERLAY_MAP_DIR = path.join(REPO, 'mods', 'putrajaya_test', 'overlay', 'maps', 'putrajaya_test');
const SIDECAR = path.join(REPO, 'mods', 'putrajaya_test', 'overlay', 'generation-record.json');
const OUTPUT_FILES = [
  { file: 'map.json', marker: 'mapHashEqual' },
  { file: 'landuse.png', marker: 'landuseHashEqual' },
  { file: 'minimap.png', marker: 'minimapHashEqual' },
];
const SELF_CHECK = process.argv.includes('--self-check');

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

// -------------------------------------------------------------- comparators --
function hashErrors(marker, rerunSha, committedSha, sidecarSha) {
  const errs = [];
  if (rerunSha !== committedSha) errs.push(`${marker}: re-run ${String(rerunSha).slice(0, 16)} != committed file ${String(committedSha).slice(0, 16)}`);
  if (rerunSha !== sidecarSha) errs.push(`${marker}: re-run ${String(rerunSha).slice(0, 16)} != generation-record ${String(sidecarSha).slice(0, 16)}`);
  return errs;
}

function fieldErrors(marker, rerun, committed) {
  const a = JSON.stringify(rerun);
  const b = JSON.stringify(committed);
  return a === b ? [] : [`${marker}: re-run ${a} != committed ${b}`];
}

function spawnErrors(rerun, committed) {
  const errs = [];
  if (!rerun || !committed || !Array.isArray(rerun.position) || !Array.isArray(committed.position)) {
    return ['spawnEqual: spawn record missing in the re-run or committed sidecar'];
  }
  const d = Math.hypot(Number(rerun.position[0]) - Number(committed.position[0]), Number(rerun.position[1]) - Number(committed.position[1]));
  if (!(d <= 0.01)) errs.push(`spawnEqual: re-run position ${JSON.stringify(rerun.position)} is ${d.toFixed(3)} m from committed ${JSON.stringify(committed.position)} (tol 0.01)`);
  for (const k of ['osm_id', 'yaw', 'road']) {
    if (rerun[k] !== committed[k]) errs.push(`spawnEqual: re-run ${k} ${JSON.stringify(rerun[k])} != committed ${JSON.stringify(committed[k])}`);
  }
  return errs;
}

// -------------------------------------------------------------------- main --
(async () => {
  const active = JSON.parse(fs.readFileSync(path.join(REPO, ACTIVE_JSON_REL), 'utf8'));
  if (!active || typeof active.pin !== 'string' || !active.pin) throw new Error('active pin pointer has no pin name');
  const pinDir = path.join(path.dirname(path.join(REPO, ACTIVE_JSON_REL)), active.pin);
  const manifest = JSON.parse(fs.readFileSync(path.join(pinDir, 'manifest.json'), 'utf8'));
  const sidecar = JSON.parse(fs.readFileSync(SIDECAR, 'utf8'));

  if (SELF_CHECK) {
    const out = { mode: 'self-check', caught: {}, controls: {} };
    {
      const clean = hashErrors('mapHashEqual', 'aa', 'aa', 'aa');
      out.controls.hashEqual = clean.length === 0;
      out.caught.hashEqual = hashErrors('mapHashEqual', 'ab', 'aa', 'aa').some((m) => /^mapHashEqual: re-run/.test(m));
    }
    {
      const clean = fieldErrors('countsEqual', sidecar.counts, sidecar.counts);
      out.controls.countsEqual = clean.length === 0;
      out.caught.countsEqual = fieldErrors('countsEqual', { ...sidecar.counts, bridgeEdges: sidecar.counts.bridgeEdges + 1 }, sidecar.counts).some((m) => /^countsEqual:/.test(m));
    }
    {
      const clean = fieldErrors('graphEqual', sidecar.graph, sidecar.graph);
      out.controls.graphEqual = clean.length === 0;
      out.caught.graphEqual = fieldErrors('graphEqual', { ...sidecar.graph, edges: sidecar.graph.edges + 1 }, sidecar.graph).some((m) => /^graphEqual:/.test(m));
    }
    {
      const clean = spawnErrors(sidecar.spawn, sidecar.spawn);
      out.controls.spawnEqual = clean.length === 0;
      const mut = { ...sidecar.spawn, position: [sidecar.spawn.position[0] + 1, sidecar.spawn.position[1]] };
      out.caught.spawnEqual = spawnErrors(mut, sidecar.spawn).some((m) => /^spawnEqual: re-run position/.test(m));
    }
    out.ok = Object.values(out.caught).every(Boolean) && Object.values(out.controls).every(Boolean);
    out.verdict = out.ok ? 'PASS' : 'FAIL';
    console.log(JSON.stringify(out));
    process.exitCode = out.ok ? 0 : 1;
    return;
  }

  const failures = [];
  const markers = {};
  const observed = { featuresSha256: null, outputs: {} };

  // redecodeLeg: offline re-bake from the pin's stored raw bytes.
  {
    const r = cp.spawnSync(process.execPath, ['toolkit/index.js', 'bake-extract', '--redecode', 'mods/putrajaya_test/extract'], { cwd: REPO, encoding: 'utf8' });
    const lastLine = String(r.stdout || '').trim().split(/\r?\n/).pop() || '';
    let parsed = null;
    try { parsed = JSON.parse(lastLine); } catch { /* reported below */ }
    observed.featuresSha256 = parsed ? parsed.featuresSha256 : null;
    markers.redecodeHashEqual = r.status === 0 && !!parsed && parsed.ok === true && parsed.featuresSha256 === manifest.featuresSha256;
    if (!markers.redecodeHashEqual) {
      failures.push(`redecodeHashEqual: exit ${r.status}, featuresSha256 ${JSON.stringify(observed.featuresSha256)} != manifest ${manifest.featuresSha256} (stdout tail: ${String(r.stdout || '').trim().slice(-200)})`);
    }
  }

  // generateLeg: a fresh re-run must reproduce all three hashes and the sidecar
  // fields that describe the world (path/splice/still-source excluded).
  {
    const tmpRoot = fs.mkdtempSync(path.join(REPO, 'builds', '18-02-repro-'));
    try {
      const outDir = path.join(tmpRoot, 'maps', 'putrajaya_test');
      const g = cp.spawnSync(process.execPath, ['toolkit/index.js', 'generate-world', '--from-pin', '--out', outDir], { cwd: REPO, encoding: 'utf8' });
      if (g.status !== 0) {
        failures.push(`generateLeg: generate-world exited ${g.status} (stderr tail: ${String(g.stderr || g.stdout || '').trim().slice(-300)})`);
      } else {
        const rerunSidecar = JSON.parse(fs.readFileSync(path.join(tmpRoot, 'generation-record.json'), 'utf8'));
        for (const { file, marker } of OUTPUT_FILES) {
          const rerunSha = sha256File(path.join(outDir, file));
          observed.outputs[file] = rerunSha;
          const errs = hashErrors(marker, rerunSha, sha256File(path.join(OVERLAY_MAP_DIR, file)), sidecar.outputsSha256[file]);
          markers[marker] = errs.length === 0;
          failures.push(...errs);
        }
        for (const [marker, rerun, committed] of [
          ['countsEqual', rerunSidecar.counts, sidecar.counts],
          ['graphEqual', rerunSidecar.graph, sidecar.graph],
        ]) {
          const errs = fieldErrors(marker, rerun, committed);
          markers[marker] = errs.length === 0;
          failures.push(...errs);
        }
        const sErrs = spawnErrors(rerunSidecar.spawn, sidecar.spawn);
        markers.spawnEqual = sErrs.length === 0;
        failures.push(...sErrs);
      }
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  }

  const ok = failures.length === 0;
  console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', markers, observed, failures }));
  process.exitCode = ok ? 0 : 1;
})().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
