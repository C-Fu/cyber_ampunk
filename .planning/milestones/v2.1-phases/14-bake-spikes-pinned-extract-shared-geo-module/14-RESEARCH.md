# Phase 14: Bake Spikes, Pinned Extract & Shared Geo Module - Research

**Researched:** 2026-12-06
**Domain:** Pinned OSM vector-tile bake (OpenFreeMap z14 MVT → normalized `features.geojson` + provenance manifest + coverage census) and shared geo conversion module (`toolkit/lib/geo/`) for a Node CJS toolkit
**Confidence:** HIGH on decode path, tile math, and toolkit contracts (npm registry + live TileJSON/tile probe + decode executed this session, 2026-12-06); MEDIUM on Putrajaya data specifics (census numbers do not exist until the spike runs — deliberately)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

#### Bake Window & Pinning
- Window centre: Putra Mosque point (~2.934°N, 101.681°E) as anchor; executor verifies exact coordinates against live tiles during the spike and records the final centre in the manifest (user approved "Putra Mosque core" in milestone questioning).
- Extract location: `mods/putrajaya_test/extract/` — raw tile bytes, `manifest.json`, normalized `features.geojson`, `COVERAGE.md`, ODbL sidecar.
- Re-bake behaviour: new dated pin directory; manifest records the active pin; consumers read only the pinned dir — never silent overwrite (BAKE-01).
- Overshoot: fetch bbox + 1 tile margin on every side at z14; dissolve fragments by `osm_id`; clip to the exact bbox only after stitching.

#### Fidelity Gates & Height Fallback
- Boundary-artifact trigger: if >1% of features (buildings + roads) are artifact-affected (straight-cut at tile edge, sliver anomaly, duplicate-id overlap, truncated polygon), switch this window to the Geofabrik PBF/osmium fallback emitting the identical schema; path taken recorded in the manifest. Scan and tolerance are recorded before bulk generation.
- Dropped-footprint threshold: bake fails closed if >2% of building footprints are dropped as invalid; 0.5–2% dropped warns with counts in the census.
- Invalid footprint policy: repair mechanical defects (winding normalisation, hole handling, multipolygon flattening — all counted); drop only unrepairable self-intersecting geometry, counted. Never invent replacement shapes.
- Height fallback: method locked now, number after census — default constant and clamp are chosen from the measured median m/level and height-source histogram, recorded with evidence in the manifest (candidates: OMT 5 m default, STACK 9 m clamp floor, ARCH 12 m). One resolver (`height` → `building:levels × 3.66` → locked default), junk tags quarantined and counted, `height_source` per building.

#### Geo Module & Extract Contract
- Module location: `toolkit/lib/geo/` — the only place lng/lat math lives, consumed by bake now and viewer/generator later. ESM-only `@mapbox/vector-tile` + `pbf` are reached via dynamic `import()` inside the async bake verb only (CJS toolkit otherwise unchanged).
- Normalized extract: single deterministic `features.geojson` (sort by layer + `osm_id`, fixed coordinate rounding). Buildings carry resolved `render_height`/`render_min_height`/`height_source`; roads carry class/subclass/oneway/brunnel; water as its own features.
- Census format: both — human-readable `COVERAGE.md` in the extract dir and machine counts embedded in `manifest.json` for later gates/parity.
- Width table: start from ARCHITECTURE's class caps with per-carriageway-way semantics (never PPJ reserve widths); STACK's 18/16/14/11/9/7/4 m table is the sanity cross-check; the offline landuse-solidity (`boe`) simulation fixes final values and its output is recorded in the phase dir.

### OpenCode's Discretion
- Exact Putra Mosque anchor coordinates (verified against live tiles in the spike, final value recorded in manifest).
- Spike-internal mechanics: scan implementation details, repair heuristics below the policy above, census field ordering — standard approaches against the locked thresholds.

### Deferred Ideas (OUT OF SCOPE)
- Viewer, generator verb, routing splice, buildings, gate rows — Phases 15–18 by roadmap design, not Phase 14 scope creep.
- Junction clustering, `building:part` in-game exploitation, class-aware height defaults (POLISH-01..03 in REQUIREMENTS.md Future) — only if Phase 14 census evidence calls for them later.
- PMTiles packaging and MCP exposure of bake/generate (TOOL-02/03) — future creation-tool milestone.

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| BAKE-01 | Bake pinned 2400×2000 m Putra Mosque window: raw bytes + manifest (centre, bbox, source/TileJSON version, timestamp, per-tile SHA-256, counts); re-bake = new dated pin, never silent overwrite | §Bake Verb Implementation Path (TileJSON fetch, 12-tile set, raw/ layout, dated-pin + `active.json` design, manifest schema) |
| BAKE-02 | Dissolve by `osm_id`, clip after stitch; boundary-artifact scan vs pre-recorded tolerance (straight-cut/sliver/duplicate/truncated); >tolerance → Geofabrik PBF/osmium fallback, identical schema, path in manifest | §Stitch Safeguards (measurable detectors, no-union-lib stitch algorithm, osmium fallback leg with identical output) |
| BAKE-03 | Coverage census: road-class counts, building count, height histogram, validity counts, bbox-edge clips, roundabout/oneway/tunnel counts, water area | §Census + Manifest Schema (exact `manifest.json` + `COVERAGE.md` fields) |
| BAKE-04 | ODbL sidecar in extract; data personal-use undistributed (viewer display is Phase 15) | §Census + Manifest Schema (sidecar wording/location + `manifest.attribution`) |
| BAKE-05 | Viewer/generator consume only pinned files offline; no live fetch at runtime | §Bake Verb (network confined to bake verb; `--redecode` offline leg; grep-assert in validation) |
| GEO-01 | One geo module, `x=+east`, `z=−north`, 1 unit = 1 m; origin/factors in manifest; round-trip <1 m | §Geo Module Contract (locked formulas/factors at 2.93°N, `toolkit/lib/geo/project.js`) |
| GEO-02 | Asymmetric anchor fixtures fail loudly on mirrored transform | §Geo Module Contract + §Validation Architecture (quadrant fixtures + `--self-check` negative fixtures) |
| GEO-03 | One height resolver at bake (`height` → `levels×3.66` → locked default), junk quarantined/counted, clamp recorded, `height_source` per building | §Geo Module Contract (resolver placement, tile-`render_height` reuse decision + its census caveat, clamp-lock procedure) |
| GEO-04 | Per-carriageway highway-class width table, locked by offline landuse-solidity sim, never PPJ reserves | §Width Solidity Simulation (`boe` recipe, sim design, lock rule, starting table) |
| GEO-05 | Invalid footprints repaired/dropped with counts; fail closed above dropped-% threshold | §Geo Module Contract (validity/repair) + §Validation Architecture (fail-closed executable checks) |

</phase_requirements>
</user_constraints>

## Summary

Phase 14 is a measurement phase disguised as a build phase: the bake spike *is* the research for every downstream number (building counts, height coverage, MVT artifact rate, final widths). This research was grounded by re-executing the decode path live on 2026-12-06: TileJSON `https://tiles.openfreemap.org/planet` returns `tiles: ["https://tiles.openfreemap.org/planet/20261122_124456_pt/{z}/{x}/{y}.pbf"]`, `maxzoom: 14`; the versioned Putrajaya tile `14/12819/8058.pbf` is 108,391 bytes; the unversioned path still returns HTTP 200 with **0 bytes** [VERIFIED: live probe this session]. The decode API was executed end-to-end in Node 26: `const { PbfReader } = await import('pbf')` (named export — `pbf` exports exactly `{PbfReader, PbfWriter}`), `const { VectorTile } = await import('@mapbox/vector-tile')`, `new VectorTile(new PbfReader(buf))`, then `tile.layers.building.feature(i).toGeoJSON(x, y, z)` [VERIFIED: live decode probe this session]. Critical schema finding: the tile `building` layer carries **only** `render_height`/`render_min_height`/`hide_3d` — raw `height`/`building:levels` tags are *not* in the tiles — so SUMMARY's "reuse tile `render_height`" decision is the only viable tile-path resolver input, and the measured/levels/default histogram on the tile path can only be bounded (render_height == 5 m is ambiguous), a caveat the planner must handle explicitly (§Geo Module Contract, Open Questions).

The window math is now exact: at centre (2.934, 101.681) the 2400×2000 m bbox is lon 101.670194–101.691806, lat 2.925007–2.942993, intersecting tiles x∈{12819,12820}×y∈{8058}; with the locked 1-tile overshoot the fetch set is **x 12818..12821 × y 8057..8059 = 12 tiles** (~100 KB each, ~1.2 MB total) [VERIFIED: computed this session]. The geo module locks to `R = 6371008.8` (ARCHITECTURE §1): `mPerDegLat = 111195.0802`, `mPerDegLon = 111049.3212` at lat₀=2.934 [VERIFIED: computed]. Stitching without a geometry-union library is feasible *measurably*: dedupe by canonical ring hash + containment, splice seam fragments sharing boundary vertices, count residuals with four concrete detectors (straight-cut/sliver/duplicate/truncated), and let the locked >1% trigger switch to the pre-designed osmium leg — which, honestly noted, requires installing `osmium` (absent on this machine today [VERIFIED: `where osmium` not found]).

