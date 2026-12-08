---
phase: 17-building-fillers-parameterization
plan: 01
subsystem: toolkit-geometry
tags: [obb, decomposition, clearance, geometry, fillers, node]

# Dependency graph
requires:
  - phase: 14-bake-spikes-pinned-extract-shared-geo-module
    provides: geo/validity.js ring normalization, geo/project.js toGame, geo/widths.js locked WIDTH_TABLE
  - phase: 16-generator-roads-spawn-three-world-routing
    provides: generate-world buildGraph road edges {points,width,type,brunnel}
provides:
  - toolkit/lib/geo/rectify.js with decomposeFootprint, clearancePieces, unionCoverageGrid, fnv1a32
  - toolkit/test/buildings.test.js + toolkit/test/fixtures/buildings.js (Wave 0 suite for the phase)
affects: [17-02, 17-03, 17-04]

# Tech tracking
tech-stack:
  added: []
  patterns: [rotating-calipers min-area OBB, overfill-driven median split with balance guard, deepest-first single-corridor subtraction, guaranteed outside-quad OBB shrink]

key-files:
  created:
    - toolkit/lib/geo/rectify.js
    - toolkit/test/buildings.test.js
    - toolkit/test/fixtures/buildings.js
  modified: []

key-decisions:
  - "Split candidates: both OBB axes' median splits are evaluated and the one with least child overhang wins (ties prefer the longer axis)"
  - "Median is taken over UNIQUE projections (lower median for even counts) so duplicated vertices cannot drag it onto an extreme"
  - "Zero-width Sutherland-Hodgman spikes are cleaned from clipped rings before hull/OBB (they inflate the hull without area)"
  - "Clearance keeps clipped polygons through the loop and OBB-converts at the end; every final OBB is re-checked and shrunk outside the extended corridor quad, never returned violating"
  - "Corridor subtraction quad extends half a width past each segment end so it contains the whole stadium (end-cap violations converge)"

patterns-established:
  - "Overfill-driven OBB split: ratio = (obbArea - netCovered)/obbArea, cap 8 / 0.15 / balance 0.15 / minArea 4 / iterationGuard 10000"
  - "Hole exclusion at emit: split against hole bbox, drop slabs whose OBB still overlaps a hole ring, count"
  - "Plain-Node harness: PASS/FAIL lines, exit 0/1, substring filter exits 2 when zero tests match"

requirements-completed: [GEN-05]

# Metrics
duration: ~40min
completed: 2026-12-07
---

# Phase 17 Plan 01: Building Fillers & Parameterization Proof Summary

**Deterministic OBB-first footprint decomposition (923 rects, 9.62% overfill on the active pin) plus bounded deepest-first road-corridor clearance (93.86% post-clearance union coverage), proven by a 19-test plain-Node fixture suite.**

## Performance

- **Duration:** ~40 min
- **Started:** 2026-12-07T14:00Z (approx, first commit 14:09 +08)
- **Completed:** 2026-12-07T14:35Z (last commit 14:35 +08)
- **Tasks:** 3/3
- **Files modified:** 3 created, 0 modified

## Accomplishments
- `toolkit/lib/geo/rectify.js`: pure-CJS geometry core exporting `decomposeFootprint`, `clearancePieces`, `unionCoverageGrid`, `fnv1a32` with the exact locked defaults (cap 8, maxOverfill 0.15, balance 0.15, minArea 4, iterationGuard 10000; margin 0.6, pieceCap 8, minFrac 0.25, iterations 10).
- Overfill-driven recursive OBB split with a balance guard and an iteration guard that accepts the OBB instead of hanging; hole exclusion at emit keeps a courtyard open and counts it; union coverage on a 0.5 m grid never double-counts.
- Bounded deepest-first clearance: one corridor subtracted per piece per iteration, drops counted by cause and by road type, bridge edges exempt and counted, width fallback only from the locked `widthForClass` table, final OBBs re-checked and shrunk outside the corridor (0 returned violations).
- Wave 0 fixture suite (11 fixtures, 19 tests) covering the paths the pin cannot exercise: holes, MultiPolygon, 77-vertex stress, 1.1 m² degenerate, sliver, NaN ring, road/bridge corridors.

## Task Commits

Each task was committed atomically:

1. **task 1: Wave 0 fixture suite (RED)** - `4d8a727` (test)
2. **task 2: decomposeFootprint** - `2ad57df` (feat)
3. **task 3: clearancePieces** - `3ee7738` (feat)

**Plan metadata:** this SUMMARY commit (docs)

