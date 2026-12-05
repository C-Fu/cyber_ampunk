// Two-world verification gate (Phase 11, VER-05; Phase 13 adds the perf row).
// Runs the full matrix — builds/ampang through the static shell, builds/metro
// on real captured content via the direct URL — in-process, prints one JSON
// document with a row per (build, scenario), and exits 0 only when EVERY row
// PASSes. Eleven rows: the ten Phase 11/12 rows plus ampang/perf against the
// committed ceiling (assets-src/perf/perf-ceiling.json, D-15: a different GPU
// than the ceiling's fails the row as `insufficient:`).
//
//   node tools/run-verify-gate.js                 the gate (exit 0/1/2)
//   node tools/run-verify-gate.js --only walk     diagnostics subset → verdict
//                                                 "PARTIAL", never a gate
//   node tools/run-verify-gate.js --skip-perf     diagnostics only → "PARTIAL"
//
// A missing build is exit 2 with the deploy command that rebuilds it: a gate
// that silently runs fewer rows than it promises is worse than no gate (T-11-01).
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const { verify } = require('../toolkit/lib/verify.js');

const BUILDS = {
  ampang: { dir: path.join('builds', 'ampang'), deploy: 'node toolkit/index.js deploy mods/ampang builds/ampang --map ampang' },
  metro: { dir: path.join('builds', 'metro'), deploy: 'node toolkit/index.js deploy --pristine --from captures/live builds/metro' },
};

// Order matters only for readability: the gate proves the contract in the order
// a player meets it (title → pick → direct links → movement), then the server.
const ROWS = [
  { build: 'ampang', label: 'title', opts: { scenario: 'title' } },
  { build: 'ampang', label: 'select', opts: { scenario: 'select', mapName: 'ampang' } },
  { build: 'ampang', label: 'direct-url', opts: { scenario: 'select', directUrl: true } },
  { build: 'ampang', label: 'walk', opts: { scenario: 'walk', mapName: 'ampang' } },
  { build: 'ampang', label: 'drive', opts: { scenario: 'drive', mapName: 'ampang' } },
  { build: 'ampang', label: 'perf', opts: { scenario: 'perf', mapName: 'ampang', ceiling: 'assets-src/perf/perf-ceiling.json', secondsMs: 40000, outPath: 'builds/verify-artifacts/perf/perf-gate.json' } },
  { build: 'metro', label: 'boot', opts: { scenario: 'boot', mapName: 'metro' } },
  { build: 'metro', label: 'walk', opts: { scenario: 'walk', mapName: 'metro' } },
  { build: 'metro', label: 'drive', opts: { scenario: 'drive', mapName: 'metro' } },
  { build: 'metro', label: 'direct-url', opts: { scenario: 'select', directUrl: true } },
  { build: 'serve-contract', label: 'serve-contract', serve: true },
];

function onlyArg() {
  const i = process.argv.indexOf('--only');
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : null;
}

// The serve contract is a server-level proof (BOOT-05): no browser, just the
// deployed tree served over HTTP.
async function runServeContract(dir) {
  const started = Date.now();
  const contract = require('../toolkit/lib/serve-contract.js');
  try {
    const r = await contract.serveContract(dir);
    const markers = r.markers || {};
    // `worldsByteDistinct` is descriptive (D-17: one map under two names is
    // legitimate), so it never gates.
    const failed = Object.entries(markers).filter(([k, v]) => typeof v === 'boolean' && v !== true && k !== 'worldsByteDistinct').map(([k]) => k);
    // WR-07: worldPathIsolation is REQUIRED true (undefined/null is a failure — an
    // unproven isolation is not a pass). The gate row must prove statelessness.
    if (markers.worldPathIsolation !== true && !failed.includes('worldPathIsolation')) failed.push('worldPathIsolation');
    const skipped = Object.entries(markers).filter(([, v]) => v === 'skip').map(([k]) => k);
    // An `insufficient:` error (e.g. a single-world build asked to prove isolation)
    // always blocks the gate.
    const insufficient = (r.errors || []).filter((e) => /^insufficient:/.test(String(e)));
    return {
      verdict: failed.length || insufficient.length || r.ok === false || r.verdict === 'FAIL' ? 'FAIL' : 'PASS',
      failedMarkers: failed.length ? failed : r.ok === false ? [(r.errors || [])[0] || 'serve-contract failed'] : [],
      skippedMarkers: skipped,
      ...(insufficient.length ? { errors: insufficient } : {}),
      durationMs: r.durationMs ?? Date.now() - started,
    };
  } catch (e) {
    return { verdict: 'FAIL', failedMarkers: [`serve-contract threw: ${e.message}`], durationMs: Date.now() - started };
  }
}

