---
gsd_state_version: 1.0
milestone: v2.0
milestone_name: Title-First Boot & Ampang Map v2
status: verified
last_updated: "2026-12-04T05:00:00.000Z"
last_activity: 2026-12-04 — Phase 11 executed and verified (boot verification contract gate PASS 10/10 from clean builds)
progress:
  total_phases: 4
  completed_phases: 2
  total_plans: 8
  completed_plans: 8
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-12-03)

**Core value:** Driving through a recognizable, cyberpunk-styled Ampang/KLCC map in the unmodified captured game build — the map must load and be playable without patching the bundle logic.
**Current focus:** v2.0 "Title-First Boot & Ampang Map v2" — Phase 11 verified (`11-VERIFICATION.md`: passed); next is Phase 12.

## Current Position

Phase: 11 — Boot Verification Contract
Plan: complete (11-01 … 11-04)
Status: Verified (11-VERIFICATION.md — passed; gate 10/10 from clean builds)
Last activity: 2026-12-04 — Phase 11 plans executed (serve contract, title zero-3D gate, select/direct-URL gates, two-world gate runner, pristine metro build + D-17 resolution)

## Performance Metrics

**Velocity:**

- Total plans completed: 25
- Total phases completed: 6 / 6 (v1.0/v1.1)

**By Milestone:**

| Milestone | Phases | Plans | Status |
|---|---|---|---|
| v1.0 | 1–6 | 21 | Complete |
| v1.1 | 7–9 | — | Complete |
| v2.0 | 10–13 | 8 (4 + 4) | Phases 10 and 11 verified |

**v2.0 Phase Tracker:**

| Phase | Requirements | Status |
|---|---|---|
| 10 — Boot Foundation | BOOT-01/02/03/06, BRAND-01/02/03 | Complete (verified) |
| 11 — Boot Verification Contract | BOOT-04/05, VER-01/02/05 | Complete (verified 10/10) — gate `npm run verify:gate` |
| 12 — forma Adoption & Landmark Kit | TOOL-01..04, LANDMARK-01..06, VER-06 | Not started |
| 13 — Density Polish, Motion & Budget Verification | DENSITY-01..05, VER-03/04 | Not started |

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

### Open Risks / Flags

- **Phase 12 research flag:** forma→kit rename/`_MATID`/LOD emission is the highest-risk integration (MEDIUM confidence) — lead Phase 12 with an in-repo round-trip spike.
- **`?nointro` side effects — CLOSED (Phase 10 spike, 10-03-SUMMARY):** boot probe observed `introMounted:false` (bundle `tie()` intro never mounts), `shellStillMounted:false` (static shell removed after handoff), `hudSignals:true` (`km/h` present), `storyOpened:false` (no `INCOMING MESSAGE` / `LET'S RIDE` — the reveal-only branch does not re-trigger the briefing). HUD fully revealed; no story-skip fallback needed.
- **Audio on first boot — CLOSED (D-09, Phase 10 spike):** `AudioContext` states `["running"]` with one engine instance at boot and after drive (`audioRunning:true` marker satisfied); the click → `replaceState` → `import()` gesture chain works. Residual: audibility is a human listen, not a machine fact. Phase 11 adds a machine side: `audioNodesCreated` (engine worklet + buffer sources actually constructed).
- **Metro content identity — CLOSED (Phase 11, D-17 resolution):** `builds/metro` is a **pristine capture build** (`deploy --pristine --from captures/live`), and metro is verified against it with `--map-name metro` (path `/maps/metro/map.json`, body `name:"metro"`, walk + drive PASS). `builds/ampang/maps/metro` keeps Ampang data and is never the metro target — `verify builds/ampang --map-name metro` correctly FAILs and names the divergence. The pristine capture bundle carries one broken hand-splice of the Ampang patch (`})();` injected inside the sigil list); `deploy --pristine` repairs exactly that splice at build time (recorded in `mod-manifest.json.bundleRepairs`) and leaves `captures/live` byte-pristine.
- **Import-once edge cases — CLOSED:** `history.replaceState('?map=<w>&nointro')` runs synchronously in the click task before the injected module import; `pickUrl` is `?map=<w>&nointro` and exactly one bundle request + one `map.json` fetch were observed in every run. The `select` gate proves it can fail (a second, cache-busted bundle import turns `singleBundleRequest` false).
- **Density budget ceiling:** Phase 13 must set an explicit draw-call/frame-time ceiling that fails the phase if exceeded.

## Session Continuity

### Last Session Summary

Executed and verified Phase 11 (4 plans): `serve-contract` (13 gating server markers + negative self-checks), `verify --scenario title` (zero-3D gate with a live GPU probe and 7 "nothing has started" markers), `verify --scenario select` (one bundle import, one map fetch at the picked world, served-body name, shell never re-mounted, audio running with engine nodes, no re-navigation) and `select --direct-url`, a shell-less boot path for pristine builds, `tools/run-verify-gate.js` (`npm run verify:gate`, ten rows across both worlds, exit 2 on a missing build), the pristine `builds/metro` (with the capture-splice repair), and MCP `verify_boot` gaining an optional `scenario` (default `boot`, proven backwards compatible). From clean builds the gate is 10/10 PASS; every negative self-check fails for its intended marker; `check:capture` unmutated (333/333).

### Next Steps

1. `/gsd-plan-phase 12` — forma Adoption & Landmark Kit.
