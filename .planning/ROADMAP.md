# Roadmap: Threejs-Punk Ampang — Milestone v2.0

**Milestone:** v2.0 — Title-First Boot & Ampang Map v2
**Phases:** 10 – 13 (continues from v1.1 Phase 9)
**Granularity:** focused (4 phases)
**Coverage:** 30 / 30 v2.0 requirements mapped

## Overview

| # | Phase | Goal | Requirements | Status |
|---|---|---|---|---|
| 10 | Boot Foundation: Stateless Serve & Import-Once Title | Title paints with zero 3D/map work; choosing a world is one document load that deterministically lands in the chosen world, labelled ENTER AMPUNK | BOOT-01, BOOT-02, BOOT-03, BOOT-06, BRAND-01, BRAND-02, BRAND-03 | Complete (verified) |
| 11 | Boot Verification Contract | The new title-first boot is an automated, regressible contract — no 3D before pick, exactly one map fetch after, audio running, both worlds still play | BOOT-04, BOOT-05, VER-01, VER-02, VER-05 | Not started |
| 12 | forma Adoption & Landmark Kit | forma replaces Blender as the authoring tool; five KL landmarks are authored, merged into the kit and placed within bounds with regenerated minimap/landuse | TOOL-01, TOOL-02, TOOL-03, TOOL-04, LANDMARK-01, LANDMARK-02, LANDMARK-03, LANDMARK-04, LANDMARK-05, LANDMARK-06, VER-06 | Complete (verified 10/10) |
| 13 | Density Polish, Motion & Budget Verification | The district reads as dense cyberpunk KL — signage, variation, LRT detail with moving trains, props — proven within draw-call budget and screenshot-verified | DENSITY-01, DENSITY-02, DENSITY-03, DENSITY-04, DENSITY-05, VER-03, VER-04 | Not started |

---

## Phase Details

### Phase 10: Boot Foundation — Stateless Serve & Import-Once Title
**Goal:** The CYBER_AMPUNK title screen renders before any 3D, audio, or map work; choosing a world is a single document load (bundle imported exactly once) that deterministically boots the chosen world, with the Ampang button reading ENTER AMPUNK while the internal id stays `ampang`.
**Depends on:** Nothing (first phase of v2.0; builds on v1.1 dual-world routing)
**Requirements:** BOOT-01, BOOT-02, BOOT-03, BOOT-06, BRAND-01, BRAND-02, BRAND-03
**Success Criteria** (what must be TRUE):
  1. Loading `/` with no world chosen renders the static CYBER_AMPUNK title with no WebGPU adapter request, no `/maps/*/map.json`, no `kit.glb`, and no KTX2 fetch.
  2. Clicking `ENTER AMPUNK` (or `ENTER METRO`) loads the game bundle exactly once for the chosen world, the title never re-mounts, and the HUD appears after boot.
  3. After selection, every request is server-resolved from the request path only — `?map=ampang` serves Ampang data and `?map=metro` serves metro data, with no cross-world leakage and no process-global map state.
  4. The world-selection click resumes the AudioContext before any await, so the first drive has engine audio.
  5. The Ampang button reads `ENTER AMPUNK` while URLs, `/maps/ampang/`, data files and tests keep the internal id `ampang`; each world's tagline reflects its framing.
**Plans:** 4/4 plans complete
- [x] 10-01-PLAN.md — Stateless serve + deploy --map contract + shim
- [x] 10-02-PLAN.md — Static import-once CYBER_AMPUNK title shell
- [x] 10-03-PLAN.md — Shell-aware verify + runtime probe
- [x] 10-04-PLAN.md — Clean-deploy gate, docs sweep, STATE closure
**UI hint**: yes

