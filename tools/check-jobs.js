// check-jobs: the Phase 19 automated proof for the dev-only /__jobs control
// plane and the creation root (JOBS-01..04).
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
// Lifecycle fixtures (in-process manager, scripted spawn, fake req/res; no
// network, no osmium), each recorded as its own section:
//   argvTemplates      - the frozen bake/generate argv templates deep-equal and
//                        carry no flag token the template does not own.
//   queueSerialization - a second world is queued while the first runs, then
//                        runs; each spawn targets its own out dir.
//   duplicateWorld     - the same world while running → 409.
//   queueCap           - one running + MAX_QUEUE queued; the next → 429.
//   historyPrune       - after FINISHED_KEEP+1 terminal jobs the oldest id is
//                        404 and the newest FINISHED_KEEP are readable.
//   cancelTreeKill     - a real child + real grandchild: cancel kills the tree
//                        (tasklist poll), removes the world dir and the pin the
//                        job created, keeps a pre-existing pin, and restores
//                        active.json byte-identically.
//   cancelPinOnly      - a pin-only cancel leaves extract/ untouched.
//   cancelQueued       - a queued cancel does not disturb the running job.
//   cancelTerminal     - finished job → 409, unknown id → 404.
//   failedKeepsDirs    - a failed verb keeps its world dir, stage and exit code.
//   logRingCap         - 200 long stderr lines stay within 50 lines / 8192 bytes.
//   crossChunkLines    - lines split across chunks (incl. a multibyte char and
//                        CRLF) are complete, without \r or U+FFFD.
//   shutdownKills      - shutdown kills a real running child and is idempotent.
//   startupSweep       - stale .tmp-/.old- scratch is swept, worlds and pins kept.
//
// Any pre-existing mods/creation is moved aside for the run and restored in
// finally; the check leaves no creation output behind.
//
// Usage: node tools/check-jobs.js
// Exit codes: 0 pass, 1 a check failed, 2 harness error.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const process = require('node:process');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { spawn: realSpawn, execFileSync } = require('node:child_process');
const { serve } = require('../toolkit/lib/serve.js');
const { freePort } = require('../toolkit/lib/serve-contract.js');
const { createJobManager, buildArgv, constants: JOBS } = require('../toolkit/lib/jobs.js');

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

// ===========================================================================
// Lifecycle fixtures: drive the real createJobManager in-process with a
// scripted spawn and a fake req/res harness. Everything writes inside a temp
// sandbox; the only real processes are the ones a cancel/shutdown fixture must
// prove dead.
// ===========================================================================
const SANDBOX_PIN = 'sandboxpin';
const LIFECYCLE_PORT = 43117;

// ---- fake HTTP harness ----------------------------------------------------
function fakeReq({ method = 'GET', path: p, chunks = [], headers = {} } = {}) {
  const req = new EventEmitter();
  req.method = method;
  req.url = p;
  req.headers = {
    host: `127.0.0.1:${LIFECYCLE_PORT}`,
    'content-type': 'application/json',
    origin: `http://127.0.0.1:${LIFECYCLE_PORT}`,
    'sec-fetch-site': 'same-origin',
    ...headers,
  };
  req.socket = { remoteAddress: '127.0.0.1', localPort: LIFECYCLE_PORT };
  req.destroy = () => {};
  process.nextTick(() => {
    for (const c of chunks) req.emit('data', Buffer.isBuffer(c) ? c : Buffer.from(String(c)));
    req.emit('end');
  });
  return req;
}

function fakeRes() {
  let resolveDone;
  const done = new Promise((r) => (resolveDone = r));
  const res = {
    statusCode: 0,
    headers: {},
    body: '',
    headersSent: false,
    writeHead(status, headers) {
      this.statusCode = status;
      this.headers = headers || {};
      this.headersSent = true;
    },
    end(text) {
      if (text !== undefined) this.body += text;
      resolveDone({ status: this.statusCode, headers: this.headers, body: this.body });
    },
  };
  return { res, done };
}

async function call(mgr, opts) {
  const req = fakeReq(opts);
  const { res, done } = fakeRes();
  const urlObj = new URL(opts.path, `http://127.0.0.1:${LIFECYCLE_PORT}`);
  mgr.handle(req, res, urlObj.pathname, urlObj);
  const out = await done;
  try { out.json = JSON.parse(out.body); } catch { out.json = null; }
  return out;
}

const submitBody = (world, pin) => ({
  method: 'POST',
  path: '/__jobs',
  chunks: [JSON.stringify({ kind: 'world', pin, world })],
});

