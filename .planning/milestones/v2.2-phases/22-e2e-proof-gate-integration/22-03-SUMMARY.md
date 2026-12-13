---
phase: 22-e2e-proof-gate-integration
plan: 03
subsystem: testing
tags: [cdp, e2e, job-api, progress-timeline, deploy-identity, boot-drive, gate-row, putrajaya-hash, node]

# Dependency graph
requires:
  - phase: 22-e2e-proof-gate-integration
    provides: the 41-row gate registry and check-row machinery (22-01); the creation browser smoke and the globalThis.Map fix (22-02)
  - phase: 21
    provides: /__jobs control plane, create page job controller, viewer/deploy handoff
  - phase: 17
    provides: the Merdeka 800x800 bake spot and the osmium/PBF bake environment
provides:
  - tools/check-creation-e2e.js - one CDP end-to-end proof (create UI -> job -> census -> viewer -> deploy -> boot + drive) with --self-check and --from-artifacts
  - creation/e2e opt-in gate row (--e2e; npm run verify:gate:e2e)
  - 22-E2E.json, 22-PROGRESS.json, 22-E2E.md - the committed machine and human evidence
affects: [22-04, 22-GATE-EVIDENCE.md, milestone audit]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "One CDP script owns the whole product path; each stage's evidence is read from the product's own surfaces (response body, DOM census, __viewerReady, deploy data-state, verify markers), never re-derived from page text"
    - "Server-returned identifiers (job id, pin) are grammar-checked once before they reach a URL or a filesystem path"
    - "The POST body is captured from the request itself and deep-equal checked against the fixed expectation"
    - "A progress artifact is a timeline (samples + one pure de-duping reducer + final), not a screenshot; the reducer and its mutants are self-checked"
    - "Measured-not-required: multiMinute is recorded as measured while multiMinuteRequired is a recorded decision, so a fast machine can never silently flip the contract"

key-files:
  created:
    - tools/check-creation-e2e.js
    - .planning/phases/22-e2e-proof-gate-integration/22-E2E.json
    - .planning/phases/22-e2e-proof-gate-integration/22-PROGRESS.json
    - .planning/phases/22-e2e-proof-gate-integration/22-E2E.md
  modified:
    - tools/run-verify-gate.js
    - package.json

key-decisions:
  - "PROOF-04 re-scoped by recorded decision (2026-12-10, user sign-off): the multi-minute threshold is retired because the optimized pipeline measured 68694 ms (Merdeka) and 12009 ms (full Putrajaya window via the osmium path); the contract is the recorded multi-stage timeline"
  - "multiMinute stays the MEASURED boolean in the artifact; the marker set replaces multiMinuteJob with progressTimeline (>= 3 transitions incl. generate, monotonic timestamps with elapsed ms, 2 s poll interval)"
  - "The fallback full-window job is still recorded whenever the primary job is under the threshold - the threshold now only decides what is recorded, never what is required"
  - "The E2E's bake took the PBF/osmium leg (scan affectedPct 7.38 > tolerance 1); osmium came from the Phase 17 conda env and the Geofabrik PBF from builds/17-second-bbox, so no system install was made"

patterns-established:
  - "A recorded artifact is re-evaluated, not re-run: --from-artifacts recomputes the interpretation from the stored measurements and --rewrite updates the contract fields verbatim"

requirements-completed: [PROOF-03, PROOF-04]

# Metrics
duration: ~40min (approximate; the E2E run itself was 127.7 s)
completed: 2026-12-10
---

# Phase 22 Plan 03: E2E Proof & Gate Integration Summary

**One fresh Merdeka location proven through the real product path in one CDP script - create UI (typed coordinates, discriminating 800 preset) -> job -> census -> viewer -> deploy (map.json identity) -> boot + drive on builds/creation with Putrajaya byte-identical - recorded as a 2 s progress timeline and wired as the opt-in `creation/e2e` gate row, with PROOF-04 re-scoped by recorded decision after the measured jobs came in under two minutes**

## Performance

- **Duration:** ~40 min (approximate; the E2E run itself was 127.7 s)
- **Completed:** 2026-12-10
- **Tasks:** 3/3
- **Files modified:** 6 (1 created script, 3 created artifacts, 2 modified)

## Accomplishments

