// Argument-only verdict reader / gate wrapper (Phase 11). Never writes anything
// except the optional --save artifact, never reads a shell expression: its exit
// code FOLLOWS the verdict, so a verification command can be one command.
//
//   node tools/inspect-verdict.js <file>
//     reads <file> with JSON.parse (never require()), prints {verdict, ok,
//     markers, errors, extra}; exit 0 iff verdict is PASS (and ok !== false).
//   node tools/inspect-verdict.js --run "<command>" [--save <file>]
//     spawns <command> through the platform shell, captures stdout, saves it to
//     --save (default builds/verify-artifacts/<slug>-<ts>.json), parses the last
//     non-empty stdout line as the verdict JSON, prints the summary, and exits
//     with the command's non-zero exit code, else the verdict-based code above.
//
// Exit codes: 0 PASS, 1 FAIL / unparseable, 2 harness error.
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const { spawnSync } = require('node:child_process');

function pick(obj) {
  if (!obj || typeof obj !== 'object') return { verdict: null, ok: null, markers: null, errors: [] };
  // WR-06: a verdict is PASS/FAIL (or a selfCheck/ok signal) — never a `gate`
  // name. `gate` is the LABEL of the check that produced the object (e.g.
  // 'title', 'select', 'phase-11'), so treating it as the verdict mislabels a
  // passing gate as its own name and exits 1.
  const verdict = obj.verdict ?? (obj.selfCheck ?? null) ?? (obj.ok === true ? 'PASS' : null);
  const markers = obj.markers ?? null;
  const errors = Array.isArray(obj.errors) ? obj.errors : [];
  return { verdict: verdict ?? null, ok: obj.ok === undefined ? null : obj.ok, markers, errors };
}

function summarize(obj, source) {
  const p = pick(obj);
  const markers = p.markers && typeof p.markers === 'object' ? p.markers : null;
  // A boolean marker that is not true blocks the gate when it is a REQUIRED
  // contract marker. `worldsByteDistinct` is a recorded observation (false is
  // legitimate for a build whose two trees are one map, D-17), and
  // `worldPathIsolationSkipped` is descriptive — neither is a gate.
  const INFORMATIONAL = new Set(['worldsByteDistinct', 'worldPathIsolationSkipped']);
  // Shell-only markers are recorded but not required on a shell-less (pristine)
  // build (Phase 11 T-11-02): verify.js only requires them when shellExpected.
  const SHELL_ONLY = new Set(['shellReady', 'zwspMarkers', 'bundleIntroMounted', 'shellHandedOff']);
  const noShell = obj && (obj.shellExpected === false || obj.buildShell === false);
  const failed = markers
    ? Object.entries(markers).filter(([k, v]) => typeof v === 'boolean' && v !== true && !INFORMATIONAL.has(k) && !(noShell && SHELL_ONLY.has(k))).map(([k]) => k)
    : [];
  // selfcheck/pass-state shapes: a `cases` array of {pass} rows and/or an `ok`.
  const failedCases = Array.isArray(obj && obj.cases) ? obj.cases.filter((c) => c && c.pass === false).map((c) => c.case) : [];
  // WR-06: the self-check gate scripts (title/select) emit `assertions:[{holds}]`
  // plus `cases:[{pass}]` and a `gate` LABEL, but no top-level verdict/ok. A clean
  // assertion set is the gate's own PASS signal — count failed assertions so
  // isPass can honour that shape without mistaking the label for a verdict.
  const assertions = Array.isArray(obj && obj.assertions) ? obj.assertions : null;
  const failedAssertions = assertions ? assertions.filter((a) => a && a.holds === false).map((a) => a.name) : [];
  const okFlag = obj && typeof obj.ok === 'boolean' ? obj.ok : (p.ok === true ? true : null);
  return { source, verdict: p.verdict, ok: okFlag, failedMarkers: failed, failedCases, failedAssertions, errors: p.errors.slice(0, 10) };
}

// A verdict counts as PASS only on the strong reading of its own shape:
//   { verdict: 'PASS', ok !== false }   or   { ok: true }   or   { selfCheck: 'PASS' }
//   or (gate scripts) a present `assertions`/`cases` table whose rows all hold.
// A `gate` LABEL (title/select/phase-11) is never a verdict (WR-06).
function isPass(obj, summary) {
  if (!obj || typeof obj !== 'object') return false;
  if (summary.failedMarkers.length || summary.failedCases.length) return false;
  if (obj.ok === false) return false;
  if (summary.verdict === 'PASS' && obj.ok !== false) return true;
  if (obj.ok === true) return true;
  // Gate-script shape: an assertion table that all holds (and, if also present, a
  // cases table with none failing — checked above) is the gate's own PASS.
  if (Array.isArray(obj.assertions) && obj.assertions.length > 0 && summary.failedAssertions.length === 0) return true;
  return false;
}

function arg(name) {
  const i = process.argv.indexOf(name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : null;
}

function slugFor(cmd) {
  return cmd.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'verdict';
}

function runFile(file) {
  if (!file) { console.error('usage: node tools/inspect-verdict.js <file> | --run "<command>" [--save <file>]'); return 2; }
  if (!fs.existsSync(file)) { console.error(`verdict file not found: ${file}`); return 1; }
  let obj;
  try { obj = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {
    console.error(`verdict file is not JSON: ${file} (${e.message})`);
    return 1;
  }
  const s = summarize(obj, file);
  console.log(JSON.stringify(s));
  return isPass(obj, s) ? 0 : 1;
}

function runCommand(cmd, save) {
  const res = spawnSync(cmd, { shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const stdout = res.stdout || '';
  const target = save || path.join('builds', 'verify-artifacts', `${slugFor(cmd)}-${Date.now()}.json`);
  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, stdout);
  } catch (e) {
    console.error(`could not save verdict artifact: ${e.message}`);
  }
  const lines = stdout.split(/\r?\n/).filter((l) => l.trim());
  // Prefer a whole-stream document first (a pretty-printed verdict with indented
  // lines cannot be recovered line-by-line), then fall back to the last line.
  let obj = null;
  try { obj = JSON.parse(stdout.trim()); } catch {}
  if (!obj) {
    const last = lines[lines.length - 1] || '';
    try { obj = JSON.parse(last); } catch {}
  }
  if (!obj) {
    for (let i = lines.length - 1; i >= 0; i--) {
      try { obj = JSON.parse(lines[i]); break; } catch {}
    }
  }
  if (!obj) {
    console.error(`unparseable verdict from: ${cmd}`);
    if (res.stderr) console.error(res.stderr.slice(0, 2000));
    console.log(JSON.stringify({ source: target, verdict: null, ok: null, failedMarkers: [], errors: ['unparseable stdout'] }));
    return res.status && res.status !== 0 ? (res.status === 2 ? 2 : 1) : 1;
  }
  const s = summarize(obj, target);
  console.log(JSON.stringify(s));
  if (res.status && res.status !== 0) return res.status === 2 ? 2 : 1;
  return isPass(obj, s) ? 0 : 1;
}

try {
  if (process.argv.includes('--run')) {
    const cmd = arg('--run');
    if (!cmd) { console.error('--run requires a command string'); process.exit(2); }
    process.exit(runCommand(cmd, arg('--save')));
  }
  const file = process.argv.slice(2).find((a) => !a.startsWith('--') && a !== arg('--run') && a !== arg('--save'));
  process.exit(runFile(file));
} catch (e) {
  console.error('HARNESS ERROR:', e);
  process.exit(2);
}
