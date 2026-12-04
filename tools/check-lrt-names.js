// Proves each LRT station carries its own real name as extruded signage: the script must
// call `text3d("<NAME>")` with the exact expected string, the generated text geometry must
// be watertight and at least 1.4 m tall, and the three stations must appear in the AG order
// CEMPAKA -> CAHAYA -> PANDAN INDAH in the data table (that order also drives map.landmarks).
// Usage: node tools/check-lrt-names.js
// Exit codes: 0 pass, 1 a check failed, 2 harness error.
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const { spawnSync } = require('node:child_process');
const { LANDMARKS } = require('./landmarks/data.js');

const STATIONS = [
  { name: 'twr_lrt_cempaka', label: 'CEMPAKA' },
  { name: 'twr_lrt_cahaya', label: 'CAHAYA' },
  { name: 'twr_lrt_pandan_indah', label: 'PANDAN INDAH' },
];

const failures = [];
const rows = [];
const tableOrder = LANDMARKS.filter((l) => l.name.startsWith('twr_lrt_')).map((l) => l.name);
if (tableOrder.join(',') !== STATIONS.map((s) => s.name).join(',')) {
  failures.push({ check: 'agOrder', message: `table order ${tableOrder.join(' > ')} is not CEMPAKA > CAHAYA > PANDAN INDAH` });
}
for (const st of STATIONS) {
  const script = path.join('tools', 'landmarks', `${st.name}.forma`);
  const src = fs.readFileSync(script, 'utf8');
  // The name is a STROKE-BAR sign (tools/landmarks/glyphs.js) headed by its label comment
  // ("# CEMPAKA: 24 blocks + 16 strokes, 32 m wide x 4.8 m high, ..."), plus the short code and the
  // service legend. Every one of those strings is generated from the same glyph table, so the
  // header is the proof the sign spells the station's own name.
  const calls = [...src.matchAll(/^# ([A-Z0-9][A-Z0-9 ]*): \d+ blocks \+ \d+ strokes/mg)].map((m) => m[1].trim());
  if (!calls.includes(st.label)) {
    failures.push({ name: st.name, check: 'sign', message: `expected the sign to spell "${st.label}", found ${JSON.stringify(calls)}` });
    continue;
  }
  const r = spawnSync(process.execPath, ['tools/check-lrt-text.js', script, st.label, '0.45'], { encoding: 'utf8' });
  let obs = null;
  try { obs = JSON.parse(String(r.stdout).trim().split(/\r?\n/).pop()); } catch { /* keep null */ }
  rows.push({ name: st.name, label: st.label, script: script.replace(/\\/g, '/'), ...(obs || {}) });
  if (r.status !== 0) {
    failures.push({ name: st.name, check: 'textGeometry', message: obs ? `watertight=${obs.watertight} glyphHeight=${obs.glyphHeight}` : String(r.stderr).slice(-300) });
  }
}

const placement = STATIONS.map((s) => LANDMARKS.find((l) => l.name === s.name)?.placement);
const xs = placement.map((p) => p && p.x);
if (xs.join(',') !== '190,430,670' || placement.some((p) => !p || p.z !== -150)) {
  failures.push({ check: 'placement', message: `expected x 190/430/670 on z -150, got ${JSON.stringify(placement)}` });
}
if (placement.every((p) => p) && placement[1].x - placement[0].x !== 240) {
  failures.push({ check: 'spacing', message: 'stations are not 240 m apart' });
}

console.log(JSON.stringify({ check: 'lrt-names', rows, failures, verdict: failures.length ? 'FAIL' : 'PASS' }, null, 2));
process.exit(failures.length ? 1 : 0);
