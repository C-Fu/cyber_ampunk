---
gsd_state_version: 1.0
milestone: v2.0
milestone_name: Title-First Boot & Ampang Map v2
status: verified
last_updated: "2026-12-05T00:00:00.000Z"
last_activity: 2026-12-05 — Phase 13 executed (density/motion/budget; 11-row gate PASS, VER-03/VER-04 partial — see 13-VERIFICATION.md)
progress:
  total_phases: 4
  completed_phases: 3
  total_plans: 13
  completed_plans: 13
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-12-03)

**Core value:** Driving through a recognizable, cyberpunk-styled Ampang/KLCC map in the unmodified captured game build — the map must load and be playable without patching the bundle logic.
**Current focus:** v2.0 "Title-First Boot & Ampang Map v2" — Phase 13 executed (`13-VERIFICATION.md`: gaps_found — density done, motion partial by recorded decisions).

## Current Position

Phase: 13 — Density Polish, Motion & Budget Verification
Plan: complete (13-01 … 13-05)
Status: Executed (13-VERIFICATION.md — gaps_found; 11-row gate PASS, capture unmutated; DENSITY-03/VER-04 partial per D-12, VER-03 partial on measured feature misses)
Last activity: 2026-12-05 — Phase 13 plans executed (perf ceiling, 473 signs, 886 buildings, 6219 props + cables, station statics + static consists, LED breath, evidence gate). Perf ceiling re-baselined mid-session NVIDIA→Intel (`intel|gen-9|`: calls ≤25, interval p95 ≤68.75 ms) after headless Chrome stopped presenting the discrete GPU (D-15 recorded action). Deferred: D-09 extra NPC traffic (no data path), D-05 audio emitter hints (no field), train motion (no instance mover).

## Performance Metrics

**Velocity:**

- Total plans completed: 30
- Total phases completed: 8 / 13

**By Milestone:**

| Milestone | Phases | Plans | Status |
|---|---|---|---|
| v1.0 | 1–6 | 21 | Complete |
| v1.1 | 7–9 | — | Complete |
| v2.0 | 10–13 | 14 (4 + 4 + 5 + TBD) | Phases 10, 11 and 12 verified |

**v2.0 Phase Tracker:**

| Phase | Requirements | Status |
|---|---|---|
| 10 — Boot Foundation | BOOT-01/02/03/06, BRAND-01/02/03 | Complete (verified) |
| 11 — Boot Verification Contract | BOOT-04/05, VER-01/02/05 | Complete (verified 10/10) — gate `npm run verify:gate` |
| 12 — forma Adoption & Landmark Kit | TOOL-01..04, LANDMARK-01..06, VER-06 | Complete (verified 10/10) — `12-VERIFICATION.md` |
| 13 — Density Polish, Motion & Budget Verification | DENSITY-01..05, VER-03/04 | Executed (gaps_found) — `13-VERIFICATION.md`; gate 11/11 PASS |

## Accumulated Context

### Key Decisions Realized

- Author new map data + assets instead of patching the bundle (data/asset-driven mods only).
- Tooling shape: MCP server as thin wrapper over CLI core; zod as single schema source.
- Serve-time router for dual-map gameplay without modifying frontend bundle code (v1.0) — **v2.0 supersedes the stateful `activeMap` global**: the router is stateless and path-only (Phase 10).
- Procedural minimap and landuse regeneration via zero-dependency PNG encoder.
- **Verification is a contract, not a probe (Phase 11):** every scenario is a named marker set (`title`, `select`, `select --direct-url`, `boot`/`walk`/`drive`, serve contract); each marker has a negative self-check that proves it can fail (`npm run verify:gate:selftest`), and one command (`npm run verify:gate`) runs the whole two-world matrix and exits non-zero on any regression.

### Locked Decisions (v2.0 — do not re-open)

- **Boot:** one-document import-once boot (static shell + `history.replaceState('?map=<w>&nointro')` + single `import()`); no literal zero-navigation runtime map swap.
- **Serve:** `toolkit serve` is a stateless static server (request-path only — no `/__map/`, no `activeMap`); the world is chosen client-side (`?map=` at bundle module-eval → the bundle requests `/maps/<world>/…`); `toolkit deploy --map` validates both route trees and records the build default (RESEARCH deviation from the literal rename in D-11(b)).
- **Content identity:** metro keeps its real captured content; `tools/generate-map.js` writes `maps/ampang/` only and never touches `maps/metro/`. Metro is verified only against a **pristine capture build** (`deploy --pristine` → `builds/metro`), never against `builds/ampang/maps/metro`.
- **Naming:** AMPUNK is display-only; internal world id stays `ampang` everywhere (`?map=ampang`, `/maps/ampang/`, data files, tests).
- **Authoring:** forma (`forma-3d`) replaces Blender; every export passes rename → `_MATID` → LOD → meshopt/quantization → `lintglb` → merge before it enters the kit.
- **Kit node contract (Phase 12):** each kit node ships exactly ONE primitive (the engine instancer reads `assets[J].geometries[0]`); forma exports one primitive per material, so a landmark is authored as one named part per kit row (`S_main`/`S_ice`/`S_warm`/`S_red`/`S_name`/`S_legend`), each `| mat("kit_row", color=…)`. `_MATID` is a VEC4 (`x` = row; `y..w` = 0). Row triangles are exact per part, with `STATION_BANDS` only as the unmatted fallback (D-10).
- **Signage:** station names are a RIGID stroke font (`tools/landmarks/glyphs.js`, generated by `builds/gen-glyphs.js` + `builds/glyph-body.js`), not `text3d`; names use sign row 15 (kind-2 cyan neon; Phase 13 gap closure moved them off row 51 kind-5, whose cores blew to near-white inside one continuous halo field at framed stands) and the legend row 46 (kind 5, `Blue_Neon`) — row 3's window shader smears letters. Diagonals are a stair of boxes, never their axis-aligned bbox.
- **Landmark identity (D-10, D-12):** every landmark is `twr_`-prefixed and resolves identically in the GLB node, `kit.json towers[].lods[].node`, `map.json landmarks.assets` and `kit.json towers[].name`, with ground contact. Map stride is 6 `[assetIdx, x, yOff, z, rotY, scale]` (D-11; rotation at +4, scale at +5 — corrected 2026-12-05, ORCH-01) — the schema comment was corrected to match `Dd`.
- **License boundary (D-13/D-14):** `forma-3d` is GPL-3.0-or-later, dev-only, always spawned, never imported; `gltf-validator` is optional and reports `skipped (not installed)`.

