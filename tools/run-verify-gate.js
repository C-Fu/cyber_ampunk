// Three-world verification gate (Phase 11 VER-05, Phase 13 perf row, Phase 18
// putrajaya group). Runs the full matrix in-process and prints one JSON document
// with a row per contract: ampang/metro through the static shell, putrajaya_test
// identity rows, and the serve contract. Exits 0 only when every gating row
// PASSes (a BLOCKED-ENV row is recorded, never counted as PASS or as a FAIL).
// The gate verdict is PASS, PASS-WITH-BLOCKED-PERF (machine-bound perf rows
// recorded as BLOCKED-ENV with same-session control evidence) or FAIL.
//
// Every row has a stable id (`<build>/<label>` or `check/<name>`) which is the
// --only match string and the audit contract:
//
//   node tools/run-verify-gate.js                 the gate (exit 0/1/2)
//   node tools/run-verify-gate.js --only walk     diagnostics subset → verdict
//                                                 "PARTIAL"; exits 1 when a
//                                                 gating row in the subset fails
//   node tools/run-verify-gate.js --skip-perf     diagnostics only → "PARTIAL"
//   node tools/run-verify-gate.js --list-rows     print the row-id contract
//   node tools/run-verify-gate.js --out gate.json also write the JSON document
//   node tools/run-verify-gate.js --e2e           also run the opt-in
//                                                network-dependent end-to-end
//                                                row (creation/e2e)
//   node tools/run-verify-gate.js --self-check    prove the gating rule (no browser)
//
// A missing build is exit 2 with the deploy command that rebuilds it: a gate
// that silently runs fewer rows than it promises is worse than no gate (T-11-01).
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const { spawn } = require('node:child_process');
const { verify, killTree } = require('../toolkit/lib/verify.js');

// Children run from the repo root regardless of the caller's cwd.
const ROOT = path.join(__dirname, '..');

const BUILDS = {
  ampang: { dir: path.join('builds', 'ampang'), deploy: 'node toolkit/index.js deploy mods/ampang builds/ampang --map ampang' },
  metro: { dir: path.join('builds', 'metro'), deploy: 'node toolkit/index.js deploy --pristine --from captures/live builds/metro' },
  putrajaya_test: { dir: path.join('builds', 'putrajaya_test'), deploy: 'node toolkit/index.js deploy mods/ampang builds/putrajaya_test --map putrajaya_test' },
};

