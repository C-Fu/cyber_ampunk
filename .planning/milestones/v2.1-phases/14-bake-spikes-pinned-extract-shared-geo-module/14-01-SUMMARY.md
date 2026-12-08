---
phase: 14-bake-spikes-pinned-extract-shared-geo-module
plan: 01
subsystem: geo-module
tags: [projection, heights, validity, wave-0, checkpoint-lock]
requires: []
provides:
  - toolkit/lib/geo/project.js (locked lng/lat <-> game transform + slippy tiles)
  - toolkit/lib/geo/clip.js (polygon/line clip in lon/lat plane)
  - toolkit/lib/geo/heights.js (single total height resolver + locked constants)
  - toolkit/lib/geo/validity.js (ring classify + repair/drop decisions)
  - tools/check-geo-module.js (Wave 0 GEO-01..05 gate with --self-check)
  - 14-LOCKS.md (one-way contracts, TRACKING=tracked-pin)
affects: [14-02 bake, 14-03 widths sim, 14-04 census, 14-05 sum assertion, phase-15 viewer, phase-16 generator]
tech-stack:
  added: ["@mapbox/vector-tile ^3.0.0", "pbf ^5.2.1"]
  patterns: ["pure CJS geo libs, zero imports, explicit origin args", "total-function resolver with quarantine overlays", "check-script failures[] + single JSON verdict, exit 0/1/2"]
key-files:
  created:
    - .planning/phases/14-bake-spikes-pinned-extract-shared-geo-module/14-LOCKS.md
    - toolkit/lib/geo/project.js
    - toolkit/lib/geo/clip.js
    - toolkit/lib/geo/heights.js
    - toolkit/lib/geo/validity.js
    - tools/check-geo-module.js
    - tools/fixtures/geo/rings-validity.json
    - tools/fixtures/geo/heights-junk-table.json
  modified:
    - package.json
    - package-lock.json
decisions:
  - "TRACKING=tracked-pin (option-a, user decision relayed 2026-12-06): only the active pin and active.json are tracked, never scratch pin dirs; .gitignore does NOT contain mods/putrajaya_test/extract/"
  - "Fixtures locked to tools/fixtures/geo/ as a new explicit home"
  - "Single height-bucket mapping shared verbatim by bake counts, 14-04 census, and 14-05 sum assertion; quarantined/clamped are overlays, never buckets"
  - "Minor STACK width floor is 8 per the lock text (one interfaces sequence carries 7 — lock text governs; noted here per planner advisory)"
duration: "~50 min wall incl. checkpoint round-trip (task commits 16:47-16:53 +0800)"
completed: 2026-12-06
---

# Phase 14 Plan 01: Bake Spikes Foundation — Geo Module Tracer Summary

Shared geo module (projection/clip/heights/validity) proven by the Wave 0 `check-geo-module` gate on synthetic fixtures, with all one-way Phase 14 contracts locked in `14-LOCKS.md` before any bake code exists.

## What was built

- **14-LOCKS.md** (`TRACKING=tracked-pin`): tracking, fixtures at `tools/fixtures/geo/`, frozen `features.geojson` schema (building/road/water fields, geometry vocab, sort `layerRank {building:0, road:1, water:2}` then `osm_id`, 7dp rounding), dated-pin layout `YYYY-MM-DDTHHMMSSZ_tileVersionSegment_pathTaken` with `_2`/`_3` uniquification, `EARTH_R = 6371008.8`, thresholds (`artifactTolerancePct 1`, `droppedFailPct 2`, `droppedWarnPct 0.5`), width rule `max(startWidth - 4, STACK floor)` (minor floor 8, blur leg ON, single lower bound), and the single height-bucket mapping.
- **`toolkit/lib/geo/project.js`**: `toGame`/`fromGame` (`x = +east`, `z = -north`, no internal rounding), `metresPerDegree`, slippy `lon2tileX`/`lat2tileY`/`tileLon`/`tileLat`, `tileRangeForBbox`, `EARTH_R = 6371008.8`. Zero imports.
- **`toolkit/lib/geo/clip.js`**: Sutherland–Hodgman `clipPolygonRing`, Liang–Barsky `clipLineString` with stitched inside runs; header warns clip only after dissolve/stitch.
- **`toolkit/lib/geo/heights.js`**: total `resolveHeight` (never throws), `DEFAULT_HEIGHT_M = 5`, `CLAMP = [3, 300]`, `LEVELS_FACTOR_M = 3.66` as the only default/clamp literals in the new geo code; tile/raw paths per the one bucket mapping (`tileCertain` incl. sub-5, `tileSuspectDefault5m` at exactly 5, `measured`, `levels`, `default`; `quarantined`/`clamped` overlays).
- **`toolkit/lib/geo/validity.js`**: `classifyRing` (shoelace, winding, O(n²) bbox-prefiltered self-intersection, degenerate) and `repairBuilding` (close/dedupe/winding/holes/multipolygon counted; bowtie & truncated dropped, never invented shapes).
- **`tools/check-geo-module.js`** + fixtures under `tools/fixtures/geo/`: round-trip grid, quadrant anchors, locked numbers, 12-tile Putra range, junk-table (12 rows), validity cases (bowtie/wrongWinding/holeOutsideShell/multipolygonTwoParts/truncatedRing), `--self-check` negatives.
- **package.json**: `check:geo` script; devDeps `@mapbox/vector-tile ^3.0.0`, `pbf ^5.2.1` (installed; no `earcut`/`maplibre-gl`).

