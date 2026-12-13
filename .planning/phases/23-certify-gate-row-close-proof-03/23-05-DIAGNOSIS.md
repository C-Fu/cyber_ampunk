# 23-05 Diagnosis: the recorded approach cannot start ANY honest entry rule

**Date:** 2026-12-13
**Artifact:** `builds/18-drive-route/bridge.json` (the bridge-drive probe of the failed standalone run `bridge-fix2-run1.json`, 194,577 ms, idle machine confirmed)
**Record row:** `builds/verify-artifacts/phase23/bridge-fix2-run1.json` (a standalone diagnostic, NOT an official record)
**Deck:** `{ "start": [-379.87, 178.31], "end": [-326.63, 210.41], "lengthM": 62.17, "bearingDeg": 58.91 }`
**Replay:** `node tools/replay-bridge-approach.js builds/18-drive-route/bridge.json`

This document is the artifact-quoted cause chain for the third Phase 23 fix cycle's standalone failure. Nothing here changes a threshold: `BRIDGE_MIN_SPAN` 0.8, the 8 m dwell band, `DWELL_ALIGN` and `DWELL_ENTRY` stay exactly as recorded. The conclusion is that the APPROACH must change - not the entry rule.

## 1. The recorded evidence (verbatim)

From `builds/18-drive-route/bridge.json`:

```json
"dwell": {"windowMs":18000,"startedAtMs":null,"endedAtMs":null,"samples":0,"span":0,"direction":null,"reachedT":null,"bestRun":null,"crossed":false}
```

```json
"dwellAlign": {"maxT":0.15,"maxLateralM":8,"maxHeadingDeg":40,"maxAttempts":12,"attempts":5,"last":{"tMs":34087,"t":0.13,"lateralM":8.6,"headingErrorDeg":31.48,"attempts":5},"exhausted":null,"entry":{"minInBandStreak":3,"maxLateralTrendPerM":0.35,"alongTrackM":74.31,"streak":null,"firstM":null,"lastM":null,"trendM":null,"trendPerM":null,"pathM":null,"lastReason":null}}
```

```json
"bridgeSpanClose": {"minT":null,"maxT":null,"span":0,"bestRun":null,"runs":0,"onBridgeSamples":0,"direction":null,"windowSamples":0}
```

```json
"bridgeSpanCloseAll": {"minT":0.1732864713246958,"maxT":1,"span":0.4578490311126715,"bestRun":{"minT":0.5421509688873285,"maxT":1,"span":0.4578490311126715,"samples":16,"firstT":0.5421509688873285,"lastT":1},"runs":21,"onBridgeSamples":108}
```

```json
"governors.approach": {"releaseKmh":20,"resumeKmh":10}
```

```json
"honestGap": {"nearestM":4.04,"reason":"bridge dwell did not prove a crossing: dwell close-band span 0 (direction null, reached t null) < 0.8, close-fast samples 101, phase route, timebox 180000 ms; dwell alignment rejected 5/12 times (last {\"tMs\":34087,\"t\":0.13,\"lateralM\":8.6,\"headingErrorDeg\":31.48,\"attempts\":5})"}
```

Other recorded fields quoted in this document: `bridgePhase` `"route"`, `closeFastSamples` 101, `nearestTargetM` 4.04, `recoveries` 2, `routeCompleted` false.

From `builds/verify-artifacts/phase23/bridge-fix2-run1.json`:

```
putrajaya_test/bridge-drive | FAIL | 194577 ms | failedMarkers ["bridgeCrossed"] |
errors [
  "bridge diagnostics: span 0 direction null bestRun null windowSamples 0 closeFastSamples 101 bridgePhase route align 5/12 last t 0.13 lateral 8.6 heading 31.48 entry streak null first null->last null m trend null m/m along 74.31 m",
  "marker failed: bridgeCrossed"
]
```

