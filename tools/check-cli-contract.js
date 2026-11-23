// CLI output-contract gate: proves every invocation prints exactly one JSON value
// with the required envelope fields ({ok, verb}) and the exit-code discipline.
const { spawnSync } = require('node:child_process');
const process = require('node:process');

function run(args) {
  const r = spawnSync(process.execPath, ['toolkit/index.js', ...args], { encoding: 'utf8' });
  return { stdout: r.stdout, exit: r.status };
}

function assertOneJson(stdout) {
  const trimmed = stdout.replace(/\s+$/, '');
  // JSON.parse on the whole string must consume everything — no interleaved output.
  try {
    const obj = JSON.parse(trimmed);
    return { ok: true, obj };
  } catch {
    return { ok: false, obj: null };
  }
}

let failures = 0;

const v = run(['version']);
const pv = assertOneJson(v.stdout);
if (!pv.ok || pv.obj.ok !== true || pv.obj.verb !== 'version' || v.exit !== 0) {
  console.log('FAIL: version — one-JSON/ok/verb/exit contract violated', v.exit);
  failures++;
}

const vp = run(['version', '--pretty']);
const pvp = assertOneJson(vp.stdout);
if (!pvp.ok || pvp.obj.ok !== true || vp.exit !== 0) {
  console.log('FAIL: version --pretty — contract violated');
  failures++;
}
if (vp.stdout.includes('\n  ') === false) {
  console.log('FAIL: --pretty did not indent');
  failures++;
}

const bad = run(['nope']);
const pb = assertOneJson(bad.stdout);
if (!pb.ok || pb.obj.ok !== false || pb.obj.verb !== 'nope' || bad.exit !== 1) {
  console.log('FAIL: unknown verb — must be ok:false + exit 1', bad.exit);
  failures++;
}

console.log(failures === 0 ? 'CLI CONTRACT PASS' : `CLI CONTRACT FAIL (${failures})`);
process.exit(failures === 0 ? 0 : 1);
