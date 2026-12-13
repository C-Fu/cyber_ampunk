---
phase: 19-job-server-foundation-creation-root
plan: 01
subsystem: infra
tags: [job-server, control-plane, serve, child-process, security, creation-root, killTree]

# Dependency graph
requires:
  - phase: 16-putrajaya-world
    provides: locked Putrajaya pin pointer + world tree (hash-asserted untouched by job runs)
  - phase: 17-building-fillers-parameterization
    provides: generate-world output consumed by the job's census stage
provides:
  - "toolkit/lib/jobs.js: creation-root constants, closed-schema validation, frozen argv templates, request guards, containment helpers, createJobManager"
  - "toolkit/lib/proc.js: the shared killTree (verify.js re-exports the identical function)"
  - "serve --jobs (boolean, default off; refuses non-loopback --host) and the /__jobs dispatch branch"
  - "/__creation/ mount (mods/creation/extract, same shape allowlist as /__extract/)"
  - "tools/check-jobs.js tracer + npm run check:jobs"
affects: [20-create-page, 21-deploy-census-handoff, 22-e2e-gate]

# Tech tracking
tech-stack:
  added: [] # zero new npm packages: Node built-ins only (http, fs, path, crypto, child_process)
  patterns:
    - "Dev-only control plane: process state that never participates in path→file mapping, off by default, loopback-only"
    - "Closed own-key schema + frozen per-stage argv templates with typed re-serialization (no body value ever becomes a flag or a path)"
    - "One sendJson helper for every control-plane response (application/json + Cache-Control: no-store, never CORS)"

key-files:
  created: [toolkit/lib/proc.js, toolkit/lib/jobs.js, tools/check-jobs.js]
  modified: [toolkit/lib/verify.js, toolkit/lib/serve.js, toolkit/index.js, .gitignore, package.json]

key-decisions:
  - "killTree moved verbatim to toolkit/lib/proc.js; verify.js requires it and keeps it in module.exports (same function identity)"
  - "The serving port for the Host/Origin guards comes from req.socket.localPort, so createJobManager takes no port"
  - "At most one job runs in this plan: overlap is 409 'a job is already running'; the FIFO queue lands in 19-02"
  - "Job stages are validate → [bake] → generate → census → done; verb failures compose <verb>:<stage> (e.g. generate:write) from the child's own JSON stage"

patterns-established:
  - "Control-plane responses: one sendJson helper, always application/json + no-store, never Access-Control-Allow-*"
  - "Request guards in depth: loopback remoteAddress + loopback Host with the serving port + exact-match Origin + Sec-Fetch-Site + JSON content type"
  - "Server-derived job dirs only: the body names a world/pin, never a path"

requirements-completed: [JOBS-01, JOBS-02]

# Metrics
duration: 15min
completed: 2026-12-09
---

# Phase 19 Plan 01: Job Server Foundation & Creation Root Summary

**Dev-only `/__jobs` control plane on `toolkit serve` (off by default, loopback-only) with a closed-schema validated, fixed-argv pin-only world job running the real generate-world into `mods/creation/`, polled through stage progress to done, plus the shared `killTree` and the `check-jobs` tracer**

## Performance

- **Duration:** ~15 min (task commits span 12:22 → 12:33 +08:00)
- **Started:** 2026-12-09 (session start)
- **Completed:** 2026-12-09
- **Tasks:** 3
- **Files modified:** 8 (3 created, 5 modified)

## Accomplishments
- `/__jobs` control plane: `POST /__jobs` (submit), `GET /__jobs` (list), `GET /__jobs/<uuid>` (status), dispatched after the viewer mounts and before document resolution; with `--jobs` off, `POST /__jobs` is an ordinary 404.
- Non-loopback bind refusal: `serve --jobs` with `0.0.0.0` or no `--host` fails closed before listening.
- A pin-only world job ran the real `generate-world --from-pin --pin mods/creation/extract/phase19-fixture --out mods/creation/overlay/maps/putrajaya_test`, polled with stage/`stageStartedAt`/`elapsedMs`/`logTail` to `done`.
- `killTree` now lives in `toolkit/lib/proc.js`; `verify.js` re-exports the same function.
- `/__creation/` mount serves the creation pointer + features (no-store), 404s non-contracted shapes, 301s the bare mount.
- `check-jobs` proved Putrajaya's `active.json`, the three locked world outputs and the active pin tree byte-identical after the run.

## Pinned contracts (jobs.js)

Constants (`jobs.constants`):

| Constant | Value |
|---|---|
| `CREATION_REL` | `mods/creation` |
| `EXTRACT_REL` | `mods/creation/extract` |
| `worldMapRel(w)` | `mods/creation/overlay/maps/<w>` |
| `MAX_BODY_BYTES` | 16384 (actual bytes, never Content-Length) |
| `LOG_TAIL_LINES` / `LOG_TAIL_BYTES` | 50 / 8192 |
| `MAX_LINE_CHARS` | 500 |
| `MAX_STDOUT_BYTES` | 4 MiB |
| `FINISHED_KEEP` | 20 |
| `WORLD_RE` | `^[a-z][a-z0-9_]{2,31}$` |
| `PIN_RE` | `^[A-Za-z0-9_][A-Za-z0-9_.-]{0,79}$` |
| `RESERVED_WINDOWS_NAMES` | con, prn, aux, nul, com1-9, lpt1-9 |
| `MIN_SIZE_M` / `MAX_SIZE_M` / `MAX_AREA_M2` | 400 / 4000 / 16000000 |