// ---- fake children --------------------------------------------------------
// No pid: killTree falls back to child.kill(), so a fake child can never make
// taskkill target an unrelated real pid. Real tree-kill is proven separately
// with real processes in cancelTreeKill / shutdownKills.
function fakeChild(run) {
  const child = new EventEmitter();
  child.pid = undefined;
  child.exitCode = null;
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  let closed = false;
  const finish = (code = 1) => {
    if (closed) return;
    closed = true;
    child.exitCode = code;
    child.stdout.end();
    child.stderr.end();
    setImmediate(() => child.emit('close', code, null));
  };
  child.kill = () => finish(1);
  run(child, finish);
  return child;
}

function makeSpawn(handler) {
  const calls = [];
  const spawnFn = (cmd, argv, opts) => {
    const record = { cmd, argv: argv.slice(), opts };
    calls.push(record);
    return handler(record, calls);
  };
  spawnFn.calls = calls;
  return spawnFn;
}

// Write the census-visible map.json when the spawn is a generate stage.
function mapWrite(sandbox, argv) {
  const i = argv.indexOf('--out');
  if (i < 0) return null;
  const outRel = argv[i + 1];
  if (!outRel.includes('overlay/maps')) return null;
  const outAbs = path.join(sandbox, outRel);
  fs.mkdirSync(outAbs, { recursive: true });
  fs.writeFileSync(path.join(outAbs, 'map.json'), JSON.stringify({ name: path.basename(outRel) }) + '\n');
  return outRel;
}

// A scripted stage child that succeeds after `delayMs`: a bake creates its pin
// (manifest + features) and reports it; a generate writes a census-valid
// map.json and reports ok.
function defaultHandler(sandbox, opts = {}) {
  const pin = opts.pin || 'auto-pin';
  return (record) => fakeChild((child, finish) => {
    const argv = record.argv;
    const delay = typeof opts.delayFor === 'function' ? opts.delayFor(argv) : (opts.delayMs || 0);
    setTimeout(() => {
      if (argv.includes('bake-extract')) {
        const pinDir = path.join(sandbox, 'mods', 'creation', 'extract', pin);
        fs.mkdirSync(pinDir, { recursive: true });
        fs.writeFileSync(path.join(pinDir, 'manifest.json'), '{}\n');
        fs.writeFileSync(path.join(pinDir, 'features.geojson'), '{"type":"FeatureCollection","features":[]}\n');
        child.stdout.write(JSON.stringify({ ok: true, pin }) + '\n');
        finish(0);
        return;
      }
      mapWrite(sandbox, argv);
      child.stdout.write(JSON.stringify({ ok: true }) + '\n');
      finish(0);
    }, delay);
  });
}

// ---- sandbox + polling helpers -------------------------------------------
async function withSandbox(fn) {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'gsd-jobs-'));
  const extract = path.join(sandbox, 'mods', 'creation', 'extract');
  fs.mkdirSync(path.join(extract, SANDBOX_PIN), { recursive: true });
  fs.writeFileSync(path.join(extract, SANDBOX_PIN, 'manifest.json'), '{}\n');
  fs.writeFileSync(path.join(extract, SANDBOX_PIN, 'features.geojson'), '{"type":"FeatureCollection","features":[]}\n');
  try {
    return await fn(sandbox, extract);
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function withManager(sandbox, spawnFn, fn) {
  const mgr = createJobManager({ spawn: spawnFn, repoRoot: sandbox });
  try {
    return await fn(mgr);
  } finally {
    try { mgr.shutdown(); } catch { /* idempotent */ }
  }
}

const dirsFor = (sandbox, world) => ({
  extractRoot: path.join(sandbox, 'mods', 'creation', 'extract'),
  worldDir: path.join(sandbox, 'mods', 'creation', 'overlay', 'maps', world),
});

async function waitForState(mgr, id, states, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    last = mgr.status(id);
    if (last && states.includes(last.state)) return last;
    await sleep(20);
  }
  return last;
}

async function pollUntil(pred, timeoutMs, intervalMs = 50) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (pred()) return true;
    await sleep(intervalMs);
  }
  return pred();
}

function pidAlive(pid) {
  if (!pid) return false;
  if (process.platform === 'win32') {
    try {
      const out = execFileSync('tasklist', ['/FI', `PID eq ${pid}`, '/NH'], { encoding: 'utf8', timeout: 5000 });
      return out.includes(String(pid));
    } catch {
      return false;
    }
  }
  try { process.kill(pid, 0); return true; } catch { return false; }
}

