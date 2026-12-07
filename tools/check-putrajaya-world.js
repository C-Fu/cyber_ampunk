// Offline phase check for the Putrajaya generator world (Phase 16, plan 16-05).
// Runs without Chrome and proves, from committed files only:
//   ampangHashes    - committed Ampang map.json/landuse.png/minimap.png SHA-256
//                     equal the hard-coded constants below (never read back from
//                     the files under test, so drift can never self-agree)
//   ampangRerender  - generate-minimap render() with omitted opts re-renders the
//                     committed Ampang map to byte-identical PNG hashes
//   schemaBounds    - the generated map.json parses through the unchanged
//                     tools/schemas/map-schema.js, is named putrajaya_test, has
//                     world bounds ±1200×±1000, square centred texture bounds
//                     (span 2400 both axes) and image [600,500]
//   determinism     - a fresh `generate-world --from-pin` re-run reproduces the
//                     committed map.json/landuse.png/minimap.png byte-for-byte
//                     and the same sidecar outputsSha256/counts/graph/spawn
//                     (path-, splice- and still-source fields excluded, documented)
//   spawn           - buildGraph/pickSpawn recomputed on the active pin equal the
//                     emitted spawn: osm_id 23844459 (hard lock), position within
//                     5 m of [-337.84,169.23], yaw within 0.02 of -0.3289,
//                     point-to-segment distance to roads[spawn.road] < 0.5 m
//                     (bundle OX semantics, never vertex distance), heading
//                     dot(spawn dir, containing segment dir) > 0.999 and the
//                     spawn road lies in the largest graph component
//   counts          - sidecar counts equal the census constants (tunnel 6/0,
//                     bridges 28/17, layerNeg 11, clippedRoadFeatures 138 equal
//                     to the pin manifest census, sameLayerCrossingsSplit 0,
//                     gradeSeparatedCrossingsNotSplit 29) and the graph sits in
//                     the research envelope (nodes 1400-1550, edges 1750-1950,
//                     largest component >= 1200, degree0 0)
//   paintSolidity   - boe decode (solid iff R>=131 || G>=127.5) on the committed
//                     landuse.png: every bridge-edge centreline sampled at <=2 m
//                     steps is >=99% solid, every degree>=3 junction node centre
//                     texel is solid, and pin water polygon interiors are non-solid
//   shellStatic     - mods/ampang/overlay/index.html carries exactly 3
//                     article.intro-card data-world in order [metro, ampang,
//                     putrajaya_test] with 3 matching buttons, the exact
//                     PUTRAJAYA_TEST copy/ZWSP strings, a WORLDS/WORLDS_TEXT
//                     literal set-equal to toolkit/lib/worlds.js and the
//                     /title/putrajaya_test-still.webp still (file present)
//   spliceRoundTrip - a tmp copy of the overlay entry round-trips through both
//                     guarded splices: revert empty-colliders -> 34237762...,
//                     revert worlds -> 7fd63c2c... (the pre-patch constant),
//                     apply worlds -> 34237762..., apply empty-colliders ->
//                     6f54f7d8... (the current entry state recorded here);
//                     every write parses (node --check inside the tools) and the
//                     real entry reports patched:true spliceCount:1 for both
//   allowlistScan   - the seven touchpoint files carry no ['metro','ampang']
//                     array literal (serve-contract only above its wrong-server
//                     fixture marker) and serve.js still contains /__viewer/
//   gen01Literals   - toolkit/lib/generate-world.js carries no 2.934/101.681/
//                     23844459 and every putrajaya_test line outside the USAGE
//                     docs block matches active.json or the still filename
// Usage: node tools/check-putrajaya-world.js [--self-check]
//   --self-check runs the same section predicates against four in-memory
//   mutations (non-square texture bounds, map name metro on the putrajaya tree,
//   spawn position +50 m, duplicated third shell card) and exits 0 only if each
//   is caught by its section while the unmutated control passes.
// Exit codes: 0 pass, 1 a check failed, 2 harness error.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const cp = require('node:child_process');

const REPO = path.join(__dirname, '..');
const AMPANG_DIR = path.join(REPO, 'mods', 'ampang', 'overlay', 'maps', 'ampang');
const PUTRAJAYA_DIR = path.join(REPO, 'mods', 'putrajaya_test', 'overlay', 'maps', 'putrajaya_test');
const SIDECAR = path.join(REPO, 'mods', 'putrajaya_test', 'overlay', 'generation-record.json');
const OVERLAY_DIR = path.join(REPO, 'mods', 'ampang', 'overlay');
const SHELL = path.join(OVERLAY_DIR, 'index.html');
const ACTIVE_JSON_REL = 'mods/putrajaya_test/extract/active.json';
const WORLDS_JS = path.join(REPO, 'toolkit', 'lib', 'worlds.js');
const GENERATE_WORLD_JS = path.join(REPO, 'toolkit', 'lib', 'generate-world.js');

const SELF_CHECK = process.argv.includes('--self-check');

