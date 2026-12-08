# Architecture Research: v2.2 Creation Tool UI

**Domain:** Modding toolkit / local dev UI for a captured WebGPU game
**Researched:** 2026-12-09
**Confidence:** HIGH on everything read from this repo (file:line cited); MEDIUM on Nominatim browser behaviour (policy itself HIGH, official); LOW/unknown where marked.

This document focuses only on how the new v2.2 features integrate with the existing architecture. All claims about existing behaviour were read from the code in this workspace, not assumed.

---

## 1. Ground truth: the contracts the new work must not break

| Contract | Where it lives | What it actually enforces |
|---|---|---|
| Stateless path-only serve | `toolkit/lib/serve.js:1-11` (header), `:271-392` | No world state influences path→file mapping. `?map=` is only a document-request whitelist (`:359-366`); no path rewriting exists. |
| Immutable viewer mounts | `serve.js:218-221`, `:304-338` | `/__viewer/` → `toolkit/viewer/`, `/__extract/` → `mods/putrajaya_test/extract/`. Per-mount lexical **and** realpath containment → 403. Extract mount allowlist: only `active.json` and `<pin>/features.geojson` (`:326-328`). |
| Document classification | `serve.js:229-233`, `:346-366` | Extension-based (`''`, `.html`, `.htm`) after posix normalisation. Anything extensionless is a "document" and goes through the `?map=` whitelist before the file read. |
| Retired-token check | `toolkit/lib/serve-contract.js:145-163`, marker at `:360-363` | Only two tokens are forbidden in `serve.js` code (comments stripped): `\bactiveMap\b` and `/__map/`. `serveHasNoMapState` is the gate marker. |
| Single world list | `toolkit/lib/worlds.js:7` | `WORLDS = ['metro','ampang','putrajaya_test']`, frozen; consumed by serve, deploy, verify, title-layout check. |
| Verify world gate | `toolkit/lib/verify.js:2678-2681` | `--map-name` outside `WORLDS` is rejected. A generated world can only be boot-verified under one of the three existing names. |
| Verify spawns its own server | `verify.js:2762` | `node toolkit/index.js serve <dir> --port <p> [--probe]`. Any new serve flag must default off or this argv is unaffected. |
| Generator containment | `toolkit/lib/generate-world.js:911-918` (`insideRepo`), `:979-990` (out + sidecar), `:997-1009` (`--pin`) | `insideRepo` is necessary but **not** sufficient: it allows `captures/live`, `mods/putrajaya_test`, anything in the repo. Out basename becomes `map.json.name` (`:980`, `:1072`). Sidecar goes to `<parent-of-maps>/generation-record.json` (`:985-987`). |
| Bake containment + atomic write | `toolkit/lib/bake-extract.js:2472-2475`, `:1546-1686` | `--out` inside repo. Pin dir written as `<pin>.tmp-*` → rename → **`active.json` renamed last** (`:1684-1686`). A bake always moves the active pointer of its out root. |
| PBF leg | `bake-extract.js:2103-2115`, `:2181` | `spawnSync('osmium', …)` inside the verb; default PBF file is `malaysia-singapore-brunei-latest.osm.pbf` downloaded into the out dir unless `--pbf-file` is supplied. |
| Three-world deploy | `toolkit/lib/deploy.js:339-434` | Generated tree is **hard-coded** to `mods/putrajaya_test/overlay/maps/putrajaya_test` (`:347`), name-asserted per tree (`:350-376`) and re-asserted after assembly (`:398-405`). `deployThreeWorld` is exported (`:567`). |
| Viewer zero-network scan | `tools/check-viewer.js:706-709`, `:1061-1081` | Reads **exactly two first-party files**: `toolkit/viewer/app.js` and `toolkit/viewer/index.html`. Vendor dist is hash-pinned instead (`:85-89`, `:681-702`). Fetch args must resolve under `/__`; a template pin URL must start with `/__extract/${` (`:311-371`). Attribution URL allowed exactly once, inside `customAttribution` (`:378-397`). |
| Fresh-pin parity | `check-viewer.js:610-679` | Reads `mods/putrajaya_test/extract/active.json` and requires the active pin to match the historical Phase-14 pin semantically. **Any new active pin fails this check.** |
| Bake offline scan | `tools/check-bake-extract.js:843-883` | Bans `@mapbox/vector-tile`, `from 'pbf'` forms and `https://tiles.openfreemap.org/planet` from **every** `toolkit/lib/**/*.js` and **every** `tools/check-*.js` (raw text, comments included) except `bake-extract.js` itself. |
| Putrajaya world lock | `tools/check-putrajaya-world.js:85-92`, `:99-113`, `:157-165`, `:624-661` | Hard-locked SHA-256 of the Putrajaya `map.json/landuse/minimap`, sidecar path, spawn, census; exactly 3 title cards; seven allowlist touchpoints must not carry a `['metro','ampang']` literal; `serve.js` must still contain `/__viewer/`. |
| Parity lock | `tools/check-parity.js:39`, `:342-352` | Serves the build and compares `/__extract/active.json` + features with the on-disk Putrajaya pin. |
| CLI stdout purity | `toolkit/index.js:1-4`, `toolkit/lib/output.js:3-12` | One JSON object on stdout per invocation; all progress (`log()`) goes to stderr. |
| Gate rows | `tools/run-verify-gate.js:42-108` | CDP rows (`<build>/<label>`) and `check/<name>` rows with `expectJson`; a printed PASS without a parseable verdict is not a pass. |

**Consequence that shapes everything below:** the Putrajaya extract pointer, the Putrajaya world tree, and the viewer's scanned files are all *locked by existing checks*. The v2.2 flow must write its outputs somewhere else, or the "existing Putrajaya gate rows stay green" requirement fails the moment a new location is baked.

---