// ---- fixture: argv templates ---------------------------------------------
function argvTemplatesSection() {
  const center = [1.2345678, 103.4567891];
  const pinOnly = buildArgv({ kind: 'world', world: 'ampang', pin: 'p1' }, 'p1', REPO).argv;
  const centerWithPin = buildArgv({ kind: 'world', world: 'ampang', center, bbox: [800, 600] }, 'p1', REPO).argv;
  const bake = buildArgv({ kind: 'world', world: 'ampang', center, bbox: [800, 600] }, null, REPO).argv;
  const expected = {
    pinOnly: ['generate-world', '--from-pin', '--pin', 'mods/creation/extract/p1', '--out', 'mods/creation/overlay/maps/ampang'],
    centerWithPin: ['generate-world', '--pin', 'mods/creation/extract/p1', '--center', '1.234568,103.456789', '--bbox', '800x600', '--out', 'mods/creation/overlay/maps/ampang'],
    bake: ['bake-extract', '--center', '1.234568,103.456789', '--bbox', '800x600', '--out', 'mods/creation/extract'],
  };
  const eq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  const problems = [];
  if (!eq(pinOnly, expected.pinOnly)) problems.push(`pin-only argv ${JSON.stringify(pinOnly)}`);
  if (!eq(centerWithPin, expected.centerWithPin)) problems.push(`center+pin argv ${JSON.stringify(centerWithPin)}`);
  if (!eq(bake, expected.bake)) problems.push(`bake argv ${JSON.stringify(bake)}`);
  const allowed = new Set(['--from-pin', '--pin', '--center', '--bbox', '--out']);
  for (const argv of [pinOnly, centerWithPin, bake]) {
    for (const token of argv) {
      if (token.startsWith('--') && !allowed.has(token)) problems.push(`unexpected flag token ${token}`);
    }
  }
  return section('argvTemplates', problems.length === 0,
    problems.length ? problems.join('; ') : 'pin-only, center+pin and bake argv deep-equal the frozen templates; no extra flag tokens');
}

// ---- fixture: queue serialization ----------------------------------------
async function queueSerializationSection() {
  return withSandbox(async (sandbox) => {
    const spawnFn = makeSpawn(defaultHandler(sandbox, {
      delayFor: (argv) => (argv[argv.indexOf('--out') + 1].endsWith('/metro') ? 300 : 1200),
    }));
    return withManager(sandbox, spawnFn, async (mgr) => {
      const a = await call(mgr, submitBody('metro', SANDBOX_PIN));
      const b = await call(mgr, submitBody('ampang', SANDBOX_PIN));
      const problems = [];
      const aId = a.json && a.json.id;
      const bId = b.json && b.json.id;
      if (a.status !== 202) problems.push(`first submit → ${a.status} ${a.body.slice(0, 120)}`);
      if (b.status !== 202) problems.push(`second submit → ${b.status} ${b.body.slice(0, 120)}`);
      if (!b.json || b.json.state !== 'queued') problems.push(`second submission response state ${b.json && b.json.state} (expected queued)`);
      const bWhile = mgr.status(bId);
      if (!bWhile || bWhile.state !== 'queued') problems.push(`second job while the first runs: ${bWhile && bWhile.state} (expected queued)`);
      const aTerminal = await waitForState(mgr, aId, ['done', 'failed', 'cancelled'], 15000);
      if (!aTerminal || aTerminal.state !== 'done') problems.push(`first job terminal ${aTerminal && aTerminal.state}`);
      const bStarted = await waitForState(mgr, bId, ['running', 'done', 'failed', 'cancelled'], 15000);
      if (!bStarted || bStarted.state === 'queued') problems.push('second job never started after the first settled');
      const bTerminal = await waitForState(mgr, bId, ['done', 'failed', 'cancelled'], 15000);
      if (!bTerminal || bTerminal.state !== 'done') problems.push(`second job terminal ${bTerminal && bTerminal.state}`);
      const outs = spawnFn.calls
        .map((c) => c.argv[c.argv.indexOf('--out') + 1])
        .filter((o) => o && o.includes('overlay/maps'));
      const distinct = [...new Set(outs)];
      if (distinct.length !== 2) problems.push(`out dirs ${JSON.stringify(distinct)} (expected two distinct world dirs)`);
      return section('queueSerialization', problems.length === 0,
        problems.length ? problems.join('; ') : `second job queued while the first ran, then ran; out dirs ${distinct.join(', ')}`);
    });
  });
}

// ---- fixture: duplicate world --------------------------------------------
async function duplicateWorldSection() {
  return withSandbox(async (sandbox) => {
    const spawnFn = makeSpawn(defaultHandler(sandbox, { delayMs: 250 }));
    return withManager(sandbox, spawnFn, async (mgr) => {
      const first = await call(mgr, submitBody('metro', SANDBOX_PIN));
      const dup = await call(mgr, submitBody('metro', SANDBOX_PIN));
      const dupJson = dup.json || {};
      const ok = dup.status === 409 && /already queued or running/.test(String(dupJson.error));
      await waitForState(mgr, first.json.id, ['done', 'failed', 'cancelled'], 10000);
      return section('duplicateWorld', ok, `same world while running → ${dup.status} ${dupJson.error || ''}`);
    });
  });
}

