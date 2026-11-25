# Milestones

## Milestone v1.1: Title World Selector & Gameplay Bounds Fixes

**Shipped:** 2026-11-25
**Phases:** 3 (Phases 7–9)
**Requirements Covered:** 10 / 10 (100%)
**Audit Status:** Passed ([v1.1-MILESTONE-AUDIT.md](v1.1-MILESTONE-AUDIT.md))

### Shipped Deliverables
1. **Title Screen Dual-World Launch Buttons**:
   - Split single `ENTER` button into `ENTER METRO` (cyan neon) and `ENTER AMPANG` (magenta neon) in `.intro-actions`.
   - Preserved `Enter` key listener to launch default active world.
2. **Dynamic World Routing**:
   - `index-BF0aHqAk.js` bundle updated to support `?map=metro` and `?map=ampang` URL parameters.
   - `toolkit/lib/serve.js` enhanced to route both worlds seamlessly.
3. **Mission, Race & Sigil Bounds Snapping for Ampang**:
   - 100% of missions, races, and sigils verified inside map bounds.
   - All 16 mission points, 57 race gate points, and 20 sigil coordinates cleanly projected to nearest navigable Ampang road centerlines.
   - Dynamic in-bundle dataset switching ensures 0 out-of-bounds coordinates in Ampang while preserving original Metro coordinates.

---

# Milestone v1.0: Initial Release & Ampang Map

**Shipped:** 2026-11-24
**Phases:** 6 (21 plans)
**Requirements Covered:** 28 / 28 (100%)
**Audit Status:** Passed ([v1.0-MILESTONE-AUDIT.md](v1.0-MILESTONE-AUDIT.md))

## Shipped Deliverables

1. **Engine Reverse-Engineering & Documentation**
   - Complete technical documentation for city-kit architecture, vehicle rig loading, physics suspension controller, missions datasets, and WebAudio engine worklets with line citations against deobfuscated production chunks.
   - Formal JSON Schemas validating all game data formats (`map.json`, `kit.json`, `missions.json`, `races.json`, `sigils.json`, `playlist.json`, voice manifest).

2. **Toolkit CLI Core (`toolkit`)**
   - Unified Node.js CLI providing `extract`, `validate`, `pack`, `deploy`, `serve`, `verify`, and `doctor`.
   - Automated WebGPU browser test harness (`toolkit verify`) supporting boot, walk, and driving scenarios with CDP and screenshot capture.

3. **Model Context Protocol (MCP) Server**
   - 9 stdio-based MCP tools wrapping the CLI core, exposing full modding capabilities directly to AI agents.

4. **Blender Asset & Optimization Pipeline**
   - Headless Blender export tooling adhering to the game's conventions (meters, +Y-up, Draco compression, KTX2 textures, meshopt).
   - Proven Phase 5 kit merge contract (`_MATID`, palette material, scene graph linkage, hull physics colliders).

5. **Cyberpunk Ampang / KLCC Map v1 & Serve-Time Router**
   - Parametric map generator (`tools/generate-map.js`) producing the Jalan Ampang boulevard spine, street grids, and elevated LRT rail corridor.
   - Procedural 3D model of the Petronas Twin Towers with skybridge and podium integrated into city kit and placed at downtown coordinates.
   - Zero-dependency procedural minimap (600x500) and landuse (2048x2048) tile regeneration.
   - Data-only serve-time router (`toolkit serve`) enabling on-the-fly map switching via `GET /__map/<name>` with zero frontend bundle modification.
