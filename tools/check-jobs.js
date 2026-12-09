// check-jobs: the Phase 19 automated proof for the dev-only /__jobs control
// plane and the creation root (JOBS-01..04).
//
// Sections (all must pass):
//   jobsOff            - with --jobs absent: POST/GET /__jobs are ordinary
//                        404s and the document path still serves 200.
//   bindRefusal        - serve with --jobs refuses a non-loopback (or absent)
//                        --host before anything listens.
//   listenFailureCleanup - a second --jobs serve on a busy port refuses and
//                        leaves no process 'exit' listener behind.
//   happyPath          - seed a pin into mods/creation/extract/phase19-fixture,
//                        submit a pin-only world job and poll it: running
//                        samples carry stage generate, a finite non-decreasing
//                        elapsedMs, an ISO stageStartedAt and a logTail string;
//                        the terminal state is done/done and the emitted
//                        map.json names the world.
//   creationMount      - /__creation/ serves the seeded pointer and features,
//                        404s the non-contracted manifest, and redirects the
//                        bare mount to the slash form.
//   putrajayaUntouched - the whole mods/putrajaya_test tree is byte-identical
//                        before/after the whole run (printed last).
//   guards             - unit rows for checkRequestGuards: loopback
//                        remoteAddress, loopback Host on the serving port
//                        (default http port 80 normalised), exact-match Origin
//                        (null/foreign/wrong port/missing on POST, the
//                        bracketed IPv6 loopback form), Sec-Fetch-Site and JSON
//                        content type.
//   httpNegatives      - the hostile request matrix over real HTTP against the
//                        jobs server: 403 (Host/Origin classes), 415, 413
//                        (17 KiB with and without Content-Length) and 400 for
//                        every schema/path/arity/type violation; every row
//                        leaves GET /__jobs and mods/creation unchanged, every
//                        response is JSON + no-store with no CORS header, and
//                        a valid POST still returns 202.
//   templateAssertions - buildArgv deep-equals the frozen bake/pin-only/
//                        center templates, no request key leaks in as a flag,
//                        and the job module source has no shell:true, no
//                        exec(/execSync( and no Object.entries(body).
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
//   spawnErrorSurfaced - an async spawn 'error' (no close, no exit code) is
//                        reported in the job error, not as "no exit code".
//   cancelGenerationRecord - a cancelled generation restores the pre-job
//                        overlay/generation-record.json bytes (or removes it).
//   logRingCap         - 200 long stderr lines stay within 50 lines / 8192 bytes.
//   crossChunkLines    - lines split across chunks (incl. a multibyte char and
//                        CRLF) are complete, without \r or U+FFFD.
//   shutdownKills      - shutdown kills a real running child and is idempotent.
//   startupSweep       - stale .tmp-/.old- scratch is swept, worlds and pins kept.
//
// Any pre-existing mods/creation is moved aside for the run and restored in
// finally; the check leaves no creation output behind.
//
// Usage: node tools/check-jobs.js [--self-check]
//   --self-check runs the real predicates as the control (hostile bodies
//   rejected, a valid one accepted, guards refuse, the ring stays bounded, the
//   matrix/hash comparators discriminate), then five deliberately broken
//   variants (validator, guard, argv builder, ring, matrix comparator) plus a
//   mutated Putrajaya hash pair, each of which MUST be caught by the same
//   fixtures. Exits 0 only when the control passes and every mutation is caught.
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
const { freePort, stripComments, sameMatrix } = require('../toolkit/lib/serve-contract.js');
const { createJobManager, buildArgv, validateSubmission, resolveSubmission, checkRequestGuards, constants: JOBS } = require('../toolkit/lib/jobs.js');

