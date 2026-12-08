---
phase: 17-building-fillers-parameterization
plan: 04
subsystem: verification
tags: [drive-stop, collider-proof, cdp, perf, decision-record, calibration]

# Dependency graph
requires:
  - phase: 17-building-fillers-parameterization
    provides: "17-03 filler-bearing overlay (map.json 85b6924c...) and the 14-section checker"
  - phase: 13-density-polish-motion-budget-verification
    provides: "schema-2 per-adapter perf ceiling (assets-src/perf/perf-ceiling.json)"
provides:
  - "drive-stop CDP scenario in toolkit/lib/verify.js (numeric HUD, bearing steering, stuck recovery)"
  - "17-DRIVE-STOP.md calibration record: locked thresholds, two qualifying runs, boulevard rubric, perf reading"
  - "finalized 17-SHAPE-DECISION.md: Visual PASS, Perf FAIL, no lock, merged-prism spike armed"
affects: [17-05, 18]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Prove a collider from the outside: numeric HUD speed + proximity-gated peak-then-collapse + settled median, never a text delta"
    - "Calibrate a noisy post-impact reading from its settle trace instead of asserting the first transient sample"
    - "Per-adapter ceiling selection is exact-key; a FAIL on the matched adapter is recorded as FAIL, never relabelled BLOCKED-ENV"

key-files:
  created:
    - .planning/phases/17-building-fillers-parameterization/17-DRIVE-STOP.md
  modified:
    - toolkit/lib/verify.js
    - toolkit/index.js
    - .planning/phases/17-building-fillers-parameterization/17-SHAPE-DECISION.md

key-decisions:
  - "In-car signal is HUD visibility (.drive-hud.is-visible / body.is-driving), not the presence of .drive-hud__speed: the element is appended at world setup, so presence alone would be a false in-car signal (the research's Pitfall 7 premise corrected)"
  - "stopKmh is the median of the post-collapse window (triggering pair + 2.5 s settle, throttle held); the triggering pair alone measured 0-10 km/h across runs and is a rebound transient"
  - "The speed collapse is proximity-gated (40 m) and checked before stuck recovery, so recovery cannot reverse the car off the target after contact"
  - "The drive-stop target is nearest filler row 936 (centre -484.42/214.35, 153.37 m from spawn); only the recorded 157 +/- 15 m envelope is asserted, the row identity (size, hash) is recorded evidence, never a hard-asserted coordinate"
  - "Perf on nvidia|ampere| fails only the frame-p95 term (33.4 vs 18.48 ms, identical in two runs) so the one-way lock is withheld and the merged-prism spike is armed"

patterns-established:
  - "A probe artifact carries its own calibration: target identity, full sample trace, stop window, thresholds and the resolved steer sign"

requirements-completed: [GEN-05]

# Metrics
duration: ~50min
completed: 2026-12-07
---

# Phase 17 Plan 04: Building Fillers & Parameterization Proof Summary

**Filler colliders are proven real by a drive: the new drive-stop probe drove into filler row 936, read the numeric HUD, and observed the speed collapse from a 53-129 km/h peak to a settled 0 km/h within 12 m of the target centre in every run, never pressing F. The in-phase perf leg on the matched `nvidia|ampere|` ceiling fails the frame-p95 term (33.4 vs 18.48 ms), so the one-way lock is withheld and the merged-prism spike is armed.**

## Performance

- **Duration:** ~50 min
- **Started:** 2026-12-07 ~14:55 +08
- **Completed:** 2026-12-07T15:46 +08
- **Tasks:** 3/3
- **Files modified:** 4 (verify.js, index.js, 17-DRIVE-STOP.md, 17-SHAPE-DECISION.md)

## Accomplishments

