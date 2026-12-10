// Creation end-to-end proof (Phase 22, plan 22-03; PROOF-03/PROOF-04): drive ONE
// fresh location through the whole product path in a real CDP browser --
// typed coordinates -> 800x800 preset -> Create -> poll -> census -> viewer ->
// deploy -> boot + drive on builds/creation -- and record the stage-progress
// timeline sampled from GET /__jobs/<id> every 2 s. Putrajaya must stay
// byte-identical (whole-tree snapshot before/after).
//
// The fixed inputs are constants: nothing from a page or URL is ever
// interpolated into a command line, and the two server-returned identifiers
// (job id, pin) are grammar-checked before they reach a URL or a path.
//
// Usage:
//   node tools/check-creation-e2e.js               run the E2E (long: bakes)
//   node tools/check-creation-e2e.js --self-check  exercise the pure helpers
//   node tools/check-creation-e2e.js --from-artifacts [--rewrite]
//                                                 re-evaluate the recorded
//                                                 22-E2E.json/22-PROGRESS.json
//                                                 (--rewrite updates them to the
//                                                 re-scoped contract)
// Exit codes: 0 pass, 1 a marker failed, 2 harness error.
// Last stdout line: one JSON document
//   run mode:      { ok, verdict, mode, location, env, postBody, job, census,
//                    viewer, deploy, boot, drive, putrajaya, markers, durationMs }
//   from-artifacts:{ ok, verdict, mode, artifacts, markers, progress, rewritten }
//   self-check:    { ok, verdict, mode: 'self-check', cases, failures }
// Markers (12): jobDone, freshPin, censusShown, censusMatchesStatus,
// viewerShowsNewPin, deployed, launchHintShown, bootPass, drivePass,
// progressStages, progressTimeline, putrajayaUntouched. progressTimeline is the
// PROOF-04 contract after the recorded 2026-12-10 re-scope: the artifact holds
// a >= 3-transition stage timeline (including generate) with monotonic
// timestamps and elapsed ms at a recorded 2 s poll interval. The multi-minute
// threshold is retired as a REQUIREMENT (multiMinuteRequired: false) but still
// decides whether the fallback job is recorded (needsProgressFallback).
// Artifacts (run mode): 22-E2E.json, 22-PROGRESS.json and 22-E2E.md in the
// phase dir; screenshots only under builds/22-e2e/ (gitignored).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const process = require('node:process');
const http = require('node:http');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const { chromium } = require('playwright-core');
const { serve } = require('../toolkit/lib/serve.js');
const { verify, findBrowser, waitForCdp, freePort, killTree } = require('../toolkit/lib/verify.js');

const ROOT = path.join(__dirname, '..');
// Fixed inputs (T-22-07): the Phase 17-proven Merdeka spot, the default window.
const CENTER = Object.freeze({ lat: 3.1478, lon: 101.6937 });
const SIZE = Object.freeze([800, 800]);
const WORLD = 'putrajaya_test';
const BUILD = path.join(ROOT, 'builds', 'creation');
const SERVE_BUILD = path.join(ROOT, 'builds', 'putrajaya_test');
const EXTRACT = path.join(ROOT, 'mods', 'creation', 'extract');
const WORLD_DIR = path.join(ROOT, 'mods', 'creation', 'overlay', 'maps', 'putrajaya_test');
const PUTRAJAYA_DIR = path.join(ROOT, 'mods', 'putrajaya_test');
const ARTIFACT_DIR = path.join(ROOT, '.planning', 'phases', '22-e2e-proof-gate-integration');
const SHOT_DIR = path.join(ROOT, 'builds', '22-e2e');

const POLL_INTERVAL_MS = 2000;
const JOB_DEADLINE_MS = 20 * 60 * 1000;
// PROOF-04 was re-scoped by recorded decision on 2026-12-10 (see
// RESCOPE_REASON): the multi-minute threshold is no longer a requirement. It
// still decides whether the fallback full-window job is recorded, and the
// MEASURED multiMinute boolean is still written to the artifact.
const MULTI_MINUTE_THRESHOLD_MS = 120000;
const RESCOPE_REASON = 'PROOF-04 re-scoped by recorded decision (2026-12-10, user sign-off): the multi-minute threshold is retired - the optimized pipeline measured 68694 ms for the Merdeka job and 12009 ms for the full Putrajaya window via the osmium path, so a multi-minute job no longer exists on this machine. The progress contract is the recorded multi-stage timeline: >= 3 stage transitions including generate, monotonically non-decreasing timestamps with elapsed ms, 2 s poll interval.';
const MARKER_ORDER = ['jobDone', 'freshPin', 'censusShown', 'censusMatchesStatus', 'viewerShowsNewPin', 'deployed', 'launchHintShown', 'bootPass', 'drivePass', 'progressStages', 'progressTimeline', 'putrajayaUntouched'];
const FALLBACK_CENTER = Object.freeze({ lat: 2.934, lon: 101.681 });
const FALLBACK_SIZE = Object.freeze([2400, 2000]);
const JOB_ID_RE = /^[0-9a-f-]{36}$/;
const PIN_RE = /^[\w.-]+$/;
const TERMINAL_STATES = new Set(['done', 'failed', 'cancelled']);
const POST_BODY_EXPECTED = Object.freeze({
  kind: 'world',
  world: WORLD,
  center: [CENTER.lat, CENTER.lon],
  bbox: [SIZE[0], SIZE[1]],
});

const SELF_CHECK = process.argv.includes('--self-check');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// Pure helpers (module scope so --self-check exercises the SAME functions the
// run mode uses).
// ---------------------------------------------------------------------------

function sha256File(abs) {
  return crypto.createHash('sha256').update(fs.readFileSync(abs)).digest('hex');
}

// Every file under dir, keyed by repo-relative-looking path: {size, sha256}.
function snapshotTree(dir) {
  const entries = new Map();
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const abs = path.join(d, e.name);
      if (e.isDirectory()) walk(abs);
      else if (e.isFile()) {
        const rel = path.relative(dir, abs).split(path.sep).join('/');
        entries.set(rel, { size: fs.statSync(abs).size, sha256: sha256File(abs) });
      }
    }
  };
  walk(dir);
  return entries;
}

// null when the trees are identical, else a string naming the first difference.
function firstSnapshotChange(before, after) {
  for (const [rel, rec] of before) {
    const now = after.get(rel);
    if (!now) return `${rel} (removed)`;
    if (now.size !== rec.size) return `${rel} (size ${rec.size} -> ${now.size})`;
    if (now.sha256 !== rec.sha256) return `${rel} (sha256 ${rec.sha256.slice(0, 12)}... -> ${now.sha256.slice(0, 12)}...)`;
  }
  for (const rel of after.keys()) if (!before.has(rel)) return `${rel} (added)`;
  return null;
}

