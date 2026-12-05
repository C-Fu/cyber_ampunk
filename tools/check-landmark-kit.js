// Registry checker for authored landmarks (LANDMARK admission control). Proves that one
// name resolves in every name space the game actually uses:
//   kit.json towers[]  ↔  kit.glb nodes[] (every lods[].node has a mesh + _MATID)
//   ↔  each map tree's landmarks.assets  ↔  stride-6 placements.
// It is a CLOSURE, not a presence probe: it walks the UNION of the three name spaces in both
// directions, so a landmark renamed / added / removed in only ONE of them fails here —
//   kit-missing   a name that kit.glb (or a map) carries but no kit.json list registers
//   glb-missing   a table landmark's lods[].node that is not a mesh node in kit.glb
//   map-missing   a table landmark that kit.json carries but a map tree does not place
// (The captured gallery towers twr_00.. are legitimately unplaced: only TABLE landmarks must
// be placed, so `LM.allNames()` is the roster and the default `--expect`.)
// With --build the SAME closure runs on the deployed tree, and its kit.json / kit.glb / map.json
// must be byte-identical to the mod overlay's: a stale or partial deploy fails (`stale-build`).
// Also asserts the overlay kit still carries the meshopt + quantization extensions.
// Usage: node tools/check-landmark-kit.js [--mod mods/ampang] [--build builds/ampang] [--expect a,b,c]
// Exit codes: 0 pass, 1 a check failed, 2 harness error.
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');

const LM = require('./landmarks/data.js');

// A kit-name-form mesh node. The bundle keys kit geometry by names of this shape, so one that
// kit.json does not register is an orphan a kit.json lookup can never resolve.
const KIT_NAME = /^(bld|twr|sign)_/;
// Every kit.json list that registers a name (entries, and their lods[].node).
const LISTS = ['buildings', 'towers', 'props', 'signs'];
const REQUIRED_EXTENSIONS = ['EXT_meshopt_compression', 'KHR_mesh_quantization'];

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

// Every name any kit.json list registers: each entry's own name and its lods[].node names.
function registryOf(kit) {
  const registry = new Map(); // name -> the list that registers it
  for (const key of LISTS) {
    for (const e of kit[key] || []) {
      if (!e || typeof e.name !== 'string') continue;
      registry.set(e.name, key);
      for (const lod of e.lods || []) if (lod && typeof lod.node === 'string') registry.set(lod.node, key);
    }
  }
  return registry;
}

