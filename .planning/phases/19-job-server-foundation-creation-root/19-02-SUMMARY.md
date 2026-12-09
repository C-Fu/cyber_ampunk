---
phase: 19-job-server-foundation-creation-root
plan: 02
subsystem: infra
tags: [job-server, queue, cancel, tree-kill, pointer-reconciliation, ring-buffer, fixtures]

# Dependency graph
requires:
  - phase: 19-job-server-foundation-creation-root
    plan: 19-01
    provides: "/__jobs control plane, createJobManager seam, killTree in proc.js, check-jobs tracer, /__creation/ mount"
provides:
  - "toolkit/lib/jobs.js: FIFO queue (MAX_QUEUE=4 waiting), duplicate-world 409, queue-cap 429, cancel route with tree-kill cleanup, active.json pointer reconciliation, history pruning, chunk-safe stderr line ring, tail-capped stdout, startup scratch sweep, idempotent shutdown"
  - "tools/check-jobs.js: 14 lifecycle fixture sections alongside the 5 tracer sections (19 total, all passing)"
affects: [20-create-page, 21-deploy-census-handoff, 22-e2e-gate]

# Tech tracking
tech-stack:
  added: [] # zero new npm packages: Node built-ins only
  patterns:
    - "Queue state machine: Map registry + queue id[] + activeJobId; kick() only after every terminal settle"
    - "Cancel cleanup is snapshot-based: pointer bytes + entry listing captured at job start, reconciled only when the bake actually spawned"
    - "Display-only output parsing: process exit + verb JSON decide state; the line ring never does"

key-files:
  created: []
  modified: [toolkit/lib/jobs.js, tools/check-jobs.js]

key-decisions:
  - "Cancel settles cancelled only in the child close path; the HTTP handler returns 202 cancelRequested and never mutates state"
  - "Extract reconciliation is guarded by bakeRan: a pin-only cancel leaves extract/ (pins + pointer) byte-identical"
  - "The pointer is restored first (tmp+rename, or delete when it was absent), then entries not in the start snapshot are removed"
  - "Fake check children carry no pid, so killTree falls back to child.kill() and can never taskkill an unrelated real pid; the tree-kill proof uses real processes"
  - "Queued-job cancel removes no directories (a queued job never created any, and a prior done job may own the world dir)"
  - "serve.js needed no change: the close/exit wiring added in 19-01 is already correct and was confirmed by the shutdown fixture"

patterns-established:
  - "Lifecycle fixtures drive the real manager through a fake req/res harness with an injected scripted spawn"
  - "A cancel fixture proves pointer restoration by byte-comparing active.json and asserting a pre-existing pin survives"

requirements-completed: [JOBS-02, JOBS-03, JOBS-04]

# Metrics
duration: 10min
completed: 2026-12-09
---

# Phase 19 Plan 02: Job Queue, Cancel Tree-Kill & Lifecycle Summary

**FIFO job queue with duplicate-world and cap refusals, a cancel route that tree-kills the real process tree and reconciles the creation pointer only after a bake, bounded stdout/stderr buffers, and 14 lifecycle fixtures alongside the tracer**

## Performance

- **Duration:** ~10 min (task commits span 12:47 → 12:57 +08:00)
- **Started:** 2026-12-09
- **Completed:** 2026-12-09
- **Tasks:** 3
- **Files modified:** 2 (`toolkit/lib/jobs.js`, `tools/check-jobs.js`); `toolkit/lib/serve.js` confirmed correct unchanged

## Accomplishments
- One running job plus a FIFO queue (`MAX_QUEUE = 4` waiting); a duplicate world is refused 409 while queued/running and the next submission beyond the cap is 429.
- Cancel route `POST /__jobs/<id>/cancel`: queued → removed (202 cancelled); running → single `killTree(child)` (202 cancelRequested), settled cancelled on close; terminal → 409; unknown → 404.
- Cancel cleanup removed the world dir and generator scratch siblings, restored a dangling `active.json` byte-identically and removed only pins/scratch the job created; pre-existing pins survive; a pin-only cancel never touches `extract/`.
- Buffers bounded: stdout tail (4 MiB) parsed once on close; stderr line ring (50 lines / 8 KiB, 500-char lines, ANSI/C0 stripped, CRLF and split-multibyte safe).
- Startup sweep removes stale `.tmp-`/`.old-` entries under the creation root older than the manager start (single-server assumption documented).
- `check-jobs` now has 19 sections: the 5 tracer sections plus 14 lifecycle fixtures, all passing in ~17 s.

## Queue / cancel state machine

- `submit` → duplicate check (queued|running, same world) → queue cap → create record → `queue.push` → `kick()`.
- `kick()`: no-op while `shuttingDown` or a job is active; otherwise shifts the next queued id and starts it.
- `runJob` finally: clear `activeJobId`, prune terminal history beyond `FINISHED_KEEP` (20), `kick()`.
- `cancel(running)`: `cancelRequested = true`, `killTree` once when `child.exitCode === null`. The child close path settles `cancelled` (never the HTTP handler). A second cancel while pending is a 202 no-op.
- `shutdown()`: idempotent; queued jobs → cancelled and the queue cleared; running child tree-killed with `cancelRequested` set so its close handler settles and reconciles. No timers exist in the manager.

