---
phase: 20-create-page-location-input
plan: 03
subsystem: ui
tags: [nominatim, geocode-seam, rate-limit-queue, session-cache, results-list, lat-lon-mirror, check-create-ui]

# Dependency graph
requires:
  - phase: 20-create-page-location-input
    plan: 20-01
    provides: create page shell, style-declared sources, pick-sans glyphs, check-create-ui tracer sections
  - phase: 20-create-page-location-input
    plan: 20-02
    provides: selection state {centre,w,h,sourceBbox}, commit pipeline, bbox mirror, gesture layer
provides:
  - one geocode(query) seam with GEOCODE_MODE direct|proxy and a normalized contract
  - serialized >=1100 ms request queue with a normalized-query memory + sessionStorage cache
  - search UI (explicit submit, status/error/rate-limit states) and safe result rows
  - result click = point centre + camera-only bbox fit; mirrored lat/lon apply pipeline
  - check-create-ui geocode-seam section, fetch-argument resolution and exact one-host accounting
affects: [21, 22]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "One seam per external capability: geocode(query) is the only function that performs a request; GEOCODE_MODE swaps implementation without changing the contract"
    - "Serialized timestamp gate (lastRequestAt + 1100 ms) instead of a debounce; cache hits return before the gate"
    - "Untrusted response text is normalized once (C0 stripped, length capped, numeric ranges guarded) and rendered only through textContent"
    - "Check-side fetch-argument resolution follows assignment chains with a visited set - collect-all, cycle-safe"

key-files:
  created: []
  modified:
    - toolkit/viewer/create.js
    - toolkit/viewer/create.css
    - tools/check-create-ui.js

key-decisions:
  - "Address keeping on invalid lat/lon apply: the typed value stays in the input for correction while the committed selection is unchanged; the next commit re-mirrors at 6 dp"
  - "sourceBbox is cleared on manual coordinate entry (no bbox source) and kept on a result click where it mirrors the result bbox"
  - "fetch-argument resolution follows assignment chains with a visited set rather than a fixed depth, so fetch(url) -> template -> const URL constant resolves while cycles terminate"
  - "The search-error paragraph is rebuilt from a JS copy constant and the Retry button is re-appended - exact copy has one source and the button survives"
  - "MIN_INTERVAL_MS gate uses setTimeout outside the geocode seam; the seam itself contains no retry or timer"

patterns-established:
  - "Exact-count allowlist accounting (=== 1) with fixtures that carry one of each URL so count rules are proven per host"
  - "Rate-limit cooldown as a countdown interval that owns the Submit disabled state until it ends"

requirements-completed: [LOC-01, LOC-02, LOC-03]

# Metrics
duration: 10min
completed: 2026-12-09
---

# Phase 20 Plan 03: Location Input (Search, Results, Coordinates) Summary

**One geocode(query) seam (direct Nominatim or /__geocode behind GEOCODE_MODE) with a serialized >=1100 ms request queue and normalized-query memory+sessionStorage cache, a safe result list whose click sets the point centre and fits the camera - never the world extent - to the result bbox, mirrored 6-dp lat/lon entry on the same commit pipeline, all failure states (429 countdown, manual retry, empty copy), and a completed check-create-ui with fetch-argument resolution and exact one-host accounting.**

## Performance

- **Duration:** ~10 min
- **Started:** 2026-12-09T18:00:00+08:00 (approx; first task commit 18:03:56+08:00)
- **Completed:** 2026-12-09T18:10:40+08:00 (last task commit)
- **Tasks:** 3
- **Files modified:** 3

## Accomplishments

- `create.js` carries the single geocode seam: `geocodeUrl` builds either `${GEOCODE_PROXY_URL}?q=` or the Nominatim search URL with `q, format=jsonv2, limit=8, addressdetails=0, accept-language, email=CONTACT_EMAIL`; `normalizeResults` validates lat/lon ranges and the `[south,north,west,east]` bbox, strips C0 controls and caps text (200/64); `geocode` returns `{ok:true,results}` or `{ok:false,kind:'network'|'rate-limit',status}` with no retry of any kind.
- `fetchSerialized` serializes request starts at >=1100 ms (`lastRequestAt` stamped immediately before the request), shows `Waiting for the 1 request/second limit…` during the gate, and serves cache hits keyed by `normalizeQuery` (trim + collapse + lowercase) from a Map backed by `sessionStorage` under `create:geocode:` with no expiry; a manual Retry is the only bypass.
- Search wiring is explicit-submit only (form submit; no keystroke listener): busy label `Searching…`, pluralized count (`1 result` / `{n} results`), empty copy, network error paragraph + Retry (list kept), and a 429 cooldown line `Rate limited by Nominatim. Try again in {n} s.` with a 1 s countdown disabling Submit for 5 s.
- Result rows are `li > button.result` built with `textContent` only (`span.result-name` + `span.result-caption` `{type} · {class}`), roving tabindex with ArrowUp/ArrowDown without wrapping. A click (or Enter/Space) sets `selection.centre` to the result point, keeps W×H, commits, and fits the camera with `fitBounds(bbox, {padding:48, maxZoom:16, duration:0})` (fallback `jumpTo(point, {duration:0})`).
- Lat/lon Apply validates -90..90 / -180..180 with the exact per-field errors and `aria-invalid`, then reuses the commit pipeline and `jumpTo` duration 0; inputs mirror the selection at `toFixed(6)` on every commit.
- `check-create-ui` is complete: `fetchArgViolations` resolves every fetch/module argument through all assignments to `/__` or the single Nominatim host; the `geocode-seam` section pins one seam, both GEOCODE_MODE values, exactly one Nominatim host and one copyright URL, exactly two `NOMINATIM_SEARCH_URL` occurrences, the params, `MIN_INTERVAL_MS >= 1100`, queue/cache tokens and the absence of a `/__geocode` route in `serve.js`. `--self-check` proves the proxy fetch passes while a leading-const external fetch and a second Nominatim host are detected.

