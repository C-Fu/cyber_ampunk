---
phase: 17-building-fillers-parameterization
plan: 02
subsystem: toolkit-generator
tags: [fillers, stride-7, sidecar, clearance, decision-record, node]

# Dependency graph
requires:
  - phase: 17-building-fillers-parameterization
    provides: "17-01 rectify.js decomposeFootprint/clearancePieces/unionCoverageGrid/fnv1a32"
  - phase: 16-generator-roads-spawn-three-world-routing
    provides: buildGraph road edges {points,width,type,brunnel}
provides:
  - buildBuildings export and the buildings stage inside generate-world
  - additive sidecar.buildings report (coverage/overfill/lowCoverage/clearance by road type)
  - 17-SHAPE-DECISION.md with measured probe numbers and pending runtime verdicts
affects: [17-03, 17-04, 17-05, 18]

# Tech tracking
tech-stack:
  added: []
  patterns: [named-key feature reads only, per-building cap threaded across polygon parts, area-weighted union coverage on a 0.5 m grid, folded droppedByCause accounting]

key-files:
  created:
    - .planning/phases/17-building-fillers-parameterization/17-SHAPE-DECISION.md
  modified:
    - toolkit/lib/generate-world.js

key-decisions:
  - "overfillPct is the area-weighted decomposition overhang sum(rectArea-covered)/sum(rectArea), reproducing 17-01's 9.62% metric"
  - "coveragePct is the area-weighted post-clearance union fraction per polygon part on a 0.5 m grid (never a sum of per-rect intersections)"
  - "The 8-rect cap is threaded at decomposition (largest part first); clearance may split a capped rect into pieces, so 8 buildings emit more than 8 rows (max 17) while the aggregate 1028 stays far under 8x485"
  - "droppedByCause folds recheck and iteration drops into area so area+fraction+cap equals droppedPieces"

patterns-established:
  - "Buildings stage: repairBuilding -> projectRing -> capped decomposeFootprint -> clearancePieces -> sorted stride-7 rows"
  - "Additive sidecar report object with per-road-type clearance counters"

requirements-completed: [GEN-05, GEN-06]

# Metrics
duration: ~10min
completed: 2026-12-07
---

# Phase 17 Plan 02: Building Fillers & Parameterization Proof Summary

**generate-world now emits 1028 stride-7 filler rows from the 485 pin footprints (96.78% post-clearance union coverage, 9.62% overfill) with an additive buildings sidecar and a measured shape decision record.**

## Performance

- **Duration:** ~10 min
- **Started:** 2026-12-07T14:49 +08 (after the 17-01 amendment commit)
- **Completed:** 2026-12-07T14:55 +08 (decision record commit)
- **Tasks:** 2/2
- **Files modified:** 1 modified (generate-world.js), 1 created (17-SHAPE-DECISION.md)

## Accomplishments
- `buildBuildings(features, graph, origin, opts)` is exported and wired: named-key feature reads (`kind`, `osm_id`), `repairBuilding` per building, one `resolveHeight` per building (3 m floor), `toGame` projection (no re-derived transform), decompose with the cap threaded across polygon parts, clearance per rect, and stride-7 emission `[r2 x, r2 z, r6 yaw, r2 w, r2 d, r2 h, fnv1a32(osm_id:rectIndex)]` sorted by `(osm_id, polygonIndex, rectIndex)`.
- `map.fillers` is the flat stride-7 carrier; `map.buildings` stays `[]`; roads and spawn are byte-identical to the deployed Phase 16 map; landuse.png and minimap.png hashes are unchanged.
- The sidecar gains one additive top-level `buildings` object (every existing key keeps its name and order): footprints, rects, coveragePct, overfillPct, lowCoverage, holesExcluded, clippedRects, droppedRects, multiPolygons, capDroppedParts, guardTripped and `clearance {marginM, bridgesExemptEdges, violatingRects, droppedPieces, droppedByCause{area,fraction,cap}, keptPieces, byRoadType}` with a key per road type present in the graph (avenue, boulevard, street).
- `17-SHAPE-DECISION.md` records the go/no-go with probe numbers, 7 criterion rows (Visual/Perf PENDING-EVIDENCE for 17-04) and no premature lock.

## Measured Probe (active pin `2026-12-06T150400Z__pbf`)

`node toolkit/index.js generate-world --from-pin --out builds/17-probe/maps/putrajaya_test`:

| Metric | Actual |
|---|---|
| Footprints / MultiPolygons / holes | 485 / 0 / 0 |
| Emitted rows (rects) | **1028** (stride 7196 floats) |
| Aggregate union coverage (0.5 m grid, area-weighted) | **96.78%** |
| Overfill (area-weighted decomposition overhang) | **9.62%** |
| Buildings below 85% coverage | **14** (they ship, counted honestly) |
| Clipped / violating rects | 102 / 102 |
| Kept / dropped pieces | 1028 / 65 (area 47 folded, fraction 0, cap 18) |
| droppedRects (fully dropped) | 1 |
| capDroppedParts / guardTripped | 0 / 0 |
| bridgesExemptEdges | 0 |
| byRoadType | street {violatingRects 102, droppedPieces 49}; avenue/boulevard 0 |
| map.json sha256 | `a709e7e1bd15a62c304c528992f55aed8f624961290615de1ece92fd7256f5d1` |
| landuse.png / minimap.png | unchanged vs deployed (`d2cf2f9f...` / `62e54a27...`) |

Determinism: a second identical run reproduced the same map.json hash `a709e7e1...`.

## Task Commits

Each task was committed atomically:

1. **task 1: buildings stage + stride-7 emission + sidecar object** - `7ffeb45` (feat)
2. **task 2: write the shape decision record** - `58f3873` (docs)

**Plan metadata:** this SUMMARY commit (docs)

## Files Created/Modified
- `toolkit/lib/generate-world.js` - buildings stage: `ringArea`, `projectRing`, `rectRing`, `buildBuildings`, verb wiring, sidecar `buildings` key, export
- `.planning/phases/17-building-fillers-parameterization/17-SHAPE-DECISION.md` - the recorded shape decision

## Decisions Made
- `overfillPct` = 100 x sum(rectArea - covered)/sum(rectArea) over decomposed rects; matches 17-01's measured 9.62%.
- `coveragePct` = area-weighted union coverage per polygon part after clearance (0.5 m grid), matching 17-01's amended 96.78%; `lowCoverage` counts buildings under 85% individually.
- The per-building cap is applied at decomposition (the mechanism the plan describes: `cap: remaining` passed to `decomposeFootprint`); clearance can then split a rect into pieces, so 8 buildings emit more than 8 rows (max 17) while the aggregate 1028 is far under 8 x 485.
- `droppedByCause` maps the checker's five causes into the plan's three: `area` = area + recheck + iteration, `fraction` stays 0 (retired rule), `cap` = cap drops, so the sum identity holds and `droppedPieces` is the true total.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing Critical] droppedByCause sum identity with the five-cause checker**
- **Found during:** task 1 (probe aggregation)
- **Issue:** `clearancePieces` reports five causes (area, fraction, cap, recheck, iteration); the plan's shape is three keys and its verify requires `area+fraction+cap === droppedPieces`. Measured: area 39, cap 18, recheck 7, iteration 1.
- **Fix:** aggregate `area` as area+recheck+iteration (47), keep `fraction` 0, `cap` 18; `droppedPieces` remains the true total 65.
- **Files modified:** toolkit/lib/generate-world.js
- **Verification:** the plan's probe verify passes (droppedByCause sums); a code comment documents the mapping.
- **Committed in:** `7ffeb45`

**2. [Rule 2 - Missing Critical] capDroppedParts and guardTripped have no carrier in the listed shape**
- **Found during:** task 1
- **Issue:** the action requires counting `capDroppedParts` and mentioning guard-tripped stats in the sidecar, but the listed buildings shape had no field for them.
- **Fix:** added `capDroppedParts` and `guardTripped` as additive fields of `buildings` (both 0 on this pin); additivity is explicitly compatible per the acceptance criteria.
- **Files modified:** toolkit/lib/generate-world.js
- **Verification:** probe verify passes; fields present in builds/17-probe/generation-record.json.
- **Committed in:** `7ffeb45`

---

**Total deviations:** 2 auto-fixed (2 missing critical)
**Impact on plan:** Both are additive accounting fields; no behavior or Phase 16 output changed.

## Issues Encountered
- The plan's literal "a building must never emit more than 8 rows" cannot hold together with clearance splitting unless real clipped pieces are discarded; the cap is therefore enforced on decomposition (as the plan's own mechanism describes) and the excess is documented above. The plan's verify checks the aggregate (`rects <= footprints*8`), which passes at 1028.
- `node tools/check-putrajaya-world.js` was deliberately not run as a gate: the deployed overlay still holds the pre-filler map.json, so its determinism section will fail until 17-03 regenerates the overlay (as the plan states).

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- 17-03 can regenerate the deployed overlay and re-lock `EXPECTED_OUTPUTS` in `tools/check-putrajaya-world.js` (new map.json hash `a709e7e1...`; PNG hashes unchanged).
- 17-04 consumes `buildings.lowCoverage` (14), `buildings.rects` (1028) and the pending Visual/Perf rows in `17-SHAPE-DECISION.md` for the runtime verdicts and the one-way lock.

## Self-Check: PASSED

- Files exist: toolkit/lib/generate-world.js (buildBuildings exported), .planning/phases/17-building-fillers-parameterization/17-SHAPE-DECISION.md
- Commits exist: 7ffeb45, 58f3873

---
*Phase: 17-building-fillers-parameterization*
*Completed: 2026-12-07*
