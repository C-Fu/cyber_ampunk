// Static check: toolkit/lib/verify.js carries the page-init GPU probe and the
// hashed-entry classifier the title scenario depends on (Phase 11 plan 11-02).
// Prints one `token:<bool>` line per required token; exits 1 if any is false.
const fs = require('node:fs');
const path = require('node:path');

const file = path.join(__dirname, '..', 'toolkit', 'lib', 'verify.js');
const text = fs.readFileSync(file, 'utf8');
const TOKENS = ['GPU_INIT_SCRIPT', '__gpuProbe', 'requestAdapter', 'isHashedEntry'];

let ok = true;
for (const token of TOKENS) {
  const found = text.includes(token);
  if (!found) ok = false;
  console.log(`${token}:${found}`);
}
process.exit(ok ? 0 : 1);