// ---- fixture: queue cap ---------------------------------------------------
async function queueCapSection() {
  return withSandbox(async (sandbox) => {
    const spawnFn = makeSpawn(defaultHandler(sandbox, { delayMs: 1500 }));
    return withManager(sandbox, spawnFn, async (mgr) => {
      const first = mgr.submit({ kind: 'world', world: 'w0', pin: SANDBOX_PIN }, dirsFor(sandbox, 'w0'));
      const queued = [];
      for (let i = 1; i <= JOBS.MAX_QUEUE; i++) {
        queued.push(mgr.submit({ kind: 'world', world: `w${i}`, pin: SANDBOX_PIN }, dirsFor(sandbox, `w${i}`)));
      }
      const over = mgr.submit({ kind: 'world', world: 'wover', pin: SANDBOX_PIN }, dirsFor(sandbox, 'wover'));
      const problems = [];
      if (!first.ok) problems.push('first submit failed');
      if (queued.some((q) => !q.ok)) problems.push('a queued submit failed before the cap');
      if (over.ok || over.status !== 429) problems.push(`submit beyond the cap ${over.ok ? 'accepted' : over.status} (expected 429)`);
      for (const q of queued) {
        if (q.ok) await call(mgr, { method: 'POST', path: `/__jobs/${q.job.id}/cancel` });
      }
      await waitForState(mgr, first.job.id, ['done', 'failed', 'cancelled'], 10000);
      const stillQueued = mgr.list().filter((j) => j.state === 'queued').length;
      if (stillQueued !== 0) problems.push(`queue not drained: ${stillQueued} still queued`);
      return section('queueCap', problems.length === 0,
        problems.length ? problems.join('; ') : `one running + ${JOBS.MAX_QUEUE} queued accepted; the next submission → 429`);
    });
  });
}

// ---- fixture: history pruning -------------------------------------------
async function historyPruneSection() {
  return withSandbox(async (sandbox) => {
    const spawnFn = makeSpawn(defaultHandler(sandbox, { delayMs: 0 }));
    return withManager(sandbox, spawnFn, async (mgr) => {
      const ids = [];
      for (let i = 0; i <= JOBS.FINISHED_KEEP; i++) {
        const r = await call(mgr, submitBody('metro', SANDBOX_PIN));
        if (r.status !== 202) return section('historyPrune', false, `submit ${i} → ${r.status} ${r.body.slice(0, 120)}`);
        ids.push(r.json.id);
        const t = await waitForState(mgr, r.json.id, ['done', 'failed', 'cancelled'], 10000);
        if (!t || t.state !== 'done') return section('historyPrune', false, `job ${i} terminal ${t && t.state}`);
      }
      const oldest = await call(mgr, { method: 'GET', path: `/__jobs/${ids[0]}` });
      const newest = [];
      for (const id of ids.slice(1)) newest.push(await call(mgr, { method: 'GET', path: `/__jobs/${id}` }));
      const problems = [];
      if (oldest.status !== 404) problems.push(`oldest id → ${oldest.status} (expected 404)`);
      const bad = newest.findIndex((r) => r.status !== 200);
      if (bad >= 0) problems.push(`kept id ${bad + 1} → ${newest[bad].status} (expected 200)`);
      return section('historyPrune', problems.length === 0,
        problems.length ? problems.join('; ') : `${ids.length} terminal jobs: oldest → 404, newest ${JOBS.FINISHED_KEEP} readable`);
    });
  });
}

