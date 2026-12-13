---
phase: 20
fixed_at: 2026-12-09T19:45:31+08:00
review_path: .planning/phases/20-create-page-location-input/20-REVIEW.md
iteration: 1
findings_in_scope: 21
fixed: 16
skipped: 5
status: partial
---

# Phase 20: Code Review Fix Report

**Fixed at:** 2026-12-09T19:45:31+08:00
**Source review:** `.planning/phases/20-create-page-location-input/20-REVIEW.md`
**Iteration:** 1

**Summary:**
- Findings in the review: 21 (1 Critical, 10 Warning, 10 Info)
- Fixed: 16 (all 1 Critical + all 10 Warning + 5 Info that were trivially safe)
- Skipped: 5 (Info only, with reasons below)

All 11 Critical/Warning findings were reproduced against the current source before fixing and are fixed. The 5 skipped findings are Info-only and outside the automatic Critical+Warning scope. No contract conflict was found: every fix preserves the locked CONTEXT/UI-SPEC behaviour (routes, copy, tokens, interaction contract).

The fixes were committed on `master` as 10 atomic commits from an isolated git worktree (the shared branch was advanced; this file itself is left uncommitted for the orchestrator).

## Fixed Issues

### CR-01: Graticule labels are anchored one full spacing outside the viewport and never render

**Files modified:** `toolkit/viewer/create.js`, `tools/check-create-ui.js`
**Commit:** 28a17cc
**Applied fix:** Extracted the graticule geometry into a pure `graticuleFeatures(bounds, ppd)` (map-free, so it can be evaled by the check). Grid lines still extend one spacing beyond the viewport as documented, but labels are now emitted only for grid lines that intersect the viewport and are anchored on the viewport's west/south edge (with `anchor: left`/`bottom` the text extends inward, so it renders at every zoom). Added a `graticule-labels` check section that asserts label containment and line extension over four bounds/zoom cases, plus a `--self-check` mutant that pushes labels outside the viewport and must be detected (house law: one negative fixture per marker). Probe: at the city-zoom case `stepLon = 0.002`, the old anchor was `101.598` vs viewport west `101.6` (222 px outside).

### WR-01: Panel controls are inert when WebGL2 is unavailable (UC-14 violated)

**Files modified:** `toolkit/viewer/create.js`, `tools/check-create-ui.js`
**Commit:** 923514d
**Applied fix:** Moved the panel listeners into a `wirePanel()` function called at the top of `main()`, before the WebGL2 gate; only map construction stays behind the gate. Search, Retry, Apply coordinates, presets, Apply size and Clear remain usable in the error-card state, and result clicks / coordinate applies already guard their `map` calls. Added a `panel-resilience` check section asserting `loadFromUrl();`, `wirePanel();` and the ODbL wiring precede `if (!gl)` in `main()`.

### WR-02: Empty coordinate fields coerce to `0` and silently select (0, 0)

**Files modified:** `toolkit/viewer/create.js`
**Commit:** 4682491
**Applied fix:** `applyCoords` now trims both fields and rejects empty/whitespace values as `NaN` (same guard as `loadFromUrl`), so the locked per-field error copy shows instead of selecting (0, 0). Probe: `Number('') === 0` is the coercion the guard now blocks.

### WR-03: North-up lock is incomplete - keyboard rotation still rotates the map (animated)

**Files modified:** `toolkit/viewer/create.js`, `tools/check-create-ui.js`
**Commit:** 9753b85
**Applied fix:** Added `map.keyboard.disableRotation()` next to the other north-up locks and added `keyboard.disableRotation()` to the `selection-tokens` check. Verified in the vendored `maplibre-gl.mjs` that the keyboard handler honours `_rotationDisabled` (`this._rotationDisabled&&(n=0,r=0)`).

### WR-04: Scroll/pinch zoom stays enabled during draw/move/resize gestures

