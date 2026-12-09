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
// Job lifecycle (JOBS-02..04): ONE running job plus a FIFO queue of waiting
// jobs (MAX_QUEUE=4); a duplicate world name is refused while any job with it
// is queued or running; terminal records are pruned to the last FINISHED_KEEP.
// The queue advances only when the running job reaches a terminal state.
//
// Buffers are display-only and bounded: stdout keeps the tail (MAX_STDOUT_BYTES)
// and is parsed once on close; stderr goes through a line ring (LOG_TAIL_LINES /
// LOG_TAIL_BYTES) fed by a chunk-safe, control-stripped line parser. The process
// exit (plus the verb's JSON verdict) decides job state - never the parser.
//
// Cancel (POST /__jobs/<id>/cancel): a queued job is removed directly; a
// running job gets killTree(child) (taskkill /T /F on Windows, so a bake's
// osmium grandchild dies too) and settles `cancelled` only in the child's
// close handler; a terminal job is 409. Cleanup: the world output dir and the
// generator's `.<world>.tmp-*` / `<world>.old-*` siblings are always removed.
// The extract tree is reconciled ONLY when the bake stage actually ran: the
// job-start snapshot (entry listing + exact active.json bytes) restores the
// pointer when it now names a pin the job created (tmp+rename), then removes
// every entry the snapshot did not contain. Pre-existing pins and the
// pre-existing pointer are kept; a pin-only job never touches extract/.
//
// Startup sweep: at manager creation, scratch entries (basenames containing
// `.tmp-` or `.old-`) under the creation root whose mtime predates this manager
// are removed. Single-server assumption: two concurrent `toolkit serve --jobs`
// instances could sweep each other's stale scratch dirs; the sweep removes only
// pre-existing debris - never a live pin or world created by this process.
//
// Phase 21 additions (additive to the Phase 19 payload, documented in the
// UI-SPEC decisions table):
//   - a done job's status carries `result` = { pin, world, census } (the census
//     is computed from the pin manifest, the generation-record sidecar and the
//     emitted map - absent numbers are null, never 0);
//   - every status carries `outDir` (the world dir, posix relative to repoRoot);
//   - the GET /__jobs list summary carries `world`;
//   - GET /__jobs/<id>/summary returns the result (409 before done);
//   - POST /__jobs/<id>/deploy assembles builds/creation from the job's own
//     world dir via deployThreeWorld --from-world (never a request value).
//
// No side effects at require time.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { WORLDS_SET } = require('./worlds.js');
const { killTree } = require('./proc.js');
const { deploy, swapBuildDir } = require('./deploy.js');

// ---------------------------------------------------------------------------
// Creation-root constants: every job path is derived from these, never from a
// request value. The request body names a world/pin; it never carries a path.
// ---------------------------------------------------------------------------
const CREATION_REL = 'mods/creation';
const EXTRACT_REL = 'mods/creation/extract';
const worldMapRel = (w) => `mods/creation/overlay/maps/${w}`;
// The deploy route's build dir is a constant, never a request value (T-21-06).
const BUILD_REL = 'builds/creation';

// 16 KiB is far more than the closed schema below can consume.
const MAX_BODY_BYTES = 16 * 1024;
const LOG_TAIL_LINES = 50;
const LOG_TAIL_BYTES = 8192;
const MAX_LINE_CHARS = 500;
const MAX_STDOUT_BYTES = 4 * 1024 * 1024;
const FINISHED_KEEP = 20;
// Waiting jobs only: the running job does not count against this cap.
const MAX_QUEUE = 4;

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

// A pin is one path segment, joined into the creation root and passed as
// --pin: it gets the same Windows treatment as a world name (a reserved device
// name, or a trailing dot NTFS would strip and alias). Returns an error string
// or null. Used for both the submitted pin and the pin a bake reports.
function pinProblem(pin) {
  if (typeof pin !== 'string' || !PIN_RE.test(pin) || pin.includes('..')) {
    return 'pin must match ^[A-Za-z0-9_][A-Za-z0-9_.-]{0,79}$ and contain no ".."';
  }
  if (pin.endsWith('.')) return 'pin must not end with "."';
  if (RESERVED_WINDOWS_NAMES.has(pin.split('.')[0].toLowerCase())) {
    return `pin is a reserved Windows device name: ${pin}`;
  }
  return null;
}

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
  MAX_QUEUE,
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
    const problem = pinProblem(pin);
    if (problem) return { ok: false, error: problem };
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
// Deploy identity (Phase 21 WR-02/WR-03): the deploy route serves exactly one
// world identity, and the shared per-world output dir must still be THIS
// job's generation before it is shipped.
// ---------------------------------------------------------------------------
const DEPLOY_WORLD = 'putrajaya_test';

