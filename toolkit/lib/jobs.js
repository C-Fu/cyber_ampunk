// toolkit/lib/jobs.js: the dev-only /__jobs control plane for `toolkit serve`.
//
// Framing (stateless-serve reconciliation): this registry IS process state, but
// it is NOT map state - it is never consulted by the static path->file branch,
// so request-path resolution stays a pure function of the path. It is enabled
// only by `--jobs`, loopback-only, and every route under /__jobs is intercepted
// after the viewer mounts and before document resolution. Off by default: with
// `--jobs` absent, POST /__jobs is an ordinary 404 from the document branch.
//
// Security surface (this module is the only exec surface inside serve):
//   - the request body is read through a CLOSED own-key schema
//     (validateSubmission); the body is never spread or assigned anywhere;
//   - every spawned verb uses a FROZEN argv template (buildArgv) with only
//     typed, canonically re-serialized values substituted - the body can never
//     contribute a flag token or a path;
//   - every --pin/--out value is derived from the creation-root constants
//     below and containment-checked (containedUnder) before use;
//   - every /__jobs request passes checkRequestGuards (loopback remoteAddress,
//     loopback Host with the serving port, exact-match Origin, Sec-Fetch-Site,
//     JSON content type), and every response goes through ONE sendJson helper
//     (application/json + Cache-Control: no-store, never CORS headers).
//
// No side effects at require time.
const fs = require('node:fs');
const path = require('node:path');

const { WORLDS_SET } = require('./worlds.js');

// ---------------------------------------------------------------------------
// Creation-root constants: every job path is derived from these, never from a
// request value. The request body names a world/pin; it never carries a path.
// ---------------------------------------------------------------------------
const CREATION_REL = 'mods/creation';
const EXTRACT_REL = 'mods/creation/extract';
const worldMapRel = (w) => `mods/creation/overlay/maps/${w}`;

// 16 KiB is far more than the closed schema below can consume.
const MAX_BODY_BYTES = 16 * 1024;
const LOG_TAIL_LINES = 50;
const LOG_TAIL_BYTES = 8192;
const MAX_LINE_CHARS = 500;
const MAX_STDOUT_BYTES = 4 * 1024 * 1024;
const FINISHED_KEEP = 20;

// The world name is the deploy identity: one grammar, applied at submit time
// (after URL decoding - the body is already a parsed JSON string).
const WORLD_RE = /^[a-z][a-z0-9_]{2,31}$/;
const PIN_RE = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,79}$/;
// Win32 strips trailing dots/spaces and treats these device names specially, so
// they can never be a directory name even when the regex accepts them.
const RESERVED_WINDOWS_NAMES = new Set([
  'con', 'prn', 'aux', 'nul',
  'com1', 'com2', 'com3', 'com4', 'com5', 'com6', 'com7', 'com8', 'com9',
  'lpt1', 'lpt2', 'lpt3', 'lpt4', 'lpt5', 'lpt6', 'lpt7', 'lpt8', 'lpt9',
]);

const MIN_SIZE_M = 400;
const MAX_SIZE_M = 4000;
const MAX_AREA_M2 = 16000000;

const constants = {
  CREATION_REL,
  EXTRACT_REL,
  worldMapRel,
  MAX_BODY_BYTES,
  LOG_TAIL_LINES,
  LOG_TAIL_BYTES,
  MAX_LINE_CHARS,
  MAX_STDOUT_BYTES,
  FINISHED_KEEP,
  WORLD_RE,
  PIN_RE,
  RESERVED_WINDOWS_NAMES,
  MIN_SIZE_M,
  MAX_SIZE_M,
  MAX_AREA_M2,
};

const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

// ---------------------------------------------------------------------------
// Submission validation: closed OWN-key schema
//   { kind: "world", pin?: "<pin>", center?: [lat, lon], bbox?: [w, h], world }
// exactly one of pin or (center AND bbox). Returns {ok:true, value} with a
// freshly built normalized value (never the body itself) or {ok:false, error}.
// ---------------------------------------------------------------------------
const SUBMISSION_KEYS = new Set(['kind', 'pin', 'center', 'bbox', 'world']);

