---
phase: 22-e2e-proof-gate-integration
plan: 02
subsystem: testing
tags: [cdp, browser-smoke, maplibre, measured-layout, network-interception, gate-row, node]

# Dependency graph
requires:
  - phase: 22-e2e-proof-gate-integration
    provides: 41-row gate registry, check-row machinery and rowNegative contract from 22-01
  - phase: 18
    provides: check-viewer-smoke CDP harness pattern (two nets, liveness probe, CDP Fetch fallback)
  - phase: 21
    provides: CR-01 zero-height finding, create page + viewer + deploy surfaces
provides:
  - tools/check-creation-smoke.js - measured CDP smoke over the creation surfaces (create page + viewer)
  - creation/browser-smoke gate row (42-row registry)
  - in-run liveness controls proving the height probe can read zero and the interceptor catches an injected request
affects: [22-03, 22-04, 22-GATE-EVIDENCE.md, milestone audit]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Measured-not-declared browser assertion: getBoundingClientRect through one function, with a display:none mutation proving the probe can read 0"
    - "One-host network surface proven non-vacuously: trigger the real search, then assert every non-loopback URL is the exception host and was aborted"
    - "Gate row predicate names every liveness marker, so ok:false or a dead probe can never pass on exit code alone"

key-files:
  created:
    - tools/check-creation-smoke.js
  modified:
    - tools/run-verify-gate.js
    - toolkit/viewer/create.js

key-decisions:
  - "The expectJson predicate names all eleven markers (the plan's literal list omitted viewerComparePaneHeightPositive; the ALL-11 contract is a strict strengthening and is what the must-have demands)"
  - "The Nominatim-only surface is judged from the request lists snapshotted right after the real search, before the example.invalid liveness probe pollutes them"
  - "Chrome launches with --window-size=1280,900 so the measured heights come from the deterministic desktop layout contract"

patterns-established:
  - "A layout marker is only trustworthy when the same measurement function reads 0 under display:none and positive after restore, and the three numbers are recorded"

requirements-completed: [PROOF-03]

# Metrics
duration: ~25min (approximate; start not instrumented)
completed: 2026-12-10
---

# Phase 22 Plan 02: E2E Proof & Gate Integration Summary

**`creation/browser-smoke` gate row: a real CDP smoke over builds/creation proving MEASURED non-zero map panes (the CR-01 class), the create page's exact one-host Nominatim surface with the search actually attempted and blocked, live interception, and the viewer's compare on/off lifecycle - it immediately caught a pre-existing create-page crash**

## Performance

- **Duration:** ~25 min (approximate; the start time was not instrumented)
- **Completed:** 2026-12-10
- **Tasks:** 2/2
- **Files modified:** 3 (1 created, 2 modified)

## Accomplishments

- `tools/check-creation-smoke.js`: serves `builds/creation`, opens the create page and the viewer in one headless Chrome via CDP with every non-loopback request intercepted by a `page.route` handler plus an independent `page.on('request')` second net. Eleven named markers, one JSON line, exit 0/1/2, SIGINT/SIGTERM cleanup, mkdtemp profile removed in `finally`.
- Measured layout with a live probe: create `#map` read 805 px, then 0 px under an inline `display:none`, then 805 px after restore (same `heightOf` function all three times); viewer `.map-pane`/`#map` 805/805 in base mode and `#map`/`#map-compare` 805/805 with compare on.
- The one-host rule is exercised, not vacuous: a real search ('Ampang') issued exactly one non-loopback request - `https://nominatim.openstreetmap.org/search?...` - and it was aborted by the interceptor. `interceptionLive` is proven by an injected `https://example.invalid/probe` fetch that the net caught.
- Viewer lifecycle: `__viewerReady.loaded === true` with the active pin, compare toggle clicked (table unhidden with reference numbers, second map canvas present), then clicked again - body class removed, table and second pane hidden, and the second map's canvas gone (removed, not merely hidden).
- The smoke found a real pre-existing bug on its first run: `toolkit/viewer/create.js` imported MapLibre's `Map`, shadowing the global, so `new Map()` for the session cache threw `Cannot read properties of undefined (reading 'canvasContextAttributes')` and the whole create page module died. Fixed with `globalThis.Map` (see Deviations).
- `creation/browser-smoke` wired into `ROWS`; the registry is now 42 unique ids (41 prior ids byte-identical - the diff is a pure append) and the row PASSes through `runCheckRow` in 7710 ms.

## Task Commits

Each task was committed atomically:

1. **Task 1: the creation browser smoke with measured layout and live controls** - `5ba638e` (feat)
2. **Task 2: wire creation/browser-smoke as a gate row and run it** - `1aa367e` (feat)

**Plan metadata:** the SUMMARY commit that follows (docs), made by this executor.

## Verification Results

- Task 1 `<automated>`: `node tools/check-creation-smoke.js` → `ok:true`, `verdict:"PASS"`, all eleven markers true.
  - measured: `createMap {before:805, hidden:0, restored:805}`, `viewerMapPane {pane:805, map:805, paneHidden:0, paneRestored:805}`, `viewerComparePanes {map:805, compare:805}`
  - blocked == nonLoopback == `["https://nominatim.openstreetmap.org/search?q=Ampang&format=jsonv2&limit=8&addressdetails=0&accept-language=en-US&email=adri.mcmc%40gmail.com"]` (external violations empty)
