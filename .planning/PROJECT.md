# Threejs-Punk Ampang — Engine Docs, Modding Tooling & Localized Map

## What This Is

A modding project for the captured "Threejs-Punk Drive" cyberpunk driving game (Three.js/WebGPU/Rapier production build, offline in `captures/live/`). The goal is to (1) fully reverse-engineer and document the game engine, (2) build modding tooling (MCP server + CLI + forma authoring pipeline) on top of that understanding, and (3) ship a localized Kuala Lumpur map — Ampang district with KLCC Petronas Twin Towers, Ampang streets/LRT rail, and other KL icons — keeping the game's futuristic cyberpunk theme. For the modder/agent working on it and the player who ultimately drives the result.

## Core Value

Driving through a recognizable, cyberpunk-styled Ampang/KLCC map in the captured game build — the map must load and be playable in the existing game without rebuilding it; map/content changes stay data-driven (exceptions are guarded, revertible overlay-entry splices only: the D-16 train animator and the v2.1 world-routing splice; the capture stays byte-pristine).

## Current State

**v2.0 "Title-First Boot & Ampang Map v2" shipped 2026-12-06** (Phases 10–13, 18 plans, 57 tasks; audit passed 30/30 on re-audit — see `.planning/milestones/v2.0-MILESTONE-AUDIT.md`).

- **Boot & serve:** stateless path-only `toolkit serve` (no process-global map state) + import-once static title shell. The title renders with zero pre-pick WebGPU/map/kit fetches; picking a world boots it in place — one bundle import, one map load, deterministic content. Display copy reads **ENTER AMPUNK**; the internal world id remains `ampang`.
- **Verification contract:** named gates for title/select/direct-url/boot/walk/drive/serve/perf — an 11-row two-world gate (`npm run verify:gate`) over the Ampang shell build and a pristine capture-only metro build, with fail-closed probes and negative fixtures on every marker.
- **Authoring pipeline:** `forma-3d` (dev dependency + global MCP) replaces Blender for landmarks — `forma-build` verb (strict eval → normalize → lintglb → optional gltf-validator), merge by entry name from the single landmark table, measured-triangle gates.
- **Content shipped:** nine `twr_` landmarks (KLCC twins, KL Tower, Saloma Link, Ampang Point, Cempaka/Cahaya/Pandan Indah LRT stations with stroke-font signage, Batu Caves); seed-deterministic density — 493 signs, 886 buildings, 6,219 props, 272 cables, 197 trees; per-adapter perf ceilings (schema 2: `intel|gen-9|`, `nvidia|ampere|`); Saloma LED breath measured at 4.0 s; moving LRT trains via the guarded D-16 bundle splice (`tools/patch-train-animator.js`, `?notrains` kill switch).
- **Known limitations carried forward:** train colliders stay static while consists move; MCP surface lags CLI (no perf/serve scenarios); station kit nodes need vertex compaction; Intel perf repeat artifacts were overwritten unrecoverably; evidence PNGs are gitignored (re-capture on a fresh clone); no Nyquist VALIDATION.md artifacts exist for v2.0 phases.

## Current State

**v2.1 "Putrajaya Test World" shipped 2026-12-08** (Phases 14–18, 26 plans, 48 tasks; audit: `.planning/v2.1-MILESTONE-AUDIT.md` → archived to `milestones/`).

