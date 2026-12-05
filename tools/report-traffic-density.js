// Traffic density report (Phase 13, D-13): measured fleet density on both
// builds from the perf artifacts. The engine fixes the fleet count in code
// (Se.trafficCars) — no data path adds NPC cars — so this reports; it never
// invents instances. Audio likewise emits nothing (no map.json audio field).
//   node tools/report-traffic-density.js
// Exit 0 iff both artifacts present and measured on the same GPU.
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');

const METRO = path.join('builds', 'verify-artifacts', 'perf', 'perf-metro-0.json');
const AMPANG = path.join('builds', 'verify-artifacts', 'perf', 'perf-ampang.json');

function readPerf(file) {
  if (!fs.existsSync(file)) return { error: `insufficient: perf artifact missing: ${file} (node tools/check-perf-budget.js)` };
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!j.perf || !j.perf.traffic) return { error: `insufficient: perf artifact has no traffic block: ${file}` };
    return { perf: j.perf };
  } catch (e) {
    return { error: `insufficient: perf artifact unreadable: ${file} (${e.message})` };
  }
}

function main() {
  const errors = [];
  const metro = readPerf(METRO);
  const ampang = readPerf(AMPANG);
  if (metro.error) errors.push(metro.error);
  if (ampang.error) errors.push(ampang.error);
  const markers = { bothPresent: errors.length === 0, sameGpu: false };
  if (!errors.length) {
    markers.sameGpu = metro.perf.gpu && ampang.perf.gpu && metro.perf.gpu.key === ampang.perf.gpu.key;
    if (!markers.sameGpu) errors.push(`insufficient: perf artifacts measured on different GPUs (${metro.perf.gpu && metro.perf.gpu.key} vs ${ampang.perf.gpu && ampang.perf.gpu.key})`);
  }
  const summarize = (p) => p ? {
    activeMean: p.traffic.activeMean,
    near150Mean: p.traffic.near150Mean,
    samples: p.traffic.samples,
    names: p.traffic.names,
    gpu: p.gpu && p.gpu.key,
  } : null;
  const m = summarize(metro.perf);
  const a = summarize(ampang.perf);
  const ok = errors.length === 0 && markers.sameGpu;
  const out = {
    ok,
    verdict: ok ? 'PASS' : 'FAIL',
    markers,
    traffic: { metro: m, ampang: a },
    ratio: ok && m.near150Mean > 0 ? Math.round((a.near150Mean / m.near150Mean) * 100) / 100 : null,
    errors,
    note: 'Fleet count is Se.trafficCars (code setting); no NPC instances are added from data (D-13). Audio emitter hints have no map.json field; nothing emitted (D-13).',
  };
  console.log(JSON.stringify(out));
  process.exitCode = ok ? 0 : 1;
}

try { main(); } catch (e) { console.error('HARNESS ERROR:', e); process.exit(2); }
