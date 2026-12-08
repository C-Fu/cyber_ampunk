# Requirements: Threejs-Punk Ampang — Engine Docs, Modding Tooling & Localized Map

**Defined:** 2026-12-06
**Milestone:** v2.1 Putrajaya Test World
**Core Value:** Driving through a recognizable, cyberpunk-styled Ampang/KLCC map in the captured game build — the map must load and be playable in the existing game without rebuilding it; map/content changes stay data-driven (exceptions are guarded, revertible overlay-entry splices only: the D-16 train animator and the v2.1 world-routing splice; the capture stays byte-pristine).

## v2.1 Requirements

Requirements for this milestone. Each maps to exactly one roadmap phase (traceability filled by the roadmapper). Scope was user-confirmed 2026-12-06 after the four-agent research pass (`.planning/research/`); research reconciliations in `SUMMARY.md` are requirements input, not re-derived downstream.

### Bake — Pinned Putrajaya Extract

- [x] **BAKE-01**: Maintainer can bake the Putrajaya extract (roads, building polygons, minimal water) for the pinned 2400×2000 m window centred on the Putra Mosque core, producing raw source bytes plus a manifest recording centre lat/lon, bbox, source and TileJSON version, bake timestamp, per-tile SHA-256, and feature counts — consumed offline thereafter, never silently overwritten (re-bake = new dated pin)
- [x] **BAKE-02**: Bake stitches tiles by dissolving fragments per `osm_id` and clipping to the exact bbox only after stitching; a boundary-artifact scan against a pre-recorded tolerance counts straight-cut/sliver/duplicate/truncated features, and exceeding tolerance switches the window to the Geofabrik PBF/osmium fallback emitting the identical normalized schema (which path was taken is recorded in the manifest)
- [x] **BAKE-03**: Bake publishes a coverage census — counts by road class, building count, height-source histogram (measured / levels-derived / default), validity/repair/drop counts, features clipped at bbox edge, roundabout/oneway/tunnel topology counts, water area — before any downstream count or skyline claim is made
- [x] **BAKE-04**: The extract carries an ODbL attribution sidecar (© OpenStreetMap contributors) and the viewer shows OSM attribution; data stays personal-use and undistributed
- [x] **BAKE-05**: Viewer and generator consume only the pinned extract files with the network disabled; neither fetches live tiles, hosted styles, or keyed TileJSON at runtime

### Geo — Shared Conversion Module

- [x] **GEO-01**: One shared geo module converts lng/lat to game metres in exactly one place (`x = +east`, `z = −north`, 1 unit = 1 m), with origin and metres-per-degree factors recorded in the manifest and a unit round-trip check (lng/lat → game → lng/lat < 1 m)
- [x] **GEO-02**: Asymmetric anchor fixtures (e.g. mosque vs lake bearing) exist as automated checks that fail loudly if the transform is mirrored east-west or north-south
- [x] **GEO-03**: One height resolver, shared by viewer and generator, resolves every building height once at bake (`height` → `building:levels × 3.66` → documented default), with junk tags quarantined and counted, a recorded clamp range, and `height_source` stored per building; the default constant/clamp are locked from the BAKE-03 census and recorded, not copied per consumer
- [x] **GEO-04**: Road widths come from a highway-class table applied per carriageway-way (never PPJ road-reserve widths), locked by an offline landuse-solidity simulation whose recorded results fix the final values before bulk generation
- [x] **GEO-05**: Invalid or degenerate building footprints are repaired or dropped with counts at bake; bake fails closed above a pre-recorded dropped-percentage threshold instead of shipping broken geometry downstream

### Viewer — Standalone MapLibre Preview

- [x] **VIEW-01**: Maintainer can open a standalone viewer serving the pinned extract offline (vendored, version-pinned MapLibre GL with worker wired): dark local style with no basemap or hosted style, class-coloured roads, buildings as fixed-height `fill-extrusion` boxes height-ramped in cyberpunk colours on plain polygons, flat water fill, OSM attribution, pitched camera
- [x] **VIEW-02**: Viewer contains no contour/DEM layer, hosted style URL, CDN reference, vendor host, or API-key string, and makes zero network requests — proven by a string scan plus a blocked-network smoke check
- [x] **VIEW-03**: User can toggle height-source colouring in the viewer (measured vs levels-derived vs default) from the resolver's per-building provenance
- [x] **VIEW-04**: User can see road-name labels on drivable ways in the viewer, rendered offline from baked extract names (QA aid only; names are never load-bearing)
- [x] **VIEW-05**: Viewer is served by the existing stateless `toolkit serve` alongside the game builds, with no new server process or bundler

### Generator — Extract → Drivable World

