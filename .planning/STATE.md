---
gsd_state_version: 1.0
milestone: v2.0
milestone_name: Title-First Boot & Ampang Map v2
status: executing
last_updated: "2026-12-03T14:05:00.000Z"
last_activity: 2026-12-03 — Phase 10 plans executed (stateless serve, import-once title shell, shell-aware verify + probe, docs/STATE sweep)
progress:
  total_phases: 4
  completed_phases: 0
  total_plans: 4
  completed_plans: 4
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-12-03)

**Core value:** Driving through a recognizable, cyberpunk-styled Ampang/KLCC map in the unmodified captured game build — the map must load and be playable without patching the bundle logic.
**Current focus:** v2.0 "Title-First Boot & Ampang Map v2" — Phase 10 executed, awaiting verification.

## Current Position

Phase: 10 — Boot Foundation: Stateless Serve & Import-Once Title
Plan: complete (10-01 … 10-04)
Status: Executed — awaiting verification
Last activity: 2026-12-03 — Phase 10 plans executed (stateless serve, import-once title shell, shell-aware verify + probe, docs/STATE sweep)

## Performance Metrics

**Velocity:**

- Total plans completed: 21
- Total phases completed: 6 / 6 (v1.0/v1.1)

**By Milestone:**

| Milestone | Phases | Plans | Status |
|---|---|---|---|
| v1.0 | 1–6 | 21 | Complete |
| v1.1 | 7–9 | — | Complete |
| v2.0 | 10–13 | 4/… | Phase 10 executed (4 plans, 4 summaries) |

**v2.0 Phase Tracker:**

| Phase | Requirements | Status |
|---|---|---|
| 10 — Boot Foundation | BOOT-01/02/03/06, BRAND-01/02/03 | Executed — awaiting verification |
| 11 — Boot Verification Contract | BOOT-04/05, VER-01/02/05 | Not started |
| 12 — forma Adoption & Landmark Kit | TOOL-01..04, LANDMARK-01..06, VER-06 | Not started |
| 13 — Density Polish, Motion & Budget Verification | DENSITY-01..05, VER-03/04 | Not started |

## Accumulated Context

### Key Decisions Realized

- Author new map data + assets instead of patching the bundle (data/asset-driven mods only).
- Tooling shape: MCP server as thin wrapper over CLI core; zod as single schema source.
- Serve-time router for dual-map gameplay without modifying frontend bundle code (v1.0) — **v2.0 supersedes the stateful `activeMap` global**: the router is stateless and path-only (Phase 10).
- Procedural minimap and landuse regeneration via zero-dependency PNG encoder.

### Locked Decisions (v2.0 — do not re-open)

- **Boot:** one-document import-once boot (static shell + `history.replaceState('?map=<w>&nointro')` + single `import()`); no literal zero-navigation runtime map swap.
- **Serve:** `toolkit serve` is a stateless static server (request-path only — no `/__map/`, no `activeMap`); the world is chosen client-side (`?map=` at bundle module-eval → the bundle requests `/maps/<world>/…`); `toolkit deploy --map` validates both route trees and records the build default (RESEARCH deviation from the literal rename in D-11(b)).
- **Content identity:** metro keeps its real captured content; `tools/generate-map.js` writes `maps/ampang/` only and never touches `maps/metro/`.
- **Naming:** AMPUNK is display-only; internal world id stays `ampang` everywhere (`?map=ampang`, `/maps/ampang/`, `/__map/ampang`, data files, tests).
- **Naming:** AMPUNK is display-only; internal world id stays `ampang` everywhere (`?map=ampang`, `/maps/ampang/`, `/__map/ampang`, data files, tests).
- **Authoring:** forma (`forma-3d`) replaces Blender; every export passes rename → `_MATID` → LOD → meshopt/quantization → `lintglb` → merge before it enters the kit.

### Open Risks / Flags

- **Phase 12 research flag:** forma→kit rename/`_MATID`/LOD emission is the highest-risk integration (MEDIUM confidence) — lead Phase 12 with an in-repo round-trip spike.
- **`?nointro` side effects — CLOSED (Phase 10 spike, 10-03-SUMMARY):** boot probe observed `introMounted:false` (bundle `tie()` intro never mounts), `shellStillMounted:false` (static shell removed after handoff), `hudSignals:true` (`km/h` present), `storyOpened:false` (no `INCOMING MESSAGE` / `LET'S RIDE` — the reveal-only branch does not re-trigger the briefing). HUD fully revealed; no story-skip fallback needed.
- **Audio on first boot — CLOSED (D-09, Phase 10 spike):** `AudioContext` states `["running"]` with one engine instance at boot and after drive (`audioRunning:true` marker satisfied); the click → `replaceState` → `import()` gesture chain works. Residual: audibility is a human listen, not a machine fact.
- **Metro content identity — OBSERVED DIVERGENCE (D-17, Phase 11):** `builds/ampang/maps/metro/map.json` declares `"name":"ampang"` (the overlay's metro tree carries Ampang data), so the metro world serves `/maps/metro/` with Ampang content. `verify --map-name metro` PASSes on path + name-vs-own-file; Phase 11 must decide the metro identity policy (restore captured metro content or rename the world).
- **Import-once edge cases — CLOSED:** `history.replaceState('?map=<w>&nointro')` runs synchronously in the click task before the injected module import; `pickUrl` is `?map=<w>&nointro` and exactly one bundle request + one `map.json` fetch were observed in every run.
- **Density budget ceiling:** Phase 13 must set an explicit draw-call/frame-time ceiling that fails the phase if exceeded.

## Session Continuity

### Last Session Summary

Executed Phase 10 (4 plans): `toolkit serve` rewritten stateless (no `/__map/`, whitelist `400` for unknown `?map=`), `toolkit deploy --map` records the build default + validates routed trees and the `data-entry` boot contract, `tools/serve.mjs` became a shim; the overlay title page is now a static CYBER_AMPUNK shell with an inline import-once loader (`?map=<w>&nointro` via `replaceState`, single `import()`, LINK FAILED/RETRY); `toolkit verify` now clicks the shell, asserts the served map path, counts one map load, waits for shell handoff, and records an intro/HUD/story/AudioContext probe. Gate on `builds/ampang`: boot PASS, drive PASS (audio running); metro PASS with the documented D-17 content-identity divergence.

### Next Steps

1. Phase 10 verification + roadmap/state update.
2. `/gsd-plan-phase 11` — Boot Verification Contract (BOOT-04/05, VER-01/02/05), which owns the metro identity policy (D-17).
