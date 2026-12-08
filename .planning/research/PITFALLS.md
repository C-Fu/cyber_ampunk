# Pitfalls Research

**Domain:** v2.2 Creation Tool UI — adding a location-pick page, validated job endpoints, progress, auto-open and one-click deploy to the existing Threejs-Punk Ampang toolkit (offline captured build, stateless path-only serve, pinned OSM extract, measured-not-declared gate culture, Windows/PowerShell host)
**Researched:** 2026-12-09
**Confidence:** HIGH for repo-specific pitfalls (read from `toolkit/`, `tools/`, `.planning/`); HIGH for Node/browser/process mechanics (standard platform behaviour); MEDIUM for Nominatim operational behaviour (policy page read 2026-12-09, live CORS probe from the parallel stack research; localhost Referer acceptance unverified)

## How to read the phase column

The v2.2 roadmap does not exist yet. This research assumes the natural four-phase split and tags each pitfall with it; the roadmapper should re-map the tags if it chooses a different shape.

| Tag | Suggested phase | Scope |
|-----|-----------------|-------|
| **P1** | Create page (client) | `create.html`/`create.js` in `toolkit/viewer/`: Nominatim search, map click/drag bbox, lat/lon, presets/custom W×H, live preview, its own network check |
| **P2** | Job endpoints | `/__jobs/...` on `toolkit serve --jobs`: validation, fixed argv, security gates, registry lifecycle, stage progress |
| **P3** | Outputs & handoff | Census summary, auto-open viewer, one-click deploy, world registration/launch hint |
| **P4** | End-to-end proof | One fresh location through the whole flow, boot + drive in the game, existing gate rows stay green |

---

## Critical Pitfalls

### A. Job endpoint: argument and path handling

---

### Pitfall A1: Request values concatenated into a command string

**What goes wrong:**
The job runner builds `"node toolkit/index.js bake-extract --center " + body.center + " --bbox " + body.bbox + " --out " + body.out` and passes it to `exec`/`spawn({shell:true})`. Any body value can append flags or a second command (`800x800 --force-pbf`, `; calc`, `& del`). Even without a shell, echoing raw strings into an argv array lets a value like `--force-pbf` become a flag if it lands in the value slot of a parser that peeks ahead (`toolkit/index.js` `splitArgs` rejects a value starting with `--`, but only for registered value flags).

**Why it happens:**
Shelling out is the shortest code path, and the values look harmless because they come from a local page.

**How to avoid:**
- `spawn(process.execPath, [toolkitIndex, verb, ...argvTemplate], { cwd: REPO, shell: false, windowsHide: true })` only. `shell:true` is a review blocker.
- Never echo a request string into argv. Parse to a typed value, then re-serialize canonically: `Number(lat).toFixed(6)`, `Math.round(w)`.
- Build argv from a frozen per-stage template with named slots; a test asserts the template's literal flags and that the only variable slots are the validated numbers and the server-derived `--out`.
- Reject any request field that is not in the schema (no spread of `body` into `flags`).

**Warning signs:**
`exec(`/`execSync(`/`shell: true` anywhere in the job module; argv containing a value that was not produced by a validator; a test where `center: "1,2 --force-pbf"` changes the child's behaviour.

**Phase to address:**
P2 (job endpoints) — this is the core of the endpoint design; a negative fixture in the job-endpoint check must prove the injected flag never reaches argv.

---

### Pitfall A2: Output path echoed from the client

**What goes wrong:**
The endpoint accepts `out` (or `worldDir`, `buildDir`) from the request and passes it to the verb. `generate-world` resolves `--out` with `path.resolve(outRaw)` against the process cwd (`toolkit/lib/generate-world.js:979`), while `bake-extract` resolves against the repo (`path.resolve(REPO, f.out)`, `bake-extract.js:2472`) — the same request value means different directories in the two stages. A value like `mods/putrajaya_test/overlay/maps/putrajaya_test` silently overwrites the shipped v2.1 world (generate-world backs up and replaces an existing out dir, `generate-world.js:1232-1249`); `../../../Windows/Temp/x` or a drive-absolute path escapes containment; a junction inside the repo redirects after the lexical check.

**Why it happens:**
It feels flexible ("let the UI choose the output folder"), and the verbs already accept `--out`, so passing it through looks like reuse.

**How to avoid:**
- `--out` is **always server-derived** from a validated world name and a fixed namespace (`mods/<world>/extract`, `mods/<world>/overlay/maps/<world>`). The request carries no path fields at all.
- Validate the derived absolute path with realpath containment on the deepest existing ancestor (`insideRepo` in both verbs does this; reuse the same function, do not re-implement with `startsWith`).
- Refuse to write into a world directory that already exists unless the UI explicitly asked to replace it, and never into the protected set (`mods/putrajaya_test`, `mods/ampang`, `captures/`, `builds/metro`).
- Keep the world namespace unique per world so the shared `generation-record.json` sidecar path (parent of `maps/`) cannot collide between two worlds under one overlay (`generate-world.js:984-990`).

**Warning signs:**
The request schema has any string field ending in `path`, `dir`, `out`, or `file`; a job response prints an absolute path that was not built from the fixed table; two worlds share one `overlay/generation-record.json`.

**Phase to address:**
P2 for the endpoint validation, P3 for the deploy-target derivation (same rule).

---

### Pitfall A3: World name treated as "just a string" instead of a path segment and an allowlisted id

**What goes wrong:**
`world` flows into `path.join`, a `map.json` name, a URL `?map=`, and `WORLDS_SET`. A regex that is too weak (`/^\w+$/` allows nothing bad, but `/^[a-z][a-z0-9_]{1,31}$/` allows Windows reserved device names) or absent lets through `..`, `a/b`, `a\b`, `CON`, `NUL`, `World` vs `world` (same directory on NTFS), `world.` / `world ` (Win32 strips trailing dot/space), or a name that simply is not in the frozen allowlist (`toolkit/lib/worlds.js:7`).

**Why it happens:**
Developers validate for "looks like an identifier" and forget the filesystem and the runtime allowlist.

**How to avoid:**
- One grammar, applied after URL decoding and backslash normalisation: `/^[a-z][a-z0-9_]{1,31}$/`, plus a reserved-name denylist (`con`, `prn`, `aux`, `nul`, `com1-9`, `lpt1-9`), plus no trailing dot/underscore ambiguity, plus a check that the name is either in `WORLDS` or the request is explicitly creating a new world (and creation updates the allowlist in the same transaction).
- Assert the resolved directory's `path.basename` equals the world name and that `map.json.name === world` after generation (deploy already does this tripwire, `deploy.js:400-405`).
- Reject a name that equals a protected world unless a separate, explicit "replace" flag is set.

**Warning signs:**
`mkdir` failing with `EINVAL`/`EPERM` on a name that passed validation; `mods/CON`; a job that "succeeds" but `?map=<world>` returns 400 because `WORLDS_SET` never learned the id; `map.json` name differs from the directory.

**Phase to address:**
P2 (validation) and P3 (registration + deploy), because the allowlist failure only shows up when the game is opened.

---

### Pitfall A4: Verb argv built by forwarding arbitrary flags

**What goes wrong:**
The runner forwards every body key as a flag (`for (k of Object.keys(body)) args.push('--' + k, body[k])`) or accepts a `flags` object. A caller enables `--force-pbf --pbf-file <arbitrary path>` (osmium reads any PBF the process can read), `--redecode <other extract>` (re-hashes/deletes nothing but reads outside the intended root), `--pin <other pin>` (generates a world from the wrong location), or supplies `--out` twice (the later one wins in `splitArgs`).

**Why it happens:**
Flag forwarding is the laziest way to expose "the whole verb".

**How to avoid:**
Frozen stage templates, one per stage, e.g.:
- bake: `['bake-extract', '--center', `<lat>,<lon>`, '--bbox', `<W>x<H>`, '--out', outDir]`
- generate: `['generate-world', '--pin', extractRoot, '--out', worldDir]` (explicit `--pin`: never the mutable active pointer)
- deploy: `['deploy', 'mods/ampang', buildDir, '--map', world]`
A check asserts each template's flags are exactly the expected list and that no request field name appears as a flag.