## Verification (commands actually run)

- Task 2 plan verify (`node -e …toGame/fromGame round-trip…`): exit 0.
- `node tools/check-geo-module.js` → exit 0, verdict line:
  `{"ok":true,"verdict":"PASS","failures":[],"checks":{"assertions":37,"roundTripMaxErrorM":0,"metresPerDegree":{"lat":111195.08023353292,"lon":111049.32115086148},"tiles":12,"junkRows":12,"validityCases":5}}`
- `node tools/check-geo-module.js --self-check` → exit 0, verdict PASS with `"detected":["mirrored-x","mirrored-z","junk-height"]`.
- `npm run check:geo` → exit 0 PASS.
- Task 1 acceptance probe (single `TRACKING=` line, literal fields/thresholds, `.gitignore` lacks the extract line): all PASS.

Requirements addressed: GEO-01 (round-trip/grid), GEO-02 (anchors + mirrored negatives), GEO-03 mechanism (resolver/buckets; constant values census-locked in 14-04), GEO-05 mechanism (repair/drop fixtures; fail-closed gate lands with the bake in 14-02).

## Commits

- `0296573` docs(14-01): lock one-way phase contracts in 14-LOCKS.md
- `c75c73e` feat(14-01): implement geo/project.js and geo/clip.js
- `3575f26` feat(14-01): implement geo heights/validity, Wave 0 check-geo-module, fixtures, package wiring

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Minor] npm install re-sorted the new devDep**
- **Found during:** task 3
- **Issue:** `npm install -D` reordered `@mapbox/vector-tile` after the `@gltf-transform/*` entries and re-indented the pre-existing `check:batu-caves` line.
- **Fix:** restored the plan's stated `@mapbox/vector-tile` position (before `@gltf-transform/core`); `pbf` position already matched. Versions unchanged (verified `^3.0.0` / `^5.2.1`).
- **Files modified:** package.json
- **Commit:** `3575f26`

### Notes / interpretation decisions (within plan scope)

- **TDD execution:** task 2 ran RED first (verify command exits 1, module missing) then GREEN in the single `feat` commit — no separate committed test file, since the plan's `files` list for task 2 contains only the two modules and the durable test is the task-3 Wave 0 check.
- **`repairBuilding` returns an extra `feature` field** alongside the specified `{action, reasons}` so callers (and the plan's own acceptance "outside hole absent from output geometry") can consume/drop the repaired geometry; `dropped` returns `feature: null`. Output geometry type follows component count (Polygon vs MultiPolygon); a clean multipolygon counts via the `multipolygons` reason without forcing `repaired`.
- **Minor width floor discrepancy:** lock text says minor 8 (used in 14-LOCKS.md); one interfaces sequence says 7. Lock text governs per planner advisory.
- **`check-geo-module` harness-error path:** synchronous `main()` wrapped in try/catch setting exit code 2 with `HARNESS ERROR:` (check-minimap shape).

## Known Stubs

None — stub scan (TODO/FIXME/placeholder/coming-soon, hardcoded empty UI flows) over all created files found nothing; every module is wired and exercised by `tools/check-geo-module.js`.

## Threat Flags

None — no new endpoints, auth paths, or trust-boundary surface beyond the plan's threat model (heights total-function/Map-key discipline and validity bbox prefilter implemented per T-14-01..03).

## Self-Check: PASSED

Created files verified present on disk and commits `0296573`, `c75c73e`, `3575f26` verified in `git log`; no unintended deletions in `HEAD~3..HEAD`; working tree clean except this SUMMARY (committed with it). STATE.md/ROADMAP.md untouched (orchestrator-owned).
