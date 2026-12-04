// Proves the optional glTF conformance gate is honest (TOOL-04, D-04, T-12-09):
//   * absent validator  → verb exits 0 and reports `skipped (not installed)`
//   * uninstalled --validator-bin path → still `skipped (not installed)`, verb green
//   * installed validator → verb runs it in-process and reports `ok`
//   * a validator that exists but crashes → verb FAILS (exit 1, stage 'validator')
// Absence is NEVER counted as a failure.
//
//   node tools/check-gltf-validator.js
// Exit codes: 0 all assertions hold, 1 a failure, 2 harness error.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SCRIPT = 'tools/landmarks/kl-tower.forma';
const LOD1 = 'tools/landmarks/kl-tower-lod1.forma';
const OUT = 'builds/forma-build';
const SKIPPED = 'skipped (not installed)';

function resolve() {
  try {
    return require.resolve('gltf-validator', { paths: [process.cwd()] });
  } catch {
    return null;
  }
}

function verb(extra) {
  const r = spawnSync(process.execPath, ['toolkit/index.js', 'forma-build', SCRIPT, '--out', OUT,
    '--name', 'twr_kl_tower', '--mode', 'lods', '--lod1', LOD1, ...extra], { encoding: 'utf8' });
  let obj = null;
  try { obj = JSON.parse(String(r.stdout).trim()); } catch { obj = null; }
  return { exit: r.status, obj, stdout: r.stdout };
}

function main() {
  const assertions = [];
  const hold = (name, holds, detail) => assertions.push({ name, holds: !!holds, detail });

  // 1. Absent: no --validator-bin, module not installed → skipped + exit 0.
  const absentMod = !resolve();
  if (absentMod) {
    const a = verb([]);
    hold('absent: verb exits 0', a.exit === 0, { exit: a.exit });
    hold('absent: status skipped (not installed)', a.obj && a.obj.validator && a.obj.validator.status === SKIPPED,
      a.obj && a.obj.validator ? a.obj.validator.status : null);
    hold('absent: build still ok', a.obj && a.obj.ok === true && a.obj.lintglb && a.obj.lintglb.ok === true, null);
  }

  // 2. A --validator-bin that does not exist is exactly as absent as no module.
  const bogus = path.join(os.tmpdir(), 'definitely-not-a-validator', 'gltf-validator.js');
  const b = verb(['--validator-bin', bogus]);
  hold('missing --validator-bin: verb exits 0', b.exit === 0, { exit: b.exit, bin: bogus });
  hold('missing --validator-bin: status skipped (not installed)', b.obj && b.obj.validator && b.obj.validator.status === SKIPPED,
    b.obj && b.obj.validator ? b.obj.validator : null);

  // 3. Installed-but-broken must fail the verb (never pass silently).
  const broken = path.join(os.tmpdir(), `broken-validator-${process.pid}.js`);
  fs.writeFileSync(broken, 'throw new Error("validator exploded during load");\n');
  try {
    const c = verb(['--validator-bin', broken]);
    hold('broken validator: verb exits 1', c.exit === 1, { exit: c.exit });
    hold('broken validator: stage validator', c.obj && c.obj.stage === 'validator', c.obj && c.obj.stage);
    hold('broken validator: status error', c.obj && c.obj.validator && c.obj.validator.status === 'error',
      c.obj && c.obj.validator ? c.obj.validator.status : null);
  } finally {
    fs.rmSync(broken, { force: true });
  }

  // 4. Present (conditional): module installed → the verb reports a real verdict.
  const present = resolve();
  let presentOut = { installed: !!present };
  if (present) {
    const d = verb([]);
    presentOut = { installed: true, exit: d.exit, status: d.obj && d.obj.validator ? d.obj.validator.status : null, errors: d.obj && d.obj.validator ? d.obj.validator.errors : null };
    hold('present: verb exits 0', d.exit === 0, { exit: d.exit });
    hold('present: status ok', presentOut.status === 'ok', presentOut);
  } else {
    presentOut.note = 'gltf-validator not installed — the absent path above is the honest state (npm i -D gltf-validator to exercise it)';
  }

  const ok = assertions.every((a) => a.holds);
  console.log(JSON.stringify({
    ok,
    verdict: ok ? 'PASS' : 'FAIL',
    absent: absentMod ? { status: SKIPPED, exit: 0 } : { status: 'n/a (module installed)', exit: null },
    present: presentOut,
    assertions,
  }));
  process.exit(ok ? 0 : 1);
}

try {
  main();
} catch (e) {
  console.error('HARNESS ERROR:', e);
  process.exit(2);
}
