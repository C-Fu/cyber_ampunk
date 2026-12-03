// toolkit serve: stateless static server for a deployed copy (CLI-05, BOOT-03).
// Generalizes tools/serve.mjs: any directory, configurable port, same URL contract.
// stdout carries exactly the single startup JSON object; all later logging → stderr.
//
// Stateless contract: no map state. The world is chosen client-side (`?map=` at
// bundle module-eval → the bundle requests `/maps/<world>/…` itself); this server
// only maps request path → file. The former process-global active-map variable and
// the map-switch mutation endpoint are gone: they made "which world?" dependent on
// request history
// (cross-tab/cross-world leakage). The only `?map=` touch is the document-request
// whitelist below (D-12); no path rewriting exists anywhere in this file.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const MIME = {
  '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.hdr': 'application/octet-stream', '.glb': 'model/binary.gltf', '.gltf': 'model/gltf+json',
  '.ktx2': 'image/ktx2',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.txt': 'text/plain',
};

const WORLDS = new Set(['metro', 'ampang']);

// Is this request path a document (the title shell) rather than an asset?
// Decided by extension — `path.extname` ('.html', '' for extensionless/directory
// spellings) — never by comparing a raw request string to a literal. Takes the
// already-decoded, already-normalised pathname.
function isDocumentPath(p) {
  const clean = p.replace(/[\\/]+$/, '').split('?')[0];
  const ext = path.extname(clean).toLowerCase();
  return ext === '' || ext === '.html' || ext === '.htm';
}

function latestBuild() {
  const builds = 'builds';
  if (!fs.existsSync(builds)) return null;
  const entries = fs.readdirSync(builds)
    .map((n) => ({ n, mtime: fs.statSync(path.join(builds, n)).mtimeMs }))
    .filter((e) => fs.statSync(path.join(builds, e.n)).isDirectory())
    .sort((a, b) => b.mtime - a.mtime);
  return entries.length ? path.join(builds, entries[0].n) : null;
}

function serve(dirArg, portArg, hostArg) {
  const dir = dirArg || latestBuild();
  if (!dir || !fs.existsSync(dir)) {
    return { ok: false, error: dir ? `directory not found: ${dir}` : 'no directory given and no builds/ found' };
  }
  const root = path.resolve(dir);
  const port = Number(portArg || 8766);
  // Default '' → Node binds all interfaces (dual-stack ::). Pass --host 0.0.0.0 / 127.0.0.1 to pin.
  const host = hostArg || '';
  if (!(port > 0 && port < 65536)) {
    return { ok: false, error: `invalid port: ${portArg}` };
  }

  const indexPath = path.join(root, 'index.html');

  const server = http.createServer((req, res) => {
    const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    let p;
    try {
      p = decodeURIComponent(urlObj.pathname);
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      res.end('bad path');
      return;
    }
    // Canonicalise the request path before it is used for any decision, so every
    // spelling that reaches the same file gets the same treatment (CR-01):
    // decode once (above), backslashes → '/', posix-normalise (collapses `./`,
    // `..`, `//`, and strips a trailing slash). `/phone/../index.html`,
    // `//index.html` and `/INDEX.HTML` all end up as `/index.html`-shaped paths.
    p = path.posix.normalize(p.replace(/\\/g, '/'));
    if (!p.startsWith('/')) p = '/' + p;
    // Directory spelling (`/`, `/index.html/`, `/./`) → that directory's index
    // document. A plain path → file mapping, not a rewrite of "the world": the
    // extension test below is what decides "this request is a document".
    const dirSpelling = p === '/' || p.endsWith('/');
    if (dirSpelling) p += 'index.html';

    // The *file* (not the spelling) decides what the request is. On a
    // case-insensitive FS (Windows/macOS) `/INDEX.HTML` reads the same on-disk
    // file, so containment + identity are checked against the realpath,
    // case-folded. Every document spelling — `/`, `/index.html`, `/./index.html`,
    // `//index.html`, `/INDEX.HTML` — resolves to the same `resolvedIndex` and
    // therefore hits the same whitelist check.
    const f = path.resolve(root, '.' + p);
    let rootReal = root;
    let fReal = f;
    try { rootReal = fs.realpathSync.native(root); } catch { /* root always exists here */ }
    try { fReal = fs.realpathSync.native(f); } catch { /* path may not exist yet */ }
    const rootNorm = path.resolve(rootReal);
    const withinRoot = (p2) => p2 === rootNorm || p2.toLowerCase().startsWith(rootNorm.toLowerCase() + path.sep);
    const resolvedIndex = path.resolve(indexPath);
    const isDoc = withinRoot(fReal) &&
      (fReal.toLowerCase() === resolvedIndex.toLowerCase() || dirSpelling || isDocumentPath(p));

    // Document request only: whitelist the world. Nothing is stored — the value
    // is validated and dropped; the bundle re-reads it from its own URL.
    if (isDoc) {
      const w = urlObj.searchParams.get('map');
      if (w !== null && !WORLDS.has(w)) {
        res.writeHead(400, { 'Content-Type': 'text/plain' });
        res.end('bad world: ' + w);
        return;
      }
    }

    // Plain path → file. No rewriting of any kind. Non-document requests are
    // untouched by the whitelist above; the only containment guard is the root
    // prefix (string-resolved, and again against the realpath when the file exists).
    if (!withinRoot(f) || (fs.existsSync(f) && !withinRoot(fReal))) { res.writeHead(403); res.end(); return; }
    fs.readFile(f, (err, data) => {
      if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('404 ' + p); return; }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(f)] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      res.end(data);
    });
  });

  return new Promise((resolve) => {
    server.once('error', (e) => {
      resolve({ ok: false, dir: root, port, error: `cannot listen on port ${port}: ${e.code}` });
    });
    server.listen(port, host, () => {
      const addr = server.address() || {};
      const boundHost = addr.address || host || 'localhost';
      const startup = {
        ok: true, serving: true, dir: root, port,
        host: boundHost,
        url: `http://${boundHost === '::' || boundHost === '0.0.0.0' ? 'localhost' : boundHost}:${port}/`,
      };
      // Hand the listening http.Server to programmatic callers (serve-contract
      // needs to close it). Non-enumerable so the `toolkit serve` startup JSON is
      // byte-identical to before.
      Object.defineProperty(startup, 'server', { value: server, enumerable: false });
      resolve(startup);
    });
  });
}

module.exports = { serve, latestBuild, isDocumentPath };