function deployWorldProblem(world) {
  if (world === DEPLOY_WORLD) return null;
  // Only the three-world assembly is wired for the creation build: a
  // metro/ampang job would be routed to the generic or Ampang-base deploy
  // paths, which write the same builds/creation constant with a completely
  // different build shape.
  return `deploy is only available for the ${DEPLOY_WORLD} world (got ${world})`;
}

function sha256FileOrNull(file) {
  try { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); } catch { return null; }
}

// The shared world dir's identity: existence plus the map.json hash (the file
// generate-world renames in atomically with the whole tree).
function worldIdentity(dir) {
  return { exists: fs.existsSync(dir), mapHash: sha256FileOrNull(path.join(dir, 'map.json')) };
}

// Every job for a world writes the same dir, and a later job (or its cancel)
// can replace it. The job's own recorded census hashes are the identity: the
// bytes on disk must still match them, and the shared generation-record
// sidecar must name this world when it is readable.
function deployIdentityProblems({ worldDir, worldRel, result } = {}) {
  const problems = [];
  const outputs = result && result.census && result.census.outputs && typeof result.census.outputs === 'object'
    ? result.census.outputs : null;
  const expected = outputs && typeof outputs['map.json'] === 'string' ? outputs['map.json'] : null;
  if (expected === null) {
    problems.push('the job has no recorded map.json hash');
  } else {
    const actual = worldDir ? sha256FileOrNull(path.join(worldDir, 'map.json')) : null;
    if (actual === null) problems.push(`map.json is missing from ${worldRel || 'the world dir'}`);
    else if (actual !== expected) {
      problems.push(`map.json on disk (${actual.slice(0, 12)}…) does not match this job's recorded output (${expected.slice(0, 12)}…) - another job overwrote the world`);
    }
  }
  if (worldDir && worldRel) {
    try {
      const sidecar = JSON.parse(fs.readFileSync(path.join(path.dirname(path.dirname(worldDir)), 'generation-record.json'), 'utf8'));
      const out = sidecar && sidecar.params && typeof sidecar.params.out === 'string' ? sidecar.params.out.replace(/\\/g, '/') : null;
      if (out !== null && out !== worldRel) problems.push(`the generation-record sidecar names ${out}, not ${worldRel}`);
    } catch { /* a missing sidecar is not an identity failure by itself */ }
  }
  return problems;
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

// ---------------------------------------------------------------------------
// Census (Phase 21): the honest result a done job exposes. Pure, so the check
// can feed it fixtures. Every absent number is null, never 0; the fallback
// share is arithmetic from the manifest's height buckets (one decimal), never
// a literal.
// ---------------------------------------------------------------------------
const finiteOrNull = (v) => (Number.isFinite(v) ? v : null);

function buildCensus({ map, sidecar, manifest, pin, world } = {}) {
  const m = map && typeof map === 'object' ? map : {};
  const sc = sidecar && typeof sidecar === 'object' ? sidecar : {};
  const counts = (manifest && typeof manifest === 'object' && manifest.counts) || {};
  const heights = counts.heights && typeof counts.heights === 'object' ? counts.heights : {};
  const measured = Number.isFinite(heights.measured) ? heights.measured : 0;
  const levels = Number.isFinite(heights.levels) ? heights.levels : 0;
  const dflt = Number.isFinite(heights.default) ? heights.default : 0;
  // A share is only computable from all three reported buckets: with one
  // absent, the "0" above is a placeholder, not a count, so the percentage
  // stays null like every other absent number (IN-01).
  const bucketsReported = Number.isFinite(heights.measured) && Number.isFinite(heights.levels) && Number.isFinite(heights.default);
  const total = measured + levels + dflt;
  const b = sc.buildings && typeof sc.buildings === 'object' ? sc.buildings : {};
  return {
    pin: typeof pin === 'string' ? pin : null,
    world: typeof world === 'string' ? world : null,
    census: {
      buildings: finiteOrNull(counts.buildings),
      roads: finiteOrNull(counts.roads),
      drivable: finiteOrNull(counts.drivableRoads),
      water: finiteOrNull(counts.water),
      fillerRects: Array.isArray(m.fillers) ? m.fillers.length / 7 : null,
      heights: {
        measured: finiteOrNull(heights.measured),
        levels: finiteOrNull(heights.levels),
        default: finiteOrNull(heights.default),
        total: bucketsReported && total > 0 ? total : null,
      },
      fallbackPct: bucketsReported && total > 0 ? Math.round(dflt / total * 1000) / 10 : null,
      dropped: finiteOrNull(b.droppedRects),
      clipped: finiteOrNull(b.clippedRects),
      skipped: finiteOrNull(b.coverageSkipped),
      wires: Array.isArray(m.wires) ? m.wires.length / 7 : null,
      outputs: sc.outputsSha256 && typeof sc.outputsSha256 === 'object' ? sc.outputsSha256 : null,
    },
  };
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
        '--out', worldRel,
        // Neon centerline overlay for the create flow (RESULT-07): on by
        // default here; plain generate-world keeps it opt-in.
        '--wires'],
    };
  }
  return {
    verb: 'generate-world',
    argv: ['generate-world', '--from-pin', '--pin', `${EXTRACT_REL}/${pin}`, '--out', worldRel, '--wires'],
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
  // The WHATWG parser normalises the default http port (80) away on BOTH
  // sides, so `--port 80` must compare as 80, never Number('') === 0: browsers
  // omit `:80` from Host and Origin (WR-01).
  const hostPort = hostUrl.port === '' ? 80 : Number(hostUrl.port);
  if (!LOOPBACK_HOSTS.has(hostname) || hostPort !== Number(port)) {
    return { ok: false, status: 403, error: `Host must be a loopback name on port ${port}: ${hostHeader}` };
  }
  const origin = req.headers.origin;
  if (req.method === 'POST' || origin !== undefined) {
    // Every loopback spelling a browser can send: the three loopback host
    // forms (the bracketed IPv6 form is what a page at [::1] sends, WR-02),
    // the port omitted on the default http port, and `:80` accepted as the
    // same origin.
    const originPorts = Number(port) === 80 ? ['', ':80'] : [`:${port}`];
    const allowed = [];
    for (const name of ['127.0.0.1', 'localhost', '[::1]']) {
      for (const suffix of originPorts) allowed.push(`http://${name}${suffix}`);
    }
    if (typeof origin !== 'string' || !allowed.includes(origin)) {
      return { ok: false, status: 403, error: `Origin must be exactly one of ${allowed.join(', ')}` };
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

// Shared POST body reader (submit + deploy): actual-byte cap (never
// Content-Length), then JSON. Resolves {ok:true, body} | {ok:false, status, error}.
async function readJsonBody(req) {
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
  if (tooLarge) return { ok: false, status: 413, error: `body exceeds ${MAX_BODY_BYTES} bytes`, tooLarge: true };
  try {
    return { ok: true, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) };
  } catch {
    return { ok: false, status: 400, error: 'body is not valid JSON' };
  }
}

// A body-read failure response. A 413 also tears the socket down only AFTER
// the response is flushed (IN-03: destroying first can turn the pinned 413
// into a reset the client sees instead).
function sendBodyFailure(req, res, read) {
  sendJson(res, read.status, { ok: false, error: read.error });
  if (read.tooLarge) {
    if (res.writableFinished) req.destroy();
    else res.once('finish', () => req.destroy());
  }
}

// ---------------------------------------------------------------------------
// Log tail: stderr ring (last LOG_TAIL_LINES lines / LOG_TAIL_BYTES bytes,
// MAX_LINE_CHARS-char lines, ANSI + C0 controls stripped except tab). The
// parser is chunk-safe: a line may arrive in arbitrary pieces (the caller
// feeds decoded utf8, so multibyte characters are already whole) and is only
// committed on '\n'; an over-long line is truncated once with '…'. flush()
// commits a trailing unterminated line on child close.
// Display-only: it never decides job state.
// ---------------------------------------------------------------------------
function sanitizeLogText(s) {
  return s
    .replace(/\x1B\[[0-9;?]*[ -/]*[@-~]/g, '') // CSI
    .replace(/\x1B\][^\x07]*(\x07|\x1B\\)/g, '') // OSC
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ''); // C0 except tab/newline/CR
}

function makeLogRing() {
  const lines = [];
  let cur = '';
  let overflow = false;
  const pushLine = (raw) => {
    let l = sanitizeLogText(raw).replace(/\r/g, '');
    if (l.length > MAX_LINE_CHARS) l = l.slice(0, MAX_LINE_CHARS - 1) + '…';
    lines.push(l);
    if (lines.length > LOG_TAIL_LINES) lines.shift();
    // Keep at most LOG_TAIL_BYTES of joined text as well: drop the oldest.
    let total = 0;
    for (const x of lines) total += Buffer.byteLength(x, 'utf8') + 1;
    while (total > LOG_TAIL_BYTES && lines.length > 1) {
      total -= Buffer.byteLength(lines[0], 'utf8') + 1;
      lines.shift();
    }
  };
  return {
    append(text) {
      for (const ch of String(text)) {
        if (ch === '\n') {
          pushLine(overflow ? cur + '…' : cur);
          cur = '';
          overflow = false;
          continue;
        }
        if (overflow) continue;
        if (cur.length >= MAX_LINE_CHARS - 1) { overflow = true; continue; }
        cur += ch;
      }
    },
    flush() {
      if (cur !== '' || overflow) {
        pushLine(overflow ? cur + '…' : cur);
        cur = '';
        overflow = false;
      }
    },
    text() {
      return lines.join('\n');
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
// Startup sweep: remove scratch debris (`.tmp-`/`.old-` entries) left by a
// PREVIOUS process under the creation root. Only entries older than this
// manager's start are removed, so nothing this process creates can be swept;
// nothing outside the creation root is ever touched.
// ---------------------------------------------------------------------------
function sweepStaleScratch(creationRoot, startedAtMs) {
  if (!fs.existsSync(creationRoot)) return [];
  const removed = [];
  const walk = (dir) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const abs = path.join(dir, e.name);
      if (e.name.includes('.tmp-') || e.name.includes('.old-')) {
        let st;
        try { st = fs.lstatSync(abs); } catch { continue; }
        if (st.mtimeMs < startedAtMs) {
          try {
            fs.rmSync(abs, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
            removed.push(path.relative(creationRoot, abs));
          } catch { /* locked by another process: leave it */ }
          continue;
        }
      }
      if (e.isDirectory()) walk(abs);
    }
  };
  walk(creationRoot);
  return removed;
}

// ---------------------------------------------------------------------------
// Job runtime: ONE manager per serve process (dev-only). One running job plus
// a FIFO queue; the registry is in-memory only (serve restart = nothing to
// reconcile).
// ---------------------------------------------------------------------------
function createJobManager({ spawn = require('node:child_process').spawn, repoRoot, sweep = true } = {}) {
  if (typeof spawn !== 'function') throw new Error('createJobManager: spawn must be a function');
  if (!repoRoot) throw new Error('createJobManager: repoRoot is required');
  const startedAtMs = Date.now();
  const creationRoot = path.join(repoRoot, 'mods', 'creation');
  const toolkitEntry = path.join(repoRoot, 'toolkit', 'index.js');
  // `sweep:false` is for throwaway managers (serve-contract's jobs-on identity
  // server): they must never mutate the real creation root they are pointed at.
  if (sweep) sweepStaleScratch(creationRoot, startedAtMs);
  const jobs = new Map();
  const queue = [];
  let activeJobId = null;
  let shuttingDown = false;

  const nowIso = () => new Date().toISOString();
  const rmrf = (p) => {
    try { fs.rmSync(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* locked: leave evidence */ }
  };

  // ---- cancel reconciliation (T-19-10) ------------------------------------
  // Snapshot taken at JOB START, before any stage: the extract entry listing
  // and the exact pointer bytes. A later cancel restores the pointer and
  // removes only entries this job added.
  function snapshotExtract(extractDir) {
    let names = [];
    try { names = fs.readdirSync(extractDir); } catch { names = []; }
    let activeBytes = null;
    try { activeBytes = fs.readFileSync(path.join(extractDir, 'active.json')); } catch { activeBytes = null; }
    return { names: new Set(names), activeBytes };
  }

  function restorePointerIfDangling(extractDir, before) {
    const activePath = path.join(extractDir, 'active.json');
    let currentPin = null;
    try {
      const v = JSON.parse(fs.readFileSync(activePath, 'utf8'));
      if (v && typeof v.pin === 'string') currentPin = v.pin;
    } catch { currentPin = null; }
    // Only a pointer naming a pin the job created is dangling; a pointer to a
    // pre-existing pin (or an unreadable/absent one) is left as it was.
    if (currentPin === null || before.names.has(currentPin)) return;
    if (before.activeBytes === null) {
      try { fs.rmSync(activePath, { force: true }); } catch { /* locked */ }
      return;
    }
    const tmp = `${activePath}.tmp-${process.pid}`;
    try {
      fs.writeFileSync(tmp, before.activeBytes);
      fs.renameSync(tmp, activePath);
    } catch {
      try { fs.rmSync(tmp, { force: true }); } catch { /* locked */ }
    }
  }

  function removeExtractEntriesNotIn(extractDir, before) {
    let names = [];
    try { names = fs.readdirSync(extractDir); } catch { return; }
    for (const name of names) {
      if (!before.names.has(name)) rmrf(path.join(extractDir, name));
    }
  }

  // The generate-world verb also writes overlay/generation-record.json (inside
  // the creation root, outside the per-job subtrees). A cancel removes the
  // world, so the sidecar must go back to its pre-job bytes (or disappear) -
  // otherwise the root advertises a finished generation for a world that no
  // longer exists (IN-04). Snapshot at job start, reconciled in settleCancelled.
  const generationRecordPath = () => path.join(creationRoot, 'overlay', 'generation-record.json');

  function snapshotGenerationRecord() {
    try { return fs.readFileSync(generationRecordPath()); } catch { return null; }
  }

  function restoreGenerationRecord(before) {
    const p = generationRecordPath();
    try {
      if (before === null) { fs.rmSync(p, { force: true }); return; }
      const tmp = `${p}.tmp-${process.pid}`;
      fs.writeFileSync(tmp, before);
      fs.renameSync(tmp, p);
    } catch { /* locked: leave evidence */ }
  }

  function removeWorldArtifacts(job) {
    const parent = path.dirname(job.dirs.worldDir);
    const base = job.world;
    // The world tree goes only when THIS job wrote it: generate-world swaps the
    // tree atomically (tmp + rename), so an unchanged map.json hash means the
    // tree is still the previous job's finished output, not this one's. The
    // scratch siblings (a killed generate's tmp/old dirs) always go (WR-02).
    const now = worldIdentity(job.dirs.worldDir);
    const before = job.worldBefore;
    const wrote = !before || now.mapHash !== before.mapHash || (now.exists && !before.exists);
    if (wrote) rmrf(job.dirs.worldDir);
    let names = [];
    try { names = fs.readdirSync(parent); } catch { return; }
    for (const name of names) {
      if (name.startsWith(`.${base}.tmp-`) || name.startsWith(`${base}.old-`)) rmrf(path.join(parent, name));
    }
  }

  // A cancelled job always loses its world output. The extract tree is touched
  // only when a bake ran: pre-existing pins/pointer are restored, the job's own
  // pin and scratch entries removed. Called synchronously from the close
  // handler path (settle), so the pointer is never left dangling afterwards.
  function settleCancelled(job) {
    job.state = 'cancelled';
    job.endedAt = job.endedAt || Date.now();
    removeWorldArtifacts(job);
    restoreGenerationRecord(job.recordBefore);
    if (job.bakeRan && job.extractBefore) {
      restorePointerIfDangling(job.dirs.extractRoot, job.extractBefore);
      removeExtractEntriesNotIn(job.dirs.extractRoot, job.extractBefore);
    }
    pruneHistory();
  }

  function setStage(job, stage) {
    job.stage = STAGE_RE.test(stage) ? stage : String(stage).split(':')[0];
    job.stageStartedAt = nowIso();
  }

  function elapsedOf(job) {
    if (!job.startedAt) return 0;
    return Math.max(0, (job.endedAt || Date.now()) - job.startedAt);
  }

  function summaryOf(job) {
    return { id: job.id, world: job.world, state: job.state, stage: job.stage, elapsedMs: elapsedOf(job) };
  }

  function statusOf(job) {
    const out = {
      id: job.id,
      state: job.state,
      stage: job.stage,
      stageStartedAt: job.stageStartedAt,
      elapsedMs: elapsedOf(job),
      logTail: job.logRing.text(),
      outDir: path.relative(repoRoot, job.dirs.worldDir).split(path.sep).join('/'),
    };
    if (TERMINAL_STATES.has(job.state)) out.exitCode = job.exitCode === undefined ? null : job.exitCode;
    if (job.state === 'failed' && job.error) out.error = job.error;
    if (job.state === 'done') out.result = job.result || null;
    // A reload must not re-offer Deploy for an already deployed job (IN-07).
    if (job.deployState) out.deployState = job.deployState;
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
    let message;
    if (payload && typeof payload.error === 'string') message = payload.error;
    else if (result.spawnError) message = result.spawnError;
    else if (result.exitCode === 0) message = 'unparseable verb output (exit 0)';
    else message = `child exited with ${result.exitCode === null ? 'no exit code' : result.exitCode}`;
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
      // Decode utf8 across chunk boundaries (a multibyte character may split).
      try { child.stderr.setEncoding('utf8'); } catch { /* not a stream */ }
      child.stdout.on('data', onStdout);
      child.stderr.on('data', onStderr);
      const finish = (code, signal, spawnError) => {
        if (settled) return;
        settled = true;
        try { child.stdout.removeListener('data', onStdout); } catch { /* gone */ }
        try { child.stderr.removeListener('data', onStderr); } catch { /* gone */ }
        try { child.stdout.destroy(); } catch { /* gone */ }
        try { child.stderr.destroy(); } catch { /* gone */ }
        job.logRing.flush();
        job.child = null;
        job.exitCode = code === null || code === undefined ? null : code;
        const payload = parsePayload(stdoutBuf.toString('utf8'));
        resolve({ ok: code === 0 && payload !== null && payload.ok === true, exitCode: job.exitCode, signal: signal || null, payload, spawnError, verb: template.verb });
      };
      // An async spawn failure (ENOENT/EACCES/EMFILE) arrives as 'error', not a
      // close with an exit code: keep its message so the job error names the
      // real cause instead of "child exited with no exit code".
      child.once('error', (e) => finish(null, null, String(e && e.message ? e.message : e)));
      child.once('close', (code, signal) => finish(code, signal));
    });
  }

  // Fixed pipeline: validate -> [bake] -> generate -> census -> done.
  async function runJob(job) {
    job.state = 'running';
    job.startedAt = Date.now();
    // Cancel snapshot BEFORE any stage: pointer bytes + extract entry listing
    // (and the generation-record sidecar the generate verb overwrites).
    job.extractBefore = snapshotExtract(job.dirs.extractRoot);
    job.recordBefore = snapshotGenerationRecord();
    job.bakeRan = false;
    // Identity of the shared world dir BEFORE this job writes it: a cancel
    // removes the tree only when this job actually replaced it (WR-02).
    job.worldBefore = worldIdentity(job.dirs.worldDir);
    setStage(job, 'validate');
    const cancelError = () => { const e = new Error('job cancelled'); e.cancelled = true; return e; };
    const throwIfCancelled = () => { if (job.cancelRequested) throw cancelError(); };
    try {
      // Re-check containment before any filesystem write.
      for (const dir of Object.values(job.dirs)) {
        if (!containedUnder(creationRoot, dir)) {
          throw jobFailure('validate', 'containment', `derived dir escapes the creation root: ${dir}`);
        }
      }
      throwIfCancelled();
      fs.mkdirSync(job.dirs.worldDir, { recursive: true });
      if (!job.pin) fs.mkdirSync(job.dirs.extractRoot, { recursive: true });

      let pin = job.pin;
      if (!pin) {
        setStage(job, 'bake');
        throwIfCancelled();
        job.bakeRan = true; // from here on, cancel must reconcile the extract tree
        const baked = await runChild(job, buildArgv(job.value, null, repoRoot));
        if (job.cancelRequested) throw cancelError();
        if (!baked.ok) throw failureFromResult(baked, 'bake');
        const outPin = baked.payload && baked.payload.pin;
        const pinErr = pinProblem(outPin);
        if (pinErr) {
          throw jobFailure('bake', 'pin', `bake reported an unusable pin name: ${String(outPin)} (${pinErr})`);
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
      throwIfCancelled();
      const generated = await runChild(job, buildArgv(job.value, pin, repoRoot));
      if (job.cancelRequested) throw cancelError();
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
      // Phase 21: the census result. Both reads are guarded - a missing
      // sidecar or pin manifest leaves fields null, it never fails the job.
      let sidecar = null;
      try { sidecar = JSON.parse(fs.readFileSync(generationRecordPath(), 'utf8')); } catch { sidecar = null; }
      const pinDir = job.dirs.pinDir || path.join(job.dirs.extractRoot, job.pin);
      let pinManifest = null;
      try { pinManifest = JSON.parse(fs.readFileSync(path.join(pinDir, 'manifest.json'), 'utf8')); } catch { pinManifest = null; }
      job.result = buildCensus({ map, sidecar, manifest: pinManifest, pin: job.pin, world: job.world });
      throwIfCancelled();
      setStage(job, 'done');
      job.state = 'done';
    } catch (e) {
      if (job.cancelRequested || (e && e.cancelled)) {
        // Settled here, on the child close path - never from the HTTP handler.
        settleCancelled(job);
      } else {
        job.state = 'failed';
        job.error = e && e.jobError ? e.jobError : { verb: 'job', stage: 'unknown', message: String(e && e.message ? e.message : e) };
        if (e && e.jobStage) job.stage = STAGE_RE.test(e.jobStage) ? e.jobStage : String(e.jobStage).split(':')[0];
      }
    } finally {
      job.endedAt = Date.now();
      if (activeJobId === job.id) activeJobId = null;
      pruneHistory();
      kick();
    }
  }

  // Oldest terminal records go first; a live job is never terminal.
  function pruneHistory() {
    const finished = [...jobs.values()].filter((j) => TERMINAL_STATES.has(j.state));
    while (finished.length > FINISHED_KEEP) jobs.delete(finished.shift().id);
  }

  // Start the next queued job when nothing is running.
  function kick() {
    if (shuttingDown || activeJobId) return;
    while (queue.length) {
      const id = queue.shift();
      const job = jobs.get(id);
      if (!job || job.state !== 'queued') continue;
      activeJobId = id;
      runJob(job).catch(() => { /* runJob settles its own record */ });
      return;
    }
  }

  function submit(value, dirs) {
    if (shuttingDown) return { ok: false, status: 503, error: 'server is shutting down' };
    for (const j of jobs.values()) {
      if ((j.state === 'queued' || j.state === 'running') && j.world === value.world) {
        return { ok: false, status: 409, error: `world "${value.world}" is already queued or running` };
      }
    }
    if (queue.length >= MAX_QUEUE) {
      return { ok: false, status: 429, error: `job queue is full (${MAX_QUEUE})` };
    }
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
    queue.push(job.id);
    kick();
    return { ok: true, job };
  }

  function list() {
    return [...jobs.values()].map(summaryOf);
  }

  function status(id) {
    const job = jobs.get(id);
    return job ? statusOf(job) : null;
  }

  // Cancel: queued -> removed directly; running -> tree-kill, settled on close
  // (never here); terminal -> 409. Returns {status, body} for sendJson.
  function cancel(id) {
    const job = jobs.get(id);
    if (!job) return { status: 404, body: { ok: false, error: 'unknown job' } };
    if (TERMINAL_STATES.has(job.state)) return { status: 409, body: { ok: false, error: 'job already finished' } };
    if (job.state === 'queued') {
      const i = queue.indexOf(id);
      if (i >= 0) queue.splice(i, 1);
      job.state = 'cancelled';
      job.endedAt = job.endedAt || Date.now();
      pruneHistory();
      return { status: 202, body: { ok: true, id, state: 'cancelled' } };
    }
    // Running: request the kill once; a second cancel is a no-op 202.
    if (!job.cancelRequested) {
      job.cancelRequested = true;
      if (job.child && job.child.exitCode === null) killTree(job.child);
    }
    return { status: 202, body: { ok: true, id, cancelRequested: true } };
  }

  // Deploy: assemble builds/creation from the job's OWN world dir (T-21-06).
  // The world path is server-derived from the record, the build dir is a
  // constant, the body is an empty object, and nothing is launched. The
  // assembly is staged next to the target and swapped in by rename, so a
  // failed or locked deploy never leaves builds/creation half written.
  function deployJob(id) {
    const job = jobs.get(id);
    if (!job) return { status: 404, body: { ok: false, error: 'unknown job' } };
    if (job.state !== 'done') return { status: 409, body: { ok: false, error: 'job is not done' } };
    for (const j of jobs.values()) {
      if (j.state === 'queued' || j.state === 'running') return { status: 409, body: { ok: false, error: 'a job is running' } };
    }
    if (job.deployState === 'deploying' || job.deployState === 'deployed') {
      return { status: 409, body: { ok: false, error: job.deployState === 'deployed' ? 'already deployed' : 'deploy in progress' } };
    }
    const worldProblem = deployWorldProblem(job.world);
    if (worldProblem) return { status: 400, body: { ok: false, error: worldProblem } };
    // The world dir is shared between jobs of the same world: refuse to ship a
    // generation that is not the one this job recorded (WR-02).
    const identityProblems = deployIdentityProblems({
      worldDir: job.dirs.worldDir,
      worldRel: path.relative(repoRoot, job.dirs.worldDir).split(path.sep).join('/'),
      result: job.result,
    });
    if (identityProblems.length > 0) {
      return { status: 409, body: { ok: false, error: `the world output no longer matches this job: ${identityProblems.join('; ')}` } };
    }
    job.deployState = 'deploying';
    const finalBuildDir = path.join(repoRoot, BUILD_REL);
    const stagingDir = path.join(repoRoot, 'builds', `.staging-${job.world}-${job.id}`);
    let result;
    try {
      fs.rmSync(stagingDir, { recursive: true, force: true });
      result = deploy(
        path.join(repoRoot, 'mods', 'ampang'),
        stagingDir,
        { map: job.world, fromWorld: job.dirs.worldDir, captureDir: path.join(repoRoot, 'captures', 'live') }
      );
      if (result.ok) {
        const swapped = swapBuildDir(stagingDir, finalBuildDir);
        if (!swapped.ok) {
          job.deployState = 'failed';
          return { status: 500, body: { ok: false, error: swapped.error } };
        }
      }
    } catch (e) {
      job.deployState = 'failed';
      return { status: 500, body: { ok: false, error: String(e && e.message ? e.message : e) } };
    } finally {
      try { fs.rmSync(stagingDir, { recursive: true, force: true }); } catch { /* locked: leave evidence */ }
    }
    if (!result.ok) {
      job.deployState = 'failed';
      return { status: 500, body: { ok: false, error: String(result.error || 'deploy failed') } };
    }
    job.deployState = 'deployed';
    job.deploy = { build: BUILD_REL, worlds: result.worlds, entry: result.entry };
    return { status: 200, body: { ok: true, ...job.deploy } };
  }

  // Idempotent. Queued jobs are cancelled and the queue cleared; a running
  // child is tree-killed (its close handler settles the record). This manager
  // keeps no timers, so nothing can outlive shutdown.
  function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    for (const id of queue.splice(0)) {
      const job = jobs.get(id);
      if (job && job.state === 'queued') {
        job.state = 'cancelled';
        job.endedAt = job.endedAt || Date.now();
      }
    }
    for (const job of jobs.values()) {
      if (job.state === 'running') {
        job.cancelRequested = true;
        if (job.child && job.child.exitCode === null) killTree(job.child);
      }
    }
  }

  // POST body: the shared reader (byte cap, JSON), then the closed schema,
  // then the containment resolution.
  async function handleSubmit(req, res) {
    const read = await readJsonBody(req);
    if (!read.ok) { sendBodyFailure(req, res, read); return; }
    const parsed = read.body;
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
    const cancelMatch = /^\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/cancel$/.exec(rest);
    if (cancelMatch) {
      if (req.method !== 'POST') { sendJson(res, 405, { ok: false, error: 'method not allowed' }, { Allow: 'POST' }); return; }
      const result = cancel(cancelMatch[1]);
      sendJson(res, result.status, result.body);
      return;
    }
    const summaryMatch = /^\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/summary$/.exec(rest);
    if (summaryMatch) {
      if (req.method !== 'GET') { sendJson(res, 405, { ok: false, error: 'method not allowed' }, { Allow: 'GET' }); return; }
      const job = jobs.get(summaryMatch[1]);
      if (!job) { sendJson(res, 404, { ok: false, error: 'job not found' }); return; }
      if (job.state !== 'done') { sendJson(res, 409, { ok: false, error: 'job has no summary' }); return; }
      sendJson(res, 200, { ok: true, id: job.id, state: 'done', ...(job.result || {}) });
      return;
    }
    const deployMatch = /^\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/deploy$/.exec(rest);
    if (deployMatch) {
      if (req.method !== 'POST') { sendJson(res, 405, { ok: false, error: 'method not allowed' }, { Allow: 'POST' }); return; }
      readJsonBody(req).then((read) => {
        if (!read.ok) { sendBodyFailure(req, res, read); return; }
        const body = read.body;
        const empty = !!body && typeof body === 'object' && !Array.isArray(body) && Object.getOwnPropertyNames(body).length === 0;
        if (!empty) { sendJson(res, 400, { ok: false, error: 'deploy body must be an empty JSON object' }); return; }
        const result = deployJob(deployMatch[1]);
        sendJson(res, result.status, result.body);
      }).catch(() => sendJson(res, 500, { ok: false, error: 'internal error' }));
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
  buildCensus,
  checkRequestGuards,
  realpathDeepest,
  containedUnder,
  deployWorldProblem,
  deployIdentityProblems,
  createJobManager,
};
