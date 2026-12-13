# 23-06 Diagnosis: the run-2 approach enters wide - 0.55 m of earlier lateral convergence makes the start feasible

**Date:** 2026-12-13
**Artifact:** `builds/18-drive-route/bridge.json` (the bridge-drive probe of the standalone run `bridge-fix3-run2.json`: 336 samples)
**Record rows:** `builds/verify-artifacts/phase23/bridge-fix3-run1.json` (PASS) and `bridge-fix3-run2.json` (FAIL) - standalone diagnostics, NOT official records
**Deck:** `{ "start": [-379.87, 178.31], "end": [-326.63, 210.41], "lengthM": 62.17, "bearingDeg": 58.91 }`
**Replay:** `node tools/replay-bridge-approach.js builds/18-drive-route/bridge.json`

This document is the artifact-quoted cause chain for the fourth Phase 23 fix cycle's starting point. Nothing here changes a threshold: `BRIDGE_MIN_SPAN` 0.8, the 8 m dwell band, `DWELL_ALIGN` and `DWELL_ENTRY` stay exactly as recorded. The conclusion is that the AIM on the approach must change - not the entry rule.

## 1. The two standalone runs (verbatim)

From `builds/verify-artifacts/phase23/bridge-fix3-run1.json`:

```
putrajaya_test/bridge-drive | PASS | 62122 ms | failedMarkers [] |
screenshot builds\18-drive-route\bridge.png 1,547,568 B (pngMagic true)
```

From `builds/verify-artifacts/phase23/bridge-fix3-run2.json`:

```
putrajaya_test/bridge-drive | FAIL | 195113 ms | failedMarkers ["bridgeCrossed"] |
errors [
  "bridge diagnostics: span 0 direction null bestRun null windowSamples 0 closeFastSamples 98 bridgePhase route align 7/12 last t 0.09 lateral 8.1 heading 16.5 entry streak null first null->last null m trend null m/m along 71.07 m",
  "marker failed: bridgeCrossed"
]
screenshot builds\18-drive-route\bridge.png 1,509,275 B (pngMagic true)
```

Stated plainly: **the hardened approach CAN work (run 1 PASSed) and did not on run 2.** No run 3 and no full-matrix run followed - the plan stopped at the second failure.

## 2. The run-2 probe (verbatim fields)

From `builds/18-drive-route/bridge.json`:

```json
"dwell": {"windowMs":18000,"startedAtMs":null,"endedAtMs":null,"samples":0,"span":0,"direction":null,"reachedT":null,"bestRun":null,"crossed":false}
```

```json
"dwellAlign": {"maxT":0.15,"maxLateralM":8,"maxHeadingDeg":40,"maxAttempts":12,"attempts":7,"last":{"tMs":40386,"t":0.09,"lateralM":8.1,"headingErrorDeg":16.5,"attempts":7},"exhausted":null,"entry":{"minInBandStreak":3,"maxLateralTrendPerM":0.35,"alongTrackM":71.07,"streak":null,"firstM":null,"lastM":null,"trendM":null,"trendPerM":null,"pathM":null,"lastReason":null}}
```

```json
"bridgeSpanClose": {"minT":null,"maxT":null,"span":0,"bestRun":null,"runs":0,"onBridgeSamples":0,"direction":null,"windowSamples":0}
```

```json
"bridgeSpanCloseAll": {"minT":0.12953008242680883,"maxT":1,"span":0.8704699175731911,"bestRun":{"minT":0.12953008242680883,"maxT":1,"span":0.8704699175731911,"samples":29,"firstT":0.12953008242680883,"lastT":1},"runs":16,"onBridgeSamples":98}
```

```json
"governors.approach": {"releaseKmh":15,"resumeKmh":10}
```

```json
"honestGap": {"nearestM":1.94,"reason":"bridge dwell did not prove a crossing: dwell close-band span 0 (direction null, reached t null) < 0.8, close-fast samples 98, phase route, timebox 180000 ms; dwell alignment rejected 7/12 times (last {\"tMs\":40386,\"t\":0.09,\"lateralM\":8.1,\"headingErrorDeg\":16.5,\"attempts\":7})"}
```

