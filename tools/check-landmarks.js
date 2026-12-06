// Landmark resolution checker — the hard admission gate for authored landmarks.
// For every expected name it proves FOUR name spaces agree, and that the placed
// geometry is on the ground, inside the map, within budget, and not overlapping:
//   kit.json towers[].name  ·  kit.glb node + _MATID  ·  map.json landmarks.assets
//   ·  stride-6 placement inside map.bounds
// Placement footprints come from the kit.json HULL extents (the model-unit GNOMON
// boxes are KHR_mesh_quantization-dequantized at runtime, so raw accessor mins are
// not world metres). Ground contact reads the decoded accessor instead.
// The triangle budget is MEASURED: kit.glb is decoded once and each LOD node is counted by
// its index triplets (what the GPU draws — the captured kit.json's own meaning of `tris`).
// The `lods[].tris` declarations in kit.json and in the landmark table are only ever COMPARED
// to that measurement; a node that cannot be decoded fails the gate (unmeasured is not a pass).
// The bundle resolves landmarks by `map.landmarks.assets` → `kit.towers.find(name)`, and
// SILENTLY nulls the whole landmark set if any name misses — so every miss is a FAIL here.
// Usage: node tools/check-landmarks.js [--mod mods/ampang] [--build builds/ampang]
//          --expect a,b,c [--fail-only]
// Exit codes: 0 pass, 1 a check failed, 2 harness error.
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');

const LM = require('./landmarks/data.js');

function arg(name, def) {
  const i = process.argv.indexOf(name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

function readGlbJson(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32LE(0) !== 0x46546c67) throw new Error(`${file}: not a GLB (bad magic)`);
  const len = b.readUInt32LE(12);
  if (b.readUInt32LE(16) !== 0x4e4f534a) throw new Error(`${file}: first chunk is not JSON`);
  return JSON.parse(b.slice(20, 20 + len).toString('utf8'));
}

const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));

// World-space AABB of a node's mesh from its (quantized) POSITION accessor bounds.
function localBounds(glb, node) {
  if (!node || node.mesh === undefined) return null;
  const prims = (glb.meshes[node.mesh] || {}).primitives || [];
  let min = [Infinity, Infinity, Infinity];
  let max = [-Infinity, -Infinity, -Infinity];
  for (const p of prims) {
    const acc = (glb.accessors || [])[p.attributes.POSITION];
    if (!acc || !acc.min || !acc.max) continue;
    for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], acc.min[i]); max[i] = Math.max(max[i], acc.max[i]); }
  }
  return min[0] === Infinity ? null : { min, max };
}

function num(v, i, d) {
  if (Array.isArray(v)) return v[i] === undefined ? d : v[i];
  return v === undefined || v === null ? d : v;
}

function worldBox(local, node) {
  const t = [num(node.translation, 0, 0), num(node.translation, 1, 0), num(node.translation, 2, 0)];
  const s = [num(node.scale, 0, 1), num(node.scale, 1, 1), num(node.scale, 2, 1)];
  const out = { min: [0, 0, 0], max: [0, 0, 0] };
  for (let i = 0; i < 3; i++) {
    const a = local.min[i] * s[i] + t[i];
    const b = local.max[i] * s[i] + t[i];
    out.min[i] = Math.min(a, b);
    out.max[i] = Math.max(a, b);
  }
  return out;
}

// Rotate an x/z footprint AABB by yaw (conservative: rotated corners' bounds).
function rotatedR(halfW, halfD, yaw) {
  const c = Math.abs(Math.cos(yaw));
  const s = Math.abs(Math.sin(yaw));
  return Math.hypot(halfW * c + halfD * s, halfW * s + halfD * c);
}

function overlaps(a, b) {
  return a.min[0] < b.max[0] && a.max[0] > b.min[0] && a.min[2] < b.max[2] && a.max[2] > b.min[2];
}

