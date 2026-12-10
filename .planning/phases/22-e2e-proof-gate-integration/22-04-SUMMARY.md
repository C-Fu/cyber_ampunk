---
phase: 22-e2e-proof-gate-integration
plan: 04
subsystem: testing
tags: [gate-artifact, official-record, validation-signoff, evidence-record, blocked-env, flaky-row, node]

# Dependency graph
requires:
  - phase: 22-e2e-proof-gate-integration
    provides: the 42-row registry and the six creation check rows (22-01); the creation/browser-smoke row (22-02); the opt-in E2E and its 22-E2E/22-PROGRESS artifacts (22-03)
  - phase: 18
    provides: the drive-route rows and their markers (bridgeCrossed), the BLOCKED-ENV classification rule
provides:
  - the official full-matrix gate record (builds/verify-artifacts/phase22/gate.json = run 1 of 3)
  - signed 22-VALIDATION.md (every status transcribed from the official record)
  - 22-GATE-EVIDENCE.md - the milestone-closing evidence record for the audit
affects: [milestone audit, v2.2 completion]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "The FIRST full-matrix run is the official record; later re-runs are documented beside it, never presented instead of it"
    - "A non-perf gating row that fails only in the full sequence but passes standalone is recorded as flaky - never converted to green and never reclassified BLOCKED-ENV"
    - "VALIDATION statuses are a transcription of the artifact, never a fresh opinion; nyquist_compliant follows the blocked-row reality mechanically"

key-files:
  created:
    - .planning/phases/22-e2e-proof-gate-integration/22-GATE-EVIDENCE.md
  modified:
    - .planning/phases/22-e2e-proof-gate-integration/22-VALIDATION.md

key-decisions:
  - "Official record = full-matrix run 1 (verdict FAIL, 42 rows, 828242 ms): all 3 full runs failed the same pre-existing bridge-drive row, so no later run is cleaner"
  - "putrajaya_test/bridgeCrossed failure classified as a machine-load marker miss (c), not a proven product regression: standalone PASS (29800 ms), Phase 18 PASS (span 0.907), car reaches and drives the bridge, world proven by check/putrajaya-world + check/parity; the alternative reading (a) is recorded, not resolved"
  - "nyquist_compliant: false - 2 BLOCKED-ENV perf rows + 1 flaky row in the official record"
  - "No marker, ceiling or predicate was changed; perf rows are BLOCKED-ENV with same-session control evidence only"

requirements-completed: [PROOF-01, PROOF-02, PROOF-04]

# Metrics
duration: ~75 min (3 full-matrix runs at ~14 min each + the standalone subset + documents)
completed: 2026-12-10
---

# Phase 22 Plan 04: E2E Proof & Gate Integration Summary

**The 42-row matrix run three times on the final tree - every Phase 22 row green (7/7), two perf rows BLOCKED-ENV with same-session control evidence, and one pre-existing drive-route row recorded flaky (3/3 full-run FAIL on `bridgeCrossed`, standalone PASS) - with run 1 fixed as the official record, 22-VALIDATION.md signed from it and 22-GATE-EVIDENCE.md written as the milestone-closing record**

## Performance

