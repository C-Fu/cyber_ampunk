---
phase: 21-handoff-deploy
reviewed: 2026-12-09T18:53:36Z
depth: standard
files_reviewed: 16
files_reviewed_list:
  - toolkit/lib/generate-world.js
  - toolkit/lib/jobs.js
  - toolkit/lib/serve.js
  - toolkit/lib/deploy.js
  - toolkit/index.js
  - toolkit/viewer/create.js
  - toolkit/viewer/create.html
  - toolkit/viewer/create.css
  - toolkit/viewer/app.js
  - toolkit/viewer/index.html
  - mods/ampang/overlay/index.html
  - tools/check-handoff.js
  - tools/check-viewer.js
  - tools/check-create-ui.js
  - tools/check-title-layout.js
  - tools/check-jobs.js
findings:
  critical: 1
  warning: 11
  info: 9
  total: 21
status: issues_found
---

# Phase 21: Handoff & Deploy — Code Review Report

**Reviewed:** 2026-12-09T18:53:36Z
**Depth:** standard
**Files Reviewed:** 16
**Status:** issues_found

## Summary

The server-side half of the phase is in good shape: the closed submission schema, frozen argv templates, containment checks, request guards and the server-derived deploy target all hold up, and I found no path-traversal, injection or CSRF hole in the Phase 21 additions. The new `/__creation/index.json` route is read-only and only echoes grammar-validated direct children of the creation root.

The weak half is the client and the checks that are supposed to prove it. One Critical defect shipped past the static checks: the Phase 21 `.map-pane` wrapper around the viewer's `#map` has no height in the default (compare-off) layout, so the viewer's map measures 0 px tall until Compare is enabled (measured in headless Chrome, see CR-01). Several Warning-class client bugs also survive because the checks assert source tokens rather than behaviour: the failed-job panel can never show the real verb error (WR-01), the deploy route can ship a different generation than the job it names (WR-02), and the compare view has two state races (WR-05/WR-06).

## Critical Issues

### CR-01: The viewer map is 0 px tall in the default (compare-off) layout

**File:** `toolkit/viewer/index.html:18-21` (CSS), `toolkit/viewer/index.html:215-218` (markup)
**Issue:** Phase 21 wrapped the map in `.map-pane`:

```
  #map { position: absolute; inset: 0; }        // line 18
  #map-pair { position: absolute; inset: 0; }   // line 19
  .map-pane { position: relative; min-width: 0; } // line 20
```

and the markup is `<div id="map-pair"><div class="map-pane"><div id="map"></div>…`. `#map` is absolutely positioned against `.map-pane` (which is `position: relative`), but `.map-pane` has no height in base mode: all of its children are absolutely positioned, so its content height is 0. `#map-pair` is 720 px tall, the pane inside it is 0 px, and therefore the map canvas is clipped to nothing.

This was measured in headless Chrome against `node toolkit/index.js serve builds/creation --port 8799 --host 127.0.0.1`, loading `/__viewer/` at 1280×720:

- base mode: `#map` = 1280 × **0**, `.map-pane` = 1280 × **0**, `#map-pair` = 1280 × 720 (canvas 1280 × 300, invisible);
- with Compare checked: `#map` = 479.5 × 720, `#map-compare` = 479.5 × 720.

So the viewer's primary surface only becomes visible while the compare toggle is on, and collapses again when it is unchecked.

**Impact:** The default viewer is blank for real users. `21-VERIFICATION.md` marks RESULT-04 verified from static markup and explicitly defers browser-level proof to Phase 22, which is exactly how this passed.
**Fix:**

```css
.map-pane { position: relative; min-width: 0; height: 100%; }
```

(or make `#map-pair { display: grid; grid-template-columns: 1fr; }` in base mode, which stretches the pane like the compare layout already does). Add a browser check that `#map` has non-zero height in base mode.

## Warnings

### WR-01: The failure panel can never show the verb's error message

**File:** `toolkit/viewer/create.js:1342`
**Issue:**

```js
jobErrorMessageEl.textContent = typeof status.error === 'string' && status.error ? status.error : 'The job did not report an error message.';
```

but the server always sends `error` as an object. `toolkit/lib/jobs.js:717` sets `e.jobError = { verb: phase, stage: verbStage || 'unknown', message }`, `:868` assigns it to the job, and `:710` puts it on the status payload (`if (job.state === 'failed' && job.error) out.error = job.error;`). The string branch is therefore dead and the UI always renders the generic fallback.