// Collapse consecutive duplicate stages into one transition each (the FIRST
// sample of the stage), and keep the final state.
function buildTimeline(samples) {
  const list = Array.isArray(samples) ? samples : [];
  const stageTransitions = [];
  for (const s of list) {
    const last = stageTransitions[stageTransitions.length - 1];
    if (!last || last.stage !== s.stage) {
      stageTransitions.push({ stage: s.stage, firstSeenAtMs: s.tMs, elapsedMs: s.elapsedMs });
    }
  }
  const tail = list[list.length - 1] || null;
  return {
    samples: list.slice(),
    stageTransitions,
    final: tail ? { state: tail.state, stage: tail.stage, elapsedMs: tail.elapsedMs } : null,
  };
}

// The comparator a timeline must pass: no consecutive duplicate stages, strictly
// monotonic poller timestamps, and a final entry that equals the last sample.
function timelineProblems(timeline) {
  const problems = [];
  const t = timeline || {};
  const transitions = Array.isArray(t.stageTransitions) ? t.stageTransitions : null;
  if (!transitions || transitions.length === 0) return ['no stage transitions'];
  for (let i = 1; i < transitions.length; i++) {
    if (transitions[i].stage === transitions[i - 1].stage) problems.push(`duplicate stage transition at index ${i}: ${transitions[i].stage}`);
    if (!(transitions[i].firstSeenAtMs > transitions[i - 1].firstSeenAtMs)) problems.push(`non-monotonic firstSeenAtMs at index ${i}`);
  }
  const samples = Array.isArray(t.samples) ? t.samples : [];
  for (let i = 1; i < samples.length; i++) {
    if (!(samples[i].tMs >= samples[i - 1].tMs)) problems.push(`non-monotonic sample tMs at index ${i}`);
  }
  const tail = samples[samples.length - 1];
  if (!t.final) problems.push('final is missing');
  else if (tail && (t.final.state !== tail.state || t.final.stage !== tail.stage || t.final.elapsedMs !== tail.elapsedMs)) problems.push('final does not equal the last sample');
  return problems;
}

// The deliberately broken reducer the no-dedupe mutation uses: one transition
// per sample, consecutive duplicates kept.
function naiveTimeline(samples) {
  const list = Array.isArray(samples) ? samples : [];
  return {
    samples: list.slice(),
    stageTransitions: list.map((s) => ({ stage: s.stage, firstSeenAtMs: s.tMs, elapsedMs: s.elapsedMs })),
    final: list.length ? { state: list[list.length - 1].state, stage: list[list.length - 1].stage, elapsedMs: list[list.length - 1].elapsedMs } : null,
  };
}

// dt -> dd pairs from the #census-list innerHTML, in document order. A dt
// without a dd (or a dd without a dt) is a named problem, never silently
// dropped: the census block is the honesty surface.
function parseCensusDom(html) {
  const pairs = {};
  const problems = [];
  const text = (fragment) => String(fragment)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
  const re = /<dt\b[^>]*>([\s\S]*?)<\/dt>|<dd\b[^>]*>([\s\S]*?)<\/dd>/gi;
  let pendingDt = null;
  let m;
  while ((m = re.exec(String(html || '')))) {
    if (m[1] !== undefined) {
      if (pendingDt !== null) problems.push(`dt without dd: ${JSON.stringify(pendingDt)}`);
      pendingDt = text(m[1]);
    } else {
      const dd = text(m[2]);
      if (pendingDt === null) problems.push(`dd without dt: ${JSON.stringify(dd)}`);
      else {
        pairs[pendingDt] = dd;
        pendingDt = null;
      }
    }
  }
  if (pendingDt !== null) problems.push(`dt without dd: ${JSON.stringify(pendingDt)}`);
  return { pairs, problems };
}

const E2E_REQUIRED_KEYS = ['location', 'env', 'postBody', 'job', 'census', 'viewer', 'deploy', 'boot', 'drive', 'putrajaya', 'markers', 'durationMs'];
const JOB_REQUIRED_KEYS = ['id', 'pin', 'world', 'state', 'stages', 'elapsedMs'];

// Artifact contract: an array of problems ([] = accepted). The document kind is
// decided by its own shape key (pollIntervalMs), never by the file name.
function validateArtifactShape(doc) {
  const problems = [];
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return ['document is not an object'];
  if (Object.prototype.hasOwnProperty.call(doc, 'pollIntervalMs')) {
    if (doc.pollIntervalMs !== POLL_INTERVAL_MS) problems.push(`pollIntervalMs ${JSON.stringify(doc.pollIntervalMs)} != ${POLL_INTERVAL_MS}`);
    const job = doc.job;
    if (!job || typeof job !== 'object') problems.push('job is missing');
    else {
      if (!Array.isArray(job.samples) || job.samples.length === 0) problems.push('job.samples is empty');
      if (!Array.isArray(job.stageTransitions)) problems.push('job.stageTransitions is missing');
      if (!job.final || typeof job.final !== 'object') problems.push('job.final is missing');
    }
    if (typeof doc.multiMinute !== 'boolean') problems.push('multiMinute is not a boolean');
    return problems;
  }
  for (const key of E2E_REQUIRED_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(doc, key)) problems.push(`missing top-level key: ${key}`);
  }
  const job = doc.job;
  if (!job || typeof job !== 'object') problems.push('job is missing');
  else for (const key of JOB_REQUIRED_KEYS) if (!Object.prototype.hasOwnProperty.call(job, key)) problems.push(`job is missing: ${key}`);
  return problems;
}

// The fallback decision, one pure predicate: a primary job shorter than the
// multi-minute threshold needs the recorded fallback run.
function needsProgressFallback(elapsedMs) {
  return Number(elapsedMs) < MULTI_MINUTE_THRESHOLD_MS;
}

// The comparator the progressDecision cases use: true at 55 s, false at 180 s.
function progressDecisionComparator(pred) {
  try { return pred(55000) === true && pred(180000) === false; } catch { return false; }
}

