// Perf budget (Phase 13, DENSITY-05): record the captured build's draw-call /
// frame-pacing ceiling into the tracked assets-src/perf/perf-ceiling.json and
// compare the Ampang build against it. The exit code follows the verdict.
//   node tools/check-perf-budget.js --record-baseline [--repeats 3] [--allow-software]
//   node tools/check-perf-budget.js [--allow-software]   (compare Ampang)
// A genuine over-ceiling FAIL before any density is a finding, not a bug: the
// margins are never widened here.
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const { verify, selectPerfCeiling } = require('../toolkit/lib/verify.js');

const CEILING = path.join('assets-src', 'perf', 'perf-ceiling.json');
const ART = path.join('builds', 'verify-artifacts', 'perf');
const METRO_DEPLOY = 'node toolkit/index.js deploy --pristine --from captures/live builds/metro';
const AMPANG_DEPLOY = 'node toolkit/index.js deploy mods/ampang builds/ampang --map ampang';

function argNum(name, def) {
  const i = process.argv.indexOf(name);
  return i !== -1 && process.argv[i + 1] ? Number(process.argv[i + 1]) : def;
}
function round2(v) { return v == null ? null : Math.round(v * 100) / 100; }
function median(values) {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}
function noisePct(values) {
  const med = median(values);
  if (!med) return 0;
  return round2(((Math.max(...values) - Math.min(...values)) / med) * 100);
}
function spaExit(code) {
  process.exitCode = code;
  const guard = setTimeout(() => process.exit(process.exitCode), 2000);
  guard.unref();
}

