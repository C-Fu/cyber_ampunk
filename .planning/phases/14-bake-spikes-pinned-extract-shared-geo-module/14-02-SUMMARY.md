---
phase: 14-bake-spikes-pinned-extract-shared-geo-module
plan: 02
subsystem: bake-extract
tags: [pinned-extract, openfreemap, mvt-decode, redecode, spike]
requires: ["14-01"]
provides:
  - toolkit/lib/bake-extract.js (bakeExtract + bakeFromFeatures + USAGE; fetch/decode/dissolve/scan/clip/validity/heights/write stages, offline --redecode)
  - toolkit/index.js bake-extract verb registration + --center/--bbox/--redecode value flags
  - mods/putrajaya_test/extract/active.json + first live dated pin 2026-12-06T090606Z_20261122_124456_pt_mvt (manifest/features/COVERAGE/ATTRIBUTION/tiles/raw)
  - tools/check-bake-extract.js (BAKE-01/04/05 integration gate) + tools/fixtures/geo/split-building.json
  - 14-SPIKE-NOTES.md (live tile/service/name-probe/height evidence)
affects: [14-03 scan+splice+fallback, 14-04 census+widths+heights lock, 14-05 final pin, phase-15 viewer, phase-16 generator]
tech-stack:
  added: []
  patterns: ["TileJSON-first fetch with fixed host assert, per-tile byte guards and magic-gated gunzip", "dynamic ESM import confined to the bake verb decode stage", "osm_id dissolve (exact-ring dedupe) then clip-after-group", "sibling tmp pin dir + rename, active.json flipped last, never overwrite", "offline --redecode hash parity over stored raw bytes"]
key-files:
  created:
    - toolkit/lib/bake-extract.js
    - tools/check-bake-extract.js
    - tools/fixtures/geo/split-building.json
    - .planning/phases/14-bake-spikes-pinned-extract-shared-geo-module/14-SPIKE-NOTES.md
    - mods/putrajaya_test/extract/active.json
    - mods/putrajaya_test/extract/2026-12-06T090606Z_20261122_124456_pt_mvt/manifest.json
    - mods/putrajaya_test/extract/2026-12-06T090606Z_20261122_124456_pt_mvt/features.geojson
    - mods/putrajaya_test/extract/2026-12-06T090606Z_20261122_124456_pt_mvt/COVERAGE.md
    - mods/putrajaya_test/extract/2026-12-06T090606Z_20261122_124456_pt_mvt/ATTRIBUTION.md
    - mods/putrajaya_test/extract/2026-12-06T090606Z_20261122_124456_pt_mvt/tiles.json
    - mods/putrajaya_test/extract/2026-12-06T090606Z_20261122_124456_pt_mvt/raw/14/{x}/{y}.pbf (12 tiles)
  modified:
    - toolkit/index.js
    - package.json
decisions:
  - "Final spike centre stands at 2.934000,101.681000 (nearest road vertex 27.1 m via toGame; no nudge)"
  - "Road name stays null in the pinned extract: transportation_name id overlap is only 16/149 ids on the centre tile, so no trivial id join exists (spatial join deferred)"
  - "Parking-aisle discriminator is the exact observed service value parking_aisle (243 decoded features)"
  - "Tracer scan always reports affectedPct 0 / pathDecision mvt and widthTable {} with heightResolver.lockedFrom census-pending, per plan; detectors land in 14-03, widths/heights lock in 14-04"
duration: "~9 min"
completed: 2026-12-06
---

# Phase 14 Plan 02: Bake Spikes Tracer Summary

Production-shaped thin bake path — TileJSON fetch, MVT decode, osm_id dissolve, clip-after-stitch, validity, heights — proven end to end by one live 12-tile Putrajaya pin (`2026-12-06T090606Z_20261122_124456_pt_mvt`) with offline `--redecode` hash parity and the `check-bake-extract` gate PASS.

## What was built