// The PROOF-04 contract after the 2026-12-10 re-scope: a recorded multi-stage
// timeline, not a duration. Returns an array of problems ([] = valid). The
// recorded transitions must equal the reducer over the recorded samples, so a
// hand-edited timeline is caught, and the same document with a shortened or
// non-monotonic timeline must fail (the --self-check mutants).
function progressProblems(doc) {
  const problems = [];
  if (!doc || typeof doc !== 'object') return ['progress document is not an object'];
  if (doc.pollIntervalMs !== POLL_INTERVAL_MS) problems.push(`pollIntervalMs ${JSON.stringify(doc.pollIntervalMs)} != ${POLL_INTERVAL_MS}`);
  const job = doc.job;
  if (!job || typeof job !== 'object') return [...problems, 'job is missing'];
  const samples = Array.isArray(job.samples) ? job.samples : [];
  if (samples.length === 0) problems.push('job.samples is empty');
  for (let i = 1; i < samples.length; i++) {
    if (!(Number.isFinite(samples[i].tMs) && samples[i].tMs >= samples[i - 1].tMs)) {
      problems.push(`sample tMs decreases at index ${i}`);
      break;
    }
  }
  const transitions = Array.isArray(job.stageTransitions) ? job.stageTransitions : [];
  if (transitions.length < 3) problems.push(`fewer than 3 stage transitions: ${transitions.length}`);
  if (!transitions.some((t) => t.stage === 'generate')) problems.push('stage transitions do not include generate');
  for (let i = 0; i < transitions.length; i++) {
    if (!Number.isFinite(transitions[i].elapsedMs)) problems.push(`transition ${i} (${transitions[i].stage}) has no elapsedMs`);
    if (i > 0 && !(Number.isFinite(transitions[i].firstSeenAtMs) && transitions[i].firstSeenAtMs >= transitions[i - 1].firstSeenAtMs)) {
      problems.push(`non-monotonic firstSeenAtMs at index ${i}`);
    }
    if (i > 0 && transitions[i].stage === transitions[i - 1].stage) problems.push(`duplicate stage transition at index ${i}: ${transitions[i].stage}`);
  }
  const derived = buildTimeline(samples).stageTransitions;
  if (JSON.stringify(derived) !== JSON.stringify(transitions)) problems.push('recorded stageTransitions differ from the reducer over the samples');
  const tail = samples[samples.length - 1];
  if (!job.final || typeof job.final !== 'object') problems.push('job.final is missing');
  else if (tail && (job.final.state !== tail.state || job.final.stage !== tail.stage || job.final.elapsedMs !== tail.elapsedMs)) problems.push('job.final does not equal the last sample');
  if (!Number.isFinite(job.elapsedMs)) problems.push('job.elapsedMs is not recorded');
  if (doc.fallback) {
    const fb = doc.fallback;
    if (!Number.isFinite(fb.elapsedMs)) problems.push('fallback.elapsedMs is not recorded');
    if (!Array.isArray(fb.samples) || fb.samples.length === 0) problems.push('fallback.samples is empty');
    if (!Array.isArray(fb.stageTransitions) || fb.stageTransitions.length === 0) problems.push('fallback.stageTransitions is empty');
    if (typeof fb.reason !== 'string' || !fb.reason) problems.push('fallback.reason is not recorded');
  }
  if (typeof doc.multiMinute !== 'boolean') problems.push('multiMinute is not a boolean');
  return problems;
}

// Structural deep equality for the recorded POST body (arrays in order).
function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k]));
}

// ---------------------------------------------------------------------------
// Self-check: every comparator is run over a control fixture AND a mutation it
// must catch. A helper that cannot discriminate is the regression this catches.
// ---------------------------------------------------------------------------
function selfCheck() {
  const cases = [];
  const add = (name, expected, observed, pass) => cases.push({ case: name, expected, observed, pass: pass === true });

  // timeline: dedupe + monotonic tMs.
  const samples = [
    { tMs: 0, state: 'running', stage: 'bake', elapsedMs: 0 },
    { tMs: 2000, state: 'running', stage: 'bake', elapsedMs: 2000 },
    { tMs: 4000, state: 'running', stage: 'bake:fetch', elapsedMs: 4000 },
    { tMs: 6000, state: 'running', stage: 'generate', elapsedMs: 6000 },
    { tMs: 8000, state: 'running', stage: 'generate', elapsedMs: 8000 },
    { tMs: 10000, state: 'done', stage: 'done', elapsedMs: 10000 },
  ];
  const controlTimeline = buildTimeline(samples);
  const controlProblems = timelineProblems(controlTimeline);
  add('timeline/control', 'no problems (dedupe + monotonic tMs)', JSON.stringify(controlProblems), controlProblems.length === 0);
  const naiveProblems = timelineProblems(naiveTimeline(samples));
  add('timeline/no-dedupe', '>=1 duplicate-stage problem', JSON.stringify(naiveProblems), naiveProblems.some((p) => /duplicate/.test(p)));

  // snapshot: identical -> null; changed hash -> named.
  const fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-selfcheck-'));
  try {
    fs.writeFileSync(path.join(fixtureDir, 'a.txt'), 'one');
    fs.mkdirSync(path.join(fixtureDir, 'sub'));
    fs.writeFileSync(path.join(fixtureDir, 'sub', 'b.txt'), 'two');
    const snap1 = snapshotTree(fixtureDir);
    const snap2 = snapshotTree(fixtureDir);
    const unchanged = firstSnapshotChange(snap1, snap2);
    add('snapshot/control', 'null (identical trees)', JSON.stringify(unchanged), unchanged === null);
    fs.writeFileSync(path.join(fixtureDir, 'sub', 'b.txt'), 'three');
    const changed = firstSnapshotChange(snap1, snapshotTree(fixtureDir));
    add('snapshot/mutation', 'a change naming sub/b.txt', JSON.stringify(changed), typeof changed === 'string' && changed.includes('sub/b.txt'));
  } finally {
    fs.rmSync(fixtureDir, { recursive: true, force: true });
  }

  // censusDom: pairs parse; a dt without dd is flagged.
  const censusHtml = '<dt>Height fallback</dt><dd>20.0%<span class="census-sub">Measured 10 · Levels 2 · Default 3 of 15 buildings</span></dd><dt>Buildings</dt><dd>123</dd><dt>Roads</dt><dd>45</dd>';
  const census = parseCensusDom(censusHtml);
  const censusOk = census.problems.length === 0 && census.pairs.Buildings === '123' && census.pairs.Roads === '45' && /20\.0%/.test(census.pairs['Height fallback'] || '');
  add('censusDom/control', 'no problems, Buildings 123, Roads 45', JSON.stringify(census), censusOk);
  const missing = parseCensusDom('<dt>Buildings</dt><dd>123</dd><dt>Roads</dt>');
  add('censusDom/missing-dd', 'a problem naming Roads', JSON.stringify(missing.problems), missing.problems.some((p) => p.includes('Roads')));

  // artifactShape: the complete fixture is accepted; deleting drive is rejected.
  const e2eFixture = () => ({
    ok: true,
    verdict: 'PASS',
    location: { lat: CENTER.lat, lon: CENTER.lon, w: SIZE[0], h: SIZE[1] },
    env: { node: process.version, platform: 'fixture', osmium: { available: false } },
    postBody: POST_BODY_EXPECTED,
    job: { id: 'fixture', pin: 'fixture-pin', world: WORLD, state: 'done', stages: [{ stage: 'generate', firstSeenAtMs: 0, elapsedMs: 0 }], elapsedMs: 1, outDir: 'fixture' },
    census: { dom: {}, status: {}, matches: true },
    viewer: { url: 'fixture', loaded: true, pin: 'fixture-pin', counts: {}, manifestCounts: {}, countsMatch: true },
    deploy: { status: 'deployed', launchServe: 'fixture', launchOpen: 'fixture', treeHashes: {}, censusOutputs: {}, identityMatch: true },
    boot: { verdict: 'PASS', markers: {}, durationMs: 1 },
    drive: { verdict: 'PASS', markers: {}, durationMs: 1 },
    putrajaya: { activeJsonSha256Before: 'a', activeJsonSha256After: 'a', filesBefore: 1, filesAfter: 1, unchanged: true },
    markers: {},
    durationMs: 1,
  });
  const progressFixture = () => ({
    pollIntervalMs: POLL_INTERVAL_MS,
    job: { jobId: 'fixture', samples: [{ tMs: 0, state: 'running', stage: 'bake', elapsedMs: 0 }], stageTransitions: [{ stage: 'bake', firstSeenAtMs: 0, elapsedMs: 0 }], final: { state: 'done', stage: 'done', elapsedMs: 1 } },
    fallback: null,
    multiMinute: true,
  });
  const shapeControl = [...validateArtifactShape(e2eFixture()), ...validateArtifactShape(progressFixture())];
  add('artifactShape/control', 'no problems (both documents accepted)', JSON.stringify(shapeControl), shapeControl.length === 0);
  const noDrive = e2eFixture();
  delete noDrive.drive;
  const shapeProblems = validateArtifactShape(noDrive);
  add('artifactShape/missing-drive', 'a problem naming drive', JSON.stringify(shapeProblems), shapeProblems.some((p) => p.includes('drive')));

  // progressDecision: the real predicate discriminates; a constant-false one fails.
  add('progressDecision/control', 'true at 55 s and false at 180 s', JSON.stringify({ at55s: needsProgressFallback(55000), at180s: needsProgressFallback(180000) }), progressDecisionComparator(needsProgressFallback));
  add('progressDecision/always-false', 'comparator rejects a predicate that is always false', JSON.stringify(progressDecisionComparator(() => false)), progressDecisionComparator(() => false) === false);

  // progressTimeline (the re-scoped PROOF-04 contract): the control is accepted,
  // a shortened timeline and a non-monotonic one are each caught.
  const progressControl = () => {
    const tl = buildTimeline(samples);
    return {
      pollIntervalMs: POLL_INTERVAL_MS,
      job: { jobId: 'fixture', world: WORLD, location: { lat: CENTER.lat, lon: CENTER.lon, w: SIZE[0], h: SIZE[1] }, samples: tl.samples, stageTransitions: tl.stageTransitions, final: tl.final, elapsedMs: tl.final.elapsedMs },
      fallback: null,
      multiMinute: false,
    };
  };
  const progressControlProblems = progressProblems(progressControl());
  add('progressTimeline/control', 'no problems', JSON.stringify(progressControlProblems), progressControlProblems.length === 0);
  const fewerStages = progressControl();
  fewerStages.job.stageTransitions = fewerStages.job.stageTransitions.slice(0, 2);
  const fewerProblems = progressProblems(fewerStages);
  add('progressTimeline/fewer-stages', 'a problem naming < 3 transitions', JSON.stringify(fewerProblems), fewerProblems.some((p) => /fewer than 3/.test(p)));
  const nonMonotonic = progressControl();
  nonMonotonic.job.stageTransitions[1].firstSeenAtMs = nonMonotonic.job.stageTransitions[0].firstSeenAtMs - 1000;
  const nonMonotonicProblems = progressProblems(nonMonotonic);
  add('progressTimeline/non-monotonic', 'a problem naming non-monotonic firstSeenAtMs', JSON.stringify(nonMonotonicProblems), nonMonotonicProblems.some((p) => /non-monotonic/.test(p)));

  const failures = cases.filter((c) => !c.pass).map((c) => c.case);
  const ok = failures.length === 0;
  const out = { ok, verdict: ok ? 'PASS' : 'FAIL', mode: 'self-check', cases, failures };
  console.log(JSON.stringify(out));
  return ok ? 0 : 1;
}