**Primary recommendation:** Implement `toolkit/lib/bake-extract.js` (async verb, dynamic `import()` for the two new devDeps only) + `toolkit/lib/geo/{project,heights,widths,validity,clip}.js` (pure CJS), write dated pins under `mods/putrajaya_test/extract/<pin>/` with an `active.json` pointer, gate on the recorded 1%/2% thresholds, and prove everything with two new house-style checks (`tools/check-geo-module.js`, `tools/check-bake-extract.js`) — no `earcut`, no `maplibre-gl`, no turf in this phase.

## Project Constraints (from AGENTS.md)

- **Tech stack**: Node.js tooling; MCP server in Node; Blender only for asset authoring (not Phase 14 — no GLB emission); game build stays as captured (no rebuild).
- **Compatibility**: All map/data mods must load in the captured build unchanged — formats must match what bundle loaders expect (validated via verification scripts + boot test). Phase 14 emits no game files, but `features.geojson` field names are a frozen downstream contract.
- **Legal/ownership**: Game assets third-party; mods personal use; **no public redistribution** (grounds BAKE-04 sidecar + offline-only discipline).
- **Fragility**: Hashed filenames/version pins — docs must record source versions alongside meaning (grounds TileJSON version + path-segment pin + per-tile SHA-256 in manifest).
- **Performance**: New map must keep draw-call/budget conventions (Phase 16+ concern; Phase 14 only records counts that feed those budgets).

Toolkit conventions binding Phase 14 (from `.planning/codebase/CONVENTIONS.md` + `toolkit/` code): CJS with `node:` imports, purpose-header comment on line 1, one JSON object `{ok, verb, stage?, error?}` on stdout (everything else → stderr via `toolkit/lib/output.js` `log()`), exit 0/1/2, stage-named failures, **nothing written unless all stages pass** with tmp+rename atomic write (`forma-build` precedent, `toolkit/lib/forma-build.js:6-8`), `--out` contained inside repo, CLI flags-with-value registered centrally in `toolkit/index.js` `FLAGS_WITH_VALUE` (WR-01/T-12-01: unregistered value flags leak into positionals). Checks are standalone `tools/check-*.js` (exit 0 pass / 1 fail / 2 harness, JSON verdict line, `--self-check` negative fixtures) — there is no jest/vitest in this repo.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| TileJSON/tile fetch + pinning | Build-time Node (bake verb only) | — | Only network leg in the milestone; confined to `bake-extract` so every downstream consumer is offline by construction (BAKE-05) |
| MVT decode (`@mapbox/vector-tile`+`pbf`) | Build-time Node (dynamic `import()` in bake verb) | — | ESM-only deps in a CJS toolkit; CONTEXT locks this reach-in point; geo module stays pure CJS |
| Dissolve/stitch/clip/validity/heights | Shared library (`toolkit/lib/geo/`) | Bake verb (orchestration) | Single implementation consumed by bake now, viewer/generator (Phases 15–16) later — drift structurally impossible |
| Pinned extract (`raw/`, `features.geojson`, manifest, census) | Storage (`mods/putrajaya_test/extract/<pin>/`) | — | Offline source of truth; SHA-256 root of reproducibility (GATE-04 re-bake parity in Phase 18) |
| Width solidity simulation | Build-time Node script (`tools/simulate-width-solidity.js`) | `toolkit/lib/geo/widths.js` (locked constants) | Sim output recorded in phase dir; widths.js is the single locked table consumers import |
| Census publication (`COVERAGE.md` + `manifest.counts`) | Bake verb (generates both from one object) | Storage | One counts object serialized twice — human and machine views cannot drift |

## Standard Stack

All versions below re-verified against the npm registry **2026-12-06** [VERIFIED: `npm view` this session]. New deps are `devDependencies` only (bake-time; nothing ships in the game build).

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| OpenFreeMap planet vector tiles (OpenMapTiles schema), z14 | TileJSON path segment pinned at bake (probed `20261122_124456_pt`, 2026-12-06); TileJSON `version` field `3.16.0`; `maxzoom: 14` [VERIFIED: live fetch this session] | Bake-time source: `building` + `transportation` + `water` layers | No key/account; global arbitrary-bbox coverage (future import tool); versioned template gives byte-reproducibility; ~12 tiles ≈1.2 MB for this window, far inside published offline allowance (≤3,000 tiles/50 MB, ≤4 parallel, unique UA) [CITED: .planning/research/STACK.md §Core] |
| `@mapbox/vector-tile` | `^3.0.0` (3.0.0, BSD-3, ESM) [VERIFIED: npm registry + executed decode] | MVT decode: `new VectorTile(new PbfReader(buf))`, `layer.feature(i).toGeoJSON(x,y,z)` | Canonical MVT reader; same lineage MapLibre v6 depends on; probe tile decodes building/transportation/water as expected [VERIFIED: live probe this session] |
| `pbf` | `^5.2.1` (5.2.1, BSD-3, ESM) [VERIFIED: npm registry + executed] | Protobuf reader feeding VectorTile | Required companion of vector-tile v3. **v5 exports named `PbfReader`** (`Object.keys` = `['PbfReader','PbfWriter']` [VERIFIED: executed]) — old default-export snippets break. Declare directly, not transitively. |

### Supporting (hand-rolled, zero new deps — house precedent)
| Piece | Implementation | When to Use |
|-------|---------------|-------------|
| GeoJSON/property plumbing, grouping, sorting, rounding | `toolkit/lib/geo/*` + bake verb (Node builtins only) | Always in Phase 14 |
| Polygon clip (Sutherland–Hodgman) + line clip (Liang–Barsky) | ~30 lines in `toolkit/lib/geo/clip.js` | Clip-after-stitch to exact bbox only |
| SHA-256 per tile + determinism hashes | `node:crypto` | Manifest + re-decode parity |
| PNG decode for sim/checks | Reuse `decodePng` in `toolkit/lib/pixels.js` (zero-dep, 8-bit RGB/RGBA) | Only if sim/checks need PNG IO (sim itself works on raw arrays) |

### Explicitly NOT in Phase 14
| Library | Why not now |
|---------|-------------|
| `earcut@^3.2.4` | Triangulation only needed on merged-prism spike path (Phase 17 decision); CONTEXT: "`earcut` only if a later phase needs triangulation". Adding it now violates locked scope. |
| `maplibre-gl@^6.21.0` | Phase 15 viewer procurement. |
| `@turf/*`, `polygon-clipping` | CONTEXT/SUMMARY lock hand-rolled clip + scan-gated stitch; union libs explicitly not adopted. Revisit only via fallback-trigger evidence. |
| `osm-pbf-parser` | Unmaintained since 2022 [CITED: STACK.md Alternatives]; PBF leg uses osmium CLI instead. |

**Installation:**
```bash
npm install -D @mapbox/vector-tile@^3.0.0 pbf@^5.2.1
```
Lands in `package.json` `devDependencies` beside `@gltf-transform/core@^4.5.1` (existing [VERIFIED: package.json read this session]). Suggested scripts (planner locks names): `"bake:putrajaya": "node toolkit/index.js bake-extract --center 2.934,101.681 --bbox 2400x2000 --out mods/putrajaya_test/extract"`, `"check:geo": "node tools/check-geo-module.js"`, `"check:bake": "node tools/check-bake-extract.js"`.

**Version verification:** `@mapbox/vector-tile` 3.0.0, `pbf` 5.2.1, `earcut` 3.2.4, `maplibre-gl` 6.21.0 confirmed via `npm view … version` 2026-12-06 [VERIFIED]. Node v26.13.1 / npm 11.20.0 on this machine [VERIFIED: `node --version`].

## Architecture Patterns

### System Architecture Diagram

```
                        ┌─ FALLBACK LEG (only if scan >1%) ─────────────────────────────┐
                        │  Geofabrik malaysia-singapore-brunei-latest.osm.pbf (254 MB)   │
                        │    └─► osmium extract --bbox ─► osmium export GeoJSON          │
                        └──────────────────────────┬─────────────────────────────────────┘
                                                   │  identical normalized schema (see below)
 TileJSON https://tiles.openfreemap.org/planet     ▼
   └─► tiles[] template (VERSIONED — unversioned = 200/0 bytes)      ┌──────────────────────────────┐
   └─► fetch z14 tiles covering bbox+1-tile overshoot (≤4 parallel, │  toolkit/lib/bake-extract.js │
        unique UA) ──► raw/14/{x}/{y}.pbf + SHA-256 per tile ──────►│  stages: fetch→decode→       │
        + tiles.json verbatim (provenance)                          │  dissolve→clip→validity→     │
                                                   ┌───────────────►│  heights→sort/round→write    │
   VectorTile decode (dynamic import, bake only) ──┘                │  (nothing written unless     │
        whole plan: group by (layer, osm_id)                        │   all stages pass; tmp+rename)│
        dedupe rings ─► seam-splice ─► clip to exact bbox           └──────────────┬───────────────┘
        validity repair/drop ─► resolve heights                                     │
                                                                                    ▼
                              mods/putrajaya_test/extract/<pin>/
                                ├─ manifest.json   (incl. counts{census}, thresholds, pathTaken)
                                ├─ active.json  ──► pointer at repo extract level (see below)
                                ├─ features.geojson (sorted layer+osm_id, 7dp, heights resolved)
                                ├─ COVERAGE.md      (rendered FROM manifest.counts — one object)
                                ├─ ATTRIBUTION.md   (ODbL sidecar)
                                ├─ tiles.json       (TileJSON verbatim)
                                └─ raw/14/{x}/{y}.pbf

   toolkit/lib/geo/ (pure CJS, only lng/lat math):
     project.js (tile math + lng/lat↔game) · heights.js · widths.js · validity.js · clip.js
        ▲ consumed by bake now; Phase 15 viewer-data + Phase 16 generator later (same module)
   tools/simulate-width-solidity.js ──► widths locked ──► .planning/phases/14-…/width-sim/{widths.json,README}
```

