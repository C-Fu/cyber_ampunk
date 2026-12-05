// Perf gate negative self-checks (Phase 13, 13-01 Task 3; per-adapter schema 2
// cases added in the 13-06 follow-up): prove the perf gate can FAIL. One fresh
// ceiling-less Ampang measurement, then mutant ceilings in os.tmpdir() (never
// assets-src/) and pure-function adapter cases; every case must behave as
// specified or the gate cannot be trusted.
//   node tools/check-perf-gate.js
// Exit 0 iff every case behaved. Last stdout line: {ok, verdict, cases}.
// Browser cases: draw/frame ceiling exceeded, gpu-mismatch (no entry for the
// run adapter, schema 2), tampered entry refused, ceiling-missing,
// window-too-short. Pure-function case: per-adapter selection (two entries,
// run key selects its own; legacy schema-1 accepted).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const process = require('node:process');
const { verify, isSoftwareAdapter, gpuNotSoftwareMarker, selectPerfCeiling, loadPerfCeiling } = require('../toolkit/lib/verify.js');

const CEILING = path.join('assets-src', 'perf', 'perf-ceiling.json');
const ART = path.join('builds', 'verify-artifacts', 'perf');

function round2(v) { return Math.round(v * 100) / 100; }
function failedMarkersOf(r) {
  return Object.entries((r && r.markers) || {}).filter(([, v]) => v !== true).map(([k]) => k);
}
function exitCodeOf(r) { return r && r.ok ? 0 : 1; }

async function runCase(name, opts, expect) {
  const t0 = Date.now();
  const r = await verify('builds/ampang', { mapName: 'ampang', ...opts });
  const durationMs = Date.now() - t0;
  const failedMarkers = failedMarkersOf(r);
  const errors = r.errors || [];
  const pass = expect(r, failedMarkers, errors, durationMs);
  return { name, pass, exitCode: exitCodeOf(r), failedMarkers, errors, durationMs };
}