// Committed Ampang hashes (GEN-08 byte-stability contract). Hard-coded
// expectations: if parameterisation moves a byte, this check FAILs naming
// expected/actual -- never re-record these to go green (no --snapshot, ever).
const EXPECTED = {
  mapJson: '81a9bb55b33839050e53dff3681e78d8b8aef35c452d2c05be234ec8e16d2142',
  landuse: '12dd40fff1017f816703511c5db5ca930418a6b0f9b3d89880348e52503b0235',
  minimap: '819a423159ab0bca78d487f043b20ae79063c66703d622adb43e737b96bdc0be',
};

// Putrajaya emitted hashes (re-verified on disk). map.json is the
// filler-bearing emit (Phase 17, 1028 stride-7 fillers); landuse.png and
// minimap.png are the invariance assertion -- they must stay byte-identical
// under filler addition, so these two constants are never re-locked.
const EXPECTED_OUTPUTS = {
  'map.json': 'a709e7e1bd15a62c304c528992f55aed8f624961290615de1ece92fd7256f5d1',
  'landuse.png': 'd2cf2f9f1352d938477fbf0d8542e2cddee993b0506e9ffd737b278ac8f4a693',
  'minimap.png': '62e54a2731d89765bd1fa3104e44b699e5753113bc664073eac0cee3371750ca',
};

// Spawn lock (GEN-04): osm_id is exact; position/yaw carry research tolerances.
const EXPECTED_SPAWN = {
  osm_id: 23844459,
  position: [-337.84, 169.23],
  yaw: -0.3289,
  positionTolM: 5,
  yawTolRad: 0.02,
};

// Census counts (A2 kept-at-grade lock, CONTEXT clip count). Hard-coded from
// the pin manifest census / research -- never read back from the tree under test.
const EXPECTED_COUNTS = {
  tunnelFeaturesDropped: 6,
  tunnelDrivablePartsDropped: 0,
  bridgeFeatures: 28,
  bridgeEdges: 17,
  layerNegKeptFeatures: 11,
  clippedRoadFeatures: 138,
  sameLayerCrossingsSplit: 0,
  gradeSeparatedCrossingsNotSplit: 29,
};
const ENVELOPE = { nodesMin: 1400, nodesMax: 1550, edgesMin: 1750, edgesMax: 1950, largestMin: 1200 };

// Splice composition constants (16-01 + 16-04). Hard-coded expectations of the
// guarded splices: pre-worlds entry, worlds-spliced entry, current entry (both).
const SPLICE = {
  preWorlds: '7fd63c2c6197d266ef933eed9ee019473568b3cded4e280fe20a846865977ad7',
  worlds: '34237762a12b9ef0f1969cc1cf39c7a30e405fc06946e9b180c85b6f1e0c47e4',
  current: '6f54f7d8a5f6ed1868e15c612578e775fc47d91d325c414421187763ec47516c',
};

// The seven allowlist touchpoints (16-01): worlds.js is the single source; the
// other six must not carry their own two-world array literal.
const ALLOWLIST_FILES = [
  'toolkit/lib/worlds.js',
  'toolkit/lib/serve.js',
  'toolkit/lib/serve-contract.js',
  'toolkit/lib/deploy.js',
  'toolkit/lib/verify.js',
  'toolkit/index.js',
  'tools/check-title-layout.js',
];

const failures = [];
const checks = {};
function expect(cond, check, message) { if (!cond) failures.push({ check, message }); }
function expectErr(list, check) { for (const m of list) failures.push({ check, message: m }); }
function mark(name, before) { checks[name] = failures.length === before; }
function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}
function sha256Text(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}
function expectHash(actual, expected, check, label) {
  expect(actual === expected, check, `${label} SHA-256 ${actual} != expected ${expected}`);
}
function runNode(args, check, cwd) {
  const r = cp.spawnSync(process.execPath, args, { cwd: cwd || REPO, encoding: 'utf8' });
  if (r.status !== 0) {
    expect(false, check, `node ${args.join(' ')} exited ${r.status}: ${(r.stderr || r.stdout || '').trim().slice(0, 400)}`);
    return null;
  }
  const out = String(r.stdout || '').trim();
  try { return out ? JSON.parse(out) : {}; } catch { expect(false, check, `node ${args.join(' ')} printed non-JSON: ${out.slice(0, 200)}`); return null; }
}

// ---------------------------------------------------------------- pin source --
function loadPin() {
  const activePath = path.join(REPO, ACTIVE_JSON_REL);
  const active = JSON.parse(fs.readFileSync(activePath, 'utf8'));
  if (!active || typeof active.pin !== 'string' || !active.pin) throw new Error('active pin pointer has no pin name');
  const pinDirAbs = path.join(path.dirname(activePath), active.pin);
  const manifest = JSON.parse(fs.readFileSync(path.join(pinDirAbs, 'manifest.json'), 'utf8'));
  const fc = JSON.parse(fs.readFileSync(path.join(pinDirAbs, 'features.geojson'), 'utf8'));
  const features = fc && typeof fc === 'object' && Array.isArray(fc.features) ? fc.features : fc;
  if (!Array.isArray(features)) throw new Error('pin features.geojson is not a feature array');
  const lat0 = Number(manifest.origin && manifest.origin.lat0);
  const lon0 = Number(manifest.origin && manifest.origin.lon0);
  if (!Number.isFinite(lat0) || !Number.isFinite(lon0)) throw new Error('pin manifest origin missing');
  return { active, pinDirAbs, manifest, features, origin: { lat0, lon0 } };
}

