// Phase 12 requirement bookkeeping gate: proves the phase is RECORDED as delivered, not just
// built. For every requirement the phase owns (TOOL-01..04, LANDMARK-01..06, VER-06) it requires
// that REQUIREMENTS.md
//   - carries the requirement line, ticked (`- [x] **<ID>**`), AND
//   - marks it Complete in the Traceability table (`| <ID> | Phase 12 | Complete |`),
// and that ROADMAP.md's Phase 12 block lists all five plans.
// A half-ticked requirement (line ticked, table still Pending) fails: the two must agree.
// Usage: node tools/check-requirements-12.js
// Exit codes: 0 all recorded, 1 something is missing, 2 harness error.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const IDS = [
  'TOOL-01', 'TOOL-02', 'TOOL-03', 'TOOL-04',
  'LANDMARK-01', 'LANDMARK-02', 'LANDMARK-03', 'LANDMARK-04', 'LANDMARK-05', 'LANDMARK-06',
  'VER-06',
];
const PLANS = [
  '12-01-PLAN.md', '12-02-PLAN.md', '12-03-PLAN.md', '12-04-PLAN.md', '12-05-PLAN.md',
];

function main() {
  const reqPath = path.join(ROOT, '.planning', 'REQUIREMENTS.md');
  const roadPath = path.join(ROOT, '.planning', 'ROADMAP.md');
  const req = fs.readFileSync(reqPath, 'utf8');
  const road = fs.readFileSync(roadPath, 'utf8');

  const missing = [];
  for (const id of IDS) {
    // The requirement's own bullet must be present and ticked.
    const bullet = new RegExp(`^- \\[[ xX]\\] \\*\\*${id}\\*\\*`, 'm');
    const ticked = new RegExp(`^- \\[[xX]\\] \\*\\*${id}\\*\\*`, 'm');
    if (!bullet.test(req)) missing.push(`${id}: no requirement line`);
    else if (!ticked.test(req)) missing.push(`${id}: requirement line not ticked`);
    // The traceability row must be Complete.
    const row = new RegExp(`^\\|\\s*${id}\\s*\\|[^|]*\\|([^|]*)\\|`, 'm');
    const m = req.match(row);
    if (!m) missing.push(`${id}: no traceability row`);
    else if (!/Complete/i.test(m[1])) missing.push(`${id}: traceability is "${m[1].trim()}", not Complete`);
  }

  // ROADMAP.md Phase 12 block: from its heading to the next phase heading.
  const blockMatch = road.match(/(^|\n)(#{2,4}[^\n]*Phase 12[^\n]*\n)([\s\S]*?)(?=\n#{2,4}[^\n]*Phase 13[^\n]*|$)/);
  const block = blockMatch ? blockMatch[3] : '';
  const plansListed = block ? PLANS.filter((p) => block.includes(p)) : [];
  const plansMissing = PLANS.filter((p) => !plansListed.includes(p));
  if (!block) missing.push('ROADMAP.md: no Phase 12 block');

  const ok = missing.length === 0 && plansMissing.length === 0;
  console.log(JSON.stringify({
    ok,
    verdict: ok ? 'PASS' : 'FAIL',
    requirements: IDS.length,
    missing,
    plansListed,
    plansMissing,
  }, null, 2));
  process.exit(ok ? 0 : 1);
}

try {
  main();
} catch (e) {
  console.error('HARNESS ERROR:', e);
  process.exit(2);
}
