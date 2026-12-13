# 23-04 Diagnosis: the bridge-drive span loss (0.7336) and the feasibility replay

**Date:** 2026-12-13
**Artifact:** `builds/18-drive-route/bridge.json` (the latest full-matrix bridge-drive probe, written by the `gate-after-fix.json` run)
**Record row:** `builds/verify-artifacts/phase23/gate-after-fix.json` (sha256 `BCED4C18…0B5F`)
**Deck:** `{ "start": [-379.87, 178.31], "end": [-326.63, 210.41], "lengthM": 62.17, "bearingDeg": 58.91 }`

This document is the artifact-quoted cause chain for the second Phase 23 record's only red gating row. Nothing here changes a threshold: the 0.8 span threshold, the 8 m dwell band, `DWELL_ALIGN` and every marker stay exactly as recorded.

## 1. The recorded evidence (verbatim)

From `builds/18-drive-route/bridge.json`:

```json
"bridgeSpanClose": {"minT":0.2663944152248302,"maxT":1,"span":0.7336055847751698,"bestRun":{"minT":0.2663944152248302,"maxT":1,"span":0.7336055847751698,"samples":13,"firstT":0.2663944152248302,"lastT":1},"runs":1,"onBridgeSamples":13,"direction":"increasing","windowSamples":34}
```

```json
"dwell": {"windowMs":18000,"startedAtMs":23882,"endedAtMs":42275,"samples":34,"span":0.73,"direction":"increasing","reachedT":1,"bestRun":{"minT":0.2663944152248302,"maxT":1,"span":0.7336055847751698,"samples":13,"firstT":0.2663944152248302,"lastT":1},"crossed":false}
```

```json
"dwellAlign": {"maxT":0.15,"maxLateralM":8,"maxHeadingDeg":40,"maxAttempts":12,"attempts":6,"last":{"tMs":23361,"t":0,"lateralM":0.32,"headingErrorDeg":48.44,"attempts":6},"exhausted":null}
```

```json
"honestGap": {"nearestM":1.78,"reason":"bridge dwell did not prove a crossing: dwell close-band span 0.73 (direction increasing, reached t 1) < 0.8, close-fast samples 25, phase dwell, timebox 180000 ms; dwell alignment rejected 6/12 times (last {\"tMs\":23361,\"t\":0,\"lateralM\":0.32,\"headingErrorDeg\":48.44,\"attempts\":6})"}
```

From `builds/verify-artifacts/phase23/gate-after-fix.json`:

```
putrajaya_test/bridge-drive | FAIL | 59163 ms | failedMarkers ["bridgeCrossed"] | errors ["marker failed: bridgeCrossed"]
```

`bridgeSpanClose` and `dwell` are the SAME run (`bestRun` identical): one contiguous monotone run, `runs: 1`, `direction: increasing`, `reachedT: 1`, 13 in-band samples, 34 dwell-window samples. The proof is not broken by a gap or a reversal; it starts too late.

## 2. Per-sample projection around the start

Computed with the deck frame above: `alongTrack = (pos - deck.start)·dir`, `lateral = |vx·dir[1] - vz·dir[0]|`, `dir = normalize(end - start)`, heading error = heading - 58.91 wrapped to (-180, 180].

| tMs | pos | along-track (m) | lateral (m) | heading (deg) | heading err (deg) | speed (km/h) |
|---|---|---|---|---|---|---|
| 23361 (last align rejection) | [-394.2, 170.04] | -16.54 | 0.32 | 107.35 | 48.44 | 48 |
| **23882 (dwell START)** | [-387.9, 168.2] | **-12.10** | **4.51** | 93.51 | **34.60** | 46 |
| 24409 | [-381.55, 167.86] | -6.83 | **8.08** | 79.91 | 21.00 | 41 |
| 24943 | [-375.88, 168.73] | -1.53 | **10.26** | 66.15 | 7.24 | 36 |
| 25462 | [-371.32, 170.44] | 3.26 | **11.15** | 50.11 | -8.80 | 32 |
| 26007 | [-367.74, 173.22] | 7.76 | 10.62 | 40.11 | -18.80 | 27 |
| **27561 (first in-band dwell sample, t 0.2664)** | [-361.9, 180.58] | 16.56 | 7.33 | 35.75 | -23.16 | 17 |

The recorded `dwellAlign.last` is the sample at 23361 (lateral 0.32 m, heading 48.44 deg - the heading term was the last binding rejection). The very next sample was accepted: lateral 4.51 m of 8 m and heading 34.6 deg of 40 deg - the EDGE of both tolerances - while the car was 12.10 m BEHIND the deck start.

## 3. Cause chain

1. **The align gate accepted at the edge of both tolerances.** `t` comes from `projectOnPolyline`, which clamps a point behind the polyline to t 0. So "t 0" did not mean "at the deck start": the car was 12.10 m short of it. The `maxT 0.15` window was satisfied by the clamp, not by the car's position. `lateralOffsetM` correctly measured 4.51 m (within the 8 m band), and the heading error 34.6 deg was within 40 deg.
2. **One correction per ~540 ms sample cannot remove a 35 deg crab at 46 km/h.** The dwell hold is at most 300 ms of steering per sample; the recorded speed at the start was 46 km/h (12.8 m/s, ~6.9 m per sample). The dwell controller therefore spent the first quarter of the deck swinging through the centreline: lateral 4.51 -> 8.08 -> 10.26 -> 11.15 m.
3. **The first in-band dwell sample was at t 0.2664.** The span proof is a contiguous in-band run, so `span <= 1 - 0.2664 = 0.7336` was fixed at that moment - no matter how clean the rest of the run was (and it was clean: runs 1, increasing, reached t 1). The recorded span is exactly that bound: 0.7336055847751698.

