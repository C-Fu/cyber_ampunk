// check-jobs: the Phase 19 automated proof for the dev-only /__jobs control
// plane and the creation root (JOBS-01, JOBS-02 tracer).
//
// Sections (all must pass):
//   jobsOff            - with --jobs absent: POST/GET /__jobs are ordinary
//                        404s and the document path still serves 200.
//   bindRefusal        - serve with --jobs refuses a non-loopback (or absent)
//                        --host before anything listens.
//   happyPath          - seed a pin into mods/creation/extract/phase19-fixture,
//                        submit a pin-only world job and poll it: running
//                        samples carry stage generate, a finite non-decreasing
//                        elapsedMs, an ISO stageStartedAt and a logTail string;
//                        the terminal state is done/done and the emitted
//                        map.json names the world.
//   creationMount      - /__creation/ serves the seeded pointer and features,
//                        404s the non-contracted manifest, and redirects the
//                        bare mount to the slash form.
//   putrajayaUntouched - the locked Putrajaya pointer, the three world
//                        outputs and the active pin tree are byte-identical
//                        before/after the job.
//
// Any pre-existing mods/creation is moved aside for the run and restored in
// finally; the check leaves no creation output behind.
//
// Usage: node tools/check-jobs.js
// Exit codes: 0 pass, 1 a check failed, 2 harness error.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const process = require('node:process');
const { serve } = require('../toolkit/lib/serve.js');
const { freePort } = require('../toolkit/lib/serve-contract.js');

const REPO = path.join(__dirname, '..');
const BUILD_DIR = path.join(REPO, 'builds', 'ampang');
const CREATION = path.join(REPO, 'mods', 'creation');
const PUTRAJAYA_EXTRACT = path.join(REPO, 'mods', 'putrajaya_test', 'extract');
const PUTRAJAYA_WORLD = path.join(REPO, 'mods', 'putrajaya_test', 'overlay', 'maps', 'putrajaya_test');
const LOCKED_WORLD_FILES = ['map.json', 'landuse.png', 'minimap.png'];
const FIXTURE_PIN = 'phase19-fixture';
const TEST_WORLD = 'putrajaya_test';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const sections = [];
function section(id, pass, detail) {
  sections.push({ id, pass: !!pass, detail: detail || '' });
  return !!pass;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function sha256File(abs) {
  return crypto.createHash('sha256').update(fs.readFileSync(abs)).digest('hex');
}

// One HTTP request; resolves (never rejects) with {status, headers, body}.
function request(port, method, rawPath, { headers = {}, body } = {}) {
  return new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port, path: rawPath, method, headers }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (d) => (text += d));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: text }));
    });
    req.on('error', (e) => resolve({ status: 0, headers: {}, body: String(e && e.message ? e.message : e), error: true }));
    if (body !== undefined) req.write(body);
    req.end();
  });
}

async function startServer({ jobs }) {
  const port = await freePort();
  const started = await serve(BUILD_DIR, String(port), '127.0.0.1', undefined, jobs ? true : undefined);
  if (!started.ok) throw new Error(`serve failed to start: ${started.error}`);
  return {
    port,
    jobs: started.jobs,
    close: () => new Promise((r) => {
      try { if (typeof started.server.closeAllConnections === 'function') started.server.closeAllConnections(); } catch { /* none */ }
      started.server.close(() => r());
      setTimeout(r, 2000).unref?.();
    }),
  };
}

// ---- jobsOff --------------------------------------------------------------
async function jobsOffSection() {
  const srv = await startServer({ jobs: false });
  try {
    const origin = `http://127.0.0.1:${srv.port}`;
    const post = await request(srv.port, 'POST', '/__jobs', {
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify({ kind: 'world', pin: FIXTURE_PIN, world: TEST_WORLD }),
    });
    const get = await request(srv.port, 'GET', '/__jobs');
    const root = await request(srv.port, 'GET', '/');
    return section('jobsOff', post.status === 404 && get.status === 404 && root.status === 200,
      `POST /__jobs → ${post.status}, GET /__jobs → ${get.status}, GET / → ${root.status} (all 404 for jobs paths, 200 for the document)`);
  } finally {
    await srv.close();
  }
}

// ---- bindRefusal ----------------------------------------------------------
async function bindRefusalSection() {
  const port = await freePort();
  const wildcard = await serve(BUILD_DIR, String(port), '0.0.0.0', undefined, true);
  const absent = await serve(BUILD_DIR, String(port), undefined, undefined, true);
  const refused = (r) => r.ok === false && /loopback/.test(String(r.error));
  return section('bindRefusal', refused(wildcard) && refused(absent),
    `--host 0.0.0.0 → ${wildcard.ok === false ? 'refused' : 'ACCEPTED'}, no --host → ${absent.ok === false ? 'refused' : 'ACCEPTED'} (both must name loopback)`);
}

