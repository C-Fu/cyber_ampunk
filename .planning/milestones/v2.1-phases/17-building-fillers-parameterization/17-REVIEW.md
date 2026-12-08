---
phase: 17-building-fillers-parameterization
reviewed: 2026-12-07T15:18:12Z
depth: standard
files_reviewed: 8
files_reviewed_list:
  - toolkit/lib/geo/rectify.js
  - toolkit/lib/generate-world.js
  - toolkit/lib/bake-extract.js
  - toolkit/index.js
  - toolkit/lib/verify.js
  - toolkit/test/buildings.test.js
  - toolkit/test/fixtures/buildings.js
  - tools/check-putrajaya-world.js
findings:
  critical: 1
  warning: 6
  info: 7
  total: 14
status: issues_found
---

# Phase 17: Building Fillers & Parameterization Proof - Code Review

**Reviewed:** 2026-12-07T15:18:12Z
**Depth:** standard
**Files Reviewed:** 8
**Status:** issues_found

## Summary

The decomposition/clearance core, the buildings stage, the `--pin` containment path, the dissolve heap rework and the drive-stop probe were read in full and traced through their edge cases (holes, caps, NaN, giant rings, stale heap entries, path escapes, marker vacuity). Several things I specifically attacked held up: non-finite coordinates are rejected at every ring entry point (`projectRing`, `openRing`, `clearancePieces`); `--pin` containment rejects `..`, junctions and cross-drive paths before any read (I created a junction to `C:\Windows` under `builds/` and it was rejected, then removed it); `path.join` (not `resolve`) is used for the pointer's pin name, so a drive-absolute pin name cannot reset the path; the hole-slab algorithm never fills hole area (it is conservative, not exact, for non-rectangular/tilted holes); the stale-entry version check in the splice heap is correct and the merge order is equivalent to the old restart scan.

The load-bearing defect is that the locked per-rect overfill rule is not met on the active pin, while every gate measures only the aggregate: 123 of 484 buildings emit rects with >15% overhang without having reached the per-building cap (216 rects, worst 70.1%), and one of those rects is emitted into `map.fillers`. The hole, ring-size and coverage-raster paths also remain unbounded, reopening the T-17-01 adversarial-polygon DoS the phase claims mitigated. The drive-stop probe records but does not gate its stop reading, and one of its markers is structurally unable to fail.

`tools/capture-putrajaya-still.js` and `package.json` were checked and are unchanged in this phase (not in the Phase 17 diff), so they are not listed as reviewed.

## Critical Issues

### CR-01: Per-rect overfill rule violated on the active pin (123 buildings, 216 rects), masked by the aggregate metric

**File:** `toolkit/lib/geo/rectify.js:430-432` (with `:404-406`)

**Evidence (source):**
```js
430:     if (!candidates.length) {
431:       emit(obb);
432:       continue;
```
`candidates` is empty when the balance guard rejects both axes, so the OBB is accepted even when `ratio > maxOverfill`, and unlike the `slots <= 1` path (`:405 if (!guard && ratio > maxOverfill) result.capReached = true;`) this accept records no cap reason. The locked must-have (`17-01-PLAN.md:15` and `:141`) is: "Every emitted rect has overfill ratio <= 0.15, or the per-building rect cap was reached" / fails_when "an emitted rect has overfill >0.15 without the cap being reached".

**Measured (reproduced with the same part loop as `buildBuildings`: `repairBuilding` -> project -> area-sort -> `decomposeFootprint({cap: remaining})`, on pin `2026-12-06T150400Z__pbf`):**
- 484 buildings with rects; **123 buildings / 216 rects** have `(w*d - covered)/(w*d) > 0.15` while `dec.capReached === false` (only 15 buildings reached the cap; 57 over-cap rects were excused).
- Worst: `w 37.75, d 7.93, covered 89.57` -> 70.1% overfill (osm_id 1249026193); the emitted map contains a row with the same dimensions (row 863, `w 37.75, d 7.93`).
- Example: osm_id 265385279, 1 rect, 21.4% overfill - emitted row `w 3.2, d 3.2` (10.24 m2) for an 8.06 m2 footprint.

**Impact:** filler boxes materially overhang their footprints (up to 3.3x the covered area), so the "faithfully occupying the extracted footprints" goal is not met for a quarter of the buildings; the overhanging area also feeds the clearance stage (more clipping/dropping, lower honest coverage). None of the gates can see it: `buildings.overfillPct` is area-weighted (9.62%), `17-SHAPE-DECISION.md:25` says "Overfill: PASS ... under the 15% cap" (the cap is per rect), `tools/check-putrajaya-world.js` only asserts `b.overfillPct <= 15`, and the fixture suite's uShape happens to split cleanly (its sliver has zero overfill), so `17-VERIFICATION.md` row 5 only proves the fixtures.