## 4. Feasibility replay (quantified, not asserted)

Every recorded sample with `waypoint >= deckStartIdx` (8) from the first one (tMs 20196) up to the dwell start, with `stepM` = distance to the previous sample and the implied lateral closure rate `sin(headingErr)` (signed):

| tMs | stepM (m) | along (m) | lateral (m, signed) | heading err (deg) | implied lateral rate sin(he) | lateral Δ (m) | metres to converge `|lat|/max(sin,0.1)` | t consumed (÷62.17) |
|---|---|---|---|---|---|---|---|---|
| 20196 | - | -10.37 | -12.01 | -174.1 | -0.103 | - | 117.02 | 1.882 |
| 20713 | 3.52 | -13.48 | -13.65 | 154.0 | 0.438 | -1.64 | 31.17 | 0.501 |
| 21248 | 3.34 | -16.82 | -13.81 | 121.4 | 0.853 | -0.16 | 16.18 | 0.260 |
| 21779 | 2.75 | -19.28 | -12.58 | 95.6 | 0.995 | 1.22 | 12.64 | 0.203 |
| 22300 | 2.83 | -20.48 | -10.02 | 74.8 | 0.965 | 2.56 | 10.38 | 0.167 |
| 22827 | 4.36 | -19.53 | -5.76 | 61.8 | 0.882 | 4.26 | 6.54 | 0.105 |
| 23361 | 6.21 | -16.54 | -0.32 | 48.4 | 0.748 | 5.44 | 0.42 | 0.007 |
| 23882 | 6.56 | -12.10 | 4.51 | 34.6 | 0.568 | 4.83 | 7.95 | 0.128 |

- **Samples per metre:** mean stepM 4.22 m -> 0.237 samples/m (about one decision every 4.2 m at this approach speed).
- **Metres needed to converge** from the current lateral at the current crab: 7.95 m at the dwell start (and 31.17 m at tMs 20713 while the crab was 154 deg).
- **t consumed** by that distance: 0.128 at the start, on top of the 12.10 m (t 0.195) needed just to REACH the deck start from behind it.

**Honest conclusion:** under the recorded trajectory the entry gate, as written, can never start inside its window - the first sample with `alongTrack >= 0 AND |lateral| <= 8` is at t 0.2664 (tMs 27561), past `maxT 0.15` (which ends at 9.33 m along the deck). The approach speed/heading - not the gate's tolerances - must change so a settled approach exists before the window closes. The replay is an estimate of the OLD trajectory (open-loop from recorded headings), not a proof about the governed one.

## 5. Window vs controller: what is NOT the limiter

- **The 18 s window is not the limiter.** The dwell ran 23882 -> 42275 ms (34 samples) and reached t 1; the proof-run was monotone the whole way.
- **The monotone-run contract is not the limiter.** `runs: 1`, no `BRIDGE_MAX_T_GAP` break (0.2), no reversal beyond the 0.02 epsilon, direction increasing throughout.
- **Frame-rate pressure and the correction budget are.** Samples arrived every ~527-540 ms against the 500 ms nominal, and at 46 km/h one sample covers ~6.9 m -> a t step of ~0.11, already half of `BRIDGE_MAX_T_GAP`. Each sample yields ONE steering decision with a <=300 ms hold in the dwell, so a 35 deg crab needs many samples to unwind - more deck than the first window has.

The guarantee must come from the ENTRY condition (start settled, at the start) and a slower approach - never from a longer window or a looser band.

## 6. Why a dwell -> route abort/retry was rejected

An abort would return the car to the route follower, which keeps advancing the ORDERED deck waypoints - forward along the deck, so t only grows. Once past `maxT 0.15`, no second dwell can ever start; an abort would only change the failure mode (span with a later first sample, or an honest gap) without restoring the window. The retry that can help happens BEFORE the dwell: reject the unsettled entry (no attempt burned) and slow the approach until the heading converges.

## 7. What NOT to redo

From 23-03 (`23-GATE-EVIDENCE-AFTER-FIX.md`, `23-03-DIAGNOSIS.md`):

- The select/direct-url evidence hardening is done and green under full-matrix load - do not touch it.
- Never retry or restart based on the resulting span (retry-until-green is forbidden).
- Never weaken a threshold, dwell band, marker or perf ceiling to make this row pass.
- Never re-run the record until green: `gate.json` (`3C6B514E…7669`) and `gate-after-fix.json` (`BCED4C18…0B5F`) are immutable.

## 8. What this plan does with the diagnosis

- **`DWELL_ENTRY = { minInBandStreak: 3, maxLateralTrendPerM: 0.35 }` + `dwellEntryHold`:** the entry now requires a trailing in-band streak, a non-zero path, a distance-normalized |lateral| trend at most 0.35 m/m and `alongTrackM >= 0` (at/after the deck start - the clamped projection can no longer stand in for it). All strengthening; `DWELL_ALIGN` and `BRIDGE_MIN_SPAN` unchanged.
- **`dwellApproachGovernor`:** 20/10 km/h while unsettled (4 m lateral / 20 deg heading), the existing 35/15 only when settled - so the heading converges before the car covers the first deck window. 10 km/h stays the floor for the stuck-recovery path.
- **No span anywhere:** the entry and align decisions ignore a `span` field (proven behaviourally) and `verify.js` has exactly one `bridgePhase` route assignment and one `dwellStartedAt` null assignment - both the inits - with the marker-delimited transition block carrying no span token (proven structurally).