function validateSubmission(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'body must be a JSON object' };
  }
  // Own keys only - this also rejects __proto__/constructor/prototype when they
  // arrive as JSON keys (JSON.parse creates them as own data properties).
  for (const key of Object.getOwnPropertyNames(body)) {
    if (!SUBMISSION_KEYS.has(key)) return { ok: false, error: `unknown field: ${key}` };
  }

  if (!hasOwn(body, 'kind')) return { ok: false, error: 'missing field: kind' };
  if (body.kind !== 'world') return { ok: false, error: 'kind must be "world"' };

  if (!hasOwn(body, 'world')) return { ok: false, error: 'missing field: world' };
  const world = body.world;
  if (typeof world !== 'string' || !WORLD_RE.test(world)) {
    return { ok: false, error: 'world must match ^[a-z][a-z0-9_]{2,31}$' };
  }
  if (RESERVED_WINDOWS_NAMES.has(world.toLowerCase())) {
    return { ok: false, error: `world is a reserved Windows device name: ${world}` };
  }
  if (!WORLDS_SET.has(world)) {
    return { ok: false, error: `world is not in the frozen allowlist: ${world}` };
  }

  const hasPin = hasOwn(body, 'pin');
  const hasCenter = hasOwn(body, 'center');
  const hasBbox = hasOwn(body, 'bbox');
  if (hasPin === (hasCenter || hasBbox)) {
    // pin with center/bbox, or neither: exactly one shape is required.
    return { ok: false, error: 'exactly one of pin or (center and bbox) is required' };
  }

  const value = { kind: 'world', world };
  if (hasPin) {
    const pin = body.pin;
    if (typeof pin !== 'string' || !PIN_RE.test(pin) || pin.includes('..')) {
      return { ok: false, error: 'pin must match ^[A-Za-z0-9_][A-Za-z0-9_.-]{0,79}$ and contain no ".."' };
    }
    value.pin = pin;
    return { ok: true, value };
  }

  if (!hasCenter && hasBbox) return { ok: false, error: 'center is required with bbox' };
  if (hasCenter && !hasBbox) return { ok: false, error: 'bbox is required with center' };
  const center = body.center;
  if (!Array.isArray(center) || center.length !== 2 ||
      typeof center[0] !== 'number' || typeof center[1] !== 'number' ||
      !Number.isFinite(center[0]) || !Number.isFinite(center[1])) {
    return { ok: false, error: 'center must be [lat, lon] with two finite numbers' };
  }
  const lat = center[0];
  const lon = center[1];
  if (lat < -90 || lat > 90) return { ok: false, error: 'center lat must be within [-90, 90]' };
  if (lon < -180 || lon > 180) return { ok: false, error: 'center lon must be within [-180, 180]' };
  const bbox = body.bbox;
  if (!Array.isArray(bbox) || bbox.length !== 2 ||
      !Number.isInteger(bbox[0]) || !Number.isInteger(bbox[1])) {
    return { ok: false, error: 'bbox must be [w, h] with two finite integers' };
  }
  const w = bbox[0];
  const h = bbox[1];
  if (w < MIN_SIZE_M || w > MAX_SIZE_M || h < MIN_SIZE_M || h > MAX_SIZE_M) {
    return { ok: false, error: `bbox sides must be within [${MIN_SIZE_M}, ${MAX_SIZE_M}] metres` };
  }
  if (w * h > MAX_AREA_M2) return { ok: false, error: `bbox area must not exceed ${MAX_AREA_M2} m2` };
  value.center = [lat, lon];
  value.bbox = [w, h];
  return { ok: true, value };
}

