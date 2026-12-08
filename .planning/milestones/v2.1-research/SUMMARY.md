# Project Research Summary

**Project:** Threejs-Punk Ampang — Milestone v2.1 "Putrajaya Test World"
**Domain:** Baked pinned OSM/vector extract (roads + building polygons, 2400×2000 m at the Putra Mosque core) → standalone offline MapLibre viewer (cyberpunk colours on plain polygons, no contours, no detailed models) → `toolkit` generator verb → drivable `?map=putrajaya_test` in the captured Three.js/WebGPU build, parameterized by center/bbox for a future import-a-location tool
**Researched:** 2026-12-06
**Confidence:** MEDIUM — HIGH on existing-system contracts (loader strides, landuse recipe, serve/deploy/gate code read directly) and on library versions/decode path (npm registry + live tile probe); MEDIUM/LOW on Putrajaya-specific data (live bbox counts were blocked during research) and on three empirical decisions that must be settled by early spikes, not by assertion (see Reconciliations)

## Executive Summary

v2.1 is not a new game world built from scratch; it is a *translation pipeline* proven in three stages — pin real OSM geography into a hashed offline extract, render that same extract in a forgiving MapLibre viewer, then translate it into the exact contracts the unmodified captured bundle already loads for metro/Ampang (`map.json` road graph + landuse/minimap rasters + stride-7 `fillers` or shared-kit assets + spawn). The experts' pattern is consistent across all four research files: bake offline first, resolve heights/widths/projection exactly once in a shared module, and let viewer, generator, and coverage report consume that single source of truth so preview and game cannot drift. Nothing streams live tiles at runtime, `captures/live/` stays byte-pristine, and the world is honestly flat and polygonal — no contours, no DEM, no modelled landmarks, no procedural infill to hide OSM gaps.

The recommended approach is therefore: (1) bake a pinned extract with a provenance manifest and a measured coverage census (counts by road class, height source, validity, topology) before writing consumer code; (2) ship a vendored, zero-network MapLibre viewer over that extract as the QA surface; (3) build the generator roads-first (graph + landuse paint + spawn proves the whole boot chain), then buildings as fillers by default; and (4) extend the existing measured-not-declared verify gate rather than inventing a new one. The generator is parameterized by `--center`/`--bbox` from day one — Putrajaya is instance #1, not hard-coded constants — which is the entire point for the future import-a-location tool.

The key risks are integration seams, not rendering. The captured bundle resolves its map root once (`Rm`); three worlds in a single build are **impossible by data alone**, and the world allowlist is duplicated in four places — a routing decision must be spiked and recorded before generator work. Thousands of unique OSM footprints do not fit stride-5 kit placements (uniform scale/yaw only), and the shared kit is a per-build singleton, so a naive per-building kit would tax every world and renumber Ampang placements. Heights are the weak data layer (`height`/`building:levels` are sparse globally and unmeasured for Putrajaya), and a mirrored lon/lat→game transform would pass the viewer while failing in-game. Every one of these is mitigated below by an early, timeboxed spike with a numeric exit criterion — the roadmap should front-load them.

## Key Findings

### Recommended Stack

Only v2.1 additions are researched; the validated v2.0 stack (captured build, Node toolkit CLI+MCP, `tools/generate-map.js`, forma-3d pipeline, stateless path-only serve, 11-row verify gate) does not change. All new libraries are author/bake-time devDependencies — nothing ships in the game build except derived GLB/JSON/raster data, and the viewer vendors its runtime files.

**Core technologies:**
- **OpenFreeMap planet vector tiles (OpenMapTiles schema), z14, version-pinned at bake time**: bake-time source for `building` + `transportation` layers — no key/account, global coverage, probe-verified live (Putrajaya tile `14/12819/8058.pbf`, 108,391 bytes, TileJSON version `20261122_124456_pt`, 2026-12-06). Trap: tile URLs are versioned and must be read from the fetched TileJSON `tiles` array; the unversioned path returns HTTP 200 with 0 bytes. See Reconciliation 1 for the stitching safeguards and PBF fallback.
- **`@mapbox/vector-tile@^3.0.0` + `pbf@^5.2.1` (BSD-3, ESM)**: canonical MVT decode (`feature.toGeoJSON(x,y,z)`); pbf v5 exports a *named* `PbfReader` (old default-export snippets break). ESM-only in a CommonJS toolkit → dynamic `import()` in the async bake verb (first such precedent in `toolkit/lib/` — flag in plan). This is the same decoding lineage MapLibre v6 itself depends on.
- **`earcut@^3.2.4` (ISC, ESM, zero deps)**: triangulates building footprint tops (holes via hole indices) for any prism geometry; walls/clipping remain hand-rolled (~40 lines). Note: needed only on the merged-prism fallback path — the fillers default path needs no triangulation in-game (see Reconciliation 2).
- **`maplibre-gl@^6.21.0` (BSD-3, ESM)**: standalone viewer (`fill-extrusion` buildings + class-coloured road lines on a dark inline style, GeoJSON source = the pinned extract). Unbundled use requires `setWorkerUrl()` to the vendored `maplibre-gl-worker.mjs`; v5.24.1 is the documented fallback if a v6 API surprise appears. No basemap source, no glyphs, no contours — ever.
- **`@gltf-transform/core@^4.5.1` (existing devDep)**: GLB emission/merge path *only if* the merged-prism fallback triggers; the fillers default emits no new kit geometry at all. `lintglb` remains the convention gate either way.
- **Hand-rolled, zero new deps**: equirectangular tangent-plane projection (~5 lines, <0.1% error at 2.4 km), Sutherland–Hodgman polygon clip + Liang–Barsky polyline clip to the bbox, extrusion walls, deterministic decode→GeoJSON (sort by `(layer, osm_id)`, fixed rounding, SHA-256 of raw tile bytes in the manifest).