- **`toolkit/lib/bake-extract.js`** (exports `bakeExtract`, `bakeFromFeatures`, `USAGE`): purpose header confines network to this verb; stages `fetch → decode → dissolve → scan → clip → validity → heights → write`. Fetch uses the fixed TileJSON URL with the bake UA, requires `{z}/{x}/{y}` tokens, asserts hostname `tiles.openfreemap.org`, records `tilejsonVersion` and `tileVersionSegment` separately, fetches `tileRangeForBbox(bbox, 14, 1)` with a 4-wide semaphore, enforces per-tile 1024..10485760 byte guards, and gunzips only on 1f 8b magic (`maxOutputLength 52428800`). Decode dynamic-imports the ESM MVT packages inside the async decode function only. Dissolve groups by Map keyed `layer:osm_id` with null-prototype prop copies: buildings collapse exact-duplicate rings by canonical hash (7dp, rotated, both windings) into one Polygon/MultiPolygon per id, roads concatenate into one MultiLineString per id (polygon roads normalized via exterior ring), water passes through. Clip runs after grouping against the exact bbox; validity calls `repairBuilding` per building; heights calls `resolveHeight` and increments exactly its returned bucket. Frozen property order/fields, `(layerRank, osm_id)` sort, 7dp rounding. Write builds a sibling tmp pin dir, refuses existing pins before rename, renames, then flips `active.json {pin, manifestSha256}` last. `--redecode` resolves extract-root or pin-dir forms inside repo containment and recomputes `featuresSha256` from stored raw bytes with zero network.
- **`toolkit/index.js`**: `verbs['bake-extract']` registered; `--center`, `--bbox`, `--redecode` added to `FLAGS_WITH_VALUE` (`--out` not duplicated).
- **First live pin** `2026-12-06T090606Z_20261122_124456_pt_mvt`: 12 tiles (x 12818..12821 × y 8057..8059), 26,830..108,391 bytes each, tileVersionSegment `20261122_124456_pt`, tilejsonVersion `3.16.0`, centre 2.934/101.681, bboxM 2400×2000. Census: buildings 25 (tileCertain 22, tileSuspectDefault5m 3), roads 761 (drivable 695), water 10; roundabouts 8 (closed-ring-proxy), oneway 668, tunnels 15, bridges 26; validity dropped 2/27 (7.407%, osm_ids 39347990, 84560490 — fail-closed enforcement is 14-03 scope, counts + warnings recorded); dissolve duplicatesRemoved 34, residualSplits 52, polygonRoadsNormalized 58; clippedAtBboxEdge buildings 7 / roads 106; waterAreaM2 672169.7; hide3dBuildings 8. `featuresSha256 c7da44e74420a2383ee44353ff0627732b1288583f39edbdede14ca205b4a1aa`.
- **`14-SPIKE-NOTES.md`**: tile count/bytes, final centre 6dp with 27.1 m nearest-road-vertex evidence (no nudge), service histogram (parking_aisle 243 exact discriminator; driveway 30, alley 31, siding 2, crossover 1, absent 5145 of 5452 decoded), transportation_name probe (centre tile 14/12819/8058: 984 transportation ids vs 149 name ids, overlapping 16, name-only 133 → `name` stays null), height buckets, redecode result.
- **`tools/check-bake-extract.js`** + **`tools/fixtures/geo/split-building.json`** (osm_id 990001 two-fragment building with render_height 25 on one fragment, 990002 two-part road, 990003 water): synthetic bake grouping, manifest required fields + locked thresholds, tile SHA recompute, active-pointer, no-overwrite byte-identity, redecode parity (synthetic + live), attribution, coverage-from-counts, offline string scan (network/decode-package/TileJSON-URL confinement). Repo-local `.tmp-bake-check-` staging, removed in `finally`.
- **package.json**: `bake:putrajaya` and `check:bake` scripts with the plan's exact commands.

## Verification (commands actually run)