Other recorded fields quoted in this document: `bridgePhase` `"route"`, `closeFastSamples` 98, `nearestTargetM` 1.94, `recoveries` 0, `routeCompleted` false.

The dwell never started (`startedAtMs` null, `samples` 0), so the marker's span was 0 over an empty window. The car did cross the bridge geometry afterwards (`bridgeSpanCloseAll` span 0.8704, best run t 0.1295 -> 1, 29 samples, 98 close samples) - but never inside a controlled dwell run.

## 3. Per-sample timeline (replay rows)

Deck frame: `dir = normalize(end - start)`, `alongTrack = (pos - start)·dir` (unclamped), signed `lateral = (pos - start) x dir`, `heading err = wrap(headingDeg - 58.91)`. Rows from the first deck sample (waypoint 8) to the first entry-hold sample:

| tMs | along (m) | lateral (m) | heading (deg) | speed (km/h) |
|---|---|---|---|---|
| 36168 (first deck sample) | -12.45 | 6.41 | 77.33 | 23 |
| 36698 | -9.65 | 7.81 | 67.25 | 19 |
| 37220 | -7.30 | 8.39 | 62.42 | 15 |
| 37736 | -5.33 | 8.70 | 58.85 | 12 |
| 38269 | -3.65 | 8.89 | 55.66 | 10 |
| 38795 (swing-out peak) | -2.27 | 8.90 | 53.89 | 9 |
| 39320 | -0.02 | 8.78 | 51.55 | 21 |
| 39845 | 3.03 | 8.54 | 46.69 | 22 |
| 40386 (last align rejection) | 5.85 | 8.10 | 42.41 | 18 |
| 40905 (first in band, t 0.1295) | 8.05 | 7.60 | 39.22 | 14 |
| 41415 | 9.80 | 7.11 | 36.71 | 12 |
| 41934 (first entry-hold, t 0.1817) | 11.30 | 6.52 | 36.59 | 10 |

What the timeline shows:

- **The car enters wide and stays wide through the whole window.** The swing-out peaks at 8.90 m lateral at along -2.3 m and the car is still at 8.54 / 8.10 m at 39845 / 40386 - 0.54 / 0.10 m OUTSIDE the 8 m band. Those two samples are what break the 3-streak: the trailing window never has three in-band samples until 40905.
- **In band comes too late.** The first in-band sample is 40905 at `firstInBandT` 0.1295; the first `dwellEntryHold` sample is 41934 at `firstEntryHoldT` 0.1817 - **0.0317 past `DWELL_ALIGN.maxT` 0.15**. After that the window is closed: no start is possible.
- **No start at all on the recorded trajectory:** the replay's `firstStartMs` is null (the alignment gate never returned start).

## 4. Cause chain

1. **The 0.2 lookahead is almost axis-parallel while the car is wide.** At the swing-out (8.90 m lateral at along -2.3 m) the aim point t + 0.2 commands a bearing only **-26.2 deg** off the heading: the target sits far ahead on the axis, so the lateral error is spread over 12.4 m of along-track and the commanded inward correction is small. It neither cuts the swing-out nor builds the streak before t 0.15.
2. **The attempt counter is spent before the window closes.** Seven ALIGNMENT rejections (7/12) happened before along 9.33 m (t 0.15) - the last at 40386 (t 0.09).
3. **The band - not the heading - is binding.** The last rejection's heading error was 16.5 deg (well inside 40 deg) while its lateral was 8.1 m (outside 8 m). Every rejection in this run was a band rejection.
4. **The entry gate did its job** (the 23-05 hardening): it refused a start until the approach was settled and past the deck start - the approach simply never became settled in time.
5. **The aim-at-start lesson already exists in the dwell branch** (`toolkit/lib/verify.js` L2186-2191: "While the car is still behind the start, aim at the entry itself: the along-track component otherwise dominates the bearing and the lateral offset converges too slowly"). The route phase does not apply it: it aims t + 0.2 no matter how wide the car is.

## 5. Required convergence