- **Pinned extract:** Putrajaya 2400×2000 m at the Putra Mosque core, from OpenFreeMap z14 MVT; the measured boundary scan (14.04% > 1%) switched the window to the Geofabrik PBF/osmium path by the recorded rule. Census: 485 buildings (95.7% fallback heights, banner published), 1,442 roads (1,197 drivable), bridges 28 / tunnels 6. Active pin `2026-12-06T150400Z__pbf` (dated pins, never overwritten; ODbL attribution).
- **Shared geo module:** one transform (`x=+east`, `z=−north`, 1 unit = 1 m) with round-trip and mirrored-anchor fixtures; one height resolver (locked default 5 m, clamp [3,300], factor 3.66); simulation-locked width table (20/16/14/11/9/8/4).
- **Offline viewer:** `toolkit/viewer/` via stateless `toolkit serve` mounts `/__viewer/` + `/__extract/`; vendored MapLibre 6.21.0 with SHA-pinned bytes; height-ramped extrusions, height-source toggle, locally generated SDF glyph subset (54 codepoints, exact set), zero network requests (blocked-network smoke PASS in Phase 18).
- **Three-world routing (Shape B):** guarded overlay splices for `Rm` routing and the empty-collider guard (both counted-anchor, `node --check`, `--check`/`--revert`, capture byte-pristine, revert byte-identical); single-sourced allowlist `toolkit/lib/worlds.js`; third title card PUTRAJAYA_TEST.
- **Generated world:** `toolkit generate-world` (parameterized `--center/--bbox/--pin`), road graph 1,500 nodes / 1,920 edges painted into landuse with junction discs, bridge paint over water, square `texture.bounds`, deterministic spawn osm 23844459 (spawn-to-road 0.0054 m), 1,231 collidable filler boxes (96.69% union coverage, per-rect overfill enforced, clearance-checked).
- **Gate:** 35-row three-world matrix PASS on the present adapter with negative fixture per marker, viewer smoke, parity, reproducibility (redecode + regenerate hash identity), tamper-refusing perf mechanism.
- **Known gaps:** GATE-05 Intel leg unmeasured (BLOCKED-ENV, no Intel-Gen9 adapter; exact command recorded); perf ceiling currently not reproducible on this machine even for pristine metro (recorded, never weakened); Nyquist VALIDATION.md files remain draft; two drive-stop judgement calls (absolute tolerance at 0 prior, fail-closed prior) awaiting sign-off. Full list: `v2.1-MILESTONE-AUDIT.md` (archived).

## Current State

**v2.2 "Creation Tool UI" shipped 2026-12-13** (Phases 19–23, 21 plans, 58 tasks; audit: `.planning/milestones/v2.2-MILESTONE-AUDIT.md` → tech_debt, 22/22 requirements satisfied).

- **Creation tool:** dev-only `/__jobs` control plane on `toolkit serve` (loopback-only, off by default) with queueing, stage progress and tree-kill cancel; the create page with Nominatim search, click/drag bbox + resize handles, lat/lon entry and presets/custom sizes with a live metre preview; census summary, viewer handoff on the new pin, one-click deploy to `builds/creation` with the exact launch hint, and a visual-only wires overlay.
- **Proof:** one fresh Merdeka location driven through the whole flow (pick → job → census → viewer → deploy → boot + drive on `builds/creation`, 12/12 markers); new gate rows (`check/create-ui`, `check/jobs`, `check/handoff` + self-checks, `creation/browser-smoke`, opt-in `creation/e2e`), all wired to real check scripts with row negatives.
- **Certification:** PROOF-03 was closed by a developer-certified accepted bridge-drive flake over `gate-after-fix.json` (the bridge-drive row passes standalone repeatedly but is non-deterministic under full-matrix load; no threshold, dwell band, marker or ceiling was weakened).
- **Known gaps carried:** bridge-drive flake (accepted), Intel-Gen9 perf leg BLOCKED-ENV, Nyquist `VALIDATION.md` reconciliation, 21 stale REQUIREMENTS checkboxes, plus the audit's tech-debt list.

## Milestone v2.2 Creation Tool UI (shipped 2026-12-13)

**Goal:** Turn the parameterized Putrajaya pipeline into a usable import-a-location creation tool: pick any place on a map, generate a drivable world from it, preview it, and deploy it into the game.

**Target features:**
- Create page (`create.html`/`create.js`) in the viewer tree reusing vendored MapLibre; its own check permits exactly one external host (`nominatim.openstreetmap.org`) while `check-viewer`'s zero-network scope for the viewer page stays untouched
- Location input: place-name search (Nominatim, UA + rate-limited), map click/drag bbox pick, raw lat/lon; preset (800×800, 2400×2000) + custom W×H with live bbox preview
- Dev-only job endpoints on `toolkit serve` (`/__jobs/...`): strict validation (repo-contained out, world-name regex, fixed verb argv arrays, no shell interpolation), stage-level progress (stage, elapsed, log tail) for multi-minute bakes
- Outputs: census summary (buildings/roads/height-fallback share), auto-open the viewer on the new world, one-click deploy to the game build + launch hint
- End-to-end proof: one fresh location through the whole flow, booted and driven in the game in-phase; existing Putrajaya gate rows stay green
- Checks: create-page network scan (Nominatim-only), job-endpoint validation negatives (traversal/arg-injection/world-name), progress + e2e evidence

