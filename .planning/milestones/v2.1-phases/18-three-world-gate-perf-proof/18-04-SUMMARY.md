---
phase: 18-three-world-gate-perf-proof
plan: 04
subsystem: validation
tags: [gate, drive-route, drive-stop, bridge, roundabout, screenshots, evidence-isolation, two-run-stability]
requires:
  - phase: 18
    provides: row-id contract and checked-screenshot assertion (18-01); the drive-route scenario and its markers (18-03)
  - phase: 17
    provides: the calibrated drive-stop probe and its recorded run-1 evidence in builds/17-drive-stop
provides:
  - "tools/run-verify-gate.js: rows putrajaya_test/{bridge-drive,roundabout-drive,drive-stop} and check/drive-route-helpers"
  - "toolkit/lib/verify.js: drive-stop opts.outDir and opts.priorRunPath (Phase 17 defaults unchanged)"
  - "package.json: verify:putrajaya"
  - ".planning/phases/18-three-world-gate-perf-proof/18-DRIVE-ROUTES.md: recorded identity, metrics and stability delta for the three rows"
affects: [18]
tech-stack:
  added: []
  patterns:
    - "A gate row keeps its evidence isolated by option, not by a second scenario: drive-stop takes outPath/outDir, so the Phase 17 directory is never a write target"
    - "The prior-run artifact is read by explicit path (priorRunPath), so moving the current evidence cannot silently skip the two-run stability gate"
    - "Every number in a calibration doc is copied from the JSON artifact the row wrote; the artifact is authoritative and the doc records run-to-run variance honestly"
key-files:
  created:
    - .planning/phases/18-three-world-gate-perf-proof/18-DRIVE-ROUTES.md
  modified:
    - tools/run-verify-gate.js
    - toolkit/lib/verify.js
    - package.json
key-decisions:
  - "drive-stop's evidence path and prior-run path are separate options: outDir moves the current artifacts while priorRunPath still defaults to the Phase 17 probe-run1.json, so the locked 0.20 stability rule is actually checked"
  - "The three drive rows are ordinary CDP rows with requireScreenshots: true; the pure-helper row is a kind:'check' row asserting j.ok === true from check-drive-route --self-check"
  - "18-DRIVE-ROUTES.md numbers are refreshed to the artifacts left by the final verification chain; ring degrees and peaks vary per stochastic CDP run and are recorded as such"
patterns-established:
  - "Evidence isolation is verified by hashing the protected directory before/after, both in the plan's automated check and in the SUMMARY"
  - "A marker table pairs each recorded number with the marker it backs (bridgeCrossed, roundaboutCircled, stopKmh, respectsOneway)"
requirements-completed: [GATE-01]
duration: ~50min
completed: 2026-12-08
---

# Phase 18 Plan 04: Drive-Proof Gate Rows & Calibration Summary

**Bridge crossing, roundabout circling and the building-collision stop are now three contract rows (`putrajaya_test/{bridge-drive,roundabout-drive,drive-stop}`) with checked screenshots, isolated evidence under `builds/18-gate/`, a hash-identical Phase 17 directory and a recorded calibration document.**

## Performance

- **Duration:** ~50 min (approximate; the plan start was not stamped)
- **Tasks:** 2/2
- **Files modified:** 4 (1 created, 3 modified)

## Accomplishments

- `tools/run-verify-gate.js` gained the three drive rows after the putrajaya identity group plus `check/drive-route-helpers`, all selectable exactly once by `--only` (`bridge-drive`, `roundabout-drive`, `drive-stop`, `drive-route-helpers`), and the `verify:putrajaya` package script (`--only putrajaya_test`).
- `toolkit/lib/verify.js` drive-stop now reads `opts.outDir` (default `builds/17-drive-stop`) and `opts.priorRunPath` (default `builds/17-drive-stop/probe-run1.json`). With no opts the Phase 17 behaviour is byte-for-byte the same; the new row passes `outPath: builds/18-gate/drive-stop.json` and `outDir: builds/18-gate`.
- All three rows PASS through the gate with checked screenshot artifacts:
  - bridge-drive: `bridgeCrossed` true, 8 m-band span 0.907, 8 close fast samples, `respectsOneway` true, peak 71 km/h, 25501 ms.
  - roundabout-drive: `roundaboutCircled` true, −1327.94 degrees (3.69 laps, 142 in-band samples), `respectsOneway` true, peak 59 km/h, 140284 ms.
  - drive-stop: `stopKmh` 0 (threshold 6.1), final speed 0, min distance 9.28 m, two-run stability delta 0 against the Phase 17 run 1 (locked limit 0.20), 38590 ms.