// Order matters only for readability: the gate proves the contract in the order
// a player meets it (title → pick → direct links → movement), then the server,
// then the putrajaya identity group. The legacy eleven rows keep their exact
// ids and order (GATE-07: the pre-existing rows stay green and unchanged).
const ROWS = [
  { build: 'ampang', label: 'title', opts: { scenario: 'title' } },
  { build: 'ampang', label: 'select', opts: { scenario: 'select', mapName: 'ampang' } },
  { build: 'ampang', label: 'direct-url', opts: { scenario: 'select', directUrl: true } },
  { build: 'ampang', label: 'walk', opts: { scenario: 'walk', mapName: 'ampang' } },
  { build: 'ampang', label: 'drive', opts: { scenario: 'drive', mapName: 'ampang' } },
  { build: 'ampang', label: 'perf', opts: { scenario: 'perf', mapName: 'ampang', ceiling: 'assets-src/perf/perf-ceiling.json', secondsMs: 40000, outPath: 'builds/verify-artifacts/perf/perf-gate.json' } },
  { build: 'metro', label: 'boot', opts: { scenario: 'boot', mapName: 'metro' } },
  { build: 'metro', label: 'walk', opts: { scenario: 'walk', mapName: 'metro' } },
  { build: 'metro', label: 'drive', opts: { scenario: 'drive', mapName: 'metro' } },
  { build: 'metro', label: 'direct-url', opts: { scenario: 'select', directUrl: true } },
  { build: 'serve-contract', label: 'serve-contract', serve: true },
  // putrajaya identity group: the same rows Phase 16 proved as one-off
  // commands, now contract rows. requireScreenshots asserts the artifacts
  // exist AND are real PNGs, not merely that the scenario produced a path.
  { build: 'putrajaya_test', label: 'title', opts: { scenario: 'title' }, requireScreenshots: true },
  { build: 'putrajaya_test', label: 'select', opts: { scenario: 'select', mapName: 'putrajaya_test' }, requireScreenshots: true },
  { build: 'putrajaya_test', label: 'direct-url', opts: { scenario: 'select', directUrl: true, worlds: ['putrajaya_test'] }, requireScreenshots: true },
  { build: 'putrajaya_test', label: 'boot', opts: { scenario: 'boot', mapName: 'putrajaya_test' }, requireScreenshots: true },
  { build: 'putrajaya_test', label: 'walk', opts: { scenario: 'walk', mapName: 'putrajaya_test' }, requireScreenshots: true },
  { build: 'putrajaya_test', label: 'drive', opts: { scenario: 'drive', mapName: 'putrajaya_test' }, requireScreenshots: true },
  // Phase 18 drive proofs (GATE-01): the same scripted drives Phase 18-03
  // proved as one-off commands, now contract rows with checked screenshots.
  { build: 'putrajaya_test', label: 'bridge-drive', opts: { scenario: 'drive-route', mapName: 'putrajaya_test', target: 'bridge' }, requireScreenshots: true },
  { build: 'putrajaya_test', label: 'roundabout-drive', opts: { scenario: 'drive-route', mapName: 'putrajaya_test', target: 'roundabout' }, requireScreenshots: true },
  // drive-stop re-proved as a gate row. outPath/outDir isolate its evidence
  // under builds/18-gate: the Phase 17 artifacts in builds/17-drive-stop are
  // evidence of record and must stay byte-identical (T-18-08).
  { build: 'putrajaya_test', label: 'drive-stop', opts: { scenario: 'drive-stop', mapName: 'putrajaya_test', outPath: 'builds/18-gate/drive-stop.json', outDir: 'builds/18-gate' }, requireScreenshots: true },
  // Phase 18 perf rows (GATE-05): the present-adapter measurement and the
  // same-session PRISTINE metro control. The control never gates; its only
  // role is classification -- a perf numeric FAIL is machine state only when
  // the control also fails its own recorded ceiling in the same session.
  { build: 'putrajaya_test', label: 'perf', opts: { scenario: 'perf', mapName: 'putrajaya_test', ceiling: 'assets-src/perf/perf-ceiling.json', secondsMs: 40000, outPath: 'builds/18-gate/perf-putrajaya.json' } },
  { build: 'metro', label: 'perf-control', opts: { scenario: 'perf', mapName: 'metro', ceiling: 'assets-src/perf/perf-ceiling.json', secondsMs: 40000, outPath: 'builds/18-gate/perf-control.json' }, control: true },
  // Offline check chain (kind 'check'): each row spawns a house check script as
  // an argv array and parses its LAST stdout line as JSON. A printed PASS with no
  // parseable verdict is not a pass, and exit code alone is never the verdict.
  { id: 'check/putrajaya-world', kind: 'check', cmd: ['tools/check-putrajaya-world.js'], expectJson: (j) => j.ok === true, timeoutMs: 300000 },
  { id: 'check/viewer', kind: 'check', cmd: ['tools/check-viewer.js'], expectJson: (j) => j.ok === true, timeoutMs: 300000 },
  // Real-browser blocked-network smoke (Phase 18, GATE-03 viewer half): the
  // viewer renders over loopback with zero off-origin requests, and the
  // interceptor is proven live by an external control that must be caught.
  { id: 'check/viewer-smoke', kind: 'check', cmd: ['tools/check-viewer-smoke.js'], expectJson: (j) => j.ok === true, timeoutMs: 300000 },
  { id: 'check/bake-final-pin', kind: 'check', cmd: ['tools/check-bake-extract.js', '--final-pin'], expectJson: (j) => j.ok === true, timeoutMs: 300000 },
  { id: 'check/spawn-road', kind: 'check', cmd: ['tools/check-spawn-road.js'], expectJson: (j) => j.ok === true, timeoutMs: 120000 },
  // The drive-route marker helpers carry their own controls AND named mutants,
  // so this row asserts the self-check verdict, not merely that it runs.
  { id: 'check/drive-route-helpers', kind: 'check', cmd: ['tools/check-drive-route.js', '--self-check'], expectJson: (j) => j.ok === true, timeoutMs: 120000 },
  // Phase 18 negative-fixture rows (GATE-02): each asserts the EXPECTED-FAIL
  // verdict of its mutation, never merely that the script runs. The map-name
  // predicate is the real one; the putrajaya body under the metro tree must be
  // rejected, and the mirror row requires BOTH axes to be detected.
  { id: 'check/putrajaya-world-selfcheck', kind: 'check', cmd: ['tools/check-putrajaya-world.js', '--self-check'], expectJson: (j) => j.ok === true && j.caught.wrongTreeBinding === true && j.caught.emptyBuildings === true, timeoutMs: 300000 },
  { id: 'check/geo-mirror', kind: 'check', cmd: ['tools/check-geo-module.js', '--self-check'], expectJson: (j) => j.ok === true && j.detected.includes('mirrored-x') && j.detected.includes('mirrored-z'), timeoutMs: 120000 },
  { id: 'check/wrong-tree-binding', kind: 'check', cmd: ['tools/check-wrong-tree-binding.js'], expectJson: (j) => j.ok === true && j.markers.wrongTreeRejected === true && j.markers.rightTreeAccepted === true && j.markers.predicateNotVacuous === true, timeoutMs: 120000 },
  // Parity (GATE-06): extract ≡ viewer ≡ game map over the single active pin.
  { id: 'check/parity', kind: 'check', cmd: ['tools/check-parity.js'], expectJson: (j) => j.ok === true, timeoutMs: 300000 },
  // Reproducibility + capture (GATE-04). check-capture REQUIRES --json: without
  // it the last stdout line is `RESULT: unmutated`, not the machine verdict.
  { id: 'check/reproducibility', kind: 'check', cmd: ['tools/check-reproducibility.js'], expectJson: (j) => j.ok === true, timeoutMs: 300000 },
  { id: 'check/capture', kind: 'check', cmd: ['tools/check-capture.js', '--json'], expectJson: (j) => j.ok === true && j.checked === 333 && j.matched === 333, timeoutMs: 300000 },
  // Perf mechanism (GATE-05): both schema-2 entries, exact-key selection,
  // tamper refusals, byte-unchanged ceiling and the Intel BLOCKED-ENV record,
  // all read from the perf artifact the putrajaya_test/perf row just wrote.
  { id: 'check/perf-mechanism', kind: 'check', cmd: ['tools/check-perf-mechanism.js', '--perf-artifact', 'builds/18-gate/perf-putrajaya.json'], expectJson: (j) => j.ok === true && j.markers.bothEntriesLoaded === true && j.markers.intelRecorded === true, timeoutMs: 120000 },
  // Phase 22 creation checks (PROOF-01/02). The self-check rows assert the
  // EXPECTED-FAIL verdict of a named mutation (never merely that the script
  // runs), matching the existing putrajaya-world-selfcheck/geo-mirror pattern:
  // each predicate names a marker the check's own mutation suite proves it can
  // produce.
  { id: 'check/create-ui', kind: 'check', cmd: ['tools/check-create-ui.js'], expectJson: (j) => j.ok === true, timeoutMs: 300000 },
  { id: 'check/create-ui-selfcheck', kind: 'check', cmd: ['tools/check-create-ui.js', '--self-check'], expectJson: (j) => j.ok === true && j.checks['network-allowlist-self-check'] === true && j.checks['bbox-math-self-check'] === true, timeoutMs: 300000 },
  { id: 'check/jobs', kind: 'check', cmd: ['tools/check-jobs.js'], expectJson: (j) => j.ok === true, timeoutMs: 600000 },
  { id: 'check/jobs-selfcheck', kind: 'check', cmd: ['tools/check-jobs.js', '--self-check'], expectJson: (j) => j.ok === true && j.cases.some((c) => c.case === 'validator-accepts-traversal' && c.pass === true) && j.cases.some((c) => c.case === 'guard-ignores-origin' && c.pass === true), timeoutMs: 600000 },
  { id: 'check/handoff', kind: 'check', cmd: ['tools/check-handoff.js'], expectJson: (j) => j.ok === true, timeoutMs: 600000 },
  { id: 'check/handoff-selfcheck', kind: 'check', cmd: ['tools/check-handoff.js', '--self-check'], expectJson: (j) => j.ok === true && j.cases.some((c) => c.case === 'wires-empty' && c.pass === true) && j.cases.some((c) => c.case === 'deployIdentity/stale-hash' && c.pass === true), timeoutMs: 300000 },
  // Phase 23 (23-03): the evidence-capture retry policy's negative fixture. The
  // two cases below are the crux -- an always-blank frame and a never-created
  // audio node must still FAIL after the retry loop exhausts, so hardening the
  // load-sensitive rows can never manufacture a pass.
  { id: 'check/verify-hardening', kind: 'check', cmd: ['tools/check-verify-hardening.js', '--self-check'], expectJson: (j) => j.ok === true && j.cases['retry-always-blank-exhausts'].pass === true && j.cases['audio-node-never-created'].pass === true, timeoutMs: 120000 },
  // Phase 22 (PROOF-03): the one measured browser row for the creation
  // surfaces. Every liveness marker is named, so a document with ok:false or a
  // dead probe (nominatimAttempted/interceptionLive false) can never satisfy
  // the row even if the exit code is 0. The id is creation/browser-smoke (not
  // check/...): it is the creation-surface group and the --only match string.
  { id: 'creation/browser-smoke', kind: 'check', cmd: ['tools/check-creation-smoke.js'], expectJson: (j) => j.ok === true && j.markers.createPageLoaded === true && j.markers.createMapPaneHeightPositive === true && j.markers.heightProbeLive === true && j.markers.nominatimAttempted === true && j.markers.createNetworkOnlyNominatim === true && j.markers.interceptionLive === true && j.markers.viewerLoaded === true && j.markers.viewerMapPaneHeightPositive === true && j.markers.viewerCompareOn === true && j.markers.viewerComparePaneHeightPositive === true && j.markers.viewerCompareOff === true, timeoutMs: 300000 },
  // Phase 22 (PROOF-03/04): the full end-to-end proof is OPT-IN -- it bakes two
  // worlds over the network, drives a browser and deploys, so it never runs by
  // default. --e2e includes it; --list-rows always lists it (the row-id
  // contract includes opt-in rows), and --only creation/e2e without --e2e
  // reaches the ordinary "matched no row" harness error.
  { id: 'creation/e2e', kind: 'check', cmd: ['tools/check-creation-e2e.js'], expectJson: (j) => j.ok === true && j.markers.drivePass === true && j.markers.putrajayaUntouched === true, timeoutMs: 2400000, e2e: true },
];

