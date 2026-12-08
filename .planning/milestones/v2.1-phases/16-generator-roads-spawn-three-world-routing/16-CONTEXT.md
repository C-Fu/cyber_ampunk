# Phase 16: Generator Roads, Spawn & Three-World Routing - Context

**Gathered:** 2026-12-06
**Status:** Ready for planning

<domain>
## Phase Boundary

Player can pick PUTRAJAYA_TEST from the same title shell as METRO/AMPANG, boot `?map=putrajaya_test` in the one build, spawn on a real Putrajaya road, and drive the road network while metro and Ampang stay green and the capture stays pristine. This phase delivers, in order: (1) the routing spike measuring the actual `Rm` map-root string in the shipped overlay bundle (recorded go/no-go before generator design locks), (2) the guarded overlay `Rm` splice tooling (Shape B, user-selected) + third title-shell card + single-sourced world allowlist, (3) the parameterized `toolkit generate-world` verb emitting the road skeleton world (map.roads graph + landuse/minimap rasters, square `texture.bounds`, deterministic spawn-on-road) from the active pin, (4) rasteriser parameterisation with Ampang byte-stability, and (5) in-phase CDP boot/walk/drive proof of the empty-lot (no buildings yet) world on `builds/putrajaya_test`.

Buildings/fillers are Phase 17; the three-world gate rows + perf are Phase 18. Locked inputs: heights {default 5 m, clamp [3,300], factor 3.66}, widths {motorway 20, trunk 16, primary 14, secondary 11, tertiary 9, minor 8, service 4}, active pin `2026-12-06T150400Z__pbf` (roads 1,442 / drivable 1,197; bridges 28, tunnels 6, roundabouts 12 by closed-ring proxy).

</domain>

<decisions>
## Implementation Decisions

### Routing Spike, Splice Tooling & Build Shape
- Spike first: Plan 01 Task 1 measures the actual `Rm` string in the shipped overlay bundle that `builds/ampang` deploys — settling the PITFALLS (frozen) vs ARCHITECTURE (existing ternary) discrepancy on disk — counts the splice anchor, and records a go/no-go with numeric exit criteria in the phase file before generator design locks.
- Splice tooling: new `tools/patch-worlds.js` following the D-16 pattern exactly (`tools/patch-train-animator.js` precedent): unique anchor counted before write, `node --check` before write, `--check`/`--revert` modes, before/after hashes recorded; overlay entry only, `captures/live/` never touched.
- Title shell: third card/button on the existing shell, display **PUTRAJAYA_TEST**, internal id `putrajaya_test` in every machine-facing slot (`?map=`, directory, `map.json.name`, `data-world`), ordered METRO → AMPUNK → PUTRAJAYA_TEST, same pick/boot wiring as the existing two.
- Build shape (Shape B): the splice lives in the overlay source so every overlay deploy routes three worlds; `toolkit deploy --map putrajaya_test` produces `builds/putrajaya_test` carrying all three map trees; a `builds/ampang` redeploy differs only by the splice (its gate rows stay green, proven in-phase); pristine `builds/metro` is explicitly not promised the new world.

### Roads Graph, Landuse Paint & Spawn
- Graph emission: centrelines split at snapped intersection nodes (tolerance locked in plan from Phase 14 geo practice); `oneway` kept as directed edges; tunnels excluded from graph AND paint with counts + spawn-connectivity check; bridges paint OVER the water carve so decks stay solid; roundabouts keep dense ring points, no island collider, spawn never on them.
- Raster + bounds: parameterised `generate-minimap.js` (opts object; Ampang extras — water polys handled as data, park/landmark aprons — opt-in) with Ampang output byte-stable (hash-checked); road paint + junction discs at 2048² using Phase 14 locked widths; `texture.bounds` SQUARE (±1200 both axes, computed from the same transform as placements — the research-proven shear trap if copied non-square from Ampang) while world bounds stay rectangular 2400×2000; minimap regenerated from the same graph.
- Spawn: deterministic geometric pick — drivable segment wholly inside bbox, length ≥60 m, straightness sampled, land-side (outside water polygons), never bridge/roundabout/tunnel, heading respects `oneway`; chosen osm_id + coordinates recorded in generation output; spawn-to-road distance ≈0 measured by the phase check. Names are never consulted (<50% correct in audit).
- In-phase proof: roads-first empty-lot world proven drivable in this phase — deploy `builds/putrajaya_test`, boot/walk/drive via the existing CDP verify harness (real spawn, drive along roads incl. a bridge deck staying solid). Full gate rows + perf ceilings are Phase 18.