async function recordBaseline(repeats, allowSoftware) {
  const runs = [];
  const artifacts = [];
  for (let i = 0; i < repeats; i++) {
    const outPath = path.join(ART, `perf-metro-${i}.json`);
    console.error(`[perf] baseline repeat ${i + 1}/${repeats} (builds/metro, 40s) -> ${outPath}`);
    const r = await verify('builds/metro', { scenario: 'perf', mapName: 'metro', secondsMs: 40000, outPath, allowSoftware, recordBaseline: true });
    artifacts.push(outPath);
    runs.push(r);
    console.error(`[perf] repeat ${i + 1}: verdict=${r.verdict} callsP95=${r.perf && r.perf.drawCalls.callsP95} intervalP95Ms=${r.perf && r.perf.frame.intervalP95Ms}`);
  }
  // CR-02: measurement runs verdict MEASUREMENT, never PASS — a repeat is
  // usable evidence iff it produced no errors and a complete perf reading.
  const failed = runs.filter((r) => r.verdict !== 'MEASUREMENT' || (r.errors || []).length > 0
    || !(r.perf && r.perf.drawCalls && typeof r.perf.drawCalls.callsP95 === 'number' && r.perf.frame && typeof r.perf.frame.intervalP95Ms === 'number'));
  if (failed.length) {
    console.log(JSON.stringify({ ok: false, verdict: 'FAIL', errors: [`insufficient: ${failed.length}/${repeats} baseline repeats FAILed (see ${artifacts.join(', ')})`], repeats: runs.map((r) => ({ verdict: r.verdict, errors: r.errors })) }));
    return 1;
  }
  const gpuKeys = [...new Set(runs.map((r) => r.perf.gpu && r.perf.gpu.key))];
  if (gpuKeys.length !== 1) {
    console.log(JSON.stringify({ ok: false, verdict: 'FAIL', errors: [`insufficient: baseline repeats ran on different GPUs: ${gpuKeys.join(' vs ')}`] }));
    return 1;
  }
  if (runs.some((r) => r.perf.software) && !allowSoftware) {
    console.log(JSON.stringify({ ok: false, verdict: 'FAIL', errors: ['insufficient: software WebGPU adapter on a baseline repeat (re-run headed or with --allow-software and record software:true)'] }));
    return 1;
  }
  const pick = (fn) => runs.map(fn);
  const captured = {
    callsP95: median(pick((r) => r.perf.drawCalls.callsP95)),
    callsP50: median(pick((r) => r.perf.drawCalls.callsP50)),
    intervalP95Ms: round2(median(pick((r) => r.perf.frame.intervalP95Ms))),
    intervalP50Ms: round2(median(pick((r) => r.perf.frame.intervalP50Ms))),
    stuttersPerSecond: round2(median(pick((r) => r.perf.frame.stuttersPerSecond))),
    trianglesP95: median(pick((r) => r.perf.drawCalls.trianglesP95)),
    trafficNear150Mean: round2(median(pick((r) => r.perf.traffic.near150Mean))),
    modalIntervalMs: median(pick((r) => r.perf.frame.modalIntervalMs)),
  };
  const noise = {
    callsP95: noisePct(pick((r) => r.perf.drawCalls.callsP95)),
    intervalP95Ms: noisePct(pick((r) => r.perf.frame.intervalP95Ms)),
    stuttersPerSecond: noisePct(pick((r) => r.perf.frame.stuttersPerSecond)),
  };
  const ceiling = {
    callsP95: Math.ceil(captured.callsP95 * 1.15),
    intervalP95Ms: round2(captured.intervalP95Ms * 1.10),
  };
  let justification;
  if (Math.abs(captured.intervalP95Ms - captured.modalIntervalMs) <= 1) {
    ceiling.stuttersPerSecond = round2(captured.stuttersPerSecond * 2 + 0.5);
    justification = `p95 frame interval sits at the vsync floor (captured intervalP95Ms ${captured.intervalP95Ms} vs modal ${captured.modalIntervalMs}), where the frame-time term cannot see a regression; stutter term added: ceiling.stuttersPerSecond = captured x2 + 0.5.`;
  } else {
    justification = 'p95 is above the vsync floor (captured intervalP95Ms vs modalIntervalMs differ by >1ms), so the frame-time term can see regressions; no stutter term.';
  }
  const first = runs[0];
  // WR-10: commit the repeat artifacts alongside the ceiling so a reviewer
  // can recompute captured/ceiling from the repo alone (the builds/ copies
  // are gitignored and a later re-record overwrites the same filenames).
  const keySlug = String(first.perf.gpu.key).replace(/[^A-Za-z0-9]+/g, '-');
  const committedArtifacts = [];
  artifacts.forEach((src, i) => {
    const dst = path.join('assets-src', 'evidence', 'phase-13', `baseline-${keySlug}-${i}.json`);
    try {
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(src, dst);
      committedArtifacts.push(dst.split(path.sep).join('/'));
    } catch (e) {
      committedArtifacts.push(src);
    }
  });
  const legacyKeyed = !first.perf.gpu.device && !first.perf.gpu.description;
  const entry = {
    ...(legacyKeyed ? { keyGranularity: `legacy-keyed: device and description were empty at record time, so key ${first.perf.gpu.key} cannot distinguish same vendor+architecture parts. Selection is exact string equality; re-record on a browser reporting device/description to tighten.` } : {}),
    recordedAt: new Date().toISOString(),
    source: { build: 'builds/metro', deploy: METRO_DEPLOY },
    gpu: { ...first.perf.gpu, software: first.perf.software === true },
    browser: first.perf.browser,
    viewport: first.perf.viewport,
    drawingBuffer: first.perf.drawingBuffer,
    quality: 'ultra',
    dpr: 1,
    headed: first.perf.headed === true,
    driveScript: first.perf.drive.script,
    captured,
    repeats,
    noisePct: noise,
    margins: { drawPct: 15, framePct: 10 },
    ceiling,
    justification,
    artifacts: committedArtifacts,
    notes: [
      'Draw-call term: renderer.info.render.frameCalls sampled once per info.frame (render.calls is cumulative in this three version and never resets per frame; frameCalls is incremented at the same site and reset every frame). drawCalls (backend draws) and triangles are recorded in the run artifacts.',
      'Adaptive DPR: the probe composition pins adaptiveDpr off (no URL switch exists); the perf scenario still fails closed if the drawing buffer changes size.',
      'Per-adapter ceiling (schema 2): this entry is compared only against runs on the same GPU key — never across adapters (D-15). Recording upserts this adapter only; other adapters\' entries are preserved untouched.',
    ],
  };
  // Upsert by GPU key into the schema-2 file, preserving every other
  // adapter's entry untouched. A legacy schema-1 file migrates verbatim
  // (its whole top level, minus `schema`, becomes that adapter's entry).
  const adapters = {};
  if (fs.existsSync(CEILING)) {
    try {
      const raw = JSON.parse(fs.readFileSync(CEILING, 'utf8'));
      if (raw && raw.adapters && typeof raw.adapters === 'object') {
        Object.assign(adapters, raw.adapters);
      } else if (raw && raw.gpu && typeof raw.gpu.key === 'string') {
        const { schema, ...legacy } = raw;
        adapters[raw.gpu.key] = legacy;
      }
    } catch (e) {
      console.log(JSON.stringify({ ok: false, verdict: 'FAIL', errors: [`insufficient: existing ceiling unreadable, refusing to overwrite it: ${e.message}`] }));
      return 1;
    }
  }
  adapters[entry.gpu.key] = entry;
  const doc = { schema: 2, adapters };
  fs.mkdirSync(path.dirname(CEILING), { recursive: true });
  fs.writeFileSync(CEILING, JSON.stringify(doc, null, 2) + '\n');
  console.log(JSON.stringify({ ok: true, verdict: 'PASS', ceiling: CEILING, captured, ceiling: doc.adapters[entry.gpu.key].ceiling, gpu: entry.gpu.key, adapters: Object.keys(adapters).sort(), repeats }));
  return 0;
}

