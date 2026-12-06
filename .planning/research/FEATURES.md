# Feature Research

**Domain:** Baked vector-tile/OSM extract → MapLibre preview + drivable game world (v2.1 Putrajaya test world, a subsequent milestone on the existing Ampang/modding project)
**Researched:** 2026-12-06
**Confidence:** MEDIUM — patterns are HIGH confidence (official MapLibre/OpenMapTiles docs); Putrajaya-specific numbers are MEDIUM/LOW (2018 peer-reviewed audit of Perbadanan Putrajaya vs OSM data, now ~8 years stale; live Overpass counts for the exact bbox were blocked from this host — 406/429 — so the bake step itself must self-report coverage, see Gaps)

> Scope discipline: this document covers **only the new v2.1 features**. Already-built systems (Ampang generator world, metro world, title/`?map=` routing, forma pipeline, bounds-snapping, verify gate) are treated as dependencies, not re-researched.

## Feature Landscape

### Table Stakes (Users Expect These)

Features users assume exist. Missing these = product feels incomplete — or, here, the world doesn't load/drive at all.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| **Pinned, offline extract with provenance manifest** | A "test world" claim is meaningless if the data moves underfoot; the captured game must also run with zero network | MEDIUM | Bake ONE bbox (2400×2000 m at Putra Mosque core, same extent as Ampang BOUNDS) to GeoJSON (roads/buildings/water-minimal) stored in-repo, plus a manifest: center lat/lon, bbox, source (Overpass/PBF), bake timestamp, feature counts, file hash, ODbL attribution. Re-bake = new dated file, never silent overwrite. Comparable projects (osm2unity, Osmundi, Planetiler flows) all bake offline first, generate at build time — never stream live tiles into a game. |
| **Road filtering + width-per-highway-class table** | OSM roads are centerlines with a `highway` tag; everything downstream (viewer line width, game ribbon width, spawn choice) keys off class | MEDIUM | Drivable subset only: motorway/trunk/primary/secondary/tertiary/residential/unclassified/unclassified+links+roundabout ways. Exclude footway/path/steps/cycleway/track/pedestrian/construction from the *drivable* surface (they may still render in viewer, greyed). Widths must be **per-carriageway-way** widths, not road-reserve widths — Putrajaya boulevards are dual carriageways mapped as two one-way ways; full-width-per-class would double them. Suggested starting table (game meters, per way): motorway/trunk 9–11, primary 8–10, secondary 7–9, tertiary 6–8, residential/unclassified 5–7, service 3.5–5, links judged by parent. PPJ design reserves (spine 32 m, local 22 m, access 16 m) are *reserves incl. verges*, not carriageway — do not use them as ribbon widths or ribbons will swallow buildings. |
| **Road ribbons/polygons with gap-free junctions** | A centerline is not drivable; the player must cross junctions without falling through gaps | HIGH | Standard recipe (A/B Street, osm2unity forks, Osmundi): split centerlines at intersection nodes → thicken each segment to a ribbon (offset ±half-width perpendicular) → trim/overlap at junctions or emit a junction polygon. Cheapest correct-enough v2.1 approach: overlapping ribbons + a flat disc/polygon blob at each junction node (radius ≈ avg half-width) on the same plane — no visible seam on a flat world, no boolean geometry lib needed. Roundabouts need closed-loop ribbon handling (first=last point, no end cap) and clustered entry/exit nodes — see Putrajaya realities. Miter joins spike at sharp angles: cap miter length, fall back to bevel (this is the well-documented A/B Street edge case). |
| **Building polygon extrusion to boxes, with height resolution chain** | Footprint-only buildings look like decals; unextruded, they can't collide and the viewer/game disagree | MEDIUM | Chain used identically in viewer, generator, and OpenMapTiles itself: `height` (m) → `building:levels × ~3–3.66 m` → **default fallback**. OMT's own SQL is `ceil(coalesce(height, levels*3.66, 5))` for `render_height` and `floor(coalesce(min_height, min_level*3.66, 0))` for base — adopt the same constants so viewer and game match (HIGH confidence, official OMT schema). Parse defensively: tags are strings, may carry units/garbage/outliers (OMT guards `levels<1000, height<3000`); clamp sane range (e.g. 2–200 m) and count clamps in the report. Handle MultiPolygon + holes (courtyards) via simple polygon triangulation; normalize winding (shoelace sign) or walls vanish to backface culling — a repeatedly documented OSM-import bug. Filter/flag `hide_3d` equivalents and `building:part` children (don't double-extrude outline + part). |
| **Geo → game coordinate conversion (local tangent plane)** | Lat/lon degrees are not meters; longitude degrees shrink with latitude | LOW | Equirectangular local conversion around the bbox center (origin): `x = (lon−lon0) × m_per_deg_lon(lat0)`, `z = ±(lat−lat0) × m_per_deg_lat(lat0)`, with m/deg ≈ 111132.9−559.8·cos2φ… (lat) and 111412.8·cosφ… (lon) — standard formulas, error ≪1 m over 2.4 km. At Putrajaya (≈2.94°N) cosφ≈0.9987, so the correction is small but the *sign/axis convention must match the existing Ampang generator's* (which axis is north, handedness) — verify against Ampang BOUNDS convention rather than inventing a new one. Record lon0/lat0 + factors in the manifest; add a round-trip check (lonlat→game→lonlat <1 m). Do NOT use Web-Mercator "meters" or raw degrees as game units. |
| **Spawn on a real road** | "Drivable" proof needs the car to start on a surface, aligned with the road, not in a lake/building | LOW–MEDIUM | Deterministic pick from the filtered drivable network: prefer a named primary/secondary segment wholly inside the bbox, min length (e.g. >60 m), not on a bridge segmentation artifact, land-side (outside water polygons). Heading = segment direction; record chosen way id + evidence in the manifest so the drive gate is reproducible. Ampang precedent: bounds-snapping code already knows how to pick road centerline points — reuse that logic, don't write a second picker. |
| **MapLibre viewer: fill-extrusion buildings + roads, cyberpunk colours on plain polygons** | The viewer is the human-verifiable proof that the extract is right before it becomes a game world | LOW | Official MapLibre pattern verbatim: `fill-extrusion` layer on the building source, `fill-extrusion-height: ['get','render_height']`, `fill-extrusion-base: ['get','render_min_height']`, filter out `hide_3d`, `pitch≈45–60`, insert below symbol layers. For v2.1: vector source = the baked extract (GeoJSON via geojson-vt is fine at this size — a few thousand features — or PMTiles if generated); style = **empty/dark background (no bright basemap, no hosted style URL)**, roads as line layers width-coloured by class, buildings colour-ramped by height (the official example's `interpolate` on `render_height` maps directly to a cyan→magenta cyberpunk ramp), OSM attribution control on. Flood-fill water polygon flat dark blue. No contour layer (explicit exclusion). |
| **Generator verb: extract → `?map=putrajaya_test` world (map data + kit geometry)** | The milestone's core deliverable; must plug into existing title/`?map=` routing and the captured build's loaders unchanged | HIGH | Output contract = whatever Ampang generator already proves works in the unmodified bundle (map.json + kit geometry under the overlay). New work is only the *translation*: ribbons→road surface geometry, boxes→collidable building geometry, ground plane, water as visual/no-spawn. Display name PUTRAJAYA_TEST, internal id `putrajaya_test` (mirrors AMPUNK/ampang split). `captures/live/` byte-pristine; no bundle patch. **Open dependency:** confirm how the existing Ampang world represents road surface vs collision (kit mesh vs map.json graph) before finalizing ribbon output — this is an ARCHITECTURE-phase check, flagged here because ribbon design depends on the answer. |
| **Parameterized by center/bbox** | v2.1 is explicitly the first instance of the future import-a-location tool; hardcoding Putrajaya constants defeats the purpose | LOW | Generator + bake take `--center`/`--bbox` + `--out` args; Putrajaya values are just the first invocation, recorded in the manifest. No geocoder/UI (out of scope) — CLI args are the parameter surface this milestone. |
| **Data-gap reporting at bake/generate time** | OSM gaps are certain (below); silent gaps read as generator bugs during the drive gate | LOW–MEDIUM | Bake/generator emits a coverage report: counts by highway class, building count, % buildings with measured height vs levels-derived vs default fallback, % clamps/rejects, roads/buildings clipped at bbox edge, water area. This is table stakes *for this milestone's purpose* — proving a pipeline on real messy data — even though generic OSM-to-game tools often skip it. |
| **Verify-gate proof for the new world** | Project rule since v2.0: measured-not-declared gates, fail-closed | MEDIUM | Extend the existing gate shape, don't invent a new one: title shows PUTRAJAYA_TEST, select boots putrajaya_test, direct `?map=putrajaya_test` boots, walk + drive probes pass, game-camera screenshots, spawn-on-road assertion, one building-collision spot check, determinism (re-generate → identical hash). Negative fixtures per existing convention. |

### Differentiators (Competitive Advantage)

Features that set the product apart. Not required, but valuable. Everything here is *in addition to* the flat/polygon scope — none of it adds modelled detail.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| **Single-extract dual consumption with parity check** | Viewer and game provably show the same city — the strongest possible evidence the pipeline (not hand-tuning) works; directly serves the future creation-tool goal | MEDIUM | Same baked GeoJSON feeds MapLibre viewer, generator, and a cheap parity assertion (feature counts + bbox extents + spot features match in all three). Comparable projects split render/game data and drift; one source of truth is our edge. |
| **Road name labels in viewer** | Lets a human QA spawn choice and junction fixes against reality ("that's Persiaran Perdana") without opening another map | LOW | OMT `transportation_name` layer pattern: symbol layer from `name` on the drivable ways. Needs glyphs served locally/offline (no hosted style) — bundle a minimal glyph range or accept unlabeled if glyph hosting is awkward; labels are QA sugar, never blockers. |
| **Junction clustering for roundabout complexes** | Putrajaya's multi-node roundabout entries otherwise produce overlapping ribbon blobs and spike artifacts | MEDIUM–HIGH | Cluster intersection nodes within ~20–30 m (osm_street-roadrunner uses 25 m default) into one solved junction area before ribbon trimming. Listed as differentiator, not table stakes, because the dumb overlap-blob approach still *drives* correctly on flat ground — clustering is polish/correctness of shape, decide after first drive-gate pass. |
| **Building-part / podium handling (`render_min_height`, `building:part`)** | Government complexes are podiums+towers; single-box extrusion misrepresents massing the viewer could show for free | MEDIUM | OMT already carries `render_min_height`; MapLibre `fill-extrusion-base` consumes it. In-game, parts can still collapse to one box (base ignored) — parity note, not a blocker. Include only if bake counts show meaningful `building:part` share in the bbox. |
| **PMTiles packaging of the extract** | Tiny, single-file, HTTP-range-servable vector tiles; makes the viewer instant and proves the "vector-tile pipeline" wording literally | MEDIUM | Planetiler (Java) or tippecanoe from the baked GeoJSON. Adds a non-Node toolchain step to a Node project — justify only if GeoJSON viewer loads slowly or a tile-format deliverable is wanted for its own sake. GeoJSON-source MapLibre + geojson-vt is the LOW-cost default. |
| **Second-bbox smoke generation** | Proves parameterization isn't Putrajaya-in-name-only before the future import tool milestone commits to it | LOW | Re-run bake+generate on a small arbitrary bbox (e.g. 800×800 m elsewhere) and boot-check only (no gate heroics). Cheap insurance; the natural "next step" demo. |
| **Height-source colour coding in viewer (toggle)** | Measured vs levels-derived vs fallback buildings coloured differently — instantly shows where OSM is lying by omission | LOW | One extra `case` expression on a `height_source` property the generator already computes for the coverage report. High diagnostic value during bake QA; zero game impact. |

### Anti-Features (Commonly Requested, Often Problematic)

Features that seem good but create problems — for this milestone specifically. Most are explicit PROJECT.md exclusions, restated here so requirements don't re-litigate them.

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| **Contour lines / terrain elevation / DEM-following roads** | The linked MapLibre example ("Add Contour Lines") and most OSM-to-Unity tools default to terrain | Explicitly excluded by user; flat world is the design. Terrain-following ribbons on a flat game world create floating roads, spawn-height bugs, and weeks of scope. Putrajaya core is a planned, largely level precinct anyway | Flat `y=0` everywhere; generator constants make terrain a one-line future change, not a v2.1 feature |
| **Detailed 3D models: landmarks (Putra Mosque dome/minarets), signage, props, trees, lamps, window textures, roof shapes** | Osmundi/osm2unity showcase exactly this; Ampang v2.0 set a high detail bar | Explicitly excluded ("plain polygons only"). Each modelled item is forma-labor that proves nothing about the tile pipeline — the milestone's thesis. Putra Mosque as a box is *honest* about scope | Cyberpunk **colours on plain polygons** (height-ramped extrusion colours, neon-tinted road lines). Authored detail, if ever, is its own later milestone reusing the extract's footprints |
| **Live tile streaming / hosted basemap style URL / API-key TileJSON** | Fastest way to a pretty MapLibre demo | Breaks offline capture rule, breaks determinism ("the world changed"), bright default styles are explicitly unwanted. Also couples viewer/game to a third party's uptime | Baked pinned extract (table stakes above); empty local style object in MapLibre |
| **Import-a-location UI / geocoder (type a place → world)** | The obvious end-product; tempting to build the demo around it | Explicitly out of v2.1; UI+geocoding is a milestone of its own and would crowd out proving the generator. A half-built UI also pressure-tests the wrong thing (search UX vs geo pipeline) | Parameterized CLI verb (center/bbox args); UI consumes it later |
| **Procedural infill: invent buildings where OSM has none (Ampang-generator-style density)** | Gaps (below) will be visible; filling them makes screenshots prettier | Destroys the milestone's evidentiary value: a test world that hallucinates its missing buildings can't distinguish pipeline bugs from data gaps, and poisons the future tool's contract ("import = truthful to source") | Report gaps (coverage report); ship the honest sparse world; optionally fix OSM upstream separately, never silently in the generator |
| **Lane graph / oneway enforcement / turn restrictions / traffic AI / navmesh** | "Real" OSM-to-game tools (GeoCity Forge et al.) advertise traffic graphs | Player drives freely in this game; a lane graph proves nothing for v2.1 and dual-carriageway oneway tags in OSM are inconsistently applied. Large cost, zero gate value | Drivable *surface* only; spawn heading follows road direction as a courtesy, no rules enforced |
| **Missions/races/sigils rebinding for Putrajaya** | Existing systems snap content to Ampang roads; symmetry temptation | Content is Ampang/KL-flavoured by design (deferred per PROJECT.md); bounds-snapping to Putrajaya is a content milestone, not a pipeline proof | putrajaya_test boots with no quest content; walk/drive gates only |
| **Importing all OSM layers (POI, landuse detail, indoor levels, addresses)** | Extract queries naturally widen ("while we're at it…") | Bloats bake, viewer style, and generator for zero v2.1 gate value; every extra layer is a new failure surface in the captured build | Roads + buildings + water-minimal only. POI/landuse named as future-layer candidates in the manifest schema, not built |
| **ML/semantic building extraction (segmentation fill-in)** | Research pipelines use imagery ML to beat OSM completeness | Massive scope, non-deterministic, unexplainable gaps; antithetical to pinned/deterministic project conventions | OSM polygons as-is + coverage report |

## Putrajaya / OSM Data Realities (evidence-based)

*Checked 2026-12-06. Roads/buildings before heights; heights are the weak layer everywhere, Putrajaya included.*

| Aspect | Reality | Evidence | Generator consequence |
|--------|---------|----------|-----------------------|
| **Road geometry** | Good in the core. OSM road network measured **~89% complete** vs authoritative Perbadanan Putrajaya (PPJ) network (716.56 km); 94% of sampled roads 100% overlapped PPJ geometry. Most complete = primary roads | Peer-reviewed audit "The Quality of OpenStreetMap in Malaysia" (ISPRS Archives XLII-4-W9, 2018) comparing OSM to PPJ data — MEDIUM confidence (real study, 2018 vintage) | Trust centerline *geometry* for the core bbox (Precincts 2–5, Putra Mosque/PMO area = best-mapped per same study). Still sanity-cap widths per class rather than trusting tags (next row) |
| **Road class/name tags** | Weak. Correctness of thematic classification and names found **below 50%** in the same audit | Same 2018 audit — MEDIUM | Width table keyed on class is fine (errors shift width by one class, capped ±few m), but **do not** use names for anything load-bearing; name labels in viewer are display-only. Spawn picker should require length/geometry criteria, not just a prestigious class/name |
| **Building footprints** | The weak layer, historically. 2018: building-feature count in OSM **<2%** of PPJ buildings citywide; of 4,239 PPJ residential buildings only **25 digitised in OSM** (mostly Precinct 18). Commercial/institutional buildings in **Precincts 2, 3, 4, 5** (federal government + Putra Mosque tourist core) mapped best; suburban Precincts 8/11 and boundary areas incomplete | Same 2018 audit — MEDIUM for direction, LOW for exact 2026 numbers (data has had 8 years to improve; mass-imports since could have changed housing counts materially either way) | The chosen bbox (Putra Mosque core) sits in the *best*-mapped precincts — lucky, verify at bake. Expect visible gaps (missing housing/ancillary blocks) even so. **Coverage report is mandatory**; treat "sparse suburb inside bbox" as data truth, not a bug. Consider the bake step counting buildings vs a rough expectation and surfacing the delta in the manifest |
| **Building heights (`height` / `building:levels`)** | Globally sparse: in the large-sample study only **4.6%** of buildings carry `building:levels`, **2.9%** carry `height`, ~**7%** either (most countries <10% levels coverage). No Putrajaya-specific height-coverage number was findable; government towers in the core are the likeliest tagged exceptions | Global OSM attribute assessment (Bae et al. 2023, ual.sg PDF) + OSM Wiki (`building:levels` ≈3 m/floor default) — MEDIUM/HIGH for global pattern, LOW for Putrajaya exact % | Plan on **>90% of footprints hitting the fallback default**. The fallback choice (single 5 m per OMT vs class-aware defaults, e.g. govt/office ~12–15 m, house ~5–6 m) will dominate the skyline visually. Adopt OMT constants for viewer parity; if class-aware defaults are used in-game, use them in viewer too (same resolved `render_height` property in the extract — resolve once at bake, consume everywhere). Record `height_source ∈ {height, levels, default}` per building |
| **Roundabout-heavy network** | ~1 roundabout per 0.7 km² (vs 1 per 2.5 km² in Petaling Jaya); Persiaran Sultan Salahuddin Abdul Aziz Shah loop ≈3.5 km circumference (~1.1 km diameter) rings Perdana Putra at the core's west side; Persiaran Perdana boulevard runs mosque→south across Putra Bridge | SAYS explainer citing mapping data; Guinness World Records (3.4 km circumference, 15 entries/exits); Wikipedia (road inventory) — MEDIUM | Junction handling is *the* geometry risk, not cruising streets. Roundabout ways are closed loops with many entry nodes: ribbon joins must not spike; junction blobs help here. The big loop may be partially inside the 2400 m bbox — clipped loops at bbox edge need cap handling (don't close a clipped ring) |
| **Lake & bridges** | Putrajaya Lake borders the mosque precinct (west/south); Persiaran Perdana crosses it on Putra Bridge; multiple named bridges (Seri Wawasan etc. at bbox south edge) | Wikipedia/road inventory; Great Runs waterfront description — MEDIUM | Water polygon must be in the extract (flat fill, spawn-exclusion). Bridge ways (`bridge=yes`/`layer=1`) crossing water must remain drivable surface at y=0 (flat world: bridge decks are just road). Filter rule: exclude roads *inside* water polygons **except** bridge-tagged ways. Spawn picker must reject water/bride-segment starts |
| **Government building stock** | Precincts 2–4 core = large single-purpose complexes (Perdana Putra/PMO, ministries, mosque): huge footprints, courtyards (holes), multipolygon relations, `building:part` podiums/towers, landmark-tagged mosque whose real massing (dome, 4 minarets) no box extrusion represents | 2018 audit precinct findings; Wikipedia Putrajaya landmarks list — MEDIUM | Extruder must handle holes + MultiPolygon + relations-as-outline without dropping the largest buildings (easy to accidentally filter them as "not building=yes"). Accept mosque-as-box explicitly (anti-feature above). Large-footprint buildings hitting fallback height get capped by the same clamp as towers — fine for v2.1 honesty |
| **Live count check for exact bbox** | **Not obtained.** Overpass API returned HTTP 406 and OSM API 429 from this host during research; no local Malaysia PBF was available to count offline | Attempted 2026-12-06 (recorded honestly per research protocol) — LOW (absent) | Bake step MUST self-report counts (it will, per table stakes). First bake's coverage report replaces this row with measured numbers; roadmap should not promise building counts before that report exists |

## Feature Dependencies

```
[Baked pinned extract + manifest]                      (NEW — bake step)
        │
        ├──requires──> [Geo→game conversion (origin/factors)] ──requires──> [manifest records origin]
        │
        ├──requires──> [Resolved heights (render_height/base/source per building)]
        │
        ├──> [MapLibre viewer]  ──enhances──> [QA of every downstream step]
        │        └──requires──> [empty local style + GeoJSON/PMTiles source]
        │
        └──requires──> [Generator verb: extract → game world]
                            ├──requires──> [Road ribbons + junction fill]
                            ├──requires──> [Building boxes (collidable)]
                            ├──requires──> [Spawn-on-real-road pick] ──requires──> [drivable-road filter]
                            └──requires──> [EXISTING: map.json/kit contract + ?map= routing + title shell]
                                                    └──requires──> [EXISTING: verify gate (extended for putrajaya_test)]
```

### Dependency Notes

- **Generator requires existing Ampang output contract:** the ribbon/box output format is whatever the captured bundle already loads for Ampang (no new loaders). This is the #1 architecture question to close before generator work starts; ribbon crudeness is affordable, wrong-format is not.
- **Spawn requires drivable filter + water exclusion:** picking "a primary road" blindly can land on a bridge segment over the lake or a roundabout curve — criteria must be geometric (length, straightness sample, land-side), using the bounds-snap logic already built for Ampang missions.
- **Viewer requires resolved heights, not raw tags:** resolve `render_height`/`render_min_height`/`height_source` once at bake (OMT constants) so viewer, game, and coverage report cannot disagree — three independent fallbacks would drift.
- **Verify gate requires spawn + ribbons + ground:** the drive probe presupposes the car starts on a surface; sequence gate extension after generator, per existing phase conventions.
- **Roundabout loop at bbox edge conflicts with naive clipping:** clip roads to bbox+small buffer, cap open ends, never auto-close clipped rings; junction blobs at edge entries still render fine.
- **Everything requires the manifest:** origin, factors, counts, hash — the future import tool's UI will read this shape; designing it now is nearly free, retrofitting is not.

## MVP Definition

### Launch With (v2.1)

Minimum that proves the thesis end-to-end (tile-built world, honestly flat):

- [ ] Baked pinned extract (2400×2000 m, Putra Mosque core) + provenance/coverage manifest with measured counts and height-source histogram
- [ ] Geo→game conversion locked to Ampang axis convention, round-trip <1 m check
- [ ] MapLibre viewer: dark empty style, class-coloured roads, height-ramped fill-extrusion buildings, water fill, attribution, pitched camera; **no contours, no basemap**
- [ ] Generator verb (parameterized center/bbox): ribbons with junction fill, collidable boxes, ground, deterministic output, `?map=putrajaya_test` alongside metro/ampang
- [ ] Spawn on a verified real road; full verify-gate proof incl. screenshots; `captures/live/` pristine

### Add After Validation (v2.1.x / next milestone seed)

- [ ] Junction clustering polish if first-pass blobs look broken at roundabouts
- [ ] PMTiles packaging if GeoJSON viewer performance demands it
- [ ] Second-bbox smoke generation (parameterization proof)
- [ ] `building:part`/podium base exploitation if bake counts justify it

### Future Consideration (v2+)

- [ ] Import-a-location UI / geocoder consuming the parameterized verb
- [ ] Terrain/contours (requires engine/world redesign decision, not an add-on)
- [ ] Authored detail pass (landmarks via forma on extract footprints, signage/props)
- [ ] Lane/oneway/traffic systems; POI/landuse layers; missions for the new world

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| Pinned extract + manifest + coverage report | HIGH (provenance is the point) | MEDIUM | P1 |
| Road filter + width table (per-carriageway) | HIGH | LOW–MEDIUM | P1 |
| Ribbons + junction fill (overlap-blob) | HIGH (driveability) | MEDIUM | P1 |
| Building boxes + OMT-constant height chain | HIGH | MEDIUM | P1 |
| Geo→game conversion + round-trip check | HIGH (correctness) | LOW | P1 |
| Viewer (fill-extrusion, dark local style) | HIGH (QA proof) | LOW | P1 |
| Generator verb → `?map=putrajaya_test` | HIGH (core deliverable) | HIGH | P1 |
| Spawn on real road (geometric criteria) | HIGH (gate prerequisite) | LOW | P1 |
| Verify-gate extension + screenshots | HIGH (project rule) | MEDIUM | P1 |
| Height-source toggle colouring in viewer | MEDIUM (diagnostic) | LOW | P2 |
| Road name labels in viewer | MEDIUM (QA) | LOW | P2 |
| Single-extract parity assertion | MEDIUM–HIGH | MEDIUM | P2 |
| Junction clustering | MEDIUM | MEDIUM–HIGH | P2/P3 (after first drive pass) |
| PMTiles packaging | LOW–MEDIUM | MEDIUM | P3 |
| Second-bbox smoke | MEDIUM (future-tool proof) | LOW | P2 |

**Priority key:** P1 = must have for v2.1; P2 = should have, add when possible; P3 = nice to have / later.

## Competitor Feature Analysis

Comparable OSM→game/viewer projects, mapped to *our* flat-polygon scope. "Their approach" = what the ecosystem generally does; "Our approach" = the v2.1 cut.

| Feature | Comparable projects | Our Approach (v2.1) |
|---------|--------------------|---------------------|
| Data acquisition | Overpass bbox JSON (osm2unity blog pipelines); Geofabrik PBF → Planetiler/tippecanoe PMTiles/MBTiles (offline packs) | Baked GeoJSON pin + manifest (simplest; no Java toolchain in a Node project). PMTiles = P3 differentiator |
| Building heights | OMT `render_height = ceil(coalesce(height, levels×3.66, 5))`; Osmundi chain `height → levels×3 → 10 m`; others per-type fallbacks | OMT constants, resolved once at bake into `render_height`/`render_min_height`/`height_source`; clamp + count outliers |
| Viewer 3D buildings | MapLibre official "Display buildings in 3D": fill-extrusion, height/base from tile props, filter `hide_3d`, pitch 45, insert below labels | Same pattern, dark empty local style (not the example's bright hosted style), cyberpunk height ramp, baked source |
| Road generation | Osmundi: class-width quad strips + junction polygons, sidewalks/curbs/lamps; A/B Street: split-at-nodes → thicken → trim → junction polygon, miter-cap bevel fallback; osm_street-roadrunner: 25 m junction clustering, spline smoothing | Flat ribbons + overlap junction blobs (no trim math, no sidewalks/lamps/smoothing). Clustering deferred to P2/P3 — flat ground forgives overlap |
| Coordinate conversion | Universal local-origin equirectangular (`x=(lon−lon0)·m/deg·cosφ0`); Osmundi exposes GeoToWorld; OSMnx normalizes WGS84→local metres | Same, with Ampang's existing axis convention as the standard and a round-trip gate check |
| Terrain/water | osm2unity/Osmundi: DEM terrain + snapped buildings/roads, water shader; research pipelines: 5 m densification + terrain sampling | **None of it.** Flat y=0, water = flat polygon + spawn exclusion + bridge-way exception. Explicit scope cut |
| Detail/procedural dressing | Osmundi: roof shapes, windows, trees, lamps; Unity pipelines: generated facade textures per floor | **None.** Plain boxes, cyberpunk colours only. Dressing would prove the wrong thesis |

## Sources

- OpenMapTiles schema docs — `transportation` (`class` from `highway`, `brunnel`, `oneway`, `ramp`), `building` (`render_height`, `render_min_height`, `colour`, `hide_3d`), `transportation_name`: https://openmaptiles.org/docs/schema/ — HIGH (official schema; building SQL with the `levels*3.66, 5` fallback verified in `layers/building/building.sql` on GitHub)
- MapLibre GL JS official example "Display buildings in 3D" — fill-extrusion height/base/filter/pitch pattern, insert-below-symbol-layers: https://maplibre.org/maplibre-gl-js/docs/examples/display-buildings-in-3d/ — HIGH (official docs, fetched 2026-12-06)
- A/B Street intersection geometry docs — split/thicken/trim/junction-polygon recipe, miter-bevel edge case: https://a-b-street.github.io/docs/tech/map/geometry/index.html — MEDIUM (real production OSM consumer)
- osm2unity / Osmundi docs & OSM→Unity devlog — bake-offline pipeline, height chain (`height → levels×3 → default`), class-width ribbons (motorway 12 m → footway 2 m), winding-order bug, local-origin conversion: https://github.com/rwth-irt/osm2unity, https://osmundi.com/docs.html, https://mechureal.github.io/en/devlog/osm-to-unity/ — MEDIUM (project docs/blogs, mutually consistent)
- Planetiler README — PBF/GeoJSON → PMTiles/MBTiles, offline-crawl flags, `--area` Geofabrik extracts; tippecanoe contrast: https://github.com/onthegomap/planetiler — MEDIUM (official repo)
- MDPI 2025 open-data Unity pipeline — height heuristic caps/outlier policy, skeletonized road ribbons, densify-and-snap (terrain parts explicitly NOT adopted): https://www.mdpi.com/2076-3417/15/21/11801 — MEDIUM (peer-reviewed)
- **Putrajaya completeness:** "The Quality of OpenStreetMap in Malaysia: A Preliminary Assessment", ISPRS Archives XLII-4-W9 (2018) — OSM vs Perbadanan Putrajaya: ~89% road completeness, <50% class/name correctness, buildings <2% digitised (25/4,239 residential), Precincts 2–5 best mapped: https://isprs-archives.copernicus.org/articles/XLII-4-W9/291/2018/ — MEDIUM (peer-reviewed, 2018 vintage; direction trusted, exact 2026 counts NOT trusted)
- Global building-tag completeness (4.6% `building:levels`, 2.9% `height`): Bae et al. 2023 global OSM attributes assessment: https://ual.sg/publication/2023-bae-osm-qa/2023-bae-osm-qa.pdf — MEDIUM/HIGH for the global pattern
- Putrajaya road inventory & roundabout facts: Persiaran Sultan Salahuddin Abdul Aziz Shah (3.5 km circumference loop), Persiaran Perdana/Putra Bridge, road list — https://en.wikipedia.org/wiki/Persiaran_Sultan_Salahuddin_Abdul_Aziz_Shah,_Putrajaya ; Guinness World Records largest-roundabout entry; SAYS roundabout-density explainer (~1 per 0.7 km²) — MEDIUM (reference sources, cross-checked)
- PPJ road-reserve standards (spine 32 m / local 22 m / access 16 m reserves): Perbadanan Putrajaya precinct local plans (ppj.gov.my PDFs) — MEDIUM (official, used only to reject reserve-as-width)
- Geo conversion formulas (m-per-degree lat/lon): GIS StackExchange accepted references (111132.9…, 111412.8·cosφ…): https://gis.stackexchange.com/questions/2951 — LOW–MEDIUM (standard geodesy approximations, adequate at 2.4 km scale)
- Live bbox counts for the exact 2400×2000 m window: **attempted, blocked** (Overpass HTTP 406, OSM API HTTP 429 from research host, 2026-12-06) — counts must come from the bake step's own coverage report (see Gaps)

---
*Feature research for: v2.1 Putrajaya Test World (baked vector extract → MapLibre viewer + drivable `?map=putrajaya_test`)*
*Researched: 2026-12-06*
