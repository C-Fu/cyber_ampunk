---
phase: 05
slug: blender-asset-pipeline-round-trip-first
status: passed
verified_at: 2026-11-24
score: 6/6
covered_files:
  - toolkit/lib/lintglb.js
  - toolkit/lib/extract.js
  - tools/convention-profile.js
  - tools/blender-export.py
  - tools/compress-glb.js
  - tools/encode-ktx2.js
  - tools/decode-validate.js
  - tools/merge-into-kit.js
  - tools/run-roundtrip-gates.js
  - docs/engine/asset-conventions.md
  - tools/blender-export-checklist.md
  - mods/cube-gate/mod.json
  - mods/cube-gate/overlay/models/game/city/kit.json
  - mods/cube-gate/overlay/maps/metro/map.json
  - mods/kit-gate/mod.json
covered_digest: v4:sha256:6b702585be3d329dd0375a0150870ee8bff8832647b7793f9dafedef6917b82f
---

# Phase 5 Verification — Goal Achievement

**Status: PASSED — 6/6 goal criteria verified.** All gates re-run fresh during
verification (lint/selftests, compress, decode, both round-trip gates).

## Goal criteria vs evidence

| # | Goal criterion (ROADMAP Phase 5) | Evidence | Verified |
|---|---|---|---|
| 1 | GLB inspection reports node names, LODs, materials, texture slots for kit.glb and a vehicle rig | extract on kit.glb (237 nodes, 158 LOD, materials + texture slots) and quadra_rig.glb (9 materials, 8 with texture slots incl. pbrMetallicRoughness.baseColor) | ✓ |
| 2 | Unit cube authored in Blender at a known map coordinate visible in-game (gate A) | mods/cube-gate deployed; verify boot PASS + drive PASS with screenshots; [metro] log confirms tower entry constructed | ✓ |
| 3 | kit.glb round-trips through the pipeline, repacks, boots identically (gate B) | mods/kit-gate (re-compressed kit) verify boot PASS all markers; structural 237/235 preserved | ✓ |
| 4 | Pipeline output decodes offline with pinned transcoders, matches plaster-triple conventions (ETC1S, sRGB/linear) | decode-validate: game's pinned basis_transcoder.wasm TRANSCODES both the captured plaster control AND the newly encoded ETC1S KTX2; new KTX2 header = vkFormat 0 + scheme 1 | ✓ |
| 5 | Convention validators reject violating assets | lintglb: kit.glb clean; selftest rejects bad-name (Cube), 4-LOD, missing-extensions cases at named paths | ✓ |
| 6 | (ASSET-02) documented Blender export convention; GLBs pass offline decode validation | tools/blender-export-checklist.md + headless export script; cube GLB exports convention-named nodes (twr_cube, _lod1, _lod2) meters/+Y-up, passes lint after compression; pinned-decoder validated | ✓ |

## Requirement coverage

ASSET-01 → 05-01 ✓ | ASSET-02 → 05-02+05-03 ✓ | ASSET-03 → 05-03 (meshopt per kit data + ETC1S KTX2 + pinned-decoder validation; REQUIREMENTS wording gets a precision note at milestone completion — kit is meshopt, Draco is the rig convention) ✓ | ASSET-04 → 05-04 gate A ✓ | ASSET-05 → 05-04 gate B ✓ | ASSET-06 → 05-01 lintglb ✓

## Gates re-run fresh (all green)

- lintglb kit.glb clean + selftest 3/3; extract materials/slots on kit+rig
- compress: cube → meshopt+quantization extensions, lints clean
- kit round-trip: 237 nodes / 235 meshes preserved structurally, lints clean
- decode-validate: plaster control + new ETC1S KTX2 transcode via pinned basis transcoder
- Gate runner: gate A boot+drive PASS, gate B boot PASS, capture 332/332 pristine

## human_verification

None — all behaviors automated (gates run through the real game via toolkit verify).

## Notes

- The compression-convention discrepancy (REQUIREMENTS said Draco; the kit is meshopt) was resolved from data and is recorded in 05-CONTEXT (data wins; milestone-completion will annotate the requirement wording).
- The three merge requirements (scene linkage, material index, _MATID attribute) are documented in 05-04-SUMMARY as Phase 6's landmark-authoring contract.
- ktx2tools (KTX-Tools 4.4.0) functionally proven: ETC1S encode + pinned-decoder transcode.
