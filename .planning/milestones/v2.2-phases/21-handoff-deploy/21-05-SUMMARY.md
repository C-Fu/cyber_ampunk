---
phase: 21-handoff-deploy
plan: 05
subsystem: viewer-compare
tags: [compare-view, map-pair, synced-camera, metres-mirror, bbox-area, check-viewer, full-regression]

# Dependency graph
requires:
  - phase: 21-handoff-deploy (plan 04)
    provides: "?pin=&root= handoff, map picker, 320px panel and the title-shell link over the same viewer tree"
  - phase: 21-handoff-deploy (plan 03)
    provides: GET /__creation/index.json and the Putrajaya active pointer untouched
  - phase: 19-job-server-foundation-creation-root
    provides: /__extract mount the reference fetch reads
provides:
  - "compare toggle: docked 320px panel + 1fr/1fr map split with a 1px divider, base layout restored on uncheck"
  - "lazy second MapLibre instance from the Putrajaya reference extract, created on first enable and map.remove()-d (compareMap.remove()) with nulling on uncheck"
  - "reference features fetched once from /__extract/{activePin}/features.geojson and cached for the page; failure renders not reported + role=alert note + pane error card, never stale numbers"
  - "counts/extents table (Buildings/Roads/Water/Bbox area km2) with signed U+2212 deltas and direction-only data-sign colours"
  - "synced camera default OFF, move-event mirror on jumpTo with a boolean re-entrancy guard; moveend documented as fallback"
  - "buildStyle(byKind) shared by both maps; the app.js metresPerDegree mirror numerically asserted against toolkit/lib/geo/project.js (1e-9) with two caught mutants"
  - "green full Phase 21 regression (handoff, create-ui, viewer, putrajaya world, capture 333/333)"
affects: [phase-22-gates]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "One style builder for N map instances: buildStyle(byKind) keeps the live currentMode/currentLabels tokens byte-identical while the reference map is born in the same display state"
    - "Lazy peer instance with an explicit teardown: if (!compareMap) create; uncheck -> compareMap.remove() then compareMap = null"
    - "Re-entrancy guard around a mirror: syncing boolean wraps jumpTo so the peer's move event cannot feedback; listeners unsubscribed on uncheck"
    - "Cached-once reference with a failure state: pin set on first enable, so a failed fetch is cached too and can never silently show stale numbers"
    - "Extract-and-eval of the shipped mirror source (balanced braces), compared numerically against the shared module, with mutation fixtures for both axes"

key-files:
  created: []
  modified:
    - toolkit/viewer/app.js
    - toolkit/viewer/index.html
    - tools/check-viewer.js

key-decisions:
  - "The compare token assertion for removal is compareMap.remove() + compareMap = null, not the plan's literal map.remove(): the second instance is the variable compareMap and calling map.remove() would destroy the primary map"
  - "Compare copy tokens (labels, headers, rows) are asserted over app.js + index.html combined because the wiring lives in the controller and the copy in the panel; the table ids are additionally required in app.js where they are looked up"
  - "Bbox area is the documented interpretation of 'bbox span' (a span has no single delta): union bbox width x height in km2 at the centre latitude, using the metres mirror with the 1e6 divisor"
  - "The reference failure keeps the selected column populated (it is known) while every reference/Delta cell becomes not reported and the note is the single alert region"
  - "The compare map is constructed only after the reference resolves and the pane is unhidden; setCompare re-checks the body class after the await so a toggle-off during the fetch cannot create an orphan map"

requirements-completed: [RESULT-04]

# Metrics
duration: ~20min
completed: 2026-12-10
---

# Phase 21 Plan 05: Compare View and Full Regression Summary

**The viewer now has a compare mode: a docked panel with a counts/extents table against the pinned Putrajaya extract (Buildings/Roads/Water/Bbox area km², signed U+2212 deltas) and a 1fr/1fr visual pair with independent cameras, an optional synced camera guarded by a re-entrancy flag, and a lazy second Map that is removed and nulled on uncheck - with the app.js metres mirror numerically asserted against project.js and the whole Phase 21 suite green.**

## Performance

- **Duration:** ~20 min
- **Started:** 2026-12-10T00:54:19Z
- **Completed:** 2026-12-10T01:14:23Z
- **Tasks:** 3/3 (task 3 is the regression run; its evidence is this SUMMARY)
- **Files modified:** 3

## Accomplishments

