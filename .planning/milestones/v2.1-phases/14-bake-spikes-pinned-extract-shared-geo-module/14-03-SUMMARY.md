---
phase: 14-bake-spikes-pinned-extract-shared-geo-module
plan: 03
subsystem: bake-extract
tags: [stitch-splice, artifact-scan, pbf-osmium, fail-closed, pinned-extract]
requires: ["14-02"]
provides:
  - toolkit/lib/bake-extract.js full dissolve (exact + containment dedupe, seam splice, road chaining), four-detector scanArtifacts, PBF/osmium leg (runOsmiumLeg/mapOsmiumFeatures/obtainPbfFeatures), in-verb scan switch, fail-closed validity thresholds
  - toolkit/index.js --pbf-geojson/--pbf-file value flags (--force-pbf boolean)
  - .planning/phases/14-bake-spikes-pinned-extract-shared-geo-module/14-artifact-scan.json (recorded tile scan + live prerequisites)
  - tools/fixtures/geo/pbf-window.geojson + tools/fixtures/geo/dropped-over-threshold.json + extended split-building.json
  - Active PBF pin 2026-12-06T095124Z__pbf (buildings 485, roads 1442, water 4) with tile scan embedded as manifest.scan
affects: [14-04 census+widths+heights lock, 14-05 final pin, phase-15 viewer, phase-16 generator]
tech-stack:
  added: []
  patterns: ["canonical ring hash exact dedupe then containment dedupe then maximal-seam splice with self-intersection rejection", "road endpoint chaining within 1.5 m, residue counted residualSplits", "pre-clip four-detector scan vs 1% tolerance deciding whole-window path", "osmium fixed-arg spawnSync leg with -a id,type, closed-way Polygon conversion, polygon-preferred duplicate collapse, shared bakeFromFeatures tail", "validity droppedPct >2 fails closed before pin creation, 0.5-2 warn band with COVERAGE banner, --redecode bypasses the bake gate"]
key-files:
  created:
    - .planning/phases/14-bake-spikes-pinned-extract-shared-geo-module/14-artifact-scan.json
    - tools/fixtures/geo/pbf-window.geojson
    - tools/fixtures/geo/dropped-over-threshold.json
    - mods/putrajaya_test/extract/2026-12-06T095124Z__pbf/manifest.json
    - mods/putrajaya_test/extract/2026-12-06T095124Z__pbf/features.geojson
    - mods/putrajaya_test/extract/2026-12-06T095124Z__pbf/raw/window.geojson
  modified:
    - toolkit/lib/bake-extract.js
    - toolkit/index.js
    - tools/check-bake-extract.js
    - tools/fixtures/geo/split-building.json
    - mods/putrajaya_test/extract/active.json
    - mods/putrajaya_test/extract/2026-12-06T092842Z_20261122_124456_pt_mvt/ (T1 re-bake pin by new dissolve)
decisions:
  - "Live window switched whole-window to PBF: tile scan affectedPct 14.0361 (699/4980) exceeds the pre-recorded 1% tolerance, perDetector straightCut 17, sliver 2, duplicate 615, truncated 352; manifest.pathTaken pbf embeds the tile scan"
  - "Osmium prerequisite resolution is osmium (version 1.19.1 via conda-forge/micromamba after winget and Chocolatey misses); Geofabrik PBF 254374271 bytes downloaded to system-temp scratch outside the repo and recorded with explicit pbfFilePath"
  - "PBF pin validity after safeguards: dropped 2/487 buildings = 0.4107% (below the 0.5% warn band, no warnings); the T1 MVT pin by the new dissolve recorded dropped 2/27 = 7.407% as tracer did"
  - "manifest.scan strips containmentRemoved (206 on the live tile scan); it is recorded only in 14-artifact-scan.json, while the success payload scan carries the full object"
  - "PBF-leg tile fields are present as empty strings (tilejsonVersion, tileVersionSegment, tileUrlTemplate, tilejsonUrl), so the PBF pin name segment renders as 2026-12-06T095124Z__pbf"
duration: "~45 min"
completed: 2026-12-06
---

# Phase 14 Plan 03: Stitch Safeguards, Artifact Scan & PBF Fallback Summary