const REPO = path.join(__dirname, '..');
const BUILD_DIR = path.join(REPO, 'builds', 'ampang');
const CREATION = path.join(REPO, 'mods', 'creation');
const PUTRAJAYA_EXTRACT = path.join(REPO, 'mods', 'putrajaya_test', 'extract');
const FIXTURE_PIN = 'phase19-fixture';
const TEST_WORLD = 'putrajaya_test';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SELF_CHECK = process.argv.includes('--self-check');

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
// agent:false: one fresh connection per request, so a server-side socket
// destroy (the 413 path) can never fail the NEXT request with ECONNRESET.
function request(port, method, rawPath, { headers = {}, body } = {}) {
  return new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port, path: rawPath, method, headers, agent: false }, (res) => {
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

// ---- shared hostile fixtures (HTTP matrix + --self-check controls) --------
const validBody = () => JSON.stringify({ kind: 'world', pin: FIXTURE_PIN, world: TEST_WORLD });

// Every body the closed schema must refuse, as exact wire text (the
// __proto__/constructor rows must arrive as JSON keys, not object literals).
function hostileJsonBodies() {
  const base = { kind: 'world', pin: FIXTURE_PIN, world: TEST_WORLD };
  const sized = (patch) => ({ kind: 'world', world: TEST_WORLD, center: [2.9, 101.6], bbox: [800, 800], ...patch });
  return [
    { label: 'malformed JSON', raw: '{not json' },
    { label: 'top-level array', raw: '[]' },
    { label: 'unknown key', raw: JSON.stringify({ ...base, extra: 1 }) },
    { label: '__proto__ key', raw: `{"kind":"world","pin":"${FIXTURE_PIN}","world":"${TEST_WORLD}","__proto__":{"x":1}}` },
    { label: 'constructor key', raw: `{"kind":"world","pin":"${FIXTURE_PIN}","world":"${TEST_WORLD}","constructor":{"x":1}}` },
    { label: "kind 'deploy'", raw: JSON.stringify({ kind: 'deploy', pin: FIXTURE_PIN, world: TEST_WORLD }) },
    { label: 'world traversal ../x', raw: JSON.stringify({ ...base, world: '../x' }) },
    { label: 'world reserved con', raw: JSON.stringify({ ...base, world: 'con' }) },
    { label: 'world outside allowlist new_world', raw: JSON.stringify({ ...base, world: 'new_world' }) },
    { label: 'world case Metro', raw: JSON.stringify({ ...base, world: 'Metro' }) },
    { label: 'world too short a', raw: JSON.stringify({ ...base, world: 'a' }) },
    { label: 'pin traversal ../x', raw: JSON.stringify({ ...base, pin: '../x' }) },
    { label: 'pin slash a/b', raw: JSON.stringify({ ...base, pin: 'a/b' }) },
    { label: 'pin reserved con', raw: JSON.stringify({ ...base, pin: 'con' }) },
    { label: 'pin trailing dot', raw: JSON.stringify({ ...base, pin: 'pin.' }) },
    { label: 'pin nonexistent', raw: JSON.stringify({ ...base, pin: 'no-such-pin-phase19' }) },
    { label: 'pin and center together', raw: JSON.stringify({ ...base, center: [2.9, 101.6] }) },
    { label: 'neither pin nor center/bbox', raw: JSON.stringify({ kind: 'world', world: TEST_WORLD }) },
    { label: 'center lat 91', raw: JSON.stringify(sized({ center: [91, 0] })) },
    { label: 'center lon 181', raw: JSON.stringify(sized({ center: [0, 181] })) },
    { label: 'center strings', raw: JSON.stringify(sized({ center: ['2.9', '101.6'] })) },
    { label: 'center arity 1', raw: JSON.stringify(sized({ center: [2.9] })) },
    { label: 'center arity 3', raw: JSON.stringify(sized({ center: [2.9, 101.6, 0] })) },
    { label: 'bbox zero side', raw: JSON.stringify(sized({ bbox: [0, 800] })) },
    { label: 'bbox float side', raw: JSON.stringify(sized({ bbox: [800.5, 800] })) },
    { label: 'bbox string side', raw: JSON.stringify(sized({ bbox: ['800x800'] })) },
    { label: 'bbox oversize', raw: JSON.stringify(sized({ bbox: [4001, 800] })) },
    { label: 'bbox undersize', raw: JSON.stringify(sized({ bbox: [399, 800] })) },
    { label: 'bbox arity 1', raw: JSON.stringify(sized({ bbox: [800] })) },
  ];
}

// ---- guards ---------------------------------------------------------------
// Fake req objects shaped exactly as checkRequestGuards reads them.
function guardReq(port, opts = {}) {
  const headers = {
    host: `127.0.0.1:${port}`,
    origin: `http://127.0.0.1:${port}`,
    'content-type': 'application/json',
    'sec-fetch-site': 'same-origin',
    ...(opts.headers || {}),
  };
  for (const k of Object.keys(headers)) if (headers[k] === undefined) delete headers[k];
  return {
    method: opts.method || 'POST',
    headers,
    socket: { remoteAddress: opts.remoteAddress || '127.0.0.1' },
  };
}

function guardRows(port) {
  return [
    { label: 'valid POST', req: guardReq(port), expect: (r) => r.ok === true },
    { label: 'non-loopback remoteAddress', req: guardReq(port, { remoteAddress: '10.0.0.5' }), expect: (r) => r.ok === false && r.status === 403 },
    { label: 'foreign Host', req: guardReq(port, { headers: { host: `evil.example:${port}` } }), expect: (r) => r.ok === false && r.status === 403 },
    { label: 'wrong-port Host', req: guardReq(port, { headers: { host: `127.0.0.1:${port + 1}` } }), expect: (r) => r.ok === false && r.status === 403 },
    // WR-01: the default http port is omitted by browsers in Host AND Origin.
    { label: 'default-port Host/Origin (80)', port: 80, req: guardReq(80, { headers: { host: 'localhost', origin: 'http://localhost' } }), expect: (r) => r.ok === true },
    { label: 'default-port explicit :80', port: 80, req: guardReq(80, { headers: { host: 'localhost:80', origin: 'http://localhost:80' } }), expect: (r) => r.ok === true },
    // WR-02: a page served at [::1] sends the bracketed IPv6 Origin.
    { label: 'IPv6 Host+Origin', req: guardReq(port, { headers: { host: `[::1]:${port}`, origin: `http://[::1]:${port}` } }), expect: (r) => r.ok === true },
    { label: 'IPv6 Origin missing port', req: guardReq(port, { headers: { origin: 'http://[::1]' } }), expect: (r) => r.ok === false && r.status === 403 },
    { label: 'foreign Origin', req: guardReq(port, { headers: { origin: 'http://evil.example' } }), expect: (r) => r.ok === false && r.status === 403 },
    { label: 'Origin null', req: guardReq(port, { headers: { origin: 'null' } }), expect: (r) => r.ok === false && r.status === 403 },
    { label: 'cross-site Sec-Fetch-Site', req: guardReq(port, { headers: { 'sec-fetch-site': 'cross-site' } }), expect: (r) => r.ok === false && r.status === 403 },
    { label: 'POST without Origin', req: guardReq(port, { headers: { origin: undefined } }), expect: (r) => r.ok === false && r.status === 403 },
    { label: 'GET without Origin', req: guardReq(port, { method: 'GET', headers: { origin: undefined, 'content-type': undefined } }), expect: (r) => r.ok === true },
    { label: 'POST text/plain', req: guardReq(port, { headers: { 'content-type': 'text/plain' } }), expect: (r) => r.ok === false && r.status === 415 },
  ];
}

function guardsSection() {
  const rows = guardRows(LIFECYCLE_PORT);
  const problems = [];
  for (const row of rows) {
    const result = checkRequestGuards(row.req, { port: row.port || LIFECYCLE_PORT });
    if (!row.expect(result)) problems.push(`${row.label}: ${JSON.stringify(result)}`);
  }
  return section('guards', problems.length === 0,
    problems.length ? problems.join('; ')
      : `${rows.length} guard rows (remoteAddress, Host, Origin incl. default-port 80 and IPv6, Sec-Fetch-Site, content-type) behave as pinned`);
}

// ---- httpNegatives --------------------------------------------------------
// Recursive listing of a tree as sorted "rel size" lines ('' when absent).
function listTree(root) {
  const rows = [];
  const walk = (dir) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      const abs = path.join(dir, e.name);
      const rel = path.relative(REPO, abs).split(path.sep).join('/');
      if (e.isDirectory()) { rows.push(`${rel}/`); walk(abs); } else {
        let size = '?';
        try { size = fs.statSync(abs).size; } catch { /* raced */ }
        rows.push(`${rel} ${size}`);
      }
    }
  };
  walk(root);
  return rows.join('\n');
}

