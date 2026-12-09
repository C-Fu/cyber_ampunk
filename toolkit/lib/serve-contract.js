// toolkit serve-contract: browser-free proof of the stateless serve contract
// (BOOT-05, Phase 11 D-08/D-09). No Chrome, no WebGPU: it starts the real
// toolkit/lib/serve.js on a free loopback port, drives requests with node:http,
// and folds in the CR-01 document-spelling suite (formerly
// serve-contract.selfcheck.js) — two files for one contract would let the
// spelling class drift. Returns a verdict in the same shape as verify():
//   { ok, verb, dir, port, verdict, markers, requests, errors, durationMs, ... }
// Exit authority lives with the caller (CLI verb / tools/check-serve-contract.js).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const net = require('node:net');
const { serve } = require('./serve.js');

const { WORLDS } = require('./worlds.js');

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = http.createServer();
    srv.listen(0, '127.0.0.1', () => { const p = srv.address().port; srv.close(() => resolve(p)); });
    srv.on('error', reject);
  });
}

// One GET, raw request path (no client-side canonicalisation — the server must
// classify whatever a browser or a hand-written URL can send). Map JSON in a mod
// build can be ~200 KB; keep a generous cap (the JSON `name` is at the head).
function request(port, rawPath) {
  return new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port, path: rawPath, method: 'GET' }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { if (body.length < 4 * 1024 * 1024) body += d; });
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('error', (e) => resolve({ status: 0, body: '', error: String(e && e.message ? e.message : e) }));
    req.end();
  });
}

// One POST, same shape as request() plus the response headers (the Phase 19
// control-plane probes need the status and, for the list route, the body).
function requestPost(port, rawPath, bodyText, headers) {
  const body = bodyText === undefined ? '' : String(bodyText);
  return new Promise((resolve) => {
    const req = http.request({
      host: '127.0.0.1',
      port,
      path: rawPath,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), ...(headers || {}) },
    }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { if (text.length < 4 * 1024 * 1024) text += d; });
      res.on('end', () => resolve({ status: res.statusCode, body: text, headers: res.headers }));
    });
    req.on('error', (e) => resolve({ status: 0, body: '', headers: {}, error: String(e && e.message ? e.message : e) }));
    req.end(body);
  });
}

// One raw HTTP/1.1 request over a plain socket: the only way to send a Host
// header the WHATWG parser rejects (`Host: :::`) - node:http's client would
// normalise or refuse it. Resolves (never rejects) with the raw response text.
function rawRequest(port, text) {
  return new Promise((resolve) => {
    const sock = net.connect(port, '127.0.0.1');
    let data = '';
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      sock.destroy();
      resolve(data);
    };
    sock.setEncoding('utf8');
    sock.on('data', (d) => { data += d; });
    sock.on('close', done);
    sock.on('error', done);
    sock.setTimeout(5000, done);
    sock.write(text);
  });
}

// Byte-exact comparison of two request matrices ([{status, body}] arrays).
function sameMatrix(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].status !== b[i].status || a[i].body !== b[i].body) return false;
  }
  return true;
}

// jobsOnList marker predicate: 200 and exactly {ok:true, jobs:[]}. Shared with
// the self-check case that runs it against a server without the route.
function jobsOnListPredicate(r) {
  if (!r || r.status !== 200) return false;
  try {
    const v = JSON.parse(r.body);
    return !!v && v.ok === true && Array.isArray(v.jobs) && v.jobs.length === 0;
  } catch {
    return false;
  }
}

async function startServer(dir, host = '127.0.0.1', jobs = false) {
  const port = await freePort();
  // sweep:false: this jobs-on server exists only to prove the list route and
  // mapping identity - it must never mutate the real mods/creation root (IN-06).
  const started = await serve(dir, String(port), host, undefined, jobs || undefined, { sweep: false });
  if (!started.ok) return { ok: false, error: started.error, port };
  // serve.js hands back its http.Server on a non-enumerable property so CLI
  // startup JSON is unchanged; fall back to a local re-listen only if absent.
  const server = started.server;
  return {
    ok: true,
    port,
    close: async () => {
      if (!server) return;
      await new Promise((r) => {
        try { if (typeof server.closeAllConnections === 'function') server.closeAllConnections(); } catch {}
        server.close(() => r());
        setTimeout(r, 2000).unref?.();
      });
    },
  };
}