// The stable row id: the audit contract and the --only match string. Check
// rows carry an explicit id (`check/<name>`); CDP rows are `<build>/<label>`.
const rowId = (r) => r.id || `${r.build}/${r.label}`;

// WR-04: a CDP row is a browser session, not a file read: it needs a hard
// deadline too (check rows get one below). Generous enough for the 300 s
// roundabout timebox plus boot and story dismissal; a wedged renderer becomes a
// named FAIL instead of a hung gate.
const CDP_ROW_TIMEOUT_MS = 600000;

function argValue(flag) {
  const i = process.argv.indexOf(flag);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : null;
}

// ONE gating rule for the full gate and every subset: a row gates when it is
// neither PASS nor a recorded BLOCKED-ENV, and it is not a control row. A
// diagnostics subset must never pass silently over a failed row.
const gatingFailures = (results) => results.filter((r) => r.verdict !== 'PASS' && r.verdict !== 'BLOCKED-ENV' && r.control !== true);

// BLOCKED-ENV classification (Phase 18, GATE-05): a perf row that fails ONLY
// on ceiling terms is machine state, not a regression, exactly when the
// same-session pristine metro control also fails its own recorded ceiling.
// Evidence/insufficient markers are never in CEILING_MARKERS, so they can
// never be reclassified (a thin-evidence FAIL stays a real FAIL). Pure: the
// input results are not mutated; a reclassified copy is returned.
const CEILING_MARKERS = ['drawCallsWithinCeiling', 'frameP95WithinCeiling', 'stuttersWithinCeiling'];
function classifyBlockedEnv(results, rowDefs) {
  const controlRow = results.find((r) => r.control === true);
  const controlFailedMarkers = controlRow && Array.isArray(controlRow.failedMarkers) ? controlRow.failedMarkers : [];
  const controlBlocked = !!controlRow && controlRow.verdict === 'FAIL'
    && controlFailedMarkers.length > 0
    && controlFailedMarkers.every((m) => CEILING_MARKERS.includes(m));
  if (!controlBlocked) return results;
  return results.map((r) => {
    if (r.control === true || r.kind === 'check') return r;
    const row = rowDefs.find((x) => rowId(x) === r.id);
    if (!row || !row.opts || row.opts.scenario !== 'perf') return r;
    if (r.verdict !== 'FAIL') return r;
    // CR-01: a failure carrying ANY non-ceiling error (page errors, an
    // unwritable artifact, a lost probe, thin evidence) is a real failure,
    // never machine state. The flag is computed from the full error list in
    // the CDP branch, before the stored evidence slice drops entries.
    if (r.nonCeilingFailure === true) return r;
    const fm = Array.isArray(r.failedMarkers) ? r.failedMarkers : [];
    if (!fm.length || !fm.every((m) => CEILING_MARKERS.includes(m))) return r;
    // WR-01: the control must have failed the SAME ceiling term(s): a draw-call
    // overrun is not explained by a control that only missed its frame term.
    if (!fm.every((m) => controlFailedMarkers.includes(m))) return r;
    return {
      ...r,
      verdict: 'BLOCKED-ENV',
      blockedEnv: {
        control: 'metro/perf-control',
        controlFailedMarkers,
        reason: 'machine state: the pristine metro control fails its own recorded ceiling in the same session',
      },
    };
  });
}