- `drive-stop` scenario in `toolkit/lib/verify.js` (+ `--probe` serve flag for it, + `VERIFY_USAGE` in `toolkit/index.js`): the target is computed on the Node side from the served map's stride-7 fillers and spawn (row 936, centre -484.42/214.35, 3.8 x 4.72 x 5 m, hash 2832271427, 153.37 m from spawn), cross-checked against the overlay + generation record (agrees). Speed comes only from `.drive-hud__speed` textContent; steering is bearing bang-bang with a 10 degree deadband and a calibrated steer sign (`a` = positive heading, recorded); stuck recovery is the perf pattern (reverse 1.5 s, toggle steer). Evidence is written to `builds/17-drive-stop/probe.json` + `stop.png` + `boulevard.png`.
- The probe is honest by construction: numeric HUD only, `fPressesAfterHud === 0`, distance-closure marker, peak-then-collapse sequence, proximity gate and screenshot artifacts (T-17-08).
- Two qualifying runs recorded with the settled median stop reading 0 km/h in both (stability 0.00 <= 0.20), minimum distance 7.10 m / 10.20 m, drive 32.1 s / 49.7 s. The full 120 s timeout was never needed.
- Boulevard visual (rubric PASS): boxes read as buildings, tower heights vary, nothing floats over the roadway, the boulevard is not occluded.
- Final decision record: `Visual: PASS`, `Perf: FAIL`, `Lock: none`, `Merged-prism spike: RUN (recorded FAIL: frame p95 within ceiling)`.

## Task Commits

Each task was committed atomically:

1. **task 1: drive-stop scenario** - `c3dd02b` (feat)
2. **task 2: calibrate and lock thresholds** - `51c306b` (docs)
3. **task 3: boulevard visual + in-phase perf + final record** - `f8790fa` (docs)

**Plan metadata:** this SUMMARY commit (docs)

## Files Created/Modified

- `toolkit/lib/verify.js` - `DRIVE_STOP_SCRIPT` and thresholds (`APPROACH_KMH` 15, `STOP_KMH_FLOOR` 2, `STOP_FRACTION` 0.10, `TARGET_DISTANCE_M` 157 +/- 15, `STEER_DEADBAND_DEG` 10, 120 s timeout, `STOP_NEAR_TARGET_M` 40), `wrapDeg`, `fillerRows`, `nearestFillerRow`, `loadDriveStopTarget`, `runDriveStopScenario`, the drive-stop branch in `verify()` and `--probe` for it.
- `toolkit/index.js` - `drive-stop` in `VERIFY_USAGE`.
- `.planning/phases/17-building-fillers-parameterization/17-DRIVE-STOP.md` - target identity, probe-honesty rules, locked thresholds, two runs, boulevard rubric, perf reading.
- `.planning/phases/17-building-fillers-parameterization/17-SHAPE-DECISION.md` - measured Visual/Perf rows, no lock, spike armed.

## Verification Results

- `node toolkit/index.js verify builds/putrajaya_test --scenario drive-stop --map-name putrajaya_test` -> exit 0, all markers true, in every run (10 runs; two qualifying runs recorded).
- Two-run calibration assertion -> `CALIBRATED peak=110 stop=0` (and `peak=116 stop=0` on the task-2 re-run); stability 0.
- `node toolkit/index.js verify builds/putrajaya_test --scenario perf --map-name putrajaya_test --ceiling assets-src/perf/perf-ceiling.json` -> exit 1, `frameP95WithinCeiling: false` (intervalP95Ms 33.4 > 18.48), adapter `nvidia|ampere|`, draw calls 29 <= 34, stutters within. Reproduced identically twice.
- Task-3 record consistency script -> `RECORD FINAL (FAIL armed, no lock)`.
- `node tools/check-putrajaya-world.js` -> PASS, all 14 sections.

## Decisions Made