## 2. System overview (target)

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Browser                                                                  │
│  ┌────────────────────────┐        ┌──────────────────────────────────┐  │
│  │ /__viewer/ (unchanged) │        │ /__viewer/create.html + create.js│  │
│  │ MapLibre, zero network │        │ MapLibre (same vendor), bbox draw │  │
│  └───────────┬────────────┘        │  └─ search → nominatim.openstreetmap│  │
│              │                     │  └─ create/deploy → /__jobs/*     │  │
│              │                     └───────────────┬──────────────────┘  │
└──────────────┼─────────────────────────────────────┼─────────────────────┘
               │ GET static                          │ POST/GET JSON
┌──────────────▼─────────────────────────────────────▼─────────────────────┐
│ toolkit serve (Node http, one process)                                   │
│  ├─ stateless path→file mapper (UNCHANGED for GETs)                       │
│  ├─ viewer mounts: /__viewer/, /__extract/ (+ optional creation root)     │
│  └─ dev-only job routes /__jobs/*  (only with --jobs, loopback only)      │
│       └─ job registry (in-memory) → spawn child processes:               │
│            node toolkit/index.js bake-extract …                          │
│            node toolkit/index.js generate-world …                        │
│            node toolkit/index.js deploy … --from-world …                 │
│                 │            │             │                             │
│                 ▼            ▼             ▼                             │
│         mods/creation/extract  mods/creation/overlay/maps/<world>        │
│         (own active.json)      (+ generation-record.json)                │
│                              builds/<dev-build> (deploy target)          │
└──────────────────────────────────────────────────────────────────────────┘
```

The point of the picture: the new write path is **beside** the locked Putrajaya path, not through it.

---

## 3. Integration point 1 — where POST /__jobs/* goes in `serve.js`

### Exact insertion point

Insert **after the viewer-mount loop (`serve.js:338`) and before the document resolution block (`serve.js:346`)**:

```js
// Dev-only job API (--jobs). Intercepted before document classification:
// /__jobs/<id> is extensionless, so the document branch would otherwise
// treat it as a shell spelling and 404 after the ?map= whitelist.
if (jobsOn && (p === '/__jobs' || p.startsWith('/__jobs/'))) {
  jobs.handle(req, res, p, urlObj);   // always writes a response; never falls through
  return;
}
```

Why exactly there:

- **Before `:346`** is mandatory. `isDocumentPath('/__jobs/create')` returns `true` (no extension), so a later branch would apply the `?map=` whitelist (harmless) and then `fs.readFile(<root>/__jobs/create)` → 404. It would also mean a `?map=bogus` query on a job URL returns 400 for the wrong reason.
- **After the mount loop** keeps mount semantics untouched and means a normalised `/__jobs/../__viewer/app.js` still resolves as a mount request (normalisation happens at `:293` before anything).
- **No interaction with `WORLDS_SET`**: the job branch never reads `?map=` and never influences document classification.
- `serve.js` currently never inspects `req.method`. The job branch introduces method semantics **only under `/__jobs`**; every other path keeps behaving exactly as today (a POST to `/index.html` today is served like a GET; leave that alone).

### Route table (suggested)

| Method + path | Behaviour |
|---|---|
| `POST /__jobs` | Validate JSON body; create job; `202 {id, kind, state:'queued'}` + `Location: /__jobs/<id>` |
| `GET /__jobs` | `200 {jobs:[…]}` (id, kind, state, createdAt, elapsedMs) |
| `GET /__jobs/<id>` | `200` full status (stage, elapsed, logTail, result) or `404` |
| `POST /__jobs/<id>/cancel` | `202` on running/queued, `409` if finished, `404` unknown |
| anything else under `/__jobs` | `404` (or `405` + `Allow`) |

When `--jobs` is off, nothing is registered: `POST /__jobs/x` falls through to the existing document branch and 404s exactly as today.

### What tokens could a job route introduce that `sourceCheck` flags?

`sourceCheck` (`serve-contract.js:145-163`) strips comments with a real scanner and then forbids only:

- `\bactiveMap\b`
- `/__map/`

A `/__jobs/` route matches neither. Concrete rules for the implementation:

1. Never name a variable, field or route `activeMap` (even a job field like `activeMapName` would match `\bactiveMap\b`? No — `\b` after `activeMap` requires a non-word char; `activeMapName` does **not** match because `N` is a word char. Still: avoid the name entirely).
2. Never write the literal `/__map/` in code or in a path join that produces it. A comment is fine (comments are stripped by design: `commentOnly` at `:158` proves the raw text may mention it).
3. Do not add a `['metro','ampang']` array literal to `serve.js` (checked by `check-putrajaya-world.js:647-658`). Use `WORLDS`/`WORLDS_SET`.
4. Keep `/__viewer/` in `serve.js` (checked at `check-putrajaya-world.js:659-660`).

### The stateless contradiction, honestly stated

A job registry **is** process-global mutable state, and pretending otherwise would be dishonest. The precise reconciliation:

- The v2.0 stateless contract (`serve.js:5-11`) is narrower than "no memory": it forbids **request-history-dependent world selection** — the old `activeMap` global meant "which world?" depended on earlier requests. A job registry cannot change what path maps to what file; static resolution stays a pure function of the path.
- Precedent already exists for non-default in-memory serve features: `--probe` composes an entry in memory (`serve.js:260-269`, `:372-383`) and is off by default. `--jobs` follows that pattern: off by default, loopback-only, dev-only.
- The registry must never be consulted by the static branch. Enforce that structurally: the job module is a separate file, the static branch receives no reference to it, and `serve.js` keeps zero `jobs` state outside the route branch closure.
- Extend `serve-contract.js` with two probes: (a) with jobs off, `POST /__jobs` → 404 (no route); (b) with jobs on, the existing document/asset matrix responses are byte-identical and the concurrency probes still pass. That turns "we claim it doesn't affect mapping" into a measured marker.
- Startup JSON: leave it byte-identical when `--jobs` is absent. When present, an enumerable `jobs: { enabled: true, route: '/__jobs' }` is acceptable because it is new opt-in output, but every existing key must keep its order/value.

**Verdict:** a jobs registry does not contradict the *documented* stateless contract, but it does extend the server from "pure static" to "static + dev-only control plane". Record that in the serve header and in PROJECT.md decision log rather than hiding it.

---

## 4. Integration point 2 — job execution

### Spawn shape

```js
const child = spawn(process.execPath,
  [path.join(REPO, 'toolkit', 'index.js'), 'bake-extract', '--center', `${lat},${lon}`,
   '--bbox', `${w}x${h}`, '--out', 'mods/creation/extract'],
  { cwd: REPO, shell: false, windowsHide: true, env: { ...process.env } });
```

Rules:

- `process.execPath`, never the string `node` (matches `verify.js:2762` and `patch-worlds.js:39`).
- `shell: false` (default) and a fixed argv array. **No user string ever occupies a flag position or a path component.**
- Out dirs are derived server-side from constants + the validated world name; `--pin`/`--out` are never taken from the request body.
- Env inherits `PATH` (osmium prerequisite) but nothing user-controlled is added.

### Validation rules (stricter than `insideRepo`)

`insideRepo` (`generate-world.js:911-918`) resolves realpaths and allows anything under the repo, including `captures/live` and `mods/putrajaya_test`. The job layer must add a **root allowlist** on top:

```js
const CREATION_ROOT = path.join(REPO, 'mods', 'creation');
const contained = (p) => {
  const rel = path.relative(fs.realpathSync(CREATION_ROOT), fs.realpathSync(p));
  return !(rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel));
};
```

- `world` must be a member of `WORLDS_SET` (regex `^[a-z][a-z0-9_]{2,31}$` **and** set membership). The regex alone is not enough: `verify.js:2678-2681` and the serve whitelist only accept the three names, and the title shell has exactly three cards (`check-putrajaya-world.js:624-630`). A fourth world needs a splice + shell + worlds.js change and is out of v2.2 scope.
- `out` basename must equal `world` because `generate-world.js:980,1072` writes `map.json.name = basename(out)`, and deploy asserts `map.json.name === directory` (`deploy.js:398-405`).
- `center`: two finite numbers, lat ∈ [-90, 90], lon ∈ [-180, 180] (mirror `bake-extract.js:2462-2465`).
- `size`: integer metres, e.g. 200 ≤ w,h ≤ 4000 and w·h ≤ 16 000 000. The bake's tile-range cap (`MAX_TILE_RANGE=3000`, `project.js:53`) is the backstop, but the job must fail at validation, not after a network fetch.
- Reject non-strings, arrays, extra keys, NaN/Infinity, `-0`, values starting with `--` (defence in depth even though numeric tokens can't).
- A free-form display label (location name) is sanitised `^[A-Za-z0-9 ,.'()_-]{1,80}$` and used **only** in JSON display, never in a path or argv.

### Verb argv arrays (fixed)

```
bake:     bake-extract --center <lat,lon> --bbox <WxH> --out mods/creation/extract
generate: generate-world --pin mods/creation/extract --center <lat,lon> --bbox <WxH>
                         --out mods/creation/overlay/maps/<world>
deploy:   deploy mods/ampang builds/<dev-build> --map putrajaya_test
                 --from-world mods/creation/overlay/maps/<world>     (new flag, see §6)
```

Notes:

- `--pin mods/creation/extract` makes `generate-world` read the creation root's own `active.json` (written last by the bake). `loadActivePin` accepts an extract root (`generate-world.js:56-79`).
- Passing explicit `--center/--bbox` to generate (rather than `--from-pin`) guarantees world bounds equal the preview rectangle even if the bake window and the requested size ever differ.
- `bake-extract` requires `osmium` on PATH for the PBF leg and may download the full Geofabrik PBF (`bake-extract.js:2181`). The job should support a cached `--pbf-file` under `mods/creation/cache/` (inside repo) to avoid re-downloading hundreds of MB per location. This is an operational pitfall, not a blocker.

### Progress extraction

Facts: `toolkit/index.js` emits exactly one JSON object on stdout at the end; `log()` goes to stderr (`output.js:9-12`). `generate-world` logs nothing until its final JSON. `bake-extract` logs a few stderr lines (e.g. `bake-extract: fetched N tiles`) and optional profiling lines only with `BAKE_PROFILE=1`.

Therefore: **stage-level progress from the runner, not percentages from the verbs.**

- Fixed stage plan per job kind: `create-world` → `validate → bake → generate → census → done`; `deploy` → `validate → deploy → done`.
- Each stage records `{name, state, startedAt, endedAt, elapsedMs}`.
- `logTail` is a ring buffer of the child's stderr (last 40 lines / 8 KiB), refreshed on every chunk.
- stdout is captured to a capped buffer (e.g. 4 MiB); the result is the **last parseable JSON line**. Non-zero exit → `failed` with `error.stage` and `error.error` from the parsed JSON (`{ok:false, verb, stage, error}` is the CLI's failure shape).
- Status document: `{id, kind, state: queued|running|succeeded|failed|cancelled, stage, stages, elapsedMs, logTail, result?}`.
- Never fabricate a percentage: the honest statement is "stage + elapsed + log tail", exactly as the milestone asks.

### Polling contract

`GET /__jobs/<id>` every 1 s with `Cache-Control: no-store`. No long-poll/SSE needed for a single-user tool; SSE would add a second streaming path to a server that today only writes finite responses. The UI stops polling on a terminal state and on page unload.

### Cancel semantics

- `POST /__jobs/<id>/cancel` → mark `cancelling`, call `killTree(child)`.
- Reuse the tree-kill logic from `verify.js:90-97` (`taskkill /PID … /T /F` on Windows, `SIGKILL` elsewhere) because `proc.kill()` leaves osmium (spawned by bake) and any grandchildren alive. Move it to a small shared module (e.g. `toolkit/lib/proc.js`) and have `verify.js` import it, keeping its export for compatibility.
- The 'close' event settles the job as `cancelled`; the cancel response returns before that.
- A job that has already written a pin cannot un-write it; cancel cleans up only tmp dirs. State that in the UI ("cancel stops the run; a completed stage's output stays").

### Orphan cleanup

- Registry is in-memory: after a serve restart no job exists. No disk job state to reconcile.
- On job-manager start (jobs on): remove `*.tmp-*` / `*.old-*` entries under `mods/creation/**` that predate this process. Document the single-server assumption (two concurrent serves with jobs could delete each other's tmp dirs; mitigate by embedding the server pid in job tmp dirs or by skipping cleanup if a lock file is fresh).
- On `server.on('close')`, `process.on('exit'/'SIGINT'/'SIGTERM')`: `killTree` every running child.
- Finished job records: keep the last N (e.g. 20) in memory, TTL 1 h; nothing persists.
- **Never** clean anything outside `mods/creation/` (in particular never under `mods/putrajaya_test/`).

### Concurrency and limits

Serialize to **one running job** (a bake is minutes of CPU/network; two would thrash and interleave osmium downloads), queue at most 4, `429` beyond. Per-job deadline (e.g. 30 min) → cancel with reason `timeout`.

### Security (dev endpoint that runs processes)

- `--jobs` requires an explicit loopback `--host` (`127.0.0.1` or `localhost`); with `--host` absent (all interfaces) or `0.0.0.0`, `serve()` must fail closed with a clear error. Today the default binds all interfaces (`serve.js:252-253`).
- Reject requests whose socket peer is not loopback.
- Require `Content-Type: application/json` on POST (a cross-origin HTML form cannot send it without a CORS preflight) and reject non-same-origin `Origin` (accept both `http://127.0.0.1:<port>` and `http://localhost:<port>`), plus a `Host` check for DNS-rebinding.
- Body cap 64 KiB, JSON only, reject unknown keys.
- These rules belong in `check-jobs` negative fixtures (cross-origin, wrong content-type, non-loopback bind refusal).

---

## 5. Integration point 3 — create page data flow

### Where the files live

`toolkit/viewer/create.html`, `create.js` (and optionally `create.css`). The existing `/__viewer/` mount (`serve.js:219`, `:304-338`) serves them with **zero serve changes**. Vendored MapLibre is reused via `./vendor/maplibre-gl.mjs` + `setWorkerUrl('./vendor/maplibre-gl-worker.mjs')` (same pattern as `app.js:14-15`).

`check-viewer.js` reads only `app.js` and `index.html` (`:706-709`), so create files are invisible to it **by construction**. The new create-page check owns them.

### Basemap constraint (a real finding)

The create page may contact exactly one external host (Nominatim) per the milestone. Tiles are therefore **not available**. The map must be:

- a `background` layer + a bbox rectangle GeoJSON source/layer, and
- optionally the local pinned extract (roads/water from `/__extract/<pin>/features.geojson`) as context.

A blank dark canvas with coordinates, the rectangle and a scale readout is usable for picking, but there is no world basemap to navigate by. Flag this in discuss-phase: either accept the blank canvas, or allow an OpenFreeMap tile host (which would break the one-host rule), or use the pinned extract as the only basemap (only meaningful near the existing pin).

### Draw-bbox interaction

The vendored MapLibre already fires `boxzoomend` (verified in `vendor/maplibre-gl.mjs`), but the default box-zoom handler zooms the camera on release, which fights a bbox picker. Recommended: implement a small draw mode in `create.js`:

- toggle "Draw area" → `map.dragPan.disable()`, listen `mousedown/mousemove/mouseup` (and touch equivalents via MapLibre events), project/unproject for corners,
- render the rectangle with the same `setData` on a GeoJSON source,
- `Esc` / toggle off cancels,
- plain click sets the center (and moves the rectangle, keeping W×H),
- `map.boxZoom.disable()` or leave shift-drag as the native alternative and read `boxzoomend`'s corners as a shortcut.

No new dependency, no plugin vendoring.

### Size presets and the metres↔degrees mirror

The browser cannot import the CommonJS geo module (same constraint as `WIDTH_TABLE_VIEWER`, `app.js:29-43`). Mirror `metresPerDegree` from `toolkit/lib/geo/project.js:9-15`:

```js
const EARTH_R = 6371008.8;
const mPerDegLat = EARTH_R * Math.PI / 180;
const mPerDegLon = (lat) => mPerDegLat * Math.cos(lat * Math.PI / 180);
// bbox around center for W×H metres:
// dLat = (H/2) / mPerDegLat ; dLon = (W/2) / mPerDegLon(lat)
```

A create-page check extracts this function from `create.js` and deep-equals it against the toolkit module (the `honestyPct` extraction pattern, `check-viewer.js:580-609`; the `WIDTH_TABLE` mirror pattern, `:963-970`). Presets 800×800 and 2400×2000 are just inputs to the same derivation; custom W×H clamps to the same validation range as the server.

### Geocoding: browser-direct vs `/__geocode` proxy

| | Browser-direct | Server proxy `/__geocode` |
|---|---|---|
| Where the call sits | `create.js` → `https://nominatim.openstreetmap.org/search` | `create.js` → `/__geocode?q=` → `serve` → Nominatim |
| External host in create-page scan | exactly one (Nominatim), as the milestone states | zero; the proxy URL is same-origin |
| User-Agent | impossible to set from a browser (forbidden header); the **Referer** is the identifying signal the policy accepts | server sets a meaningful UA (`cyber-ampunk-create/0.1 (local personal use)`) |
| Rate limit | client-side throttle (≥1 s), only on explicit submit | centralised in the server, one limiter for all tabs |
| Caching | in-memory session cache only | can cache responses on disk (policy explicitly encourages a proxy + caching) |
| New serve surface | none | another extensionless route that must be intercepted before document classification, plus a server-side network call outside the bake verb |
| Offline testability | network in check; can stub with a recorded fixture only in-browser | easy to test with a local fixture/`nock`-style stub |
| `check-viewer` honesty | untouched (it doesn't scan create files) | untouched |

Nominatim's official policy (HIGH confidence): max **1 request/second**, a valid **Referer or User-Agent** identifying the app, attribution, **no autocomplete**, and "if at all possible, set up a proxy and also enable caching". CORS: the public instance returns `Access-Control-Allow-Origin: *` for normal responses (MEDIUM confidence — multiple third-party sources agree; the policy page itself does not state CORS). Known issue: HTTP 429 responses have historically lacked the CORS header, so a browser-direct client may see an opaque network error instead of the 429 body (LOW-MEDIUM confidence, from an OSM operations issue).

**Recommendation:** browser-direct for v2.2 (matches the milestone's explicit "one external host" wording and keeps `serve` GETs free of network behaviour), with: explicit submit only (never typeahead), ≥1 s throttle, `limit=5`, session cache, attribution link, and a UI message that handles an unreadable 429. Record the proxy as the hardening path if the tool is ever shared.

### Preview data source (the mount question)

The viewer's `/__extract/` mount is **fixed** to `mods/putrajaya_test/extract` (`serve.js:220`). Three ways to preview the newly baked pin without breaking locked checks:

| Option | Mechanism | Cost | Check impact |
|---|---|---|---|
| **A. Creation root + mount fallback** | `mods/creation/extract`; extend the `/__extract/` mount to an ordered root list (primary Putrajaya first, creation second) with per-root containment. `active.json` always resolves from the primary root. | Serve.js mount loop change (~20 lines), no viewer change for fetching `<pin>/features.geojson` | `check-viewer` serve-fetch still passes (primary paths unchanged); `check-putrajaya-world` allowlistScan still passes (`/__viewer/` present, no two-world literal) |
| **B. Pin inside the existing root, pointer untouched** | Bake/copy the pin into `mods/putrajaya_test/extract/<pin>`; `active.json` stays Putrajaya. Bake needs `--no-activate` (new flag) or the runner copies the pin dir afterwards. | One verb flag **or** a post-bake copy; the shipped extract accumulates preview pins (cleanup policy needed) | `check-viewer` parity/active checks pass (active.json untouched); `check-parity` passes; `check-putrajaya-world` passes |
| **C. Move active.json, restore afterwards** | Bake normally into the Putrajaya extract; the viewer shows the new pin automatically. | None upfront | **Every locked check fails while active** (`check-viewer:610-679`, `check-parity:39`, `check-putrajaya-world:90`); any crash leaves the repo red. Rejected. |

**Recommendation: A.** It keeps the v2.1 artifacts byte-pristine and scopes preview pins to a creation root with its own cleanup. B is the minimal-diff alternative if the mount loop must not change. C is an anti-pattern.

### Auto-open viewer

This is where the requirements pull against each other. The viewer page (`app.js`) hardcodes `ACTIVE_URL = '/__extract/active.json'` (`:17`) and derives `FEATURES_URL` from it (`:241`). Opening the viewer "on the new world" without moving `active.json` requires a `?pin=` override in `app.js`.

Whether that is check-compatible: yes, if written carefully. `check-viewer`'s fetch-argument rule requires a template pin URL to start with `/__extract/${` (`:342`), so `?pin=` must keep `FEATURES_URL = /__extract/${pin}/features.geojson` (works under option A's fallback root and option B). The existing pin regex `/^[\w.-]+$/` and `includes('..')` rejection must be reused (asserted at `:946-947`), both fetches must remain (count ≥ 2, `:1074`), and no new URL literal may appear. The change is small but touches a scanned file, so `check-viewer` must be re-run (never weakened) and a negative fixture for `?pin=../x` added.

Alternative without any viewer change: "auto-open" opens the **game** URL after deploy (`http://127.0.0.1:<port>/?map=putrajaya_test&nointro`). That is honest but is not the MapLibre viewer.

Record the interpretation as an open question for discuss-phase.

---

## 6. Integration point 4 — deploy action and launch hint

### Deploy

`deployThreeWorld` hard-codes the generated tree (`deploy.js:347`). Smallest clean extension:

```js
function deployThreeWorld(modDir, buildDir, opts = {}) {
  const genTree = opts.genTree || path.join('mods', 'putrajaya_test', 'overlay', 'maps', 'putrajaya_test');
  …
}
```

and a CLI flag `--from-world <dir>` (value flag → add to `FLAGS_WITH_VALUE` in `toolkit/index.js:15-25`; `deploy.js` is already an allowlist touchpoint but only the two-world literal is checked, so a new flag is safe). Default behaviour is byte-identical, so every existing deploy row stays green.

Do **not** invent a second assembly path: the existing one already performs the name==directory tripwires (`:350-376`, `:398-405`) and preserves the pristine metro tree.

### Deploy target

- For the E2E and normal dev use: a scratch build (`builds/creation` or `builds/v22-e2e`). The generated world is served there under `?map=putrajaya_test`.
- Deploying into `builds/putrajaya_test` is allowed only as an explicit "replace the test world" action with a warning, because the gate's `check/parity` row compares the served game map against the Putrajaya extract (`check-parity.js:342-352`) and would fail until Putrajaya is redeployed.
- UX limitation to record: the title card still says PUTRAJAYA_TEST and the still image is `title/putrajaya_test-still.webp` (`generation-record.json` `still` field). A dynamic label needs shell + check changes and is out of scope.

### Launch hint

The milestone says "launch hint", so return text, not an action:

```json
{ "hint": "node toolkit/index.js serve builds/creation --host 127.0.0.1 --port 8766",
  "url": "http://127.0.0.1:8766/?map=putrajaya_test&nointro" }
```

A launch **endpoint** (spawning a detached server or opening a browser via `start`/`open`/`xdg-open`) is technically easy but adds: a second long-lived process the job server must own or orphan, port-conflict handling, and an arbitrary-action surface reachable from a web page. Recommendation: hint only in v2.2. If one-click launch is later wanted, make it a POST with the same Origin/JSON guards and return the pid + URL, and document the lifecycle.

---

## 7. Integration point 5 — E2E proof wiring

Reuse, don't invent:

- `verify()` already serves the build dir itself (`verify.js:2762`) and supports `boot`/`walk`/`drive`/`drive-route` scenarios with `--map-name putrajaya_test`.
- `run-verify-gate.js` already has the row shape for a new check (`{id:'check/<name>', kind:'check', cmd:[…], expectJson, timeoutMs}`, `:77-108`).

Proposed split:

| Artifact | Runs when | What it proves |
|---|---|---|
| `tools/check-jobs.js` (permanent `check/jobs` gate row) | Always, offline | Validation negatives, method/content-type/origin rules, jobs-off 404, a **generate-only** job (reads the existing pin, writes to the creation root, seconds), progress fields, cancel, serialization, tmp cleanup. No network, no osmium. |
| `tools/check-create-ui.js` (permanent `check/create-ui` row) | Always, offline | Create-page scan (one host), mirror constants, attribution, DOM-sink ban, negative fixtures. |
| `tools/check-creation-e2e.js --network` (in-phase proof, **not** a default gate row) | Once, in-phase | One fresh location through bake → generate → census → deploy to a scratch build → `verify --scenario boot` and `--scenario drive --map-name putrajaya_test`; then assert the locked Putrajaya files/active.json are unchanged (hashes) and re-run `check:viewer`, `check:putrajaya-world`, `check:parity`. |

Why the E2E is not a permanent gate row: every existing gate row is offline, while bake-extract needs the internet (and possibly osmium). Making the gate network-dependent would be a contract change, not an addition. If the milestone insists on a gate row, it needs a recorded fixture (`--pbf-geojson` + a synthetic pin) so the mechanics are offline, and the "fresh location" proof stays an in-phase evidence artifact.

The E2E should write its evidence JSON (job id, pin name, census, verify verdicts, hash comparison) under `builds/creation-e2e/` or `.planning/phases/<phase>/` (PNG evidence is gitignored per project convention).

---

## 8. Integration point 6 — new check scripts: scope and scan interactions

### `tools/check-create-ui.js`

Scope: **only** `toolkit/viewer/create.html` and `create.js` (and `create.css` if added).

Rules (each with a `--self-check` negative fixture, house law):

1. External URL allowance: exactly one host, `nominatim.openstreetmap.org`; every other `http(s)`/`ws(s)`/protocol-relative reference is a violation.
2. Fetch-argument resolution (reuse the idea from `check-viewer.js:311-371`): every fetch resolves either to a same-origin `/__` URL or to the Nominatim search URL; no other callee.
3. Forbidden token classes: tile/CDN hosts, API keys, elevation tokens, the vector-tile/PBF package tokens, TileJSON URL, DOM HTML sinks (`innerHTML`, `insertAdjacentHTML`, …). Assemble the literals from fragments exactly like `check-viewer.js:196-209` so the check file itself doesn't carry the tokens it hunts.
4. Worker URL is the vendored relative path; MapLibre import is `./vendor/maplibre-gl.mjs`.
5. Attribution text + copyright link present.
6. The metres↔degrees mirror in `create.js` numerically equals `toolkit/lib/geo/project.js` (round-trip fixture at 2.93°N: W/H within 1e-6).
7. Size presets parse to the same validation limits as the server (`check` constants vs `jobs.js` constants).
8. No hard-coded census literals.

### `tools/check-jobs.js`

Starts `serve` programmatically on a free loopback port with `--jobs` (serve's signature gains a fifth positional or an options object; keep defaults). Asserts:

- jobs off: `POST /__jobs` → 404; document/asset matrix unchanged.
- bind refusal: `--jobs` with `--host 0.0.0.0` (or no host) fails closed.
- negatives: bad `content-type` → 415; foreign `Origin` → 403; malformed JSON → 400; center out of range, bbox `0x0`/non-integer/oversize, world `../x`, world not in `WORLDS_SET`, unknown keys → 400 and **no side effect** (no new dirs, no job id).
- generate-only happy path (existing pin, small bbox, world `putrajaya_test`) → 202, poll to `succeeded`, `result.out` exists under `mods/creation`, sidecar inside repo, map.json name == world.
- progress shape: stages array with elapsed numbers, logTail string, no percentage field.
- cancel: start a job and cancel; terminal `cancelled`, a following job runs (lock released).
- serialization: two concurrent POSTs → second `queued`; beyond queue cap → 429.
- cleanup: force a failure (e.g. out dir made read-only or a stub spawn injected via `createJobManager({spawn})`) and assert tmp dirs are gone.

Test seam: export `createJobManager({ spawn, repoRoot })` from `toolkit/lib/jobs.js`; the HTTP layer uses the real spawn, while the check injects a fake spawn for progress/cancel/cleanup determinism. Validation negatives go through real HTTP.

### How these avoid tripping existing scans

- `check-bake-extract.js:843-883` scans **all** `toolkit/lib/**/*.js` and **all** `tools/check-*.js` for `@mapbox/vector-tile`, `from 'pbf'`-style tokens and the OpenFreeMap TileJSON URL, raw text including comments. New files must never contain those strings, even in a comment. The Nominatim URL and `/__jobs/` are not banned.
- `check-viewer.js` reads only `app.js`/`index.html`, so create files cannot trip it. If `app.js` gains `?pin=`, re-run it and keep every asserted token.
- `check-putrajaya-world.js:647-661` reads seven touchpoint files; new serve/deploy code must not add a `['metro','ampang']` literal and must keep `/__viewer/`.
- Job staging paths must not appear in `generate-world.js`'s USAGE/literals that `check-putrajaya-world.js` `gen01Literals` scans (it forbids 2.934/101.681/23844459 outside the USAGE block). Keep creation constants in `jobs.js`, not in `generate-world.js`.

---

## 9. New vs modified components

### New

| Path | Purpose |
|---|---|
| `toolkit/lib/jobs.js` | Job registry, validation, spawn, stage progress, cancel, cleanup, route handling. Exports `createJobManager({spawn})` for test seams. |
| `toolkit/lib/proc.js` | Shared `killTree` (verify.js imports it, keeps its export). |
| `toolkit/viewer/create.html` | Create page shell (served by the existing `/__viewer/` mount). |
| `toolkit/viewer/create.js` | MapLibre map, draw-bbox, presets, lat/lon, Nominatim search, job POST/poll, census panel, deploy button, launch hint. |
| `tools/check-create-ui.js` | Create-page scan + mirror agreement + negative fixtures. |
| `tools/check-jobs.js` | Job endpoint contract + offline generate-only job + negatives. |
| `tools/check-creation-e2e.js` | In-phase network E2E (not a default gate row). |
| `mods/creation/` (runtime output, gitignored or cleaned) | `extract/` (own `active.json`), `overlay/maps/<world>/`, `overlay/generation-record.json`, `cache/` (optional PBF). |

### Modified (each with its reason and risk)

| Path | Change | Risk / mitigation |
|---|---|---|
| `toolkit/lib/serve.js` | `--jobs` flag; `/__jobs` dispatch branch at the point in §3; optional second extract root for option A | sourceCheck tokens untouched; serve-contract probes extended; default off |
| `toolkit/index.js` | Pass `--jobs` to serve; add `--from-world` to `FLAGS_WITH_VALUE` if deploy flag chosen | flag parser is positional-sensitive (WR-01) — value flags must be registered |
| `toolkit/lib/deploy.js` | `opts.genTree` override + `--from-world` wiring | default path unchanged; name tripwires preserved |
| `toolkit/lib/verify.js` | Import `killTree` from `proc.js` (behaviour identical) | allowlist touchpoint; no two-world literal added |
| `toolkit/viewer/app.js` | Only if "auto-open viewer" must show the un-deployed pin: `?pin=` override reusing the existing regex | scanned file: re-run `check-viewer`, keep both fetches and `/__extract/${` template, add a `?pin=../x` negative |
| `toolkit/lib/serve-contract.js` | Jobs-off 404 probe + jobs-on identity probe | sourceCheck unchanged |
| `tools/run-verify-gate.js` | Add `check/create-ui`, `check/jobs` rows | keep row ids stable; no network row in the default gate |
| `package.json` | `check:create-ui`, `check:jobs` scripts | none |
| `toolkit/lib/bake-extract.js` | Only under option B: `--no-activate` (skip the active.json rename at `:1684-1686`) | if taken, `check-bake-extract` must cover it; option A avoids this |

Not modified: `captures/live/`, `mods/putrajaya_test/` content, `toolkit/lib/worlds.js`, `toolkit/viewer/index.html`, the bundle, the title shell.

---

## 10. Data flow

### Create flow

```
user searches "Ampang, Kuala Lumpur"
  → create.js fetch https://nominatim.openstreetmap.org/search?format=jsonv2&q=…&limit=5   (≥1 s throttle, explicit submit)
  → results list → pick → map.jumpTo(center) + rectangle from the chosen preset
  → user drags/draws bbox or edits lat/lon/W/H  → live rectangle + W×H readout
  → "Create world" → POST /__jobs {kind:'create-world', center:{lat,lon}, size:{w,h}, world:'putrajaya_test', label:'Ampang'}
      serve validates → job queued → spawn bake-extract → spawn generate-world → read census
  → GET /__jobs/<id> every 1 s → stage/elapsed/logTail → census panel
  → "Open preview" → /__viewer/?pin=<pin>            (needs ?pin= support)
  → "Deploy" → POST /__jobs {kind:'deploy', world:'putrajaya_test', build:'builds/creation'}
      spawn deploy mods/ampang builds/creation --map putrajaya_test --from-world mods/creation/overlay/maps/putrajaya_test
  → launch hint {hint, url}
```

### Request routing (serve.js)

```
raw URL → decode → NUL reject → posix normalise → dir spelling
   ├─ /__viewer/ or /__extract/ (or /__creation/) → mount containment → allowlist → file
   ├─ /__jobs… and jobsOn → jobs router (method-aware) → JSON
   └─ otherwise → document classification → ?map= whitelist (documents only) → root containment → file
```

### Job state machine

```
queued → running → succeeded
                 ├→ failed     (child exit 1/2, parse error, timeout)
                 └→ cancelling → cancelled
```

---

## 11. Patterns to follow

### Pattern 1: Descriptor + fixed argv (no shell)

**What:** All user input is validated into typed values; the child argv is a constant template with those values in value positions.

**Why:** the repo already uses argv arrays everywhere (`verify.js:2762`, `patch-worlds.js:39`, gate check rows) and never builds shell strings.

```js
const argvFor = (v, out) => ['toolkit/index.js', 'bake-extract',
  '--center', `${v.lat},${v.lon}`, '--bbox', `${v.w}x${v.h}`, '--out', out];
spawn(process.execPath, argvFor(v, OUT), { cwd: REPO, shell: false });
```

### Pattern 2: Atomic write + active pointer last (already in bake)

**What:** `<pin>.tmp-*` → rename → `active.json` rename last (`bake-extract.js:1576`, `:1684-1686`); generate uses tmp dir + backup rename (`generate-world.js:1142-1249`).

**Why it matters for jobs:** a cancelled job leaves only tmp dirs, which the cleanup can prove are orphans; it can never leave a half-written active pointer.

### Pattern 3: Measured markers, negative fixtures (house law)

**What:** every new gate marker has a mutation that must make it fail for the right reason (`check-viewer.js --self-check`, `check-bake-extract` scan fixtures, gate rows asserting expected-FAIL).

**Apply to:** job validation negatives, create-page scan fixtures, `?pin=` traversal, cancel lock release.

### Pattern 4: One implementation, two entry points

**What:** `serveContract()` is used both by `verify --scenario serve` and `serve-contract` (`index.js:100-105`).

**Apply to:** job manager used by the real serve route and by `check-jobs` in-process.

---

## 12. Anti-patterns

### Anti-Pattern 1: Client-supplied out dir + `insideRepo` only

**What people do:** accept `--out` from the request and check `insideRepo`.
**Why it's wrong:** `insideRepo` allows `captures/live` and `mods/putrajaya_test`; a request could overwrite the capture or the locked Putrajaya world.
**Do instead:** derive out server-side under `mods/creation/`, and still run realpath containment before any spawn.

### Anti-Pattern 2: Shell string interpolation

**What:** `exec(\`node toolkit/index.js bake-extract --center ${body.center} …\`)`.
**Why:** command injection via a world name or a coordinate string.
**Do instead:** fixed argv arrays, typed values, `shell:false`.

### Anti-Pattern 3: Jobs endpoint on the default all-interfaces bind

**What:** `serve --jobs` with no `--host` → `0.0.0.0`.
**Why:** anyone on the LAN could execute bakes/deploys, and CSRF from any web page could POST.
**Do instead:** fail closed unless loopback is explicit; JSON content-type + Origin/Host checks.

### Anti-Pattern 4: Hiding the new process-global state

**What:** claiming "still stateless" because `sourceCheck` doesn't catch a `jobs` Map.
**Why:** dishonest and it erodes the v2.0 decision record.
**Do instead:** document the control-plane exception in `serve.js`'s header and PROJECT.md, keep it out of the static request path, and add a marker proving mapping is unchanged.

### Anti-Pattern 5: Percent-fake progress

**What:** computing `50%` from elapsed time.
**Why:** bake duration varies with tiles/osmium; a fake bar destroys trust in the gate culture.
**Do instead:** stage + elapsed + log tail, exactly what the verbs can honestly provide.

### Anti-Pattern 6: Mutating the Putrajaya pointers for convenience

**What:** baking into `mods/putrajaya_test/extract` and letting `active.json` move, or deploying the new world into `builds/putrajaya_test`.
**Why:** `check-viewer`, `check-parity`, `check-putrajaya-world` fail immediately; the gate is red while the experiment runs and stays red after a crash.
**Do instead:** creation root + scratch build; restore is not part of the design because nothing was moved.

### Anti-Pattern 7: Duplicating rather than reusing MapLibre/app constants

**What:** vendoring a second MapLibre or copying `app.js` wholesale into `create.js`.
**Why:** two drifting copies; vendor pins only cover three files.
**Do instead:** import the same vendor module; mirror only the small pure functions, and assert the mirrors.

---

## 13. Scalability / operational considerations

This is a single-user local dev tool; "scale" means long bakes, large files and disk growth.

| Concern | Now | Mitigation |
|---|---|---|
| Bake duration | minutes; osmium PBF leg can be long | stage progress + cancel + deadline |
| PBF download size | hundreds of MB per location by default (`bake-extract.js:2181`) | cache under `mods/creation/cache/` and pass `--pbf-file` |
| Preview payload | a full `features.geojson` can be tens of MB; the viewer already loads it whole | keep the same approach; no streaming needed |
| Disk growth | every bake is a dated immutable pin | job TTL for records; a documented `mods/creation` cleanup command; never auto-delete active pins |
| Concurrent jobs | one browser, one user | serialize, queue 4, 429 beyond |
| Log volume | osmium/curl stderr can be noisy | ring buffer (8 KiB), never stored to disk by the job layer |

---

## 14. Suggested build order (phase candidates)

Dependencies drive the order; each phase ends with a green check.

1. **Foundation: creation root + job server skeleton** (no UI)
   - `mods/creation` layout, `jobs.js` registry/validation/spawn/status/cancel/cleanup, `--jobs` flag + loopback rule, serve route branch, `proc.js`.
   - Checks: `check-jobs` with fake spawn + HTTP negatives + generate-only happy path; serve-contract probes.
   - Why first: everything else posts to it, and it is the riskiest security surface.

2. **Create page shell + bbox math** (no jobs yet)
   - `create.html`/`create.js`, MapLibre from vendor, blank/context map, click/draw/presets/lat-lon, metres mirror, attribution.
   - Checks: `check-create-ui` (scan allows zero external hosts at this point or Nominatim placeholder not yet used; mirror agreement; negative fixtures).
   - Why second: the UI can be developed against the existing `/__extract/` pin before the job flow exists.

3. **Nominatim search**
   - Explicit-submit fetch, throttle, cache, error handling, attribution link.
   - Checks: `check-create-ui` now allows exactly the one host and proves all others are rejected.

4. **Wire create → jobs → census**
   - POST job, poll, stage UI, census panel, preview link (with `?pin=` viewer support if accepted).
   - Checks: `check-jobs` progress assertions; `check-viewer` re-run if `app.js` changed.

5. **Deploy + launch hint**
   - `deploy --from-world`, scratch build target, hint text (optional guarded deploy to `builds/putrajaya_test`).
   - Checks: deploy default-path row unchanged; `check-putrajaya-world` green.

6. **End-to-end proof**
   - One fresh location, bake → generate → census → deploy scratch → boot + drive, then hash-check the Putrajaya artifacts and re-run the viewer/parity/world checks.
   - Evidence JSON + screenshots; record the exact commands.

Dependency notes: 1 → 4 (UI needs endpoints); 2 → 3 (search needs a map); 4 → 5 (deploy needs a generated world); 6 last. Phases 2–3 can run in parallel with 1 if needed.

---

## 15. Open questions and how to spike them

| Question | Why unresolved | Spike |
|---|---|---|
| Does "auto-open viewer" accept the create page's own preview, or must `/__viewer/` show an un-deployed pin? | Requirement wording vs `app.js` hardcoded active.json | Try the `?pin=` patch on a branch; run `check-viewer`; if green, adopt; else open the game build after deploy |
| Basemap for the picker | One-host rule forbids tiles; no global offline basemap exists | Sketch the blank-canvas + rectangle UX with a search jump; if unusable, revisit the host rule with the user |
| Browser-direct vs proxy | Policy prefers proxy; milestone implies direct | Ship direct with throttle/cache; add proxy only if 429s appear in practice |
| Option A (mount fallback) vs B (pin in existing root + `--no-activate`) | Both satisfy checks; different blast radius | Prototype A's mount loop and run `check-viewer` + `check-putrajaya-world`; measure diff size |
| Deploy target default | `builds/putrajaya_test` breaks parity when holding a non-Putrajaya world | Default the UI to `builds/creation`; require an explicit confirm for the test-world build |
| osmium/PBF cost per location | Each bake may download the full state PBF | First real bake in phase 6 measures it; add `--pbf-file` cache if painful |
| Windows cancel of osmium | `spawnSync` child of the bake child | Test `taskkill /T /F` via `killTree`; assert no `osmium.exe` remains |

---

## 16. Sources

- This repo (HIGH): `toolkit/lib/serve.js`, `serve-contract.js`, `worlds.js`, `deploy.js`, `generate-world.js`, `bake-extract.js`, `verify.js`, `output.js`, `toolkit/index.js`, `toolkit/viewer/app.js`, `toolkit/viewer/index.html`, `tools/check-viewer.js`, `check-bake-extract.js`, `check-putrajaya-world.js`, `check-parity.js`, `run-verify-gate.js`, `patch-worlds.js`, `package.json`.
- Nominatim Usage Policy, https://operations.osmfoundation.org/policies/nominatim/ (HIGH, official): 1 req/s, Referer/UA, attribution, no autocomplete, proxy+cache recommended.
- Public Nominatim CORS behaviour (`Access-Control-Allow-Origin: *`) (MEDIUM): multiple third-party sources agree; not stated in the official policy. 429 responses lacking the CORS header (LOW-MEDIUM): openstreetmap/operations issue #1369.

---

*Architecture research for: v2.2 Creation Tool UI integration*
*Researched: 2026-12-09*