// ---------------------------------------------------------------------------
// Filesystem containment: the deepest existing ancestor is realpathed, the
// not-yet-created remainder re-joined - so both sides work before the creation
// root exists. Windows compares case-insensitively (NTFS is case-preserving).
// ---------------------------------------------------------------------------
function realpathDeepest(p) {
  let cur = path.resolve(p);
  const rest = [];
  for (;;) {
    try {
      const real = fs.realpathSync.native(cur);
      return rest.length ? path.join(real, ...rest) : real;
    } catch {
      const parent = path.dirname(cur);
      if (parent === cur) return rest.length ? path.join(cur, ...rest) : cur;
      rest.unshift(path.basename(cur));
      cur = parent;
    }
  }
}

function containedUnder(root, p) {
  const fold = (x) => (process.platform === 'win32' ? x.toLowerCase() : x);
  const rel = path.relative(fold(realpathDeepest(root)), fold(realpathDeepest(p)));
  return rel === '' || (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep));
}

// Resolve a validated submission to server-derived dirs. The pin source must
// exist on disk; every derived dir must stay under the creation root.
function resolveSubmission(value, repoRoot) {
  const creationRoot = path.join(repoRoot, 'mods', 'creation');
  const extractRoot = path.join(repoRoot, 'mods', 'creation', 'extract');
  const worldDir = path.join(repoRoot, 'mods', 'creation', 'overlay', 'maps', value.world);
  if (path.basename(worldDir) !== value.world) {
    return { ok: false, error: 'world output dir basename does not match the world name' };
  }
  const dirs = { extractRoot, worldDir };
  if (value.pin) {
    const pinDir = path.join(extractRoot, value.pin);
    dirs.pinDir = pinDir;
    if (!fs.existsSync(path.join(pinDir, 'manifest.json')) || !fs.existsSync(path.join(pinDir, 'features.geojson'))) {
      return { ok: false, error: `pin not found under the creation extract root: ${value.pin}` };
    }
  }
  for (const [label, dir] of Object.entries(dirs)) {
    if (!containedUnder(creationRoot, dir)) {
      return { ok: false, error: `derived ${label} escapes the creation root: ${path.relative(repoRoot, dir)}` };
    }
  }
  return { ok: true, dirs };
}

// ---------------------------------------------------------------------------
// Frozen argv templates: the only variable slots are validated numbers and
// server-derived relative paths. `pin` is always a validated pin name (the
// submitted one, or the one a bake just reported).
// ---------------------------------------------------------------------------
function buildArgv(value, pin, repoRoot) {
  void repoRoot; // templates are relative to the repo cwd the child runs in
  const worldRel = worldMapRel(value.world);
  if (!pin) {
    if (!value.center) throw new Error('buildArgv: center/bbox or pin required');
    return {
      verb: 'bake-extract',
      argv: ['bake-extract',
        '--center', `${value.center[0].toFixed(6)},${value.center[1].toFixed(6)}`,
        '--bbox', `${value.bbox[0]}x${value.bbox[1]}`,
        '--out', EXTRACT_REL],
    };
  }
  if (value.center) {
    return {
      verb: 'generate-world',
      argv: ['generate-world',
        '--pin', `${EXTRACT_REL}/${pin}`,
        '--center', `${value.center[0].toFixed(6)},${value.center[1].toFixed(6)}`,
        '--bbox', `${value.bbox[0]}x${value.bbox[1]}`,
        '--out', worldRel],
    };
  }
  return {
    verb: 'generate-world',
    argv: ['generate-world', '--from-pin', '--pin', `${EXTRACT_REL}/${pin}`, '--out', worldRel],
  };
}

// ---------------------------------------------------------------------------
// Request guards (CSRF / DNS-rebinding defence in depth). Every /__jobs
// request must pass all of them before any routing or body read.
// ---------------------------------------------------------------------------
const LOOPBACK_ADDRS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

