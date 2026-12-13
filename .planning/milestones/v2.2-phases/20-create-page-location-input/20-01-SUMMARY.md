---
phase: 20-create-page-location-input
plan: 01
subsystem: ui
tags: [maplibre, graticule, sdf-glyphs, nominatim-allowlist, serve-fetch, check-tracer]

# Dependency graph
requires:
  - phase: 15-offline-extract-viewer
    provides: vendored MapLibre dist, /__viewer/ mount, system-sans SDF bucket, check-viewer scan patterns
  - phase: 19-creation-root
    provides: /__creation/ mount and contracted extract shapes reused by later plans
provides:
  - create page shell (create.html/create.css) with the full UI-SPEC inventory
  - north-up locked blank MapLibre pick surface with locally generated graticule
  - pick-sans SDF glyph bucket for graticule labels (digits, '.', degree, N/S/E/W, space)
  - build-glyph-subset.py argv options (--fontstack/--extra-codepoints/--out)
  - check-create-ui tracer sections + check:create-ui script
affects: [20-02, 20-03, 21, 22]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Blank inline MapLibre style: background layer only, sources declared once in the style"
    - "Graticule as locally generated GeoJSON on moveend/zoomend (no per-frame work)"
    - "Mirror scripts keep the page CJS-free: check extracts and asserts against toolkit/lib"
    - "Fragment-assembled forbidden tokens so check files never carry the literals they hunt"

key-files:
  created:
    - toolkit/viewer/create.html
    - toolkit/viewer/create.css
    - toolkit/viewer/create.js
    - toolkit/viewer/glyphs/pick-sans/0-255.pbf
    - toolkit/viewer/glyphs/pick-sans/coverage.json
    - tools/check-create-ui.js
  modified:
    - toolkit/viewer/index.html
    - tools/build-glyph-subset.py
    - package.json

key-decisions:
  - "Graticule step = densest ladder value whose on-screen separation clears 120px (the literal largest-first reading would always return 20 deg); documented as a Rule 1 deviation"
  - "pick-sans is a separate fontstack bucket so the viewer's system-sans exact-subset contract stays untouched"
  - "Copyright anchor assigned in create.js before map construction so credit survives a map failure"

patterns-established:
  - "Every create-page source (graticule/selection/square) is style-declared once; later plans only call getSource().setData()"
  - "Map failure card lives inside the map area only; the panel stays usable (WebGL gate before Map construction)"
  - "Check scripts clone check-viewer's machinery by copy, never by import"

requirements-completed: [PICK-03]

# Metrics
duration: 15min
completed: 2026-12-09
---

# Phase 20 Plan 01: Create Page & Location Input Summary

**Create page shell served by the existing /__viewer/ mount with a north-up locked blank MapLibre pick surface: ladder-based local graticule labels rendered from a new pick-sans SDF bucket, centre marker, scale bar, dark attribution, and a first check-create-ui tracer (scope/allowlist/glyph/serve-fetch) with self-check fixtures.**

## Performance

- **Duration:** ~15 min
- **Started:** 2026-12-09T17:05:00+08:00 (approx; first task commit 17:09:50+08:00)
- **Completed:** 2026-12-09T17:20:00+08:00 (approx)
- **Tasks:** 3
- **Files modified:** 9 (6 created, 3 modified)

## Accomplishments
- `create.html` carries the complete UI-SPEC inventory (every id, exact copy, live-region roles, inline watchdog, no external URL) and `create.css` implements the locked tokens/layout with zero motion, the 32px control rhythm and the `(pointer: coarse)` 44px touch floor.
- `create.js` boots MapLibre with a blank inline style (background + style-declared `graticule`/`selection`/`square` sources), the north-up lock (`pitch/bearing 0`, `maxPitch 0`, rotation/boxZoom/doubleClickZoom disabled, `hash:false`), a ladder graticule regenerated only on `moveend`/`zoomend`, the centre marker, ScaleControl/AttributionControl, and error/watchdog handling.
- `build-glyph-subset.py` gained `--fontstack`/`--extra-codepoints`/`--out`; the default invocation reproduces the committed system-sans bucket byte-for-byte and the pick-sans run adds only `.` and `°`.
- `check-create-ui` proves the mount serves the page and every referenced asset, the one-host rule holds, pick-sans covers the label set, and check-viewer's scan scope is untouched; `--self-check` proves each scan class can fail.
- Viewer panel gained exactly one `Create a world` cross-link.

## task Commits

Each task was committed atomically:

1. **task 1: create.html shell + create.css tokens/layout + viewer cross-link** - `4e39373` (feat)
2. **task 2: pick map boot + pick-sans glyph bucket** - `2d80165` (feat)
3. **task 3: check-create-ui tracer + check:create-ui script** - `7a6f760` (feat)

**Plan metadata:** committed separately as `docs(20-01): complete plan summary` (this file).

## Recorded Artifacts

