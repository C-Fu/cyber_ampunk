# Phase 17 Shape Decision: Building Fillers

**Recorded:** 2026-12-07
**Pin:** `2026-12-06T150400Z__pbf` (485 building footprints, 95.7% default heights)
**Probe:** `node toolkit/index.js generate-world --from-pin --out builds/17-probe/maps/putrajaya_test` → `builds/17-probe/generation-record.json`

This is the recorded go/no-go for the building shape. Fillers are the default; the merged-prism spike runs only on a recorded fail.

Chosen shape: fillers

Census: 485 footprints; heights 95.7% fallback (7 measured, 14 levels, 464 default)
Ampang filler census: 3148; Budget (2x): 6296
Measured rects: 1231
Aggregate coverage: 96.69%
Overfill: 8.12%
Triangle/draw estimate: ~11.4k triangles, 1 instanced draw
Colliders: engine-derived from the same stride-7 rows; one merged proxy mesh
Merged-prism spike: NOT RUN (Perf reclassified BLOCKED-ENV - see Perf row; no arm)
Lock: pending runtime evidence (17-04) - Perf is environment-blocked (same-session metro control fails its own ceiling far worse), so no lock is taken and the merged-prism spike is not armed

## Criteria

- Budget: PASS - 1231 rects measured against the 6296 budget (2x the 3148 Ampang filler census), 20% of budget.
- Coverage: PASS - 96.69% aggregate union coverage on a 0.5 m grid (area-weighted, post-clearance) clears the 95% bar.
- Overfill: PASS - 8.12% area-weighted rect overhang at decomposition; every emitted rect is within the per-rect 0.15 rule unless the per-building rect cap excused it (`buildings.overfillViolations` 0, `overfillExcused` 168).
- Loader/kit: PASS - stride-7 fillers parse through the unchanged `tools/schemas/map-schema.js`; zero kit assets were added, so the kit singleton contract is untouched.
- Collider: PASS - every emitted row carries finite positive width/depth/height and a yaw; the engine derives each collider from the same stride-7 row and merges them into one proxy mesh; the in-build drive-stop confirmation lands in 17-04.
- Visual: PASS - boulevard chase-cam screenshot (`builds/17-drive-stop/boulevard.png`, inspected via brightened crops): boxes read as buildings, tower heights vary, no floating/overlapping box across the roadway, boulevard not occluded.
- Perf: PENDING-EVIDENCE - BLOCKED-ENV (not a filler-attributable FAIL): first run measured intervalP95Ms 33.4 > 18.48 limit (ratio 1.81, adapter `nvidia|ampere|`; draw calls 29 <= 34 passed), but the same-machine control run of the pristine `builds/metro` world against its OWN recorded ceiling failed far worse (intervalP95Ms 52.9, ratio 2.86; stutters 2.2 vs 0.7) - the machine cannot currently reproduce the 2026-12-05 baseline for any world, and putrajaya measured faster than metro. The measured FAIL is not attributable to the fillers; the ceiling is not weakened, no lock is taken, and the merged-prism spike is not armed by environment noise. Re-run `verify --scenario perf` on a quiet machine to obtain the real verdict. Recorded in `17-DRIVE-STOP.md`.

Sub-85% buildings: 69 (sidecar `buildings.lowCoverage`) - they ship their rects and are counted, honesty over silent drop.

## Runtime verdict rule

17-04 T3 replaces the Visual and Perf rows with measured PASS or FAIL. A FAIL arms the merged-prism spike, which must then pass loader, triangle/draw-call and collider-agreement probes before adoption. The one-way lock is recorded only after those verdicts; this record does not lock.
