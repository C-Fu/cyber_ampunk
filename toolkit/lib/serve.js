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
    if (p === '/') p = '/index.html';

    // Document request only: whitelist the world. Nothing is stored — the value
    // is validated and dropped; the bundle re-reads it from its own URL.
    if (p === '/index.html') {
      const w = urlObj.searchParams.get('map');
      if (w !== null && !WORLDS.has(w)) {
        res.writeHead(400, { 'Content-Type': 'text/plain' });
        res.end('bad world: ' + w);
        return;
      }
    }

    // Plain path → file. No rewriting of any kind.
    const f = path.join(root, p);
    if (f !== indexPath && !f.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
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
      resolve({
        ok: true, serving: true, dir: root, port,
        host: boundHost,
        url: `http://${boundHost === '::' || boundHost === '0.0.0.0' ? 'localhost' : boundHost}:${port}/`,
      });
    });
  });
}

module.exports = { serve, latestBuild };
