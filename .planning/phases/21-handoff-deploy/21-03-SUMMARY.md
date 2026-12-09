---
phase: 21-handoff-deploy
plan: 03
subsystem: toolkit-server
tags: [deploy, from-world, census, job-summary, deploy-route, creation-index, serve, check-handoff, mutation-self-check, putrajaya-untouched]

# Dependency graph
requires:
  - phase: 19-job-server-foundation-creation-root
    provides: /__jobs control plane, request guards, creation root, status payload
  - phase: 21-handoff-deploy (plan 01)
    provides: --wires in the frozen create-flow generate argv (the job world is wired by default)
  - phase: 21-handoff-deploy (plan 02)
    provides: the results panel that consumes result/summary/deploy and the launch hint
provides:
  - "deployThreeWorld opts.genTree + opts.captureDir; CLI --from-world (requires --map putrajaya_test)"
  - "buildCensus (pure, exported) + status result on done + status outDir + list summary world"
  - "GET /__jobs/<id>/summary and POST /__jobs/<id>/deploy (server-derived world dir, constant builds/creation)"
  - "GET /__creation/index.json (Putrajaya active pin first, creation pins newest-first, pin-grammar containment)"
  - "check-handoff deployFromWorld, censusAndDeploy and creationIndex sections; deployTree, censusArithmetic and indexOrder self-check mutations"
affects: [21-04-viewer-picker, phase-22-gates]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Request value never reaches a path or argv: the deploy route reads only the job id; world dir from the server record, build dir a constant, body a closed empty object"
    - "Guard-before-mutation: the Putrajaya pointer bytes + active pin tree digest are captured before and compared after every section"
    - "Pure predicate + mutation self-check: each section's predicate runs on real data in run mode and on one control + one mutation in --self-check"
    - "Additive payload fields only: existing status/list keys keep their order and value; result/outDir/world are documented additions"

key-files:
  created: []
  modified:
    - toolkit/lib/deploy.js
    - toolkit/index.js
    - toolkit/lib/jobs.js
    - toolkit/lib/serve.js
    - tools/check-handoff.js

key-decisions:
  - "deploy opts.fromWorld flows into deployThreeWorld's genTree only; opts.captureDir pins the capture for cwd-independent callers, so every existing deploy row stays byte-identical"
  - "The deploy route answers build:'builds/creation' (the constant) while the deploy itself receives the absolute path - the check asserts the stable contract, not the machine path"
  - "Census reads (sidecar, pin manifest) are guarded: a missing file yields null fields, never a failed job; fallbackPct is Math.round(default/total*1000)/10 from the buckets, never a literal"
  - "heights.total is null when no bucket exists (rather than 0) to keep the never-fake-a-number rule"
  - "The 409-while-running deploy refusal is proven with a second real job (world metro) that is cancelled; cancelling restores generation-record and removes only maps/metro, so the job world and its sidecar stay intact for the deploy"
  - "The /__creation/index.json sorter (compareIndexPins/orderIndexPins) lives in serve.js and is exported so the self-check exercises the production comparator, not a copy"

patterns-established:
  - "Hash-guarded section: capture pointer bytes + tree digest before, assert identity after (Putrajaya is the guard in every 21-03 section)"
  - "Fail-closed negative: a deploy with a bad --from-world must exit non-zero naming the tree AND leave no build dir"

requirements-completed: [RESULT-01, RESULT-03, RESULT-06]

# Metrics
duration: ~35min
completed: 2026-12-09
---

# Phase 21 Plan 03: Handoff & Deploy (Server Half) Summary

**The server half of the handoff: `deploy --from-world` assembling any world under the putrajaya_test id while the default tree stays byte-identical, a census result computed arithmetically from the manifest/sidecar/map and exposed on the status, a `/summary` route, a `world`-tagged list entry, a `POST /__jobs/<id>/deploy` that only ever targets builds/creation from the job's own world, and a `/__creation/index.json` picker index with pin-grammar containment - each pinned by a check-handoff section whose predicate is falsified by a mutation in `--self-check`.**

## Performance

- **Duration:** ~35 min (task commits 23:35-23:58 +08:00 plus the preceding read/verify work)
- **Started:** not recorded (session start predates the first commit)
- **Completed:** 2026-12-09T23:58:19+08:00 (task 3 commit)
- **Tasks:** 3/3
- **Files modified:** 5

## Accomplishments

- `deployThreeWorld(modDir, buildDir, opts)` now takes `opts.genTree` (default `mods/putrajaya_test/overlay/maps/putrajaya_test`) and `opts.captureDir` (default `captures/live`); `deploy --map putrajaya_test` forwards `--from-world`/`--capture-dir` sources. The CLI rejects `--from-world` without `--map putrajaya_test`. The default deploy is byte-identical to before (proven by hash against the Putrajaya source tree).
- `buildCensus` (pure, exported) turns the pin manifest buckets, the generation-record sidecar and the emitted map into `{pin, world, census}`: buildings/roads/drivable/water, filler rects (stride 7), the height histogram with its total, the fallback share as `Math.round(default/total*1000)/10`, dropped/clipped/skipped, wire rows and output hashes. Absent numbers are null, never 0.
- A done job's status carries `result`; every status carries `outDir` (posix relative to the repo root); the GET /__jobs list entry carries `world`; `GET /__jobs/<id>/summary` returns the result (409 before done, 404 unknown, 405 non-GET).
- `POST /__jobs/<id>/deploy` reads a closed empty body (400 on any own key), 404s unknown ids, 409s a non-done job, 409s while ANY job is queued/running, and 409s a second deploy; on success it returns `{ok:true, build:'builds/creation', worlds, entry}` and nothing is launched. The shared `readJsonBody` keeps the submit 413 destroy-after-flush behaviour byte-identical.
- `GET /__creation/index.json` is intercepted before the viewer mounts (which would 404 it): `{ok:true, active:{pin}|null, pins:[{name, root, createdAt, counts}]}`, Putrajaya active pin first, creation pins newest-first (createdAt desc, name asc), names pin-grammar-validated direct children with manifest+features, only counts/timestamps echoed, missing root an empty list.