**Files modified:** `toolkit/viewer/create.js`, `tools/check-create-ui.js`
**Commit:** 9753b85
**Applied fix:** Added `lockCamera()`/`unlockCamera()` helpers that disable/enable `dragPan`, `scrollZoom` and `touchZoomRotate` together, and replaced every pan-only lock in `beginGesture`, `updateGesture`, `beginResize` and `endGesture`. Verified in the vendored build that `touchZoomRotate.enable()` preserves the rotation-disabled flag (`this._rotationDisabled||this._touchRotate.enable(e)`). Added `scrollZoom.disable()`/`scrollZoom.enable()` tokens to the check.

### WR-05: No `pointercancel`/`touchcancel` handling and no pointer capture - cancelled pointers keep resizing/drawing

**Files modified:** `toolkit/viewer/create.js`, `tools/check-create-ui.js`
**Commit:** 61e682f
**Applied fix:** `beginResize` now captures the pointer (`setPointerCapture`, guarded) and registers `pointercancel` alongside `pointerup` (removed in `endGesture`); `onResizeMove` ends the gesture when the pressed-button state is gone; the map handles `touchcancel` like `touchend`. Added `setPointerCapture`, `pointercancel` and `touchcancel` tokens to the check.

### WR-06: Selection longitude is never normalized - out-of-range centres are written to the URL and mirrored into inputs

**Files modified:** `toolkit/viewer/create.js`, `tools/check-create-ui.js`
**Commit:** 96fd8ea
**Applied fix:** Added `wrapLon` (keeps ±180 as entered, wraps everything else into [-180, 180]) and normalized `selection.centre.lon` once at the top of `commitSelection`, so the rectangle, readout, inputs and URL all see the canonical value. Draw corners are unwrapped relative to the gesture start so a drag across the antimeridian measures the short way instead of a ~360° span. `wrapLon` is now part of the evaled bbox mirror with assertions (`190→-170`, `-190→170`, `180→180`, `360→0`, `-540.5→179.5`, …) and a `--self-check` mutant.

### WR-07: Initial state never syncs from state or URL (re-confirmed; broader than cosmetic)

**Files modified:** `toolkit/viewer/create.js`, `tools/check-create-ui.js`
**Commit:** f2675f6
**Applied fix:** Introduced `syncPanel()` (readout + inputs + presets), used by `commitSelection` and called once in `main()` right after `loadFromUrl()`/`wirePanel()` and before any map work, so the first paint matches the state (a size-only `?w=2400&h=2000` URL now shows 2400 × 2000 and the correct preset). `panel-resilience` asserts `syncPanel();` precedes the WebGL gate; the readout check still counts exactly one `renderReadout(` call site (now inside `syncPanel`).

### WR-08: CDN token `'unp'+'g'` is `'unpg'` and can never match `unpkg`

**Files modified:** `tools/check-create-ui.js`
**Commit:** e1e05c4
**Applied fix:** Token corrected to `'unp' + 'kg'`. The `--self-check` now pairs every `CDN_TOKENS` entry with a real host sample and asserts the sample contains its token, so a dead token fails (the generic scheme rule would otherwise mask it). Probe: `'https://unpkg.com'.includes('unpg') === false`, `…includes('unpkg') === true`.

### WR-09: Static scan can be evaded by uppercase schemes and CSS `url(//host)`

**Files modified:** `tools/check-create-ui.js`
**Commit:** e1e05c4
**Applied fix:** Scheme accounting is case-insensitive (`/https?:\/\//i`) in both `scanCreateText` and `allowlistViolations`; the protocol-relative rule now covers `src`/`href` attributes and CSS `url(...)` forms in one case-insensitive expression. Added `HTTPS://…` and `url(//host)` fixtures to `--self-check`.

### WR-10: No timeout/abort on the Nominatim fetch - a stalled request leaves the search UI stuck

**Files modified:** `toolkit/viewer/create.js`, `tools/check-create-ui.js`
**Commit:** d69d1fc
**Applied fix:** `geocode` wraps the fetch in an `AbortController` with a 15 s `GEOCODE_TIMEOUT_MS` timer (cleared in `finally`); an abort maps to the existing `network` failure kind, so the manual Retry path stays the only recovery. Added `AbortController` to the geocode-seam tokens; fetch-argument resolution still passes.

