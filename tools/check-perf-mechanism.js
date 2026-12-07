// Perf mechanism proof (Phase 18, plan 18-05; GATE-05): proves the schema-2
// per-adapter ceiling MECHANISM without needing both GPUs present --
//   1. both recorded adapter entries load and validate (derivation recompute),
//   2. exact-key selection returns each adapter's OWN entry (never another's),
//      and an unknown key is refused naming both recorded keys,
//   3. every tamper variant is refused at load: raised calls limit, raised
//      interval limit, changed margins, deleted captured, and per entry the
//      stutter term deleted when present / added when absent,
//   4. the real ceiling file is byte-unchanged (SHA-256 before/after; mutants
//      are written to os.tmpdir only),
//   5. the present adapter's measured artifact is recorded, and the ABSENT
//      Intel adapter is recorded BLOCKED-ENV with the exact command to run on
//      an Intel machine -- never claimed PASS or FAIL.
//
// Usage: node tools/check-perf-mechanism.js --perf-artifact <verify perf artifact>
// Exit codes: 0 pass, 1 a marker failed, 2 harness error.
// Last stdout line: one JSON document.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const process = require('node:process');
const { loadPerfCeiling, selectPerfCeiling, validatePerfCeilingEntry } = require('../toolkit/lib/verify.js');

const ROOT = path.join(__dirname, '..');
const CEILING = path.join(ROOT, 'assets-src', 'perf', 'perf-ceiling.json');
const INTEL_KEY = 'intel|gen-9|';
const NVIDIA_KEY = 'nvidia|ampere|';
const INTEL_COMMAND = 'node toolkit/index.js verify builds/putrajaya_test --scenario perf --map-name putrajaya_test --ceiling assets-src/perf/perf-ceiling.json';