async function checkAmpang(allowSoftware) {
  if (!fs.existsSync(CEILING)) {
    console.log(JSON.stringify({ ok: false, verdict: 'FAIL', ceiling: CEILING, rows: [], errors: [`insufficient: ceiling not found: ${CEILING} (record it: node tools/check-perf-budget.js --record-baseline)`] }));
    return 1;
  }
  // WR-06(c): a malformed ceiling is a FAIL row (insufficient:), exit 1 —
  // never a HARNESS ERROR from a bare JSON.parse.
  let doc;
  try {
    doc = JSON.parse(fs.readFileSync(CEILING, 'utf8'));
  } catch (e) {
    console.log(JSON.stringify({ ok: false, verdict: 'FAIL', ceiling: CEILING, rows: [], errors: [`insufficient: ceiling unreadable: ${e.message} (record it: node tools/check-perf-budget.js --record-baseline)`] }));
    return 1;
  }
  const outPath = path.join(ART, 'perf-ampang.json');
  console.error(`[perf] measuring builds/ampang against ${CEILING} -> ${outPath}`);
  const r = await verify('builds/ampang', { scenario: 'perf', mapName: 'ampang', ceiling: CEILING, secondsMs: 40000, outPath, allowSoftware });
  // Display rows come from the entry the run's own adapter selected
  // (verify.js does the selection; never compare across GPUs — D-15).
  const runKey = r.perf && r.perf.gpu && r.perf.gpu.key;
  const sel = runKey ? selectPerfCeiling(doc, runKey) : null;
  const entry = sel && sel.entry ? sel.entry : null;
  const cap = entry ? entry.captured : { callsP95: null, intervalP95Ms: null, stuttersPerSecond: null };
  const lim = entry ? entry.ceiling : (r.comparison ? { callsP95: r.comparison.callsP95 && r.comparison.callsP95.limit, intervalP95Ms: r.comparison.intervalP95Ms && r.comparison.intervalP95Ms.limit } : { callsP95: null, intervalP95Ms: null });
  const amp = r.perf || {};
  const row = (build, callsP95, frameP95Ms, sps, verdict) => ({
    build, callsP95, callsRatio: callsP95 != null && lim.callsP95 != null ? round2(callsP95 / lim.callsP95) : null, callsLimit: lim.callsP95 ?? null,
    frameP95Ms, frameRatio: frameP95Ms != null && lim.intervalP95Ms != null ? round2(frameP95Ms / lim.intervalP95Ms) : null, frameLimit: lim.intervalP95Ms ?? null,
    stuttersPerSecond: sps ?? null, verdict,
  });
  const rows = [
    // WR-06(d): the captured row is PASS only when its entry actually exists.
    row('metro (captured)', cap.callsP95, cap.intervalP95Ms, cap.stuttersPerSecond, entry ? 'PASS' : 'FAIL'),
    row('ampang', amp.drawCalls && amp.drawCalls.callsP95, amp.frame && amp.frame.intervalP95Ms, amp.frame && amp.frame.stuttersPerSecond, r.verdict || 'FAIL'),
  ];
  console.error('build            callsP95 ratio  limit | frameP95ms ratio limit | stutters/s verdict');
  for (const x of rows) {
    console.error(`${x.build.padEnd(16)} ${String(x.callsP95).padStart(8)} ${String(x.callsRatio).padStart(5)} ${String(x.callsLimit).padStart(6)} | ${String(x.frameP95Ms).padStart(10)} ${String(x.frameRatio).padStart(5)} ${String(x.frameLimit).padStart(5)} | ${String(x.stuttersPerSecond).padStart(10)} ${x.verdict}`);
  }
  const ok = r.verdict === 'PASS';
  console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', ceiling: CEILING, rows, errors: r.errors || [], artifact: outPath }));
  return ok ? 0 : 1;
}

(async () => {
  for (const [name, dir, deploy] of [['metro', 'builds/metro', METRO_DEPLOY], ['ampang', 'builds/ampang', AMPANG_DEPLOY]]) {
    if (!fs.existsSync(dir)) {
      console.error(`missing build ${name}: ${dir} — deploy it first:\n  ${deploy}`);
      spaExit(2);
      return;
    }
  }
  const allowSoftware = process.argv.includes('--allow-software');
  if (process.argv.includes('--record-baseline')) {
    const repeats = argNum('--repeats', 3);
    // WR-06(b): a one-shot baseline (median of one, noise 0) can never gain
    // ceiling authority — recording requires at least 3 repeats.
    if (!(repeats >= 3)) {
      console.log(JSON.stringify({ ok: false, verdict: 'FAIL', errors: [`insufficient: --repeats ${repeats} refused for recording (minimum 3 enforced; a median of one run proves nothing)`] }));
      spaExit(1);
      return;
    }
    spaExit(await recordBaseline(repeats, allowSoftware));
  } else {
    spaExit(await checkAmpang(allowSoftware));
  }
})().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
