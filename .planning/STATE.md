---
gsd_state_version: 1.0
milestone: v2.0
milestone_name: Title-First Boot & Ampang Map v2
status: planning
last_updated: "2026-12-03T13:15:43.869Z"
last_activity: 2026-12-03 — v2.0 roadmap created (Phases 10–13, 30/30 requirements mapped)
progress:
  total_phases: 4
  completed_phases: 0
  total_plans: 0
  completed_plans: 0
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-12-03)

**Core value:** Driving through a recognizable, cyberpunk-styled Ampang/KLCC map in the unmodified captured game build — the map must load and be playable without patching the bundle logic.
**Current focus:** v2.0 "Title-First Boot & Ampang Map v2" — roadmap defined, ready to plan Phase 10.

## Current Position

Phase: 10 — Boot Foundation: Stateless Serve & Import-Once Title
Plan: —
Status: Ready to plan
Last activity: 2026-12-03 — v2.0 roadmap created (Phases 10–13, 30/30 requirements mapped)

## Performance Metrics

**Velocity:**

- Total plans completed: 21
- Total phases completed: 6 / 6 (v1.0/v1.1)

**By Milestone:**

| Milestone | Phases | Plans | Status |
|---|---|---|---|
| v1.0 | 1–6 | 21 | Complete |
| v1.1 | 7–9 | — | Complete |
| v2.0 | 10–13 | 0/TBD | Planning complete, execution not started |

**v2.0 Phase Tracker:**

| Phase | Requirements | Status |
|---|---|---|
| 10 — Boot Foundation | BOOT-01/02/03/06, BRAND-01/02/03 | Not started |
| 11 — Boot Verification Contract | BOOT-04/05, VER-01/02/05 | Not started |
| 12 — forma Adoption & Landmark Kit | TOOL-01..04, LANDMARK-01..06, VER-06 | Not started |
| 13 — Density Polish, Motion & Budget Verification | DENSITY-01..05, VER-03/04 | Not started |

## Accumulated Context

### Key Decisions Realized

- Author new map data + assets instead of patching the bundle (data/asset-driven mods only).
- Tooling shape: MCP server as thin wrapper over CLI core; zod as single schema source.
- Serve-time router for dual-map gameplay without modifying frontend bundle code (v1.0) — **v2.0 supersedes the stateful `activeMap` global with a stateless, path-only router.**
- Procedural minimap and landuse regeneration via zero-dependency PNG encoder.

### Locked Decisions (v2.0 — do not re-open)

- **Boot:** one-document import-once boot (static shell + `history.replaceState('?map=<w>&nointro')` + single `import()`); no literal zero-navigation runtime map swap.
- **Content identity:** metro keeps its real captured content; `tools/generate-map.js` writes `maps/ampang/` only and never touches `maps/metro/`.
- **Naming:** AMPUNK is display-only; internal world id stays `ampang` everywhere (`?map=ampang`, `/maps/ampang/`, `/__map/ampang`, data files, tests).
- **Authoring:** forma (`forma-3d`) replaces Blender; every export passes rename → `_MATID` → LOD → meshopt/quantization → `lintglb` → merge before it enters the kit.

### Open Risks / Flags

- **Phase 12 research flag:** forma→kit rename/`_MATID`/LOD emission is the highest-risk integration (MEDIUM confidence) — lead Phase 12 with an in-repo round-trip spike.
- **`?nointro` side effects:** confirm the no-intro path fully reveals the HUD and decide story-opening skip vs re-trigger (Phase 10 spike).
- **Metro content identity:** Phase 10 must confirm `maps/metro/map.json` has `"name":"metro"` (captured content), since the harness's name check depends on it.
- **Import-once edge cases:** confirm `history.replaceState` before `import()` is seen by the bundle's `URLSearchParams(location.search)` at module-eval.
- **Density budget ceiling:** Phase 13 must set an explicit draw-call/frame-time ceiling that fails the phase if exceeded.

## Session Continuity

### Last Session Summary

Completed v2.0 research and roadmap. Created ROADMAP.md with 4 phases (10–13), all 30 v2.0 requirements mapped (100%, no orphans/duplicates). Next: plan Phase 10.

### Next Steps

1. `/gsd-plan-phase 10` — Boot Foundation (serve statelessness + import-once title shell).
2. After Phase 10, plan Phase 11 (boot verification contract) — Phase 12 needs `/gsd-research-phase` for forma→kit integration.