// One tree — the mod overlay, or a deployed build. Per-name deep checks, then the closure.
function checkTree({ label, cityDir, mapsDir, worlds, expect }) {
  const kitPath = path.join(cityDir, 'kit.json');
  const glbPath = path.join(cityDir, 'kit.glb');
  if (!fs.existsSync(kitPath) || !fs.existsSync(glbPath)) {
    const missing = [kitPath, glbPath].filter((p) => !fs.existsSync(p)).map((p) => path.basename(p)).join(' + ');
    return { label, failures: [{ tree: label, name: '*', check: 'missing', message: `${label}: no ${missing} under ${cityDir}` }], names: [] };
  }
  const kit = readJson(kitPath);
  const glb = readGlbJson(glbPath);
  const maps = worlds.map((w) => {
    const mp = path.join(mapsDir, w, 'map.json');
    return { world: w, path: mp, map: fs.existsSync(mp) ? readJson(mp) : null };
  });

  const failures = [];
  const fail = (name, check, message) => failures.push({ tree: label, name, check, message });

  const nodeByName = new Map((glb.nodes || []).map((n) => [n.name, n]));
  const meshes = glb.meshes || [];
  const extensions = new Set(glb.extensionsUsed || []);
  const registry = registryOf(kit);
  const towerNames = (kit.towers || []).map((t) => t.name);
  const towerSet = new Set(towerNames);
  const names = [];

  // 1. Deep check per expected name: exactly one entry, every LOD a mesh node with _MATID,
  //    placed with a well-formed stride-6 row in every map tree.
  for (const name of expect) {
    const hits = (kit.towers || []).filter((t) => t.name === name);
    const tower = hits.length === 1 ? hits[0] : null;
    if (hits.length !== 1) fail(name, 'tower', `kit.json towers[] has ${hits.length} entries named "${name}" (need exactly 1)`);

    const lodNodes = [];
    const glbNodes = [];
    let matid = true;
    for (const lod of (tower && tower.lods) || []) {
      lodNodes.push(lod.node);
      const n = nodeByName.get(lod.node);
      glbNodes.push(Boolean(n));
      if (!n || n.mesh === undefined) { fail(name, 'glbNode', `lods[].node "${lod.node}" is not a mesh node in kit.glb`); matid = false; continue; }
      const prims = (meshes[n.mesh] && meshes[n.mesh].primitives) || [];
      if (!prims.length || !prims.every((p) => p.attributes && p.attributes._MATID !== undefined)) {
        matid = false;
        fail(name, 'matid', `"${lod.node}" has a primitive without _MATID`);
      }
    }
    if (!lodNodes.length) fail(name, 'lodNodes', 'no lods[].node declared');

    const mapAssets = [];
    const placementsOk = [];
    for (const { path: mp, map } of maps) {
      if (!map) continue;
      const lm = map.landmarks || {};
      const assets = lm.assets || [];
      const placements = lm.placements || [];
      const has = assets.includes(name);
      mapAssets.push(has);
      if (!has) fail(name, 'mapAsset', `${mp}: landmarks.assets does not contain "${name}"`);
      const strideOk = placements.length === 6 * assets.length;
      if (!strideOk) fail(name, 'placements', `${mp}: placements length ${placements.length} ≠ 6 × ${assets.length} assets`);
      for (let i = 0; i < placements.length; i += 6) {
        const idx = placements[i];
        if (idx < 0 || idx >= assets.length) fail(name, 'placements', `${mp}: placement[${i}] assetIdx ${idx} out of range`);
      }
      placementsOk.push(strideOk);
    }

    names.push({
      name,
      tower: Boolean(tower),
      lodNodes,
      glbNodes,
      matid,
      mapAssets,
      placementsOk,
      extensions: { meshopt: extensions.has('EXT_meshopt_compression'), quantization: extensions.has('KHR_mesh_quantization') },
    });
  }

  const missing = REQUIRED_EXTENSIONS.filter((e) => !extensions.has(e));
  if (missing.length) fail('*', 'extensions', `kit.glb extensionsUsed missing ${missing.join(' / ')}`);

  // 2. The closure, over the union of the three name spaces. A presence probe only asks
  //    "is each expected name in all three?"; it cannot see a name that exists in ONE of them.
  //    2a. kit.glb -> kit.json: every kit-name-form mesh node must be registered.
  const glbKitNames = (glb.nodes || []).filter((n) => n.mesh !== undefined && typeof n.name === 'string' && KIT_NAME.test(n.name));
  const glbOrphans = glbKitNames.filter((n) => !registry.has(n.name));
  for (const n of glbOrphans) fail(n.name, 'kit-missing', `kit.glb mesh node "${n.name}" is registered by no kit.json list`);

  //    2b. kit.json -> kit.glb and -> every map: for every TABLE landmark the kit carries.
  const tableInKit = [];
  for (const t of kit.towers || []) {
    if (!LM.byName(t.name)) continue; // captured gallery towers are legitimately unplaced
    tableInKit.push(t.name);
    for (const lod of t.lods || []) {
      const n = nodeByName.get(lod.node);
      if (!n || n.mesh === undefined) fail(t.name, 'glb-missing', `kit.json carries the table landmark "${t.name}" but kit.glb has no mesh node "${lod.node}"`);
    }
    for (const { path: mp, map } of maps) {
      if (map && !((map.landmarks || {}).assets || []).includes(t.name)) fail(t.name, 'map-missing', `${mp}: kit.json carries the table landmark "${t.name}" but landmarks.assets does not place it`);
    }
  }

  //    2c. every map -> kit.json: the bundle resolves landmarks through towers[] and nulls the
  //        whole landmark set on one miss, so an unplaced-by-kit name is fatal.
  for (const { path: mp, map } of maps) {
    if (!map) continue;
    for (const name of (map.landmarks || {}).assets || []) {
      if (!towerSet.has(name)) fail(name, 'kit-missing', `${mp}: landmarks.assets lists "${name}" but kit.json towers[] does not`);
    }
  }

  const dupes = towerNames.filter((n, i) => towerNames.indexOf(n) !== i);
  if (dupes.length) fail('*', 'unique', `duplicate kit.json tower names: ${[...new Set(dupes)].join(', ')}`);

  return {
    label,
    cityDir,
    kit: { towers: towerNames.length, tableLandmarks: tableInKit.length, extensions: [...extensions] },
    glb: { nodes: (glb.nodes || []).length, kitNameMeshNodes: glbKitNames.length, orphans: glbOrphans },
    maps: maps.map((m) => ({ path: m.path, present: Boolean(m.map) })),
    names,
    failures,
  };
}