- `tools/check-creation-e2e.js`: the whole product path in one CDP browser with the exact POST body read back from the request and deep-equal checked, one 2 s poller over `GET /__jobs/<id>`, the census read from the live DOM, the viewer opened from the page's own `?pin&root=creation` link, the deploy checked by map.json hash identity, then boot + drive via the existing drive markers.
- The E2E ran once end to end: job `ffc05eae-1ccb-46c2-a434-3e49fbface30` (pin `2026-12-09T225622Z__pbf`), census Buildings 476 / Roads 932 matching the status, viewer counts 476/932/9 matching the pin manifest, deploy identity match, boot PASS (9867 ms), drive PASS (24117 ms), Putrajaya 57/57 files byte-identical (active.json sha256 unchanged `f7e1cf74…`).
- `creation/e2e` is an opt-in gate row: skipped by default (`--only creation/e2e` without `--e2e` -> exit 2 "matched no row"), listed by `--list-rows`, included by `--e2e`, and reachable as `npm run verify:gate:e2e`.
- The progress artifact records the primary timeline (bake -> generate -> done over 36 samples) and the fallback full-Putrajaya-window timeline (7 samples), both with elapsed ms per transition, plus the MEASURED boolean and the recorded re-scope.

## Final Marker Table (re-scoped contract, 12/12)

| marker | value | evidence |
|---|---|---|
| jobDone | true | state done, elapsed 68694 ms |
| freshPin | true | pin absent from the pre-run EXTRACT listing |
| censusShown | true | Buildings + Height fallback rows in the DOM |
| censusMatchesStatus | true | Buildings 476 / Roads 932 == status result |
| viewerShowsNewPin | true | `__viewerReady.pin` == job pin; counts == manifest |
| deployed | true | `#deploy-status[data-state="deployed"]` |
| launchHintShown | true | hint shows `builds/creation` and `?map=putrajaya_test` |
| bootPass | true | boot verdict PASS (9867 ms) |
| drivePass | true | drive verdict PASS (24117 ms), hudSpeedDelta + audioRunning |
| progressStages | true | 3 distinct stages including generate |
| progressTimeline | true | >= 3 transitions, monotonic, elapsed ms, 2 s poll interval |
| putrajayaUntouched | true | whole-tree snapshot unchanged, active.json hash unchanged |

**Recorded durations (verbatim):** primary job 68694 ms · fallback full window 12009 ms · poll interval 2000 ms · `multiMinute: false` · `multiMinuteRequired: false`.

**PROOF-04 re-scope decision (verbatim, as written into both artifacts):**

> PROOF-04 re-scoped by recorded decision (2026-12-10, user sign-off): the multi-minute threshold is retired - the optimized pipeline measured 68694 ms for the Merdeka job and 12009 ms for the full Putrajaya window via the osmium path, so a multi-minute job no longer exists on this machine. The progress contract is the recorded multi-stage timeline: >= 3 stage transitions including generate, monotonically non-decreasing timestamps with elapsed ms, 2 s poll interval.

## Task Commits

Each task was committed atomically:

1. **Task 1: the E2E check script with pure-helper self-check** - `53ffc67` (feat)
2. **Task 1 fix: create the screenshot dir before capturing** - `804254f` (fix)
3. **Task 2: wire the opt-in creation/e2e row and verify:gate:e2e** - `b5952b3` (feat)
4. **Task 3: re-scope PROOF-04 and record the artifacts** - `a4c5b89` (feat)

**Plan metadata:** the SUMMARY commit that follows (docs), made by this executor.

## Verification Results

- Task 1 `<automated>`: `node --check` + `node tools/check-creation-e2e.js --self-check` -> `ok:true`, 13/13 cases (each mutant caught: no-dedupe duplicates, snapshot hash change, missing dd, missing drive key, always-false predicate, fewer-than-3 stages, non-monotonic timestamps).
- Task 2 `<automated>`: `E2E ROW OPT-IN OK` (default exit 2 "matched no row"; `--list-rows` includes `creation/e2e`; `verify:gate:e2e` maps to `--e2e`). `node tools/run-verify-gate.js --self-check` -> `ok:true`; 43 unique rows.
- Task 3: the live row was run once (`node tools/run-verify-gate.js --e2e --only creation/e2e --out builds/verify-artifacts/phase22/e2e-row.json`, 128063 ms) - it FAILed only on the since-retired `multiMinuteJob`. The re-evaluation of the recorded artifacts under the re-scoped contract (`node tools/check-creation-e2e.js --from-artifacts`) -> `ok:true`, 12/12 markers, `previousMultiMinuteJob:false`, problems `[]`.