// ---------------------------------------------------------------------------
// Run-mode helpers.
// ---------------------------------------------------------------------------

// One HTTP request to the loopback job server; resolves (never rejects).
function requestJson(port, method, rawPath, { headers = {}, body } = {}) {
  return new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port, path: rawPath, method, headers, agent: false }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { text += d; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(text); } catch { json = null; }
        resolve({ status: res.statusCode, json, text });
      });
    });
    req.on('error', (e) => resolve({ status: 0, json: null, text: String(e && e.message ? e.message : e) }));
    if (body !== undefined) req.write(body);
    req.end();
  });
}

// Submit one job through the API with the same guards the browser satisfies.
async function submitJobApi(port, bodyObj) {
  const body = JSON.stringify(bodyObj);
  const r = await requestJson(port, 'POST', '/__jobs', {
    headers: {
      host: `127.0.0.1:${port}`,
      origin: `http://127.0.0.1:${port}`,
      'content-type': 'application/json',
      'content-length': Buffer.byteLength(body),
    },
    body,
  });
  if (r.status !== 202 || !r.json || typeof r.json.id !== 'string') {
    throw new Error(`POST /__jobs -> ${r.status} ${String(r.text).slice(0, 300)}`);
  }
  if (!JOB_ID_RE.test(r.json.id)) throw new Error(`server job id fails the grammar: ${JSON.stringify(r.json.id)}`);
  return r.json.id;
}

// Sample GET /__jobs/<id> every POLL_INTERVAL_MS until terminal or deadline.
async function pollJob(port, id, label) {
  const samples = [];
  const t0 = Date.now();
  for (;;) {
    const tMs = Date.now() - t0;
    const r = await requestJson(port, 'GET', `/__jobs/${id}`);
    if (r.status !== 200 || !r.json || r.json.ok !== true) {
      throw new Error(`${label}: GET /__jobs/${id} -> ${r.status} ${String(r.text).slice(0, 200)}`);
    }
    const st = r.json;
    samples.push({ tMs, at: new Date().toISOString(), state: st.state, stage: st.stage, elapsedMs: st.elapsedMs });
    if (TERMINAL_STATES.has(st.state)) return { samples, status: st };
    if (Date.now() - t0 > JOB_DEADLINE_MS) {
      throw new Error(`${label}: job ${id} did not reach a terminal state within ${JOB_DEADLINE_MS} ms (last stage ${st.stage})`);
    }
    await sleep(POLL_INTERVAL_MS);
  }
}

async function waitFor(fn, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    last = await fn().catch(() => null);
    if (last) return last;
    await sleep(250);
  }
  throw new Error(`timed out after ${timeoutMs} ms waiting for ${label}`);
}

// The pin from a job result is server text: grammar-check it before it is
// joined into a path (T-22-07).
function pinProblem(pin) {
  if (typeof pin !== 'string' || !pin) return 'pin is missing';
  if (!PIN_RE.test(pin)) return `pin fails the name grammar: ${JSON.stringify(pin)}`;
  if (pin.includes('..')) return `pin contains '..': ${JSON.stringify(pin)}`;
  return null;
}

function manifestCountsOf(pin) {
  const man = JSON.parse(fs.readFileSync(path.join(EXTRACT, pin, 'manifest.json'), 'utf8'));
  const c = man.counts || {};
  return {
    buildings: Number.isFinite(c.buildings) ? c.buildings : null,
    roads: Number.isFinite(c.roads) ? c.roads : null,
    water: Number.isFinite(c.water) ? c.water : null,
  };
}