The dwell never started (`startedAtMs` null, `samples` 0), so the marker's span was 0 over an empty window. The car did cross the bridge geometry many times afterwards (`bridgeSpanCloseAll` span 0.4578, 108 close-band samples) - but never inside a controlled dwell run.

## 2. The replay output (the tool's JSON line)

`node tools/replay-bridge-approach.js builds/18-drive-route/bridge.json`:

```json
{"deck":{"lengthM":62.17,"bearingDeg":58.91},"firstDeckSampleMs":31446,"alongAtFirstDeck":-9.59,"lateralAtFirstDeck":6.69,"firstInBandMs":35129,"firstInBandT":0.1733,"firstEntryHoldMs":36189,"firstEntryHoldT":0.2451,"firstStartMs":null,"projectedSpanFromFirstInBand":0.4578,"projectedBestRun":{"minT":0.5421509688873285,"maxT":1,"span":0.4578490311126715,"samples":16,"firstT":0.5421509688873285,"lastT":1},"windowEndAlongM":9.33,"approachSamples":9,"approachMeanAbsErrRecordedDeg":41.76,"approachMeanAbsErrPursuitDeg":20.41,"rules":{"DWELL_ALIGN":{"maxT":0.15,"maxLateralM":8,"maxHeadingDeg":40,"maxAttempts":12},"DWELL_ENTRY":{"minInBandStreak":3,"maxLateralTrendPerM":0.35}}}
```

The replay applies the REAL `dwellEntryHold` / `dwellAlignDecision` and the REAL `dwellSpan` contract (imported from `toolkit/lib/drive-route.js`) to the recorded samples, projected on the recorded deck frame (clamped segment projection, the same contract as `dwellSpan`).

## 3. Per-sample timeline

Deck frame: `dir = normalize(end - start)`, `alongTrack = (pos - start)·dir` (unclamped), signed `lateral = (pos - start) x dir`, `heading err = wrap(headingDeg - 58.91)`, `step = distance to the previous sample`. Rows from the first sample with `waypoint >= deckStartIdx` (8) to the first entry-hold sample:

| tMs | waypoint | along (m) | lateral (m) | heading err (deg) | speed (km/h) | step (m) |
|---|---|---|---|---|---|---|
| 31446 (first deck sample) | 8 | -9.59 | 6.69 | 16.05 | 35 | 5.32 |
| 31971 | 8 | -5.01 | 8.20 | 6.01 | 31 | 4.82 |
| 32502 | 8 | -0.88 | 8.87 | -3.05 | 26 | 4.19 |
| 33027 | 8 | 2.66 | 9.02 | -12.10 | 22 | 3.54 |
| 33552 | 8 | 5.55 | 8.83 | -21.18 | 17 | 2.89 |
| 34087 (last align rejection) | 8 | 7.83 | 8.60 | -31.48 | 13 | 2.29 |
| 34611 | 8 | 9.66 | 8.22 | -41.37 | 10 | 1.88 |
| 35129 (first in-band sample, t 0.173) | 9 | 10.77 | 7.46 | -45.54 | 9 | 1.34 |
| 35657 | 9 | 12.52 | 6.06 | -51.17 | 20 | 2.25 |
| 36189 (first entry-hold sample, t 0.245) | 10 | 15.24 | 2.91 | -58.83 | 35 | 4.16 |

What the timeline shows:

