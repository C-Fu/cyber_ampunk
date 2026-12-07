// Phase 18 parity row (GATE-06): the extract, the viewer and the game map are
// the same world, recomputed from the SINGLE active pin (never from copied
// constants):
//   extractServedIdentical - /__extract/active.json is the on-disk pointer and
//                            the served features.geojson body hashes to the
//                            on-disk features file byte for byte
//   countsMatch            - recomputed kind counts (building/road/water) equal
//                            manifest.counts and the served body's counts
//   extentsMatch           - every feature coordinate projects inside
//                            map.bounds (0.01 m), bounds span == manifest.bboxM
//                            (2400x2000) and texture.bounds is square == max(w,h)
//   spawnParity            - map.spawn.position == generation-record.spawn.position
//                            (<= 0.01 m) == recomputed pickSpawn (<= 5 m) and
//                            map.spawn.road exists
//   spotRoadParity         - the spawn road's arc midpoint is within 1 m of a
//                            buildGraph edge midpoint with the same width
//   spotBuildingParity     - the first stride-7 filler row lies inside a pin
//                            building footprint (+0.5 m) and the sidecar
//                            footprints count equals the pin building count
//   stillIdentical         - title/putrajaya_test-still.webp is byte-identical
//                            (RIFF/WEBP, > 10000 B) in the ampang overlay, the
//                            ampang build and the putrajaya_test build; the
//                            sidecar still.source is recorded as-is, never
//                            asserted to be a game camera
// Usage: node tools/check-parity.js [--self-check]
//   --self-check runs the same comparators on mutated in-memory inputs: each
//   mutation must fail its own comparator with a named reason while the clean
//   control passes.
// Exit codes: 0 pass, 1 a marker failed, 2 harness error.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const { serve } = require('../toolkit/lib/serve.js');
const { buildGraph, pickSpawn } = require('../toolkit/lib/generate-world.js');
const { toGame } = require('../toolkit/lib/geo/project.js');

const REPO = path.join(__dirname, '..');
const ACTIVE_JSON_REL = 'mods/putrajaya_test/extract/active.json';
const BUILD_DIR = path.join(REPO, 'builds', 'putrajaya_test');
const BUILD_MAP = path.join(BUILD_DIR, 'maps', 'putrajaya_test', 'map.json');
const SIDECAR = path.join(REPO, 'mods', 'putrajaya_test', 'overlay', 'generation-record.json');
const STILL_PATHS = [
  path.join(REPO, 'mods', 'ampang', 'overlay', 'title', 'putrajaya_test-still.webp'),
  path.join(REPO, 'builds', 'ampang', 'title', 'putrajaya_test-still.webp'),
  path.join(REPO, 'builds', 'putrajaya_test', 'title', 'putrajaya_test-still.webp'),
];
const SELF_CHECK = process.argv.includes('--self-check');

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const rel = (p) => path.relative(REPO, p).split(path.sep).join('/');

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = http.createServer();
    srv.listen(0, '127.0.0.1', () => { const p = srv.address().port; srv.close(() => resolve(p)); });
    srv.on('error', reject);
  });
}

function get(port, p) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: p }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks) }));
    }).on('error', reject);
  });
}

// --------------------------------------------------------------- primitives --
function walkCoords(c, out) {
  if (!Array.isArray(c)) return;
  if (typeof c[0] === 'number' && typeof c[1] === 'number') { out.push([c[0], c[1]]); return; }
  for (const x of c) walkCoords(x, out);
}

function gamePoints(geom) {
  const raw = [];
  if (geom && geom.coordinates !== undefined) walkCoords(geom.coordinates, raw);
  return raw;
}

function outerRings(geom) {
  if (!geom || !Array.isArray(geom.coordinates)) return [];
  if (geom.type === 'Polygon') return [geom.coordinates[0]];
  if (geom.type === 'MultiPolygon') return geom.coordinates.map((p) => (Array.isArray(p) ? p[0] : null)).filter(Boolean);
  return [];
}