(async () => {
  const only = onlyArg();
  const skipPerf = process.argv.includes('--skip-perf');
  const rows = (only ? ROWS.filter((r) => `${r.build}/${r.label}`.includes(only)) : ROWS)
    .filter((r) => !(skipPerf && r.label === 'perf'));
  if (!rows.length) {
    console.error(`HARNESS ERROR: --only ${JSON.stringify(only)} matched no row (rows: ${ROWS.map((r) => `${r.build}/${r.label}`).join(', ')})`);
    process.exit(2);
  }

  const missing = Object.entries(BUILDS).filter(([, b]) => !fs.existsSync(b.dir));
  if (missing.length) {
    for (const [name, b] of missing) {
      console.error(`missing build ${name}: ${b.dir} — deploy it first:\n  ${b.deploy}`);
    }
    console.error('the gate refuses to run fewer rows than it promises (Phase 11 T-11-01)');
    process.exit(2);
  }

  const started = Date.now();
  const results = [];
  for (const row of rows) {
    const dir = row.build === 'serve-contract' ? BUILDS.ampang.dir : BUILDS[row.build].dir;
    console.error(`[gate] ${row.build}/${row.label} …`);
    const t0 = Date.now();
    const r = row.serve
      ? await runServeContract(dir)
      : await (async () => {
          const v = await verify(dir, row.opts);
          const markers = v.markers || {};
          // An `insufficient:` error counts as a failed marker for its row
          // (D-15: thin evidence fails the row, never silently passes).
          const insufficient = (v.errors || []).filter((e) => /^insufficient:/.test(String(e)));
          const failedMarkers = v.verdict === 'PASS'
            ? []
            : [...new Set((v.errors || []).map((e) => (e.match(/marker failed: ([^\s—]+)/) || [])[1]).filter(Boolean))];
          if (insufficient.length && !failedMarkers.some((m) => /^insufficient/.test(m))) {
            failedMarkers.push(insufficient[0].slice(0, 80));
          }
          if (!failedMarkers.length && v.verdict !== 'PASS') failedMarkers.push('(no marker named; see errors)');
          return { verdict: v.verdict || (v.ok ? 'PASS' : 'FAIL'), failedMarkers, errors: (v.errors || []).slice(0, 5), durationMs: v.durationMs ?? Date.now() - t0 };
        })();
    results.push({
      build: row.build,
      scenario: row.label,
      verdict: r.verdict,
      failedMarkers: r.failedMarkers,
      ...(r.errors && r.errors.length ? { errors: r.errors } : {}),
      durationMs: r.durationMs,
    });
    console.error(`[gate] ${row.build}/${row.label} → ${r.verdict}${r.failedMarkers.length ? ` (${r.failedMarkers.join(', ')})` : ''}`);
  }

  const failedRows = results.filter((r) => r.verdict !== 'PASS');
  const verdict = !only && !skipPerf ? (failedRows.length ? 'FAIL' : 'PASS') : 'PARTIAL';
  const out = {
    gate: 'two-world',
    verdict,
    rows: results,
    durationMs: Date.now() - started,
  };
  console.log(JSON.stringify(out, null, 2));
  if (only || skipPerf) return; // PARTIAL: diagnostics only, never a gate result
  // Node 26 on Windows: a bare `process.exit(0)` after this run aborts with 0xC0000409 (the
  // process tears down while the closed CDP sockets are still flushing). That reported a
  // green 10/10 gate as a failure. Set the code, and let the loop drain: if something
  // really is holding it open, the deadline timer forces the exit with the same code.
  process.exitCode = failedRows.length ? 1 : 0;
  const guard = setTimeout(() => process.exit(process.exitCode), 2000);
  guard.unref();
})().catch((e) => {
  console.error('HARNESS ERROR:', e);
  process.exit(2);
});
