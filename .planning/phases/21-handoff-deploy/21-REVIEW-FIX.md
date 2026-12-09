---
phase: 21-handoff-deploy
fixed_at: 2026-12-10T03:54:01Z
review_path: .planning/phases/21-handoff-deploy/21-REVIEW.md
iteration: 1
findings_in_scope: 21
fixed: 21
skipped: 0
status: all_fixed
---

# Phase 21: Code Review Fix Report

**Fixed at:** 2026-12-10T03:54:01Z
**Source review:** `.planning/phases/21-handoff-deploy/21-REVIEW.md`
**Iteration:** 1

**Summary:**
- Findings in scope: 21 (1 Critical, 11 Warning, 9 Info)
- Fixed: 21
- Skipped: 0

The fix run was made on `master` in-tree: `git worktree add` refuses the
already-checked-out `master` branch in this environment (the same limitation
recorded in `14-REVIEW-FIX.md` and `19-REVIEW-FIX.md`, where a fresh worktree
also mis-hashes bytes because of `core.autocrlf=true`). Each fix group is an
atomic commit, so the history stays bisectable.

## Fixed Issues

### CR-01: The viewer map is 0 px tall in the default (compare-off) layout

**Files modified:** `toolkit/viewer/index.html`, `tools/check-viewer.js`
**Commit:** `c871185`
**Applied fix:** `.map-pane` now declares `height: 100%`. Confirmed from the CSS
itself: every child of the pane (`#map`, the caption) is absolutely positioned,
so the pane had zero content height while `#map-pair` (absolute, inset 0) is
viewport-tall; the percentage now resolves against it in base mode, and the
compare grid stretches the pane as before. `check-viewer` gained a static
`map-pane-height` mark (`mapPaneHeightProblems`): the base `.map-pane` rule must
declare a height (or a stretching display) and `#map-pair` must stay
`position:absolute; inset:0`. `--self-check` runs the same predicate over a copy
with the height removed (the exact bug shape) and requires it to be caught.
No headless measurement was added: browser-level proof stays Phase 22 per the
review and the phase split.

### WR-01: The failure panel can never show the verb's error message

**Files modified:** `toolkit/viewer/create.js`, `tools/check-create-ui.js`
**Commit:** `009c82e`
**Applied fix:** new `jobErrorMessage(status)` helper reads the legacy string
shape and the server's object shape (`{ verb, stage, message }` → `err.message`),
falling back to the generic copy only when neither exists; `renderFailure` uses
it. `check-create-ui` extracts the function and asserts both branches, with a
mutation that drops the object branch and must be caught by the same predicate.

### WR-02: Deploy ships whatever is in the shared world dir

**Files modified:** `toolkit/lib/jobs.js`, `tools/check-handoff.js`
**Commit:** `04b3a18`
**Applied fix:** `deployJob` now runs `deployIdentityProblems` before touching
`deployState`: the SHA-256 of `worldDir/map.json` must equal
`job.result.census.outputs['map.json']`, and the shared
`overlay/generation-record.json` sidecar, when readable, must name this job's
world path. A mismatch is a 409 whose message names both hashes / the sidecar
path. `settleCancelled` no longer deletes the world unconditionally: the job
snapshots the world dir's identity (existence + map.json hash) before writing,
and `removeWorldArtifacts` removes the tree only when this job changed it
(generate-world swaps the tree atomically with tmp+rename, so the snapshot is an
exact test - chosen over the review's "generate ran" flag because it also covers
a rename that landed before a failure). The killed generate's `.tmp-`/`.old-`
siblings are still always removed. Probes in `check-handoff`: the real world is
accepted, one byte appended to `map.json` gets a 409 naming the mismatch, and
the restored bytes deploy 200.

### WR-03: The deploy route accepts any allowlisted world

**Files modified:** `toolkit/lib/jobs.js`, `tools/check-handoff.js`
**Commit:** `04b3a18`
**Applied fix:** chose the restriction: `deployWorldProblem(world)` returns
`deploy is only available for the putrajaya_test world (got {world})` and
`deployJob` answers 400 for anything else, before any assembly. Only the
three-world assembly is wired for the creation build, so a metro/ampang job can
no longer clobber `builds/creation` with a different build kind. The predicate
is unit-proven in `check-handoff --self-check` (putrajaya accepted, metro
refused). A full route-level negative would need a second completed non-Putrajaya
generation; recorded as not run (the route check is the same one-line call).

### WR-04: Base-mode viewer panel is missing the UI-SPEC max-height and scroll

**Files modified:** `toolkit/viewer/index.html`, `tools/check-viewer.js`
**Commit:** `4a4666e`
**Applied fix:** `.panel` gained `max-height: calc(100vh - 32px)` and
`overflow-y: auto` (the locked UI-SPEC values); `body.compare .panel` overrides
the cap with `max-height: none` so the docked column stays full height.
`check-viewer` asserts both rules' declarations.