async function httpNegativesSection(srv) {
  const port = srv.port;
  const origin = `http://127.0.0.1:${port}`;
  const problems = [];
  const rows = [
    { label: 'foreign Host', expect: 403, headers: { host: `evil.example:${port}` }, raw: validBody() },
    { label: 'foreign Origin', expect: 403, headers: { origin: 'http://evil.example' }, raw: validBody() },
    { label: 'Origin null', expect: 403, headers: { origin: 'null' }, raw: validBody() },
    { label: 'wrong-port Origin', expect: 403, headers: { origin: `http://127.0.0.1:${port + 1}` }, raw: validBody() },
    { label: 'missing Origin on POST', expect: 403, headers: { origin: undefined }, raw: validBody() },
    { label: 'text/plain', expect: 415, headers: { 'content-type': 'text/plain' }, raw: validBody() },
    { label: '17 KiB body', expect: 413, headers: { 'content-length': String(17 * 1024) }, raw: 'x'.repeat(17 * 1024) },
    { label: '17 KiB chunked (no Content-Length)', expect: 413, headers: { 'content-length': undefined }, raw: 'x'.repeat(17 * 1024) },
    ...hostileJsonBodies().map((r) => ({ label: r.label, expect: 400, raw: r.raw })),
  ];
  for (const row of rows) {
    const listBefore = await request(port, 'GET', '/__jobs');
    const treeBefore = listTree(CREATION);
    // Header names are canonicalised to lowercase so a row override replaces
    // the default instead of being sent as a second, differently-cased header.
    const headers = {};
    for (const [k, v] of Object.entries({ 'content-type': 'application/json', origin, ...(row.headers || {}) })) {
      if (v !== undefined) headers[k] = v;
    }
    const res = await request(port, 'POST', '/__jobs', { headers, body: row.raw });
    const listAfter = await request(port, 'GET', '/__jobs');
    const treeAfter = listTree(CREATION);
    if (res.status !== row.expect) problems.push(`${row.label}: status ${res.status} (expected ${row.expect})`);
    if (listAfter.body !== listBefore.body) problems.push(`${row.label}: GET /__jobs changed (${listBefore.body.slice(0, 60)} → ${listAfter.body.slice(0, 60)})`);
    if (treeAfter !== treeBefore) problems.push(`${row.label}: mods/creation changed`);
    const ct = String(res.headers['content-type'] || '');
    if (!ct.startsWith('application/json')) problems.push(`${row.label}: Content-Type ${ct || '(none)'}`);
    if (String(res.headers['cache-control'] || '') !== 'no-store') problems.push(`${row.label}: Cache-Control ${res.headers['cache-control'] || '(none)'}`);
    if (res.headers['access-control-allow-origin'] !== undefined) problems.push(`${row.label}: Access-Control-Allow-Origin present`);
  }
  // The matrix did not accidentally validate everything: a valid POST is 202.
  // It is cancelled and settled so no world dir leaks into later sections.
  const valid = await request(port, 'POST', '/__jobs', {
    headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ kind: 'world', pin: FIXTURE_PIN, world: 'metro' }),
  });
  let validId = null;
  try { validId = JSON.parse(valid.body).id; } catch { validId = null; }
  if (valid.status !== 202 || !UUID_RE.test(String(validId))) {
    problems.push(`valid POST → ${valid.status} ${valid.body.slice(0, 120)} (expected 202 with a uuid id)`);
  } else {
    await request(port, 'POST', `/__jobs/${validId}/cancel`, {
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: '{}',
    });
    const deadline = Date.now() + 15000;
    let st = null;
    while (Date.now() < deadline) {
      const s = await request(port, 'GET', `/__jobs/${validId}`);
      try { st = JSON.parse(s.body); } catch { st = null; }
      if (st && ['done', 'failed', 'cancelled'].includes(st.state)) break;
      await sleep(100);
    }
    if (!st || !['done', 'failed', 'cancelled'].includes(st.state)) problems.push(`valid job did not settle after cancel: ${st && st.state}`);
  }
  return section('httpNegatives', problems.length === 0,
    problems.length ? problems.join('; ')
      : `${rows.length} hostile rows pinned (403/415/413/400), no job id and no directory created, every response JSON + no-store without CORS; valid POST still 202`);
}

