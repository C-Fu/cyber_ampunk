# Domain Pitfalls — v2.1 Putrajaya Test World (baked vector-tile world in the captured build)

**Domain:** Adding a tile-built world (`?map=putrajaya_test`) to the existing captured Three.js/WebGPU game — baked Putrajaya vector extract (2400×2000 m at Putra Mosque), MapLibre viewer with plain extruded polygons, generator verb → drivable game world — inside a system whose bundle, kit, server, and verify gate were built for exactly two worlds (metro, ampang).
**Researched:** 2026-12-06
**Milestone:** v2.1 (continues v2.0, Phases 10–13)
**Confidence:** HIGH on system-integration pitfalls (bundle, deploy, serve, kit, and gate code read directly — file:line cited). MEDIUM on external schema facts (OpenMapTiles/MapLibre official docs). LOW on Putrajaya-specific OSM coverage (height-tag sparsity per precinct is *expected* per milestone context but **unmeasured** — Phase 14 must measure the pinned extract before any height policy is locked).

> Suggested v2.1 phase shape used for assignment below (roadmap has not numbered them yet; names are the contract, numbers are the natural sequence after Phase 13): **P14 Baked extract & provenance · P15 MapLibre viewer · P16 Generator verb + world routing · P17 Three-world gate & perf proof.**

---

## Pre-read: how this system is actually wired (measured, not assumed)

These facts drive every pitfall below. Verified by reading this repo's code on 2026-12-06:

| Fact | Evidence | Why it matters for v2.1 |
|---|---|---|
| The bundle fetches **only `/maps/metro/`** — `const Rm="/maps/metro/"` is frozen at module-eval, in both the capture and the overlay bundle. There is no `/maps/<world>/` dynamic fetch and no world registry in the bundle. | `mods/ampang/overlay/index-BF0aHqAk.js` (`const Rm="/maps/metro/"`); `docs/engine/map-city-kit.md` §2 | "Alongside metro/ampang" cannot mean three worlds in one build by data alone (Pitfall 1). |
| Ampang works today because the **ampang-base build serves Ampang data under the `maps/metro/` tree** (`name:"ampang"`), not because the bundle routes by `?map=`. `verify builds/ampang --map-name metro` correctly FAILs (D-17). | `toolkit/lib/deploy.js:246-300` (`deployAmpangBase`, wholesale maps/ replacement); `.planning/STATE.md` D-17 | The v2.0 "wrong content" bug class is one mislabelled tree away from recurring with a third world. |
| The city kit is a **global singleton per build**: `Cp="/models/game/city/"` → one `kit.glb` + one `kit.json` for every world in that build. | `docs/engine/map-city-kit.md` §3 | A Putrajaya kit written over the shared kit breaks Ampang (and vice-versa) in any co-resident build (Pitfall 2). |
| Buildings/towers/props placements are **stride-5 `[assetIdx, x, z, rotY, scale]` with uniform scalar scale**; the instancer reads `geometries[0]` only (one primitive per node); `assetIdx` is an **array index** into `kit.json buildings[]/towers[]`, so renumbering entries silently repoints every existing placement. | `docs/engine/map-city-kit.md` §4–5; `mods/ampang/overlay/models/game/city/kit.json:1103ff` | Thousands of unique OSM footprints/heights do not fit this contract naively (Pitfall 8). |
| `fillers` are stride-7 `[x, z, yaw, width, depth, height, seed]` — the engine's **only per-instance w/d/h box path** (`Ij` blocks). | `map-city-kit.md` §4 table; `tools/generate-map.js` §4 | The natural home for extruded OSM buildings may be `fillers`, not kit buildings — a Phase 16 design decision, not an assumption. |
| Colliders come from `kit.json hull` boxes (`collectColliders()` = buildings + towers + landmarks + blocks + props), **not** from GLB geometry. | `map-city-kit.md` §5, §7 | A building that renders correctly can still be non-collidable or collide as the wrong box (Pitfalls 8, 13). |
| World allowlist `WORLDS = [metro, ampang]` is **duplicated in four places**, plus regexes. | `toolkit/lib/deploy.js:23`, `toolkit/lib/serve.js:216`, `toolkit/lib/verify.js:26,47`, `toolkit/lib/serve-contract.js:15` (+ `/maps/(metro\|ampang)/` regexes) | Adding a title button without touching all four = serve 400 / verify reject / silent metro fallback (Pitfalls 1, 12). |
| Map contract: `bounds −1200..1200 × −1000..1000`, `texture.bounds` z-range differs (−1200..1200), `scale:4`, `image:[600,500]`, `groundY:-5.4`, `waterY:-7.2`, `spawn{position,yaw,road}`, `roads[] {points,width,type,a,b}` with `type ∈ {street,avenue,boulevard,runway}`, nodes `[x,z,w]`. | `mods/ampang/overlay/maps/ampang/map.json:1`; `tools/generate-map.js:11-16,218-255` | North is −z (spawn z=−250 facing KLCC at z=−500, yaw π). Any lon/lat→x/z transform must reproduce this (Pitfall 4). |
| `lintglb` enforces the kit contract: names `bld_/twr_/sign_…(_lod[12])`, ≤3 LODs non-increasing, ≤1 material, `EXT_meshopt_compression` + `KHR_mesh_quantization`, LOD0 ≤ 2×27680 tris. | `toolkit/lib/lintglb.js:8-12` | Raw extruded-building GLB fails lint for ≥4 independent reasons (Pitfall 8). |
| House law (v2.0): **measured-not-declared gates** — fail-closed probes with negative fixtures on every marker; declared PASSes hid broken builds repeatedly. | `.planning/PROJECT.md` Key Decisions; `tools/run-verify-gate.js` (11-row, two-world) | Every v2.1 gate marker needs its negative fixture designed in, not bolted on (Pitfall 12). |
| `generate-map.js` reads kit sizes from `captures/live/models/game/city/kit.json` and hardcodes Ampang geometry throughout. | `tools/generate-map.js:261` | Copying it as the Putrajaya generator template inherits Ampang assumptions silently (Pitfalls 8, 14). |

---

## Critical Pitfalls

### Pitfall 1: "Alongside metro/ampang" is impossible by data alone — the frozen `/maps/metro/` path and the four duplicated allowlists

**What goes wrong:**
The team adds `maps/putrajaya_test/map.json`, a PUTRAJAYA_TEST title button, and a generator — and the game still loads metro (or Ampang) content, or serve answers `400 bad world: putrajaya_test`. Worse variant: it "works" in the one build the developer eyeballed while the gate silently verified the wrong world, exactly the v2.0 name/content-inversion bug (Pitfall 2 of v2.0 research) wearing a third-world costume.

**Why it happens (system-specific):**
- Bundle: `Rm="/maps/metro/"` is a compile-time constant (`mods/ampang/overlay/index-BF0aHqAk.js`). `?map=` is read by the *overlay shell* (`history.replaceState('?map=<w>&nointro')`, `mods/ampang/overlay/index.html:790`) and by serve's whitelist — but the bundle's asset fetches never interpolate it. In the ampang-base build this works only because Ampang data physically occupies the `maps/metro/` tree (`toolkit/lib/deploy.js:286-289` wholesale replacement).
- Serve: `toolkit/lib/serve.js:306-312` rejects any document `?map=` outside `{metro, ampang}` with 400 — before any file logic.
- Deploy: `WORLDS` (`deploy.js:23`) rejects `--map putrajaya_test`; `deployAmpangBase` hardcodes the ampang tree/name checks (`deploy.js:270-278`).
- Verify: `--map-name putrajaya_test` is rejected at `verify.js:1561-1562`; `DIRECT_URL_WORLDS` and serve-contract regexes only know metro|ampang.
- Even if all four allowlists are extended, the bundle still fetches `/maps/metro/map.json` — so a three-world build serves whichever world's data sits in the metro tree three times, with three different `name:` fields fighting the gate.