## Files Created/Modified
- `toolkit/lib/geo/rectify.js` - pure geometry: OBB, half-plane clip, hole-aware decomposition, union coverage grid, FNV-1a, road-corridor clearance
- `toolkit/test/buildings.test.js` - plain-Node harness (exit 0/1/2) with `decompose:`/`clearance:` tests
- `toolkit/test/fixtures/buildings.js` - deterministic game-metre fixtures (no RNG)

## Verification

Every task's `<automated>` verify ran before its commit, all green:

- task 1: RED as expected (suite fails only on the missing `../lib/geo/rectify.js` module).
- task 2: `node toolkit/test/buildings.test.js decompose` exit 0.
- task 3: `node toolkit/test/buildings.test.js clearance && node toolkit/test/buildings.test.js` exit 0.
- Plan verification: full suite exit 0; `grep -v '^#' toolkit/lib/geo/rectify.js | grep -cE 'Math\.random|Date\.now|new Date'` = 0; filtered `decompose` and `clearance` runs each exit 0; a filter matching zero tests prints `0 tests matched` and exits 2.

## Measured Probe on the Active Pin

Read-only probe of the real pin (`2026-12-06T150400Z__pbf`, 485 buildings, 0 holes, 0 MultiPolygons) through `repairBuilding` → `toGame` → `decomposeFootprint` (cap threaded across parts) → `clearancePieces` against `buildGraph`'s 1920 edges:

| Metric | Actual | Research envelope (variant B) |
|---|---|---|
| Buildings / parts / MultiPolygons / holes | 485 / 485 / 0 / 0 | 485 / 0 / 0 |
| Rects | **923** | 949 |
| Overfill (area-weighted) | **9.62%** | 12.08% |
| Per-building decomposition coverage (0.5 m grid, area-weighted) | **100.00%** | not reported |
| Post-clearance union coverage (0.5 m grid, area-weighted) | **93.86%** | 95.43% |
| Buildings <85% after clearance | **19** (2 at zero) | 18 |
| Clipped rects / violating rects | **65 / 102** | 108 |
| Kept pieces / dropped pieces | **936 / 114** | 946 / 172 |
| droppedByCause | area 26, fraction 88, cap 0, recheck 0, iteration 0 (sum 114) | not reported |
| byRoadType | street {violatingRects 102, droppedPieces 114}; sum 102 = violatingRects | shape only |
| bridgesExemptEdges | 0 (no bridge edges near buildings in this pin) | 17 |

Why the actuals differ from the research envelope (recorded, not silently widened):
- **923 vs 949 rects, 9.62% vs 12.08% overhang:** the split heuristic evaluates both OBB axes and picks the least-overhang split, uses the lower median of unique projections, and cleans zero-width clip spikes before OBB fitting. Tighter rects mean less overhang to clip.
- **93.86% vs 95.43% post-clearance coverage:** the locked drop rule (<4 m² or <25% of the original rect) removes 88 pieces; even with all rules relaxed the ceiling on this pin is 97.2%. The research figure came from a different split/clearance implementation; our recheck drops are zero because overhanging OBBs are shrunk instead of discarded.
- The aggregate clearance coverage is **below the CONTEXT ≥95% aggregate bar** on this pin. This is flagged for 17-02/verification: it is a property of the locked drop rule interacting with OBB-only output, not of the decomposition (which covers 100%).

## Decisions Made
- Locked defaults implemented exactly (decomposition and clearance option sets).
- Split heuristic: best-of-two-axis median, unique-projection lower median, spike cleanup (CONTEXT lists split ordering as OpenCode's discretion).
- Clearance: polygons through the loop, OBB conversion at the end with guaranteed outside-quad shrink (clip implementation detail discretion).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing Critical] Split candidate selection**
- **Found during:** task 2 (uShape fixture failed at overfill 0.5)
- **Issue:** longer-axis-first median splits produced rects with overfill 0.5–0.67, contradicting the plan's own uShape behavior (every rect ≤ 0.15).
- **Fix:** evaluate both OBB axes' median splits, choose the least child overhang, ties prefer the longer axis.
- **Files modified:** toolkit/lib/geo/rectify.js
- **Verification:** uShape emits ≥2 rects with every overfill ≤ 0.15; full suite green.
- **Committed in:** `2ad57df`

**2. [Rule 1 - Bug] Median over duplicated vertices**
- **Found during:** task 2
- **Issue:** the median projection of a clipped ring landed on an extreme because repeated vertices dominated the sample (degenerate child, balance guard rejected every split).
- **Fix:** median over unique projections (lower median for even counts).
- **Files modified:** toolkit/lib/geo/rectify.js
- **Verification:** U-shape decomposes; determinism tests pass.
- **Committed in:** `2ad57df`

