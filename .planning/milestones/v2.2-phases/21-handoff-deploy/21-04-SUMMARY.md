---
phase: 21-handoff-deploy
plan: 04
subsystem: viewer-ui
tags: [pin-root-handoff, map-picker, title-shell-link, validpin, roving-tabindex, feature-bbox, check-viewer, check-title-layout]

# Dependency graph
requires:
  - phase: 19-job-server-foundation-creation-root
    provides: /__creation mount and the creation extract root
  - phase: 21-handoff-deploy (plan 03)
    provides: GET /__creation/index.json shape {ok, active:{pin}|null, pins:[{name, root, createdAt, counts}]} in served order
  - phase: 20-create-tool-ui
    provides: URL state conventions (mode/labels mirroring) the picker preserves
provides:
  - "?pin=&root= reader with one validPin grammar shared by the URL pin and the active pointer"
  - "FEATURES_URL base swap (root=creation) over the unchanged literal /__extract/${pin}/features.geojson template; both fetches stay in order"
  - "feature-bbox opening camera for non-default pins (padding 48, duration 0); BBOX_* constants only for the default pin; a camera hash still wins"
  - "map picker over /__creation/index.json: aria-current rows, roving tabindex, one location.assign reload path preserving the query"
  - "title-shell MAP VIEWER footer anchor with check-title-layout static, Tab-reachability and RETRY tab-order proof"
  - "check-viewer pin-root and picker sections plus the pin-grammar self-check mutant"
affects: [21-05-compare-and-deploy-ui, phase-22-gates]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "One grammar predicate for every pin source: validPin guards the pointer pin and the ?pin= value; root is a closed two-value branch"
    - "Mount swap as one expression: keep the literal template, then replace only the /__extract/ prefix so the suffix is identical by construction"
    - "Reload-path switching: the picker never re-initialises the map; it rewrites the query (preserving mode/labels) and location.assigns"
    - "Roving tabindex over a rendered list with no wrapping; focus keys are intercepted, Tab stays native"
    - "Evidence vs marker: footer-link in-view is recorded per viewport as evidence while reachability is the gate"

key-files:
  created: []
  modified:
    - toolkit/viewer/app.js
    - toolkit/viewer/index.html
    - mods/ampang/overlay/index.html
    - tools/check-viewer.js
    - tools/check-title-layout.js

key-decisions:
  - "validPin is the single predicate: /^[\\w.-]+$/ plus no dot-dot, applied to both the active pointer pin and the URL pin; the pointer stays read-only (no fetch carries a method)"
  - "The base swap is counted as the full FEATURES_URL.replace('/__extract/', '/__creation/') expression, so the picker's /__creation/index.json cannot satisfy it; the literal template must still appear before it"
  - "The picker renders the served index order (Putrajaya active first, creation newest-first from plan 21-03) instead of re-sorting in the client; index.active supplies the default selected row"
  - "Pin rows render through createElement/textContent only (no HTML sink), with aria-current plus the accent left border as the selection cue"
  - "The opening bbox is computed by walking every geometry coordinate array and skipping non-finite values; with no usable coordinate the constructor pose stays (the BBOX constants are default-pin-only)"
  - "The pin-grammar mutant is discriminated by a..b, not ../x: the slash cases already fail the character grammar, so only a regex-valid dot-dot name isolates the dot-dot clause"

patterns-established:
  - "Scoped token counting: assert the exact composed expression once rather than counting a shared prefix that another feature also carries"
  - "Extracted-predicate self-check: eval the function source from the shipped file in isolation and require a mutated copy to be caught by the same fixture"

requirements-completed: [RESULT-02, RESULT-05, RESULT-06]

# Metrics
duration: ~34min
completed: 2026-12-10
---

# Phase 21 Plan 04: Handoff & Deploy (Viewer Half) Summary

**The viewer now opens any pin under either root - `?pin=&root=creation` keeps both fetches and the literal `/__extract/${pin}/features.geojson` template while swapping only the mount prefix - with a keyboard-roving map picker over the served `/__creation/index.json`, a MAP VIEWER footer link on the title shell, and both check scripts extended to pin the contract (including a real pin-grammar mutant).**

## Performance

