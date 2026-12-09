---
phase: 20-create-page-location-input
plan: 02
subsystem: ui
tags: [maplibre, selection-model, bbox-mirror, gestures, url-state, check-tracer]

# Dependency graph
requires:
  - phase: 20-create-page-location-input
    plan: 20-01
    provides: create page shell, style-declared graticule/selection/square sources, check-create-ui tracer sections
  - phase: 15-offline-extract-viewer
    provides: vendored MapLibre dist and the /__viewer/ mount
provides:
  - selection state {centre, w, h, sourceBbox} as the single derivation law
  - bbox mirror functions (metresPerDegree, bboxFromSelection, squareSpan, clampSize, displayBbox) proven against toolkit/lib/geo/project.js
  - draw/move/8-handle resize gestures with in-place setData and marker updates
  - presets 800x800 / 2400x2000, custom W/H with inline errors, clear-window
  - "?lat&lon&w&h URL state via replaceState (hash untouched, commit only)"
  - check-create-ui bbox-math, readout and selection-tokens sections plus per-marker self-check fixtures
affects: [20-03, 21, 22]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "One derivation state: every interaction reduces to {centre, w, h}; raw pointer corners exist only inside a gesture"
    - "Mirror functions extracted by regex and evaled in isolation by the check - the page file is never imported in Node"
    - "Style-declared sources only: gestures are in-place setData plus marker setLngLat, never source/layer re-creation"
    - "Commit-only pipeline: renderReadout is called exactly once, from commitSelection"

key-files:
  created: []
  modified:
    - toolkit/viewer/create.js
    - toolkit/viewer/create.css
    - tools/check-create-ui.js

key-decisions:
  - "Antimeridian (UC-12): display edges clamp into [-180, 180] with no wrap; the selection centre and metre size are unchanged and the fixture asserts east === 180 exactly while west stays untouched"
  - "Latitude display clamps at 85.05112878 (UC-11) while the selection keeps the entered centre - a display clamp, not a data error"
  - "displayBbox repeats the Mercator latitude limit as a local literal so it evaluates standalone (the check extracts only the five pure functions plus the Earth/size constants)"
  - "A fifth bbox self-check fixture perturbs metresPerDegree by 1e-8 relative, proving the 1e-9 equality marker is actually enforced"

requirements-completed: [PICK-01, PICK-02, PICK-04]

# Metrics
duration: 18min
completed: 2026-12-09
---

# Phase 20 Plan 02: Location Selection, Gestures & Size Controls Summary

**One selection state `{centre, w, h, sourceBbox}` drives the rectangle, square texture preview, readout, inputs, presets and `?lat&lon&w&h` URL; draw/move/8-handle resize gestures update in place, and check-create-ui proves the bbox mirror equals project.js at lat 2.93 with one negative fixture per marker.**

## Performance

- **Duration:** ~18 min
- **Started:** 2026-12-09T17:30:00+08:00 (approx; first task commit 17:33:19+08:00)
- **Completed:** 2026-12-09T17:48:09+08:00 (last task commit)
- **Tasks:** 3
- **Files modified:** 3

## Accomplishments

- `create.js` now carries the single derivation law: pure `metresPerDegree` / `bboxFromSelection` / `squareSpan` / `clampSize` / `displayBbox`, the `{ centre, w, h, sourceBbox }` state, and the commit pipeline `renderSelection → renderSquarePreview → renderReadout → syncInputs → syncPresets → syncUrl` with `renderReadout` called only from `commitSelection`.
- Draw (4 px threshold, 50 m live minimum, commit-time 400–4000 clamp around the drawn centre), click-inside re-centre, and 8-handle resize (corners both axes anchored at the opposite corner, edges one axis anchored at the opposite edge) all update the style-declared sources with `setData` and reposition markers only.
- Presets keep the centre with exact-match `aria-pressed`; custom W/H validates integers 400–4000 with the exact inline error copy and `aria-invalid`; `Clear window` resets state and URL.
- `check-create-ui` gained `bbox-math` (extract-and-eval mirror vs `project.js`), `readout` (copy contract + commit-only live region) and `selection-tokens` (constants, cursors, style-declared sources, duration-0 camera moves, no hash writes), with five mutated bbox impls detected in `--self-check` and the clean control passing.

## Recorded Artifacts