// Water rings exactly as generate-world.js derives them (waterPolysFromFeatures
// is not exported; the recipe is reproduced here and the spawn assertion below
// also proves the result is identical without them, so this copy cannot hide a
// water-dependent spawn).
function waterRings(features, origin) {
  const { toGame } = require('../toolkit/lib/geo/project.js');
  const r2 = (v) => { const r = Math.round(v * 100) / 100; return r === 0 ? 0 : r; };
  const polys = [];
  for (const feature of features) {
    if (!feature || typeof feature !== 'object') continue;
    const props = feature.properties && typeof feature.properties === 'object' ? feature.properties : {};
    if (props.kind !== 'water') continue;
    const geom = feature.geometry;
    if (!geom || typeof geom !== 'object' || !Array.isArray(geom.coordinates)) continue;
    let rings = [];
    if (geom.type === 'Polygon') rings = [geom.coordinates[0]];
    else if (geom.type === 'MultiPolygon') { for (const poly of geom.coordinates) if (Array.isArray(poly)) rings.push(poly[0]); }
    for (const ring of rings) {
      if (!Array.isArray(ring)) continue;
      const pts = [];
      for (const c of ring) {
        if (!Array.isArray(c) || c.length < 2 || !Number.isFinite(Number(c[0])) || !Number.isFinite(Number(c[1]))) continue;
        const g = toGame(Number(c[0]), Number(c[1]), origin);
        pts.push([r2(g[0]), r2(g[1])]);
      }
      if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
      if (pts.length >= 3) polys.push(pts);
    }
  }
  return polys;
}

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

