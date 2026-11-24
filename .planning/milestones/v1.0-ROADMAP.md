# Roadmap: Threejs-Punk Ampang — Engine Docs, Modding Tooling & Localized Map

## Overview

This roadmap takes the captured "Threejs-Punk Drive" build from a static capture to a playable, cyberpunk-styled Ampang/KLCC map — without patching the game bundle. The work is structured as horizontal layers, each completed and gated before the next: first the format layer (capture protection, reverse-engineering, JSON Schemas, round-trip proof), then the tooling layer (CLI core owning all logic), then the verification gate (so nothing later "looks done but isn't"), then the agent layer (thin MCP server over the CLI), then the asset layer (Blender → GLB → Draco/KTX2 pipeline proven by round-trip gates), and finally the content integration layer (generated Ampang map, landmarks, map selection, end-to-end drive-through). Each layer is an integration point for the next; the final phase consumes all of them simultaneously and is effectively the toolchain's end-to-end test.

**Mode:** standard (horizontal layers — each technical layer completes before the next begins)

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

- [x] **Phase 1: Capture Protection & Format RE / Schema Freeze** - Protect the capture, reverse-engineer map/kit formats, freeze JSON Schemas, prove byte-identical round-trip (completed 2026-11-24)
- [x] **Phase 2: Toolkit CLI Core & Data Schemas** - Node CLI with extract/validate/pack/deploy/serve/doctor verbs over structured JSON output; schemas for remaining data formats (completed 2026-11-24)
- [x] **Phase 3: Verification Harness Hardening** - `toolkit verify` as a trusted universal gate (fresh profile, mod-marker assertion, structured verdicts) (completed 2026-11-24)
- [x] **Phase 4: MCP Server** - Thin stdio MCP layer over the CLI enabling agent-driven mod loops (completed 2026-11-24)
- [x] **Phase 5: Blender / Asset Pipeline (Round-Trip First)** - Blender→GLB→Draco+KTX2 pipeline validated by unit-cube and kit.glb round-trip gates (completed 2026-11-24)
- [ ] **Phase 6: Ampang/KLCC Map v1 & Map Selection** - Generated Ampang map, KLCC landmark, regenerated minimap/landuse, dual-map selection, end-to-end drive-through; engine docs completed

## Phase Details

### Phase 1: Capture Protection & Format RE / Schema Freeze
**Goal**: The capture is immutable and provably so; the map.json/kit.json formats are fully reverse-engineered and encoded as JSON Schemas that accept the game's own files; byte-identical round-trip of `metro/map.json` is proven; and bundle RE establishes how the game discovers maps (map-selection groundwork).
**Depends on**: Nothing (first phase)
**Requirements**: [DOCS-01, DOCS-03, DOCS-05, SEL-01]
**Success Criteria** (what must be TRUE):
  1. A SHA-256 baseline manifest of captures/live/ exists (committed) and a check confirms the capture is unmutated
  2. schemas/map.json and schemas/kit.json validate the game's own captured files with zero errors (round-trip validated)
  3. Round-tripping captures/live/maps/metro/map.json through tooling produces a byte-identical file
  4. An engine doc for the map/city-kit system is accurate against the actual bundle loaders, cross-referenced with deobfuscated function names/locations
  5. A written RE verdict states whether new maps can register without bundle changes (enumeration vs hardcoded), with bundle evidence
**Plans**: 4/4 plans complete

Plans:
**Wave 1**
- [x] 01-01: Git init + SHA-256 capture manifest + mutation guard
- [x] 01-02: webcrack deobfuscation + map/kit loader RE + deobfuscation cross-references

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 01-03: map.json + kit.json JSON Schemas derived from metro dump
- [x] 01-04: Map discovery RE verdict + map/kit engine doc (DOCS-01/05) + byte-identical round-trip gate

### Phase 2: Toolkit CLI Core & Data Schemas
**Goal**: A single Node CLI owns every toolkit operation with structured JSON output — extract, validate, pack, deploy, serve, doctor — plus JSON Schemas for the remaining data formats so validation covers all moddable data.
**Depends on**: Phase 1
**Requirements**: [CLI-01, CLI-02, CLI-03, CLI-04, CLI-05, CLI-07, CLI-08, DOCS-04, VER-03]
**Success Criteria** (what must be TRUE):
  1. `toolkit extract` returns a structured JSON summary for a bundle file, a GLB, and a map data file from one command each
  2. `toolkit validate` reports field-level errors for a deliberately broken mod file against the schemas
  3. `toolkit pack` + `toolkit deploy` produce a working overlay in a generated build copy while the pristine capture stays hash-identical (doctor confirms)
  4. `toolkit serve` serves a deployed copy on localhost that boots in a browser
  5. Schemas for missions.json, races.json, sigils.json, playlist.json, and voice manifest each accept the captured originals
