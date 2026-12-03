# Plan 05-03 Summary: Compression Stage + KTX2 + Pinned-Decoder Validation

**Status:** COMPLETE
**Commits:** 8c7ee2d (+ fixes folded into 05-04 commit)
**Wave:** 2

## What was built
- `tools/compress-glb.js` — @gltf-transform meshopt+quantize stage (weld, quantize, write-time EXT_meshopt_compression encoding via MeshoptEncoder; --decompress mode). Uses @gltf-transform/core+extensions+functions + meshoptimizer (the library that generated kit.glb — provenance from the artifact's generator string).
- `tools/encode-ktx2.js` — ktx2tools (KTX-Tools 4.4.0) toktx wrapper: ETC1S (--bcmp), oetf srgb/linear, genmipmap (modern flag names; KTX 4.x outfile-first arg order)
- `tools/decode-validate.js` — offline decode validation with the game's PINNED basis_transcoder.wasm (BASIS factory + initializeBasis + KTX2File(bytes) — the game's own usage pattern)

## Verification
- Compressed cube: EXT_meshopt_compression + KHR_mesh_quantization present, lints clean (4,468 → 2,588 bytes)
- Kit round-trip: decompress→re-compress preserves 237 nodes / 235 meshes (builds/kit-roundtrip.glb), lints clean
- Pinned decoder transcodes BOTH the captured plaster control (1024×1024, 11 levels) AND the newly encoded ETC1S KTX2 (128×128, 8 levels)

## Execution discoveries
- join() must NOT be applied — it merges meshes and destroys the kit's one-mesh-per-node LOD structure (found via the kit round-trip: 237→2 nodes)
- toktx 4.4 uses outfile-first argument order and modern flags (--assign_oetf, --genmipmap)
- The game's BASIS wrapper needs locateFile + initializeBasis + KTX2File(bytes) construction