**Warning signs:**
`Object.entries(body)` near argv construction; a test that passes `{ forcePbf: true }` and observes the PBF leg; generate without `--pin`.

**Phase to address:**
P2.

---

### Pitfall A5: Request body parsed loosely and without limits

**What goes wrong:**
`req.on('data')` concatenates unbounded chunks (a 1 GB POST exhausts memory), `JSON.parse` runs on any Content-Type (a cross-origin `text/plain` form can POST without a preflight), numbers arrive as strings (`"1e999"` → `Infinity`, `NaN`, `"800x800"` for a number field), `bbox` objects are spread into options (`{__proto__: ...}`), or `Content-Length` is trusted instead of the actual byte count. An aborted request leaves a half-parsed job.

**Why it happens:**
The server is GET-only today; body handling is new code, and the happy path works on the first try.

**How to avoid:**
- 16 KiB cap counted on actual bytes (handles chunked and lying `Content-Length`), `413` and `req.destroy()` on exceed; `415` unless `Content-Type: application/json`; `400` on parse error.
- Validate a closed schema: `world` string, `center {lat: number, lon: number}` (finite, range-checked), `bbox {w: number, h: number}` (finite, positive, integer after rounding). Reject arrays, extra keys, and non-number types; never `Object.assign` or spread the body.
- Named-field reads only (the repo's prototype-pollution discipline, e.g. `bake-extract.js` `copyProps`).
- Handle `req.on('aborted')`/`error`; do not create the job until the body is fully validated.

**Warning signs:**
`JSON.parse(chunks.join(''))` without a length check; `{...body}`; a test posting `{"center":"1,2"}` and getting a job; no 413 test.

**Phase to address:**
P2.

---

### B. "Localhost" is not a security boundary

---

### Pitfall B1: Assuming a loopback URL means only the local page can call it (CSRF / DNS rebinding)

**What goes wrong:**
The job endpoint relies on "it only listens locally". Any web page the user visits can `fetch('http://localhost:8766/__jobs', {method:'POST', mode:'no-cors', body: ...})` as a **simple request** (no preflight when the content type is `text/plain`), and a form can POST cross-origin too. If the handler parses the body regardless of Content-Type and does not check `Origin`, a malicious page starts bakes/deploys. DNS rebinding goes further: `evil.example` resolves to `127.0.0.1`, the browser sends `Host: evil.example`, and same-origin script reads the responses. No CORS headers stop either attack (CSRF does not need to read the response; rebinding is same-origin by construction).

**Why it happens:**
"It's localhost" is treated as authentication.

**How to avoid:**
Defence in depth on every `/__jobs` request:
1. `Host` header must be a loopback name with the server's port (`localhost`, `127.0.0.1`, `[::1]`) — this is the rebinding check, because the browser cannot forge Host.
2. `Origin`, when present, must be exactly the serving origin (`http://localhost:<port>` or `http://127.0.0.1:<port>`); reject `null`, reject a different port, reject any non-loopback Origin. Reject cross-site `Sec-Fetch-Site` when present.
3. Require `Content-Type: application/json` (forces a preflight for cross-origin, which the server never approves).
4. `req.socket.remoteAddress` must be loopback (`127.0.0.1`, `::1`, `::ffff:127.0.0.1`).
5. Optional but cheap: a per-server random token embedded in the create page and required in a header (stops even a rebinding page that can read same-origin HTML? it cannot read without rebinding; token stops drive-by forms).
6. Never send CORS headers on `/__jobs`; keep state-changing routes POST/DELETE only.
7. A negative fixture in the check: a request with `Host: evil.example`, with a foreign `Origin`, and with `text/plain` must each be refused and start no job.

**Warning signs:**
A handler that ignores `req.headers.origin`/`host`; job creation on GET; a `curl` without headers succeeding; no negative fixture for a foreign Origin.

**Phase to address:**
P2.

---

### Pitfall B2: `--jobs` inherits the all-interfaces bind

**What goes wrong:**
`toolkit serve` defaults `host` to `''`, which binds all interfaces (`serve.js:252-253`). With jobs enabled and only a Host check that trusts any `localhost` spelling, a LAN machine can connect to `http://<host-ip>:8766` and drive the endpoints (it can send `Host: localhost:8766` itself). The dev tool becomes remote code execution on the host.

**Why it happens:**
The serve default is deliberately permissive for the game; jobs reuse the same server without re-evaluating the bind.

**How to avoid:**
When `--jobs` is on, either bind `127.0.0.1` explicitly (and document `http://127.0.0.1:<port>/__viewer/create.html`, since `localhost` may resolve to `::1` first on Windows) or bind dual-stack but enforce `remoteAddress` loopback on `/__jobs` in addition to Host/Origin. Refuse to start `--jobs` with a non-loopback `--host`. Record the choice in the launch hint.

**Warning signs:**
`netstat` shows `0.0.0.0:8766` with jobs on; a request from another machine succeeds; the check only tests 127.0.0.1.

**Phase to address:**
P2.

---

### C. Job registry lifecycle

---

### Pitfall C1: Orphaned child (and grandchild) processes when the server exits

**What goes wrong:**
The parent `toolkit serve` is Ctrl+C'd or crashes while a bake runs. The spawned `node toolkit/index.js bake-extract` is a separate process and keeps running (Windows Ctrl+C reaches the console group, but a closed window, a `process.exit`, or a detached spawn does not). Worse, bake's osmium leg uses `spawnSync('osmium', …)` (`bake-extract.js:2109-2115`), so an `osmium` grandchild may be mid-write on the PBF/scratch files when its parent dies, leaving `.osmium-*` scratch and a locked PBF. The server's own event loop can also refuse to exit while the child's stdio pipes are referenced.

**Why it happens:**
Lifecycle cleanup is invisible in a happy-path demo; `child.kill()` looks sufficient.

**How to avoid:**
- Reuse the existing `killTree(proc)` from `toolkit/lib/verify.js:90-96` (`taskkill /PID <pid> /T /F` on Windows, SIGKILL elsewhere) on server close, `SIGINT`, `SIGTERM`, and job cancel. It is already the house solution and is proven in the verify harness.
- Register `server.on('close')`, `process.once('SIGINT')`, `process.once('SIGTERM')`; kill children then exit after their `close` events (bounded wait).
- Never kill by process name or by world; kill the exact child PID and its tree, and never the user's `toolkit serve` process (`LAST_UPDATE.md` warns two node processes belong to the user).
- On startup, sweep stale `.*.tmp-*` and `.osmium-*` dirs older than the last run.
- `child.unref()` is not a fix (it hides the leak); proper kill plus `stdio` cleanup is.

**Warning signs:**
After closing the server, `tasklist` still shows node/osmium; the check process hangs after `server.close()`; a later bake fails `EBUSY` on the PBF; leftover `.osmium-` dirs.

**Phase to address:**
P2 (registry), exercised by P4.

---

### Pitfall C2: Cancel does not kill the process tree on Windows

**What goes wrong:**
`DELETE /__jobs/<id>` calls `child.kill()`. On Windows that terminates only the direct child; the osmium grandchild (and any `cmd.exe` shim) survives, keeps the file lock, and the job is marked "cancelled" while work continues. If the UI then starts another job, two bakes write the same extract root. Conversely, a naive `taskkill /IM node.exe` would kill the user's server and other agents.

**Why it happens:**
POSIX mental model (`kill` = signal to process group) does not hold on Windows.

**How to avoid:**
Use `killTree(child)` (verify.js) keyed by the recorded PID; mark the job `cancelling` immediately and `cancelled` only after the child's `close` event; clear `child` refs; ignore double-cancel; guard against PID reuse by checking `child.exitCode === null` before taskkill. Clean the scratch dirs in the `close` handler.

**Warning signs:**
`tasklist` shows the verb node process after "cancelled"; a second job fails because the out dir is locked; the job status flips to cancelled before the process exits.

**Phase to address:**
P2, proven by a cancel test in the job check.

---

### Pitfall C3: Concurrent jobs racing on the same world, out dir, or `active.json`

**What goes wrong:**
Two clicks (or a double-submit, or a poll-triggered retry) start two bakes into the same extract root. `writePin` flips `active.json` last via rename (`bake-extract.js:1684-1687`), so the pointer ends up naming whichever finished last; the generate stage of the first job may then read the second pin's features while believing it reads the first. `generate-world --pin <extract root>` reads `active.json` unless given a pin dir. Deploy can wipe a build while a bake is reading from it.

**Why it happens:**
The UI disables the button after the first click, so the developer never sees the race; the server has no single-flight.

**How to avoid:**
- One active job per world (and one deploy at a time) enforced server-side: `409` while running, regardless of UI state.
- Always pass the concrete pin directory or a job-private extract root to generate (`--pin`), never rely on the active pointer.
- Namespace per job when in doubt (`mods/<world>/extract` is shared by design; a second bake appends a dated pin, which is fine as long as generate uses the returned pin name).
- Cross-process: a lock file (`<world>/.job.lock` with `wx`) or an explicit refusal if a lock exists; a second `toolkit serve --jobs` in another terminal must not silently double-drive the same world.
- Deploy is the last stage of the same job, after its bake+generate succeeded; never a parallel request.

**Warning signs:**
Two running jobs with the same world id; `active.json` pin changes between the bake result and the generate start; a job succeeds but the world's map corresponds to another location.

**Phase to address:**
P2 (registry), P3 (deploy sequencing).

---

### Pitfall C4: Unbounded history, log buffers, and zombies that keep the event loop alive

**What goes wrong:**
Every finished job stays in the `Map` with its full stdout/stderr strings and `child` object; a long session with big verb JSON grows memory without limit. A child that exited but whose `stdout`/`stderr` listeners and process handle are still referenced keeps the server process alive after `server.close()`, so check scripts hang. Timers for polling/GC (if any) also prevent exit.

**Why it happens:**
The demo has three jobs; the leak only matters after dozens or in a check that starts and closes many servers.

**How to avoid:**
- Ring buffer for log tail (e.g. 40 lines / 8 KiB per job, 20 finished jobs max, oldest evicted).
- On child `close`, remove listeners, destroy the streams, null the child reference, keep only the result summary.
- Any `setInterval`/`setTimeout` in the registry is `unref()`'d or cleared on server close.
- A check that starts `serve()`, runs one job, closes the server and asserts the process would exit (the check itself exits).

**Warning signs:**
`serve()` promise resolves but the node process never exits in a check; heap growth across runs; logTail grows linearly.

**Phase to address:**
P2.

---

### Pitfall D. Progress reporting

---

### Pitfall D1: Parsing progress from human text or from mid-stream stdout

**What goes wrong:**
The UI derives stages by regexing stderr strings such as `bake-extract: fetched 12 tiles` or by trying to `JSON.parse` partial stdout. The verbs print **one JSON object at the end** on stdout (`output.js:3-7`) and human logs on stderr, so mid-stream stdout is empty or partial; a wording change (`fetched` → `downloaded`) silently freezes the progress bar at "fetching" forever. Exit-code-only completion also misses the case where the verb prints an `ok:false` JSON and exits 1 with a helpful stage/error the UI should show.

**Why it happens:**
The log lines are right there in the terminal and look like progress.

**How to avoid:**
- Stage boundaries come from **child lifecycle** (spawned → running, `close` → done/failed), with the job's stages being the fixed pipeline stages (bake, generate, deploy). Treat stderr text as display-only decoration, never as state.
- Parse stdout only on `close`: last non-empty line, `JSON.parse`, require `{ok:boolean}`; surface `stage`/`error` from the parsed object on failure.
- If finer progress is truly required, add an explicit machine-readable contract to the verbs (a `--progress-json` flag emitting one JSON line per stage to stderr) rather than regexing prose. That is a toolkit change with its own check.

**Warning signs:**
A `setStage()` call inside a regex match on child output; the progress UI stuck at 1/3 for a successful job; a verb error message lost because only the exit code was read.

**Phase to address:**
P2.

---

### Pitfall D2: Chunk boundaries, CRLF, multibyte text and partial lines

**What goes wrong:**
`child.stdout.on('data')` chunks are arbitrary byte slices: a JSON object or a UTF-8 character can split across chunks; Windows output ends lines with `\r\n`, so a `line === 'done'` comparison never matches; `\r` progress rewrites leave garbage in the tail; a minified error line can be megabytes. Concatenating chunks as strings and splitting on `\n` corrupts the tail and can throw on a split multibyte sequence.

**Why it happens:**
Small outputs usually arrive in one chunk on a fast machine.

**How to avoid:**
`stream.setEncoding('utf8')` (handles multibyte) or Buffer accumulation; line splitter on `/\r?\n/` that keeps the trailing partial line in a buffer and strips `\r`; cap line length (truncate with an ellipsis); cap total buffered stdout (the verb JSON is bounded by the counts object, but a stack trace is not).

**Warning signs:**
A non-ASCII place name (e.g. `Jalan Ampang`) shows as `�`; the last log line is missing; a JSON parse fails only when piped.

**Phase to address:**
P2.

---

### Pitfall D3: Treating exit code 0 as success without reading the verb contract

**What goes wrong:**
The job marks success on `exitCode === 0` and never checks the JSON `ok` field, or conversely marks failure on a non-zero exit even when the verb emitted a structured `ok:false` with a recoverable stage. `emitResult` calls `process.exit(payload.ok ? 0 : 1)` (`output.js:6`), and on Windows `process.exit` with a large pending stdout write can truncate the JSON (a known Node-on-Windows caveat), producing an empty stdout with exit 0.

**Why it happens:**
Exit codes are the obvious signal.

**How to avoid:**
Require a parseable final JSON with `ok === true` for success; if the JSON is missing, report a harness error with the exit code and the stderr tail (never a silent pass). This mirrors the gate's "a printed PASS with no parseable verdict is not a pass" rule (`run-verify-gate.js:77-80`).

**Warning signs:**
A job shown green with an empty result panel; the check accepts exit 0 without JSON.

**Phase to address:**
P2.

---

### E. Nominatim

---

### Pitfall E1: Violating the Nominatim acceptable-use policy

**What goes wrong:**
Search-as-you-type (autocomplete) is explicitly forbidden, more than one request per second gets blocked, repeated identical queries may be classified as faulty, no attribution is shown, no identifying Referer/UA is present (e.g. the page opened from `file://`), and the endpoint cannot be switched without editing code. Result: HTTP 403 or a ban for the shared IP, and the whole creation tool stops geocoding. The policy was verified today: max 1 req/s, valid Referer or UA, attribution, ODbL, proxy + cache recommended, no autocomplete, no systematic queries, must be able to switch the service on request.

**Why it happens:**
The search box is wired to `input` events because that feels responsive, and the public API answers fine in development.

**How to avoid:**
- Search only on explicit submit (Enter/button), never on keystroke or map move.
- Enforce ≥ 1100 ms between requests, one in flight, disable the button while pending, and a `Map` cache of normalized query → results (also in `sessionStorage` for reloads).
- One endpoint constant that can be changed in one place (and a documented proxy fallback `/__geocode` on `toolkit serve` if the browser path is ever blocked).
- Attribution text near results: "Search by Nominatim · © OpenStreetMap contributors (ODbL)".
- Always serve the page through `toolkit serve` (Referer present); document that `file://` will be blocked.
- `limit=5`, `format=jsonv2`, `addressdetails=0`; do not send `viewbox` that changes on every pan (systematic-query smell).

**Warning signs:**
`input` listener calling `search()`; more than one request per second in the network tab; 403 from Nominatim; no attribution in the DOM.

**Phase to address:**
P1.

---

### Pitfall E2: Assuming CORS/Referer acceptance is stable and failing ungracefully

**What goes wrong:**
Today `nominatim.openstreetmap.org` answers `Access-Control-Allow-Origin: *` (measured by the stack research), so a direct browser `fetch` works. But CORS headers can change without notice, Nominatim may reject a `localhost` Referer, and a blocked request surfaces as an opaque `TypeError: Failed to fetch` with no detail. The UI then spins forever or looks like an empty result set. A second external host sneaks in through the ODbL copyright link (`openstreetmap.org`), breaking the "exactly one external host" check.

**Why it happens:**
The happy path works today; nobody writes the failure branch.

**How to avoid:**
- Wrap search in try/catch with an explicit error state ("Place search unavailable — type lat/lon or pick on the map instead") and keep the lat/lon path usable.
- Keep one host constant; render attribution as plain text (or allowlist the copyright URL explicitly in the create-page check, like `check-viewer` does).
- Encode the query with `URLSearchParams`, never string concatenation.
- A check negative fixture: a fetch to a second host must be flagged by the create-page scan.

**Warning signs:**
An unhandled rejection in the console; the results list empty with no message; the check passes while the page contains a second `https://` host.

**Phase to address:**
P1.

---

### F. Bbox math and generator sizing

---

### Pitfall F1: Swapping lat/lon order somewhere in the chain

**What goes wrong:**
Every layer uses a different order: MapLibre `LngLat` is `[lon, lat]`; `bake-extract --center` and `generate-world --center` are `<lat,lon>`; the pin manifest is `bbox {west,south,east,north}`; Nominatim's `boundingbox` is `[south, north, west, east]` as strings; game space is `x=+east, z=−north`. One swap puts a Putrajaya point in the Indian Ocean or turns a Malaysia bbox into a polar one. In Malaysia (lat ≈ 3, lon ≈ 101) a swap is not obviously absurd numerically (both are in range), so validation passes and the bake fetches the wrong tiles.

**Why it happens:**
The values are all "just numbers" and each boundary is written by a different piece of code.

**How to avoid:**
One conversion module with named functions (`lngLatToCenter`, `nominatimBoxToBbox`, `bboxToMetres`) and round-trip fixtures (the repo already has the "one transform, round-trip and mirrored-anchor fixtures" law from v2.1). Validate ranges (`lat ∈ [-90,90]`, `lon ∈ [-180,180]`) and record a sanity check that the chosen center is inside the drawn bbox. Display both forms in the UI (`lat, lon` and `lon, lat`) only if labelled explicitly.

**Warning signs:**
A test bbox in Malaysia decoding to lat 101; the map marker outside the rectangle; `--center 101.68,2.93` accepted.

**Phase to address:**
P1 (client math) with P2 revalidation server-side.

---

### Pitfall F2: Confusing degrees with metres and ignoring the cosine of latitude

**What goes wrong:**
A dragged rectangle is in degrees; presets are metres; `metresPerDegree` returns `lat ≈ 111,195 m/°` but `lon ≈ 111,195·cos(lat)` (`toolkit/lib/geo/project.js:11-15`). At Malaysia's latitude (≈ 3°) the cosine is ≈ 0.998 so the error looks negligible locally, which hides the bug; at higher latitudes it is large, and the code should be correct generally. Passing `Δdegrees` as `--bbox WxH` makes a 0.02° box a 0.02 m box (graph sanity failure) or, inverted, a 20 m box a 2,000 m box. The live preview then promises one size and the bake produces another.

**Why it happens:**
`Δlon` and `Δlat` look interchangeable at the equator.

**How to avoid:**
Convert with the shared `metresPerDegree(centerLat)` for both axes (`widthM = Δlon · m.lon`, `heightM = Δlat · m.lat`), mirror the function in the viewer page only under the PROBE-mirror law with a check asserting equality to `toolkit/lib/geo/project.js:11-15` (exactly like `WIDTH_TABLE_VIEWER` in `app.js:29-43`). Display metres in the preview and assert preview→request round-trip within a rounding tolerance.

**Warning signs:**
Preview says 2400×2000 m, manifest says 21.6×18.0 m; the same rectangle gives different sizes when moved north.

**Phase to address:**
P1, revalidated in P2.

---

### Pitfall F3: Antimeridian, poles, and MapLibre world wrapping

**What goes wrong:**
Panning past ±180° gives longitudes outside `[-180,180]` (MapLibre renders world copies); a rectangle crossing the antimeridian has `west > east`; Web Mercator clamps latitude around ±85.05 but the bake's equirectangular math can derive `south/north` beyond ±90 for a large window near the edge. `bake-extract` rejects an out-of-range derived bbox (`bake-extract.js:2482-2485`) but only after the user waited, and `generate-world` does not re-derive/validate the bbox at all (it trusts center/W/H for world bounds only).

**Why it happens:**
Kuala Lumpur is far from the antimeridian and the poles, so local testing never sees it.

**How to avoid:**
Normalize longitude to `[-180,180)` before use; reject `west >= east` with a clear message (or split into two boxes, out of scope); clamp latitude to the Mercator limit (±85.05112878) and reject a derived bbox beyond ±90; validate that the drawn rectangle's center and size survive a round-trip. Record the limits in the UI copy.

**Warning signs:**
`west: 179.9, east: -179.9`; a request with `lat: 89`; `tileRangeForBbox` throwing after the network stage.

**Phase to address:**
P1 (prevention in the UI), P2 (server revalidation).

---

### Pitfall F4: No size cap → the bake blow-up returns

**What goes wrong:**
A custom W×H input accepts `100000x100000` (or a Nominatim city bounding box is used directly). The tile-range backstop is `MAX_TILE_RANGE = 3000` tiles (`geo/project.js:49-70`) which at z14 is thousands of km²; the Phase 17 bake measured a 51.7-minute O(F³) dissolve before the ordered-pair fix, and a huge window still means hundreds of tiles, hundreds of thousands of features, minutes-to-hours of CPU, multi-GB memory in dissolve/generate, and an `osmium extract` over a huge bbox if the artifact scan switches to PBF. On the other end, a 1 m box produces no roads and fails graph sanity after the network work.

**Why it happens:**
The verb's validation is a backstop, not a product limit; the UI has no min/max.

**How to avoid:**
- UI min/max: e.g. min 200 m per side, max 5000 m per side and max area ≈ 25 km² (calibrate against the Putrajaya 2400×2000 = 4.8 km² precedent), max aspect ratio (e.g. 3:1).
- Cap the tile count tighter than `MAX_TILE_RANGE` for the job path (the job knows z14: reject > N tiles before spawning), and reject a Nominatim bounding box larger than the cap (use it to center/zoom, not as the bake window).
- Server revalidates the same limits (never trust the page).
- Preflight osmium/PBF availability before a long job when the pin is likely to switch to PBF.

**Warning signs:**
A custom size of `9999x9999`; the job running > 10 minutes with no completion; memory climbing in the child; a Nominatim result whose bbox spans a whole city.

**Phase to address:**
P1 (UI limits) and P2 (server limits), with P4 proving one bounded location.

---

### Pitfall F5: Using the click point as `--center` instead of the bbox midpoint

**What goes wrong:**
The user drags a rectangle and the request sends the click/drag start as `center` with the rectangle's W×H. `bake-extract` derives the bbox as `center ± W/2, H/2` (`deriveBbox`, `bake-extract.js:124-132`), so the baked window is offset by half the rectangle from what the user drew; the preview and the actual extract disagree, and the marker/rectangle no longer correspond to the pin.

**Why it happens:**
The first click is the natural "point I chose".

**How to avoid:**
For a drawn bbox, `center = ((west+east)/2, (south+north)/2)` and `W/H` from the rectangle's metre extents; for a plain click, center = point and W/H from the preset. Show the derived bbox back in the preview ("pin window: 2400×2000 m centered ..."). A check asserts the sent bbox equals the drawn bbox within tolerance.

**Warning signs:**
The rectangle drawn on screen and the manifest bbox differ by half the size; the spawn is near the rectangle edge.

**Phase to address:**
P1.

---

### Pitfall F6: Treating the world and the landuse texture as the same rectangle

**What goes wrong:**
`generate-world` sets `worldBounds = W×H` but `textureBounds = span×span` with `span = max(W,H)` (`generate-world.js:1061-1065`). For the Putrajaya 2400×2000 window the landuse/minimap texture domain is 2400×2400: the painted city is stretched/padded relative to the world, and the cost of the texture is `span²` regardless of area. A UI preview that draws only W×H hides the square domain; a 100×5000 window (allowed by "custom size") costs a 5000² texture for 0.5 km² of world. In-game the minimap/landuse cover more than the drivable world, and the user's "preview" does not match what the game shows.

**Why it happens:**
The square texture bounds are an engine constraint (recorded in v2.1) that is invisible in the CLI JSON.

**How to avoid:**
- Cap the aspect ratio and `max(W,H)` (see F4); document that texture memory scales with `max(W,H)²`.
- The live preview shows both rectangles: the world W×H and the square texture domain, with a note.
- The create tool's own check asserts preview dimensions equal the generated `map.json` bounds/sidecar `params.bboxW/H` for the E2E world.

**Warning signs:**
A generated non-square world whose landuse looks squashed; heap/GPU memory much larger than the world area suggests; the preview shows a different aspect than the in-game minimap.

**Phase to address:**
P1 (preview) and P4 (E2E visual sanity).

---

### G. Auto-open viewer

---

### Pitfall G1: `window.open` after the async job completes is popup-blocked

**What goes wrong:**
The page calls `window.open('/__viewer/')` in the poll callback when the job finishes. Because it is no longer inside the user gesture, Chrome/Edge blocks it; the user sees a census summary but no viewer, and the code thinks it opened (the return value is `null` if checked, but often ignored).

**Why it happens:**
The open call is written next to the completion handler.

**How to avoid:**
Render an explicit link/button "Open viewer" (user gesture) and/or navigate the create page itself to the viewer URL; if auto-open is kept, check the return value and fall back to a visible link. Also persist the last job id so a reload can reopen it.

**Warning signs:**
A popup-blocked icon in the address bar; the viewer tab appears during manual testing but not in the E2E check.

**Phase to address:**
P3.

---

### Pitfall G2: The viewer always shows Putrajaya, not the new pin

**What goes wrong:**
The viewer resolves `/__extract/active.json` and `/__extract/<pin>/features.geojson`; the `/__extract/` mount is hardcoded to `mods/putrajaya_test/extract` (`serve.js:218-221`). A new location baked into `mods/<world>/extract` is invisible to the viewer: auto-open succeeds but shows the wrong city (or the old pin). The extract mount also allowlists only `active.json` and `<pin>/features.geojson` (`serve.js:322-328`), so parameterizing it is not a one-line change.

**Why it happens:**
The fixed mount was designed for exactly one extract.

**How to avoid:**
Decide explicitly in P3: either (a) extend the mount to a parameterized root (e.g. `/__extract/<world>/...` or a query validated against a world allowlist, keeping the allowlist of served files and updating `check-viewer` serve probes), or (b) copy the new pin into the existing root under a new dated pin and flip its `active.json` (only if G3 is solved). Never silently show Putrajaya for an Ampang job; the census panel should name the pin it opened. Add a check that the auto-opened URL's pin equals the job's pin.

**Warning signs:**
The viewer header says the Putrajaya pin counts after a different location's job; the job's pin name never appears in the viewer; a symlink/junction hack under the extract root.

**Phase to address:**
P3.

---

### Pitfall G3: Flipping the shared `active.json` breaks the existing gates

**What goes wrong:**
The simplest way to make the viewer see the new pin is to write into `mods/putrajaya_test/extract` and flip its `active.json`. But `tools/check-viewer.js` asserts the active pin is the fresh Putrajaya pin (dated `__pbf` pattern, not the historical one), that its counts equal the historical pin's 485/1442/4/1197, and that `app.js` bbox constants equal the active manifest within 1e-6; `check:bake --final-pin` locks the active pin too. The moment a job flips it, `npm run check:viewer` and `npm run check:bake` fail, and the v2.2 requirement "existing Putrajaya gate rows stay green" is violated.

**Why it happens:**
The viewer is designed around one active pin, and the creation tool wants exactly that mechanism.

**How to avoid:**
Keep the creation tool's pins out of the gated extract root (separate world/root), parameterize the viewer mount (G2), or restore `active.json` in the job/E2E teardown. Record the decision; the E2E check must assert the Putrajaya `active.json` is byte-identical before/after and that `check:viewer` still passes.

**Warning signs:**
`check:viewer` fails right after a creation-tool run; `active.json` mtime changes; the historical pin counts marker fails.

**Phase to address:**
P3, verified in P4.

---

### Pitfall G4: Stale page or cached module hides the new data

**What goes wrong:**
The viewer tab was already open before the job; the code focuses it (`window.open(url, 'viewer')`) without reloading, so the old pin stays on screen. ES module imports are cached per URL, and MapLibre's worker is a module too; even a reload may reuse the browser cache if a response lacks `no-store` (the extract mount sets `no-store`, `serve.js:333`, but a misconfigured new mount might not).

**Why it happens:**
"No-store" is applied in one branch and easily forgotten in the new job/extract route.

**How to avoid:**
Every dynamic response (active pointer, features, job status) carries `Cache-Control: no-store`; the auto-open either opens a fresh tab with a unique name/query or reloads the existing same-origin tab via its window reference; the check fetches twice and asserts the second response reflects the flip.

**Warning signs:**
Two fetches return the old pin; the viewer shows old counts until a hard reload.

**Phase to address:**
P3.

---

### H. Deploy

---

### Pitfall H1: Deploying into the build the game is being served from (non-atomic wipe)

**What goes wrong:**
`deployThreeWorld` starts by `fs.rmSync(buildDir)` and copying the ~124 MB capture (`deploy.js:381` via `deployDirectory`), then applies the overlay. If `toolkit serve` is serving that build (the normal state while the user plays), every request during the copy window gets 404 or a half-written file; a running gate/verify fails; on Windows the `rmSync` can throw `EBUSY`/`EPERM` when a handle is open (antivirus, a memory-mapped file, a second process) and leave a half-deleted build. A cancel mid-deploy leaves the build unusable.

**Why it happens:**
Deploy was designed as a CLI operation run between sessions, not as a live "one-click" action.

**How to avoid:**
- Deploy into a staging directory (`builds/.staging-<world>-<id>`), verify `map.json` names and the entry check there, then swap with rename (target → backup, staging → target, delete backup) and retry on Windows locks; keep the old tree on failure.
- Refuse to deploy while any job is running, and warn (with the port) when a serve is likely running on the target; the launch hint says "reload the game tab after deploy".
- Never deploy to `captures/`, `builds/metro`, or the tree currently used by an in-flight gate.
- Use `rmSync` with `maxRetries`/`retryDelay` and a clear error naming the locked path.

**Warning signs:**
LINK FAILED in the game right after a deploy; `EBUSY`/`EPERM` in the deploy log; a build dir with missing `maps/metro`; gate rows failing during a deploy window.

**Phase to address:**
P3, exercised in P4.

---

### Pitfall H2: Deploying the wrong tree

**What goes wrong:**
The target build dir comes from the request, from `latestBuild()` (mtime heuristic, `serve.js:235-243`, cwd-relative and could be `builds/metro`), or from a stale assumption, so the one-click deploy overwrites the pristine metro capture or the Ampang shell instead of the intended build. Similarly `deployThreeWorld` is hardcoded to read `mods/putrajaya_test/overlay/maps/putrajaya_test` (`deploy.js:347`): deploying a newly generated world while that tree still holds Putrajaya ships the old city under the new name (the name tripwire catches only a name/dir mismatch, not a wrong-location world with the right name).

**Why it happens:**
"Deploy the world I just made" is not the same "build dir" the CLI defaults to.

**How to avoid:**
A server-side fixed table `world → {buildDir, modDir, deployArgs}`; the request only names a world that exists in the table; no defaulting to `latestBuild()`; protected entries (`metro`, `ampang`, `capture`) cannot be targets; assert the deployed `map.json` sidecar/generation record matches the job's pin and params (hash identity), not just the name.

**Warning signs:**
`builds/metro` mtime changes; the deployed world's generation record names a different location; a request field named `build`/`dir` on the deploy route.

**Phase to address:**
P3.

---

### Pitfall H3: "Deploy succeeded" but the game cannot boot the new world

**What goes wrong:**
The blueprint has more hardcoded gates than the deploy step covers:
- `WORLDS` is frozen in `toolkit/lib/worlds.js:7`; `toolkit serve` returns 400 for a document with `?map=<new>`.
- The static title shell in `mods/ampang/overlay/index.html` carries its own world-card literal (the one allowed duplicate), and `tools/check-title-layout.js` asserts the button count matches the served build's worlds.
- The game bundle's map routing (`Rm` splice) was written for the three shipped worlds; whether a fourth world's `/maps/<world>/...` requests are routed by it must be measured, not assumed.
- `deployThreeWorld` only knows `putrajaya_test`.
So the deploy copies files, the launch hint opens `/?map=<new>` → 400, or the title shows no card, or the bundle asks for metro paths. The E2E "boot + drive" then fails at the last step.

**Why it happens:**
"Add a world" looks like a data operation; v2.1 research already proved it needs a guarded splice and allowlist edits.

**How to avoid:**
Decide in P3/roadmap which of these is true for v2.2:
- **(a) Reuse an existing world id** (e.g. a dedicated development world or `putrajaya_test`) and accept overwriting its data (breaks v2.1 gate rows unless they are re-baselined) — likely unacceptable given "existing Putrajaya gate rows stay green";
- **(b) Register the new world**: update `worlds.js`, the shell card literal, the `Rm` routing splice (guarded, counted anchor, `--check/--revert`, capture pristine), `deployThreeWorld` (or a generic deploy), the title-layout check, and the serve whitelist. This is a real scope item, not a UI detail;
- **(c) Boot the E2E via a direct URL on a build whose maps tree contains the new world** and keep the title shell untouched, if the serve whitelist and bundle routing can be satisfied.
Whichever is chosen, a check must prove the exact launch hint URL returns a document 200 and that the world's map.json is fetched by the bundle.

**Warning signs:**
The launch hint URL returns `400 bad world`; no title card; LINK FAILED for the new world; `check-title-layout` fails after adding a card; the E2E uses a URL that bypasses the shell while claiming a title flow.

**Phase to address:**
P3 (wiring) and P4 (boot proof); the roadmap must scope it explicitly.

---

### I. Check-scan interactions

---

### Pitfall I1: New viewer JS swept into `check-viewer`'s zero-network scan

**What goes wrong:**
`check-viewer`'s zero-network scan reads exactly `app.js` and `index.html` (`check-viewer.js:1065-1081`) and forbids every external URL except the single attribution entry. If `create.js` (which must fetch Nominatim) is added to that scan set — by a well-meaning "scan all JS in the viewer dir" refactor or by putting create code inside `app.js`/`index.html` — the check fails on a legitimate URL, and the tempting fix is to weaken the viewer's zero-network rule, which would destroy a real contract.

**Why it happens:**
"All first-party viewer files" sounds more thorough than an explicit list.

**How to avoid:**
Keep `check-viewer`'s file list explicitly `app.js` + `index.html` (unchanged), place the create page in its own files (`create.html`, `create.js`), and write a separate `check-create` that allows exactly one external host (Nominatim) plus the OSM attribution handling, with its own negative fixtures (second host, key token, non-allowlisted fetch). Assert in `check-viewer` (or check-create) that the viewer's scan set is still exactly the two files.

**Warning signs:**
`check:viewer` failing with a Nominatim URL violation; a diff that changes `appText`/`htmlText` to a directory listing; the create page's script tagged into `index.html`.

**Phase to address:**
P1 (new check) and P4 (gate stays green).

---

### Pitfall I2: New check scripts tripping `check-bake-extract`'s offline scan (fragment-token discipline)

**What goes wrong:**
`check-bake-extract` scans **every** `toolkit/lib/*.js` and every `tools/check-*.js` for the vector-tile package token, pbf import forms, and the OpenFreeMap TileJSON URL (`check-bake-extract.js:854-882`). A new `check-jobs.js` or `toolkit/lib/jobs.js` that legitimately mentions `@mapbox/vector-tile` (e.g. copying decode logic into a comment) or the TileJSON URL, or a check that constructs the forbidden token as a plain literal, fails `npm run check:bake`. House discipline (see `check-viewer.js:191-207` comments) is to assemble forbidden tokens from fragments so a check never carries the plain literal it hunts for.

**Why it happens:**
The offline scan's file set is broad and invisible when writing a new script.

**How to avoid:**
Run `npm run check:bake` early after adding any JS under `toolkit/lib/` or `tools/check-*.js`; keep decode/network tokens out of new files or build them from fragments; place job code where the scan allows it (the `fetch(` scan is narrower than the token scan); add a self-check fixture if the new check needs to look for those tokens.

**Warning signs:**
`offline-scan` failures naming the new file; a check failing on its own literal.

**Phase to address:**
P1/P2 (as files are added), verified in P4.

---

### Pitfall I3: Tripping the serve-contract source scan (`activeMap`, `/__map/`)

**What goes wrong:**
`serve-contract.js` reads `toolkit/lib/serve.js` and asserts the source contains **zero** `activeMap` identifiers and zero `/__map/` strings (`serve-contract.js:145-158,360-366`). Job code that stores "the active map" in a variable called `activeMap`, or a comment/route string containing `/__map/`, fails `npm run serve:contract` even though behaviour is fine. Comments are stripped for the count but the marker still reports a failure if code matches.

**Why it happens:**
A natural variable name for a job registry field collides with the retired global's name.

**How to avoid:**
Name job state `activeJob`, `jobWorld`, `currentWorld`; never write `/__map/` in serve.js; run `npm run serve:contract` after touching serve.js.

**Warning signs:**
`serveHasNoMapState` false with `activeMap×1`; a comment mentioning the old route.

**Phase to address:**
P2.

---

### Pitfall I4: A check that cannot fail, or a feature that never enters the gate

**What goes wrong:**
The new create/job checks pass on the happy path but have no negative fixture (the house law from v2.0: "every phase so far has shipped gates that passed without evidence"), or the new checks are never added to `tools/run-verify-gate.js` rows, so they are not a gate. Conversely, adding a slow browser E2E as a default gate row makes every future gate run slow and flaky, so the team starts skipping it.

**Why it happens:**
Writing a check that passes is easy; designing it so it fails for the right reason takes effort.

**How to avoid:**
`--self-check` with in-memory fixtures that must be detected (second external host, traversal world name, injected flag, foreign Origin, oversized body, cross-chunk line), the same helper functions used by the real run. Add the fast checks to the gate as `kind: 'check'` rows with `expectJson`; keep the live browser E2E as a phase-level proof or a `--skip-...`-able row, with its result recorded. Update any gate row-count expectations.

**Warning signs:**
`--self-check` prints PASS while the fixture is unchanged; the check exits 0 when the feature is deleted; the new check is not listed by `node tools/run-verify-gate.js --list-rows`.

**Phase to address:**
P4 (gate integration), designed from P1/P2.

---

### J. Windows-specific quirks

---

### Pitfall J1: Windows path semantics leaking through validation

**What goes wrong:**
`world = "con"` passes a lowercase identifier regex but is a reserved device name (writing goes to the console device or fails); `World` and `world` are the same directory; `world.` and `world ` are stripped to `world`; `C:foo` is drive-relative and resolves against the per-drive cwd; `\\server\share` is UNC and `path.resolve` keeps it absolute; `\\?\` prefixes bypass normalization; an 8.3 short name (`PROGRA~1`) or a junction can point elsewhere; a path over 260 chars fails in tools that do not use long-path support (osmium). Forward vs back slashes matter in URLs (`serve.js` normalizes `\` → `/`) but the job body is not a URL.

**Why it happens:**
POSIX habits ("a name is a name", "paths are strings") and tests written only on the happy spelling.

**How to avoid:**
The A3 grammar plus a reserved-name denylist; reject absolute, drive-relative and UNC inputs (the endpoint takes no paths at all, which sidesteps most of this); compare paths case-insensitively only after `realpathSync.native` (the existing serve pattern); keep world names short; never pass a `\\?\` or `~1` path to a spawned tool.

**Warning signs:**
`mods/CON` created; `EBUSY`/`EINVAL` on a valid-looking name; two worlds colliding; a path over MAX_PATH.

**Phase to address:**
P2.

---

### Pitfall J2: File locks (`EBUSY`/`EPERM`) on delete/rename

**What goes wrong:**
Windows refuses to delete or rename a file with an open handle (no POSIX unlink-after-open). `fs.rmSync(buildDir)` or `rename(outAbs, backupAbs)` during deploy/cancel fails while the game server, a running child, or an antivirus scan holds a file. The job then reports a hard failure after minutes of work, or leaves a half-state.

**Why it happens:**
The same code works on Linux CI.

**How to avoid:**
`rmSync`/`renameSync` with retries and delay; ensure no child holds the tree (single-flight, kill before cleanup); keep the backup until the new tree is verified; report the locked path in the error; consider deploying from a staging tree and swapping only when the target is idle.

**Warning signs:**
Intermittent `EPERM` in deploy; `.old-<pid>` or `.tmp-<pid>` dirs left behind.

**Phase to address:**
P2/P3.

---

### Pitfall J3: `osmium` resolution and console/encoding assumptions

**What goes wrong:**
`spawnSync('osmium', …)` relies on PATH; if the installed thing is a `.cmd` shim, `shell:false` fails with `ENOENT` (Node cannot execute `.cmd` without a shell), and the error message says "osmium is not available" even though it is. Also child output on Windows is CRLF, and PowerShell's default console encoding can mangle non-ASCII names in copied commands.

**Why it happens:**
The PBF leg is optional and rarely exercised; developers test with the MVT path.

**How to avoid:**
Preflight `osmium --version` (already in `bake-extract.js:2076-2081`) and surface the exact failure; if a shim is the norm, resolve the real `.exe` path explicitly rather than enabling a shell; strip `\r`; keep UTF-8 assumptions in the UI and check.

**Warning signs:**
"osmium not available" while `osmium --version` works in PowerShell; a failing PBF leg on a fresh location.

**Phase to address:**
P2 (preflight for jobs) and P4 (E2E may hit the PBF leg).

---

## Technical Debt Patterns

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| In-memory job registry only | No persistence code | Jobs vanish on reload/restart; the page must handle 404 and re-run | Always for v2.2 (dev-only, single user); record it and show "job lost, re-run" |
| Polling every 1 s instead of SSE | Trivial code, survives reloads | Slightly chatty; fine locally | Always at this scale |
| Single active job | No queue | Users wait during a multi-minute bake; a second click gets 409 | v2.2 yes; revisit if batching appears |
| Parsing stderr text for decoration | No verb changes | Breaks on copy edits; must never drive state | Only as decoration, never state |
| Reusing the fixed `/__extract/` mount | Zero serve changes | The viewer shows Putrajaya for other worlds | Only if the auto-open target is Putrajaya; otherwise parameterize |
| Reusing `putrajaya_test` as the creation world | No allowlist/shell/deploy changes | Overwrites the v2.1 world and its gate baselines | Only if the gate rows are explicitly re-baselined (contradicts v2.2 scope) |
| `child.kill()` instead of `killTree` | One line | Orphaned osmium holds locks; "cancelled" jobs keep running | Never on Windows |

## Integration Gotchas

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| `toolkit serve` (node:http) | Treating it as GET-only and forgetting method/body branches | Branch on the normalized path and `req.method` before the viewer mounts; jobs off by default; keep `serve-contract` green (no `activeMap`, no `/__map/`) |
| `generate-world` | Relying on the active pin pointer | Pass `--pin` with the job's extract root; pass `--out` server-derived; remember it replaces an existing out dir |
| `bake-extract` | Assuming `--out` is cwd-relative (it is repo-relative) or that it never flips state (it flips `active.json`) | Resolve consistently, run with `cwd: REPO`, and account for the active-pointer flip |
| `deploy` | Assuming a generic `--map <world>` branch exists | It is hardcoded for `putrajaya_test`; either extend it or scope the world id |
| Viewer `/__extract/` mount | Assuming it follows the active pin of any world | It is a fixed mount to `mods/putrajaya_test/extract` with a two-shape allowlist |
| `WORLDS` allowlist | Adding files without registering the world | Update worlds.js + title shell + bundle routing + deploy, or the game 400s / LINK FAILED |
| Nominatim | Setting a User-Agent (browsers cannot) or assuming CORS forever | Rely on Referer from the served page, cache, throttle, explicit submit, switchable endpoint |
| MapLibre vendored build | Reaching for a draw plugin or boxZoom | Plain mouse events + GeoJSON layers; keep the pick map north-up pitch 0 |
| `check-bake` offline scan | Adding a plain forbidden literal to a new check | Assemble tokens from fragments; run `check:bake` early |
| `serve-contract` source scan | Naming job state `activeMap` | Use another name; never write `/__map/` in serve.js |

## Performance Traps

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Unbounded bake window | Minutes-to-hours bake, GB heap, osmium over a huge bbox | UI + server min/max side and area, tile-count cap | Immediately with a city-scale Nominatim bbox |
| Square texture span for extreme aspect | Texture memory `max(W,H)²` for tiny area | Aspect-ratio cap, span cap | At span > ~4 km on a 1:5 window |
| Log tail without a ring buffer | Memory grows per job | 40 lines / 8 KiB ring, 20 finished jobs | After dozens of jobs or a huge stack trace |
| Polling payload carrying full logs | Every 1 s poll transfers the whole job history | Return only the tail and summary; cap | With multi-MB logs |
| Copying the 124 MB capture per deploy | Deploy takes tens of seconds; the game 404s meanwhile | Stage + swap; do it once per deploy | Every deploy while serving |
| Re-baking on every keystroke/pan | Nominatim ban, CPU storms | Explicit submit only, cache, throttle | Immediately |
| Keeping finished job child streams referenced | Server never exits in checks | Clean up on `close` | In every check run |

## Security Mistakes

| Mistake | Risk | Prevention |
|---------|------|------------|
| Trusting "localhost" (no Host/Origin checks) | CSRF / DNS rebinding can execute bakes and deploys | Host allowlist, Origin loopback+port, JSON content-type, remoteAddress loopback, optional token |
| Passing request strings into argv | Flag injection, arbitrary file reads/writes via verb flags | Frozen argv templates, typed re-serialization, no flag forwarding |
| Taking `out`/`build` paths from the request | Traversal, clobbering the shipped worlds, drive-escape, junction escape | Server-derived paths, realpath containment, protected-set denylist |
| Parsing any content type / unbounded body | Memory DoS, cross-origin simple-request writes | 16 KiB cap, `application/json`, closed schema, `req.destroy()` on exceed |
| Side-effectful GET / no method check | `<img src>` or link prefetch triggers a job | POST/DELETE only, method asserted |
| Echoing absolute paths/env/stack traces in job responses | Local information disclosure to a rebinding page | Return derived repo-relative paths, stage, census; keep the full error in the log tail |
| Job log tail serving arbitrary file content (if logs are read from disk by id) | Traversal via job id | Logs in memory keyed by UUID; ids validated as UUIDs |
| Deploy target from the request | Overwriting `captures/live` or `builds/metro` | Fixed server-side target table, protected denylist |

## UX Pitfalls

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Blank map with no basemap and no reference | User cannot tell where they are | Markers, coordinate readout, search results, maybe a coarse OSM reference is forbidden (second host) — show the coordinate/scale readout prominently and let a search result recenter |
| No visible bbox ↔ W×H linkage | User draws 2400×2000 m but sees only a rectangle | Live readout: west/south/east/north, W×H metres, center lat/lon, texture domain |
| Silent popup blocking | "Auto-open" does nothing | Explicit link/button fallback |
| No progress detail for a 5-minute bake | User thinks it hung and re-clicks | Stage, elapsed time, log tail, disabled start button, 409 explained |
| Errors as raw JSON/stack | User cannot act | Human message from `stage`/`error`, full detail in the tail |
| No cancel | User waits for a doomed job | Cancel button backed by `killTree`, status `cancelling` → `cancelled` |
| Deploy with no reload instruction | User sees the old city | Launch hint with the exact URL and "reload the game tab" |
| Job state lost on reload | Confusing empty page | Persist the last job id in sessionStorage and reattach via GET |

## "Looks Done But Isn't" Checklist

- [ ] **Job endpoint validation:** Often missing the negative fixtures (traversal world name, injected flag, foreign Origin, oversized body) — verify each is refused AND starts no job.
- [ ] **Argument safety:** Often missing the proof that `shell:false` and a fixed template are used — verify by asserting the argv the runner would spawn for a hostile body.
- [ ] **Containment:** Often missing the junction/symlink case and the case-insensitive compare — verify with a fixture junction like `check-viewer` does.
- [ ] **Loopback security:** Often missing the Host check (rebinding) and the text/plain POST (CSRF) — verify both are refused.
- [ ] **Cancellation:** Often marked cancelled before the process dies — verify the tree is gone (`tasklist`) and the lock is released.
- [ ] **Server exit:** Often leaves the child alive or the loop referenced — verify no node/osmium child remains and the check process exits.
- [ ] **Progress:** Often parses prose and breaks on rename — verify stages still advance after changing a log string, and that a failed verb shows its stage/error.
- [ ] **Viewer handoff:** Often opens Putrajaya or a stale tab — verify the opened URL's pin equals the job pin and the second fetch reflects a flip.
- [ ] **Deploy:** Often overwrites the wrong tree or a live one — verify the target table, protected denylist, staging swap and the exact launch URL 200.
- [ ] **New world bootability:** Often missing the allowlist/shell/bundle-routing changes — verify the launch hint URL returns a document 200 and the bundle requests the world's map.json.
- [ ] **Gates unchanged:** Often missing the Putrajaya `active.json` byte-identity check — verify `check:viewer` and `check:bake --final-pin` still pass after the E2E.
- [ ] **Check scans:** Often missing the new files in `check-bake`'s broad scan or sweeping create.js into `check-viewer`'s zero-network scope — verify both checks pass and the file lists are explicit.
- [ ] **Windows:** Often missing reserved names, case collisions, locks and CRLF handling — verify with a name like `con`, a redeployed locked build, and a log line ending in `\r`.

## Recovery Strategies

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Orphaned child / locked PBF | MEDIUM | `taskkill /PID <pid> /T /F`, delete `.osmium-*` and `.tmp-*`, re-bake |
| Half-deployed build | MEDIUM | Restore the backup tree or redeploy from the capture (`deploy --pristine` for metro, the three-world command for putrajaya) |
| Flipped Putrajaya `active.json` | LOW | Restore the saved `active.json` bytes and re-run `check:viewer` |
| Overwritten world | HIGH | Regenerate from the pin (`generate-world --pin`) if the pin survives; the dated pins are never overwritten, which is the safety net |
| Nominatim block | MEDIUM | Stop requests, add the documented Referer/attribution/cache, wait out the block; switch to the proxy endpoint |
| Job registry crash (server) | LOW | Restart serve; jobs are in-memory by design; re-run |
| Corrupt log buffer / memory growth | LOW | Restart serve; cap added |
| Gate broken by a new file in a scan | LOW | Rename/relocate the file or assemble tokens from fragments; re-run the check |

## Pitfall-to-Phase Mapping

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| A1 shell/argv injection | P2 | Job check: hostile body → asserted argv equals the template |
| A2 out path from request | P2/P3 | Negative fixture: traversal/absolute/junction out refused; protected world untouched |
| A3 world-name grammar | P2/P3 | Negative fixtures for `..`, `a/b`, `a\b`, `CON`, `World`, non-allowlisted; launch URL 200 |
| A4 flag forwarding | P2 | Template assertion; `--force-pbf` cannot be enabled from the body |
| A5 body parsing | P2 | 413/415/400 fixtures; schema rejects strings/arrays/extra keys |
| B1 CSRF/rebinding | P2 | Foreign Origin/Host/text-plain fixtures refused, no job started |
| B2 all-interface bind | P2 | `--jobs` refuses non-loopback host / remoteAddress enforced |
| C1 orphan tree on exit | P2 | Close the server mid-job; no child remains |
| C2 cancel tree on Windows | P2 | Cancel; `tasklist` clean; status cancelled after exit |
| C3 same-world races | P2/P3 | Second concurrent job 409; generate uses the explicit pin |
| C4 cross-process lock | P2 | Second serve refused by lock |
| C5 log/history growth | P2 | Ring buffer assertions; process exits after close |
| D1 progress from text | P2 | Rename a log string; stages unchanged |
| D2 chunk/CRLF/multibyte | P2 | Fixture chunks split mid-line and mid-char |
| D3 exit-code success | P2 | Empty stdout + exit 0 is a failure, not a pass |
| E1 Nominatim policy | P1 | No input-driven search; throttle/cache/attribution assertions |
| E2 CORS/Referer failure | P1 | Error state shown; second-host fixture flagged |
| F1 lat/lon order | P1/P2 | Round-trip fixtures; server range check |
| F2 degrees vs metres | P1/P2 | Preview equals manifest within tolerance; cos(lat) mirror equality |
| F3 antimeridian/poles | P1/P2 | Wrapped lon normalized; west≥east rejected; lat clamps |
| F4 size caps | P1/P2 | Oversize/undersize fixtures refused before spawn |
| F5 center vs midpoint | P1 | Sent bbox equals drawn bbox |
| F6 square texture bounds | P1/P4 | Preview shows both rectangles; generated world sanity |
| G1 popup blocked | P3 | Link fallback present; E2E uses the link |
| G2 fixed mount shows Putrajaya | P3 | Opened URL pin equals job pin |
| G3 active.json gate collision | P3/P4 | Putrajaya active.json byte-identical after E2E; check:viewer green |
| G4 stale tab/cache | P3 | no-store assertions; existing tab reload |
| H1 deploy in use / non-atomic | P3 | Staging swap; no 404 window; retry on lock |
| H2 wrong tree | P3 | Fixed target table; protected denylist; hash identity |
| H3 new world not bootable | P3/P4 | Launch URL document 200; bundle fetches the world map; drive proof |
| I1 check-viewer scan scope | P1/P4 | check:viewer green; explicit file list asserted |
| I2 check-bake scan/fragments | P1/P2/P4 | `npm run check:bake` green |
| I3 serve-contract scan | P2 | `npm run serve:contract` green |
| I4 gate integration/fixtures | P4 | `--self-check` detects injected violations; rows listed by `--list-rows` |
| J1 Windows names/paths | P2 | `con`, case-collision, UNC fixtures refused |
| J2 file locks | P2/P3 | Retry and clear error; no half state |
| J3 osmium shim | P2/P4 | Preflight error names the real cause |

## Sources

- Repo read 2026-12-09: `toolkit/lib/serve.js` (all-interface bind line 252, fixed mounts 218-221, no-store 333), `toolkit/lib/serve-contract.js` (source scan 145-158, 360-366), `toolkit/lib/generate-world.js` (cwd-relative out 979, square texture bounds 1061-1065, tmp/backup write 1142-1269), `toolkit/lib/bake-extract.js` (repo-relative out 2472, bbox derivation 124-132, osmium spawnSync 2076-2115, active.json flip 1681-1687), `toolkit/lib/deploy.js` (three-world hardcode 339-405), `toolkit/lib/worlds.js` (frozen allowlist), `toolkit/lib/verify.js` (`killTree` 88-96), `toolkit/viewer/app.js` (pin regex 237, fetch 229-241), `tools/check-viewer.js` (scan scope 1065-1081), `tools/check-bake-extract.js` (offline scan 837-883), `tools/run-verify-gate.js` (row contract 1-80), `.planning/PROJECT.md` (v2.2 scope)
- Nominatim Usage Policy, https://operations.osmfoundation.org/policies/nominatim/ (read 2026-12-09): 1 req/s max, Referer/UA identification, attribution/ODbL, proxy+cache, no autocomplete, no systematic queries, switchable service
- Parallel stack research (`.planning/research/STACK.md`): measured `Access-Control-Allow-Origin: *` on nominatim.openstreetmap.org (2026-12-09); localhost Referer acceptance unverified
- Node.js `child_process` / Windows process-tree behaviour and `taskkill /T /F` as implemented in `toolkit/lib/verify.js`
- Browser same-origin/CORS/CSRF/DNS-rebinding fundamentals (Host cannot be forged by page script; simple requests skip preflight; CORS does not stop CSRF)
- `.planning/milestones/v2.1-phases/15-offline-maplibre-viewer/15-REVIEW.md` and `15-REVIEW-FIX.md` (NUL crash, bare-mount, hollow traversal probes, Windows junction containment) as the house precedent for adversarial serve findings
- `LAST_UPDATE.md` (two user-owned node processes must never be killed)

---

*Pitfalls research for: v2.2 Creation Tool UI*
*Researched: 2026-12-09*
