// Verify a forma-authored GLB export: strict observation + ground contact + tri budget.
// Usage: node tools/check-forma-part.js <script.forma> <part> <minTris> <maxTris>
// Exit codes: 0 = PASS, 1 = FAIL, 2 = harness error.
const path = require('node:path');
const process = require('node:process');
const { exportStrict } = require('./landmarks/forma.js');

const script = process.argv[2] || 'tools/landmarks/kl-tower.forma';
const part = process.argv[3] || 'kl_tower';
const minTris = Number(process.argv[4] || 2000);
const maxTris = Number(process.argv[5] || 8000);
const outGlb = path.join('builds', 'landmarks', path.basename(script, '.forma') + '.raw.glb');

try {
  const r = exportStrict({ script, outGlb });
  const p = r.observation?.parts?.[part];
  const ok = !!r.ok && !!p && !!p.watertight && p.tris >= minTris && p.tris <= maxTris
    // forma is Z-up; the ground axis is bbox_min[2]. The GLB export is Y-up, so the
    // normalizer and the GLB checkers verify min y == 0 after conversion.
    && Math.abs(p.bbox_min[2]) < 1e-3;
  console.log(JSON.stringify({
    ok, verdict: ok ? 'PASS' : 'FAIL', script, part,
    exit: r.exit, reason: r.reason, tris: p?.tris,
    watertight: p?.watertight, bbox_min: p?.bbox_min, minTris, maxTris,
  }));
  process.exit(ok ? 0 : 1);
} catch (e) {
  console.error('HARNESS ERROR:', e);
  process.exit(2);
}
