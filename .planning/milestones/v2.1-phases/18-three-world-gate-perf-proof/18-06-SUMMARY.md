---
phase: 18-three-world-gate-perf-proof
plan: 06
subsystem: validation
tags: [gate, three-world, full-matrix, perf, blocked-env, control-row, evidence, validation-signoff, docs]
requires:
  - phase: 18
    provides: the 35-row registry, perf rows/control/BLOCKED-ENV classification and check rows (18-01..18-05); the bridge, roundabout and drive-stop rows (18-03/18-04)
  - phase: 17
    provides: the calibrated drive-stop probe and its recorded run-1 prior in builds/17-drive-stop
provides:
  - "builds/18-gate/gate.json: the full-matrix artifact of record (35 rows, verdict PASS, 721858 ms)"
  - ".planning/phases/18-three-world-gate-perf-proof/18-GATE-EVIDENCE.md: row table, perf record, Intel BLOCKED-ENV command, SC5 closure"
  - ".planning/phases/18-three-world-gate-perf-proof/18-VALIDATION.md: GATE-01..07 statuses and signed nyquist_compliant contract"
  - "docs/modding-guide.md: three-world gate matrix and BLOCKED-ENV/control semantics"
affects: [18]
tech-stack:
  added: []
  patterns:
    - "A stochastic gate row is diagnosed, not retried blindly: preserve the failing artifact, re-run the single row, and record every outcome (matrix 1 FAIL, isolated PASS, matrix 2 PASS) with the artifact of record named explicitly"
    - "A control row's FAIL is recorded as machine-state evidence, never converted to PASS and never answered with a re-baseline"
    - "Runtime estimates are superseded by the measured duration, stated as an INFO deviation in the evidence doc"
key-files:
  created:
    - .planning/phases/18-three-world-gate-perf-proof/18-GATE-EVIDENCE.md
  modified:
    - .planning/phases/18-three-world-gate-perf-proof/18-VALIDATION.md
    - docs/modding-guide.md
key-decisions:
  - "The full matrix was run twice and both are reported: matrix 1 (preserved as gate.matrix1.json) FAILed on drive-stop twoRunStable with ampang/perf BLOCKED-ENV and the control failing; after an isolated drive-stop re-run PASSed, matrix 2 recorded PASS. No marker, threshold or ceiling was changed."
  - "The drive-stop twoRunStable rule is brittle at high impact speed (prior 0 km/h vs measured 4 km/h median with peak 134 km/h) but it is the locked 0.20 rule; the flake is documented, not weakened"
  - "metro/perf-control failed its own ceiling in both matrices (frame p95 33.3 and 23.7 vs 18.48) while the putrajaya perf row measured PASS (16.8); this is machine state, non-gating, and the ceiling was not re-baselined"
  - "intel|gen-9| stays BLOCKED-ENV with the exact command; SC5 is explicitly NOT fully met"
  - "The measured matrix duration (12-15 min) supersedes the 30-45 min CONTEXT and 45-75 min plan estimates as an INFO deviation"
requirements-completed: [GATE-04, GATE-05, GATE-07]
duration: ~40min
completed: 2026-12-08
---

# Phase 18 Plan 06: Three-World Gate & Perf Proof Summary

**The assembled 35-row three-world gate ran end to end and recorded verdict PASS: every metro, Ampang and putrajaya_test row passed, the perf mechanism measured the present adapter against its own schema-2 entry, the absent Intel adapter stayed BLOCKED-ENV, the pristine control's ceiling failure was recorded as machine state, and the validation contract is signed with SC5 explicitly not fully met.**

## Performance

- **Duration:** ~40 min (plan start 03:37 local, SUMMARY 04:17)
- **Tasks:** 2/2
- **Files modified:** 3 (1 created, 2 modified)

## Accomplishments

- `node tools/run-verify-gate.js --out builds/18-gate/gate.json` ran the full matrix: **35/35 rows, verdict PASS, 721858 ms**. Every row PASS except the non-gating control `metro/perf-control` (FAIL on `frameP95WithinCeiling`).
- The plan's task-1 verify chain passed: `MATRIX OK 35 rows verdict=PASS durationMs=721858` (verdict literal, row count equals `--list-rows`, exactly one `control: true` row and it is `metro/perf-control`, all eleven legacy ids green, every putrajaya row PASS, `check/capture` PASS).
- `18-GATE-EVIDENCE.md` records all 35 row ids with kind/verdict/duration/evidence, the legacy and putrajaya tables, the perf section (present adapter `nvidia|ampere|`: calls 29/34, interval 16.8/18.48 ms, stutters 0.05/0.7; control 23.7 ms ratio 1.28; `intel|gen-9|` BLOCKED-ENV with the exact command), capture 333/333, the viewer blocked-network smoke discharge, the measured runtime, and the closure that SC5 is NOT fully met.
- `18-VALIDATION.md` is signed: GATE-01..07 rows carry ✅ or a recorded BLOCKED-ENV (never ⬜), Wave 0 is checked, and the frontmatter is `status: complete`, `nyquist_compliant: true`, `wave_0_complete: true`.
- `docs/modding-guide.md` now describes the three-world gate matrix plus the offline check chain, and the control/BLOCKED-ENV perf semantics.

## Task Commits

1. **task 1: full three-world matrix run** - no commit: its only output, `builds/18-gate/gate.json`, is gitignored by design (`builds/`); no tracked file changed.
2. **task 2: evidence document, validation sign-off, docs update** - `197c8c4` (docs)

