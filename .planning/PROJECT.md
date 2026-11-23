# Threejs-Punk Ampang — Engine Docs, Modding Tooling & Localized Map

## What This Is

A modding project for the captured "Threejs-Punk Drive" cyberpunk driving game (Three.js/WebGPU/Rapier production build, offline in `captures/live/`). The goal is to (1) fully reverse-engineer and document the game engine, (2) build modding tooling (MCP server + CLI + Blender authoring pipeline) on top of that understanding, and (3) ship a localized Kuala Lumpur map — Ampang district with KLCC Petronas Twin Towers, Ampang streets/LRT rail, and other KL icons — keeping the game's futuristic cyberpunk theme. For the modder/agent working on it and the player who ultimately drives the result.

## Core Value

Driving through a recognizable, cyberpunk-styled Ampang/KLCC map in the unmodified captured game build — the map must load and be playable in the existing game without patching its bundle logic.

## Requirements

### Validated

<!-- Shipped and confirmed valuable. Inferred from existing codebase (see .planning/codebase/). -->

- ✓ Offline capture of the full live production build (332 files, 124 MB) runnable with zero network access — existing
- ✓ Extracted game data (missions, races, sigils, car physics specs) in `data/` — existing
- ✓ Capture/analysis tooling in `tools/` (bundle extraction, dynamic-template resolution, bundle diffing, offline server, boot/drive verification scripts) — existing
- ✓ Playwright/CDP boot-and-drive verification: title → briefing → walk → car entry → driving HUD — existing

### Active

<!-- Current scope. Building toward these. -->

- [ ] Full engine reference documentation (all major bundle subsystems: rendering, world-gen/city-kit, vehicle rig loading, physics, missions, audio/voice, UI, save, PWA)
- [ ] Machine-readable JSON schemas for moddable data formats (map.json, kit.json, missions.json, races.json, sigils.json, voice manifest, playlist.json)
- [ ] MCP server exposing map/asset/data modding operations to AI agents
- [ ] CLI toolkit core (extract, validate, pack, preview) shared by the MCP server
- [ ] Blender authoring pipeline: inspect captured GLBs, author new landmark/city-kit models, export GLB + KTX2 textures matching game conventions
- [ ] Ampang/KLCC map v1: new map.json + city-kit placement + landmark models (KLCC Twin Towers centerpiece, Ampang streets & LRT rail, more KL icons: Menara KL, Merdeka 118, TRX) with cyberpunk theme
- [ ] Minimap/GPS assets regenerated for the new map (map.json, minimap/landuse tiles)
- [ ] Modified map verified playable end-to-end in the offline build (boot → walk → drive through new landmarks)

### Out of Scope

<!-- Explicit boundaries. Includes reasoning to prevent re-adding. -->

- Patching the game's minified bundle logic — map changes go through data + assets (kit.glb, map.json), keeping the build byte-identical where possible
- New missions/dialogue/NPC content — deferred to v2; map only for v1
- Vehicle mods (liveries, Malaysian car styles) — deferred to v2
- Redistributing the game or mods publicly — captured assets remain the original authors' (Anderson Mancini / Sunag); personal study/mod use only
- Source rebuild from upstream threejs-conference — cleaner long-term but too much work for v1; keep as fallback if data-driven modding hits a wall

## Context

- The workspace is a prior REA (reverse-engineering) capture project, reorganized 2026-11-24: `captures/{wayback,live}/` (two production builds), `data/` (extracted JSONs + bundle copy), `tools/` (Node scripts, screenshots, logs), `upstream-threejs-conference/` (public repo clone — source of the walk-mode base, 38 MB assets).
- The live build is a Vite production bundle: `index-BF0aHqAk.js` (~2 MB, all game logic, minified) + hashed chunks (rapier, draco, basis, worklets, applyNeonLook, loadVehicleRig). No source maps.
- Map system identified: `/models/game/city/kit.glb` + `kit.json` (city kit pieces) + `/maps/metro/{map.json, landuse.webp, minimap.webp}`. Landmark placement via map data; textures KTX2/Basis.
- Semantic comparison of old vs new builds shows a rebuild, not a content update — extracted data in `data/` remains valid for the current live game (version 3.15.0, missions feature flag on).
- Voice line filenames are FNV-1a hashes of `npcId|lineText`; assets referenced by hashed chunk names that change per rebuild.
- Historical network blocker (Fortinet proxy MITM) is gone; threejspunk.com is directly reachable for future re-captures.
- Engine docs will live in `.planning/research/` + `docs/`, formatted as Markdown + JSON schemas that tooling validates against.

## Constraints

- **Tech stack**: Node.js tooling (matches existing scripts); MCP server in Node; Blender (GLB/KTX2 export) for asset authoring; game build stays as captured (no rebuild).
- **Compatibility**: All map/data mods must load in the captured build unchanged — formats must match exactly what the bundle's loaders expect (validated via verification scripts + boot test).
- **Legal/ownership**: Game assets and bundle are third-party copyrighted work; mods are for personal use; no public redistribution.
- **Fragility**: Hashed filenames and WASM decoders are version-pinned; a future live-site rebuild invalidates bundle-derived knowledge — docs must record bundle offsets/names alongside semantic meaning.
- **Performance**: New map must keep the game's draw-call/budget conventions (city-kit instancing, KTX2 textures) or it won't run smoothly on WebGPU.

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Author new map data + assets instead of patching the bundle | Game logic untouched = compatible across rebuilds, mods stay declarative | — Pending |
| Tooling shape: MCP server + CLI core + Blender authoring pipeline | Agent-driven modding workflow; Blender for landmark model creation | — Pending |
| Full engine reference docs (not just map pipeline) | Deep understanding enables feature/expansion work beyond v1 | — Pending |
| Docs as Markdown + machine-readable JSON schemas | Schemas let tooling validate mods; docs readable by agents and humans | — Pending |
| Map-first sequencing: build map pipeline + just-in-time tooling, deepen docs in parallel | Sees the Ampang map working ASAP while building the foundation | — Pending |
| Map only for v1 (missions/vehicles deferred to v2) | Reduce risk; prove the map pipeline before expanding content scope | — Pending |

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
*Last updated: 2026-11-24 after initialization*