// ---- fixture: cancel kills the real tree --------------------------------
async function cancelTreeKillSection() {
  return withSandbox(async (sandbox, extract) => {
    const qPin = 'qpin';
    fs.mkdirSync(path.join(extract, qPin), { recursive: true });
    fs.writeFileSync(path.join(extract, qPin, 'manifest.json'), '{}\n');
    fs.writeFileSync(path.join(extract, qPin, 'features.geojson'), '{"type":"FeatureCollection","features":[]}\n');
    const pointerBytes = Buffer.from(JSON.stringify({ pin: qPin, manifestSha256: 'deadbeef' }) + '\n');
    fs.writeFileSync(path.join(extract, 'active.json'), pointerBytes);

    const newPin = 'newpin';
    const gpidFile = path.join(sandbox, 'grandchild.pid');
    const fixtureScript = path.join(sandbox, 'bake-fixture.js');
    fs.writeFileSync(fixtureScript, [
      "const { spawn } = require('node:child_process');",
      "const fs = require('node:fs');",
      "const path = require('node:path');",
      'const [extractDir, gpidFile, newPin] = process.argv.slice(2);',
      "const g = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore', windowsHide: true });",
      'const pinDir = path.join(extractDir, newPin);',
      'fs.mkdirSync(pinDir, { recursive: true });',
      "fs.writeFileSync(path.join(pinDir, 'manifest.json'), '{}\\n');",
      "fs.writeFileSync(path.join(pinDir, 'features.geojson'), '{\"type\":\"FeatureCollection\",\"features\":[]}\\n');",
      "fs.writeFileSync(path.join(extractDir, 'active.json'), JSON.stringify({ pin: newPin }) + '\\n');",
      'fs.writeFileSync(gpidFile, String(g.pid));',
      'setInterval(() => {}, 1000);',
      '',
    ].join('\n'));

    const spawnFn = makeSpawn((record) => {
      if (!record.argv.includes('bake-extract')) return fakeChild(() => {});
      return realSpawn(process.execPath, [fixtureScript, extract, gpidFile, newPin], {
        cwd: sandbox, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
      });
    });

    return withManager(sandbox, spawnFn, async (mgr) => {
      const sub = await call(mgr, {
        method: 'POST',
        path: '/__jobs',
        chunks: [JSON.stringify({ kind: 'world', world: 'metro', center: [3.0, 101.7], bbox: [800, 600] })],
      });
      if (sub.status !== 202) return section('cancelTreeKill', false, `submit → ${sub.status} ${sub.body.slice(0, 120)}`);
      const id = sub.json.id;
      const ready = await pollUntil(() => {
        if (!fs.existsSync(gpidFile)) return false;
        try { return JSON.parse(fs.readFileSync(path.join(extract, 'active.json'), 'utf8')).pin === newPin; } catch { return false; }
      }, 10000);
      if (!ready) return section('cancelTreeKill', false, 'fixture never flipped the pointer / recorded the grandchild pid');
      const gpid = Number(fs.readFileSync(gpidFile, 'utf8'));
      const aliveBefore = pidAlive(gpid);
      const worldDir = path.join(sandbox, 'mods', 'creation', 'overlay', 'maps', 'metro');
      const worldExisted = fs.existsSync(worldDir);
      const cancelRes = await call(mgr, { method: 'POST', path: `/__jobs/${id}/cancel` });
      const cancelJson = cancelRes.json || {};
      const terminal = await waitForState(mgr, id, ['cancelled'], 15000);
      const gone = await pollUntil(() => !pidAlive(gpid), 10000, 100);
      const problems = [];
      if (!aliveBefore) problems.push(`grandchild ${gpid} was not alive before cancel`);
      if (cancelRes.status !== 202 || cancelJson.cancelRequested !== true) problems.push(`cancel → ${cancelRes.status} ${JSON.stringify(cancelJson)}`);
      if (!terminal) problems.push('job never reached cancelled');
      if (!gone) problems.push(`grandchild ${gpid} still alive 10 s after cancel`);
      if (!worldExisted) problems.push('world dir did not exist before cancel');
      if (fs.existsSync(worldDir)) problems.push('world dir still exists after cancel');
      if (fs.existsSync(path.join(extract, newPin))) problems.push(`pin ${newPin} created by the job survived cancel`);
      if (!fs.existsSync(path.join(extract, qPin))) problems.push(`pre-existing pin ${qPin} was removed`);
      const after = fs.existsSync(path.join(extract, 'active.json')) ? fs.readFileSync(path.join(extract, 'active.json')) : null;
      if (!after || !after.equals(pointerBytes)) problems.push('active.json is not byte-identical to the pre-bake pointer');
      return section('cancelTreeKill', problems.length === 0,
        problems.length ? problems.join('; ')
          : `grandchild ${gpid} alive before, absent after; ${newPin} removed, ${qPin} kept, pointer byte-identical`);
    });
  });
}

// ---- fixture: cancel a pin-only job --------------------------------------
async function cancelPinOnlySection() {
  return withSandbox(async (sandbox, extract) => {
    let killCount = 0;
    const spawnFn = makeSpawn(() => fakeChild((child) => {
      const origKill = child.kill;
      // Delay the close so the deferred settle and the double cancel are
      // observable; count tree-kill invocations.
      child.kill = () => { killCount += 1; setTimeout(origKill, 20); };
    }));
    return withManager(sandbox, spawnFn, async (mgr) => {
      const before = fs.readdirSync(extract).sort();
      const beforeActive = fs.existsSync(path.join(extract, 'active.json')) ? fs.readFileSync(path.join(extract, 'active.json')) : null;
      const sub = await call(mgr, submitBody('metro', SANDBOX_PIN));
      const id = sub.json.id;
      const running = await waitForState(mgr, id, ['running', 'done', 'failed', 'cancelled'], 10000);
      const worldDir = path.join(sandbox, 'mods', 'creation', 'overlay', 'maps', 'metro');
      const worldExisted = fs.existsSync(worldDir);
      const cancelRes = await call(mgr, { method: 'POST', path: `/__jobs/${id}/cancel` });
      const mid = mgr.status(id);
      const cancelAgain = await call(mgr, { method: 'POST', path: `/__jobs/${id}/cancel` });
      const terminal = await waitForState(mgr, id, ['cancelled'], 10000);
      const after = fs.readdirSync(extract).sort();
      const afterActive = fs.existsSync(path.join(extract, 'active.json')) ? fs.readFileSync(path.join(extract, 'active.json')) : null;
      const problems = [];
      if (!running || running.state !== 'running') problems.push(`job did not reach running (${running && running.state})`);
      if (!worldExisted) problems.push('world dir did not exist while running');
      if (cancelRes.status !== 202) problems.push(`cancel → ${cancelRes.status}`);
      if (!mid || mid.state !== 'running') problems.push(`state ${mid && mid.state} immediately after cancel (expected running until close)`);
      if (cancelAgain.status !== 202) problems.push(`second cancel → ${cancelAgain.status} (expected 202)`);
      if (killCount !== 1) problems.push(`tree-kill invoked ${killCount} times (expected 1)`);
      if (!terminal) problems.push('job never reached cancelled');
      if (fs.existsSync(worldDir)) problems.push('world dir still exists after cancel');
      if (JSON.stringify(before) !== JSON.stringify(after)) problems.push(`extract listing changed: ${before} → ${after}`);
      if ((beforeActive === null) !== (afterActive === null) || (beforeActive && !beforeActive.equals(afterActive))) problems.push('active.json changed');
      return section('cancelPinOnly', problems.length === 0,
        problems.length ? problems.join('; ') : 'cancelled (settled on close), world dir removed, double cancel killed once, extract untouched');
    });
  });
}