**The three honest shapes (pick one explicitly in Phase 16 — do not drift into one):**
- **(a) Per-world builds (mirrors ampang-base, zero bundle patch):** a `putrajaya_test` build = capture + Putrajaya content under `maps/metro/` (its `name:"putrajaya_test"`), own kit, own shell button set. "Alongside" means alongside in `builds/`, not in one build. Gate proves each build separately. This matches how metro/ampang actually coexist today.
- **(b) Serve-time routing:** stateless serve rewrites `/maps/metro/*` → `/maps/<world>/*` — but asset requests carry no `?map=` (the fetch is a bare path), so the world would have to ride a cookie/session set on the document request — reintroducing exactly the cross-tab race v2.0 deleted (`activeMap`). Only acceptable with per-session isolation proven by a two-tab negative fixture.
- **(c) Guarded `Rm` splice** (like D-16): makes the path derive from `?map=`. The milestone explicitly says **no bundle patching** — choosing (c) is a scope decision that must be recorded, with `--check`/`--revert` and a kill path, not smuggled in.

**Prevention:**
- Phase 16 *first task* is a routing spike that measures, on the unmodified overlay bundle + serve: does `?map=putrajaya_test` reach `/maps/putrajaya_test/map.json`? (Expected answer today: **no** — 400 from serve, then metro-tree fetch.) Record the result in the phase file; the build-shape decision (a/b/c) follows from measured evidence.
- Single-source the world allowlist: replace the four duplicated `WORLDS` literals with one shared constant consumed by deploy/serve/verify/serve-contract, and a test that fails if any file still hardcodes a divergent list.
- Whatever shape is chosen, the gate asserts **served `map.json.name` == directory/world == URL world** for putrajaya_test (the v2.0 two-way closure, extended to three worlds), with negative fixtures: putrajaya data under the metro tree must FAIL the putrajaya row and vice-versa.

**Warning signs:**
- Title button works, screenshot shows metro/Ampang skyline behind a PUTRAJAYA_TEST label.
- `400 bad world: putrajaya_test` in the serve log / network panel.
- Gate row PASSes while `observedMapPath` is `/maps/metro/map.json` with `name:"putrajaya_test"` served from the ampang-base tree.

**Phase to address:** P16 (routing spike + build-shape decision, before generator work); allowlist single-sourcing in P16, gate proof in P17.

---

### Pitfall 2: One global kit per build — a Putrajaya `kit.glb` silently breaks Ampang (and palette/index renumbering repoints every placement)

**What goes wrong:**
The generator emits a fresh `kit.glb`/`kit.json` for Putrajaya footprints and deploys it over `models/game/city/`. Ampang buildings vanish, render as wrong geometry, or take wrong colliders — because placements are bare integer indices into `buildings[]`/`towers[]` and a regenerated kit renumbers them. Palette rows are likewise index-addressed (`_MATID` VEC4 x = row); reordering the palette recolors the entire Ampang skyline without touching a single placement file.

**Why it happens:**
`Cp="/models/game/city/"` is a constant — one kit serves all worlds in a build. The v2.0 pipeline (`merge-into-kit.js`, `forma-build`) treats kit entries as additive and name-keyed precisely because of this; a tile generator written fresh will naturally emit a standalone kit and renumber.

**How to avoid:**
- Decide in P16 which of these Putrajaya buildings are: (i) `fillers` (no kit entry at all — stride-7 boxes, engine-generated geometry), (ii) new *additive* kit entries appended under namespaced names (`bld_pt_*`) with existing indices/palette rows byte-preserved, or (iii) a per-world build with its own kit (Pitfall 1 shape (a)). Never a wholesale kit replacement in a shared build.
- Add a pack-time closure check (generalize the v2.0 two-way kit closure): every pre-existing entry's `(index, name, palette row, hull)` is unchanged; every placement index in every shipped `map.json` resolves; every `landmarks.assets` name resolves.
- `lintglb` on the final kit, not on an intermediate GLB — the shipped artifact is the contract.

**Warning signs:**
- Ampang screenshot after a Putrajaya deploy shows missing/wrong buildings or swapped colors.
- `kit.json` diff touches lines before the first `bld_pt_*` entry.
- `[metro]` boot log counts drop vs the recorded Ampang baseline (886 buildings baseline, v2.0).

**Phase to address:** P16 (design + closure check), regression-verified P17 (full Ampang rows must stay green).

---

### Pitfall 3: Sparse/missing Putrajaya building heights + a fallback policy that diverges between viewer and game

**What goes wrong:**
Putrajaya is a planned administrative city: large institutional footprints, many mapped as bare `building=yes`/`building=government` polygons with **no `height` and no `building:levels`** (the milestone brief itself flags "sparse height tags expected"). Copy the MapLibre 3D-buildings example and the viewer extrudes everything at the OpenMapTiles fallback (5 m) — a flat carpet. Generate the game world with a *different* default (say 12 m) and the "preview" no longer previews anything; players discover the skyline only in-game. Or the opposite: viewer uses `render_height`, game uses raw OSM `height` only, and every levels-only building collapses to default in-game.

**Verified baseline (MEDIUM confidence, official schema):** OpenMapTiles computes `render_height` as: `height` if present, else `building:levels × 3.66 m`, else **5 m**; `render_min_height` likewise from `min_height`/`building:min_level` (openmaptiles.org schema; building ETL SQL). OSM-wide, levels coverage is partial at best (global studies put typical completeness well under half of buildings; Malaysia/Putrajaya-specific coverage is **unmeasured — LOW** until P14 counts it).

**Why it happens:**
Raw OSM heights are strings with junk values (`height=18`, `height=18 m`, ranges, `building:levels=yes`, fractional pseudo-levels like `1.5` meaning "low height" in some imports). Parsers that silently coerce produce 0 m, NaN, or 3000 m towers. `building:part` features carry their own heights and `min_height` (a part floating above ground, e.g. a skybridge or elevated mosque annex); a resolver that reads only the outline's tags gets both height *and* base wrong.

**How to avoid:**
- **One height resolver, shared by viewer and generator**, as a single toolkit module with an explicit precedence: `height` (parsed metres, unit/range junk quarantined with counts) → `building:levels × storey` + `roof:levels × storey` → `building:part` heights where present → **documented default**. Record per-building provenance (`source: height|levels|part|default`) in the baked extract.
- **Storey height is a measured local decision, not a copy-paste constant:** P14 must compute the median m/level from Putrajaya buildings carrying *both* tags (if too few have both, say so and pick 3.3–3.66 m explicitly as an assumption). The OpenMapTiles 3.66 m and the OSM-wiki 3 m defaults differ by 22% skyline-wide.
- **Default policy must be footprint-aware or honestly flat:** a single 5 m default makes Putrajaya's ministry blocks (footprints of 100 m+) absurdly squat next to 5 m houses — all identical. Options, in order of honesty: (a) default by building class (`building=government/office/school/hospital…` taller), (b) default scaled mildly by footprint area with clamps, (c) flat default *declared in the phase file* with the resulting %default statistic published. What is not acceptable is an unrecorded accident of whichever example was copied.
- Clamp absurd values (the OMT ETL itself guards `height < 3000`), treat `render_min_height > 0` parts explicitly (ground the box at `min_height` in the viewer; in-game, ground at `groundY` and note the divergence, or drop floating parts with a count).
- P14 exit artifact: a coverage table for the pinned bbox — building count and % by height source, % `building:part`, % multipolygon. **If %default exceeds ~70%, the milestone's "OSM heights w/ fallback" requirement is really "fallback with OSM garnish" — surface that in requirements, don't bury it.**

**Warning signs:**
- Uniform 5 m skyline in viewer screenshots; Putra Mosque and ministry blocks indistinguishable from terrace houses.
- Viewer and game screenshots show different relative heights for the same block.
- Extractor log shows parser-rejected height strings counted as 0 without quarantine counts.

**Phase to address:** P14 (measure coverage, define resolver + default policy), P15/P16 (implement the one resolver in both consumers), P17 (gate marker: viewer-vs-game height agreement on a sampled set of named buildings).

---

### Pitfall 4: Geo handedness — mirroring the world east–west (or flipping it north–south)

**What goes wrong:**
The generated world is a mirror image: Putra Mosque on the wrong shore of the lake, Precinct 2 east instead of west, roundabout circulation reversed. The MapLibre viewer looks perfect (MapLibre handles lon/lat natively), so the team ships a mirrored driveable map and only a player who knows Putrajaya notices — the game's minimap says one thing, the world shows another.

