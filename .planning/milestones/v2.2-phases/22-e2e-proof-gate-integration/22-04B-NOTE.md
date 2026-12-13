---
phase: 22-e2e-proof-gate-integration
plan: 04B
subsystem: testing
tags: [drive-route, bridge-drive, dwell, alignment-gate, load-resilience, self-check, gate-change]
authorised: 2026-12-10 (user decision relayed by the orchestrator session)
fix_commits: [39cd75d, f711cfc]
standalone_proof: 3/3 PASS (spans 0.94 / 0.88 / 0.82)
alignment_gate: lateral <= 8 m, heading <= 40 deg, retries capped at 12
standalone_proof_aligned: 3/3 PASS (spans 0.90 / 0.94 / 0.95)
full_matrix_postfix: FAIL (bridge dwell span 0.47)
full_matrix_aligned: not run - certification remains blocked on an idle machine
official_record: unchanged (run 1, builds/verify-artifacts/phase22/gate.json)
nyquist_compliant: false
---

# Phase 22 Plan 04B: Bridge Drive-Route Robustness - Post-Fix Note

**The bridge drive proof now passes 3/3 standalone under load with the 0.8 threshold, the 8 m band and every marker unchanged - but the one post-fix full-matrix run still fails the row (dwell span 0.47) under full-matrix load, so the official record stands and the row remains red.**

## Authorization

User decision 2026-12-10: FIX the drive-route sampling robustness (gate change approved). Constraints honoured: the 0.8 span threshold was NOT lowered and no marker was removed.

## Diagnosis (from the recorded failing artifacts)

The bridge row's close-band span collapsed (0.35 / 0.56 / 0.40 in runs 1-3) while the 30 m band covered 0.95. Quoted from the run-3 artifact:

- per-sample deck projections ran `0.05 -> 0.45` in band, then `0.56 / 0.68 / 0.78` at `8.6 / 10.2 / 11.2 m` - out of the 8 m band - while the car kept driving and the heading kept swinging;
- `bridgeSpanClose` = `bestRun { minT: 0.053, maxT: 0.451, span: 0.398 }` with `runs: 4`;
- the bridge is one-way `1364 -> 1456` (stored `a -> b` IS the travel direction via `buildGraph`), yet the route targeted the end nearest the spawn (`1456`), whose junction has **no legal entry** (only the bridge in and edge 1787 out). The car looped there and ended up circling the parallel bridge `1790` 16 m away.

## What changed

`toolkit/lib/drive-route.js` (`39cd75d`):

- `bridgeSpan.bestRun` records `firstT`/`lastT` - a forward traversal is distinguishable from a backward one;
- `deckFrame` / `pointAtFraction` - pure deck geometry;
- `dwellSpan` - the SAME contiguous monotone in-band contract, restricted to samples flagged as the controlled dwell;
- `dwellCrossed` - the SAME 0.8 threshold and the SAME `>= 2` close-fast samples, and the run must travel entry -> exit;
- `routeTo(..., { destNode })` - a pinned destination, so a one-way bridge is entered at its upstream end.

`toolkit/lib/verify.js` + `tools/check-drive-route.js` (`f711cfc`):

- route to the legal upstream entry; follow the deck polyline as ORDERED waypoints (one advance per sample - a route that loops near its own destination no longer skips the final ramp segment);
- dwell begins on the deck at its start moving forward, then a fixed 18 s sampling window with steady throttle and per-phase governors;
- the crossing span is computed over dwell-window samples only and must run entry -> exit;
- self-check: 26 cases / 15 mutants. New dwell mutants all rejected: `dwellNoDwellRejected`, `dwellReversedDirectionRejected` (span 0.9 but decreasing), `dwellNonContiguousRejected`, `dwellHalfTraversalRejected`; new controls for the deck frame, arc point, pinned routing and a full forward dwell traversal.

## Standalone proof (3 consecutive runs, final code)

`node tools/run-verify-gate.js --only putrajaya_test/bridge-drive`, artifacts `builds/verify-artifacts/phase22/bridge-postfix-run{1,2,3}.json`:

| run | verdict | dwell span | direction | reached t | in-band run samples |
|---|---|---|---|---|---|
| 1 | PASS | 0.94 | increasing | 1 | 19 |
| 2 | PASS | 0.88 | increasing | 0.99 | 16 |
| 3 | PASS | 0.82 | increasing | 0.95 | 17 |

## Post-fix full matrix (one run only)

`node tools/run-verify-gate.js --out builds/verify-artifacts/phase22/gate-postfix.json` - verdict **FAIL**, 42 rows, 934024 ms.

- `putrajaya_test/bridge-drive` **FAIL** (`bridgeCrossed`): dwell span **0.47** (best run 0.53 -> 1.0), reached t 1, 2 recoveries. The dwell began at 56526 ms with the car 10.2 m off the centerline heading 105 deg and it drifted to 17.8 m before converging.
- Row-table delta vs run 1 (4 non-PASS rows -> 7): additional failures that passed in runs 1-3 - `putrajaya_test/select` and `putrajaya_test/direct-url` (`screenshotsOk`: 3671 / 3519 byte frames) and `putrajaya_test/drive-stop` (`stopReadingLow`, `finalSpeedLow`, `sustainedStop`, `twoRunStable`). The perf rows fail `drawCallsWithinCeiling` (29 > 25) and the control also records an incomplete window (773 < 800 frames): the machine was heavily loaded throughout.
- This run does NOT supersede run 1 (it is not cleaner) and no further run was made - the task's rule is to stop and report, never re-run until green.

