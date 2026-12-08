---
phase: 17
fixed_at: 2026-12-07T23:40:54+08:00
review_path: .planning/phases/17-building-fillers-parameterization/17-REVIEW.md
iteration: 1
findings_in_scope: 7
fixed: 7
skipped: 0
status: all_fixed
---

# Phase 17: Code Review Fix Report

**Fixed at:** 2026-12-07T23:40:54+08:00
**Source review:** .planning/phases/17-building-fillers-parameterization/17-REVIEW.md
**Iteration:** 1

**Summary:**
- Findings in scope (Critical + Warning): 7
- Fixed: 7
- Skipped: 0
- Info findings fixed in the same edits: 2 (IN-02, IN-05); the other 5 Info findings are left with reasons below.

## Fixed Issues

### CR-01: Per-rect overfill rule violated on the active pin, masked by the aggregate metric

**Files modified:** `toolkit/lib/geo/rectify.js`, `toolkit/lib/generate-world.js`, `tools/check-putrajaya-world.js`, `mods/putrajaya_test/overlay/maps/putrajaya_test/map.json`, `mods/putrajaya_test/overlay/generation-record.json`, `.planning/phases/17-building-fillers-parameterization/17-SHAPE-DECISION.md`
**Commits:** `90b5007`, `fb3efa3`
**Applied fix:** When no balance-guarded split candidate exists, `decomposeFootprint` now force-splits at the area-halving cut on the longer OBB axis instead of accepting the overfill (`halvingSplit`, 40 bounded clips). Children under `minArea` are skipped, and a piece that cannot be split into anything usable is dropped (`overfillDropped`), never emitted over the rule. A slab produced by hole-splitting that still overhangs is re-queued while there is room under the cap; otherwise the cap is the recorded reason. The iteration guard now drops an overfill piece instead of accepting it. `buildBuildings` reports `overfillViolations` (0) and `overfillExcused` (168), and the checker replays the per-building decomposition and requires `ratio <= 0.15` unless `capReached` (the aggregate percentage cannot enforce a per-rect rule).

**Re-emitted world (same fix group):** `map.json` re-locked to `59a9eecd…`; `landuse.png`/`minimap.png` constants untouched (invariance held). Sidecar: rects 1231 (was 1028), coveragePct 96.69 (was 96.77, still >= 95), overfillPct 8.12 (was 9.62), lowCoverage 69 (was 14), overfillExcused 168, overfillViolations 0, overfillDropped 129.

**Note (requires human verification of the trade-off):** enforcing the rule increases the rect count (1132 pre-clearance / 1231 emitted vs 923 / 1028), raises the number of buildings that legitimately reach the 8-rect cap, and therefore raises `lowCoverage` from 14 to 69. The aggregate bar, the cap and the per-rect rule all hold; a reviewer should confirm the low-coverage increase is acceptable.

### WR-01: Hole splitting is unbounded

**Files modified:** `toolkit/lib/geo/rectify.js`, `toolkit/test/buildings.test.js`, `toolkit/test/fixtures/buildings.js`
**Commit:** `90b5007`
**Applied fix:** Entry caps on the outer ring (4096 vertices -> `skipped: 'vertexCap'`), hole count (256) and total hole vertices (16384 -> `skipped: 'holeCap'`); the hole-split slab list is capped at 64 per hole (largest kept) with drops counted in `holePiecesCapped`. A 300-hole fixture asserts the recorded cap and a 32-hole fixture asserts bounded completion with every emitted rect hole-free.

### WR-02: Gigantic rings remain a DoS

**Files modified:** `toolkit/lib/geo/rectify.js`, `toolkit/lib/generate-world.js`, `toolkit/test/buildings.test.js`, `toolkit/test/fixtures/buildings.js`
**Commit:** `90b5007`
**Applied fix:** `minAreaOBB` falls back to the axis-aligned bounding box for hulls above 512 vertices (O(h) instead of O(h²)) and marks the result `capped`, counted as `hullCapped`. `unionCoverageGrid` caps raster cells (4e6) and cells x ring vertices (2e8) per call, plus an optional shared `stats.remaining` work budget (5e8 per `buildBuildings` run, pin spends ~4.8e7); a capped call returns 0 and increments `stats.capped`, recorded as `buildings.coverageSkipped` (0 on the active pin). Tests cover the 5000-vertex entry cap, the 600-vertex AABB fallback and the capped raster.

