# Stack Research — v2.1 Additions (Putrajaya Tile-Built Test World)

**Domain:** Baked OSM vector extract → standalone MapLibre viewer + drivable world in the captured Three.js/WebGPU game build (offline, personal-use modding)
**Researched:** 2026-12-06
**Confidence:** HIGH on library versions and the decode path (npm registry + live tile decode probe against the actual Putrajaya z14 tile), HIGH on the OpenMapTiles schema fields (upstream SQL/YAML), MEDIUM on z14 footprint fidelity and on per-building kit-node count tolerance in the captured loader (both need an early phase spike — see Gaps)

Scope: **only** the v2.1 additions — (1) baked, pinned Putrajaya vector extract, (2) standalone MapLibre viewer, (3) a `toolkit` generator verb producing `?map=putrajaya_test`. The existing validated stack (captured build in `captures/live/`, Node toolkit CLI+MCP, `tools/generate-map.js`, forma-3d pipeline, city-kit contract, stateless path-only serve, 11-row verify gate) is **not** re-researched and does not change. Nothing here patches the captured bundle; `captures/live/` stays byte-pristine with no new splice.

## Recommended Stack

### Core Technologies — new in v2.1

| Technology | Version | Purpose | Why Recommended |
|---|---|---|---|
| OpenFreeMap planet vector tiles (OpenMapTiles schema) | TileJSON `version` pinned at bake time (probed `20261122_124456_pt`, 2026-12-06); z14 only | Bake-time data source: `building` + `transportation` layers for the 2400×2000 m window | No API key, no account, global coverage (the future import-a-location tool needs arbitrary bboxes — a per-region PBF enum does not generalize). At 2.93°N a z14 tile spans ~2,443 m, so the window + buffer is a 2×2-to-3×3 tile fetch (~4–9 tiles, ~0.1 MB each — live probe: 108,391 bytes). Far inside OpenFreeMap's published offline allowance (≤3,000 tiles / 50 MB per download, ≤4 parallel requests, unique User-Agent). Data is OSM (ODbL) — attribution recorded in the extract manifest. **Trap found by probe:** tile URLs are versioned (`https://tiles.openfreemap.org/planet/<version>/14/{x}/{y}.pbf`, taken from the TileJSON `tiles` array); the unversioned path returns HTTP 200 with content-length 0. The bake verb must read the template from the fetched TileJSON, never hardcode it. |
| `@mapbox/vector-tile` | `^3.0.0` (BSD-3-Clause, ESM) | Decode MVT/protobuf tiles in Node; `feature.toGeoJSON(x, y, z)` gives lon/lat geometry + properties | The canonical MVT reader (the same package MapLibre GL JS v6 itself depends on). Probe-verified against the live Putrajaya tile: layers `building` (with `render_height`/`render_min_height`) and `transportation` (with `class`) decode as expected. ESM-only (`type: module`) — toolkit is CommonJS, so the bake verb uses dynamic `import()` inside an async verb function (works on the repo's Node 26; first dynamic-import precedent in `toolkit/lib/` — flag it in the plan). |
| `pbf` | `^5.2.1` (BSD-3-Clause, ESM) | Low-level protobuf reader feeding `@mapbox/vector-tile` | Required companion of vector-tile v3. API note from probe: v5 exports a **named** `PbfReader` class (`new VectorTile(new PbfReader(buf))`) — the old default-export snippet in many blog posts no longer works. Declare it directly (not only transitively) so the named import is explicit. Guard with `node:zlib` gunzip try/catch — tiles may arrive gzip-encoded depending on fetch path. |
| `earcut` | `^3.2.4` (ISC, ESM, zero deps) | Triangulate building footprint top faces (holes supported via hole indices) | The standard JS polygon triangulator (Mapbox GL / Three.js lineage; also a MapLibre v6 dependency). ~4 KB gz. Building tops are planar polygons — exactly earcut's job. Everything else (walls, ribbons, clipping) is hand-rolled below; no other geometry library is needed. |
| `maplibre-gl` | `^6.21.0` (BSD-3-Clause, ESM; latest published 2026-12-04) | Standalone viewer: dark inline style, road line layers + `fill-extrusion` building boxes | Current MapLibre GL JS. v6 dist ships `maplibre-gl.mjs` + separate `maplibre-gl-worker.mjs` + CSS — an unbundled viewer must call `setWorkerUrl()` pointing at the worker file. BSD-3, no key, no telemetry. Pin `^6.21.0`; if a v6 API surprise appears in phase work, `5.24.1` (`latest-5` dist-tag) is the fallback — the fill-extrusion pattern used here is identical across v4/v5/v6. |
| `@gltf-transform/core` (existing) | `^4.5.1` (already a devDep) | Emit the putrajaya kit GLB (per-building prism primitives) | Already in the repo and already the path `tools/merge-into-kit.js` uses to enforce the kit contract (one primitive per kit node, shared material, `_MATID` VEC4, meshopt). **No new GLB library.** The generator builds prism geometry in Node arrays and hands it to the existing transform/merge path; `toolkit lintglb` remains the convention gate. |

### Supporting — hand-rolled in the toolkit (zero new deps)

These follow the existing zero-dependency precedent (the hand-rolled PNG encoder in `toolkit/lib/pixels.js`):

| Piece | Implementation | Why hand-rolled |
|---|---|---|
| Lon/lat → local meters | Equirectangular tangent plane at the pinned center: `x = R·cos(lat0)·Δlon_rad`, `z = −R·Δlat_rad`, `R = 6378137`. At 2.4 km extent the error vs. geodesic is <0.1%. Output space is the game's existing `[x,z]` with `BOUNDS ±1200/±1000` — same contract as `tools/generate-map.js`. | ~5 lines; a projection library (proj4) solves a problem this window doesn't have. |
| Polygon clip to bbox | Sutherland–Hodgman per ring (buildings/polygons). | The clip region is an axis-aligned rectangle — the one clip case that needs no boolean-geometry library. `polygon-clipping@0.15.7` (last publish 2023) is unnecessary weight/risk. |
| Polyline clip to bbox | Per-segment Liang–Barsky, stitching inside runs. | Roads crossing the window edge must terminate at the bounds, not overshoot into negative space outside `BOUNDS`. |
| Building extrusion | Top face = earcut triangulation at `height`; walls = one quad per outer/hole edge from `base` (= `render_min_height`, usually 0) to `height`; no bottom face. Normals computed per face (flat shading matches the kit look). | ~40 lines; this is the same prism the viewer draws with fill-extrusion, so preview and game geometry stay conceptually identical. |
| Road handling | **No ribbon geometry is emitted.** Roads become `map.json` `roads[]` entries `{points, width, type}` exactly like the Ampang generator — the captured game builds the drivable surface from points+width (kit.glb contains no roads: its keys are `palette/buildings/towers/props/signs`). Width = per-class constant (below). | Reuses the proven Ampang contract instead of inventing a ribbon mesh the bundle never asked for. |
| Deterministic decode → GeoJSON | Sort features by `(layer, osm_id)`, round coordinates to a fixed precision, preserve raw tile bytes + SHA-256 per tile in the manifest (the repo's existing byte-identity convention). | Reproducibility gate: re-decoding `raw/` must reproduce `features.geojson` byte-identically (hash-checked in the verify gate extension). |

### Pinned extract artifact (new, in-repo)

```
mods/putrajaya_test/extract/
  manifest.json      # {source: OpenFreeMap, tilejsonUrl, tilejsonVersion, tileUrlTemplate,
                     #  fetchedAt, center:{lat,lon} (phase-pinned), bboxM, zoom:14,
                     #  tiles:[{x,y,sha256,bytes}], counts:{building,transportation},
                     #  attribution:"© OpenStreetMap contributors (ODbL)"}
  tiles.json         # captured TileJSON verbatim (provenance for the version pin)
  raw/14/{x}/{y}.pbf # raw tile bytes exactly as fetched — the reproducibility root
  features.geojson   # normalized: buildings {osm_id,height,min_height} Polygon/MultiPolygon;
                     # roads {class,subclass,oneway,brunnel,layer} LineString/MultiLineString,
                     # clipped to bbox, in lon/lat (viewer-ready) — generator reprojects to meters
```

Viewer and generator both consume `features.geojson` — one source of truth, so the preview cannot drift from the game world. Refetching happens only through an explicit re-bake (new TileJSON version → new manifest); the generator and viewer never touch the network.

**Height rule (generator, mirrors upstream OMT SQL):** `height = render_height` when finite and >0 (upstream computes `ceil(coalesce(height, levels*3.66, 5))` — so OSM `height`, else `building:levels`×3.66, else 5 m is already baked into the tile attribute). Final generator fallback for missing/invalid values: **9 m** (≈3 levels, documented constant `PUTRAJAYA_DEFAULT_HEIGHT_M`), clamped to `[3, 300]`. `render_min_height` becomes the extrusion base in the viewer only; in-game buildings sit at base 0 on the flat world.

**Road class → width (m) table (generator constant):** `motorway 18, trunk 16, primary 14, secondary 11, tertiary 9, minor 7, service 4`. Keep-classes are exactly those seven (links are already folded into the base class upstream). Drop: `path, track, raceway, ferry, pier, transit, rail`, all `*_construction`, `subclass=rail/light_rail/subway/...`, `brunnel=tunnel`; keep `brunnel=bridge` (rendered flat). Drop `service=parking_aisle` (probe tile had 342 `service` segments — most are drives/aisles; keep driveway/alley/spur at width 4). Ignore `layer` (everything flat; elevated segments collapse to grade — accepted v2.1 simplification, noted for the future tool).

## The Viewer (standalone, offline)

Serve shape: a static `viewer/` directory (generated/copied at bake time, like other overlay artifacts) containing `index.html`, the app script, `features.geojson`, and a `vendor/` copy of `maplibre-gl/dist/{maplibre-gl.mjs,maplibre-gl-worker.mjs,maplibre-gl.css}` (+ BSD-3 notice) taken from `node_modules` — no bundler, no runtime `node_modules` resolution, zero network. The existing stateless `toolkit serve` can serve it as plain static files.

Style pattern (inline style JSON — **no basemap source at all**):

```js
import { Map, setWorkerUrl } from 'maplibre-gl';
setWorkerUrl('./vendor/maplibre-gl-worker.mjs');

const style = {
  version: 8,
  sources: { putrajaya: { type: 'geojson', data: './features.geojson' } },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': '#070510' } },
    // road casing + surface, width by class-interpolated property, cyberpunk palette
    { id: 'roads', type: 'line', source: 'putrajaya',
      filter: ['==', ['get', 'kind'], 'road'],
      paint: { 'line-color': '#22d3ee', 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1, 16, ['get', 'width']] } },
    // 3D building boxes from the same pinned polygons
    { id: 'bld-3d', type: 'fill-extrusion', source: 'putrajaya',
      filter: ['==', ['get', 'kind'], 'building'],
      paint: {
        'fill-extrusion-height': ['get', 'height'],
        'fill-extrusion-base': ['get', 'min_height'],
        'fill-extrusion-color': ['interpolate', ['linear'], ['get', 'height'], 5, '#312e81', 60, '#7c3aed', 200, '#f472b6'],
        'fill-extrusion-opacity': 0.9 } },
  ] };
new Map({ container: 'map', style, center: [101.68, 2.93 /* phase-pinned */], zoom: 14.5, pitch: 60, maxPitch: 75 });
```

Why GeoJSON source rather than vector tiles in the viewer: the pinned window is small (probe tile: 108 KB; full extract expected low-single-digit MB GeoJSON — LOW-confidence estimate until bake). A GeoJSON source needs no tile protocol plugin, no z/x/y URL scheme, and is byte-identical input to the generator. If a future imported location makes the extract large, the same layers switch to a vector source (`source-layer: building`, `['get','render_height']`) — the pattern from MapLibre's official 3D-buildings example — without changing the generator.

## Installation

```bash
# v2.1 additions — all devDependencies (author-time/bake-time only; nothing ships
# in the game build except derived GLB/JSON data). Matches the forma-3d /
# @gltf-transform precedent. Pixel/serve runtime stays dependency-light.
npm install -D @mapbox/vector-tile@^3.0.0 pbf@^5.2.1 earcut@^3.2.4 maplibre-gl@^6.21.0
```

```jsonc
// package.json additions (scripts follow the existing check:* convention)
"scripts": {
  "bake:putrajaya": "node toolkit/index.js bake-extract --center <lon,lat> --out mods/putrajaya_test/extract",
  "generate:putrajaya": "node toolkit/index.js generate-putrajaya --extract mods/putrajaya_test/extract --out mods/putrajaya_test"
}
```

New toolkit surface (all following existing conventions — one JSON envelope `{ok, verb, ...}` on stdout, `node:` imports, value-flags registered in `FLAGS_WITH_VALUE` in `toolkit/index.js`, zod schemas like the existing validate path):

- `bake-extract` (the **only** network verb): resolve TileJSON → versioned tile template → fetch the z14 tiles covering bbox+buffer (sequential or ≤4 parallel, unique UA) → store `raw/` + `manifest.json` (SHA-256 per tile) → decode → clip → write `features.geojson`.
- `generate-putrajaya`: `features.geojson` → `mods/putrajaya_test/overlay/maps/putrajaya_test/map.json` (bounds/spawn-on-road/nodes/roads/buildings placements in the exact Ampang shapes), minimap/landuse PNGs via the existing zero-dep encoder (`toolkit/lib/pixels.js`), and per-building prism assets into the kit GLB/JSON through the existing `@gltf-transform` merge path + `lintglb` gate. Parameterized by `--center`/`--bbox` so the future import-a-location tool reuses it unchanged.

## Integration Points (concrete)

1. **Building geometry shape (the one real design fork).** Map placements are stride-6 `[assetIdx, x, yOff, z, rotY, scale]` — a *uniform* scale — so exact footprints/height cannot be placements of a generic box. Therefore each building becomes its **own kit asset**: prism geometry in local coords (centroid origin), placement `scale=1, rotY=0`, and a `kit.json` `buildings[]` entry whose `hull` slabs are the footprint AABB slices (the existing collision representation). Loader tolerance for hundreds of small assets is unproven — **spike in the first phase** (bake → generate → boot → drive into a building) before writing the full generator. Fallback if the loader balks: one merged buildings node + per-building hull entries decoupled from nodes (needs a bundle-behavior probe; do not assume).
2. **Roads** need no geometry work: emit `map.json` `roads[]` with the width table above; `spawn.road` = index of a real kept-class road nearest the pinned center; `nodes[]` from polyline endpoints (dedupe by rounded coordinate). The existing map-bounds/serve validators apply unchanged. One probe remains: which `type` strings the bundle accepts for `roads[]` (Ampang uses e.g. `boulevard`) — reuse the Ampang vocabulary in the spike, don't invent new strings blindly.
3. **Serve/deploy allowlists:** `toolkit/lib/deploy.js` currently rejects maps outside `metro|ampang`; extending it (and the title shell's world list, display `PUTRAJAYA_TEST` over internal id `putrajaya_test`) is a small code change in our own toolkit/overlay — explicitly not a bundle change. `?map=putrajaya_test` then flows through the existing stateless path-only serve.
4. **Verify gate:** extend the 11-row gate with putrajaya_test rows (title/select/boot/walk/drive + screenshots, same fail-closed probe pattern), **plus** two v2.1-specific rows: (a) extract reproducibility — re-decode `raw/` and hash-compare against `features.geojson`; (b) viewer smoke — Playwright loads the viewer offline, asserts the `fill-extrusion` layer renders and **zero** requests leave for tile/style hosts (guards against accidentally shipping a live-basemap style).
5. **Licenses:** OSM data ODbL — keep `© OpenStreetMap contributors` attribution in `manifest.json` and the viewer footer; project remains personal-use/no public redistribution (PROJECT.md constraint), so no share-alike distribution concern arises. Libraries are BSD-3 (maplibre-gl, @mapbox/vector-tile, pbf) and ISC (earcut) — permissive, keep notices with the vendored viewer copy. OpenFreeMap tile fetching respects its allowance (unique UA string identifying the bake verb, ≤4 parallel) — bake-time only, never at serve/runtime.

## Alternatives Considered

| Recommended | Alternative | Why Not (for v2.1) / When to Use |
|---|---|---|
| OpenFreeMap z14 vector tiles (bake once, pin bytes) | Geofabrik Malaysia-Singapore-Brunei `.osm.pbf` (254,374,271 bytes, refreshed 2026-12-05 — probe-verified) parsed in Node | Raw OSM gives exact footprints and untouched `height`/`building:levels`/`building:part` relations — the fidelity ceiling. But: 254 MB download per re-bake; the npm parser `osm-pbf-parser@^2.3.0` is unmaintained since 2022-11 (deps `protocol-buffers@3`, old readable-stream); way→polygon assembly, node resolution, and multipolygon relation stitching would all be hand-rolled on a stale base. **Use as the documented fallback** if the phase spike finds z14 generalization too coarse — prefer a one-off `osmium` CLI bbox extract over the stale npm parser, feeding the same `features.geojson` schema. |
| OpenFreeMap z14 tiles | PMTiles archive (single-file) as the extract/viewer format | PMTiles is a *distribution* format, not a data source — something still has to build it (tippecanoe / planetiler / Go `pmtiles` CLI; none are Node, all contradict the zero-binary toolkit shape). The npm `pmtiles@^4.5.0` package is a **decoder only** ("PMTiles archive decoder for browsers"). Reading a remotely hosted planet PMTiles by range request is possible but swaps in a different schema (Protomaps layers ≠ OMT `render_height`/`class`) and a hosted-build dependency, to save nothing at 4-tile scale. Revisit only if extracts grow past ~50 MB or need single-file hosting. |
| OpenFreeMap z14 tiles | Self-hosted OpenMapTiles (PostGIS + imposm3 + tile server) | Correct schema at arbitrary zooms, but it is database/server infrastructure to produce 4 tiles once. Absurd weight for a personal-use baked extract. |
| GeoJSON viewer source | XYZ vector-tile viewer (serve `raw/` tiles by path) | Works (`raw/` already is a tile tree) and matches the reference example's shape, but splits buildings at tile seams in the preview, adds a tile-URL scheme to maintain in the static viewer, and duplicates the generator's decode. GeoJSON keeps preview ≡ game. Switch later only for large extracts (see Viewer section). |
| Hand-rolled clip/extrude/ribbon logic + `earcut` | `@turf/turf` modular (`@turf/simplify@^7.5.1` etc.) / `polygon-clipping@^0.15.7` | Turf is healthy and current, but the needed operations collapse to rectangle clipping + segment clipping + earcut — hand-rolled versions are shorter than the dependency surface and byte-deterministic. Add `@turf/simplify` only if z14 road polylines prove too dense for the `roads[]` budget in the spike (its Douglas–Peucker is the one genuinely reusable piece). |
| z14 bake | Overpass API bbox query (GeoJSON) as bake source | Convenient for arbitrary bboxes and raw tags, but it's a live query service (rate limits, no byte-level pinning story, results change silently between runs). The future import tool *may* offer it as a fetch convenience, but the pinned-bytes-from-tiles path is strictly more reproducible for v2.1. Not adopted. |

## What NOT to Use

| Avoid | Why | Use Instead |
|---|---|---|
| Live MapTiler Cloud TileJSON + API key (from the reference 3D-buildings/contours example) | Requires an account/key at runtime — violates offline + no-key constraints outright; the example's `contours` layer (DEM-derived) is explicitly out of scope for v2.1 (flat roads + buildings only). Keyed TileJSON also can't be pinned byte-for-byte. | Inline dark style + local `features.geojson` (above). |
| DEM / contour lines / hillshade (any source) | Explicitly excluded by the user and by PROJECT.md Out of Scope; the game world is flat (`groundY` plane). Terrain would also drag in raster-tile serving. | Nothing. Flat only. |
| Runtime tile server (`tileserver-gl`, `martin`, planetiler serve, OpenFreeMap style URLs at runtime) | The capture must run with zero network; serve stays stateless static path-only. A tile server is a second long-lived process with its own failure modes for a 4-tile problem. | Baked `features.geojson` + generated GLB/JSON, served as static files. |
| PMTiles writer toolchain (tippecanoe / planetiler / Go pmtiles CLI) and the `pmtiles` npm reader | Reader-only npm package; writers are non-Node binaries/jars outside the toolkit's shape. Single-file archive benefit is nil at this scale. | Raw `.pbf` per-tile files in `raw/` (already hash-pinned). |
| Bright/full basemap styles (OpenFreeMap `liberty`/`bright` style JSON, Natural-Earth raster underlay) | User explicitly wants cyberpunk colours on plain polygons, no bright basemap; also network-fetched styles break offline pinning. | Own inline style: dark background + road lines + extrusions only. |
| `osm-pbf-parser@^2.3.0` as the primary PBF path | Unmaintained since 2022; old protobuf/stream deps; still leaves polygon assembly to us. | OpenFreeMap tiles primary; osmium CLI one-off if the Geofabrik fallback ever triggers. |
| GDAL / PostGIS / DuckDB-Spatial / Python shapely | Binary/infra weight (hundreds of MB, second runtimes) to decode 4 tiles and clip rectangles. | Node builtins (`node:zlib`, `node:crypto` SHA-256) + the three small deps above. |
| A bundler (Vite/esbuild) for the viewer | Repeats the v2.0 rejection: the repo has no build step; overlay/serve is a file mirror. MapLibre v6 ships ready ESM dist files. | Copy `dist/` files into `viewer/vendor/`, plain `<script type="module">`. |
| Fetching tiles inside the generator, viewer, or serve path | Any implicit network breaks offline reproducibility and the byte-pristine capture contract. | Network confined to the explicit `bake-extract` verb; everything downstream reads pinned files. |

## Stack Patterns by Variant

**If the spike shows z14 footprints too coarse** (generalized polygons, merged neighbors):
- Trigger the Geofabrik fallback for this window only: one-off `osmium extract` bbox from `malaysia-singapore-brunei-latest.osm.pbf` → hand-rolled way assembly (or osmium→GeoJSON) → same `features.geojson` schema with raw `height`/`building:levels` (levels×3.66, default 9 m). Generator/viewer unchanged. Revisit only if it happens twice — then reconsider a z15-capable tile source for the future tool.

**If per-building kit assets break the loader** (node-count or hull-format limits):
- Probe whether hulls can be decoupled from GLB nodes (merged buildings mesh + many hull entries). Do not patch bundle logic to find out — HTML/serve-level probes and `lintglb` first; a loader limit is a hard constraint to design around, per the no-bundle-patch rule (D-16 splice is the sole exception and is unrelated).

**If the extract grows** (future import-a-location with larger windows):
- Viewer: switch the GeoJSON source to a vector source over the same baked tiles (MapLibre 3D-buildings pattern: `source-layer: building`, `fill-extrusion-height: ['get','render_height']`); generator unchanged. Consider PMTiles *then* — at that point the reader (`pmtiles@^4.5.0`) earns its dep if a single-file artifact is actually needed.

**If road polylines bloat `map.json`:**
- Add `@turf/simplify@^7.5.1` (single modular package, MIT) for Douglas–Peucker on road points only, with a fixed tolerance recorded in the manifest. Buildings stay unsimplified (footprint fidelity is the point).

## Version Compatibility

| Package A | Compatible With | Notes |
|---|---|---|
| `maplibre-gl@6.21.0` | Browsers with WebGL2; ESM hosts | Ships `dist/maplibre-gl.mjs` + `maplibre-gl-worker.mjs`; unbundled use needs `setWorkerUrl`. Its own deps already include `@mapbox/vector-tile@3`, `pbf@5`, `earcut@3` — the bake stack and viewer stack share one decoding lineage, which lowers drift risk. |
| `@mapbox/vector-tile@3.0.0` | `pbf@^5.0.0` (declare `^5.2.1` directly), Node ≥16-class ESM | v3 is ESM-only, named-export `PbfReader` in pbf v5 (probe-verified). Toolkit CJS verbs reach it via dynamic `import()`. |
| `earcut@3.2.4` | Node/browser ESM, zero deps | Default export function; hole indices are the sorted hole-start offsets. |
| (existing) `@gltf-transform/*@4.5.1`, `zod@^4.6.7`, Node 26 | all of the above | No existing pin changes. Bake libs are devDependencies — serve/runtime paths import none of them. |

## Sources

- npm registry (live `npm view`, 2026-12-06): `maplibre-gl@6.21.0` (BSD-3, latest dist-tag; `latest-5` = 5.24.1), `@mapbox/vector-tile@3.0.0` (BSD-3, ESM), `pbf@5.2.1` (BSD-3, ESM, named `PbfReader`), `earcut@3.2.4` (ISC), `pmtiles@4.5.0` (BSD-3, "PMTiles archive decoder"), `osm-pbf-parser@2.3.0` (modified 2022-11-08), `@turf/simplify@7.5.1`, `polygon-clipping@0.15.7` — **HIGH**
- Live decode probe (this machine, 2026-12-06): fetched `https://tiles.openfreemap.org/planet/20261122_124456_pt/14/12819/8058.pbf` (108,391 bytes, Putrajaya z14 tile) and decoded in Node with `@mapbox/vector-tile` + `pbf`: `building` layer present with `render_height` values; `transportation` layer with `class` histogram (motorway/trunk/primary/secondary/tertiary/minor/service/path/… ). Also probed: unversioned tile path returns 200/0 bytes; versioned template comes from TileJSON `tiles` array; TileJSON `maxzoom: 14`, `building` layer zooms 13–14 — **HIGH**
- OpenFreeMap Quick Start (https://openfreemap.org/quick_start/): no-key tiles, offline-download allowance (3,000 tiles/50 MB, ≤4 parallel, unique UA), style/source URLs — **HIGH**
- OpenMapTiles upstream (`layers/building/building.sql`, `building.yaml`, `layers/transportation/transportation.yaml`): `render_height = ceil(coalesce(height, levels*3.66, 5))`, `render_min_height` formula, transportation `class` mapping (links folded into base class, `brunnel`, `oneway`, `layer`), building relation/outline handling — **HIGH**
- Geofabrik download server HEAD probe (2026-12-06): `malaysia-singapore-brunei-latest.osm.pbf`, 254,374,271 bytes, `Last-Modified: 2026-12-05` — **HIGH** (fallback source only)
- MapLibre GL JS official 3D-buildings example (https://maplibre.org/maplibre-gl-js/docs/examples/3d-buildings): fill-extrusion pattern (`render_height` interpolation, `hide_3d` filter) adapted in the Viewer section — **HIGH**
- Repo evidence: `captures/live/models/game/city/kit.json` keys (palette/buildings/towers/props/signs — no roads), `mods/ampang/overlay/maps/ampang/map.json` shapes (`roads[] {points,width,type}`, stride-5 building placements), `tools/generate-map.js` BOUNDS/flow, `toolkit/index.js` verb/flag conventions, `package.json` (zod runtime dep; forma/@gltf-transform devDeps) — **HIGH**

---
*Stack research for: v2.1 Putrajaya tile-built test world (baked extract + MapLibre viewer + generator verb)*
*Researched: 2026-12-06*
