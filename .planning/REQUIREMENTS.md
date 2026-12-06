# Requirements: Threejs-Punk Ampang — Milestone v2.0

**Milestone:** v2.0 — Title-First Boot & Ampang Map v2
**Defined:** 2026-12-03
**Core Value:** Driving through a recognizable, cyberpunk-styled Ampang/KLCC map in the unmodified captured game build — the map must load and be playable in the existing game without patching its bundle logic.

## v2.0 Requirements

### Boot

- [x] **BOOT-01**: Player sees the CYBER_AMPUNK title screen before any 3D work starts — no WebGPU adapter request, no `/maps/*/map.json`, no `kit.glb`, no KTX2 fetch occurs before a world is chosen.
- [x] **BOOT-02**: Choosing a world is a single document load: the game bundle is imported exactly once with the chosen world, the title never re-mounts, and the HUD reveals correctly after boot.
- [x] **BOOT-03**: Content after selection deterministically matches the chosen world — for every request and every tab, `?map=metro` yields metro data and `?map=ampang` yields Ampang data, with no cross-world leakage.
- [x] **BOOT-04**: A direct URL (`/?map=ampang&nointro` or `/?map=metro&nointro`) skips the title shell and boots straight into that world.
- [x] **BOOT-05**: `toolkit serve` resolves the map from the request path only (no process-global state); `/__map/` is read-only or removed, and only `metro`/`ampang` are accepted.
- [x] **BOOT-06**: The world-selection click synchronously resumes the AudioContext so the first drive has engine audio.

### Brand

- [x] **BRAND-01**: The Ampang selection button reads `ENTER AMPUNK`.
- [x] **BRAND-02**: The internal world id remains `ampang` everywhere — `?map=ampang`, `/maps/ampang/`, `/__map/ampang`, data files, tests — no global `ampang`→`ampunk` rename.
- [x] **BRAND-03**: Each world's title tagline reflects its cyberpunk KL / metro framing.

### Landmark

- [x] **LANDMARK-01**: KL Tower stands near KLCC as a kit tower entry (tapered shaft, pod, lattice spire, emissive crown) within map bounds.
- [x] **LANDMARK-02**: Saloma Link crosses as a curved LED canopy landmark with a visible diamond-panel grid.
- [x] **LANDMARK-03**: Ampang Point appears as a multi-storey community mall on the Jalan Ampang corridor.
- [x] **LANDMARK-04**: LRT stations on the elevated corridor carry real station identity consistent with the AG order (Ampang, Cahaya, Cempaka, Pandan Indah, …).
- [x] **LANDMARK-05**: Batu Caves sits on the northern edge with a gold Murugan statue and the rainbow-stair setpiece.
- [x] **LANDMARK-06**: Every new landmark is ground-connected, registered in `kit.json` and `map.json`, and passes `lintglb` + pack-time name-resolution checks.

### Density

- [x] **DENSITY-01**: Ampang signage layers are denser - more neon signs/billboards along the corridor, instanced (not per-mesh).
- [x] **DENSITY-02**: Building density and variation increase via palette/material and placements rather than unique geometry.
- [x] **DENSITY-03**: LRT stations have platform/canopy/stairs detail and trains move along the elevated corridor.
- [x] **DENSITY-04**: Street props (trees, furniture, cable clutter, puddles) enrich the Ampang district; rain shader deferred.
- [x] **DENSITY-05**: Draw-call and frame-pacing budget is measured after all density additions and must stay within the captured build's conventions.

### Verification

- [x] **VER-01**: Automated title-first test asserts no map/kit/GPU activity before the world pick.
- [x] **VER-02**: Automated selection test asserts exactly one `/maps/ampang/map.json` fetch, zero metro fetches, observed name AND path match, title not re-mounted, and audio `running`.
- [x] **VER-03**: Screenshots prove each of the five landmarks exists in-world.
- [x] **VER-04**: Two-frame screenshots prove trains and the Saloma LED cycle animate.
- [x] **VER-05**: Existing boot/walk/drive scenarios still pass on both metro and Ampang after the boot refactor.
- [x] **VER-06**: Minimap and landuse are regenerated from the same generator seed/road graph and verified consistent with new geometry.

### Tooling

- [x] **TOOL-01**: `forma-3d` is installed as a dev dependency and registered as an MCP server for OpenCode.
- [x] **TOOL-02**: Toolkit exposes a `forma-build` verb that evaluates a forma script in strict mode and validates the produced GLB.
- [x] **TOOL-03**: `merge-into-kit.js` accepts forma output — rename, `_MATID`, LOD emission, meshopt/quantization — before merging.
- [x] **TOOL-04**: Optional glTF conformance gate (`gltf-validator`) runs alongside `lintglb`.

## v2.x / Future Requirements

Deferred to future release. Tracked but not in current roadmap.

### Diligence

- **DENS-F01**: Rain shader + wet-road reflections
- **DENS-F02**: Full station signage set
- **DENS-F03**: Batu Caves micro-detail (cave interior, devotees)

### Content