function main() {
  const mod = arg('--mod', 'mods/ampang');
  const build = arg('--build', null);
  let expect = String(arg('--expect', '')).split(',').map((s) => s.trim()).filter(Boolean);
  if (process.argv.includes('--all')) expect = LM.allNames();
  if (!expect.length) { console.error('usage: node tools/check-landmarks.js --expect a,b,c | --all [--strict-ground] [--build <dir>]'); return 2; }
  // eslint-disable-next-line global-require
  return mainAsync();
}

// The strict gate (LANDMARK-06) lands every LOD within 1 cm of the ground plane; the default
// keeps the 1.5 m tolerance the twins' captured base pads need.
const GROUND_TOL = { strict: 0.01, default: 1.5 };

// The phase's landmark contract: a landmark's lod0 draws at most this many triangles and no
// LOD is heavier than the one before it. (This is the landmark target. The captured kit's lint
// ceiling — lod0 <= 27 680, docs/engine/asset-conventions.md — is lintglb's, not this gate's.)
const LOD0_MAX_TRIS = 8000;

// Decode kit.glb ONCE (KHR_mesh_quantization + EXT_meshopt_compression applied) and measure
// named mesh nodes from it: `node(name)` -> `{ tris, minY, maxY }`, or null when `name` is not
// a mesh node. Every number this gate asserts comes from here — from the file that ships —
// never from the `lods[].tris` declarations in kit.json or in the landmark table.
//   tris         the triangles the node DRAWS: its index triplets (POSITION corners when it is
//                unindexed). That is the captured kit.json's own meaning of `lods[].tris`: all
//                72 captured entries equal their node's index count / 3, and the engine's own
//                LOD selection counts a geometry the same way (`index.count / 3`). It is
//                deliberately NOT `POSITION.count / 3` — a vertex buffer may carry unreferenced
//                or duplicated corners, and only the index decides what the GPU is handed.
//   verts / referenced   size of the vertex buffer, and how many of its entries the index ever
//                cites. INFORMATIONAL: they expose a bloated buffer (`verts` >> `referenced`),
//                but the budget is on `tris`.
//   minY / maxY  decoded local Y. `getElement` already dequantizes int16 to [-1, 1]; the
//                node's own scale (the twins', the forma landmarks' unit height) makes metres.
async function readKit(glbPath) {
  const { NodeIO } = require('@gltf-transform/core');
  const { KHRMeshQuantization, EXTMeshoptCompression } = require('@gltf-transform/extensions');
  const { MeshoptDecoder } = require('meshoptimizer');
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions([KHRMeshQuantization, EXTMeshoptCompression])
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(glbPath);
  const cache = new Map();
  const node = (nodeName) => {
    if (cache.has(nodeName)) return cache.get(nodeName);
    const n = doc.getRoot().listNodes().find((x) => x.getName() === nodeName);
    let out = null;
    if (n && n.getMesh()) {
      let tris = 0;
      let verts = 0;
      let referenced = 0;
      let minY = Infinity;
      let maxY = -Infinity;
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const p of n.getMesh().listPrimitives()) {
        const a = p.getAttribute('POSITION');
        const idx = p.getIndices();
        verts += a.getCount();
        if (idx) {
          tris += Math.floor(idx.getCount() / 3);
          const seen = new Set();
          for (let i = 0; i < idx.getCount(); i++) seen.add(idx.getScalar(i));
          referenced += seen.size;
        } else {
          tris += Math.floor(a.getCount() / 3);
          referenced += a.getCount();
        }
        for (let i = 0; i < a.getCount(); i++) {
          const e = a.getElement(i, []);
          if (e[0] < minX) minX = e[0];
          if (e[0] > maxX) maxX = e[0];
          if (e[1] < minY) minY = e[1];
          if (e[1] > maxY) maxY = e[1];
          if (e[2] < minZ) minZ = e[2];
          if (e[2] > maxZ) maxZ = e[2];
        }
      }
      out = Number.isFinite(minY) && Number.isFinite(maxY) ? { tris, verts, referenced, minY, maxY, minX, maxX, minZ, maxZ } : null;
    }
    cache.set(nodeName, out);
    return out;
  };
  return { node };
}

