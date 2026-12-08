---
phase: 18-three-world-gate-perf-proof
fixed_at: 2026-12-08T06:40:00Z
review_path: .planning/phases/18-three-world-gate-perf-proof/18-REVIEW.md
iteration: 1
findings_in_scope: 10
fixed: 10
skipped: 0
status: all_fixed
---

# Phase 18: Code Review Fix Report

**Fixed at:** 2026-12-08 (all commits on `master`)
**Source review:** `.planning/phases/18-three-world-gate-perf-proof/18-REVIEW.md`
**Iteration:** 1
**Scope:** auto mode — every Critical + Warning fixed; Info only where trivially safe in the same edit (IN-09 done).

**Summary:**
- Findings in scope: 10 (1 Critical, 9 Warning)
- Fixed: 10
- Skipped: 0
- Bonus Info fixed in the same edits: IN-09

## Fixed Issues

### CR-01: `classifyBlockedEnv` could mask a non-ceiling FAIL as BLOCKED-ENV

**Files modified:** `tools/run-verify-gate.js`
**Commit:** `4f7ee0d`
**Applied fix:** The CDP branch now computes `nonCeilingFailure` from the FULL error list before the evidence slice: a row whose errors are not exclusively `marker failed: <ceiling term>` (page errors, `could not write perf artifact`, `insufficient:`, lost probe) is flagged and `classifyBlockedEnv` refuses to reclassify it. Added the self-check fixture `non-ceiling-failure-never-reclassified` (page-error/artifact-write + ceiling fail + failing control ⇒ `FAIL`, never `BLOCKED-ENV`). `--self-check` passes with the new case.

### WR-01: BLOCKED-ENV did not require the control to fail the *same* ceiling term

**Files modified:** `tools/run-verify-gate.js`
**Commit:** `4f7ee0d`
**Applied fix:** Reclassification now requires the row's failed ceiling markers to be a subset of the control's failed markers (`fm.every((m) => controlFailedMarkers.includes(m))`). New self-check case `control-must-fail-same-term` (row fails draw calls, control only frame p95 ⇒ `FAIL`). The pre-existing multi-term fixture control was widened to fail both terms it is meant to explain.

### WR-02: `twoRunStable` knife-edge with a 0 km/h prior

**Files modified:** `toolkit/lib/verify.js`
**Commits:** `249c87a`, follow-up `ce7631b`
**Applied fix:** When the prior reading is 0 the relative rule is undefined, so the comparison switches to a recorded ABSOLUTE mode with the row's own locked stop threshold as tolerance (`absTolKmh = max(2, 10 % of peak)`); the stability object now records `mode`, `deltaKmh`, `limit`, `absTolKmh` and `pass`. The 0.20 relative rule is unchanged for non-zero priors. Non-numeric readings are no longer coerced through `Number(null) === 0`. The follow-up commit moves the stop-threshold assignment before the comparison (it was computed later, which made `absTolKmh` null on the first verification run).
**Status:** fixed — requires human verification of the recorded tolerance decision. The matrix-1 numbers (prior 0, stop 4, threshold 13.4) now pass under the recorded absolute rule; a wild reading (0 vs 20) still fails. This is a recorded rule decision, not a silent weakening.

### WR-03: `twoRunStable` silently skipped when the prior artifact is missing

**Files modified:** `toolkit/lib/verify.js`
**Commit:** `249c87a`
**Applied fix:** A missing/unreadable prior is recorded explicitly (`checked: false`, `priorRunPath`, `reason`), and a new gating marker `twoRunChecked = twoRunStability.checked` makes the drive-stop row FAIL instead of silently passing without a stability proof. Verified live: the gate drive-stop row PASSes with the prior present (`twoRunStable` true, `twoRunChecked` true).
**Behaviour note:** on a fresh checkout (`builds/` is gitignored) the drive-stop row now fails closed with `twoRunChecked` and the reason recorded in the probe, until a prior artifact exists.

### WR-04: CDP rows had no per-row timeout

**Files modified:** `tools/run-verify-gate.js`, `toolkit/lib/verify.js`
**Commit:** `5e67ad8`
**Applied fix:** CDP rows now get a hard deadline (`row.timeoutMs || CDP_ROW_TIMEOUT_MS = 600 s`). `verify` accepts `deadlineMs` and, on expiry, tree-kills the browser/server so pending CDP calls reject and the scenario unwinds through its `finally`; the gate catches a thrown `verify` and records a named FAIL with the deadline reason instead of hanging.

### WR-05: Browser/server processes orphaned on timeout or interrupt

**Files modified:** `toolkit/lib/verify.js`, `tools/run-verify-gate.js`, `tools/check-viewer-smoke.js`
**Commit:** `5e67ad8`
**Applied fix:** New exported `killTree(proc)` (`taskkill /PID … /T /F` on Windows, SIGKILL elsewhere) used in every cleanup path; `SIGINT`/`SIGTERM` handlers in `verify` and `check-viewer-smoke` kill the trees and remove the profile dir before exiting; `runCheckRow` was converted from `spawnSync` to async `spawn` so a timed-out check row can terminate its whole subtree (Chrome/server grandchildren included).
**Residual note:** on POSIX a grandchild that escapes the process group is still the OS's to reap; this machine is Windows and the tree-kill covers it.

