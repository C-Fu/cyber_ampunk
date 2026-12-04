// Registry checker for authored landmarks (LANDMARK admission control). Proves that one
// name resolves in every name space the game actually uses:
//   kit.json towers[]  ↔  kit.glb nodes[] (every lods[].node has a mesh + _MATID)
//   ↔  each map tree's landmarks.assets  ↔  stride-6 placements.
// Also asserts the overlay kit still carries the meshopt + quantization extensions.
// Usage: node tools/check-landmark-kit.js --mod mods/ampang --expect twr_kl_tower[,twr_x...]
// Exit codes: 0 pass, 1 a check failed, 2 harness error.
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');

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

function main() {
  const mod = arg('--mod', 'mods/ampang');
  const expect = String(arg('--expect', '')).split(',').map((s) => s.trim()).filter(Boolean);
  if (!expect.length) { console.error('usage: node tools/check-landmark-kit.js --mod <mod> --expect a,b,c'); process.exit(2); }

  const cityDir = path.join(mod, 'overlay', 'models', 'game', 'city');
  const kitJsonPath = path.join(cityDir, 'kit.json');
  const kitGlbPath = path.join(cityDir, 'kit.glb');
  const mapPaths = [path.join(mod, 'overlay', 'maps', 'ampang', 'map.json'), path.join(mod, 'overlay', 'maps', 'metro', 'map.json')]
    .filter((p) => fs.existsSync(p));

  const kit = JSON.parse(fs.readFileSync(kitJsonPath, 'utf8').replace(/^\uFEFF/, ''));
  const glb = readGlbJson(kitGlbPath);
  const maps = mapPaths.map((p) => ({ path: p, map: JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')) }));

  const nodeByName = new Map((glb.nodes || []).map((n) => [n.name, n]));
  const meshes = glb.meshes || [];
  const accessors = glb.accessors || [];
  const extensions = new Set(glb.extensionsUsed || []);
  const towerNames = (kit.towers || []).map((t) => t.name);
  const failures = [];
  const names = [];

  for (const name of expect) {
    const hits = (kit.towers || []).filter((t) => t.name === name);
    const tower = hits.length === 1 ? hits[0] : null;
    if (hits.length !== 1) failures.push({ name, check: 'tower', message: `kit.json towers[] has ${hits.length} entries named "${name}" (need exactly 1)` });

    const lodNodes = [];
    const glbNodes = [];
    let matid = true;
    for (const lod of (tower && tower.lods) || []) {
      lodNodes.push(lod.node);
      const n = nodeByName.get(lod.node);
      glbNodes.push(Boolean(n));
      if (!n || n.mesh === undefined) { failures.push({ name, check: 'glbNode', message: `lods[].node "${lod.node}" is not a mesh node in kit.glb` }); matid = false; continue; }
      const prims = (meshes[n.mesh] && meshes[n.mesh].primitives) || [];
      if (!prims.length || !prims.every((p) => p.attributes && p.attributes._MATID !== undefined)) {
        matid = false;
        failures.push({ name, check: 'matid', message: `"${lod.node}" has a primitive without _MATID` });
      }
    }
    if (!lodNodes.length) failures.push({ name, check: 'lodNodes', message: 'no lods[].node declared' });

    const mapAssets = [];
    const placementsOk = [];
    for (const { path: mp, map } of maps) {
      const lm = map.landmarks || {};
      const assets = lm.assets || [];
      const placements = lm.placements || [];
      const has = assets.includes(name);
      mapAssets.push(has);
      if (!has) failures.push({ name, check: 'mapAsset', message: `${mp}: landmarks.assets does not contain "${name}"` });
      const strideOk = placements.length === 6 * assets.length;
      if (!strideOk) failures.push({ name, check: 'placements', message: `${mp}: placements length ${placements.length} ≠ 6 × ${assets.length} assets` });
      for (let i = 0; i < placements.length; i += 6) {
        const idx = placements[i];
        if (idx < 0 || idx >= assets.length) failures.push({ name, check: 'placements', message: `${mp}: placement[${i}] assetIdx ${idx} out of range` });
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
    if (!extensions.has('EXT_meshopt_compression') || !extensions.has('KHR_mesh_quantization')) {
      failures.push({ name, check: 'extensions', message: `kit.glb extensionsUsed missing ${['EXT_meshopt_compression', 'KHR_mesh_quantization'].filter((e) => !extensions.has(e)).join(' / ')}` });
    }
  }

  const dupes = towerNames.filter((n, i) => towerNames.indexOf(n) !== i);
  if (dupes.length) failures.push({ name: '*', check: 'unique', message: `duplicate kit.json tower names: ${[...new Set(dupes)].join(', ')}` });

  const ok = failures.length === 0;
  const out = {
    ok,
    verdict: ok ? 'PASS' : 'FAIL',
    mod,
    kit: { towers: towerNames.length, nodes: (glb.nodes || []).length, extensions: [...extensions] },
    maps: maps.map((m) => ({ path: m.path })),
    names,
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