- [x] **GEN-01**: Maintainer can run a `toolkit` generator verb (e.g. `generate-world --center <lat,lon> --bbox <w×h> --out <dir>`) on any bbox with deterministic output; Putrajaya is the first invocation with no Putrajaya constants hardcoded in the pipeline core and no geocoder/UI
- [x] **GEN-02**: Generator emits the `putrajaya_test` world (`map.json`, `landuse`, `minimap`) validating against the existing map schema and bounds checks unchanged, byte-stable across re-runs (identical SHA-256)
- [x] **GEN-03**: Drivable roads ship as the `map.roads` graph plus the same centrelines painted into landuse with junction discs in the raster (no road geometry): bridge centrelines paint over the water carve so bridge decks stay solid, tunnels are dropped and counted with a spawn-connectivity check, and `texture.bounds` is square and computed from the same transform as placements
- [x] **GEN-04**: Spawn is deterministically picked on a real drivable road (geometric length/straightness/land-side/inside-bbox criteria, heading respecting `oneway`, never on a bridge segment or roundabout), the chosen way is recorded, and spawn-to-road distance ≈ 0 is measured by the gate
- [x] **GEN-05**: Buildings ship as stride-7 filler boxes with engine colliders via rectangle decomposition of footprints, with a clearance checker (rectangle vs road half-width + margin) that clips/drops violators with counts; holes and multipolygons are handled and their counts reported
- [x] **GEN-06**: A building-shape decision record exists before bulk generation, citing census numbers and budgets: fillers are the default and ship unless recorded visual/budget fail conditions trigger the merged-prism spike (which must pass loader, triangle/draw-call, and collider-agreement probes before adoption)
- [x] **GEN-07**: Maintainer can run a second-bbox smoke (bake + generate a small arbitrary bbox elsewhere + boot-check) proving the pipeline is parameterized, not Putrajaya-only
- [x] **GEN-08**: Parameterising the landuse/minimap rasteriser leaves Ampang output byte-stable (existing Ampang hashes and minimap/landmark checks unchanged and green)

### Routing — Third World, One Title (Shape B)

- [x] **ROUTE-01**: Player can pick PUTRAJAYA_TEST from the same title shell as METRO/AMPANG and boot `?map=putrajaya_test` in the one build — directory, `map.json.name`, `data-world`, and URL world all read `putrajaya_test` — via a guarded overlay `Rm` splice (unique anchor counted before write, `node --check`, `--check`/`--revert` tooling); pristine `builds/metro` is not promised the new world
- [x] **ROUTE-02**: The world allowlist (`metro`, `ampang`, `putrajaya_test`) is single-sourced — serve, serve-contract, deploy, verify, and shell read one definition instead of four duplicated lists
- [x] **ROUTE-03**: After all splice tooling runs, `captures/live/` is byte-pristine (333/333) and reverting the routing splice restores the overlay entry byte-identically (recorded hashes)

### Gate Proof — Measured, Fail-Closed

- [x] **GATE-01**: The verify gate gains putrajaya_test rows — title select, direct URL, boot, walk, and real-spawn drives (including over a bridge and around a roundabout), a building-collision stop probe, spawn-to-road ≈ 0 assertion, and game-camera screenshots — exiting non-zero on any regression
- [x] **GATE-02**: Every new gate marker has a negative fixture that fails for the right reason (e.g. mirrored transform, Putrajaya data under the metro tree, empty buildings), in the v2.0 fail-closed convention
- [x] **GATE-03**: Gate asserts name == path == URL world binding and exactly one `map.json` fetch for the new world, plus the viewer offline/no-secrets assertions (VIEW-02)
- [x] **GATE-04**: Gate proves reproducibility: re-bake/re-generate reproduces identical SHA-256 for the extract and world outputs, and the final capture check is pristine
- [ ] **GATE-05**: Gate measures putrajaya_test perf against both schema-2 per-adapter ceilings (`intel|gen-9|` and `nvidia|ampere|`) with tamper-refusing recompute; no ceiling is weakened to pass
- [x] **GATE-06**: Parity assertion proves the single extract is what both consumers show: feature counts, extents, and spot features match across extract, viewer, and game map
- [x] **GATE-07**: All pre-existing metro and Ampang gate rows (11) remain green throughout — the new world is additive, never a regression

## Future Requirements

Deferred beyond v2.1. Tracked but not in this roadmap.

### Creation Tool (future milestone seeded by v2.1)

- **TOOL-01**: User can type/search a place name and generate a drivable world (geocoding + import UI consuming the parameterized generator verb)
- **TOOL-02**: Extracts beyond GeoJSON scale (PMTiles packaging) if feature counts outgrow the single-file viewer source
- **TOOL-03**: MCP exposure of bake/generate verbs at parity with the CLI (carried v2.0 candidate, not scoped here)

### Polish & Fidelity (post-proof, only if evidence calls for it)