### Generator Verb, Determinism & Checks
- Generator: `toolkit` verb `generate-world --center <lat,lon> --bbox <w×h> --out <dir>` (defaults from the active pin), no Putrajaya constants in the pipeline core, no geocoder; outputs validate against existing `tools/schemas/map-schema.js` unchanged; deploy via existing `toolkit deploy` extended with the new world.
- Determinism: byte-stable world files — sorted keys/arrays, fixed 7dp rounding from the geo module, deterministic PNG encoder already in tree, no timestamps/RNG inside `map.json`/rasters (provenance in sidecar records); re-run SHA-256 asserted in-phase.
- Phase check: new `tools/check-putrajaya-world.js` — schema+bounds validation, determinism re-run hash, square-`texture.bounds` assert, spawn distance≈0 recompute, tunnel/bridge/clip counts vs census. Phase 17 extends it for fillers; Phase 18 gate rows are separate.
- Allowlist: one JS definition (planner-locked home, e.g. `toolkit/lib/worlds.js`) consumed by serve, serve-contract, deploy, verify; the static shell card is hand-added in the overlay HTML and asserted by check (card + `data-world` present) — no runtime HTML generation, no churn to title-first boot.

### OpenCode's Discretion
- Exact snap tolerance value, spawn-candidate scoring order among qualifying segments, rasteriser opts field names, worlds-module filename, check-script internal organisation — standard approaches against the locked rules above.

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- Phase 14/15 outputs: geo module `toolkit/lib/geo/` (projection, clip, widths locked table, validity), bake verb + active-pin contract, viewer mounts in `toolkit/lib/serve.js` (pattern for stateless additions; serve-contract sourceCheck tokens must stay clean — retired `activeMap`/`__map/` strings must not reappear).
- `tools/generate-map.js` (Ampang generator: BOUNDS convention, bounds-snap road logic reused for spawn pick) and `tools/generate-minimap.js` (landuse channel recipe `boe`: solid iff R≥131 or G≥127.5 — the paint recipe this phase parameterises; its raster primitives were copied by the Phase 14 solidity sim).
- `tools/patch-train-animator.js` (D-16 guarded splice pattern: anchor counting, `--check`/`--revert`, hash recording) and `tools/patch-dual-buttons.js` (prior overlay splice that created the ampang/metro ternary the spike will measure).
- `toolkit/lib/deploy.js` + `verify.js` + serve-contract (world-list touchpoints to single-source; deploy shapes `builds/ampang` overlay vs `builds/metro` pristine).
- CDP verify harness (`toolkit verify` scenarios boot/walk/drive + `tools/run-verify-gate.js` 11-row gate) for the in-phase drive proof.

### Established Patterns
- Guarded splices are overlay-entry only with counted anchors and revert checks; captures stay byte-pristine (333/333 hook on every commit).
- Measured-not-declared gates with negative fixtures (v2.0 law): determinism, spawn≈0, square-bounds, and Ampang byte-stability are asserted by runnable checks, not prose.
- Deterministic generation is house law (seeded Ampang generator, hash-pinned extracts): sorted output, fixed rounding, SHA-256 comparisons.

### Integration Points
- `generate-world` verb reads the active pin (`mods/putrajaya_test/extract/active.json`) + geo module, writes `mods/putrajaya_test/overlay/maps/putrajaya_test/` (+ sidecar provenance), deploy copies trees into `builds/putrajaya_test`.
- Splice tool patches the overlay entry bundle; shell card lands in the overlay static shell; allowlist module consumed by serve/deploy/verify/serve-contract.
- Phase 17 consumes this phase's world output dir + check script and adds fillers; Phase 18 consumes all three builds' gate rows.

</code_context>

<specifics>
## Specific Ideas

- The routing spike is a recorded go/no-go gate, not a formality: if the measured `Rm` surface differs from both research readings (e.g. anchor not unique), the phase stops inside Plan 01 with evidence for a user decision rather than improvising around the bundle.
- Square `texture.bounds` is the phase's named trap (one span drives shader UV + heightfield in the bundle): the check asserts squareness from the same transform constants as placements, with a negative fixture (non-square bounds must fail).
- Ampang byte-stability is a hard regression contract: parameterising the rasteriser must not move a single byte of Ampang landuse/minimap output (hashes recorded before/after in the phase check).

</specifics>

<deferred>
## Deferred Ideas

- Buildings/fillers + clearance checker + second-bbox smoke — Phase 17 (GEN-05..07).
- Three-world gate rows, parity assertion, reproducibility row, per-adapter perf — Phase 18 (GATE-01..07).
- Pristine `builds/metro` carrying putrajaya_test — permanently out (Shape B record); missions/content for the new world — future milestone.

</deferred>
