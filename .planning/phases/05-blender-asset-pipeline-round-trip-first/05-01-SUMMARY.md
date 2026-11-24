# Plan 05-01 Summary: GLB Inspection + Convention Profile + lintglb

**Status:** COMPLETE
**Commits:** 1dd171a, a836764
**Wave:** 1

## What was built
- `tools/convention-profile.js` + `docs/engine/asset-conventions.md` — measured kit profile: 237 nodes (158 LOD-suffixed), naming patterns, LOD tri budgets (lod0 max 27,680; 79 assets per level), 1 shared material, meshopt+quantization extensions
- `toolkit lintglb` verb (`toolkit/lib/lintglb.js`) — naming pattern, LOD structure (≤3, non-increasing tris), material count, required extensions; built-in selftest (bad-name, 4-LOD, missing-extensions)
- extract.js GLB branch extended: materials + texture slots (recursing into pbrMetallicRoughness sub-objects)

## Verification
- kit.glb lints clean (0 issues); selftest 3/3 negatives rejected
- extract reports materials/texture slots on kit.glb and quadra_rig.glb (8/9 rig materials carry slots)

## Data-driven rule correction
First draft required strictly-decreasing LOD tris; the captured kit reuses meshes across 10 LOD pairs (equal counts) — rule corrected to non-increasing (increases rejected).