**Plans**: 4/4 plans complete

Plans:
**Wave 1**
- [x] 02-01: CLI skeleton + structured JSON output contract + workspace/asset manifest plumbing
- [x] 02-02: extract + validate verbs over Phase 1 schemas

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 02-03: pack + deploy + serve verbs (overlay mirroring captures/live/, generated copies only)
- [x] 02-04: doctor verb (hashes, schema coverage, decoder presence, browser availability) + remaining data-format schemas (DOCS-04)

### Phase 3: Verification Harness Hardening
**Goal**: `toolkit verify` becomes a trusted gate: fresh-profile launches so cache/PWA cannot mask mods, mod-marker assertions so PASS means the mod actually loaded, and structured verdicts with screenshot evidence.
**Depends on**: Phase 2
**Requirements**: [VER-01, VER-02, CLI-06]
**Success Criteria** (what must be TRUE):
  1. Verify launches the game with a fresh browser profile/temp user-data-dir (no stale PWA cache) — confirmed by cache-state probe
  2. A PASS verdict requires mod-marker evidence (e.g., landmark asset network probe/count), not just "booted"
  3. Verify returns a structured PASS/FAIL verdict with screenshot artifacts for boot/walk/drive scenarios
  4. An intentionally broken mod produces a FAIL verdict citing the failed assertion
**Plans**: 2/2 plans complete

Plans:
**Wave 1**
- [x] 03-01: verify verb — scenario runner (boot/walk/drive) with fresh-profile launch + navigator.gpu preflight

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 03-02: Mod-marker assertion + structured verdict/screenshot artifacts + negative test (broken mod → FAIL)

### Phase 4: MCP Server
**Goal**: A thin, stateless stdio MCP server exposing the mod loop (list → validate → pack → deploy → verify) as ≤15 coarse tools over the CLI core, with read-only resources for schemas and docs.
**Depends on**: Phase 2, Phase 3
**Requirements**: [MCP-01, MCP-02, MCP-03, MCP-04, MCP-05]
**Success Criteria** (what must be TRUE):
  1. All seven table-stakes tools (list_assets, get_asset_info, validate_data, pack_deploy, verify_boot, read_extracted_data, get_modding_guide) work over stdio
  2. An AI agent completes the full loop (list → validate → pack → deploy → verify) through MCP tools alone and receives structured verdicts
  3. Tool count is ≤15 and the server passes MCP Inspector review with no stdout corruption (stderr-only logging)
  4. Schemas and engine docs are readable via MCP resources; MCP tools contain no logic duplicated from the CLI
**Plans**: 2/2 plans complete

Plans:
- [x] 04-01: MCP server skeleton + tools as thin CLI wrappers (zod schemas, stderr logging, resources for schemas/docs)
- [x] 04-02: Full-loop agent walkthrough + Inspector review + tool-count/output-shape audit

### Phase 5: Blender / Asset Pipeline (Round-Trip First)
**Goal**: An authored-Blender-model → Draco+KTX2 → in-game pipeline proven by round-trip gates before any real landmark authoring, plus GLB inspection tooling and convention validators.
**Depends on**: Phase 2 (extract/validate/pack/deploy), Phase 3 (verify gate)
**Requirements**: [ASSET-01, ASSET-02, ASSET-03, ASSET-04, ASSET-05, ASSET-06]
**Success Criteria** (what must be TRUE):
  1. GLB inspection reports node names, LODs, materials, and texture slots as structured output for kit.glb and a vehicle rig
  2. A unit cube authored in Blender at a known map coordinate is visible in-game at that location (round-trip gate A)
  3. kit.glb decompresses, round-trips through the pipeline unchanged, repacks, and the game boots identically (round-trip gate B)
  4. Pipeline output decodes offline with the game's pinned Draco/KTX2 transcoders and matches plaster-triple conventions (ETC1S, sRGB color vs linear normal/ORM)
  5. Convention validators reject assets violating kit.glb naming/LOD/tri-budget/texture-format rules with actionable errors
**Plans**: 4/4 plans complete