- **Style sources (declared once):** `graticule`, `selection`, `square` (all `{type:'geojson', data: empty FeatureCollection}`).
- **Style layers (in order):** `bg`, `graticule-lines`, `graticule-labels`, `square-preview`, `selection-fill`, `selection-outline`.
- **pick-sans generation:** `python tools/build-glyph-subset.py --fontstack pick-sans --extra-codepoints 46,176 --out toolkit/viewer/glyphs/pick-sans` → range `0-255`, 56 codepoints (the active pin's enumerated set, 54, plus U+002E and U+00B0), font `C:\Windows\Fonts\segoeui.ttf`.
- **Graticule:** ladder `[0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20]` degrees, threshold `GRATICULE_MIN_PX = 120`, latitude lines clamped to `±85.05112878`, labels `{abs}°N|S|E|W` with spacing-matched decimals.
- **check-create-ui tracer verdict:** run `{"ok":true,"verdict":"PASS","mode":"run","checks":{"viewer-scope":true,"network-allowlist":true,"glyph-coverage":true,"serve-fetch":true},"failures":[],"durationMs":611}`; self-check `{"ok":true,"verdict":"PASS","mode":"self-check","checks":{"network-allowlist-self-check":true},"failures":[],"durationMs":7}`.
- **Regressions:** `node tools/check-viewer.js` PASS (all 8 marks); capture 333/333 (pre-commit hook on every commit).

## Files Created/Modified
- `toolkit/viewer/create.html` - full component-inventory shell, sr-only instructions, map error card, inline watchdog
- `toolkit/viewer/create.css` - palette/spacing tokens, layout contract, typography, focus rings, dark map-control overrides
- `toolkit/viewer/create.js` - MapLibre boot, camera locks, graticule generator, centre marker, controls, error handling
- `toolkit/viewer/glyphs/pick-sans/0-255.pbf` + `coverage.json` - graticule label SDF bucket
- `tools/build-glyph-subset.py` - argv options with byte-identical defaults
- `tools/check-create-ui.js` - four tracer sections plus `--self-check` fixtures
- `toolkit/viewer/index.html` - one `Create a world` panel link + `.panel-link` rule
- `package.json` - `check:create-ui` script

## Decisions Made
- Graticule step selection uses the densest ladder spacing that clears the 120px threshold (deviation 1 below) - the only reading that produces a zoom-responsive grid.
- The map error card is the single failure surface for WebGL, pre-load map errors and module failure; post-load errors stay console-only.
- pick-sans keeps the same enumerated pin set as system-sans plus the two graticule-only codepoints, so generation stays reproducible from the active pin.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Graticule step selection direction**
- **Found during:** task 2 (pick map boot)
- **Issue:** The plan says "walks GRATICULE_LADDER from largest to smallest returning the first spacing with `step * pixelsPerDegree >= GRATICULE_MIN_PX`". Walking largest-first and returning the first hit always returns 20° once zoomed in (larger spacing trivially clears 120px), so the graticule would never refine with zoom and would be nearly empty at the opening zoom 11.
- **Fix:** `graticuleStep` returns the densest (smallest) ladder spacing whose separation clears 120px, falling back to the coarsest step when even 20° is under the threshold. Comment in create.js records the reasoning.
- **Files modified:** toolkit/viewer/create.js
- **Verification:** create.js token verify passes; the function is pure and exercised by the map at runtime (browser proof is Phase 22).
- **Committed in:** `2d80165` (task 2 commit)

**2. [Rule 1 - Bug] Map option spelling**
- **Found during:** task 2 (pick map boot)
- **Issue:** The plan names `maplibreglLogo: false`, but the vendored MapLibre option is `maplibreLogo` (as already used by the viewer's app.js); the misspelled key would be silently ignored.
- **Fix:** Used `maplibreLogo: false`.
- **Files modified:** toolkit/viewer/create.js
- **Verification:** vendored export/option usage matches toolkit/viewer/app.js.
- **Committed in:** `2d80165` (task 2 commit)

---

**Total deviations:** 2 auto-fixed (both Rule 1)
**Impact on plan:** Both keep the delivered surface matching the plan's intent (a usable graticule, a working logo switch). No scope creep.

## Issues Encountered
- None. The pre-commit hook runs the capture manifest check on every commit (333/333 each time), which doubles as the regression row.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- The shell, pick surface and check tracer are green; 20-02 can extend `create.js` with the draw/move/resize gestures via `getSource().setData()` without re-declaring sources or layers.
- 20-03 can add the geocode seam: the allowlist helper already permits at most one Nominatim host occurrence and will tighten to exactly one.
- Browser-level rendering/interaction proof remains the recorded Phase 22 split.

## Self-Check: PASSED

- Files: create.html, create.css, create.js, pick-sans/0-255.pbf, pick-sans/coverage.json, check-create-ui.js exist; index.html, build-glyph-subset.py, package.json modified.
- Commits: `4e39373`, `2d80165`, `7a6f760` present in git log.

---
*Phase: 20-create-page-location-input*
*Completed: 2026-12-09*