- **Selection field names (one-way contract):** `selection = { centre: {lat, lon} | null, w: number, h: number, sourceBbox: {west, south, east, north} | null }`; `w`/`h` are integers in metres after every commit.
- **URL param contract (one-way):** `?lat=&lon=&w=&h=` — `lat`/`lon` written with `toFixed(6)`, `w`/`h` as integers, via `history.replaceState` on commit only (pointerup / apply / preset / result click in later plans), `location.hash` passed through untouched and never assigned. On load each param is validated independently (`lat` finite −90..90, `lon` finite −180..180, `w`/`h` finite integers → `clampSize`); invalid or missing values are ignored silently and size defaults to 800×800. No server state.
- **Antimeridian decision (UC-12 resolved):** no wrap. `displayBbox` clamps `west`/`east` into `[-180, 180]` and `south`/`north` into `[-85.05112878, 85.05112878]`; the selection centre and metre size never change. Fixture: selection `lat 0, lon 179.99, w 2400, h 2400` → displayed `east === 180` exactly and `west` unchanged.
- **bbox mirror verdict:** `bbox-math` PASS. `metresPerDegree(2.93)` equals `project.js` exactly (relative difference 0 ≤ 1e-9; lat 111195.08023353292 m/deg, lon 111049.71822783392 m/deg). Mutants detected: swapped lat/lon, degrees-only bbox, `squareSpan` returning `w`, no-clamp `clampSize`, and `metresPerDegree` perturbed 1e-8 relative.
- **Check verdicts:** run `{"ok":true,"verdict":"PASS","checks":{"viewer-scope":true,"network-allowlist":true,"glyph-coverage":true,"serve-fetch":true,"bbox-math":true,"readout":true,"selection-tokens":true}}`; self-check `{"ok":true,"verdict":"PASS","checks":{"network-allowlist-self-check":true,"bbox-math-self-check":true}}`.
- **Regressions:** `node tools/check-viewer.js` PASS (all 8 marks); capture 333/333 on every commit (pre-commit hook).

## task Commits

Each task was committed atomically:

1. **task 1: bbox math mirror, selection state, readout, square preview and URL state** - `d2790bc` (feat)
2. **task 2: rectangle gestures (draw, move, 8-handle resize) + presets/custom/clear + handle CSS** - `8858d22` (feat)
3. **task 3: extend check-create-ui - bbox-math mirror, readout and selection-token sections** - `684668a` (feat)

**Plan metadata:** committed separately as `docs(20-02): complete plan summary` (this file).

## Verify Results per task

| task | Automated verify | Result |
|------|------------------|--------|
| 1 | `node --check` + selection assertion | `selection state ok` |
| 2 | `node --check` + gestures assertion | `gestures ok` |
| 3 | `check-create-ui` + `--self-check` + `check-viewer` | PASS / PASS / PASS (capture 333/333 on commit) |

## Files Created/Modified

- `toolkit/viewer/create.js` - mirror functions, selection state, commit pipeline, URL sync/restore, gesture layer (draw/move/resize), presets, custom size, clear, handle creation, map event wiring
- `toolkit/viewer/create.css` - handle styles (12px visible, 24px hit area), eight cursor classes, crosshair default
- `tools/check-create-ui.js` - `extractFunction`/`extractBboxImpl`/`bboxMathFailures`, bbox-math/readout/selection-tokens sections, bbox self-check fixtures

## Decisions Made

- `displayBbox` carries the Mercator latitude limit as a local literal: the check extracts only the five pure functions plus `EARTH_R`/`MIN_SIZE_M`/`MAX_SIZE_M`, so the function must be self-contained when evaluated in isolation.
- A fifth self-check mutant (metresPerDegree × 1+1e-8) was added next to the plan's four so the 1e-9 equality marker is proven by a fixture rather than by editing the real file.
- On resize commit the anchored edge stays fixed while the dragged side snaps to the clamped size (corners anchor the opposite corner, edges the opposite edge); draws clamp around the drawn centre as specified.
- The URL writer omits the trailing `?` when no query params remain (clear-window), still via `replaceState` with the hash preserved.

## Deviations from Plan

None - no Rule 1-4 deviation applied; the two implementation choices above are recorded in Decisions Made. Plan executed as written.

## Issues Encountered

- None. The pre-commit capture check ran 333/333 on all three commits.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- `commitSelection()` is the only readout entry and the selection contract is frozen, so 20-03 can wire the geocode seam, result click (`selectResult` sets the point + camera-only bbox fit) and the mirrored lat/lon apply on top without touching the derivation law.
- `check-create-ui` now has the `texts` map and extract-eval helpers 20-03 extends; the Nominatim count rule is still "at most once" and tightens to exactly once there.

## Self-Check: PASSED

- Files: `toolkit/viewer/create.js`, `toolkit/viewer/create.css`, `tools/check-create-ui.js` exist (modified); SUMMARY at `.planning/phases/20-create-page-location-input/20-02-SUMMARY.md`.
- Commits: `d2790bc`, `8858d22`, `684668a` present in git log.

---
*Phase: 20-create-page-location-input*
*Completed: 2026-12-09*
