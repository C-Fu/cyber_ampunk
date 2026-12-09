---
phase: 21-handoff-deploy
plan: 02
subsystem: ui
tags: [create-page, results-panel, job-polling, census, deploy, launch-hint, clipboard, check-create-ui, mutation-fixtures]

# Dependency graph
requires:
  - phase: 19-job-server-foundation-creation-root
    provides: /__jobs control plane, request guards (Origin/Host/JSON content type), status payload
  - phase: 20-create-page-location-input
    provides: selection state {centre,w,h,sourceBbox}, commitSelection, URL state, geocode seam, check-create-ui sections
provides:
  - "create.html section#world-section: the third panel section with the full Phase 21 component inventory and the three live-region roles"
  - "create.js world job controller: submit/adopt/poll/render/census/failure/deploy/launch/copy, jobUrl UUID guard"
  - "create.css results-panel styles: job card, 160px log tail, census dl with the 20/600 #FBBF24 fallback row, launch rows, data-state colours"
  - "check-create-ui results-panel section + resultsPanelFailures predicate with seven caught mutations, launch URL allowlisted exactly once"
affects: [22]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "One setTimeout chain per job: schedule the next poll only after the current request settles (no overlap); a failure never advances the displayed state"
    - "State announcement keyed on `state:stage` so a polite live region speaks on change only, never per tick"
    - "Census as a definition list built with createElement/textContent; the fallback share is payload-computed or recomputed from the histogram, never a literal"
    - "Every job URL goes through jobUrl(id), which throws unless the server id matches the UUID grammar (T-21-04)"
    - "One pure resultsPanelFailures(html, js, css) predicate shared by the run and the self-check; seven mutated copies of the real files must each be caught while the control passes"

key-files:
  created: []
  modified:
    - toolkit/viewer/create.html
    - toolkit/viewer/create.css
    - toolkit/viewer/create.js
    - tools/check-create-ui.js

key-decisions:
  - "Terminal job states keep #job-cancel visible but disabled (the UI-SPEC's 'disabled for every terminal state with the terminal state shown' wins over hiding it)"
  - "The source-pin clear action also deletes ?pin= from the URL via replaceState so a reload cannot resurrect a dropped pin"
  - "The census reads result.census from the status result or the merged /summary payload; fallbackPct is preferred from the payload and recomputed from heights.default/heights.total when absent"
  - "The fetch-argument resolver follows return expressions of locally declared functions (one more hop, cycle-safe) so fetch(jobUrl(id)) resolves to /__jobs without weakening the check - proven by a helper-returning-external-URL negative fixture"
  - "Retry stores and re-POSTs the last normalized submission body; after a reload adoption (no stored body) it falls back to the current selection/pin body"

patterns-established:
  - "Allowlisted-URL accounting grows with each locked URL: strip in the scan, require exactly one occurrence in the file set, and prove a wrong-port variant still fails"
  - "Mutation self-check over the real file text: control passes, each of seven named mutations must both change the text and be caught"

requirements-completed: [RESULT-01, RESULT-02, RESULT-03]

# Metrics
duration: 25min
completed: 2026-12-09
---

# Phase 21 Plan 02: Handoff & Deploy (Create Page Results Panel) Summary

**The create page's World section: one setTimeout job poll with terminal stop and 5 s reconnect backoff, a cancel that is itself the confirmation, retry-as-new-job, an honest census definition list whose first row is the computed height-fallback share at 20/600 #FBBF24, an Open-viewer handoff on the new pin, and a one-click deploy that ends in the exact copyable serve command and game URL - pinned by a check that proves each of seven mutations can fail.**

## Performance

- **Duration:** ~25 min (task commits span 22:54 → 23:10 +08:00)
- **Started:** 2026-12-09 (approx.)
- **Completed:** 2026-12-09T23:13:31+08:00
- **Tasks:** 3
- **Files modified:** 4

## Accomplishments

