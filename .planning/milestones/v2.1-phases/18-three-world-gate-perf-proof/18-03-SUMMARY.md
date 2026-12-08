---
phase: 18-three-world-gate-perf-proof
plan: 03
subsystem: validation
tags: [gate, drive-route, bridge, roundabout, oneway, cdp, putrajaya_test, honestGap]
requires:
  - phase: 18
    provides: the check-row contract and the drive-stop honesty rules (18-01/18-02)
  - phase: 17
    provides: the calibrated drive-stop probe (HUD visibility rule, stuck recovery, F-press counter)
  - phase: 16
    provides: the single active pin and the putrajaya_test build/overlay trees
provides:
  - "toolkit/lib/drive-route.js: findBridgeTarget, findRoundaboutRing, routeTo, bridgeSpan, ringProgress, ringLoopPoints pure helpers"
  - "tools/check-drive-route.js --self-check: 6 controls hold and 9 mutants are rejected"
  - "package.json: check:drive-route"
  - "toolkit/lib/verify.js drive-route scenario: bridge crossing and roundabout circling from the proven spawn, with markers, artifacts and screenshots"
  - "toolkit/index.js: --target bridge|roundabout"
affects: [18]
tech-stack:
  added: []
  patterns:
    - "A geometric marker is measured in the band that proves contact: a 30 m band around a bridge can be touched at both ends without ever driving the deck, so the crossing uses the 8 m band while the wide span stays recorded"
    - "On a small ring the follower advances ONE waypoint per sample with a monotonic index: many ring points sit within any advance radius, and a while-loop burns the whole ring while the car drives straight across it"
    - "Bang-bang steering is pulse-width modulated by the bearing error and the throttle is governed: full throttle reached ~200 km/h, where full lock can only orbit"
key-files:
  created:
    - toolkit/lib/drive-route.js
    - tools/check-drive-route.js
  modified:
    - toolkit/lib/verify.js
    - toolkit/index.js
    - package.json
key-decisions:
  - "bridgeCrossed gates on the close-band (8 m) span >= 0.8 plus two close fast samples: the first bridge run showed the 30 m span reaching 1.0 while the car orbited and never crossed the deck (a false PASS the marker now cannot accept)"
  - "The roundabout target is the nearest ring passing perimeter 30-160 m and circularity >= 0.6; closer block loops are elongated (circularity 0.23-0.58) so the nearest accepted ring is 374.74 m from spawn - recorded as identity, never asserted"
  - "Ring waypoints are a smooth circle at the measured radius in the loop's rotational sense: chasing the ring polygon's ~90 degree corners oscillated the car across the ring and cancelled the accumulated angle (several sub-300 degree runs)"
  - "routeTo treats oneway as the stored travel direction (a -> b; buildGraph already reversed oneway=-1 points) and only traverses b -> a through a recorded undirected fallback"
  - "Drive completion requires reaching the last waypoint within 8 m; a 'behind the car' rule ended the bridge run after 18 m right after the steer calibration turn"
  - "The ring is followed at a lower speed band (release 30 / resume 12 km/h) than the bridge (55/30): a ~10 m ring is not drivable at speed"
patterns-established:
  - "Every pure marker helper gets a named negative fixture: 15 self-check cases (6 controls + 9 mutants)"
requirements-completed: [GATE-01]
duration: ~45min
completed: 2026-12-08
---

# Phase 18 Plan 03: Bridge & Roundabout Drive Proof Summary

**A scripted drive from the proven spawn crosses the nearest bridge (8 m-band span 1.0 with 6 close fast samples) and circles the nearest ring (-473 degrees, 109 in-band samples), with every target identity found from the active pin graph and every marker backed by a pure negative fixture.**

## Performance

- **Duration:** ~45 min (first run stamped 2026-12-07T17:55Z, last 18:37Z)
- **Tasks:** 2/2
- **Files modified:** 5 (2 created, 3 modified)

## Accomplishments

- `toolkit/lib/drive-route.js` is a pure module (no fs, no browser): polyline length/projection, the bridge and ring finders, directed Dijkstra routing with a recorded undirected fallback, bridge arc span, unwrapped ring progress and ordered ring loop walking.
- `tools/check-drive-route.js --self-check` prints one JSON line with 15 cases: six controls hold (bridge target identity, ring target at r 9.99 / perimeter 62.73 / circularity 0.941, ring loop walk, directed oneway route, t 0.05->0.95 span 0.9, full circle 360 degrees) and nine mutants are rejected (half approach span 0.3, oscillation 0.05, half circle 180, straight pass-by -126.87, non-circular ring, oversized ring, empty graph, oneway=-1 backwards never claimed directed, undirected fallback recorded).
- `drive-route` in `toolkit/lib/verify.js` boots `builds/putrajaya_test` at `#lm-probe`, dismisses the story, enters the car under the drive-stop rule (HUD visibility, capture-phase F counter), and follows the planned road-graph waypoints with a governed speed, error-proportional steering pulses and stuck recovery.
- Bridge run (PASS): target edge 1788, osm 1319574819, midpoint [-353.25, 194.36], 29.48 m from spawn; route directed (respectsOneway true); close-band span 1.0 with 6 samples within 8 m at speed >= 5; travelled 125 m; peak 61 km/h; 27.8 s.
- Roundabout run (PASS): ring edges [1561, 1562, 1566, 1570], osm [1168919658, 1168919659, 1168919662, 1168919665], centre [-67.09, 428.31], radius 10.1 m, perimeter 68.7 m, circularity 0.628, 374.74 m from spawn; route 330.36 m directed; ring progress -473.42 degrees (1.32 laps) over 109 in-band samples; travelled 1043 m; peak 60 km/h; 120 s.
- The combined command chain (`bridge` then `roundabout`) prints `BRIDGE PASS` / `ROUNDABOUT PASS`.