**Why it happens:**
Three different conventions collide in one transform:
- GeoJSON/OSM: `[lon, lat]`, lat-up (north = +y in math convention).
- WebMercator tile space: y-down (tile row increases southward).
- Three.js game world: right-handed, Y-up, **north = −z** (proven by Ampang: KLCC at z=−500 is "north" of spawn z=−250, yaw π faces it).
A transform that does `x = lon−lon0, z = lat−lat0` flips north–south. A transform derived from canvas/tile pixels (`z = y_pixel`) commonly flips east–west *and* north–south together — a 180° rotation, which looks plausible in a symmetric planned city until someone checks an asymmetric feature. Roundabouts in Malaysia circulate clockwise (drive on the left); a mirrored transform makes them counter-clockwise, so spawn yaw and any oneway handling are wrong even where the map "looks right".

**How to avoid:**
- **One transform function, unit-tested with asymmetric fixtures, used by generator + minimap + landuse + gate:** e.g. `x = (lon−lon0)·111320·cos(lat0)`, `z = −(lat−lat0)·110540` (local tangent-plane metres; at 2.4 km extent, Mercator distortion is negligible but the *signs* are the whole game). The test: a point NE of center must land at (+x, −z); a known asymmetric pair (Putra Mosque vs a named landmark across the lake) must preserve east/west order.
- Derive `rotY`/yaw from the same transform (`yaw = atan2(dx, −dz)`-family conventions measured against Ampang's `((-ang)+π/2) mod 2π` facade convention in `generate-map.js`) — never re-derive signs per feature type.
- Gate fixture (v2.0 pattern): minimap landmark-dot check generalized — project 2–3 named real-world anchors (mosque, a named bridge, a roundabout) through the game transform and assert their game positions match the generated `map.json` within tolerance. A mirrored transform fails loudly; a correct one passes for the right reason.

**Warning signs:**
- Viewer correct, game world "feels rotated/mirrored"; minimap roads disagree with driven roads.
- Roundabouts circulate the wrong way; spawn car faces a building instead of along the road.
- East-side precincts appear on the west in-game.

**Phase to address:** P16 (transform + fixtures), P17 (anchor gate).

---

### Pitfall 5: Baking from clipped MVT tiles instead of a PBF/bbox extract — tile-boundary amputation and buffer duplicates

**What goes wrong:**
Buildings crossing a tile boundary arrive as two half-polygons with hard straight cuts along the Mercator grid; roads acquire hairline gaps at boundaries; features in tile buffers arrive twice (once per neighbouring tile) and become two overlapping collidable boxes in-game. At zoom 14, coordinates are also *quantized* to the 4096-unit tile grid — metres-scale rounding that can shift a narrow service road onto its neighbour.

**Verified baseline (HIGH, spec-level):** MVT geometries are clipped per-tile with a small buffer (typically 64–80 of 4096 units); stitching without dissolve-by-id reproduces exactly these artifacts (Mapbox vector-tile spec clipping section; GDAL MVT driver docs: "the tile clipping artifacts remain in the output… ogr2ogr does not merge fragments across tile boundaries").

**Why it happens:**
Vector tiles are a *rendering* format: clip + simplify + quantize per tile. They are the wrong intermediate for a geometry pipeline that needs watertight footprints and connected road topology. The convenience path ("fetch z14 tiles covering the bbox from OpenFreeMap, stitch them") bakes rendering artifacts into the game world permanently.

**How to avoid:**
- **Prefer a PBF/bbox extract as the baked source** (e.g. Geofabrik Malaysia extract trimmed with osmium to the pinned bbox, or an Overpass/bbox GeoJSON pinned by timestamp): whole polygons, exact coordinates, tag-complete. Bake once, hash it, consume offline thereafter. This also satisfies Pitfall 11 (no live tiles) for free.
- If MVT stitching is ever used: fetch an overshoot bbox, dissolve fragments by feature id (`ST_Union` per id), dedupe buffer duplicates, and clip to the exact bbox **after** stitching — never per tile. Document the zoom (quantization error budget in metres at Putrajaya's latitude).
- Gate: count features intersecting tile-boundary lines in the baked extract; assert zero straight-cut slivers (area/perimeter anomaly scan) and zero duplicate-id overlaps.

**Warning signs:**
- Axis-aligned straight cuts through buildings along a regular grid in viewer/game.
- Duplicate overlapping building boxes (z-fighting walls, double colliders) near boundaries.
- Road ribbons with periodic hairline gaps.

**Phase to address:** P14 (extract method decision — PBF strongly preferred), P17 (boundary-artifact scan in gate).

---

### Pitfall 6: Multipolygons, holes, self-intersections, and `building:part` overlap breaking extrusion/triangulation

**What goes wrong:**
Viewer (MapLibre fill-extrusion) tolerates messy polygons; the game generator does not. Earcut-style triangulation *assumes valid input* — self-crossing rings, holes outside their shell, duplicate/zero-length edges produce triangles outside the polygon, missing wedges, or inverted caps (earcut's own README: "On input that breaks these assumptions, the result can be noticeably wrong"). Putrajaya's large institutional complexes are precisely the multipolygon-heavy, courtyard-holed, part-overlapping cases: mosque precinct, ministry blocks with internal courts, buildings modelled as outline + `building:part` volumes.

**How to avoid:**
- **Validity as a bake-time gate, not a render-time surprise:** every polygon passes a validity check + repair (`buffer(0)`/make-valid equivalent — JTS/GEOS semantics: noding self-intersections, unioning components, reassigning holes by containment). Emit counts: valid / repaired / dropped, with dropped ids listed. **Fail closed above a threshold** (e.g. >2% dropped) rather than silently shipping a Swiss-cheese mosque; silent drops are how v2.0's declared PASSes happened.
- Explode MultiPolygons into component polygons *before* triangulation; holes stay holes (a courtyard must remain a hole in both extrusion and collider, or the car hits an invisible block over the courtyard).
- `building:part` policy mirrors the OMT `hide_3d` convention: parts win over the outline where they exist; the outline alone is not also extruded (double walls, double colliders, z-fighting coplanar faces).
- Simplify with a tolerance budget stated in metres (e.g. 0.5 m), and re-validate *after* simplification (quantization/simplification can create the self-intersections the repair just removed — the classic MVT failure mode).

**Warning signs:**
- Triangulation spikes crossing roads; roofs with wedge-shaped holes; courtyard buildings driveable-through or invisibly blocked.
- Viewer looks clean, game geometry is mangled (tolerance divergence — MapLibre repairs nothing, it just draws lines).
- Duplicate coplanar walls on part-mapped buildings.

**Phase to address:** P14 (validity/repair in the bake, with counts), P16 (triangulation/extrusion consumes only validated rings), P17 (sample-screenshot + collider probes on the worst repaired footprints).

---

### Pitfall 7: Road topology vs the game's road model — roundabouts, dual carriageways, bridges, tunnels

**What goes wrong:**
OSM roads are ways between shared node ids with rich tagging. The game road model is `{points, width, type, a, b}` segments between snapped nodes, plus separate `highways[]` (elevated `[x,y,z]` decks) and `bridges[]` (`[x,z]` only) lists. Every topology feature Putrajaya is famous for stresses that gap:

- **Roundabouts** (`junction=roundabout`, dense circular ways): simplified to chords, the ring becomes a polygon the car drives *across*; kept as a closed loop, `a==b` endpoints and the OX road-graph builder may not expect it. The central island needs no collider (or the car must be able to mount it) — a building hull left on the island is an invisible wall in the middle of the junction.
- **Dual carriageways** (two one-way lines ~10–20 m apart): collapsed to one centreline, widths overlap and the median vanishes; kept separately at full width, the ribbons overlap → z-fighting (Pitfall 9) and a spawn that may sit on the wrong carriageway facing oncoming "traffic" direction. The game has no traffic AI, but **spawn yaw must respect `oneway`** or the first drive is head-on into the junction geometry.
- **Bridges over Putrajaya Lake** (`brunnel=bridge`, `layer≥1`): flattened into the ground road list, they draw a road ribbon across water at `groundY` with no deck — visually a causeway on the lake surface, and any bridge pier/rail collider logic is lost. Routed via `highways[]` they need `[x,y,z]` deck points with approach ramps (the AKLEH pattern in `generate-map.js:134-179`), or via `bridges[]` whose deck height the generator must confirm from the bundle (`map-city-kit.md` §4: bridges are `[x,z]` — deck height is engine-side, **verify, don't guess**).
- **Tunnels/underpasses** (`brunnel=tunnel`, `layer<0`): emitted at grade, they collide with whatever is above; dropped silently, the network disconnects and spawn/route logic breaks. v2.1 is a flat world — the policy (drop-and-count, or cap-to-grade-and-count) must be explicit per `brunnel` value, with counts in the bake report.
- **Node identity:** OSM ways share nodes by id; a converter that snaps by rounded coordinates (Ampang's `findOrAddNode` uses a 3 m tolerance, `generate-map.js:35-44`) can merge the two carriageways of a dual carriageway, or weld a bridge deck node to the road beneath it. Snap tolerance is a topology decision, not a rounding detail.
- **Crossings without junctions:** ways crossing at different `layer=` values (bridge over road) must not become graph intersections where the car "turns" through a building at the crossing point.

**How to avoid:**
- Bake-time topology report (P14): counts by `class`, `brunnel`, `oneway`, `junction=roundabout`, and layer≠0 ways — **before** generator design. Choose the drivable class set explicitly (e.g. motorway…minor + service, *excluding* `path/footway/pedestrian/cycleway` — otherwise the car drives through the mosque plaza and lakeside paths).
- Width table per OMT `class` (motorway/trunk/primary/secondary/tertiary/minor/service) with clamps in game-feel metres (Ampang uses 10–18 m; a real motorway carriageway is wider — decide feel-vs-real in P16 and record it, Pitfall 8).
- Roundabouts: keep dense ring points (simplify tolerance ≪ ring radius), emit as a closed road or segmented arc with matching node ids, no island collider, spawn never on a roundabout.
- Bridges: every `brunnel=bridge` way over the lake polygon routes through `bridges[]` or `highways[]` per the bundle-verified deck convention; the gate drives one lake crossing end-to-end (Pitfall 12).
- Connectivity check on the generated graph: spawn node reaches the largest component; every bridge/tunnel decision leaves the graph connected or the disconnection is listed. (Ampang precedent: the old spawn sat 60 m from any road — `generate-map.js:212-215` comment — caught only by a bounds checker. Measure, don't eyeball.)

**Warning signs:**
- Car cuts across roundabout islands; bridges are flat causeways over water; tunnels draw roads through buildings above them.
- Spawn inside a junction, on the wrong carriageway, or >0 m from the nearest road centreline (measured, not viewed).
- Road graph has orphan components only visible when a drive route dead-ends.

**Phase to address:** P14 (topology census + drivable-set policy), P16 (conversion rules per class/brunnel/oneway), P17 (drive gate over a bridge + a roundabout + spawn-on-road measurement).

---

### Pitfall 8: Real-meter scale and thousands of unique buildings vs the kit instancer contract (draw calls, uniform scale, hull mismatch)

**What goes wrong:**
This is the structural trap of the milestone. Ampang's 886 buildings are placements of **21 shared kit geometries** (plus towers/props), each one InstancedMesh per LOD with manual cell culling, `frustumCulled=false`, palette variation via `_MATID`, and colliders from per-entry `hull` boxes. OSM Putrajaya offers **thousands of unique footprints with unique heights**. Naive translations all break something different:

- *One kit tower per OSM building* → thousands of geometries → thousands of draw calls (instancing degenerates to one instance per mesh), `kit.glb` explodes, `lintglb` naming/material/extension/tri-cap rules fail, load time and GPU memory blow the per-adapter perf ceilings (schema 2: `intel|gen-9|`, `nvidia|ampere|`).
- *Nearest kit building, uniform `scale`* → stride-5 scale is a **scalar**: footprint aspect ratio is destroyed (a 100×20 m ministry block becomes a scaled slab of the wrong shape), and the collider is the kit entry's hull scaled — car hits invisible walls beside the visual mesh and drives through visual corners.
- *Per-building hulls in kit.json for a shared geometry* → hull is per-*entry*, not per-placement; there is no data path for a per-instance collider shape in stride-5. (Props get runtime boxes from w/h/d; buildings/towers do not.)
- *Real-meter everything* → real carriageway widths, real roundabout diameters (60–100 m), real setbacks at 2400×2000 m extent are all *fine* geometrically — the failure is budgetary: landuse texture is 2048² over the bounds (`roadRange 24, landRange 48` in Ampang units), LOD distances are tuned for Ampang's density (`cityLodScale`, buildings `[p*60, p*180]`), and the perf gate ceilings were recorded against Ampang's counts. A faithful real-meter Putrajaya can be simultaneously correct and unshippable on the Intel adapter.

**How to avoid:**
- **P16 design decision, recorded with numbers:** expected Putrajaya building count from the P14 census → choose the representation:
  - `fillers` (stride-7 `[x,z,yaw,w,d,h,seed]`) with **oriented-rectangle approximation** of each footprint (per-building w/d/h/yaw) — zero new kit entries, engine-generated boxes, colliders from the filler block path; cost: footprint fidelity (L-shaped/courtyard buildings become slabs; holes fill in). Mitigate by splitting complex footprints into multiple rectangles at bake time.
  - *Merged static geometry*: triangulate all footprints into **one** (or few, by LOD) kit node(s) — one primitive, one material, meshopt+quantized, three LODs — placed once as a tower/landmark-style entry; colliders then need hull boxes per building appended to that entry (hull is a list — thousands of boxes are legal data, but generating tight OBB hulls per footprint is the work). Cost: no per-building culling within the merged mesh; tri budget vs `lintglb` LOD0 cap (2×27680) forces aggressive LOD1/LOD2 decimation.
  - *Bucketed instancing*: quantize footprints into a small set of aspect/size buckets → few kit entries, stride-5 placements, palette variation; cost: silhouette fidelity and hull mismatch returns in miniature.
  Whichever is chosen, the **collider-vs-visual agreement** must be probed (drive-into-building stops; drive-past-corner doesn't snag) — see Pitfall 13.
- Budget before building: from the P14 census, estimate instance count, tri count at each LOD, `kit.glb` size, and draw calls; compare against the recorded Ampang baselines and the schema-2 ceilings. If the estimate exceeds them, the popping/LOD/simplification policy is a P16 decision with numbers, not a P17 surprise.
- Texture contract check: regenerate landuse/minimap at the new road geometry with `roadRange`/`landRange` re-derived for real road widths — Ampang's values tuned for 10–18 m stylized roads will either erase 4 m service roads or blob 40 m arterials (Pitfall 14).

**Warning signs:**
- Draw calls and `[metro]` instance counts climb per added building variant instead of staying flat.
- `lintglb` failures (naming, >1 material, missing extensions, LOD tri increase) on generated geometry.
- Frame time / perf-gate regressions on either adapter; multi-second first-load hitch from an uncompressed mega-GLB.

**Phase to address:** P16 (representation decision + budget), P17 (perf rows on both adapters, tamper-refusing ceiling recompute).

---

### Pitfall 9: Winding order and normals in generated GLB — invisible roofs, inside-out walls

**What goes wrong:**
Extruded footprints generate cap + wall triangles whose facing depends on ring orientation *after* the lon/lat→x/z transform. GeoJSON's right-hand rule (exterior CCW in lon/lat), the z-flip in Pitfall 4, and earcut's "CCW in y-up = CW in y-down/screen" output convention compose into roofs that are backface-culled (invisible from above, visible from below), walls lit from inside, and normals pointing into the building. MapLibre's fill-extrusion is forgiving (its own winding handling); the game's WebGPU pipeline with the shared kit material is not — and a single-frame screenshot from one angle can miss it entirely.

**How to avoid:**
- Normalize orientation **in game space**: after transform, assert signed area in XZ for exterior rings (pick the engine's convention from a known-good kit entry — measure a captured `bld_*` roof cap's winding rather than assuming), reverse rings as needed, and compute normals from the final winding (never carry normals across the transform).
- For the `fillers` path this risk mostly evaporates (engine builds the boxes) — another point in its favour for P16's decision.
- Validate the shipped GLB with `lintglb` **and** `gltf-validator`, then prove facing from the **game camera** at two elevations (roof visible from above = cap winding correct; walls shaded = normals outward). Viewer screenshots do not count.
- Negative fixture: deliberately flip one test footprint's winding in a fixture build and assert the gate's facing probe catches it (house law: every marker must be able to fail for the right reason).

**Warning signs:**
- Buildings visible in viewer, roofs missing or walls black/inverted in-game.
- `gltf-validator` winding/normal warnings treated as noise.
- Gate screenshot GREEN from street level, broken from the spawn overview angle.

**Phase to address:** P16 (generation rules), P17 (two-elevation facing probe with negative fixture).

---

### Pitfall 10: Z-fighting road ribbons on the ground plane

**What goes wrong:**
Roads render as ribbons at/near `groundY` (−5.4) over the landuse ground plane, and the landuse texture also *paints* roads (`roadRange`). Dual carriageways, overlapping roundabout segments, junction overlaps, bridge decks at grade, and service roads paralleling arterials all produce coplanar overlaps that shimmer/flicker at distance — intermittently, angle-dependently. A single still screenshot commonly shows a clean frame while the drive itself strobes.

**Why it happens:**
OSM centerlines for divided roads are close enough that full-width ribbons overlap; roundabout arcs overlap at every node; the landuse plane and ribbon plane are coincident by construction. Ampang's hand-authored grid mostly avoided overlaps by design (segment-per-street, no dual carriageways); tile data creates them wholesale.

**How to avoid:**
- Visual/logic separation: roads' *logic* (graph, spawn, clearance) and roads' *rendering* (landuse paint + ribbons) must agree — pick the render path the bundle actually uses for `roads[]` (verify from `map-city-kit.md`/bundle how OX builds road geometry vs the landuse texture's role) and deduplicate overlaps there (merge carriageway ribbons into one polygon with a median gap painted by landuse, junction discs at nodes).
- If ribbons must overlap, offset by a documented ε (e.g. +0.02–0.05 m per layer class) — visual only; physics ground stays `groundY`. Confirm the offset survives at far distances (depth precision over 2.4 km extent; the camera far plane is engine-fixed).
- Gate: capture the same drive segment at two distances/angles and diff for flicker-class pixels; a stills-only PASS is Pitfall 12's declared-not-measured failure.

**Warning signs:**
- Shimmering road surfaces at spawn view; overlapping carriageways strobing in motion.
- Minimap/landuse shows double-width arterials where ribbons+paint stack.

**Phase to address:** P16 (render-path decision + dedupe), P17 (two-distance flicker probe).

---

### Pitfall 11: Live tiles, CDN, and API keys leaking into shipped artifacts

**What goes wrong:**
The linked MapLibre contours example *literally ships* `api.maptiler.com/tiles/contours/tiles.json?key=get_your_own_...` in its source URL — and the 3D-buildings example ships `tiles.openfreemap.org/styles/bright` plus `unpkg.com/maplibre-gl@…` script imports. Copied verbatim into this project, the viewer: phones home for tiles/glyphs/sprites/fonts, breaks offline (fatal in a project whose core law is "captured build runs with zero network"), commits a real MapTiler key to git history if the developer pastes theirs, and quietly reintroduces the bright basemap + contour layer the milestone explicitly excludes.

**How to avoid:**
- Viewer is a **hand-written minimal style** (no basemap style URL, no glyphs or locally-baked glyphs if labels are kept, no symbol layers needing network fonts) consuming **only the pinned local extract** (single-file GeoJSON/PMTiles/local `.pbf` set). MapLibre GL JS itself vendored locally or served from the repo — no CDN `<script src>` in shipped artifacts.
- Bake-time + pack-time **string scans as gates**: zero matches in viewer/overlay/build output for `api.maptiler.com`, `openfreemap`, `unpkg`, `cdn.`, `?key=`, `http://`/`https://` tile or style URLs (allowlist only for attribution links, Pitfall 12/licensing). Run the scan on the *built* directory, not just sources — bundlers inline things.
- Offline proof: serve the build with external requests blocked (Playwright request interception logging every non-localhost host) and assert the viewer renders + the game boots with **zero external requests**. This is the viewer analogue of the title-first zero-fetch gate.
- Keys never enter the repo: extract/download credentials live in env vars outside git; the bake verb reads the pinned local file and fails if it tries to fetch.

**Warning signs:**
- Viewer blank with the network unplugged; works only when online.
- `grep -r "key="` finds anything in `mods/`, builds, or the viewer.
- Network panel shows tile/glyph/font hosts during the drive gate.

**Phase to address:** P14 (no-network bake), P15 (local-only viewer), P17 (external-request gate + secret scan in the pack path).

---

### Pitfall 12: Gates that declare instead of measure — the v2.0 failure class, third-world edition

**What goes wrong:**
v2.0 shipped repeated incidents where declared PASS markers hid broken builds (empty-build title PASS, false-PASS markers — PROJECT.md Key Decisions). v2.1 reopens every seam where that can recur:

- **Wrong-world PASS:** gate reads `map.json.name` from a tree the bundle never fetches, or asserts name==name while paths diverge (the original Ampang bug). With `Rm="/maps/metro/"`, a putrajaya_test row can PASS against metro content indefinitely if the probe doesn't bind name↔path↔URL.
- **Allowlist partiality:** updating serve but not verify (or deploy) makes the new world untestable-in-principle — and an untestable row gets quietly dropped from the matrix instead of failing loudly.
- **Teleport-drive PASS:** the drive scenario validates displacement after warping the car onto a road; a spawn inside a building hull or 60 m off-road (the historical Ampang spawn bug) passes because the harness never proves *entry* from spawn.
- **Viewer-as-proof:** MapLibre screenshots PASS while the game world is mirrored, uncollidable, or unfaced (Pitfalls 4, 9) — two renderers, two truths; only the game's camera counts for the game claim.
- **Screenshot-only perf/flicker claims:** single frames miss z-fighting (Pitfall 10) and frame-time ceilings need measured runs per adapter (schema-2 tamper-refusing recompute), not a green check beside a still.
- **Negative-fixture debt:** a marker without a fixture that proves it can fail is a declaration. The v2.0 gate's 11 rows × negative self-checks (`verify:gate:selftest`) is the standard; a three-world matrix that grows rows without fixtures dilutes it.

**How to avoid (the P17 contract, designed in P16):**
- Extend the gate mechanically: worlds matrix metro+ampang+putrajaya_test (per Pitfall 1's build shape), per-world observers asserting **name == path == URL world** on the actual fetched `map.json`, `[metro]`-log count == 1, and zero 404s to `/maps/…`.
- Measured drive proof from **real spawn**: drive input (not teleport) along a named road over a bridge and around a roundabout; assert displacement + heading change + no collider stop en route; plus a deliberate building-collision probe (drive at a named footprint → car stops) and a clearance probe (spawn point distance-to-nearest-road == 0 within car half-width).
- Every new marker ships its negative fixture in the same plan: mirrored-transform fixture must FAIL the anchor check; wrong-name fixture must FAIL identity; flipped-winding fixture must FAIL the facing probe; empty-buildings fixture must FAIL counts.
- Capture integrity unchanged: `check:capture` 333/333 byte-pristine after every run; `captures/live/` never written by bake/generate/deploy (deploy refuses onto the capture — keep that guard for the new verbs).

**Warning signs:**
- New gate rows added without `verify:gate:selftest` fixtures.
- PASS with `observedMapPath` ≠ the world's own tree; screenshots of the wrong skyline accepted by eye.
- Anyone saying "the viewer looks right" as evidence for the game world.

**Phase to address:** P16 (gate design alongside routing), P17 (full three-world proof).

---

### Pitfall 13: Buildings intersecting roads (and roads intersecting colliders) — clearance is a measured property

**What goes wrong:**
Tile data is not self-consistent at game scale: footprints drawn to wall faces, roads drawn as centreline+width, pedestrian precincts (mosque plaza, lakefront promenade) tagged as ways. Emitted naively, building hulls/filler boxes overlap drivable ribbons — the car snags on invisible corners mid-road, or a footprint swallows half a carriageway. The inverse also occurs: a footprint clipped out of the road leaves a building visibly intersecting the *visual* road ribbon in the landuse paint.

**How to avoid:**
- Bake-time clearance report: for every building, distance from footprint to nearest *drivable-class* road ribbon (using the P16 width table); buildings violating a stated clearance (e.g. footprint edge within ribbon + 0.5 m car margin) are **clipped, shrunk, or dropped with counts** — never silently emitted. Ampang's generator enforces exactly this (`minClearanceToAllRoads`, spawn-clearing 40 m — `generate-map.js:300-312,411-416`); the tile generator needs the polygon version (`ST_Distance`/`buffer` difference), which is stricter than Ampang's centre+radius test.
- Roads through precincts: `highway=pedestrian/path/footway` excluded from the drivable set (Pitfall 7) so mosque-plaza ways don't become car roads; retain them in the viewer as non-drivable styling only if at all (v2.1 scope: roads = drivable classes).
- Gate probes: straight-line drive along the widest arterial and the spawn road asserts **zero collider contacts**; this is measured clearance, complementing the static report.

**Warning signs:**
- Car stops mid-road at nothing visible; buildings visibly straddle road edges in viewer.
- Clearance report exists but with no action thresholds/counts.

**Phase to address:** P14 (clearance measurement), P16 (clip/drop policy), P17 (contact-free drive probes).

---

### Pitfall 14: Bounds / texture / minimap contract drift — geometry outside the painted world

**What goes wrong:**
Copy Ampang's `map.json` constants into the Putrajaya generator and three silent corruptions follow: (i) `texture.bounds` (z −1200..1200) vs `bounds` (z −1000..1000) mismatch is *intentional* in Ampang (landuse texture overshoots) — copying values without understanding which is which shifts the painted landuse relative to geometry; (ii) `landuse.png` vs `.webp` URL/extension mismatches 404 the minimap (the bundle fetches `${Rm}${texture.url}` verbatim); (iii) `image:[600,500]` + `scale:4` encode the 2400×2000 extent — a generator parameterized by bbox that forgets to recompute them paints a stretched minimap and misregisters every landmark dot. `downtown` additionally drives density/lighting emphasis in the generator conventions (`generate-map.js` KLCC-centric scaling) — leaving it at Ampang's `[0,-500]` mis-centres Putrajaya's emphasis.

**How to avoid:**
- Generator computes bounds/texture/minimap from the **same pinned bbox transform** (Pitfall 4) in one place; assert `texture.url`/`minimap.url` extensions match shipped files; assert every road/building/spawn point lies inside `bounds` (the `check-map-bounds` pattern, generalized from Ampang paths).
- Set `downtown` to the Putra Mosque core (the bbox centre) deliberately.
- Run the minimap-anchor check (Pitfall 4) against the *generated* minimap, not the viewer.

**Warning signs:**
- Roads run off the painted landuse edge; minimap dots offset from geometry by a constant shift/scale.
- 404s for `landuse`/`minimap` in the network panel while the world otherwise loads.

**Phase to address:** P16, verified P17.

---

## Moderate Pitfalls

### Pitfall 15: Source-schema drift — OpenMapTiles layers vs OpenFreeMap styles vs MapTiler tilesets (and the contours source that must NOT come along)

**What goes wrong:**
Three names, three different things: **OpenMapTiles** is a *schema* (layer ids + fields: `building.render_height/render_min_height/hide_3d`, `transportation.class/subclass/brunnel/oneway/layer/…`); **OpenFreeMap** is a *hosting service* serving that schema with styles named `bright/liberty/positron` (the 3D-buildings example's `tiles.openfreemap.org/planet` source). **MapTiler** is a separate vendor: its styles, its `contours` tileset (`api.maptiler.com/tiles/contours/tiles.json?key=…`, source-layer `contour`), its DEM contour generation, and its own attribution/ToS. Copying examples across these boundaries produces: field-name mismatches (`render_height` vs `height` vs `min_height` across providers — missing property in a MapLibre `interpolate` expression yields height 0 = invisible extrusions that look like "no buildings"), layer-id mismatches (zero features, same symptom), and — the milestone's explicit landmine — the **contours source + DEM + hillshade** arriving with the example, violating "no contours" and dragging a keyed vendor tileset into an offline artifact.

**Prevention:**
- Pin the *schema*, not the *style*: the baked extract carries a provenance sidecar (Pitfall 17) naming source, schema/layer ids, field names, zoom/timestamp. Viewer style code references exactly those names; a schema-fixture test asserts each referenced field exists in the pinned extract with expected type/coverage — a rename upstream fails the fixture, not the player.
- Viewer allowlist enforced by the Pitfall 11 string scan + style-JSON assertion: sources ⊆ {local extract}; layers ⊆ {roads, buildings}; **no** `contours`, `raster-dem`, `terrain`, `hillshade` keys anywhere in the style document (grep-able, gate-asserted).
- If the bake source is a PBF extract (preferred, Pitfall 5), the "schema" is *our own* pinned mapping from OSM tags → extract fields (`class`, `brunnel`, `height_m`, `height_source`) — one mapping, versioned in the repo, consumed by both viewer and generator. That deletes the vendor-schema dependency entirely.

**Warning signs:** viewer renders roads but no extrusions (field mismatch); any `contour`/`dem`/`terrain` string in the viewer; style JSON referencing a hosted style URL.

**Phase to address:** P14 (schema pin in provenance), P15 (minimal local style + assertions).

---

### Pitfall 16: OSM ODbL attribution vs the no-redistribution constraint — two licenses, one artifact

**What goes wrong:**
Two independent regimes share one build directory. The *game* assets are third-party copyrighted, personal-use only, no public redistribution (project constraint). The *OSM-derived* extract/geometry is ODbL 1.0: attribution ("© OpenStreetMap contributors" + ODbL availability, prominent, in vicinity of a Produced Work) is mandatory when publicly used, and a *Derivative Database* must be offered under ODbL — while the surrounding game mod must **not** be redistributed. Failure modes: (a) shipping the viewer/game derivative publicly as one bundle — simultaneously violating the game constraint and entangling ODbL share-alike with assets that can't be relicensed; (b) stripping attribution because "it's personal use" while screenshots/evidence PNGs from the gate are committed and shown — a Produced Work publicly used without its notice; (c) MapTiler-contours creep (Pitfall 15) importing a *third* regime (vendor ToS + key) whose attribution is stricter than OSM's.

**Verified baseline (HIGH, OSMF guidelines):** attribution only binds on *public* use of a Produced Work; databases/derivative databases carry the ODbL notice inside the data/metadata. A rendered game map is a Produced Work for the OSM layer; the baked extract + generated `map.json` geometry are a derivative database. Personal, non-distributed use triggers neither — **distribution is the trigger**, and this project's constraint already forbids distributing the bundle.

**Prevention:**
- Keep the artifact personal-use and undistributed (status quo); *still* ship the notices correctly inside it, because evidence screenshots and the viewer are shown artifacts: attribution corner in the viewer (`© OpenStreetMap contributors — ODbL`, linking `openstreetmap.org/copyright`), attribution + license sidecar beside the baked extract and in the generated world's provenance, `NOTICE` file in the mod dir.
- Model the boundary now for the future creation-tool milestone: OSM-derived data (extract, generated map geometry) is separable and ODbL-offerable; game assets never leave with it. If sharing is ever proposed, the split is designed, not improvised — flag it in requirements as out-of-scope-until-decided.
- Never let a vendor tileset (MapTiler contours/terrain) into the artifact (Pitfalls 11, 15) — its terms don't fit either regime.

**Warning signs:** viewer without an attribution control (custom styles often drop it); extract files with no license sidecar; any plan to publish the mod bundle "just the map part" without the split.

**Phase to address:** P14 (sidecar in the bake), P15 (viewer attribution), recorded as a standing constraint for later milestones.

---

### Pitfall 17: Unpinned baking — live data regenerates a different world every run

**What goes wrong:**
A bake from live tiles/`planet` endpoint today and next month yields different buildings, roads, and heights (OSM edits hourly). Generator output hash changes with no code change; gate screenshots flap; "works on my extract" becomes unreproducible; the viewer (live) and game (last month's bake) silently diverge. v2.0's determinism law (seed-fixed generator, byte-identical regeneration, hash-checked) exists precisely because the team lived this class of bug.

**Prevention:**
- The baked extract is a **pinned artifact**: source + timestamp/planet-date or Geofabrik date + bbox + zoom/mapping version + SHA-256, recorded in a provenance sidecar committed beside the extract (the `raw-data-arrays.js` provenance precedent). Re-baking is an explicit, reviewed operation that diffs counts (Pitfall 3 census) before replacing the pin.
- Generator is a pure function of (pinned extract, versioned mapping tables, seeded constants): no network, no clock, no unordered iteration (sort by id before emission — row order is semantically load-bearing for the instancer seed hash, `map-city-kit.md` §4.1).
- Viewer and game consume the **same pinned file**; the gate hashes the extract/viewer/game triple and asserts equality of provenance ids.

**Warning signs:** two consecutive bakes differ with no input change; provenance sidecar missing a hash or date; viewer and game censuses disagree.

**Phase to address:** P14 (pin + sidecar), P16 (pure-function generator), P17 (hash assertions).

---

### Pitfall 18: The lake — ignoring `water` makes bridges meaningless; inventing water breaks scope

**What goes wrong:**
Putrajaya Lake sits inside the bbox and is the reason the bridges exist. A roads+buildings-only bake (the literal v2.1 target list) draws driveable ribbons across a landuse plane painted as land — causeways on beige. Conversely, bolting on a full water/terrain system (contours! DEM! — explicitly out of scope) blows the milestone. The game contract has water hooks (`waterY:-7.2`, `seawalls[]`, landuse paint) but Ampang's lake handling is stylized, not simulated.

**Prevention:**
- Decide the minimal honest treatment in P14/P16 and record it: at minimum, paint the lake polygon into landuse (from the extract's `natural=water`/`waterway` relation, fetched in the same pinned bbox) so bridges read as bridges and the shoreline matches reality; `seawalls` only if the bundle path is verified cheap. If full omission is chosen, the phase file says "lake not rendered in v2.1; bridges are at-grade causeways" — a declared limitation, not an accident discovered in screenshots.
- Bridge deck rule from Pitfall 7 applies over the painted water: deck above `waterY`, approaches meet shore roads at `groundY`.

**Warning signs:** screenshots show roads crossing beige "land" where the lake should be; bridge decks submerged at `groundY` vs painted water.

**Phase to address:** P14 (lake polygon in census), P16 (landuse paint / deck rule).

---

## Minor Pitfalls

| # | Pitfall | Warning sign | Prevention | Phase |
|---|---|---|---|---|
| 19 | **Zoom-dependent viewer heights:** the canonical example interpolates extrusion height 0→`render_height` across zoom 15→16 (`fill-extrusion-height` interpolate). Screenshots below z16 show squashed/flat buildings and get misdiagnosed as data bugs (or "fixed" by inflating game heights to match a z15 screenshot). | Buildings grow while zooming; screenshot heights disagree game↔viewer. | Viewer uses fixed heights (identity expression on the resolved height) at the pinned extent; screenshot evidence records zoom. | P15 |
| 20 | **Quantization/simplification merging parallel carriageways:** at z14 tile grid or aggressive simplify tolerance, dual-carriageway centrelines (<10 m apart) collapse or jump; combined with the 3 m node-snap (Pitfall 7) the graph welds. | Divided highways render as one road; renderer shows merged ribbons. | Simplify tolerance ≤0.5 m with post-simplify validity (Pitfall 6); node snap by **id first**, distance only within a documented ε that is < half the minimum carriageway separation measured in P14. | P14/P16 |
| 21 | **Display name vs internal id:** precedent is display `AMPUNK` over internal `ampang` (`data-world="ampang"`). `PUTRAJAYA_TEST` as a *URL/data-world* value (uppercase, underscore) breaks allowlists, path assumptions, and the `name==dir` deploy check; `putrajaya_test` as display is the ugly-but-correct inverse. | `?map=PUTRAJAYA_TEST` 400s; `maps/PUTRAJAYA_TEST` dir created. | Internal id `putrajaya_test` everywhere (`?map=`, dir, `map.json.name`, `data-world`); display string `PUTRAJAYA_TEST` only in button text. Assert in gate. | P16 |
| 22 | **Index-order is semantics:** the instancer's per-instance seed `ev(index+seedOffset)` chooses window/neon families by row order (buildings offset 0, towers 100000…). Reordering generated rows (e.g. sorting for cosmetics without recording it) silently re-lights the city; more importantly, *unseeded* reorder between runs breaks hash determinism (Pitfall 17). | Same extract, different brightness families between runs. | Deterministic emission order (sorted by source id) documented as part of the format; hash covers row order. | P16 |
| 23 | **MCP/CLI parity drift:** v2.0 carried "MCP surface lags CLI" as known debt. A new generator verb shipped CLI-only (or MCP shapes invented ad-hoc) repeats it — agents then drive a different code path than the gate-proven one. | `toolkit` verb exists; MCP tool missing/divergent. | Generator implemented once in `toolkit/lib/`, MCP exposes the same verb with the same JSON contract (one JSON object stdout, exit 0/1/2 conventions from `toolkit/index.js`). | P16 |
| 24 | **Evidence PNGs gitignored / unrecoverable perf artifacts** (carried v2.0 debt): gate screenshots that aren't captured in CI-grade runs can't be re-examined after a "PASS". | PASS claims without artifacts; overwritten perf JSON (the v2.0 Intel-repeat loss). | Gate writes timestamped, non-overwriting artifacts per world/scenario under a results dir; perf recorder upserts per-adapter (schema 2) and refuses tampered ceilings. | P17 |

---

## Phase-Specific Warnings

| Phase | Topic | Likely pitfall (this system) | Mitigation |
|---|---|---|---|
| **P14 — Baked extract** | Source choice | MVT stitching bakes in clipping/quantization (P5); live-planet bake unpins the world (P17) | PBF/bbox extract, whole polygons, hash + provenance sidecar, census (§height/topology/water) before any consumer code |
| P14 | Height policy | Inventing a default before measuring coverage (P3) | Census first; resolver + default policy recorded with % by source; escort requirement flag if %default is dominant |
| P14 | Licensing | Extract committed without ODbL sidecar (P16) | Attribution + license files generated with the bake |
| **P15 — MapLibre viewer** | Style copying | Bright basemap + MapTiler contours + key + CDN arrive with the example (P11, P15) | Hand-written minimal local style; string-scan gate; offline render proof |
| P15 | Height expression | Zoom-interpolated extrusions misrepresent data (P19); `render_height` field mismatch → invisible buildings (P15) | Fixed identity heights from the one resolver; field-existence fixture |
| **P16 — Generator + routing** | World routing | Frozen `/maps/metro/` + 4 allowlists make "alongside" impossible as assumed (P1) | Routing spike first; explicit build-shape decision (per-world builds default); single-sourced allowlist |
| P16 | Kit representation | Unique-per-building GLB or kit overwrite breaks Ampang + lint (P2, P8) | Representation decision with budget numbers; additive-only kit changes; closure check |
| P16 | Topology conversion | Roundabouts/bridges/tunnels flattened or dropped silently (P7) | Per-class/brunnel/oneway rules + connectivity & clearance reports as generator byproducts |
| P16 | Transform | Mirrored world (P4); winding/normals inverted (P9) | One tested transform; orientation asserted in game space; measured against a known-good kit entry |
| **P17 — Gate & perf** | Declared PASS | Wrong-world/name-only/teleport/screenshot-only proofs (P12) | Name↔path↔URL binding, real-spawn drives (bridge + roundabout), collision probe, negative fixture per marker |
| P17 | Perf | Real-meter density vs schema-2 ceilings on both adapters (P8) | Per-adapter measured runs; tamper-refusing recompute; no ceiling edits to force PASS (v2.0 D-10b precedent: fix the contract, never weaken the gate) |
| P17 | Pristine capture | Bake/generate/deploy writes into `captures/live/` (via a path bug in new verbs) | Existing deploy guards generalized to new verbs; `check:capture` in the gate run |

---

## "Looks Done But Isn't" Checklist (v2.1)

Derived from the pitfalls above; every item wants a measurement, not an eyeball:

- [ ] **Routing:** `?map=putrajaya_test` on the *unmodified* bundle path loads `/maps/putrajaya_test/map.json` **as decided in P16's spike** — or the per-world-build shape is documented and the gate asserts that shape. No silent metro-tree substitution.
- [ ] **Identity:** served `map.json.name == "putrajaya_test"` **and** served path == the world's own tree (per chosen shape); negative fixture with a mislabelled tree FAILs.
- [ ] **Allowlist:** one shared WORLDS source; deploy/serve/verify/serve-contract all accept `putrajaya_test` and still reject unknowns (`--map bogus` FAILs).
- [ ] **Capture pristine:** `check:capture` 333/333 after bake+generate+deploy+gate.
- [ ] **Extract pin:** provenance sidecar has source, date, bbox, mapping version, SHA-256; two consecutive generator runs byte-identical; re-bake requires a reviewed pin update.
- [ ] **Height census:** % buildings by height source (`height|levels|part|default`) published; viewer and game heights agree on sampled named buildings; junk-tag quarantine counts > 0-handled explicitly.
- [ ] **Validity:** invalid/repaired/dropped polygon counts published; zero self-intersecting rings in shipped geometry; holes preserved (courtyard probe).
- [ ] **Handedness:** anchor fixtures (mosque, lake bridge, roundabout) at correct (+x/−z) game positions; circulation direction correct; minimap anchors match.
- [ ] **Topology:** drivable-set policy by class; roundabout driven around (not across); one lake bridge driven end-to-end on its deck; tunnels/underpasses accounted (dropped-or-capped counts); graph connected from spawn; spawn measured **on** a road (distance ≈ 0), facing respecting `oneway`.
- [ ] **Clearance:** static footprint-to-road clearance report with clip/drop counts; contact-free arterial drive probe.
- [ ] **Colliders:** drive-into-named-building stops; drive-past-corner doesn't snag; courtyard not invisibly blocked.
- [ ] **Facing:** rooftops visible from above, walls correctly lit, from the **game** camera at two elevations; flipped-winding fixture FAILs the probe.
- [ ] **Z-fighting:** two-distance capture diff clean on dual carriageways/roundabout/bridge deck.
- [ ] **Kit integrity:** pre-existing Ampang indices/palette/hulls unchanged (closure diff empty); `lintglb` PASS on shipped kit; `[metro]` counts for Ampang unchanged vs baseline.
- [ ] **Perf:** draw calls + frame time within schema-2 ceilings on **both** adapters, measured; ceiling file untampered (recompute refuses).
- [ ] **Viewer offline:** zero external requests (tiles/glyphs/fonts/CDN) with network blocked; no `key=`/vendor strings in shipped artifacts (scan of built output); no `contours`/`raster-dem`/`terrain` in style JSON.
- [ ] **Attribution:** viewer shows © OpenStreetMap contributors + ODbL; extract/generator provenance carries the notice; nothing in the artifact is publicly redistributable beyond the ODbL data split.
- [ ] **Bounds/textures:** all geometry inside `bounds`; landuse/minimap URLs resolve (no 404); minimap anchors registered; lake painted (or omission explicitly declared).

---

## Recovery Costs (if discovered late)

| Pitfall | Discovery phase | Recovery cost | Note |
|---|---|---|---|
| Routing shape (P1) | P17 | **HIGH** | Build-shape change reopens deploy/serve/gate/title design; decide in P16 spike |
| Kit representation (P8) | P17 | **HIGH** | Re-choosing fillers↔merged↔bucketed redoes the generator core + budget proof |
| Mirrored transform (P4) | P17 | MEDIUM | One-function fix *if* centralized; catastrophic if signs were inlined per feature |
| Height default policy (P3) | P16+ | MEDIUM | Re-bake + regenerate; cheap only while the resolver is one shared module |
| MVT-clipped bake (P5) | P16 | MEDIUM–HIGH | Re-bake from PBF; all downstream artifacts regenerate |
| Invalid-polygon extrusion (P6) | P17 | MEDIUM | Bake repair step added; generator unchanged if it only consumed validated rings |
| Winding/normals (P9) | P16 | LOW–MEDIUM | Orientation normalization is localized if done at generation |
| Z-fighting (P10) | P17 | LOW–MEDIUM | Ribbon dedupe/ε-offset in generator + landuse repaint |
| Key/CDN leakage (P11) | P15 | LOW (viewer) / **HIGH if a real key was committed** | Rotate key; git history rewrite is the expensive branch — scan early |
| Declared-PASS gate (P12) | P17 | MEDIUM | Fixtures designed with markers are cheap; retrofitting trust is not |

---

## Sources

**This system (HIGH confidence — read directly, 2026-12-06):**
- `.planning/PROJECT.md` — v2.1 scope, constraints, out-of-scope contours/live-tiles, v2.0 decisions (measured gates, seed determinism, per-adapter ceilings, D-16 splice boundary).
- `.planning/STATE.md` — D-10 kit one-primitive contract, D-17 metro-content identity, stride-6 correction, gate history.
- `mods/ampang/overlay/index-BF0aHqAk.js` — `const Rm="/maps/metro/"` (frozen path, Pitfall 1).
- `mods/ampang/overlay/index.html:595-846` — title shell, `data-world`, `replaceState('?map=<w>&nointro')`.
- `toolkit/lib/deploy.js` — `WORLDS:23`, `deployAmpangBase:252-300` (wholesale maps/, ampang name check), capture guards.
- `toolkit/lib/serve.js:216,304-313` — stateless serve, world whitelist 400.
- `toolkit/lib/verify.js:26,47,1561-1562,1597` — allowlists, `--map-name` rejection; `toolkit/lib/serve-contract.js:15` — fourth allowlist + regexes.
- `toolkit/lib/lintglb.js:8-12` — kit naming/material/extension/tri rules.
- `toolkit/index.js` — verb contract (one JSON object, exit codes), `FLAGS_WITH_VALUE` discipline for any new verb.
- `docs/engine/map-city-kit.md` — `Rm`/`Cp` constants, strides, seed hash, hulls = colliders, LOD/draw-distance conventions.
- `mods/ampang/overlay/models/game/city/kit.json:1103ff` — `bld_*` entry shape (width/depth/height/hull/lods.tris).
- `mods/ampang/overlay/maps/ampang/map.json:1` — bounds/texture/scale/groundY/waterY/spawn contract.
- `tools/generate-map.js` — Ampang-only assumptions to not inherit: 3 m node snap (:35-44), AKLEH elevated points (:134-179), spawn-on-road lesson (:212-215), clearance tests (:300-312), kit reads from capture (:261), uniform-scale placements, district seed-hash assignment.

**External (MEDIUM unless noted):**
- OpenMapTiles schema & building ETL — `render_height` = height, else levels×3.66, else 5 m; `render_min_height`, `hide_3d`; transportation `class/brunnel/oneway/layer` fields; `height < 3000` guard. https://openmaptiles.org/docs/schema/ · https://github.com/openmaptiles/openmaptiles/blob/master/layers/building/building.yaml
- MapLibre GL JS examples — 3D buildings (`tiles.openfreemap.org/styles/bright`, `render_height` interpolate z15→16) https://maplibre.org/maplibre-gl-js/docs/examples/display-buildings-in-3d/ ; Add a vector tile source (MapTiler contours source `api.maptiler.com/tiles/contours/tiles.json?key=get_your_own_…`, source-layer `contour`) https://maplibre.org/maplibre-gl-js/docs/examples/add-a-vector-tile-source/ ; Add Contour Lines (mlcontour DEM pipeline) https://maplibre.org/maplibre-gl-js/docs/examples/add-contour-lines/
- MVT clipping — Mapbox vector-tile spec (clipping at tile+buffer; stitching needs id dissolve) https://docs.mapbox.com/vector-tiles/specification ; GDAL MVT driver ("tile clipping artifacts remain… does not merge fragments") https://gdal.org/en/stable/drivers/vector/mvt.html ; MapLibre tile-boundary discontinuity issue #4685 (buffer must exceed styled line width).
- Earcut README — valid-input assumption; invalid input → overlapping/outside triangles; output winding CCW y-up. https://github.com/mapbox/earcut
- Height-tag coverage — OSM wiki `Key:height`, `Key:building:levels` (junk/fractional values; 3 m/level rendering default); global completeness studies (levels on a minority of buildings; Malaysia-specific rate **unmeasured — LOW** until P14 census).
- ODbL attribution — OSMF Licence/Attribution Guidelines (Produced Work public-use trigger; database notice requirements; "© OpenStreetMap contributors" + ODbL link). https://osmfoundation.org/wiki/Licence/Attribution_Guidelines · Legal FAQ https://wiki.openstreetmap.org/wiki/Licence/Legal_FAQ

*Pitfalls research for: v2.1 Putrajaya Test World — baked vector extract, MapLibre viewer, generator verb, three-world gate.*
*Researched: 2026-12-06*
