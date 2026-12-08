# Stack Research

**Domain:** v2.2 Creation Tool UI — location pick + dev job endpoints on the existing Threejs-Punk Ampang toolkit
**Researched:** 2026-12-09
**Confidence:** HIGH for repo facts and the MapLibre API (verified against the vendored source); HIGH for job mechanics (Node built-ins only); MEDIUM for Nominatim operational behaviour (policy read + CORS measured, Referer acceptance unverified)

## Verdict

**Zero new npm dependencies.** Everything the creation tool needs is already in the tree:

| Capability | Existing asset | Status |
|---|---|---|
| Map surface | vendored `maplibre-gl` 6.21.0 (`toolkit/viewer/vendor/maplibre-gl.mjs`, SHA-pinned in `tools/check-viewer.js`) | reuse as-is |
| HTTP server | `node:http` in `toolkit/lib/serve.js` (already long-running, already handles URL decode/normalise) | extend with `/__jobs` routes |
| Process spawn | `node:child_process.spawn` (Node v26.13.1) | fixed-argv spawn of `toolkit/index.js` verbs |
| Job ids | `node:crypto.randomUUID` | built in |
| Body parsing | hand-rolled `req.on('data')` with a size cap | built in |
| Geocoding | Nominatim public API over `fetch` (browser) | no package; endpoint constant |
| Validation | hand-rolled validators (house style); existing `zod ^4.6.7` is available but not needed | no change |

`package.json` today has exactly one runtime dependency (`zod ^4.6.7`) and dev-only tooling (`playwright-core ^1.65.1`, `sharp 0.35.5`, `pbf 5.2.1`, `@mapbox/vector-tile 3.0.0`, `@gltf-transform/*`, `forma-3d 0.4.2`, `ktx2tools`, `meshoptimizer`). Nothing in this milestone justifies touching that list.

## Recommended Stack

### Core Technologies

| Technology | Version | Purpose | Why |
|---|---|---|---|
| `node:http` (existing `toolkit/lib/serve.js`) | Node v26.13.1 | Serves the create page and hosts the dev job endpoints | Already the project's server; already handles URL decoding, NUL rejection, posix normalisation and the `/__viewer/` + `/__extract/` mounts (`serve.js:205-221, 271-338`). Adding routes is a contained change, not a new service |
| vendored `maplibre-gl` | 6.21.0 (SHA-pinned) | Create page pick surface: center marker, drag rectangle, search-result markers | Already vendored and checked (`tools/check-viewer.js:85-89`); the ESM build exports `Map`, `Marker`, `LngLat`, `NavigationControl`, `AttributionControl`, `setWorkerUrl` (verified token-by-token in `maplibre-gl.mjs`) |
| Nominatim (`nominatim.openstreetmap.org`) | public service, no pin | Place-name search only | Free, ODbL, CORS-enabled (measured `access-control-allow-origin: *`), and the milestone already scopes the create page to this one host. No API key, no SDK |
| `node:child_process` | Node v26.13.1 | Run `toolkit/index.js` verbs for bake / generate / deploy | Keeps the job runner thin: the CLI verbs stay the single implementation of each stage and keep their "exactly one JSON on stdout" contract |

### Supporting Libraries

| Library | Version | Purpose | When to Use |
|---|---|---|---|
| — (none new) | — | — | The whole milestone is doable with `node:http`, `node:fs`, `node:path`, `node:crypto`, `node:child_process` and the vendored MapLibre |
| `playwright-core` (existing dev dep) | `^1.65.1` | Headless check of the create page / job flow if the check needs a real browser | Reuse the established CDP/Playwright verification pattern; no new browser tooling |

### Development Tools

| Tool | Purpose | Notes |
|---|---|---|
| `node toolkit/index.js serve <dir> --jobs` | Dev server with the creation endpoints | New boolean flag (add to `verbs.serve` in `toolkit/index.js:155-163`). Off by default so the stateless serve contract and its checks are untouched |
| `tools/check-*.js` house pattern | New `check-create` / `check-jobs` scripts | Exit 0/1/2, single JSON verdict, self-check with negative fixtures (see `check-viewer.js` header) |

