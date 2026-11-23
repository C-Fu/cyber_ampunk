// Full audit: regenerate the SHA-256 manifest into a temp file and compare
// against the committed baseline. Reports identical/diff without touching the baseline.
// Usage: node tools/audit-capture.js  (npm run audit:capture)
// Exit codes: 0 = identical, 1 = differs, 2 = harness error.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const process = require('node:process');

const DEFAULT_DIR = 'captures/live';
const BASELINE = 'data/capture-baseline.jsonl';

(async () => {
  const tmp = path.join(os.tmpdir(), `capture-audit-${Date.now()}.jsonl`);
  try {
    execFileSync(process.execPath, ['tools/capture-manifest.js', '--dir', DEFAULT_DIR, '--out', tmp], { stdio: ['ignore', 'pipe', 'inherit'] });
    const a = fs.readFileSync(BASELINE, 'utf8').split('\n').filter(Boolean);
    const b = fs.readFileSync(tmp, 'utf8').split('\n').filter(Boolean);
    if (a.length !== b.length) {
      console.log(`AUDIT: DIFFERS (baseline ${a.length} entries vs regenerated ${b.length})`);
      process.exit(1);
    }
    const diffs = [];
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) diffs.push(`  baseline: ${a[i]}\n  current:  ${b[i]}`);
    }
    if (diffs.length) {
      console.log(`AUDIT: DIFFERS (${diffs.length} entries changed)`);
      console.log(diffs.slice(0, 20).join('\n'));
      process.exit(1);
    }
    console.log(`AUDIT: identical (${a.length} entries, all hashes match)`);
    process.exit(0);
  } finally {
    try { fs.rmSync(tmp, { force: true }); } catch {}
  }
})().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