- `create.html` gains `section#world-section` as the third section of the 360px panel with the complete inventory: source-pin line, Create button + reason, the job block (`#job-state` polite live region, stage/poll notes, 160px log tail, Cancel), the census block (definition list, overlay note, new-tab Open viewer + captions), the failure block (`role="alert"`, stage/exit meta, last-20-line log, kept path, Retry), and the deploy block (button, status, launch hint with two copy rows).
- `create.css` adds the contract styles from the existing tokens: the job card (`#070510` surface, 1px border, 4px radius, 8px padding/gap), the exact 160px scroll log, the full-width census `<dl>` (12px muted `<dt>` over 14px `<dd>`, 1px separators, no card) with `dd.census-fallback` at `font-size: 20px; font-weight: 600; color: #FBBF24;`, launch rows with the accent-bordered mono commands, the semantic `data-state` colours for `#job-state` and `#deploy-status`, and explicit `[hidden]` overrides for every flex block.
- `create.js` carries the full controller: fixed `WORLD_NAME = 'putrajaya_test'`, `JOBS_URL = '/__jobs'`, `POLL_INTERVAL_MS = 1000`, `POLL_BACKOFF_MS = 5000`, `POLL_FAILURES_BEFORE_BACKOFF = 3`, `TERMINAL_STATES`, `STATE_WORDS`, the two launch strings, `JOB_ID_RE` and `jobUrl(id)`.
- Submit posts `{kind:'world', world:WORLD_NAME, pin}` (pin branch wins when `?pin=` is valid) or `{kind:'world', world:WORLD_NAME, center:[6dp lat,6dp lon], bbox:[w,h]}`; 202 adopts and polls; 400/403/413/415 show the server `error` verbatim; 404 shows the exact `--jobs --host 127.0.0.1` recovery line; other/network failures show the unreachable copy. The button stays disabled with `A world job is already queued or running.` while the current job is non-terminal.
- Polling is one `setTimeout` chain: success resets the failure count and renders; three consecutive failures set `Reconnecting…` and 5 s until one success; a failed poll never advances the displayed state; terminal states return before the next schedule.
- `#job-state` mutates only when the `state:stage` key changes (`Running: {stage}` / `Failed at {stage}` / plain terminal word); `#job-stage` is `Stage: {stage} · Elapsed: {m}m {ss}s`; `#poll-note` is `Updating every 1 s…` only while queued/running; `#job-log` is the verbatim tail.
- Cancel is disabled for every terminal state, shows `Cancelling…` in flight, and a 409 triggers one immediate status refresh. Retry exists only after failure and re-posts the same normalized body as a new job - no auto-retry exists anywhere.
- On done the census renders in the locked order from `result.census` (status result, else `/summary`): `Height fallback` first with the histogram sub-line, then buildings/roads/drivable/water/filler rects/dropped-clipped/skipped/output hashes (8-char display, full hash in `title`); missing fields render `not reported`, never 0. Open viewer is `href=/__viewer/?pin={pin}&root=creation` with `target="_blank" rel="noopener"` only when pin and world are reported, else the `Pin not reported yet.` caption.
- Deploy posts `{}` with JSON content type to `/__jobs/{id}/deploy`; success fills the launch `<code>` elements from the constants, shows the hint and focuses `#launch-heading`; failure re-enables with `Deploy failed: {message}`. Copy uses the Clipboard API with a select-the-text fallback and 1.5 s `Copied` feedback.
- Reload adoption fetches `GET /__jobs` and adopts only the LAST queued/running entry whose `world` is `putrajaya_test`; a jobs-off 404 is silent.
- `tools/check-create-ui.js` now allowlists the single launch URL (stripped in the scan, exactly one occurrence required, wrong-port variant still fails) and carries a `results-panel` section built on `resultsPanelFailures(html, js, css)`: inventory ids once each, `#job-state` as the only progress live region, `#job-error` alert and `#deploy-status` status, all locked copy strings, the `setTimeout` chain with the terminal early return before any schedule, one POST shape per branch, `jobUrl(` at every poll/cancel/deploy fetch, `fallbackPct` with no census literal, the 20/600 #FBBF24 CSS rule, and the new-tab anchor safety.

## Recorded split (honest scope)

- The server routes this panel calls - `GET /__jobs/{id}/summary`, `POST /__jobs/{id}/deploy`, and the `world` field in the `GET /__jobs` list - are delivered by plan **21-03** (wave 2). This plan's proof is **static** (`check-create-ui`); browser-level proof is **Phase 22**. No end-to-end job claim is made here.
- Census wire contract consumed from 21-03: `result = { pin, world, census: { buildings, roads, drivable, water, fillerRects, heights:{measured,levels,default,total}, fallbackPct, dropped, clipped, skipped, wires, outputs } }` with `outputs` keyed by output filename.

## task Commits

Each task was committed atomically:

1. **task 1: add the World section markup and styles** - `b86911a` (feat)
2. **task 2: wire the job controller (submit, poll, census, failure, deploy, launch hint, copy)** - `50147f0` (feat)
3. **task 3: pin the results-panel contract in check-create-ui with negative fixtures** - `3f3fe9c` (feat)

**Plan metadata:** this SUMMARY is committed separately as `docs(21-02): complete handoff panel plan summary`.

## Verify Results per task

| task | Automated verify | Result |
|------|------------------|--------|
| 1 | `node tools/check-create-ui.js` | PASS (10/10 sections) |
| 2 | `node tools/check-create-ui.js` + `node tools/check-viewer.js` | PASS (10/10) / PASS (8 marks) |
| 3 | `cmd /c "node tools/check-create-ui.js && node tools/check-create-ui.js --self-check"` + `node tools/check-viewer.js` + `npm run check:capture` | PASS (11/11 incl. `results-panel`) / PASS (`results-panel-self-check` true, 7/7 mutations caught) / PASS / 333 of 333 unmutated |

## Files Created/Modified

- `toolkit/viewer/create.html` - `section#world-section` with the full inventory; `#job-state`/`#job-error`/`#deploy-status` roles; empty launch `<code>` elements.
- `toolkit/viewer/create.css` - job card, log tail, census dl + fallback rule, launch rows, state colours, hidden overrides.
- `toolkit/viewer/create.js` - world-section refs, controller state, `jobUrl`, submit/adopt/poll/render/census/failure/deploy/copy/source-pin/adoption, wiring in `wirePanel`.
- `tools/check-create-ui.js` - launch URL allowlist + fixtures, function-return resolution with a negative fixture, `resultsPanelFailures` predicate, `results-panel` section, seven-mutation self-check.

## Decisions Made

- Cancel stays visible but disabled on terminal states (the UI-SPEC's disabled rule is explicit; hiding would make the "terminal state shown" requirement impossible).
- The fallback share prefers the payload's `fallbackPct` and recomputes `Math.round(default / total * 1000) / 10` only when absent - the display is never a literal.
- Clearing the source pin also removes `pin` from the URL so a reload cannot bring it back.
- Retry keeps the last submitted body; after a reload adoption it rebuilds from the current selection/pin (no request body is returned by the server).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Fetch-argument resolver could not follow `fetch(jobUrl(id))`**
- **Found during:** task 2 (job controller)
- **Issue:** the plan requires every poll/cancel/deploy URL to be built through `jobUrl(id)`, but `fetchArgViolations` in check-create-ui resolves only literals, templates and `name = expr` assignments - a call to a local helper yielded zero prefixes and would have failed the existing `geocode-seam` section.
- **Fix:** `leadingPrefixes` now follows the `return` expressions of locally declared functions (`resolveFunctionPrefixes`, cycle-safe via the same visited set). The extension is proven not to weaken the check by two new self-check fixtures: `function okUrl(){return '/__extract/active.json'}` passes while `function evilUrl(){return 'https://example.invalid/'}` is caught.
- **Files modified:** tools/check-create-ui.js
- **Verification:** `network-allowlist-self-check` true together with `network-allowlist`, `geocode-seam` and the new `results-panel` section.
- **Committed in:** `50147f0` (task 2 commit)

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** No scope creep - the resolver hop was required for the plan-mandated `jobUrl()` shape; the negative fixture keeps the check strict.

## Issues Encountered

- None. (Plan 21-01 ran in parallel with disjoint files; no index.lock contention occurred.)

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- The panel is complete against the Phase 21 route contract; plan 21-03 delivers the `/summary`, `/deploy` and list-`world` server half it calls.
- `check-create-ui` is ready to be a Phase 22 gate row (`npm run check:create-ui` plus `--self-check`); browser-level proof of the panel states is Phase 22.
- RESULT-01/02/03 UI surfaces are delivered; no captured file was touched (capture 333/333).

## Self-Check: PASSED

- Files: `toolkit/viewer/create.html`, `toolkit/viewer/create.css`, `toolkit/viewer/create.js`, `tools/check-create-ui.js` exist (modified); SUMMARY at `.planning/phases/21-handoff-deploy/21-02-SUMMARY.md`.
- Commits: `b86911a`, `50147f0`, `3f3fe9c` present in git log.

---
*Phase: 21-handoff-deploy*
*Completed: 2026-12-09*
