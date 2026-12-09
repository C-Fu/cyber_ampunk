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

module.exports = {
  constants,
  validateSubmission,
  resolveSubmission,
  buildArgv,
  checkRequestGuards,
  realpathDeepest,
  containedUnder,
};