**Fix:** on no balanced candidate, split at the OBB centre on the longer axis (the iteration guard already bounds sliver chase) instead of accepting the overfill, e.g.:
```js
if (!candidates.length) {
  const ax = obb.w >= obb.d ? obb.ux : obb.vx, az = obb.w >= obb.d ? obb.uz : obb.vz;
  const mid = obb.cx * ax + obb.cz * az;
  const p1 = cleanRing(clipHalfPlane(piece, ax, az, mid, true));
  const p2 = cleanRing(clipHalfPlane(piece, ax, az, mid, false));
  if (absArea(p1) >= minArea && absArea(p2) >= minArea) { queue.push(p1, p2); continue; }
  result.overfillAccepted++;
  emit(obb);
  continue;
}
```
If accepting is intentional, record it (`overfillAccepted`) and change the must-have/decision record to say so. Either way, add a checker assertion that replays the per-building decomposition and requires `ratio <= 0.15` unless `capReached` (the aggregate percentage cannot enforce a per-rect rule).

## Warnings

### WR-01: Hole splitting is unbounded - adversarial pin with many holes hangs the generator (T-17-01 reopened)

**File:** `toolkit/lib/geo/rectify.js:323-352` (and the all-hole recheck at `:342-345`)

**Evidence:**
```js
325:     for (let hi = 0; hi < holeRings.length; hi++) {
...
329:         const left = clipHalfPlane(p, 1, 0, box.minX, false);
330:         const right = clipHalfPlane(p, 1, 0, box.maxX, true);
331:         const midX = clipHalfPlane(clipHalfPlane(p, 1, 0, box.minX, true), 1, 0, box.maxX, false);
332:         const bottom = clipHalfPlane(midX, 0, 1, box.minZ, false);
333:         const top = clipHalfPlane(midX, 0, 1, box.maxZ, true);
334:         for (const raw of [left, right, bottom, top]) {
...
342:           for (let hj = 0; hj < holeRings.length; hj++) {
```
There is no cap on hole count, on `pieces.length`, or on work. `repairBuilding` keeps arbitrarily many valid holes (it never compares holes to each other), so crafted pin data reaches this loop.

**Measured** (400x400 outer, 60x60 holes shifted 1 m apart, `decomposeFootprint` direct): 80 holes -> 240 ms, 160 -> 1.0 s, 320 -> 6.1 s (≈6x for 2x holes). It runs on every accepted OBB and for every building; thousands of holes reach minutes to hours.

**Impact:** denial of service on pin-controlled input, exactly the threat `17-01-PLAN.md:210` (T-17-01) claims to mitigate; the mitigation only bounds the split loop (`iterationGuard`), not hole processing.

**Fix:** cap holes per footprint and pieces per split (e.g., stop splitting when `pieces.length > 64` or `holeRings.length > 256`, keep the OBB-only path with a counted reason), and/or spatially index hole rings instead of testing every slab against every hole. Add a many-hole fixture to `buildings.test.js`.

### WR-02: Gigantic rings remain a DoS - O(h²) min-area OBB and an unbounded coverage raster

**File:** `toolkit/lib/geo/rectify.js:118-154` (`minAreaOBB`), `:220-256` (`unionCoverageGrid`)

**Evidence:** `minAreaOBB` loops every hull edge and projects every hull point (`:122 for (let i = 0; i < hull.length; i++)` containing `:131 for (const p of hull)`), i.e. O(h²), not the linear rotating-calipers the research names. `unionCoverageGrid` sizes its raster from the ring bbox with no cap:
```js
230:   const cols = Math.max(1, Math.ceil((maxX - minX) / cell));
231:   const rows = Math.max(1, Math.ceil((maxZ - minZ) / cell));
```
and then runs `pointInRing` (O(ring vertices)) per cell (`:241`), so cost is O(cells x vertices).

**Measured** (`decomposeFootprint` on convex n-vertex rings, r=30 m): n=2,000 -> 339 ms; 5,000 -> 1.1 s; 10,000 -> 5.3 s; 20,000 -> 19.9 s (quadratic). `unionCoverageGrid` alone (4-vertex ring): 1,000 m span (4M cells) -> 0.97 s; 2,000 m -> 2.5 s; 4,000 m -> 8.9 s. A 40 km bbox is ~15 min; a 100k-vertex ring is ~8 min in decomposition alone, before `repairBuilding`.

**Impact:** a crafted pin ring (`--pin` accepts any contained pin) hangs generation; the iteration guard bounds iteration count, not per-iteration cost.

**Fix:** implement true O(h) rotating calipers (or cap hull size with a counted skip); cap raster cells (`if (cols * rows > MAX_CELLS) return null` and fall back to analytic/perimeter coverage, or decimate the ring for point-in-ring tests) and surface a counted `coverageSkipped` instead of silently returning 0.