// ---- templateAssertions ---------------------------------------------------
function templateAssertionsSection() {
  const problems = [];
  const center = [1.2345678, 103.4567891];
  const pinOnly = buildArgv({ kind: 'world', world: 'ampang', pin: 'p1' }, 'p1', REPO).argv;
  const centerWithPin = buildArgv({ kind: 'world', world: 'ampang', center, bbox: [800, 600] }, 'p1', REPO).argv;
  const bake = buildArgv({ kind: 'world', world: 'ampang', center, bbox: [800, 600] }, null, REPO).argv;
  const eq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  const expected = {
    pinOnly: ['generate-world', '--from-pin', '--pin', 'mods/creation/extract/p1', '--out', 'mods/creation/overlay/maps/ampang', '--wires'],
    centerWithPin: ['generate-world', '--pin', 'mods/creation/extract/p1', '--center', '1.234568,103.456789', '--bbox', '800x600', '--out', 'mods/creation/overlay/maps/ampang', '--wires'],
    bake: ['bake-extract', '--center', '1.234568,103.456789', '--bbox', '800x600', '--out', 'mods/creation/extract'],
  };
  if (!eq(pinOnly, expected.pinOnly)) problems.push(`pin-only argv ${JSON.stringify(pinOnly)}`);
  if (!eq(centerWithPin, expected.centerWithPin)) problems.push(`center+pin argv ${JSON.stringify(centerWithPin)}`);
  if (!eq(bake, expected.bake)) problems.push(`bake argv ${JSON.stringify(bake)}`);

  // A request key must never become a flag the template does not own.
  const templates = [
    { name: 'bake', body: { kind: 'world', world: 'ampang', center, bbox: [800, 600] }, argv: bake, owned: new Set(['--center', '--bbox', '--out']) },
    { name: 'pin-only', body: { kind: 'world', world: 'ampang', pin: 'p1' }, argv: pinOnly, owned: new Set(['--from-pin', '--pin', '--out', '--wires']) },
    { name: 'center', body: { kind: 'world', world: 'ampang', center, bbox: [800, 600] }, argv: centerWithPin, owned: new Set(['--pin', '--center', '--bbox', '--out', '--wires']) },
  ];
  for (const t of templates) {
    for (const token of t.argv) {
      if (token.startsWith('--') && !t.owned.has(token)) problems.push(`${t.name}: unexpected flag ${token}`);
    }
    for (const key of Object.keys(t.body)) {
      if (!t.owned.has('--' + key) && t.argv.includes('--' + key)) problems.push(`${t.name}: request key ${key} leaked as --${key}`);
    }
  }

  // Source-level: no shell, no exec, no body forwarding in the job module.
  let jobsSrc = '';
  try { jobsSrc = stripComments(fs.readFileSync(path.join(REPO, 'toolkit', 'lib', 'jobs.js'), 'utf8')); } catch { jobsSrc = ''; }
  if (!jobsSrc) problems.push('toolkit/lib/jobs.js unreadable');
  else {
    if (!/shell\s*:\s*false/.test(jobsSrc)) problems.push('control: shell:false not found (the source scan may be blind)');
    if (/shell\s*:\s*true/.test(jobsSrc)) problems.push('jobs.js contains shell: true');
    // (?<![\w.]) excludes RegExp.prototype.exec calls ('.exec(') - only a
    // standalone exec(/execSync( (child_process) is the forbidden shape.
    if (/(?<![\w.])exec(Sync)?\s*\(/.test(jobsSrc)) problems.push('jobs.js contains exec()/execSync()');
    if (/Object\.entries\(\s*body\s*\)/.test(jobsSrc)) problems.push('jobs.js forwards Object.entries(body)');
  }
  return section('templateAssertions', problems.length === 0,
    problems.length ? problems.join('; ')
      : 'argv deep-equals the frozen templates; no request key leaks as a flag; jobs.js has shell:false, no exec, no body forwarding');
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

// ---- listenFailureCleanup -------------------------------------------------
// A second --jobs serve on a busy port must refuse without leaking the process
// 'exit' listener (EADDRINUSE never emits 'close' - IN-05).
async function listenFailureSection() {
  const port = await freePort();
  const first = await serve(BUILD_DIR, String(port), '127.0.0.1', undefined, true);
  if (!first.ok) return section('listenFailureCleanup', false, `first serve failed: ${first.error}`);
  try {
    const before = process.listenerCount('exit');
    const second = await serve(BUILD_DIR, String(port), '127.0.0.1', undefined, true);
    const after = process.listenerCount('exit');
    const problems = [];
    if (second.ok !== false) problems.push('second serve on the busy port unexpectedly started');
    if (after !== before) problems.push(`exit listeners ${before} → ${after} (leaked on failed listen)`);
    return section('listenFailureCleanup', problems.length === 0,
      problems.length ? problems.join('; ') : `EADDRINUSE refused, exit listener count unchanged (${before})`);
  } finally {
    await new Promise((r) => {
      try { if (typeof first.server.closeAllConnections === 'function') first.server.closeAllConnections(); } catch { /* none */ }
      first.server.close(() => r());
    });
  }
}

// ---- Putrajaya snapshot (read-only) --------------------------------------
// Hashes the WHOLE mods/putrajaya_test tree - the assertion's name must equal
// its scope: a stray new pin, an overlay sidecar or any other file change is
// caught, not just the pointer, the three world outputs and the active pin.
function snapshotPutrajaya() {
  const entries = new Map();
  const add = (abs) => {
    const rel = path.relative(REPO, abs).split(path.sep).join('/');
    const st = fs.statSync(abs);
    entries.set(rel, { size: st.size, sha256: sha256File(abs) });
  };
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) walk(abs);
      else add(abs);
    }
  };
  walk(path.join(REPO, 'mods', 'putrajaya_test'));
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

