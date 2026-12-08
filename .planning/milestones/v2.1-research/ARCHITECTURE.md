# Architecture Research — Putrajaya Test World (v2.1)

**Domain:** Tile-built third world (`?map=putrajaya_test`) in the captured Threejs-Punk build — pinned geo extract → MapLibre viewer + `toolkit` generator → drivable game world
**Researched:** 2026-12-06
**Confidence:** HIGH on existing loader contracts (read in `deobfuscated/index.js`, `docs/engine/map-city-kit.md`, `docs/engine/map-discovery-verdict.md`, `tools/schemas/*`, `toolkit/lib/*`, `tools/generate-map.js`, `tools/generate-minimap.js`, and the shipped overlay bundle/shell); MEDIUM on new-world shapes proposed here (spikes flagged where a contract is unproven).

> **Scope:** integration of the NEW v2.1 features only. Existing metro/ampang behaviour is described only where the new world must plug into it.

## Executive findings (read this first)

1. **There is no road mesh and no terrain mesh in the game.** The drivable ground is one flat 3200 m plane (`rX`, deobfuscated:67360, called at :71377) whose shader paints roads/water/pavement from the **landuse texture**, and the Rapier ground is a **heightfield decoded from that same texture's channels** (`boe`, :97894: `R≥131 or G≥127.5 → 0`, else `-9`). "Road ribbons drivable" therefore means: emit `map.roads` graph **and** rasterise the same centrelines into `landuse.png` with the channel recipe `tools/generate-minimap.js` already uses. No new geometry type is needed for roads.
2. **Thousands of unique building footprints cannot go through stride-5 placements** (uniform scale + yaw of 21 kit buildings / 24+ towers; `Dd` :66451). Two repo-proven paths exist: **(a) `fillers`** — stride-7 `[x,z,yaw,w,d,h,seed]` rectangles instanced from a unit box (`Ij` :66743), colliders automatic, zero kit changes; **(b) merged extruded-prism kit assets** — one primitive per chunk node, placed once each, `_MATID`+UV mandatory. **Recommendation: ship (a) for v2.1** (polygon→rectangle decomposition; milestone says "building boxes"), spike (b) early; switch only if the visual gate fails on rectangularity.
3. **A third world cannot be reached by data alone.** The shipped overlay bundle resolves the map root once at module-eval: `Rm=(?map==="ampang")?"/maps/ampang/":"/maps/metro/"` (verified in `mods/ampang/overlay/assets/index-BF0aHqAk.js`; the capture bundle carries the same ternary inside its hand-spliced patch — `docs/engine/map-discovery-verdict.md` describes the pre-patch constant). `?map=putrajaya_test` needs that ternary generalised — a **guarded overlay-only splice** in the `tools/patch-train-animator.js` (D-16) style — plus `'putrajaya_test'` added to every hard-coded world list (serve, deploy, verify, serve-contract, shell). `captures/live/` stays byte-pristine; `builds/metro` (pristine) is **not** promised the new world.
4. **`/models/game/city/` is a single shared kit path** (`Cp`, :66238) for all worlds, and `vj` (:66281) walks and copies **every** mesh in `kit.glb` even if unreferenced. Per-world kits are impossible without a bundle patch; any merged-prism assets added to the kit tax every world's boot. This is the strongest argument for the fillers path in v2.1.
5. **Geo→game is 1 unit = 1 m**, `x=+east`, `z=−north` (proof below). At car top speeds (56 m/s, nitro 95–108 m/s — `data/car-physics-specs.js`) a 2400 m world crosses in ~25–45 s of driving: real scale is both physically correct (suspension/constants are SI) and playable.

---

## Standard Architecture (integration view)

### System Overview

```
 OFFLINE BAKE-TIME (new)              BUILD-TIME (generator verb, new)          RUNTIME (existing engine, unchanged)
 ─────────────────────── ────       ──────────────────────────────────────     ────────────────────────────────────
 vector tiles / OSM       pinned    ┌──────────────────────────────┐
 ─────────────────► extract.json ──►│ geo module (NEW, shared)     │
  roads + building      (committed, │  project lng/lat→game XZ     │
  polygons + heights    sha256)     │  height resolution (shared!) │
        │                           │  rect decomposition          │
        │                           └──────┬───────────────┬───────┘
        │ (same module,                    │               │
        │  second emitter)                 ▼               ▼
        │                           map.json          viewer GeoJSON
        ▼                           (roads graph,     (buildings w/ height,
 ┌─────────────┐   serve viewer/    fillers[],        roads by class)
 │ MapLibre    │◄──────────────────  spawn)                  │
 │ viewer      │                    + landuse.png           │
 │ (NEW static)│                    + minimap.png           │
 └─────────────┘                    (rasteriser, refactored) │
                                      │ shipped trees: maps/putrajaya_test/
 ┌───────────────────────────────────┴──────────────────────────────────┐
 │ Existing boot chain: shell ?map=putrajaya_test → bundle Rm (PATCHED) │
 │ → fetch /maps/putrajaya_test/map.json + landuse ──► zX metro loader    │
 │ → kit.glb/kit.json (SHARED, unchanged) → Dd/Ij instancers             │
 │ → rX ground plane (landuse shader) + boe heightfield + GX colliders   │
 └────────────────────────────────────────────────────────────────────────┘
```