// Serve builds/putrajaya_test (the control server: the deploy swaps
// builds/creation mid-run) with the /__jobs control plane on.
async function run() {
  const runStart = Date.now();
  const evidence = {
    location: { lat: CENTER.lat, lon: CENTER.lon, w: SIZE[0], h: SIZE[1] },
    env: null,
    postBody: null,
    job: null,
    census: null,
    viewer: null,
    deploy: null,
    boot: null,
    drive: null,
    putrajaya: null,
    markers: null,
    durationMs: null,
  };
  const finish = (extra = {}) => {
    Object.assign(evidence, extra);
    const markers = evidence.markers || {};
    const ok = Object.values(markers).length > 0 && Object.values(markers).every((v) => v === true);
    const out = { ok, verdict: ok ? 'PASS' : 'FAIL', mode: 'run', ...evidence, markers, multiMinuteRequired: false, rescopeReason: RESCOPE_REASON, durationMs: Date.now() - runStart };
    return out;
  };

  // 1. Preflight: osmium is recorded, never fatal here (only the PBF leg needs it).
  const osmium = spawnSync('osmium', ['--version'], { encoding: 'utf8', timeout: 30000 });
  evidence.env = {
    node: process.version,
    platform: `${process.platform} ${process.arch}`,
    osmium: osmium.error
      ? { available: false, error: String(osmium.error.message) }
      : { available: osmium.status === 0, status: osmium.status, version: String(osmium.stdout || osmium.stderr || '').trim().split('\n')[0] || null },
  };

  for (const [what, dir] of [['control build', SERVE_BUILD], ['creation extract root', EXTRACT], ['creation world dir', WORLD_DIR], ['putrajaya mod', PUTRAJAYA_DIR]]) {
    if (!fs.existsSync(dir)) throw Object.assign(new Error(`missing ${what}: ${dir}`), { harness: true });
  }

  // 2. Putrajaya snapshot + the pre-run pin listing.
  const activeJsonPath = path.join(PUTRAJAYA_DIR, 'extract', 'active.json');
  const putrajayaBefore = snapshotTree(PUTRAJAYA_DIR);
  const activeShaBefore = fs.existsSync(activeJsonPath) ? sha256File(activeJsonPath) : null;
  const pinsBefore = fs.readdirSync(EXTRACT);

  const servePort = await freePort();
  const cdpPort = await freePort();
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'creation-e2e-'));
  const browserExe = findBrowser();
  if (!browserExe) throw Object.assign(new Error('no Chrome/Edge found in well-known locations'), { harness: true });
  let server = null;
  let chromeProc = null;
  let browser = null;
  const onSignal = (sig) => {
    try { killTree(chromeProc); } catch { /* already gone */ }
    try { if (server) { if (typeof server.closeAllConnections === 'function') server.closeAllConnections(); server.close(); } } catch { /* already closed */ }
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch { /* best effort */ }
    process.exit(sig === 'SIGINT' ? 130 : 143);
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  let primary = null;
  let fallback = null;
  let multiMinute = false;
  try {
    // 3. Control server + headless Chrome over CDP (the check-viewer-smoke recipe).
    const started = await serve(SERVE_BUILD, String(servePort), '127.0.0.1', false, true);
    if (!started || started.ok !== true) throw Object.assign(new Error(`serve failed: ${started && started.error}`), { harness: true });
    server = started.server;
    chromeProc = spawn(browserExe, [
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${profileDir}`,
      '--headless=new',
      '--no-first-run',
      '--no-default-browser-check',
      // Deterministic desktop layout (the >=900px contract the pages are designed around).
      '--window-size=1280,900',
      'about:blank',
    ], { stdio: 'ignore' });
    if (!(await waitForCdp(cdpPort, 30000))) throw Object.assign(new Error(`Chrome CDP endpoint did not come up on port ${cdpPort}`), { harness: true });
    browser = await chromium.connectOverCDP(`http://localhost:${cdpPort}`);
    const ctx = browser.contexts()[0] || (await browser.newContext());
    fs.mkdirSync(SHOT_DIR, { recursive: true });

    const page = await ctx.newPage();
    page.setDefaultTimeout(60000);
    // One net for the create page: every non-loopback request aborted and
    // recorded. The E2E itself never depends on an external host.
    const nonLoopback = [];
    const blocked = [];
    const isLoopback = (u) => {
      let x;
      try { x = new URL(u); } catch { return false; }
      return (x.protocol === 'http:' || x.protocol === 'https:')
        && (x.hostname === 'localhost' || x.hostname === '127.0.0.1')
        && x.port === String(servePort);
    };
    page.on('request', (r) => {
      const u = r.url();
      if (/^(about|data|blob):/.test(u)) return;
      if (!isLoopback(u)) nonLoopback.push(u);
    });
    await page.route('**/*', async (route) => {
      const u = route.request().url();
      if (/^(about|data|blob):/.test(u) || isLoopback(u)) { await route.continue().catch(() => {}); return; }
      blocked.push(u);
      await route.abort().catch(() => {});
    });

    // 4. The create page: typed coordinates, a NON-default size first, then the
    // 800 preset -- so the preset is a real change, not a no-op.
    await page.goto(`http://127.0.0.1:${servePort}/__viewer/create.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await waitFor(() => page.evaluate(() => !!document.querySelector('#map canvas')), 30000, '#map canvas on the create page');
    await page.fill('#lat-input', '3.1478');
    await page.fill('#lon-input', '101.6937');
    await page.click('#coords-apply');
    await waitFor(() => page.evaluate(() => {
      const el = document.getElementById('readout-location');
      return !!el && el.textContent.includes('3.147800') && el.textContent.includes('101.693700');
    }), 10000, 'the coordinate readout');
    await page.fill('#width-input', '1200');
    await page.fill('#height-input', '900');
    await page.click('#size-apply');
    await waitFor(() => page.evaluate(() => (document.getElementById('readout-window') || {}).textContent === 'Window: 1200 × 900 m'), 10000, 'the 1200 x 900 readout');
    await page.click('#preset-800');
    const presetState = await waitFor(() => page.evaluate(() => {
      const text = (document.getElementById('readout-window') || {}).textContent;
      const pressed = (document.getElementById('preset-800') || {}).getAttribute ? document.getElementById('preset-800').getAttribute('aria-pressed') : null;
      return text === 'Window: 800 × 800 m' && pressed === 'true' ? { text, pressed } : null;
    }), 10000, 'the 800 x 800 preset to apply (readout + aria-pressed)');
    await waitFor(() => page.evaluate(() => {
      const b = document.getElementById('create-world');
      return !!b && b.disabled === false;
    }), 10000, '#create-world enabled');

    // 5. POST capture: the exact body the page sent, not what it should send.
    const responsePromise = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/__jobs' && r.status() === 202, { timeout: 60000 });
    await page.click('#create-world');
    const response = await responsePromise;
    const postDataText = response.request().postData();
    let postBody = null;
    try { postBody = JSON.parse(postDataText); } catch { postBody = null; }
    evidence.postBody = postBody;
    if (!postBody || !deepEqual(postBody, POST_BODY_EXPECTED)) {
      throw new Error(`POST /__jobs body mismatch: expected ${JSON.stringify(POST_BODY_EXPECTED)}, got ${JSON.stringify(postDataText)}`);
    }
    const responseJson = await response.json().catch(() => null);
    const jobId = responseJson && typeof responseJson.id === 'string' ? responseJson.id : (responseJson && responseJson.job && typeof responseJson.job.id === 'string' ? responseJson.job.id : null);
    if (!jobId || !JOB_ID_RE.test(jobId)) throw new Error(`the 202 response carries no grammar-valid job id: ${JSON.stringify(responseJson)}`);

    // 6. The progress poller: every 2 s, until terminal.
    const primaryPoll = await pollJob(servePort, jobId, 'primary');
    const primaryStatus = primaryPoll.status;
    const primaryTimeline = buildTimeline(primaryPoll.samples);
    if (primaryStatus.state !== 'done') {
      const err = primaryStatus.error ? JSON.stringify(primaryStatus.error) : 'no error payload';
      throw new Error(`primary job ${jobId} ended ${primaryStatus.state} at stage ${primaryStatus.stage}: ${err}`);
    }
    const pin = primaryStatus.result && primaryStatus.result.pin;
    const pinErr = pinProblem(pin);
    if (pinErr) throw new Error(`the done job's pin is unusable: ${pinErr}`);
    const pinDir = path.join(EXTRACT, pin);
    evidence.job = {
      id: jobId,
      pin,
      world: primaryStatus.result && primaryStatus.result.world,
      state: primaryStatus.state,
      stages: primaryTimeline.stageTransitions,
      elapsedMs: primaryStatus.elapsedMs,
      outDir: primaryStatus.outDir,
    };
    primary = { id: jobId, status: primaryStatus, timeline: primaryTimeline };

    // 7. Census rendered in the DOM vs the job status result.
    await page.waitForSelector('#census-block:not([hidden])', { timeout: 60000 });
    const censusHtml = await page.evaluate(() => (document.getElementById('census-list') || {}).innerHTML || '');
    const censusParsed = parseCensusDom(censusHtml);
    const censusStatus = primaryStatus.result.census || {};
    const buildingsMatch = censusParsed.pairs.Buildings === String(censusStatus.buildings);
    const roadsMatch = censusParsed.pairs.Roads === String(censusStatus.roads);
    const censusShown = Object.prototype.hasOwnProperty.call(censusParsed.pairs, 'Buildings')
      && Object.prototype.hasOwnProperty.call(censusParsed.pairs, 'Height fallback');
    const censusMatchesStatus = buildingsMatch && roadsMatch;
    evidence.census = {
      dom: censusParsed.pairs,
      status: { buildings: censusStatus.buildings, roads: censusStatus.roads },
      matches: censusMatchesStatus,
      domProblems: censusParsed.problems,
    };

    // 8. The pin is fresh (did not exist before) and its dir exists.
    const freshPin = !pinsBefore.includes(pin) && fs.existsSync(pinDir);

    await page.screenshot({ path: path.join(SHOT_DIR, 'create-done.png') }).catch(() => {});

    // 9. Open the viewer from the page's own link (?pin&root=creation).
    const [viewerPage] = await Promise.all([
      ctx.waitForEvent('page', { timeout: 60000 }),
      page.click('#open-viewer'),
    ]);
    let viewerReady = null;
    const viewerDeadline = Date.now() + 60000;
    while (Date.now() < viewerDeadline) {
      viewerReady = await viewerPage.evaluate(() => window.__viewerReady || null).catch(() => null);
      if (viewerReady && viewerReady.loaded === true) break;
      await sleep(500);
    }
    const viewerUrl = viewerPage.url();
    const manifestCounts = manifestCountsOf(pin);
    const viewerCounts = viewerReady && viewerReady.counts ? viewerReady.counts : null;
    const countsMatch = !!viewerCounts && ['buildings', 'roads', 'water'].every((k) => viewerCounts[k] === manifestCounts[k]);
    const viewerShowsNewPin = !!viewerReady && viewerReady.loaded === true && viewerReady.pin === pin && countsMatch;
    evidence.viewer = { url: viewerUrl, loaded: !!(viewerReady && viewerReady.loaded === true), pin: viewerReady ? viewerReady.pin : null, counts: viewerCounts, manifestCounts, countsMatch };
    await viewerPage.screenshot({ path: path.join(SHOT_DIR, 'viewer-new-pin.png') }).catch(() => {});
    await viewerPage.close().catch(() => {});

    // 10. Deploy from the page, then check the deployed tree against the census.
    await page.waitForSelector('#deploy-button:not([disabled])', { timeout: 60000 });
    await page.click('#deploy-button');
    const deployState = await waitFor(() => page.evaluate(() => {
      const st = document.getElementById('deploy-status');
      const hint = document.getElementById('launch-hint');
      if (!st || st.dataset.state !== 'deployed') return null;
      if (!hint || hint.hidden !== false) return null;
      return { status: st.dataset.state, statusText: st.textContent };
    }), 240000, '#deploy-status[data-state="deployed"] and the launch hint');
    const launch = await page.evaluate(() => ({
      serve: (document.getElementById('launch-serve') || {}).textContent || '',
      open: (document.getElementById('launch-open') || {}).textContent || '',
      hintVisible: (document.getElementById('launch-hint') || {}).hidden === false,
    }));
    const deployedWorldDir = path.join(BUILD, 'maps', WORLD);
    const treeHashes = {};
    for (const name of ['map.json', 'landuse.png', 'minimap.png']) {
      const abs = path.join(deployedWorldDir, name);
      treeHashes[name] = fs.existsSync(abs) ? sha256File(abs) : null;
    }
    const censusOutputs = censusStatus.outputs || null;
    const identityMatch = !!(censusOutputs && treeHashes['map.json'] && treeHashes['map.json'] === censusOutputs['map.json']);
    const deployed = deployState.status === 'deployed';
    const launchHintShown = launch.hintVisible && launch.serve.includes('builds/creation') && launch.open.includes('?map=putrajaya_test');
    evidence.deploy = { status: deployState.status, statusText: deployState.statusText, launchServe: launch.serve, launchOpen: launch.open, treeHashes, censusOutputs, identityMatch };
    await page.screenshot({ path: path.join(SHOT_DIR, 'deployed.png') }).catch(() => {});

    // 10b. The progress fallback: when the primary job was under two minutes,
    // ONE full-Putrajaya-window job is submitted through the API and sampled
    // the same way. It runs AFTER the deploy so the shared world dir cannot
    // invalidate the deploy identity. The decision is the pure predicate.
    if (needsProgressFallback(primaryStatus.elapsedMs)) {
      const fbId = await submitJobApi(servePort, { kind: 'world', world: WORLD, center: [FALLBACK_CENTER.lat, FALLBACK_CENTER.lon], bbox: [FALLBACK_SIZE[0], FALLBACK_SIZE[1]] });
      const fbPoll = await pollJob(servePort, fbId, 'fallback');
      if (fbPoll.status.state !== 'done') {
        const err = fbPoll.status.error ? JSON.stringify(fbPoll.status.error) : 'no error payload';
        throw new Error(`fallback job ${fbId} ended ${fbPoll.status.state} at stage ${fbPoll.status.stage}: ${err}`);
      }
      const fbTimeline = buildTimeline(fbPoll.samples);
      fallback = {
        jobId: fbId,
        world: WORLD,
        location: { lat: FALLBACK_CENTER.lat, lon: FALLBACK_CENTER.lon, w: FALLBACK_SIZE[0], h: FALLBACK_SIZE[1] },
        samples: fbPoll.samples,
        stageTransitions: fbTimeline.stageTransitions,
        final: fbTimeline.final,
        elapsedMs: fbPoll.status.elapsedMs,
        reason: `the primary job finished in ${primaryStatus.elapsedMs} ms, under the ${MULTI_MINUTE_THRESHOLD_MS} ms threshold; the full Putrajaya window is recorded as the fallback`,
      };
    }
    // The MEASURED multi-minute boolean -- no longer a requirement (see
    // RESCOPE_REASON): true only when a recorded job really exceeded the threshold.
    multiMinute = primaryStatus.elapsedMs >= MULTI_MINUTE_THRESHOLD_MS
      || !!(fallback && fallback.elapsedMs >= MULTI_MINUTE_THRESHOLD_MS);

    // 11. Boot + drive on the deployed build (the browser/server above close first).
    await browser.close().catch(() => {});
    browser = null;
    killTree(chromeProc);
    chromeProc = null;
    if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    await new Promise((r) => { server.close(() => r()); setTimeout(r, 2000).unref?.(); });
    server = null;

    const boot = await verify(BUILD, { scenario: 'boot', mapName: WORLD, deadlineMs: 600000 });
    const drive = await verify(BUILD, { scenario: 'drive', mapName: WORLD, deadlineMs: 600000 });
    evidence.boot = { verdict: boot.verdict, markers: boot.markers || {}, errors: boot.errors || [], screenshots: boot.screenshots || [], durationMs: boot.durationMs };
    evidence.drive = { verdict: drive.verdict, markers: drive.markers || {}, errors: drive.errors || [], screenshots: drive.screenshots || [], durationMs: drive.durationMs };

    // 12. Putrajaya after the whole run: every file byte-identical.
    const putrajayaAfter = snapshotTree(PUTRAJAYA_DIR);
    const activeShaAfter = fs.existsSync(activeJsonPath) ? sha256File(activeJsonPath) : null;
    evidence.putrajaya = {
      activeJsonSha256Before: activeShaBefore,
      activeJsonSha256After: activeShaAfter,
      filesBefore: putrajayaBefore.size,
      filesAfter: putrajayaAfter.size,
      firstChange: firstSnapshotChange(putrajayaBefore, putrajayaAfter),
      unchanged: firstSnapshotChange(putrajayaBefore, putrajayaAfter) === null && activeShaBefore === activeShaAfter,
    };

    // 13. The progress document (the PROOF-04 evidence) is built BEFORE the
    // markers so progressTimeline judges the exact artifact that is written.
    const progressDoc = {
      pollIntervalMs: POLL_INTERVAL_MS,
      thresholdMs: MULTI_MINUTE_THRESHOLD_MS,
      multiMinuteRequired: false,
      rescopeReason: RESCOPE_REASON,
      job: {
        jobId: primary.id,
        world: WORLD,
        location: { lat: CENTER.lat, lon: CENTER.lon, w: SIZE[0], h: SIZE[1] },
        samples: primary.timeline.samples,
        stageTransitions: primary.timeline.stageTransitions,
        final: primary.timeline.final,
        elapsedMs: primary.status.elapsedMs,
      },
      fallback,
      multiMinute,
    };
    evidence.measuredDurations = {
      primaryJobMs: primary.status.elapsedMs,
      fallbackJobMs: fallback ? fallback.elapsedMs : null,
      multiMinute,
      pollIntervalMs: POLL_INTERVAL_MS,
    };

    // 14. The twelve markers (progressTimeline = the re-scoped PROOF-04 contract).
    const distinctStages = primaryTimeline.stageTransitions.map((s) => s.stage);
    evidence.markers = {
      jobDone: primaryStatus.state === 'done',
      freshPin,
      censusShown,
      censusMatchesStatus,
      viewerShowsNewPin,
      deployed,
      launchHintShown,
      bootPass: boot.verdict === 'PASS',
      drivePass: drive.verdict === 'PASS',
      progressStages: distinctStages.length >= 3 && distinctStages.includes('generate'),
      progressTimeline: progressProblems(progressDoc).length === 0,
      putrajayaUntouched: evidence.putrajaya.unchanged,
    };
  } finally {
    process.removeListener('SIGINT', onSignal);
    process.removeListener('SIGTERM', onSignal);
    try { if (browser) await browser.close(); } catch { /* already gone */ }
    try { if (chromeProc) killTree(chromeProc); } catch { /* already gone */ }
    try { if (server) { if (typeof server.closeAllConnections === 'function') server.closeAllConnections(); server.close(); } } catch { /* already closed */ }
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch { /* best effort */ }
  }

  // 15. Write the three evidence files (validated first).
  const out = finish();
  const problems = [...validateArtifactShape(out), ...validateArtifactShape(progressDoc)];
  if (problems.length) throw new Error(`artifact shape invalid: ${problems.join('; ')}`);
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  fs.writeFileSync(path.join(ARTIFACT_DIR, '22-E2E.json'), JSON.stringify(out, null, 2) + '\n');
  fs.writeFileSync(path.join(ARTIFACT_DIR, '22-PROGRESS.json'), JSON.stringify(progressDoc, null, 2) + '\n');
  fs.writeFileSync(path.join(ARTIFACT_DIR, '22-E2E.md'), renderMarkdown(out, progressDoc));
  return out;
}

// ---------------------------------------------------------------------------
// --from-artifacts: re-evaluate the RECORDED evidence under the current
// contract without re-running the E2E. Every measurement (samples, durations,
// hashes) is read verbatim; only the interpretation fields are recomputed.
// --rewrite updates the two artifacts (and the markdown) to the re-scoped
// contract, preserving every measurement.
// ---------------------------------------------------------------------------
function fromArtifacts({ rewrite = false } = {}) {
  const e2ePath = path.join(ARTIFACT_DIR, '22-E2E.json');
  const progressPath = path.join(ARTIFACT_DIR, '22-PROGRESS.json');
  const e2e = JSON.parse(fs.readFileSync(e2ePath, 'utf8'));
  const progress = JSON.parse(fs.readFileSync(progressPath, 'utf8'));
  const progressProblemList = progressProblems(progress);
  const stored = e2e.markers || {};
  const markers = {};
  for (const key of MARKER_ORDER) {
    if (key === 'progressTimeline') markers[key] = progressProblemList.length === 0;
    else if (Object.prototype.hasOwnProperty.call(stored, key)) markers[key] = stored[key];
  }
  const ok = Object.values(markers).every((v) => v === true);
  let rewritten = false;
  if (rewrite && progressProblemList.length === 0) {
    progress.multiMinuteRequired = false;
    progress.rescopeReason = RESCOPE_REASON;
    const updated = {
      ...e2e,
      ok,
      verdict: ok ? 'PASS' : 'FAIL',
      markers,
      multiMinute: progress.multiMinute,
      multiMinuteRequired: false,
      rescopeReason: RESCOPE_REASON,
      measuredDurations: {
        primaryJobMs: progress.job.elapsedMs,
        fallbackJobMs: progress.fallback ? progress.fallback.elapsedMs : null,
        multiMinute: progress.multiMinute,
        pollIntervalMs: progress.pollIntervalMs,
      },
    };
    const shape = [...validateArtifactShape(updated), ...validateArtifactShape(progress)];
    if (shape.length) throw new Error(`artifact shape invalid: ${shape.join('; ')}`);
    fs.writeFileSync(e2ePath, JSON.stringify(updated, null, 2) + '\n');
    fs.writeFileSync(progressPath, JSON.stringify(progress, null, 2) + '\n');
    fs.writeFileSync(path.join(ARTIFACT_DIR, '22-E2E.md'), renderMarkdown(updated, progress));
    rewritten = true;
  }
  const out = {
    ok,
    verdict: ok ? 'PASS' : 'FAIL',
    mode: 'from-artifacts',
    artifacts: ['22-E2E.json', '22-PROGRESS.json'],
    markers,
    progress: {
      pollIntervalMs: progress.pollIntervalMs,
      primaryJobMs: progress.job.elapsedMs,
      fallbackJobMs: progress.fallback ? progress.fallback.elapsedMs : null,
      multiMinute: progress.multiMinute,
      multiMinuteRequired: false,
      stages: (progress.job.stageTransitions || []).map((s) => s.stage),
      problems: progressProblemList,
    },
    previousMultiMinuteJob: Object.prototype.hasOwnProperty.call(stored, 'multiMinuteJob') ? stored.multiMinuteJob : null,
    rewritten,
  };
  console.log(JSON.stringify(out));
  return ok ? 0 : 1;
}

// The concise human record: stage table, census, viewer, deploy, boot/drive,
// Putrajaya hash line and the rendered progress excerpt.
function renderMarkdown(e2e, progress) {
  const lines = [];
  const L = (s = '') => lines.push(s);
  L('# Phase 22 E2E record');
  L();
  L(`- **Verdict:** ${e2e.verdict} (${Object.entries(e2e.markers || {}).map(([k, v]) => `${k}=${v}`).join(', ')})`);
  L(`- **Location:** ${e2e.location.lat}, ${e2e.location.lon} at ${e2e.location.w} × ${e2e.location.h} m (world ${WORLD})`);
  L(`- **Duration:** ${e2e.durationMs} ms`);
  L();
  L('## Job');
  L();
  L(`- id: \`${e2e.job.id}\``);
  L(`- pin: \`${e2e.job.pin}\``);
  L(`- state: ${e2e.job.state} · elapsed: ${e2e.job.elapsedMs} ms · out: \`${e2e.job.outDir}\``);
  L(`- POST body (read back from the request): \`${JSON.stringify(e2e.postBody)}\``);
  L();
  L('| stage | first seen (ms) | job elapsed (ms) |');
  L('|---|---|---|');
  for (const s of e2e.job.stages) L(`| ${s.stage} | ${s.firstSeenAtMs} | ${s.elapsedMs} |`);
  L();
  L('## Census (DOM vs status)');
  L();
  L(`- DOM: ${JSON.stringify(e2e.census.dom)}`);
  L(`- status: ${JSON.stringify(e2e.census.status)} · matches: ${e2e.census.matches}`);
  L();
  L('## Viewer');
  L();
  L(`- url: ${e2e.viewer.url}`);
  L(`- pin: ${e2e.viewer.pin} · counts: ${JSON.stringify(e2e.viewer.counts)} · manifest: ${JSON.stringify(e2e.viewer.manifestCounts)} · match: ${e2e.viewer.countsMatch}`);
  L();
  L('## Deploy');
  L();
  L(`- status: ${e2e.deploy.status}`);
  L(`- launch: \`${e2e.deploy.launchServe}\` → ${e2e.deploy.launchOpen}`);
  L(`- tree hashes: ${JSON.stringify(e2e.deploy.treeHashes)}`);
  L(`- census outputs: ${JSON.stringify(e2e.deploy.censusOutputs)}`);
  L(`- identity match (deployed map.json == census output): ${e2e.deploy.identityMatch}`);
  L();
  L('## Boot / drive on builds/creation');
  L();
  L(`- boot: ${e2e.boot.verdict} in ${e2e.boot.durationMs} ms · markers: ${JSON.stringify(e2e.boot.markers)}`);
  L(`- drive: ${e2e.drive.verdict} in ${e2e.drive.durationMs} ms · markers: ${JSON.stringify(e2e.drive.markers)}`);
  L();
  L('## Putrajaya');
  L();
  L(`- active.json sha256: ${e2e.putrajaya.activeJsonSha256Before} → ${e2e.putrajaya.activeJsonSha256After}`);
  L(`- files: ${e2e.putrajaya.filesBefore} → ${e2e.putrajaya.filesAfter} · first change: ${e2e.putrajaya.firstChange} · unchanged: ${e2e.putrajaya.unchanged}`);
  L();
  L('## Progress excerpt (PROOF-04)');
  L();
  L(`Polled GET /__jobs/<id> every ${progress.pollIntervalMs} ms (threshold ${progress.thresholdMs} ms).`);
  L();
  for (const job of [progress.job, progress.fallback].filter(Boolean)) {
    L(`### ${job === progress.job ? 'primary' : 'fallback'} ${job.jobId}`);
    L();
    if (job.reason) L(`Fallback reason: ${job.reason}.`);
    L(`Location ${job.location.lat}, ${job.location.lon} at ${job.location.w} × ${job.location.h} m · final ${JSON.stringify(job.final)} · elapsed ${job.elapsedMs} ms · samples ${job.samples.length}.`);
    L();
    L('| stage | first seen (ms) | job elapsed (ms) |');
    L('|---|---|---|');
    for (const s of job.stageTransitions) L(`| ${s.stage} | ${s.firstSeenAtMs} | ${s.elapsedMs} |`);
    L();
  }
  L(`multiMinute (measured): **${progress.multiMinute}** · multiMinuteRequired: **${progress.multiMinuteRequired === false ? 'false' : 'true (not recorded)'}**`);
  if (progress.rescopeReason) {
    L();
    L('### PROOF-04 re-scope (recorded decision)');
    L();
    L(progress.rescopeReason);
  }
  L();
  return lines.join('\n');
}

(async () => {
  if (SELF_CHECK) {
    process.exitCode = selfCheck();
    return;
  }
  if (process.argv.includes('--from-artifacts')) {
    process.exitCode = fromArtifacts({ rewrite: process.argv.includes('--rewrite') });
    return;
  }
  let out;
  try {
    out = await run();
  } catch (e) {
    if (e && e.harness === true) {
      console.error('HARNESS ERROR:', e.message);
      process.exit(2);
    }
    console.log(JSON.stringify({ ok: false, verdict: 'FAIL', mode: 'run', failures: [String(e && e.message ? e.message : e)] }));
    process.exitCode = 1;
    return;
  }
  console.log(JSON.stringify(out));
  process.exitCode = out.ok ? 0 : 1;
})().catch((e) => {
  console.error('HARNESS ERROR:', e);
  process.exit(2);
});