(async () => {
  if (!fs.existsSync('builds/ampang') || !fs.existsSync('builds/metro')) {
    console.error('missing build — deploy first:\n  node toolkit/index.js deploy mods/ampang builds/ampang --map ampang\n  node toolkit/index.js deploy --pristine --from captures/live builds/metro');
    process.exit(2);
  }
  if (!fs.existsSync(CEILING)) {
    console.error(`HARNESS ERROR: recorded ceiling missing: ${CEILING} (node tools/check-perf-budget.js --record-baseline)`);
    process.exit(2);
  }
  const base = JSON.parse(fs.readFileSync(CEILING, 'utf8'));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'perf-gate-'));
  const cases = [];
  try {
    console.error('[perf-gate] fresh ceiling-less Ampang measurement (40s)…');
    const measuredRun = await verify('builds/ampang', { scenario: 'perf', mapName: 'ampang', secondsMs: 40000, outPath: path.join(ART, 'perf-gate-measured.json') });
    if (measuredRun.verdict !== 'PASS') {
      console.log(JSON.stringify({ ok: false, verdict: 'FAIL', cases, errors: [`insufficient: fresh Ampang measurement FAILed (${(measuredRun.errors || []).join(' | ')}) — mutant cases would prove nothing`] }));
      process.exitCode = 1;
      const guard = setTimeout(() => process.exit(1), 2000); guard.unref();
      return;
    }
    const measured = { callsP95: measuredRun.perf.drawCalls.callsP95, intervalP95Ms: measuredRun.perf.frame.intervalP95Ms };
    console.error(`[perf-gate] measured callsP95=${measured.callsP95} intervalP95Ms=${measured.intervalP95Ms}`);

    const mutant = (name, mutate) => {
      const doc = JSON.parse(JSON.stringify(base));
      const out = mutate(doc) || doc;
      const file = path.join(tmp, `${name}.json`);
      fs.writeFileSync(file, JSON.stringify(out, null, 2));
      return file;
    };
    // Apply a mutation to every adapter entry, schema 1 (top level) or 2.
    const eachEntry = (d, fn) => {
      const es = d.adapters && typeof d.adapters === 'object' ? Object.values(d.adapters) : [d];
      es.forEach(fn);
    };

    // The mutant's captured is lowered with its limit so the tamper guard
    // (limit >= captured) passes and the COMPARISON itself must fail — a
    // guard rejection would prove the loader, not the ceiling term. Applied
    // to every entry: whichever adapter the run presents is the one compared.
    cases.push(await runCase('draw-ceiling-exceeded', {
      scenario: 'perf', secondsMs: 40000,
      ceiling: mutant('draw-ceiling-exceeded', (d) => eachEntry(d, (e) => { e.ceiling.callsP95 = Math.round(measured.callsP95 * 0.5); e.captured.callsP95 = e.ceiling.callsP95; })),
    }, (r, failed) => r.verdict === 'FAIL' && failed.includes('drawCallsWithinCeiling')));

    cases.push(await runCase('frame-ceiling-exceeded', {
      scenario: 'perf', secondsMs: 40000,
      ceiling: mutant('frame-ceiling-exceeded', (d) => eachEntry(d, (e) => { e.ceiling.intervalP95Ms = round2(measured.intervalP95Ms * 0.5); e.captured.intervalP95Ms = e.ceiling.intervalP95Ms; })),
    }, (r, failed) => r.verdict === 'FAIL' && failed.includes('frameP95WithinCeiling')));

    // Schema-2 doc with a single FOREIGN adapter: the run's adapter has no
    // entry -> insufficient: naming the recorded keys, fast (no drive).
    cases.push(await runCase('gpu-mismatch', {
      scenario: 'perf', secondsMs: 40000,
      ceiling: mutant('gpu-mismatch', (d) => {
        const first = d.adapters ? Object.values(d.adapters)[0] : d;
        const e = JSON.parse(JSON.stringify(first));
        e.gpu = { ...e.gpu, key: 'other|gpu|0' };
        return { schema: 2, adapters: { 'other|gpu|0': e } };
      }),
    }, (r, failed, errors, durationMs) => r.verdict === 'FAIL' && failed.includes('sameGpu') && errors.some((e) => /^insufficient: gpu mismatch/.test(e) && e.includes('other|gpu|0')) && durationMs < 60000));

    // Tampered entry (ceiling below captured) must be refused at load.
    cases.push(await runCase('tampered-entry', {
      scenario: 'perf', secondsMs: 40000,
      ceiling: mutant('tampered-entry', (d) => eachEntry(d, (e) => { e.ceiling.callsP95 = e.captured.callsP95 - 1; })),
    }, (r, failed, errors) => r.verdict === 'FAIL' && errors.some((e) => /^insufficient:.*(tampered|below captured)/.test(e))));

    cases.push(await runCase('ceiling-missing', {
      scenario: 'perf', secondsMs: 40000,
      ceiling: path.join('builds', 'verify-artifacts', 'perf', 'does-not-exist.json'),
    }, (r, failed, errors) => r.verdict === 'FAIL' && errors.some((e) => /^insufficient: ceiling not found/.test(e))));

    cases.push(await runCase('window-too-short', {
      scenario: 'perf', secondsMs: 10000, ceiling: CEILING,
    }, (r, failed, errors) => r.verdict === 'FAIL' && errors.some((e) => /^insufficient:.*30s/.test(e) || /30\s*s minimum/.test(e))));

    // Pure-function software-adapter case (no browser): the classifier and the
    // marker helper must agree that swiftshader is software, blocked without
    // allowSoftware and admitted with it.
    const swInfo = { vendor: 'google', architecture: 'swiftshader', device: 'swiftshader', description: '' };
    const swPass = isSoftwareAdapter(swInfo) === true
      && gpuNotSoftwareMarker(swInfo, false) === false
      && gpuNotSoftwareMarker(swInfo, true) === true;
    cases.push({ name: 'software-adapter', pass: swPass, exitCode: swPass ? 0 : 1, failedMarkers: swPass ? [] : ['gpuNotSoftware'], errors: swPass ? [] : ['isSoftwareAdapter/gpuNotSoftwareMarker disagreed on a swiftshader adapter'] });

    // Pure-function per-adapter selection (no browser): two entries with
    // different limits — a run selects ONLY its own adapter's entry, an
    // unknown adapter is refused naming the recorded keys, and a legacy
    // schema-1 file still loads/selects as its sole entry.
    const runKey = measuredRun.perf.gpu.key;
    const mkEntry = (key, lim) => ({ gpu: { key, identified: true }, captured: { callsP95: 5, intervalP95Ms: 5 }, ceiling: { callsP95: lim, intervalP95Ms: lim } });
    const doc2 = { schema: 2, adapters: { [runKey]: mkEntry(runKey, 10), 'other|gpu|0': mkEntry('other|gpu|0', 99) } };
    const sRun = selectPerfCeiling(doc2, runKey);
    const sOther = selectPerfCeiling(doc2, 'other|gpu|0');
    const sMissing = selectPerfCeiling(doc2, 'missing|gpu|');
    const legacy = { gpu: { key: 'legacy|gpu|', identified: true }, captured: { callsP95: 5, intervalP95Ms: 5 }, ceiling: { callsP95: 7, intervalP95Ms: 7 } };
    const sLegacy = selectPerfCeiling(legacy, 'legacy|gpu|');
    const legacyFile = path.join(tmp, 'legacy-schema1.json');
    fs.writeFileSync(legacyFile, JSON.stringify(legacy, null, 2));
    const loadedLegacy = loadPerfCeiling(legacyFile);
    const selPass = sRun.entry && sRun.entry.ceiling.callsP95 === 10
      && sOther.entry && sOther.entry.ceiling.callsP95 === 99
      && !sMissing.entry && /missing\|gpu\|/.test(sMissing.error || '') && (sMissing.error || '').includes(runKey) && (sMissing.error || '').includes('other|gpu|0')
      && sLegacy.entry && sLegacy.entry.ceiling.callsP95 === 7
      && loadedLegacy.entries && loadedLegacy.entries['legacy|gpu|'];
    cases.push({ name: 'per-adapter-selection (pure)', level: 'pure-function', pass: !!selPass, exitCode: selPass ? 0 : 1, failedMarkers: selPass ? [] : ['adapterSelection'], errors: selPass ? [] : [`run=${JSON.stringify(sRun.entry && sRun.entry.ceiling)} other=${JSON.stringify(sOther.entry && sOther.entry.ceiling)} missingErr=${sMissing.error} legacy=${JSON.stringify(sLegacy.entry && sLegacy.entry.ceiling)} loadedLegacy=${JSON.stringify(Object.keys(loadedLegacy.entries || {}))}`] });
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
  const ok = cases.every((c) => c.pass);
  console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', cases }));
  process.exitCode = ok ? 0 : 1;
  const guard = setTimeout(() => process.exit(process.exitCode), 2000);
  guard.unref();
})().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