**Key context:** v2.2; research first (new ground: Nominatim usage policy, local exec-endpoint security, draw-bbox interaction); scope fenced to UI + jobs + checks + one E2E proof.

**Carried candidates (not scoped into v2.2):** GATE-05 Intel leg (needs Intel-Gen9 hardware), gate registry self-check rows, still.source metadata re-record, Nyquist `VALIDATION.md` reconciliation, drive-stop judgement-call sign-offs, moving train colliders, MCP/CLI parity, station vertex compaction, Intel perf repeat artifacts.

<details>
<summary>Archived: v2.0 milestone framing (shipped 2026-12-06)</summary>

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

</details>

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
- ✓ Title-first boot: static title shell with zero pre-pick 3D/map fetches, import-once in-place world pick, deterministic content — v2.0 (Phases 10–11)
- ✓ Stateless path-only serve + import-once overlay; pristine `builds/metro` and Ampang-base `builds/ampang` deploy shapes — v2.0 (Phases 10–11)
- ✓ Display-only ENTER AMPUNK label over the internal `ampang` id — v2.0 (Phase 10)
- ✓ Verification contract: title/select/direct-url/boot/walk/drive/serve/perf gates; 11-row two-world gate with fail-closed probes and negative fixtures — v2.0 (Phases 11, 13)
- ✓ forma-3d authoring pipeline (devDep + MCP, `forma-build` verb, normalize→merge, measured-tri gates) replacing Blender for landmarks — v2.0 (Phase 12)
- ✓ Nine `twr_` landmarks with stroke-font LRT signage (incl. A/N glyph fix) — v2.0 (Phases 12–13)
- ✓ Seed-deterministic density: 493 signs, 886 buildings, 6,219 props, 272 cables, 197 trees — v2.0 (Phase 13)
- ✓ Per-adapter perf ceilings (schema 2) and Saloma LED breath measured at 4.0 s — v2.0 (Phase 13)
- ✓ Moving LRT trains via guarded D-16 overlay splice (`?notrains` kill switch; static colliders — see Context) — v2.0 (Phase 13 gap closure)

- ✓ Baked, pinned Putrajaya vector extract (roads + building polygons, 2400×2000 m at the Putra Mosque core) consumed offline by the generator and the viewer — Phase 14 (PBF path decided by measured scan)
- ✓ MapLibre-style viewer: cyberpunk-coloured roads + 3D-extruded building boxes (resolved heights with provenance toggle), no contour lines, no detailed 3D models — Phase 15
- ✓ `toolkit` generator verb: pinned extract → drivable `?map=putrajaya_test` world (road graph + landuse paint, collidable filler boxes, spawn on a real road), parameterized by center/bbox/`--pin` — Phases 16–17
- ✓ Three-world title routing via guarded overlay splices (Rm + empty-collider), single-sourced allowlist, capture byte-pristine and revert proven — Phase 16
- ✓ Full verify-gate proof: 35-row three-world matrix, negative fixture per marker, viewer blocked-network smoke, parity, reproducibility, perf mechanism; capture 333/333 pristine — Phase 18
- ✓ Bake dissolve performance: O(F³) restarts → ordered pair queue with byte-exact output (MVT probe 51.7 min → 59 s) — Phase 17
- ✓ Second-bbox parameterization proof (Merdeka 800×800 m boot PASS) via contained `--pin` — Phase 17

Carried candidates (deferred): GATE-05 Intel leg (blocked-env, needs Intel-Gen9 hardware); moving train colliders; MCP/CLI parity; station vertex compaction; Intel perf repeat artifacts; Nyquist `VALIDATION.md` reconciliation; gate registry self-check rows; still.source metadata re-record.

### Active

<!-- Current scope. Building toward these. -->

- [ ] Create page with location search/pick/lat-lon + live bbox preview (Nominatim-only external host, checked)
- [ ] Dev-only validated job endpoints + stage progress on `toolkit serve`
- [ ] Census summary, auto-open viewer, one-click deploy of the generated world
- [ ] One fresh-location end-to-end proof (boot + drive in game) with existing gate rows green

### Out of Scope

<!-- Explicit boundaries. Includes reasoning to prevent re-adding. -->