**Impact:** A failed world job shows no cause at all (the UI-SPEC copy contract's "Verb error message" row is unmet), even though the message is already in the payload.
**Fix:** Handle both shapes, e.g.

```js
const err = status.error;
const message = typeof err === 'string' ? err
  : (err && typeof err.message === 'string' ? err.message : 'The job did not report an error message.');
```

and add a `resultsPanelFailures` fixture whose status carries `error: { verb: 'generate-world', stage: 'graph', message: '…' }`.

### WR-02: Deploy ships whatever is in the shared world dir — no identity check against the job's census

**File:** `toolkit/lib/jobs.js:978-982` (`fromWorld: job.dirs.worldDir`), `:295` (shared world dir), `:673-683` (`settleCancelled` → `removeWorldArtifacts(job)` unconditionally)
**Issue:** Every job for a world writes the same directory (`worldDir = path.join(repoRoot, 'mods','creation','overlay','maps', value.world)`, line 295), and the duplicate-world guard only applies while a job is queued/running. Once job A is done, job B for the same world may run and overwrite that tree (a cancelled B even deletes it: `settleCancelled` calls `removeWorldArtifacts(job)` at line 676 regardless of whether B wrote anything). `deployJob` then deploys whatever currently sits there:

```js
result = deploy(
  path.join(repoRoot, 'mods', 'ampang'),
  path.join(repoRoot, BUILD_REL),
  { map: job.world, fromWorld: job.dirs.worldDir, captureDir: path.join(repoRoot, 'captures', 'live') }
);
```

**Impact:** A stale create-page tab (job A done, shown census A) can deploy generation B under `putrajaya_test`, or fail with a 500 if B's cancel removed A's output. PITFALLS H2 explicitly requires the deployed tree to be checked against the job's pin/params by hash, "not just the name".
**Fix:** Before deploying, recompute the SHA-256 of `job.dirs.worldDir/map.json` and require it to equal `job.result.census.outputs['map.json']`; refuse with a 409 naming the mismatch otherwise. In `settleCancelled`, remove the world dir only when this job actually wrote it (set a flag once its generate child produced output).

### WR-03: The deploy route accepts any allowlisted world, but only `putrajaya_test` builds the three-world tree

**File:** `toolkit/lib/jobs.js:981` (`map: job.world`); `toolkit/lib/deploy.js:112-122`
**Issue:** `validateSubmission` accepts `metro`, `ampang` and `putrajaya_test` (`jobs.js:171`), and `submit`/`deployJob` carry `job.world` straight into `deploy()`. `deploy()` only routes `opts.map === 'putrajaya_test'` to `deployThreeWorld`; `ampang` goes to `deployAmpangBase` (which wipes the target and ships an ampang-only build), everything else to the generic capture+overlay path. All of them write the same constant `builds/creation`, and `--from-world` is silently ignored for the non-putrajaya paths.
**Impact:** A done job for `metro`/`ampang` (submittable through the documented API, and exercised by `check-jobs`) can clobber the creation build with a completely different build kind.
**Fix:** In `deployJob`, refuse unless the job's world is the deploy identity (`putrajaya_test`), or keep a server-side `world → {buildDir, deploy kind}` table; never let a non-three-world job write the creation build.

### WR-04: Base-mode viewer panel is missing the UI-SPEC max-height and scroll

**File:** `toolkit/viewer/index.html:36-50` (`.panel`)
**Issue:** The locked layout contract (`21-UI-SPEC.md:63`) requires the panel to be `max-height: calc(100vh - 32px)` with its own scroll in base mode. The rule sets width/max-width/padding but no `max-height`/`overflow-y` (it only does so inside `body.compare`). Measured panel height: 559 px at both 1280×720 and 1280×600, with `overflow-y: visible`. Since the page is `html, body … overflow: hidden` (line 10), any viewport shorter than ~591 px clips the bottom of the panel with no scrollbar.
**Impact:** On short windows the Road labels checkbox, honesty caption or attribution become unreachable; the new Maps/Compare sections made the panel taller.
**Fix:** Add to `.panel`:

```css
max-height: calc(100vh - 32px);
overflow-y: auto;
```

### WR-05: Compare can be checked before the map exists and stays checked with no effect

**File:** `toolkit/viewer/app.js:615-616`, `:661-663`
**Issue:**

```js
async function setCompare(on) {
  if (!map) return;
```

The `#compare-toggle` change listener is live from page load, while `map` is only assigned after `/__extract/active.json` and the features fetch complete (`:782`). Toggling during that window leaves the checkbox checked, does nothing, and no load handler re-applies it.
**Impact:** State desync: the user sees Compare checked but no docked panel/split, and must uncheck/recheck.
**Fix:** Disable the toggle until the map is ready (enable it in `map.on('load')`), or remember the desired state and apply it once the map exists.

### WR-06: A second compare enable during the reference fetch builds an empty reference map

**File:** `toolkit/viewer/app.js:568-583`, `:637-652`
**Issue:** `loadReference()` sets `reference.pin = putrajayaPin` synchronously *before* awaiting the fetch, and returns immediately when `reference.pin !== null`:

```js
async function loadReference() {
  if (reference.pin !== null) return;
  reference.pin = putrajayaPin;
  …
  const data = await res.json();
```

If the user unchecks and rechecks Compare while that fetch is in flight, the second `setCompare(true)` resumes with `reference.features === null`, `splitByKind(null)` yields empty buckets, and `compareMap` is created from empty sources (`if (!compareMap)` at `:642`). When the fetch resolves nothing rebuilds the sources, so the reference pane stays empty for the page lifetime.
**Impact:** Permanent empty reference map after a fast toggle; the counts table can later show real numbers, making the desync confusing.
**Fix:** Cache the in-flight promise (`reference.promise ??= …; await reference.promise`) and only create `compareMap` when `reference.features` is non-null (or update its sources once the data lands).

### WR-07: Picking a map carries the camera hash, suppressing the new pin's opening fit

**File:** `toolkit/viewer/app.js:279`, `:771-776`, `:814-826`
**Issue:** `choosePin` assigns `location.assign(`${location.pathname}?${q}${location.hash}`)`, so the previous map's MapLibre camera hash (`hash: true`) survives the reload. On load, `hadHash` is true and the fit branch is skipped (`if (!hadHash && !hashMovedDuringLoad) { … fitBounds … }`).
**Impact:** Choosing a pin (possibly in a different city) opens it at the old map's camera, so the user can see an empty viewport. The UI-SPEC only requires preserving `mode`/`labels` and mapping `root`.
**Fix:** Drop `${location.hash}` from the assign URL (the fragment is cleared on navigation), or carry it only when `pin`/`root` did not change.

### WR-08: Create world is enabled with no selection, against the locked UI-SPEC

**File:** `toolkit/viewer/create.js:1507-1513`; `toolkit/viewer/create.html:81`
**Issue:** The contract (`21-UI-SPEC.md:287`, "With no selection: disabled + `Pick a location first.`") is not implemented: `submitWorld()` only writes the reason after a click, `#create-world` has no `disabled` attribute, and nothing derives its state from `selection.centre || sourcePin`. Browser-measured at load: `#create-world.disabled === false`, `#create-reason` text `""`.
**Impact:** Contract deviation; the user can click a button that cannot do anything.
**Fix:** In `syncPanel`/`commitSelection`, set `createWorldEl.disabled` and the reason from `!(selection.centre || sourcePin)` (keeping the queued/running override).

### WR-09: Polling never terminates on non-ok responses

**File:** `toolkit/viewer/create.js:1408-1416`
**Issue:** Every non-ok response (including 404) increments `pollFailures` and reschedules forever; only a parsed terminal state stops the chain (`:1405`). The registry is in-memory (`toolkit/lib/jobs.js:572-574`) and terminal records are pruned (`FINISHED_KEEP`), so a 404 is a normal outcome after a server restart or prune.
**Impact:** The page shows `Reconnecting…` indefinitely and the world-create button stays disabled; only a reload recovers.
**Fix:** Treat 404 as terminal ("this job no longer exists"), stop polling, settle the block and re-enable create; keep the backoff only for network/5xx failures.

### WR-10: One-click deploy wipes the target build non-atomically

**File:** `toolkit/lib/deploy.js:37-41`, `:389`; `toolkit/lib/jobs.js:978-981`
**Issue:**

```js
if (!opts.noClean) {
  fs.rmSync(buildDir, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(path.resolve(buildDir)), { recursive: true });
  fs.cpSync(sourceDir, buildDir, { recursive: true });
}
```

The deploy route runs this synchronously against `builds/creation`, which may be the very tree an open game tab is being served from; a Windows lock or antivirus hold can throw mid-copy and leave a half-written build (PITFALLS H1).
**Impact:** A failed or concurrent deploy leaves `builds/creation` unusable and can break the running game tab; the retry then starts from the broken state.
**Fix:** Assemble into `builds/.staging-<world>-<id>`, verify the entry/map names there, then swap by rename with retries; keep the previous tree on failure and name the locked path in the error.

### WR-11: Retry has no in-flight guard and mishandles 409/429

**File:** `toolkit/viewer/create.js:1516-1520`, `:1454-1505`, `:1436-1442`
**Issue:** `retryJob()` calls `postJob()` without disabling `#job-retry`; `postJob` only handles 202/400/403/413/415/404. A fast double click sends two POSTs; the second gets 409 (duplicate world), falls through to `Could not reach the job server…` (`:1503`), and `resetCreateButton()` reads the still-stale `#job-state` state so it can re-enable `#create-world` while a job is live.
**Impact:** Misleading error copy and a transient re-enabled button during a running job (the server still refuses the duplicate, so no second job is created).
**Fix:** Disable Retry for the duration of the POST; handle 409 (`A world job is already queued or running.`) and 429 (queue full) explicitly.

## Info

### IN-01: `fallbackPct` can be 0 when the default bucket is absent

**File:** `toolkit/lib/jobs.js:260-280`
**Issue:** `dflt` is 0 when `heights.default` is absent, so with e.g. `{measured: 5}` the census reports `fallbackPct: 0` while `heights.default` renders `not reported` — the "absent numbers are null, never 0" contract is broken for this field.
**Fix:** Compute `fallbackPct` only when all three buckets are finite numbers (`Number.isFinite(heights.default)` etc.).

### IN-02: The census provenance check is partly self-referential

**File:** `tools/check-handoff.js:605-606`, `:362-373`
**Issue:** `deepEqual(result.census.outputs, sidecar.outputsSha256)` compares the sidecar hashes that `buildCensus` just read back to the same file, not to the bytes on disk; and the mutation-proven `censusProblems` predicate never checks `buildings/roads/water/drivable` against the pin manifest (neither does the run section).
**Fix:** Recompute SHA-256 of `map.json`, `landuse.png`, `minimap.png` from the world dir and compare; assert the manifest-derived counts too.

### IN-03: check-viewer's query-preservation assertion is satisfied by another function

**File:** `tools/check-viewer.js:1262-1263`
**Issue:** It asserts `appText.includes('new URLSearchParams(location.search)')`, a string already present in `syncQuery` (`app.js:162-166`), so `choosePin` could stop preserving the query and the check would still pass.
**Fix:** Extract the `choosePin` body (the `extractFunctionBalanced` helper already exists) and assert the query handling there.

### IN-04: The "every fetch builds through jobUrl" check is a count threshold

**File:** `tools/check-create-ui.js:525-526`
**Issue:** `jobUrlFetches.length < 3` only fails if fewer than three `fetch(jobUrl(` calls remain; a newly added raw `fetch('/__jobs/' + id)` would pass.
**Fix:** Assert that every `fetch(` call in the job controller is either `fetch(jobUrl(` or one of the two known literal calls (`JOBS_URL` submit/list).

### IN-05: check-handoff mutates shared roots and can leave debris

**File:** `tools/check-handoff.js:688-696`, `:728-731`, `:471-475`, `:543-545`
**Issue:** The check writes synthetic pins into the real `mods/creation/extract`, generates into `mods/creation/overlay/maps/putrajaya_test`, and copies pins; cleanup exists only in `finally`. A killed process leaves fake pins that the picker will list and a world the deploy section may ship.
**Fix:** Use uniquely named entries and a best-effort sweep at start (the jobs startup sweep only removes `.tmp-`/`.old-`), or run against a throwaway creation root where the route allows it.

### IN-06: `/__creation/index.json` answers every HTTP method

**File:** `toolkit/lib/serve.js:414-418`
**Issue:** The route writes the index for POST/PUT/DELETE as well; there is no method check.
**Fix:** Answer 405 unless `GET`/`HEAD`.

### IN-07: Deploy state is not part of the job status, so a reload re-enables Deploy

**File:** `toolkit/lib/jobs.js:699-713`; `toolkit/viewer/create.js:1309-1312`
**Issue:** `statusOf` has no `deployState`, so after a page reload the Deploy button is active again for an already-deployed job; the click gets 409 `already deployed`, rendered as `Deploy failed: already deployed`.
**Fix:** Include `deployState` in the status payload and restore the `Deployed` state in `renderDone`.

### IN-08: check-title-layout resets the first viewport from a field that does not exist

**File:** `tools/check-title-layout.js:1099`
**Issue:** `page.setViewportSize({ width: rec.viewportW || 1280, height: rec.viewportH || 720 })` — `rec` has `viewport` (a string), not `viewportW/H`, so it always resets to 1280×720. Harmless only because `i === 0` is 1280×720; reordering `VIEWPORTS` would silently measure the resize refit at the wrong size.
**Fix:** Use `vp.w`/`vp.h`.

### IN-09: `sourceBbox` is dead state on the create page

**File:** `toolkit/viewer/create.js:270`, `:512-518`, `:1109`
**Issue:** `selection.sourceBbox` is stored, cloned and cleared but never read anywhere (the check even asserts `bboxFromSelection` does not reference it).
**Fix:** Remove it, or consume it where it was intended.

---

_Reviewed: 2026-12-09T18:53:36Z_
_Reviewer: OpenCode (gsd-code-reviewer)_
_Depth: standard_
