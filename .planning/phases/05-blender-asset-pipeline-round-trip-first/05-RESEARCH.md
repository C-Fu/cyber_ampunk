# Phase 5 Research — Blender / Asset Pipeline

**Date:** 2026-11-24
**Mode:** smart-discuss autonomous research (inline, researcher role).

## 1. Environment [VERIFIED this session]

- Blender 5.2.3 LTS at `C:/Program Files/Blender Foundation/Blender 5.2/blender.exe` — headless via `blender --background --python <script.py> <args>`; `--version` probed OK.
- `@gltf-transform/cli` 4.5.1 on npm — matches kit.glb's generator (glTF-Transform v4.5.0) exactly. CLI: `gltf-transform optimize <in> <out> --compress meshopt --quantize ...` (verify exact flags at execution).
- `ktx2tools` npm 1.1.0 (wraps KTX-Tools 4.4.0 binaries) — provides toktx. [ASSUMED] until functional proof; fallback: gltf-transform texture pipeline or manual KTX-Tools.
- Game's pinned decoders for offline validation: `captures/live/libs/basis/basis_transcoder.wasm` (Basis/KTX2), `libs/draco/draco_decoder.wasm`.

## 2. Captured conventions [VERIFIED: header/JSON parses this session]

- kit.glb: 9,408,404 bytes; extensions EXT_meshopt_compression + KHR_mesh_quantization (both required); 237 nodes (158 with `lod` in name: `<name>`, `<name>_lod1`, `<name>_lod2`); 235 meshes; 1 material; glTF-Transform v4.5.0 generator. NOT Draco — Draco is the car-rig convention (quadra_rig: KHR_draco_mesh_compression).
- plaster KTX2 triple: ETC1S (vkFormat 0 + supercompressionScheme 1 = BasisLZ), 1024×1024, 11 mip levels, ~6.9 KB (heavily compressed); color = sRGB, normal/ORM = Non-Color; anisotropy 4, repeat wrap.
- kit.json: buildings/towers carry hull boxes; props/signs don't; lods node names must exist in kit.glb; palette texture flag 0|1 (plaster on/off).

## 3. Pipeline shape

```
Blender authoring (meters, +Y-up, named nodes <name>{,_lod1,_lod2})
  → blender --background --python tools/blender-export.py  → raw .glb
  → gltf-transform optimize (meshopt + quantization, matching kit settings) → compressed .glb
  → (textures when needed: toktx ETC1S encode → KTX2, sRGB/Non-Color per map type)
  → merge into a COPY of kit.glb (new tower entry: node + geometry) + kit.json entry
  → toolkit validate (kit.json schema) + toolkit lintglb (conventions)
  → toolkit deploy (overlay: kit.glb, kit.json, map.json with landmark placement)
  → toolkit verify --scenario boot (marker: map loads, [metro] logs with the new tower count)
```

- GLB merge: gltf-transform CLI can merge documents? The safest merge is script-level: load kit.glb + authored.glb as glTF-Transform Document objects (Node API via @gltf-transform/core + @gltf-transform/extensions), append the new node+mesh+material, re-optimize, write. That means adding @gltf-transform/core as an npm dep (v4.5.x, matching the generator) — justified: it IS the tool that wrote the kit.
- Unit cube gate: 1m cube at a known map coordinate (pick something visible from spawn, e.g. near spawn road), twr_cube entry with hull + lods (single mesh can serve all 3 LODs for a cube).

## 4. Offline decode validation [VERIFIED feasibility]

- basis_transcoder.wasm: instantiate via Node's WebAssembly API, feed the newly encoded KTX2 file bytes, assert transcode succeeds to a target format (ETC1S → e.g. BC7/RGBA32 via the JS wrapper captures/live/libs/basis/basis_transcoder.js — it exposes the Module API). This proves the game's pinned decoder accepts the new texture before any browser run.
- For meshopt: the game uses three's EXT_meshopt_compression decoder (bundle-internal) — offline validation = gltf-transform can re-read/validate the optimized GLB (its own decoder is the same meshoptimizer library three.js uses).

## 5. Round-trip gates

- Gate A (unit cube): deploy overlay with modified kit + map.json landmarks entry → `toolkit verify builds/cube-gate --scenario boot` PASS with markers (the [metro] log now includes the cube in towers count); plus drive scenario to pass the cube location (screenshot evidence).
- Gate B (kit round-trip): decompress captured kit.glb (gltf-transform optimize without compression → plain GLB), re-optimize with the pipeline settings, deploy as overlay (byte-different but convention-identical), verify boot — game boots identically (markers true). This proves the pipeline's re-encode is load-compatible, not byte-identical (byte-identity is impossible through re-compression; the gate is behavioral).

## 6. Convention validators (lintglb)

Checks: node naming (`^(bld|twr|sign|prop)_` + optional `_lod[12]`), LOD count ≤ 3 with descending tris, hull presence (kit.json side), tri budget (captured kit stats: compute max/median tris per LOD level from kit.glb at execution; enforce budget = captured max), material count ≤ small (kit uses 1 shared material), extensions exactly {EXT_meshopt_compression, KHR_mesh_quantization} for kit-bound GLBs. Output: {ok, issues:[{path, message}]}.

## 7. Validation Architecture (Dimension 8)

| Deliverable | Validation | Signal |
|---|---|---|
| GLB inspection (ASSET-01) | toolkit extract already reports; extend with materials/texture slots | extract output fields |
| Blender export script | headless run produces glb with named nodes | glb node names match |
| gltf-transform stage | optimized glb has the two extensions + smaller size | extension check |
| KTX2 encode + offline decode | basis_transcoder.wasm transcodes new KTX2 | transcode OK |
| lintglb | valid kit passes; violations rejected with paths | issues arrays |
| Gate A | deploy + verify boot (markers) + screenshot | verdict PASS |
| Gate B | kit round-trip deploy + verify boot | verdict PASS |
| capture pristine | check-capture after all overlays | exit 0 |

## 8. Pitfalls

- Blender 5.x Python API: glTF exporter via bpy.ops.export_scene.gltf with check_annotation=True defaults; export settings (export_format='GLB', export_yup=True default, use_selection).
- gltf-transform CLI flag names differ across minor versions — verify with --help at execution; prefer the Node API (@gltf-transform/core) for the merge step for determinism.
- ktx2tools' toktx binary path on Windows npm — verify ETC1S flags (--bcmp) at execution.
- The cube must be placed where the camera can see it in the drive path (near spawn: map spawn position [-84.074, -518]).
- Kit merge must preserve node/mesh indices for existing entries — kit.json lods reference node NAMES, so only append; never reorder.

## 9. Confidence

- Environment + conventions: HIGH (probed).
- Pipeline steps (export/optimize/merge): MEDIUM-HIGH (tools proven available; exact flags verified at execution).
- ktx2tools: ASSUMED → functional gate.
