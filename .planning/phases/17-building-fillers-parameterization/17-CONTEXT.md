# Phase 17: Building Fillers & Parameterization Proof - Context

**Gathered:** 2026-12-07
**Status:** Ready for planning

<domain>
## Phase Boundary

Player drives among collidable building boxes faithfully occupying the extracted footprints at resolved heights, and the maintainer has proof the pipeline is parameterized rather than Putrajaya-only. This phase delivers: the recorded building-shape budget spike (fillers default / merged-prism only on recorded fail), rect decomposition of the 485 extracted footprints into stride-7 fillers with one height each, the road-corridor clearance checker, the drive-stop collision proof, and the second-bbox parameterization smoke. Requirements: GEN-05, GEN-06, GEN-07.

Locked inputs from earlier phases: active pin `2026-12-06T150400Z__pbf` (485 buildings, heights 7 measured/14 levels/464 default = 95.7% fallback, max ~100 m); spawn osm 23844459; width table {20,16,14,11,9,8,4}; square `texture.bounds` ±1200; world graph 1500 nodes/1920 edges; kit singleton contract (one primitive per kit node); `check-putrajaya-world.js` exists (11 sections) and is extended here.

</domain>

<decisions>
## Implementation Decisions

### Footprint → Filler Decomposition
- Strategy: oriented minimum-area bounding rectangle first, then recursive split of the remainder (largest piece first) until coverage threshold or rect cap; every rect records its source `osm_id`; holes excluded from fill (courtyard stays open, counted).
- Coverage bar: polygon area coverage ≥85% per building and ≥95% aggregate, per-building shortfalls counted; low-coverage buildings still ship their rects (honesty over silent drop).
- Height: every rect of one building inherits that building's single resolved `render_height` (one resolver, no per-rect variation); minimum box height floor 3 m so a 5 m fallback still reads as a box.
- `seed` = stable hash of `osm_id` + rect index (deterministic, no RNG); yaw = OBB angle for OBB-derived rects, 0 for split rects; width/depth from rect dims exactly.

### Clearance Checker & Colliders
- Clearance rule: rect must stay outside every drivable road's painted half-width + 0.6 m margin (locked WIDTH_TABLE + Phase 16 road graph); violation → clip the rect against the road corridor and re-check; if the remainder is <4 m², drop and count. **Amended 2026-12-07 (user-approved):** the "<25% of the original" drop rule was removed after the measured probe showed it discarded real building area (aggregate post-clearance coverage 93.86% < the locked ≥95% bar). With only the <4 m² drop, the same probe measures **96.78%** union coverage, 923 rects, 102 violating rects, 65 dropped pieces (area 39, cap 18, recheck 7, iteration 1), 14 buildings below 85% (2 at zero) recorded honestly. The `droppedByCause.fraction` field is retained as 0 for sidecar shape compatibility. Water polygons get no clearance rule (lake-edge buildings allowed; spawn exclusion handles water).
- Colliders: engine colliders come automatically from fillers (stride-7 per kit contract) — no separate collider mesh; a CDP drive-stop probe asserts it (drive into a chosen building → speed ≈ 0). If the probe fails, fall back to explicit hull boxes in colider data (spiked, recorded).
- Bridges: bridge road segments are exempt from building clearance (deck is above/at road level); counted separately.
- Report: generation record gains `buildings: {footprints, rects, coveragePct, lowCoverage, holesExcluded, clippedRects, droppedRects, multiPolygons}` + clearance stats per class; asserted in `check-putrajaya-world.js`.

