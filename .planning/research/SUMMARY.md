# Project Research Summary

**Project:** cyber-ampunk — Reverse-engineering + modding the "Threejs-Punk Drive" captured build; Ampang/KLCC map mod (v1) loading in the unmodified captured game
**Domain:** Game reverse-engineering + modding toolchain (Node CLI core, MCP server, Blender→glTF/KTX2 asset pipeline, data-driven map mods)
**Researched:** 2026-11-24
**Confidence:** HIGH (stack/architecture/pitfalls grounded in local capture evidence + primary docs; feature landscape MEDIUM via comparable modding MCPs)

## Executive Summary

This project is a modding toolchain built around an immutable, captured Three.js/WebGPU game: a Node CLI core plus thin MCP server for agent-driven workflows, a Blender→gltf-transform→toktx asset pipeline matching the game's exact pinned conventions (Draco GLBs, KTX2/Basis textures, kit.json node-name coupling), and a content deliverable — an Ampang/KLCC cyberpunk map driven by `map.json`/`kit.json` data mods that load in the byte-identical captured build. Experts solving this class of problem (STS2, DayZ modding MCPs) all converge on the same loop: inspect/extract → generate → build/pack → deploy → boot-and-verify with a structured pass/fail verdict. The recommended approach mirrors that loop, with the workspace's already-proven Playwright/CDP boot→drive verification promoted to the universal gate.

The key architectural decisions are forced by hard constraints: (1) the bundle is never patched — mods are path-identical overlays (`mods/<name>/overlay/` mirroring `captures/live/`), deployed only into generated copies, never the pristine baseline; (2) the MCP server is thin (~10–15 tools) over a CLI core that owns all logic, stateless, returning paths/summaries instead of binaries; (3) zod is the single schema source emitting both MCP tool schemas and the JSON Schemas for mod formats; (4) the pipeline is staged and manifest-driven (blend → GLB → draco+KTX2 → validate → pack → deploy → verify), so every stage is re-runnable.

The dominant risks are all "looks done but isn't" traps: the game's compact flat-array `map.json` format (6-float placement strides, kit-name indices) silently ignores idiomatic JSON; kit.glb is Draco-compressed and node-name-coupled to kit.json (LOD naming, authoritative `hull` colliders); KTX2 texture conventions (ETC1S sRGB color vs linear normal/ORM, mips, pinned transcoder) break invisibly; Blender unit/axis/colorspace defaults corrupt placement; three distinct `bounds` fields in map.json desync minimap/GPS. Each is addressed by a schema-first, round-trip-first phase gate derived in "Implications for Roadmap" below.

## Key Findings

### Recommended Stack

Full detail: [STACK.md](./STACK.md). One new tooling package at repo root (none exists today); existing `tools/` scripts migrate into the CLI core.

**Core technologies:**
- **Node.js 22 LTS** — required by webcrack 2.16.0; one runtime for CLI + MCP server
- **webcrack 2.16.0** — deobfuscate/minify-reverse `index-BF0aHqAk.js`; `mappings` API survives bundle rebuilds; regex scripts kept for quick JSON-literal extraction
- **@gltf-transform 4.5.1 + toktx (KTX-Software 4.4)** — inspect/validate/Draco/KTX2 all game GLBs; toktx must be on PATH (native, not npm)
- **@modelcontextprotocol/sdk ^1.32 + zod ^4** — thin stdio MCP server; zod-to-json-schema emits mod-format JSON Schemas from the same definitions
- **Blender 5.x (headless `--background --python`)** — landmark authoring; **never exports KTX2 directly** (pipeline is Blender → PNG GLB → gltf-transform → toktx)
- **three@0.185.1 pinned in analysis tooling only** — must mirror game version; never upgrade independently

**Critical constraints:** no meshopt-compressed assets (no decoder chunk in the live build), no WebP textures in GLBs; Draco + ETC1S/UASTC KTX2 exactly matching captured conventions.

### Expected Features

Full detail: [FEATURES.md](./FEATURES.md). Grounded in two proven game-modding MCPs (Slay the Spire 2: 151 tools with live inspection/playtesting; DayZ: structured boot verdicts, Blender pipeline tool).