### Phase 11: Boot Verification Contract
**Goal:** The title-first boot and stateless serve are locked behind automated browser tests that fail if any 3D work leaks before the world pick, if more than one map loads after selection, or if the existing boot/walk/drive flows regress on either world.
**Depends on:** Phase 10 (asserts against the static shell + stateless serve)
**Requirements:** BOOT-04, BOOT-05, VER-01, VER-02, VER-05
**Success Criteria** (what must be TRUE):
  1. An automated title-first test asserts zero map/kit/GPU activity before the world click and fails otherwise.
  2. An automated selection test asserts exactly one `/maps/ampang/map.json` fetch and zero metro fetches, that the observed map name AND path both match, that the title is not re-mounted, and that audio state is `running`.
  3. `toolkit serve` accepts only `metro`/`ampang`, resolves the map from the request path only (no `activeMap` global), and `/__map/` is read-only or removed.
  4. A direct URL (`/?map=ampang&nointro` or `/?map=metro&nointro`) skips the title shell and boots straight into that world.
  5. The existing boot, walk and drive scenarios still pass on both metro and Ampang after the boot refactor.
**Plans:** `11-01-PLAN.md` (serve contract), `11-02-PLAN.md` (title zero-3D gate), `11-03-PLAN.md` (select + direct-URL gates), `11-04-PLAN.md` (two-world gate runner, pristine metro, MCP + docs)
**Status:** Complete 2026-12-03 — verified, `11-VERIFICATION.md` (passed); gate `npm run verify:gate` 10/10 from clean builds.

### Phase 12: forma Adoption & Landmark Kit
**Goal:** forma is the repo's authoring tool (devDependency + MCP server + `forma-build` verb routed through the kit merge contract), and five KL landmarks — KL Tower, Saloma Link, Ampang Point, named LRT stations, Batu Caves — are authored, registered and placed within Ampang bounds with minimap/landuse regenerated from the same generator seed.
**Depends on:** Phase 11 (landmark presence is verifiable only once boot is deterministic)
**Requirements:** TOOL-01, TOOL-02, TOOL-03, TOOL-04, LANDMARK-01, LANDMARK-02, LANDMARK-03, LANDMARK-04, LANDMARK-05, LANDMARK-06, VER-06
**Success Criteria** (what must be TRUE):
  1. `forma-3d` is installed as a dev dependency and registered as an OpenCode MCP server; a `forma-build` verb evaluates a forma script in strict mode and validates the produced GLB, and `merge-into-kit.js` accepts forma output (rename, `_MATID`, LOD emission, meshopt/quantization) before merging; the optional `gltf-validator` gate runs alongside `lintglb`.
  2. Driving the Ampang world shows KL Tower near KLCC (tapered shaft + pod + lattice spire + emissive crown), the Saloma Link curved LED canopy with a diamond-panel grid, Ampang Point as a multi-storey mall on the Jalan Ampang corridor, LRT stations carrying real AG-order station names, and Batu Caves (gold Murugan statue + rainbow stairs) on the northern edge.
  3. Every new landmark is ground-connected, registered in `kit.json` and `map.json`, and passes `lintglb` + pack-time name-resolution checks (GLB node = `kit.json lods[].node` = `map.json landmarks.assets` = `kit.json towers[].name`).
  4. Minimap and landuse are regenerated from the same generator seed/road graph and are consistent with the new geometry, with bounds and placement still valid.
**Plans:** `12-01-PLAN.md` (forma install + MCP + contract fixture), `12-02-PLAN.md` (`forma-build` verb), `12-03-PLAN.md` (merge contract: rename, `_MATID`, LOD, meshopt), `12-04-PLAN.md` (the nine `twr_` landmarks + kit/map registration), `12-05-PLAN.md` (LRT signage, gates, minimap/landuse, verification + docs)
**Research flag:** YES — forma→kit rename/`_MATID`/LOD emission is the highest-risk integration item (MEDIUM confidence; needs an in-repo round-trip spike to lead the phase). Resolved in `12-01`/`12-03`: the engine reads `assets[J].geometries[0]`, so each kit node ships exactly ONE primitive, and forma's one-primitive-per-material export is the vehicle for per-row materials.
**Status:** Complete 2026-12-04 — verified, `12-VERIFICATION.md` (passed); gate `node tools/run-verify-gate.js` 10/10 and `npm run check:capture` unmutated.