- **Duration:** ~34 min
- **Started:** 2026-12-10T00:07:24Z
- **Completed:** 2026-12-10T00:41:24Z
- **Tasks:** 3/3
- **Files modified:** 5

## Accomplishments

- `toolkit/viewer/app.js` reads `?pin=` and `?root=`, validates both the URL pin and the active-pointer pin with one `validPin` predicate (`/^[\w.-]+$/`, no `..`), and rejects an invalid URL pin with the overlay `No pinned extract found` / `The pin name in the URL is not valid: {pin}.`. `root` other than `creation` is ignored.
- The features URL keeps the literal template and applies exactly one base swap: `FEATURES_URL.replace('/__extract/', '/__creation/')` when `root=creation`. The `/__extract/active.json` fetch stays first; the pointer is only ever read.
- Non-default pins open on their own features bbox (union of every finite coordinate, `fitBounds` padding 48, duration 0); the default pin keeps the `BBOX_*` constants, and a valid camera hash still wins.
- The viewer panel carries a `Maps` section: rows from `/__creation/index.json` with `{Putrajaya|Creation} · {YYYY-MM-DD} · {buildings} buildings` captions (`not reported` for missing parts), aria-current selection with the `#34f5e9` left border, roving tabindex with non-wrapping ArrowUp/ArrowDown, and a single `location.assign` reload path that preserves `mode`/`labels` and sets `root=creation` only for creation pins. An index failure shows `#pin-error` + Retry and never blocks the map.
- The panel widens 224px → 320px; the title shell gains exactly one `MAP VIEWER` footer anchor after the credit (44px inline-flex, shell palette) with no new script/img/preload/stylesheet.
- `check-viewer` gained `pin-root` and `picker` sections plus a `pin-grammar-self-check`; `check-title-layout` gained the exact-markup/one-anchor/after-credit contract, Tab reachability from the last ENTER button, and a footer-link rect/inView evidence row per viewport.

## Task Commits

Each task was committed atomically:

1. **task 1: ?pin/?root handoff, feature-bbox opening and the map picker** - `1bbbc46` (feat)
2. **task 2: title-shell MAP VIEWER link and the layout-check extension** - `02cf04c` (feat)
3. **task 3: extend check-viewer for pin/root and the picker, with the pin-grammar negative** - `7d30840` (test)

**Plan metadata:** this SUMMARY is committed separately as `docs(21-04): complete handoff viewer plan summary`.

## Verify Results per task

| task | Automated verify | Result |
|------|------------------|--------|
| 1 | `node tools/check-viewer.js` | PASS - all prior marks true (fresh-pin-parity, vendor-pins, serve-fetch, style-expressions, query-state, zero-network-scan, glyph-coverage, attribution) |
| 2 | `node toolkit/index.js deploy mods/ampang builds/ampang --map ampang && node tools/check-title-layout.js` | PASS - full 8-viewport run, no failed markers (25.7 s) |
| 3 | `node tools/check-viewer.js && node tools/check-viewer.js --self-check` | PASS - `{pin-root:true, picker:true}` in run mode; `{pin-grammar-self-check:true}` with the mutant caught |
| all | `node tools/check-create-ui.js` | PASS - 11/11 sections incl. `viewer-scope` |
| all | `node tools/check-viewer-smoke.js` | PASS - viewer loaded, counts match, all four layers, zero blocked/off-origin requests |
| all | Capture regression (commit hook) | `checked 333 / matched 333` on every commit |
| all | Putrajaya pointer/tree | untouched - nothing under `mods/putrajaya_test` changed (`git status` clean) |

## In-view disposition for the footer link (TO-VERIFY)

`ready.footerLink.inView`, recorded as evidence per viewport (not a gate):

| viewport | inView | y..bottom |
|---|---|---|
| 1280x720 | false | 746.52..790.52 |
| 1366x768 | false | 750.05..794.05 |
| 1536x864 | false | 910.05..954.05 |
| 1920x1080 | true | 910.05..954.05 |
| 768x1024 | true | 831.98..875.98 |
| 375x812, 320x568, 640x360 (phone) | false | 1607..2026 (scrolls with the stack) |

