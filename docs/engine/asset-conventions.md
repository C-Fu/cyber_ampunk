# Asset Conventions — Captured City Kit Profile

Measured from `captures/live/models/game/city/kit.glb` + `kit.json` (generated 2026-11-23 by tools/convention-profile.js).

## Format conventions

- **Compression:** EXT_meshopt_compression + KHR_mesh_quantization (both *required*). Generator: glTF-Transform v4.5.0. Kit-bound assets follow this (NOT Draco — Draco is the car-rig convention).
- **Counts:** 237 nodes / 235 meshes / 1 material(s) / 0 images.

## Node naming

- Base names: `bld_NN`, `twr_NN` style (index-suffixed); kit.json cross-references by these names.
- LOD levels: `<name>_lod1`, `<name>_lod2` — 158 of 237 nodes carry LOD suffixes (max 3 levels per asset).

## LOD tri budgets (measured)

| Level | min | median | max | n |
|---|---|---|---|---|
| lod0 | 90 | 2608 | 27680 | 79 |
| lod1 | 26 | 1039 | 13892 | 79 |
| lod2 | 4 | 207 | 1340 | 79 |

**Lint budget rule:** lod0 ≤ 27680 tris (captured max); each successive LOD strictly fewer tris.

## Materials

The kit uses a single shared material (the plaster palette system): []. New kit-bound geometry ships WITHOUT materials — palette entries come from kit.json.

## Kit.json entry shapes

- buildings/towers: hull (local AABB box list) REQUIRED; props/signs: no hull.
- lods arrays map node names to tri counts; node names must exist in kit.glb.

## Lint rules (enforced by `toolkit lintglb`)

1. Node naming: `^(bld|twr|sign)_` prefix (+ optional `_lod[12]` suffix) for kit-bound assets.
2. LOD structure: ≤3 levels per base name; strictly descending tris.
3. Material count: ≤1 (shared palette system).
4. Extensions (kit-bound): must include EXT_meshopt_compression + KHR_mesh_quantization after the compress stage.