Plans:
**Wave 1**
- [x] 05-01: GLB inspection tooling (ASSET-01) + captured convention profile (naming, LODs, hulls, tri budgets)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 05-02: Blender export convention script (meters, +Y-up, Non-Color) + documented checklist
- [x] 05-03: gltf-transform + toktx stage (Draco + KTX2 matching plaster triple) + offline decode validation with pinned transcoders

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 05-04: Round-trip gates (unit cube in-game; kit.glb round-trip boot) + convention validators

### Phase 6: Ampang/KLCC Map v1 & Map Selection
**Goal**: The actual deliverable — a generated, playable cyberpunk Ampang/KLCC map (Jalan Ampang strip, LRT rail, KLCC Twin Towers centerpiece with colliders, regenerated minimap/landuse), a second map entry on the title page so both maps stay playable in one deployment, and the end-to-end drive-through verification — plus completion of the remaining engine docs.
**Depends on**: Phase 1 (schemas/RE), Phase 2 (CLI), Phase 3 (verify), Phase 4 (MCP loop), Phase 5 (asset pipeline)
**Requirements**: [MAP-01, MAP-02, MAP-03, MAP-04, MAP-05, MAP-06, MAP-07, MAP-08, SEL-02, SEL-03, DOCS-02]
**Success Criteria** (what must be TRUE):
  1. map.json v1 is generated by tooling (6-float stride placements indexed into kit names) with three mutually consistent `bounds` and matching GPS/minimap behavior
  2. Driving the deployed build passes `toolkit verify`: title → briefing → walk → car entry → driving past recognizable Ampang landmarks (Jalan Ampang strip, LRT station, KLCC towers) with screenshot evidence
  3. The title page offers a second entry that loads the Ampang map while the original metro map stays playable in the same deployment — switching works without re-deploying
  4. New map runs at performance parity with the stock map (no visible hitching; instancing/LOD budgets held, measured via the verify harness)
  5. Engine docs exist for vehicle rig loading, physics (Rapier), missions data, and audio/voice contracts, cross-referenced with bundle locations
**Plans**: 5 plans

Plans:
**Wave 1**
- [ ] 06-01: Map generation tooling (map.json v1 generator + bounds consistency validation) — MAP-01, MAP-02

**Wave 2** *(blocked on Wave 1 completion)*
- [ ] 06-02: Ampang street layout + LRT rail via city-kit placement — MAP-03, MAP-04
- [ ] 06-03: KLCC Twin Towers landmark (Blender → pipeline → colliders → centerpiece placement) — MAP-05

**Wave 3** *(blocked on Wave 2 completion)*
- [ ] 06-04: Minimap/landuse regeneration from map.json + performance parity check — MAP-06, MAP-08

**Wave 4** *(blocked on Wave 3 completion)*
- [ ] 06-05: Map selection (second title entry, dual-map deployment) + end-to-end drive-through verify + DOCS-02 completion — MAP-07, SEL-02, SEL-03, DOCS-02

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3 → 4 → 5 → 6 (Phases 4 and 5 both depend only on 2/3 and may be parallelized)

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Capture Protection & Format RE / Schema Freeze | 4/4 | Complete    | 2026-11-24 |
| 2. Toolkit CLI Core & Data Schemas | 4/4 | Complete    | 2026-11-24 |
| 3. Verification Harness Hardening | 2/2 | Complete    | 2026-11-24 |
| 4. MCP Server | 2/2 | Complete    | 2026-11-24 |
| 5. Blender / Asset Pipeline (Round-Trip First) | 4/4 | Complete    | 2026-11-24 |
| 6. Ampang/KLCC Map v1 & Map Selection | 0/5 | Not started | - |

## Requirements Coverage

| Phase | Requirements |
|-------|--------------|
| 1 | DOCS-01, DOCS-03, DOCS-05, SEL-01 |
| 2 | CLI-01, CLI-02, CLI-03, CLI-04, CLI-05, CLI-07, CLI-08, DOCS-04, VER-03 |
| 3 | CLI-06, VER-01, VER-02 |
| 4 | MCP-01, MCP-02, MCP-03, MCP-04, MCP-05 |
| 5 | ASSET-01, ASSET-02, ASSET-03, ASSET-04, ASSET-05, ASSET-06 |
| 6 | MAP-01..MAP-08, SEL-02, SEL-03, DOCS-02 |

All 32 v1 requirements (DOCS-01..05, CLI-01..08, MCP-01..05, ASSET-01..06, MAP-01..08, VER-01..03, SEL-01..03) are mapped to exactly one phase. Coverage: 100%.
