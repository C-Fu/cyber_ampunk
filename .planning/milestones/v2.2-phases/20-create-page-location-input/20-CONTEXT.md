# Phase 20: Create Page & Location Input - Context

**Gathered:** 2026-12-09
**Status:** Ready for planning

<domain>
## Phase Boundary

User can find and size a location on one map page — search a place, click or drag a rectangle, or type coordinates — and see the world extent in metres before anything is created. Requirements: LOC-01..03, PICK-01..04. This phase delivers the create page (`toolkit/viewer/create.html` + `create.js`), the blank-canvas MapLibre pick surface with graticule/scale/centre marker, drag/handles rectangle interaction, presets + custom sizes with the square-bounds consequence, the Nominatim client behind one seam, mirrored lat/lon entry, URL query state, and `check-create-ui` (host allowance + bbox-math mirror). Job wiring is Phase 21; browser-level proof and E2E are Phase 22 (recorded split).

Locked inputs: v2.2 research reconciliations (browser-direct Nominatim, explicit submit, ≤1 rps, no autocomplete; no basemap under the one-host rule; 400–4000 m envelope); Phase 19's `/__creation/` mount and `?pin=&root=creation` handoff slot; check-viewer scans exactly `index.html` + `app.js`.

</domain>

<decisions>
## Implementation Decisions

### Create Page Shell & Pick Surface
- Page: `toolkit/viewer/create.html` + `create.js` (+ `create.css` if needed) served by the existing `/__viewer/` mount; cross-links with the viewer page; no new server surface.
- Pick map: second vendored-MapLibre instance with a blank inline style (background only), pitch 0 locked north-up, dragRotate disabled, pan disabled only while dragging; locally generated graticule GeoJSON lines (rounded-degree spacing with labels from the existing SDF glyph subset), scale bar, centre marker.
- Rectangle: drag on empty canvas draws corner-to-corner (min 50 m, clamped to 400–4000); 8 handles (4 corners scale both axes, 4 edges scale one) resize without redrawing; live readout `W × H m` + square-bounds note; click inside moves the rect centred on the point.
- Sizes: preset buttons 800×800 and 2400×2000 set W/H keeping the centre; custom W/H inputs validated 400–4000 with inline errors; the readout always shows the requested window AND the square `texture.bounds` span (`max(W,H)`) so the consequence is visible before creation.

### Location Input
- Search: explicit submit only (button/Enter); one serialized queue at ≤1 req/s (timestamp gate); response cache keyed by normalized query; params `q, format=jsonv2, limit=8, addressdetails=0, accept-language` from the browser; browser UA/Referer (a page cannot spoof UA); OSM attribution + ODbL link always visible.
- Results: list shows `display_name` + type/class; clicking sets the selection `{center: point, sourceBbox: bbox}` → the map fits the result bbox (camera only) while the selection centre is the point; Enter on the first result does the same.
- Lat/lon: two number inputs (lat −90..90, lon −180..180, 6 dp) validated inline; Apply runs the same selection pipeline as a search click; the inputs always mirror the current selection.
- Seam: one `geocode(query)` function returning normalized results; implementation A = direct Nominatim fetch, B = `/__geocode` (same contract), selected by one constant `GEOCODE_MODE`; failures: network → inline message + manual retry (never auto-retry), 429 → rate-limited message, empty → no results.

### Page State, Offline Rule & Checks
- URL state: `?lat=&lon=&w=&h=` mirror the selection (`replaceState`, hash untouched) for shareable/reloadable selections; no server state.
- Network rule: `check-viewer` stays scoped to `index.html`/`app.js` untouched; new `check-create-ui` scans the create page files allowing exactly `https://nominatim.openstreetmap.org/` and the ODbL attribution URL, rejecting basemap/CDN/key tokens and any other host.
- bbox math: `check-create-ui` asserts a pure `bboxFromSelection` mirror: lat/lon order (swapped input fails), metres-per-degree equal to toolkit/lib/geo/project.js values at Putrajaya latitude, W×H → square texture span = max(W,H), 400–4000 clamping; one negative fixture each.
- Page smoke: serve via toolkit serve and assert HTTP 200 for create.html/create.js/vendor/glyphs plus a string scan that create.html references only the allowed hosts; browser-level rendering/interaction proof is Phase 22 (recorded split).

### OpenCode's Discretion
- Graticule spacing/labels, exact handle hit areas, result-list markup, caching key normalization, how the centre marker and readout are positioned, file split (create.css or inline).

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `toolkit/viewer/index.html` + `app.js` (shell pattern, dark tokens, vendored MapLibre boot with `setWorkerUrl`, glyphs) and `vendor/*` + `glyphs/system-sans/0-255.pbf` (ASCII digits/letters are in the subset).
- `toolkit/lib/serve.js` `/__viewer/` mount (serves the create page with zero server change) and Phase 19's `/__creation/` mount (preview handoff slot for Phase 21).
- `toolkit/lib/geo/project.js` `metresPerDegree` (bbox math source of truth for the mirror), `toolkit/lib/worlds.js`.
- `tools/check-viewer.js` (scan/serve-fetch/`--self-check` patterns to clone for check-create-ui), `tools/check-putrajaya-world.js` (artifact assertions).
- `tools/build-glyph-subset.py` + glyphs (labels render offline from the existing subset; regenerate only if missing codepoints appear).

### Established Patterns
- Zero-network viewer discipline with an explicit per-file scan scope and allowlist accounting (exactly one external URL per allowed host).
- Measured-not-declared checks with one negative fixture per marker; recorded splits when browser-level proof is deferred (VIEW-02/03 precedent).
- UI-SPEC contract before implementation for frontend phases (Phase 15/16 precedent) - gsd-ui-phase runs next for this phase.

### Integration Points
- `toolkit/viewer/create.html` served under `/__viewer/`; links from/into the viewer page.
- URL state feeds Phase 21's job submission (`world` + `pin|center+bbox`) and the `?pin=&root=creation` viewer handoff.
- `check-create-ui` becomes a gate row in Phase 22; `package.json` gains its script.

</code_context>

<specifics>
## Specific Ideas

- Nominatim is the ONLY external host: no basemap, no fonts, no tiles. The graticule is generated locally as GeoJSON and drawn with MapLibre's own line layers.
- The square-bounds warning is a first-class readout, not a tooltip: non-square windows get their span shown as `texture.bounds max(W,H)`.
- The result bbox fits the CAMERA only - the world extent is always the drawn/entered W×H centred on the chosen point (a city result's bbox must never silently become the world).

</specifics>

<deferred>
## Deferred Ideas

- create→job submission wiring, census summary, viewer handoff/deploy/compare/title link/vector overlay (Phase 21).
- Browser-level rendering/interaction proof, blocked-network smoke for the create page, E2E gate rows (Phase 22).

</deferred>