**Must have (table stakes):**
- CLI verbs: `extract`, `validate`, `pack`, `serve`, `verify`, `diff`, `doctor` — the pipeline spine
- JSON Schemas for map.json + kit.json first (missions/races/sigils/playlist/voice follow)
- MCP server with ~7 table-stakes tools: list_assets, get_asset_info, validate_data, pack_deploy, verify_boot, read_extracted_data, get_modding_guide
- Blender inspect + export conventions matching captured GLBs (Draco, node naming, LODs)
- Map v1 content: map.json + kit placement + KLCC Twin Towers + colliders + regenerated minimap/landuse + end-to-end verify

**Should have (differentiators):**
- Structured PASS/FAIL verify verdicts with screenshot artifacts (cheap, huge agent UX gain)
- In-browser map previewer (renders map.json + kit.glb without booting the game)
- `place_landmark` MCP tool; OSM-derived Ampang street layout; hash-drift audit for docs staleness

**Defer (v2+):**
- Missions/races/voice content for the new map; vehicle/livery mods
- AI photo→landmark mesh generation; CDP live scene inspection
- Public mod distribution (legal constraint); 150+ fine-grained MCP tools (anti-feature)

### Architecture Approach

Full detail: [ARCHITECTURE.md](./ARCHITECTURE.md). Four layers: agents → thin MCP server → CLI core (all logic, zero MCP deps) → staged asset pipeline → data. The invariant that shapes everything: **`captures/live/` is a read-only pristine baseline**; mods are authored in `mods/ampang-map/` with `src/` (Blends/PNGs), `dist/` (packed GLB/KTX2), and `overlay/` (paths exactly mirroring `captures/live/`), deployed only to generated build copies with a manifest.

**Major components:**
1. **Toolkit CLI core** (`extract | validate | pack | deploy | serve | verify`) — pure Node, owns every operation once; manifests make each stage resumable
2. **MCP server** — one tool per CLI verb (≤15, verb-prefixed), stateless with explicit handles (`{pid, url}`), resources (read-only) for schemas/docs/manifests; stderr-only logging
3. **Asset pipeline** — Blender export → gltf-transform (prune → dedup → draco → KTX2) → validators asserting byte-level kit.glb conventions → pack → deploy → verify gate
4. **Verification gate** — existing Playwright/CDP boot→walk→drive chain formalized as `toolkit verify --scenario`; every layer calls it

### Critical Pitfalls

Full detail: [PITFALLS.md](./PITFALLS.md) (10 pitfalls, each mapped to a phase).

1. **map.json is flat numeric arrays, not objects** — `landmarks.placements` is a 6-float-per-item stride indexing kit.json names; idiomatic JSON is silently ignored. Avoid: reverse-engineer loaders first; byte-identical round-trip of `metro/map.json` is the gate before any authoring.
2. **kit.glb ↔ kit.json name coupling** — exact node names, `<name>_lod1/_lod2` LOD convention, authoritative `hull` collider data, pinned Draco decoders. Avoid: ship landmarks as separate GLB assets via `landmarks.assets`; round-trip kit.glb through Blender unchanged as first milestone.
3. **KTX2/Basis conventions break invisibly** — match plaster_color/normal/orm triple (ETC1S, sRGB color vs linear normal/ORM, mips, pinned transcoder); decode-test offline with the captured transcoder before in-game.
4. **Blender unit/axis/colorspace defaults corrupt placement** — meters + scale 1.0, +Y up, apply transforms, Non-Color normals; ground-truth with a unit cube at a known map coordinate.
5. **Three distinct `bounds` fields** (world vs texture vs minimap) + `scale: 4` + `image: [944, 846]` must stay consistent — generate minimap/landuse textures *from* map.json, never hand-paint.

Also load-bearing: verification harness hygiene (fresh browser profile + temp user-data-dir + CDP preflight `navigator.gpu`; PWA/cache masks mods — assert a mod marker, not just "booted"); MCP stdout corruption (stderr only); capture mutation (git + SHA-256 manifest in Phase 0).

## Implications for Roadmap

### Phase 1: Repo Hygiene + Format RE & Schema Freeze
**Rationale:** Prerequisite to everything — the capture is the only unrecoverable asset, and the map format is the sole loader contract (Pitfall 1/10).
**Delivers:** git init + SHA-256 manifest of captures; webcrack deobfuscation with persisted mappings; JSON Schemas for map.json + kit.json derived from the metro dump; byte-identical round-trip tooling as the gate.
**Avoids:** Pitfalls 1 (schema guessing) and 10 (capture mutation/drift).
**Addresses:** Docs & schemas layer (Area E table stakes).

