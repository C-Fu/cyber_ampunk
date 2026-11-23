// Byte-identical round-trip gate for the captured map/kit JSON files.
// Proves read → JSON.parse → re-serialize reproduces the original bytes exactly
// (map.json: minified, no indent; kit.json: 1-space indent; neither has a trailing newline).
// Usage: node tools/roundtrip-map.js
// Exit codes: 0 = both identical + negative detection works, 1 = divergence, 2 = harness error.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const process = require('node:process');

const FILES = [
  { path: 'captures/live/maps/metro/map.json', label: 'map.json', indent: null },
  { path: 'captures/live/models/game/city/kit.json', label: 'kit.json', indent: 1 },
];

(async () => {
  let ok = true;

  for (const f of FILES) {
    const raw = fs.readFileSync(f.path);
    const obj = JSON.parse(raw.toString('utf8'));
    const out = JSON.stringify(obj, null, f.indent);
    const identical = Buffer.compare(Buffer.from(out, 'utf8'), raw) === 0;
    console.log(`${f.label}: ${identical ? 'IDENTICAL' : 'DIVERGED'} (${raw.length} bytes${identical ? '' : `, reserialized ${Buffer.byteLength(out)})`})`);
    if (!identical) ok = false;
  }

  // Negative: a mutated temp copy must be detected as divergent (never touch the real files).
  // Mutation is chosen so the file stays valid JSON (value digit flipped), proving the
  // byte comparison — not a parse failure — is what catches divergence.
  const raw = fs.readFileSync(FILES[0].path);
  const mutated = Buffer.from(raw);
  const s = mutated.toString('utf8');
  const idx = s.indexOf('"scale":') + '"scale":'.length;
  mutated.write(String((Number(s[idx]) + 1) % 10), idx);
  const tmp = path.join(os.tmpdir(), `roundtrip-negative-${Date.now()}.json`);
  fs.writeFileSync(tmp, mutated);
  const mutatedObj = JSON.parse(fs.readFileSync(tmp, 'utf8'));
  const back = JSON.stringify(mutatedObj);
  const negativeDetected = Buffer.compare(Buffer.from(back, 'utf8'), raw) !== 0;
  console.log(`negative (mutated temp copy): ${negativeDetected ? 'DETECTED' : 'NOT DETECTED'}`);
  fs.rmSync(tmp, { force: true });
  if (!negativeDetected) ok = false;

  console.log(ok ? 'RESULT: round-trip gate passed' : 'RESULT: ROUND-TRIP GATE FAILED');
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