- Contour lines / terrain elevation rendering (MapLibre `contours` layer from the linked example) — explicitly excluded by the user; v2.1 is flat roads + building polygons only
- Detailed cyberpunk 3D models for putrajaya_test (landmark meshes, neon signage, street props, traffic) — v2.1 uses cyberpunk *colours on plain polygons* only; authored detail is a later milestone
- Live tile streaming / API-key TileJSON in the shipped viewer or game world — data is baked to a pinned offline extract (captured build must run with zero network)
- Import-a-location UI / geocoder (type a place → world) — v2.1 generator is parameterized by center/bbox; the creation-tool UI is the future milestone it enables
- Patching the game's minified bundle logic beyond the guarded overlay-entry splices — map/content changes go through data + assets (kit.glb, map.json); the train animator (`tools/patch-train-animator.js`, D-16), the v2.1 world-routing splice (`Rm`, Shape B, `tools/patch-worlds.js`) and the v2.1 empty-collider guard (`GX()` null on empty list, `tools/patch-empty-colliders.js`) are the exceptions: overlay-entry only, anchor counted, `--check`/`--revert`, capture byte-pristine. Shape A (per-world builds, zero splice) was considered in v2.1 research and rejected by the user in favour of one title shell with three worlds; the pristine `builds/metro` is not promised the new world
- New missions/dialogue/NPC content — deferred beyond v2.0; v2.0 shipped boot flow + map visuals only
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
- **v2.0 shipped 2026-12-06** (Phases 10–13): title-first boot, forma landmark pipeline (nine `twr_` landmarks), seed-deterministic density (493 signs / 886 buildings / 6,219 props / 272 cables / 197 trees), per-adapter perf ceilings (schema 2), measured 4.0 s Saloma LED breath, and moving trains via the guarded D-16 splice. Full record: `.planning/milestones/v2.0-MILESTONE-AUDIT.md`, `.planning/MILESTONES.md`, `.planning/RETROSPECTIVE.md`.
- **D-16 splice boundary:** only `mods/ampang/overlay/assets/index-BF0aHqAk.js` (the deployed entry) is patched; `captures/live/` remains byte-pristine (capture check 333/333). Train colliders are static — consists move through where their hulls stand. `?notrains` disables animation.
- **Known v2.0 tech debt:** MCP verify/pack parity gaps (INT-02/03), station vertex compaction (duplicate index, bloated buffers), unrecoverable Intel perf repeat artifacts, gitignored evidence PNGs, missing Nyquist VALIDATION.md artifacts. Details in the v2.0 audit's tech_debt list.

## Constraints

