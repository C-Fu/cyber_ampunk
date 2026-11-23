// Generate a SHA-256 baseline manifest for a captured site directory.
// Usage: node tools/capture-manifest.js [--dir captures/live] [--out data/capture-baseline.jsonl]
// Output: JSON lines {"path","sha256","bytes"}, forward-slash relative paths, sorted by path.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const process = require('node:process');

function arg(name, def) {
  const i = process.argv.indexOf(name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const ROOT = arg('--dir', 'captures/live');
const OUT = arg('--out', 'data/capture-baseline.jsonl');

function walk(dir, base, acc) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, base, acc);
    else if (entry.isFile()) acc.push({ full, rel: path.relative(base, full).split(path.sep).join('/') });
  }
  return acc;
}

(async () => {
  if (!fs.existsSync(ROOT)) {
    console.error(`MANIFEST ERROR: directory not found: ${ROOT}`);
    process.exit(2);
  }
  const files = walk(ROOT, ROOT, []).sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
  const lines = [];
  for (const f of files) {
    const hash = crypto.createHash('sha256');
    await new Promise((resolve, reject) => {
      const stream = fs.createReadStream(f.full);
      stream.on('data', (c) => hash.update(c));
      stream.on('end', resolve);
      stream.on('error', reject);
    });
    const stat = fs.statSync(f.full);
    lines.push(JSON.stringify({ path: f.rel, sha256: hash.digest('hex'), bytes: stat.size }));
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, lines.join('\n') + '\n');
  console.log(`manifest written: ${OUT} (${lines.length} files from ${ROOT})`);
})().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