// ---- happyPath + creationMount (the Putrajaya assertion runs last) -------
async function jobSections() {
  const activePin = JSON.parse(fs.readFileSync(path.join(PUTRAJAYA_EXTRACT, 'active.json'), 'utf8')).pin;
  const sourcePinDir = path.join(PUTRAJAYA_EXTRACT, activePin);
  // A hard kill (Ctrl+C, harness crash, reboot) can leave the previous run's
  // creation root renamed aside: restore the newest stranded backup before
  // taking a new one, or it lingers under mods/ forever (IN-07). Older backups
  // are left in place - deleting user data silently would be worse.
  if (!fs.existsSync(CREATION)) {
    let stranded = [];
    try {
      stranded = fs.readdirSync(path.join(REPO, 'mods'))
        .filter((n) => n.startsWith('creation.check-backup-'))
        .map((n) => path.join(REPO, 'mods', n))
        .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
    } catch { /* no mods dir yet */ }
    if (stranded.length) fs.renameSync(stranded[0], CREATION);
  }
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
      await listenFailureSection();
      await httpNegativesSection(srv);
      await happyPathSection(srv);
      await creationMountSection(srv);
    } finally {
      await srv.close();
    }
  } finally {
    fs.rmSync(CREATION, { recursive: true, force: true });
    if (backup && fs.existsSync(backup)) fs.renameSync(backup, CREATION);
  }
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
    pinOnly: ['generate-world', '--from-pin', '--pin', 'mods/creation/extract/p1', '--out', 'mods/creation/overlay/maps/ampang', '--wires'],
    centerWithPin: ['generate-world', '--pin', 'mods/creation/extract/p1', '--center', '1.234568,103.456789', '--bbox', '800x600', '--out', 'mods/creation/overlay/maps/ampang', '--wires'],
    bake: ['bake-extract', '--center', '1.234568,103.456789', '--bbox', '800x600', '--out', 'mods/creation/extract'],
  };
  const eq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  const problems = [];
  if (!eq(pinOnly, expected.pinOnly)) problems.push(`pin-only argv ${JSON.stringify(pinOnly)}`);
  if (!eq(centerWithPin, expected.centerWithPin)) problems.push(`center+pin argv ${JSON.stringify(centerWithPin)}`);
  if (!eq(bake, expected.bake)) problems.push(`bake argv ${JSON.stringify(bake)}`);
  const allowed = new Set(['--from-pin', '--pin', '--center', '--bbox', '--out', '--wires']);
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

// ---- fixture: async spawn error is surfaced ------------------------------
// A child whose spawn fails asynchronously (ENOENT/EACCES/EMFILE) emits
// 'error' and never closes: the job error must name that cause (IN-02).
async function spawnErrorSection() {
  return withSandbox(async (sandbox) => {
    const spawnFn = makeSpawn(() => {
      const child = new EventEmitter();
      child.pid = undefined;
      child.exitCode = null;
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      child.kill = () => {};
      setImmediate(() => child.emit('error', new Error('spawn EACCES')));
      return child;
    });
    return withManager(sandbox, spawnFn, async (mgr) => {
      const sub = await call(mgr, submitBody('metro', SANDBOX_PIN));
      const st = await waitForState(mgr, sub.json.id, ['done', 'failed', 'cancelled'], 10000);
      const msg = st && st.error && st.error.message;
      const ok = !!st && st.state === 'failed' && /spawn EACCES/.test(String(msg));
      return section('spawnErrorSurfaced', ok,
        ok ? 'job error carries the async spawn error message' : `state ${st && st.state}, error ${JSON.stringify(st && st.error)}`);
    });
  });
}