Full MVT stitch safeguards plus the pre-registered boundary-artifact scan proved the tile path unfit for this window (14.0361% affected) and switched the whole Putrajaya window in one invocation to the Geofabrik PBF/osmium leg — active pin `2026-12-06T095124Z__pbf` (485 buildings, 1442 roads) with the triggering tile scan embedded, fail-closed validity thresholds enforced, and `check-bake-extract` PASS across all 16 checks.

## Scan outcome (the recorded decision)

- **pathDecision / pathTaken:** `pbf` (whole-window switch, no per-feature mixing)
- **affectedPct:** 14.0361 (699 affected of 4980 dissolved buildings+roads pre-clip across the 12 fetched tiles; tolerancePct 1)
- **perDetector:** straightCut 17, sliver 2, duplicate 615, truncated 352
- **Stitch counters (tile dissolve):** stitched 1012, residualSplits 398, duplicatesRemoved 240 (exact + containment), containmentRemoved 206 (artifact subcount only), polygonRoadsNormalized 58
- **Recorded artifact:** `.planning/phases/14-bake-spikes-pinned-extract-shared-geo-module/14-artifact-scan.json` matches active `manifest.scan` on affectedPct/pathDecision; prerequisites `{osmiumVersion: "osmium version 1.19.1", pbfFilePath: "C:\\Users\\C-Fu\\AppData\\Local\\Temp\\opencode\\bake14-pbf\\malaysia-singapore-brunei-latest.osm.pbf", pbfFileBytes: 254374271, resolution: "osmium"}` plus a `why` explaining the switch.
- **Dropped % after safeguards:** active PBF pin dropped 2/487 = **0.4107%** (osm_ids 371135435, 610066995; below warn band). For contrast the T1 MVT re-bake pin kept the tracer's 2/27 = 7.407% dropped, which under the new gate would fail closed — the measured reason the PBF leg matters here.

## What was built

- **Task 1 — full dissolve** (`2017623`): `dissolveFragments` replaced with grouped Map processing — exact ring dedupe by canonical hash (7dp, rotated, both windings), containment dedupe via point-in-polygon (counted in `containmentRemoved`, accumulated into `duplicatesRemoved`), seam splice of fragment pairs sharing ≥2 vertices within 1.5 m on a common `tileLon(x)`/`tileLat(y)` line (shared-edge line fallback for tile-less fixture ingress), excising cut edges, counting `stitched` per merge with residue as MultiPolygon `residualSplits`; roads chain end-to-end within 1.5 m (`stitched` per join), orphan residue stays MultiLineString counted `residualSplits`, polygon roads normalized via exterior ring. Fixture `split-building.json` extended with rotated/reversed exact duplicate, containment ring, ~1 m offset road join and orphan road part. Live window re-baked **inside the task** with the new dissolve (pin `2026-12-06T092842Z_20261122_124456_pt_mvt`; tracer pin untouched) before the check's live redecode parity ran.
- **Task 2 — four-detector scan** (`88f5559`): `scanArtifacts(dissolvedFeatures, fetchTiles, ctx)` wired between dissolve and clip in the shared tail — straightCut (≥10 m edge on a tile line within 1.5 m; road endpoint variant excluding bbox edges), sliver (<2 m² with maxEdge >10 m, or perimeter²/(4π·area) >25), duplicate (post-dedupe overlapping bboxes or same osm_id twice in one tile, via dissolve source-tile tracking), truncated (<4-point/unclosed/zero-area rings, <2-point lines, same-id endpoint gaps >1.5 m). `manifest.scan` is the single scan object minus `containmentRemoved`; the success payload carries the full scan. Over-tolerance tile-path bakes fail stage `fetch` with the full scan in the error payload. Synthetic-only proof in this task (real tileLon straight-cut, hairline sliver, overlapping duplicate pair, single-point truncated road; affected = 4 distinct dissolved features); no live bake and no artifact file in T2.
- **Task 3 — PBF leg, thresholds, live bake** (`5bf8237`): `obtainPbfFeatures` (--pbf-geojson fixture ingress verbatim bytes, or osmium shell-out), `runOsmiumLeg` (spawnSync `osmium --version` probe with `winget install osmium-tool.osmium` hint, `osmium extract -b`, `osmium tags-filter w/highway w/building w/natural=water`, `osmium export --output-format=geojson -a id,type`, fixed arg arrays, scratch cleanup in finally), `mapOsmiumFeatures` (*_link → parent class, oneway/tunnel/bridge/layer tags, raw height/levels preserved for the resolver, natural=water), all feeding the shared `bakeFromFeatures` tail so PBF pins emit the identical frozen schema (`tiles: []`, `pbfArtifact {file, bytes, sha256}` over stored `raw/window.geojson`, `source: geofabrik-osmium-pbf`). In-verb switch: bakeExtract pre-scans dissolved tile features and continues in the same invocation into the PBF leg, embedding the tile scan as `manifest.scan`; the stage-fetch-with-scan failure remains only for genuinely unavailable prerequisites. Validity stage fails closed (`droppedPct > 2`, stage validity, no pin tmp created) and warns in [0.5, 2] with a COVERAGE threshold banner; `droppedIdsSample` capped at 100. Fixtures `pbf-window.geojson` (height 18 / levels 4 / untagged / junk-height buildings, oneway primary, service, motorway_link, water) and `dropped-over-threshold.json` (20 buildings/2 bowtie = 10%; 100/1 = 1% warn) prove schema identity, fail-closed no-pin, and warn-band pin.