### Phase 13: Density Polish, Motion & Budget Verification
**Goal:** The Ampang district reads as a dense cyberpunk KL streetscape — layered neon/signage, building variation, detailed LRT stations with moving trains, and street props/ambience — measured to stay within the captured build's draw-call/frame-pacing budget and proven by landmark and motion screenshots.
**Depends on:** Phase 12 (density rides on the static landmark kit + placements)
**Requirements:** DENSITY-01, DENSITY-02, DENSITY-03, DENSITY-04, DENSITY-05, VER-03, VER-04
**Success Criteria** (what must be TRUE):
  1. Driving the Ampang corridor shows denser neon signs and billboards (instanced, not per-mesh), increased building density/variation via palette/material and placements rather than unique geometry, and richer street props (trees, furniture, cable clutter, puddles).
  2. LRT stations have platform/canopy/stairs detail and trains visibly move along the elevated corridor.
  3. Screenshots prove each of the five landmarks exists in-world, and two-frame screenshots prove trains and the Saloma LED cycle animate.
  4. After all density additions, the measured draw-call count and frame pacing stay within the captured build's conventions (an explicit ceiling gates the phase), and drive verification still passes with the new detail present.
**Plans:** `13-01-PLAN.md` (perf scenario + ceiling), `13-02-PLAN.md` (sign probe + denser signage), `13-03-PLAN.md` (buildings/props/cables/tree ladder), `13-04-PLAN.md` (station statics, LED breath, static consists), `13-05-PLAN.md` (evidence views, motion proof, 11-row gate, close-out)
**Status:** Executed 2026-12-05 - `13-VERIFICATION.md` (gaps_found: DENSITY-01/02/04/05 complete; DENSITY-03/VER-04 partial by D-12/D-14 decisions; VER-03 partial on measured feature misses). Gate `node tools/run-verify-gate.js` 11/11 PASS; capture unmutated. **Gap closure 2026-12-06** (`13-GAP-CLOSURE.md`): VER-03 features and VER-04 LED half now PASS; train motion remains D-12 unmet and the perf row reports `insufficient:` (adapter flip) — gate 10/11, capture unmutated.
**UI hint**: yes

---

## Progress

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 10. Boot Foundation | 4/4 | Complete | 2026-12-03 |
| 11. Boot Verification Contract | 0/TBD | Not started | - |
| 12. forma Adoption & Landmark Kit | 5/5 | Complete 2026-12-04 | - |
| 13. Density Polish, Motion & Budget Verification | 5/5 | Executed (gaps_found) 2026-12-05 | 2026-12-05 |

## Coverage

- BOOT-01..06 → Phase 10 (BOOT-01/02/03/06) + Phase 11 (BOOT-04/05)
- BRAND-01..03 → Phase 10
- TOOL-01..04 → Phase 12
- LANDMARK-01..06 → Phase 12
- DENSITY-01..05 → Phase 13
- VER-01, VER-02, VER-05 → Phase 11; VER-06 → Phase 12; VER-03, VER-04 → Phase 13
- **Total: 30 / 30 mapped. No orphans. No duplicates.**

## Dependencies & Ordering

- Phase 10 → 11 → 12 → 13 (strict). Boot fix precedes all content verification; landmarks precede motion/polish; minimap regen follows Phase 12 geometry.
- BOOT-04 and BOOT-05 are observable once the Phase 10 shell and stateless serve exist, so they are pinned to Phase 11 (which asserts them), not Phase 10.
- Locked decisions in force: one-document import-once boot (no literal runtime swap); metro keeps captured content and `generate-map.js` writes `maps/ampang/` only; AMPUNK is display-only with internal id `ampang`; forma is the authoring tool and every export passes rename + `_MATID` + LOD + meshopt/quantization + `lintglb` before merge.