// build.js's post-merge proof, as a pure step: the `lods[].tris` the merge PUBLISHED for `name`
// must equal what the build's own normalized nodes draw (`nodes` = the normalizer's report),
// and lod0 must be inside the budget. A mismatch means the kit on disk is not the geometry the
// build just produced; a missing entry, an extra LOD or an undecodable count all fail closed.
function kitTrisStep({ kitJson, name, nodes, budget = LOD0_MAX_TRIS }) {
  const entry = ((kitJson && kitJson.towers) || []).filter((t) => t.name === name);
  const shipped = entry.length === 1 && Array.isArray(entry[0].lods) ? entry[0].lods : [];
  const report = Array.isArray(nodes) ? nodes : [];
  const mismatch = shipped.filter((lod) => {
    const own = report.find((x) => x.name === lod.node);
    return !own || own.tris !== lod.tris;
  });
  const lod0 = shipped[0] ? shipped[0].tris : null;
  const over = lod0 != null && lod0 > budget;
  return {
    step: 'kit-tris',
    ok: shipped.length > 0 && shipped.length === report.length && !mismatch.length && !over,
    kit: shipped.map((x) => `${x.node}:${x.tris}`),
    built: report.map((x) => `${x.name}:${x.tris}`),
    budget,
    ...(over ? { over: `${lod0} > ${budget}` } : {}),
  };
}

