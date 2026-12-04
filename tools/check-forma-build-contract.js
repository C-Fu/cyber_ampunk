// Contract gate for the `forma-build` toolkit verb (TOOL-02, T-12-01, T-12-10):
// every case proves the verb prints EXACTLY ONE JSON object and obeys the exit-code
// discipline (0 ok / 1 operation failure), and that a failing build leaves --out alone.
//
//   node tools/check-forma-build-contract.js
// Exit codes: 0 all cases pass, 1 a case failed, 2 harness error.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const OUT = 'builds/forma-build';
const SCRIPT = 'tools/landmarks/kl-tower.forma';
const LOD1 = 'tools/landmarks/kl-tower-lod1.forma';
const TARGET = path.join(OUT, 'twr_kl_tower.glb');

function run(args) {
  const r = spawnSync(process.execPath, ['toolkit/index.js', 'forma-build', ...args], { encoding: 'utf8' });
  return { stdout: r.stdout || '', stderr: r.stderr || '', exit: r.status };
}

// Whole-stdout parse: trailing whitespace is fine, interleaved output is not.
function oneJson(stdout) {
  const t = String(stdout).replace(/\s+$/, '');
  if (!t || t.includes('\n{') || /^[^{\s]/.test(t)) return { pure: false, obj: null };
  try {
    const obj = JSON.parse(t);
    return { pure: obj !== null && typeof obj === 'object', obj };
  } catch { return { pure: false, obj: null }; }
}

const happy = [SCRIPT, '--out', OUT, '--name', 'twr_kl_tower', '--mode', 'lods', '--lod1', LOD1];

function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'forma-build-contract-'));
  const write = (name, body) => {
    const p = path.join(tmp, name);
    fs.writeFileSync(p, body);
    return p;
  };
  const syntax = write('syntax.forma', 'x = ((');
  const badToken = write('badtoken.forma', 'part = boxx(10,10,10)');
  const nonMonotone = write('nonmonotone.forma',
    'a = box(10,10,10, z0=0) | mat("s", color=(0.2,0.2,0.2))\npart = a\n');

  const cases = [];
  const case_ = (name, args, check) => {
    const before = fs.existsSync(TARGET) ? fs.readFileSync(TARGET) : null;
    const r = run(args);
    const p = oneJson(r.stdout);
    const detail = { exit: r.exit, stdoutPure: p.pure, ok: p.obj ? p.obj.ok : null, stage: p.obj ? p.obj.stage || null : null };
    const verdict = p.obj && typeof p.obj.ok === 'boolean' ? p.obj.ok : null;
    let pass = p.pure && verdict !== null && r.exit === (verdict ? 0 : 1) && (p.obj.verb === 'forma-build');
    if (pass && check) pass = check(p.obj, detail, before, r);
    detail.message = r.stdout.slice(0, 240);
    cases.push({ name, pass, ...detail });
  };

  // 1. Happy path: exit 0, one JSON, lintglb green, two LODs that are strictly lighter.
  //    The tri range is open on purpose: the KL Tower was re-authored to real proportions
  //    (1 702 / 560 tris) after over-dense early drafts of 2 640 / 1 494, so a fixed
  //    band would turn every later authoring pass into a contract failure.
  case_('happy', happy, (o, dpperr, before, r) => {
    dpperr.tris = o.tris;
    dpperr.validator = o.validator && o.validator.status;
    const fileOk = fs.existsSync(TARGET) && fs.statSync(TARGET).size > 0;
    const trisOk = o.tris && o.tris.lod0 > 0 && o.tris.lod1 !== null && o.tris.lod1 < o.tris.lod0;
    return o.ok === true && o.verb === 'forma-build' && o.lintglb && o.lintglb.ok === true && fileOk && trisOk && !/forma|forma_mesh/i.test(String(r.stderr));
  });

  // 2. Syntax error: exit 1 at eval, --out untouched (T-12-10).
  case_('syntax-error', [syntax, '--out', OUT, '--name', 'twr_kl_tower', '--mode', 'lods', '--lod1', LOD1],
    (o, d, before) => {
      const after = fs.existsSync(TARGET) ? fs.readFileSync(TARGET) : null;
      d.outUnchanged = before && after ? before.equals(after) : before === after;
      return o.ok === false && o.stage === 'eval' && d.outUnchanged;
    });

  // 3. Unknown forma function is an eval error, not a gltf-transform crash.
  case_('forma-error', [badToken, '--out', OUT, '--name', 'twr_kl_tower', '--mode', 'lods', '--lod1', LOD1],
    (o) => o.ok === false && o.stage === 'eval' && !!o.observation);

  // 4. lintglb is mandatory: an LOD1 heavier than LOD0 fails the verb AFTER normalize.
  case_('lintglb-lod-order', [nonMonotone, '--out', OUT, '--name', 'twr_kl_tower', '--mode', 'lods', '--lod1', LOD1],
    (o, d) => {
      d.issues = o.issues && o.issues.map((i) => i.message);
      return o.ok === false && o.stage === 'lintglb' && Array.isArray(o.issues) && o.issues.length > 0;
    });

  // 5. Bad name is a naming failure (the table would reject it too).
  case_('bad-name', [SCRIPT, '--out', OUT, '--name', 'twr_BadName', '--mode', 'lods', '--lod1', LOD1],
    (o) => o.ok === false && o.stage === 'lintglb' && /naming convention/.test(o.error || ''));

  // 6. Unknown table entry cannot be built.
  case_('not-an-entry', [SCRIPT, '--out', OUT, '--name', 'twr_not_in_table', '--mode', 'lods', '--lod1', LOD1],
    (o) => o.ok === false && /not an entry/.test(o.error || ''));

  // 7. A flag value before the positional is never read as the script (T-12-01):
  //    `--out builds/x` comes first; the real script is still the positional.
  case_('flag-value-order', ['--out', OUT, SCRIPT, '--name', 'twr_kl_tower', '--mode', 'lods', '--lod1', LOD1],
    (o) => o.ok === true && o.glb === `${OUT}/twr_kl_tower.glb`);

  // 8. A flag-only invocation (no positional script) names the missing <script>, never
  //    a path read of a flag value (T-12-01).
  case_('missing-script', ['--out', OUT, '--name', 'twr_kl_tower', '--mode', 'lods'],
    (o) => o.ok === false && /script/.test(o.error || '') && !/builds/.test(o.error || ''));

  // 9. --mode lods without --lod1 is a usage error.
  case_('lods-without-lod1', [SCRIPT, '--out', OUT, '--name', 'twr_kl_tower', '--mode', 'lods'],
    (o) => o.ok === false && /requires --lod1/.test(o.error || ''));

  fs.rmSync(tmp, { recursive: true, force: true });
  const stdoutPure = cases.every((c) => c.stdoutPure);
  const ok = cases.every((c) => c.pass) && stdoutPure;
  console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', cases, stdoutPure }));
  process.exit(ok ? 0 : 1);
}

try {
  main();
} catch (e) {
  console.error('HARNESS ERROR:', e);
  process.exit(2);
}
