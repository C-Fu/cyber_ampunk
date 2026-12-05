// Verify a captured site directory against the SHA-256 baseline manifest.
// Usage: node tools/check-capture.js [--dir captures/live] [--manifest data/capture-baseline.jsonl] [--selftest]
// Exit codes: 0 = all match, 1 = divergence (mutated/missing/extra), 2 = harness error.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const process = require('node:process');

function arg(name, def) {
  const i = process.argv.indexOf(name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const DEFAULT_DIR = 'captures/live';
const DEFAULT_MANIFEST = 'data/capture-baseline.jsonl';

function loadManifest(manifestPath) {
  if (!fs.existsSync(manifestPath)) {
    console.error(`MANIFEST ERROR: manifest not found: ${manifestPath}`);
    process.exit(2);
  }
  const entries = new Map();
  for (const line of fs.readFileSync(manifestPath, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const e = JSON.parse(line);
    entries.set(e.path, e);
  }
  return entries;
}

function walk(dir, base, acc) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, base, acc);
    else if (entry.isFile()) acc.push({ full, rel: path.relative(base, full).split(path.sep).join('/') });
  }
  return acc;
}

function sha256File(full) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(full));
  return hash.digest('hex');
}

function check(dir, manifestPath) {
  const manifest = loadManifest(manifestPath);
  if (!fs.existsSync(dir)) {
    console.error(`CHECK ERROR: directory not found: ${dir}`);
    return 2;
  }
  const files = walk(dir, dir, []);
  const onDisk = new Set(files.map((f) => f.rel));
  const mutated = [];
  let matched = 0;
  for (const f of files) {
    const expected = manifest.get(f.rel);
    if (!expected) continue; // handled as extra below
    const actual = sha256File(f.full);
    if (actual === expected.sha256) matched++;
    else mutated.push(`${f.rel} (expected ${expected.sha256.slice(0, 12)}…, got ${actual.slice(0, 12)}…)`);
  }
  const missing = [...manifest.keys()].filter((p) => !onDisk.has(p));
  const extra = [...onDisk].filter((p) => !manifest.has(p));

  const pass = !mutated.length && !missing.length && !extra.length && matched === manifest.size;
  console.log(`=== CAPTURE CHECK: ${dir} vs ${manifestPath}`);
  console.log(`checked ${manifest.size} / matched ${matched}`);
  if (mutated.length) console.log(`MUTATED (${mutated.length}):\n  ` + mutated.join('\n  '));
  if (missing.length) console.log(`MISSING (${missing.length}):\n  ` + missing.join('\n  '));
  if (extra.length) console.log(`EXTRA (${extra.length}):\n  ` + extra.join('\n  '));
  console.log(pass ? 'RESULT: unmutated' : 'RESULT: DIVERGED');
  // Machine-readable verdict: ONE emission point, always the LAST line of stdout, in the pass
  // AND the fail branch (node tools/inspect-verdict.js --run "…" reads the last line). It
  // used to be emitted in two separate branches, so a later console.log in either could have
  // pushed it off the last line.
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(pass
      ? { ok: true, verdict: 'PASS', check: 'capture', checked: manifest.size, matched }
      : { ok: false, verdict: 'FAIL', check: 'capture', checked: manifest.size, matched, mutated: mutated.length, missing: missing.length, extra: extra.length }));
  }
  return pass ? 0 : 1;
}

async function selftest() {
  // Negative test on a temp copy — the real capture is never written to.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-selftest-'));
  let failures = 0;
  try {
    // 1. Partial copy: 3 files from the manifest copied -> they match, rest missing => divergence.
    const manifest = loadManifest(DEFAULT_MANIFEST);
    const picked = [...manifest.keys()].slice(0, 3);
    for (const p of picked) {
      const dest = path.join(tmp, 'partial', p);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(path.join(DEFAULT_DIR, p), dest);
    }
    const r1 = check(path.join(tmp, 'partial'), DEFAULT_MANIFEST);
    if (r1 !== 1) { console.log('SELFTEST FAIL: partial copy should diverge (exit 1)'); failures++; }

    // 2. Full copy with one byte flipped -> mutation detected.
    const full = path.join(tmp, 'full');
    fs.cpSync(DEFAULT_DIR, full, { recursive: true });
    const victimRel = picked[0];
    const victim = path.join(full, victimRel);
    const buf = fs.readFileSync(victim);
    buf[buf.length - 1] = buf[buf.length - 1] ^ 0x01;
    fs.writeFileSync(victim, buf);
    const r2 = check(full, DEFAULT_MANIFEST);
    if (r2 !== 1) { console.log('SELFTEST FAIL: mutated copy should diverge (exit 1)'); failures++; }

    // 3. Pristine full copy -> exit 0.
    const pristine = path.join(tmp, 'pristine');
    fs.cpSync(DEFAULT_DIR, pristine, { recursive: true });
    const r3 = check(pristine, DEFAULT_MANIFEST);
    if (r3 !== 0) { console.log('SELFTEST FAIL: pristine copy should pass (exit 0)'); failures++; }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  if (failures) return 1;
  console.log('SELFTEST PASS');
  return 0;
}

(async () => {
  if (process.argv.includes('--selftest')) {
    process.exit(await selftest());
  }
  const dir = arg('--dir', DEFAULT_DIR);
  const manifest = arg('--manifest', DEFAULT_MANIFEST);
  process.exit(check(dir, manifest));
})().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
