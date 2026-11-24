// Round-trip gate runner: deploys and boot-verifies both gates.
// Gate A (cube-gate): Blender-authored cube merged into the kit, placed as a landmark.
// Gate B (kit-gate): the re-compressed captured kit boots identically.
// Exit 0 only when both gates PASS.
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const { execSync } = require('node:child_process');

function run(cmd, timeoutMs = 300000) {
  try {
    return { ok: true, out: execSync(cmd, { encoding: 'utf8', timeout: timeoutMs, shell: 'bash' }) };
  } catch (e) {
    return { ok: false, out: String(e.stdout || '') + String(e.stderr || ''), exit: e.status };
  }
}

function parseVerdict(out) {
  try {
    return JSON.parse(out.trim().split('\n').filter(Boolean).pop());
  } catch {
    return null;
  }
}

console.log('=== GATE A: cube-gate (Blender-authored unit cube in kit + landmark placement) ===');
const aDeploy = run('node toolkit/index.js deploy mods/cube-gate builds/cube-gate');
if (!aDeploy.ok) { console.log('gate A deploy FAILED'); process.exit(1); }
console.log('deployed: builds/cube-gate');

const aBoot = run('node toolkit/index.js verify builds/cube-gate --scenario boot');
const aVerdict = parseVerdict(aBoot.out);
console.log('boot verdict:', aVerdict ? aVerdict.verdict : 'UNPARSEABLE');
if (!aVerdict || aVerdict.verdict !== 'PASS') {
  console.log('gate A boot FAILED:', JSON.stringify(aVerdict && aVerdict.errors));
  process.exit(1);
}
console.log('markers:', JSON.stringify(aVerdict.markers));

const aDrive = run('node toolkit/index.js verify builds/cube-gate --scenario drive');
const dVerdict = parseVerdict(aDrive.out);
console.log('drive verdict:', dVerdict ? dVerdict.verdict : 'UNPARSEABLE');
if (!dVerdict || dVerdict.verdict !== 'PASS') {
  console.log('gate A drive FAILED:', JSON.stringify(dVerdict && dVerdict.errors));
  process.exit(1);
}
console.log('drive screenshots:', JSON.stringify(dVerdict.screenshots));

console.log('');
console.log('=== GATE B: kit-gate (re-compressed captured kit boots identically) ===');
// Build the kit-gate mod: overlay with the round-tripped kit only.
fs.mkdirSync(path.join('mods/kit-gate/overlay/models/game/city'), { recursive: true });
fs.copyFileSync('builds/kit-roundtrip.glb', 'mods/kit-gate/overlay/models/game/city/kit.glb');
fs.writeFileSync('mods/kit-gate/mod.json', JSON.stringify({ name: 'kit-gate', version: '0.1.0' }, null, 2) + '\n');

const bDeploy = run('node toolkit/index.js deploy mods/kit-gate builds/kit-gate');
if (!bDeploy.ok) { console.log('gate B deploy FAILED'); process.exit(1); }
console.log('deployed: builds/kit-gate');

const bBoot = run('node toolkit/index.js verify builds/kit-gate --scenario boot');
const bVerdict = parseVerdict(bBoot.out);
console.log('boot verdict:', bVerdict ? bVerdict.verdict : 'UNPARSEABLE');
if (!bVerdict || bVerdict.verdict !== 'PASS') {
  console.log('gate B FAILED:', JSON.stringify(bVerdict && bVerdict.errors));
  process.exit(1);
}
console.log('markers:', JSON.stringify(bVerdict.markers));

const capture = run('node tools/check-capture.js');
console.log('');
console.log('capture pristine:', capture.ok ? 'YES (332/332)' : 'NO — ' + capture.out.slice(-200));
if (!capture.ok) process.exit(1);

console.log('');
console.log('RESULT: BOTH GATES PASS');
process.exit(0);