function kindCounts(features) {
  const counts = { building: 0, road: 0, water: 0 };
  for (const f of features) {
    const kind = f && f.properties && f.properties.kind;
    if (kind === 'building' || kind === 'road' || kind === 'water') counts[kind]++;
  }
  return counts;
}

function arcMidpoint(points) {
  let len = 0;
  for (let i = 0; i + 1 < points.length; i++) len += Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
  const target = len / 2;
  let acc = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const p0 = points[i], p1 = points[i + 1];
    const segLen = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    if (segLen === 0) continue;
    if (acc + segLen >= target) {
      const t = (target - acc) / segLen;
      return [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t];
    }
    acc += segLen;
  }
  return points[points.length - 1];
}

// -------------------------------------------------------------- comparators --
// Each returns failure messages (empty = the comparator holds for its input).
function servedIdenticalErrors(servedActive, active, servedBody, diskBody) {
  const errs = [];
  if (!servedActive || servedActive.pin !== active.pin) {
    errs.push(`extractServedIdentical: served active pin ${JSON.stringify(servedActive && servedActive.pin)} != on-disk ${JSON.stringify(active.pin)}`);
  }
  if (!servedBody) {
    errs.push('extractServedIdentical: served features body missing');
  } else {
    const a = sha256(servedBody);
    const b = sha256(diskBody);
    if (a !== b) errs.push(`extractServedIdentical: served features sha256 ${a.slice(0, 16)} != on-disk ${b.slice(0, 16)}`);
  }
  return errs;
}

function countsErrors(features, manifestCounts, servedFeatures) {
  const errs = [];
  const c = kindCounts(features);
  for (const [kind, key] of [['building', 'buildings'], ['road', 'roads'], ['water', 'water']]) {
    const expected = manifestCounts && manifestCounts[key];
    if (c[kind] !== expected) errs.push(`countsMatch: recomputed ${kind} ${c[kind]} != manifest.counts.${key} ${expected}`);
  }
  const s = kindCounts(servedFeatures);
  for (const kind of ['building', 'road', 'water']) {
    if (s[kind] !== c[kind]) errs.push(`countsMatch: served ${kind} ${s[kind]} != on-disk ${c[kind]}`);
  }
  return errs;
}

function extentsErrors(features, origin, map, manifest) {
  const errs = [];
  const b = map.bounds || {};
  const tol = 0.01;
  let total = 0;
  let out = 0;
  let firstOut = null;
  for (const f of features) {
    for (const [lon, lat] of gamePoints(f.geometry)) {
      total++;
      const g = toGame(lon, lat, origin);
      if (g[0] < b.minX - tol || g[0] > b.maxX + tol || g[1] < b.minZ - tol || g[1] > b.maxZ + tol) {
        out++;
        if (!firstOut) firstOut = g;
      }
    }
  }
  if (out) errs.push(`extentsMatch: ${out}/${total} feature coordinates outside map.bounds (first ${JSON.stringify(firstOut)})`);
  const spanX = b.maxX - b.minX, spanZ = b.maxZ - b.minZ;
  if (spanX !== manifest.bboxM.w || spanZ !== manifest.bboxM.h) {
    errs.push(`extentsMatch: map.bounds span ${spanX}x${spanZ} != manifest.bboxM ${manifest.bboxM.w}x${manifest.bboxM.h}`);
  }
  const t = (map.texture && map.texture.bounds) || {};
  const tSpanX = t.maxX - t.minX, tSpanZ = t.maxZ - t.minZ;
  const square = Math.max(manifest.bboxM.w, manifest.bboxM.h);
  if (tSpanX !== tSpanZ || tSpanX !== square) {
    errs.push(`extentsMatch: texture.bounds span ${tSpanX}x${tSpanZ} != square ${square}`);
  }
  return errs;
}