## Task Commits

1. **task 1: pure drive-route helpers with a negative fixture per marker** - `cb3a3a1` (feat)
2. **task 2: drive-route CDP scenario (bridge + roundabout) in verify.js** - `fce129c` (feat)

**Plan metadata:** the SUMMARY commit (docs: complete plan 18-03).

## Verify results per task

### Task 1

`node tools/check-drive-route.js --self-check` -> `PASS` (15 cases, 0 failures).

| group | cases | result |
|---|---|---|
| controls | bridgeTargetFound, roundaboutRingFound, ringLoopWalks, directedRouteRespectsOneway, bridgeFullTraversal, ringFullCircle | all hold |
| mutants | halfApproach, oscillationNearOneEnd, halfCircle, straightPassBy, nonCircularRing, oversizedRing, emptyGraph, onewayMinusOneBackwardsNotDirected, undirectedFallbackRecorded | all rejected |

### Task 2

The plan's own `node -e` chain: `BRIDGE PASS`, `ROUNDABOUT PASS`.

| target | verdict | markers | key numbers |
|---|---|---|---|
| bridge | PASS | 12/12 | close span 1.0, close-fast 6, travelled 125 m, peak 61 km/h |
| roundabout | PASS | 12/12 | -473.4 deg, 109 in-band samples, route 330.36 m directed |

Both artifacts exist at `builds/18-drive-route/{bridge,roundabout}.json` with top-level `target`, `route`, `samples`, `markers`, `bridgeSpan`/`ringProgress`, `peakKmh`, `durationMs`, `honestGap` (null in both), and both PNGs exist beside them.

## Files Created/Modified

- `toolkit/lib/drive-route.js` - pure target finders, routing and span/ring metrics.
- `tools/check-drive-route.js` - 15-case self-check (controls + named mutants).
- `toolkit/lib/verify.js` - the `drive-route` scenario, target/route loading and dispatch.
- `toolkit/index.js` - `--target` value flag, `drive-route` in the verify usage, target into opts.
- `package.json` - `check:drive-route`.

## Decisions Made

- The crossing marker measures the 8 m band, not the 30 m band: the first recorded bridge run had a 30 m span of 1.0 while the car orbited at 199 km/h between the two bridge ends - it never drove the deck. Endpoint proximity is not a crossing.
- The ring target's identity (edge indexes, osm ids, centre, radius, perimeter, circularity, distance) is recorded from the finder's data; no osm id or coordinate is hard-asserted anywhere.
- The follower needed more than plain "hold w": a speed governor, pulse-width steering and ring-specific single-step advancement. These are route parameters the phase context leaves to discretion; they are recorded in the probe (`governor`, `ringStartIdx`, steering calibration).
- A timebox expiry FAILs the target marker and records `honestGap { nearestM, reason }`; it is never a silent pass.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] The 30 m span marker could pass without a crossing**
- **Found during:** task 2 (first bridge CDP run)
- **Issue:** the car orbited a passed waypoint and touched both bridge ends; `span` reached 1.0 with no deck traversal.
- **Fix:** the crossing marker now uses the 8 m band span plus two close samples at speed >= 5; the wide span stays recorded in the artifact.
- **Files modified:** `toolkit/lib/verify.js`
- **Commit:** `fce129c`

**2. [Rule 1 - Bug] The follower orbited the last waypoint and the ring index raced ahead**
- **Found during:** task 2 (roundabout runs)
- **Issue:** with no completion rule the car drove 180 s circles after passing the bridge end; on the ring, a while-loop advance burned the whole point list while the car crossed the ring interior (94-241 degrees recorded).
- **Fix:** completion at 8 m to the last waypoint, one ring waypoint per sample with in-order following, lower ring speed band, pulse-width steering and a smooth circle at the measured radius.
- **Files modified:** `toolkit/lib/verify.js`
- **Commit:** `fce129c`

## Issues Encountered

Roundabout runs are sensitive to the follower's steering (the ring is ~10 m radius while the car's turning radius at speed is much larger). Several calibration iterations were recorded in `builds/18-drive-route/`; the final code passed the combined chain and a repeated full run (-1323 degrees over 3.7 laps before the artifact was last overwritten by the combined run at -473 degrees).

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- The drive-route scenario provides the bridge and roundabout evidence rows for GATE-01; 18-04 can consume the markers and the artifact identity fields.
- `--target` is a value flag, so `node toolkit/index.js verify builds/putrajaya_test --scenario drive-route --map-name putrajaya_test --target roundabout` is the exact row command.

---

*Phase: 18-three-world-gate-perf-proof*
*Completed: 2026-12-08*

## Self-Check: PASSED

- All referenced files exist: toolkit/lib/drive-route.js, tools/check-drive-route.js, toolkit/lib/verify.js, toolkit/index.js, package.json, builds/18-drive-route/{bridge,roundabout}.{json,png}, this SUMMARY.
- Both task commits exist: cb3a3a1, fce129c.