// A screenshot artifact is evidence only if it is a real PNG of plausible size:
// a zero-byte file or an HTML error page with a .png name is not a screenshot.
function assertRowScreenshots(v) {
  const list = Array.isArray(v.screenshots) ? v.screenshots : [];
  const checked = [];
  const problems = [];
  for (const p of list) {
    try {
      const buf = fs.readFileSync(p);
      const pngMagic = buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
      checked.push({ path: p, bytes: buf.length, pngMagic });
      if (!pngMagic) problems.push(`${p}: not a PNG (first bytes ${buf.subarray(0, 4).toString('hex')})`);
      if (buf.length < 5000) problems.push(`${p}: ${buf.length} bytes < 5000`);
    } catch (e) {
      checked.push({ path: p, bytes: 0, pngMagic: false });
      problems.push(`${p}: ${e.code || e.message}`);
    }
  }
  if (!list.length) problems.push('the row produced no screenshot');
  return { ok: problems.length === 0, checked, problems };
}

// --self-check: the gating rule over synthetic result sets. No browser, no
// builds: this proves the exit-code policy (failing subset exits 1 as PARTIAL,
// a BLOCKED-ENV-only or control-only subset exits 0).
function selfCheck() {
  const cases = [
    { name: 'all-pass', rows: [{ verdict: 'PASS' }], expect: { gating: 0, subsetExit: 0 } },
    { name: 'failing-subset', rows: [{ verdict: 'PASS' }, { verdict: 'FAIL' }], expect: { gating: 1, subsetExit: 1 } },
    { name: 'blocked-env-only', rows: [{ verdict: 'PASS' }, { verdict: 'BLOCKED-ENV' }], expect: { gating: 0, subsetExit: 0 } },
    { name: 'control-only', rows: [{ verdict: 'PASS' }, { verdict: 'FAIL', control: true }], expect: { gating: 0, subsetExit: 0 } },
    { name: 'mixed-gating', rows: [{ verdict: 'PASS' }, { verdict: 'BLOCKED-ENV' }, { verdict: 'FAIL' }], expect: { gating: 1, subsetExit: 1 } },
  ];
  const out = cases.map((c) => {
    const gating = gatingFailures(c.rows).length;
    return { name: c.name, gating, subsetExit: gating ? 1 : 0, verdict: 'PARTIAL' };
  });
  // Phase 18 BLOCKED-ENV classification (pure): a ceiling-only perf FAIL is
  // reclassified only when the same-session control also fails on ceiling
  // terms; an evidence failure or a passing control keeps FAIL.
  const perfRowDefs = [
    { id: 'x/perf', opts: { scenario: 'perf' } },
    { id: 'x/evidence', opts: { scenario: 'perf' } },
    { id: 'x/control', opts: { scenario: 'perf' }, control: true },
  ];
  const failingControl = { id: 'x/control', control: true, verdict: 'FAIL', failedMarkers: ['frameP95WithinCeiling', 'stuttersWithinCeiling'] };
  const classifyCases = [
    { name: 'ceiling-fail-with-failing-control', rows: [{ id: 'x/perf', verdict: 'FAIL', failedMarkers: ['frameP95WithinCeiling', 'stuttersWithinCeiling'] }, failingControl], expect: 'BLOCKED-ENV' },
    { name: 'evidence-fail-never-reclassified', rows: [{ id: 'x/evidence', verdict: 'FAIL', failedMarkers: ['insufficient: gpuIdentified'] }, failingControl], expect: 'FAIL' },
    { name: 'no-reclassify-when-control-passes', rows: [{ id: 'x/perf', verdict: 'FAIL', failedMarkers: ['frameP95WithinCeiling'] }, { id: 'x/control', control: true, verdict: 'PASS', failedMarkers: [] }], expect: 'FAIL' },
    // CR-01: a page error / artifact-write error beside a ceiling fail is never
    // machine state (the fail-open this guards).
    { name: 'non-ceiling-failure-never-reclassified', rows: [{ id: 'x/evidence', verdict: 'FAIL', failedMarkers: ['frameP95WithinCeiling'], nonCeilingFailure: true }, failingControl], expect: 'FAIL' },
    // WR-01: the control must have failed the SAME ceiling term.
    { name: 'control-must-fail-same-term', rows: [{ id: 'x/perf', verdict: 'FAIL', failedMarkers: ['drawCallsWithinCeiling'] }, { id: 'x/control', control: true, verdict: 'FAIL', failedMarkers: ['frameP95WithinCeiling'] }], expect: 'FAIL' },
  ];
  const classify = classifyCases.map((c) => {
    const target = classifyBlockedEnv(c.rows, perfRowDefs).find((r) => r.control !== true);
    return { name: c.name, verdict: target.verdict, expect: c.expect, pass: target.verdict === c.expect };
  });
  // Phase 22 (PROOF-01/02): for each new check row, expectJson must ACCEPT the
  // row's clean document and REJECT a copy with ONE named marker flipped. The
  // predicate-level negative is proven here; the underlying mutation is proven
  // inside each check's own --self-check (itself a gate row), so no layer
  // merely asserts itself.
  const rowNegativeFixtures = [
    {
      id: 'check/create-ui',
      marker: 'network-allowlist',
      pass: { ok: true, verdict: 'PASS', checks: { 'network-allowlist': true } },
      negative: { ok: false, verdict: 'FAIL', checks: { 'network-allowlist': false }, failures: ['network-allowlist: hosted-CDN token'] },
    },
    {
      id: 'check/create-ui-selfcheck',
      marker: 'bbox-math-self-check',
      pass: { ok: true, checks: { 'network-allowlist-self-check': true, 'bbox-math-self-check': true } },
      negative: { ok: true, checks: { 'network-allowlist-self-check': true, 'bbox-math-self-check': false } },
    },
    {
      id: 'check/jobs',
      marker: 'httpNegatives',
      // The predicate is `j.ok === true`: the named section is what the
      // mutation flipped, readable in the audit record.
      pass: { ok: true, check: 'jobs', mode: 'run', sections: [{ id: 'httpNegatives', pass: true, detail: '35 hostile rows refused' }], failures: [] },
      negative: { ok: false, check: 'jobs', mode: 'run', sections: [{ id: 'httpNegatives', pass: false, detail: 'traversal accepted' }], failures: ['httpNegatives: traversal accepted'] },
    },
    {
      id: 'check/jobs-selfcheck',
      marker: 'validator-accepts-traversal',
      pass: { ok: true, cases: [{ case: 'validator-accepts-traversal', pass: true }, { case: 'guard-ignores-origin', pass: true }] },
      negative: { ok: true, cases: [{ case: 'validator-accepts-traversal', pass: false }, { case: 'guard-ignores-origin', pass: true }] },
    },
    {
      id: 'check/handoff',
      marker: 'wiresVisualOnly',
      pass: { ok: true, verdict: 'PASS', checks: { wiresVisualOnly: true } },
      negative: { ok: false, verdict: 'FAIL', checks: { wiresVisualOnly: false }, failures: [{ check: 'wiresVisualOnly', message: 'landuse.png hash moved between the runs' }] },
    },
    {
      id: 'check/handoff-selfcheck',
      marker: 'wires-empty',
      pass: { ok: true, cases: [{ case: 'wires-empty', pass: true }, { case: 'deployIdentity/stale-hash', pass: true }] },
      negative: { ok: true, cases: [{ case: 'wires-empty', pass: false }, { case: 'deployIdentity/stale-hash', pass: true }] },
    },
  ];
  const rowNegatives = rowNegativeFixtures.map((f) => {
    const row = ROWS.find((r) => rowId(r) === f.id);
    const passAccepted = !!row && row.expectJson(f.pass) === true;
    const negativeRejected = !!row && row.expectJson(f.negative) === false;
    return { id: f.id, marker: f.marker, passAccepted, negativeRejected, pass: passAccepted && negativeRejected };
  });
  // Row-id contract invariants: ids stay unique and the six Phase 22 rows exist.
  const PHASE22_ROW_IDS = ['check/create-ui', 'check/create-ui-selfcheck', 'check/jobs', 'check/jobs-selfcheck', 'check/handoff', 'check/handoff-selfcheck'];
  const registry = {
    unique: new Set(ROWS.map(rowId)).size === ROWS.length,
    newRowsPresent: PHASE22_ROW_IDS.every((id) => ROWS.some((r) => rowId(r) === id)),
  };
  const ok = out.every((o, i) => o.gating === cases[i].expect.gating && o.subsetExit === cases[i].expect.subsetExit)
    && classify.every((c) => c.pass)
    && rowNegatives.every((n) => n.pass)
    && registry.unique && registry.newRowsPresent;
  console.log(JSON.stringify({ ok, cases: out, classify, rowNegatives, registry }));
  return ok ? 0 : 1;
}

