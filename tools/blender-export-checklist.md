# Blender Export Checklist — Kit-Bound Assets

Follow this when authoring landmark/kit geometry in Blender for the pipeline.

## Units & orientation

- **Meters.** Scene unit system METRIC, scale 1.0 (the export script sets this).
- **+Y-up.** Blender is +Z-up; the glTF exporter converts to +Y-up (`export_yup=True`).
- **Apply all transforms** before export (`export_apply=True` in the script; or Ctrl+A in the UI) — baked transforms, no node-level scale surprises.

## Node naming (kit convention)

- Base names: `twr_XX` (towers/landmarks), `bld_XX` (buildings), `sign_XX` — index-suffixed.
- LOD levels: `<name>_lod1`, `<name>_lod2` (max 3 levels; **non-increasing** tri counts — equal is fine, the captured kit reuses meshes across LOD pairs).
- kit.json's `lods[].node` entries must match these names exactly.

## Geometry

- Tri budget: lod0 ≤ 27,680 tris (captured kit max — see docs/engine/asset-conventions.md for median guidance).
- **No materials** for kit-bound geometry — the city uses the shared palette system; material properties come from the kit.json entry (`palette` array).
- Hull (physics collider) is a kit.json concern, not a Blender concern: local-space AABB box list, covering the geometry footprint.

## Export

- GLB binary format, `use_selection=False` (script exports the whole cleaned scene), `export_materials="NONE"`.
- Command: `blender --background --python tools/blender-export.py -- --name twr_XX --size <meters> --out <path>.glb`

## After export (pipeline continuation)

1. gltf-transform stage: `node tools/compress-glb.js <raw.glb> <optimized.glb>` — meshopt + quantization (kit conventions).
2. `node tools/merge-into-kit.js` — append into a copied kit.glb + kit.json entry.
3. `node toolkit/index.js validate <kit.json>` + `lintglb <kit.glb>` — schema + convention gates.
4. `node toolkit/index.js deploy <mod> <build>` + `verify <build>` — in-game proof.

## Textures (when needed)

- KTX2 ETC1S via `node tools/encode-ktx2.js` (sRGB for color maps, Non-Color/linear for normal+ORM) — matches the captured plaster triple.