function spawnParityErrors(map, sidecar, picked) {
  const errs = [];
  const sp = map.spawn || {};
  const ss = (sidecar && sidecar.spawn) || {};
  if (!Array.isArray(sp.position) || !Array.isArray(ss.position)) return ['spawnParity: spawn position missing in map.json or generation-record'];
  const d1 = Math.hypot(sp.position[0] - ss.position[0], sp.position[1] - ss.position[1]);
  if (!(d1 <= 0.01)) errs.push(`spawnParity: map.spawn.position ${JSON.stringify(sp.position)} is ${d1.toFixed(3)} m from generation-record ${JSON.stringify(ss.position)} (tol 0.01)`);
  if (!picked) {
    errs.push('spawnParity: pickSpawn returned no candidate on the active pin');
  } else {
    const d2 = Math.hypot(sp.position[0] - picked.position[0], sp.position[1] - picked.position[1]);
    if (!(d2 <= 5)) errs.push(`spawnParity: map.spawn.position is ${d2.toFixed(3)} m from recomputed pickSpawn ${JSON.stringify(picked.position)} (tol 5)`);
  }
  if (!(Number.isInteger(sp.road) && Array.isArray(map.roads) && map.roads[sp.road])) {
    errs.push(`spawnParity: map.spawn.road ${sp.road} has no roads[] entry`);
  }
  return errs;
}

function spotRoadErrors(map, graph) {
  const errs = [];
  const road = Array.isArray(map.roads) && map.spawn ? map.roads[map.spawn.road] : null;
  if (!road || !Array.isArray(road.points) || road.points.length < 2) return [`spotRoadParity: spawn road ${map.spawn && map.spawn.road} has no polyline`];
  const mid = arcMidpoint(road.points);
  let best = null;
  for (const e of graph.edges) {
    if (!e || !Array.isArray(e.points) || e.points.length < 2) continue;
    const m = arcMidpoint(e.points);
    const d = Math.hypot(m[0] - mid[0], m[1] - mid[1]);
    if (!best || d < best.d) best = { d, width: e.width };
  }
  if (!best) return ['spotRoadParity: the pin graph has no edges'];
  if (!(best.d <= 1)) errs.push(`spotRoadParity: spawn road midpoint ${JSON.stringify(mid)} is ${best.d.toFixed(3)} m from the nearest graph edge midpoint (tol 1)`);
  if (road.width !== best.width) errs.push(`spotRoadParity: spawn road width ${road.width} != nearest graph edge width ${best.width}`);
  return errs;
}

function spotBuildingErrors(map, features, origin, sidecar) {
  const errs = [];
  const rows = Array.isArray(map.fillers) ? map.fillers : [];
  if (rows.length < 2) return ['spotBuildingParity: map.fillers has no first row'];
  const x = rows[0], z = rows[1];
  let inside = false;
  let boxes = 0;
  for (const f of features) {
    if (!f || !f.properties || f.properties.kind !== 'building') continue;
    for (const ring of outerRings(f.geometry)) {
      const pts = ring.filter((c) => Array.isArray(c) && Number.isFinite(Number(c[0])) && Number.isFinite(Number(c[1]))).map((c) => toGame(Number(c[0]), Number(c[1]), origin));
      if (pts.length < 3) continue;
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const p of pts) { minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minZ = Math.min(minZ, p[1]); maxZ = Math.max(maxZ, p[1]); }
      boxes++;
      if (x >= minX - 0.5 && x <= maxX + 0.5 && z >= minZ - 0.5 && z <= maxZ + 0.5) inside = true;
    }
  }
  if (!inside) errs.push(`spotBuildingParity: first filler row [${x},${z}] is not inside any pin building footprint (${boxes} boxes, +0.5 m)`);
  let count = 0;
  for (const f of features) if (f && f.properties && f.properties.kind === 'building') count++;
  const recorded = sidecar && sidecar.buildings ? sidecar.buildings.footprints : undefined;
  if (recorded !== count) errs.push(`spotBuildingParity: generation-record.buildings.footprints ${recorded} != pin building features ${count}`);
  return errs;
}