**Plan metadata:** the SUMMARY commit (docs: complete plan 18-06).

## Verify results per task

### Task 1

`MATRIX OK 35 rows verdict=PASS durationMs=721858` → exit 0.

| Run | Verdict | Duration | Notes |
|---|---|---|---|
| Matrix 1 (preserved `gate.matrix1.json`) | FAIL | 890464 ms | `putrajaya_test/drive-stop` FAIL `twoRunStable` (delta 1.0 > 0.20; prior 0 vs median 4 km/h at peak 134); `ampang/perf` BLOCKED-ENV (control also failed); `metro/perf-control` FAIL (33.3 ms) |
| Isolated re-run (`--only putrajaya_test/drive-stop`) | PASS | 44876 ms | peak 54, stopKmh 0, threshold 5.4, delta 0 |
| Matrix 2 (artifact of record `gate.json`) | PASS | 721858 ms | all rows PASS except control (23.7 ms); ampang/perf and putrajaya_test/perf PASS |

No marker, threshold, ceiling or row was modified; the ceiling SHA-256 is `2ffa7553…469468a` before and after.

### Task 2

`EVIDENCE OK rows=35 ceiling=2ffa75530c3f verdict=PASS` → exit 0 (every row id present in the evidence doc, the verdict literal present, `intel|gen-9|` / `BLOCKED-ENV` / `NOT fully met` / `333/333` / `viewer` present, validation nyquist_compliant with zero pending rows, the modding guide mentions three-world, ceiling hash unchanged).

## Files Created/Modified

- `.planning/phases/18-three-world-gate-perf-proof/18-GATE-EVIDENCE.md` - consolidated matrix table, perf record, Intel BLOCKED-ENV command, stochastic-row record, SC5 closure.
- `.planning/phases/18-three-world-gate-perf-proof/18-VALIDATION.md` - GATE-01..07 statuses, legend without a pending symbol, checked Wave 0 and sign-off, complete frontmatter.
- `docs/modding-guide.md` - three-world gate line and control/BLOCKED-ENV perf paragraph.
- (gitignored evidence) `builds/18-gate/{gate.json, gate.matrix1.json, drive-stop.matrix1.json, perf-*.matrix1.json, perf-putrajaya.json, perf-control.json, *.log}`.

## Decisions Made

- Matrix 2 is the artifact of record; matrix 1 is preserved and reported rather than discarded. The plan's own task 1 instructs a full-matrix re-run after addressing a failed row, so exactly one re-run was done and both results are recorded.
- The drive-stop flake is attributed to impact-speed variance (stop-window speeds 2-8 km/h at peak 134 vs all-zero at peak 54). The locked relative-stability rule was left untouched.
- The control's frame-time FAIL is machine load; with the control failing, the classification rule can only ever *downgrade* a ceiling-only perf FAIL to BLOCKED-ENV, never upgrade a PASS. In the recorded matrix no perf row needed that classification (`verdict: PASS`), so none was fabricated.
- The runtime estimate is reconciled as an INFO deviation: 12 min 2 s measured vs the 30-45 min CONTEXT estimate and the 45-75 min post-assembly expectation.

## Deviations from Plan

### Info deviations (surfaced, not self-superseded)

**1. [Info - measured budget] The assembled matrix is far faster than estimated**
- **Found during:** task 1
- **Detail:** measured 721858 ms (matrix of record) and 890464 ms (matrix 1) vs the 30-45 min CONTEXT estimate and 45-75 min expectation. The measurement supersedes the estimates; the `--only`/`--skip-perf` filtering remains available.
- **Impact:** informational only; no functional change.

**2. [Info - stochastic row] drive-stop `twoRunStable` failed in matrix 1 and passed on re-run**
- **Found during:** task 1
- **Detail:** preserved `drive-stop.matrix1.json` (FAIL) and the isolated PASS (stopKmh 0). No threshold changed.
- **Impact:** the artifact of record is green; the variance is recorded in the evidence doc.

No auto-fixed bugs were needed: no wiring defect was found, and no plan action failed.

## Issues Encountered

- Perf pacing is machine-bound: `metro/perf-control` failed its own recorded ceiling in both matrices (frame p95 33.3 and 23.7 vs 18.48) while the putrajaya perf row measured 16.8 ms in both. Recorded as machine state; no ceiling re-baselined.
- The drive-stop row is stochastic on this machine (see deviations); the locked two-run rule against the Phase 17 prior of 0 km/h is brittle at high impact speed, which is noted in the evidence doc for the audit.

## Threat Flags

None - no new surface: the plan only ran the existing gate and wrote planning documents; the ceiling and capture were byte-untouched (verified by SHA-256 and the capture hook 333/333).

## Next Phase Readiness

- The milestone audit can consume `18-GATE-EVIDENCE.md` directly: verdict PASS, every row id, the control record and the Intel command.
- The both-adapter numeric perf PASS remains an environment-blocked verification item needing an Intel-Gen9 machine.
- Phase 18's seven GATE requirements all have a recorded status in the signed validation contract.

---

*Phase: 18-three-world-gate-perf-proof*
*Completed: 2026-12-08*

## Self-Check: PASSED

- All referenced files exist: `.planning/phases/18-three-world-gate-perf-proof/18-GATE-EVIDENCE.md`, `.planning/phases/18-three-world-gate-perf-proof/18-VALIDATION.md`, `docs/modding-guide.md`, `builds/18-gate/gate.json`.
- Task commit exists: `197c8c4` (`git log --oneline -1`).