### Phase 2: Toolkit CLI Core
**Rationale:** Forced ordering — MCP tools must be thin wrappers over CLI verbs sharing one core; schemas unblock `validate`.
**Delivers:** `extract`, `validate`, `pack`, `deploy`, `serve`, `diff`, `doctor` verbs; zod-as-single-schema-source emitting schemas/*.json; structured JSON output per stage.
**Uses:** Node 22, webcrack, zod-to-json-schema, playwright-core (wrapping existing `tools/` scripts).
**Avoids:** Pitfall 6 partially (CLI stays out of MCP surface limits); anti-features (no GUI, no hot-reload).

### Phase 3: Verification Harness Hardening
**Rationale:** The gate every later phase depends on; hardening before content prevents false passes (Pitfalls 8/9).
**Delivers:** `toolkit verify --scenario boot|walk|drive` with fresh-profile launch, temp user-data-dir, `navigator.gpu` preflight, structured PASS/FAIL verdict + screenshot artifacts + mod-marker assertion (landmark count from network probe).
**Avoids:** Pitfalls 8 (PWA/cache masks mods), 9 (WebGPU/CDP blind spots).
**Implements:** ARCHITECTURE §4 Option A — already-proven boot→drive chain promoted to universal gate.

### Phase 4: MCP Server
**Rationale:** Thin wrapper once CLI + verify exist; agent-workflow enablement.
**Delivers:** ~7–10 coarse tools over the CLI core (list_assets, validate_data, pack_deploy, verify_boot, read_extracted_data, get_modding_guide…); read-only resources for schemas/docs; stderr-only logging; big-JSON excerpts with offset/limit.
**Avoids:** Pitfall 6 (tool explosion — success criterion: ≤15 tools, Inspector-reviewed), Pitfall 7 (stdout corruption).
**Uses:** @modelcontextprotocol/sdk ^1.32, zod ^4.

### Phase 5: Blender/Asset Pipeline (round-trip first)
**Rationale:** Landmarks need the pipeline; round-trip gates de-risk format mismatch (Pitfalls 2/3/4) before any real authoring.
**Delivers:** Blender export script (meters/+Y/Non-Color checklist); gltf-transform draco+KTX2 stage cloning plaster-triple settings; offline decode validation with captured transcoder; validators asserting kit.glb conventions; milestone gates: "unit cube at known coords visible in-game", "kit.glb round-trips through Blender, game boots".
**Uses:** Blender 5.x, gltf-transform 4.5 + toktx 4.4, draco3dgltf, sharp.
**Avoids:** Pitfalls 2, 3, 4.

### Phase 6: Ampang/KLCC Map v1 (content integration)
**Rationale:** The actual goal and the toolchain's integration test — requires every prior layer.
**Delivers:** map.json v1 (generated, not hand-edited — Pitfall 5), kit placement for Ampang street layout, KLCC Twin Towers landmark (+ colliders, regenerated minimap/landuse), end-to-end drive-through verification with screenshots.
**Addresses:** Area D table stakes; performance parity via instancing + KTX2 + kit.json tri budgets.
**Avoids:** Pitfall 5 (bounds consistency), performance traps (instancing, LODs, texture sizes).

**v1.x / later:** in-browser map previewer, `place_landmark` tool, OSM street import, remaining KL icons (Menara KL, Merdeka 118, TRX), hash-drift audit; defer missions/voice/vehicle mods and AI landmark generation to v2+.

### Phase Ordering Rationale

- **Schema-before-authoring and round-trip-before-extension** are non-negotiable gates: the game's loader is the only validator, and silent format mismatch (Pitfall 1) makes hand-authored maps "look done but aren't."
- **CLI before MCP** is a stated project constraint and confirmed by comparable MCPs (DayZ profile split, STS2 guide docs); MCP logic reuse prevents drift.
- **Verification harness before content** because the cache/WebGPU/CDP traps (Pitfalls 8/9) would otherwise make every content-phase check untrustworthy.
- **Blender pipeline before landmarks** because the failure mode is discovered only at runtime; offline decode gates catch it at the cheapest point.
- **Map v1 last** — it consumes schemas (E), CLI (A), MCP-min (B), pipeline (C), and verification simultaneously.

### Research Flags

Phases likely needing deeper research during planning:
- **Phase 1 (Format RE):** webcrack plugin API behavior on this specific bundle; whether `plaster` texture paths are hardcoded or derived (unverified — check `index-BF0aHqAk.js`).
- **Phase 5 (Asset pipeline):** exact Draco compressor settings accepted by the pinned decoders; whether the `landmarks.assets` path supports standalone (non-kit) GLBs — verify in bundle before designing landmark delivery.
- **Phase 6 (Map v1):** cityApi/map generation logic post-deobfuscation; OSM→map.json road-graph mapping; whether existing missions coordinates land on the new map.

Phases with standard patterns (skip research-phase):
- **Phase 2 (CLI core):** wrapping existing proven `tools/` scripts; well-understood Node patterns.
- **Phase 3 (Verification harness):** the exact boot→drive Playwright/CDP chain is already validated in this workspace (Chrome 157).
- **Phase 4 (MCP server):** mature official SDK, documented stdio/stateless patterns.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | Versions verified against npm/GitHub/docs 2026-11-24; Blender-KTX2 gap confirmed from maintainer sources |
| Features | MEDIUM | Comparable MCPs read from primary READMEs; threejs-conference mod ecosystem thin (project ~4 months old) |
| Architecture | HIGH | Grounded in actual capture layout; verified map.json/kit.json shapes; proven serve/verify pattern |
| Pitfalls | HIGH for local items / MEDIUM for web-sourced | Loader-format evidence verified locally; Blender exporter docs URL 404'd (cross-checked against glTF spec); MCP tool-count thresholds heuristic |

**Overall confidence:** HIGH — the highest-risk unknowns (map format, kit coupling, KTX2 conventions) are locally verifiable in Phase 1/5 gates.

### Gaps to Address

- **Whether standalone landmark GLBs load via `landmarks.assets`** (vs kit.glb extension): verify in bundle during Phase 1 before committing to landmark delivery strategy.
- **Plaster texture path discoverability** (hardcoded vs derived): bundle check in Phase 1.
- **Draco compressor-version compatibility with the two captured decoder sets:** test offline in Phase 5 before in-game.
- **Blender glTF exporter exact behaviors (current version)**: manual page moved during research; validate exporter settings empirically via the round-trip milestone.
- **cityApi control-flow recoverability after deobfuscation:** if static analysis stalls, fall back to Playwright/CDP runtime instrumentation (STACK.md variant pattern).

## Sources

### Primary (HIGH confidence)
- Local capture evidence — `captures/live/maps/metro/map.json` (full schema dump: 6-float placements, three bounds, scale/image), `captures/live/models/game/city/` (kit.json LODs/hulls, plaster KTX2 triple), `captures/live/assets/` (pinned Draco/Basis decoders), `tools/serve.mjs` + `tools/verify-*.js` (proven serve/verify pattern)
- https://www.npmjs.com/package/webcrack + release v2.16.0 — Node 22/24 requirement, mappings/plugins API
- https://gltf-transform.dev/ + npm @gltf-transform/cli — 4.5.1, KTX-Software 4.4 dep, ktxdecompress, pipeline order
- https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html — +Y up/meters, sRGB vs linear, extensionsRequired
- https://modelcontextprotocol.io/docs/develop/build-server — stdio stdout warning, tools vs resources, stateless patterns
- https://github.com/KhronosGroup/glTF-Blender-IO/issues/1896 + PR #2698 — Blender lacks KTX2 core support

### Secondary (MEDIUM confidence)
- https://github.com/elliotttate/sts2-modding-mcp — STS2 modding MCP feature set (built-in guides, live inspection, playtesting)
- https://github.com/covalschi/dayz-agentic-modding-mcp — structured boot verdicts, Blender pipeline tool
- https://www.beamng.com/threads/beamng-mapping-tools-updated-2026-08-01.89058/ — OSM import, map tools precedents
- https://github.com/PrzemekWolw/BeamNGLevelImporter — Blender level round-trip conventions
- https://gta.mics.dev/tools + https://github.com/contextgg/map-editor — browser asset tools; Three.js JSON map editor precedent
- Khronos KTX2 artist guide — ETC1S vs UASTC recipes

### Tertiary (LOW confidence)
- MCP tool-count / payload thresholds (≤15 tools, no inline binaries) — practitioner heuristic, no citation
- Blender glTF exporter current-version settings — manual 404 during research; validate empirically

---
*Research completed: 2026-11-24*
*Ready for roadmap: yes*