// D-09: source-level review assertion. Strip comments, then require that no
// `activeMap` identifier and no `/__map/` route string survive in code.
//
// WR-05: a regex comment-stripper is unsound — `const re = /https?:\\/\\//;` is
// NOT a comment, and a naive `//…` strip consumes the rest of that line, hiding
// any code after it (`activeMap`, `/__map/`) and producing a false-clean grep.
// Strip comments with a small scanner that tracks string, template and REGEX
// literal state, plus block/line comments, so only real comments are removed.
function stripComments(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  // `prevSig` = last non-space code char, used to decide whether a `/` starts a
  // regex literal or is a division operator.
  let prevSig = '';
  const regexAllowed = () => prevSig === '' || /[({[=,:;!&|?+\-*%<>~^]/.test(prevSig) || /^(return|typeof|instanceof|in|of|new|delete|void|throw|case|do|else)$/.test(prevSig);
  const readQuoted = (q) => {
    out += src[i]; i += 1; // opening quote
    while (i < n) {
      const ch = src[i];
      out += ch;
      if (ch === '\\') { i += 1; if (i < n) out += src[i]; i += 1; continue; }
      i += 1;
      if (ch === q) return;
    }
  };
  while (i < n) {
    const c = src[i];
    const next = src[i + 1];
    if (c === '/' && next === '/') {
      // line comment: drop to end of line (keep the newline)
      i += 2;
      while (i < n && src[i] !== '\n') i += 1;
      continue;
    }
    if (c === '/' && next === '*') {
      // block comment: drop through the closing */
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }
    if (c === '"' || c === "'") { readQuoted(c); prevSig = 's'; continue; }
    if (c === '`') {
      // template literal: copy verbatim, handling ${ … } nesting crudely by
      // tracking backtick state (nested templates re-enter via readQuoted-free path)
      out += c; i += 1;
      while (i < n) {
        const ch = src[i];
        if (ch === '\\') { out += ch; i += 1; if (i < n) { out += src[i]; i += 1; } continue; }
        if (ch === '`') { out += ch; i += 1; break; }
        // A `//` or `/* */` inside ${ } is code; leaving it intact is safe for the
        // grep (it is code, not a comment we must strip). Copy verbatim.
        out += ch; i += 1;
      }
      prevSig = 's';
      continue;
    }
    if (c === '/' && regexAllowed()) {
      // regex literal: copy verbatim including the `//` it may contain
      out += c; i += 1;
      let inClass = false;
      while (i < n) {
        const ch = src[i];
        if (ch === '\\') { out += ch; i += 1; if (i < n) { out += src[i]; i += 1; } continue; }
        out += ch; i += 1;
        if (ch === '[') inClass = true;
        else if (ch === ']') inClass = false;
        else if (ch === '/' && !inClass) break;
        else if (ch === '\n') break; // unterminated; bail at line end
      }
      // flags
      while (i < n && /[a-z]/i.test(src[i])) { out += src[i]; i += 1; }
      prevSig = '/';
      continue;
    }
    out += c;
    if (!/\s/.test(c)) prevSig = c;
    i += 1;
  }
  return out;
}

function sourceCheck() {
  const file = path.join(__dirname, 'serve.js');
  let src = '';
  try { src = fs.readFileSync(file, 'utf8'); } catch { return { activeMapOccurrences: -1, controlRouteOccurrences: -1, commentOnly: false, error: 'serve.js unreadable' }; }
  const code = stripComments(src);
  const activeMapOccurrences = (code.match(/\bactiveMap\b/g) || []).length;
  const controlRouteOccurrences = (code.match(/\/__map\//g) || []).length;
  return {
    activeMapOccurrences,
    controlRouteOccurrences,
    // The words may appear in comments (explaining what was removed) — that is
    // what makes the zero counts meaningful. Their absence from the raw text
    // proves the grep has nothing to ignore (and that this check can see code).
    commentOnly: /activeMap/.test(src) && activeMapOccurrences === 0,
    rawActiveMapOccurrences: (src.match(/\bactiveMap\b/g) || []).length,
    rawControlRouteOccurrences: (src.match(/\/__map\//g) || []).length,
    bytes: src.length,
  };
}

// Every spelling a browser or a hand-written URL can use to reach the shell.
// Post-normalisation the first seven all resolve to the root index document; the
// last one (`/index.html/../index.html`) normalises back to the root too. The
// separate NON_DOCUMENT_MISREADS list below holds spellings that must NOT be
// misread as a document (a trailing-slash directory, and traversal spellings
// built with `..`); see that list's comment for the exact paths.
const DOCUMENT_SPELLINGS = [
  '/',
  '/index.html',
  '/./index.html',
  '//index.html',
  '/INDEX.HTML',
  '/Index.Html',
  '/./',
  '/index.html/../index.html',
];
// Spellings that must NOT be served as a document: a trailing-slash directory
// (`/index.html/`), and POSIX/Windows traversal spellings that resolve back to
// the root index but whose raw form must not be treated as a document request
// (`/maps/metro/../index.html`, `/maps/metro/..\index.html`).
const NON_DOCUMENT_MISREADS = ['/index.html/', '/maps/metro/../index.html', '/maps/metro/..\\index.html'];

async function probe(port, opts = {}) {
  // Present worlds: those whose map.json exists under the served dir, computed
  // from disk by serveContract() and passed in as opts.worlds. Direct probe()
  // callers without opts.worlds (the wrong-server self-check fixtures below
  // the marker) fall back to the historic two-world assumption via
  // hasAmpangTree so their markers can still go provably FALSE.
  const presentWorlds = (Array.isArray(opts.worlds) ? opts.worlds
    : WORLDS.slice(0, opts.hasAmpangTree === false ? 1 : 2)).filter((w) => WORLDS.includes(w));
  const isFixture = !!opts.fixture;
  const requests = [];
  const markers = {};
  const errors = [];
  const warnings = [];
  const check = (name, pass, detail) => {
    markers[name] = !!pass;
    if (!pass) errors.push(`marker failed: ${name}${detail ? ' — ' + detail : ''}`);
  };
  const doGet = async (p) => {
    const r = await request(port, p);
    requests.push({ method: 'GET', path: p, status: r.status });
    return r;
  };

  // 1. Document 200 + shell marker when this build carries one.
  const root = await doGet('/');
  const hasShellOnDisk = !!opts.hasShell;
  check('documentOk', root.status === 200 && root.body.length > 0 &&
    (!hasShellOnDisk || root.body.includes('id="title-shell"')),
    `GET / → ${root.status}${hasShellOnDisk && !root.body.includes('id="title-shell"') ? ' (missing #title-shell)' : ''}`);

  // 2. Unknown world → 400, for EVERY document spelling (CR-01 class). A 400 must
  // also NAME the refused world (the body is the operator's diagnosis).
  const spellingRows = [];
  let namedWrong = null;
  for (const sp of DOCUMENT_SPELLINGS) {
    const r = await doGet(sp + '?map=foo');
    spellingRows.push({ path: sp + '?map=foo', status: r.status, named: /foo/.test(r.body) });
    if (r.status !== 400) errors.push(`spelling: ${sp}?map=foo → ${r.status}, expected 400`);
    else if (!/foo/.test(r.body) && namedWrong !== false) namedWrong = sp;
  }
  check('badWorldRejected', spellingRows.every((r) => r.status === 400),
    `statuses ${JSON.stringify(spellingRows.map((r) => r.status))} for ${spellingRows.length} spellings`);
  check('badWorldNamed', spellingRows.every((r) => r.status === 400 && r.named),
    namedWrong ? `${namedWrong}?map=foo did not name the world` : 'every 400 names the refused world');

  // 2b. The same spellings accept a real world — the 400 is about the world,
  // not the spelling.
  const validRows = [];
  for (const sp of DOCUMENT_SPELLINGS) {
    const r = await doGet(sp + '?map=ampang');
    validRows.push({ path: sp + '?map=ampang', status: r.status });
    if (r.status !== 200) errors.push(`spelling: ${sp}?map=ampang → ${r.status}, expected 200`);
  }
  check('documentSpellingsOk', validRows.every((r) => r.status === 200),
    `statuses ${JSON.stringify(validRows.map((r) => r.status))}`);

  // 3. Spellings that normalise AWAY from the document must never be served as
  // the shell. (They are ordinary asset paths: 404, or 200 only if a real file
  // happens to live there — the body must not be the shell.)
  const misreadRows = [];
  let misreadShell = false;
  for (const sp of NON_DOCUMENT_MISREADS) {
    const r = await doGet(sp);
    misreadRows.push({ path: sp, status: r.status });
    if (r.status === 200 && hasShellOnDisk && r.body.includes('id="title-shell"')) {
      misreadShell = true;
      errors.push(`spelling: ${sp} served the shell; a non-document spelling reached the document`);
    }
  }
  check('nonDocumentMisreadsNotShell', !misreadShell,
    misreadRows.map((r) => `${r.path}→${r.status}`).join(', '));

  // 4. The former map-switch control endpoint is gone.
  const c1 = await doGet('/__map/ampang');
  const c2 = await doGet('/__map/');
  const c3 = await doGet('/__map/metro?map=metro');
  check('controlEndpointGone', c1.status === 404 && c2.status === 404 && c3.status === 404,
    `statuses ${c1.status}/${c2.status}/${c3.status}`);

  // 5. Unknown map path → 404.
  const u1 = await doGet('/maps/foo/map.json');
  const u2 = await doGet('/maps/../maps/foo/map.json');
  check('unknownMapPath404', u1.status === 404 && u2.status === 404, `statuses ${u1.status}/${u2.status}`);

  // 5b. The whitelist governs DOCUMENTS only: a map.json URL that merely carries
  // ?map=foo is still a map request. Traversal out of the root is refused.
  const nonDoc = await doGet(`/maps/${isFixture ? 'metro' : 'metro'}/map.json?map=foo`);
  check('whitelistGovernsDocumentsOnly', nonDoc.status === 200, `/maps/metro/map.json?map=foo → ${nonDoc.status}, expected 200`);
  const trav = [];
  for (const sp of ['/../serve-contract-secret.txt', '/maps/../../serve-contract-secret.txt', '/%2e%2e/serve-contract-secret.txt']) {
    const r = await doGet(sp);
    trav.push({ path: sp, status: r.status, leaked: /LEAKED/.test(r.body) });
    if (r.status === 200 || /LEAKED/.test(r.body)) errors.push(`traversal: ${sp} → ${r.status}${/LEAKED/.test(r.body) ? ' (content leaked)' : ''}`);
  }
  check('traversalRefused', trav.every((r) => r.status !== 200 && !r.leaked), trav.map((r) => `${r.path}→${r.status}`).join(', '));

  // 6. Valid documents for both worlds. In fixture mode maps/ampang exists (the
  // staged two-world dir), so this is a real read; in a real build it is the
  // routed tree.
  const a = await doGet('/?map=ampang');
  const m = await doGet('/?map=metro');
  check('ampangDocumentOk', a.status === 200, `status ${a.status}`);
  check('metroDocumentOk', m.status === 200, `status ${m.status}`);
  if (presentWorlds.includes('putrajaya_test')) {
    const pj = await doGet('/?map=putrajaya_test');
    check('putrajayaDocumentOk', pj.status === 200, `status ${pj.status}`);
  }

  // 7. Request-path-only resolution — the actual statelessness assertion.
  // The retired `activeMap` global let a `?map=metro` document request decide
  // what a LATER `/maps/ampang/map.json` returned. So: first pin each world's
  // bytes with no preceding document request; then hammer the other world's
  // document between reads; every read must still match its own pinned bytes.
  // This proves the answer comes from the request path, not from history.
  // (`worldsByteDistinct` records whether the two trees differ; a mod build whose
  // overlay routes the same map to both trees is byte-identical (D-17) and still
  // passes — content identity is verify --map-name’s job, CR-02.)
  markers.presentCount = presentWorlds.length;
  markers.presentWorlds = presentWorlds.slice();
  let worldPathIsolation = null;
  if (presentWorlds.length < 2) {
    // Present-worlds logic (16-01): with fewer than two trees on disk there is
    // no ordered pair to steer between, so isolation is vacuously satisfied —
    // recorded explicitly (presentCount + this reason), never silently. This
    // replaces the WR-07 insufficient/null skip: builds/metro genuinely ships
    // one world, and a vacuous true with the count on record is the honest
    // marker (the run-verify-gate still requires exactly `true`).
    const why = `only ${presentWorlds.length} present world(s) in this build (${presentWorlds.join(', ') || 'none'})`;
    markers.worldPathIsolationSkipped = why;
    markers.worldPathIsolation = true;
    // INFORMATIONAL ONLY: <2 trees can never be byte-distinct, and `false` is
    // expected/correct here (and on the Ampang-clone builds below). It must
    // never fail the verdict.
    markers.worldsByteDistinct = false;
    worldPathIsolation = true;
    warnings.push(`worldPathIsolation vacuously satisfied — ${why} (presentCount=${presentWorlds.length} recorded; no pairs steered; worldsByteDistinct informational)`);
  } else {
    const fpOf = (r) => r.body.length + ':' + (r.body.length ? r.body.charCodeAt(0) + r.body.charCodeAt(r.body.length - 1) + r.body.charCodeAt(Math.floor(r.body.length / 2)) : 0);
    const base = {};
    let all200 = true;
    for (const w of presentWorlds) {
      const r = await doGet(`/maps/${w}/map.json`);
      if (r.status !== 200) all200 = false;
      base[w] = { status: r.status, bytes: r.body.length, fp: fpOf(r) };
    }
    const observed = [];
    let stable = true;
    for (let i = 0; i < 3; i++) {
      for (const doc of presentWorlds) {
        for (const read of presentWorlds) {
          if (read === doc) continue;
          await doGet(`/?map=${doc}`); // a document request must not steer the next read
          const r = await doGet(`/maps/${read}/map.json`);
          const row = { after: doc, read, status: r.status, bytes: r.body.length, fp: fpOf(r), match: fpOf(r) === base[read].fp };
          observed.push(row);
          if (r.status !== 200 || !row.match) stable = false;
        }
      }
    }
    // INFORMATIONAL ONLY: ">1 distinct fingerprint among present trees".
    // False is expected and correct on builds/ampang (the metro tree is the
    // D-17 Ampang clone, fingerprints collide by design) and must never fail.
    const distinct = new Set(presentWorlds.map((w) => base[w].fp)).size > 1;
    markers.worldsByteDistinct = distinct;
    worldPathIsolation = all200 && stable;
    markers.worldPathIsolation = worldPathIsolation;
    if (!worldPathIsolation) {
      errors.push(`marker failed: worldPathIsolation — ${!all200 ? 'a world path did not serve 200' : 'a document request steered a later map read (server state)'} (${JSON.stringify(observed)})`);
    }
    if (!distinct && all200) warnings.push(`worldPathIsolation: present world trees (${presentWorlds.join(', ')}) are byte-identical in this build (path-only resolution proven by steering probes; content identity is verify --map-name’s job; worldsByteDistinct informational)`);
  }

  // 8. D-09 source check (grep-level, supplementary evidence — T-11-04).
  const src = opts.sourceCheck || sourceCheck();
  markers.serveHasNoMapState = src.activeMapOccurrences === 0 && src.controlRouteOccurrences === 0 && src.bytes > 0;
  if (!markers.serveHasNoMapState) {
    errors.push(`marker failed: serveHasNoMapState — activeMap×${src.activeMapOccurrences}, /__map/×${src.controlRouteOccurrences}`);
  }

  return { markers, requests, errors, warnings, sourceCheck: src, spellingRows, misreadRows, worldPathIsolation };
}

async function serveContract(dir, opts = {}) {
  const started = Date.now();
  const errors = [];
  const warnings = [];
  if (!dir || !fs.existsSync(dir)) return { ok: false, verb: 'serve-contract', dir: dir || null, verdict: 'FAIL', markers: {}, requests: [], errors: [`directory not found: ${dir}`], durationMs: Date.now() - started };

  // Serve under the directory's REAL casing: Windows os.tmpdir() is all-caps on
  // disk but lower-cased by Node, and serve.js case-folds to judge root-ness, so
  // the root request only classifies as a document under the real name.
  let root = dir;
  try { root = fs.realpathSync.native(dir); } catch {}

  let hasShell = false;
  try { hasShell = fs.readFileSync(path.join(root, 'index.html'), 'utf8').includes('id="title-shell"'); } catch {}
  const hasAmpangTree = fs.existsSync(path.join(root, 'maps', 'ampang', 'map.json'));
  const presentWorlds = WORLDS.filter((w) => fs.existsSync(path.join(root, 'maps', w, 'map.json')));

  const srv = await startServer(root);
  if (!srv.ok) return { ok: false, verb: 'serve-contract', dir, verdict: 'FAIL', markers: {}, requests: [], errors: [`serve failed to start: ${srv.error}`], durationMs: Date.now() - started };

  let result;
  const jobsMarkers = {};
  const matrixPaths = [];
  let offMatrix = null;
  let hostProbe = [];
  try {
    result = await probe(srv.port, {
      requireBothWorlds: opts.requireBothWorlds !== false,
      hasShell,
      hasAmpangTree,
      worlds: presentWorlds,
      sourceCheck: sourceCheck(),
      fixture: !!opts.fixture,
    });
    // Dev-only control plane reconciliation (Phase 19): with --jobs off,
    // POST /__jobs is an ordinary 404 document miss -- never a control route.
    const offPost = await requestPost(srv.port, '/__jobs', JSON.stringify({ kind: 'world', pin: 'probe', world: presentWorlds[0] || WORLDS[0] }), { Origin: `http://127.0.0.1:${srv.port}` });
    jobsMarkers.jobsOff404 = offPost.status === 404;
    // The document/asset matrix, captured on the jobs-off server first.
    const firstWorld = presentWorlds[0] || WORLDS[0];
    matrixPaths.push('/', '/index.html', `/maps/${firstWorld}/map.json`, '/__viewer/app.js', '/__extract/active.json');
    offMatrix = [];
    for (const p of matrixPaths) { const r = await request(srv.port, p); offMatrix.push({ status: r.status, body: r.body }); }
    // CR-01: a hostile Host header must be a 400, never a process crash. Each
    // probe is followed by an ordinary request, so the row also proves the
    // server is still answering afterwards.
    for (const h of [':::', '[::1', 'foo:bar:baz']) {
      const raw = await rawRequest(srv.port, `GET / HTTP/1.1\r\nHost: ${h}\r\nConnection: close\r\n\r\n`);
      const status = Number((/^HTTP\/1\.[01] (\d{3})/.exec(raw) || [])[1] || 0);
      const alive = (await request(srv.port, '/')).status === 200;
      hostProbe.push({ host: h, status, alive });
    }
    jobsMarkers.hostileHost400 = hostProbe.every((r) => r.status === 400 && r.alive);
  } finally {
    await srv.close();
  }

  // Second real server, same dir, jobs enabled: the list route answers and the
  // matrix must be byte-identical -- the control plane never affects mapping.
  const jobsSrv = await startServer(root, '127.0.0.1', true);
  if (!jobsSrv.ok) {
    jobsMarkers.jobsOnList = false;
    jobsMarkers.jobsOnIdentity = false;
    errors.push(`jobs-on server failed to start: ${jobsSrv.error}`);
  } else {
    try {
      jobsMarkers.jobsOnList = jobsOnListPredicate(await request(jobsSrv.port, '/__jobs'));
      const onMatrix = [];
      for (const p of matrixPaths) { const r = await request(jobsSrv.port, p); onMatrix.push({ status: r.status, body: r.body }); }
      jobsMarkers.jobsOnIdentity = sameMatrix(offMatrix, onMatrix);
    } finally {
      await jobsSrv.close();
    }
  }
  for (const [name, pass] of Object.entries(jobsMarkers)) {
    result.markers[name] = pass;
    if (!pass) errors.push(`marker failed: ${name}`);
  }
  if (jobsMarkers.hostileHost400 === false) errors.push(`hostile Host probe: ${JSON.stringify(hostProbe)}`);

  errors.push(...result.errors);
  warnings.push(...result.warnings);
  const verdict = errors.length === 0 ? 'PASS' : 'FAIL';
  return {
    ok: verdict === 'PASS',
    verb: 'serve-contract',
    dir,
    port: srv.port,
    verdict,
    markers: result.markers,
    worldPathIsolationSkipped: result.markers.worldPathIsolationSkipped || null,
    presentWorlds: result.markers.presentWorlds || presentWorlds,
    presentCount: result.markers.presentCount !== undefined ? result.markers.presentCount : presentWorlds.length,
    sourceCheck: result.sourceCheck,
    requestCount: result.requests.length,
    requests: result.requests.map((r) => `${r.method} ${r.path} → ${r.status}`),
    warnings,
    errors,
    durationMs: Date.now() - started,
  };
}

function throwawayServer(handler) {
  return new Promise((resolve) => {
    const srv = http.createServer(handler);
    srv.listen(0, '127.0.0.1', () => {
      resolve({
        port: srv.address().port,
        close: () => new Promise((r) => { try { srv.closeAllConnections(); } catch {} srv.close(() => r()); }),
      });
    });
  });
}

// ---- wrong-server fixtures (--self-check): prove each marker can go FALSE ----
function sleep(ms) { return new Promise((r) => { const t = setTimeout(r, ms); t.unref(); }); }

// Pre-Phase-10 serve: a process-global `activeMap` chosen by `?map=`, and a
// `/__map/` control endpoint. Documents always 200 (no whitelist), every asset
// path 200 (no 404 discipline), and a map read ignores its own path.
function makeActiveMapServer() {
  const state = { activeMap: 'metro' };
  return async (req, res) => {
    const p = req.url.split('?')[0];
    const q = new URL(req.url, 'http://x').searchParams;
    const send = (code, body, type = 'text/html') => { res.writeHead(code, { 'Content-Type': type }); res.end(body); };
    if (p.startsWith('/__map/')) return send(200, p.split('/')[2] || 'metro', 'text/plain');
    if (q.get('map') !== null) state.activeMap = q.get('map');
    if (/\/maps\/(metro|ampang)\/map\.json$/.test(p)) {
      await sleep(5);
      return send(200, JSON.stringify({ name: state.activeMap }), 'application/json');
    }
    return send(200, '<!doctype html><title>shell</title>');
  };
}

// A whitelist that only guards the literal `/index.html` (the CR-01 bug).
function makeLiteralOnlyServer() {
  return (req, res) => {
    const p = req.url.split('?')[0];
    const q = new URL(req.url, 'http://x').searchParams;
    const send = (code, body, type = 'text/html') => { res.writeHead(code, { 'Content-Type': type }); res.end(body); };
    if (p.startsWith('/__map/')) { res.writeHead(404); return res.end(); }
    if (p.startsWith('/maps/')) {
      if (!/\/maps\/(metro|ampang)\/map\.json$/.test(p)) { res.writeHead(404); return res.end(); }
      const w = p.split('/')[2];
      return send(200, JSON.stringify({ name: w, tag: w === 'ampang' ? 'aaaaaaaaaa' : 'bbbb' }), 'application/json');
    }
    if (DOCUMENT_SPELLINGS.includes(p)) {
      const w = q.get('map');
      if (w !== null && !['metro', 'ampang'].includes(w) && p === '/index.html') { res.writeHead(400); return res.end(`bad world: ${w}`); }
      return send(200, '<!doctype html><title>shell</title>');
    }
    res.writeHead(404); return res.end();
  };
}

// A server that leaks files above its root (no realpath containment).
function makeTraversalServer(root) {
  return (req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]);
    const send = (code, body, type = 'text/html') => { res.writeHead(code, { 'Content-Type': type }); res.end(body); };
    if (p.startsWith('/__map/')) { res.writeHead(404); return res.end(); }
    if (/\/maps\/(metro|ampang)\/map\.json$/.test(p)) {
      const w = p.split('/')[2];
      return send(200, JSON.stringify({ name: w, tag: w === 'ampang' ? 'aaaaaaaaaa' : 'bbbb' }), 'application/json');
    }
    if (p.startsWith('/maps/')) { res.writeHead(404); return res.end(); }
    if (DOCUMENT_SPELLINGS.includes(p)) {
      const q = new URL(req.url, 'http://x').searchParams;
      const w = q.get('map');
      if (w !== null && !['metro', 'ampang'].includes(w)) { res.writeHead(400); return res.end(`bad world: ${w}`); }
      return send(200, '<!doctype html><title>shell</title>');
    }
    // No containment: resolve straight against the root.
    const file = path.join(root, p);
    if (fs.existsSync(file) && fs.statSync(file).isFile()) return send(200, fs.readFileSync(file), 'text/plain');
    res.writeHead(404); return res.end();
  };
}

async function selfCheck() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'serve-fixture-'));
  const root = fs.realpathSync.native(tmp);
  fs.writeFileSync(path.join(root, 'index.html'), '<!doctype html><title>shell</title>');
  for (const w of WORLDS) {
    fs.mkdirSync(path.join(root, 'maps', w), { recursive: true });
    fs.writeFileSync(path.join(root, 'maps', w, 'map.json'), JSON.stringify({ name: w, tag: w === 'metro' ? 'bbbb' : 'aaaaaaaaaa' }));
  }
  fs.writeFileSync(path.join(path.dirname(root), 'serve-contract-secret.txt'), 'LEAKED');

  const CASES = [
    { name: 'real-serve', markers: null },
    { name: 'pre-phase10-activeMap-server', markers: ['badWorldRejected', 'controlEndpointGone', 'unknownMapPath404', 'worldPathIsolation', 'jobsOff404', 'jobsOnList'] },
    { name: 'literal-only-whitelist', markers: ['badWorldRejected'] },
    { name: 'traversal-leak', markers: ['traversalRefused'] },
  ];
  const cases = [];
  let ok = true;
  // WR-05 self-check: the comment stripper must NOT hide code after a `//` that
  // lives inside a regex literal (or a string). A false-clean strip would make the
  // serveHasNoMapState grep worthless. These unit cases run first.
  const stripperCases = [
    { name: 'regex-// keeps trailing code', src: 'const re = /https?:\\/\\//; const activeMap = 1;', mustKeep: 'activeMap' },
    { name: 'string-// keeps code', src: 'const s="// activeMap"; const q=1;', mustKeep: 'activeMap' },
    { name: 'line comment removed', src: 'const x=1; // activeMap\nconst y=2;', mustDrop: 'activeMap' },
    { name: 'block comment removed', src: '/* activeMap */ const z=3;', mustDrop: 'activeMap' },
    { name: 'regex /__map/ kept', src: 'const r=/\\/__map\\//;', mustKeep: '__map' },
  ];
  for (const sc of stripperCases) {
    const stripped = stripComments(sc.src);
    const keepOk = !sc.mustKeep || stripped.includes(sc.mustKeep);
    const dropOk = !sc.mustDrop || !stripped.includes(sc.mustDrop);
    const pass = keepOk && dropOk;
    if (!pass) ok = false;
    cases.push({ case: `stripper:${sc.name}`, verdict: pass ? 'PASS' : 'FAIL', expected: 'PASS', pass, markers: [{ marker: sc.mustKeep ? `keep:${sc.mustKeep}` : `drop:${sc.mustDrop}`, observed: stripped, expected: 'see name', pass }], errors: [] });
  }
  try {
    for (const c of CASES) {
      let verdict;
      if (c.name === 'real-serve') {
        verdict = await serveContract(root, { fixture: true });
      } else {
        const handler = c.name === 'pre-phase10-activeMap-server' ? makeActiveMapServer()
          : c.name === 'literal-only-whitelist' ? makeLiteralOnlyServer()
            : makeTraversalServer(root);
        const srv = await throwawayServer(handler);
        let result;
        try {
          result = await probe(srv.port, { hasShell: false, hasAmpangTree: true, fixture: true });
          if (c.name === 'pre-phase10-activeMap-server') {
            // This server 200s every path: the jobs-off 404 predicate must go
            // FALSE, and the list predicate must not be fooled by a 200 shell.
            const offPost = await requestPost(srv.port, '/__jobs', '{}', { Origin: `http://127.0.0.1:${srv.port}` });
            result.markers.jobsOff404 = offPost.status === 404;
            result.markers.jobsOnList = jobsOnListPredicate(await request(srv.port, '/__jobs'));
          }
        } finally { await srv.close(); }
        verdict = { verdict: result.errors.length ? 'FAIL' : 'PASS', markers: result.markers, errors: result.errors };
      }
      const expectPass = c.name === 'real-serve';
      let caseOk = expectPass ? verdict.verdict === 'PASS' : true;
      const rows = [];
      for (const m of (c.markers || [])) {
        const observed = verdict.markers[m];
        const passed = observed === false;
        if (!passed) caseOk = false;
        rows.push({ marker: m, observed, expected: false, pass: passed });
      }
      if (!caseOk) ok = false;
      cases.push({ case: c.name, verdict: verdict.verdict, expected: expectPass ? 'PASS' : 'markers FALSE', pass: caseOk, markers: rows, errors: caseOk ? [] : verdict.errors.slice(0, 4) });
    }
    // sameMatrix unit case: a mutated body must be detected, an equal copy must pass.
    {
      const a = [{ status: 200, body: 'abc' }, { status: 404, body: 'nf' }];
      const mutated = [{ status: 200, body: 'abc' }, { status: 404, body: 'other' }];
      const pass = sameMatrix(a, mutated) === false && sameMatrix(a, a.map((r) => ({ ...r }))) === true;
      if (!pass) ok = false;
      cases.push({ case: 'sameMatrix-mutation', verdict: pass ? 'PASS' : 'FAIL', expected: 'mutated body detected, equal copy passes', pass, markers: [], errors: [] });
    }
  } finally {
    try { fs.rmSync(path.join(path.dirname(root), 'serve-contract-secret.txt'), { force: true }); } catch {}
    try { fs.rmSync(root, { recursive: true, force: true }); } catch {}
  }
  console.log(JSON.stringify({ selfCheck: ok ? 'PASS' : 'FAIL', cases }, null, 2));
  process.exit(ok ? 0 : 1);
}

module.exports = { serveContract, probe, sourceCheck, stripComments, selfCheck, DOCUMENT_SPELLINGS, NON_DOCUMENT_MISREADS, freePort, request, requestPost, sameMatrix };