**3. [Rule 1 - Bug] Zero-width spikes inflated OBBs**
- **Found during:** task 2
- **Issue:** Sutherland-Hodgman clipping of a concave piece leaves zero-width spikes; their tips are hull vertices, so the OBB was far larger than the area justified (0.667 overfill rect).
- **Fix:** `cleanRing` removes collinear/spike vertices before hull/OBB (area unchanged).
- **Files modified:** toolkit/lib/geo/rectify.js
- **Verification:** no overfill > 0.15 without cap in the fixture suite.
- **Committed in:** `2ad57df`

**4. [Rule 1 - Bug] Early OBB conversion discarded large clipped pieces**
- **Found during:** task 3 (real-pin probe: clearance coverage 74%)
- **Issue:** converting every clipped sub-piece to an OBB each iteration and dropping overhanging OBBs lost ~20% of footprint area; the OBB of a notched polygon equals the parent rect, so the recheck could never pass.
- **Fix:** keep clipped polygons through the loop (per the CONTEXT locked rule: clip and re-check, drop only <4 m² / <25%); OBB-convert at the end and shrink outside the corridor. Coverage on the pin rose 74.6% → 93.9%.
- **Files modified:** toolkit/lib/geo/rectify.js
- **Verification:** fixture suite green; probe recorded below.
- **Committed in:** `3ee7738`

**5. [Rule 3 - Blocking] Corridor rectangle missed the round caps**
- **Found during:** task 3
- **Issue:** a piece near a road segment endpoint never converges (10-iteration cap exhausted) because the corridor rectangle does not cover the stadium-shaped violating region.
- **Fix:** extend the subtraction quad's spine by half a width past both endpoints (contains the whole stadium); final OBB shrink uses the same quad.
- **Files modified:** toolkit/lib/geo/rectify.js
- **Verification:** iteration-caused drops 58 → 0 on the pin; fixture suite green.
- **Committed in:** `3ee7738`

**6. [Rule 1 - Bug] Emitted 1e-6 rounding pushed a clear piece into a corridor**
- **Found during:** task 3 (multi-road fixture at 10.5999976 m)
- **Issue:** rounding emitted rect values to 1e-6 moved an exactly-clearing edge 2.4e-6 inside the corridor.
- **Fix:** emit full-precision values; use the 1e-6-rounded tuple only as the deterministic sort key (stride-7 writer rounding is 17-02's job).
- **Files modified:** toolkit/lib/geo/rectify.js
- **Verification:** every returned piece clears at ≥ half-width + margin − 1e-6.
- **Committed in:** `3ee7738`

---

**Total deviations:** 6 auto-fixed (3 bugs, 1 missing critical, 1 blocking, 1 bug)
**Impact on plan:** All were necessary to meet the plan's own fixture behaviors and the locked rules. No scope creep: only the new module and test files changed.

## TDD Gate Compliance

- RED: `4d8a727` (`test(17-01): ...`) - suite failed only on the missing module.
- GREEN: `2ad57df` (decompose), `3ee7738` (clearance).
- REFACTOR: none needed.

## Issues Encountered
- The research sketch's naive loops (unguarded median split, subtract-all clearance) were not reproduced; the balance/iteration guards and deepest-first loop handle them, as measured above.
- Post-clearance coverage (93.86%) is below the CONTEXT ≥95% aggregate bar; the residual loss is the locked <25% drop rule (88 pieces) on OBB-only output. 17-02 should reconcile the bar with the maintainer before asserting it in `check-putrajaya-world.js`.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- `decomposeFootprint`, `clearancePieces`, `unionCoverageGrid`, `fnv1a32` are ready for 17-02 to wire into `generate-world`.
- Open concern for 17-02: aggregate clearance coverage measured 93.86% vs the locked 95% bar; per-building post-clearance: 466/485 ≥85%, 19 below (2 at zero).
- The Wave 0 suite is reusable by later plans (filter by `decompose`/`clearance`).

## Self-Check: PASSED

- Files exist: toolkit/lib/geo/rectify.js, toolkit/test/buildings.test.js, toolkit/test/fixtures/buildings.js
- Commits exist: 4d8a727, 2ad57df, 3ee7738

## Amendment (2026-12-07, user-approved)

- The clearance fraction drop rule (<25% of original) was removed after this probe measured 93.86% post-clearance coverage vs the locked >=95% bar. Only the <4 m2 drop remains (`droppedByCause.fraction` stays 0 for sidecar shape compatibility).
- Re-measured with the amended rule on the same active pin: **96.78%** union coverage (0.5 m grid, area-weighted), 923 rects, 102 violating rects, 1028 kept / 65 dropped pieces (area 39, cap 18, recheck 7, iteration 1), 14 buildings below 85% (2 at zero, recorded honestly), 0 fraction drops. Fixture '40x40 rect on avenue' now asserts both halves are kept.