// The serve contract is a server-level proof (BOOT-05): no browser, just the
// deployed tree served over HTTP.
async function runServeContract(dir) {
  const started = Date.now();
  const contract = require('../toolkit/lib/serve-contract.js');
  try {
    const r = await contract.serveContract(dir);
    const markers = r.markers || {};
    // `worldsByteDistinct` is descriptive (D-17: one map under two names is
    // legitimate), so it never gates.
    const failed = Object.entries(markers).filter(([k, v]) => typeof v === 'boolean' && v !== true && k !== 'worldsByteDistinct').map(([k]) => k);
    // WR-07: worldPathIsolation is REQUIRED true (undefined/null is a failure — an
    // unproven isolation is not a pass). The gate row must prove statelessness.
    if (markers.worldPathIsolation !== true && !failed.includes('worldPathIsolation')) failed.push('worldPathIsolation');
    const skipped = Object.entries(markers).filter(([, v]) => v === 'skip').map(([k]) => k);
    // An `insufficient:` error (e.g. a single-world build asked to prove isolation)
    // always blocks the gate.
    const insufficient = (r.errors || []).filter((e) => /^insufficient:/.test(String(e)));
    return {
      verdict: failed.length || insufficient.length || r.ok === false || r.verdict === 'FAIL' ? 'FAIL' : 'PASS',
      failedMarkers: failed.length ? failed : r.ok === false ? [(r.errors || [])[0] || 'serve-contract failed'] : [],
      skippedMarkers: skipped,
      ...(insufficient.length ? { errors: insufficient } : {}),
      durationMs: r.durationMs ?? Date.now() - started,
    };
  } catch (e) {
    return { verdict: 'FAIL', failedMarkers: [`serve-contract threw: ${e.message}`], durationMs: Date.now() - started };
  }
}