**Pinned extract artifact (one source of truth):** raw tile bytes + `manifest.json` (source, TileJSON version/template, fetched-at, center, bboxM, zoom, per-tile SHA-256, counts, ODbL attribution) + normalized `features.geojson` (buildings with resolved height/min_height/source; roads with class/subclass/oneway/brunnel). Viewer and generator both consume it; neither touches the network. Exact directory (`mods/putrajaya_test/extract/` per STACK vs `data/putrajaya/` per ARCHITECTURE) is a naming detail to lock in Phase 14 — the contract is raw-bytes + hashes + manifest + normalized features in one pinned place.

### Expected Features

**Must have (table stakes):**
- **Pinned offline extract + provenance/coverage manifest** — center, bbox, source, timestamp, SHA-256, feature counts, height-source histogram, validity/repair/drop counts, topology census (class/brunnel/oneway/roundabout/layer), ODbL sidecar. Re-bake = new dated pin, never silent overwrite. This is the milestone's evidentiary core.
- **Road filtering + width-per-highway-class table (per carriageway-way, not road reserve)** — drivable subset only (motorway…service; links judged by parent); exclude path/footway/track/rail/construction/tunnels from the drivable set; PPJ reserve widths (32/22/16 m) explicitly rejected as ribbon/paint widths.
- **Drivable roads as graph + landuse paint with gap-free junctions** — per ARCHITECTURE's correction (below): centrelines split at snapped intersections → `map.roads`/`map.nodes`, and the same centrelines rasterised into `landuse.png` so the heightfield is solid where roads paint. Roundabouts keep dense ring points, no island collider, spawn never on a roundabout.
- **Building extrusion with one shared height resolver** — `height` → `building:levels` → documented default (see Reconciliation on defaults), junk-tag quarantine with counts, clamps with counts, `height_source` recorded per building, holes/MultiPolygons/`building:part` handled without double extrusion.
- **Geo→game conversion locked to the Ampang convention** — `x = +east`, `z = −north`, 1 unit = 1 m, origin/factors in the manifest, round-trip <1 m check, asymmetric anchor fixtures (mosque vs lake) that fail loudly on mirroring.
- **Spawn on a real road** — deterministic geometric pick (long, straight, land-side, inside bbox; not bridge/roundabout), heading along the segment respecting `oneway`, chosen way recorded; spawn distance-to-road ≈ 0 measured, reusing Ampang bounds-snap logic.
- **MapLibre viewer: fill-extrusion + roads, cyberpunk on plain polygons** — dark empty local style, height-ramped extrusions, water fill, attribution control, pitched camera; no basemap, no contour/DEM layer, fixed (non-zoom-interpolated) heights.
- **Generator verb → `?map=putrajaya_test`** — parameterized `--center`/`--bbox`/`--out`, deterministic byte-stable output, display `PUTRAJAYA_TEST` over internal id `putrajaya_test` everywhere (`?map=`, dir, `map.json.name`, `data-world`).
- **Data-gap reporting at bake/generate time** — counts by class, % heights measured/levels/default, % clamps/rejects, clipped-at-edge counts, water area. Sparse suburbs are data truth, not generator bugs.
- **Verify-gate proof for the new world** — extended 11-row gate (title/select/boot/walk/drive/screenshots + spawn-on-road + building-collision spot check + determinism re-generate hash), fail-closed with a negative fixture per new marker.

**Should have (competitive / differentiators):**
- **Single-extract parity assertion** — feature counts/extents/spot features match across extract, viewer, and game map (the strongest pipeline evidence).
- **Height-source colour coding in the viewer** — measured vs levels vs fallback at a glance; near-free once the resolver records provenance.
- **Second-bbox smoke generation** — re-run bake+generate on a small arbitrary bbox and boot-check only; cheap proof parameterization is real.
- **Road-name labels in viewer** — QA sugar only (needs local glyphs or drop gracefully); never load-bearing (Putrajaya class/name correctness was <50% in the 2018 PPJ audit).
- **Junction clustering polish** — only if first-pass overlap blobs look broken at roundabouts after the first drive pass.

