# Phase 15: Offline MapLibre Viewer - Context

**Gathered:** 2026-12-06
**Status:** Ready for planning

<domain>
## Phase Boundary

Maintainer can open a standalone offline viewer over the pinned Putrajaya extract and judge roads, building heights, and height provenance at a glance in cyberpunk colours on plain polygons. This phase delivers: one fresh dated pin baked with the fixed bake code (road names populated — the Phase 14 frozen pin carries `name: null` from the pre-WR-09 bake), the vendored zero-network MapLibre viewer inside the toolkit tree served through the existing stateless `toolkit serve`, height-ramped fill-extrusion buildings with a height-source toggle, class-coloured drivable roads, flat water, offline road-name labels, OSM attribution, and the VIEW-02 zero-network automated proof (string scan + serve assertions; full blocked-network browser smoke is recorded into the Phase 18 gate).

Out of scope here: game-world generation/routing (Phase 16), buildings in game (Phase 17), gate/perf rows (Phase 18), PMTiles packaging (future), any live tile fetching or hosted style.

</domain>

<decisions>
## Implementation Decisions

### Viewer Surface, Data & Names
- Viewer location: **inside the toolkit tree** at `toolkit/viewer/` (user override in discuss — replaces the `mods/putrajaya_test/viewer/` default), opened through the existing stateless `toolkit serve`; serve routing extended only if needed, no new server process, no bundler (VIEW-05).
- Road names: bake **one fresh dated pin** with the fixed bake code as the phase's early task (same recorded PBF prerequisites from 14-03; osmium present, scratch PBF path recorded in `14-artifact-scan.json`) and flip `active.json`. Census counts expected identical to the Phase 14 pin except populated `name` fields; parity asserted by check. The Phase 14 pin remains historical/untouched.
- MapLibre procurement: vendor pinned dist files (`maplibre-gl.mjs` + CSS + worker, v6.21.0) into the viewer tree with licence notice; `setWorkerUrl()` to the vendored worker. Zero CDN, works from a fresh clone.
- Opening camera: pitched oblique overview (~50° pitch, slight bearing) framing the full 2400×2000 m bbox; drag-pan/rotate/pitch + zoom, compact navigation control, no sidebars — a QA surface, not a product UI.

### Style & Colour Encoding
- Buildings: height-ramped cyan→magenta `fill-extrusion` colour on resolved `render_height` (fixed heights — `fill-extrusion-height` from the frozen property, no zoom interpolation), ramp stops anchored to the actual data distribution (5 m fallback mass dim cyan; measured tall buildings climb to magenta). Base from `render_min_height` per the frozen schema.
- Height-source toggle: ramp is the opening view; a labelled toggle switches extrusions to source colours (measured / levels-derived / default) driven by per-building `height_source`, with a small legend.
- Roads: drivable classes only (paths/tracks omitted from this QA surface); line width from the locked `WIDTH_TABLE` with a visibility floor for minor/service, colour by highway-class family (expressway hot magenta → local streets dim cyan-grey) in the cyberpunk palette.
- Backdrop/water/labels: near-black navy background (no basemap source of any kind), flat deep-blue water; road-name symbol labels on drivable ways from the fresh pin, glyphs vendored locally as a subset covering characters present in extract names (zero network; generation method recorded in plan/SUMMARY).

### Verification, Data Contract & State
- Data path: viewer reads the pin pointer at runtime (`active.json` → active pin `features.geojson`, split client-side by `kind` building/road/water) — flipping the active pin updates the viewer with no rebuild and no snapshot copy. Serve-path mapping between `toolkit/viewer/` and `mods/putrajaya_test/extract/` is solved in plan against `serve.js` stateless routing without introducing process-global state.
- Zero-network proof (VIEW-02): phase-owned automated check — string scan of viewer files (no external `http(s)` hosts, CDN, `key=`, `contour`/`raster-dem`/`terrain` tokens) plus local-serve asset-fetch assertions (every request relative/same-origin). The full blocked-network browser smoke is recorded into the Phase 18 gate row (GATE-03) — an explicit split, not a silent drop.
- Fresh-pin timing: first task of the phase (before viewer data wiring), reusing recorded prerequisites; re-download of the Geofabrik PBF tasked only if the recorded scratch file is gone.
- State persistence: MapLibre `hash: true` camera state plus toggle/labels read from URL query params on load (shareable QA links); no server-side state.

### OpenCode's Discretion
- Exact ramp stop values (anchored to the measured distribution in the fresh pin), class-family colour hex values within the cyberpunk palette, glyph-subset generation mechanics, check script shape (house `tools/check-*.js` pattern), serve URL shape for the viewer.

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- Phase 14 outputs (all verified): pinned extract contract (`mods/putrajaya_test/extract/active.json` → pin dirs; frozen `features.geojson` schema in `14-LOCKS.md`), shared geo module `toolkit/lib/geo/` (locked heights/widths — viewer consumes resolved `render_height`/`render_min_height`/`height_source` and road `class` verbatim, never re-derives), bake verb `bake-extract` for the fresh pin, `14-artifact-scan.json` prerequisites (`pbfFilePath`, osmium 1.19.1).
- `toolkit/lib/serve.js` — stateless path-only static server the viewer rides on (VIEW-05); `toolkit/index.js` verb/flag registry for any serve-flag additions.
- House check pattern (`tools/check-*.js`: purpose header, exit 0/1/2, JSON verdict, `--self-check` negative fixtures) for the new viewer check.

### Established Patterns
- Measured-not-declared gates (v2.0 house law): VIEW-02 proof is a runnable check with negative cases (a CDN/`key=` string injected into a fixture copy must fail the scan), not a claim in prose.
- Vendored/offline discipline from the captured build: nothing fetched at runtime; pinned versions recorded (MapLibre dist + worker), licence notices kept.
- Frozen-pin honesty (14-05 precedent): new pin = new dated directory, earlier pins byte-untouched, `active.json` flip recorded; census parity between pins asserted rather than assumed.

### Integration Points
- `toolkit/viewer/` (new static page + vendored MapLibre + check) ← reads → `mods/putrajaya_test/extract/active.json` + active pin at runtime through `toolkit serve`.
- Phase 16 generator later consumes the same active pin + geo module; the viewer's client-side `kind` split must not fork the schema (frozen in 14-LOCKS).
- Phase 18 gate inherits the blocked-network browser smoke + parity assertion (GATE-03/GATE-06) — Phase 15 records the split explicitly.

</code_context>

<specifics>
## Specific Ideas

- User override (2026-12-06 discuss): "viewer inside toolkit" — the viewer lives in the toolkit tree, not under `mods/`. Everything else in Area 1 accepted as proposed.
- The 95.7% fallback-dominant census is the viewer's first honesty test: the height-source toggle must make the dim-default mass obvious at a glance; downstream skyline claims declare the fallback share (banner precedent from `COVERAGE.md`).
- Road labels are QA-only (names were <50% correct in the 2018 PPJ audit) — labels help the maintainer eyeball junction/spawn geography but nothing load-bearing keys off names.

</specifics>

<deferred>
## Deferred Ideas

- Blocked-network browser smoke and extract≡viewer≡game parity — Phase 18 gate rows (recorded split in VIEW-02), not Phase 15 scope.
- PMTiles/MVT viewer source formats, minimap rendering in viewer, measurement tools, layer-switcher panels — future creation-tool polish; the Phase 15 surface stays a single-purpose QA viewer.
- Game-side rendering of any of this (roads paint, fillers) — Phases 16–17.

</deferred>