Trace the primary case: fetch TileJSON → validate template → compute 12-tile set → fetch+hash raw bytes → decode each tile with its own `(x,y,z)` → group fragments by `(layer, osm_id)` → dedupe/splice → clip → validity → heights → deterministic write under a *new* dated pin dir → flip `active.json` last (atomic pointer swap; a failed bake leaves the previous pin active and untouched).

### Recommended Project Structure
```
toolkit/lib/geo/
├── project.js     # lng/lat↔game XZ (tangent plane), metres-per-degree, slippy-tile range math
├── heights.js     # resolveHeight(props) → {render_height, render_min_height, height_source, quarantined}
├── widths.js      # WIDTH_TABLE (class→{width,type}), widthForClass(), starting ARCH caps → locked by sim
├── validity.js    # ring shoelace/winding, self-intersection, repair/drop classifier (+ counts)
└── clip.js        # Sutherland–Hodgman polygon clip, Liang–Barsky line clip (bbox rect, lon/lat plane)
toolkit/lib/bake-extract.js   # async verb: fetch (tile leg) | osmium leg | --redecode offline leg
tools/check-geo-module.js     # unit/anchor/round-trip + --self-check negative fixtures (Wave 0)
tools/check-bake-extract.js   # manifest/hash/census/fail-closed/offline assertions (Wave 0)
tools/simulate-width-solidity.js  # boe solidity sim → phase-dir output (GEO-04 lock evidence)
mods/putrajaya_test/extract/
├── active.json               # {"pin": "<dated-dir>", "manifestSha256": "…"}
└── <pin>/                    # e.g. 2026-12-06_20261122_pt_mvt (dated + tile version + pathTaken)
    ├── manifest.json · features.geojson · COVERAGE.md · ATTRIBUTION.md · tiles.json
    └── raw/14/{x}/{y}.pbf
.planning/phases/14-…/        # spike evidence: artifact-scan.json, width-sim/, height-census notes
```

Dated-pin layout locks CONTEXT's "new dated pin directory; manifest records the active pin; consumers read only the pinned dir" — `active.json` at `extract/` level is the single pointer consumers resolve; the pin dir name carries date + TileJSON segment + `mvt|pbf` so directory listing alone proves provenance. Planner may simplify naming but must keep: dated dir per bake + pointer file + never overwrite an existing pin (fail if target pin dir exists).

### Pattern 1: ESM decode inside async CJS verb (bake verb only)
**What:** `const { VectorTile } = await import('@mapbox/vector-tile'); const { PbfReader } = await import('pbf');` inside `async function bakeExtract(flags, pos)`, mirroring `forma-build`'s async shape. Geo module and all checks stay CJS and never import these packages.
**When to use:** only in `toolkit/lib/bake-extract.js` decode/`--redecode` stages.
**Example (executed verbatim this session against the live Putrajaya tile):**
```js
// Source: live probe 2026-12-06 — tile 14/12819/8058.pbf, 108,391 bytes
const { PbfReader } = await import('pbf');            // named export (v5); no default export
const { VectorTile } = await import('@mapbox/vector-tile');
const tile = new VectorTile(new PbfReader(buf));      // buf = stored (decompressed) tile bytes
for (let i = 0; i < tile.layers.building.length; i++) {
  const f = tile.layers.building.feature(i);          // f.id = osm_id; f.properties = {render_height, render_min_height, hide_3d}
  const gj = f.toGeoJSON(x, y, 14);                   // → GeoJSON Feature, lon/lat geometry
}
```
Probe results [VERIFIED: executed]: tile layers include `building` (20 features on this tile, extent 4096, `render_height` 5–116), `transportation` (984), `water` (9). Building property keys across all features: exactly `render_height`, `render_min_height`, `hide_3d`. Transportation keys: `subclass, class, layer, brunnel, oneway, bicycle, surface, foot, service, access, official, ramp`. Water keys: `intermittent, class, id`.