function checkRequestGuards(req, { port }) {
  const remote = req.socket && req.socket.remoteAddress;
  if (!LOOPBACK_ADDRS.has(remote)) {
    return { ok: false, status: 403, error: 'remote address is not loopback' };
  }
  const hostHeader = typeof req.headers.host === 'string' ? req.headers.host : '';
  let hostUrl;
  try {
    hostUrl = new URL(`http://${hostHeader}`);
  } catch {
    return { ok: false, status: 403, error: 'Host header is not a valid authority' };
  }
  const hostname = hostUrl.hostname.replace(/^\[|\]$/g, '');
  if (!LOOPBACK_HOSTS.has(hostname) || Number(hostUrl.port) !== Number(port)) {
    return { ok: false, status: 403, error: `Host must be a loopback name on port ${port}: ${hostHeader}` };
  }
  const origin = req.headers.origin;
  if (req.method === 'POST' || origin !== undefined) {
    const allowed = [`http://127.0.0.1:${port}`, `http://localhost:${port}`];
    if (typeof origin !== 'string' || !allowed.includes(origin)) {
      return { ok: false, status: 403, error: `Origin must be exactly http://127.0.0.1:${port} or http://localhost:${port}` };
    }
  }
  const site = req.headers['sec-fetch-site'];
  if (site !== undefined && site !== 'same-origin' && site !== 'none') {
    return { ok: false, status: 403, error: `Sec-Fetch-Site not allowed: ${site}` };
  }
  if (req.method === 'POST') {
    const ct = req.headers['content-type'];
    if (typeof ct !== 'string' || !ct.toLowerCase().startsWith('application/json')) {
      return { ok: false, status: 415, error: 'POST requires Content-Type: application/json' };
    }
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Response helper: EVERY /__jobs response (success and refusal) goes through
// this one function - JSON content type, no-store, and never a CORS header.
// ---------------------------------------------------------------------------
function sendJson(res, status, obj, extraHeaders) {
  if (res.headersSent) return;
  try {
    res.writeHead(status, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...(extraHeaders || {}),
    });
    res.end(JSON.stringify(obj));
  } catch { /* client gone */ }
}

// ---------------------------------------------------------------------------
// Log tail: stderr ring (last LOG_TAIL_LINES lines / LOG_TAIL_BYTES bytes,
// MAX_LINE_CHARS-char lines, ANSI + C0 controls stripped except tab/newline).
// Display-only: it never decides job state.
// ---------------------------------------------------------------------------
function sanitizeLogText(s) {
  return s
    .replace(/\x1B\[[0-9;?]*[ -/]*[@-~]/g, '') // CSI
    .replace(/\x1B\][^\x07]*(\x07|\x1B\\)/g, '') // OSC
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ''); // C0 except tab/newline/CR
}

function makeLogRing() {
  let raw = '';
  return {
    append(chunk) {
      raw += sanitizeLogText(chunk.toString('utf8'));
      // Bounded memory: the tail only ever needs the last few KiB.
      if (raw.length > LOG_TAIL_BYTES * 4) raw = raw.slice(-LOG_TAIL_BYTES * 2);
    },
    text() {
      const lines = raw.split(/\r?\n/).map((l) => (l.length > MAX_LINE_CHARS ? l.slice(0, MAX_LINE_CHARS) : l));
      let t = lines.slice(-LOG_TAIL_LINES).join('\n');
      if (t.length > LOG_TAIL_BYTES) t = t.slice(-LOG_TAIL_BYTES);
      return t;
    },
  };
}

// The child's ONE verdict is its last non-empty stdout line: a JSON object with
// a boolean ok. Parsed only on close; a parser miss is never fatal by itself -
// the exit code decides.
function parsePayload(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
  const last = lines.length ? lines[lines.length - 1].trim() : '';
  if (!last) return null;
  try {
    const v = JSON.parse(last);
    return v && typeof v === 'object' && !Array.isArray(v) && typeof v.ok === 'boolean' ? v : null;
  } catch {
    return null;
  }
}

const TERMINAL_STATES = new Set(['done', 'failed', 'cancelled']);
// Stage vocabulary: fixed pipeline stages plus `<verb>:<verb stage>` composites
// (the verbs' own stage names, e.g. generate:write).
const STAGE_RE = /^(queued|validate|bake|generate|census|done|(bake|generate):[a-z]+)$/;