// entries: [{ label, buf }] with buf null for a missing file.
function stillErrors(entries) {
  const errs = [];
  const hashes = [];
  for (const e of entries) {
    if (!e.buf) { errs.push(`stillIdentical: missing ${e.label}`); continue; }
    const riff = e.buf.length >= 12 && e.buf.toString('ascii', 0, 4) === 'RIFF' && e.buf.toString('ascii', 8, 12) === 'WEBP';
    if (!riff) errs.push(`stillIdentical: ${e.label} is not RIFF/WEBP`);
    if (!(e.buf.length > 10000)) errs.push(`stillIdentical: ${e.label} is ${e.buf.length} bytes <= 10000`);
    hashes.push({ label: e.label, h: sha256(e.buf) });
  }
  for (const { label, h } of hashes.slice(1)) {
    if (h !== hashes[0].h) errs.push(`stillIdentical: ${label} sha256 ${h.slice(0, 16)} != ${hashes[0].label} ${hashes[0].h.slice(0, 16)}`);
  }
  return errs;
}

// -------------------------------------------------------------------- main --
(async () => {
  const active = JSON.parse(fs.readFileSync(path.join(REPO, ACTIVE_JSON_REL), 'utf8'));
  if (!active || typeof active.pin !== 'string' || !active.pin) throw new Error('active pin pointer has no pin name');
  const pinDir = path.join(path.dirname(path.join(REPO, ACTIVE_JSON_REL)), active.pin);
  const manifest = JSON.parse(fs.readFileSync(path.join(pinDir, 'manifest.json'), 'utf8'));
  const diskBody = fs.readFileSync(path.join(pinDir, 'features.geojson'));
  const fc = JSON.parse(diskBody.toString('utf8'));
  const features = Array.isArray(fc) ? fc : fc.features;
  if (!Array.isArray(features)) throw new Error('pin features.geojson is not a feature array');
  const origin = manifest.origin;
  const map = JSON.parse(fs.readFileSync(BUILD_MAP, 'utf8'));
  const sidecar = JSON.parse(fs.readFileSync(SIDECAR, 'utf8'));
  const graph = buildGraph(features, origin);
  const picked = pickSpawn(graph, { bounds: map.bounds, waterPolys: [], centre: [map.downtown[0], map.downtown[1]] });
  const stillEntries = STILL_PATHS.map((p) => ({ label: rel(p), buf: fs.existsSync(p) ? fs.readFileSync(p) : null }));

  if (SELF_CHECK) {
    const out = { mode: 'self-check', caught: {}, controls: {} };
    const servedBody = Buffer.from(diskBody);
    {
      const clean = servedIdenticalErrors(active, active, servedBody, diskBody);
      const mut = Buffer.from(servedBody);
      mut[mut.length - 1] ^= 0x01;
      out.controls.extractServedIdentical = clean.length === 0;
      out.caught.extractServedIdentical = servedIdenticalErrors(active, active, mut, diskBody).some((m) => /^extractServedIdentical: served features sha256/.test(m));
    }
    {
      const clean = countsErrors(features, manifest.counts, features);
      const mut = features.slice(1);
      out.controls.countsMatch = clean.length === 0;
      out.caught.countsMatch = countsErrors(features, manifest.counts, mut).some((m) => /^countsMatch: served/.test(m));
    }
    {
      const clean = extentsErrors(features, origin, map, manifest);
      const mut = features.concat([{ properties: { kind: 'road' }, geometry: { type: 'LineString', coordinates: [[origin.lon0, origin.lat0 + 1]] } }]);
      out.controls.extentsMatch = clean.length === 0;
      out.caught.extentsMatch = extentsErrors(mut, origin, map, manifest).some((m) => /^extentsMatch: \d+\/\d+ feature coordinates outside/.test(m));
    }
    {
      const clean = spawnParityErrors(map, sidecar, picked);
      const mut = JSON.parse(JSON.stringify(map));
      mut.spawn.position[0] += 1;
      out.controls.spawnParity = clean.length === 0;
      out.caught.spawnParity = spawnParityErrors(mut, sidecar, picked).some((m) => /^spawnParity: map\.spawn\.position/.test(m));
    }
    {
      const clean = spotRoadErrors(map, graph);
      const mut = JSON.parse(JSON.stringify(map));
      mut.roads[mut.spawn.road].width += 2;
      out.controls.spotRoadParity = clean.length === 0;
      out.caught.spotRoadParity = spotRoadErrors(mut, graph).some((m) => /^spotRoadParity: spawn road width/.test(m));
    }
    {
      const clean = spotBuildingErrors(map, features, origin, sidecar);
      const mut = JSON.parse(JSON.stringify(map));
      mut.fillers[0] -= 100;
      out.controls.spotBuildingParity = clean.length === 0;
      out.caught.spotBuildingParity = spotBuildingErrors(mut, features, origin, sidecar).some((m) => /^spotBuildingParity: first filler row/.test(m));
    }
    {
      const clean = stillErrors(stillEntries);
      const mut = stillEntries.map((e) => ({ ...e, buf: e.buf ? Buffer.from(e.buf) : null }));
      if (mut[1].buf) mut[1].buf[mut[1].buf.length - 1] ^= 0x01;
      out.controls.stillIdentical = clean.length === 0;
      out.caught.stillIdentical = stillErrors(mut).some((m) => /^stillIdentical: .*sha256/.test(m));
    }
    out.ok = Object.values(out.caught).every(Boolean) && Object.values(out.controls).every(Boolean);
    out.verdict = out.ok ? 'PASS' : 'FAIL';
    console.log(JSON.stringify(out));
    process.exitCode = out.ok ? 0 : 1;
    return;
  }

  const failures = [];
  const markers = {};
  let servedActive = null;
  let servedBody = null;
  let startup = null;
  try {
    startup = await serve(BUILD_DIR, await freePort(), '127.0.0.1');
    if (!startup || startup.ok !== true) throw new Error(`serve failed: ${JSON.stringify(startup)}`);
    const a = await get(startup.port, '/__extract/active.json');
    const f = await get(startup.port, `/__extract/${active.pin}/features.geojson`);
    if (a.status === 200) servedActive = JSON.parse(a.body.toString('utf8'));
    if (f.status === 200) servedBody = f.body;
  } finally {
    if (startup && startup.server) await new Promise((r) => startup.server.close(r));
  }
  const servedFeatures = servedBody ? (() => { const j = JSON.parse(servedBody.toString('utf8')); return Array.isArray(j) ? j : j.features; })() : [];

  const groups = {
    extractServedIdentical: servedIdenticalErrors(servedActive, active, servedBody, diskBody),
    countsMatch: countsErrors(features, manifest.counts, servedFeatures),
    extentsMatch: extentsErrors(features, origin, map, manifest),
    spawnParity: spawnParityErrors(map, sidecar, picked),
    spotRoadParity: spotRoadErrors(map, graph),
    spotBuildingParity: spotBuildingErrors(map, features, origin, sidecar),
    stillIdentical: stillErrors(stillEntries),
  };
  for (const [name, errs] of Object.entries(groups)) {
    markers[name] = errs.length === 0;
    failures.push(...errs);
  }
  const ok = failures.length === 0;
  const observed = {
    pin: active.pin,
    counts: kindCounts(features),
    spawn: map.spawn.position,
    stillSource: sidecar.still ? sidecar.still.source : null,
  };
  console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', markers, observed, failures }));
  process.exitCode = ok ? 0 : 1;
})().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