Fetch subtlety [VERIFIED: executed]: Node global `fetch` transparently decompresses — the 108,391-byte body does **not** start with gzip magic (1f 8b) and `gunzipSync` throws `incorrect header check`. Therefore: store exactly the post-fetch bytes as `raw/` truth; SHA-256 over stored bytes; decode stored bytes directly. If a future fetch path delivers gzipped bytes (magic 1f 8b), gunzip-on-magic-match inside try/catch — never unconditional gunzip (STACK's "guard with gunzip try/catch" must be magic-gated). Re-decode parity (Phase 18 GATE-04) is defined over stored bytes, so this choice is self-consistent either way.

### Pattern 2: Stage-gated atomic verb (forma-build shape)
**What:** Each stage returns `{ok:false, verb:'bake-extract', stage:'fetch|decode|dissolve|clip|validity|heights|write', error, counts?}` on failure; success stages accumulate into memory; writes go to `<pin>.tmp/` then rename to `<pin>/`, then `active.json` swapped last. A failed bake (incl. >2% drop fail-closed) writes **nothing** — the stack's uniform precedent (`toolkit/lib/forma-build.js:6-8,66-68`).
**Verb registration** in `toolkit/index.js` (planner locks flag spellings):
```js
const { bakeExtract, USAGE: BAKE_USAGE } = require('./lib/bake-extract.js');
verbs['bake-extract'] = (args) => bakeExtract(args.flags, args.pos);
verbs['bake-extract'].usage = BAKE_USAGE;
// + add to FLAGS_WITH_VALUE: '--center', '--bbox', '--redecode' (value flags; '--from-raw' if used)
// usage: bake-extract --center <lat,lon> --bbox <WxH metres> --out <dir> [--force-pbf]
//        bake-extract --redecode <pin-dir>   (offline: raw/ → features bytes hash check)
```
Flags: `--center 2.934,101.681` (lat,lon order per GEN-01 precedent), `--bbox 2400x2000` (metres W×H), `--out mods/putrajaya_test/extract`, boolean `--force-pbf` (runs fallback leg deliberately — also the testable path), `--redecode <pin-dir>` (offline determinism leg). `--out` repo-containment check copied from forma-build (`path.relative` escape guard). Network confined to fetch/osmium stages of this verb only.

### Pattern 3: Dissolve-by-id without a union library (dedupe → splice → count residuals)
**What:** Group decoded features by `(layer, osm_id)` (`f.id`). Buildings:
1. **Exact ring dedupe** — canonical hash per ring: round coords to 7dp, rotate ring to start at lexicographically smallest vertex, try both windings, hash JSON. Identical hashes (buffer copies) collapse to one ring. Count `duplicatesRemoved`.
2. **Containment dedupe** — drop ring R if every vertex of R is inside-or-on another ring of same id (point-in-polygon; rings are small post-simplification). Keeps the largest fragment per id. Counted separately.
3. **Seam splice** — fragments of one id abutting at a tile boundary share ≥2 coincident vertices (within 1.5 m ≈ 2.5 quantization units, §Stitch) lying on a common tile-edge line (lon/lat of tile extent edge). Merge by excising the two collinear cut edges and splicing rings at the shared vertices (standard ring splice; implement carefully with tests — this is the one genuinely fiddly algorithm in the phase). Success counted as `stitched`.
4. Residue stays `MultiPolygon` under one feature — **not** silently accepted: it feeds the artifact scan (straight-cut detector will flag boundary-following edges ≥10 m).
Roads: concatenate parts per id into one `MultiLineString`; stitch end-to-end when endpoints coincide within 1.5 m (chain parts); record `stitched` / `gapResidual` counts. Features whose id appears in multiple tiles with overlapping geometry but no stitch = artifact evidence.

### Anti-Patterns to Avoid
- **Hardcoding the tile URL template or zoom:** the template *must* come from fetched TileJSON `tiles[0]` (unversioned path = silent 0-byte tiles [VERIFIED]). Fail stage `fetch` if `tiles` missing/empty or `{z}/{x}/{y}` tokens absent.
- **Clipping per tile, then stitching:** reproduces the exact horror case (straight cuts baked in) — clip only after dissolve, to the exact bbox rect.
- **Per-tile `toGeoJSON` with wrong coords:** pass each tile's own `(x,y,z)`; using centre-tile coords for all tiles shifts geometry by whole tiles.
- **Recomputing heights per consumer / copying defaults:** one resolver in `geo/heights.js`; viewer (P15) and generator (P16) import the baked `render_height` — never re-derive.
- **Using bbox-edge clipping inside the solidity sim or validity counts as "drops":** clipped-at-edge is its own census bucket (BAKE-03), not a validity drop.
- **Adding `earcut`/`maplibre-gl`/turf "while we're here":** locked out of Phase 14 (see Standard Stack).

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Protobuf/MVT decoding | Custom varint wire parser | `pbf` + `@mapbox/vector-tile` (dynamic import) | Wire-format edge cases (packed repeated fields, zigzag) are library-grade solved; probe-executed above |
| PNG encode/decode for checks | New PNG codec | Existing `toolkit/lib/pixels.js` (`decodePng`/`encodePng` zero-dep) | House codec already handles all 5 filters; sim avoids PNG entirely (raw arrays) |
| SHA-256 | Custom hash | `node:crypto` | Builtin, FIPS-grade |
| Polygon union (ST_Union) | Full boolean-geometry engine | Dedupe+splice algorithm (Pattern 3) **gated by artifact scan**, PBF/osmium fallback on trigger | A correct general union is a large, risky library (`polygon-clipping` unmaintained since 2023 [CITED: STACK.md]); the phase buys safety with measurement + pre-designed fallback instead — SUMMARY Reconciliation 1 |
| Web-Mercator / proj4 projection | Projection library | 5-line equirectangular sphere formulas (§Geo) | <0.11% scale error over 2.4 km; round-trip exact; library solves a problem this window doesn't have |
| HTTP client | `axios`/`node-fetch` dep | Node 26 global `fetch` with concurrency cap 4 (hand-rolled semaphore) | Builtin; allowance limit (≤4 parallel [CITED: STACK.md]) is trivially enforced |

**Key insight:** The only genuinely hard sub-problem (true polygon union across tile seams) is deliberately *not* solved generally — it is bounded by dedupe+splice for the common cases, measured by the artifact scan for the rest, and escaped via the identical-schema PBF leg if measurement condemns MVT. That is the locked SUMMARY reconciliation, not a shortcut.

## Common Pitfalls

### Pitfall 1: The 0-byte unversioned-tile trap (silent empty extract)
**What goes wrong:** Bake hardcodes `https://tiles.openfreemap.org/planet/14/{x}/{y}.pbf`, gets HTTP 200 + 0 bytes for every tile, decodes zero features, and either fails mysteriously or — worse — writes an empty-pin "success".
**Why it happens:** OpenFreeMap tile URLs are versioned via TileJSON; only the `tiles[]` template works (re-verified live today: versioned 108,391 bytes vs unversioned 0 bytes [VERIFIED]).
**How to avoid:** Always fetch TileJSON first, substitute `{z}/{x}/{y}` in its template; assert per-tile: status 200, `bytes > 0` (fail if `< 1024` — shortest real tile with content is tens of KB; treat <1 KB as short-tile failure), record `tilejsonVersion` (`3.16.0` field) *and* URL path segment (`20261122_124456_pt`) separately in manifest (they are different fields — STACK conflates them as "version"; planner must record both).
**Warning signs:** Any fetched tile <1 KB; `tiles.json` missing from pin; manifest `tileUrlTemplate` not containing a date segment.

### Pitfall 2: Double-gunzip (or missed gunzip) corrupts decode
**What goes wrong:** Following STACK's "guard with gunzip try/catch" literally — `fetch` already decompresses, so unconditional `gunzipSync` throws; or a raw-https path stores gzipped bytes that `PbfReader` misreads.
**Why it happens:** `content-encoding: gzip` is auto-handled by undici fetch (verified: body magic ≠ gzip, gunzip throws [VERIFIED: executed]).
**How to avoid:** Magic-gate: if `buf[0]===0x1f && buf[1]===0x8b` then gunzip, else keep bytes. Store post-normalisation bytes; SHA over stored bytes. Decode failure stage names the tile (`decode: tile 14/12819/8058`).
**Warning signs:** `incorrect header check` in logs; decode throws on first tile.

### Pitfall 3: `render_height == 5` ambiguity corrupts the height census
**What goes wrong:** Tile buildings carry only `render_height = ceil(coalesce(height, levels×3.66, 5))` [CITED: OMT SQL via STACK.md/FEATURES.md]. A building at exactly 5 m may be a genuine 5 m height, 1 level (3.66→ceil 4? no — 1×3.66 ceil = 4), or the 5 m default. Counting all 5 m as "default" overstates fallback; counting them as "measured" understates it. Probe tile: 2/20 buildings at 5 m, rest spread 8–116 m [VERIFIED: executed histogram] — small sample, expect similar skew in-window.
**Why it happens:** Tiles deliberately hide raw tags; SUMMARY locks "reuse tile render_height" for the *value*, but BAKE-03 still demands a measured/levels/default histogram.
**How to avoid:** Resolver classifies tile-sourced values as: `render_height` finite & >5 → `height_source:'tile'` with `suspectDefault:false`; `==5` → `suspectDefault:true`; invalid/missing → locked default. Census reports three honest numbers for tile path: `% >5 m (certainly tagged)`, `% ==5 m (upper bound on fallback)`, `% >5 excluding suspects` + the PBF-leg true 3-way split if fallback triggers. Optionally (planner decision, §Open Questions) join one best-effort Overpass raw-tag pull by osm_id *for census classification only* (never as geometry source) to split suspects — manifest records it as classification aid, retry-tolerant (research-time Overpass was 406/429 [CITED: SUMMARY Gaps]).
**Warning signs:** COVERAGE.md claims an exact `default %` from tile data with no suspect bucket; Phase 17 skyline promises built on it.

### Pitfall 4: Seam fragments that pass stitch but fail validity (and vice versa)
**What goes wrong:** Splice tolerance 1.5 m on 0.596 m/unit quantization [VERIFIED: 2440/4096] joins wrong vertices at dense junctions, creating self-intersections that validity then drops — the drop counter blames validity for a stitch bug. Conversely, tight tolerance leaves split buildings the scan must catch.
**Why it happens:** Two quantization steps (4096 grid + simplify) mean coincident seam vertices differ by up to ~2 units.
**How to avoid:** Order stages so counts stay attributable: dedupe → splice (log `stitched`, `residualSplits`) → clip → validity. Artifact scan runs on *dissolved* features (post-splice, pre-clip) so seam evidence isn't clipped away. Validity fixtures include a crafted two-tile split building (unit test). If `residualSplits` is high but artifact % ≤1%, that is recorded honestly — MultiPolygon residue is legal GeoJSON and Phase 17 handles multipolygons with counts.
**Warning signs:** `validity.dropped` concentrated in features whose bbox touches a tile boundary; splice count 0 across 12 tiles (tolerance bug).

### Pitfall 5: Clamp/default copied per-file instead of locked from census
**What goes wrong:** Three research files carry three defaults (OMT 5 m baked-in, STACK 9 m final fallback clamp [3,300], ARCH 12 m clamp [4,120]) [CITED: SUMMARY Reconciliations]. If bake, viewer, and generator each copy a different one, preview ≠ game (Pitfall 3 of milestone research).
**Why it happens:** Tile `render_height` already resolves most buildings; the *final* fallback only fires on missing/invalid — easy to wire ad-hoc per consumer.
**How to avoid:** `heights.js` exports `DEFAULT_HEIGHT_M` + `CLAMP` as the *only* literals; bake writes them into `manifest.heightResolver` with census evidence (median m/level where computable, histogram, suspect share); P15/P16 import from geo module / read manifest. Lock procedure (planner executes in spike): compute median `render_height`/levels-proxy only if raw levels join succeeds; otherwise record 3.66 (OMT, already baked upstream) as explicit assumption + choose final default from histogram (recommendation: keep tile 5 m semantics — final fallback `5` for tile path consistency unless census shows `==5` suspects dominate AND footprint sizes justify higher; clamp `[3,300]` per STACK unless census max/percentiles argue tighter — decide from data, record rationale in manifest + COVERAGE.md).
**Warning signs:** `9`, `12`, or `5` literals outside `heights.js`; manifest without `heightResolver` block.

### Pitfall 6: Widths from reserve widths or class caps without solidity proof
**What goes wrong:** PPJ reserves (32/22/16 m) or ARCH caps (24…6) copied blindly: dual carriageways (two OSM ways) each get full width → ribbons swallow buildings/medians; narrow service paint vanishes in the 1024² heightfield → invisible holes in drivable ground (car falls −9 mid-road).
**Why it happens:** `boe` solidity is a raster property (R≥131‖G≥127.5 at 1024²), not a graph property; base canvas is solid everywhere *except* water carve, so failures concentrate at shoreline crossings and sub-cell paints [CITED: ARCHITECTURE.md §3, generate-minimap.js recipe].
**How to avoid:** Run the §Width Solidity Simulation before locking; per-carriageway-way semantics (each OSM way gets class width; links judged by parent class already folded upstream [VERIFIED: probe histogram has no *_link classes]); `type` strings only from schema vocab `{street, avenue, boulevard, runway}` (`tools/schemas/map-schema.js` exports `roadType` [VERIFIED: required it]).
**Warning signs:** Width literals in generator-to-be code before sim output exists; sim solid-% <99% accepted silently.

### Pitfall 7: Roundabout/oneway census from absent tile properties
**What goes wrong:** BAKE-03 requires roundabout/oneway/tunnel counts, but probed transportation props have **no `junction` key** [VERIFIED: all-keys union this session]. Counting `junction=roundabout` on tile path yields a confident, wrong 0. Putrajaya is roundabout-dense (~1 per 0.7 km² [CITED: FEATURES.md]) and the ~1.1 km loop may clip the bbox.
**Why it happens:** OMT transportation layer drops `junction` (roundabouts arrive as ordinary closed ways).
**How to avoid:** Tile-path proxy, labelled as proxy in census: closed drivable ring (first==last coord within tolerance, ≥8 points, class in drivable set, enclosed area > 500 m²) → `roundaboutProxy`. PBF path uses exact `junction=roundabout`. One-way: `oneway` prop present (probe: `oneway:1` on primary sample) → count `oneway==1`. Tunnel: `brunnel=='tunnel'` (absent = at-grade). Record detection method per path in manifest.
**Warning signs:** Census `roundabouts: 0` with no method note while COVERAGE map shows rings.

## Code Examples

### Bake verb implementation path (concrete, probe-verified)
```js
// toolkit/lib/bake-extract.js — purpose header line 1, node: imports, async verb
// TileJSON first. NEVER hardcode template (0-byte trap, Pitfall 1).
const TILEJSON_URL = 'https://tiles.openfreemap.org/planet';
const UA = 'cyber-ampunk-bake-extract/0.1 (personal-use bake; tiles.openfreemap.org)';
async function fetchTileJson() {
  const res = await fetch(TILEJSON_URL, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw stageError('fetch', `TileJSON HTTP ${res.status}`);
  const tj = await res.json();                       // {version:'3.16.0', tiles:['…/20261122_124456_pt/{z}/{x}/{y}.pbf'], maxzoom:14, vector_layers:[…]}
  const template = tj.tiles && tj.tiles[0];
  if (!template || !['{z}','{x}','{y}'].every(t => template.includes(t)))
    throw stageError('fetch', 'TileJSON tiles[] template missing tokens');
  return { tj, template };
}
// Tile range: slippy math in geo/project.js (lon2tileX/lat2tileY), bbox expanded by one tile each side.
// For centre 2.934,101.681 + 2400×2000: x 12818..12821 × y 8057..8059 = 12 tiles [VERIFIED computed].
// Fetch with ≤4 parallel (hand semaphore), status+bytes guards, gunzip only on 1f 8b magic (Pitfall 2).
// Decode: const { VectorTile } = await import('@mapbox/vector-tile'); const { PbfReader } = await import('pbf');
//   const tile = new VectorTile(new PbfReader(buf)); feature.toGeoJSON(x, y, 14)
```
Executor must still verify the exact centre against live tiles (CONTEXT discretion): confirm a building/road feature exists near (2.934, 101.681) in tile 12819/8058 (probe today: 20 buildings + 984 transportation features there [VERIFIED]) and record final centre (lat/lon, 6dp) in manifest. If the mosque point lands in a featureless lake tile, nudge per discretion and record evidence in spike notes — do not silently move the window.

Layers consumed [VERIFIED: probe + TileJSON `vector_layers`]: `building`, `transportation`, `water`. Everything else in the tile is ignored by the bake (but raw bytes kept — re-decode can extract more later without refetch).

OMT field semantics for the normalized schema:
- building: `render_height` (int m), `render_min_height` (int m, usually 0), `hide_3d` (1 = outline hidden behind parts — count in census; Phase 14 keeps feature, flags it, Phase 17 decides extrusion policy), `feature.id` = osm_id.
- transportation: `class` (motorway/trunk/primary/secondary/tertiary/minor/service/path/track/rail/transit/ferry/pier/bridge/*_construction…), `subclass` (often absent; e.g. pedestrian/cycleway/footway/platform/rail), `oneway` (0/1, absent = 0), `brunnel` (bridge/tunnel, absent = at-grade), `layer`, `service`, `ramp`, `surface`, `access`, `official`, `bicycle`, `foot`. Geometry: mostly LineString/MultiLineString, but pedestrian areas arrive as Polygon (probe feature 0) — normalize polygon roads to exterior-ring LineString and count `polygonRoadsNormalized`; non-drivable polygons (class path) drop via class filter anyway.
- water: `class` (lake/river/…), `intermittent`, `id` prop (also `feature.id`); Polygon/MultiPolygon.

Drivable filter (bake keeps *all* classes in `features.geojson` with `kind:'road'`? **Decision for planner:** CONTEXT says roads carry class/subclass/oneway/brunnel — bake preserves every transportation feature (normalized), and *generator* (Phase 16) applies drivable filter. Census counts both kept-total and drivable-subset per class so Phase 16 filter is auditable now. Drop-at-bake only non-line degenerates (see validity). This preserves BAKE-02 scan denominator honesty (buildings+roads = all normalized features). If planner prefers bake-side filtering, schema must still record dropped-class counts — recommend preserve-all.)

### PBF/osmium fallback leg (identical schema)
Osmium is **not installed** on this machine today [VERIFIED]. Fallback leg (only on scan trigger or `--force-pbf`):
```bash
# one-off, manually invoked by maintainer (documented in bake verb --help/COVERAGE tooling note);
# bake verb shells out ONLY if `osmium --version` succeeds, else fails stage 'fetch' with install hint.
curl -O https://download.geofabrik.de/asia/malaysia-singapore-brunei-latest.osm.pbf   # 254,374,271 bytes [CITED: STACK.md HEAD probe]
osmium extract -b <west,south,east,north> malaysia-singapore-brunei-latest.osm.pbf -o window.osm.pbf
osmium tags-filter window.osm.pbf w/highway w/building w/natural=water -o window-filtered.osm.pbf
osmium export window-filtered.osm.pbf -o window.geojson --output-format=geojson
```
Then bake verb's *shared tail* (dissolve→clip→validity→heights→write) consumes GeoJSON features mapped to the same normalized properties: roads from `highway` tag → `class` via the same OMT-ish mapping table (documented in `bake-extract.js`; links → parent class), `oneway`/`tunnel`/`bridge`/`layer` from tags; buildings resolved via raw `height`/`building:levels` (true 3-way histogram possible here); water from `natural=water`/`waterway`. Manifest `source:'geofabrik-osmium-pbf'`, `pathTaken:'pbf'`, raw artifact = `window-filtered.osm.pbf` bytes + SHA-256 (stored under `raw/` in place of tiles; `tiles:[]`). Install paths for maintainer: `winget install osmium-tool.osmium` / Chocolatey `osmium` / official Windows binary — planner records chosen path in phase notes; **fallback execution in Phase 14 tests must use a tiny fixture PBF/GeoJSON, never the 254 MB file** (see Validation).

### Geo module contract (signatures planner locks)
```js
// project.js — R = 6371008.8 (ARCHITECTURE §1); factors recorded in manifest.projection
const LAT0 = …, LON0 = …; // from bbox centre; module functions take explicit origin (no hidden globals):
toGame(lon, lat, origin) → [x, z]        // x=(lon−lon0)·mLon, z=−(lat−lat0)·mLat
fromGame(x, z, origin) → [lon, lat]      // exact algebraic inverse
metresPerDegree(lat0) → {lat: 111195.0802, lon: 111049.3212}  // at 2.934 [VERIFIED computed]
tileRangeForBbox(bboxLonLat, z, marginTiles=1) → [{x,y}…]     // slippy math; Putra window → 12 tiles
lon2tileX(lon,z), lat2tileY(lat,z), tileLon(x,z), tileLat(y,z)
// heights.js
resolveHeight(props) → {render_height, render_min_height, height_source, quarantined, suspectDefault}
//   tile props: validate render_height finite>0 (else locked default, quarantined++), ==5 → suspectDefault
//   raw props (PBF leg): parse height (strip ' m', ranges → quarantine), building:levels×3.66, else default; clamp [CLAMP_LO, CLAMP_HI] (lock from census, Pitfall 5)
// widths.js
WIDTH_START = {motorway:{width:24,type:'boulevard'}, trunk:{20,'boulevard'}, primary:{16,'avenue'},
               secondary:{13,'avenue'}, tertiary:{11,'street'}, minor/residential/unclassified:{8,'street'},
               service:{6,'street'}}   // ARCHITECTURE §2 caps; STACK 18/16/14/11/9/7/4 = cross-check floor
widthForClass(cls) → {width, type}     // per-carriageway-way; *_link judged by parent; unknown → street 8 (counted)
// validity.js
classifyRing(ring) → {signedArea (shoelace), windingOk, selfIntersects, degenerate}
// repairBuilding(feature) → {action:'ok|repaired|dropped', reasons:[…]}  // winding reverse, dedupe pts, close ring,
//   multipolygon flatten counted, holes kept; bowtie/self-cross → dropped
// clip.js
clipPolygonRing(ring, rect) → ring     // Sutherland–Hodgman vs lon/lat bbox rect
clipLineString(coords, rect) → parts[] // Liang–Barsky per segment, stitch inside runs
```
Rounding (locked): `features.geojson` coordinates **7 decimal places** lon/lat (≈1.1 cm — lossless vs 0.596 m quantization, byte-deterministic); feature sort `(layerRank, osm_id)` with `layerRank = {building:0, road:1, water:2}`; property key order fixed at construction (insertion order = JSON order). Game-metre output (Phases 16+) uses Ampang `r2()` 2dp — not Phase 14's file.

`features.geojson` property schema (frozen here, consumed P15–P18):
```jsonc
// building: geometry Polygon|MultiPolygon (lon/lat, exterior CCW in lon/lat plane — GeoJSON right-hand rule)
{"kind":"building","osm_id":39347990,"render_height":25,"render_min_height":0,"height_source":"tile","suspect_default":false,"hide_3d":false,"repair":"ok|winding|deduped|…counts via census, feature flag only when repaired"}
// road: geometry LineString|MultiLineString
{"kind":"road","osm_id":50335932,"class":"primary","subclass":null,"oneway":1,"brunnel":null,"layer":0,"name":null}
// water: geometry Polygon|MultiPolygon
{"kind":"water","osm_id":8181948,"class":"lake","intermittent":0}
```
`name` is nullable in Phase 14 (transportation_name join is a spike check: if name features share osm_id or trivially joinable geometry, fill; else null and Phase 15 VIEW-04 joins later — planner decides in spike, records outcome). `height_source` vocab: tile leg → `'tile'` (+`suspect_default`); PBF leg → `'height'|'levels'|'default'`. Census maps tile vocab to BAKE-03 buckets honestly (Pitfall 3) — never fabricates a split.

## Stitch Safeguards (measurable detectors)

Scan input: dissolved features (post dedupe/splice, pre-clip), denominator = total buildings+roads features. A feature is **artifact-affected** if any detector fires (count once in numerator; per-detector counts also recorded). Tolerance pre-recorded in manifest *before* bulk write: `artifactTolerancePct: 1` (CONTEXT-locked trigger, not planner-discretionary).

| Detector | Measurable rule (lon/lat plane, tile edges from slippy math) | Counts |
|----------|--------------------------------------------------------------|--------|
| straight-cut | Polygon ring contains an edge ≥10 m lying on a tile-boundary line (edge endpoints within 1.5 m of the edge lon or lat, edge collinear with it). Lines to test: `tileLon(x)` for x in fetch range, `tileLat(y)` similarly. Road equivalent: endpoint exactly on boundary line mid-window (not bbox edge) with segment direction ∥ boundary | per feature |
| sliver anomaly | Polygon: `area < 2 m² AND maxEdge > 10 m`, OR `perimeter²/(4π·area) > 25` (elongated hairline). Tuned to quantization (cell 0.36 m²): buffer slivers are long-thin | per feature |
| duplicate-id overlap | Same `(layer, osm_id)` present in ≥2 source tiles with overlapping bboxes after dedupe (residual buffer dup), OR same id twice within one tile | per duplicated id |
| truncated | Ring <4 points (incl. closure), zero |shoelace area| (<0.36 m²), unclosed ring post-splice; line <2 points post-grouping; line endpoint gap to same-id part >1.5 m (unstitched seam gap) | per feature |

Scan output artifact (`14-artifact-scan.json` in phase dir + embedded `manifest.scan` summary): `{denominator, affected, affectedPct, perDetector:{straightCut, sliver, duplicate, truncated}, stitched, residualSplits, duplicatesRemoved, pathDecision:'mvt'|'pbf', tolerancePct:1}`. Decision rule: `affectedPct > 1 → pathTaken='pbf'` (whole window switches; no per-feature mixing). Record scan *before* deciding bulk path (spike-first ordering: fetch+decode+dissolve+scan is stage `scan`; only then heights/write for the chosen path).

Validity/repair accounting (GEO-05, runs post-clip): rings normalized (closed, deduped consecutive points within 1e-7°, winding: exterior shoelace >0 in (lon,lat), holes <0 — reverse otherwise, counted `windingFixed`); holes assigned by containment (hole outside all shells → drop hole, counted `holesDropped`; hole crossing shell → feature dropped if self-intersecting else kept counted); MultiPolygon flatten = explode to component polygons *kept as one MultiPolygon feature* (homeland: flip-flop between Polygon/Multi only by component count), counted `multipolygons`; self-intersection test = O(n²) segment-crossing per ring (n small; cap work by bbox prefilter per segment pair; buildings post-simplify are ≪200 pts so fine in zero-dep Node). Bowtie/unrepairable → `dropped` with osm_id list in census (cap list at e.g. 100 ids + overflow count). Thresholds: `droppedPct > 2 → fail closed` (no pin written, stage `validity`, exit 1); `0.5 < pct ≤ 2 → warn` (pin written, `warnings[]` + COVERAGE banner). Denominator = building footprints pre-validity.

## Census + Manifest Schema

`manifest.json` (exact fields; planner may add, must not drop):
```jsonc
{
  "pin": "2026-12-06_20261122_pt_mvt",
  "source": "openfreemap-tilejson | geofabrik-osmium-pbf",
  "pathTaken": "mvt | pbf",
  "tilejsonUrl": "https://tiles.openfreemap.org/planet",
  "tilejsonVersion": "3.16.0",
  "tileVersionSegment": "20261122_124456_pt",
  "tileUrlTemplate": "https://tiles.openfreemap.org/planet/20261122_124456_pt/{z}/{x}/{y}.pbf",
  "fetchedAt": "2026-12-06T…Z",
  "center": {"lat": 2.934000, "lon": 101.681000},
  "bbox": {"west": 101.670194, "south": 2.925007, "east": 101.691806, "north": 2.942993},
  "bboxM": {"w": 2400, "h": 2000},
  "zoom": 14,
  "origin": {"lat0": 2.934, "lon0": 101.681},
  "projection": {"model": "equirectangular-sphere", "R": 6371008.8, "mPerDegLat": 111195.0802, "mPerDegLon": 111049.3212,
                 "quantizationMPerUnit": 0.5957},
  "tiles": [{"z":14,"x":12818,"y":8057,"url":"…","bytes":108391,"sha256":"…"}],  // [] on pbf leg
  "pbfArtifact": null,               // {file,bytes,sha256} on pbf leg
  "heightResolver": {"defaultM": 5, "clamp": [3,300], "levelsFactorM": 3.66, "lockedFrom": "census …", "quarantined": 0},
  "widthTable": {"motorway":{"width":24,"type":"boulevard"}, "…": "…"},
  "thresholds": {"artifactTolerancePct": 1, "droppedFailPct": 2, "droppedWarnPct": 0.5},
  "scan": { /* §Stitch summary object */ },
  "counts": { /* census object below — single source for COVERAGE.md */ },
  "attribution": "© OpenStreetMap contributors (ODbL) — https://www.openstreetmap.org/copyright",
  "featuresSha256": "…", "software": {"node": "v26.13.1", "verb": "bake-extract"}
}
```
`counts` (machine twin; COVERAGE.md renders exactly this):
```jsonc
{
  "buildings": 0, "roads": 0, "water": 0,
  "roadsByClass": {"motorway":0,"trunk":0,"primary":0,"secondary":0,"tertiary":0,"minor":0,"service":0,"residential":0,"unclassified":0,"path":0,"track":0,"rail":0,"transit":0,"ferry":0,"pier":0,"bridge":0,"construction":0,"other":0},
  "drivableRoads": 0,
  "roundabouts": {"count":0,"method":"closed-ring-proxy | junction-tag"},
  "oneway": 0, "tunnels": 0, "bridges": 0,
  "heights": {"measured":0,"levels":0,"default":0,"tileCertain":0,"tileSuspectDefault5m":0,"quarantined":0,"clamped":0,"histogramTop":[[5,0]]},
  "validity": {"ok":0,"repaired":0,"windingFixed":0,"dedupedPoints":0,"holesDropped":0,"multipolygonFeatures":0,"dropped":0,"droppedPct":0,"droppedIdsSample":[]},
  "dissolve": {"duplicatesRemoved":0,"stitched":0,"residualSplits":0,"polygonRoadsNormalized":0},
  "clippedAtBboxEdge": {"buildings":0,"roads":0},
  "waterAreaM2": 0,
  "hide3dBuildings": 0
}
```
`COVERAGE.md` sections (same order): provenance header (pin, source, TileJSON segment, fetchedAt, centre, bbox) → artifact-scan verdict + pathTaken → road-class table + drivable subset → topology (roundabout/oneway/tunnel/bridge + method) → buildings + height histogram (with suspect-default honesty line: if `(default+suspect)/buildings > 0.7`, banner: "Fallback-dominant skyline: ≈N% of buildings use the tile 5 m default or locked fallback — downstream skyline claims must declare this" per CONTEXT specifics) → validity/repair/drop + threshold outcome → clipped-at-edge → water area → ODbL footer. Generated *from* `counts` (function `renderCoverage(manifest)` in bake verb) so md/json cannot disagree.

ODbL sidecar: `ATTRIBUTION.md` in pin dir (plus `manifest.attribution`):
```
# Attribution — Putrajaya Extract <pin>
© OpenStreetMap contributors, available under the Open Database License (ODbL):
https://www.openstreetmap.org/copyright
Source: OpenFreeMap planet vector tiles (OpenMapTiles schema), TileJSON version … (segment …), baked 2026-12-06.
This extract is personal-use and undistributed, per project constraints.
```
Location locked: pin dir root beside manifest; BAKE-04 complete when sidecar exists (viewer corner copy is Phase 15).

## Width Solidity Simulation

**`boe` decoding (from ARCHITECTURE.md §3 + `tools/generate-minimap.js` recipe [VERIFIED read]):** Rapier heightfield is decoded from landuse.png channels at 1024² over `texture.bounds` (square span 2400 m for this window → cell ≈2.344 m): **solid iff `R≥131` OR `G≥127.5`, else height −9 (void)**. Ampang recipe (2048² canvas, then sharp 0.8 px blur): base `[1,255,0]` (solid everywhere), water carve `[1,0,0]` (G=0 → void), curb `[70,255,220]` at `width/2+5 m`, edge `[132,255,128]` at `width/2`, asphalt `[158,255,128]` at `width/2−1.2 m`, park `B=60`, apron `[1,255,20]`. Since base `G=255`, the *only* void source is water carve not overpainted by road layers — paint order (base→water→curb→edge→asphalt, bridges last/wins) is therefore load-bearing, and narrow paints near shorelines can still vanish under 2048→1024 downsample + blur.

**Sim design** (`tools/simulate-width-solidity.js`, zero-dep, raw `Uint8ClampedArray` + copied `strokeLine` disc-stamp logic from `generate-minimap.js:66-80` — note `strokeLine`/`encodePNG` are *not* exported by generate-minimap [VERIFIED: exports are `{render, projectPlacement, KIND_STYLE, landmarkDotStyle}`], so sim carries its own 15-line stamper and documents recipe constants as mirrored from generate-minimap lines above):
1. **Synthetic leg:** 2048² canvas over 2400 m square; straight shoreline water half-plane; test roads (a) crossing shore perpendicular, (b) parallel 10 m landward of shore; one candidate width at a time.
2. **Real-data leg:** extracted water polygons + drivable centrelines from pinned `features.geojson` (projected via geo module), painted in Phase-16 order at candidate width per class.
3. **Sampling:** downsample 2048→1024 by 2×2 box average per channel (approximates heightfield bilinear; simpler and conservative), optional separable [1,2,1]/4 blur pass approximating sharp 0.8 px (executor records whether blur leg ran — recommend ON for realism, it only widens the safety margin); sample every centreline at ≤2 m steps; solid iff `R≥131‖G≥127.5` per `boe`.
4. **Output (recorded in phase dir `width-sim/`):** `widths.json` = per class `{candidatesTried:[…], solidPctByWidth:{…} (real+synthetic), lockedWidth, lockedType, lockRule}` + `README.md` table. **Lock rule (planner confirms threshold in plan; recommended):** smallest width ≥ start−4 m with ≥99% centreline samples solid on *both* legs; never above ARCH cap; floor at STACK cross-check value minus 0 (if 99% unreachable at cap, lock cap and declare residual gap % in COVERAGE — Phase 16 paint order must then overpaint bridges/shores).
5. **Locking:** copy `lockedWidth/type` into `toolkit/lib/geo/widths.js` with header citing sim output path + date; `check-geo-module.js` asserts equality (widths.js ≡ widths.json) so the table cannot drift from evidence.

Starting table (ARCHITECTURE §2 caps; STACK 18/16/14/11/9/7/4 as sanity floor): motorway→boulevard 24, trunk→boulevard 20, primary→avenue 16, secondary→avenue 13, tertiary→street 11, minor/residential/unclassified→street 8, service→street 6. Per-carriageway-way: dual carriageways are separate OSM ways — each receives its class width (median gap preserved); never sum reserves. `service=parking_aisle` handling: probe tile has 342 service segments [VERIFIED: histogram] — executor histograms `properties.service` values in spike; bake flags `parkingAisle` features in census (Phase 16 drops them from drivable set; STACK drops at generate). Record discriminator value found — do not guess.

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `pbf` default export (`import Pbf from 'pbf'`) | Named `{ PbfReader }` (v5) | pbf v5 | Blog snippets break; verified named-only this session |
| CJS `@mapbox/vector-tile` v2 | ESM-only v3 (`type: module`) | vector-tile v3 | CJS toolkit must dynamic-`import()` (first precedent — flag in plan) |
| Unversioned OpenFreeMap tile path | Versioned template from TileJSON `tiles[]` | OpenFreeMap hosting change | Unversioned silently returns 0 bytes [VERIFIED today] |
| Ribbon geometry for roads | Graph + landuse paint (no road mesh exists in game) | ARCHITECTURE correction, v2.1 research | Phase 14 widths feed paint recipe sim, not GLB ribbons |

**Deprecated/outdated:** `osm-pbf-parser` (unmaintained 2022 — fallback uses osmium CLI); MapTiler contours example patterns (keyed TileJSON, DEM — explicitly out).

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Sphere `R=6371008.8` equirectangular factors (111195.0802 / 111049.3212) are the locked projection (vs STACK `R=6378137`, Δ0.11% ≈1.3 m at edge) | Geo Module Contract | Absolute positions off ~1 m vs geodesic — internal round-trip still exact; manifest records factors so consumers stay consistent. Planner must lock one R. |
| A2 | Tile-path `height_source` collapses to `'tile'` + `suspectDefault` at 5 m; true measured/levels split needs raw-tag join (Overpass census aid) or PBF leg | Geo Module Contract, Pitfall 3 | BAKE-03 histogram is bounded, not exact, on tile path — mitigated by honest suspect bucket; planner decides on Overpass aid |
| A3 | `service` property discriminates parking aisles (value `parking_aisle`) | Width Sim | Wrong drop/keep set in Phase 16 drivable filter — spike histograms values first |
| A4 | Roundabout proxy (closed drivable ring) approximates junction-tag truth acceptably for census | Census | Count off by small-ring misses — method labelled; PBF leg exact |
| A5 | Dedupe+splice covers the overwhelming majority of seams; >1% residual triggers PBF as designed | Stitch Safeguards | If splice underperforms, phase pivots to osmium leg (pre-designed, cost = install + 254 MB one-off) |
| A6 | 2×2 box downsample + separable blur approximates `boe` heightfield sampling well enough to lock widths | Width Sim | Locked widths marginally narrow/wide — 99% threshold + real-data leg absorbs error; Phase 16 drive gate re-proves |
| A7 | Dated-pin + `active.json` layout satisfies "new dated pin directory; manifest records the active pin" | Architecture Patterns | Planner may rename layout — must preserve dated-dir + pointer + no-overwrite properties downstream phases parse |
| A8 | Transportation Polygon features are pedestrian/path areas normalizable via exterior ring | Bake Verb | Rare class-filtered cases miscounted — `polygonRoadsNormalized` counter exposes it |

## Open Questions

1. **Height census classification on tile path**
   - What we know: tiles carry only `render_height`; `==5` is ambiguous (Pitfall 3); probe tile shows 18/20 buildings >5 m (certainly tagged upstream).
   - What's unclear: true measured/levels/default split for the window; whether Overpass raw-tag join (by osm_id, census-only) succeeds from this host (research-time 406/429).
   - Recommendation: planner tries the join as a *spike task* (one query, proper UA, timeout-boxed); success → exact histogram + median m/level lock; failure → ship suspect-bucket census (honest, BAKE-03-satisfying via labelled buckets) and record Overpass unavailability in manifest. Never block the pin on Overpass.

2. **Road `name` in Phase 14 extract**
   - What we know: `transportation` layer props have no `name` (verified keys list); names live in `transportation_name` layer.
   - What's unclear: whether name features share osm_id with road features or join only spatially.
   - Recommendation: spike checks id overlap on one tile; if trivial id join exists, bake fills `name`; else ship `name:null` and let Phase 15 (VIEW-04) decide joining. Do not build spatial join in Phase 14 on spec.

3. **Exact mosque anchor coordinates**
   - What we know: approximate (2.934, 101.681) sits in tile 12819/8058 which contains dense features (probe [VERIFIED]).
   - Recommendation: executor verifies a named feature (mosque building footprint / nearest road) near centre in spike, records final centre 6dp in manifest; window shifts ≤ a few hundred metres are within discretion, >500 m needs phase-dir note with reason.

4. **Width lock threshold (99%?) and blur leg on/off**
   - Recommendation: planner locks threshold + blur choice *in the plan* before sim runs (pre-registration prevents threshold-shopping after seeing results — same discipline as artifact tolerance).

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | All toolkit code | ✓ | v26.13.1 [VERIFIED: `node --version`] | — |
| npm | devDep install | ✓ | 11.20.0 [VERIFIED] | — |
| git | Commit (orchestrator) | ✓ | `C:\Program Files\Git\cmd\git.exe` [VERIFIED] | — |
| Network → `tiles.openfreemap.org` | Bake fetch leg | ✓ | TileJSON 200 + versioned tile 108,391 B [VERIFIED: live probe today] | PBF leg (below) |
| `fetch` (undici, Node builtin) | Tile fetch | ✓ | Node 26 global [VERIFIED: executed] | — |
| `osmium` CLI | **Fallback leg only** | ✗ [VERIFIED: `where osmium` not found] | — | Install (winget/choco/binary) — only blocks fallback path; bake fails stage `fetch` with install hint until present |
| Geofabrik PBF (254 MB) | Fallback leg only | Unprobed today; HEAD-probed 2026-12-05 in STACK.md [CITED] | 254,374,271 B | — (download only on trigger; tests use fixtures) |
| Overpass API | Optional census join (Q1) | Unreliable from this host (406/429 in research [CITED]) | — | Suspect-bucket census (no blocker) |
| `sharp` | `generate-minimap.js` only | Transitive/unlisted in package.json [VERIFIED: not in deps] | — | Phase 14 sim/checks avoid sharp entirely (raw arrays + `pixels.js`) |

**Missing dependencies with no fallback:** none for primary path. `osmium` blocks only the fallback leg (by design — install step belongs to whichever plan first exercises `--force-pbf` against a fixture).

## Validation Architecture

> `workflow.nyquist_validation: true` in `.planning/config.json` [VERIFIED read] — this section is **required** and derives VALIDATION.md. House test framework = standalone Node check scripts (no jest/vitest in repo [VERIFIED: package.json scripts are all `node tools/check-*.js`]); every check exits 0/1/2 with a JSON verdict line, spikes/fixtures included.

### Test Framework
| Property | Value |
|----------|-------|
| Framework | House `tools/check-*.js` (Node builtins only; `node:assert` style manual asserts — matching `tools/check-cli-contract.js` shape) |
| Config file | none — see Wave 0 |
| Quick run command | `node tools/check-geo-module.js && node tools/check-bake-extract.js` |
| Full suite command | `node tools/check-geo-module.js --self-check && node tools/check-bake-extract.js && npm run check:cli 2>/dev/null; node tools/check-cli-contract.js` (CLI contract must still pass with new verb registered) |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| GEO-01 | lng/lat→game→lng/lat round-trip <1 m (assert <0.01 m internal) over grid incl. bbox corners/centre | unit | `node tools/check-geo-module.js` | ❌ Wave 0 |
| GEO-02 | Quadrant anchors: NE→(+x,−z), SW→(−x,+z), centre→(0,0); mirrored-x and mirrored-z fixtures must be **detected** (check fails when fed flipped transform) | unit + negative | `node tools/check-geo-module.js --self-check` (expects FAIL verdicts on flipped fixtures, PASS overall) | ❌ Wave 0 |
| GEO-03 | Resolver: junk table (`height:"18 m"`, `"high"`, `levels:"yes"`, levels 1.5, height 9999) → quarantine+clamp counts; tile `render_height:5` → suspect flag; missing → locked default | unit | `node tools/check-geo-module.js` | ❌ Wave 0 |
| GEO-04 | `widths.js` constants ≡ `width-sim/widths.json` locked values; per-class types ∈ schema vocab | unit + artifact | `node tools/check-geo-module.js` + assert phase-dir sim output exists | ❌ Wave 0 |
| GEO-05 | Bowtie ring → dropped; wrong-winding ring → repaired; hole-outside-shell → hole dropped; multipolygon → flattened+counted | unit fixtures | `node tools/check-geo-module.js` | ❌ Wave 0 |
| BAKE-01 | Pin dir contains manifest with all fields; per-tile SHA-256 recomputes from `raw/`; `active.json` points at pin; second bake to same pin dir **fails** (no silent overwrite) | integration (offline `--redecode` leg + hash recompute) | `node tools/check-bake-extract.js` | ❌ Wave 0 |
| BAKE-02 | Two-tile split-building fixture dissolves to 1 feature clipped to bbox; scan JSON exists with 4 detectors + pathDecision; synthetic >1% artifact fixture → `pathTaken:'pbf'` | unit + integration fixture | `node tools/check-bake-extract.js` | ❌ Wave 0 |
| BAKE-03 | `manifest.counts` fields all present; class counts sum to roads total; COVERAGE.md rendered from counts (string-assert key numbers match manifest) | artifact assertion | `node tools/check-bake-extract.js` | ❌ Wave 0 |
| BAKE-04 | `ATTRIBUTION.md` exists, contains `© OpenStreetMap contributors` + ODbL URL; manifest.attribution matches | artifact assertion | `node tools/check-bake-extract.js` | ❌ Wave 0 |
| BAKE-05 | No `fetch(` / `http` outside `bake-extract.js` fetch stage (`geo/*`, checks clean); `--redecode` runs with network irrelevant (pure file IO) and reproduces `featuresSha256` | string scan + integration | `node tools/check-bake-extract.js` | ❌ Wave 0 |
| GEO-05/BAKE-02 | Fail-closed: fixture extract with >2% dropped footprints → bake exits 1 stage `validity`, **no pin dir written**; 0.5–2% fixture → exit 0 with warning counts | integration (tiny synthetic fixture, offline) | `node tools/check-bake-extract.js` | ❌ Wave 0 |

Spike evidence checks (recorded artifacts, asserted by check-bake where noted): `14-artifact-scan.json` (detectors + decision) and `width-sim/widths.json` in phase dir — checks assert existence + schema + consistency with manifest (`scan.affectedPct`, `widthTable`). Live-fetch smoke (tile fetch + decode of 12 tiles) runs once during execution, not in CI checks (network-dependent); `--redecode` offline leg is the repeatable proof.

### Sampling Rate
- **Per task commit:** `node tools/check-geo-module.js` (pure units, <5 s)
- **Per wave merge:** `node tools/check-geo-module.js --self-check && node tools/check-bake-extract.js`
- **Phase gate:** full quick suite green + spike artifacts present before `/gsd-verify-work`; live bake pin + `check:capture` (captures byte-pristine — bake must never write there) also green.

### Wave 0 Gaps
- [ ] `tools/check-geo-module.js` — GEO-01..05 unit/anchor/resolver/validity/width-equality checks + `--self-check` mirrored/junk fixtures
- [ ] `tools/check-bake-extract.js` — BAKE-01..05 manifest/hash/census/fail-closed/offline assertions
- [ ] Fixtures (tiny, synthetic, in-repo): split-building two-tile GeoJSON/MVT-substitute set, bowtie/winding/hole ring set, >2%-dropped synthetic extract, junk-tag table — colocate under `tools/fixtures/geo/` or phase dir (planner chooses; must be network-free)
- [ ] `tools/simulate-width-solidity.js` + phase-dir `width-sim/` output (GEO-04 evidence; sim is a deliverable, not a check)
- [ ] package.json scripts `check:geo`, `check:bake` (+ cli-contract still green with new verb)
- [ ] Framework install: none (Node builtins only)

## Security Domain

`security_enforcement: true`, ASVS level 1 [VERIFIED: config.json read]. Phase 14 is build-time tooling (no auth, session, or shipped runtime surface); applicable categories:

### Applicable ASVS Categories
| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no | No accounts/keys (OpenFreeMap no-key; bake UA string only) |
| V3 Session Management | no | No sessions; stateless verb invocations |
| V4 Access Control | no (repo-local) | `--out` repo-containment guard (forma-build precedent); never write under `captures/live/` |
| V5 Input Validation | **yes** | Validate CLI flags (`--center` lat/lon ranges, `--bbox` positive metres), TileJSON template tokens, tile HTTP status/size caps, decoded property types before use |
| V6 Cryptography | yes (integrity only) | `node:crypto` SHA-256 for provenance; no custom crypto, no secrets handled |

### Known Threat Patterns for Node bake tooling
| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Malicious/corrupt tile bytes crashing or poisoning decode | Tampering / DoS | Wrap `PbfReader` decode per-tile; cap tile size (fail >10 MB/tile, <1 KB/tile); stage-named failure, nothing written |
| Path traversal via `--out` (`../../`) | Tampering | Resolve + `path.relative` containment inside repo (copy forma-build guard); reject cross-drive |
| SSRF via attacker-controlled TileJSON/template | Tampering | TileJSON URL is a fixed https constant (no user input); template host unvalidated beyond token check — optional: assert host `tiles.openfreemap.org` |
| Decompression bomb (gzipped tile expands unboundedly) | DoS | Magic-gated gunzip with max output length (e.g. 50 MB) via `maxOutputLength` |
| Prototype pollution via grouping by osm_id/props keys | Tampering | osm_id keys are numeric strings (safe with `Map`); use `Map`/`Object.create(null)` for tag maps; never merge tile props into objects unsanitized |
| Silent data substitution (MITM/stale tiles) | Tampering | Per-tile SHA-256 in manifest + TileJSON segment pin; re-decode hash parity check |

## Sources

### Primary (HIGH confidence)
- Live probes executed 2026-12-06 (this session): TileJSON fetch (version `3.16.0`, template `…/20261122_124456_pt/{z}/{x}/{y}.pbf`, maxzoom 14); versioned tile 108,391 B vs unversioned 0 B; full Node decode (`PbfReader` named export, layer/property histograms, feature ids, `toGeoJSON`); fetch auto-decompression behaviour (gunzip throws on post-fetch bytes)
- npm registry `npm view` 2026-12-06: `@mapbox/vector-tile@3.0.0`, `pbf@5.2.1`, `earcut@3.2.4`, `maplibre-gl@6.21.0`
- Repo code read directly: `toolkit/index.js` (verb/flag registry), `toolkit/lib/{serve,forma-build,output,pixels}.js`, `tools/generate-map.js` (BOUNDS/axis/r2), `tools/generate-minimap.js` (landuse recipe lines 160–252, exports), `tools/check-{cli-contract,minimap-landmarks}.js` (check shape), `tools/schemas/map-schema.js` (`roadType`), `package.json`, `.planning/config.json`
- Computed this session: tile-range/bbox math (12 tiles), metres-per-degree at 2.934° (111195.0802 / 111049.3212), quantization 0.5957 m/unit
- `.planning/research/{SUMMARY,STACK,ARCHITECTURE,FEATURES,PITFALLS}.md` + `14-CONTEXT.md` + REQUIREMENTS/ROADMAP (locked reconciliations, OMT `render_height` SQL, `boe` recipe, width caps)

### Secondary (MEDIUM confidence)
- OpenFreeMap offline allowance (≤3,000 tiles/50 MB, ≤4 parallel, unique UA) via STACK.md citation of official quick-start
- Geofabrik PBF size/date via STACK.md HEAD probe (2026-12-05); not re-probed today
- OMT schema field semantics via upstream SQL/YAML citations in STACK/FEATURES

### Tertiary (LOW confidence)
- Putrajaya exact-bbox counts/heights (blocked 406/429 in milestone research — Phase 14 spike replaces with census)
- Overpass census-join viability from this host (Open Question 1)

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — versions registry-verified + decode executed live today
- Architecture: HIGH — toolkit/contracts read in code; stitch algorithm is new code but bounded by scan measurement + fallback
- Pitfalls: HIGH on traps executed (0-byte tile, double-gunzip, named-export); MEDIUM on Putrajaya data rates (unknown until spike — by design)

**Research date:** 2026-12-06
**Valid until:** 30 days (stable APIs) — tile content pin itself is versioned in-manifest, so staleness degrades gracefully; re-probe TileJSON segment if bake day is much later.