## Installation

```bash
# No new packages.
npm ci   # only to restore the existing tree on a fresh clone
```

## Decision 1 — Nominatim: direct browser call (primary) with a proxy fallback

**Recommendation: call Nominatim directly from `create.js` for v2.2**, matching the milestone's stated check ("its own check permits exactly one external host"). A server-side proxy is the recorded fallback (see below) if Nominatim rejects localhost referers.

### What the usage policy requires (read 2026-12-09, operations.osmfoundation.org/policies/nominatim/)

- **Max 1 request/second** (hard), per application across all users.
- **Valid HTTP Referer or User-Agent identifying the application**; stock library User-Agents are not acceptable.
- **Attribution** displayed, data ODbL.
- **No autocomplete** (search-as-you-type is explicitly forbidden), no systematic queries / grid reverse geocoding, no bulk use.
- **Proxy + caching recommended** ("if at all possible"), and the app must be able to switch the service without a software update.
- Repeated identical queries may be treated as faulty and blocked → cache.

### Browser reality

| Constraint | Browser fact | Consequence |
|---|---|---|
| User-Agent | Cannot be set from `fetch`; browser UA is stock | Identification falls to the Referer |
| Referer | Chrome/Edge default `strict-origin-when-cross-origin` sends only the origin, e.g. `http://localhost:8766/` from `/__viewer/create.html` | Present but weak identification; unverified whether Nominatim accepts a localhost origin |
| CORS | Measured 2026-12-09: `GET https://nominatim.openstreetmap.org/search?...` with `Origin: http://localhost:8766` returns `access-control-allow-origin: *` | Direct fetch from the page works; no preflight needed for a plain GET |
| Rate limit | Only enforceable client-side | Must be implemented deliberately (below) |
| Caching | In-memory `Map`, optionally `sessionStorage` | Fine for one user |

### Acceptable request shape (direct)

```js
// one search per explicit submit (Enter or button) — never on input/keystroke
const url = 'https://nominatim.openstreetmap.org/search?'
  + new URLSearchParams({
      q: query,                 // place name only, no personal data
      format: 'jsonv2',
      limit: '5',
      addressdetails: '0',
      // optional bias to what the map currently shows:
      // viewbox: [west, south, east, north].join(','),
      // bounded: '0',
    });
```

Response fields used: `display_name`, `lat`, `lon`, `boundingbox` (strings `[south, north, west, east]`), `type`, `place_id`.
Client rules: single in-flight request; ≥ 1100 ms since the previous request; disable the search button while in flight; cache normalised query → results; display "Search by Nominatim · © OpenStreetMap contributors (ODbL)" near the results.

### Proxy fallback (recorded, not scoped)

`GET /__geocode?q=…` on `toolkit serve` → server `fetch` with an identifying UA (`cyber-ampunk-toolkit/0.1 (personal modding)`), a 1 req/s global throttle and an in-memory/persisted cache. Pros: compliant identification, caching, switchable endpoint, page stays zero-network, and it is testable by stubbing `fetch`. Cons: extra route/state, and it contradicts the milestone's "one external host in the page" check. **Trigger to switch:** Nominatim returns 403/blocked for localhost referers, or the roadmap decides the page must stay zero-network.

