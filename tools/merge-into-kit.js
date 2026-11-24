// Merge an optimized authored GLB into a copy of the captured kit as new tower
// entries (the Phase 5 merge contract: scene linkage + shared material + _MATID).
// Parameterized (06-03): node tools/merge-into-kit.js --mod <moddir> --src <glb>
//   --entries <json-file with tower entries>
// Default (no args): the cube-gate fixture (Phase 5 behavior preserved).
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const { NodeIO } = require('@gltf-transform/core');
const { KHRMeshQuantization, EXTMeshoptCompression } = require('@gltf-transform/extensions');
const { weld, quantize, mergeDocuments, dedup } = require('@gltf-transform/functions');
const { MeshoptEncoder, MeshoptDecoder } = require('meshoptimizer');

function arg(name, def) {
  const i = process.argv.indexOf(name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const MOD = arg('--mod', 'mods/cube-gate');
const SRC = arg('--src', 'assets-src/unit-cube/twr_cube.opt.glb');
const ENTRIES = arg('--entries', null); // JSON file: [{name, width, depth, height, hull, lods}]
const NAME_RE = /twr_cube|twr_klcc/;

async function main() {
  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;

  const io = new NodeIO()
    .registerExtensions([KHRMeshQuantization, EXTMeshoptCompression])
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

  const kit = await io.read('captures/live/models/game/city/kit.glb');
  const src = await io.read(SRC);

  mergeDocuments(kit, src);

  // Scene linkage (the game's vj traverses the scene, matching mesh names).
  const scene = kit.getRoot().listScenes()[0];
  const srcScene = src.getRoot().getDefaultScene();
  if (srcScene) {
    for (const node of [...srcScene.listChildren()]) {
      const merged = kit.getRoot().listNodes().find((n) => n.getName() === node.getName() && !n.getParentNode());
      if (merged) scene.addChild(merged);
    }
  }

  // Buffer consolidation (GLB needs one; dedup usually handles it, verify).
  const root = kit.getRoot();
  if (root.listBuffers().length > 1) {
    const [keep, ...rest] = root.listBuffers();
    for (const accessor of root.listAccessors()) {
      if (accessor.getBuffer() && accessor.getBuffer() !== keep) accessor.setBuffer(keep);
    }
    for (const b of rest) b.dispose();
  }

  // Shared material + _MATID (the Phase 5 merge contract).
  const kitMaterial = root.listMaterials()[0];
  for (const mesh of root.listMeshes()) {
    if (!NAME_RE.test(mesh.getName())) continue;
    for (const prim of mesh.listPrimitives()) {
      if (kitMaterial && prim.getMaterial() === null) prim.setMaterial(kitMaterial);
      if (!prim.getAttribute('_MATID')) {
        const position = prim.getAttribute('POSITION');
        const matid = kit.createAccessor()
          .setType('SCALAR')
          .setArray(new Float32Array(position.getCount()).fill(0));
        prim.setAttribute('_MATID', matid);
      }
    }
  }

  const meshopt = kit.createExtension(EXTMeshoptCompression);
  meshopt.setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.EXT_meshopt });
  await kit.transform(weld(), quantize({ mode: 'auto', quantizePosition: 14 }), dedup());

  fs.mkdirSync(path.join(MOD, 'overlay', 'models', 'game', 'city'), { recursive: true });
  await io.write(path.join(MOD, 'overlay', 'models', 'game', 'city', 'kit.glb'), kit);
  console.log('merged kit.glb written →', path.join(MOD, 'overlay/models/game/city/kit.glb'));

  // kit.json overlay: captured kit.json + the tower entries.
  const kitJson = JSON.parse(fs.readFileSync('captures/live/models/game/city/kit.json', 'utf8'));
  const entries = ENTRIES
    ? JSON.parse(fs.readFileSync(ENTRIES, 'utf8'))
    : [{
        name: 'twr_cube', source: 'twr_cube', width: 30, depth: 30, height: 30,
        hull: [[-15, 0, -15, 15, 15, 15]],
        lods: [{ node: 'twr_cube', tris: 12 }, { node: 'twr_cube_lod1', tris: 12 }, { node: 'twr_cube_lod2', tris: 12 }],
      }];
  for (const e of entries) kitJson.towers.push(e);
  fs.writeFileSync(path.join(MOD, 'overlay', 'models', 'game', 'city', 'kit.json'), JSON.stringify(kitJson, null, 1));
  console.log('kit.json overlay written (towers:', kitJson.towers.length + ')');
}

main().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