// A deployed tree must BE the overlay, byte for byte, for every registry file. Running the
// closure on the build alone cannot tell a stale build from a current one: it would pass on
// its own internally-consistent (old) content.
function staleFiles({ mod, build, worlds }) {
  const overlay = path.join(mod, 'overlay');
  const pairs = [
    ['models/game/city/kit.json', path.join(overlay, 'models', 'game', 'city', 'kit.json')],
    ['models/game/city/kit.glb', path.join(overlay, 'models', 'game', 'city', 'kit.glb')],
    ...worlds.map((w) => [`maps/${w}/map.json`, path.join(overlay, 'maps', w, 'map.json')]),
  ];
  const out = [];
  for (const [rel, src] of pairs) {
    const dst = path.join(build, ...rel.split('/'));
    if (!fs.existsSync(dst)) out.push({ rel, message: `deployed ${path.join(build, rel)} is missing — redeploy ${mod}` });
    else if (!fs.readFileSync(src).equals(fs.readFileSync(dst))) out.push({ rel, message: `deployed ${path.join(build, rel)} is not the mod overlay's file — stale or partial deploy; redeploy ${mod}` });
  }
  return out;
}

function main() {
  const mod = arg('--mod', 'mods/ampang');
  const build = arg('--build', null);
  // `--expect` ADDS names to the roster; every table landmark is always deep-checked, so the
  // ordinary `npm run check:landmark-kit` cannot be narrowed to a single presence probe.
  const expect = [...new Set([
    ...String(arg('--expect', '')).split(',').map((s) => s.trim()).filter(Boolean),
    ...LM.allNames(),
  ])];
  const overlay = path.join(mod, 'overlay');
  const mapsDir = path.join(overlay, 'maps');
  const worlds = fs.existsSync(mapsDir)
    ? fs.readdirSync(mapsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && fs.existsSync(path.join(mapsDir, d.name, 'map.json')))
      .map((d) => d.name).sort()
    : [];
  const cityDir = path.join(overlay, 'models', 'game', 'city');

  const trees = [checkTree({ label: 'overlay', cityDir, mapsDir, worlds, expect })];
  let stale = [];
  if (build) {
    trees.push(checkTree({ label: 'build', cityDir: path.join(build, 'models', 'game', 'city'), mapsDir: path.join(build, 'maps'), worlds, expect }));
    stale = staleFiles({ mod, build, worlds });
  }
  const failures = trees.flatMap((t) => t.failures)
    .concat(stale.map((s) => ({ tree: 'build', name: '*', check: 'stale-build', message: s.message })));
  const ok = failures.length === 0;
  // Top-level `kit` / `maps` / `names` describe the OVERLAY tree (the historical shape);
  // `trees` carries both, `build` records whether the deployed tree was checked at all.
  const overlayTree = trees[0];
  const out = {
    ok,
    verdict: ok ? 'PASS' : 'FAIL',
    mod,
    build,
    kit: overlayTree.kit || null,
    glb: overlayTree.glb || null,
    maps: overlayTree.maps || [],
    names: overlayTree.names,
    trees: trees.map((t) => ({ label: t.label, cityDir: t.cityDir, failures: t.failures.length, ...(t.kit ? { kit: t.kit, glb: t.glb } : {}) })),
    failures,
  };
  console.log(JSON.stringify(out));
  return ok ? 0 : 1;
}

try {
  process.exit(main());
} catch (e) {
  console.error('HARNESS ERROR:', e);
  process.exit(2);
}