### WR-03: `bridgesExemptEdges` is counted per rect by the generator but once per edge by the checker

**File:** `toolkit/lib/generate-world.js:815` vs `tools/check-putrajaya-world.js:856-888`

**Evidence:** the generator accumulates inside the per-rect clearance loop:
```js
806:     for (const r of rects) {
...
815:       buildings.clearance.bridgesExemptEdges += cl.bridgesExemptEdges;
```
`clearancePieces` increments once per (rect, bridge edge) pair (`rectify.js:627-633`). The checker counts distinct edges near any rect:
```js
857:   let bridgeExempt = 0;
...
865:     let nearBridge = false;
...
877:         if (isBridge) {
878:           if (dmin <= pad + 1e-9) nearBridge = true;
...
884:     if (nearBridge) bridgeExempt++;
...
888:   if (side.bridgesExemptEdges !== bridgeExempt) errs.push(...)
```
The plan's intent is "bridges exempt and counted once per edge" (`17-01-PLAN.md:174`). It passes today only because no bridge is near any filler (`bridgesExemptEdges: 0` in the sidecar).

**Impact:** on any world where one bridge edge neighbours two or more filler rects, the generator writes 2+ while the checker counts 1 -> the clearance section fails spuriously; the sidecar field also does not mean what the plan says.

**Fix:** have `clearancePieces` return the set of exempt edge indices (or accept edge ids) and union them in `buildBuildings` so the sidecar is a distinct-edge count, matching the checker and the plan.

### WR-04: Drive-stop PASS does not gate the stop reading or final speed - a transient slowdown passes

**File:** `toolkit/lib/verify.js:1380-1395`, `:1440-1445`, `:1460-1465`

**Evidence:** `stopDetected` is set from two consecutive samples below `max(2, 10% peak)` within 40 m:
```js
1380:     if (peak !== null && peak >= APPROACH_KMH && idx > peakIdx) {
1381:       const stopLimit = Math.max(STOP_KMH_FLOOR, STOP_FRACTION * peak);
1382:       const tail = probe.samples.slice(-2);
1383:       if (tail.length === 2 && tail.every(...) && ...) {
1384:         if (dist <= STOP_NEAR_TARGET_M) {
1385:           stopDetected = true;
```
but the verdict only uses `markers.speedCollapsed = stopDetected` and `markers.stoppedNearTarget = stopDetected && ...` (`:1462-1463`). `probe.stopKmh` (the documented "locked stop reading", `:1440-1442`) and `probe.finalSpeedKmh` (`:1444-1445`) are recorded and never asserted. A car that dips below the threshold for two samples (cornering, brushing a different collider) and then rebounds still PASSes; `stoppedNearTarget` is by construction identical to `speedCollapsed` (the stop is only set when `dist <= 40`).

**Impact:** false PASS risk for the phase's only in-build collider proof; the "two-run stability gate" documented in `17-DRIVE-STOP.md:39` is also not implemented anywhere, so a single run verdict cannot enforce it. The scenario also never asserts page errors (the `collector` argument at `:1130` is unused, unlike every other scenario's `noPageErrors` marker).

**Fix:** add `markers.stopReadingLow = probe.stopKmh !== null && probe.stopKmh <= probe.thresholds.stopKmh`, `markers.finalSpeedLow = probe.finalSpeedKmh !== null && probe.finalSpeedKmh <= probe.thresholds.stopKmh`, assert `collector.pageErrors.length === 0`, and implement (or explicitly drop) the two-run stability comparison. Consider also requiring `probe.minDistM` to be close to the target half-diagonal rather than the loose 60 m.

### WR-05: `fPressesAfterHud` can never be non-zero - the marker is vacuous

**File:** `toolkit/lib/verify.js:1259-1265`

**Evidence:**
```js
1259:   for (let i = 0; i < 10 && !hud.visible; i++) {
1260:     if (hud.exists && hud.visible) { probe.fPressesAfterHud += 1; break; }
1261:     await page.keyboard.press('f');
```
The guard at 1260 is unreachable: the loop condition already requires `!hud.visible`, and `hud` cannot change between the condition and the guard. `markers.fPressesAfterHudZero` (`:1459`) is therefore always true, yet `17-04-PLAN.md:191` (T-17-08) cites `fPressesAfterHud === 0` as mitigation evidence.

**Impact:** a tautological evidence field; the real protection is the loop condition, which the recorded marker does not actually test. A future edit that presses F while visible would not be caught by this counter.

**Fix:** re-read `inCarState()` immediately before every F press and count/abort if visible, or remove the counter and assert `probe.hud.visibleAtEntry === true` (as the recorded runs actually were: 0 F presses).

### WR-06: Overlay/deploy identity cross-check is recorded but never asserted

**File:** `toolkit/lib/verify.js:1108-1125`, `:1186`

