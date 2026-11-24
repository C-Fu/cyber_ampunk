// Merge an optimized authored GLB into a copy of the captured kit (gate A prep):
// append nodes/meshes via @gltf-transform, re-optimize, and write the cube-gate
// mod directory (kit.glb + kit.json + map.json overlays).
// Usage: node tools/merge-into-kit.js
const fs = require('node:fs');
const path = require('node:path');
const { NodeIO } = require('@gltf-transform/core');
const { KHRMeshQuantization, EXTMeshoptCompression } = require('@gltf-transform/extensions');
const { weld, quantize, mergeDocuments, dedup } = require('@gltf-transform/functions');
const { MeshoptEncoder, MeshoptDecoder } = require('meshoptimizer');

const MOD = 'mods/cube-gate';
const CUBE = 'assets-src/unit-cube/twr_cube.opt.glb';

async function main() {
  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;

  const io = new NodeIO()
    .registerExtensions([KHRMeshQuantization, EXTMeshoptCompression])
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

  const kit = await io.read('captures/live/models/game/city/kit.glb');
  const cube = await io.read(CUBE);

  // mergeDocuments appends the source's properties into the target document.
  mergeDocuments(kit, cube);

  // The game builds kit geometries by traversing the loaded SCENE (vj: scene
  // .traverse, matching mesh names). mergeDocuments adds nodes to the document
  // and links them into the source's scene — merge the cube's SCENE in too.
  // mergeDocuments(kit, cube) merges root-level properties; scene children come
  // from the cube's own scene. Re-attach cube nodes to the kit's scene via the
  // merged document (the nodes now belong to kit's graph).
  const scene = kit.getRoot().listScenes()[0];
  const cubeScene = cube.getRoot().getDefaultScene();
  if (cubeScene) {
    for (const node of [...cubeScene.listChildren()]) {
      // After mergeDocuments, the equivalent merged node exists in kit's graph;
      // find it by name (mergeDocuments preserves names).
      const merged = kit.getRoot().listNodes().find((n) => n.getName() === node.getName() && !n.getParentNode());
      if (merged) scene.addChild(merged);
    }
  }

  // The merge leaves two buffers (kit's + cube's); GLB requires one. dedup()
  // handles the consolidation; verify and force a single buffer if it didn't.
  const root = kit.getRoot();
  if (root.listBuffers().length > 1) {
    // Manual fallback: allocate one buffer and point all accessors at it.
    const [keep, ...rest] = root.listBuffers();
    for (const accessor of root.listAccessors()) {
      if (accessor.getBuffer() && accessor.getBuffer() !== keep) accessor.setBuffer(keep);
    }
    for (const b of rest) b.dispose();
  }

  // Kit convention: every mesh primitive references the shared material (index 0)
  // — the game's city material system groups geometry through it. The Blender
  // export ships without materials; attach the kit's material to the cube meshes.
  const kitMaterial = root.listMaterials()[0];
  if (kitMaterial) {
    for (const mesh of root.listMeshes()) {
      if (/twr_cube/.test(mesh.getName())) {
        for (const prim of mesh.listPrimitives()) {
          if (prim.getMaterial() === null) prim.setMaterial(kitMaterial);
        }
      }
    }
  }

  // Ej (the game's geometry processor) requires a _MATID vertex attribute — the
  // palette material index per vertex (stock kit meshes all carry it). Add zeros
  // (palette material 0) sized to each cube primitive's POSITION count.
  for (const mesh of root.listMeshes()) {
    if (!/twr_cube/.test(mesh.getName())) continue;
    for (const prim of mesh.listPrimitives()) {
      if (prim.getAttribute('_MATID')) continue;
      const position = prim.getAttribute('POSITION');
      const matid = kit.createAccessor()
        .setType('SCALAR')
        .setArray(new Float32Array(position.getCount()).fill(0));
      prim.setAttribute('_MATID', matid);
    }
  }

  // Re-optimize the merged doc (no join — preserve one-mesh-per-node) + dedup
  // (deduplicates buffers/accessors — collapses the merge's two buffers into one;
  // the game's loader expects a single-buffer GLB like the captured kit).
  const meshopt = kit.createExtension(EXTMeshoptCompression);
  meshopt.setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.EXT_meshopt });
  await kit.transform(weld(), quantize({ mode: 'auto', quantizePosition: 14 }), dedup());

  fs.mkdirSync(path.join(MOD, 'overlay', 'models', 'game', 'city'), { recursive: true });
  fs.mkdirSync(path.join(MOD, 'overlay', 'maps', 'metro'), { recursive: true });
  await io.write(path.join(MOD, 'overlay', 'models', 'game', 'city', 'kit.glb'), kit);
  console.log('merged kit.glb written');

  // kit.json overlay: captured kit.json + twr_cube tower entry.
  const kitJson = JSON.parse(fs.readFileSync('captures/live/models/game/city/kit.json', 'utf8'));
  const size = 30; // meters, matches the Blender export
  const h = size / 2;
  kitJson.towers.push({
    name: 'twr_cube',
    source: 'twr_cube',
    width: size,
    depth: size,
    height: size,
    hull: [[-h, 0, -h, h, h, h]],
    lods: [
      { node: 'twr_cube', tris: 12 },
      { node: 'twr_cube_lod1', tris: 12 },
      { node: 'twr_cube_lod2', tris: 12 },
    ],
  });
  fs.writeFileSync(path.join(MOD, 'overlay', 'models', 'game', 'city', 'kit.json'), JSON.stringify(kitJson, null, 1));
  console.log('kit.json overlay written (towers:', kitJson.towers.length + ')');

  // map.json overlay: landmarks reference twr_cube; place near spawn (~60m north).
  const map = JSON.parse(fs.readFileSync('captures/live/maps/metro/map.json', 'utf8'));
  map.landmarks.assets.push('twr_cube');
  const assetIdx = map.landmarks.assets.length - 1;
  map.landmarks.placements.push(assetIdx, -84, 0, -458, 1, 0); // stride 6: [idx, x, yOff, z, scale, rotY]
  fs.writeFileSync(path.join(MOD, 'overlay', 'maps', 'metro', 'map.json'), JSON.stringify(map));
  console.log('map.json overlay written (landmark assets:', map.landmarks.assets.join(',') + ')');

  // mod.json
  fs.writeFileSync(path.join(MOD, 'mod.json'), JSON.stringify({ name: 'cube-gate', version: '0.1.0' }, null, 2) + '\n');
  console.log('mod.json written');
}

main().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