- `toolkit/viewer/index.html`: the map is wrapped in `#map-pair` > `.map-pane` > `#map` (base mode unchanged full-bleed), with a hidden `#map-pane-b` carrying `#map-compare`, the pane captions and the reference error card. The Compare section adds `#compare-toggle`, `#sync-toggle` (disabled until compare), the 4×4 `#compare-table` (sr-only caption, `scope="col"` headers, `scope="row"` metric cells) and `#compare-note role="alert"`. Compare-on docks the panel as a static 320px column and splits the map 1fr/1fr with a 1px `#1E293B` grid gap; below 900px the body stacks and the pair becomes two rows at `80dvh / min-height 480px`. The table scrolls horizontally rather than truncating, with an explicit `[hidden]` rule (the WR-01 display-override pattern).
- `toolkit/viewer/app.js`: the style object moved to `buildStyle(byKind)` (same literals and layer order, still reading the live `currentMode`/`currentLabels`), the by-kind split factorised into `splitByKind` (width tagging included), and `bboxAreaKm2` uses the local `metresPerDegree` mirror (`EARTH_R = 6371008.8`) with the `1e6` km² divisor.
- Compare controller: `reference = { pin, url, features, failed }` fetched once on first enable from `/__extract/${putrajayaPin}/features.geojson`; `setCompare(on)` toggles `body.compare`, table/captions/pane visibility, sync enablement, lazily creates the second Map (`attributionControl:false`, `maplibreLogo:false`) and calls `compareMap.remove()` + `compareMap = null` on uncheck; both maps `resize()` in the next animation frame.
- `renderCompare()`: counts from the same split, `Bbox area` as `{n.n} km²`, Δ = selected − reference with `0`/`+n`/`−n` (U+2212) and `data-sign` pos/neg/zero; captions `Selected · {pin}` / `Reference · {pin}`; `Selected map is the reference.` only when the selected pin is the Putrajaya pin. Reference failure writes `not reported` into every reference/Δ cell, shows `Reference extract could not be loaded.` and the pane card `Reference map could not be loaded` / `The pinned Putrajaya extract is missing or malformed at {url}.`
- Synced camera: `syncHandler(from, to)` mirrors `{center, zoom, bearing, pitch}` via `jumpTo` behind `if (syncing) return` (try/finally reset); subscribed both directions only while the toggle is on, `off('move', handler)` + nulling on uncheck, default OFF.
- `tools/check-viewer.js`: new `compare` section (surface tokens, #ids in app.js, real table with caption + scoped headers, `#compare-note role="alert"`, bbox-area uses `metresPerDegree(` with `1e6`), new `metres-mirror` section (balanced-brace extraction, evaled in isolation, relative ≤ 1e-9 on both axes at lat 2.93 against `toolkit/lib/geo/project.js`), and `metres-mirror-self-check` (control passes; swapped-axes and dropped-cosine mutants each caught by the same comparator).

## Compare table and sync guard evidence

| Metric | Selected | Putrajaya | Δ |
|---|---|---|---|
| Buildings | byKind.building.length | refByKind.building.length | signedCount (pos/neg/zero) |
| Roads | byKind.road.length | refByKind.road.length | signedCount |
| Water | byKind.water.length | refByKind.water.length | signedCount |
| Bbox area | `{n.n} km²` | `{n.n} km²` | signedArea (one decimal) |

- Every cell is written with `textContent` (never an HTML sink); Δ always carries its sign character, colour only encodes direction.
- `check-viewer` pins the guard tokens `if (syncing) return`, `jumpTo`, `if (!compareMap)`, `compareMap.remove()`, `compareMap = null`, `buildStyle(`.
- `metres-mirror` run: extracted function equals `project.metresPerDegree(2.93)` on both axes within relative 1e-9. `metres-mirror-self-check`: control PASS, `swapped axes` caught, `cosine dropped` caught.

## Task Commits

1. **task 1: compare toggle, counts table and the side-by-side map pair with synced camera** - `176083e` (feat)
2. **task 2: check-viewer compare section and the metres mirror with negative fixtures** - `1dbd4e2` (test)
3. **task 3: full Phase 21 regression** - no code commit (no source files changed); evidence below, recorded by the SUMMARY commit.

## Verify Results per task

| task | Automated verify | Result |
|------|------------------|--------|
| 1 | `node tools/check-viewer.js` | PASS - all 10 sections true (fresh-pin-parity, vendor-pins, serve-fetch, style-expressions, query-state, pin-root, picker, zero-network-scan, glyph-coverage, attribution); `app.js` also parses as ESM |
| 2 | `node tools/check-viewer.js && node tools/check-viewer.js --self-check` | PASS - run mode adds `compare:true`, `metres-mirror:true`; self-check `{..., metres-mirror-self-check:true}` with both mutants caught |
| 3 | the full regression command below | PASS - every command exit 0 |

## Full regression (task 3)

| Command | Result |
|---|---|
| `node tools/check-handoff.js` | PASS - `{wiresVisualOnly, deployFromWorld, censusAndDeploy, creationIndex}` all true (25.6 s) |
| `node tools/check-handoff.js --self-check` | PASS - 12/12 cases, control clean, every mutation caught |
| `node tools/check-create-ui.js` | PASS - 11/11 sections |
| `node tools/check-create-ui.js --self-check` | PASS - 4/4 self-check sections |
| `node tools/check-viewer.js` | PASS - 12/12 sections (incl. `compare`, `metres-mirror`) |
| `node tools/check-viewer.js --self-check` | PASS - 5/5 self-check sections |
| `node tools/check-putrajaya-world.js` | PASS - 14/14 checks (hashes, rerender, spawn, counts, determinism, splice round-trip, allowlist, …) |
| `npm run check:capture` | `checked 333 / matched 333` - `RESULT: unmutated` |
| `node toolkit/index.js serve-contract builds/ampang` | PASS - 45 requests, all markers true, no errors (one informational byte-identity warning) |
| `node tools/check-serve-contract.js --self-check` | PASS - 10/10 cases |
| `node tools/check-jobs.js` | PASS - 26/26 sections (incl. `putrajayaUntouched`: 57 files byte-identical) |
| `node tools/check-jobs.js --self-check` | PASS - 13/13 cases |
| `node tools/check-title-layout.js` | PASS - 8 viewports, `failedMarkers: []` (25.6 s) |

**Putrajaya pointer:** `mods/putrajaya_test/extract/active.json` SHA-256 = `f7e1cf7496e5d19207769a6ef332f1887f96ea4a6b3af784e8a0b38ca9abe301` (`"pin": "2026-12-06T150400Z__pbf"`). 21-03's SUMMARY recorded no explicit hash, so the pre-phase value is proven by git instead: the file is tracked, `git status` is clean, and its last commit is `4cc5038` (Phase 15) - unchanged through Phase 21.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] The literal `map.remove()` token cannot exist without removing the wrong map**
- **Found during:** task 2 (first `check-viewer` run)
- **Issue:** The plan's compare token list names `map.remove()`, but the second Map instance is the variable `compareMap`; the only literal `map.remove()` would call `remove()` on the primary map and destroy the base view.
- **Fix:** The check asserts `compareMap.remove()` and `compareMap = null` (the real teardown, and a stronger contract: the primary map is never removed).
- **Files modified:** tools/check-viewer.js
- **Verification:** `check-viewer` PASS with `compare:true`.
- **Committed in:** `1dbd4e2`

**2. [Rule 3 - Blocking] Compare copy tokens live in the panel markup, not the controller**
- **Found during:** task 2
- **Issue:** The plan says `appText contains` the compare labels, headers and row names, but those strings exist only in index.html (the controller looks up ids and computes values); duplicating them into app.js would be dead text.
- **Fix:** The token loop asserts over `appText + htmlText` for copy, while the table ids are additionally required in app.js where they are looked up. A missing token still fails the section.
- **Files modified:** tools/check-viewer.js
- **Verification:** `check-viewer` PASS with `compare:true`.
- **Committed in:** `1dbd4e2`

---

**Total deviations:** 2 auto-fixed (1 bug, 1 blocking)
**Impact on plan:** Neither weakens the gate: the removal contract is stronger than the literal token, and the copy assertion still fails on any missing compare string. No scope creep.

## Issues Encountered

- Browser-level proof of the compare split and the synced camera (jitter under `move`) is the deferred Phase 22 split; `moveend` remains the documented fallback. The re-entrancy guard is static-asserted here, exercised by no headless browser in this plan.

## Known Stubs

None - compare numbers come from the loaded feature collections and the cached reference; no placeholder values are rendered.

## Threat Flags

None beyond the plan's threat model (T-21-12/13/14 are mitigated as designed: textContent-only writes with always-signed deltas, the boolean guard plus unsubscribe, and failure clearing to `not reported`).

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Phase 22 can promote `check-viewer` (run + self-check, now including compare and the metres mirror), the compare browser flow and the sync jitter check to gate rows.
- RESULT-04 is delivered; the viewer half of Phase 21 is complete against the unchanged Putrajaya pointer.

## Self-Check: PASSED

- Files: `toolkit/viewer/app.js`, `toolkit/viewer/index.html`, `tools/check-viewer.js` exist (modified); SUMMARY at `.planning/phases/21-handoff-deploy/21-05-SUMMARY.md`.
- Commits: `176083e`, `1dbd4e2` present in git log.

---
*Phase: 21-handoff-deploy*
*Completed: 2026-12-10*
