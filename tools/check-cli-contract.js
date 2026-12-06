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

// forma-build (TOOL-02): the usage error is still ONE JSON object with its own verb.
const fb = run(['forma-build']);
const pfb = assertOneJson(fb.stdout);
if (!pfb.ok || pfb.obj.ok !== false || pfb.obj.verb !== 'forma-build' || fb.exit !== 1) {
  console.log('FAIL: forma-build (no args) — must be ok:false + verb:forma-build + exit 1', fb.exit);
  failures++;
}

// bake-extract (14-05): no args is a usage error naming stage args; a
// --redecode to a missing directory must exit 1 in the redecode/args stage.
const bk = run(['bake-extract']);
const pbk = assertOneJson(bk.stdout);
if (!pbk.ok || pbk.obj.ok !== false || pbk.obj.verb !== 'bake-extract' || pbk.obj.stage !== 'args' || bk.exit !== 1) {
  console.log('FAIL: bake-extract (no args) — must be ok:false + verb:bake-extract + stage:args + exit 1', bk.exit);
  failures++;
}

const brd = run(['bake-extract', '--redecode', 'mods/putrajaya_test/extract/does-not-exist-14-05']);
const pbrd = assertOneJson(brd.stdout);
if (!pbrd.ok || pbrd.obj.ok !== false || pbrd.obj.verb !== 'bake-extract' || brd.exit !== 1 || !(pbrd.obj.stage === 'redecode' || pbrd.obj.stage === 'args')) {
  console.log('FAIL: bake-extract --redecode missing dir — must be ok:false + stage redecode/args + exit 1', brd.exit, pbrd.obj && pbrd.obj.stage);
  failures++;
}

const ok = failures === 0;
console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', failures }));
process.exit(ok ? 0 : 1);