### IN-01: ODbL attribution anchor is wired only after the WebGL gate

**Files modified:** `toolkit/viewer/create.js`
**Commit:** 923514d
**Applied fix:** Moved with WR-01 - the ODbL `href`/`rel` wiring now runs before the WebGL gate, so the attribution link exists in the error-card state too.

### IN-02: `displayBbox` assertions have no mutant in `--self-check`

**Files modified:** `tools/check-create-ui.js`
**Commit:** e1e05c4
**Applied fix:** Added the `unclamped displayBbox` mutant to the bbox self-check; it is detected by the existing antimeridian/polar assertions.

### IN-05: Handle resize starts on any mouse button

**Files modified:** `toolkit/viewer/create.js`
**Commit:** 61e682f
**Applied fix:** `beginResize` now returns unless `e.button === 0` (touch contact reports button 0), matching the canvas `mousedown` guard. Fixed in the same edit as WR-05.

### IN-06: Watchdog card is never hidden if the map loads after 15 s

**Files modified:** `toolkit/viewer/create.js`
**Commit:** f2675f6
**Applied fix:** The `load` handler now hides `#map-error` (the watchdog may already have shown it), so a slow-but-successful load cannot leave the card over a working map. Fixed in the same edit as WR-07.

### IN-10: `bypassCacheOnce` can leak into the next unrelated search

**Files modified:** `toolkit/viewer/create.js`
**Commit:** c4dade7
**Applied fix:** Replaced the shared `bypassCacheOnce` flag with a `runSearch(bypassCache = false)` argument (Retry passes `true`), so an early return during the cooldown can no longer leave the bypass armed for a later search.

## Skipped Issues

### IN-03: `sourceBbox` is stored but never read, and goes stale after move/resize/preset

**File:** `toolkit/viewer/create.js:985`, `:205`, `:539`, `:703`, `:1016`
**Reason:** left - would need clearing in four separate mutation paths for a field with no consumer in this phase; it is dead state until the Phase 21 handoff and deserves a design decision there rather than a drive-by change.
**Original issue:** stale bbox after move/resize/preset/custom-size; clear it on every extent-changing mutation or remove it until a consumer exists.

### IN-04: Results without a valid bbox are dropped, making the `jumpTo` fallback dead

**File:** `toolkit/viewer/create.js:755-760`, `:990-994`
**Reason:** left - keeping entries with `bbox: null` changes the result-list pipeline and the selection contract (`normalizeResults` currently guarantees a finite ordered bbox); not a safe drive-by change.
**Original issue:** a place with a missing/inverted bbox silently disappears instead of falling back to `jumpTo(point)`.

### IN-07: Fontstack provenance is unrecorded and unasserted

**File:** `tools/build-glyph-subset.py:310-315`; `tools/check-create-ui.js:571-579`
**Reason:** left - requires changing the Python generator (record `fontstack`, default `--out` to `glyphs/<fontstack>`) and regenerating `coverage.json` with fonttools before the check can assert it; not trivially safe in this pass.
**Original issue:** a `--fontstack`/`--out` mismatch produces a bucket MapLibre cannot match by name, and every check still passes.

### IN-08: Cached sessionStorage entries are not shape-validated

**File:** `toolkit/viewer/create.js:798-810`, `:918-937`
**Reason:** left - needs a cache schema decision (validate entries like `normalizeResults` or version the cache key); malformed-cache behaviour is a design choice, not a one-line fix.
**Original issue:** a stale/malformed cache can throw inside `handleOutcome` or render `[object Object]` rows.

### IN-09: Pending size is not persisted when no location exists

**File:** `toolkit/viewer/create.js:354-366`, `:668-672`, `:386-400`
**Reason:** left - writing `w`/`h` without a centre changes the URL contract (and would re-add them after Clear), so it needs an explicit product decision rather than an automatic edit.
**Original issue:** a preset clicked before choosing a location is lost on reload, asymmetric with the supported size-only restore.

---

_Fixed: 2026-12-09T19:45:31+08:00_
_Fixer: OpenCode (gsd-code-fixer)_
_Iteration: 1_