// ------------------------------------------------------------------ PNG read --
// PNG -> {w, h, rgb}: 8-bit RGB/RGBA, non-interlaced (encodePNG output after the
// sharp blur), the same decoder pattern as check-minimap-landmarks.js.
function readPng(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32BE(0) !== 0x89504e47) throw new Error(`${file}: not a PNG`);
  let off = 8;
  let w = 0; let h = 0; let depth = 0; let color = 0; let interlace = 0;
  const idat = [];
  while (off < b.length) {
    const len = b.readUInt32BE(off);
    const type = b.toString('ascii', off + 4, off + 8);
    const data = b.slice(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      depth = data[8]; color = data[9]; interlace = data[12];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (depth !== 8 || interlace !== 0 || (color !== 2 && color !== 6)) {
    throw new Error(`${file}: unsupported PNG (depth ${depth}, colour ${color}, interlace ${interlace})`);
  }
  const bpp = color === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * bpp;
  const out = Buffer.alloc(w * h * 3);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const ft = raw[y * (stride + 1)];
    const line = Buffer.from(raw.slice(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? line[i - bpp] : 0;
      const up = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      let v = line[i];
      if (ft === 1) v += a;
      else if (ft === 2) v += up;
      else if (ft === 3) v += (a + up) >> 1;
      else if (ft === 4) {
        const p = a + up - c;
        const pa = Math.abs(p - a); const pb = Math.abs(p - up); const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c;
      }
      line[i] = v & 0xff;
    }
    for (let x = 0; x < w; x++) {
      out[(y * w + x) * 3] = line[x * bpp];
      out[(y * w + x) * 3 + 1] = line[x * bpp + 1];
      out[(y * w + x) * 3 + 2] = line[x * bpp + 2];
    }
    prev = line;
  }
  return { w, h, rgb: out };
}
const px = (img, x, y) => (x < 0 || y < 0 || x >= img.w || y >= img.h ? null : [img.rgb[(y * img.w + x) * 3], img.rgb[(y * img.w + x) * 3 + 1], img.rgb[(y * img.w + x) * 3 + 2]]);
// boe decode: a heightfield cell is solid iff R >= 131 OR G >= 127.5.
const solid = (p) => !!p && (p[0] >= 131 || p[1] >= 127.5);

// ------------------------------------------------------- section predicates --
// Pure predicates over data (never over the tree under test), so --self-check
// can feed them mutations and require the same section to fail.

function schemaBoundsErrors(map, mapSchema) {
  const errs = [];
  try { mapSchema.parse(map); } catch (e) { errs.push(`mapSchema.parse: ${String(e && e.message ? e.message : e).slice(0, 400)}`); }
  if (map.name !== 'putrajaya_test') errs.push(`map.name ${JSON.stringify(map.name)} != "putrajaya_test" (wrong content under the right directory)`);
  const b = map.bounds || {};
  if (!(b.minX === -1200 && b.maxX === 1200 && b.minZ === -1000 && b.maxZ === 1000)) errs.push(`world bounds ${JSON.stringify(b)} != {minX:-1200,maxX:1200,minZ:-1000,maxZ:1000}`);
  const t = map.texture && map.texture.bounds ? map.texture.bounds : {};
  const spanX = t.maxX - t.minX, spanZ = t.maxZ - t.minZ;
  if (spanX !== 2400 || spanZ !== 2400) errs.push(`texture.bounds span ${spanX}x${spanZ} != square 2400x2400 (the named shear trap)`);
  if (t.minX + t.maxX !== 0 || t.minZ + t.maxZ !== 0) errs.push(`texture.bounds ${JSON.stringify(t)} not centred on 0`);
  if (!(Array.isArray(map.image) && map.image[0] === 600 && map.image[1] === 500)) errs.push(`image ${JSON.stringify(map.image)} != [600,500]`);
  return errs;
}

function spawnErrors(map, graph, ctx) {
  const errs = [];
  const sp = map.spawn || {};
  const sideSpawn = ctx.sideSpawn || {};
  const picked = ctx.picked;
  if (!picked) return ['pickSpawn returned no candidate on the active pin'];
  // map.spawn carries {position, yaw, road}; osm_id lives in the sidecar spawn.
  if (picked.osm_id !== sideSpawn.osm_id) errs.push(`recomputed spawn.osm_id ${picked.osm_id} != emitted ${sideSpawn.osm_id}`);
  for (const k of ['road', 'yaw', 'position']) if (JSON.stringify(picked[k]) !== JSON.stringify(sp[k])) errs.push(`recomputed spawn.${k} ${JSON.stringify(picked[k])} != emitted ${JSON.stringify(sp[k])}`);
  for (const k of ['position', 'yaw', 'road']) if (JSON.stringify(sideSpawn[k]) !== JSON.stringify(sp[k])) errs.push(`sidecar spawn.${k} ${JSON.stringify(sideSpawn[k])} != map.spawn ${JSON.stringify(sp[k])}`);
  if (sideSpawn.osm_id !== EXPECTED_SPAWN.osm_id) errs.push(`spawn.osm_id ${sideSpawn.osm_id} != hard lock ${EXPECTED_SPAWN.osm_id}`);
  const dp = Math.hypot(sp.position[0] - EXPECTED_SPAWN.position[0], sp.position[1] - EXPECTED_SPAWN.position[1]);
  if (!(dp <= EXPECTED_SPAWN.positionTolM)) errs.push(`spawn.position ${JSON.stringify(sp.position)} is ${dp.toFixed(2)} m from ${JSON.stringify(EXPECTED_SPAWN.position)} (tolerance ${EXPECTED_SPAWN.positionTolM} m)`);
  const dy = Math.abs(sp.yaw - EXPECTED_SPAWN.yaw);
  if (!(dy <= EXPECTED_SPAWN.yawTolRad)) errs.push(`spawn.yaw ${sp.yaw} is ${dy.toFixed(4)} rad from ${EXPECTED_SPAWN.yaw} (tolerance ${EXPECTED_SPAWN.yawTolRad})`);
  const road = map.roads[sp.road];
  if (!road) { errs.push(`spawn.road ${sp.road} has no roads[] entry`); return errs; }
  // Point-to-segment distance (bundle OX semantics) -- never vertex distance.
  let best = { d: Infinity, segDir: null };
  for (let i = 0; i + 1 < road.points.length; i++) {
    const [x0, z0] = road.points[i];
    const [x1, z1] = road.points[i + 1];
    const r = distToSegment(sp.position[0], sp.position[1], x0, z0, x1, z1);
    if (r.d < best.d) best = { d: r.d, segDir: [x1 - x0, z1 - z0] };
  }
  if (!(best.d < 0.5)) errs.push(`spawn is ${best.d.toFixed(3)} m from the nearest segment of roads[${sp.road}] (expected < 0.5 m; vertex distance would be a false fail here)`);
  // Heading agreement: spawn dir from yaw vs containing segment dir.
  if (best.segDir) {
    const sl = Math.hypot(best.segDir[0], best.segDir[1]);
    const sd = [Math.sin(sp.yaw), Math.cos(sp.yaw)];
    const dot = sl === 0 ? 0 : (sd[0] * best.segDir[0] + sd[1] * best.segDir[1]) / sl;
    if (!(dot > 0.999)) errs.push(`heading dot(spawn dir, containing segment dir) = ${dot.toFixed(6)} <= 0.999`);
  }
  if (!(ctx.largest.has(road.a) && ctx.largest.has(road.b))) errs.push(`spawn road ${sp.road} (nodes ${road.a},${road.b}) is not in the largest graph component`);
  return errs;
}

function countsErrors(sidecar, manifest) {
  const errs = [];
  const c = sidecar.counts || {};
  for (const [k, v] of Object.entries(EXPECTED_COUNTS)) if (c[k] !== v) errs.push(`counts.${k} ${c[k]} != ${v}`);
  const census = manifest && manifest.counts && manifest.counts.clippedAtBboxEdge ? Number(manifest.counts.clippedAtBboxEdge.roads) : NaN;
  if (!Number.isFinite(census)) errs.push('pin manifest census counts.clippedAtBboxEdge.roads missing');
  else if (c.clippedRoadFeatures !== census) errs.push(`counts.clippedRoadFeatures ${c.clippedRoadFeatures} != pin census ${census} (the generator copies the census verbatim, never re-clips)`);
  const g = sidecar.graph || {};
  if (!(g.nodes >= ENVELOPE.nodesMin && g.nodes <= ENVELOPE.nodesMax)) errs.push(`graph.nodes ${g.nodes} outside ${ENVELOPE.nodesMin}-${ENVELOPE.nodesMax}`);
  if (!(g.edges >= ENVELOPE.edgesMin && g.edges <= ENVELOPE.edgesMax)) errs.push(`graph.edges ${g.edges} outside ${ENVELOPE.edgesMin}-${ENVELOPE.edgesMax}`);
  if (!(g.largestComponentNodes >= ENVELOPE.largestMin)) errs.push(`graph.largestComponentNodes ${g.largestComponentNodes} < ${ENVELOPE.largestMin}`);
  if (g.degree0Nodes !== 0) errs.push(`graph.degree0Nodes ${g.degree0Nodes} != 0`);
  return errs;
}

function paintSolidityErrors(map, land, graph) {
  const errs = [];
  const tb = map.texture.bounds;
  const toTex = (x, z) => [Math.round((x - tb.minX) / (tb.maxX - tb.minX) * (land.w - 1)), Math.round((z - tb.minZ) / (tb.maxZ - tb.minZ) * (land.h - 1))];
  // Bridge-edge centrelines: <=2 m steps, >=99% boe-solid per edge.
  let bridgeEdgeCount = 0;
  for (let i = 0; i < graph.edges.length; i++) {
    const e = graph.edges[i];
    if (e.brunnel !== 'bridge') continue;
    bridgeEdgeCount++;
    let samples = 0, hits = 0;
    for (let k = 0; k + 1 < e.points.length; k++) {
      const [x0, z0] = e.points[k];
      const [x1, z1] = e.points[k + 1];
      const len = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.max(1, Math.ceil(len / 2));
      for (let s = 0; s <= n; s++) {
        const t = s / n;
        const [tx, tz] = toTex(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t);
        samples++;
        if (solid(px(land, tx, tz))) hits++;
      }
    }
    const ratio = samples ? hits / samples : 0;
    if (!(ratio >= 0.99)) errs.push(`bridge edge roads[${i}] centreline solid ${(ratio * 100).toFixed(2)}% < 99% (${hits}/${samples} samples)`);
  }
  if (bridgeEdgeCount !== EXPECTED_COUNTS.bridgeEdges) errs.push(`bridge edges ${bridgeEdgeCount} != ${EXPECTED_COUNTS.bridgeEdges}`);
  // Junction nodes (degree >= 3): centre texel solid.
  const degree = new Array(map.nodes.length).fill(0);
  for (const r of map.roads) { degree[r.a]++; degree[r.b]++; }
  let junctions = 0;
  for (let i = 0; i < degree.length; i++) {
    if (degree[i] < 3) continue;
    junctions++;
    const [tx, tz] = toTex(map.nodes[i][0], map.nodes[i][1]);
    if (!solid(px(land, tx, tz))) errs.push(`junction node ${i} (degree ${degree[i]}) centre texel is not solid`);
  }
  if (junctions === 0) errs.push('no degree>=3 junction nodes found');
  // Pin water polygon interiors: a guaranteed interior point per ring must be non-solid.
  const pin = loadPin();
  const rings = waterRings(pin.features, pin.origin);
  if (!rings.length) errs.push('no water rings on the pin');
  const inside = (x, z, ring) => {
    let ins = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, zi] = ring[i]; const [xj, zj] = ring[j];
      if ((zi > z) !== (zj > z)) { const xAt = (xj - xi) * (z - zi) / (zj - zi) + xi; if (x < xAt) ins = !ins; }
    }
    return ins;
  };
  // Even-odd interior point: at a candidate z, the widest span between sorted
  // edge crossings is inside the ring; scan a few z fractions in the bbox.
  const interiorPoint = (ring) => {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of ring) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
    for (const fz of [0.5, 0.25, 0.75, 0.1, 0.9, 0.35, 0.65]) {
      const z = minZ + (maxZ - minZ) * fz;
      const xs = [];
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, zi] = ring[i]; const [xj, zj] = ring[j];
        if ((zi > z) !== (zj > z)) xs.push((xj - xi) * (z - zi) / (zj - zi) + xi);
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const x = (xs[k] + xs[k + 1]) / 2;
        if (xs[k + 1] - xs[k] > 0.5 && inside(x, z, ring)) return [x, z];
      }
    }
    return null;
  };
  for (let i = 0; i < rings.length; i++) {
    const point = interiorPoint(rings[i]);
    if (!point) { errs.push(`water ring ${i}: no interior point found`); continue; }
    const [tx, tz] = toTex(point[0], point[1]);
    const p = px(land, tx, tz);
    if (solid(p)) errs.push(`water ring ${i} interior ${JSON.stringify(point)} -> texel ${tx},${tz} ${JSON.stringify(p)} is solid (water must carve non-solid)`);
  }
  return errs;
}

