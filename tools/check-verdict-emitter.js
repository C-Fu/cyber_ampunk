// Verdict-emitter self-test (Phase 11 Task 1 proof): proves
// tools/inspect-verdict.js really has teeth — it must exit 0 only for a PASS
// verdict and exit non-zero for a FAIL verdict, a failed marker, a failed
// self-check case and a file that is not JSON. No stubs: every case is written
// to a throwaway temp file and read through the real CLI.
//
//   node tools/check-verdict-emitter.js
//
// Exit codes: 0 PASS (every case behaved), 1 FAIL, 2 harness error.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const process = require('node:process');
const { spawnSync } = require('node:child_process');

const INSPECT = path.join(__dirname, 'inspect-verdict.js');

const CASES = [
  { name: 'pass-verdict', expect: 0, body: { verdict: 'PASS', ok: true, markers: { a: true }, errors: [] } },
  { name: 'fail-verdict', expect: 1, body: { verdict: 'FAIL', ok: false, markers: { a: false }, errors: ['marker failed: a'] } },
  { name: 'pass-verdict-with-failed-marker', expect: 1, body: { verdict: 'PASS', ok: true, markers: { a: false }, errors: [] } },
  { name: 'ok-false', expect: 1, body: { ok: false, error: 'nope' } },
  { name: 'selfcheck-pass', expect: 0, body: { selfCheck: 'PASS', cases: [{ case: 'x', pass: true }] } },
  { name: 'selfcheck-fail', expect: 1, body: { selfCheck: 'FAIL', cases: [{ case: 'x', pass: false }] } },
  { name: 'selfcheck-pass-with-failed-case', expect: 1, body: { selfCheck: 'PASS', cases: [{ case: 'x', pass: false }] } },
  { name: 'gate-ok', expect: 0, body: { ok: true, cases: [{ case: 'x', pass: true }] } },
  { name: 'unparseable', expect: 1, raw: 'SERVER CONTRACT PASS\n' },
  { name: 'missing-file', expect: 1, missing: true },
];

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'verdict-emitter-'));
  const rows = [];
  let ok = true;
  try {
    for (const c of CASES) {
      const file = path.join(tmp, `${c.name}.json`);
      if (!c.missing) fs.writeFileSync(file, c.raw !== undefined ? c.raw : JSON.stringify(c.body));
      const r = spawnSync(process.execPath, [INSPECT, file], { encoding: 'utf8' });
      const behaved = r.status === c.expect;
      if (!behaved) ok = false;
      rows.push({ case: c.name, expectedExit: c.expect, observedExit: r.status, pass: behaved });
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log(JSON.stringify({ selfCheck: ok ? 'PASS' : 'FAIL', emitter: 'tools/inspect-verdict.js', cases: rows }, null, 2));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