async function mainAsync() {
  const mod = arg('--mod', 'mods/ampang');
  const build = arg('--build', null);
  let expect = String(arg('--expect', '')).split(',').map((s) => s.trim()).filter(Boolean);
  if (process.argv.includes('--all')) expect = LM.allNames();
  const failOnly = Boolean(arg('--fail-only', null)) || process.argv.includes('--fail-only');
  const groundTol = process.argv.includes('--strict-ground') ? GROUND_TOL.strict : GROUND_TOL.default;
  if (!expect.length) { console.error('usage: node tools/check-landmarks.js --expect a,b,c | --all [--strict-ground] [--build <dir>]'); process.exit(2); }

  const cityDir = path.join(mod, 'overlay', 'models', 'game', 'city');
  const kit = readJson(path.join(cityDir, 'kit.json'));
  const glb = readGlbJson(path.join(cityDir, 'kit.glb'));
  const mapDir = path.join(mod, 'overlay', 'maps', 'ampang');
  const map = readJson(path.join(mapDir, 'map.json'));
  const buildMap = build ? readJson(path.join(build, 'maps', 'ampang', 'map.json')) : null;

  const nodeByName = new Map((glb.nodes || []).map((n) => [n.name, n]));
  // The kit GLB, decoded once: every triangle count and ground height below is measured from it.
  const kitGlb = await readKit(path.join(cityDir, 'kit.glb'));
  const assets = (map.landmarks || {}).assets || [];
  const placements = (map.landmarks || {}).placements || [];
  const failures = [];
  const landmarks = [];
  const records = new Map(); // name -> {lodNodes, glbNodes} collected while resolving
  const boxes = []; // {name, min, max} for the clearance check

  // Placement row per asset name (first match).
  const placementFor = (name) => {
    for (let i = 0; i < placements.length; i += 6) {
      if (assets[placements[i]] === name) return { x: placements[i + 1], yOff: placements[i + 2], z: placements[i + 3], rotY: placements[i + 4], scale: placements[i + 5] };
    }
    return null;
  };

  for (const name of expect) {
    const towerHit = (kit.towers || []).filter((t) => t.name === name);
    const tower = towerHit.length === 1 ? towerHit[0] : null;
    const inMap = assets.includes(name);
    const buildInMap = buildMap ? ((buildMap.landmarks || {}).assets || []).includes(name) : null;
    const placement = placementFor(name);
    const resolved = { tower: Boolean(tower), lodNodes: false, mapAsset: inMap, glbNode: false, matid: false };

    let tris = { lod0: 0, lod1: 0 };
    let groundContact = false;
    let inBounds = false;
    let drag = null;

    if (tower) {
      let allNodes = true;
      let allMatid = true;
      const lods = tower.lods || [];
      for (const lod of lods) {
        const n = nodeByName.get(lod.node);
        if (!n || n.mesh === undefined) { allNodes = false; failures.push({ name, check: 'glbNode', message: `lods[].node "${lod.node}" missing from kit.glb` }); continue; }
        const prims = (glb.meshes[n.mesh] || {}).primitives || [];
        if (!prims.length || !prims.every((p) => p.attributes && p.attributes._MATID !== undefined)) {
          allMatid = false;
          failures.push({ name, check: 'matid', message: `"${lod.node}" has a primitive without _MATID` });
        }
      }
      resolved.lodNodes = lods.length > 0 && allNodes;
      resolved.glbNode = resolved.lodNodes;
      resolved.matid = allMatid;
      records.set(name, {
        lodNodes: lods.map((l) => l.node),
        glbNodes: lods.map((l) => l.node).filter((ln) => { const n = nodeByName.get(ln); return n && n.mesh !== undefined; }),
      });

      // Triangle budget on the MEASURED geometry. `lods[0]` is lod0 — the node every other
      // check treats as the base. A node that cannot be decoded has an UNMEASURED count, and
      // that is a failure, never a pass: a declared number is not gateable.
      const measured = lods.map((lod) => kitGlb.node(lod.node));
      const drawn = measured.map((m) => (m ? m.tris : null));
      // `vertexCorners` (POSITION.count / 3) and `unreferencedVertices` are REPORTED, never
      // gated: they show a bloated vertex buffer for what it is without being a triangle count.
      tris = {
        lod0: drawn.length ? drawn[0] : null,
        lod1: drawn[1] === undefined ? null : drawn[1],
        measured: drawn,
        declared: lods.map((l) => l.tris),
        vertexCorners: measured.map((m) => (m ? Math.floor(m.verts / 3) : null)),
        unreferencedVertices: measured.map((m) => (m ? m.verts - m.referenced : null)),
      };
      measured.forEach((m, i) => {
        if (!m) failures.push({ name, check: 'tris', message: `lods[${i}].node "${lods[i].node}" could not be decoded from kit.glb — its triangle count is unmeasured` });
      });
      if (drawn[0] != null && drawn[0] > LOD0_MAX_TRIS) {
        failures.push({ name, check: 'tris', message: `lod0 "${lods[0].node}" draws ${drawn[0]} triangles > ${LOD0_MAX_TRIS} (kit.json declares ${lods[0].tris})` });
      }
      for (let i = 1; i < drawn.length; i++) {
        if (drawn[i] != null && drawn[i - 1] != null && drawn[i] > drawn[i - 1]) {
          failures.push({ name, check: 'tris', message: `lod${i} "${lods[i].node}" draws ${drawn[i]} > lod${i - 1} ${drawn[i - 1]}` });
        }
      }
      // A declaration that disagrees with the geometry is drift: kit.json's own, and the
      // landmark table's when the name is a table landmark.
      lods.forEach((lod, i) => {
        if (drawn[i] != null && lod.tris !== drawn[i]) failures.push({ name, check: 'trisDrift', message: `kit.json declares ${lod.tris} for "${lod.node}" but kit.glb draws ${drawn[i]}` });
      });
      const table = LM.byName(name);
      for (const lod of (table && table.lods) || []) {
        const m = kitGlb.node(lod.node);
        if (m && m.tris !== lod.tris) failures.push({ name, check: 'tableDrift', message: `tools/landmarks/data.js declares ${lod.tris} for "${lod.node}" but kit.glb draws ${m.tris}` });
      }

      const lod0Node = nodeByName.get(lods[0] && lods[0].node);
      if (lod0Node && placement) {
        // Footprint from the hull (kit.json width/depth × placement scale, rotated).
        const hull = tower.hull && tower.hull[0] ? {
          minX: Math.min(...tower.hull.map((h) => h[0])),
          minY: Math.min(...tower.hull.map((h) => h[1])),
          minZ: Math.min(...tower.hull.map((h) => h[2])),
          maxY: Math.max(...tower.hull.map((h) => h[4])),
        } : null;
        const halfW = hull ? ((tower.width || 0) / 2) * (placement.scale || 1) : 0;
        const halfD = hull ? ((tower.depth || 0) / 2) * (placement.scale || 1) : 0;
        const r = rotatedR(halfW, halfD, placement.rotY || 0);

        // Ground contact on the DECODED geometry of EVERY LOD. The bundle swaps LOD meshes,
        // so each one lands on the ground independently; the captured twins put their base
        // pad in plugin-band geometry and their LOD0 node translation is not `yOff + 0`, so
        // checking only LOD0 would accept (or reject) a tower that pops when it swaps.
        const nodeS = num(lod0Node.scale, 1, 1);
        const groundY = Number.isFinite(map.groundY) ? map.groundY : -5.4;
        const lodLowest = [];
        const lodHeight = [];
        for (const lod of lods) {
          const n = nodeByName.get(lod.node);
          if (!n) continue;
          const sY = num(n.scale, 1, 1);
          const tY = num(n.translation, 1, 0);
          const ext = kitGlb.node(lod.node);
          if (ext === null) {
            failures.push({ name, check: 'groundContact', message: `could not decode "${lod.node}"` });
            continue;
          }
          lodLowest.push(ext.minY * sY + tY + (placement.yOff || 0) + groundY);
          lodHeight.push((ext.maxY - ext.minY) * sY);
        }
        const lowestLod = lodLowest.length ? Math.min(...lodLowest) : null;
        const nodeT = num(lod0Node.translation, 1, 0);
        if (lowestLod === null) {
          // already reported above
        } else {
          const lowest = lowestLod;
          groundContact = lowest >= groundY - groundTol && lowest <= groundY + groundTol;
          if (!groundContact) failures.push({ name, check: 'groundContact', message: `lowest point lands at y=${lowest.toFixed(3)} (want groundY ${groundY} ± ${groundTol}); per-LOD ${lodLowest.map((v) => v.toFixed(2)).join(',')}` });
        }

        // Hull footprint vs decoded geometry (browser report 2026-12-06: twr_klcc_2's
        // hull carried a podium box its shaft-only mesh doesn't have — a 42 m
        // invisible wall beside the real podium). The bundle builds colliders from
        // hull × placement, so a hull larger than the mesh is a wall you can hit
        // where nothing is drawn. Hull must sit inside the lod0 geometry footprint
        // (+0.75 m tolerance); geometry may lead the hull by ≤3.5 m (scenery tips).
        if (hull) {
          const ext0 = kitGlb.node(lods[0].node);
          if (!ext0) {
            failures.push({ name, check: 'hullFootprint', message: `could not decode "${lods[0].node}" for hull comparison` });
          } else {
            const gMinX = ext0.minX * num(lod0Node.scale, 0, 1) + num(lod0Node.translation, 0, 0);
            const gMaxX = ext0.maxX * num(lod0Node.scale, 0, 1) + num(lod0Node.translation, 0, 0);
            const gMinZ = ext0.minZ * num(lod0Node.scale, 2, 1) + num(lod0Node.translation, 2, 0);
            const gMaxZ = ext0.maxZ * num(lod0Node.scale, 2, 1) + num(lod0Node.translation, 2, 0);
            const hMinX = Math.min(...tower.hull.map((h) => h[0]));
            const hMaxX = Math.max(...tower.hull.map((h) => h[3]));
            const hMinZ = Math.min(...tower.hull.map((h) => h[2]));
            const hMaxZ = Math.max(...tower.hull.map((h) => h[5]));
            if (hMinX < gMinX - 0.75 || hMaxX > gMaxX + 0.75 || hMinZ < gMinZ - 0.75 || hMaxZ > gMaxZ + 0.75) {
              failures.push({ name, check: 'hullFootprint', message: `hull footprint x[${hMinX}..${hMaxX}] z[${hMinZ}..${hMaxZ}] exceeds geometry x[${gMinX.toFixed(1)}..${gMaxX.toFixed(1)}] z[${gMinZ.toFixed(1)}..${gMaxZ.toFixed(1)}] by >0.75m — invisible collider` });
            }
            if (gMinX < hMinX - 3.5 || gMaxX > hMaxX + 3.5 || gMinZ < hMinZ - 3.5 || gMaxZ > hMaxZ + 3.5) {
              failures.push({ name, check: 'hullCoverage', message: `geometry footprint x[${gMinX.toFixed(1)}..${gMaxX.toFixed(1)}] z[${gMinZ.toFixed(1)}..${gMaxZ.toFixed(1)}] extends >3.5m beyond hull x[${hMinX}..${hMaxX}] z[${hMinZ}..${hMaxZ}] — visible mesh with no collider` });
            }
          }
        }

        // Bounds: the placed footprint must be inside bounds ± 20 m. A `mountain` is a
        // landscape feature, not an asset the bundle places at a point: it may stand with
        // part of its mass past the map edge (it is scenery), so bounds apply to its
        // placement only.
        const b = map.bounds;
        const scenic = (LM.byName(name) || {}).kind === 'mountain';
        inBounds = placement.x - (scenic ? 0 : r) >= b.minX - 20 && placement.x + (scenic ? 0 : r) <= b.maxX + 20
          && placement.z - (scenic ? 0 : r) >= b.minZ - 20 && placement.z + (scenic ? 0 : r) <= b.maxZ + 20;
        if (!inBounds) failures.push({ name, check: 'inBounds', message: `footprint r=${r.toFixed(1)} at (${placement.x}, ${placement.z}) leaves bounds ±20` });
        // World AABB: the DECODED LOD0 height in metres, anchored at the lowest decoded point
        // of any LOD (the ground plane). The twins' captured hull is raw int16 storage, so
        // hull units × TRS would over-report their height by the quantization scale.
        const baseY = Number.isFinite(lowestLod) ? lowestLod : groundY;
        const topY = lodHeight.length ? baseY + lodHeight[0] : baseY;
        const wb = hull
          ? { min: [placement.x - r, baseY, placement.z - r], max: [placement.x + r, topY, placement.z + r] }
          : { min: [placement.x, 0, placement.z], max: [placement.x, 0, placement.z] };
        boxes.push({ name, min: wb.min, max: wb.max });
        drag = { placement, footprintRadius: r, worldAabb: wb };
      }
    }

    if (!placement) failures.push({ name, check: 'placement', message: 'no stride-6 placement in map.landmarks' });
    if (!inMap) failures.push({ name, check: 'mapAsset', message: 'map.landmarks.assets does not list this name (the bundle would null the set)' });
    if (buildMap && buildInMap === false) failures.push({ name, check: 'buildMapAsset', message: `deployed ${build}: landmarks.assets does not list this name` });
    if (towerHit.length !== 1) failures.push({ name, check: 'tower', message: `kit.json towers[] has ${towerHit.length} entries named "${name}"` });
    for (const [k, v] of Object.entries(resolved)) if (!v) failures.push({ name, check: k, message: `${k} not resolved` });

    landmarks.push({ name, resolved, groundContact, inBounds, tris, placement: drag, hullOverlaps: [] });
  }

  // The per-name record the verification report cites: four name spaces, the material in
  // place of a glb node, ground, bounds and budget. `sharedMaterial` reads the primitive's
  // own material OR the _MATID the bundle's processor consumes - a forma landmark is
  // material-less by design and carries _MATID instead (12-01's contract).
  for (const row of landmarks) {
    const rec = records.get(row.name) || {};
    row.tower = row.resolved.tower;
    row.lodNodes = rec.lodNodes || [];
    row.mapAsset = row.resolved.mapAsset;
    row.glbNodes = rec.glbNodes || [];
    row.matid = row.resolved.matid;
    row.sharedMaterial = row.matid;
    row.minY = row.placement ? Number(row.placement.worldAabb.min[1].toFixed(3)) : null;
    row.footprintInBounds = row.inBounds;
    row.checks = failures.filter((f) => f.name === row.name).map((f) => f.check);
  }

  // Clearance: landmark footprints must not overlap each other. Two exceptions are
        // DELIBERATE and declared in the table (`kind`):
        //   - the twins are one plaza pair and may touch each other;
        //   - a plaza landmark may share its plaza with anything (crown heights differ by a
        //     factor of ten, so the footprints may overlap while the masses never intersect).
        //     The orbital bridge deliberately crosses the tower plaza.
        for (let i = 0; i < boxes.length; i++) {
          for (let j = i + 1; j < boxes.length; j++) {
            const a = LM.byName(boxes[i].name);
            const b = LM.byName(boxes[j].name);
            if (a && b && ((a.kind === 'twin' && b.kind === 'twin') || a.kind === 'plaza' || b.kind === 'plaza')) continue;
            // A mountain's footprint is a landscape base, not a placed box: the hill is scenery
            // the generator places towers *around* (its clearing), so towers generated on its
            // lower slopes may share its ground plane.
            if ((a && a.kind === 'mountain') || (b && b.kind === 'mountain')) continue;
          if (overlaps(boxes[i], boxes[j])) {
            landmarks[i].hullOverlaps.push(boxes[j].name);
            landmarks[j].hullOverlaps.push(boxes[i].name);
            failures.push({ name: boxes[i].name, check: 'hullOverlaps', message: `footprint overlaps ${boxes[j].name}` });
          }
        }
      }

  const ok = failures.length === 0;
  const out = { ok, verdict: ok ? 'PASS' : 'FAIL', mod, build, expect, landmarks, failures };
  if (failOnly) console.log(`${out.verdict} ${expect.join(',')}${ok ? '' : ' — ' + failures.map((f) => `${f.name}:${f.check}`).join(', ')}`);
  // One line, always: `inspect-verdict --run` reads the LAST line as the verdict.
  else console.log(JSON.stringify(out));
  return ok ? 0 : 1;
}