function shellErrors(html, overlayDir, worlds) {
  const errs = [];
  const cards = [...html.matchAll(/<article class="intro-card" data-world="([^"]+)"/g)].map((m) => m[1]);
  if (JSON.stringify(cards) !== JSON.stringify(['metro', 'ampang', 'putrajaya_test'])) errs.push(`intro-card data-world ${JSON.stringify(cards)} != ["metro","ampang","putrajaya_test"] (exactly 3, in order)`);
  const buttons = [...html.matchAll(/<button type="button" class="intro-button[^"]*" data-world="([^"]+)"/g)].map((m) => m[1]);
  if (JSON.stringify(buttons) !== JSON.stringify(['metro', 'ampang', 'putrajaya_test'])) errs.push(`intro-button data-world ${JSON.stringify(buttons)} != ["metro","ampang","putrajaya_test"]`);
  const strings = [
    'ENTER PUTRAJAYA_TEST',
    'Putrajaya — lake city under the same rain&#8203;',
    'PUTRA MOSQUE · LAKE · NEON',
    'Three cities under the same rain. Pick your world.',
  ];
  for (const s of strings) if (!html.includes(s)) errs.push(`shell is missing the exact string ${JSON.stringify(s)}`);
  const parseKeys = (re) => { const m = re.exec(html); return m ? [...m[1].matchAll(/([A-Za-z_][\w]*)\s*:/g)].map((x) => x[1]) : null; };
  const lit = parseKeys(/var WORLDS = \{([^}]*)\};/);
  const litText = parseKeys(/var WORLDS_TEXT = \{([^}]*)\};/);
  if (!lit || JSON.stringify([...lit].sort()) !== JSON.stringify([...worlds].sort())) errs.push(`shell WORLDS literal ${JSON.stringify(lit)} != worlds.js ${JSON.stringify(worlds)}`);
  if (!litText || JSON.stringify([...litText].sort()) !== JSON.stringify([...worlds].sort())) errs.push(`shell WORLDS_TEXT literal ${JSON.stringify(litText)} != worlds.js ${JSON.stringify(worlds)}`);
  if (!html.includes('src="/title/putrajaya_test-still.webp"')) errs.push('third card still img src /title/putrajaya_test-still.webp missing');
  if (!fs.existsSync(path.join(overlayDir, 'title', 'putrajaya_test-still.webp'))) errs.push('title/putrajaya_test-still.webp missing in the overlay source');
  return errs;
}