Frozen argv templates (`buildArgv`):

```
bake     (center/bbox): ['bake-extract','--center','<lat>.toFixed(6),<lon>.toFixed(6)','--bbox','<w>x<h>','--out','mods/creation/extract']
generate (pin only)  : ['generate-world','--from-pin','--pin','mods/creation/extract/<pin>','--out','mods/creation/overlay/maps/<world>']
generate (center/bbox): ['generate-world','--pin','mods/creation/extract/<pin>','--center','<lat>.toFixed(6),<lon>.toFixed(6)','--bbox','<w>x<h>','--out','mods/creation/overlay/maps/<world>']
```

Spawn shape: `spawn(process.execPath, [<repo>/toolkit/index.js, ...argv], { cwd: repoRoot, shell: false, windowsHide: true, stdio: ['ignore','pipe','pipe'], env: process.env })`.

## Serve branch location

In `toolkit/lib/serve.js`, immediately after the `VIEWER_MOUNTS` loop and before the document-resolution block (`const f = path.resolve(root, '.' + p)`):

```js
if (jobs && (p === '/__jobs' || p.startsWith('/__jobs/'))) {
  jobs.handle(req, res, p, urlObj);
  return;
}
```

`serve(dirArg, portArg, hostArg, probeArg, jobsArg)`; `--jobs` is a boolean (not in `FLAGS_WITH_VALUE`) passed through by `toolkit/index.js`.

## check-jobs tracer verdict

`node tools/check-jobs.js` → `ok: true`, exit 0, 7.6 s, all sections pass:

| Section | Verdict | Evidence |
|---|---|---|
| `jobsOff` | pass | POST /__jobs → 404, GET /__jobs → 404, GET / → 200 |
| `bindRefusal` | pass | `--host 0.0.0.0` refused, no `--host` refused (both name loopback) |
| `happyPath` | pass | 33 samples, terminal done/done, map.json name putrajaya_test, 32 running samples incl. stage generate |
| `creationMount` | pass | /__creation → 301; active.json 200 no-store; features.geojson 200 no-store; manifest.json 404 |
| `putrajayaUntouched` | pass | 10 files (active.json, map.json/landuse.png/minimap.png, active pin tree) byte-identical |

`npm run serve:contract` also stayed PASS (sourceCheck: 0 `activeMap`, 0 `/__map/`).

## task Commits

Each task was committed atomically:

1. **task 1: shared killTree + jobs.js contract layer** - `b6d59fd` (feat)
2. **task 2: job runtime + serve wiring** - `6002197` (feat)
3. **task 3: check-jobs tracer** - `47949e4` (feat)

## Files Created/Modified
- `toolkit/lib/proc.js` - shared `killTree` (taskkill /T /F on Windows, SIGKILL elsewhere)
- `toolkit/lib/jobs.js` - contract constants, `validateSubmission`, `resolveSubmission`, `buildArgv`, `checkRequestGuards`, `realpathDeepest`, `containedUnder`, `createJobManager` (`handle/submit/list/status/shutdown`), `sendJson`
- `toolkit/lib/verify.js` - local killTree deleted; requires and re-exports the shared one
- `toolkit/lib/serve.js` - `--jobs` flag + loopback refusal, `/__jobs` branch, `/__creation/` mount, jobs startup key, shutdown on close/exit
- `toolkit/index.js` - passes `--jobs` to serve
- `tools/check-jobs.js` - the tracer (five sections, JSON verdict, exit 0/1/2)
- `.gitignore` - `mods/creation/`
- `package.json` - `check:jobs` script

## Decisions Made
- The serving port for guards is read from `req.socket.localPort` (the manager factory stays `{spawn, repoRoot}` as planned).
- A running job killed by `shutdown()` is recorded `cancelled`; queued jobs are marked `cancelled` (idempotent shutdown).
- `runChild` parses only the last non-empty stdout line on `close`; state is decided by exit code + `payload.ok`, never by the stage parser.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None. (A pre-existing unstaged modification to `tools/capture-putrajaya-still.js` was left untouched and uncommitted.)

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- 19-02 can build the FIFO queue, cancel route and hostile negatives on the green tracer (`submit` already returns 409 on overlap; `shutdown` already uses killTree).
- 19-03 can extend `check-jobs` with `--self-check` fixtures and serve-contract control-plane probes.
- `/__creation/` and the creation-root layout are ready for the Phase 20 viewer (`?pin=&root=creation`).

## Self-Check: PASSED
All 8 files present; commits b6d59fd, 6002197, 47949e4 present in git log.

---
*Phase: 19-job-server-foundation-creation-root*
*Completed: 2026-12-09*