- **CONT-F01**: Ampang missions & NPCs
- **CONT-F02**: Vehicle mods (Malaysian liveries / custom rigs)
- **CONT-F03**: Localize metro mission/sigil lore to KL

## Out of Scope

| Feature | Reason |
|---------|--------|
| Literal zero-navigation runtime map swap (cityApi.dispose + rebuild) | Bundle freezes `?map=` at module-eval; swap risks double-boot, ghost colliders, device-loss. The gated interpretation is one document load, title never re-inits. |
| Patching bundle boot logic | Violates the data+asset overlay constraint; use existing `?map=` + `?nointro` contract |
| Blender in the new pipeline | Replaced by forma; two authoring stacks = drift |
| Global string rename `ampang` → `ampunk` | Breaks URLs, serve router, data files, tests |
| Separate per-landmark GLB files | Kit contract requires merge into the city kit as tower entries |
| 1:1 photogrammetry / true-metre placement | Draw-call budget + world-scale playability |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| BOOT-01 | Phase 10 | Complete |
| BOOT-02 | Phase 10 | Complete |
| BOOT-03 | Phase 10 | Complete |
| BOOT-04 | Phase 11 | Complete — gate: `npm run verify:gate` |
| BOOT-05 | Phase 11 | Complete — gate: `npm run verify:gate` |
| BOOT-06 | Phase 10 | Complete |
| BRAND-01 | Phase 10 | Complete |
| BRAND-02 | Phase 10 | Complete |
| BRAND-03 | Phase 10 | Complete |
| LANDMARK-01 | Phase 12 | Complete |
| LANDMARK-02 | Phase 12 | Complete |
| LANDMARK-03 | Phase 12 | Complete |
| LANDMARK-04 | Phase 12 | Complete |
| LANDMARK-05 | Phase 12 | Complete |
| LANDMARK-06 | Phase 12 | Complete |
| DENSITY-01 | Phase 13 | Complete - gate: `node tools/check-sign-rows.js` PASS (493 signs after WR-04 facade fix; was 473) + live probe PASS |
| DENSITY-02 | Phase 13 | Complete — gate: `node tools/check-density.js --buildings` PASS (886 buildings) |
| DENSITY-03 | Phase 13 | Complete — statics PASS (`check-lrt-statics`); motion clause met 2026-12-06 via D-16 bundle animator (`probe-train-motion` PASS, `?notrains` static; see 13-TRAIN-ANIMATOR) |
| DENSITY-04 | Phase 13 | Complete — gate: `node tools/check-density.js` PASS (props/cables/trees; rain deferred per requirement) |
| DENSITY-05 | Phase 13 | Complete - gate: 11-row gate `ampang/perf` PASS vs committed ceiling. Per-adapter schema 2 (2026-12-06 follow-up): intel\|gen-9\| + nvidia\|ampere\| entries recorded; gate 11/11 PASS on NVIDIA (see 13-VERIFICATION per-adapter addendum) |
| VER-01 | Phase 11 | Complete — gate: `npm run verify:gate` |
| VER-02 | Phase 11 | Complete — gate: `npm run verify:gate` |
| VER-03 | Phase 13 | Complete - gap closure 2026-12-06: `check-landmark-features` PASS (all 5 landmarks + 3 stations define-feature assertions), see 13-VERIFICATION addendum / 13-GAP-CLOSURE |
| VER-04 | Phase 13 | Complete — `--motion` PASS both halves (LED 20.13% vs 5% floor; train centroidDx 42px ≥ 40, 2026-12-06 D-16), see 13-VERIFICATION D-16 addendum |
| VER-05 | Phase 11 | Complete — gate: `npm run verify:gate` |
| VER-06 | Phase 12 | Complete |
| TOOL-01 | Phase 12 | Complete |
| TOOL-02 | Phase 12 | Complete |
| TOOL-03 | Phase 12 | Complete |
| TOOL-04 | Phase 12 | Complete |

**Coverage:**
- v2.0 requirements: 30 total
- Mapped to phases: 30
- Unmapped: 0 ✅

**Phase breakdown:**
- Phase 10 (Boot Foundation): BOOT-01, BOOT-02, BOOT-03, BOOT-06, BRAND-01, BRAND-02, BRAND-03 — 7
- Phase 11 (Boot Verification Contract): BOOT-04, BOOT-05, VER-01, VER-02, VER-05 — 5
- Phase 12 (forma Adoption & Landmark Kit): TOOL-01..04, LANDMARK-01..06, VER-06 — 11
- Phase 13 (Density Polish, Motion & Budget Verification): DENSITY-01..05, VER-03, VER-04 — 7

**Assignment notes:**
- BOOT-04 and BOOT-05 are implemented in Phase 10's shell/serve but become observable and gateable in Phase 11, so they are mapped to Phase 11 (where the tests assert them).
- LANDMARK-04 (LRT station identity) is static signage → Phase 12; DENSITY-03 (platform/canopy/stair detail + moving trains) → Phase 13.

---
*Requirements defined: 2026-12-03*
*Last updated: 2026-12-03 after v2.0 roadmap creation (Phases 10–13)*
