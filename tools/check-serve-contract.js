// Serve-contract checker (Phase 11 BOOT-05): browser-free proof that `toolkit
// serve` is stateless and rejects everything it must reject. Folds in the CR-01
// document-spelling suite (formerly serve-contract.selfcheck.js) via
// toolkit/lib/serve-contract.js — one contract, one implementation.
// Usage:
//   node tools/check-serve-contract.js [<build-dir>]        (default builds/ampang)
//   node tools/check-serve-contract.js --self-check
//   node tools/check-serve-contract.js --two-world
// --self-check runs the real server against a staged fixture (must PASS), then
// three deliberately wrong servers (must make their marker FALSE): the pre-Phase-10
// activeMap server, the literal-only whitelist (CR-01), and a root-escaping server.
// --two-world stages metro (builds/metro) next to ampang (mods/ampang) in a temp
// dir to prove request-path resolution against genuinely different worlds.
// Exit codes: 0 PASS, 1 FAIL, 2 harness error.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const process = require('node:process');
const { serveContract, selfCheck: runSelfCheck } = require('../toolkit/lib/serve-contract.js');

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

async function selfCheck() {
  return runSelfCheck();
}

// Two-world staged probe: the pristine capture tree (metro) + the mod's ampang
// tree in a throwaway temp build. Never writes inside the repo.
async function twoWorldProbe() {
  const ampangSrc = path.join('mods', 'ampang', 'overlay', 'maps', 'ampang', 'map.json');
  const metroSrc = path.join('builds', 'metro', 'maps', 'metro', 'map.json');
  if (!fs.existsSync(ampangSrc) || !fs.existsSync(metroSrc)) {
    console.error(`HARNESS ERROR: two-world probe needs ${ampangSrc} and ${metroSrc} (run: node toolkit/index.js deploy --pristine --from captures/live builds/metro)`);
    process.exit(2);
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'serve-two-world-'));
  const root = fs.realpathSync.native(tmp);
  try {
    fs.writeFileSync(path.join(root, 'index.html'), '<!doctype html><title>two-world</title>');
    for (const w of ['metro', 'ampang']) fs.mkdirSync(path.join(root, 'maps', w), { recursive: true });
    fs.copyFileSync(metroSrc, path.join(root, 'maps', 'metro', 'map.json'));
    fs.copyFileSync(ampangSrc, path.join(root, 'maps', 'ampang', 'map.json'));
    const verdict = await serveContract(root, { fixture: true });
    const out = {
      twoWorld: verdict.verdict,
      ok: verdict.verdict === 'PASS' && verdict.markers.worldsByteDistinct === true,
      worlds: {
        metro: JSON.parse(fs.readFileSync(metroSrc, 'utf8')).name,
        ampang: JSON.parse(fs.readFileSync(ampangSrc, 'utf8')).name,
      },
      markers: verdict.markers,
      errors: verdict.errors,
    };
    console.log(JSON.stringify(out, null, 2));
    process.exit(verdict.verdict === 'PASS' && verdict.markers.worldsByteDistinct === true ? 0 : 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

(async () => {
  if (process.argv.includes('--self-check')) return selfCheck();
  if (process.argv.includes('--two-world')) return twoWorldProbe();
  const dir = process.argv.slice(2).find((a) => !a.startsWith('--')) || 'builds/ampang';
  if (!fs.existsSync(dir)) {
    console.error(`HARNESS ERROR: build dir not found: ${dir} (run: node toolkit/index.js deploy mods/ampang ${dir} --map ampang)`);
    process.exit(2);
  }
  const verdict = await serveContract(dir);
  console.log(JSON.stringify(verdict, null, 2));
  process.exit(verdict.verdict === 'PASS' ? 0 : 1);
})().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
