// serve contract selfcheck (BOOT-03 / CR-01): the `?map=` world whitelist must
// hold for EVERY spelling of the document request, not just the literal
// `/index.html`. Runs the real toolkit/lib/serve.js against a throwaway temp dir:
//   - every document spelling with `?map=foo` → 400 (unknown world)
//   - every document spelling with `?map=metro` / `?map=ampang` / no map → 200 shell
//   - non-document requests are untouched (no whitelist): `/maps/metro/map.json`
//     and `/maps/metro/map.json?map=foo` both 200; unknown asset → 404
//   - traversal: `/../../etc/passwd`-style → 403
// Exit 0 = contract holds, 1 = a case failed, 2 = harness error.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const process = require('node:process');
const { serve } = require('./serve.js');

const SHELL = '<!doctype html><title>shell</title>';
const MAP = '{"name":"metro"}';

function request(port, rawPath) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: rawPath, method: 'GET' }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { body += d; });
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'serve-contract-'));
  // `realpathSync.native` returns the OS's REAL casing; on Windows os.tmpdir() is
  // all-caps on disk but lower-cased by Node, so a case-folded comparison between
  // the two would miss the root itself. Serve the directory under its real casing.
  const root = fs.realpathSync.native(tmp);
  fs.writeFileSync(path.join(root, 'index.html'), SHELL);
  fs.mkdirSync(path.join(root, 'maps', 'metro'), { recursive: true });
  fs.writeFileSync(path.join(root, 'maps', 'metro', 'map.json'), MAP);

  const port = 8700 + Math.floor(Math.random() * 200);
  const started = await serve(root, String(port), '127.0.0.1');
  if (!started.ok) {
    console.error('HARNESS ERROR: serve failed to start:', started.error);
    process.exit(2);
  }

  // Every spelling a browser or a hand-written URL can use to reach the shell.
  // `/index.html/` and `/maps/metro/../index.html` are NOT documents after
  // normalisation (they name `index.html/index.html` and `maps/index.html`), so
  // they are assets like any other: the whitelist does not apply, and they 404.
  // That is the correct outcome — the shell is reached only via document paths.
  const documentSpellings = [
    '/',
    '/index.html',
    '/./index.html',
    '//index.html',
    '/INDEX.HTML',
    '/Index.Html',
    '/./',
    '/../../index.html',
  ];
  const nonDocumentMisreads = ['/index.html/', '/maps/metro/../index.html', '/maps/metro/..\\index.html'];

  let failures = 0;
  const fail = (msg) => { failures += 1; console.log('FAIL: ' + msg); };

  // 1. Unknown world → 400, for every document spelling.
  for (const sp of documentSpellings) {
    const r = await request(port, sp + '?map=foo');
    if (r.status !== 400) fail(`${sp}?map=foo → ${r.status}, expected 400`);
    else if (!/bad world: foo/.test(r.body)) fail(`${sp}?map=foo body did not name the world: ${JSON.stringify(r.body)}`);
  }

  // 2. Valid / absent world → 200 shell, for every document spelling.
  for (const sp of documentSpellings) {
    for (const q of ['', '?map=metro', '?map=ampang']) {
      const r = await request(port, sp + q);
      if (r.status !== 200) fail(`${sp}${q} → ${r.status}, expected 200`);
      else if (!r.body.includes('shell')) fail(`${sp}${q} served a non-shell body`);
    }
  }

  // 3. Non-document requests are untouched by the whitelist.
  for (const sp of ['/maps/metro/map.json', '/maps/metro/map.json?map=foo', '/maps/metro/map.json?map=metro']) {
    const r = await request(port, sp);
    if (r.status !== 200 || !r.body.includes('"metro"')) fail(`${sp} → ${r.status}, expected the staged map.json 200`);
  }
  const missing = await request(port, '/assets/nope.js?map=foo');
  if (missing.status !== 404) fail(`/assets/nope.js?map=foo → ${missing.status}, expected 404`);

  // 3b. Document-adjacent spellings that normalise AWAY from the shell are not
  // documents: they must never be served as the shell (200 + shell body).
  for (const sp of nonDocumentMisreads) {
    const r = await request(port, sp);
    if (r.status === 200 && r.body.includes('shell')) fail(`${sp} → 200 shell; a non-document spelling reached the shell`);
  }

  // 4. Traversal out of the served root is refused (`.secret` sits one level above
  //    the served dir, inside the temp parent — it must never be readable).
  const parent = path.dirname(root);
  fs.writeFileSync(path.join(parent, 'serve-contract-secret.txt'), 'LEAKED');
  for (const sp of ['/../serve-contract-secret.txt', '/maps/../../serve-contract-secret.txt', '/%2e%2e/serve-contract-secret.txt']) {
    const r = await request(port, sp);
    if (r.status === 200) fail(`${sp} → 200; traversal escaped the served root`);
    if (/LEAKED/.test(r.body)) fail(`${sp} leaked content outside the served root`);
  }

  const ok = failures === 0;
  console.log(ok ? 'SERVE CONTRACT PASS' : `SERVE CONTRACT FAIL (${failures})`);
  process.exit(ok ? 0 : 1);
}

main().catch((e) => {
  console.error('HARNESS ERROR:', e);
  process.exit(2);
});