// ---- fixture: cancel a queued job ---------------------------------------
async function cancelQueuedSection() {
  return withSandbox(async (sandbox) => {
    const spawnFn = makeSpawn((record) => fakeChild((child, finish) => {
      setTimeout(() => {
        mapWrite(sandbox, record.argv);
        child.stdout.write('{"ok":true}\n');
        finish(0);
      }, 800);
    }));
    return withManager(sandbox, spawnFn, async (mgr) => {
      const a = await call(mgr, submitBody('metro', SANDBOX_PIN));
      const b = await call(mgr, submitBody('ampang', SANDBOX_PIN));
      const aId = a.json.id;
      const bId = b.json.id;
      const bCancel = await call(mgr, { method: 'POST', path: `/__jobs/${bId}/cancel` });
      const aStatus = mgr.status(aId);
      const bStatus = mgr.status(bId);
      const aDone = await waitForState(mgr, aId, ['done', 'failed', 'cancelled'], 10000);
      await sleep(100);
      const bAfter = mgr.status(bId);
      const problems = [];
      if (bCancel.status !== 202 || !(bCancel.json && bCancel.json.state === 'cancelled')) problems.push(`queued cancel → ${bCancel.status} ${JSON.stringify(bCancel.json)}`);
      if (!aStatus || aStatus.state !== 'running') problems.push(`running job state ${aStatus && aStatus.state} disturbed by the queued cancel`);
      if (!bStatus || bStatus.state !== 'cancelled') problems.push(`queued job state ${bStatus && bStatus.state} (expected cancelled)`);
      if (!aDone || aDone.state !== 'done') problems.push(`first job terminal ${aDone && aDone.state}`);
      if (!bAfter || bAfter.state !== 'cancelled') problems.push(`cancelled job restarted: ${bAfter && bAfter.state}`);
      return section('cancelQueued', problems.length === 0,
        problems.length ? problems.join('; ') : 'queued job → 202 cancelled; running job kept running and finished');
    });
  });
}

// ---- fixture: cancel terminal / unknown ----------------------------------
async function cancelTerminalSection() {
  return withSandbox(async (sandbox) => {
    const spawnFn = makeSpawn(defaultHandler(sandbox, { delayMs: 0 }));
    return withManager(sandbox, spawnFn, async (mgr) => {
      const sub = await call(mgr, submitBody('metro', SANDBOX_PIN));
      const id = sub.json.id;
      await waitForState(mgr, id, ['done'], 10000);
      const terminal = await call(mgr, { method: 'POST', path: `/__jobs/${id}/cancel` });
      const unknown = await call(mgr, { method: 'POST', path: `/__jobs/${crypto.randomUUID()}/cancel` });
      const problems = [];
      if (terminal.status !== 409) problems.push(`terminal cancel → ${terminal.status} (expected 409)`);
      if (unknown.status !== 404) problems.push(`unknown cancel → ${unknown.status} (expected 404)`);
      return section('cancelTerminal', problems.length === 0,
        problems.length ? problems.join('; ') : 'finished job → 409, unknown id → 404');
    });
  });
}