- **The entry gate refuses the first deck sample.** At `firstDeckSampleMs` 31446 the car is 9.59 m BEHIND the start with lateral 6.69 m and heading err 16.05 deg: inside the alignment tolerances (t is clamped to 0, lateral <= 8, heading <= 40) but `alongTrack < 0`, so `dwellEntryHold` refuses it - an entry rejection that burns NO attempt.
- **Then the band - not the heading - is binding.** Five ALIGNMENT rejections at 31971 / 32502 / 33027 / 33552 / 34087 with laterals 8.20 / 8.87 / 9.02 / 8.83 / 8.60 m (all just OUTSIDE the 8 m band; the heading errors 6.01 / -3.05 / -12.10 / -21.18 / -31.48 deg were all within 40 deg). Attempts 5 of 12 are burned between t 0 and t 0.13.
- **The window closes and never reopens.** `windowEndAlongM` 9.33 (t 0.15) is crossed between 34087 and 34611; after that `t > DWELL_ALIGN.maxT` on every sample, so neither a start nor a rejection is possible any more.
- **The car becomes in band too late.** The first in-band sample (along >= 0 AND |lateral| <= 8) is 35129 at `firstInBandT` 0.173; the first `dwellEntryHold` sample is 36189 at `firstEntryHoldT` 0.245 (3 in-band trailing samples, trend -0.71 m/m) - both far past maxT 0.15.
- **The pursuit converges much later.** The car is next solidly on the line at 53517 (lateral 1.68 m at along 45.8 m, t 0.737) - and then over-shoots to t 1 and orbits back (the 25 runs of `bridgeSpan`), never starting a dwell.

## 4. Cause chain

1. **The approach crosses the start line at ~9.0 m lateral - 1 m OUTSIDE the 8 m proof band - at 22-26 km/h**, with the heading already 12 deg past the deck direction and still turning: heading err -12.10 at along 2.66 m, -21.18 at 5.55 m, -31.48 at 7.83 m, -41.37 at 9.66 m. The car is steering INTO the deck line but the crab grows as it goes.
2. **The lateral convergence is ~0.1 m/m at best, ~0 in the window.** From along -0.88 to 2.66 m the lateral went 8.87 -> 9.02 (rate +0.04 m/m - diverging). At that rate the car needs ~10 m more deck than the 9.33 m window has to reach the band and build a 3-streak.
3. **The attempt counter is spent before the window ends.** Five rejections at 31971-34087 (5/12 attempts) and then no sample inside the window can act at all: outside the window neither reject nor start is possible. The cap is not the limiter - the window is.
4. **The entry gate did its job.** It refused the behind-start entry that the second record's run accepted (23-04: start at t 0 clamped, 12.09 m behind, 35 deg crab) - but no approach change accompanied it, so the car still arrives late, wide and crabbing.

## 5. The projected-span statement

Even a hypothetical dwell start at the first in-band sample cannot pass: `projectedSpanFromFirstInBand` is 0.4578 (best run t 0.542 -> 1, 16 samples) because the recorded route-phase path leaves the band at t 0.346 (sample 37770, lateral -9.49 m) and only re-enters around t 0.542. The recorded approach is not a crossing inside any window that starts where the entry rule can start.

And it is worse than that: **a start above t ~0.2 is mathematically unable to pass at all** - span <= 1 - t < 0.8. Neither an entry-rule change nor a later maxT can fix that. The approach itself must deliver the car settled and in band before along 9.33 m.

## 6. Required convergence

To complete the 3-streak before along 9.33 m (`windowEndAlongM`):

- **Lateral:** the car must be in band by along ~2.7-4 m at the recorded 2-4 m sample spacing (recorded 9.02 m at 2.66 m and 8.83 m at 5.55 m - at least 1.0 m tighter), or by along ~5-6 m at ~10-15 km/h (1.4-2 m spacing, so the streak costs ~3-6 m of deck instead of ~8-11 m).
- **Heading:** the lateral trend must be non-diverging (<= 0.35 m/m, `DWELL_ENTRY.maxLateralTrendPerM`), which needs |heading err| at the start line <= ~20 deg (sin 20 = 0.34); recorded -12.1 at 2.66 m growing to -41.4 at 9.66 m.
- **Rate:** sustained convergence >= 0.1 m/m; recorded +0.04 m/m from along 0 to 2.7 m.

Slower approach + an axis-pursuit target provides exactly these three: at 15 km/h samples are ~2 m apart, so a 3-streak spans ~4 m instead of ~8-11 m, and the pursuit target keeps the heading error small instead of growing.

