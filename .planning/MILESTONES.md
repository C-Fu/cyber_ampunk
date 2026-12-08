# Milestones

## v2.1 Putrajaya Test World (Shipped: 2026-12-08)

**Phases completed:** 5 phases, 26 plans, 48 tasks

**Key accomplishments:**

- 1. [Rule 1 - Minor] npm install re-sorted the new devDep
- 1. [Rule 1 - Bug] Splice chose adjacent matched pairs and created bowties counted as validity drops
- Heights
- 1. [Rule 1 - Bug] Census-sum validity identity cannot include dropped in the buildings total
- PASS — fresh pin = historical pin + road names.
- 1. [Rule 2 - Missing critical functionality] `.gitattributes` binary guard for vendored bytes
- 1. [Rule 1 - Bug] Road-casing width expression rejected by style validation
- 1. [Rule 1 - Bug] Glyphs rasterized empty — `draw.text` never called
- Spike GO recorded on disk (anchor count 1), overlay Rm spliced under counted/parse-checked guard to the three-world ternary (+124 B), and the world allowlist single-sourced in `toolkit/lib/worlds.js` across all seven touchpoints with existing two-world builds still green.
- Landuse/minimap rasteriser parameterised behind a named-field opts object (water carve, bridge repaint, junction discs) with byte-identical legacy Ampang defaults, contracted by a runnable hash check; sharp 0.35.5 declared exact.
- Plan:
- Plan:
- Every GEN/ROUTE requirement now runs as a measured gate: the full offline phase check (11 sections, 4/4 self-check mutations caught), the 8-viewport 3-card title gate, and real-build CDP boot/walk/drive/select/direct-url/title proof on builds/putrajaya_test with Ampang + pristine metro regression and the verbatim VALIDATION full suite green.
- Deterministic OBB-first footprint decomposition (923 rects, 9.62% overfill on the active pin) plus bounded deepest-first road-corridor clearance (93.86% post-clearance union coverage), proven by a 19-test plain-Node fixture suite.
- generate-world now emits 1028 stride-7 filler rows from the 485 pin footprints (96.78% post-clearance union coverage, 9.62% overfill) with an additive buildings sidecar and a measured shape decision record.
- The filler-bearing Putrajaya world is deployed and independently verified: every emitted filler float is re-derived from the pin, every rect clears every non-bridge road under an independent segment-distance test (one real residual was found and fixed in rectify.js), and the sidecar/decision record cross-check with 8/8 self-check mutations caught.
- Filler colliders are proven real by a drive: the new drive-stop probe drove into filler row 936, read the numeric HUD, and observed the speed collapse from a 53-129 km/h peak to a settled 0 km/h within 12 m of the target centre in every run, never pressing F. The in-phase perf leg on the matched `nvidia|ampere|` ceiling fails the frame-p95 term (33.4 vs 18.48 ms), so the one-way lock is withheld and the merged-prism spike is armed.
- `generate-world` can be aimed at any contained pin (`--pin`), the bake dissolve splice was profiled and cut from O(F³) restarts to an ordered pair queue with byte-exact output (MVT probe 51.7 min → 59 s), and the second 800×800 m Merdeka bbox is now fully boot-proven: scratch pin `2026-12-07T135856Z__pbf`, boot verdict PASS.
- The measured gate is now three-world: putrajaya_test identity rows are contract rows with stable ids and asserted screenshots, subset runs can no longer pass over a failed row, and the offline check chain plus spawn≈0 run as parsed check rows with negative fixtures.
- Every new marker now has a negative fixture that fails for its own reason: the wrong-tree binding is rejected by the real servedMapNameMatches, the empty-buildings and mirrored-transform mutations are caught, extract ≡ viewer ≡ game map parity is computed from the single active pin with a mutant per comparator, and the pin re-decodes and re-generates to identical hashes while the capture stays 333/333.
- A scripted drive from the proven spawn crosses the nearest bridge (8 m-band span 1.0 with 6 close fast samples) and circles the nearest ring (-473 degrees, 109 in-band samples), with every target identity found from the active pin graph and every marker backed by a pure negative fixture.
- Bridge crossing, roundabout circling and the building-collision stop are now three contract rows (`putrajaya_test/{bridge-drive,roundabout-drive,drive-stop}`) with checked screenshots, isolated evidence under `builds/18-gate/`, a hash-identical Phase 17 directory and a recorded calibration document.
- The viewer is now proven in a real browser to render all four layers with zero off-origin requests under a live interceptor, and the perf mechanism is proven with exact-key adapter selection, six refused tamper variants, an Intel BLOCKED-ENV record and a control-evidence reclassification rule that can never weaken a ceiling.
- The assembled 35-row three-world gate ran end to end and recorded verdict PASS: every metro, Ampang and putrajaya_test row passed, the perf mechanism measured the present adapter against its own schema-2 entry, the absent Intel adapter stayed BLOCKED-ENV, the pristine control's ceiling failure was recorded as machine state, and the validation contract is signed with SC5 explicitly not fully met.

---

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