- Task 1: `node toolkit/index.js bake-extract` → exit 1, one JSON object `{verb:"bake-extract", ok:false, stage:"args"}`; module exports verified by require probe.
- Task 2: live bake exit 0 with pin above; `node toolkit/index.js bake-extract --redecode mods/putrajaya_test/extract` → exit 0, `ok:true`, featuresSha256 matches manifest; manifest assertions probed (12 tiles, min bytes 26830, all sha256 64-hex, segment/template/centre/bboxM correct); `git check-ignore` confirms tracked-pin (not ignored).
- Task 3: `node tools/check-bake-extract.js` → exit 0 PASS:
  `{"ok":true,"verdict":"PASS","failures":[],"checks":{"verb-args":true,"synthetic-bake":true,"synthetic-grouping":true,"manifest-fields":true,"no-overwrite":true,"tile-sha256-recompute":true,"active-pointer":true,"redecode-parity":true,"attribution":true,"coverage-from-counts":true,"offline-scan":true}}`
  and `node tools/check-cli-contract.js` → exit 0 PASS; `node tools/check-geo-module.js` regression → PASS. No `.tmp-bake-check-*` remains at repo root; captures untouched (pre-commit hook reported 333/333 unmutated on every commit).

Requirements addressed: BAKE-01 (tracer pin: dated pin, raw bytes, full manifest, per-tile SHA-256, no-overwrite, active.json; final pin in 14-05), BAKE-04 (ATTRIBUTION.md ODbL sidecar + manifest.attribution, asserted), BAKE-05 (network confined to bake fetch stage; geo/checks clean by scan; offline `--redecode` parity).

## Commits

- `8e9a2ed` feat(14-02): implement bake-extract tracer verb and register it
- `f141f91` feat(14-02): live spike bake pinned Putrajaya extract and spike notes
- `bdd3140` feat(14-02): split-building fixture, check-bake-extract Wave 0, package scripts

## Deviations from Plan

None — no auto-fix deviations were needed; all verifies passed on first run per task. Interpretation choices made inside plan latitude (recorded for 14-03+ consumers):

- Roads dissolve to `MultiLineString` even for a single part, following the task wording literally; buildings become Polygon vs MultiPolygon by component count via `repairBuilding`.
- Building `repair` property is `'ok'` or the validity reasons joined with `+` (e.g. `multipolygons`, `windingFixed`); all 25 live buildings report `windingFixed`.
- `features.geojson` is compact JSON + trailing newline (hash over those exact bytes); manifest/active.json are pretty-printed.
- `bakeFromFeatures` computes `pbfArtifact` from the stored `raw/window.geojson` bytes when the caller passes none; the stored window file is the reserialised input FeatureCollection.
- Live census spot-check delta vs research estimates is data, not a defect: single-tile probe counts reproduce exactly (984 transportation features on 14/12819/8058), while the clipped window holds only 25 final buildings and a 7.407% validity drop rate that the 14-03 scan/fail-closed work must now judge.

## Known Stubs

Plan-specified tracer placeholders, deliberately deferred (not silent gaps):

- `toolkit/lib/bake-extract.js` scan stage emits `affectedPct 0` and `pathDecision 'mvt'` with zeroed detectors — full 4-detector scan and seam-splice stitching replace this block in 14-03 without changing output field names.
- Manifest `widthTable` is `{}` and `heightResolver.lockedFrom` is `census-pending` until the 14-04 locks.
- Road `name` is `null` for every feature (spike join probe outcome recorded in 14-SPIKE-NOTES.md).

TODO/FIXME/placeholder scan over created files: no matches.

## Threat Flags

None — no surface beyond the plan threat model: fixed TileJSON URL with hostname assertion (T-14-05), repo-containment `--out` guard (T-14-04), per-tile size caps + per-tile decode failure naming (T-14-06), per-tile SHA-256 + segment pin + redecode parity (T-14-07) all implemented and exercised by check-bake-extract.

## Self-Check: PASSED

All created files verified present on disk (verb, registration, check, fixture, spike notes, active.json, pin manifest/features/COVERAGE/ATTRIBUTION/tiles and a sample raw tile); commits `8e9a2ed`, `f141f91`, `bdd3140` verified in `git log`; no unintended deletions in `HEAD~3..HEAD`; working tree clean except this SUMMARY (committed with it). STATE.md/ROADMAP.md untouched (orchestrator-owned).