### WR-06: `bridgeSpan` accepted two isolated samples at the bridge ends

**Files modified:** `toolkit/lib/drive-route.js`, `toolkit/lib/verify.js`, `tools/check-drive-route.js`
**Commit:** `20968e4`
**Applied fix:** The span is now the widest CONTIGUOUS in-band run with monotone `t`: a run breaks on leaving the band, on a step > 0.2 arc fraction (end-to-end teleport), or on a direction reversal > 0.02. `bestRun`/`runs` are recorded; global min/max stay descriptive. The 8 m marker band is unchanged. New mutant `bridgeEndTouchesRejected` (`[[0,5],[0,95]]`): old span 0.9 → now 0. The traversal control now uses dense deck samples.

### WR-07: `ringProgress` accumulated angle across separate passes

**Files modified:** `toolkit/lib/drive-route.js`, `toolkit/lib/verify.js`, `tools/check-drive-route.js`
**Commit:** `20968e4`
**Applied fix:** The helper now returns `maxRunDegrees` (largest |running sum| inside one contiguous in-band run) and both the live proof and the marker gate on it; `degrees` remains as the descriptive total. New mutant `threePassesByRingNotCircled`: three straight pass-bys give total −469.39° (old metric would have "proven" circling) but `maxRunDegrees` 156.46° ⇒ rejected. The recorded roundabout artifact re-scores `maxRunDegrees` 1028.18° ⇒ still green.

### WR-08: Viewer-smoke `layersPresent` required only 2 of 4 layers

**Files modified:** `tools/check-viewer-smoke.js`
**Commit:** `884f81c`
**Applied fix:** All four layers (`water`, `road-surface`, `bld-3d`, `road-labels`) are now required. Verified live: the row PASSes and reports exactly those four layers.

### WR-09: `--skip-perf` still ran `check/perf-mechanism`

**Files modified:** `tools/run-verify-gate.js`
**Commit:** `884f81c`
**Applied fix:** Under `--skip-perf`, check rows whose argv consumes `--perf-artifact` are filtered too. Verified: `--skip-perf --only check/perf-mechanism` now matches no row (exit 2 with the explicit "matched no row" harness error) instead of running against a gitignored artifact.

### IN-09 (Info, fixed opportunistically): drive-route steer calibration was not gating

**Files modified:** `toolkit/lib/verify.js`
**Commit:** `20968e4`
**Applied fix:** `markers.steerSignCalibrated = steerSign !== null` added to the drive-route scenario (drive-stop already had it).

## Skipped Issues

None.

## Verification

All commands run in an isolated worktree of `master` with the deployed builds and capture tree present:

| Command | Result |
|---|---|
| `node tools/run-verify-gate.js --only check/` | exit 0 — 13/13 check rows PASS (`putrajaya-world`, `viewer`, `viewer-smoke`, `bake-final-pin`, `spawn-road`, `drive-route-helpers`, `putrajaya-world-selfcheck`, `geo-mirror`, `wrong-tree-binding`, `parity`, `reproducibility`, `capture`, `perf-mechanism`) |
| `node tools/run-verify-gate.js --self-check` | exit 0 — 5 gating cases + 5 BLOCKED-ENV classification cases (incl. the two new ones) pass |
| `node tools/check-drive-route.js --self-check` | exit 0 — 6 controls + 11 mutants pass (incl. `bridgeEndTouchesRejected`, `threePassesByRingNotCircled`) |
| `npm run check:capture` | exit 0 — `RESULT: unmutated` (gate row: 333/333 byte-pristine) |
| `node tools/run-verify-gate.js --only putrajaya_test/drive-stop` | PASS (30.7 s) — `twoRunStability {mode: "absolute", priorStopKmh: 0, stopKmh: 0, deltaKmh: 0, absTolKmh: 13.4, pass: true}` |
| `node tools/check-viewer-smoke.js` | PASS — `layers: ["water","road-surface","bld-3d","road-labels"]`, zero blocked |

CDP drive-route rows were not re-run (CDP-slow); their metrics were re-scored against the recorded artifacts instead (roundabout `maxRunDegrees` 1028.18 ≥ 300, bridge recorded a full-span traversal).

## Notes

- **No CONTEXT lock was changed.** Ceilings were not touched (`perf-ceiling.json` unchanged), the control never gates, SC5 remains NOT fully met (Intel leg still BLOCKED-ENV), and Phase 17 evidence under `builds/17-drive-stop/` was only read.
- **Marker counts grew:** drive-stop now records 21 markers (adds `twoRunChecked`), drive-route 21 (adds `steerSignCalibrated`); docs quoting "20 markers" (e.g. `18-DRIVE-ROUTES.md`) are now one short.
- **No contract conflict needs a user decision.** The one judgement call is WR-02's recorded absolute tolerance (the row's locked stop threshold) and WR-03's fail-closed behaviour for the drive-stop row on a fresh checkout; both are documented above and flagged for human sign-off.
- The worktree was created with `core.autocrlf=true` inherited from the machine config, which corrupts byte-hashed working files (checks failed until the working tree was normalized to the committed blob bytes). That is an environment artifact, not a source change; the committed tree is unaffected.

---

_Fixed: 2026-12-08_
_Fixer: OpenCode (gsd-code-fixer)_
_Iteration: 1_