## Recorded Artifacts

- **Seam contract as shipped:** `async geocode(query)` -> `{ ok: true, results: [{ displayName, type, klass, bbox: {west, south, east, north}, lat, lon }] }` or `{ ok: false, kind: 'network' | 'rate-limit', status }`. `GEOCODE_MODE = 'direct'` (`// 'direct' | 'proxy'`); `GEOCODE_PROXY_URL = '/__geocode'`; both modes normalize on receipt.
- **Exact request parameters (direct):** `q=<encoded>`, `format=jsonv2`, `limit=8`, `addressdetails=0`, `accept-language=<navigator.language || 'en'>`, `email=adri.mcmc@gmail.com` (`CONTACT_EMAIL`, user-provided 2026-12-09).
- **Cache/gate constants:** `MIN_INTERVAL_MS = 1100`, `RATE_LIMIT_COOLDOWN_MS = 5000`, `CACHE_PREFIX = 'create:geocode:'`, `MAX_RESULTS = 8`; cache key = `normalizeQuery` (trim, collapse whitespace, lowercase); memory Map + `sessionStorage`, no expiry within the session.
- **Final check-create-ui verdict:** run `{"ok":true,"verdict":"PASS","checks":{"viewer-scope":true,"network-allowlist":true,"glyph-coverage":true,"serve-fetch":true,"bbox-math":true,"readout":true,"selection-tokens":true,"geocode-seam":true}}`; self-check `{"ok":true,"verdict":"PASS","checks":{"network-allowlist-self-check":true,"bbox-math-self-check":true}}`; `check-viewer` PASS (8 marks); capture 333/333.

## task Commits

Each task was committed atomically:

1. **task 1: geocode seam + 1100 ms serialized queue + normalized-query cache** - `149523b` (feat)
2. **task 2: search UI states, result list, mirrored lat/lon pipeline** - `ed63ab8` (feat)
3. **task 3: finalize check-create-ui (geocode-seam, fetch-argument resolution, exact counts)** - `fda73ee` (feat)

**Plan metadata:** committed separately as `docs(20-03): complete plan summary` (this file).

## Verify Results per task

| task | Automated verify | Result |
|------|------------------|--------|
| 1 | `node --check` + seam assertion (one fetch, one geocode, params, no retry, one host) | `seam ok` |
| 2 | `node --check` + search-UI assertion (copy tokens, no input listener, no DOM sink, selectResult point+camera, CSS states) | `search ui ok` |
| 3 | `check-create-ui` + `--self-check` + `check-viewer` + `check:capture` | PASS / PASS / PASS / 333 of 333 |

## Files Created/Modified

- `toolkit/viewer/create.js` - geocode seam (URL builder, normalization, request), cache + serialized queue, search states and result rows, `selectResult`, lat/lon apply, listener wiring
- `toolkit/viewer/create.css` - result-name wrap, chosen-row styling class, preset rest state, `.button--primary`/`.button--secondary` aliases
- `tools/check-create-ui.js` - `fetchArgViolations` (+ helpers), geocode-seam section, exact-count allowlist, new self-check fixtures, final header comment

## Decisions Made

- The lat/lon inputs keep an invalid typed value for correction; the committed selection is untouched until a valid Apply, and the next commit re-mirrors at 6 dp.
- `selection.sourceBbox` is cleared by manual coordinate entry (no bbox source) and set by a result click (mirrors the result bbox); it never sizes the world.
- Fetch-argument resolution is cycle-safe via a visited set instead of a fixed recursion depth, because the real file legitimately needs two hops (`fetch(url)` -> template -> `NOMINATIM_SEARCH_URL`).
- The search-error paragraph is rebuilt from `SEARCH_ERROR_TEXT` and the Retry button is re-appended, so the exact copy has one JS source without modifying create.html (out of this plan's file set).
- Allowlist fixtures now carry exactly one of each URL so the exact-count rule is proven per host rather than tripping the other host's zero count.

## Deviations from Plan

None - no Rule 1-4 deviation applied; the implementation choices above are recorded in Decisions Made. Plan executed as written.

## Issues Encountered

- First fetch-argument resolver draft used a fixed recursion depth and reported the real `fetch(url)` as unresolved; replaced with the visited-set chain walk (recorded above). No other issues - the pre-commit capture check ran 333/333 on all three commits.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- LOC-01/02/03 are complete: search, result selection, coordinate entry and the seam are wired on top of the frozen selection contract.
- Phase 21 can submit `world`/`pin|center+bbox` from the URL state; Phase 22 owns browser-level proof (the direct CORS measurement and the `/__geocode` proxy route remain recorded behaviour switches, not new server surface).
- `check-create-ui` is ready to be a Phase 22 gate row (`npm run check:create-ui`).

## Self-Check: PASSED

- Files: `toolkit/viewer/create.js`, `toolkit/viewer/create.css`, `tools/check-create-ui.js` exist (modified); SUMMARY at `.planning/phases/20-create-page-location-input/20-03-SUMMARY.md`.
- Commits: `149523b`, `ed63ab8`, `fda73ee` present in git log.

---
*Phase: 20-create-page-location-input*
*Completed: 2026-12-09*