### Component Responsibilities (new / modified / unchanged)

| Component | Status | Responsibility for v2.1 |
|---|---|---|
| Pinned extract (`data/putrajaya/extract.json` + provenance) | **NEW** | Single source of truth offline: centre lat/lng, bbox, road centrelines (+OSM highway class), building polygons (+`height`/`building:levels`), water polygons, bake provenance (source, fetched-at, sha256). Consumed by both viewer bake and game generator; neither fetches network data. |
| Geo module (`toolkit/lib/geo/…`) | **NEW** | The only place lng/lat math lives: local tangent-plane projection around a centre, height fallback resolution, polygon→rectangle decomposition, road width-by-class table. Shared by viewer emitter and game generator so heights/widths can never drift between preview and game. |
| `toolkit generate-world` verb | **NEW** | `extract → maps/<world>/{map.json,landuse.png,minimap.png}` (+ optional viewer GeoJSON emit). Parameterised by centre/bbox/extent — Putrajaya is instance #1, not hard-coded. |
| Landuse/minimap rasteriser | **MODIFIED** (refactor) | `tools/generate-minimap.js:render()` today hard-codes Ampang extras (canal at `z=-230`, KLCC park rect at `downtown+[0,60]`, landmark aprons from `tools/landmarks/data.js`). Parameterise with opts (water polys, park rect, landmark list = `[]`) and reuse for the new world; export/reuse `encodePNG`/`strokeLine`. |
| MapLibre viewer (`viewer/`) | **NEW** | Static dir: vendored MapLibre GL JS/CSS (offline, no CDN, no raster basemap, no glyphs/contours), style JSON with GeoJSON source, `fill-extrusion` buildings + neon road lines. Served by existing stateless `toolkit serve viewer`. |
| Overlay bundle `Rm` | **MODIFIED via guarded splice** | Generalise the ampang/metro ternary to include `putrajaya_test`. New `tools/patch-worlds.js` in the D-16 pattern (unique anchor, `--check`/`--revert`, `node --check` before write), applied **only** to `mods/ampang/overlay/assets/index-BF0aHqAk.js`. |
| Title shell (`mods/ampang/overlay/index.html`) | **MODIFIED** | Third card (`data-world="putrajaya_test"`, display PUTRAJAYA_TEST), `'putrajaya_test'` in the shell `WORLDS` map (pick + deep-link paths), a still image. |
| World lists | **MODIFIED** | `'putrajaya_test'` added where worlds are hard-coded: `toolkit/lib/serve.js:216`, `serve-contract.js` (loops at :314/:428/:444/:450/:463/:485 generalise from pair to shipped worlds), `deploy.js:23`, `verify.js:26/:47` (+ binary `otherWorld` at :1401 and path regex :1780), gate runner rows. |
| Deploy shapes | **MODIFIED** | `builds/ampang` continues to be capture + overlay `maps/` wholesale — adding `maps/putrajaya_test/` to the overlay ships the third tree in that build (both existing trees keep working; Rm routes). `builds/metro` (pristine) unchanged and not promised the new world. Generalise `deployAmpangBase`'s hard-coded `name==="ampang"` check if a dedicated single-world base is ever wanted (not needed for v2.1). |
| Verify gate | **MODIFIED** | Add putrajaya rows to `tools/run-verify-gate.js` (select via title card, walk, drive; direct-url iterates shipped worlds once `DIRECT_URL_WORLDS` includes it). Perf row stays ampang-scoped (ceiling is per-adapter, recorded on ampang). |
| Engine loaders (`zX`, `Dd`, `Ij`, `rX`, `boe`, `GX`) | **UNCHANGED** | The new world loads through the existing metro loader with a different `Rm` root. No new collection kinds, no new strides. |
| Schemas (`tools/schemas/map-schema.js`, `kit-schema.js`) | **UNCHANGED** (validate against them) | `map.json` for putrajaya must satisfy the existing schema exactly (see §2). Kit schema unchanged if fillers path is taken. |
| `captures/live/` | **UNCHANGED** (byte-pristine, `check:capture`) | All changes land in overlay/builds only. |

## 1. Geo → game transform

**Projection (local tangent plane, valid trivially at 2.4 km):**