Both documented levers (short-tier `.intro-footer` margin 16→0, then `.intro-credit` margin→0) are already at 0 in the short tier, and 1536x864 is outside the short tier entirely, so no remaining lever brings the link into view on the short desktop rows. Per the plan/UI-SPEC the link scrolls with the stack and the ENTER in-view markers keep precedence - they all pass. `ready.footerLinkReachable` (Tab from the last ENTER button, Shift+Tab back) passes at every viewport.

## Files Created/Modified

- `toolkit/viewer/app.js` - root/pin params, `validPin`, `featuresBounds`, base swap, `loadIndex`/`renderIndex`/`choosePin`/`setRoving`, picker keydown + Retry, default-pin camera fit.
- `toolkit/viewer/index.html` - 320px panel, Maps section markup (`#maps-section`, `#pin-list`, `#pin-error`, `#pin-retry`), pin-row/aria-current/sr-only styles.
- `mods/ampang/overlay/index.html` - `.intro-footer` + `.intro-footer__link` styles (short-tier margin 0) and the single `MAP VIEWER` anchor after the credit.
- `tools/check-viewer.js` - `pin-root` and `picker` run sections, `pin-grammar-self-check` with the dot-dot-less mutant, header notes.
- `tools/check-title-layout.js` - `COPY.viewerLink`, `DOM_COPY.viewerLink`, footer static contract, Tab reachability marker, footer evidence, extended RETRY tab-order chain.

## Decisions Made

- The picker trusts the served index order (21-03 sorts Putrajaya first, creation newest-first) rather than duplicating the comparator; `index.active` is used for the default selected row.
- The footer-link in-view row is evidence (as the plan specifies), while reachability is a marker; the RETRY tab-order marker was extended rather than relaxed when the link legitimately entered the tab order.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] `error1.tabOrderFromRetry` broke on the new footer tab stop**
- **Found during:** task 2 (`--only 1280x720` run of check-title-layout)
- **Issue:** With RETRY focused, Shift+Tab now lands on the MAP VIEWER link (between the ENTER buttons and the docked status), so the old marker's "back to the last ENTER button" assertion failed.
- **Fix:** The check now proves the full chain: Shift+Tab → footer link, Shift+Tab → last ENTER button, Tab,Tab → RETRY. The gate is stronger, not relaxed.
- **Files modified:** tools/check-title-layout.js
- **Verification:** full check-title-layout run PASS with no failed markers.
- **Committed in:** `02cf04c` (task 2 commit)

**2. [Rule 1 - Bug] The literal pin-grammar fixture could not catch the dot-dot mutation**
- **Found during:** task 3 (`--self-check`)
- **Issue:** `../x` and `a/b` are already rejected by the character grammar (`/` is not in `[\w.-]`), so dropping `!p.includes('..')` changed nothing for the plan's exact case list.
- **Fix:** Kept the plan's six cases and added `a..b` (regex-valid, rejected only by the dot-dot clause); the mutant assertion now targets `a..b`. The predicate itself is unchanged.
- **Files modified:** tools/check-viewer.js
- **Verification:** `--self-check` PASS with `pin-grammar-self-check:true`.
- **Committed in:** `7d30840` (task 3 commit)

---

**Total deviations:** 2 auto-fixed (2 bug)
**Impact on plan:** Both keep the gates honest: the tab-order proof covers the new element and the pin-grammar fixture actually discriminates the predicate it claims to test. No scope creep.

## Issues Encountered

- The footer link is below the fold on the 1280x720, 1366x768 and 1536x864 desktop rows; documented above with the levers exhausted. Browser-level proof of the `?pin=&root=` flow and picker interaction is the deferred Phase 22 split.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- 21-05 can build the compare view on the same viewer tree (`#map-pair`, second Map instance) and the results panel can point its Open viewer button at `/__viewer/?pin=<pin>&root=creation`.
- Phase 22 can promote `check-viewer` (run + self-check), `check-title-layout` and the picker browser flow to gate rows.

## Self-Check: PASSED

- Files: `toolkit/viewer/app.js`, `toolkit/viewer/index.html`, `mods/ampang/overlay/index.html`, `tools/check-viewer.js`, `tools/check-title-layout.js` exist (modified); SUMMARY at `.planning/phases/21-handoff-deploy/21-04-SUMMARY.md`.
- Commits: `1bbbc46`, `02cf04c`, `7d30840` present in git log.

---
*Phase: 21-handoff-deploy*
*Completed: 2026-12-10*