- **POLISH-01**: Junction clustering for roundabout complexes if first-pass junction paint looks/drives broken
- **POLISH-02**: `building:part`/podium bases in-game if the BAKE-03 census shows meaningful share
- **POLISH-03**: Class/footprint-aware height defaults if the census shows the fallback dominates and the skyline looks wrong
- **POLISH-04**: Authored detail pass (landmark meshes, signage, props) on extract footprints — its own milestone, evaluated on v2.1 evidence

## Out of Scope

Explicitly excluded from v2.1. Documented to prevent scope creep.

| Feature | Reason |
|---------|--------|
| Contour lines, DEM, terrain-following roads | User-explicit exclusion (the linked MapLibre example's contour source does not come along); the world is honestly flat at y=0 |
| Detailed cyberpunk 3D models (landmarks, neon signage, props, trees, window/roof detail) | Plain polygons in cyberpunk *colours* only — modelled detail proves nothing about the tile pipeline and is a later milestone (POLISH-04) |
| Live tile streaming, hosted basemap styles, API-key TileJSON in viewer or game | Breaks the offline captured-build rule and determinism; bright hosted styling explicitly unwanted |
| Import-a-location UI / geocoder (type a place → world) | The future creation-tool milestone (TOOL-01); v2.1 ships the parameterized CLI verb it will consume |
| Procedural infill of buildings/roads where OSM is empty | Destroys evidentiary value: gaps are reported as data truth (BAKE-03), never hallucinated by the generator |
| Lane graph, oneway enforcement, turn restrictions, traffic AI, navmesh | Player drives freely in this game; a drivable surface plus spawn heading is the whole v2.1 contract |
| Missions/races/sigils rebinding for Putrajaya | Content milestone, deferred since v2.0; putrajaya_test boots with walk/drive proof only |
| POI/indoor/address layers beyond roads + buildings + minimal water | Every extra layer is a new failure surface in the captured build for zero gate value |
| ML/semantic building extraction from imagery | Non-deterministic and antithetical to the pinned/deterministic pipeline convention |
| Shape A routing (per-world builds, zero splice); promising putrajaya_test in pristine `builds/metro` | Considered in research and rejected by the user for Shape B (one title, three worlds); pristine metro stays capture-only |
| Any modification under `captures/live/`, or bundle patching beyond the guarded overlay splices (D-16 train animator, v2.1 `Rm` routing) | Capture byte-pristine is the compatibility contract; splices are overlay-entry only with `--check`/`--revert` |
| Carried v2.0 tech debt (moving train colliders, MCP/CLI parity, station vertex compaction, Intel perf artifacts, Nyquist VALIDATION.md) | Recorded candidates, explicitly not scoped into v2.1 |

## Traceability

Which phases cover which requirements. Filled during roadmap creation — each v2.1 requirement maps to exactly one phase.

| Requirement | Phase | Status |
|-------------|-------|--------|
| BAKE-01 | Phase $2 | Complete |
| BAKE-02 | Phase $2 | Complete |
| BAKE-03 | Phase $2 | Complete |
| BAKE-04 | Phase $2 | Complete |
| BAKE-05 | Phase $2 | Complete |
| GEO-01 | Phase $2 | Complete |
| GEO-02 | Phase $2 | Complete |
| GEO-03 | Phase $2 | Complete |
| GEO-04 | Phase $2 | Complete |
| GEO-05 | Phase $2 | Complete |
| VIEW-01 | Phase $2 | Complete |
| VIEW-02 | Phase $2 | Complete |
| VIEW-03 | Phase $2 | Complete |
| VIEW-04 | Phase $2 | Complete |
| VIEW-05 | Phase $2 | Complete |
| GEN-01 | Phase $2 | Complete |
| GEN-02 | Phase $2 | Complete |
| GEN-03 | Phase $2 | Complete |
| GEN-04 | Phase $2 | Complete |
| GEN-08 | Phase $2 | Complete |
| ROUTE-01 | Phase $2 | Complete |
| ROUTE-02 | Phase $2 | Complete |
| ROUTE-03 | Phase $2 | Complete |
| GEN-05 | Phase $2 | Complete |
| GEN-06 | Phase $2 | Complete |
| GEN-07 | Phase $2 | Complete |
| GATE-01 | Phase $2 | Complete |
| GATE-02 | Phase $2 | Complete |
| GATE-03 | Phase $2 | Complete |
| GATE-04 | Phase $2 | Complete |
| GATE-05 | Phase $2 | Complete |
| GATE-06 | Phase $2 | Complete |
| GATE-07 | Phase $2 | Complete |

**Coverage:**
- v2.1 requirements: 33 total
- Mapped to phases: 33
- Unmapped: 0 ✓

---
*Requirements defined: 2026-12-06*
*Last updated: 2026-12-06 after v2.1 roadmap creation (Phases 14–18; research generator phase split into roads/routing + buildings, reconciliations locked — see ROADMAP.md)*
