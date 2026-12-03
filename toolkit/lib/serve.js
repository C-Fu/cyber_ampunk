// toolkit serve: static server for a deployed copy (CLI-05).
// Generalizes tools/serve.mjs: any directory, configurable port, same URL contract.
// stdout carries exactly the single startup JSON object; all later logging → stderr.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const MIME = {
  '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.hdr': 'application/octet-stream', '.glb': 'model/binary.gltf', '.ktx2': 'image/ktx2',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.txt': 'text/plain',
};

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

  let activeMap = 'metro';

  const server = http.createServer((req, res) => {
    const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    let p = decodeURIComponent(urlObj.pathname);
    
    // Support ?map= query parameter on document/asset requests
    const queryMap = urlObj.searchParams.get('map');
    if (queryMap && (queryMap === 'metro' || queryMap === 'ampang')) {
      activeMap = queryMap;
    }

    // Control endpoint for serve-time map selection (SEL-03)
    if (p.startsWith('/__map/')) {
      const targetMap = p.slice('/__map/'.length).trim();
      if (targetMap) {
        activeMap = targetMap;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, activeMap }));
        return;
      }
    }

    if (p === '/') p = '/index.html';

    // Route /maps/metro/* requests to /maps/<activeMap>/* if not metro
    if (activeMap !== 'metro' && p.startsWith('/maps/metro/')) {
      p = '/maps/' + activeMap + '/' + p.slice('/maps/metro/'.length);
    }

    const f = path.join(root, p);
    if (!f.startsWith(root)) { res.writeHead(403); res.end(); return; }
    fs.readFile(f, (err, data) => {
      if (err) { res.writeHead(404); res.end('404 ' + p); return; }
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