// ---------------------------------------------------------------------------
// Job runtime: ONE manager per serve process (dev-only). At most one job runs
// in this plan - the FIFO queue lands in 19-02; a second submission while a job
// is active is refused 409. The registry is in-memory only (serve restart =
// nothing to reconcile).
// ---------------------------------------------------------------------------
function createJobManager({ spawn = require('node:child_process').spawn, repoRoot } = {}) {
  if (typeof spawn !== 'function') throw new Error('createJobManager: spawn must be a function');
  if (!repoRoot) throw new Error('createJobManager: repoRoot is required');
  const creationRoot = path.join(repoRoot, 'mods', 'creation');
  const toolkitEntry = path.join(repoRoot, 'toolkit', 'index.js');
  const jobs = new Map();
  let activeId = null;
  let shuttingDown = false;

  const nowIso = () => new Date().toISOString();

  function setStage(job, stage) {
    job.stage = STAGE_RE.test(stage) ? stage : String(stage).split(':')[0];
    job.stageStartedAt = nowIso();
  }

  function elapsedOf(job) {
    if (!job.startedAt) return 0;
    return Math.max(0, (job.endedAt || Date.now()) - job.startedAt);
  }

  function summaryOf(job) {
    return { id: job.id, state: job.state, stage: job.stage, elapsedMs: elapsedOf(job) };
  }

  function statusOf(job) {
    const out = {
      id: job.id,
      state: job.state,
      stage: job.stage,
      stageStartedAt: job.stageStartedAt,
      elapsedMs: elapsedOf(job),
      logTail: job.logRing.text(),
    };
    if (TERMINAL_STATES.has(job.state)) out.exitCode = job.exitCode === undefined ? null : job.exitCode;
    if (job.state === 'failed' && job.error) out.error = job.error;
    return out;
  }

  function jobFailure(phase, verbStage, message) {
    const e = new Error(message);
    e.jobError = { verb: phase, stage: verbStage || 'unknown', message };
    e.jobStage = (phase === 'bake' || phase === 'generate') && verbStage && /^[a-z]+$/.test(verbStage)
      ? `${phase}:${verbStage}`
      : phase;
    return e;
  }

  function failureFromResult(result, phase) {
    const payload = result.payload;
    const verbStage = payload && typeof payload.stage === 'string' ? payload.stage : null;
    const message = payload && typeof payload.error === 'string'
      ? payload.error
      : (result.spawnError || `child exited with ${result.exitCode === null ? 'no exit code' : result.exitCode}`);
    return jobFailure(phase, verbStage, message);
  }

  // Spawn one fixed-template child: shell:false, pipes only, cwd = repo root.
  // Resolves on close with {ok, exitCode, signal, payload, verb}; ok requires
  // exit code 0 AND a parsed payload with ok:true - nothing else is success.
  function runChild(job, template) {
    return new Promise((resolve) => {
      let child;
      try {
        child = spawn(process.execPath, [toolkitEntry, ...template.argv], {
          cwd: repoRoot,
          shell: false,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
          env: process.env,
        });
      } catch (e) {
        resolve({ ok: false, exitCode: null, signal: null, payload: null, spawnError: String(e && e.message ? e.message : e), verb: template.verb });
        return;
      }
      job.child = child;
      let stdoutBuf = Buffer.alloc(0);
      let settled = false;
      const onStdout = (chunk) => {
        stdoutBuf = Buffer.concat([stdoutBuf, chunk]);
        if (stdoutBuf.length > MAX_STDOUT_BYTES) stdoutBuf = stdoutBuf.subarray(stdoutBuf.length - MAX_STDOUT_BYTES);
      };
      const onStderr = (chunk) => job.logRing.append(chunk);
      child.stdout.on('data', onStdout);
      child.stderr.on('data', onStderr);
      const finish = (code, signal) => {
        if (settled) return;
        settled = true;
        try { child.stdout.removeListener('data', onStdout); } catch { /* gone */ }
        try { child.stderr.removeListener('data', onStderr); } catch { /* gone */ }
        try { child.stdout.destroy(); } catch { /* gone */ }
        try { child.stderr.destroy(); } catch { /* gone */ }
        job.child = null;
        job.exitCode = code === null || code === undefined ? null : code;
        const payload = parsePayload(stdoutBuf.toString('utf8'));
        resolve({ ok: code === 0 && payload !== null && payload.ok === true, exitCode: job.exitCode, signal: signal || null, payload, verb: template.verb });
      };
      child.once('error', () => finish(null, null));
      child.once('close', (code, signal) => finish(code, signal));
    });
  }

  // Fixed pipeline: validate -> [bake] -> generate -> census -> done.
  async function runJob(job) {
    job.state = 'running';
    job.startedAt = Date.now();
    setStage(job, 'validate');
    try {
      // Re-check containment before any filesystem write.
      for (const dir of Object.values(job.dirs)) {
        if (!containedUnder(creationRoot, dir)) {
          throw jobFailure('validate', 'containment', `derived dir escapes the creation root: ${dir}`);
        }
      }
      fs.mkdirSync(job.dirs.worldDir, { recursive: true });
      if (!job.pin) fs.mkdirSync(job.dirs.extractRoot, { recursive: true });

      let pin = job.pin;
      if (!pin) {
        setStage(job, 'bake');
        const baked = await runChild(job, buildArgv(job.value, null, repoRoot));
        if (!baked.ok) throw failureFromResult(baked, 'bake');
        const outPin = baked.payload && baked.payload.pin;
        if (typeof outPin !== 'string' || !PIN_RE.test(outPin) || outPin.includes('..')) {
          throw jobFailure('bake', 'pin', `bake reported an unusable pin name: ${String(outPin)}`);
        }
        const pinDir = path.join(job.dirs.extractRoot, outPin);
        if (!containedUnder(creationRoot, pinDir)) {
          throw jobFailure('bake', 'containment', `bake pin escapes the creation root: ${outPin}`);
        }
        if (!fs.existsSync(path.join(pinDir, 'manifest.json')) || !fs.existsSync(path.join(pinDir, 'features.geojson'))) {
          throw jobFailure('bake', 'pin', `bake pin is missing on disk: ${outPin}`);
        }
        pin = outPin;
        job.pin = pin;
      }

      setStage(job, 'generate');
      const generated = await runChild(job, buildArgv(job.value, pin, repoRoot));
      if (!generated.ok) throw failureFromResult(generated, 'generate');

      setStage(job, 'census');
      const mapPath = path.join(job.dirs.worldDir, 'map.json');
      if (!fs.existsSync(mapPath)) throw jobFailure('census', 'map', `map.json missing: ${path.relative(repoRoot, mapPath)}`);
      let map;
      try {
        map = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
      } catch (e) {
        throw jobFailure('census', 'map', `map.json unreadable: ${e.message}`);
      }
      if (!map || map.name !== job.world) {
        throw jobFailure('census', 'name', `map.json name ${map && map.name} does not match ${job.world}`);
      }
      setStage(job, 'done');
      job.state = 'done';
    } catch (e) {
      if (job.state !== 'cancelled') {
        job.state = 'failed';
        job.error = e && e.jobError ? e.jobError : { verb: 'job', stage: 'unknown', message: String(e && e.message ? e.message : e) };
        if (e && e.jobStage) job.stage = e.jobStage;
      }
    } finally {
      job.endedAt = Date.now();
      if (activeId === job.id) activeId = null;
      // Keep the last FINISHED_KEEP finished records; active ones are never pruned.
      const finished = [...jobs.values()].filter((j) => j.endedAt);
      while (finished.length > FINISHED_KEEP) jobs.delete(finished.shift().id);
    }
  }

  function submit(value, dirs) {
    if (activeId) return { ok: false, status: 409, error: 'a job is already running' };
    const job = {
      id: crypto.randomUUID(),
      kind: 'world',
      world: value.world,
      value,
      dirs,
      pin: value.pin || null,
      state: 'queued',
      stage: 'queued',
      stageStartedAt: nowIso(),
      startedAt: null,
      endedAt: null,
      exitCode: undefined,
      error: null,
      logRing: makeLogRing(),
      child: null,
    };
    jobs.set(job.id, job);
    activeId = job.id;
    runJob(job).catch(() => { /* runJob settles its own record */ });
    return { ok: true, job };
  }

  function list() {
    return [...jobs.values()].map(summaryOf);
  }

  function status(id) {
    const job = jobs.get(id);
    return job ? statusOf(job) : null;
  }

  function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    for (const job of jobs.values()) {
      if (job.state === 'queued') {
        job.state = 'cancelled';
        job.endedAt = Date.now();
      } else if (job.state === 'running') {
        job.state = 'cancelled';
        job.endedAt = Date.now();
        killTree(job.child);
      }
    }
  }

  // POST body: actual-byte cap (never Content-Length), then JSON, then the
  // closed schema, then the containment resolution.
  async function handleSubmit(req, res) {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    await new Promise((resolve) => {
      req.on('data', (chunk) => {
        if (tooLarge) return;
        size += chunk.length;
        if (size > MAX_BODY_BYTES) { tooLarge = true; resolve(); return; }
        chunks.push(chunk);
      });
      req.on('end', resolve);
      req.on('error', resolve);
    });
    if (tooLarge) {
      sendJson(res, 413, { ok: false, error: `body exceeds ${MAX_BODY_BYTES} bytes` });
      req.destroy();
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      sendJson(res, 400, { ok: false, error: 'body is not valid JSON' });
      return;
    }
    const validated = validateSubmission(parsed);
    if (!validated.ok) { sendJson(res, 400, { ok: false, error: validated.error }); return; }
    const resolved = resolveSubmission(validated.value, repoRoot);
    if (!resolved.ok) { sendJson(res, 400, { ok: false, error: resolved.error }); return; }
    const created = submit(validated.value, resolved.dirs);
    if (!created.ok) { sendJson(res, created.status, { ok: false, error: created.error }); return; }
    sendJson(res, 202, { ok: true, id: created.job.id, kind: 'world', state: 'queued' }, { Location: `/__jobs/${created.job.id}` });
  }

  // Always writes exactly one response and never rejects.
  function handle(req, res, p, urlObj) {
    void urlObj;
    const guard = checkRequestGuards(req, { port: req.socket && req.socket.localPort });
    if (!guard.ok) { sendJson(res, guard.status, { ok: false, error: guard.error }); return; }
    const rest = p === '/__jobs' ? '' : p.slice('/__jobs'.length);
    if (rest === '') {
      if (req.method === 'POST') { handleSubmit(req, res).catch(() => sendJson(res, 500, { ok: false, error: 'internal error' })); return; }
      if (req.method === 'GET') { sendJson(res, 200, { ok: true, jobs: list() }); return; }
      sendJson(res, 405, { ok: false, error: 'method not allowed' }, { Allow: 'GET, POST' });
      return;
    }
    const m = /^\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/.exec(rest);
    if (m) {
      if (req.method !== 'GET') { sendJson(res, 405, { ok: false, error: 'method not allowed' }, { Allow: 'GET' }); return; }
      const st = status(m[1]);
      if (!st) { sendJson(res, 404, { ok: false, error: 'job not found' }); return; }
      sendJson(res, 200, { ok: true, ...st });
      return;
    }
    sendJson(res, 404, { ok: false, error: 'not found' });
  }

  return { handle, submit, list, status, shutdown };
}

module.exports = {
  constants,
  validateSubmission,
  resolveSubmission,
  buildArgv,
  checkRequestGuards,
  realpathDeepest,
  containedUnder,
  createJobManager,
};
