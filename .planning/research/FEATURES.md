# Feature Research

**Domain:** Location-import creation tool for an offline OSM-to-game world pipeline (Threejs-Punk Ampang v2.2 "Creation Tool UI")
**Researched:** 2026-12-09
**Confidence:** MEDIUM-HIGH (Nominatim policy and API: HIGH; MapLibre interaction primitives: HIGH; draw libraries: MEDIUM; progress UX: MEDIUM; world-size bounds: MEDIUM — design recommendation, only 800x800 and 2400x2000 are measured)

## Evidence That Shapes the Feature Set

These findings are the reason the tables below look the way they do. They are ordered by how much they constrain the design.

### 1. The create page cannot have a tile basemap (HIGH, from PROJECT.md scope + existing viewer)

The milestone permits exactly one external host from the create page: `nominatim.openstreetmap.org`. A live OSM/MapTiler/OpenFreeMap basemap would be a second host and breaks both the check and the capture's offline discipline. MapLibre can render a style with only a `background` layer and a locally generated GeoJSON graticule, so the "map" is a blank-but-scaled canvas: search, lat/lon and the bbox rectangle provide the location context, not streets. Do not render the current Putrajaya extract under a location it does not describe.

### 2. Nominatim's usage policy is an Acceptable Use Policy, not a suggestion (HIGH, official OSMF)

From <https://operations.osmfoundation.org/policies/nominatim/>:

- Absolute maximum of **1 request per second**.
- A valid **HTTP Referer or User-Agent** identifying the application; attribution must be displayed; data is ODbL.
- **Autocomplete is explicitly forbidden** ("must not implement such a service on the client side").
- Bulk geocoding discouraged; results **must be cached**; repeating the same query may be classified as faulty and blocked.
- Apps should **proxy and cache** where possible, and must be able to **switch the service** at OSMF's request.
- The public API must not be built into a generic "vibe-coding" platform as a generic geocoding service.

Practical consequence for this milestone: search is **button/Enter-triggered**, one request per distinct query, serialized through a 1 rps queue, cached (memory + sessionStorage), with attribution and an email/identifying parameter where possible.

### 3. A browser cannot reliably set the User-Agent header (HIGH, MDN)