## Verification (commands actually run)

- Task 1: live re-bake exit 0 (pin above; duplicatesRemoved 240, stitched 1012, residualSplits 398, dropped 2/27); `node tools/check-bake-extract.js` → exit 0 PASS with `dissolve-stitch` (one spliced 990001, no seam edge >10 m, duplicatesRemoved ≥2, stitched ≥1, orphan in residualSplits, ~1 m road join chained).
- Task 2: `node tools/check-bake-extract.js` → exit 0 PASS with `scan-detectors` (each perDetector ≥1, affected = denominator = 4, over-tolerance payload scan affectedPct >1/pathDecision pbf/tolerancePct 1, dissolve→scan→clip source order, no live bake, no artifact required yet).
- Task 3 prerequisites: `osmium --version` probe absent → `winget install --id osmium-tool.osmium -e` exit -1978335212 "No package found matching input criteria" (also exact recorded form); `choco install osmium` exit 1 package not found; micromamba bootstrap + `micromamba create -c conda-forge osmium-tool` succeeded; re-probe `osmium version 1.19.1`. Geofabrik download via `curl -O` exit 0, actual bytes 254374271.
- Task 3 live decision bake: first attempt failed validity droppedPct 100 (mapping bug, see Deviations); after the mapping fix, exit 0, pin `2026-12-06T095124Z__pbf`, featuresSha256 `bdbf1249713405da64a1a3cb5fcd0dea032732671f1cb4fc593dcfcd51839e7f`, redecode of the fixture smoke pin also exit 0.
- Task 3 final: `node tools/check-bake-extract.js` → exit 0 PASS, all 16 checks (`verb-args, synthetic-bake, synthetic-grouping, dissolve-stitch, scan-detectors, pbf-fixture, validity-thresholds, manifest-fields, no-overwrite, tile-sha256-recompute, active-pointer, redecode-parity, attribution, coverage-from-counts, artifact-scan, offline-scan`); regressions `check-cli-contract` PASS, `check-geo-module` PASS. Pre-commit capture check reported 333/333 unmutated on every commit.

Requirements addressed: BAKE-02 (dissolve per osm_id, clip only after stitch, four-detector scan vs pre-recorded 1% with whole-window PBF switch recorded in manifest), BAKE-03 counts object (dissolve/scan counters published; final census lock remains 14-04/14-05 scope), GEO-05 bake integration (repair/drop counts, fail closed >2% with no pin, warn band 0.5–2%).

## Commits

- `2017623` feat(14-03): full dissolve with dedupe, containment, seam splice, road chaining
- `88f5559` feat(14-03): four-detector artifact scan wired pre-clip with synthetic proof
- `5bf8237` feat(14-03): PBF/osmium fallback leg, fail-closed thresholds, live pbf pin

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Splice chose adjacent matched pairs and created bowties counted as validity drops**
- **Found during:** task 1 live re-bake (dropped rose 2 → 5, buildings 25 → 22)
- **Issue:** first-match splice pairs along a long tile cut excised sub-edges instead of the maximal seam, producing self-intersecting rings that validity then dropped — misattributing splice failures to validity, against the plan's stage-attribution rule.
- **Fix:** score every candidate splice by total seam-chain length and keep the maximal seam; reject splices whose merged shell `classifyRing` reports self-intersecting/degenerate (they stay residual splits). Live dropped returned to the tracer's 2/27.
- **Files modified:** toolkit/lib/bake-extract.js
- **Commit:** `2017623`