function argValue(flag) {
  const i = process.argv.indexOf(flag);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : null;
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

const PERF_ARTIFACT = argValue('--perf-artifact');

(() => {
  const failures = [];
  const markers = {};
  const tamper = {};
  const ceilingSha256Before = sha256File(CEILING);

  // 1. Both schema-2 entries load and each validates against its own key.
  const loaded = loadPerfCeiling(CEILING);
  const entries = loaded.entries || {};
  const keysPresent = [INTEL_KEY, NVIDIA_KEY];
  markers.bothEntriesLoaded = !loaded.error
    && keysPresent.every((k) => !!entries[k] && entries[k].gpu && entries[k].gpu.key === k && validatePerfCeilingEntry(entries[k], k) === null);
  if (!markers.bothEntriesLoaded) failures.push(`bothEntriesLoaded: ${loaded.error || `missing/invalid entries (have ${Object.keys(entries).join(', ') || 'none'})`}`);

  // 2. Exact-key selection: each key selects exactly its own entry object; an
  //    unknown key is refused and the error names EVERY recorded key.
  const selIntel = loaded.data ? selectPerfCeiling(loaded.data, INTEL_KEY) : {};
  const selNvidia = loaded.data ? selectPerfCeiling(loaded.data, NVIDIA_KEY) : {};
  const selMissing = loaded.data ? selectPerfCeiling(loaded.data, 'absent|gpu|x') : {};
  const missingErr = selMissing.error || '';
  markers.exactKeySelection = !!loaded.data
    && selIntel.entry === entries[INTEL_KEY]
    && selNvidia.entry === entries[NVIDIA_KEY]
    && selIntel.entry !== selNvidia.entry
    && !selMissing.entry
    && keysPresent.every((k) => missingErr.includes(k));
  if (!markers.exactKeySelection) failures.push(`exactKeySelection: intel=${!!selIntel.entry} nvidia=${!!selNvidia.entry} same=${selIntel.entry === selNvidia.entry} missingError=${JSON.stringify(missingErr.slice(0, 120))}`);

  // 3. Tamper refusal. Every mutant is a COPY written to os.tmpdir -- the
  //    recorded ceiling is read-only evidence (T-18-09).
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'perf-mechanism-'));
  const baseDoc = JSON.parse(fs.readFileSync(CEILING, 'utf8'));
  const eachEntry = (doc, fn) => {
    const es = doc.adapters && typeof doc.adapters === 'object' ? Object.values(doc.adapters) : [doc];
    es.forEach(fn);
  };
  const mutant = (name, mutate) => {
    const doc = JSON.parse(JSON.stringify(baseDoc));
    const out = mutate(doc) || doc;
    const file = path.join(tmp, `${name}.json`);
    fs.writeFileSync(file, JSON.stringify(out, null, 2));
    return file;
  };
  const refusedWithDerivation = (file) => {
    const r = loadPerfCeiling(file);
    const e = r.error || '';
    return /^insufficient:/.test(e) && /refusing a tampered ceiling|does not match its recorded derivation/.test(e);
  };
  const variants = {
    'ceiling.callsP95+1': refusedWithDerivation(mutant('calls-plus-1', (d) => eachEntry(d, (e) => { e.ceiling.callsP95 += 1; }))),
    'ceiling.intervalP95Ms*10': refusedWithDerivation(mutant('interval-x10', (d) => eachEntry(d, (e) => { e.ceiling.intervalP95Ms *= 10; }))),
    'margins.drawPct=20': refusedWithDerivation(mutant('margins-20', (d) => eachEntry(d, (e) => { e.margins.drawPct = 20; }))),
    'captured deleted': refusedWithDerivation(mutant('captured-deleted', (d) => eachEntry(d, (e) => { delete e.captured; e.ceiling.callsP95 = 9999; }))),
  };
  // Per-entry stutter variants: delete where defined, ADD where undefined. The
  // two recorded entries exercise BOTH branches today (nvidia carries a
  // stutter term, intel does not).
  for (const [key, entry] of Object.entries(entries)) {
    if (entry.ceiling && entry.ceiling.stuttersPerSecond !== undefined) {
      variants[`stutter deleted (${key})`] = refusedWithDerivation(mutant('stutter-deleted', (d) => { delete d.adapters[key].ceiling.stuttersPerSecond; }));
    } else {
      variants[`stutter added (${key})`] = refusedWithDerivation(mutant('stutter-added', (d) => { d.adapters[key].ceiling.stuttersPerSecond = 99; }));
    }
  }
  markers.tamperRefused = Object.values(variants).every((v) => v === true);
  if (!markers.tamperRefused) failures.push(`tamperRefused: ${JSON.stringify(variants)}`);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* best effort */ }

  // 4. The real ceiling file bytes did not change (hash equality).
  const ceilingSha256After = sha256File(CEILING);
  markers.ceilingFileUntouched = ceilingSha256Before === ceilingSha256After;
  if (!markers.ceilingFileUntouched) failures.push('ceilingFileUntouched: SHA-256 changed');

  // 5. The measured artifact of the PRESENT adapter + the Intel record.
  let presentAdapter = null;
  if (!PERF_ARTIFACT || !fs.existsSync(PERF_ARTIFACT)) {
    failures.push(`perf artifact missing: ${PERF_ARTIFACT || '(no --perf-artifact)'} -- produce it with: ${INTEL_COMMAND}`);
  } else {
    let art = null;
    try { art = JSON.parse(fs.readFileSync(PERF_ARTIFACT, 'utf8')); } catch (e) { failures.push(`perf artifact unreadable: ${e.message}`); }
    if (art) {
      presentAdapter = {
        key: art.perf && art.perf.gpu ? art.perf.gpu.key : null,
        verdict: art.verdict || null,
        callsP95: art.perf && art.perf.drawCalls ? art.perf.drawCalls.callsP95 : null,
        intervalP95Ms: art.perf && art.perf.frame ? art.perf.frame.intervalP95Ms : null,
        ceiling: art.comparison || null,
      };
    }
  }
  let blockedEnv = null;
  if (presentAdapter && presentAdapter.key === INTEL_KEY) {
    // The present adapter IS Intel: require a measured Intel run (its artifact
    // must have selected the Intel entry), never a BLOCKED-ENV record.
    markers.intelRecorded = !!presentAdapter.ceiling && presentAdapter.ceiling.adapterKey === INTEL_KEY;
    if (!markers.intelRecorded) failures.push('intelRecorded: the present adapter is Intel but the artifact was not measured against the Intel entry');
  } else {
    blockedEnv = {
      adapter: INTEL_KEY,
      status: 'BLOCKED-ENV',
      reason: 'no Intel adapter present on this machine (schema-2 exact-key selection)',
      command: INTEL_COMMAND,
    };
    markers.intelRecorded = true;
  }

  const ok = failures.length === 0 && Object.values(markers).every((v) => v === true);
  console.log(JSON.stringify({
    ok,
    verdict: ok ? 'PASS' : 'FAIL',
    markers,
    presentAdapter,
    blockedEnv,
    tamper: variants,
    ceiling: { path: path.relative(ROOT, CEILING), sha256Before: ceilingSha256Before, sha256After: ceilingSha256After, unchanged: markers.ceilingFileUntouched },
    failures,
  }));
  process.exitCode = ok ? 0 : 1;
})();