```
dx_m    = (lng − lng0) · (π/180) · R · cos(lat0)        R = 6371008.8 (mean radius)
north_m = (lat − lat0) · (π/180) · R
game.x  =  dx_m            (east → +X)
game.z  = −north_m         (north → −Z)
```

- **Handedness proof from the repo, not convention:** Ampang spawn yaw `π` at `(0,−250)` faces the KLCC twins at `z=−500` (`tools/generate-map.js:209-216`) — i.e. "north on the minimap" is −Z in game space. The road-graph pose function returns `yaw = atan2(dx, dz)` (:69506) and spawn consumes that convention; minimap rasterisation maps `(x,z)→(col,row)` with row increasing in +z (`generate-minimap.js:92-95`), so reconciling viewer (north-up) with game requires exactly `z=−north`. Mirroring the world (the classic bug) would put the lake east of the mosque instead of west/south — the Phase-2 screenshot check (§Build order) proves orientation with two known landmarks (Putra Mosque vs Putrajaya Lake).
- **Winding flips:** GeoJSON rings are CCW in (east,north); in game XZ viewed from +Y they become CW. Any triangulated prism must reverse ring order (or let the triangulator normalise); the `Mj` kit material's side setting (`Le.side`, :66417) was not fully resolved in research — **spike S1** (below) renders one prism and checks for inside-out faces before any bulk emission.
- **Scale fidelity:** 1 unit = 1 m, `map.scale: 4` copied from Ampang/metro for schema/parity (the `zX` loader does not read `s.scale`; grep-verified — it is inert metadata in current consumers). Physical constants (mass 1480 kg, suspension travel 0.1 m, tyre relaxation lengths) are SI, so rescaling the world would break vehicle feel; at 1:1, Putrajaya boulevards at real 30–50 m widths are simply wide — cap painted/graph widths by class (§2) rather than scaling geography.
- **Bounds/texture contract (the trap):** `map.bounds` may be rectangular (±1200 × ±1000, same as Ampang), but **`map.texture.bounds` must be square** — the loader uses one `span = maxX−minX` for both axes in the ground shader UV (`st=((x−minX)/span,(z−minZ)/span)`, :67486) and in the heightfield scale (`{x:span,z:span}`, :97934). Metro (±1888/±1888) and Ampang (±1200/±1200) both obey this. Putrajaya: `texture.bounds = {−1200..1200, −1200..1200}`, `size: 2048`, `roadRange: 24`, `landRange: 48`; `image: [600,500]` for the 2400×2000 minimap. Extent for a future location = `max(bboxW,bboxH)` rounded up, centred — parameterised in the generator, not hard-coded.
- **Rounding:** generator emits `r2()` (2 dp) coordinates like Ampang; node-snapping tolerance 3 m (Ampang `findOrAddNode`) for shared road endpoints.

## 2. Shipping thousands of footprints + road ribbons

### What the loaders actually support (repo-grounded)

| Existing mechanism | Contract | Fit for Putrajaya |
|---|---|---|
| `buildings[]`/`towers[]` stride-5 (`Dd`) | Instance of a **shared kit asset**: yaw + uniform scale only. 21 buildings + 24 towers (+9 landmarks) in kit. Per-instance non-uniform w/d/h impossible. | ❌ Unique footprints don't fit. (Could bucket: pick nearest kit building per footprint — loses fidelity, still needs collider hull match.) |
| `landmarks.placements` stride-6 | Same, indexes `kit.json towers[]` by name; assets must exist in shared kit. | ❌ Same. No new landmarks in v2.1 scope. |
| **`fillers[]` stride-7 (`Ij` :66743)** | `[x,z,yaw,width,depth,height,seed]` — per-instance **rectangular box** from a unit cube, `blockSize` instanced attribute, procedural neon-window shader (own material, not plaster/`_MATID`), colliders generated per box (:66818). Ampang ships ~3.1k. Schema: `flatFloats(7)`. | ✅ **Recommended v2.1 path.** Decompose each polygon into 1–n yaw-rotated rectangles (OBB first; split concave/complex at spike S3). Colliders free and exact for the rendered box. Zero kit/bundle change. |
| Merged prism kit assets | `vj` (:66286) keys GLB meshes by root-node name into a Map — **later mesh with same key overwrites**; a multi-primitive node yields multiple meshes ⇒ only the last survives. Hence: **exactly one primitive per kit node** (repo rule, `docs/engine/map-city-kit.md §9`). `Ej` (:66240) requires `position+normal+uv+_matid` attributes or it throws. `Dd` culls by `geometries[0].boundingBox` only when occlusion is on. | ⚠️ Viable but heavier (see below). **Spike, don't commit.** |
| New kit node kinds / new map collections | `zX` destructures a fixed field set; unknown `map.json` fields are ignored, unknown `kit.json` categories never read (`vj` returns only palette/buildings/towers/props/signs). | ❌ Would need a bundle splice in `zX` — violates the data-only boundary. Rejected. |
| Ground/road meshes in GLB | No loader path attaches arbitrary GLB meshes to the scene except via kit assets placed by `Dd` collections, or the alley scene (`AY`). The ground is the `rX` plane; roads are texture. | ❌ Not needed — roads are landuse raster + graph (§3). |