## active.json pointer reconciliation (T-19-10)

At job start (before any stage): `extractBefore = { names: Set<entry>, activeBytes: Buffer|null }`.

On a cancelled settle:
1. Always `rm -rf` the world dir and `.<world>.tmp-*` / `<world>.old-*` siblings.
2. Only if `bakeRan`: if the current `active.json` names a pin not in `extractBefore`, restore `activeBytes` (tmp+rename) or delete the pointer when it was absent; then remove every entry under `extract/` not in `extractBefore`.
3. Release the active slot and kick the queue.

A pin-only cancel (`bakeRan === false`) never reads or writes `extract/`.

## Cleanup patterns

- World: `mods/creation/overlay/maps/<world>` plus `.<world>.tmp-<pid>` and `<world>.old-<pid>`.
- Extract (bake only): `active.json` restored, then any entry absent from the start snapshot (new pin dirs, `<pin>.tmp-*`).
- Startup sweep (previous process debris only): basenames containing `.tmp-`/`.old-` with mtime before the manager start.

## Lifecycle fixture verdicts

`node tools/check-jobs.js` → `ok: true`, exit 0, 17.4 s, 19/19 sections:

| Section | Verdict | Evidence |
|---|---|---|
| `argvTemplates` | pass | pin-only / center+pin / bake argv deep-equal the frozen templates; no extra flag tokens |
| `queueSerialization` | pass | second job queued while the first ran, then ran; out dirs .../metro and .../ampang |
| `duplicateWorld` | pass | same world while running → 409 |
| `queueCap` | pass | 1 running + 4 queued accepted; next → 429 |
| `historyPrune` | pass | 21 terminal jobs: oldest → 404, newest 20 readable |
| `cancelTreeKill` | pass | real grandchild alive before, absent after (tasklist poll); created pin removed, pre-existing pin kept, pointer byte-identical |
| `cancelPinOnly` | pass | settles cancelled on close, world dir removed, double cancel killed once, extract untouched |
| `cancelQueued` | pass | queued → 202 cancelled; running job kept running and finished |
| `cancelTerminal` | pass | finished → 409, unknown → 404 |
| `failedKeepsDirs` | pass | failed with stage generate:graph and exitCode 1; world dir kept |
| `logRingCap` | pass | 1 MiB line truncated to 500 chars; 200 lines → 50 lines / 5049 bytes |
| `crossChunkLines` | pass | Jalan Ampang once, café intact, trailing partial flushed; no \r, no U+FFFD |
| `shutdownKills` | pass | real child alive before shutdown, gone after; shutdown idempotent |
| `startupSweep` | pass | stale .tmp- scratch removed; worlds and pins kept |

The 5 tracer sections (`jobsOff`, `bindRefusal`, `happyPath`, `creationMount`, `putrajayaUntouched`) stayed green. `node toolkit/index.js serve-contract builds/ampang` → PASS (45 requests, sourceCheck 0 `activeMap` / 0 control-route tokens).

## task Commits

1. **task 1: FIFO queue, refusals, history, bounded buffers** - `a0851c2` (feat)
2. **task 2: cancel route, tree-kill cleanup, shutdown** - `ace5aa4` (feat)
3. **task 3: check-jobs lifecycle fixtures** - `8590949` (feat)

## Files Created/Modified
- `toolkit/lib/jobs.js` - queue/kick/submit refusals, `cancel`, snapshot+reconcile, `settleCancelled`, sweep, line ring, shutdown
- `tools/check-jobs.js` - fake req/res harness, fake/real child helpers, 14 lifecycle sections

## Decisions Made
- Job error records keep `verb` = pipeline phase (`generate`) with the verb's own stage in `stage` (`graph`); the fixture asserts `stage`/`message` rather than pinning that verb identity.
- `MAX_QUEUE = 4` joined the exported constants.
- An extra `startupSweep` fixture measures the sweep (stale scratch removed, worlds/pins kept).

## Deviations from Plan

None affecting behavior. `toolkit/lib/serve.js` is listed in the plan's `files_modified` but needed no edit: the 19-01 close/exit wiring is already correct (listener added only with `--jobs`, removed on close), and the `shutdownKills` fixture confirms it.

## Issues Encountered
None. (The pre-existing unstaged modification to `tools/capture-putrajaya-still.js` was left untouched and uncommitted.)

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Phase 20 can build the create page on the stable contract: submit returns `Location`, cancel returns `cancelRequested`, status carries `state/stage/elapsedMs/logTail/exitCode/error`.
- Phase 21 can rely on job artifacts under `mods/creation/` and on the pointer being consistent after any cancel.
- Phase 22 can promote `check-jobs` to a gate row; it runs offline in ~17 s with a real grandchild tree-kill proof.

## Self-Check: PASSED
Files present: `toolkit/lib/jobs.js`, `tools/check-jobs.js`, this SUMMARY. Commits present in git log: `a0851c2`, `ace5aa4`, `8590949`.
