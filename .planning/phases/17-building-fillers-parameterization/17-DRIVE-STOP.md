# Phase 17 Drive-Stop Proof: Filler Colliders in the Running Build

**Recorded:** 2026-12-07
**Build:** `builds/putrajaya_test` (three-world: ampang, metro, putrajaya_test; filler emit `85b6924c…`)
**Command:** `node toolkit/index.js verify builds/putrajaya_test --scenario drive-stop --map-name putrajaya_test`
**Artifacts (gitignored evidence):** `builds/17-drive-stop/probe-run1.json`, `builds/17-drive-stop/probe.json`, `builds/17-drive-stop/boulevard.png`, `builds/17-drive-stop/stop.png`

## Target identity

The target is computed on the Node side from the served map (`builds/putrajaya_test/maps/putrajaya_test/map.json`, fillers chunked by 7) and the generation-record spawn (`mods/putrajaya_test/overlay/generation-record.json`):

| Field | Value |
|---|---|
| Target row index | 936 |
| Centre (x, z) | −484.42, 214.35 |
| Row size (w × d × h) | 3.8 × 4.72 × 5 m |
| Row hash | 2832271427 |
| Spawn position | −337.84, 169.23 |
| Spawn → centre distance | 153.37 m |
| Recorded envelope | 157 ± 15 m (research estimate; the measured 153.37 m is inside) |
| Overlay + generation-record cross-check | agrees (same row, same centre, same distance) |

No osm_id or coordinate is hard-asserted: the row identity is recorded evidence, and the only asserted distance is the recorded envelope.

## Probe honesty

- Speed is read numerically from `.drive-hud__speed` textContent, never by text delta.
- The drive HUD element is appended to the DOM at world setup, so mere presence is not an in-car signal on this build; the probe uses HUD visibility (`.drive-hud.is-visible` / `body.is-driving`) and never presses F while it is visible. Both runs entered with the HUD already visible: 0 F presses.
- `__lmHook.camera` is required; a missing hook fails the scenario (no pixel guessing).
- Steering is bearing bang-bang toward the target centre with a 10° deadband. The steer sign is calibrated at run start (hold `a` for 1.2 s, read the heading delta) and recorded: `a` = positive heading in both runs (+35.66°, +28.48°).
- Stuck recovery is the perf pattern: when 2 s of displacement is under 3 m, reverse 1.5 s with the opposite steer, then resume.

## Locked thresholds

- Approach floor: `APPROACH_KMH = 15` (the peak must clear 15 km/h).
- Stop threshold: `STOP_KMH = max(2 km/h, 10% of peak)` (`STOP_KMH_FLOOR = 2`, `STOP_FRACTION = 0.10`).
- A stop requires two consecutive samples at/below the threshold AFTER the peak.
- Stop reading `stopKmh` = median of the post-collapse window (the 2 triggering samples + the 2.5 s settle trace, throttle held). The triggering pair alone is a rebound transient (measured 0-10 km/h across calibration runs); the median is the settled speed.
- Two-run stability gate: `|stop1 − stop2| / max(stop1, stop2, 0.1) ≤ 0.20`.
- Proximity gate: the collapse must occur within 40 m of the target centre (`STOP_NEAR_TARGET_M`). A collapse farther away is recorded (`earlyCollapse`) and does not end the run.

## Two qualifying runs

| Metric | Run 1 (`probe-run1.json`) | Run 2 (`probe.json`) |
|---|---|---|
| Verdict | PASS | PASS |
| Approach peak | 53 km/h | 110 km/h |
| Peak at | 3.66 s | 12.46 s |
| Stop window (km/h) | 0,0,0,1,0,0,0,0 | 0,0,0,0,0,0,0 |
| Locked stop reading (median) | 0 km/h | 0 km/h |
| Stop threshold | 5.3 km/h | 11 km/h |
| Min distance to centre | 7.10 m | 10.20 m |
| Distance at stop | 11.64 m | 10.23 m |
| Drive duration | 32.1 s | 49.7 s |
| Steer sign | `a` = positive | `a` = positive |
| F presses after HUD visible | 0 | 0 |

Stability: `|0 − 0| / max(0, 0, 0.1) = 0` ≤ 0.20.

## Verdict

Both runs PASS: the car reached the filler (7-12 m from its centre), the speed collapsed from a 53/110 km/h peak to a settled 0 km/h for consecutive samples, and the probe stayed in the car with a numeric HUD throughout. The filler colliders are real in the running build.

## Collider fallback rule

If this probe fails, the recorded fallback is explicit hull boxes in the collider data (spiked), NOT a merged prism.

## Boulevard visual

_Pending: recorded by 17-04 task 3._

## In-phase perf

_Pending: recorded by 17-04 task 3._
