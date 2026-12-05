// Requirements-13 gate: every Phase-13 requirement is either ticked with a
// PASS gate artifact, or unticked with a Partial traceability row AND a
// listing under "Not met" in 13-VERIFICATION.md. An unticked, unexplained
// requirement FAILs.
//   node tools/check-requirements-13.js
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');

const ROOT = path.resolve(__dirname, '..');
const REQ = fs.readFileSync(path.join(ROOT, '.planning', 'REQUIREMENTS.md'), 'utf8');
const VER = fs.readFileSync(path.join(ROOT, '.planning', 'phases', '13-density-polish-motion-budget-verification', '13-VERIFICATION.md'), 'utf8');
const EV = path.join(ROOT, 'assets-src', 'evidence', 'phase-13');
const readEv = (name) => {
  try { return JSON.parse(fs.readFileSync(path.join(EV, name), 'utf8').replace(/^\uFEFF/, '')); } catch { return null; }
};
const lines = REQ.split(/\r?\n/);
const isTicked = (id) => lines.some((l) => new RegExp(`^- \\[x\\] \\*\\*${id}\\*\\*`).test(l));
const traceRow = (id) => lines.find((l) => l.startsWith(`| ${id} |`)) || '';
const notMetSection = VER.slice(VER.indexOf('## Not met'));

const signRows = readEv('sign-rows.json');
const density = readEv('density-13.json');
const gate = readEv('final-gate-13.json');
// WR-05: VER-03 proved from the REAL feature-checker evidence artifacts
// (gap-closure run supersedes the Dec-05 first verdict), never hardcoded.
const featureEv = ['landmark-features-gapclosure.json', 'landmark-features-13.json']
  .map((n) => readEv(n)).filter(Boolean);
const ver03Proved = featureEv.some((ev) => ev.verdict === 'PASS' && ev.markers && Object.values(ev.markers).every((v) => v === true));
const perfRow = gate && gate.rows && gate.rows.find((r) => r.build === 'ampang' && r.scenario === 'perf');

const requirements = {
  'DENSITY-01': { ticked: isTicked('DENSITY-01'), proved: !!signRows && signRows.verdict === 'PASS' },
  'DENSITY-02': { ticked: isTicked('DENSITY-02'), proved: !!density && density.verdict === 'PASS' && density.markers && density.markers.districtShares === true },
  'DENSITY-03': { ticked: isTicked('DENSITY-03'), proved: false },
  'DENSITY-04': { ticked: isTicked('DENSITY-04'), proved: !!density && density.verdict === 'PASS' && density.markers && density.markers.propBands === true },
  'DENSITY-05': { ticked: isTicked('DENSITY-05'), proved: !!perfRow && perfRow.verdict === 'PASS' },
  'VER-03': { ticked: isTicked('VER-03'), proved: ver03Proved },
  // VER-04 stays partial by D-12 (train_static unmet): unticked + explained
  // in traceability/Not-met is the honest state, never a hardcoded proved.
  'VER-04': { ticked: isTicked('VER-04'), proved: false },
};

const missing = [];
for (const [id, r] of Object.entries(requirements)) {
  if (r.ticked) {
    if (!r.proved) missing.push(`${id}: ticked but no PASS gate artifact in evidence/`);
  } else {
    const trace = traceRow(id);
    const explained = /Partial|Blocked/.test(trace) && notMetSection.includes(id);
    if (!explained) missing.push(`${id}: unticked and unexplained (traceability Partial/Blocked + VERIFICATION Not met listing required)`);
  }
}
const ok = missing.length === 0;
console.log(JSON.stringify({
  ok,
  verdict: ok ? 'PASS' : 'FAIL',
  requirements: Object.fromEntries(Object.entries(requirements).map(([id, r]) => [id, r.ticked ? 'met' : 'partial-explained'])),
  missing,
}));
process.exitCode = ok ? 0 : 1;