### Decision Record & Parameterization Proof
- Budget spike (opens the phase, recorded go/no-go): fillers ship if total rects ≤ ~2× Ampang filler budget (recorded from census), the boulevard drive/screenshot visual check passes, no loader error occurs, and in-phase schema-2 perf stays within the recorded envelope (full both-adapter proof is Phase 18). The merged-prism spike runs only on a recorded fail and must pass loader, triangle/draw-call, and collider-agreement probes before adoption.
- Decision record: `17-SHAPE-DECISION.md` in the phase dir with census numbers (485 / 95.7%), rect total + coverage, tri/draw estimates, per-criterion PASS/FAIL, chosen shape and why (one-way lock).
- Second bbox: small 800×800 m window elsewhere (e.g. central KL around Merdeka/KLCC, same source/zoom), baked to a scratch pin (never active), generated to a scratch world, boot-check only. Never flips `active.json` or touches `builds/`.
- In-phase drive proof: extend the existing CDP drive scenario on `builds/putrajaya_test` (after redeploy): drive toward the nearest building rect, assert speed collapse on contact (drive-stop), capture game-camera screenshot evidence.

### OpenCode's Discretion
- Rect cap per building, exact split heuristic ordering, clip implementation details, probe building selection, second-bbox exact centre (within the named city area) and its boot-check shape.

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `toolkit/lib/generate-world.js` (Phase 16): `buildGraph`/`pickSpawn` exports, r2 rounding, sorted deterministic emit, frozen sidecar writer — the decomposition/clearance code extends the same verb and is exported for check reuse.
- `toolkit/lib/geo/validity.js` (winding repair, hole handling, multipolygon flattening with counts) and `geo/widths.js` (locked table) and `geo/project.js` (transform) — the decomposition consumes normalized footprints and the same locked constants; never re-derives.
- `tools/check-putrajaya-world.js` (11 sections) + `--self-check` negative fixtures — the report/count/determinism assertions extend here (new sections for buildings/clearance).
- `mods/putrajaya_test/overlay/generation-record.json` frozen sidecar shape (16-03) — field set frozen; the `buildings` object is an additive field (allowed: adding fields is compatible; renaming is not).
- CDP harness (`toolkit verify`, scenarios drive/boot/walk) + `tools/capture-putrajaya-still.js` camera-seam recipe (16-04) for evidence screenshots.
- Phase 16 bake verb (`bake-extract`) for the scratch second-bbox pin (same source/zoom, never active).

### Established Patterns
- Measured-not-declared gates with negative fixtures (v2.0 law): coverage %, clearance counts, drive-stop speed collapse, determinism hash re-run.
- Decision records with numbers (Phase 14's height-census / width-sim / artifact-scan precedent) written into the phase dir and committed.
- Scratch artifacts stay out of active state: second-bbox pin is dated but `active.json` never flips; scratch world never deploys over `builds/`.

### Integration Points
- `generate-world` verb gains the buildings stage (after roads/paint, before sidecar write); the sidecar's `buildings` object is additive.
- `check-putrajaya-world.js` gains building sections + negative fixtures (mutation: shifted rect → spawn/clearance fail; dropped building count).
- `builds/putrajaya_test` redeployed for the drive-stop proof; Phase 18 gate rows consume the final build.

</code_context>

<specifics>
## Specific Ideas

- The 95.7% fallback skyline is the visual reality: most boxes are 5 m slabs with a handful of real-height towers. The decision record must present that plainly; the budget spike's visual check is judged on boulevard legibility, not "looks like Putrajaya".
- Kit singleton discipline: fillers require ZERO kit changes (proven path) — any prism fallback must be additive namespaced entries with Ampang indices byte-preserved (never renumber).
- Second-bbox smoke is cheap insurance for the future creation tool: it proves no Putrajaya constant leaked into the pipeline, without touching the active pin.

</specifics>

<deferred>
## Deferred Ideas

- Gate rows, parity assertion, both-adapter perf for the buildings world — Phase 18 (GATE-01..07).
- `building:part` podium exploitation, class-aware height defaults, authored detail on footprints — Future POLISH items in REQUIREMENTS.md, evidence-gated later.
- Import-a-location UI/geocoder consuming the parameterized pipeline — future creation-tool milestone (TOOL-01).

</deferred>
