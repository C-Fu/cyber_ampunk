# Phase 17 Drive-Stop Proof: Filler Colliders in the Running Build

**Recorded:** 2026-12-07
**Build:** `builds/putrajaya_test` (three-world: ampang, metro, putrajaya_test; filler emit `59a9eecd…`)
**Command:** `node toolkit/index.js verify builds/putrajaya_test --scenario drive-stop --map-name putrajaya_test`
**Artifacts (gitignored evidence):** `builds/17-drive-stop/probe-run1.json`, `builds/17-drive-stop/probe.json`, `builds/17-drive-stop/boulevard.png`, `builds/17-drive-stop/stop.png`

## Target identity

The target is computed on the Node side from the served map (`builds/putrajaya_test/maps/putrajaya_test/map.json`, fillers chunked by 7) and the generation-record spawn (`mods/putrajaya_test/overlay/generation-record.json`):

| Field | Value |
|---|---|
| Target row index | 1126 |
| Centre (x, z) | −484.42, 214.35 |
| Row size (w × d × h) | 3.8 × 4.72 × 5 m |
| Row hash | 2815493808 |
| Spawn position | −337.84, 169.23 |
| Spawn → centre distance | 153.37 m |
| Recorded envelope | 157 ± 15 m (research estimate; the measured 153.37 m is inside) |
| Overlay + generation-record cross-check | agrees (same row, same centre, same distance) |

No osm_id or coordinate is hard-asserted: the row identity is recorded evidence, and the only asserted distance is the recorded envelope.

## Probe honesty

- Speed is read numerically from `.drive-hud__speed` textContent, never by text delta.
- The drive HUD element is appended to the DOM at world setup, so mere presence is not an in-car signal on this build; the probe uses HUD visibility (`.drive-hud.is-visible` / `body.is-driving`), re-reads it immediately before every F press, and counts the F keydowns the page actually receives (capture-phase listener) together with whether the HUD was visible at that instant. Both runs entered with the HUD already visible: 0 F presses, 0 observed while visible.
- `__lmHook.camera` is required; a missing hook fails the scenario (no pixel guessing).
- Steering is bearing bang-bang toward the target centre with a 10° deadband. The steer sign is calibrated at run start (hold `a` for 1.2 s, read the heading delta) and recorded: `a` = positive heading in both runs (+35.66°, +28.48°).
- Stuck recovery is the perf pattern: when 2 s of displacement is under 3 m, reverse 1.5 s with the opposite steer, then resume.

## Locked thresholds

- Approach floor: `APPROACH_KMH = 15` (the peak must clear 15 km/h).
- Stop threshold: `STOP_KMH = max(2 km/h, 10% of peak)` (`STOP_KMH_FLOOR = 2`, `STOP_FRACTION = 0.10`).
- A stop requires two consecutive samples at/below the threshold AFTER the peak.
- Stop reading `stopKmh` = median of the post-collapse window (the 2 triggering samples + the 2.5 s settle trace, throttle held). The triggering pair alone is a rebound transient (measured 0-10 km/h across calibration runs); the median is the settled speed. The verdict gates on `stopKmh <= threshold`, on the final speed, and on the last two settle samples being at/below the threshold.
- Two-run stability gate: `|stop1 − stop2| / max(stop1, stop2, 0.1) ≤ 0.20`, checked against the recorded first run when its artifact exists.
- Proximity gate: the collapse must occur within 40 m of the target centre (`STOP_NEAR_TARGET_M`). A collapse farther away is recorded (`earlyCollapse`) and does not end the run.

## Two qualifying runs

Run 1 was recorded on the pre-fix emit (row 936); run 2 after the per-rect overfill re-emit (row 1126). The target geometry is identical (same centre, size and distance), only the decomposed row index and seed hash moved.

| Metric | Run 1 (`probe-run1.json`) | Run 2 (`probe.json`) |
|---|---|---|
| Verdict | PASS | PASS |
| Approach peak | 53 km/h | 52 km/h |
| Peak at | 3.66 s | 4.36 s |
| Stop window (km/h) | 0,0,0,1,0,0,0,0 | 3,0,0,0,0,0,0,0 |
| Locked stop reading (median) | 0 km/h | 0 km/h |
| Stop threshold | 5.3 km/h | 5.2 km/h |
| Min distance to centre | 7.10 m | 10.22 m |
| Distance at stop | 11.64 m | 10.42 m |
| Drive duration | 32.1 s | 34.1 s |
| Steer sign | `a` = positive | `a` = positive |
| F presses after HUD visible | 0 | 0 (page keydown probe: 0 observed) |