function allowlistErrors() {
  const errs = [];
  const literal = /\[['"]metro['"]\s*,\s*['"]ampang['"]\]/;
  for (const rel of ALLOWLIST_FILES) {
    let text = fs.readFileSync(path.join(REPO, rel), 'utf8');
    if (rel.endsWith('serve-contract.js')) {
      const marker = text.indexOf('// ---- wrong-server fixtures');
      if (marker < 0) errs.push(`${rel}: wrong-server fixture marker missing (cannot scope the scan)`);
      else text = text.slice(0, marker);
    }
    if (literal.test(text)) errs.push(`${rel}: ['metro','ampang'] array literal present (worlds.js is the single source)`);
  }
  const serve = fs.readFileSync(path.join(REPO, 'toolkit/lib/serve.js'), 'utf8');
  if (!serve.includes('/__viewer/')) errs.push('toolkit/lib/serve.js lost the /__viewer/ mount');
  return errs;
}

function stripUsageBlock(src) {
  const start = src.indexOf('const USAGE');
  if (start < 0) return src;
  const end = src.indexOf('`;', start);
  if (end < 0) return src;
  return src.slice(0, start) + src.slice(end + 2);
}

function gen01LiteralErrors(src) {
  const errs = [];
  const core = stripUsageBlock(src);
  for (const lit of ['2.934', '101.681', '23844459']) if (core.includes(lit)) errs.push(`generate-world.js core contains the Putrajaya literal ${lit}`);
  const lines = core.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].includes('putrajaya_test')) continue;
    if (!/active\.json|putrajaya_test-still\.webp/.test(lines[i])) errs.push(`generate-world.js:${i + 1} mentions putrajaya_test outside the allowed pin/still paths: ${lines[i].trim().slice(0, 120)}`);
  }
  return errs;
}