**Defer (v2+ / explicit anti-features):**
- Contour lines / DEM / terrain-following roads; detailed landmark modelling (Putra Mosque is honestly a box in v2.1); live tile streaming / hosted styles / API keys; import-a-location UI/geocoder; procedural infill where OSM is empty; lane graph/oneway enforcement/traffic/navmesh; missions/races/sigils rebinding; POI/landuse-detail layers; PMTiles packaging (revisit only if extracts outgrow GeoJSON); `building:part` podium exploitation in-game (viewer base only, unless bake counts justify more).

**Putrajaya data realities the roadmap must budget for:** road *geometry* in the core precincts (2–5, incl. the mosque/PMO core) is decent (~89% complete vs PPJ, 2018 audit — direction trusted, exact 2026 numbers not); road *class/name tags* are weak (<50% correct); building *footprints* are historically the weak layer (<2% digitised citywide in 2018, core precincts best) — expect visible gaps and treat them as truth; building *heights* are globally sparse (4.6% `levels`, 2.9% `height`) so **plan on >90% of footprints hitting the resolver fallback** until the Phase-14 census proves otherwise; the network is roundabout-dense (~1 per 0.7 km², one ~1.1 km-diameter loop partly inside the bbox); the lake borders the core west/south with bridge crossings that must stay drivable at grade over painted water.

### Architecture Approach

There is **no road mesh and no terrain mesh in the game**. The drivable ground is one flat 3200 m plane whose shader paints roads/water/pavement from the landuse texture, and the Rapier ground is a heightfield decoded from that same texture's channels (solid iff `R≥131 or G≥127.5`, else −9). "Drivable roads" therefore means emitting the `map.roads` graph **and** rasterising the same centrelines into `landuse.png` with the channel recipe `tools/generate-minimap.js` already uses — no new geometry type. This supersedes FEATURES' ribbon-geometry framing (and dissolves most of PITFALLS' z-fighting-ribbons pitfall): junctions are paint overlaps/discs in the raster plus graph nodes, not GLB ribbons. Bounds may be rectangular (±1200×±1000) but `texture.bounds` **must be square** (one `span` drives both axes in shader and heightfield) — copying Ampang values without understanding which is which silently shears the drivable mask.

**Major components:**
1. **Pinned extract + manifest (NEW)** — single offline source of truth (roads, polygons, heights, water, provenance, SHA-256); consumed by viewer bake and game generator; neither fetches network data.
2. **Geo module (`toolkit/lib/geo/`, NEW)** — the only place lng/lat math lives: tangent-plane projection, height resolution, polygon→rectangle decomposition, width table. Shared by viewer and generator so heights/widths cannot drift.
3. **Generator verb (`generate-world`/`generate-putrajaya`, NEW)** — extract → `maps/putrajaya_test/{map.json,landuse.png,minimap.png}` (+ optional viewer GeoJSON), parameterized by center/bbox/extent; validates against existing `tools/schemas/map-schema.js` unchanged.
4. **Landuse/minimap rasteriser (MODIFIED refactor)** — parameterise `generate-minimap.js` (water polys, park rect, landmark aprons as opts; Ampang extras opt-in) and add polygon fill; Ampang output must stay byte-stable (`check-minimap-landmarks` green).
5. **MapLibre viewer (NEW static)** — vendored MapLibre + GeoJSON, neon roads + extrusions, served by existing stateless `toolkit serve`; zero external requests as a gate.
6. **World plumbing (MODIFIED)** — shell third card, and `'putrajaya_test'` in every hard-coded world list (serve, serve-contract, deploy, verify) plus gate rows — *and* the routing decision in Reconciliation 3. `captures/live/` unchanged byte-pristine in all shapes.

### Critical Pitfalls

1. **Three worlds in one build are impossible by data alone** — the bundle's map root is frozen at module-eval and the allowlist is duplicated in four places; a title button alone yields serve-400 or silent metro/Ampang content under a PUTRAJAYA_TEST label. → Routing spike first in the generator phase; recorded build-shape decision; single-source the allowlist; gate asserts name == path == URL world with negative fixtures. (Reconciliation 3.)
2. **Shared-kit singleton + index-addressed placements** — one `kit.glb`/`kit.json` per build; a wholesale Putrajaya kit renumbers entries and repoints/recolors Ampang. → Fillers default (no kit change); if merged prisms ever ship, additive namespaced entries only (`bld_pt_*`), indices/palette/hulls byte-preserved, pack-time closure check, `lintglb` on the shipped kit.
3. **Height fallback divergence + sparse heights** — copying the example's 5 m viewer default while the game uses another default (or raw tags) makes the preview lie; >90% of footprints may hit fallback. → One resolver module shared by viewer+generator, provenance per building, census published in Phase 14 (if %default dominates, surface it in requirements — "fallback with OSM garnish" must be declared, not buried).
4. **Mirrored geography** — `z = −north` missed ⇒ lake/buildings mirror-flip, roundabout circulation reverses; viewer looks perfect throughout. → One unit-tested transform, mosque-vs-lake bearing screenshot, anchor fixtures in the gate. Centralise signs or recovery is catastrophic.
5. **MVT clipping/quantization baked in as geometry** — per-tile clip+buffer+simplify+quantize produces straight-cut buildings, hairline road gaps, buffer duplicates. → Dissolve-by-id stitching with clip-after-stitch (Reconciliation 1) plus a boundary-artifact scan; validity/repair gate at bake (fail closed above a small dropped-% threshold); holes stay holes in both mesh and collider.

## Cross-Research Reconciliations — Decisions for the Roadmap

The four files genuinely disagree on three load-bearing choices (plus smaller ones). These are resolved here explicitly; the roadmapper should treat the "Decision" lines as requirements input, not re-derive them.

### 1. Bake source: OpenFreeMap z14 MVT (STACK) vs PBF/bbox extract (PITFALLS)

**Disagreement.** STACK recommends OpenFreeMap z14 vector tiles, probe-verified on this machine against the actual Putrajaya tile (building layer with `render_height`/`render_min_height`, transportation with `class`), ~4–9 tiles ≈0.1 MB each, inside the published offline allowance, generalising to arbitrary future bboxes; its PBF alternative (Geofabrik 254 MB file, `osm-pbf-parser` unmaintained since 2022) is relegated to fallback-via-osmium. PITFALLS prefers a PBF/bbox bake outright: MVT is a *rendering* format — clipped per tile with a 64–80-unit buffer, simplified, quantized to a 4096 grid — so naive stitching bakes straight cuts, gaps, and duplicates into watertight geometry permanently.

**Decision — Primary: OpenFreeMap z14 MVT bake, but only with PITFALLS' stitching safeguards made mandatory; Fallback: Geofabrik PBF via one-off `osmium` bbox extract feeding the identical `features.geojson` schema.**
- Mandatory safeguards (not optional polish): fetch bbox **plus overshoot buffer**; **dissolve fragments by osm_id** (`ST_Union` semantics) and dedupe buffer duplicates; clip to the exact bbox **after** stitching, never per tile; record zoom/quantization error budget (~0.6 m/unit at this latitude — small, but service-road separations are the stress case); sort/dedupe deterministically; SHA-256 raw bytes per tile.
- **Fallback trigger (empirical, measured in the Phase-14 spike on the real fetch):** boundary-artifact scan — count features intersecting tile-boundary lines, straight-cut sliver/area-perimeter anomalies, duplicate-id overlaps, truncated polygons. If artifacts exceed the tolerance the spike sets (and records) *before* bulk generation, switch this window to the PBF/osmium path. Generator and viewer are unchanged because the fallback emits the same schema — only the bake verb's fetch leg differs. Revisit the primary choice only if the fallback triggers twice (then reconsider a z15-capable source for the future tool).
- **Rationale:** STACK's probe evidence is concrete and current (decode works, `render_height` already encodes `ceil(coalesce(height, levels×3.66, 5))`, TileJSON version pin gives byte-reproducibility, arbitrary-bbox generalisation is exactly what the future import tool needs, and 4 tiles vs 254 MB is not a close trade for a personal-use baked extract). PITFALLS' clipping warning is spec-level correct but is a *stitching* hazard, which dissolve-by-id + clip-after-stitch + a measured scan directly addresses — and if it doesn't, the PBF fallback is pre-designed rather than improvised. What is **not** adopted: naive per-tile stitch-and-clip (PITFALLS' horror case), the stale npm PBF parser as primary, Overpass as the pinning mechanism (live-query, unpinnable), or PMTiles tooling (non-Node writers; reader-only npm package).

