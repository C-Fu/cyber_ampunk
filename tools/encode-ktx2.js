// KTX2 ETC1S encode stage: wraps the ktx2tools toktx binary (KTX-Tools 4.4.0).
// Matches the captured plaster triple's convention: ETC1S (--bcmp), mips,
// sRGB for color maps / linear (Non-Color) for normal+ORM.
// Usage: node tools/encode-ktx2.js <in.png> <out.ktx2> [--linear]
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');

function main() {
  const [inPath, outPath] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const linear = process.argv.includes('--linear');
  if (!inPath || !outPath) {
    console.error('usage: node tools/encode-ktx2.js <in.png> <out.ktx2> [--linear]');
    process.exit(2);
  }
  // KTX-Tools 4.x argument order: <outfile> <infile>; modern flag names.
  const oetf = linear ? ['--assign_oetf', 'linear'] : ['--assign_oetf', 'srgb'];
  const args = ['--bcmp', ...oetf, '--genmipmap', outPath, inPath];
  execFileSync(process.execPath, [path.join('node_modules', 'ktx2tools', 'toktx.js'), ...args], { stdio: 'inherit' });
  console.log(`encoded: ${outPath} (ETC1S, ${linear ? 'linear' : 'sRGB'}, mips)`);
}

try { main(); } catch (e) { console.error('HARNESS ERROR:', e.message); process.exit(2); }