// ---- fixture: failure keeps dirs and records the verb stage --------------
async function failedKeepsDirsSection() {
  return withSandbox(async (sandbox) => {
    const spawnFn = makeSpawn(() => fakeChild((child, finish) => {
      setTimeout(() => {
        child.stdout.write(JSON.stringify({ ok: false, verb: 'generate-world', stage: 'graph', error: 'boom' }) + '\n');
        finish(1);
      }, 10);
    }));
    return withManager(sandbox, spawnFn, async (mgr) => {
      const sub = await call(mgr, submitBody('metro', SANDBOX_PIN));
      const st = await waitForState(mgr, sub.json.id, ['done', 'failed', 'cancelled'], 10000);
      const worldDir = path.join(sandbox, 'mods', 'creation', 'overlay', 'maps', 'metro');
      const problems = [];
      if (!st || st.state !== 'failed') problems.push(`state ${st && st.state} (expected failed)`);
      if (st && st.stage !== 'generate:graph') problems.push(`stage ${st.stage} (expected generate:graph)`);
      if (st && st.exitCode !== 1) problems.push(`exitCode ${st.exitCode} (expected 1)`);
      if (st && (!st.error || typeof st.error.verb !== 'string' || st.error.stage !== 'graph' || st.error.message !== 'boom')) {
        problems.push(`error ${JSON.stringify(st.error)} (expected stage graph + message boom from the verb JSON)`);
      }
      if (!fs.existsSync(worldDir)) problems.push('failed job removed its world dir');
      return section('failedKeepsDirs', problems.length === 0,
        problems.length ? problems.join('; ') : 'failed with stage generate:graph and exitCode 1; world dir kept');
    });
  });
}

// ---- fixture: log ring bounds -------------------------------------------
async function logRingCapSection() {
  return withSandbox(async (sandbox) => {
    let mode = 'huge';
    const spawnFn = makeSpawn(() => fakeChild((child, finish) => {
      setTimeout(() => {
        if (mode === 'huge') child.stderr.write('y'.repeat(1024 * 1024) + '\n');
        else for (let i = 0; i < 200; i++) child.stderr.write('x'.repeat(100) + '\n');
        child.stdout.write(JSON.stringify({ ok: false, verb: 'generate-world', stage: 'graph', error: 'boom' }) + '\n');
        finish(1);
      }, 10);
    }));
    return withManager(sandbox, spawnFn, async (mgr) => {
      const problems = [];
      const hugeSub = await call(mgr, submitBody('metro', SANDBOX_PIN));
      const hugeSt = await waitForState(mgr, hugeSub.json.id, ['done', 'failed', 'cancelled'], 10000);
      const hugeTail = (hugeSt && hugeSt.logTail) || '';
      const hugeLines = hugeTail.split('\n').length;
      if (hugeLines !== 1) problems.push(`1 MiB line produced ${hugeLines} lines`);
      if ([...hugeTail].length > JOBS.MAX_LINE_CHARS) problems.push(`1 MiB line kept ${[...hugeTail].length} chars (cap ${JOBS.MAX_LINE_CHARS})`);
      mode = 'many';
      const manySub = await call(mgr, submitBody('metro', SANDBOX_PIN));
      const manySt = await waitForState(mgr, manySub.json.id, ['done', 'failed', 'cancelled'], 10000);
      const tail = (manySt && manySt.logTail) || '';
      const lineCount = tail.split('\n').length;
      const byteCount = Buffer.byteLength(tail, 'utf8');
      if (!(lineCount <= JOBS.LOG_TAIL_LINES && byteCount <= JOBS.LOG_TAIL_BYTES && tail.length > 0)) {
        problems.push(`200 lines → ${lineCount} lines / ${byteCount} bytes (caps ${JOBS.LOG_TAIL_LINES} / ${JOBS.LOG_TAIL_BYTES})`);
      }
      return section('logRingCap', problems.length === 0,
        problems.length ? problems.join('; ')
          : `1 MiB line truncated to ${[...hugeTail].length} chars; 200 lines → ${lineCount} lines / ${byteCount} bytes`);
    });
  });
}

// ---- fixture: cross-chunk lines, CRLF, multibyte -------------------------
async function crossChunkLinesSection() {
  return withSandbox(async (sandbox) => {
    const spawnFn = makeSpawn(() => fakeChild((child, finish) => {
      child.stderr.write('Jalan Amp');
      setTimeout(() => {
        child.stderr.write('ang\r\n');
        child.stderr.write(Buffer.from('caf'));
        child.stderr.write(Buffer.from([0xc3])); // first byte of é
        child.stderr.write(Buffer.from([0xa9])); // second byte
        child.stderr.write('\npartial-tail');
        child.stdout.write(JSON.stringify({ ok: false, verb: 'generate-world', stage: 'graph', error: 'boom' }) + '\n');
        finish(1);
      }, 10);
    }));
    return withManager(sandbox, spawnFn, async (mgr) => {
      const sub = await call(mgr, submitBody('metro', SANDBOX_PIN));
      const st = await waitForState(mgr, sub.json.id, ['done', 'failed', 'cancelled'], 10000);
      const tail = (st && st.logTail) || '';
      const problems = [];
      const occurrences = tail.split('Jalan Ampang').length - 1;
      if (occurrences !== 1) problems.push(`'Jalan Ampang' appears ${occurrences} times (expected 1)`);
      if (tail.includes('\r')) problems.push('tail contains a carriage return');
      if (tail.includes('\uFFFD')) problems.push('tail contains U+FFFD (a split multibyte char was corrupted)');
      if (!tail.includes('café')) problems.push(`tail lost the split multibyte line: ${JSON.stringify(tail)}`);
      if (!tail.includes('partial-tail')) problems.push('trailing unterminated line was not flushed');
      return section('crossChunkLines', problems.length === 0,
        problems.length ? problems.join('; ') : 'Jalan Ampang once, café intact, trailing partial line flushed, no \\r or U+FFFD');
    });
  });
}