// ---- Putrajaya snapshot (read-only) --------------------------------------
function snapshotPutrajaya() {
  const entries = new Map();
  const add = (abs) => {
    const rel = path.relative(REPO, abs).split(path.sep).join('/');
    const st = fs.statSync(abs);
    entries.set(rel, { size: st.size, sha256: sha256File(abs) });
  };
  add(path.join(PUTRAJAYA_EXTRACT, 'active.json'));
  for (const f of LOCKED_WORLD_FILES) add(path.join(PUTRAJAYA_WORLD, f));
  const activePin = JSON.parse(fs.readFileSync(path.join(PUTRAJAYA_EXTRACT, 'active.json'), 'utf8')).pin;
  const pinDir = path.join(PUTRAJAYA_EXTRACT, activePin);
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) walk(abs);
      else add(abs);
    }
  };
  walk(pinDir);
  return entries;
}

function firstSnapshotChange(before, after) {
  for (const [rel, rec] of before) {
    const now = after.get(rel);
    if (!now) return `${rel} (removed)`;
    if (now.size !== rec.size) return `${rel} (size ${rec.size} → ${now.size})`;
    if (now.sha256 !== rec.sha256) return `${rel} (sha256 ${rec.sha256.slice(0, 12)}… → ${now.sha256.slice(0, 12)}…)`;
  }
  for (const rel of after.keys()) if (!before.has(rel)) return `${rel} (added)`;
  return null;
}

// ---- happyPath + creationMount + putrajayaUntouched -----------------------
async function jobSections() {
  if (!fs.existsSync(path.join(PUTRAJAYA_EXTRACT, 'active.json'))) {
    throw new Error(`missing ${path.join(PUTRAJAYA_EXTRACT, 'active.json')} (Putrajaya extract not present)`);
  }
  const before = snapshotPutrajaya();
  const activePin = JSON.parse(fs.readFileSync(path.join(PUTRAJAYA_EXTRACT, 'active.json'), 'utf8')).pin;
  const sourcePinDir = path.join(PUTRAJAYA_EXTRACT, activePin);
  let backup = null;
  try {
    if (fs.existsSync(CREATION)) {
      backup = `${CREATION}.check-backup-${process.pid}`;
      fs.rmSync(backup, { recursive: true, force: true });
      fs.renameSync(CREATION, backup);
    }
    const fixtureDir = path.join(CREATION, 'extract', FIXTURE_PIN);
    fs.mkdirSync(fixtureDir, { recursive: true });
    fs.copyFileSync(path.join(sourcePinDir, 'manifest.json'), path.join(fixtureDir, 'manifest.json'));
    fs.copyFileSync(path.join(sourcePinDir, 'features.geojson'), path.join(fixtureDir, 'features.geojson'));
    fs.writeFileSync(path.join(CREATION, 'extract', 'active.json'), JSON.stringify({
      pin: FIXTURE_PIN,
      manifestSha256: sha256File(path.join(fixtureDir, 'manifest.json')),
    }, null, 2) + '\n');

    const srv = await startServer({ jobs: true });
    try {
      await happyPathSection(srv);
      await creationMountSection(srv);
    } finally {
      await srv.close();
    }
  } finally {
    fs.rmSync(CREATION, { recursive: true, force: true });
    if (backup && fs.existsSync(backup)) fs.renameSync(backup, CREATION);
  }
  const after = snapshotPutrajaya();
  const changed = firstSnapshotChange(before, after);
  section('putrajayaUntouched', changed === null,
    changed === null
      ? `${before.size} files (active.json, ${LOCKED_WORLD_FILES.join('/')}, active pin tree) byte-identical`
      : `CHANGED: ${changed}`);
}