> Attribution note for the check: ODbL attribution usually links to `openstreetmap.org/copyright`, which is a second host. Either allow that link explicitly in the create-page check (like `check-viewer`'s attribution allowlist) or render attribution as plain text.

## Decision 2 — Draw-bbox: plain MapLibre events + a GeoJSON rectangle layer

**Recommendation: no draw plugin.** One rectangle does not justify a dependency, and none of the draw plugins is validated against the vendored 6.21.0 build.

### Zero-dep design (all APIs verified present in the vendored ESM)

1. Keep the create map **north-up, pitch 0** (`pitch: 0, bearing: 0, maxPitch: 0`). Only then is a screen rectangle a north-aligned lon/lat bbox.
2. Style = background layer only (`{version: 8, sources: {}, layers: [{id: 'bg', type: 'background', …}]}`). There is no basemap: OSM raster tiles would be a second external host, which the milestone forbids and the offline constraint discourages. The pick surface is a blank canvas + markers + rectangle.
3. Rectangle = GeoJSON source `bbox` + `fill` layer (opacity ~0.12) + `line` layer (dashed); update with `map.getSource('bbox').setData(feature)`.
4. Drag:
   - `mousedown` (button 0): record `e.point`, `map.dragPan.disable()`, cursor `crosshair`
   - `mousemove`: `setData` from `map.unproject` on the two corners, min/max normalised
   - `mouseup`: `map.dragPan.enable()`, commit bbox
   - treat < 4 px movement as a click (set center) rather than a bbox
5. Search results: `new Marker().setLngLat([lon, lat]).addTo(map)` (Marker is exported); clicking a result recenters.
6. Live preview readout: west/south/east/north plus W×H metres using a **mirrored** `metresPerDegree` (same PROBE-mirror law as `WIDTH_TABLE_VIEWER` in `app.js:29-43`) asserted equal to `toolkit/lib/geo/project.js:11-15` by the check.

### Why not MapLibre's built-in BoxZoom

`boxzoomend` exists in 6.21.0, but the event carries only `{originalEvent}` (verified in the vendored source); the bounds are computed inside the handler and not exposed. It is also shift-drag-only and zooms as a side effect. Plain mouse events give the bbox directly and keep the map still.

### Why not a draw plugin

| Plugin | Why not now |
|---|---|
| `@mapbox/mapbox-gl-draw` | Mapbox-flavoured legacy, CSS/control bundle for one shape; compatibility with 6.21.0 unverified |
| `@watergis/maplibre-gl-draw` | Wrapper over the above; same cost |
| `terra-draw` | Newer and modular, but still a new dependency + adapters for a single rectangle |

If a later milestone needs multiple editable polygons, revisit `terra-draw`.

## Decision 3 — Job endpoints: plain `node:http` + `spawn` + polling

### Routes (dev-only; only when `serve --jobs` is on)

| Method + path | Body / response | Purpose |
|---|---|---|
| `POST /__jobs` | `{ world, center: {lat, lon}, bbox: {w, h} }` → `201 {id}` | Start bake → generate |
| `GET /__jobs/<id>` | `{ id, stage, status, startedAt, elapsedMs, stages: [...], logTail: [...], result? }` | Poll progress |
| `GET /__jobs` | list of recent jobs | Optional |
| `POST /__jobs/<id>/deploy` | `{}` → `202` | One-click deploy stage |
| `DELETE /__jobs/<id>` | cancel (kills child) | Optional |

### Mechanics

- **Routing:** branch on the already-normalised `p` inside the `http.createServer` handler before the viewer mounts; check `req.method` explicitly (the server is GET-only today).
- **Body limit:** 16 KiB cap, `413` on exceed, `415` without `application/json`, `400` on bad JSON; destroy the request after the cap.
- **Registry:** `const jobs = new Map()` in the `serve()` closure (not process-global across servers); job = `{ id: crypto.randomUUID(), status, stage, stages, startedAt, logTail, result, error, child }`. Keep the last ~20 finished jobs.
- **Spawn:** `spawn(process.execPath, [toolkitIndex, verb, ...fixedArgv], { cwd: REPO, shell: false, windowsHide: true })`. `process.execPath` avoids PATH ambiguity; `shell:false` forbids interpolation; the argv array is constructed by the server from validated values (`Number(lat).toFixed(6)`, `Number(w).toFixed(0)`), never concatenated request strings.
- **Fixed argv per stage:**
  - bake: `bake-extract --center <lat,lon> --bbox <WxH> --out mods/<world>/extract`
  - generate: `generate-world --pin mods/<world>/extract --out mods/<world>/overlay/maps/<world>` (explicit `--pin` so the mutable `active.json` pointer cannot race)
  - deploy: `deploy …` (see integration seams)
- **Progress:** stage transitions come from child lifecycle (spawn → exit code), never from parsing logs. `stdout` is the verb's single JSON (parse on close); `stderr` lines go into a ring buffer (last ~40 lines / 8 KB) exposed as `logTail` for display only. Optional regex hints can decorate the tail but must not be load-bearing.
- **Polling:** the page polls `GET /__jobs/<id>` every 1 s and stops on `ok|failed|cancelled`. No SSE/WebSocket needed for a multi-minute local job.
- **Concurrency:** one active job at a time (`409` while running) — each bake is minutes of CPU/network and concurrent bakes would contend on the same pin pointer.
- **Lifecycle:** kill the active child on server close/SIGINT (`server.on('close')` + `process.on('SIGINT')`); on Windows a wrapper child (osmium) may outlive `kill()`, so surface that as a known dev-only limitation or use a process-group kill when cancelling.
- **Security (this endpoint spawns processes):**
  - gate behind `--jobs`; when on, bind/accept loopback only (`Host` header `localhost|127.0.0.1|[::1]`) and reject a mismatched `Origin`;
  - world-name regex `^[a-z][a-z0-9_]{1,31}$` then server-side path join; realpath containment under the repo;
  - no CORS headers on `/__jobs` (cross-origin JS cannot read responses; `Content-Type: application/json` forces a preflight the server never approves);
  - `--out` is always server-derived, never echoed from the body;
  - responses expose derived paths and census only.

### Why this shape

| Option | Why rejected |
|---|---|
| WebSocket / SSE | Long-lived connections and extra cleanup for a 3-state job; polling is trivial and survives page reload |
| Worker threads | The work is a CLI process with its own JSON contract and possible osmium subprocess; `spawn` isolates it and captures stdout cleanly |
| Job store on disk / SQLite | Dev-only session state; in-memory `Map` is enough and adds no dependency |
| A queue library | One job at a time |

## What NOT to Add

| Avoid | Why | Use Instead |
|---|---|---|
| Express / Fastify / Hono / Koa | `node:http` is already the server; a framework adds a dependency and a second routing style | Extend the existing handler in `serve.js` |
| React / Vue / Svelte / Vite / esbuild | The viewer is plain ES modules served statically; a build step would break the "serve the source tree" contract | `create.html` + `create.js` ES module |
| `@mapbox/mapbox-gl-draw` / `@watergis/maplibre-gl-draw` / `terra-draw` | New deps for one rectangle; none validated against 6.21.0 | Plain mouse events + GeoJSON layer |
| `ws` / `socket.io` / SSE | Unnecessary for a 1 s poll | `GET /__jobs/<id>` |
| `bullmq` / `p-queue` / job framework | Single-user, single job | In-memory `Map` |
| Keyed geocoders (Mapbox Search, Google Places, HERE) and geocoder SDKs (`mapbox-gl-geocoder`, `@mapbox/search-js`) | API keys, new external hosts, against the milestone's one-host rule | Nominatim via plain `fetch` |
| `node-fetch` / `axios` | Node v26 has global `fetch` | Built-in `fetch` (proxy fallback only) |
| Electron / Tauri / desktop wrapper | The tool is a served local page | Browser tab |
| Basemap tile providers (OSM raster, OpenFreeMap tiles) in the create page | A second external host; the picking surface does not need a basemap | Blank background + rectangle + markers |
| A test framework (`vitest`, `jest`) | House style is `tools/check-*.js` with JSON verdicts | Extend the check pattern |
| `zod` for the job body | Available, but the server keeps hand-rolled validators and the JSON shape is three fields | Plain validators |

## Integration Seams Found in the Repo

| Seam | Evidence | Consequence for v2.2 |
|---|---|---|
| Viewer mount | `serve.js:217-221` maps `/__viewer/` → `toolkit/viewer` | `create.html`/`create.js` are served automatically at `/__viewer/create.html` |
| Serve is GET-only, no body handling | `serve.js:271-392` | Job routes are a new method-aware branch; jobs off by default keeps the serve contract check green |
| Host defaults to all interfaces | `serve.js:252` (`host = hostArg || ''`) | With `--jobs` on, enforce loopback or refuse to start otherwise |
| Existing viewer check scans only `app.js` + `index.html` | `tools/check-viewer.js:1061-1081` | The create page needs its own check; the viewer's zero-network scope stays untouched |
| `/__extract/` is a fixed mount to `mods/putrajaya_test/extract`, allowlisted to `active.json` + `<pin>/features.geojson` | `serve.js:220, 326-328` | Auto-opening a fresh pin in the viewer needs either writing it under that tree or parameterising the mount |
| World allowlist is frozen | `toolkit/lib/worlds.js:7` | A newly created world id must fit the allowlist (or reuse an existing id); this is a toolkit change, not a dependency |
| Deploy is hardcoded for the three-world build | `toolkit/lib/deploy.js:339-393` (`genTree = mods/putrajaya_test/overlay/maps/putrajaya_test`) | One-click deploy of a new world needs a deploy-path decision (generic `deploy --map <world>` vs extending `deployThreeWorld`) |
| Mirrored constants pattern | `toolkit/viewer/app.js:29-43` vs `toolkit/lib/geo/widths.js` | The bbox preview's metres-per-degree mirror must be asserted equal to `toolkit/lib/geo/project.js:11-15` |
| Toolkit arg parsing | `toolkit/index.js:15-25` (`FLAGS_WITH_VALUE`), `155-163` (`serve` verb) | `--jobs` is a boolean flag (no `FLAGS_WITH_VALUE` entry); pass it through to `serve()` |

## Version Compatibility

| Component | Version | Notes |
|---|---|---|
| Node.js | v26.13.1 (installed) | Global `fetch`, `crypto.randomUUID`, `child_process.spawn` all built in; `package.json` declares no `engines` |
| `maplibre-gl` | 6.21.0 (vendored) | Exports and handler properties verified in the vendored ESM; no draw plugin is validated against it |
| `zod` | `^4.6.7` (existing) | Optional, not needed for this milestone |
| `playwright-core` | `^1.65.1` (existing) | Reusable for a browser check of the create page |
| Nominatim | public service, unpinned | No version; the endpoint must be a single switchable constant, and behaviour (CORS, referer acceptance) can change without notice |

## Stack Patterns by Variant

**If Nominatim blocks localhost referers:** move the geocode call behind `/__geocode` on `toolkit serve` (global `fetch`, identifying UA, 1 req/s throttle, cache); the create page keeps the same UI and the check flips to "page zero-network, server one-host".

**If the bbox must support rotated/pitched views:** keep a north-up pitch-0 pick map; otherwise a screen rectangle is not a geographic bbox.

**If jobs must survive a server restart:** don't persist; re-run the job. Multi-minute bakes are idempotent into dated pins.

**If more than one shape needs editing later:** revisit `terra-draw` instead of extending the hand-rolled interaction.

## Sources

- `https://operations.osmfoundation.org/policies/nominatim/` — Nominatim Usage Policy (read 2026-12-09; rate limit, Referer/UA, attribution, no-autocomplete, proxy/cache recommendations)
- `https://nominatim.openstreetmap.org/search?...` — live probe 2026-12-09: `access-control-allow-origin: *`; `jsonv2` response fields `lat`, `lon`, `boundingbox`, `display_name`, `licence` (HIGH confidence, measured)
- `toolkit/viewer/vendor/maplibre-gl.mjs` (6.21.0) — verified exports (`Map`, `Marker`, `LngLat`, `Popup`, `NavigationControl`, `AttributionControl`, `setWorkerUrl`) and handler properties (`dragPan`, `boxZoom`), `boxzoomend` payload contains only `originalEvent` (HIGH confidence, vendored source)
- `toolkit/lib/serve.js`, `toolkit/index.js`, `toolkit/lib/generate-world.js`, `toolkit/lib/bake-extract.js`, `toolkit/lib/deploy.js`, `toolkit/lib/worlds.js`, `toolkit/lib/geo/project.js`, `tools/check-viewer.js`, `package.json` (repo read)
- `.planning/PROJECT.md` — v2.2 milestone scope and constraints

---
*Stack research for: v2.2 Creation Tool UI*
*Researched: 2026-12-09*