- `builds/17-drive-stop/` is hash-identical after every run: 13 files matched the pre-run SHA-256 manifest (`probe-run1.json` `48AFBC4E…3EF29`, `probe.json` `60471046…CF89`, `boulevard.png`, `stop.png`, …).
- `18-DRIVE-ROUTES.md` records per row: row id, target identity (bridge osm_id 1319574819 / midpoint / 29.48 m; roundabout osm_ids / centre / radius 10.1 m / perimeter 68.7 m / 374.74 m), route length and `respectsOneway`, measured span/degrees, peak HUD speed, duration, screenshot paths, the drive-stop readings and the stability delta, plus honest limits.

## Task Commits

1. **task 1: drive rows with isolated drive-stop evidence and checked screenshots** - `72662e5` (feat)
2. **task 2: record bridge, roundabout and drive-stop gate calibration** - `6a43bad` (feat)

**Plan metadata:** the SUMMARY commit (docs: complete plan 18-04).

## Verify results per task

### Task 1

The plan's own `node -e` check: `DRIVE ROWS WIRED 31` (row ids unique, `verify:putrajaya` present).

`--only` reach (same row-id contract): `bridge-drive` → ["putrajaya_test/bridge-drive"], `roundabout-drive` → ["putrajaya_test/roundabout-drive"], `drive-stop` → ["putrajaya_test/drive-stop"], `drive-route-helpers` → ["check/drive-route-helpers"] (each unique).

### Task 2

The plan's exact `node -e` chain (all four rows, then hash equality, doc tokens and non-empty all-true markers):

`DRIVES PASS bridge span=0.9073141101743285 ring deg=-1327.9438353229316 stop=0` → exit 0.

| row | verdict | markers | checked screenshots |
|---|---|---|---|
| putrajaya_test/bridge-drive | PASS | 12/12 | bridge.png |
| putrajaya_test/roundabout-drive | PASS | 12/12 | roundabout.png |
| putrajaya_test/drive-stop | PASS | 20/20 | boulevard.png, stop.png |
| check/drive-route-helpers | PASS | 15 self-check cases | n/a |

Phase 17 hash equality: the plan's before/after comparison passed inside the chain, and an independent re-check against the saved manifest passed afterwards (`DOC+ARTIFACTS OK, Phase 17 evidence 13 files hash-identical`).

## Files Created/Modified

- `tools/run-verify-gate.js` - three drive rows, the drive-route helper check row, screenshot requirements.
- `toolkit/lib/verify.js` - drive-stop `outDir`/`priorRunPath` options; defaults unchanged.
- `package.json` - `verify:putrajaya`.
- `.planning/phases/18-three-world-gate-perf-proof/18-DRIVE-ROUTES.md` - the recorded calibration.

## Decisions Made

- `outDir` and `priorRunPath` are independent options: a relocated run still compares against the Phase 17 run 1, so moving evidence cannot skip the stability gate.
- The helper row asserts the parsed self-check verdict (`j.ok === true`), not merely that the script runs.
- The doc's measured numbers were refreshed to the artifacts left by the final verification chain; the stochastic variance (ring −473 → −1328 degrees, drive-stop peak 117 → 61 km/h across runs) is stated in the doc's Limits section rather than smoothed away.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

- The CDP drives are stochastic: ring degrees and peak speeds differ between runs (recorded in the doc's Limits). The markers are floors/accumulations, so every run still PASSed; no marker or threshold was changed.
- The exact task-2 verifier re-runs the rows, which overwrites the artifacts after the doc was first written; the doc was updated from the final artifacts so its numbers stay traceable.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- The row-id contract now includes `putrajaya_test/{bridge-drive,roundabout-drive,drive-stop}` and `check/drive-route-helpers`; 18-06 can record the audit contract.
- Perf remains BLOCKED-ENV on this machine (Phase 17 evidence); these rows do not touch a ceiling.

---
*Phase: 18-three-world-gate-perf-proof*
*Completed: 2026-12-08*

## Self-Check: PASSED

- All referenced files exist: tools/run-verify-gate.js, toolkit/lib/verify.js, package.json, .planning/phases/18-three-world-gate-perf-proof/18-DRIVE-ROUTES.md, this SUMMARY.
- Both task commits exist: 72662e5, 6a43bad.