### Open Risks / Flags

- **Phase 12 research flag — RESOLVED:** forma→kit rename/`_MATID`/LOD emission proved out in `12-01`/`12-03`. The sharp edge was the one-primitive-per-node rule (five primitives → `TypeError: … reading 'boundingBox'` → "LINK FAILED"), now locked as the kit node contract above.
- **`?nointro` side effects — CLOSED (Phase 10 spike, 10-03-SUMMARY):** boot probe observed `introMounted:false` (bundle `tie()` intro never mounts), `shellStillMounted:false` (static shell removed after handoff), `hudSignals:true` (`km/h` present), `storyOpened:false` (no `INCOMING MESSAGE` / `LET'S RIDE` — the reveal-only branch does not re-trigger the briefing). HUD fully revealed; no story-skip fallback needed.
- **Audio on first boot — CLOSED (D-09, Phase 10 spike):** `AudioContext` states `["running"]` with one engine instance at boot and after drive (`audioRunning:true` marker satisfied); the click → `replaceState` → `import()` gesture chain works. Residual: audibility is a human listen, not a machine fact. Phase 11 adds a machine side: `audioNodesCreated` (engine worklet + buffer sources actually constructed).
- **Metro content identity — CLOSED (Phase 11, D-17 resolution):** `builds/metro` is a **pristine capture build** (`deploy --pristine --from captures/live`), and metro is verified against it with `--map-name metro` (path `/maps/metro/map.json`, body `name:"metro"`, walk + drive PASS). `builds/ampang/maps/metro` keeps Ampang data and is never the metro target — `verify builds/ampang --map-name metro` correctly FAILs and names the divergence. The pristine capture bundle carries one broken hand-splice of the Ampang patch (`})();` injected inside the sigil list); `deploy --pristine` repairs exactly that splice at build time (recorded in `mod-manifest.json.bundleRepairs`) and leaves `captures/live` byte-pristine.
- **Import-once edge cases — CLOSED:** `history.replaceState('?map=<w>&nointro')` runs synchronously in the click task before the injected module import; `pickUrl` is `?map=<w>&nointro` and exactly one bundle request + one `map.json` fetch were observed in every run. The `select` gate proves it can fail (a second, cache-busted bundle import turns `singleBundleRequest` false).
- **Density budget ceiling:** Phase 13 must set an explicit draw-call/frame-time ceiling that fails the phase if exceeded.

## Session Continuity

### Last Session Summary

Executed and verified Phase 12 (5 plans): `forma-3d@0.4.2` as an exact devDependency with a global MCP registration and a contract fixture, the `forma-build` toolkit verb (strict eval → normalize → `lintglb` → optional `gltf-validator`, one JSON object, nothing written unless every stage passes), the merge contract (rename + `_MATID` + LOD + meshopt accepted by `merge-into-kit` by entry name), the nine `twr_` landmarks (KLCC twins, KL Tower, Saloma Link, Ampang Point, three LRT stations, Batu Caves) registered in `kit.json`/`map.json`, and LRT station signage drawn with a generated rigid stroke font (CEMPAKA / CAHAYA / PANDAN INDAH + CPK/CHY/PIN codes and cyan service legends), judged legible from the game's own camera. Gates: `node tools/run-verify-gate.js` 10/10 PASS (ampang + pristine metro), `npm run check:landmarks` 9/9 with ground contact, `check:landmark-pack`, `check:minimap-landmarks` (9/9 dots, derived bounds/landuse), `check:map-bounds`, `npm run check:lrt`, `npm run check:requirements-12`, and `check:capture` unmutated (333/333).

**Phase 13 gap closure (2026-12-06, units 13-06):** all fixable VER-03 feature misses and the VER-04 LED-motion half now PASS — KL north-elevated pose + edge silhouette, Batu green on kind-2 row 18 (row 48 blew white), Saloma low stand + peak-targeted motion pair (8.33%), Ampang cornice rings incl. LOD1 on row 15 (bands 4), station names on row 15 with gap-5 thin strokes (9/9/11 letters). Capture gained settle + actual-pose recording (TSL tearing / region mismatch). Remaining honest fails: train motion `train_static` (D-12 accepted-unmet) and the perf row `insufficient:` (adapter flipped back to NVIDIA vs the Intel-recorded ceiling; not re-baselined) — final gate 10/11, capture unmutated. See `13-GAP-CLOSURE.md` + addendum in `13-VERIFICATION.md`. **Per-adapter perf follow-up (same day):** ceiling is now schema 2 per-adapter (intel\|gen-9\| + nvidia\|ampere\| entries, loader selects by run GPU key, recorder upserts) — perf self-check 8/8, final gate **11/11 PASS on NVIDIA**; sole remaining unmet row is the D-12 train clause.

### Next Steps

1. `/gsd-plan-phase 13` — Density Polish, Motion & Budget Verification.
