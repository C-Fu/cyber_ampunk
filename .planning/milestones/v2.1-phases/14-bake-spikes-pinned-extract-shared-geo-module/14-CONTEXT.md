# Phase 14: Bake Spikes, Pinned Extract & Shared Geo Module - Context

**Gathered:** 2026-12-06
**Status:** Ready for planning

<domain>
## Phase Boundary

Maintainer can bake a pinned, provenance-recorded Putrajaya extract (2400×2000 m at the Putra Mosque core) and rely on one locked geo conversion, one height resolver, and one highway-class width table for every downstream consumer. This phase delivers: timeboxed bake-fidelity spike (MVT boundary-artifact scan + PBF fallback trigger), the pinned extract (raw bytes + per-tile SHA-256 + manifest + normalized features + ODbL sidecar), the published coverage census, and the shared geo module (`toolkit/lib/geo/`) with projection/anchor checks, the single height resolver, simulation-locked width table, and fail-closed validity gate. Viewer (15), generator/routing (16), buildings (17), and gate (18) consume Phase 14 outputs; none of their work belongs here.

Locked research reconciliations (`.planning/research/SUMMARY.md`) are requirements input, not re-opened: OpenFreeMap z14 MVT primary with mandatory stitch safeguards and PBF/osmium fallback; fillers-default building shape decided in Phase 17; Shape B routing decided in Phase 16; roads ship as graph + landuse paint (Phase 16), no ribbon geometry.

</domain>

<decisions>
## Implementation Decisions

### Bake Window & Pinning
- Window centre: Putra Mosque point (~2.934°N, 101.681°E) as anchor; executor verifies exact coordinates against live tiles during the spike and records the final centre in the manifest (user approved "Putra Mosque core" in milestone questioning).
- Extract location: `mods/putrajaya_test/extract/` — raw tile bytes, `manifest.json`, normalized `features.geojson`, `COVERAGE.md`, ODbL sidecar.
- Re-bake behaviour: new dated pin directory; manifest records the active pin; consumers read only the pinned dir — never silent overwrite (BAKE-01).
- Overshoot: fetch bbox + 1 tile margin on every side at z14; dissolve fragments by `osm_id`; clip to the exact bbox only after stitching.

### Fidelity Gates & Height Fallback
- Boundary-artifact trigger: if >1% of features (buildings + roads) are artifact-affected (straight-cut at tile edge, sliver anomaly, duplicate-id overlap, truncated polygon), switch this window to the Geofabrik PBF/osmium fallback emitting the identical schema; path taken recorded in the manifest. Scan and tolerance are recorded before bulk generation.
- Dropped-footprint threshold: bake fails closed if >2% of building footprints are dropped as invalid; 0.5–2% dropped warns with counts in the census.
- Invalid footprint policy: repair mechanical defects (winding normalisation, hole handling, multipolygon flattening — all counted); drop only unrepairable self-intersecting geometry, counted. Never invent replacement shapes.
- Height fallback: method locked now, number after census — default constant and clamp are chosen from the measured median m/level and height-source histogram, recorded with evidence in the manifest (candidates: OMT 5 m default, STACK 9 m clamp floor, ARCH 12 m). One resolver (`height` → `building:levels × 3.66` → locked default), junk tags quarantined and counted, `height_source` per building.

### Geo Module & Extract Contract
- Module location: `toolkit/lib/geo/` — the only place lng/lat math lives, consumed by bake now and viewer/generator later. ESM-only `@mapbox/vector-tile` + `pbf` are reached via dynamic `import()` inside the async bake verb only (CJS toolkit otherwise unchanged).
- Normalized extract: single deterministic `features.geojson` (sort by layer + `osm_id`, fixed coordinate rounding). Buildings carry resolved `render_height`/`render_min_height`/`height_source`; roads carry class/subclass/oneway/brunnel; water as its own features.
- Census format: both — human-readable `COVERAGE.md` in the extract dir and machine counts embedded in `manifest.json` for later gates/parity.
- Width table: start from ARCHITECTURE's class caps with per-carriageway-way semantics (never PPJ reserve widths); STACK's 18/16/14/11/9/7/4 m table is the sanity cross-check; the offline landuse-solidity (`boe`) simulation fixes final values and its output is recorded in the phase dir.

### OpenCode's Discretion
- Exact Putra Mosque anchor coordinates (verified against live tiles in the spike, final value recorded in manifest).
- Spike-internal mechanics: scan implementation details, repair heuristics below the policy above, census field ordering — standard approaches against the locked thresholds.

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `tools/generate-map.js` — seeded Ampang generator; its BOUNDS convention (2400×2000 m) and axis convention (`x=+east`, `z=−north`, proven from spawn-yaw/minimap) are the standard the geo module locks to; bounds-snap road-pick logic is reused in Phase 16, not here.
- `tools/generate-minimap.js` — landuse channel recipe (`boe` solidity: solid iff R≥131 or G≥127.5) that the Phase 14 width solidity simulation models; rasteriser itself is parameterised in Phase 16 (GEN-08 byte-stability).
- `toolkit/lib/` verbs (`serve.js`, `deploy.js`, `verify.js`, `serve-contract.js`) — established verb shape (one JSON object on stdout, stage-named failures, nothing written unless all stages pass, per `forma-build` precedent); purpose-header comment + `node:` imports convention.
- `@gltf-transform` devDep — not needed in Phase 14 (no GLB emission; fillers path in Phase 17 needs none either).

### Established Patterns
- Tooling scripts are self-contained Node (CJS analysis / ESM servers), purpose header on line 1, exit codes encode outcome, measured-not-declared checks with negative fixtures (v2.0 house law).
- Zero-dependency precedent for small encoders (procedural PNG) — hand-roll clipping/projection; add deps only where probe-verified (`@mapbox/vector-tile`, `pbf`, `earcut` only if a later phase needs triangulation).
- Pinned/hashed inputs: SHA-256 byte-identity is the house convention for reproducibility claims (manifest carries per-tile hashes; dated pins, never silent overwrite).

### Integration Points
- New bake verb in `toolkit/` (name per planner, e.g. `bake-extract`) writing `mods/putrajaya_test/extract/`; network confined to this verb.
- `toolkit/lib/geo/` imported by the bake verb now; Phase 15 viewer-data and Phase 16 generator import the same module (single source for projection/heights/widths).
- Downstream contract frozen here: pinned `features.geojson` schema + manifest fields are what Phases 15–18 consume offline.

</code_context>

<specifics>
## Specific Ideas

- The Phase 14 bake spike *is* the research for exact-bbox numbers (live Overpass/OSM-API counts were blocked 406/429 during milestone research): no downstream phase may promise building counts/heights before the census exists.
- Tile-URL trap (probe-found): tile URLs are versioned via the TileJSON `tiles` array (`20261122_124456_pt` at research time); the unversioned path returns HTTP 200 with 0 bytes — bake must read URLs from the fetched TileJSON and fail loudly on empty/short tiles.
- Census honesty rule: if `%default` heights dominate (>~70%), the fallback-dominant skyline is surfaced plainly in `COVERAGE.md`, not buried — Phase 17/18 requirements inherit that honesty.

</specifics>

<deferred>
## Deferred Ideas

- Viewer, generator verb, routing splice, buildings, gate rows — Phases 15–18 by roadmap design, not Phase 14 scope creep.
- Junction clustering, `building:part` in-game exploitation, class-aware height defaults (POLISH-01..03 in REQUIREMENTS.md Future) — only if Phase 14 census evidence calls for them later.
- PMTiles packaging and MCP exposure of bake/generate (TOOL-02/03) — future creation-tool milestone.

</deferred>
