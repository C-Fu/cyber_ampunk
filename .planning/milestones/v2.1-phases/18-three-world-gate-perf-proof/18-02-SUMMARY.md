---
phase: 18-three-world-gate-perf-proof
plan: 02
subsystem: validation
tags: [gate, negative-fixtures, parity, reproducibility, capture, putrajaya_test, servedMapNameMatches]
requires:
  - phase: 18
    provides: the 21-row three-world gate registry and the check-row contract (18-01)
  - phase: 16
    provides: the putrajaya_test build/overlay trees and the single active pin
  - phase: 17
    provides: the committed map.json/landuse.png/minimap.png hashes and generation-record.json
provides:
  - "tools/check-putrajaya-world.js: wrongTreeBinding (real servedMapNameMatches) and emptyBuildings self-check fixtures (10/10 caught)"
  - "tools/check-wrong-tree-binding.js: loopback scratch serve fixture rejecting a putrajaya body under the metro tree"
  - "tools/check-parity.js: extract ≡ viewer ≡ game-map parity over the single active pin, every comparator mutant-proven"
  - "tools/check-reproducibility.js: offline --redecode featuresSha256 identity + generate re-run 3-hash identity, mutant-proven"
  - "tools/run-verify-gate.js: 24-row registry with check/{putrajaya-world-selfcheck,geo-mirror,wrong-tree-binding,parity,reproducibility,capture}"
  - "package.json: check:wrong-tree, check:parity, check:reproducibility"
affects: [18]
tech-stack:
  added: []
  patterns:
    - "A negative row asserts the EXPECTED-FAIL verdict (explicit expectJson markers), never merely that the script runs"
    - "Parity/reproducibility comparators are pure functions over loaded inputs, so --self-check can feed each a mutated copy and require a named failure while the clean control passes"
    - "Never compare a file only to its own sidecar: re-run hashes must equal BOTH the committed file and generation-record.outputsSha256"
key-files:
  created:
    - tools/check-wrong-tree-binding.js
    - tools/check-parity.js
    - tools/check-reproducibility.js
  modified:
    - tools/check-putrajaya-world.js
    - tools/run-verify-gate.js
    - package.json
key-decisions:
  - "The wrong-tree fixture uses the REAL servedMapNameMatches predicate over a real loopback serve; predicateNotVacuous proves the metro-path body would match if putrajaya_test were expected, so the rejection is the binding and not an always-false predicate"
  - "Parity recomputes pickSpawn with waterPolys: [] because check-putrajaya-world already proves the water carve does not change the winner (pickedNoWater === picked)"
  - "The spot-building mutant shifts the first filler row 100 m in -x: +x lands inside a neighbouring footprint's expanded bbox, so only -x is a real negative for the bbox comparator"
  - "check/capture is wired with --json because without it the last stdout line is RESULT: unmutated, not the machine verdict"
patterns-established:
  - "One self-check fixture per named marker: a marker without a caught mutant is a silent gate"
requirements-completed: [GATE-02, GATE-04, GATE-06]
duration: ~15min
completed: 2026-12-08
---

# Phase 18 Plan 02: Negative Fixtures, Parity & Reproducibility Summary

**Every new marker now has a negative fixture that fails for its own reason: the wrong-tree binding is rejected by the real servedMapNameMatches, the empty-buildings and mirrored-transform mutations are caught, extract ≡ viewer ≡ game map parity is computed from the single active pin with a mutant per comparator, and the pin re-decodes and re-generates to identical hashes while the capture stays 333/333.**

## Performance

- **Duration:** ~15 min (approximate; the plan start was not stamped)
- **Tasks:** 3/3
- **Files modified:** 6 (3 created, 3 modified)

## Accomplishments

- `tools/check-putrajaya-world.js --self-check` is now 10/10: the two new fixtures are `wrongTreeBinding` (putrajaya body at `/maps/metro/map.json` rejected by the real `servedMapNameMatches`, metro body at the metro path accepted) and `emptyBuildings` (`fillers = []` fails the buildings section with a count/rows message).
- `tools/check-wrong-tree-binding.js` serves a scratch root over loopback where BOTH `maps/metro/map.json` and `maps/putrajaya_test/map.json` hold the putrajaya bytes: `wrongTreeRejected` true, `rightTreeAccepted` true, `predicateNotVacuous` true.
- `tools/check-parity.js` proves the single active pin is what the extract file, the viewer mount and the generated game map all show: served features bytes identical, kind counts 485/1442/4, extents inside ±1200×±1000 with a 2400×2400 square texture, spawn exact, one spot road and one spot building cross-matched, and the still byte-identical in all three trees.
- `tools/check-reproducibility.js` proves offline re-bake and re-generate identity: `--redecode` reproduces `featuresSha256` `94b0322a…`, and a fresh `generate-world --from-pin` reproduces `map.json` `59a9eecd…`, `landuse.png` `d2cf2f9f…`, `minimap.png` `62e54a27…` against both committed files and the sidecar.
- The gate registry is 24 rows; a `--only check/` subset run is 10/10 PASS (exit 0).

## Task Commits