// ---- fixture: shutdown kills a real child -------------------------------
async function shutdownKillsSection() {
  return withSandbox(async (sandbox) => {
    const pidFile = path.join(sandbox, 'idle.pid');
    const idleScript = path.join(sandbox, 'idle.js');
    fs.writeFileSync(idleScript,
      `require('node:fs').writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); setInterval(() => {}, 1000);\n`);
    const spawnFn = makeSpawn(() => realSpawn(process.execPath, [idleScript], {
      cwd: sandbox, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
    }));
    return withManager(sandbox, spawnFn, async (mgr) => {
      const sub = await call(mgr, submitBody('metro', SANDBOX_PIN));
      void sub;
      const ready = await pollUntil(() => fs.existsSync(pidFile), 10000);
      const childPid = ready ? Number(fs.readFileSync(pidFile, 'utf8')) : null;
      const alive = pidAlive(childPid);
      mgr.shutdown();
      mgr.shutdown(); // idempotent
      const gone = await pollUntil(() => !pidAlive(childPid), 10000, 100);
      const problems = [];
      if (!ready) problems.push('idle child never wrote its pid');
      if (!alive) problems.push('idle child was not alive before shutdown');
      if (!gone) problems.push(`child ${childPid} still alive 10 s after shutdown`);
      return section('shutdownKills', problems.length === 0,
        problems.length ? problems.join('; ') : `child ${childPid} alive before shutdown, gone after; shutdown idempotent`);
    });
  });
}

// ---- fixture: startup sweep ---------------------------------------------
async function startupSweepSection() {
  return withSandbox(async (sandbox) => {
    const creation = path.join(sandbox, 'mods', 'creation');
    const staleWorld = path.join(creation, 'overlay', 'maps', '.metro.tmp-99999');
    const stalePin = path.join(creation, 'extract', 'oldpin.tmp-99999');
    const world = path.join(creation, 'overlay', 'maps', 'metro');
    for (const d of [staleWorld, stalePin, world]) fs.mkdirSync(d, { recursive: true });
    const old = new Date(Date.now() - 3600 * 1000);
    fs.utimesSync(staleWorld, old, old);
    fs.utimesSync(stalePin, old, old);
    const spawnFn = makeSpawn(() => fakeChild(() => {}));
    const mgr = createJobManager({ spawn: spawnFn, repoRoot: sandbox });
    try {
      const problems = [];
      if (fs.existsSync(staleWorld)) problems.push('.metro.tmp-99999 survived the sweep');
      if (fs.existsSync(stalePin)) problems.push('oldpin.tmp-99999 survived the sweep');
      if (!fs.existsSync(world)) problems.push('a non-scratch world dir was swept');
      if (!fs.existsSync(path.join(creation, 'extract', SANDBOX_PIN))) problems.push('the seeded pin was swept');
      return section('startupSweep', problems.length === 0,
        problems.length ? problems.join('; ') : 'stale .tmp- scratch removed; worlds and pins kept');
    } finally {
      mgr.shutdown();
    }
  });
}

// ---- lifecycle runner ----------------------------------------------------
async function lifecycleSections() {
  const fixtures = [
    ['argvTemplates', argvTemplatesSection],
    ['queueSerialization', queueSerializationSection],
    ['duplicateWorld', duplicateWorldSection],
    ['queueCap', queueCapSection],
    ['historyPrune', historyPruneSection],
    ['cancelTreeKill', cancelTreeKillSection],
    ['cancelPinOnly', cancelPinOnlySection],
    ['cancelQueued', cancelQueuedSection],
    ['cancelTerminal', cancelTerminalSection],
    ['failedKeepsDirs', failedKeepsDirsSection],
    ['logRingCap', logRingCapSection],
    ['crossChunkLines', crossChunkLinesSection],
    ['shutdownKills', shutdownKillsSection],
    ['startupSweep', startupSweepSection],
  ];
  for (const [id, fn] of fixtures) {
    try {
      await fn();
    } catch (e) {
      section(id, false, `threw: ${e && e.message ? e.message : e}`);
    }
  }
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
    await lifecycleSections();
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