async function happyPathSection(srv) {
  const origin = `http://127.0.0.1:${srv.port}`;
  const post = await request(srv.port, 'POST', '/__jobs', {
    headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ kind: 'world', pin: FIXTURE_PIN, world: TEST_WORLD }),
  });
  let submitted = null;
  try { submitted = JSON.parse(post.body); } catch { /* not JSON */ }
  const id = submitted && submitted.id;
  const submitOk = post.status === 202 && UUID_RE.test(String(id)) &&
    post.headers.location === `/__jobs/${id}` &&
    submitted.kind === 'world' && submitted.state === 'queued';
  if (!submitOk) {
    return section('happyPath', false, `POST /__jobs → ${post.status} ${post.body.slice(0, 200)} (expected 202 with a uuid id, Location and {kind:'world', state:'queued'})`);
  }

  const samples = [];
  let terminal = null;
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline) {
    const s = await request(srv.port, 'GET', `/__jobs/${id}`);
    if (s.status !== 200) break;
    const body = JSON.parse(s.body);
    samples.push(body);
    if (body.state === 'done' || body.state === 'failed' || body.state === 'cancelled') { terminal = body; break; }
    await sleep(250);
  }

  const problems = [];
  if (!samples.length) problems.push('no status sample was readable');
  if (!samples.some((s) => s.state === 'running' && s.stage === 'generate')) problems.push('no running sample with stage generate');
  let prevElapsed = -1;
  for (const s of samples) {
    if (s.state === 'running') {
      if (!Number.isFinite(s.elapsedMs)) problems.push(`non-finite elapsedMs: ${s.elapsedMs}`);
      else if (s.elapsedMs < prevElapsed) problems.push(`elapsedMs went backwards: ${prevElapsed} → ${s.elapsedMs}`);
      else prevElapsed = s.elapsedMs;
      if (typeof s.stageStartedAt !== 'string' || Number.isNaN(Date.parse(s.stageStartedAt))) problems.push(`stageStartedAt is not ISO: ${s.stageStartedAt}`);
    }
    if (typeof s.logTail !== 'string') problems.push(`logTail is not a string on a ${s.state} sample`);
  }
  if (!terminal) problems.push('no terminal state within 90 s');
  else if (terminal.state !== 'done' || terminal.stage !== 'done') problems.push(`terminal ${terminal.state}/${terminal.stage}${terminal.error ? ' ' + JSON.stringify(terminal.error) : ''} (expected done/done)`);

  const mapPath = path.join(CREATION, 'overlay', 'maps', TEST_WORLD, 'map.json');
  let mapName = null;
  try { mapName = JSON.parse(fs.readFileSync(mapPath, 'utf8')).name; } catch { /* absent */ }
  if (mapName !== TEST_WORLD) problems.push(`map.json name ${mapName} != ${TEST_WORLD}`);
  for (const f of ['landuse.png', 'minimap.png']) {
    if (!fs.existsSync(path.join(CREATION, 'overlay', 'maps', TEST_WORLD, f))) problems.push(`generated ${f} missing`);
  }
  if (!fs.existsSync(path.join(CREATION, 'overlay', 'generation-record.json'))) problems.push('generation-record.json missing inside the creation root');

  return section('happyPath', problems.length === 0,
    problems.length === 0
      ? `${samples.length} samples polled, terminal done/done, map.json name ${mapName}, ${samples.filter((s) => s.state === 'running').length} running samples`
      : problems.join('; '));
}

async function creationMountSection(srv) {
  const bare = await request(srv.port, 'GET', '/__creation');
  const pointer = await request(srv.port, 'GET', '/__creation/active.json');
  const features = await request(srv.port, 'GET', `/__creation/${FIXTURE_PIN}/features.geojson`);
  const manifest = await request(srv.port, 'GET', `/__creation/${FIXTURE_PIN}/manifest.json`);
  const noStore = (r) => String(r.headers['cache-control'] || '').includes('no-store');
  const ok = bare.status === 301 && bare.headers.location === '/__creation/' &&
    pointer.status === 200 && noStore(pointer) &&
    features.status === 200 && noStore(features) &&
    manifest.status === 404;
  return section('creationMount', ok,
    `/__creation → ${bare.status} ${bare.headers.location || ''}, active.json → ${pointer.status} (no-store ${noStore(pointer)}), features.geojson → ${features.status} (no-store ${noStore(features)}), manifest.json → ${manifest.status}`);
}

(async () => {
  const started = Date.now();
  if (!fs.existsSync(BUILD_DIR)) {
    console.error(`HARNESS ERROR: build dir not found: ${BUILD_DIR} (run: node toolkit/index.js deploy mods/ampang builds/ampang --map ampang)`);
    process.exit(2);
  }
  try {
    await jobsOffSection();
    await bindRefusalSection();
    await jobSections();
  } catch (e) {
    console.error('HARNESS ERROR:', e);
    process.exit(2);
  }
  const failures = sections.filter((s) => !s.pass).map((s) => `${s.id}: ${s.detail}`);
  const verdict = {
    ok: failures.length === 0,
    check: 'jobs',
    mode: 'run',
    sections,
    failures,
    durationMs: Date.now() - started,
  };
  console.log(JSON.stringify(verdict, null, 2));
  process.exit(verdict.ok ? 0 : 1);
})();
