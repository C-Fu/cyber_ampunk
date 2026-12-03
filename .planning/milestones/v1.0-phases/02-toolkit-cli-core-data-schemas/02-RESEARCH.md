# Phase 2 Research — Toolkit CLI Core & Data Schemas

**Date:** 2026-11-24
**Mode:** smart-discuss autonomous research (inline, researcher role contract). In-repo claims verified by direct probes this session.

## 1. GLB structure (for `toolkit extract`) [VERIFIED: probed kit.glb + quadra_rig.glb]

- GLB container: 12-byte header (magic `glTF`, version 2, total length), then chunks — JSON chunk (type 0x4E4F534A) + BIN chunk (0x004E4942). Parsing the JSON chunk requires only a DataView + one JSON.parse — no library needed for a *summary*.
- kit.glb: 9,408,404 bytes total; 237 nodes (158 LOD-named: `bld_00`, `bld_00_lod1`, `bld_00_lod2`…), 235 meshes, 1 material, extensions `EXT_meshopt_compression` + `KHR_mesh_quantization` (both required). Generator: glTF-Transform v4.5.0.
- quadra_rig.glb: 5 meshes, 25 nodes, 9 materials, extensions include `KHR_draco_mesh_compression` (car rigs are Draco-compressed, kit is meshopt — important asymmetry for Phase 5).
- Extract summary shape: {format: 'glb', bytes, gltf: {version, generator, counts...}, extensions, nodeNames sample, lodNodes count, materials count}. Everything derivable from the JSON chunk alone.

## 2. Bundle extract [VERIFIED]

- `captures/live/assets/index-BF0aHqAk.js`: 2,028,859 bytes. Extract summary = {format:'bundle', bytes, version marker (regex /3\.\d+\.\d+/ first hit), chunk references (other files in assets/), feature flags observed (so.missions/ve.missions pattern), counts of known asset path templates}. Regex approach proven by tools/extract-live-assets.js.
- Map data extract: load JSON, report top-level keys, counts per array, strides (already proven in Phase 1's validate/roundtrip scripts).

## 3. Data schemas (strictly data-driven, per CONTEXT) [VERIFIED: probed all 5 files]

- missions.json: array of 17; keys id/name/icon/tier(1-3)/from(pops|lux|fuse|rio|nyx)/brief/text/start[2]/route[[x,z]…]/rules — rules keys observed across all 17: pace, slack, drift, time, zone, damage, crashes, minSpeed, topSpeed, noNitro, smash, chain (rules objects carry subsets; not all keys on every mission).
- races.json: array of 23; keys icon/from/race/id/name/tier/brief/start/route/rules (rules = subset of pace/slack only).
- sigils.json: array of 54; keys id/icon/name/color(#hex)/lore/anchor[x,z].
- playlist.json: {station: string, license: string, tracks: [{display, title, artist, file, duration, page}]}, 15 tracks.
- voice/manifest.json: {lines: {"<fnvhash>": {dur: number, v: string}}}, 155 entries.
- Validation approach: zod-first per file, same pattern as Phase 1 (map-schema.js); each schema module exports the zod schema; one validator script loads each captured original + in-memory negative cases. Emit JSON Schema artifacts to schemas/.

## 4. Deploy/overlay mechanics [VERIFIED: fs.cpSync availability in Node 24]

- `fs.cpSync(src, dst, {recursive: true})` copies 332 files/124 MB in seconds (Phase 1 selftest used it for full-copy negative tests — measured fast).
- Overlay = directory tree whose relative paths mirror captures/live/; deploy = copy capture → builds/<name>/ then apply overlay (copy overlay files over, creating dirs as needed). Pristine capture never written to — guard with check-capture.js after deploy (doctor does this).
- builds/ must be gitignored.
- serve: generalize tools/serve.mjs (root + port args already exist there — the toolkit version just adds deploy-dir default resolution and the JSON output contract for startup).

## 5. Doctor checks [VERIFIED: probed environment]

- Capture hash check: reuse tools/check-capture.js logic (or exec it) — exit 0 = pristine.
- Schema coverage: list schemas/ vs the required set {map, kit, missions, races, sigils, playlist, voice}.
- Decoder presence: captures/live/libs/draco/draco_decoder.wasm, libs/basis/basis_transcoder.wasm, assets/draco_decoder-fzg4nYZr.js — all 3 verified present.
- Browser availability: probe well-known Chrome/Edge paths (C:/Program Files/...). Chrome + Edge both found this session.

## 6. Validation Architecture (Dimension 8)

| Deliverable | Validation | Signal |
|---|---|---|
| CLI skeleton + JSON output contract | run `node toolkit/index.js doctor` etc., parse stdout as JSON, assert `ok` field | exit 0 + valid JSON |
| extract (bundle/GLB/map) | run extract on 3 files, assert structured fields (counts > 0) | JSON payload assertions |
| validate | validate captured originals (all pass) + broken file (field-level error with path) | negative case rejected at named path |
| pack + deploy | deploy a test overlay, assert file landed in builds/<name>/, capture still hash-identical | check-capture exit 0 + file exists |
| serve | start server on a port, curl an index + a map file, kill | HTTP 200s |
| 5 data schemas | validate all 5 captured originals, zero errors; negative cases rejected | validator exit 0 |
| doctor | run doctor with/without deliberate issues | JSON report fields populated |

## 7. Pitfalls

- CLI stdout purity: any stray console.log breaks JSON parsing (MCP Phase 4 wraps it) — all logging to stderr; stdout gets exactly one JSON.stringify.
- Windows path separators in overlay manifests — normalize to forward slashes (Phase 1 manifest pattern).
- serve port conflicts — default 8766+ or fail cleanly with a JSON error.
- zod install already done (Phase 1); no new dependencies needed this phase. playwright-core already a devDependency for Phase 3+.
- The pack verb needs a defined mod-directory layout: propose mods/<name>/ containing an `overlay/` tree + optional `mod.json` manifest {name, version, files}. Keep it minimal — Phase 6 will exercise it at scale.

## 8. Confidence

- GLB/bundle/data-shape probes: HIGH (direct).
- cpSync deploy performance: HIGH (used in Phase 1 selftest).
- Overlay layout proposal: MEDIUM (design choice, validated by Phase 6 use).