### 2. Building shipping shape: fillers (ARCHITECTURE) vs budget decision incl. merged/bucketed (PITFALLS) vs per-building kit assets (STACK)

**Disagreement.** ARCHITECTURE recommends shipping **fillers** — stride-7 `[x,z,yaw,w,d,h,seed]` yawed rectangles instanced from a unit box, colliders automatic, zero kit change (Ampang already ships ~3.1k) — with merged extruded-prism kit assets (+`_MATID`/UV/one-primitive rules, shared-kit boot tax on every world) as spiked fallback. PITFALLS frames the same fork as a Phase-16 decision with numbers: fillers (rectangle approximation, holes fill in) vs merged static geometry (tri budget vs `lintglb` LOD0 ≤ 2×27680 cap, hull-vs-visual divergence) vs bucketed instancing (aspect/hull mismatch returns in miniature) — chosen by census → draw-call/triangle estimates vs the schema-2 ceilings (`intel|gen-9|` / `nvidia|ampere|`). STACK's third shape — one kit asset per building — is the one to explicitly demote: ARCHITECTURE proves `vj` copies *every* kit mesh at boot for *every* world, so thousands of per-building nodes tax metro/Ampang boots too, with hull-format tolerance unproven.

**Decision — Default: fillers. Switch only via the recorded P16 rule below. Bucketed instancing and per-building kit assets are not planned paths.**
- **Decision rule (executed in the generator phase's opening spike, recorded with census numbers before bulk generation):**
  1. From the Phase-14 census (building count, footprint complexity, % holes/multipolygon/parts) run rectangle decomposition (spike S3) and measure: rects-per-polygon → total filler count, area coverage vs original footprints, rect-on-road clearance violations (rect within road half-width + 0.6 m margin).
  2. Budget the filler path: one InstancedMesh draw, GX collider proxy cost at that count, boot/drive perf vs Ampang baselines and schema-2 ceilings on both adapters.
  3. **Ship fillers if** coverage/clearance are acceptable *and* the drive/screenshot visual gate passes (S6: chase-cam at boulevard distance; rectangularity judged there, not in the viewer).
  4. **Trigger the merged-prism spike (S1) only if** fillers fail the visual gate on rectangularity/courtyard fidelity — and adopt prisms only if S1 passes (one primitive per kit node, `position+normal+uv+_matid` or the loader throws, winding verified in-game) *and* chunked-prism tri/draw/boot estimates fit the same ceilings *and* hulls (rect decomposition as AABB hull boxes) keep collider-vs-visual agreement provable by drive probes. Note the irony to budget for: prism colliders need the fillers decomposition work anyway.
  5. Bucketed instancing only if both above fail *and* a hull-mismatch probe passes — expected outcome is rejection; do not resource it as a co-equal plan.
- **Rationale:** fillers are the only path with exact collider = rendered-box agreement, zero kit/bundle change, zero boot tax on other worlds, and immunity to the winding/normals pitfall (engine builds the boxes). Their cost — L-shaped/courtyard footprints become multi-rect slabs — is precisely what "building boxes" in the milestone scope already concedes. PITFALLS' budget discipline is adopted as the *rule*; ARCHITECTURE's recommendation is adopted as the *default*.

### 3. Routing / third world: per-world builds vs guarded `Rm` splice — data-only single-build routing does NOT work

**Disagreement (on remedy, not on fact).** All files agree on the measured fact — with one wrinkle the spike must resolve: PITFALLS read the overlay bundle as `const Rm="/maps/metro/"` frozen (both capture and overlay); ARCHITECTURE read the *shipped overlay* bundle as already carrying an ampang/metro ternary (`Rm=(?map==="ampang")?"/maps/ampang/":"/maps/metro/"`, deobfuscated `:69444`, originating from `tools/patch-dual-buttons.js`), i.e. a prior guarded splice already exists in the overlay while the capture is frozen. STACK assumes "no new splice" and `captures/live/` byte-pristine. PITFALLS offers (a) per-world builds (zero patch, mirrors how metro/ampang actually coexist today — Ampang data physically occupies the `maps/metro/` tree in the ampang-base build), (b) serve-time rewriting via cookie/session (**rejected by both**: reintroduces the deleted cross-tab race, violates the stateless contract), or (c) a guarded `Rm` splice (D-16 pattern; in PITFALLS' framing this contradicts a literal "no bundle patching" milestone line and needs a recorded scope decision). ARCHITECTURE recommends (c) applied **only to the overlay bundle** via a new `tools/patch-worlds.js`, with `captures/live/` untouched and `builds/metro` (pristine) explicitly *not* promised the new world.

**Decision — Early spike (first task of the generator/routing phase, timeboxed), then one recorded choice between the two honest shapes. Do not claim data-only single-build routing works — it does not, in either reading of the current bundle.**
- **Spike first task:** measure the actual `Rm` string in the shipped overlay entry bundle that `builds/ampang` deploys (resolving the PITFALLS-vs-ARCHITECTURE read discrepancy on disk), plus confirm serve 400 behaviour for `?map=putrajaya_test`. Record results in the phase file *before* generator design locks.
- **Shape A — Per-world builds (zero new splice).** A `putrajaya_test` build = capture + overlay with Putrajaya data under `maps/metro/` (`name:"putrajaya_test"`), built alongside `builds/` metro/ampang. *Cost:* "alongside" means alongside in `builds/`, not one title screen — the user launches a different build directory per world; three-world title UX does not exist. *Benefit:* no bundle patch of any kind, matches today's proven coexistence mechanism, pristine capture trivially preserved. STACK's "no new splice" assumption holds only under this shape.
- **Shape B — Guarded overlay `Rm` splice (ARCHITECTURE's recommendation).** Generalise the ternary to include `putrajaya_test` in the *overlay* bundle only (`tools/patch-worlds.js`: unique anchor counted, exact splice text, `node --check` before write, `--check`/`--revert`), plus `'putrajaya_test'` in shell `WORLDS`/card and in serve/deploy/verify/serve-contract lists; `builds/ampang` then ships all three trees wholesale and `?map=putrajaya_test` works from one title shell. *Cost:* this **is** a bundle patch (overlay, never capture) — it requires amending/recording against any literal "no bundle patching" reading, and anchor drift on any future bundle rebuild must be guarded by `--check`. *Benefit:* literally deliverable "drivable `?map=putrajaya_test` alongside metro/ampang" in a single build, which is the user-facing goal.
- **Roadmap must budget for the spike + chosen shape's plumbing either way** (world-list single-sourcing, shell card, gate matrix), and the gate must assert whichever shape was chosen (served `map.json.name` == directory == URL world, exactly one map fetch, negative fixture: Putrajaya data under the metro tree FAILs). If the milestone owner reads "alongside" as one-build/one-title, Shape B is required and its scope recording is a Phase-16 entry task; if builds/-level coexistence suffices, Shape A is the safe default. The spike's output is that recorded decision — drift into a shape is the pitfall.

### Smaller reconciliations (locked here so phases don't re-litigate)

- **Roads have no ribbon geometry.** FEATURES' ribbon/junction-blob recipe translates to: graph nodes/roads + landuse paint strokes (junction discs in the raster). No road GLB, no ribbon z-fighting surface. Bridges at grade = road paint *wins over* the water carve along bridge centrelines (otherwise the heightfield is water under the road and the car drops −9); `bridges[]`/`highways[]` ship empty unless a spike verifies the bundle's deck convention. Tunnels: drop-and-count with a connectivity check from spawn.
- **One height resolver, one default — chosen from census, not copied three ways.** Research constants conflict (OMT `levels×3.66`, else 5 m; STACK final fallback 9 m clamp [3,300]; ARCHITECTURE `levels×3.2` else 12 m clamp [4,120]; FEATURES clamp 2–200). Decision: when tile-sourced, keep the tile's baked `render_height` as the single resolved value consumed identically by viewer and generator (parity by construction); apply the documented final fallback only where `render_height` is missing/invalid, with counts. The fallback constant and clamp are locked in Phase 14 from the measured census (including median m/level from buildings carrying both tags, if enough exist — otherwise 3.66 m is recorded as an explicit assumption). Class/footprint-aware defaults are a P2 polish only if %default is dominant. Three divergent defaults in three files must not survive into code.
- **Width table is locked by simulation, not copied.** Starting points differ (STACK motorway 18…service 4; ARCHITECTURE boulevard 24…street 6 caps tied to 2048² landuse ≈0.85 px/m and ~2.3 m heightfield cells; FEATURES per-carriageway-way warning). Decision: adopt ARCHITECTURE's class→type/width caps as the starting table, apply FEATURES' per-way semantics (dual carriageways: each way gets its carriageway width, never full reserve width), then spike S2 (offline `boe` solidity simulation per class along centrelines) fixes final values before bulk generation. Road `type` strings reuse the schema vocabulary `{street, avenue, boulevard, runway}` — no invented strings.
- **Water is minimal but present.** Lake polygon in the extract, carved `G=0` in landuse (car drops there by design), shoreline paint, spawn exclusion, bridge-paint-wins ordering above. Full omission is acceptable only as a *declared* limitation in the phase file, not an accident.
- **Viewer source is GeoJSON in v2.1** (single extract, low-MB, preview ≡ game). PMTiles/MVT viewer sources are documented scaling paths for the future tool, not v2.1 work.

## Implications for Roadmap

Based on research, suggested phase structure (continuing PITFALLS' P14–P17 naming, which the roadmapper can renumber):

### Phase 14: Bake spikes, pinned extract & geo module
**Rationale:** Every downstream consumer inherits bake sins (clipping, junk heights, mirrored projection); the census numbers also *are* the inputs to the building-shape and height-default decisions. Spikes are cheapest here.
**Delivers:** Timeboxed spikes — MVT boundary-artifact scan on a real fetch (Reconciliation 1 trigger), topology/height/water census, landuse-solidity simulation prep (S2), routing `Rm` measurement (records facts for P16, cheap to do now); pinned extract (raw bytes + hashes + manifest + normalized features) with validity/repair counts and ODbL sidecar; shared geo module (projection with anchor fixtures, the one height resolver with locked default/clamp, width-table starting values); coverage report published.
**Addresses:** Pinned extract + manifest, road filter/width table (starting), height chain, geo conversion + round-trip check, data-gap reporting.
**Avoids:** Pitfalls 3 (height divergence — resolver locked before consumers), 4 (one tested transform), 5 (dissolve/clip-after-stitch + scan), 6 (validity gate, fail-closed), 15/17 (schema pin + provenance pin).

### Phase 15: Standalone MapLibre viewer
**Rationale:** The viewer is the forgiving-renderer QA surface for every later step; building it on the pinned extract (not live tiles) proves offline discipline early, while shapes are still cheap to change.
**Delivers:** Vendored MapLibre (`setWorkerUrl`, pinned version + licence check), dark inline style (background + water fill + class-coloured roads + height-ramped `fill-extrusion`, fixed heights, attribution), served statically with zero network; string-scan + blocked-network smoke proving no keys/CDN/basemap/contours leaked in.
**Uses:** GeoJSON extract, shared height resolver (viewer `fill-extrusion-height`/base from resolved values).
**Avoids:** Pitfalls 11 (key/CDN leakage), 15 (schema drift — field-existence fixture), 19 (zoom-interpolated heights).

### Phase 16: Generator verb, routing decision & buildings
**Rationale:** Largest phase; sequenced internally roads-first so the boot chain (shell → splice-or-per-world-build → serve → loader) is proven driving an empty-lot world before building fidelity is at risk. Open with the routing spike decision (Reconciliation 3) and the building-shape budget spike (Reconciliation 2) — both are recorded go/no-go gates, not drift.
**Delivers:** `generate-world` verb (parameterized center/bbox, deterministic, schema+bounds validated); parameterised landuse/minimap rasteriser (Ampang byte-stable); roads graph + landuse paint + spawn-on-road (drive gate green with no buildings); rect decomposition → fillers (+ clearance checker, rect-vs-road ≥ width/2 + margin); single-sourced world allowlist; shell card + serve/deploy/verify plumbing for the chosen routing shape.
**Addresses:** Generator verb → `?map=putrajaya_test`, ribbons-as-paint + junction handling, collidable fillers, spawn pick, parameterization.
**Avoids:** Pitfalls 1 (routing shape recorded + allowlist single-sourced), 2 (no wholesale kit), 7 (per-class/brunnel/oneway rules + connectivity report), 8 (representation decision with budget numbers), 9 (fillers path mostly evaporates winding risk; prism fallback gated), 13 (clearance clip/drop with counts), 14 (bounds/texture/minimap computed from one transform; square `texture.bounds`).

### Phase 17: Three-world gate & perf proof
**Rationale:** Project law since v2.0 is measured-not-declared; the gate extension is designed alongside P16 routing but only provable against finished worlds. Perf ceilings were recorded on Ampang densities — Putrajaya must re-prove, never re-tune by weakening.
**Delivers:** Gate rows for putrajaya (title select, walk, drive from real spawn over a bridge + around a roundabout, building-collision stop + corner-clearance probes, courtyard check, two-elevation facing probe, two-distance flicker diff), name↔path↔URL binding with negative fixtures per marker (mirrored transform, mislabelled tree, flipped winding, empty buildings), viewer offline + secret-scan assertions, extract-reproducibility hash row, per-adapter (both schema-2) measured perf runs with tamper-refusing recompute, `check:capture` pristine, Ampang/metro rows still green.
**Avoids:** Pitfalls 8 (perf ceilings), 12 (declared PASS class — every marker can fail for the right reason), 2 (kit closure regression in the full gate).

### Phase Ordering Rationale

- **Census before consumers:** height default, width table, and building representation are all numeric decisions whose inputs only exist after the bake census; writing generator/viewer code before measuring guarantees rework.
- **Viewer before game geometry:** data bugs (mirroring, missing heights, holes) surface in a forgiving renderer first; the game's camera remains the only proof for game claims.
- **Roads before buildings:** the drivable skeleton proves routing/serve/title/loader plumbing with the fewest moving parts — a boot-chain failure is isolated from a fidelity failure.
- **Routing/building-shape spikes open Phase 16:** both choices reopen deploy/serve/gate or generator-core design if discovered in P17 (HIGH recovery cost in PITFALLS' table); the spikes are timeboxed precisely so the phase can still pivot.
- **Gate last, fixtures designed in P16:** negative fixtures are cheap when designed with markers and expensive when retrofitted (Pitfall 12).

### Research Flags

Phases likely needing deeper research during planning:
- **Phase 14:** Bake-source fidelity spike (MVT artifact scan vs PBF fallback trigger) and height census — the exact-bbox numbers do not exist yet (research-time Overpass/OSM-API calls were blocked 406/429); the spike *is* the research.
- **Phase 16:** Routing spike (actual `Rm` string + Shape A/B recorded decision) and building-shape budget spike (S3 rectify coverage, S2 width solidity, S1 prism only if triggered). Highest uncertainty in the milestone; plan timeboxes and exit criteria explicitly.

Phases with standard patterns (skip research-phase):
- **Phase 15:** MapLibre fill-extrusion viewer — official documented pattern, vendoring is procurement (S4 licence/dist check only).
- **Phase 17:** Gate extension follows the existing 11-row fail-closed pattern mechanically; research only if filler counts surprise the perf budgets (then it's a P16 decision revisited, not new external research).

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | Library versions from live npm registry; decode path probe-verified against the actual Putrajaya z14 tile; OMT schema fields from upstream SQL/YAML. MEDIUM only on z14 footprint fidelity (spike-gated) |
| Features | MEDIUM | Patterns HIGH (official MapLibre/OMT docs, comparable OSM→game projects); Putrajaya-specific numbers MEDIUM/LOW (2018 PPJ audit is ~8 years stale; exact-bbox live counts blocked during research — Phase 14 census replaces estimates with measurements) |
| Architecture | HIGH (existing contracts) / MEDIUM (new shapes) | Loader strides, landuse recipe, square-texture trap, and world-list touchpoints grep-verified in deobfuscated/shipped code; fillers-vs-prism and routing splice are spike-gated proposals |
| Pitfalls | HIGH (integration) / MEDIUM (external) / LOW (Putrajaya coverage) | Bundle/serve/deploy/kit/gate pitfalls read directly in this repo; heights/topology coverage per-precinct unmeasured until Phase 14 |

**Overall confidence:** MEDIUM — HIGH that the constraints and contracts are correctly understood; the remaining uncertainty is empirical (bake fidelity rate, height census, rectify coverage, current `Rm` string) and is deliberately converted into timeboxed Phase-14/16 spikes with recorded exit criteria rather than carried as assumptions.

### Gaps to Address

- **Exact-bbox feature counts/heights:** no live counts exist (blocked during research). Phase 14 bake self-reports the census; roadmap must not promise building counts before that report exists.
- **MVT boundary-artifact rate:** unknown until the real fetch; spike sets tolerance + fallback trigger (Reconciliation 1).
- **Current `Rm` string in the shipped overlay bundle:** PITFALLS and ARCHITECTURE readings differ (frozen vs existing ternary). Resolved by direct measurement in the routing spike before any splice/build-shape commitment.
- **Height coverage + median m/level for Putrajaya:** unmeasured; if %default >~70%, requirements must declare the fallback-dominant skyline honestly and consider class/footprint-aware defaults as a scoped decision.
- **Rect decomposition fidelity (S3) and filler look/perf (S6):** coverage, rect-on-road violations, and chase-cam visual gate decide fillers-vs-prism; thresholds recorded from measured numbers in P16, not pre-set here.
- **Landuse solidity at final widths (S2):** 2048² texture + 1024² heightfield bound the minimum reliable painted road (~6–8 m); offline `boe` simulation per class fixes the width table.
- **Merged-prism viability (S1, fallback only):** one-primitive/`_MATID`/UV/winding behaviour in the captured loader is unproven — spike-gated, does not block the fillers default.
- **MapLibre vendoring (S4):** pinned dist files + licence notice procurement; `setWorkerUrl` wiring verified in Phase 15.

## Sources

### Primary (HIGH confidence)
- npm registry live checks (2026-12-06) — `maplibre-gl@6.21.0`, `@mapbox/vector-tile@3.0.0`, `pbf@5.2.1` (named `PbfReader`), `earcut@3.2.4`, `pmtiles@4.5.0`, `@turf/simplify@7.5.1`
- Live decode probe — OpenFreeMap TileJSON + Putrajaya z14 tile `14/12819/8058.pbf` (108,391 bytes) decoded in Node; unversioned-path 0-byte trap; `render_height`/`class` present
- OpenMapTiles upstream schema/SQL/YAML — `render_height = ceil(coalesce(height, levels*3.66, 5))`, `render_min_height`, transportation `class`/`brunnel`/`oneway`/`layer`; OpenFreeMap quick-start offline allowance
- This repo, read directly — `deobfuscated/index.js` (`Rm`, `Dd`, `Ij` fillers, `rX` ground, `boe` heightfield, `GX` colliders, spawn), `docs/engine/map-city-kit.md`, `tools/schemas/*`, `tools/generate-map.js`, `tools/generate-minimap.js`, `toolkit/lib/{serve,deploy,verify,serve-contract}.js`, `tools/run-verify-gate.js`, shipped overlay bundle/shell/kit/map.json
- MapLibre GL JS official 3D-buildings example — fill-extrusion pattern adapted (dark local style substituted for hosted style)

### Secondary (MEDIUM confidence)
- Geofabrik `malaysia-singapore-brunei-latest.osm.pbf` HEAD probe (254,374,271 bytes, 2026-12-05) — fallback source only
- "The Quality of OpenStreetMap in Malaysia" (ISPRS Archives XLII-4-W9, 2018) — PPJ audit: ~89% road completeness, <50% class/name correctness, buildings <2% digitised, Precincts 2–5 best mapped
- Bae et al. 2023 global OSM attributes — `building:levels` 4.6%, `height` 2.9% coverage
- A/B Street intersection-geometry docs; osm2unity/Osmundi docs; Planetiler README — split/thicken/junction recipes, height chains, offline-bake patterns
- Putrajaya road inventory/roundabout facts (Wikipedia, Guinness, SAYS); PPJ road-reserve standards (used only to reject reserve-as-width)
- MVT spec clipping section + GDAL MVT driver docs (clipping artifacts, no cross-tile merge); earcut README valid-input assumptions; OSMF ODbL attribution guidelines

### Tertiary (LOW confidence — needs Phase-14/16 validation)
- Exact 2400×2000 m bbox counts/heights — **not obtained** (Overpass HTTP 406, OSM API HTTP 429 from research host, 2026-12-06); replaced by bake census
- 2026 Putrajaya building completeness — extrapolated from 2018 study direction only
- Current overlay `Rm` string — conflicting readings between research files; direct measurement required (routing spike)

---
*Research completed: 2026-12-06*
*Ready for roadmap: yes*