**Evidence:** `loadDriveStopTarget` builds `identity.overlay.agrees` and its own comment says "a stale deploy must not silently aim at the wrong row":
```js
1121:         agrees: !!(oTarget && oTarget.row === target.row && oSpawn && Math.hypot(...) < 0.01),
```
but `probe.target = loaded.identity` (`:1186`) and no marker or error consumes `agrees`. The overlay paths are also CWD-relative (`:1110-1111`).

**Impact:** a stale `builds/putrajaya_test` deploy silently aims the probe at a different row; the only identity anchor in the drive-stop proof is informational.

**Fix:** add `markers.overlayAgrees = world !== 'putrajaya_test' || !!(loaded.identity.overlay && loaded.identity.overlay.agrees)` and resolve the overlay paths from the repo root.

## Info

### IN-01: Splice queue materialises O(F²) pairs (memory regression vs the restart scan)

**File:** `toolkit/lib/bake-extract.js:705-709` (and re-push at `:725-729`)

**Issue:** the ordered queue is seeded with every pair and re-pushes all pairs involving a merged polygon; peak memory is O(F²) `[id, ver, id, ver]` arrays where the old restart scan was O(1) memory. Correctness is fine (I verified the version checks at `:713-716` make stale entries harmless and the merge order equivalent to the restart scan), and F is small on the current pins, but a dissolve group with thousands of fragments (adversarial MVT/pin with one osm_id repeated) can exhaust memory.
**Fix:** enumerate pairs lazily (e.g., per-polygon adjacency plus a dirty set) if F can grow.

### IN-02: Dead `origArea` and a stale comment after the fraction rule was retired

**File:** `toolkit/lib/geo/rectify.js:591`, `:611`

**Issue:** the header still says "drops pieces under minArea or under minFrac of the original" (`:591`) although the rule was removed (`:595-597`), and `:611 const origArea = absArea(ring);` is never used.
**Fix:** delete `origArea` and update the comment to the current drop causes (area/recheck/iteration/cap).

### IN-03: `generate-world` USAGE still claims features always come from the active pin

**File:** `toolkit/lib/generate-world.js:864-865`

**Issue:** "Features and water always come from the active pin" contradicts the new `--pin` source (`:963-974`).
**Fix:** document `--pin <extract-root|pin-dir>` in the usage text.

### IN-04: Decision-record checker gaps

**File:** `tools/check-putrajaya-world.js:892-925`

**Issue:** the checker never parses the `Overfill: <n>%` line and compares it with the sidecar (only rects/coverage/budget are cross-checked), and the PENDING allowance hinges on the exact stale string `Lock: pending runtime evidence (17-04)` (`:916`) - updating that line to reflect the actual no-lock state would fail the gate.
**Fix:** parse and compare Overfill to `sidecar.buildings.overfillPct`; key the pending allowance on the criterion status, not on a stale sentence.

### IN-05: `17-DRIVE-STOP.md` run-2 numbers do not match the recorded artifact

**File:** `.planning/phases/17-building-fillers-parameterization/17-DRIVE-STOP.md:44-56` vs `builds/17-drive-stop/probe.json`

**Issue:** the doc records peak 110, stop window `0,0,0,0,0,0,0`, duration 49.7 s, min distance 10.20, stop distance 10.23 and threshold 11; `probe.json` says peak 116, window `[1,4,0,0,0,0,0]`, driveMs 19,701 (19.7 s), minDist 8.62, stopDist 9.04, threshold 11.6. The artifact was evidently overwritten after the doc was written (both still PASS with median stop 0).
**Fix:** regenerate the doc from the current artifacts, or keep both runs immutable (`probe-run1.json`, `probe-run2.json`) and cite them.

### IN-06: `--pin` containment is enforced on the pin root, not on the files read beneath it

**File:** `toolkit/lib/generate-world.js:49-74`, `:963-974`

**Issue:** `insideRepo` realpath-resolves the pin root and `active.json` (junction/case/cross-drive handling verified: a junction to `C:\Windows` under `builds/` is rejected), but `manifest.json`/`features.geojson` are read by joined path without a realpath check, so a symlinked child file under a contained pin can still read outside the repo. Local-only impact.
**Fix:** realpath each file before reading (or read via the canonical pin dir), and reject if it leaves the repo.

### IN-07: BAKE_PROFILE mixes event counts into the millisecond timing table

**File:** `toolkit/lib/bake-extract.js:732`

**Issue:** `prof.add(\`splice.${k}\`, v)` stores counts (`pairPops`, `matchesTotal`, ...) in the same map as timings, so `bake-profile` prints numbers that are not milliseconds.
**Fix:** keep counts under a separate key or prefix them with `count.`.

---

_Reviewed: 2026-12-07T15:18:12Z_
_Reviewer: OpenCode (gsd-code-reviewer)_
_Depth: standard_
