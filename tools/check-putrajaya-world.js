// Offline phase check for the Putrajaya generator world (Phase 16).
// Scaffold land only (plan 16-02): the two Ampang byte-stability sections are
// fully implemented; the remaining sections (schema/bounds, determinism,
// spawn, census, shell, splice) land in plan 16-05. No pass-stub sections here.
// Checks:
//   ampangHashes   - committed Ampang map.json/landuse.png/minimap.png SHA-256
//                    equal the hard-coded constants below (never read back from
//                    the files under test, so drift can never self-agree)
//   ampangRerender - generate-minimap render() with omitted opts re-renders the
//                    committed Ampang map to byte-identical PNG hashes
// Usage: node tools/check-putrajaya-world.js
// Exit codes: 0 pass, 1 a check failed, 2 harness error.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const REPO = path.join(__dirname, '..');
const AMPANG_DIR = path.join(REPO, 'mods', 'ampang', 'overlay', 'maps', 'ampang');

// Committed Ampang hashes (GEN-08 byte-stability contract). Hard-coded
// expectations: if parameterisation moves a byte, this check FAILs naming
// expected/actual -- never re-record these to go green (no --snapshot, ever).
const EXPECTED = {
  mapJson: '81a9bb55b33839050e53dff3681e78d8b8aef35c452d2c05be234ec8e16d2142',
  landuse: '12dd40fff1017f816703511c5db5ca930418a6b0f9b3d89880348e52503b0235',
  minimap: '819a423159ab0bca78d487f043b20ae79063c66703d622adb43e737b96bdc0be',
};

const failures = [];
const checks = {};
function expect(cond, check, message) { if (!cond) failures.push({ check, message }); }
function mark(name, before) { checks[name] = failures.length === before; }
function sha256Hex(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}
function expectHash(actual, expected, check, label) {
  expect(actual === expected, check, `${label} SHA-256 ${actual} != expected ${expected}`);
}

async function main() {
  // Section: ampangHashes -- committed files, unchanged bytes.
  {
    const before = failures.length;
    expectHash(sha256Hex(path.join(AMPANG_DIR, 'map.json')), EXPECTED.mapJson, 'ampangHashes', 'map.json');
    expectHash(sha256Hex(path.join(AMPANG_DIR, 'landuse.png')), EXPECTED.landuse, 'ampangHashes', 'landuse.png');
    expectHash(sha256Hex(path.join(AMPANG_DIR, 'minimap.png')), EXPECTED.minimap, 'ampangHashes', 'minimap.png');
    mark('ampangHashes', before);
  }

  // Section: ampangRerender -- default-opts render() reproduces the PNGs.
  {
    const before = failures.length;
    const { render } = require('./generate-minimap.js');
    const map = JSON.parse(fs.readFileSync(path.join(AMPANG_DIR, 'map.json'), 'utf8'));
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'putrajaya-ampang-rerender-'));
    try {
      await render(map, tmpDir); // omitted opts: legacy defaults must be byte-identical
      expectHash(sha256Hex(path.join(tmpDir, 'landuse.png')), EXPECTED.landuse, 'ampangRerender', 're-rendered landuse.png');
      expectHash(sha256Hex(path.join(tmpDir, 'minimap.png')), EXPECTED.minimap, 'ampangRerender', 're-rendered minimap.png');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
    mark('ampangRerender', before);
  }

  const ok = failures.length === 0;
  console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', failures, checks }));
  return ok ? 0 : 1;
}

main().then((code) => { process.exitCode = code; }, (e) => { console.error('HARNESS ERROR:', e); process.exitCode = 2; });