## Files Created/Modified

- `tools/check-creation-e2e.js` - the CDP E2E plus the pure helpers, `--self-check` and `--from-artifacts [--rewrite]`.
- `tools/run-verify-gate.js` - the appended opt-in row and the `--e2e` filter; the header usage comment.
- `package.json` - `verify:gate:e2e`.
- `.planning/phases/22-e2e-proof-gate-integration/22-E2E.json` - the machine record (job/stages, census, viewer, deploy, boot/drive, Putrajaya hashes, markers, measured durations).
- `.planning/phases/22-e2e-proof-gate-integration/22-PROGRESS.json` - the primary + fallback timelines, `multiMinute` measured, `multiMinuteRequired:false`, `rescopeReason`.
- `.planning/phases/22-e2e-proof-gate-integration/22-E2E.md` - the concise human record with the rendered excerpts.

## Decisions Made

- PROOF-04 re-scoped by the user's recorded decision (option 1) after the checkpoint: the multi-minute threshold is retired; the marker is `progressTimeline`. The threshold still decides whether the fallback job is recorded, and `multiMinute` is still the measured boolean.
- The re-evaluation reuses the recorded measurements verbatim rather than re-running the 128 s E2E (explicit instruction); only the interpretation fields changed.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] The osmium leg was unavailable on PATH**
- **Found during:** Task 3 (first E2E run)
- **Issue:** the boundary-artifact scan decided the PBF leg (`affectedPct 7.383101 > 1`) and `osmium` was not installed.
- **Fix:** used the Phase 17 conda env already on the machine (`%TEMP%\opencode\bake17-osmium\env\Library\bin\osmium.exe`, 1.19.1) on PATH for the run, and the Geofabrik PBF already in `builds/17-second-bbox/pbf/` copied to `mods/creation/extract/` (gitignored scratch). No system install was made.
- **Verification:** the job baked via the PBF path; `env.osmium` records `{available:true, version:"osmium version 1.19.1"}`.
- **Committed in:** not a repo change (environment only).

---

**Total deviations:** 1 environment fix + 1 contract re-scope by recorded decision (the multi-minute marker could not be met: primary 68694 ms, fallback 12009 ms; the threshold may not be lowered without a decision, so a checkpoint was returned and the user chose to re-scope).
**Impact on plan:** PROOF-03 is fully proven; PROOF-04 is proven as the recorded multi-stage timeline under the signed-off re-scope. No scope creep.

## Issues Encountered

- The first E2E run failed at `bake:fetch` (no osmium), the second ran 128 s and failed only on `multiMinuteJob` - both jobs measured far under 120 s because the PBF path is fast. Checkpointed; the user re-scoped PROOF-04. The artifacts were then re-evaluated and rewritten without re-running.

## Known Stubs

None - no stub patterns introduced.

## User Setup Required

None - no external service configuration required. (osmium is still not on PATH system-wide; future E2E runs need it plus the Geofabrik PBF, or the MVT leg to stay under tolerance.)

## Next Phase Readiness

- PROOF-03 and PROOF-04 are discharged under the re-scoped contract; the evidence feeds 22-04's VALIDATION sign-off and `22-GATE-EVIDENCE.md`.
- STATE.md and ROADMAP.md are intentionally NOT updated here: the orchestrator owns those writes (already updated for the re-scope).
- Screenshots (`builds/22-e2e/*.png`) and `builds/verify-artifacts/` stay gitignored run evidence.

## Self-Check: PASSED

- FOUND: `tools/check-creation-e2e.js`
- FOUND: `.planning/phases/22-e2e-proof-gate-integration/22-E2E.json`
- FOUND: `.planning/phases/22-e2e-proof-gate-integration/22-PROGRESS.json`
- FOUND: `.planning/phases/22-e2e-proof-gate-integration/22-E2E.md`
- FOUND: commits `53ffc67`, `804254f`, `b5952b3`, `a4c5b89`