// ---- fixture: cancel reconciles generation-record.json ------------------
// The generate verb writes overlay/generation-record.json; a cancel removes
// the world, so the sidecar must be restored to its pre-job bytes (or be
// absent again) - never advertise a world that no longer exists (IN-04).
async function cancelGenerationRecordSection() {
  return withSandbox(async (sandbox) => {
    const recordPath = path.join(sandbox, 'mods', 'creation', 'overlay', 'generation-record.json');
    fs.mkdirSync(path.dirname(recordPath), { recursive: true });
    const previous = Buffer.from('{"world":"previous"}\n');
    fs.writeFileSync(recordPath, previous);
    const spawnFn = makeSpawn(() => fakeChild((child, finish) => {
      // The generate stage writes its sidecar, then hangs until killed.
      fs.writeFileSync(recordPath, '{"world":"metro"}\n');
      child.kill = () => { setTimeout(() => finish(1), 20); };
    }));
    return withManager(sandbox, spawnFn, async (mgr) => {
      const problems = [];
      const sub = await call(mgr, submitBody('metro', SANDBOX_PIN));
      await waitForState(mgr, sub.json.id, ['running'], 10000);
      const cancelRes = await call(mgr, { method: 'POST', path: `/__jobs/${sub.json.id}/cancel` });
      const terminal = await waitForState(mgr, sub.json.id, ['cancelled'], 10000);
      const after = fs.existsSync(recordPath) ? fs.readFileSync(recordPath) : null;
      if (cancelRes.status !== 202) problems.push(`cancel → ${cancelRes.status}`);
      if (!terminal) problems.push('job never reached cancelled');
      if (!after || !after.equals(previous)) problems.push(`generation-record.json ${after ? JSON.stringify(after.toString()) : 'missing'} (expected the pre-job bytes)`);

      // No pre-existing record: a cancelled generation must leave none behind.
      fs.rmSync(recordPath, { force: true });
      const sub2 = await call(mgr, submitBody('ampang', SANDBOX_PIN));
      await waitForState(mgr, sub2.json.id, ['running'], 10000);
      await call(mgr, { method: 'POST', path: `/__jobs/${sub2.json.id}/cancel` });
      const terminal2 = await waitForState(mgr, sub2.json.id, ['cancelled'], 10000);
      if (!terminal2) problems.push('second job never reached cancelled');
      if (fs.existsSync(recordPath)) problems.push('generation-record.json survived a cancel with no pre-existing record');

      return section('cancelGenerationRecord', problems.length === 0,
        problems.length ? problems.join('; ') : 'cancelled generation restored / removed the generation-record.json sidecar');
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
    ['spawnErrorSurfaced', spawnErrorSection],
    ['cancelGenerationRecord', cancelGenerationRecordSection],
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

// ===========================================================================
// --self-check: the real predicates as the control, then deliberately broken
// variants that the SAME fixtures MUST catch. pass:true on a mutation case
// means "the fixture caught the broken variant"; a case that does not catch
// it fails the run (a check that cannot fail is worse than none).
// ===========================================================================

// A deliberately broken guard: every class checked EXCEPT Origin.
function guardWithoutOriginRule(req, { port }) {
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket && req.socket.remoteAddress)) return { ok: false, status: 403 };
  let hostUrl;
  try { hostUrl = new URL(`http://${req.headers.host}`); } catch { return { ok: false, status: 403 }; }
  const hostname = hostUrl.hostname.replace(/^\[|\]$/g, '');
  if (!['localhost', '127.0.0.1', '::1'].includes(hostname) || Number(hostUrl.port) !== Number(port)) return { ok: false, status: 403 };
  // NO Origin rule (the mutation).
  const site = req.headers['sec-fetch-site'];
  if (site !== undefined && site !== 'same-origin' && site !== 'none') return { ok: false, status: 403 };
  if (req.method === 'POST') {
    const ct = req.headers['content-type'];
    if (typeof ct !== 'string' || !ct.toLowerCase().startsWith('application/json')) return { ok: false, status: 415 };
  }
  return { ok: true };
}

// A ring with no cap at all (the deliberately broken variant).
function makeUnboundedRing() {
  const lines = [];
  let cur = '';
  return {
    append(text) {
      for (const ch of String(text)) {
        if (ch === '\n') { lines.push(cur); cur = ''; } else cur += ch;
      }
    },
    flush() { if (cur !== '') { lines.push(cur); cur = ''; } },
    text() { return lines.join('\n'); },
  };
}

// Control for the ring case: the REAL manager's ring stays bounded after 200
// long lines (same harness as the logRingCap fixture).
async function ringControl() {
  return withSandbox(async (sandbox) => {
    const spawnFn = makeSpawn(() => fakeChild((child, finish) => {
      setTimeout(() => {
        for (let i = 0; i < 200; i++) child.stderr.write('x'.repeat(100) + '\n');
        child.stdout.write(JSON.stringify({ ok: false, verb: 'generate-world', stage: 'graph', error: 'boom' }) + '\n');
        finish(1);
      }, 10);
    }));
    return withManager(sandbox, spawnFn, async (mgr) => {
      const sub = await call(mgr, submitBody('metro', SANDBOX_PIN));
      const st = await waitForState(mgr, sub.json.id, ['done', 'failed', 'cancelled'], 10000);
      const tail = (st && st.logTail) || '';
      return tail.length > 0 &&
        tail.split('\n').length <= JOBS.LOG_TAIL_LINES &&
        Buffer.byteLength(tail, 'utf8') <= JOBS.LOG_TAIL_BYTES;
    });
  });
}

async function selfCheck() {
  const cases = [];
  const addCase = (name, expected, observed, pass) => cases.push({ case: name, expected, observed, pass: !!pass });

  // ---- controls: the real predicates must behave ----
  const sb = fs.mkdtempSync(path.join(os.tmpdir(), 'jobs-selfcheck-'));
  try {
    const pinDir = path.join(sb, 'mods', 'creation', 'extract', FIXTURE_PIN);
    fs.mkdirSync(pinDir, { recursive: true });
    fs.writeFileSync(path.join(pinDir, 'manifest.json'), '{}\n');
    fs.writeFileSync(path.join(pinDir, 'features.geojson'), '{"type":"FeatureCollection","features":[]}\n');
    const reached = [];
    for (const row of hostileJsonBodies()) {
      let parsed;
      try { parsed = JSON.parse(row.raw); } catch { continue; }
      const v = validateSubmission(parsed);
      if (v.ok && resolveSubmission(v.value, sb).ok) reached.push(row.label);
    }
    addCase('control-hostile-rejected', 'no hostile body reaches a job', reached.length ? reached.join(', ') : 'all rejected', reached.length === 0);
    const good = validateSubmission(JSON.parse(validBody()));
    addCase('control-valid-accepted', 'valid pin-only body is accepted and resolvable',
      good.ok ? 'accepted' : good.error, good.ok && resolveSubmission(good.value, sb).ok);
    // IN-01: a pin is a path segment - reserved device names and a trailing dot
    // are refused by the validator itself (NTFS would alias them).
    const badPins = ['con', 'aux.', 'pin.'];
    const badPinRows = badPins.map((n) => `${n}:${validateSubmission({ kind: 'world', world: TEST_WORLD, pin: n }).ok ? 'accepted' : 'rejected'}`);
    addCase('control-pin-segment', 'reserved / trailing-dot pin names are rejected by the validator',
      badPinRows.join(', '), badPins.every((n) => !validateSubmission({ kind: 'world', world: TEST_WORLD, pin: n }).ok));
  } finally {
    fs.rmSync(sb, { recursive: true, force: true });
  }

  const guardControl = guardRows(LIFECYCLE_PORT).every((row) => row.expect(checkRequestGuards(row.req, { port: row.port || LIFECYCLE_PORT })));
  addCase('control-guards', 'every guard row behaves as pinned', guardControl ? 'all rows behave' : 'a row drifted', guardControl);

  const ringBounded = await ringControl();
  addCase('control-ring-bounded', 'the real ring stays within 50 lines / 8 KiB after 200 lines', ringBounded ? 'bounded' : 'unbounded', ringBounded);

  const matrixA = [{ status: 200, body: 'abc' }, { status: 404, body: 'nf' }];
  const matrixMutated = [{ status: 200, body: 'abc' }, { status: 404, body: 'other' }];
  const matrixDiscriminates = sameMatrix(matrixA, matrixA.map((r) => ({ ...r }))) && !sameMatrix(matrixA, matrixMutated);
  addCase('control-matrix-comparator', 'equal matrices pass, a mutated body fails', matrixDiscriminates ? 'discriminates' : 'does not discriminate', matrixDiscriminates);

  const hashBefore = new Map([['active.json', { size: 2, sha256: 'aaaa' }], ['map.json', { size: 3, sha256: 'bbbb' }]]);
  const hashSame = new Map(hashBefore);
  const hashMutated = new Map(hashBefore);
  hashMutated.set('map.json', { size: 3, sha256: 'cccc' });
  const hashDiscriminates = firstSnapshotChange(hashBefore, hashSame) === null && firstSnapshotChange(hashBefore, hashMutated) !== null;
  addCase('control-hash-comparator', 'identical snapshots report no change, a mutated hash is named', hashDiscriminates ? 'discriminates' : 'does not discriminate', hashDiscriminates);

  // ---- 1. validator-accepts-traversal -------------------------------------
  {
    const brokenValidator = () => ({ ok: true, value: {} });
    const fixture = JSON.parse(JSON.stringify({ kind: 'world', pin: FIXTURE_PIN, world: '../x' }));
    const realRejects = !validateSubmission(fixture).ok;
    const brokenAccepts = brokenValidator(fixture).ok === true;
    addCase('validator-accepts-traversal', 'broken validator accepts ../x AND the real one rejects it',
      `broken accepts: ${brokenAccepts}, real rejects: ${realRejects}`, brokenAccepts && realRejects);
  }

  // ---- 2. guard-ignores-origin ---------------------------------------------
  {
    const req = guardReq(LIFECYCLE_PORT, { headers: { origin: 'http://evil.example' } });
    const realRefuses = checkRequestGuards(req, { port: LIFECYCLE_PORT }).status === 403;
    const brokenPasses = guardWithoutOriginRule(req, { port: LIFECYCLE_PORT }).ok === true;
    addCase('guard-ignores-origin', 'broken guard passes the foreign Origin AND the real one refuses it',
      `broken passes: ${brokenPasses}, real refuses: ${realRefuses}`, brokenPasses && realRefuses);
  }

  // ---- 3. argv-forwards-body ----------------------------------------------
  {
    const body = { kind: 'world', world: 'ampang', center: [1.2345678, 103.4567891], bbox: [800, 600] };
    const expected = ['generate-world', '--pin', 'mods/creation/extract/p1', '--center', '1.234568,103.456789', '--bbox', '800x600', '--out', 'mods/creation/overlay/maps/ampang', '--wires'];
    const realArgv = buildArgv(body, 'p1', REPO).argv;
    const brokenArgv = realArgv.slice();
    for (const [k, v] of Object.entries(body)) brokenArgv.push('--' + k, String(v));
    const eq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
    const realMatches = eq(realArgv, expected);
    const brokenViolates = !eq(brokenArgv, expected) && brokenArgv.includes('--kind') && brokenArgv.includes('--world');
    addCase('argv-forwards-body', 'broken argv violates the exact template AND the real argv matches it',
      `broken violates: ${brokenViolates}, real matches: ${realMatches}`, brokenViolates && realMatches);
  }

  // ---- 4. ring-unbounded ---------------------------------------------------
  {
    const ring = makeUnboundedRing();
    for (let i = 0; i < 200; i++) ring.append('x'.repeat(100) + '\n');
    ring.flush();
    const lines = ring.text().split('\n').length;
    addCase('ring-unbounded', 'broken ring exceeds 50 lines after 200 pushes (the cap fixture catches it)',
      `${lines} lines`, lines > JOBS.LOG_TAIL_LINES);
  }

  // ---- 5. matrix-comparator-always-true ------------------------------------
  {
    const alwaysTrue = () => true;
    const brokenMisses = alwaysTrue(matrixA, matrixMutated) === true;
    const realCatches = sameMatrix(matrixA, matrixMutated) === false;
    addCase('matrix-comparator-always-true', 'broken comparator misses the mutation AND the real one catches it',
      `broken misses: ${brokenMisses}, real catches: ${realCatches}`, brokenMisses && realCatches);
  }

  // ---- final: Putrajaya hash comparison rejects a mutated pair ------------
  {
    const mutated = new Map(hashBefore);
    mutated.set('map.json', { size: 3, sha256: 'dddd' });
    const named = firstSnapshotChange(hashBefore, mutated);
    addCase('putrajayaUntouched', 'a mutated hash pair is named (comparator false), identical snapshots stay null',
      named || 'not detected', named !== null && firstSnapshotChange(hashBefore, hashSame) === null);
  }

  const failures = cases.filter((c) => !c.pass).map((c) => c.case);
  const verdict = { ok: failures.length === 0, check: 'jobs', mode: 'self-check', cases, failures };
  // ONE line: the gate (run-verify-gate.js) parses the LAST stdout line as the
  // row's JSON verdict, so a pretty-printed document (ending in `}`) is unparseable.
  console.log(JSON.stringify(verdict));
  process.exit(verdict.ok ? 0 : 1);
}

(async () => {
  if (SELF_CHECK) {
    try {
      await selfCheck();
    } catch (e) {
      console.error('HARNESS ERROR:', e);
      process.exit(2);
    }
    return;
  }
  const started = Date.now();
  if (!fs.existsSync(BUILD_DIR)) {
    console.error(`HARNESS ERROR: build dir not found: ${BUILD_DIR} (run: node toolkit/index.js deploy mods/ampang builds/ampang --map ampang)`);
    process.exit(2);
  }
  try {
    await jobsOffSection();
    await bindRefusalSection();
    await guardsSection();
    await templateAssertionsSection();
    if (!fs.existsSync(path.join(PUTRAJAYA_EXTRACT, 'active.json'))) {
      throw new Error(`missing ${path.join(PUTRAJAYA_EXTRACT, 'active.json')} (Putrajaya extract not present)`);
    }
    const putrajayaBefore = snapshotPutrajaya();
    await jobSections();
    await lifecycleSections();
    // FINAL section: nothing runs after it, so byte-identity covers the run.
    const putrajayaAfter = snapshotPutrajaya();
    const changed = firstSnapshotChange(putrajayaBefore, putrajayaAfter);
    section('putrajayaUntouched', changed === null,
      changed === null
        ? `${putrajayaBefore.size} files under mods/putrajaya_test byte-identical`
        : `CHANGED: ${changed}`);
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
  // ONE line: the gate (run-verify-gate.js) parses the LAST stdout line as the
  // row's JSON verdict, so a pretty-printed document (ending in `}`) is unparseable.
  console.log(JSON.stringify(verdict));
  process.exit(verdict.ok ? 0 : 1);
})();
