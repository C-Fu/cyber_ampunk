# Threejs-Punk Ampang — Engine Docs, Modding Tooling & Localized Map

## What This Is

A modding project for the captured "Threejs-Punk Drive" cyberpunk driving game (Three.js/WebGPU/Rapier production build, offline in `captures/live/`). The goal is to (1) fully reverse-engineer and document the game engine, (2) build modding tooling (MCP server + CLI + Blender authoring pipeline) on top of that understanding, and (3) ship a localized Kuala Lumpur map — Ampang district with KLCC Petronas Twin Towers, Ampang streets/LRT rail, and other KL icons — keeping the game's futuristic cyberpunk theme. For the modder/agent working on it and the player who ultimately drives the result.

## Core Value

Driving through a recognizable, cyberpunk-styled Ampang/KLCC map in the unmodified captured game build — the map must load and be playable in the existing game without patching its bundle logic.

## Current Milestone: v2.0 Title-First Boot & Ampang Map v2

**Goal:** Make the title screen the true first thing the player sees — no 3D preload, no page reset when choosing a world, and deterministic content after the pick — then enrich the Ampang district with KL landmarks and dense cyberpunk detail authored with forma instead of Blender.

**Target features:**
- Title-first bootstrap: static title renders with no WebGPU renderer and no map.json/city-kit fetch
- Click METRO / AMPUNK boots the chosen world in place (no `location.href` reload, no title re-init)
- Deterministic map content after selection (fixes "wrong content after reload")
- Display-only rename: button reads ENTER AMPUNK; internal world id stays `ampang` (`?map=ampang`, `/maps/ampang`)
- Forma adoption: MCP server registered in OpenCode config + `forma-3d` dev dependency for headless GLB build/validate
- New landmarks: KL Tower, Saloma Link, Ampang streetscape (Ampang Point, LRT station signage), Batu Caves (Murugan statue + rainbow stairs)
- Polish: neon & signage density, building density & variation, detailed LRT stations with moving trains, street props & ambience
- Minimap/landuse regenerated to match new geometry; bounds and placement remain valid

## Requirements

### Validated

<!-- Shipped and confirmed valuable. Inferred from existing codebase (see .planning/codebase/). -->

- ✓ Offline capture of the full live production build (332 files, 124 MB) runnable with zero network access — existing
- ✓ Extracted game data (missions, races, sigils, car physics specs) in `data/` — existing
- ✓ Capture/analysis tooling in `tools/` (bundle extraction, dynamic-template resolution, bundle diffing, offline server, boot/drive verification scripts) — existing
- ✓ Playwright/CDP boot-and-drive verification: title → briefing → walk → car entry → driving HUD — existing
- ✓ Full engine reference documentation (all major bundle subsystems: rendering, world-gen/city-kit, vehicle rig loading, physics, missions, audio/voice, UI, save, PWA) — Phase 1
- ✓ Machine-readable JSON schemas for moddable data formats (map.json, kit.json, missions.json, races.json, sigils.json, voice manifest, playlist.json) — Phase 1
- ✓ CLI toolkit core (`toolkit` extract, validate, pack, deploy, serve, verify, doctor) — Phase 2
- ✓ MCP server exposing map/asset/data modding operations to AI agents — Phase 3
- ✓ Blender authoring pipeline: headless export, Draco, KTX2, meshopt, Phase 5 kit merge contract — Phase 4/5
- ✓ Ampang/KLCC map v1: Jalan Ampang spine, street grid, LRT corridor, Petronas Twin Towers — Phase 6
- ✓ Procedural minimap & landuse generation (zero-dependency PNG encoder) — Phase 6
- ✓ Serve-time router for live map switching via `/__map/<name>` — Phase 6
- ✓ Title screen dual-world selector (`ENTER METRO` / `ENTER AMPANG`) + `?map=` world routing — Phase 7
- ✓ Ampang bounds snapping for 17 missions, 23 races, 54 sigils to navigable road centerlines — Phase 8
- ✓ End-to-end verification of dual-world boot and bounds (100% of v1.1 requirements) — Phase 9

### Active

<!-- Current scope. Building toward these. -->

- [ ] Title-first bootstrap: title renders before any 3D/map initialization
- [ ] In-place world selection (no page reload / reset), with deterministic map content afterwards
- [ ] Display-only "AMPUNK" world label (internal id remains `ampang`)
- [ ] Forma MCP + repo tooling replaces Blender for landmark authoring
- [ ] KL landmarks: KL Tower, Saloma Link, Ampang streetscape, Batu Caves
- [ ] Density/ambience polish: neon, signage, buildings, LRT stations + trains, props, rain
- [ ] Minimap/landuse regeneration matching new geometry
- [ ] In-browser verification (toolkit verify + screenshots) for boot order and asset routing

### Out of Scope

<!-- Explicit boundaries. Includes reasoning to prevent re-adding. -->

