# Roadmap: Threejs-Punk Ampang — Engine Docs, Modding Tooling & Localized Map

## Milestones

- ✅ **v1.0 MVP** — Phases 1–6 (shipped; archive: [milestones/v1.0-ROADMAP.md](milestones/v1.0-ROADMAP.md))
- ✅ **v1.1 Dual-World Routing** — Phases 7–9 (shipped; dual-world serve + Ampang map v1)
- ✅ **v2.0 Title-First Boot & Ampang Map v2** — Phases 10–13 (shipped 2026-12-06; archive: [milestones/v2.0-ROADMAP.md](milestones/v2.0-ROADMAP.md), requirements: [milestones/v2.0-REQUIREMENTS.md](milestones/v2.0-REQUIREMENTS.md), audit: [milestones/v2.0-MILESTONE-AUDIT.md](milestones/v2.0-MILESTONE-AUDIT.md))
- 🚧 **v2.1 Putrajaya Test World** — Phases 14–18 (active; numbering continues from v2.0's Phase 13 — no reset)

## Phases

**Phase Numbering:**
- Work items increment sequentially from last completed phase number (Phase 13)
- Decimal phases (14.1, 14.2) reserved for urgent insertions via `/gsd-insert-phase`

- [ ] **Phase 14: Bake Spikes, Pinned Extract & Shared Geo Module** - Pinned Putrajaya extract with provenance manifest, coverage census, locked transform/height/width rules
- [ ] **Phase 15: Offline MapLibre Viewer** - Standalone zero-network viewer over the pinned extract: cyberpunk road colours, extruded building boxes, height-source toggle
- [ ] **Phase 16: Generator Roads, Spawn & Three-World Routing** - `generate-world` verb ships drivable roads + spawn for `putrajaya_test`; Shape B `Rm` splice adds third title pick
- [ ] **Phase 17: Building Fillers & Parameterization Proof** - Collidable building boxes from footprints (fillers default, spike-gated); second-bbox smoke proves parameterization
- [ ] **Phase 18: Three-World Gate & Perf Proof** - Fail-closed gate rows for `putrajaya_test`: boot/walk/drive/perf/parity with negative fixtures, ceilings unweakened

<details>
<summary>✅ v2.0 Title-First Boot & Ampang Map v2 (Phases 10–13) — SHIPPED 2026-12-06</summary>

- [x] Phase 10: Boot Foundation — Stateless Serve & Import-Once Title (4/4 plans) — completed 2026-12-03
- [x] Phase 11: Boot Verification Contract (4/4 plans) — completed 2026-12-03
- [x] Phase 12: forma Adoption & Landmark Kit (5/5 plans) — completed 2026-12-04
- [x] Phase 13: Density Polish, Motion & Budget Verification (5/5 plans + gap closure + train animator D-16) — completed 2026-12-06

</details>

<details>
<summary>✅ v1.0 MVP (Phases 1–6) — SHIPPED</summary>

- [x] Phase 1: Capture Protection & Format RE / Schema Freeze
- [x] Phase 2: Toolkit CLI Core & Data Schemas
- [x] Phase 3: Verification Harness Hardening
- [x] Phase 4: MCP Server
- [x] Phase 5: Blender / Asset Pipeline (Round-Trip First)
- [x] Phase 6: Ampang/KLCC Map v1 & Map Selection

Full detail: [milestones/v1.0-ROADMAP.md](milestones/v1.0-ROADMAP.md)

</details>

## Phase Details

### Structure rationale (v2.1)

Research (`SUMMARY.md`) suggested four phases (14 bake+geo, 15 viewer, 16 generator+routing+buildings, 17 gate+perf). This roadmap **adopts that spine and splits the generator phase in two** (16 roads/routing, 17 buildings) — hence five phases, matching standard granularity:

- **Census before consumers:** bake fidelity, height coverage, and width solidity are empirical Phase-14 measurements whose numbers are inputs to every later spike.
- **Viewer before game geometry:** the pinned extract is judged in a forgiving renderer before it is translated into captured-build contracts.
- **Roads before buildings:** Phase 16 proves shell → routing splice-or-serve → loader → spawn-on-road → drive on the road skeleton alone, isolating boot-chain risk from building fidelity risk; Phase 17 then adds collidable boxes.
- **Spikes open their phase, never drift:** the routing spike (actual `Rm` string, Shape B recorded) is the first go/no-go gate of Phase 16; the building-shape budget spike (fillers default unless recorded fail conditions trigger merged prisms) opens Phase 17. Both are timeboxed with numeric exit criteria.
- **Gate fixtures are designed alongside their markers** in Phases 16–17 and only assembled/proven in Phase 18; retrofitting negative fixtures is the known expensive path.

**Locked reconciliations honoured (from `SUMMARY.md`, not re-derived):** MVT bake (OpenFreeMap z14) with mandatory stitch safeguards — dissolve per `osm_id`, clip to exact bbox only after stitching, boundary-artifact scan vs pre-recorded tolerance, Geofabrik PBF/osmium fallback emitting the identical schema on trigger; fillers default with the recorded budget rule (bucketed instancing and per-building kit assets not planned paths); square `texture.bounds` (one span drives both axes); one height resolver shared by viewer and generator (default/clamp locked from the Phase-14 census); bridge paint wins over the water carve; Shape B guarded overlay `Rm` splice (user-selected; Shape A rejected); pristine `builds/metro` not promised the new world; `captures/live/` byte-pristine throughout.

### Phase 14: Bake Spikes, Pinned Extract & Shared Geo Module
**Goal**: Maintainer can bake a pinned, provenance-recorded Putrajaya extract and rely on one locked geo conversion, one height resolver, and one highway-class width table for every downstream consumer
**Depends on**: Nothing (first phase of v2.1)
**Requirements**: BAKE-01, BAKE-02, BAKE-03, BAKE-04, BAKE-05, GEO-01, GEO-02, GEO-03, GEO-04, GEO-05
**Success Criteria** (what must be TRUE):
  1. Maintainer can bake the pinned 2400×2000 m Putra Mosque-core window and gets raw source bytes plus a manifest (centre lat/lon, bbox, source and TileJSON version, bake timestamp, per-tile SHA-256, feature counts) and an ODbL attribution sidecar — consuming the pinned files offline is sufficient for later consumers, and a re-bake creates a new dated pin instead of silently overwriting
  2. Bake output passes stitch safeguards: fragments dissolved per `osm_id` and clipped to the exact bbox only after stitching, a boundary-artifact scan against a pre-recorded tolerance counts straight-cut/sliver/duplicate/truncated features, and exceeding tolerance switches this window to the PBF fallback with the identical schema, the path taken recorded in the manifest
  3. Maintainer can read the published coverage census — counts by road class, building count, height-source histogram (measured / levels-derived / default), validity/repair/drop counts, features clipped at the bbox edge, roundabout/oneway/tunnel topology counts, and water area — before any downstream count or skyline claim is made
  4. Automated round-trip and asymmetric-anchor checks (mosque vs lake bearing) prove the single transform (`x = +east`, `z = −north`, 1 unit = 1 m, origin and metres-per-degree recorded): lng/lat → game → lng/lat stays under 1 m, and a mirrored east-west or north-south transform fails loudly
  5. Every building carries one bake-resolved height with recorded `height_source` (height → levels × 3.66 → documented default locked from the census, junk tags quarantined and counted, clamp range recorded), road widths come from the per-carriageway-way highway-class table locked by the offline landuse-solidity simulation (never PPJ reserve widths), and invalid footprints are repaired or dropped with counts — bake fails closed above the pre-recorded dropped-percentage threshold
**Plans**: TBD

### Phase 15: Offline MapLibre Viewer
**Goal**: Maintainer can open a standalone offline viewer over the pinned extract and judge roads, building heights, and height provenance at a glance in cyberpunk colours on plain polygons
**Depends on**: Phase 14
**Requirements**: VIEW-01, VIEW-02, VIEW-03, VIEW-04, VIEW-05
**Success Criteria** (what must be TRUE):
  1. Maintainer opens the viewer through the existing stateless `toolkit serve` (no new server process or bundler) and sees a dark local style with no basemap: class-coloured roads, buildings as fixed-height fill-extrusion boxes ramped in cyberpunk colours (pitched camera), flat water fill, and OSM attribution — with the vendored, version-pinned MapLibre worker wired
  2. Viewer makes zero network requests and contains no contour/DEM layer, hosted style URL, CDN reference, vendor host, or API-key string, proven by a string scan plus a blocked-network smoke check
  3. User can toggle height-source colouring (measured vs levels-derived vs default) driven by the resolver's per-building provenance
  4. User can read road-name labels on drivable ways, rendered offline from baked extract names (QA aid only; names are never load-bearing)
**Plans**: TBD
**UI hint**: yes

### Phase 16: Generator Roads, Spawn & Three-World Routing
**Goal**: Player can pick PUTRAJAYA_TEST from the same title shell as METRO/AMPANG, boot `?map=putrajaya_test` in the one build, spawn on a real Putrajaya road, and drive the road network while metro and Ampang stay green and the capture stays pristine
**Depends on**: Phase 15
**Requirements**: GEN-01, GEN-02, GEN-03, GEN-04, GEN-08, ROUTE-01, ROUTE-02, ROUTE-03
**Success Criteria** (what must be TRUE):
  1. Maintainer can run the parameterized `toolkit` generator verb (`--center`/`--bbox`/`--out`, no Putrajaya constants in the pipeline core, no geocoder) and the emitted `putrajaya_test` world (`map.json`, landuse, minimap) validates against the existing map schema and bounds checks unchanged, byte-stable across re-runs with identical SHA-256
  2. Player can drive the extracted road network: centrelines ship as the `map.roads` graph and are painted into landuse with junction discs so junctions stay solid, bridge centrelines paint over the water carve so decks stay solid, tunnels are dropped and counted with a spawn-connectivity check, and `texture.bounds` is square, computed from the same transform as placements
  3. Player spawns deterministically on a real drivable road — long, straight, land-side, inside the bbox, heading respecting `oneway`, never on a bridge segment or roundabout — with the chosen way recorded and spawn-to-road distance ≈ 0 measured
  4. Player can pick PUTRAJAYA_TEST from the same title shell and boot the new world in the one build: directory, `map.json.name`, `data-world`, and URL world all read `putrajaya_test`, delivered by the guarded overlay `Rm` splice (unique anchor counted before write, `node --check`, `--check`/`--revert` tooling; the routing spike measuring the actual `Rm` string opens this phase as a recorded go/no-go gate), and the three-world allowlist is single-sourced across serve, serve-contract, deploy, verify, and shell
  5. Parameterising the landuse/minimap rasteriser leaves Ampang output byte-stable (existing Ampang hashes and minimap/landmark checks unchanged and green); after all splice tooling runs, `captures/live/` is byte-pristine (333/333) and reverting the routing splice restores the overlay entry byte-identically (recorded hashes)
**Plans**: 5 plans

Plans:
- [x] 16-01-PLAN.md — Routing spike go/no-go (16-SPIKE-RECORD.md), guarded Rm splice tooling, single-sourced worlds allowlist
- [x] 16-02-PLAN.md — Rasteriser parameterisation with legacy-identical defaults, Ampang byte-stability scaffold check, sharp declaration
- [x] 16-03-PLAN.md — generate-world verb: roads graph (SNAP_TOL 2.0, same-layer splits), deterministic spawn, square bounds, frozen generation-record sidecar
- [x] 16-04-PLAN.md — deployThreeWorld (pristine-metro sourcing), third title card per UI-SPEC, game-camera still capture
- [x] 16-05-PLAN.md — Full check-putrajaya-world + --self-check negatives, title-layout backstops, CDP boot/walk/drive/select proof + regression

### Phase 17: Building Fillers & Parameterization Proof
**Goal**: Player drives among collidable building boxes faithfully occupying the extracted footprints at resolved heights, and the maintainer has proof the pipeline is parameterized rather than Putrajaya-only
**Depends on**: Phase 16
**Requirements**: GEN-05, GEN-06, GEN-07
**Success Criteria** (what must be TRUE):
  1. A building-shape decision record exists before bulk building generation, citing census numbers and budgets: stride-7 fillers are the default and ship unless recorded visual/budget fail conditions trigger the merged-prism spike, which must pass loader, triangle/draw-call, and collider-agreement probes before adoption (this budget spike opens the phase as a recorded go/no-go gate)
  2. Player encounters solid buildings at footprint locations and resolved heights: rectangles decomposed from footprints ship as fillers with engine colliders, driving into a building stops the car instead of passing through, and holes and multipolygons are handled with their counts reported
  3. No building box encroaches a carriageway: the clearance checker (rectangle vs road half-width plus margin) clips or drops violators with counts
  4. Maintainer can bake and generate a second small arbitrary bbox elsewhere and boot-check it, proving the pipeline is parameterized and not Putrajaya-only
**Plans**: TBD

### Phase 18: Three-World Gate & Perf Proof
**Goal**: Maintainer can trust `putrajaya_test` because the fail-closed gate proves title/boot/walk/drive identity, reproducibility, cross-consumer parity, and perf on both adapters — with metro and Ampang rows still green and no ceiling weakened
**Depends on**: Phase 17
**Requirements**: GATE-01, GATE-02, GATE-03, GATE-04, GATE-05, GATE-06, GATE-07
**Success Criteria** (what must be TRUE):
  1. The verify gate carries `putrajaya_test` rows — title pick, direct URL, boot, walk, and real-spawn drives including over a bridge and around a roundabout, a building-collision stop probe, spawn-to-road ≈ 0 assertion, and game-camera images — exiting non-zero on any regression
  2. Every new gate marker fails for the right reason on its negative fixture (mirrored transform, Putrajaya data under the metro tree, empty buildings), keeping the v2.0 fail-closed convention
  3. The gate asserts name == path == URL world binding and exactly one `map.json` fetch for the new world, plus the viewer offline/no-secrets assertions
  4. Re-bake and re-generate reproduce identical SHA-256 for the extract and world outputs, the final capture check is pristine, and parity holds: feature counts, extents, and spot features match across the single extract, the viewer, and the game map
  5. Perf for `putrajaya_test` is measured against both schema-2 per-adapter ceilings (`intel|gen-9|` and `nvidia|ampere|`) with tamper-refusing recompute and no ceiling weakened to pass, and all 11 pre-existing metro and Ampang gate rows remain green throughout
**Plans**: 6 plans (18-01 � 18-06)

## Progress

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 14. Bake Spikes, Pinned Extract & Shared Geo Module | 5/5 | Complete   | 2026-12-06 |
| 15. Offline MapLibre Viewer | 5/5 | Complete   | 2026-12-06 |
| 16. Generator Roads, Spawn & Three-World Routing | 5/5 | Complete   | 2026-12-07 |
| 17. Building Fillers & Parameterization Proof | 5/5 | Complete   | 2026-12-07 |
| 18. Three-World Gate & Perf Proof | 6/6 | Complete   | 2026-12-08 |

## Next

Plan Phase 14 with `/gsd-plan-phase 14`. Research flags: Phase 14's bake-fidelity spike *is* the research (exact-bbox counts do not exist yet); Phase 16's routing spike and Phase 17's building-shape spike carry the milestone's highest uncertainty — plan timeboxes and numeric exit criteria explicitly. Carried v2.0 candidates (moving train colliders, MCP/CLI parity, station vertex compaction, Intel perf repeat artifacts, Nyquist `VALIDATION.md`) stay deferred and out of v2.1 scope.