### WR-03: `bridgesExemptEdges` counted per rect by the generator but once per edge by the checker

**Files modified:** `toolkit/lib/geo/rectify.js`, `toolkit/lib/generate-world.js`
**Commit:** `fb3efa3`
**Applied fix:** `clearancePieces` now returns `bridgesExemptEdgeIds` (the distinct road edge indices that are exempt for this rect) alongside the per-call count; `buildBuildings` unions those ids across every rect and writes the distinct-edge count into `buildings.clearance.bridgesExemptEdges`, which is what the checker independently counts. 0 on the active pin (no bridge near a filler).

### WR-04: Drive-stop PASS does not gate the stop reading or final speed

**Files modified:** `toolkit/lib/verify.js`
**Commit:** `a02b234`
**Applied fix:** Added `stopReadingLow` (`stopKmh <= thresholds.stopKmh`), `finalSpeedLow`, `sustainedStop` (last two settle samples at/below the threshold), `noPageErrors` (the collector argument is now consumed), and a two-run stability comparison against `probe-run1.json` when that artifact exists (`twoRunStable`, limit 0.20). The probe re-run proved the point: a bounce run (peak 107, settle 7->26->27->42->60->74, final 74 km/h) FAILs the new markers but would have PASSed the old two-sample collapse; a qualifying re-run PASSes every marker (stopKmh 0, final 0, settle all 0).

### WR-05: `fPressesAfterHud` can never be non-zero

**Files modified:** `toolkit/lib/verify.js`
**Commit:** `a02b234`
**Applied fix:** The HUD state is re-read immediately before every F press, and a capture-phase page keydown listener now counts the F presses the page actually receives together with whether the HUD was visible at that instant (`fPressesObserved`, `fPressesAfterHud`). The marker can now fail if the guard regresses; the qualifying run recorded 0 presses and 0 while visible.

### WR-06: Overlay/deploy identity cross-check is recorded but never asserted

**Files modified:** `toolkit/lib/verify.js`
**Commit:** `a02b234`
**Applied fix:** Added the `overlayAgrees` marker (required for `putrajaya_test`: the overlay row and spawn must agree with the served map) and resolved the overlay/generation-record paths from the repo root instead of the caller's CWD.

### IN-02: Dead `origArea` and a stale comment after the fraction rule was retired

**Commit:** `90b5007` (same edit as CR-01)
**Applied fix:** Removed the unused `origArea` local and updated the clearance header comment to the current drop causes (area/recheck/iteration/cap).

### IN-05: `17-DRIVE-STOP.md` run-2 numbers do not match the recorded artifact

**Commit:** `a02b234` (same edit as WR-04)
**Applied fix:** The run table was regenerated from the current `probe-run1.json` and `probe.json` artifacts (peak 53/52, windows, thresholds, distances, durations), so the doc now matches the evidence.

## Skipped Issues

### IN-01: Splice queue materialises O(F²) pairs
**Reason:** Out of scope (Info). The queue is correct and F is small on current pins; a lazy adjacency rewrite is not a trivial same-edit change.
### IN-03: `generate-world` USAGE still claims features always come from the active pin
**Reason:** Out of scope (Info). A wording change only; left to avoid churn outside the CR/WR fixes.
### IN-04: Decision-record checker gaps
**Reason:** Out of scope (Info). Parsing the Overfill line and re-keying the pending allowance is a checker behaviour change, not a trivial edit.
### IN-06: `--pin` containment is enforced on the pin root, not on the files read beneath it
**Reason:** Out of scope (Info). Local-only impact; a realpath-per-file change in the pin read path deserves its own change.
### IN-07: BAKE_PROFILE mixes event counts into the millisecond timing table
**Reason:** Out of scope (Info). Renaming profile keys could affect consumers of the profile output; not a trivial same-edit change.

---

_Fixed: 2026-12-07T23:40:54+08:00_
_Fixer: OpenCode (gsd-code-fixer)_
_Iteration: 1_