### WR-05: Compare can be checked before the map exists

**Files modified:** `toolkit/viewer/index.html`, `toolkit/viewer/app.js`, `tools/check-viewer.js`
**Commit:** `82c219b`
**Applied fix:** `#compare-toggle` starts `disabled` in the markup and is enabled from `map.on('load')`;
the `setCompare` guard stays. `check-viewer` asserts the disabled attribute, the
enable token and that it sits inside the load handler.

### WR-06: A second compare enable during the reference fetch builds an empty reference map

**Files modified:** `toolkit/viewer/app.js`, `tools/check-viewer.js`
**Commit:** `82c219b`
**Applied fix:** `loadReference` caches the in-flight promise (`reference.promise`)
before its first await and returns it for every later caller, so a fast
uncheck/recheck awaits the same fetch; `setCompare` builds the second map only
when `!reference.failed && Array.isArray(reference.features)`.
`check-viewer` pins both tokens.

### WR-07: Picking a map carries the camera hash

**Files modified:** `toolkit/viewer/app.js`, `tools/check-viewer.js`
**Commit:** `82c219b`
**Applied fix:** `choosePin` no longer appends `location.hash` to the assign URL
(the hash describes the map being left and suppresses the new pin's fit). The
assertion is scoped to the extracted `choosePin` body, which also resolves
IN-03.

### WR-08: Create world is enabled with no selection

**Files modified:** `toolkit/viewer/create.js`, `tools/check-create-ui.js`
**Commit:** `f7fb7db`
**Applied fix:** new `syncCreateButton()` is the single derivation:
`disabled = busy || !(selection.centre || sourcePin)`, owning the two locked
reasons (`Pick a location first.` / `A world job is already queued or running.`)
and leaving any server-refusal message alone. It is called from `syncPanel`
(so every commit), `renderJob`, `initSourcePin` and the source-pin clear.
`resetCreateButton` delegates to it. `check-create-ui` asserts the derivation
and the reasons, and a mutation that drops `hasSelection` must be caught.

### WR-09: Polling never terminates on non-ok responses

**Files modified:** `toolkit/viewer/create.js`, `tools/check-create-ui.js`
**Commit:** `f7fb7db`
**Applied fix:** a 404 in `pollJob` is terminal: `settleJobGone()` clears the
timer, drops the job id, disables Cancel, writes `This job no longer exists on
the server.` and re-enables create through the `jobGone` flag (the displayed
state word is not advanced, per the poll-failure contract). Backoff stays for
network/5xx only. `check-create-ui` asserts the 404 branch settles and returns,
with a mutation renaming the status that must be caught.

### WR-10: One-click deploy wipes the target build non-atomically

**Files modified:** `toolkit/lib/deploy.js`, `toolkit/lib/jobs.js`, `tools/check-handoff.js`
**Commit:** `04b3a18`
**Applied fix:** new `swapBuildDir(staging, target)` in `deploy.js`: the old tree
is renamed aside, the staged tree renamed in, renames retried with a blocking
backoff (`Atomics.wait`; the route is synchronous), the previous tree restored if
the second rename fails, and errors name the locked path. `deployJob` assembles
into `builds/.staging-<world>-<id>` (cleaned in a `finally`) and swaps only on a
successful assembly. `check-handoff --self-check` proves the replace and the
missing-staging refusal that leaves the target untouched.

### WR-11: Retry has no in-flight guard and mishandles 409/429

**Files modified:** `toolkit/viewer/create.js`, `tools/check-create-ui.js`
**Commit:** `4a1001f`
**Applied fix:** `postJob` disables `#job-retry` for the POST's duration
(try/finally) and handles `409` (locked `A world job is already queued or running.`
plus `adoptExistingJob()` so polling resumes on the live job) and `429` (the
server's queue-full message). `check-create-ui` asserts the guard and both
branches in the extracted function.

### IN-01: `fallbackPct` can be 0 when the default bucket is absent

**Files modified:** `toolkit/lib/jobs.js`, `tools/check-handoff.js`
**Commit:** `04b3a18`
**Applied fix:** `bucketsReported` gates both `fallbackPct` and `heights.total`:
with any of measured/levels/default absent they are `null`, never a share computed
from placeholder zeros. `check-handoff --self-check` adds a `{measured: 5}` case
asserting `fallbackPct`, `heights.default` and `heights.total` are all null.

### IN-02: The census provenance check is partly self-referential

**Files modified:** `tools/check-handoff.js`
**Commit:** `04b3a18`
**Applied fix:** the census section now recomputes SHA-256 of `map.json`,
`landuse.png` and `minimap.png` from the world dir and compares them with
`result.census.outputs` (and with the sidecar's own claim), and asserts the
manifest-derived counts (`buildings`, `roads`, `water`, `drivable`) against the
pin manifest the job consumed.

### IN-03: check-viewer's query-preservation assertion is satisfied by another function

**Files modified:** `tools/check-viewer.js`
**Commit:** `82c219b`
**Applied fix:** `choosePin` is extracted with the existing balanced-brace helper
and the query-preservation (and assign) assertions run on that body only.

### IN-04: The "every fetch builds through jobUrl" check is a count threshold

**Files modified:** `tools/check-create-ui.js`
**Commit:** `823f293`
**Applied fix:** the count threshold was replaced by a balanced-paren scan of
every `fetch(` in the job-controller region (from `jobUrl` to EOF): each
argument must be `jobUrl(...)` or the single `JOBS_URL` literal. A new mutation
inserting a raw `fetch('/__jobs/' + id)` must be caught.

### IN-05: check-handoff mutates shared roots and can leave debris

**Files modified:** `tools/check-handoff.js`
**Commit:** `04b3a18`
**Applied fix:** the fixture pin is uniquely named
(`handoff-fixture-<pid>-<base36 time>`) and a start sweep removes stale
same-prefix entries older than an hour (so a concurrent run's live fixture is
never removed); the deploy section now generates its `--from-world` tree inside
the run's scratch dir instead of `mods/creation/overlay/maps/putrajaya_test`.

### IN-06: `/__creation/index.json` answers every HTTP method

**Files modified:** `toolkit/lib/serve.js`, `tools/check-handoff.js`
**Commit:** `04b3a18`
**Applied fix:** the route answers `405` with `Allow: GET, HEAD` for any other
method; `check-handoff` probes a POST and asserts the 405 and the Allow header.

### IN-07: Deploy state is not part of the job status

**Files modified:** `toolkit/lib/jobs.js`, `toolkit/viewer/create.js`, `tools/check-handoff.js`, `tools/check-create-ui.js`
**Commit:** `04b3a18`
**Applied fix:** `statusOf` includes `deployState` when set; `renderDone`
restores `Deployed`/`Deploying…` (button text, disabled state and the status
line) from the payload. `check-handoff` asserts the status reports
`deployState: "deployed"` after a deploy; `check-create-ui` asserts `renderDone`
consumes it.

### IN-08: check-title-layout resets the first viewport from a field that does not exist

**Files modified:** `tools/check-title-layout.js`
**Commit:** `823f293`
**Applied fix:** `rec.viewportW || 1280` / `rec.viewportH || 720` → `vp.w` / `vp.h`.

### IN-09: `sourceBbox` is dead state on the create page

**Files modified:** `toolkit/viewer/create.js`
**Commit:** `a074716`
**Applied fix:** removed it entirely (init, clone, gesture reset, clear, result
select) - it was stored and cleared but never read.

## Notes

- **Worktree:** `git worktree add` refused the checked-out `master` branch
  (`'master' is already used by worktree at 'X:/Donlod/cyber-ampunk'`), the same
  environment limitation recorded by earlier fix runs in this repo; fixes were
  applied in-tree on `master` as atomic commits instead.
- **No contract change:** the UI-SPEC routes, copy and tokens are untouched
  (the added panel scroll rule is the locked UI-SPEC value; the compare toggle's
  temporary `disabled` attribute is state, not copy).
- **Not run:** a route-level negative for WR-03 with a completed non-Putrajaya
  job (needs a second full generation; the predicate is unit-proven instead),
  and a headless browser measurement of CR-01 (Phase 22 per the phase split -
  the static predicate catches the zero-height class now).

## Verification

- `node tools/check-viewer.js` → PASS (all marks, incl. new `map-pane-height`)
- `node tools/check-viewer.js --self-check` → PASS (incl. `map-pane-height-self-check`)
- `node tools/check-create-ui.js` → PASS
- `node tools/check-create-ui.js --self-check` → PASS (all mutations caught)
- `node tools/check-handoff.js` → PASS (`wiresVisualOnly`, `deployFromWorld`, `censusAndDeploy`, `creationIndex`)
- `node tools/check-handoff.js --self-check` → PASS (20 cases, incl. the new census/identity/swap/world cases)
- `node tools/check-jobs.js` → PASS (failures: [])
- `node tools/check-putrajaya-world.js` → PASS (all marks)
- `node tools/check-capture.js` → PASS (`RESULT: unmutated`)

---

_Fixed: 2026-12-10T03:54:01Z_
_Fixer: OpenCode (gsd-code-fixer)_
_Iteration: 1_