// A `kind: 'check'` row runs a house check script as an argv array (never a
// shell string: no interpolation of paths or ports into a command line) from
// the repo root, and reads the LAST stdout line as its JSON verdict. The exit
// code alone is not proof: a script that prints a FAIL document but exits 0
// (or vice versa) must not pass.
function runCheckRow(row) {
  const started = Date.now();
  // Control-character-stripped tail: child output is untrusted text and goes
  // into the gate log (T-18-02).
  const tail = (s) => String(s === undefined || s === null ? '' : s).replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').slice(-400);
  const timeoutMs = row.timeoutMs || 300000;
  // WR-05: async spawn (not spawnSync) so a timed-out check row can terminate
  // its WHOLE subtree: the check script's Chrome and server grandchildren must
  // not outlive the row.
  return new Promise((resolve) => {
    const child = spawn(process.execPath, row.cmd, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; killTree(child); }, timeoutMs);
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ verdict: 'FAIL', exitCode: null, failedReason: `spawn error: ${tail(e.message)}`, durationMs: Date.now() - started });
    });
    child.on('close', (exitCode) => {
      clearTimeout(timer);
      const durationMs = Date.now() - started;
      if (timedOut) {
        resolve({ verdict: 'FAIL', exitCode, failedReason: `timeout after ${timeoutMs} ms (process tree killed); stdout tail: ${tail(stdout)}; stderr tail: ${tail(stderr)}`, durationMs });
        return;
      }
      const lastLine = String(stdout).trim().split(/\r?\n/).pop() || '';
      let json;
      try {
        json = JSON.parse(lastLine);
      } catch (e) {
        resolve({ verdict: 'FAIL', exitCode, failedReason: `last stdout line is not JSON (${tail(e.message)}); stdout tail: ${tail(stdout)}; stderr tail: ${tail(stderr)}`, durationMs });
        return;
      }
      let expected = false;
      try { expected = row.expectJson(json) === true; } catch { expected = false; }
      const verdict = exitCode === 0 && expected ? 'PASS' : 'FAIL';
      const failedReason = verdict === 'PASS'
        ? null
        : `exit ${exitCode}, expectJson ${expected ? 'true' : 'false'}, script verdict ${JSON.stringify(json && json.verdict)}, failures ${tail(JSON.stringify(json && json.failures))}`;
      resolve({ verdict, exitCode, failedReason, durationMs });
    });
  });
}

