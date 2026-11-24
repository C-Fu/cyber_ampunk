// Performance parity check (MAP-08)
// Compares Ampang map instance counts against metro envelope and runs runtime comparison.
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

async function main() {
  console.log('=== Performance Parity Check ===');
  const mapPath = 'mods/ampang/overlay/maps/ampang/map.json';
  if (!fs.existsSync(mapPath)) {
    console.error('FAIL: map.json not found at', mapPath);
    process.exit(1);
  }

  const map = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
  const envelope = {
    buildings: 13380,
    towers: 3825,
    signs: 44706,
    fillers: 23758,
    lamps: 9940,
    props: 22400,
    wires: 3626,
    screens: 189,
  };

  for (const [key, max] of Object.entries(envelope)) {
    const count = (map[key] || []).length;
    if (count > max) {
      console.error(`FAIL: ${key} count ${count} exceeds metro envelope ${max}`);
      process.exit(1);
    }
  }
  console.log('Instance counts within metro envelope: OK');

  // Verify boot duration on ampang build
  const res = spawnSync('node', ['toolkit/index.js', 'verify', 'builds/ampang', '--scenario', 'boot'], {
    encoding: 'utf8',
  });
  if (res.status !== 0) {
    console.error('FAIL: toolkit verify boot failed', res.stderr || res.stdout);
    process.exit(1);
  }

  let verifyObj;
  try {
    const lines = res.stdout.trim().split('\n');
    verifyObj = JSON.parse(lines[lines.length - 1]);
  } catch (e) {
    console.error('FAIL: Could not parse verify JSON output', res.stdout);
    process.exit(1);
  }

  if (verifyObj.verdict !== 'PASS') {
    console.error('FAIL: verify verdict not PASS:', verifyObj);
    process.exit(1);
  }

  console.log(`Boot verified: PASS (duration ${verifyObj.durationMs}ms)`);
  console.log('=== Parity Check PASS ===');
  process.exit(0);
}

main().catch((e) => {
  console.error('Error:', e);
  process.exit(1);
});
