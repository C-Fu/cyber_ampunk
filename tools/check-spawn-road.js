// Standalone spawn≈0 assertion for the putrajaya_test build: the emitted spawn
// sits ON its road (point-to-segment distance, never vertex distance), its
// heading agrees with the containing segment, and the spawn road belongs to the
// largest graph component. `--self-check` mutates the map in memory and proves
// each check can fail, so a green run is measured, not declared.
//
//   node tools/check-spawn-road.js               one JSON line (exit 0/1)
//   node tools/check-spawn-road.js --self-check  control + 3 caught mutations
const fs = require('node:fs');
const path = require('node:path');

const MAP_PATH = path.join(__dirname, '..', 'builds', 'putrajaya_test', 'maps', 'putrajaya_test', 'map.json');
const SPAWN_DISTANCE_MAX_M = 0.5;
const HEADING_DOT_MIN = 0.999;

// Point-to-segment distance (the bundle's spawn semantics: a spawn near a
// vertex of a long polyline is a false fail if measured vertex-to-vertex).
function distToSegment(px, pz, x0, z0, x1, z1) {
  const dx = x1 - x0, dz = z1 - z0;
  const l2 = dx * dx + dz * dz;
  if (l2 === 0) return { d: Math.hypot(px - x0, pz - z0), t: 0 };
  const t = Math.max(0, Math.min(1, ((px - x0) * dx + (pz - z0) * dz) / l2));
  return { d: Math.hypot(px - (x0 + t * dx), pz - (z0 + t * dz)), t };
}

function largestComponentSet(nodes, roads) {
  const parent = new Array(nodes.length);
  for (let i = 0; i < nodes.length; i++) parent[i] = i;
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  for (const r of roads) { const ra = find(r.a), rb = find(r.b); if (ra !== rb) parent[rb] = ra; }
  const sizes = new Map();
  for (let i = 0; i < nodes.length; i++) { const r = find(i); sizes.set(r, (sizes.get(r) || 0) + 1); }
  let best = -1, bestSize = -1;
  for (let i = 0; i < nodes.length; i++) { const s = sizes.get(find(i)); if (s > bestSize) { bestSize = s; best = find(i); } }
  const set = new Set();
  for (let i = 0; i < nodes.length; i++) if (find(i) === best) set.add(i);
  return set;
}

// The three checks over one (possibly mutated) map. Returns measured values and
// the failure lines; `spawnDistanceM`/`headingDot` stay null when unmeasurable.
function evaluate(map) {
  const sp = map.spawn || {};
  const roads = Array.isArray(map.roads) ? map.roads : [];
  const road = roads[sp.road];
  if (!road || !Array.isArray(road.points) || road.points.length < 2) {
    return { checks: { spawnDistanceM: null, headingDot: null, largestComponentOk: false }, failures: [`spawn.road ${JSON.stringify(sp.road)} has no usable roads[] entry`] };
  }
  let best = { d: Infinity, segDir: null };
  for (let i = 0; i + 1 < road.points.length; i++) {
    const [x0, z0] = road.points[i];
    const [x1, z1] = road.points[i + 1];
    const r = distToSegment(sp.position[0], sp.position[1], x0, z0, x1, z1);
    if (r.d < best.d) best = { d: r.d, segDir: [x1 - x0, z1 - z0] };
  }
  const sl = best.segDir ? Math.hypot(best.segDir[0], best.segDir[1]) : 0;
  const sd = [Math.sin(sp.yaw), Math.cos(sp.yaw)];
  const headingDot = sl === 0 ? 0 : (sd[0] * best.segDir[0] + sd[1] * best.segDir[1]) / sl;
  const largest = largestComponentSet(Array.isArray(map.nodes) ? map.nodes : [], roads);
  const largestComponentOk = largest.has(road.a) && largest.has(road.b);
  const checks = { spawnDistanceM: best.d, headingDot, largestComponentOk };
  const failures = [];
  if (!(best.d < SPAWN_DISTANCE_MAX_M)) failures.push(`spawn is ${best.d.toFixed(3)} m from the nearest segment of roads[${sp.road}] (expected < ${SPAWN_DISTANCE_MAX_M} m; vertex distance would be a false fail here)`);
  if (!(headingDot > HEADING_DOT_MIN)) failures.push(`heading dot(spawn dir, containing segment dir) = ${headingDot.toFixed(6)} <= ${HEADING_DOT_MIN}`);
  if (!largestComponentOk) failures.push(`spawn road ${sp.road} (nodes ${road.a},${road.b}) is not in the largest graph component`);
  return { checks, failures };
}

function summarise(r) {
  const ok = r.failures.length === 0;
  return { ok, verdict: ok ? 'PASS' : 'FAIL', checks: r.checks, failures: r.failures };
}

// Each mutation must be caught by ITS OWN check: a 50 m sideways spawn must fail
// distance, a quarter-turn yaw must fail heading, and a different road must fail
// distance or largest-component membership.
function selfCheck(map) {
  const clone = () => JSON.parse(JSON.stringify(map));
  const control = summarise(evaluate(clone()));
  const cases = [
    { name: 'spawn-off-road-x', caughtBy: 'spawnDistanceM', mutate: (m) => { m.spawn.position[0] += 50; }, caught: (c) => !(c.spawnDistanceM < SPAWN_DISTANCE_MAX_M) },
    { name: 'spawn-yaw-quarter-turn', caughtBy: 'headingDot', mutate: (m) => { m.spawn.yaw += Math.PI / 2; }, caught: (c) => !(c.headingDot > HEADING_DOT_MIN) },
    { name: 'spawn-next-road', caughtBy: 'distance/component', mutate: (m) => { m.spawn.road = (m.spawn.road + 1) % m.roads.length; }, caught: (c) => !(c.spawnDistanceM < SPAWN_DISTANCE_MAX_M) || c.largestComponentOk === false },
  ];
  const mutations = cases.map((c) => {
    const m = clone();
    c.mutate(m);
    const r = evaluate(m);
    return { name: c.name, caughtBy: c.caughtBy, caught: c.caught(r.checks) };
  });
  const ok = control.ok && mutations.every((m) => m.caught);
  return { ok, verdict: ok ? 'PASS' : 'FAIL', control, mutations };
}

function main() {
  const map = JSON.parse(fs.readFileSync(MAP_PATH, 'utf8'));
  if (process.argv.includes('--self-check')) {
    const s = selfCheck(map);
    console.log(JSON.stringify(s));
    return s.ok ? 0 : 1;
  }
  const r = summarise(evaluate(map));
  console.log(JSON.stringify(r));
  return r.ok ? 0 : 1;
}

try {
  process.exitCode = main();
} catch (e) {
  console.error('HARNESS ERROR:', e);
  process.exitCode = 2;
}