// ------------------------------------------------------------------- main ----
async function main() {
  const mapSchema = require('./schemas/map-schema.js').mapSchema;
  const { buildGraph, pickSpawn } = require('../toolkit/lib/generate-world.js');
  const { WORLDS } = require('../toolkit/lib/worlds.js');
  const mapPath = path.join(PUTRAJAYA_DIR, 'map.json');
  const map = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
  const sidecar = JSON.parse(fs.readFileSync(SIDECAR, 'utf8'));
  const land = readPng(path.join(PUTRAJAYA_DIR, 'landuse.png'));
  const html = fs.readFileSync(SHELL, 'utf8');
  const pin = loadPin();
  const graph = buildGraph(pin.features, pin.origin);
  const rings = waterRings(pin.features, pin.origin);
  const picked = pickSpawn(graph, {
    bounds: map.bounds,
    waterPolys: rings,
    centre: [map.downtown[0], map.downtown[1]],
  });
  const pickedNoWater = pickSpawn(graph, { bounds: map.bounds, waterPolys: [], centre: [map.downtown[0], map.downtown[1]] });
  const spawnCtx = { picked, largest: largestComponentSet(map.nodes, map.roads), sideSpawn: sidecar.spawn };

  if (SELF_CHECK) {
    // Four in-memory mutations, each MUST fail its section; the control MUST pass.
    const out = { mode: 'self-check', caught: {}, controls: {} };
    {
      const clean = schemaBoundsErrors(map, mapSchema);
      const mut = JSON.parse(JSON.stringify(map));
      mut.texture.bounds.maxX += 100;
      out.controls.nonSquareBounds = clean.length === 0;
      out.caught.nonSquareBounds = schemaBoundsErrors(mut, mapSchema).length > 0;
    }
    {
      const clean = schemaBoundsErrors(map, mapSchema);
      const mut = JSON.parse(JSON.stringify(map));
      mut.name = 'metro';
      out.controls.wrongNameTree = clean.length === 0;
      out.caught.wrongNameTree = schemaBoundsErrors(mut, mapSchema).length > 0;
    }
    {
      const clean = spawnErrors(map, graph, spawnCtx);
      const mut = JSON.parse(JSON.stringify(map));
      mut.spawn.position[0] += 50;
      out.controls.spawnOffRoad = clean.length === 0;
      out.caught.spawnOffRoad = spawnErrors(mut, graph, spawnCtx).length > 0;
    }
    {
      const third = html.match(/<article class="intro-card" data-world="putrajaya_test"[\s\S]*?<\/article>/);
      const clean = shellErrors(html, OVERLAY_DIR, WORLDS);
      const mut = third ? html.replace(third[0], third[0] + third[0]) : html;
      out.controls.duplicateThirdCard = clean.length === 0;
      out.caught.duplicateThirdCard = shellErrors(mut, OVERLAY_DIR, WORLDS).length > 0;
    }
    out.ok = Object.values(out.caught).every(Boolean) && Object.values(out.controls).every(Boolean);
    out.verdict = out.ok ? 'PASS' : 'FAIL';
    out.caughtCount = Object.values(out.caught).filter(Boolean).length;
    out.total = Object.keys(out.caught).length;
    if (!out.ok) {
      // Keep the standard failure shape so a consumer sees which fixture is silent.
      const silent = Object.entries(out.caught).filter(([, v]) => !v).map(([k]) => k);
      const broken = Object.entries(out.controls).filter(([, v]) => !v).map(([k]) => k);
      if (silent.length) out.failures = [{ check: 'selfCheck', message: `mutations NOT caught (silent gate): ${silent.join(', ')}` }];
      if (broken.length) (out.failures || (out.failures = [])).push({ check: 'selfCheck', message: `unmutated control FAILED (section vacuous or broken): ${broken.join(', ')}` });
    }
    console.log(JSON.stringify(out));
    return out.ok ? 0 : 1;
  }

  // Section: ampangHashes -- committed files, unchanged bytes.
  {
    const before = failures.length;
    expectHash(sha256File(path.join(AMPANG_DIR, 'map.json')), EXPECTED.mapJson, 'ampangHashes', 'map.json');
    expectHash(sha256File(path.join(AMPANG_DIR, 'landuse.png')), EXPECTED.landuse, 'ampangHashes', 'landuse.png');
    expectHash(sha256File(path.join(AMPANG_DIR, 'minimap.png')), EXPECTED.minimap, 'ampangHashes', 'minimap.png');
    mark('ampangHashes', before);
  }

  // Section: ampangRerender -- default-opts render() reproduces the PNGs.
  {
    const before = failures.length;
    const { render } = require('./generate-minimap.js');
    const ampangMap = JSON.parse(fs.readFileSync(path.join(AMPANG_DIR, 'map.json'), 'utf8'));
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'putrajaya-ampang-rerender-'));
    try {
      await render(ampangMap, tmpDir); // omitted opts: legacy defaults must be byte-identical
      expectHash(sha256File(path.join(tmpDir, 'landuse.png')), EXPECTED.landuse, 'ampangRerender', 're-rendered landuse.png');
      expectHash(sha256File(path.join(tmpDir, 'minimap.png')), EXPECTED.minimap, 'ampangRerender', 're-rendered minimap.png');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
    mark('ampangRerender', before);
  }

  // Section: schemaBounds.
  {
    const before = failures.length;
    expectErr(schemaBoundsErrors(map, mapSchema), 'schemaBounds');
    mark('schemaBounds', before);
  }

  // Section: determinism -- regenerate into a gitignored tmp tree and compare.
  {
    const before = failures.length;
    const tmpRoot = fs.mkdtempSync(path.join(REPO, 'builds', '16-05-determinism-'));
    try {
      const outDir = path.join(tmpRoot, 'maps', 'putrajaya_test');
      const verdict = runNode(['toolkit/index.js', 'generate-world', '--from-pin', '--out', outDir], 'determinism');
      if (verdict) {
        expect(verdict.ok === true, 'determinism', `generate-world re-run ok:false: ${JSON.stringify(verdict)}`);
        for (const f of Object.keys(EXPECTED_OUTPUTS)) {
          const got = sha256File(path.join(outDir, f));
          expectHash(got, EXPECTED_OUTPUTS[f], 'determinism', `re-run ${f}`);
        }
        const rerunSidecar = JSON.parse(fs.readFileSync(path.join(tmpRoot, 'generation-record.json'), 'utf8'));
        for (const f of Object.keys(EXPECTED_OUTPUTS)) {
          expect(rerunSidecar.outputsSha256 && rerunSidecar.outputsSha256[f] === sidecar.outputsSha256[f], 'determinism', `sidecar outputsSha256.${f} drifted`);
        }
        for (const field of ['counts', 'graph', 'spawn']) {
          expect(JSON.stringify(rerunSidecar[field]) === JSON.stringify(sidecar[field]), 'determinism', `sidecar ${field} drifted: ${JSON.stringify(rerunSidecar[field])} != ${JSON.stringify(sidecar[field])}`);
        }
        // Excluded by design: params.out (the tmp path), splice.sha256 (the entry
        // state at generation time, checked by spliceRoundTrip) and still.source
        // (set by the still tool after emit).
      }
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
    mark('determinism', before);
  }

  // Section: spawn.
  {
    const before = failures.length;
    expectErr(spawnErrors(map, graph, spawnCtx), 'spawn');
    // The winner must not depend on the water carve: if it ever does, the check's
    // local water-ring copy would become load-bearing and must be re-examined.
    expect(JSON.stringify(pickedNoWater) === JSON.stringify(picked), 'spawn', `spawn winner changes when water rings are omitted (${JSON.stringify(pickedNoWater)} != ${JSON.stringify(picked)})`);
    mark('spawn', before);
  }

  // Section: counts.
  {
    const before = failures.length;
    expectErr(countsErrors(sidecar, pin.manifest), 'counts');
    mark('counts', before);
  }

  // Section: paintSolidity.
  {
    const before = failures.length;
    expectErr(paintSolidityErrors(map, land, graph), 'paintSolidity');
    mark('paintSolidity', before);
  }

  // Section: shellStatic.
  {
    const before = failures.length;
    expectErr(shellErrors(html, OVERLAY_DIR, WORLDS), 'shellStatic');
    mark('shellStatic', before);
  }

  // Section: spliceRoundTrip -- both guarded splices compose and revert exactly.
  {
    const before = failures.length;
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'putrajaya-splice-'));
    try {
      const entry = path.join(tmpDir, 'entry.js');
      fs.copyFileSync(path.join(OVERLAY_DIR, 'assets', 'index-BF0aHqAk.js'), entry);
      const check = runNode(['tools/patch-worlds.js', '--bundle', entry, '--check'], 'spliceRoundTrip');
      if (check) {
        expect(check.ok === true && check.patched === true && check.spliceCount === 1, 'spliceRoundTrip', `real-entry --check ${JSON.stringify(check)}`);
      }
      const rEmpty = runNode(['tools/patch-empty-colliders.js', '--bundle', entry, '--revert'], 'spliceRoundTrip');
      if (rEmpty) {
        expect(rEmpty.ok === true && rEmpty.parses === true, 'spliceRoundTrip', `empty-collider revert ${JSON.stringify(rEmpty)}`);
        expectHash(rEmpty.sha256After, SPLICE.worlds, 'spliceRoundTrip', 'after reverting the empty-collider splice');
      }
      const rWorlds = runNode(['tools/patch-worlds.js', '--bundle', entry, '--revert'], 'spliceRoundTrip');
      if (rWorlds) {
        expect(rWorlds.ok === true && rWorlds.parses === true, 'spliceRoundTrip', `worlds revert ${JSON.stringify(rWorlds)}`);
        expectHash(rWorlds.sha256After, SPLICE.preWorlds, 'spliceRoundTrip', 'after reverting the worlds splice (pre-patch constant)');
      }
      const aWorlds = runNode(['tools/patch-worlds.js', '--bundle', entry], 'spliceRoundTrip');
      if (aWorlds) {
        expect(aWorlds.ok === true && aWorlds.parses === true && aWorlds.applied === true, 'spliceRoundTrip', `worlds apply ${JSON.stringify(aWorlds)}`);
        expectHash(aWorlds.sha256After, SPLICE.worlds, 'spliceRoundTrip', 'after re-applying the worlds splice');
      }
      const aEmpty = runNode(['tools/patch-empty-colliders.js', '--bundle', entry], 'spliceRoundTrip');
      if (aEmpty) {
        expect(aEmpty.ok === true && aEmpty.parses === true && aEmpty.applied === true, 'spliceRoundTrip', `empty-collider apply ${JSON.stringify(aEmpty)}`);
        expectHash(aEmpty.sha256After, SPLICE.current, 'spliceRoundTrip', 'after re-applying the empty-collider splice (current entry state)');
      }
      const realWorlds = runNode(['tools/patch-worlds.js', '--check'], 'spliceRoundTrip');
      if (realWorlds) expect(realWorlds.patched === true && realWorlds.spliceCount === 1, 'spliceRoundTrip', `real entry worlds --check ${JSON.stringify(realWorlds)}`);
      const realEmpty = runNode(['tools/patch-empty-colliders.js', '--check'], 'spliceRoundTrip');
      if (realEmpty) expect(realEmpty.patched === true, 'spliceRoundTrip', `real entry empty-collider --check ${JSON.stringify(realEmpty)}`);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
    mark('spliceRoundTrip', before);
  }

  // Section: allowlistScan.
  {
    const before = failures.length;
    expectErr(allowlistErrors(), 'allowlistScan');
    mark('allowlistScan', before);
  }

  // Section: gen01Literals.
  {
    const before = failures.length;
    expectErr(gen01LiteralErrors(fs.readFileSync(GENERATE_WORLD_JS, 'utf8')), 'gen01Literals');
    mark('gen01Literals', before);
  }

  const ok = failures.length === 0;
  console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', failures, checks }));
  return ok ? 0 : 1;
}

main().then((code) => { process.exitCode = code; }, (e) => { console.error('HARNESS ERROR:', e); process.exitCode = 2; });