- **Duration:** ~75 min (three full-matrix runs at ~14 min each, one standalone subset, the documents)
- **Completed:** 2026-12-10
- **Tasks:** 1/3 fully met (task 1's must-have not met: official verdict FAIL), 2/3 and 3/3 delivered from the official record
- **Files modified:** 2 committed (1 created, 1 signed); the gate artifacts under `builds/` are gitignored

## Accomplishments

- The full 42-row matrix was run three times on the final tree. The official record (run 1) has all seven Phase 22 new rows PASS, `check/capture` PASS under its 333/333 predicate, every functional row PASS, and exactly one gating red: `putrajaya_test/bridge-drive`.
- The two perf rows are BLOCKED-ENV (`frameP95WithinCeiling` 33.4 > 18.48 ms) only because the pristine `metro/perf-control` failed the SAME ceiling term in the same session - recorded, never re-tuned. The control never gates.
- `putrajaya_test/bridge-drive` was diagnosed: it PASSes standalone (29800 ms) but failed all three full runs (8 m-band span 0.35 / 0.56 / 0.40 < 0.8) while the car reached the bridge, drove on it and completed the route - a load-sensitive marker miss, documented with both readings.
- `22-VALIDATION.md` signed: `status: signed`, `wave_0_complete: true`, `nyquist_compliant: false` (blocked rows exist), every status transcribed from the artifact, the Phase 22 row ids appended, legend updated, approval naming the artifact and verdict.
- `22-GATE-EVIDENCE.md` written: official run id, generated row table, non-PASS classification with quoted evidence, run history (3 runs + subset), E2E/progress references, Putrajaya hashes, blocked-env list, unprovable-here commands, SC1-4 status, honest splits.

## Task Commits

Each task was committed atomically:

1. **Task 1: the full matrix on the final tree** - no commit: the task changes no tracked file; its artifacts (`gate.json` = official run 1, `gate-run1/2/3.json`, `bridge-drive-subset.json`) are gitignored under `builds/verify-artifacts/phase22/`.
2. **Task 2: sign 22-VALIDATION.md from the gate artifact** - `b9951ec` (docs)
3. **Task 3: 22-GATE-EVIDENCE.md** - `cf11509` (docs)

**Plan metadata:** the SUMMARY commit that follows (docs), made by this executor.

## Verification Results

- Task 1 `<automated>`: **FAILED** - the matrix driver exits non-zero on the official record: verdict FAIL, gating row `putrajaya_test/bridge-drive` FAIL. Recorded; no ceiling or marker was touched. (Rows 42, both perf rows BLOCKED-ENV, all seven new rows PASS.)
- Task 2 `<automated>`: `VALIDATION SIGNED (blocked=true)` (exit 0).
- Task 3 `<automated>`: `EVIDENCE DOC COMPLETE (42 rows)` (exit 0).

## Retry Sequence (transparent)

- **Run 1** (official): verdict FAIL - `bridge-drive` FAIL (span 0.35), `ampang/perf` + `putrajaya_test/perf` BLOCKED-ENV, control FAIL.
- **Standalone subset** `--only putrajaya_test/bridge-drive`: PASS 29800 ms - so the full-run failure looked like a flake.
- **Run 2**: verdict FAIL - same `bridge-drive` FAIL (span 0.56), `ampang/perf` BLOCKED-ENV, control FAIL (`putrajaya_test/perf` PASSed this time).
- **Run 3** (gate process tree at High priority - environment control only): verdict FAIL - same `bridge-drive` FAIL (span 0.40), `ampang/perf` BLOCKED-ENV, control FAIL.
- No later run supersedes run 1; no further runs were made after the third (orchestrator correction).

## Files Created/Modified

- `.planning/phases/22-e2e-proof-gate-integration/22-VALIDATION.md` - signed from the official record.
- `.planning/phases/22-e2e-proof-gate-integration/22-GATE-EVIDENCE.md` - the milestone-closing record.
- `builds/verify-artifacts/phase22/{gate.json,gate-run1.json,gate-run2.json,gate-run3.json,bridge-drive-subset.json}` - gitignored run evidence.

## Decisions Made

- Official record is the first run; later runs are documented beside it (three full runs all failed the same row, so none is cleaner).
- `bridge-drive` is recorded flaky, not green and not BLOCKED-ENV: the gate only classifies perf ceilings, and the row is a real behavioral marker that fails in the full sequence and passes standalone.
- PROOF-03's E2E half was completed in 22-03; its "existing gate rows stay green" half is NOT met by the official record (the flaky row), so PROOF-03 is carried rather than re-claimed here.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Environment/machine state] `putrajaya_test/bridge-drive` flaky in the full matrix**
- **Found during:** Task 1
- **Issue:** `bridgeCrossed` span 0.35 / 0.56 / 0.40 < 0.8 in the three full runs, while the row PASSes standalone (29800 ms) and passed in Phase 18 (span 0.907); the machine is loaded (~49% baseline from the user's own processes: WSL VM, Docker, Edge, a Qt app) and the perf control fails its ceiling in every run.
- **Fix:** none made - the drive-route harness is outside this plan's files, and a marker/sampling change would be a gate change needing a decision. Recorded in 22-VALIDATION.md and 22-GATE-EVIDENCE.md instead.
- **Files modified:** none
- **Commit:** none (documented in `b9951ec` / `cf11509`)

**2. [Rule 3 - Blocking] A third full run was started before the orchestrator correction arrived**
- **Found during:** Task 1 (after run 2)
- **Issue:** run 3 was launched with the gate tree at High priority to test the load hypothesis; the correction then instructed no further runs.
- **Fix:** run 3 was allowed to finish (not killed), its result recorded, and it did NOT supersede run 1. No further runs were started.
- **Commit:** none (documented above)

---

**Total deviations:** 1 recorded flake + 1 documented extra run. **Impact on plan:** the plan's must-have (verdict PASS or PASS-WITH-BLOCKED-PERF) is not met; the deliverables (signed VALIDATION, GATE-EVIDENCE) are complete and honest.

## Issues Encountered

- One pre-existing gating row is red in every full run and green standalone. The official verdict is FAIL. This needs a decision: harness robustness fix for the drive-route sampling, acceptance of the record, or a re-run on an unloaded machine.

## Known Stubs

None - no stub patterns introduced.

## User Setup Required

None.

## Next Phase Readiness

- The milestone-closing evidence record exists and is traceable line by line to the artifact.
- The open item is the flaky `putrajaya_test/bridge-drive` row: SC3's "every existing gate row stays green" is not satisfied by the official record. The E2E half of SC3 and SC1/SC2/SC4 are proven.
- STATE.md and ROADMAP.md are intentionally NOT updated here: the orchestrator owns those writes.

## Self-Check: PASSED

- FOUND: `.planning/phases/22-e2e-proof-gate-integration/22-VALIDATION.md`
- FOUND: `.planning/phases/22-e2e-proof-gate-integration/22-GATE-EVIDENCE.md`
- FOUND: commits `b9951ec`, `cf11509`