if (require.main === module) main().then((code) => { process.exitCode = code; }, (e) => { console.error('HARNESS ERROR:', e); process.exitCode = 2; });

// Pack-time resolution (LANDMARK-06): the SAME four-way rule `mainAsync` enforces on a build,
// run against the mod's OWN overlay files, so a pack cannot ship a dangling landmark name or a
// landmark whose geometry has no _MATID. Never requires a browser or the table's GLBs.
//   resolveLandmarks({ modDir }) -> { ok, landmarks, failures }
function resolveLandmarks({ modDir = 'mods/ampang' } = {}) {
  const cityDir = path.join(modDir, 'overlay', 'models', 'game', 'city');
  const kitPath = path.join(cityDir, 'kit.json');
  const glbPath = path.join(cityDir, 'kit.glb');
  const mapsDir = path.join(modDir, 'overlay', 'maps');
  // A mod without landmark data is not a landmark mod: absence stays ok.
  if (!fs.existsSync(kitPath) || !fs.existsSync(mapsDir)) return { ok: true, landmarks: [], failures: [], skipped: 'no kit.json / maps' };
  let kit;
  try { kit = readJson(kitPath); } catch (e) { return { ok: false, landmarks: [], failures: [{ check: 'kit', message: `kit.json: ${e.message}` }] }; }
  let glb = null;
  if (fs.existsSync(glbPath)) {
    try { glb = readGlbJson(glbPath); } catch (e) { return { ok: false, landmarks: [], failures: [{ check: 'glb', message: `kit.glb: ${e.message}` }] }; }
  }
  const nodeByName = new Map(((glb && glb.nodes) || []).map((n) => [n.name, n]));
  const towers = kit.towers || [];
  const failures = [];
  const landmarks = [];
  for (const dir of fs.readdirSync(mapsDir, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    const mapPath = path.join(mapsDir, dir.name, 'map.json');
    if (!fs.existsSync(mapPath)) continue;
    let map;
    try { map = readJson(mapPath); } catch (e) { failures.push({ world: dir.name, check: 'map', message: `map.json: ${e.message}` }); continue; }
    const assets = (map.landmarks && map.landmarks.assets) || [];
    const placements = (map.landmarks && map.landmarks.placements) || [];
    const towerNames = new Set(towers.map((t) => t.name));
    for (const name of assets) {
      const row = { world: dir.name, name, inKit: towerNames.has(name), placed: false, lodNodes: [], matid: false };
      const t = towers.find((x) => x.name === name);
      if (!t) {
        failures.push({ world: dir.name, name, check: 'tower', message: `map.landmarks.assets lists "${name}" but kit.json towers[] does not (the bundle would null the whole landmark set)` });
      } else {
        row.lodNodes = (t.lods || []).map((l) => l.node);
        let allNodes = row.lodNodes.length > 0;
        let allMatid = true;
        for (const ln of row.lodNodes) {
          const n = nodeByName.get(ln);
          if (!n || n.mesh === undefined) { allNodes = false; failures.push({ world: dir.name, name, check: 'glbNode', message: `lods[].node "${ln}" missing from kit.glb` }); continue; }
          const prims = (glb.meshes[n.mesh] || {}).primitives || [];
          if (!prims.length || !prims.every((p) => p.attributes && p.attributes._MATID !== undefined)) {
            allMatid = false;
            failures.push({ world: dir.name, name, check: 'matid', message: `"${ln}" has a primitive without _MATID (the geometry processor reads it unconditionally)` });
          }
        }
        row.matid = allMatid && allNodes;
      }
      for (let i = 0; i < placements.length; i += 6) if (assets[placements[i]] === name) { row.placed = true; break; }
      if (!row.placed) failures.push({ world: dir.name, name, check: 'placement', message: 'listed in map.landmarks.assets with no stride-6 placement' });
      landmarks.push(row);
    }
    // The reverse direction: every landmark-class name in the kit must be placed. The kit's
    // towers[] is the capture's city-kit gallery (all 61 entries) plus these nine, so the
    // landmark names are exactly the table's - the same roster `--all` uses.
    for (const t of towers) {
      if (LM.byName(t.name) && !assets.includes(t.name)) {
        failures.push({ world: dir.name, name: t.name, check: 'mapAsset', message: `kit.json towers[] carries the landmark "${t.name}" but map.landmarks.assets does not place it` });
      }
    }
  }
  if (!glb && towers.some((t) => (t.lods || []).length) && landmarks.length) {
    failures.push({ check: 'glb', message: 'kit.glb is missing, so no _MATID can be proven' });
  }
  return { ok: failures.length === 0, landmarks, failures };
}

module.exports = { resolveLandmarks, mainAsync, readGlbJson, readKit, kitTrisStep, GROUND_TOL, LOD0_MAX_TRIS };