- Patching the game's minified bundle logic — map changes go through data + assets (kit.glb, map.json), keeping the build byte-identical where possible
- New missions/dialogue/NPC content — deferred; v2.0 is boot flow + map visuals
- Vehicle mods (Malaysian liveries, custom car rigs) — deferred beyond v2.0
- Rewriting existing metro mission/sigil lore into KL flavour — deferred
- Redistributing the game or mods publicly — captured assets remain the original authors' (Anderson Mancini / Sunag); personal study/mod use only
- Source rebuild from upstream threejs-conference — cleaner long-term but too much work; keep as fallback if data-driven modding hits a wall

## Context

- The workspace is a prior REA (reverse-engineering) capture project, reorganized 2026-11-24: `captures/{wayback,live}/` (two production builds), `data/` (extracted JSONs + bundle copy), `tools/` (Node scripts, screenshots, logs), `upstream-threejs-conference/` (public repo clone — source of the walk-mode base, 38 MB assets).
- The live build is a Vite production bundle: `index-BF0aHqAk.js` (~2 MB, all game logic, minified) + hashed chunks (rapier, draco, basis, worklets, applyNeonLook, loadVehicleRig). No source maps.
- Map system identified: `/models/game/city/kit.glb` + `kit.json` (city kit pieces) + `/maps/metro/{map.json, landuse.webp, minimap.webp}`. Landmark placement via map data; textures KTX2/Basis.
- Semantic comparison of old vs new builds shows a rebuild, not a content update — extracted data in `data/` remains valid for the current live game (version 3.15.0, missions feature flag on).
- Voice line filenames are FNV-1a hashes of `npcId|lineText`; assets referenced by hashed chunk names that change per rebuild.
- Historical network blocker (Fortinet proxy MITM) is gone; threejspunk.com is directly reachable for future re-captures.
- Engine docs will live in `.planning/research/` + `docs/`, formatted as Markdown + JSON schemas that tooling validates against.
- **Boot order (v2.0 finding):** the bundle sizes the renderer from `?map=` before boot and always fetches `/maps/metro/*` first; `chooseWorld` in the intro overlay sets `?map=<w>` and does `location.href = ...` when the choice differs from the current world, which reloads the whole page. The serve router (`toolkit/lib/serve.js`) keeps a module-level `activeMap` — a process-global — so concurrent or reordered requests can swap worlds mid-load, matching the "wrong content after reload" symptom.
- The Ampang map is generated by `tools/generate-map.js` (~500 lines, seeded `mulberry32`) which writes `map.json`, minimap and landuse; kit assets live under `mods/ampang/overlay/models/game/city/`.
- World-facing label is **AMPUNK**; the internal id stays `ampang` so existing URLs, serve routes and data files keep working.

## Constraints

- **Tech stack**: Node.js tooling (matches existing scripts); MCP server in Node; **forma (`forma-3d`, MCP + CLI)** for landmark/kit mesh authoring (replaces Blender); game build stays as captured (no rebuild).
- **Compatibility**: All map/data mods must load in the captured build unchanged — formats must match exactly what the bundle's loaders expect (validated via verification scripts + boot test).
- **Legal/ownership**: Game assets and bundle are third-party copyrighted work; mods are for personal use; no public redistribution.
- **Fragility**: Hashed filenames and WASM decoders are version-pinned; a future live-site rebuild invalidates bundle-derived knowledge — docs must record bundle offsets/names alongside semantic meaning.
- **Performance (v2.0)**: Map v2 additions must stay within the captured build's draw-call budget — the title screen must not pay for world loading, and new kit pieces use instancing + KTX2 or GLB PBR.
- **Tooling license**: forma is GPL-3.0 — used as a dev/build tool only; nothing from it is redistributed inside the game build.

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Author new map data + assets instead of patching the bundle | Game logic untouched = compatible across rebuilds, mods stay declarative | — Pending |
| Tooling shape: MCP server + CLI core + Blender authoring pipeline | Agent-driven modding workflow; Blender for landmark model creation | — Pending |
| Full engine reference docs (not just map pipeline) | Deep understanding enables feature/expansion work beyond v1 | — Pending |
| Docs as Markdown + machine-readable JSON schemas | Schemas let tooling validate mods; docs readable by agents and humans | — Pending |
| Map-first sequencing: build map pipeline + just-in-time tooling, deepen docs in parallel | Sees the Ampang map working ASAP while building the foundation | — Pending |
| Map only for v1 (missions/vehicles deferred to v2) | Reduce risk; prove the map pipeline before expanding content scope | ✓ Good |
| Author landmarks with forma instead of Blender in v2.0 | ~90% smaller install, faster eval, first-class MCP + CLI, deterministic GLB export; B-rep boolean/subsurf coverage is enough for architectural kit | — Pending |
| Title-first boot: defer all 3D/map init until a world is chosen | Removes wasted metro preload and makes world choice explicit | — Pending |
| Display-only AMPUNK rename; keep `ampang` as the internal id | Avoids churn across URLs, serve routes, data files and tests | — Pending |
| Minimap/landuse regenerated from generator data | Keeps in-game maps faithful to new geometry | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `$gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `$gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-12-03 for Milestone v2.0 initialization*