## 7. Conclusion: the approach, not the entry rule

**The recorded approach cannot pass any honest entry rule.** On the recorded trajectory NO start is possible (`firstStartMs` null): the first entry-hold sample is at t 0.245, past maxT 0.15, and even a hypothetical dwell start at the first in-band sample projects span 0.4578. `DWELL_ALIGN` and `DWELL_ENTRY` stay unchanged - they are doing their job. What changes is the APPROACH:

- **Earlier/harder speed governance:** the near-bridge pair drops from 35/15 to 20/10 and the approach governor becomes staged (15/10 unsettled, 20/10 settled) - the slow-down starts ~60 m out instead of ~15 m, so the crab unwinds before the deck.
- **Axis-pursuit target in the route phase:** the waypoint chase fell abeam/behind the car (recorded bearings down to -33 deg at t 0.155) while the car was still short of a settled entry; steering at the per-sample deck axis point at t + 0.2 cuts the mean |heading error| over the recorded approach from 41.76 deg to 20.41 deg (9 samples, `approachMeanAbsErrRecordedDeg` / `approachMeanAbsErrPursuitDeg`).

## 8. Honest limits

- The replay is **open-loop over the OLD trajectory**: it re-applies the rules to recorded positions; it does not simulate how the car would respond to different steering or speed. It proves the recorded approach could not start; it cannot prove the new one will.
- The dwell controller's post-start behaviour cannot be replayed (no dwell happened here). The three standalone spans 0.90/0.94/0.95 recorded in `22-04B-NOTE.md` are the evidence that a started dwell holds.
- `bridge-fix2-run1-harnesserror.json` is a stale crash artifact (`approachState is not defined`, 22,897 ms, no screenshot) superseded by commit `6f79943` - it is NOT evidence and must not be quoted as a result. The harnesserror run predates the fix that declared the approach state; only `bridge-fix2-run1.json` (194,577 ms, idle) is the recorded result.
- PASS rows do not serialize the dwell span, so the standalone verdict is the only post-run evidence of a pass.

## 9. What NOT to redo

- The select/direct-url evidence hardening is done and green under full-matrix load - do not touch it.
- Never retry or restart based on the resulting span (retry-until-green is forbidden).
- Never weaken a threshold, dwell band, marker or perf ceiling to make this row pass: `BRIDGE_MIN_SPAN` 0.8, the 8 m band, `DWELL_ALIGN` and every marker stay as recorded.
- Never re-run the record until green: `gate.json` (`3C6B514E...7669`) and `gate-after-fix.json` (`BCED4C18...0B5F`) are immutable.

## 10. What this plan does with the diagnosis

- **`BRIDGE_NEAR_GOVERNOR = { releaseKmh: 20, resumeKmh: 10 }`** (was 35/15): the car arrived at the first deck point at 35 km/h and burned five lateral rejections; it now matches the unsettled approach so the slow-down starts ~60 m out.
- **Staged `dwellApproachGovernor`:** 15/10 unsettled (was 20/10), 20/10 settled (was 35/15). 10 km/h stays the floor for the stuck-recovery path.
- **Route-phase axis pursuit:** when `bridgePhase === 'route'` on the deck, the target is `pointAtFraction(points, clamp(t) + 0.2)` instead of the waypoint chase.
- **No span anywhere:** every decision stays span-free (proven behaviourally) and `verify.js` keeps exactly one `bridgePhase` route assignment and one `dwellStartedAt` null assignment - both the inits - with the marker-delimited transition block carrying no span token (proven structurally).
- **Proof predicate untouched:** `BRIDGE_MIN_SPAN` 0.8, the 8 m band, `DWELL_ALIGN`, `DWELL_ENTRY`, the marker expression and the in-loop proof moment are asserted verbatim in `tools/check-drive-route.js` and the plan's verifier.