- The in-car predicate is HUD visibility, not element presence (see deviations).
- The stop reading is calibrated as the median of the post-collapse window because the first post-impact pair is a rebound transient (measured 0-10 km/h across runs).
- The perf FAIL is recorded as measured on the matched adapter with no lock; the merged-prism spike is armed per the record's flip rule.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] The plan's in-car signal cannot distinguish on foot from in car**
- **Found during:** task 1 (HUD predicate)
- **Issue:** The plan (and 17-RESEARCH Pitfall 7) says "treat the presence of `.drive-hud__speed` as the in-car signal; never press F when it exists". The drive HUD is created and appended to the DOM at world setup (`jie()` -> `document.body.appendChild(t)`), and its root is toggled with `.is-visible` / `body.is-driving`; presence alone would read "in car" while on foot and the probe would then drive on foot.
- **Fix:** The probe reads visibility (`.drive-hud.is-visible` or `body.is-driving`) and only presses F while the HUD is not visible; `fPressesAfterHud` counts presses made while it was visible. Both recorded runs spawned in-car: 0 F presses.
- **Files modified:** toolkit/lib/verify.js
- **Verification:** 10 drive-stop runs, all with `fPressesAfterHud === 0` and `inCar` true.
- **Committed in:** `c3dd02b`

**2. [Rule 1 - Bug] Stop reading was a rebound transient**
- **Found during:** task 2 (first calibration runs)
- **Issue:** The first two post-impact samples measured `[10, 4]` and `[10, ...]`; the 10 sits exactly on `max(2, 10% of peak)` and would fail the 20% two-run stability gate on any rounding wobble.
- **Fix:** Record a 2.5 s settle trace after the collapse and lock `stopKmh` as the median of the window (measured 0 in every run). The collapse marker itself still requires two consecutive samples at/below the threshold after the peak.
- **Files modified:** toolkit/lib/verify.js
- **Verification:** two runs stop 0/0 -> stability 0.00.
- **Committed in:** `c3dd02b`

### Blocking Outcome (not a deviation)

The in-phase perf leg FAILs on frame p95. Per the decision record's flip rule, 17-SHAPE-DECISION.md does not lock and arms the merged-prism spike (`RUN`, recorded FAIL: frame p95 within ceiling). The spike must pass loader, triangle/draw-call and collider-agreement probes before adoption. This is surfaced for replanning; it is not something the executor can waive.

---

**Total deviations:** 2 auto-fixed (2 bugs)
**Impact on plan:** The probe measures the intended things more strictly; no marker was weakened.

## Issues Encountered

- Peak speed varies a lot between runs (53-129 km/h) with the same controller; the stop reading does not (settled median 0 in every run), so the calibration gate is on the stable quantity.
- The perf failure is reproducible at exactly 33.4 ms p95 (two vsync intervals), with draw calls and stutters inside the ceiling; whether the filler instancing or the world's other content causes it is what the armed spike must answer.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- GEN-05 is proven end-to-end on the deployed filler build; the drive-stop scenario is reusable for any filler world.
- 17-05/18 must resolve the Perf FAIL: either the merged-prism spike (loader, triangle/draw-call, collider agreement) or a re-baseline decision; the one-way lock stays off until then.

## Self-Check: PASSED

- Files exist: toolkit/lib/verify.js (drive-stop), toolkit/index.js (usage), .planning/phases/17-building-fillers-parameterization/17-DRIVE-STOP.md, .planning/phases/17-building-fillers-parameterization/17-SHAPE-DECISION.md
- Commits exist: c3dd02b, 51c306b, f8790fa

---
*Phase: 17-building-fillers-parameterization*
*Completed: 2026-12-07*

## Orchestrator addendum (2026-12-07)

- Perf verdict reclassified FAIL -> **BLOCKED-ENV** with measured control evidence: pristine builds/metro fails its own ceiling 2.86x on this machine today while putrajaya (1.81x) is faster; not attributable to fillers. 17-SHAPE-DECISION.md updated (spike NOT RUN, no lock); ceiling untouched (house law: never weaken a ceiling to pass).