**2. [Rule 1 - Bug] Real osmium GeoJSON export shape broke PBF mapping (no ids, closed ways as LineStrings, duplicate polygon reps)**
- **Found during:** task 3 first live decision bake (stage validity, droppedPct 100.000, no pin)
- **Issue:** measured live export carries no ids (every feature mapped to osm_id 0, collapsing all buildings into one group), closed building ways arrive as closed LineStrings (ignored by polygon dissolve / degenerate in validity), and each closed way is emitted twice (LineString + MultiPolygon).
- **Fix:** export with `-a id,type` so `@id`/`@type` are present; convert closed LineString rings to Polygons for buildings/water; skip Point geometries; dedupe mapped features by (kind, @type, osm_id) preferring the polygon representation. Re-test on the real exported window via fixture ingress gave buildings 485 / dropped 2 (0.41%) before the successful live re-bake.
- **Files modified:** toolkit/lib/bake-extract.js
- **Commit:** `5bf8237`

**3. [Rule 3 - Blocking] Documented osmium install paths unavailable on this machine; used conda-forge via micromamba**
- **Found during:** task 3 live prerequisites
- **Issue:** `winget install osmium-tool.osmium` (recorded path) → "No package found matching input criteria" (exit -1978335212; winget search finds only unrelated msstore entries); `choco install osmium` → package not found; latest osmium-tool GitHub release v1.19.0 ships no Windows asset.
- **Fix:** bootstrapped micromamba (win-64, temp scratch outside repo) and installed `osmium-tool 1.19.1` from conda-forge (the osmcode.org-documented Windows route) into a user-local temp env, PATH-prepended for the live bake; install failure/success recorded verbatim in the artifact prerequisites `installNotes`. The verb's recorded hint remains `winget install osmium-tool.osmium` per plan.
- **Files modified:** none in repo (temp env only); recorded in 14-artifact-scan.json
- **Commit:** `5bf8237` (artifact)

Interpretation choices inside plan latitude (recorded for 14-04/14-05 consumers):

- `--redecode` passes `enforceValidityThresholds: false`: parity re-derives features from stored bytes without re-judging the bake gate, so a stored pin remains hash-checkable.
- `bakeFromFeatures` over-tolerance fetch-failure applies on the tile-path simulation (`pathTaken: 'mvt'`, no PBF input supplied); the fixture/PBF ingress itself is the supplied-input leg and records its scan without failing.
- Seam splice accepts the shared-edge line through the two matched vertices as a fallback candidate when tile lines do not qualify (fixture ingress has no tile provenance); the tileLon/tileLat lines remain the primary candidates and drive the live path and the scan detector.

## Known Stubs

None. TODO/FIXME/placeholder scan over toolkit/lib/bake-extract.js and tools/check-bake-extract.js: no matches. (Plan-specified carry-overs untouched by this plan: manifest `widthTable {}` and `heightResolver.lockedFrom census-pending` remain 14-04 scope.)

## Threat Flags

None — no surface beyond the plan threat model: osmium invoked with fixed spawnSync arg arrays and exported bytes hashed into `pbfArtifact.sha256` (T-14-11), grouping stays Map + null-prototype props (T-14-09), splice/containment bounded to same-osm_id proximity pairs (T-14-10), tile gunzip guards unchanged (T-14-08).

## Self-Check: PASSED

Verified on disk after writing this summary: toolkit/lib/bake-extract.js, toolkit/index.js, tools/check-bake-extract.js, all three geo fixtures, 14-artifact-scan.json, active.json pointing at `2026-12-06T095124Z__pbf` with manifest/features/COVERAGE/ATTRIBUTION/tiles/raw/window.geojson present, and the T1 MVT pin dir still present; commits `2017623`, `88f5559`, `5bf8237` verified in `git log`; no unintended deletions; working tree clean except this SUMMARY (committed with it). STATE.md/ROADMAP.md untouched (orchestrator-owned).