(async () => {
  // --list-rows is the row-id contract and must work with nothing deployed
  // (it is read before the build-existence check on purpose).
  if (process.argv.includes('--list-rows')) {
    console.log(JSON.stringify({ ok: true, rows: ROWS.map((r) => rowId(r)) }));
    return;
  }
  if (process.argv.includes('--self-check')) {
    process.exitCode = selfCheck();
    return;
  }

  const only = argValue('--only');
  const outPath = argValue('--out');
  const skipPerf = process.argv.includes('--skip-perf');
  const e2e = process.argv.includes('--e2e');
  const rows = (only ? ROWS.filter((r) => rowId(r).includes(only)) : ROWS)
    // Opt-in rows (the network-dependent end-to-end proof) run only under --e2e.
    .filter((r) => !(r.e2e === true && !e2e))
    .filter((r) => !(skipPerf && r.opts && r.opts.scenario === 'perf'))
    // WR-09: --skip-perf must also skip check rows that CONSUME a perf artifact
    // (check/perf-mechanism reads builds/18-gate/perf-putrajaya.json, a
    // gitignored artifact) -- otherwise the flag cannot do what its name says.
    .filter((r) => !(skipPerf && r.kind === 'check' && (r.cmd || []).includes('--perf-artifact')));
  if (!rows.length) {
    console.error(`HARNESS ERROR: --only ${JSON.stringify(only)} matched no row (rows: ${ROWS.map(rowId).join(', ')})`);
    process.exit(2);
  }

  const missing = Object.entries(BUILDS).filter(([, b]) => !fs.existsSync(b.dir));
  if (missing.length) {
    for (const [name, b] of missing) {
      console.error(`missing build ${name}: ${b.dir} — deploy it first:\n  ${b.deploy}`);
    }
    console.error('the gate refuses to run fewer rows than it promises (Phase 11 T-11-01)');
    process.exit(2);
  }

  const started = Date.now();
  const results = [];
  for (const row of rows) {
    const id = rowId(row);
    const dir = row.build === 'serve-contract' ? BUILDS.ampang.dir : row.build ? BUILDS[row.build].dir : null;
    console.error(`[gate] ${id} …`);
    const t0 = Date.now();
    const r = row.kind === 'check'
      ? await runCheckRow(row)
      : row.serve
      ? await runServeContract(dir)
      : await (async () => {
          const deadlineMs = row.timeoutMs || CDP_ROW_TIMEOUT_MS;
          let v;
          try {
            v = await verify(dir, { ...row.opts, deadlineMs });
          } catch (e) {
            // WR-04: a row that throws (e.g. the deadline killed its browser
            // mid-await) is a named FAIL with the reason, not a gate hang.
            v = { verdict: 'FAIL', errors: [`verify threw under the ${deadlineMs} ms row deadline: ${e.message}`], failedMarkers: [] };
          }
          // An `insufficient:` error counts as a failed marker for its row
          // (D-15: thin evidence fails the row, never silently passes).
          const insufficient = (v.errors || []).filter((e) => /^insufficient:/.test(String(e)));
          const failedMarkers = v.verdict === 'PASS'
            ? []
            : [...new Set((v.errors || []).map((e) => (e.match(/marker failed: ([^\s—]+)/) || [])[1]).filter(Boolean))];
          if (insufficient.length && !failedMarkers.some((m) => /^insufficient/.test(m))) {
            failedMarkers.push(insufficient[0].slice(0, 80));
          }
          let verdict = v.verdict || (v.ok ? 'PASS' : 'FAIL');
          // CR-01: BLOCKED-ENV reclassification is only for a row whose
          // failure is EXCLUSIVELY ceiling-term markers. Any other recorded
          // error (page errors, an unwritable perf artifact, a lost probe)
          // keeps the row FAIL. Computed from the FULL error list, before the
          // evidence slice below drops entries.
          const ceilingErr = (e) => /^marker failed: (drawCallsWithinCeiling|frameP95WithinCeiling|stuttersWithinCeiling)\b/.test(String(e));
          const allErrors = v.errors || [];
          const nonCeilingFailure = verdict !== 'PASS' && (!allErrors.length || !allErrors.every(ceilingErr));
          const errors = allErrors.slice(0, 5);
          let screenshots;
          if (row.requireScreenshots) {
            const sc = assertRowScreenshots(v);
            screenshots = sc.checked;
            if (!sc.ok) {
              failedMarkers.push('screenshotsOk');
              verdict = 'FAIL';
              errors.push(...sc.problems.slice(0, 3));
            }
          }
          if (!failedMarkers.length && verdict !== 'PASS') failedMarkers.push('(no marker named; see errors)');
          return { verdict, failedMarkers, nonCeilingFailure, errors, screenshots, durationMs: v.durationMs ?? Date.now() - t0 };
        })();
    if (row.kind === 'check') {
      results.push({ id, kind: 'check', control: row.control === true, verdict: r.verdict, exitCode: r.exitCode, failedReason: r.failedReason || null, durationMs: r.durationMs });
    } else {
      results.push({
        id,
        ...(row.build ? { build: row.build, scenario: row.label } : {}),
        verdict: r.verdict,
        failedMarkers: r.failedMarkers,
        // Only recorded when true, so a PASS row document stays unchanged.
        ...(r.nonCeilingFailure ? { nonCeilingFailure: true } : {}),
        ...(r.errors && r.errors.length ? { errors: r.errors } : {}),
        ...(r.screenshots ? { screenshots: r.screenshots } : {}),
        control: row.control === true,
        durationMs: r.durationMs,
      });
    }
    console.error(`[gate] ${id} → ${r.verdict}${r.failedMarkers && r.failedMarkers.length ? ` (${r.failedMarkers.join(', ')})` : r.failedReason ? ` (${r.failedReason.slice(0, 160)})` : ''}`);
  }

  // BLOCKED-ENV post-pass (Phase 18, GATE-05): reclassify machine-bound perf
  // FAILs (pure; see classifyBlockedEnv for the exact rule).
  const finalResults = classifyBlockedEnv(results, rows);
  const gating = gatingFailures(finalResults);
  const anyBlocked = finalResults.some((r) => r.verdict === 'BLOCKED-ENV');
  const verdict = !only && !skipPerf
    ? (gating.length ? 'FAIL' : anyBlocked ? 'PASS-WITH-BLOCKED-PERF' : 'PASS')
    : 'PARTIAL';
  const out = {
    gate: 'three-world',
    verdict,
    rows: finalResults,
    durationMs: Date.now() - started,
  };
  console.log(JSON.stringify(out, null, 2));
  if (outPath) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
  }
  // Subset runs stay verdict PARTIAL (diagnostics, never a gate result) but
  // still exit 1 over a gating failure: a subset that cannot fail is a rubber
  // stamp. A control row or a recorded BLOCKED-ENV row never gates.
  if (only || skipPerf) {
    process.exitCode = gating.length ? 1 : 0;
    return;
  }
  // Node 26 on Windows: a bare `process.exit(0)` after this run aborts with 0xC0000409 (the
  // process tears down while the closed CDP sockets are still flushing). That reported a
  // green 10/10 gate as a failure. Set the code, and let the loop drain: if something
  // really is holding it open, the deadline timer forces the exit with the same code.
  process.exitCode = gating.length ? 1 : 0;
  const guard = setTimeout(() => process.exit(process.exitCode), 2000);
  guard.unref();
})().catch((e) => {
  console.error('HARNESS ERROR:', e);
  process.exit(2);
});