- Task 2 `<automated>`: `node tools/run-verify-gate.js --only creation/browser-smoke` → row `creation/browser-smoke` verdict `PASS`, `exitCode 0`, `durationMs 7710`; subset document verdict `PARTIAL` by design (a subset is diagnostics, never a gate result).
- `node tools/run-verify-gate.js --list-rows` → 42 rows, 42 unique, includes `creation/browser-smoke`.
- `node tools/run-verify-gate.js --self-check` → `ok:true` (all pre-existing cases/classify/rowNegatives/registry unchanged).
- `node tools/check-create-ui.js` → PASS after the create.js fix (all eleven static checks).
- Capture baseline: `checked 333 / matched 333` by the pre-commit hook on both task commits.

## Files Created/Modified

- `tools/check-creation-smoke.js` (new) - the measured CDP smoke described above.
- `tools/run-verify-gate.js` - one appended row (`creation/browser-smoke`, check kind, 300 s timeout, expectJson naming `j.ok` plus all eleven markers).
- `toolkit/viewer/create.js` - one-line blocking fix: `const memoryCache = new globalThis.Map();` with a comment explaining the MapLibre shadowing.

## Decisions Made

- The row predicate names all eleven markers. The plan's literal expectJson listed ten (it omitted `viewerComparePaneHeightPositive`); the ALL-11 contract is a strict strengthening - it can only add failures - and matches the must-have "with compare on, #map and #map-compare both measured > 0". No row that the literal predicate would pass can fail.
- The one-host judgement snapshots the lists right after the search, before the liveness probe: otherwise the probe's own `example.invalid` request would make the external-violation list non-empty by construction.
- `--window-size=1280,900` pins the desktop layout contract so the measured numbers are comparable across runs; the create page's `<900px` media query path would otherwise make the numbers viewport-dependent.
- The row id stays `creation/browser-smoke` (not `check/...`): it is the creation-surface group and the `--only` match string (one-way contract, per the threat model).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] create.js crashed on boot: MapLibre `Map` shadows the global**
- **Found during:** Task 1 (first smoke run: `createPageLoaded:false`, `nominatimAttempted:false`)
- **Issue:** `create.js` imports `{ Map }` from the vendored maplibre module; the session cache at line 913 did `new Map()`, constructing a MapLibre Map with undefined options → `TypeError: Cannot read properties of undefined (reading 'canvasContextAttributes')`. The module aborted before wiring the form, so no map canvas and no search fetch ever happened. Pre-existing - the static `check-create-ui` never executes the page, which is exactly the CR-01 class this row exists to guard.
- **Fix:** `const memoryCache = new globalThis.Map();` (the only shadowed global-Map use; the `new Set()` calls are unaffected and `new Map({container...})` is intentional).
- **Files modified:** toolkit/viewer/create.js
- **Verification:** debug CDP run now shows `#map canvas` present and `#map-error` hidden; `node tools/check-create-ui.js` PASS; the re-run smoke is all green.
- **Committed in:** `5ba638e` (task 1 commit)

**2. [Rule 1 - Bug] Row predicate strengthened to the full marker set**
- **Found during:** Task 2
- **Issue:** The plan's literal expectJson omitted `viewerComparePaneHeightPositive`, leaving the compare-mode pane measurement unguarded at the row level.
- **Fix:** Included it; the predicate is now a pure AND over `j.ok` and all eleven `j.markers.* === true`.
- **Files modified:** tools/run-verify-gate.js
- **Verification:** `--only creation/browser-smoke` PASS; `--self-check` ok.
- **Committed in:** `1aa367e` (task 2 commit)

---

**Total deviations:** 2 auto-fixed (1 blocking bug in a pre-existing file, 1 predicate strengthening)
**Impact on plan:** The create.js fix was required for the smoke to be able to pass at all and repairs a real production-surface crash; the predicate strengthening only adds coverage. No scope creep.

## Issues Encountered

- The create page was broken on boot in the current tree (see Deviation 1); the new smoke detected it on the first run, which is the row doing its job. A `/__jobs` 404 on the create page is expected when the job server is off and is loopback-only, not a network-surface violation.
- Glyph parse warnings on the create page (`pick-sans` pbf mismatched image size) are pre-existing and console-only; out of scope, not fixed.

## Known Stubs

None - no stub patterns introduced.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- The gate now has a measured browser assertion over the creation surfaces; the CR-01 class can no longer pass statically.
- STATE.md and ROADMAP.md are intentionally NOT updated here: the orchestrator owns those writes.
- Screenshots (`builds/22-smoke/creation.png`, `builds/22-smoke/viewer-compare.png`) are gitignored run evidence.

## Self-Check: PASSED

- FOUND: `tools/check-creation-smoke.js`
- FOUND: commit `5ba638e`
- FOUND: commit `1aa367e`
