# Milestones

## v2.0 Title-First Boot & Ampang Map v2 (Shipped: 2026-12-06)

**Phases completed:** 4 phases, 18 plans, 57 tasks

**Key accomplishments:**

- Container:
- Static CYBER_AMPUNK title with zero pre-pick network: one document, one bundle import, ENTER AMPUNK display copy over the internal `ampang` id, and a LINK FAILED/RETRY path that keeps the shell mounted.
- Verify now clicks the static shell (no navigation wait), proves the served map path is the requested world, counts map.json loads (exactly 1), and records a machine-readable probe of intro/HUD/story/AudioContext.
- `toolkit serve` is now proven stateless by a browser-free verdict whose every marker is observed FALSE against a deliberately wrong server, and a pristine capture-only `builds/metro` is producible from the CLI while `builds/ampang` keeps its mod deploy contract.
- `--scenario title` is a named, evidence-bearing gate: eight markers, a live WebGPU probe, the full request log, and three negative cases that each fail for the right reason.
- `--scenario select` proves the pick end-to-end (one map, one import, no re-mount, audio running with engine nodes) and `--direct-url` proves both deep links boot past the shell; three broken builds fail with the right marker and nothing else.
- `npm run verify:gate` runs the whole contract — ten rows across `builds/ampang` (shell) and a pristine `builds/metro` (real captured content, direct URL) — and exits 0 with every row PASS; a missing build exits 2 naming its deploy command.
- forma 0.4.2 is installed and proven as a headless CLI/MCP tool, the KLCC twins and a forma-built KL Tower load from the overlay kit into the captured game, and the whole contract stays green — 10/10 verify rows, pack ok, capture unmutated, and screenshots taken through the game's own render camera show both twins with their skybridge and the 402 m KL Tower standing on the street.
- `forma-build` is now a first-class toolkit verb — strict forma eval → normalize → mandatory lintglb → optional gltf-validator, one JSON object on stdout, stage-named failures, and no bytes written into `--out` unless every stage passes — and the merge contract that accepts its output by entry name is proven by three self-checking contract scripts.
- Both KLCC-core landmarks are authored in forma, merged into the shipped city kit, placed from the single landmark table, and proven in the running game — KL Tower reads as a tapered shaft under a neon crown at 421 m, and Saloma Link reads as a lit, diamond-latticed span across the canal corridor. Getting there surfaced three real engine constraints (placement legality, filler clearing, and how the instanced kit is culled) that are now enforced by the generator and by a camera-liveness check on every evidence shot.
- The five remaining landmarks are authored in forma, merged through the same single table, and proven in the running game: Ampang Point reads as a lit, four-storey mall; Cempaka, Cahaya and Pandan Indah read as one station family (a lit glass hall, a cyan platform line and pink horns under a named gantry, lettered with real text geometry); and Batu Caves reads as a lit hill town crowning the north end of the corridor. Getting there forced three decisions that are now written into the pipeline: how forma text is sized and placed, how kit materials are assigned to a landmark that is mostly one silhouette, and how the evidence camera must be framed for a sign that is 54 m wide.
- Phase 12 closes with every owned requirement proven by a command: the LRT stations carry

their real names as legible stroke-font signage in the game's own camera, the landmark kit is
gated four ways (build, pack, minimap, bounds), and the two-world boot matrix still passes 10/10
against a pristine metro build. Getting the lettering to read forced two structural decisions —
a RIGID glyph table generated into `glyphs.js`, and a per-row export pipeline — and the phase
ends with no unproven claim except the two that are honestly observations (sign legibility by
eye, and the optional `gltf-validator`).

- `toolkit verify --scenario perf` measures a 40 s scripted drive on both builds — draw calls, frame pacing and fleet density in one JSON artifact — against a ceiling derived from the pristine captured build and committed at `assets-src/perf/perf-ceiling.json` (NVIDIA Ampere, captured callsP95 29 → limit 34, intervalP95 33.2 ms → limit 36.52 ms), with six negative cases proving every fail-closed branch.
- The stride-6 row order is proven against the live instancer (authored rotY 0.7/scale 1.3 reads back exactly; the swapped control is told apart), the Saloma `rotY` degrees bug is confirmed live at 116.6° and corrected to π/2, and the Ampang map now carries 473 mount-pinned, street-facing, lit-index signs and 12 real billboards — all seed-deterministic generator output.
- 886 varied buildings (district window-family shares gated through the engine seed), 6,219 street props in three bands, 272 lamp-to-lamp cables — all generator data, all gated on the deployed build. The tree was authored, measured (116 tris, perf PASS) and then shipped as the D-10b gap: the pack landmark gate rejects a non-landmark `twr_` tower, and the plan forbids weakening that gate.
- Stations carry platforms, canopies and stairs over an open carriageway, a lit 4-car consist stands at every platform (motion unmet per D-12), and the Saloma LED now breathes in cyan/magenta kind-2 rows — measured period 4.0 s at R² 0.98, superseding the research estimate of 6.73 s. Colour is present (cyan 4.1%, magenta 2.6%); near-white 1.07% sits just over the plan's 1% probe line and is recorded, not threshold-tuned.
- Eleven catalogued landmark shots plus derived detail poses are captured through the game's own camera and judged on defining features (Batu gold/rainbow passes; Saloma/Ampang/KL-tower/station-letter assertions fail on measured misses, recorded plainly); the LED motion pair shows real breath motion under the plan threshold and the train pair reads `train_static` by the D-12 decision. The gate is now eleven rows — perf included — and passes 11/11 from fresh deploys.

**Known gaps / tech debt (carried forward, non-blocking):**

- Train colliders are static while the D-16 consists move — hulls do not follow the animation.
- MCP parity: `verify_boot` lacks the perf and serve scenarios (INT-02), and MCP `pack_deploy` builds a different shape than canonical `--map ampang` (INT-03).
- Station vertex compaction deferred: duplicate index push (7,612 submitted tris for 3,806 distinct) and 4–6× bloated vertex buffers on six kit nodes.
- Intel perf baseline repeat artifacts are unrecoverable (overwritten by the NVIDIA re-record under the same `builds/` filenames); the Intel ceiling entry is preserved with annotation, NVIDIA repeats are committed.
- Evidence PNGs are gitignored — a fresh clone must re-capture to re-judge VER-03 frames; the committed evidence is JSON under `assets-src/evidence/phase-13/`.
- No Nyquist `*-VALIDATION.md` artifacts exist for v2.0 phases (validate-phase was never run).

---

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