Stability: `|0 − 0| / max(0, 0, 0.1) = 0` ≤ 0.20.

The verdict additionally gates on the locked stop reading (`stopKmh <= threshold`), the final speed, and the last two settle samples. A bounce run recorded in the same session (peak 107, settle 7→26→27→42→60→74, final 74 km/h) FAILs `stopReadingLow`/`finalSpeedLow`/`sustainedStop`; the pre-fix probe would have PASSed it on the two-sample collapse alone. That is the false-PASS this gating removes, and it is why a qualifying run must settle, not merely dip.

## Verdict

Both runs PASS: the car reached the filler (7-10 m from its centre), the speed collapsed from a 53/52 km/h peak to a settled 0 km/h for consecutive samples, and the probe stayed in the car with a numeric HUD throughout. The filler colliders are real in the running build.

## Collider fallback rule

If this probe fails, the recorded fallback is explicit hull boxes in the collider data (spiked), NOT a merged prism.

## Boulevard visual

Screenshot: `builds/17-drive-stop/boulevard.png` (chase cam at approach speed, taken once the drive held >= 20 km/h for two samples at > 50 m from the target). The night frame was also inspected through brightened crops (`builds/17-drive-stop/boulevard-bright*.png`, sharp brightness x3.2 + gamma 1.6; same pixels, no scene change).

Rubric verdict: **PASS**.

| Criterion | Verdict | Reason |
|---|---|---|
| Boxes read as buildings at 5 m | PASS | The filler rows are solid lit-faced masses along the roadside; the stop frame shows one flush wall with no gaps or seams. |
| Tower heights visibly vary | PASS | The skyline silhouette has clearly different heights (tall lit towers vs low filler masses). |
| No floating/overlapping box across the roadway | PASS | Nothing spans or hovers over the drivable lane in either frame. |
| The boulevard itself is not occluded | PASS | The lane ahead is clear; the car never had to leave it to reach the target. |

Limit: this is a night capture, so fine detail is low-contrast; the brightened crops are the inspection aid. No geometry artifact was observed.

## In-phase perf

Command: `node toolkit/index.js verify builds/putrajaya_test --scenario perf --map-name putrajaya_test --ceiling assets-src/perf/perf-ceiling.json`
Matched adapter key: **`nvidia|ampere|`** (exact key in the ceiling's `adapters` object; `gpuMatch: true`).
Exit status: **1**. Verdict: **FAIL** (not BLOCKED-ENV: the GPU has a recorded ceiling entry).

| Marker | Result |
|---|---|
| ceilingPresent / sameGpu | true / true |
| drawCallsWithinCeiling | **true** (callsP95 29 <= 34, ratio 0.85) |
| frameP95WithinCeiling | **false** (intervalP95Ms 33.4 > 18.48, ratio 1.81) |
| stuttersWithinCeiling | true (0.39 and 0.63 <= 0.7) |
| mean speed / travelled | 15.96 m/s / 695.9 m (run 1), 21.86 m/s / 970.9 m (run 2) |

The leg was run twice: both runs measured the identical frame p95 33.4 ms against the 18.48 ms ceiling, so the FAIL is reproducible, not a single noisy window. Draw-call and stutter terms pass; only the frame-time term misses. The ceiling is per-adapter and was recorded on the pristine metro build, so this is a real in-phase regression signal on the filler world, not a cross-GPU comparison.

## Perf control run (2026-12-07, orchestrator)

- Command: `node toolkit/index.js verify builds/metro --scenario perf --map-name metro --ceiling assets-src/perf/perf-ceiling.json` -> exit 1
- Metro (pristine capture world) against its OWN recorded ceiling: intervalP95Ms **52.9** vs limit 18.48 (ratio 2.86), stuttersPerSecond **2.2** vs 0.7, draw calls 29 vs 34 (pass), adapter nvidia|ampere|.
- Putrajaya filler world measured intervalP95Ms 33.4 (ratio 1.81) in the same session - FASTER than metro. Conclusion: the recorded baseline is not reproducible on this machine right now (load/thermal/driver state), so the Perf verdict is BLOCKED-ENV, not a filler regression, and the merged-prism spike is not armed. Ceiling untouched; no lock taken.