## Verdict

- The fix is proven STANDALONE under load (3/3), with the threshold, band, marker and mutant set unchanged or strengthened.
- It is NOT proven under full-matrix load: the row failed the one post-fix full run (span 0.47).
- Open decision for the next session: accept the record, improve the dwell trigger's alignment gate (the failing dwell started 46 deg off the deck), or run the matrix on an idle machine. The evidence for each choice is in 22-GATE-EVIDENCE.md section 10.

## Alignment-gate tightening (2026-12-10, second pass)

**The dwell now refuses a misaligned start: it begins only when the car is at the deck start AND within 8 m of the centreline AND within 40 deg of the deck direction, with rejections retried and capped.** The 0.8 span threshold, the 8 m band and every marker are unchanged; standalone is re-proved 3/3. The full matrix was NOT re-run (the user deferred certification to an idle machine).

### Diagnosis - why a 10.2 m off-axis start was accepted

The old trigger (`toolkit/lib/verify.js`, before this pass):

```js
const alongM = s.fwd[0] * deck.dir[0] + s.fwd[1] * deck.dir[1];
if (bridgePhase === 'route' && wpIdx >= deckStartIdx && dwellProjection.t <= 0.15 && dwellProjection.distance <= 12 && alongM > 0.5) {
  bridgePhase = 'dwell';
  dwellStartedAt = Date.now();
}
```

- `dwellProjection.distance <= 12` was the only lateral bound - not tied to the 8 m proof band - and at the failing start it measured **10.24 m**, which passed.
- `alongM > 0.5` is a **cosine gate, i.e. a 60 deg heading allowance**. The failing start was heading 105.19 deg against a deck bearing of 58.91 deg: **46.28 deg off**, `cos(46.28) = 0.69 > 0.5`, so it passed too.
- Once in the dwell, with `t <= 0.02` and `distance > 8` the controller aimed at `deck.start`; the car was essentially abeam of it (along-track -0.16 m), so the aim was behind the car. Recorded in the same artifact: lateral 10.24 -> 14.57 -> 16.84 -> 17.76 m while the heading swung through 105 -> 81 -> 64 -> 49 -> 40 deg, and the close-band proof run only began at t 0.53 (span 0.47).

### What changed

`toolkit/lib/drive-route.js`:

- `DWELL_ALIGN = { maxT: 0.15, maxLateralM: 8, maxHeadingDeg: 40, maxAttempts: 12 }` - the 8 m lateral tolerance IS the proof band half-width; 40 deg heading is above the 34.9 deg worst approach crab measured in the earlier proven runs and below the 46.3 deg misaligned start; 12 attempts is an offline replay of the recorded run-2 approach (8 rejections) + 50%.
- `lateralOffsetM(point, deck)` - perpendicular offset to the deck centreline, so "before the start" is not confused with "off the line" (`projectOnPolyline().distance` conflates them).
- `dwellAlignDecision({ t, lateralM, headingErrorDeg, attempts })` - the pure gate: `start` only when t is in the window and BOTH tolerances hold; otherwise `reject` with an incremented attempt count and `exhausted` at the cap.

`toolkit/lib/verify.js`: the bridge dwell transition uses the gate; a rejection leaves the car in the route phase (the follower keeps advancing the ordered deck waypoints - the re-approach), and exhaustion ends the run with an honest gap naming the reason instead of looping. The probe records `dwellAlign` (tolerances, attempts, last rejected t/lateral/heading, exhaustion). `tools/check-drive-route.js` gains the mutants `dwellAlignLateralRejected` (10.24 m lateral, 2 deg heading), `dwellAlignHeadingRejected` (2 m lateral, 46.3 deg heading), `dwellAlignRetryExhausted` (cap reached -> honest EXHAUSTED reason) and `dwellAlignPastStartWindowRejected`, plus the controls `dwellAlignAcceptsAlignedStart` and `lateralOffsetIgnoresLongitudinal`.

### Standalone proof (3 consecutive runs, `--only putrajaya_test/bridge-drive`)

Artifacts `builds/verify-artifacts/phase22/bridge-align-run{1,2,3}.json` (+ `-gate.json`, `.log`):

| run | verdict | dwell span | direction | reached t | alignment rejections | last rejected (t / lateral / heading) |
|---|---|---|---|---|---|---|
| 1 | PASS | 0.90 | increasing | 1 | 3 | 0.01 / 8.69 m / 13.9 deg |
| 2 | PASS | 0.94 | increasing | 1 | 2 | 0 / 8.20 m / 6.3 deg |
| 3 | PASS | 0.95 | increasing | 1 | 1 | 0 / 8.57 m / 17.7 deg |

In all three the 8 m lateral tolerance was the binding condition (each last rejection was 8.2-8.7 m out), and the dwell started only after the car converged.

Helper self-check (`check/drive-route-helpers`): PASS - 32 cases / 19 mutants (was 26 / 15).

### Not done: full-matrix certification

The full matrix was NOT re-run. Certification remains blocked on an idle machine (the post-fix matrix run above was taken on a heavily loaded one). The exact command when an idle machine is available:

`node tools/run-verify-gate.js --out builds/verify-artifacts/phase22/gate-idle.json`

No claim is made that the gate is certified; the official record still stands.

_Recorded: 2026-12-10_