**Merged-prism path — precise shape (if spike S1 passes and fidelity demands it):** chunk the bbox into tiles (e.g. 4×4 × 600×500 m); per chunk emit ONE kit node (single mesh, single primitive, all building prisms merged in **world-baked coordinates**), one `buildings[]` kit entry (`width/depth/height` = chunk extents, `lods:[{node,tris}]` measured from the emitted GLB), placed **once** in `map.buildings` stride-5 at identity transform. Hulls: rectangle decomposition as AABB hull boxes in chunk-local coords (collider fidelity problem returns — visual polygon ≠ collider AABB unless hulls are the rect decomposition, which is the fillers work anyway). Costs: shared-kit bloat taxes **every** world's boot (`vj` copies all meshes), `_MATID` VEC4 + planar UV authoring per prism face, whole-chunk draw/no LOD. This is why it is the fallback, not the plan.

### Roads graph emission

`map.roads[]`: `{points:[[x,z]…], width, type∈{street,avenue,boulevard,runway}, a, b}` (schema-enforced); `map.nodes[]`: `[x,z,laneWeight]`. Consumers: `OX` nearest-road pose (spawn snap, GPS, traffic), minimap/landuse painters, bounds checker. Generator rules:

- Split centrelines at snapped intersections (3 m hash) so `a/b` node indices are truthful; multi-point `points` within a road are fine (`OX` iterates segments).
- Width-by-class table (cap at painted sanity, keep real-world ordering): `motorway→boulevard 24`, `trunk→boulevard 20`, `primary→avenue 16`, `secondary→avenue 13`, `tertiary→street 11`, `residential/unclassified→street 8`, `service→street 6`, drop `paths/footways`. (Ampang uses 10–18; Putrajaya's real boulevards are wider — caps keep the 2048² landuse (0.85 px/m) and 1024² heightfield (≈2.3 m cells) honest; spike S2 verifies centreline solidity.)
- `bridges[]`/`highways[]`/`seawalls[]`/`guardrails[]`/`lamps[]`/`props[]`/`wires[]`/`signs[]`/`screens[]`: emit `[]` in v2.1 (empty arrays are schema-valid and loader-guarded, e.g. signs at :69634). Water crossings are painted causeways in landuse (see §3), not bridge decks — revisit only if a lake crossing must read as a bridge.

### Building heights

Single resolver in the geo module, shared with the viewer: `height ?? (levels × 3.2) ?? DEFAULT (12 m)`, clamped `[4, 120]`. Bake step records coverage (% of polygons with explicit `height`, with `building:levels`, fallback) — spike S7 measures it on the real extract before defaults are argued about. For fillers the resolved height is the box height verbatim; for the viewer it is `fill-extrusion-height`.

## 3. Colliders, drivable ground, spawn

- **Buildings:** fillers path — `Ij.colliders()` (:66818) emits one yawed box per filler; `zX` folds buildings+towers+landmarks+blocks+props into `collectColliders()` (:69815) → `GX` (:69894) merges boxes into the invisible Rapier proxy mesh. No `colider.glb` involvement in metro mode (that file is alley-scene only, `AY` :62131 — a common misread). Rect decomposition quality = collider quality; decomposition must never emit a rect overlapping a road ribbon (checker: rect-vs-road distance ≥ width/2 + margin 0.6 m, the Ampang `propOk` discipline).
- **Ground:** the heightfield is derived **only** from landuse channels (`boe` :97926: solid iff `R≥131 ‖ G≥127.5`). Ampang's recipe (`generate-minimap.js:169-252`): base `[1,255,0]` (solid everywhere), water carve `G=0`, curb stroke `[70,255,220]` (width/2+5 m), road-edge `[132,255,128]`, asphalt `[158,255,128]` (width/2−1.2 m), park `B=60`. **For Putrajaya:** base solid; carve the lake/water polygons `G=0` (car drops −9 there, `waterY −7.2` plane reads as water); paint road layers from the emitted graph; paint building-lot rects only for shader colour (physics already solid). Bounds walls are engine-added outside `map.bounds` (`xoe` :97942) — no work.
- **Spawn on road centreline:** `map.spawn {position:[x,z], yaw, road:<index>}` (:98103 consumes position+yaw, width from `roads[spawn.road]`, snaps via `nearestRoadPose` only in the `spawnBack>0` path). Generator picks a long, straight segment near the centre (near Putra Mosque), places spawn at its midpoint, `yaw=atan2(dx,dz)` along the segment, `road=` that segment's index. Invariants for the checker (Ampang-proven): spawn distance-to-road ≈ 0 (`check-map-bounds`), 40 m building/prop clearing, landuse solid at spawn cell. `downtown:[0,0]` (mosque at origin).

## 4. Minimap / landuse regeneration

- **Reuse, don't fork:** refactor `tools/generate-minimap.js` render into `render(map, outDir, opts)` where the Ampang-specific layers become opt-in: `opts.waterPolys` (filled polygons, replacing the hard-coded canal stroke), `opts.parkRect` (world rect → `B=60`, replacing downtown-relative KLCC logic), `opts.landmarkAprons` (default `[]`; Ampang keeps passing `data.js`). The raster primitives (`encodePNG`, `strokeLine`, `fillRect`) and the channel recipe stay byte-identical for Ampang (regression: `check-minimap-landmarks` must stay green).
- **New world inputs are polygons, not strokes:** water polygons and building footprints need a tiny polygon fill (scanline) in the rasteriser — the existing `fillRect` covers filler rects (landuse building lots are already painted from `map.fillers` at :198-205, which the fillers path gives us for free).
- **Minimap:** existing style (road strokes by type colour, spawn dot) over `image:[600,500]`; no canal/KLCC layers; landmark dots skipped when `landmarks` empty. The minimap is fetched by UI from `map.minimap.url` (:98179) — same contract, new tree.

## 5. Deploy / serve / title plumbing for `?map=putrajaya_test`

Touchpoints (all grep-verified hard-coded world lists):

| File | Change |
|---|---|
| `mods/ampang/overlay/assets/index-BF0aHqAk.js` | **Guarded splice** generalising `Rm`: `…get("map")==="putrajaya_test")?"/maps/putrajaya_test/":…`. New `tools/patch-worlds.js` (anchor-count, `--check`/`--revert`, `node --check`), D-16 pattern. Capture untouched. |
| `mods/ampang/overlay/index.html` | Third card + still; add `putrajaya_test:1` to shell `WORLDS` (both pick and `?nointro` deep-link branches read it). |
| `toolkit/lib/serve.js:216` | Add to `WORLDS` set (document whitelist; everything else stays path-only — **no rewriting**, per the stateless contract). |
| `toolkit/lib/serve-contract.js` | Generalise pair loops (`['metro','ampang']` at :314/:485, regexes :428/:444/:463) to the worlds the build ships; steering probes must prove isolation for the new tree without breaking the (documented, D-17) metro≡ampang content identity in `builds/ampang`. |
| `toolkit/lib/deploy.js:23` | Add world to `WORLDS`; wholesale `maps/` replacement already handles a third tree — builds/ampang gains `maps/putrajaya_test/` with no new deploy shape. `builds/metro` pristine path untouched. |
| `toolkit/lib/verify.js` | `WORLDS`/`DIRECT_URL_WORLDS` += `putrajaya_test`; replace binary `otherWorld` (:1401) with "all other shipped worlds" zero-fetch markers; path regex (:1780) generalised; expected-name table keyed by world id. |
| `tools/run-verify-gate.js` | Rows: `putrajaya select` (title pick), `walk`, `drive` on `builds/ampang`; direct-url auto-iterates shipped worlds. 11 rows → 14. `--only` semantics unchanged. |
| `toolkit/index.js`, `docs/modding-guide.md` | Usage strings / world table (cosmetic but gate-visible in help text). |

Rejected alternatives: serving putrajaya content at `/maps/metro/` in a dedicated build (fails the `?map=putrajaya_test` requirement and breaks `mapNameMatches`); serve-time path rewriting (explicitly forbidden by the stateless contract and its probes); shipping putrajaya on `builds/metro` (pristine build must stay capture-verbatim).

**Missions/races/sigils note:** bundle content referencing metro coordinates loads regardless of world; v2.1 gate proves boot/walk/drive only (no mission content promised on the new map, per PROJECT.md out-of-scope).

## 6. Viewer data path

```
extract.json (pinned, lng/lat, heights resolved by geo module)
   └─► bake-viewer (same `generate-world` verb, `--viewer-out`) ─► viewer/putrajaya.geojson
        buildings: Polygon features, props {height, class}
        roads: LineString features, props {highway, width_m}   (styled lines, zoom-scaled)
        water: Polygon features
viewer/ (static) ── toolkit serve viewer ──► MapLibre GL JS (vendored) + style.json
   layers: background #05070a · water fill · road casing/core lines (neon, width by class via
   interpolate on width_m) · buildings fill-extrusion (height, colour ramp by height)
   EXPLICITLY ABSENT: raster basemap, contour layer, labels/glyphs (no glyphs URL → fully offline)
```

- **GeoJSON, not MVT/PMTiles (v2.1 decision):** expected feature counts (hundreds–low thousands of polygons over 4.8 km²) make a single GeoJSON (low single-digit MB) trivial for MapLibre; PMTiles would add a tiling toolchain (tippecanoe-class) absent from the repo. MVT remains the documented scaling path if extract counts surprise (spike measures them).
- **Vendoring:** MapLibre GL JS/CSS must be committed under `viewer/vendor/` (pinned version; check licence on procurement). No CDN — the repo's ethos is zero-network runnable (`captures/live` boots offline; viewer should too). Add as devDependency + copy step, or plain committed dist files — decide at procurement spike; either way the game build never includes it.
- **Same heights, same widths:** the viewer emitter imports the geo module's resolvers — preview/game drift is structurally impossible.

## Recommended Project Structure

```
data/putrajaya/
├── extract.json            # pinned bake output (committed) + provenance block
└── extract-manifest.json   # source URL, fetched-at, sha256, feature counts, height coverage
toolkit/lib/geo/
├── project.js              # lng/lat → game XZ (tangent plane), rotation/yaw helpers
├── heights.js              # height/levels/default resolution (+ coverage stats)
├── rectify.js              # polygon → yawed rectangles (OBB split), road-width table
└── raster.js               # (moved/refactored from tools/generate-minimap.js primitives)
toolkit/lib/generate-world.js   # NEW verb: extract → maps/<world>/ + optional viewer GeoJSON
viewer/
├── index.html  style.json  putrajaya.geojson (generated, committed)
└── vendor/maplibre-gl.{js,css}
mods/ampang/overlay/maps/putrajaya_test/{map.json,landuse.png,minimap.png}   # generated
tools/patch-worlds.js       # guarded Rm splice (overlay entry only)
tools/bake-putrajaya-extract.js  # one-off fetch→pin (network only here, never at generate-time)
```

## Patterns to Follow

### Pattern: Landuse is the terrain (never ship road/ground geometry)
**What:** Roads, water and drivable surface are one raster recipe + one graph. Paint `R=132/158` strokes for roads, carve `G=0` for water, keep base `G=255`.
**When:** every generated world. **Example:** Ampang layers in `generate-minimap.js:207-252`.

### Pattern: One primitive per kit node, `_MATID` VEC4 + UV or the loader dies
**What:** `Ej` reads `uv` and `_matid`; `Dd` culls on `geometries[0]` only. Merged geometry = merge into ONE primitive with ONE material, bake world coords, measure `tris` from the emitted GLB.
**When:** only if the merged-prism spike (S1) is adopted.

### Pattern: Guarded overlay splice (D-16 shape)
**What:** unique anchor counted, splice text exact, `node --check` before write, `--check`/`--revert`, kill-switch where behaviour is live.
**When:** the `Rm` generalisation. Precedent: `tools/patch-train-animator.js`; the Rm ternary itself came from `tools/patch-dual-buttons.js`.

### Pattern: Seed/row-order is the only per-instance material lever
**What:** `Dd` hashes `ev(index+seedOffset)` into window/neon families — no per-row material field exists. For fillers, `seed%5` picks neon class (`:69698`). Generator-side: ordering choices are look choices; document them, don't fight them.

## Data Flow

### Bake-time flow
```
OSM/vector tiles ──(bake-putrajaya-extract, network)──► extract.json (pinned, sha256)
        extract.json ──► generate-world ──┬─► maps/putrajaya_test/map.json (graph+fillers+spawn)
                                          ├─► landuse.png / minimap.png (rasteriser)
                                          └─► viewer/putrajaya.geojson
```

### Runtime flow (unchanged engine)
```
title pick / direct URL ?map=putrajaya_test&nointro
  → shell replaceState + importOnce (existing)
  → bundle Rm (spliced) → /maps/putrajaya_test/{map.json,landuse.png,minimap.png}
  → zX: Dd(buildings/towers/… = empty or shared kit), Ij(filllers), RX(props=[])
  → rX ground plane (landuse shader) · boe heightfield (landuse channels)
  → GX colliders (fillers boxes) · OX nearestRoadPose (spawn/GPS)
```

### State Management
None new. Serve stays stateless/path-only; the world is chosen client-side at bundle eval exactly as ampang is today. Generator outputs are deterministic files (sorted emission, `r2` rounding, seeded rect decomposition) — regenerating must be byte-stable, the Ampang lesson.

## Scaling Considerations

| Concern | At Putrajaya test size (~10²–10³ buildings) | If import-a-location generalises |
|---|---|---|
| Fillers draw | Single InstancedMesh, no per-cell culling — fine to ~10k boxes | Chunk via merged prisms (S1) or accept draw cost; measure with perf row pattern |
| Landuse resolution | 2048² over 2400 m = 0.85 px/m; heightfield cells ≈2.3 m — min reliable road ≈6–8 m painted | `texture.size` is data-driven (schema number) — 4096 possible, loader-agnostic; perf-check before raising |
| Filler colliders | GX merges all boxes into one proxy mesh; Rapier trimesh cost grows with count | Watch boot/physics step; hull decomposition unchanged |
| Extract size | GeoJSON viewer payload low-MB | Move viewer (only) to PMTiles/MVT; game path unaffected (already baked) |

## Anti-Patterns to Avoid

- **Shipping a road/ground GLB mesh.** No loader attaches it; the landuse+heightfield pair *is* the road system. A mesh would be invisible dead weight in the shared kit.
- **One kit asset per building (or per polygon vertex).** `vj` copies every mesh at boot for every world; thousands of nodes = boot tax everywhere + `Dd` clone overhead per asset.
- **Rectangular `texture.bounds`.** One `span` drives both axes (shader + heightfield) — a 2400×2000 texture rect silently shears the drivable mask away from the visual roads.
- **Mirrored geography.** `z=−north` missed ⇒ lake/buildings mirror-flip; caught only by screenshot gate, not by schema. Prove with mosque-vs-lake bearing shot.
- **Live tile fetching in viewer or generator.** Breaks offline ethos and pinning; the example's contour layer and demo TileJSON are explicitly out (PROJECT.md).
- **Weakening the verify gate for the new world.** New rows follow the measured-not-declared rule: fixed expected name (`putrajaya_test`), exactly one map fetch, negative fixtures for the Rm splice (wrong-world body must FAIL).

## Integration Points

### External Services
| Service | Integration Pattern | Notes |
|---|---|---|
| OSM / vector tiles (bake-time only) | One-off fetch script → pinned `extract.json` + manifest (sha256) | Generator & viewer never touch network. Source/format choice is the ≥1-spike at bake phase; record fetched-at + bbox in manifest. |
| MapLibre GL JS | Vendored pinned dist under `viewer/vendor/` | No CDN, no basemap tiles, no glyphs. Licence check at procurement. |

### Internal Boundaries
| Boundary | Communication | Notes |
|---|---|---|
| extract → geo module | JSON in, projected XZ + resolved heights out | Only lng/lat-aware code in the repo; unit-testable pure functions. |
| geo module → game generator | `map.json` fields (schema-validated by existing zod) | Validate with `tools/schemas/map-schema.js` MAP schema before writing; bounds checker re-run on output. |
| geo module → rasteriser | world-space polylines/polys + channel recipe | Ampang regression gate (`check-minimap-landmarks`) guards the refactor. |
| shell → bundle | `?map=` + `replaceState` (existing) | Spliced `Rm` is the single decision point; serve whitelist must admit the new id or documents 400. |
| generator → deploy | files under overlay `maps/putrajaya_test/` | Wholesale maps replacement in `deployAmpangBase` carries it; no new deploy verb shape needed for v2.1. |

## New vs Modified — explicit inventory

**New files:** `data/putrajaya/extract.json` (+manifest), `tools/bake-putrajaya-extract.js`, `toolkit/lib/geo/{project,heights,rectify}.js`, `toolkit/lib/generate-world.js`, `viewer/{index.html,style.json,vendor/*,putrajaya.geojson}`, `tools/patch-worlds.js`, generated `mods/ampang/overlay/maps/putrajaya_test/*`, checker extensions (road-solidity sampling, rect-clearance) under `tools/check-*.js`.

**Modified files:** `toolkit/index.js` (new verb + usage), `toolkit/lib/serve.js`, `serve-contract.js`, `deploy.js`, `verify.js` (world lists/logic), `tools/generate-minimap.js` (parameterised render), `mods/ampang/overlay/index.html` (card + WORLDS), `mods/ampang/overlay/assets/index-BF0aHqAk.js` (Rm splice, via patch script), `tools/run-verify-gate.js` (rows), `docs/modding-guide.md` + engine docs (world table).

**Unchanged:** `captures/live/**`, engine bundle logic beyond the Rm splice, `kit.glb`/`kit.json` (fillers path), schemas, `builds/metro` shape, Ampang generator outputs (byte-stable regression requirement).

## Suggested Build Order (phases)

1. **Loader-contract spikes (de-risk first, timeboxed):** S1 merged-prism single-placement boot (one chunk, `_MATID`+UV, winding check); S2 landuse heightfield simulation (reuse `check-minimap-landmarks` PNG reader to predict `boe` solidity along centrelines); S5 spawn-yaw bearing shot on Ampang (known-good reference). *Exit: written go/no-go on fillers-vs-prisms.*
2. **Pinned extract + geo module + viewer:** bake script, projection/heights unit checks, MapLibre viewer with extruded polygons. *Exit: viewer renders Putrajaya core offline; orientation verified against known geography (mosque/lake/boulevard bearings).*
3. **Generator core (roads-first):** graph emission (nodes/roads/spawn), parameterised landuse/minimap, schema+bounds validation. *Exit: drivable empty-lot world boots via overlay Rm splice + shell card — drive gate row green before any buildings exist.*
4. **Buildings:** rectangle decomposition → fillers (+clearance checker), heights wired end-to-end. *Exit: building boxes collidable in drive test (drive-into-box probe); screenshot parity viewer-vs-game.*
5. **Plumbing completion:** serve/deploy/verify/serve-contract world generalisation, gate rows 11→14, negative fixtures, docs. *Exit: full `verify:gate` green incl. pristine metro; `check:capture` pristine.*

Ordering rationale: spikes before commitment (S1/S2 can invalidate the shape cheaply); viewer before game geometry (data bugs surface in a forgiving renderer); roads before buildings (drivable skeleton proves Rm/serve/title plumbing with the fewest moving parts); buildings last among content (visual fidelity risk isolated after the boot chain is proven).

## Unknowns & Spikes (flagged, not papered over)

| # | Unknown | Spike | Blocks |
|---|---|---|---|
| S1 | Merged-prism kit asset boots (one-primitive, UV/`_MATID` presence, winding/FrontSide, whole-chunk culling radius) | Emit 1-chunk prism GLB + kit entry, place once in a scratch map, boot + screenshot inside/outside | Only the prism fallback; fillers path unaffected |
| S2 | Narrow painted roads survive heightfield sampling (1024² grid, bilinear, R≥131 threshold) | Offline `boe` simulation over generated landuse PNG; assert % centreline samples solid per road class | Width-by-class table values |
| S3 | Polygon→rectangle decomposition fidelity/coverage on real Putrajaya footprints | Run rectify over extract; measure area coverage + rect-on-road violations | Filler count, visual gate |
| S4 | MapLibre vendoring (pinned dist + licence) and extrusion perf | Procure dist, render full GeoJSON, check frame smoothness | Viewer phase |
| S5 | Spawn yaw sign convention end-to-end | `capture-landmarks`-style bearing shot: spawn facing known compass direction | Spawn emission |
| S6 | Filler self-shader look at Putrajaya scales (windows/neon density vs plaster kit buildings around it) | Screenshot from chase cam at boulevard platoon distance | Whether prisms (plaster windows) become necessary |
| S7 | OSM height/levels coverage in the pinned bbox | Count during bake; choose fallback default from data | Height resolver default |

## Sources

- `deobfuscated/index.js` — `Rm` (:69444), `OX` (:69448), `zX` (:69564), `vj`/`Ej` (:66240/:66281), `Dd` (:66451), `Ij` fillers (:66743), `Mj` material (:66327), `rX` ground plane (:67360, call site :71377), `GX` colliders (:69894), `boe` heightfield (:97894), `xoe` bounds walls (:97942), spawn consumption (:98103), alley-only `colider.glb` (:62106/:62131).
- `docs/engine/map-city-kit.md` (§§2–9: strides, one-primitive rule, `_MATID`), `docs/engine/map-discovery-verdict.md` (hard-coded root; superseded for overlay by the Rm patch — verified live in overlay bundle).
- `tools/schemas/map-schema.js`, `tools/schemas/kit-schema.js`; `tools/generate-map.js` (bounds/texture/spawn conventions); `tools/generate-minimap.js` (landuse channel recipe).
- `toolkit/lib/serve.js` (stateless contract, `WORLDS`), `deploy.js` (build shapes), `verify.js` (world expectations), `toolkit/index.js` (verb registry); `tools/run-verify-gate.js` (11-row gate); `tools/patch-train-animator.js` (D-16 splice pattern); `tools/patch-dual-buttons.js` (Rm splice origin).
- Shipped artifacts inspected: `mods/ampang/overlay/index.html` (shell `WORLDS`, cards), `mods/ampang/overlay/assets/index-BF0aHqAk.js` (`Rm` ternary), `mods/ampang/overlay/maps/ampang/map.json` + `captures/live/maps/metro/map.json` (bounds/texture contracts), overlay+capture `kit.json` (entry shapes/counts), `data/car-physics-specs.js` (speeds/SI constants).

---
*Architecture research for: Putrajaya Test World (v2.1) — integration only*
*Researched: 2026-12-06*