The feasible-start sweep (tighten every row's |lateral| toward zero on a 0.01 m grid, re-run the REAL `dwellEntryHold`) finds:

- **`minLateralTighteningM` = 0.55 m** - the smallest earlier lateral convergence that makes ANY row inside the window feasible.
- **`firstFeasibleStartMs` = 40905 (`firstFeasibleStartT` 0.1295)** - the first such row; its trailing laterals 8.54 / 8.10 / 7.60 become 7.99 / 7.55 / 7.05, i.e. a 3-streak in band with a converging trend.
- **`projectedSpanFromFirstFeasibleStart` = 0.8705** - the recorded-span projection from that start, capped at the real 18 s dwell window (`DRIVE_ROUTE_DWELL_MS` in verify.js): direction **increasing**, a **29-sample** run t 0.1295 -> 1, **>= BRIDGE_MIN_SPAN 0.8**.

This is a **sensitivity bound over the OLD trajectory, not a simulation**: it says how much tighter the approach would have had to be at that moment for the recorded path to project a passing dwell; it does not prove a different aim produces that.

## 6. The proposed aim's commanded correction

The wide aim (`t + 0.08` while more than half the proof band off axis, else `t + 0.2`, clamped):

- at 38795: **-45.8 deg** vs the current -26.2 deg;
- at 39320: **-53.0 deg** vs the current -27.8 deg;
- mean |bearing error| over the approach (along -18..14): **39.42** (wide aim) vs **20.61** (recorded pursuit).

The mean is **larger BY CONSTRUCTION** - the aim no longer points nearly parallel to the axis while the car is off it - so the mean is **not a quality score**. The measured improvement is the inward command at the swing-out: nearly twice the lateral correction exactly where the car is widest.

## 7. Honest limits

- The replay is **open-loop over the OLD trajectory**: it re-applies rules to recorded positions; it does not simulate how the car responds to different steering.
- **No dwell ever ran**, so the post-start controller is not replayed. The standalone spans 0.90 / 0.94 / 0.95 recorded in `22-04B-NOTE.md` are the evidence that a started dwell holds.
- **PASS rows do not serialize the dwell span**, so run 1's PASS is the verdict itself, not a quoted span.
- Run 1's probe was overwritten by run 2, so the 23-05 replay pins (firstInBandT 0.173, firstEntryHoldT 0.245, projected span 0.4578) describe a superseded trajectory. They are **superseded, not contradicted** - this document re-pins on the current artifact.

## 8. Conclusion: the aim, not the entry rule

**The run-2 approach enters wide and the entry rule cannot start before the window closes.** `DWELL_ALIGN` and `DWELL_ENTRY` stay unchanged - they are doing their job. What changes is the AIM during the route phase: while the car is more than half the proof band (4 m) off axis, aim 0.08 of the deck ahead instead of 0.2, clamped so it is never further than the 0.2 pursuit and never behind the car. The threshold is HALF the band so the aim does not relax while the car is within the governor's settled 4 m.

## 9. What NOT to redo

- The select/direct-url evidence hardening is done and green under full-matrix load - do not touch it.
- Never retry or restart based on the resulting span (retry-until-green is forbidden).
- Never weaken a threshold, dwell band, marker or perf ceiling: `BRIDGE_MIN_SPAN` 0.8, the 8 m band, `DWELL_ALIGN` and every marker stay as recorded.
- Never re-run the record until green: `gate.json` (`3C6B514E...7669`) and `gate-after-fix.json` (`BCED4C18...0B5F`) are immutable.

## 10. What this plan does with the diagnosis

- **`bridgeRouteAimFraction({ t, lateralM })`** in `toolkit/lib/drive-route.js`: `min(1, clamp(t) + (|lateral| > 4 ? 0.08 : 0.2))` - the aim tightens only while wide, never beyond the 0.2 pursuit and never behind the car, and is a pure function of (t, lateral) with no span, speed or state.
- **Wired once** in `toolkit/lib/verify.js` for the route-phase deck target, after the transition end marker.
- **Mutants prove it**: pinned outputs, the grid invariant `aim >= t && aim <= min(1, t + 0.2)`, span-invariance, and the unchanged whole-file no-restart proof (exactly one bridgePhase route assignment and one dwellStartedAt null - the inits).
