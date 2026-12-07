# Phase 17 Shape Decision: Building Fillers

**Recorded:** 2026-12-07
**Pin:** `2026-12-06T150400Z__pbf` (485 building footprints, 95.7% default heights)
**Probe:** `node toolkit/index.js generate-world --from-pin --out builds/17-probe/maps/putrajaya_test` → `builds/17-probe/generation-record.json`

This is the recorded go/no-go for the building shape. Fillers are the default; the merged-prism spike runs only on a recorded fail.

Chosen shape: fillers

Census: 485 footprints; heights 95.7% fallback (7 measured, 14 levels, 464 default)
Ampang filler census: 3148; Budget (2x): 6296
Measured rects: 1028
Aggregate coverage: 96.78%
Overfill: 9.62%
Triangle/draw estimate: ~11.4k triangles, 1 instanced draw
Colliders: engine-derived from the same stride-7 rows; one merged proxy mesh
Merged-prism spike: NOT RUN (no criterion recorded FAIL)
Lock: pending runtime evidence (17-04)

## Criteria

- Budget: PASS - 1028 rects measured against the 6296 budget (2x the 3148 Ampang filler census), 16% of budget.
- Coverage: PASS - 96.78% aggregate union coverage on a 0.5 m grid (area-weighted, post-clearance) clears the 95% bar.
- Overfill: PASS - 9.62% area-weighted rect overhang at decomposition, under the 15% cap.
- Loader/kit: PASS - stride-7 fillers parse through the unchanged `tools/schemas/map-schema.js`; zero kit assets were added, so the kit singleton contract is untouched.
- Collider: PASS - every emitted row carries finite positive width/depth/height and a yaw; the engine derives each collider from the same stride-7 row and merges them into one proxy mesh; the in-build drive-stop confirmation lands in 17-04.
- Visual: PENDING-EVIDENCE - source: `17-DRIVE-STOP.md` boulevard chase-cam screenshot. 17-04 T3 replaces this with measured PASS or FAIL.
- Perf: PENDING-EVIDENCE - source: `17-DRIVE-STOP.md` `verify --scenario perf` readings. 17-04 T3 replaces this with measured PASS or FAIL.

Sub-85% buildings: 14 (sidecar `buildings.lowCoverage`) - they ship their rects and are counted, honesty over silent drop.

## Runtime verdict rule

17-04 T3 replaces the Visual and Perf rows with measured PASS or FAIL. A FAIL arms the merged-prism spike, which must then pass loader, triangle/draw-call and collider-agreement probes before adoption. The one-way lock is recorded only after those verdicts; this record does not lock.
