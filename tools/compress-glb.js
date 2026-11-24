// gltf-transform compress stage: optimize an authored GLB to the captured kit's
// conventions (meshopt compression + quantization). Also --decompress mode for
// the kit round-trip proof. Uses @gltf-transform — the library that generated kit.glb.
// Usage: node tools/compress-glb.js <in.glb> <out.glb> [--decompress]
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const { NodeIO } = require('@gltf-transform/core');
const { KHRMeshQuantization, EXTMeshoptCompression } = require('@gltf-transform/extensions');
const { weld, join, quantize } = require('@gltf-transform/functions');
const { MeshoptEncoder, MeshoptDecoder } = require('meshoptimizer');

async function main() {
  const [inPath, outPath] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const decompress = process.argv.includes('--decompress');
  if (!inPath || !outPath) {
    console.error('usage: node tools/compress-glb.js <in.glb> <out.glb> [--decompress]');
    process.exit(2);
  }

  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;

  const io = new NodeIO()
    .registerExtensions([KHRMeshQuantization, EXTMeshoptCompression])
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(inPath);

  if (decompress) {
    doc.getRoot().listExtensionsUsed().forEach((e) => {
      if (e.extensionName === 'EXT_meshopt_compression') e.dispose();
    });
    fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
    await io.write(outPath, doc);
    console.log(`decompressed: ${outPath}`);
    return;
  }

  // Compress: weld + quantize (KHR_mesh_quantization) + meshopt encoding.
  // NOTE: join() is deliberately NOT applied — it merges meshes and destroys
  // the kit's one-mesh-per-node LOD structure (proven by the kit round-trip).
  const meshopt = doc.createExtension(EXTMeshoptCompression);
  meshopt.setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.EXT_meshopt });
  await doc.transform(weld(), quantize({ mode: 'auto', quantizePosition: 14 }));

  fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
  await io.write(outPath, doc);

  const inBytes = fs.statSync(inPath).size;
  const outBytes = fs.statSync(outPath).size;
  console.log(`compressed: ${outPath} (${inBytes} → ${outBytes} bytes)`);
}

main().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