## Measured Evidence

| Measurement | Value |
|---|---|
| Putrajaya census (active pin) | fallback share 95.7% (464 default of 485 buckets) - the panel's prominent row |
| Deploy trees | worlds `ampang, metro, putrajaya_test`; metro map.json == capture; ampang name ampang; putrajaya_test == the creation world |
| Default deploy putrajaya tree | SHA-256 equals `mods/putrajaya_test/overlay/maps/putrajaya_test/map.json` |
| Putrajaya pointer + active pin tree | byte-identical before/after all three sections |
| check-handoff run | ~28 s (4 sections), self-check 2 ms (12 cases) |

## Task Commits

Each task was committed atomically:

1. **task 1: deploy --from-world generator-tree override** - `4e5f2b7` (feat)
2. **task 2: census result, summary route, world in list and the deploy route** - `c93e477` (feat)
3. **task 3: serve /__creation/index.json and check its shape** - `8389bbc` (feat)

**Plan metadata:** this SUMMARY is committed separately as `docs(21-03): complete handoff server plan summary`.

## Verify Results per task

| task | Automated verify | Result |
|------|------------------|--------|
| 1 | `node tools/check-handoff.js` + `--self-check` | PASS - `checks {wiresVisualOnly:true, deployFromWorld:true}`, 8 self-check cases |
| 2 | `node tools/check-handoff.js` + `--self-check` | PASS - `checks {..., censusAndDeploy:true}`, 10 self-check cases |
| 3 | `node tools/check-handoff.js` + `--self-check` | PASS - `checks {..., creationIndex:true}`, 12 self-check cases |
| all | `node tools/check-jobs.js` | PASS - 25/25 sections, `putrajayaUntouched` last |
| all | `npm run check:putrajaya-world` | PASS - 14/14 sections incl. `determinism` and `allowlistScan` |
| all | `node tools/check-viewer.js` / `node tools/check-create-ui.js` | PASS (8 marks) / PASS (11/11 sections) |
| all | `node toolkit/index.js serve-contract builds/ampang` | PASS - 45 requests, jobs-off/jobs-on identity, hostile Host 400 |
| all | Capture regression (pre-commit hook) | `checked 333 / matched 333` on every commit |

## Files Created/Modified

- `toolkit/lib/deploy.js` - `deployThreeWorld(modDir, buildDir, opts = {})` with `genTree`/`captureDir`; the putrajaya_test branch forwards `fromWorld`/`captureDir`.
- `toolkit/index.js` - `--from-world` in `FLAGS_WITH_VALUE`, the requires-map guard, pass-through and usage line.
- `toolkit/lib/jobs.js` - `BUILD_REL`, `buildCensus`, guarded census stage reads, `statusOf` `outDir`/`result`, `summaryOf` `world`, `readJsonBody`/`sendBodyFailure`, `deployJob`, `/summary` + `/deploy` routing, exports.
- `toolkit/lib/serve.js` - `creationIndex`/`compareIndexPins`/`orderIndexPins` and the `/__creation/index.json` intercept before the mounts; exports.
- `tools/check-handoff.js` - `treeHashes`/`treeProblems`/`treeDigest`, `runToolkit`, HTTP/`startServe` helpers, `runSection`, `wiresVisualOnly`/`deployFromWorld`/`censusAndDeploy`/`creationIndex` sections, `deployTree`/`censusArithmetic`/`indexOrder` self-check cases.

## Decisions Made

- `captureDir` was added alongside `genTree` (the plan's action text specifies both) so the deploy route is independent of the server process's cwd - the route passes absolute capture/mod/build paths.
- The deploy route returns the relative constant `builds/creation` rather than the absolute path it passed to deploy: the HTTP contract is stable across machines, and the check asserts it.
- The census stage keeps the job `done` even when the sidecar or pin manifest is unreadable (null fields): the census is reporting, not a gate.
- The 409-while-running refusal is exercised with a second real job (world `metro`) that is cancelled immediately; the cancel path restores the generation record and removes only `maps/metro`, so the deployed world and its sidecar survive for the deploy assert.
- `heights.total` is null when no bucket is present, matching the never-fake-a-number rule rather than reporting 0.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

- None. `mods/creation` was absent at start, so the `deployFromWorld` section generated the creation world first (the plan's explicit "when absent" branch); all later sections reused it.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- The viewer picker (21-04) can consume `/__creation/index.json`; the field shape above is the contract.
- Phase 22 can turn `check:handoff` (run + self-check) into gate rows; the check is offline, Chrome-free, and finishes in under 30 s.
- The launch hint strings live in the create page; nothing in this plan launches a process.

## Self-Check: PASSED

- Files: `toolkit/lib/deploy.js`, `toolkit/index.js`, `toolkit/lib/jobs.js`, `toolkit/lib/serve.js`, `tools/check-handoff.js` exist (modified); SUMMARY at `.planning/phases/21-handoff-deploy/21-03-SUMMARY.md`.
- Commits: `4e5f2b7`, `c93e477`, `8389bbc` present in git log.

---
*Phase: 21-handoff-deploy*
*Completed: 2026-12-09*
