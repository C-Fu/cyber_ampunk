// Phase 18 negative fixture: a putrajaya map body served under the metro tree
// must be REJECTED by the real servedMapNameMatches predicate (the one the
// select row gates on), while the correct tree is accepted. The fixture serves
// a scratch root over loopback where BOTH maps/metro/map.json and
// maps/putrajaya_test/map.json hold the putrajaya map bytes, so only the
// name/path/URL binding can tell them apart:
//   wrongTreeRejected    - putrajaya body at /maps/metro/map.json does NOT match
//                          expected world "metro"
//   rightTreeAccepted    - the same body at /maps/putrajaya_test/map.json DOES
//                          match expected world "putrajaya_test" (control)
//   predicateNotVacuous  - the metro-path body WOULD match if putrajaya_test
//                          were expected, so the rejection is the binding, not
//                          a predicate that always returns false
// Usage: node tools/check-wrong-tree-binding.js
// Exit codes: 0 pass, 1 a marker failed, 2 harness error.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { serve } = require('../toolkit/lib/serve.js');
const { servedMapNameMatches } = require('../toolkit/lib/verify.js');

const REPO = path.join(__dirname, '..');
const SOURCE_MAP = path.join(REPO, 'mods', 'putrajaya_test', 'overlay', 'maps', 'putrajaya_test', 'map.json');

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = http.createServer();
    srv.listen(0, '127.0.0.1', () => { const p = srv.address().port; srv.close(() => resolve(p)); });
    srv.on('error', reject);
  });
}

function get(port, p) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: p }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks) }));
    }).on('error', reject);
  });
}

(async () => {
  // Scratch root under os.tmpdir with only the two map files (T-18-03): the
  // server's containment applies, only the two known GETs are made, and the
  // server is closed and the tree removed in finally.
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'wrong-tree-binding-'));
  const failures = [];
  const markers = { wrongTreeRejected: false, rightTreeAccepted: false, predicateNotVacuous: false };
  const observed = { metroTreeName: null, putrajayaTreeName: null };
  let startup = null;
  try {
    const mapBytes = fs.readFileSync(SOURCE_MAP);
    for (const tree of ['metro', 'putrajaya_test']) {
      fs.mkdirSync(path.join(scratch, 'maps', tree), { recursive: true });
      fs.writeFileSync(path.join(scratch, 'maps', tree, 'map.json'), mapBytes);
    }
    startup = await serve(scratch, await freePort(), '127.0.0.1');
    if (!startup || startup.ok !== true) throw new Error(`scratch serve failed: ${JSON.stringify(startup)}`);
    const metroRes = await get(startup.port, '/maps/metro/map.json');
    const putRes = await get(startup.port, '/maps/putrajaya_test/map.json');
    if (metroRes.status !== 200) failures.push(`GET /maps/metro/map.json -> ${metroRes.status}`);
    if (putRes.status !== 200) failures.push(`GET /maps/putrajaya_test/map.json -> ${putRes.status}`);
    if (metroRes.status === 200) observed.metroTreeName = JSON.parse(metroRes.body.toString('utf8')).name;
    if (putRes.status === 200) observed.putrajayaTreeName = JSON.parse(putRes.body.toString('utf8')).name;
    markers.wrongTreeRejected = servedMapNameMatches(observed.metroTreeName, 'metro', null, '/maps/metro/map.json') === false;
    markers.rightTreeAccepted = servedMapNameMatches(observed.putrajayaTreeName, 'putrajaya_test', null, '/maps/putrajaya_test/map.json') === true;
    markers.predicateNotVacuous = servedMapNameMatches(observed.metroTreeName, 'putrajaya_test', null, '/maps/metro/map.json') === true;
    for (const [k, v] of Object.entries(markers)) if (!v) failures.push(`marker ${k} is false`);
  } finally {
    if (startup && startup.server) await new Promise((r) => startup.server.close(r));
    fs.rmSync(scratch, { recursive: true, force: true });
  }
  const ok = failures.length === 0;
  console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', markers, observed, failures }));
  process.exitCode = ok ? 0 : 1;
})().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