- **Tech stack**: Node.js tooling (matches existing scripts); MCP server in Node; **forma (`forma-3d`, MCP + CLI)** for landmark/kit mesh authoring (replaces Blender); game build stays as captured (no rebuild).
- **Compatibility**: All map/data mods must load in the captured build unchanged — formats must match exactly what the bundle's loaders expect (validated via verification scripts + boot test).
- **Legal/ownership**: Upstream game is MIT licensed (Copyright (c) 2026 Anderson Mancini and Sunag); user directed publishing the three-world build to GitHub Pages on 2026-12-09 (supersedes the earlier personal-use-only rule). Embedded third-party libraries (three.js MIT, Rapier Apache-2.0, MapLibre BSD-3) keep their notices; OSM data stays ODbL-attributed.
- **Fragility**: Hashed filenames and WASM decoders are version-pinned; a future live-site rebuild invalidates bundle-derived knowledge — docs must record bundle offsets/names alongside semantic meaning.
- **Performance (v2.0)**: Map v2 additions must stay within the captured build's draw-call budget — the title screen must not pay for world loading, and new kit pieces use instancing + KTX2 or GLB PBR.
- **Tooling license**: forma is GPL-3.0 — used as a dev/build tool only; nothing from it is redistributed inside the game build.
- **Bundle boundary (amended by D-16, extended by v2.1 Shape B and the empty-collider guard)**: the captured build in `captures/live/` is never modified. Bundle-logic changes exist only as guarded, revertible splices in the overlay entry: the train-animator splice (`tools/patch-train-animator.js` with `--check`/`--revert`; `?notrains` kill switch), the v2.1 world-routing `Rm` splice (`tools/patch-worlds.js` with `--check`/`--revert`, anchor counted before write), and the v2.1 empty-collider guard (`tools/patch-empty-colliders.js` — `GX()` returns null when the collider box list is empty, matching the bundle's own null handling for non-city worlds; user-approved 2026-12-07 so the empty-lot putrajaya_test world can boot before Phase 17 buildings exist; inert once colliders exist). Research measured that a third world in one build is impossible by data alone (hardcoded map root), so the routing splice is the recorded Shape B decision.

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Author new map data + assets instead of patching the bundle | Game logic untouched = compatible across rebuilds, mods stay declarative | ✓ Good (sole exception: guarded D-16 train splice) |
| Tooling shape: MCP server + CLI core + Blender authoring pipeline | Agent-driven modding workflow; Blender for landmark model creation | ⚠️ Revisit — forma replaced Blender for landmarks in v2.0; MCP + CLI core retained |
| Full engine reference docs (not just map pipeline) | Deep understanding enables feature/expansion work beyond v1 | ✓ Good |
| Docs as Markdown + machine-readable JSON schemas | Schemas let tooling validate mods; docs readable by agents and humans | ✓ Good |
| Map-first sequencing: build map pipeline + just-in-time tooling, deepen docs in parallel | Sees the Ampang map working ASAP while building the foundation | ✓ Good |
| Map only for v1 (missions/vehicles deferred to v2) | Reduce risk; prove the map pipeline before expanding content scope | ✓ Good |
| Author landmarks with forma instead of Blender in v2.0 | ~90% smaller install, faster eval, first-class MCP + CLI, deterministic GLB export; B-rep boolean/subsurf coverage is enough for architectural kit | ✓ Good — shipped v2.0 (nine landmarks via the forma-build pipeline) |
| Title-first boot: defer all 3D/map init until a world is chosen | Removes wasted metro preload and makes world choice explicit | ✓ Good — shipped v2.0 |
| Display-only AMPUNK rename; keep `ampang` as the internal id | Avoids churn across URLs, serve routes, data files and tests | ✓ Good — shipped v2.0 |
| Minimap/landuse regenerated from generator data | Keeps in-game maps faithful to new geometry | ✓ Good — regenerated and gate-checked against new geometry in v2.0 |
| Stateless path-only serve (kill the process-global `activeMap` router) | Concurrent/reordered requests could swap worlds mid-load ("wrong content after reload") | ✓ Good — proven by serve-contract + concurrency probes |
| Measured-not-declared gates: fail-closed probes + negative fixtures on every marker | Declared PASSes repeatedly hid broken builds (empty-build title PASS, false-PASS markers) | ✓ Good — 11-row gate; each marker fails for the right reason on its fixture |
| Seed-deterministic generator as single source for density | Signs/buildings/props/cables/trees must regenerate byte-identically and stay gate-checkable | ✓ Good — identical hashes across runs; checkers recompute from `map.json` |
| Per-adapter perf ceilings (schema 2, tamper-refusing recompute) | Intel and NVIDIA frames are not comparable; one shared ceiling would be fiction on one side | ✓ Good — Intel (`intel/gen-9`) + NVIDIA (`nvidia/ampere`) entries; unknown adapter fails closed until re-recorded |
| D-16: guarded bundle splice for train motion (supersedes D-12 no-patch rule) | No stateless data path animates a new instance; user authorized revisiting D-12 | ✓ Good — motion measured (centroidDx 42px, 3.89 m/s); limitation: colliders static |
| Never weaken a gate to ship — record the gap, fix the contract (tree D-10b) | Pack landmark gate rejected the non-landmark `twr_tree`; weakening it would devalue every other gate | ✓ Good — trees shipped later via the `byName`/`extraByName` split with pack green |
| v2.1 routing Shape B: one title shell, three worlds via guarded overlay `Rm` splice | Research measured the map root is hardcoded (`Rm`); data alone cannot add a third world to one build — per-world-builds Shape A rejected by user | ✓ Good — spike measured anchor count 1 on the shipped overlay; splice live with round-trip revert proof; capture pristine |
| v2.1 empty-collider guard as a third guarded overlay splice | Empty-lot putrajaya_test world ships zero colliders until Phase 17; the bundle's `GX()` merge crashes on the empty list (LINK FAILED). Guard returns the bundle's own null path; inert once colliders exist | ✓ Good (user-approved 2026-12-07) — overlay-entry only, `--check`/`--revert`, capture pristine |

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
*Last updated: 2026-12-13 after v2.2 milestone completion*
