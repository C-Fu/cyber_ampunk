// Bounds consistency checker for map.json (MAP-02): root/texture/minimap bounds
// coherence + every placement/road point inside root bounds + spawn near a road.
// Usage: node tools/check-map-bounds.js <map.json>
// Exit codes: 0 pass, 1 issues, 2 harness error.
const fs = require('node:fs');
const process = require('node:process');

function inside(bounds, x, z) {
  return x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ;
}

function distanceToRoads(roads, x, z) {
  let best = Infinity;
  for (const road of roads) {
    for (const [px, pz] of road.points) {
      const d = Math.hypot(px - x, pz - z);
      if (d < best) best = d;
    }
  }
  return best;
}

function check(file) {
  const m = JSON.parse(fs.readFileSync(file, 'utf8'));
  const issues = [];
  const b = m.bounds;

  // Bounds coherence: minimap bounds CONTAIN root bounds (the captured metro map
  // uses a wider square minimap: root z ±1692 vs minimap z ±1888 — the game clamps);
  // texture bounds are the square variant.
  const mb = m.minimap.bounds;
  if (mb.minX > b.minX || mb.maxX < b.maxX || mb.minZ > b.minZ || mb.maxZ < b.maxZ) {
    issues.push({ path: 'minimap.bounds', message: 'minimap bounds do not contain root bounds' });
  }
  if (m.texture.bounds.minX >= m.texture.bounds.maxX || m.texture.bounds.minZ >= m.texture.bounds.maxZ) {
    issues.push({ path: 'texture.bounds', message: 'texture bounds degenerate' });
  }

  // Stride placements: [idx, x, z, rotY, scale] or stride-6 [idx, x, yOff, z, rotY, scale]
  const stride5 = { buildings: 5, towers: 5, props: 5 };
  const stride6 = { signs: 6 };
  const stride7 = { fillers: 7, wires: 7, screens: 7 };
  for (const [key, stride] of Object.entries({ ...stride5, ...stride6, ...stride7 })) {
    const arr = m[key] || [];
    if (arr.length % stride !== 0) { issues.push({ path: key, message: `length ${arr.length} not divisible by stride ${stride}` }); continue; }
    for (let i = 0; i < arr.length; i += stride) {
      const x = stride === 5 ? arr[i + 1] : arr[i + 1];
      const z = stride === 5 ? arr[i + 2] : (stride === 6 ? arr[i + 3] : arr[i + 2]);
      if (!inside(b, x, z)) { issues.push({ path: `${key}[${i}]`, message: `placement (${x}, ${z}) outside root bounds` }); }
    }
  }
  // Lamps: stride 4 [x, y, z, flag]
  for (let i = 0; i < (m.lamps || []).length; i += 4) {
    if (!inside(b, m.lamps[i], m.lamps[i + 2])) issues.push({ path: `lamps[${i}]`, message: `lamp (${m.lamps[i]}, ${m.lamps[i + 2]}) outside bounds` });
  }
  // Landmarks: stride 6
  const lp = (m.landmarks && m.landmarks.placements) || [];
  for (let i = 0; i < lp.length; i += 6) {
    if (!inside(b, lp[i + 1], lp[i + 3])) issues.push({ path: `landmarks.placements[${i}]`, message: `landmark (${lp[i + 1]}, ${lp[i + 3]}) outside bounds` });
  }
  // Road graphs
  for (const [ri, road] of (m.roads || []).entries()) {
    for (const [pi, p] of road.points.entries()) {
      if (!inside(b, p[0], p[1])) issues.push({ path: `roads[${ri}].points[${pi}]`, message: `point (${p[0]}, ${p[1]}) outside bounds` });
    }
  }
  for (const [hi, hw] of (m.highways || []).entries()) {
    for (const p of hw.points) if (!inside(b, p[0], p[2])) issues.push({ path: `highways[${hi}]`, message: 'point outside bounds' });
  }
  // Spawn: inside bounds + near a road
  const [sx, sz] = m.spawn.position;
  if (!inside(b, sx, sz)) issues.push({ path: 'spawn', message: 'spawn outside bounds' });
  const d = distanceToRoads(m.roads || [], sx, sz);
  if (d > 50) issues.push({ path: 'spawn', message: `spawn ${Math.round(d)} units from nearest road (>50)` });

  const issuesJson = { ok: issues.length === 0, verdict: issues.length ? 'FAIL' : 'PASS', check: 'map-bounds', file, issues: issues.slice(0, 10) };
  console.log(`bounds check: ${file}`);
  if (issues.length) {
    for (const i of issues.slice(0, 10)) console.log(`  ${i.path}: ${i.message}`);
    console.log(`RESULT: ${issues.length} issue(s)`);
    // Machine-readable verdict on the LAST line (node tools/inspect-verdict.js --run "…").
    if (process.argv.includes('--json')) console.log(JSON.stringify(issuesJson));
    return 1;
  }
  console.log('RESULT: bounds consistent');
  if (process.argv.includes('--json')) console.log(JSON.stringify(issuesJson));
  return 0;
}

(async () => {
  const file = process.argv.slice(2).find((a) => !a.startsWith('--'));
  if (!file) { console.error('usage: node tools/check-map-bounds.js <map.json>'); process.exit(2); }
  process.exit(check(file));
})().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