1. **task 1: negative-fixture rows (mirrored transform, putrajaya-under-metro, empty buildings)** - `6e74f24` (feat)
2. **task 2: parity row (extract ≡ viewer ≡ game map)** - `ee6d364` (feat)
3. **task 3: reproducibility row (offline redecode + generate re-run) and capture row** - `15f1168` (feat)

**Plan metadata:** the SUMMARY commit (docs: complete plan 18-02).

## Verify results per task

### Task 1

`NEGATIVES OK` (the plan's own `node -e` verify).

| row | verdict | evidence |
|---|---|---|
| check/putrajaya-world-selfcheck | PASS | `caughtCount 10/10`, `caught.wrongTreeBinding=true`, `caught.emptyBuildings=true`, every control true |
| check/geo-mirror | PASS | `detected: ["mirrored-x","mirrored-z","junk-height"]` |
| check/wrong-tree-binding | PASS | markers all true; both served bodies named `putrajaya_test` (`observed.metroTreeName` / `observed.putrajayaTreeName`) |

### Task 2

`PARITY OK {"pin":"2026-12-06T150400Z__pbf","counts":{"building":485,"road":1442,"water":4},"spawn":[-337.84,169.23],"stillSource":null}`

All seven markers true: `extractServedIdentical`, `countsMatch`, `extentsMatch`, `spawnParity`, `spotRoadParity`, `spotBuildingParity`, `stillIdentical`. `--self-check` catches all seven mutants (served byte flipped, served feature removed, coordinate pushed outside bounds, spawn x + 1 m, road width + 2, first filler row −100 m, one still byte flipped) with every control passing.

### Task 3

`REPRO OK {"featuresSha256":"94b0322ab95ee84ef4a10be884aaff5a2f81558a79d14bf68bdb9a35c8683b59","outputs":{"map.json":"59a9eecd…","landuse.png":"d2cf2f9f…","minimap.png":"62e54a27…"}}`

All seven markers true: `redecodeHashEqual`, `mapHashEqual`, `landuseHashEqual`, `minimapHashEqual`, `countsEqual`, `graphEqual`, `spawnEqual`. `--self-check` catches a flipped output hash, a counts drift, a graph edge drift and spawn x + 1 m. `check-capture --json` reports `checked 333 / matched 333`, `RESULT: unmutated`.

### Gate subset (`--only check/`)

Exit 0, 10/10 PASS, verdict PARTIAL (a subset is diagnostics, never a gate result):

| row | verdict | duration |
|---|---|---|
| check/putrajaya-world | PASS | 10428 ms |
| check/viewer | PASS | 202 ms |
| check/bake-final-pin | PASS | 2679 ms |
| check/spawn-road | PASS | 75 ms |
| check/putrajaya-world-selfcheck | PASS | 16341 ms |
| check/geo-mirror | PASS | 165 ms |
| check/wrong-tree-binding | PASS | 366 ms |
| check/parity | PASS | 207 ms |
| check/reproducibility | PASS | 3821 ms |
| check/capture | PASS | 426 ms |

## Files Created/Modified

- `tools/check-putrajaya-world.js` - `wrongTreeBinding` and `emptyBuildings` self-check fixtures; header documents ten mutations.
- `tools/check-wrong-tree-binding.js` - scratch loopback serve fixture over the real `servedMapNameMatches`.
- `tools/check-parity.js` - extract/viewer/game-map comparators with a mutant per marker.
- `tools/check-reproducibility.js` - offline redecode + generate re-run comparators with mutants.
- `tools/run-verify-gate.js` - six new check rows (24-row registry).
- `package.json` - `check:wrong-tree`, `check:parity`, `check:reproducibility`.

## Decisions Made

- `predicateNotVacuous` is what makes the wrong-tree row a proof: the same served metro body matches when `putrajaya_test` is expected, so the rejection is the name/path binding, not a predicate that always returns false.
- Parity recomputes `pickSpawn` with no water rings; the spawn section of check-putrajaya-world already proves the water carve does not change the winner, so the parity tolerance (5 m) measures the pin→map agreement, not a water-dependent pick.
- The spot-building 100 m mutant uses −x because +x lands inside a neighbouring building's expanded bbox; the comparator is bbox-based by design and the chosen direction is the real negative.
- `check/capture` requires `--json`: without it the last stdout line is `RESULT: unmutated`, not JSON, and the check-row parser would fail the row.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- The gate registry (24 rows) now carries the GATE-02 negatives, the GATE-06 parity row and the GATE-04 reproducibility/capture rows; later Phase 18 plans (perf tamper fixture, drive-stop, blocked-network smoke) extend the same `check/` row kind.
- Perf remains BLOCKED-ENV on this machine; nothing in this plan touched a ceiling or a committed hash.

---

*Phase: 18-three-world-gate-perf-proof*
*Completed: 2026-12-08*

## Self-Check: PASSED

- All referenced files exist: tools/check-wrong-tree-binding.js, tools/check-parity.js, tools/check-reproducibility.js, tools/check-putrajaya-world.js, tools/run-verify-gate.js, package.json, this SUMMARY.
- All task commits exist: 6e74f24, ee6d364, 15f1168.