MDN's forbidden-request-header reference records that `User-Agent` is no longer forbidden by spec but **Chrome still silently drops it from Fetch requests** (Chromium bug 571722). The policy's "UA + rate-limited" requirement therefore has to be met honestly as: browser-provided UA + `Referer` of the local page + an `email` query parameter (documented by Nominatim's Search API as the identifier for larger request volumes) + strict 1 rps. Record this interpretation in the phase docs rather than claiming a custom UA is sent.

### 4. Nominatim returns both a point and a degree bbox, with two different orders (HIGH, official Search docs)

- `lat` / `lon` are strings: the canonical **center** for generation.
- `boundingbox` in JSON/JSONv2 is `["minlat","maxlat","minlon","maxlon"]` i.e. **[south, north, west, east]** (official example: `["52.5427201","52.5427654","13.3668619","13.3669442"]`).
- In the GeoJSON output format, `bbox` is `[west, south, east, north]` (official example).
- The `viewbox` parameter is `<x1>,<y1>,<x2>,<y2>` where **x is longitude, y is latitude**.
- `limit` defaults to 10, maximum 40; `addressdetails`, `polygon_geojson`, `bounded`, `viewbox`, `countrycodes`, `layer`, `featureType`, `email`, `dedupe` are available.

Semantics to lock: the result **point is the generation center**; the result **bbox is only for camera fit and disambiguation**. A city result's bbox is often kilometres wide and must never become the world extent.

### 5. MapLibre already ships the interaction primitives this page needs (HIGH, official examples)

- Official example "Geocode with Nominatim" fetches `https://nominatim.openstreetmap.org/search?q=...&format=geojson&polygon_geojson=1&addressdetails=1` directly from the browser (so browser CORS to the host works).
- Official example "Select features with boxZoomEnd callback" shows `boxZoom: { boxZoomEnd: (map, p0, p1) => ... }` receiving the two pixel corners of a Shift-drag box, replacing the default fit-to-box zoom.
- Official example "Draw geometries with terra-draw" (and Terra Draw's own modes guide) show a `rectangle` mode with `drawInteraction: "click-drag"` or `"click-move"`, editable/select modes and coordinate points.
- `fitBounds` is the documented zoom-to-result call; `unproject` converts drag pixels back to lng/lat.

Recommendation: for one axis-aligned rectangle, implement a native pick mode (disable `dragPan` while picking, draw the rect as a GeoJSON source) rather than vendoring Terra Draw + adapter. Terra Draw only pays off if resize handles/select editing are in scope.

### 6. Progress is impossible while the bake blocks the event loop (HIGH, local code + Node runtime)

`bake-extract` and `generate-world` are synchronous CPU-bound Node functions that return one JSON object at the end (`emitResult`). If a job endpoint ran them in-process, the HTTP server could not answer a status poll until the whole bake finished. Stage progress therefore requires the job to run **out of process** (child process or worker thread) and the UI to read state written by the runner. The verb code already exposes the stage vocabulary that progress should mirror:

- `bake-extract`: `fetch`, `decode`, `dissolve`, `scan`, `clip`, `validity`, `heights`, `write` (header comment, stage order).
- `generate-world`: `args`, `pin`, `graph`, `spawn`, `buildings`, `schema`, `write` (`fail(stage, ...)` calls).
- `deploy`: one stage.

Today stderr logging is nearly absent (`bake-extract` has one `log()` line), so stage events need to be added or the runner must group progress at verb boundaries. This is a dependency, not a UI detail.

### 7. Degrees and metres round-trip through one shared transform (HIGH, local code)

`generate-world --bbox` accepts integers only: `^(\d+)x(\d+)$`. The pin bbox is derived from `center + bboxM` using `metresPerDegree(center.lat)` in `toolkit/lib/geo/project.js`. A dragged rectangle is in degrees, so the page must convert degrees to metres with the same formula (mirrored, because the page cannot `require` CommonJS — the viewer already has a `WIDTH_TABLE_VIEWER` mirror precedent), then send `center + integer W x H`. The effective pin rectangle differs from the drawn one by sub-metre rounding; preview the **effective** rectangle so the user is never surprised.

### 8. Two integration points do not exist yet (HIGH, local code)

- **Viewer pin selection:** `toolkit/viewer/app.js` resolves the pin only through `/__extract/active.json`. Auto-opening the viewer on a new world requires a pin parameter (e.g. `?pin=`) or a serve mount that does not disturb the active pointer. Flipping `active.json` would break existing Putrajaya gate rows.
- **Deploy target:** `deploy --map` validates against the frozen `WORLDS = ['metro','ampang','putrajaya_test']` allowlist, and the bundle's `Rm` routing is a hardcoded per-world splice. A brand-new world name needs a routing splice + title shell entry + `worlds.js` entry, while `builds/putrajaya_test` is the gate-verified build that must not be clobbered. v2.2 must either deploy the fresh world into a separate build directory under an existing world name (`putrajaya_test` routing, launched standalone) or prove a fourth-world registration path. This is the single largest scope risk in the milestone.

## Feature Landscape

Complexity legend: LOW = hours, MEDIUM = a day or two, HIGH = multi-day or cross-cutting.

### Table Stakes (Users Expect These)

#### Area A: Location input

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Place-name search box with explicit submit (Enter or button) | The primary way a user names a location; manual submit is also the only policy-compliant interaction | LOW | Trim, reject empty queries client-side with no request |
| Result list with `display_name`, class/type and country | Nominatim matches are ambiguous ("Ampang" exists in several places); one result would silently pick the wrong one | LOW | `format=jsonv2`, `limit=5`, `addressdetails=1`; render via `textContent` only |
| Click result = center + zoom-to-result | The pick-confirm step: select a result, see it, then generate | LOW | Fit result bbox with `fitBounds`, clamp max zoom (e.g. 16) so a POI bbox does not slam to building level; update center inputs and keep current W x H |
| Result bbox vs point semantics surfaced | Users assume a city result means "the whole city"; the tool is a fixed-size window | LOW | Show "result extent ~W x H m" as info; center is the point; extent never auto-sizes the world |
| Raw lat/lon inputs (both directions) | Works when geocoding fails or is rate-limited; also the keyboard-accessible path | LOW | Validate lat [-90,90], lon [-180,180], finite; update marker/rect live |
| 1 rps serialized request queue + cache | Nominatim policy; also protects against user double-clicks | MEDIUM | Min-interval queue, in-flight dedupe, memory + sessionStorage cache keyed by exact query; visible "searching..." and cooldown state |
| Attribution "© OpenStreetMap contributors (ODbL)" | Policy requirement | LOW | Near search results and on the map attribution control |
| Viewbox bias to current map view | Results for common names should prefer what the user is looking at | LOW | `viewbox=west,south,east,north` (lon,lat order), `bounded=0` (boost only, never filter) |
| Search states: idle / searching / empty / rate-limited / offline | Without these the page looks dead or retries silently | LOW | Each state has a message; no automatic retry |

#### Area B: Bbox pick and live preview

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Explicit "pick region" mode toggle | Otherwise a drag can only either pan or draw, and the user is trapped in one behavior | LOW | While active: `dragPan.disable()`, crosshair cursor, hint text, Escape/again to exit |
| Drag to draw an axis-aligned rectangle | The fastest way to size a world over a familiar area | MEDIUM | Handle `mousedown/move/up` on the canvas, `unproject` both corners, normalize; flat map only |
| Flat 2D map while picking (pitch 0, bearing 0) | A pitched/rotated view makes a screen rectangle not match the north-aligned generator bbox | LOW | The create page is a 2D picker; the viewer remains the 3D preview |
| Click (no drag) = move center, keep size | Cheap reposition without redrawing | LOW | Distinguish click from drag by a pixel threshold |
| Live rectangle preview of the effective bbox | What you see must be what bakes | MEDIUM | GeoJSON source/layer for the effective rect; fill + outline + center marker; update on every input |
| W x H readout in metres + center readout | Metres are the generator's unit; degrees are the map's | LOW | Convert with `metresPerDegree(lat)`; round for display, integers for the job |
| Min/max size guard | A 5 m world has no road, no spawn, and wastes a bake | LOW | Recommended clamp 400-4000 m (see size notes); below/above shows a blocking message, Generate disabled |
| Two-way binding: rect <-> numeric inputs <-> presets | Any edit source must update all others | MEDIUM | Single state object; dragging updates W/H and center; preset click keeps center and sets size; typing resizes the rect |
| Clear/reset rectangle | Recovery from a mistaken drag | LOW | Button + Escape |
| Map scale bar (ScaleControl) and graticule | With no basemap, nothing else gives spatial context | LOW | Locally generated graticule GeoJSON; no symbol/text layers unless local glyphs are wired |

#### Area C: Size presets and custom size

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Preset 800x800 | The proven small-world size (Merdeka boot PASS, v2.1 Phase 17) | LOW | Integer metres |
| Preset 2400x2000 | The proven full-world size (Putrajaya, v2.1) | LOW | Integer metres |
| Custom W x H integer inputs | Real locations do not fit two presets | LOW | `\d+` only (generator regex), positive, within guard; no fractions |
| Live preview on preset/custom change | Same rect state as drag | LOW | Reuses Area B binding |
| Size is metres, not degrees, and labeled as such | The most common confusion; OSM bboxes are degrees | LOW | Labels, tooltip, and the metres readout next to degrees |

Size guidance (MEDIUM confidence, design recommendation, not a measured game limit): floor 400 m (spawn needs an edge >= 60 m and a straightness >= 0.98 within 600 m of center, so tiny windows can legitimately produce `spawn` failure); ceiling 4000 m. Both proven presets sit inside. Above ~2400 m the fixed 2048 px landuse texture degrades (0.85 m/px at 2400, ~1.95 m/px at 4000), and bake time grows with tile count. The generator's own `spawn`/`graph` stage failures remain the fail-closed backstop for any size.

#### Area D: Job endpoints and progress

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Start-job endpoint with a closed request schema | The UI must not be able to ask for arbitrary commands | MEDIUM | `POST /__jobs` with `{kind, world, center, bboxW, bboxH}`; unknown fields rejected; kind enum only |
| Fixed argv arrays, no shell | Security and determinism | MEDIUM | `spawn(process.execPath, [toolkit/index.js, verb, ...validatedArgs])`, never a shell string |
| Repo-contained output validation | The job writes files; it must not escape the repo | MEDIUM | Resolve + realpath containment on `--out` and the sidecar; world name regex `^[a-z][a-z0-9_]{2,31}$`; reject `..`, separators, leading `-`, absolute paths |
| Job status endpoint with stage, elapsed, log tail | The milestone's progress contract | MEDIUM | `GET /__jobs/<id>`: `{state, stage, stages[], startedAt, elapsedMs, logTail[], result|error}`; log tail last ~50 stderr lines |
| Out-of-process job runner | Required for polling to work at all while a bake runs (see evidence 6) | HIGH | Child process; capture stderr; write state; one job at a time |
| One-job-at-a-time lock | Two bakes race on the same pin/extract and saturate CPU/disk | LOW | 409 with the running job id |
| Stage list with completed/current/pending | Long jobs need structure, not a spinner | MEDIUM | Compose `validate -> bake (8 stages) -> generate (7 stages) -> deploy`; stage names come from the verbs |
| Elapsed timer that ticks | Users need to know it is alive | LOW | Server-provided startedAt; client ticks; per-stage durations after completion |
| Poll every 1-2 s, stop on terminal state | Simple and sufficient for a local tool | LOW | `setTimeout` chain, not `setInterval` (no overlapping requests) |
| Final result rendered from the job's JSON | The same object the CLI returns | LOW | Counts, graph, spawn, hashes, sidecar path |
| Error surface with stage + message + log tail | "bake failed" alone is useless | LOW | Preserve the verb's `{stage, error}` |
| Job survives page reload (server-side state) | A multi-minute bake must not be lost by F5 | MEDIUM | Runner owns state; page reattaches by job id (query param or list) |

#### Area E: Results, viewer hand-off, deploy

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Census summary: buildings, roads total/drivable, height-source buckets | The milestone's result contract; mirrors what the viewer already reports | LOW | From pin `manifest.counts` (`buildings`, `roads`, `drivableRoads`, `heights.{measured,levels,default}`, bridges/tunnels, validity dropped) plus generator `graph`/`spawn`/`buildings` report |
| Fallback share stated prominently and honestly | 95.7% of Putrajaya buildings use the 5 m default; hiding that makes the summary a lie | LOW | "95.7% of buildings use the 5 m default height (assumed, not measured)" with the same `honestyPct` denominator guard as the viewer |
| Spawn summary | Whether the world is actually drivable | LOW | Position, road id, straightness, distance to center; a failed spawn is a failed job |
| Pin name, center, bbox, source (mvt/pbf) and output paths | Provenance for a pinned artifact | LOW | Dated pin names are never overwritten; ODbL attribution |
| Output hashes (collapsible) | Reproducibility convention of this project | LOW | `outputsSha256` from the sidecar |
| Auto-open viewer on the new world | The milestone asks for it; the fastest visual check | MEDIUM | Needs viewer pin-parameter support (dependency); do NOT flip `active.json` |
| One-click deploy button (explicit, not automatic) | Milestone result; deploy is a separate decision from generate | MEDIUM | Reuses the `deploy` verb; target must not be the gate build (see dependency) |
| Launch hint with exact command and URL | The user must know how to drive it | LOW | e.g. `node toolkit/index.js serve builds/<fresh> --port 8767` then `http://localhost:8767/?map=putrajaya_test`; note desktop Chrome/Edge with WebGPU |

#### Area F: Verification and checks

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Create-page network scan: exactly one external host | The milestone's check; keeps the offline claim honest | MEDIUM | Reuse the `check-viewer.js` scan style: resolve every `fetch` argument, allow only `nominatim.openstreetmap.org`, assert at least one Nominatim reference exists, no CDN/key/tile/websocket tokens; negative fixtures per class |
| Runtime network smoke for the create page | Static scans miss requests made by the MapLibre worker/glyph loader | MEDIUM | Browser capture: every off-origin request host must be the allowlist; blank style + local worker + no symbol layers keeps it clean |
| Job-endpoint validation negatives | The endpoint executes local processes; validation is the only wall | MEDIUM | Assert 4xx for: traversal out, absolute drive path, junction/symlink escape, bad world names (`../x`, `UPPER`, `a;b`, `--x`, overlong), unknown kind, extra argv fields, wrong method, non-JSON content type, cross-origin Origin, oversized body, concurrent job, job-id traversal |
| Progress evidence | Proves the progress contract is real, not a static mock | MEDIUM | Capture the status sequence (queued -> stages -> done) from a real job; assert monotonic stage order and non-empty log tail |
| One fresh-location E2E proof (boot + drive) | The milestone's acceptance: the tool produces a playable world | HIGH | Fresh location -> generate -> deploy to a non-gate build -> `verify` boot + drive scenarios with screenshots |
| Existing 35-row Putrajaya gate stays green | No regression; the new world must not replace the gate build or pin | MEDIUM | Run `npm run verify:gate` after the E2E; the active pin and `builds/putrajaya_test` must be untouched |

### Differentiators (Competitive Advantage)

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Resizable rectangle with handles / select-edit | Adjusting a drawn region is much faster than redrawing | HIGH | Terra Draw rectangle + select mode (or custom handles); only worth it after the basic drag is solid |
| Cancel a running job | Respects the user during a multi-minute bake | MEDIUM | Only meaningful with the out-of-process runner; kill the child tree (`killTree` already exists in `toolkit/lib/verify.js`); atomic tmp+rename makes a mid-write kill safe; surface "cancelled at stage X" |
| Per-stage durations after completion | Tells the user where time went and what to tune next time | LOW | Derived from stage timestamps |
| Recent searches (cached, no new requests) | Repeated location tweaking is common; cache is already required | LOW | sessionStorage list, click to re-select |
| Hover a result to highlight its bbox on the map | Fast disambiguation without committing | LOW | Second GeoJSON layer, no extra requests |
| Show drawn vs effective rectangle | Honest about integer-metre rounding | LOW | Solid effective rect, dashed drawn rect |
| Warnings block in the result (low coverage, overfill violations, coverageSkipped, clearance drops) | The generator already computes them; hiding them would oversell the world | LOW | Read `buildings` report fields; show non-zero only, with plain-language text |
| Copy summary / generation record as JSON | Feeds agents and issue reports | LOW | Sidecar is already JSON |
| Job record persisted to disk | Survives serve restarts; audit trail | MEDIUM | `.planning/` or a jobs dir inside the repo; state file per job |
| Deploy confirmation showing target world/build and the diff of what will be overwritten | Prevents clobbering the gate build | LOW | List target path + world + mtime |
| Title-flash / notification on job completion | The user will tab away during a multi-minute bake (NN/g: past ~1 minute assume they left) | LOW | `document.title` change; optional Notification API is overkill |
| Keyboard-first bbox editing (arrow keys nudge center/size) | Accessibility and precision | MEDIUM | Numeric inputs already provide the accessible baseline |

### Anti-Features (Commonly Requested, Often Problematic)

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Autocomplete / search-as-you-type | Feels modern | Explicitly forbidden by Nominatim policy; a per-keystroke request storm; will get the app blocked | Explicit submit + result list |
| Auto-retry on geocode failure | "It will work eventually" | Hammering a donated server; policy violation; hides the real error | Show the error; a manual Retry button with a cooldown |
| Reverse-geocoding every map click | Nice address label | Systematic queries are forbidden; 1 rps makes it laggy | Lat/lon readout; forward search only |
| Using the Nominatim result bbox as the world bbox | "It found the place, use its bounds" | A city result is kilometres wide; the game world is a fixed window; huge bakes and unreadable texture | Point = center; size from preset/custom/drag; result bbox only for camera fit |
| Live tile basemap (OSM/MapTiler/OpenFreeMap raster or vector) | Maps should look like maps | Second external host; breaks the one-host check and offline discipline; tracking; a blank canvas is still fully usable with search + graticule + coords | Blank MapLibre style + graticule + scale bar + search list |
| Rendering an unrelated extract as a fake basemap | Something instead of blank | Misleads the user about where they are | Show nothing that is not true; location context comes from the result name |
| Free-form polygon / circle / multiple regions | "I only want this neighbourhood" | The generator, pin contract, and game world are bbox-only; implies clipping semantics that do not exist | Axis-aligned rectangle; adjust W x H |
| Rotated rectangle | Fits a street grid | The generator's world bounds are north-aligned; rotation has no destination | Rotate the map view (temporarily) while drawing if needed |
| Fractional/metre-free sizes, or degrees as the size unit | "Precise" | `--bbox` is `\d+x\d+`; degrees change length with latitude | Integer metres with a live metres readout |
| Unbounded custom sizes | "Any size I want" | Multi-minute-to-hour bakes, texture mush, possible game limits nobody measured | Clamp 400-4000 m with a clear message; presets first |
| Fake percent-done bar / ETA | Reassuring | Stages are not equal cost; a bar that stalls at 99% destroys trust; there is no honest denominator for bake stages | Stage list + elapsed + log tail (UX Tigers/NN-g: never let a bar lie) |
| Cancel button that only hides the UI | Easy to implement | The bake keeps burning CPU and writes files the user thinks were abandoned | Real child-process kill, or no cancel button |
| Auto-retry the whole generation job on failure | "Just make it work" | Creates duplicate dated pins and world dirs; masks a deterministic bug; saturates CPU | Fail with stage + error; manual Retry regenerates deliberately (pins are dated, never overwritten) |
| Parallel generation jobs | Throughput | CPU saturation, active-pin races, two writers in one extract root | One job at a time (409) |
| Client-side bake/generation | "It's just JS" | Needs repo filesystem access, WABT/decode deps, minutes of CPU; the browser tab is the wrong runtime | Job endpoints on `toolkit serve` |
| Accounts / upload / cloud jobs | "Modding platform" | Single local user, copyrighted personal-use assets, no redistribution; adds auth, storage, privacy surface for zero value | Local-only, repo-contained jobs |
| Auto-deploy after generation | One less click | Deploy is a destructive act (overwrites a build); the user must see the census first | Explicit Deploy button after the result |
| Deploying over the gate build by default | "It's the putrajaya build" | Kills the 35-row gate's inputs and the pinned extract contract | Side-by-side build dir; explicit target with confirmation; never touch `builds/putrajaya_test` or the active pin |
| Flipping `active.json` to the new pin for viewer auto-open | Reuses the existing viewer unchanged | Breaks the Putrajaya gate rows (they assert the active pin) and the pinned-extract contract | Viewer `?pin=` parameter or a separate serve mount |
| Live-reloading the viewer during a bake | Feels live | The world dir is written atomically at the end; partial state is not loadable and would race the writer | Open the viewer once the job reports success |
| Persisting job logs only in memory | Simple | A serve restart loses the evidence; the page reload case already needs server state | Persist the job record (differentiator) or explicitly show "job lost" |
| A second basemap/geocoder silently added later | "More resilient" | The network check is the contract; adding Photon/MapTiler as a fallback breaks it | One geocoder, documented; if it must change, change the allowlist deliberately |

## Feature Dependencies

```
Location search (Nominatim)
    └──requires──> 1 rps queue + cache
                        └──requires──> error/cooldown states

Bbox drag + live preview
    └──requires──> degrees<->metres conversion (mirror of toolkit/lib/geo/project.js)
    └──requires──> blank-canvas MapLibre style + graticule + local worker
    └──requires──> pick-mode toggle (dragPan disabled)

Size presets / custom W x H
    └──enhances──> Bbox drag (same rect state)

Generate
    └──requires──> Job endpoint (validated)
                        └──requires──> out-of-process runner
                        └──requires──> stage logging in bake-extract / generate-world
                        └──requires──> repo containment + world-name regex

Progress panel
    └──requires──> Job status endpoint (stage, elapsed, log tail)
    └──enhances──> Cancel (only with out-of-process runner)

Census summary
    └──requires──> pin manifest counts + generation-record sidecar

Auto-open viewer
    └──requires──> viewer pin parameter (does not exist: app.js reads /__extract/active.json only)
    └──conflicts──> flipping active.json (breaks Putrajaya gate rows)

Deploy
    └──requires──> worlds allowlist registration OR reuse of the putrajaya_test world name
    └──conflicts──> builds/putrajaya_test (gate build: must not be overwritten)
    └──conflicts──> the active pin (must not be flipped)

Launch hint
    └──requires──> the deployed build's serve command + ?map= world

Create-page network check
    └──requires──> create.js static scan with a one-host allowlist + negative fixtures
    └──enhances──> runtime browser network smoke

E2E proof (fresh location, boot + drive)
    └──requires──> Deploy target that can boot
    └──requires──> existing verify scenarios (boot/drive)
    └──conflicts──> any change to the 35-row gate inputs
```

### Dependency Notes

- **Search requires the queue/cache:** without it the page violates the policy on the second click; the cache is also the "recent searches" feature.
- **Preview requires the degrees/metres mirror:** the conversion must match `toolkit/lib/geo/project.js` or the drawn rect and the baked pin disagree; add a check that deep-equals the mirrored constants (the viewer's `WIDTH_TABLE_VIEWER` precedent).
- **Generate requires stage instrumentation:** the UI cannot show `stage`, `elapsed`, `log tail` from a verb that emits one JSON line at the end; either add stage callbacks/log lines or group progress at verb boundaries. Decide in the phase, not in the UI.
- **Auto-open conflicts with `active.json`:** the viewer is single-pin by contract; a `?pin=` parameter is additive and keeps the gate untouched.
- **Deploy conflicts with the gate build:** this is the key roadmap decision. Options: (a) deploy the fresh world into a new build dir using the existing `putrajaya_test` world name (no title/routing changes; launch `toolkit serve builds/<fresh>` and `?map=putrajaya_test`), (b) register a fourth world (routing splice + title card + allowlist + checks), or (c) overwrite `builds/putrajaya_test` and restore it afterwards (rejected: fragile and dishonest). Research recommends (a) for v2.2 and records (b) as the future proper path.
- **Cancel depends on the runner:** in-process cancellation is impossible mid-bake; only a child-process kill is honest.

## MVP Definition

### Launch With (v2.2)

- [ ] Manual place search with 1 rps queue, cache, attribution, cooldown and empty/error states
- [ ] Disambiguated result list (display name + type) and click-to-center with fit-bounds
- [ ] Raw lat/lon entry as the always-available fallback
- [ ] Pick-mode drag rectangle, click-to-recenter, clear, live effective-rect preview, W x H metres readout
- [ ] Presets 800x800 and 2400x2000 + validated custom integer W x H
- [ ] Validated job endpoints (`/__jobs`) with fixed argv, containment, world-name regex, one job at a time
- [ ] Stage progress with elapsed time and log tail, surviving page reload
- [ ] Census summary with a prominent, honest fallback-height share
- [ ] Auto-open viewer on the new pin (requires the viewer pin parameter)
- [ ] Explicit one-click deploy to a non-gate build + launch hint
- [ ] Create-page network scan (one host), job-endpoint negatives, progress evidence
- [ ] One fresh-location E2E boot + drive proof; 35-row gate still green

### Add After Validation (v2.2.x)

- [ ] Resizable rectangle handles (Terra Draw select mode) once the basic drag ships
- [ ] Cancel running job with real child-process kill
- [ ] Per-stage durations + persisted job records
- [ ] Result hover-highlight on the map
- [ ] Recent searches surface
- [ ] Runtime browser network smoke in addition to the static scan

### Future Consideration (v3+)

- [ ] Fourth-world registration (routing splice, title card, allowlist) so arbitrary world names are first-class
- [ ] Polygon / multi-region picking (only if the generator and game contract ever support it)
- [ ] A vendored offline world outline for picker context
- [ ] Job queue with history and re-run
- [ ] Shareable world links / metadata editing (name, author, description) if redistribution is ever in scope

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| Search + result disambiguation | HIGH | LOW-MEDIUM | P1 |
| Rate-limited cached geocoder client | HIGH | MEDIUM | P1 |
| Lat/lon inputs | HIGH | LOW | P1 |
| Drag rectangle + live preview | HIGH | MEDIUM | P1 |
| Presets + custom size | HIGH | LOW | P1 |
| Validated job endpoint + runner | HIGH | HIGH | P1 |
| Stage progress + log tail | HIGH | MEDIUM | P1 |
| Census summary with fallback share | HIGH | LOW | P1 |
| Auto-open viewer (pin param) | MEDIUM | MEDIUM | P1 |
| Deploy to non-gate build + hint | HIGH | MEDIUM | P1 |
| Create-page network scan | HIGH (contract) | MEDIUM | P1 |
| Job validation negatives | HIGH (security) | MEDIUM | P1 |
| E2E boot + drive proof | HIGH (acceptance) | HIGH | P1 |
| Resizable handles | MEDIUM | HIGH | P2 |
| Cancel job | MEDIUM | MEDIUM | P2 |
| Per-stage durations / persisted jobs | MEDIUM | LOW-MEDIUM | P2 |
| Runtime network smoke | MEDIUM | MEDIUM | P2 |
| Hover highlight | LOW | LOW | P3 |
| Recent searches | LOW | LOW | P3 |
| Drawn-vs-effective rect | LOW | LOW | P3 |

## Competitor Feature Analysis

| Feature | Blosm (Blender OSM addon) | Overpass Turbo / bboxfinder | MapLibre + Terra Draw ecosystem | Our Approach |
|---------|---------------------------|----------------------------|--------------------------------|--------------|
| Location input | Place-name selection opens a browser extent page; coordinates pasted back into Blender | Bbox from map view or drawn box; no place search | Nominatim geocoder example (browser fetch, no rate limiting) | Inline search + result list + lat/lon, policy-compliant and rate-limited |
| Region selection | Map extent picker (rectangle) | Drag rectangle, copy coordinates | Terra Draw rectangle (click-drag or click-move, editable) | Native drag pick mode with live effective rect; handles deferred |
| Size control | Implicit from the drawn extent | Implicit from the drawn extent | Free-form geometry | Explicit W x H presets/custom, because the game world is a fixed-size window |
| Progress | Blender console output during import | Query running indicator with abort | Not applicable (library) | Stage list + elapsed + log tail + (later) real cancel |
| Result summary | Imported object stats in Blender | Raw OSM element counts | Not applicable | Census with height-source honesty, spawn, hashes, warnings |
| Output destination | Blender scene | Raw OSM export | GeoJSON | Drivable game world + viewer preview + deploy |

Notes: Blosm's browser-picker-plus-paste flow is the closest analog to our search/pick step and validates the split between "pick on a map" and "import in the tool". Overpass Turbo and bboxfinder validate drag-rect plus coordinate readout as the familiar interaction. The MapLibre examples are the authoritative implementation patterns for geocoding, box selection and rectangle drawing.

## Open Questions for the Roadmap

1. **Deploy target:** reuse the `putrajaya_test` world name in a fresh build dir (recommended) vs register a fourth world vs overwrite-and-restore (rejected). This decides the E2E proof shape and the launch hint.
2. **Viewer hand-off:** add `?pin=` to the viewer vs a second serve mount; both must leave `active.json` and the gate untouched.
3. **Progress granularity:** instrument the verbs with stage events vs group at verb boundaries. The milestone's "stage-level" wording suggests verb-internal stages for the bake.
4. **Cancel:** in or out of v2.2. Only honest if the runner is a child process.
5. **Custom size bounds:** adopt 400-4000 m with warnings, or a narrower measured envelope around the two proven presets.

## Sources

- Nominatim Usage Policy (OSMF, official): <https://operations.osmfoundation.org/policies/nominatim/> — HIGH
- Nominatim Search API docs (official): <https://nominatim.org/release-docs/latest/api/Search/> — HIGH
- MDN Forbidden request header (User-Agent note, Chromium bug 571722): <https://developer.mozilla.org/en-US/docs/Glossary/Forbidden_request_header> — HIGH
- MapLibre GL JS example "Geocode with Nominatim": <https://maplibre.org/maplibre-gl-js/docs/examples/geocode-with-nominatim/> — HIGH
- MapLibre GL JS example "Select features with boxZoomEnd callback": <https://maplibre.org/maplibre-gl-js/docs/examples/select-features-with-boxzoomend-callback/> — HIGH
- MapLibre GL JS example "Draw geometries with terra-draw": <https://maplibre.org/maplibre-gl-js/docs/examples/draw-geometries-with-terra-draw/> — HIGH
- Terra Draw modes guide (rectangle `drawInteraction`): <https://github.com/JamesLMilner/terra-draw/blob/main/guides/4.MODES.md> — HIGH
- Blosm documentation (place selection + paste coordinates): <https://github.com/vvoovv/blosm/wiki/Documentation> — MEDIUM
- NN/g "Designing for Long Waits and Interruptions": <https://www.nngroup.com/articles/designing-for-waits-and-interruptions/> — MEDIUM
- UX Tigers "Progress Indicators Ease the Wait": <https://www.uxtigers.com/post/progress-indicators> — MEDIUM
- Fiber blog "Localhost Is Not a Boundary: DNS Rebinding and Host Authorization": <https://docs.gofiber.io/blog/fiber-v3-dns-rebinding-host-authorization/> and HackTricks CORS bypass notes: <https://hacktricks.wiki/en/pentesting-web/cors-bypass.html> — MEDIUM (grounds Host/Origin/JSON-content-type checks on local exec endpoints)
- Local code evidence: `toolkit/lib/bake-extract.js` (stages, network confinement), `toolkit/lib/generate-world.js` (stages, `--bbox` integer regex, report), `toolkit/lib/geo/project.js` (`metresPerDegree`), `toolkit/lib/serve.js` (mounts, document whitelist), `toolkit/viewer/app.js` (active.json-only pin, honestyPct), `toolkit/lib/worlds.js`, `tools/run-verify-gate.js`, `tools/patch-worlds.js`, `tools/check-viewer.js` (network scan pattern) — HIGH

---

*Feature research for: v2.2 Creation Tool UI*
*Researched: 2026-12-09*
