# Phase 11 Plan 03: Selection Contract Summary

**`--scenario select` proves the pick end-to-end (one map, one import, no re-mount, audio running with engine nodes) and `--direct-url` proves both deep links boot past the shell; three broken builds fail with the right marker and nothing else.**

## Performance

- **Duration:** ~3 h
- **Started:** 2026-12-03T17:50Z
- **Completed:** 2026-12-04T00:30Z
- **Tasks:** 4
- **Files modified:** `toolkit/lib/verify.js`, `package.json`, this summary; new `tools/check-select-gate.js`

## Accomplishments

- **`--scenario select [--map-name ampang|metro]`** — clicks the world card, waits for the HUD, and verdicts on eleven named markers:
  `mapJsonFetches`, `mapPathMatches`, `mapNameMatches`, `zeroMetroFetches` (or `zeroAmpangFetches`), `titleNotRemounted`, `audioRunning`, `audioInstances`, `audioNodesCreated`, `singleBundleRequest`, `noRenavigation`, `hudRevealed`.
- **Map identity is read from the response body**, not from disk: a `response` listener captures the `map.json` body the page actually received and compares its `name` to the requested world. Disk is reported as `declaredMapName` for diagnostics. This is what makes the swapped-world negative attributable (`mapPathMatches:true`, `mapNameMatches:false`).
- **Shell markers** kept in the verdict: `shellDataShell` (`static`), `shellDataReady` (`true`), `bothWorldButtonsEnabled`, `bootStatusStateAtReady` (`ready`), `bootStatusStateAfterPick` (`chosen`).
- **Audio proof is two-sided (T-11-01):** `audioRunning` requires ≥1 `AudioContext` whose state is `running`; `audioNodesCreated` independently requires ≥1 engine node (`AudioWorkletNode` + `BufferSource`, D-13's ampang hard gate). Observed: `{"worklet":1,"bufferSource":7,"oscillator":4,"constantSource":0}`, `addModules:2`.
- **`--direct-url` (BOOT-04)** — one fresh page per world for `/?map=metro&nointro` then `/?map=ampang&nointro`, each with `noShellOnDirect`, `singleBundleRequest`, `mapJsonFetches`, `mapPathMatches`, `hudRevealed`, `noRenavigation`, `gpuAdapterRequested`. `ok` requires both worlds.
- **`tools/check-select-gate.js`** — control + three independent fixture copies, all under gitignored `builds/`.

## Files Created/Modified

- `toolkit/lib/verify.js` — `runSelectScenario` (rewritten), `runDirectUrlProbe`/`runDirectUrlScenario`, `bodyOf`, `readAudioProbe`, `isHashedEntry` (query-insensitive), select branch in `verify()` with the 200-status check.
- `tools/check-select-gate.js` — four-case negative gate.
- `package.json` — `verify:select`, `verify:select:gate`.

## Decisions Made

- **`titleNotRemounted` is "0 script appends + present at pick + gone after handoff".** The static shell is never appended by any script; the plan's `appends === 1` reading assumed a JS-mounted shell and would have been permanently red. The removal is observed by polling `#title-shell` count and `#boot-status[data-state]` (`handoff`) — an init-script `MutationObserver` cannot attach (no `documentElement` exists when the init script runs, verified).
- **`noRenavigation` ignores same-document URL changes.** The pick is `history.replaceState('?map=<w>&nointro')`, which fires `framenavigated`; a same-origin, same-path change is the contract, not a re-navigation. Any other `framenavigated` (reload, redirect, second document) counts.
- **`isHashedEntry` ignores the query string.** A second import of the bundle under a cache-buster is still a second bundle fetch — the exact "import again" failure. Before this, the double-import fixture's second request slipped past by path-only matching.
- **Map fetches are counted by full URL (`path+search`), not pathname.** Two fetches of `/maps/ampang/map.json` (one cache-busted) is two map loads; pathname-only dedupe had hidden it.

## Deviations from Plan

### Auto-fixed Issues

**[Rule 1 - Bug] Select markers were unobservable as written**
- **Found during:** Task 2
- **Issue:** `titleNotRemounted` required `appends === 1` (the shell ships static — appends are always 0); `noRenavigation` counted the `replaceState`; `mapNameMatches` compared to the on-disk file (would pass on a swapped tree).
- **Fix:** rewrote the three markers as above (DOM poll for the shell lifecycle, same-document navigation filter, response-body name).
- **Verification:** `select` PASS with all eleven markers true; swapped-worlds FAIL only on `mapNameMatches`.
- **Committed in:** 11-03 commit.

**[Rule 1 - Bug] Negative fixtures that could not fail**
- **Found during:** Task 4
- **Issue:** the swapped-worlds plan step renames `maps/metro` → `maps/ampang`, but in `builds/ampang` that tree is an Ampang copy declaring `"name":"ampang"` (identical to the Ampang map), so the swap is a no-op. The double-import step relied on editing an IIFE-scoped `importOnce()` that cannot be reached from outside; the first replacement strategy also deleted the loader's `data-entry`.
- **Fix:** swapped-worlds rewrites the `name` in the served `maps/ampang/map.json` (content identity is the point); double-import keeps the real loader and adds a capture-phase click listener that dispatches a second module `import()` of the same entry — which Chromium dedupes for an identical specifier, so it requests the bundle under a cache-buster, exactly the regression the marker exists for.
- **Verification:** double-import FAIL — `singleBundleRequest` false (`bundle requests ["/assets/index-BF0aHqAk.js","/assets/index-BF0aHqAk.js"]`), plus a second map fetch and no HUD (it double-boots); silent-audio FAIL — `audioNodesCreated` false with `mapPathMatches` true; swapped-worlds FAIL — `mapNameMatches` false (`served body name "metro", expected "ampang"`) with `mapPathMatches` true.
- **Committed in:** 11-03 commit.

**[Rule 3 - Blocker] Pristine `builds/metro` cannot boot — capture bundle is syntactically broken**
- **Found during:** the post-plan metro check
- **Issue:** `captures/live/assets/index-BF0aHqAk.js` fails to parse (`SyntaxError: Unexpected token ','`, `node --check` line 610). The capture bundle carries a hand-injected Ampang data patch that ends `})();` followed by `\n,gj={...}` — an injected statement replaced by a comma, leaving an orphan expression. The mod overlay bundle later received its Ampang patch in a **different** place and ends `})();;function`, which is valid (empty statement) — so the mod boots and the capture does not.
- **Impact on this plan:** none for `select`/`direct-url` on `builds/ampang` (overlay bundle is valid). It does mean a **pristine capture build is not playable**; that belongs to plan 11-04 (`builds/metro` walk/drive) where the decision is recorded.
- **Not fixed here:** `captures/live/` is read-only (and byte-checked by `check:capture`); any fix is a deploy/build-side transform.

---

**Total deviations:** 3 (2 fixture/marker bugs fixed, 1 upstream blocker reported)
**Impact on plan:** the marker contract is now provable in both directions; the metro blocker is carried forward.

## Issues Encountered

- `--map-name metro` on `builds/ampang` correctly FAILs (`served body name "ampang", expected "metro"`): the mod's `maps/metro` is a byte copy of the Ampang map (D-17). A passing metro select needs the pristine capture build, which cannot boot (see above).

## Verification (observed output)

### 1. `select` on builds/ampang → PASS
```
$ node tools/inspect-verdict.js --run "node toolkit/index.js verify builds/ampang --scenario select --map-name ampang --pretty" --save builds/verify-artifacts/select-run.json
{"source":"builds/verify-artifacts/select-run.json","verdict":"PASS","ok":true,"failedMarkers":[],"failedCases":[],"errors":[]}

markers: mapJsonFetches T, mapPathMatches T, mapNameMatches T, zeroMetroFetches T,
         titleNotRemounted T, audioRunning T, audioInstances T, audioNodesCreated T,
         singleBundleRequest T, noRenavigation T, hudRevealed T
shellMarkers: {shellDataShell:"static", shellDataReady:"true", bothWorldButtonsEnabled:true,
               bootStatusStateAtReady:"ready", bootStatusStateAfterPick:"chosen"}
probe: audioStates ["running"], audioNodeCounts {worklet:1,bufferSource:7,oscillator:4,constantSource:0},
       audioAddModules 2, shellAppends 0, shellRemoved true,
       navigations ["/","/?map=ampang&nointro"] (real navigations after document: 0)
```

### 2. `select --direct-url` → PASS (both worlds)
```
$ node tools/inspect-verdict.js --run "node toolkit/index.js verify builds/ampang --scenario select --direct-url --pretty" --save builds/verify-artifacts/direct-url-run.json
{"source":"builds/verify-artifacts/direct-url-run.json","verdict":"PASS","ok":true,"failedMarkers":[],"failedCases":[],"errors":[]}

metro : noShellOnDirect T, singleBundleRequest T, mapJsonFetches T, mapPathMatches T, hudRevealed T, noRenavigation T, gpuAdapterRequested T
        expectedMapPath /maps/metro/map.json, fetches [{/maps/metro/map.json,200}], bundle 1, shellAtLoad 0, shellAfter 0
ampang: same seven markers T, expectedMapPath /maps/ampang/map.json, fetches [{/maps/ampang/map.json,200}], bundle 1
```

### 3. `node tools/check-select-gate.js` → exit 0
```
positives: {control:"PASS", double-import:"FAIL", silent-audio:"FAIL", swapped-worlds:"FAIL"}
double-import: marker failed: singleBundleRequest — bundle requests ["/assets/index-BF0aHqAk.js","/assets/index-BF0aHqAk.js"]
               (also mapJsonFetches/mapPathMatches/hudRevealed: the fixture double-boots)
silent-audio : marker failed: audioNodesCreated — counts {"worklet":0,"bufferSource":0,"oscillator":0,"constantSource":0}
               (mapPathMatches true — the failure is attributable to audio)
swapped-worlds: marker failed: mapNameMatches — served body name "metro", expected "ampang" (on disk: "metro")
               (mapPathMatches true — the path resolves, the content is wrong)
```
Artifact: `builds/verify-artifacts/select-gate-selfcheck.json`

### 4. Regression — boot / walk / drive / title unchanged → PASS
```
boot : {"verdict":"PASS","failedMarkers":[],"errors":[]}   (builds/verify-artifacts/boot-ampang.json)
walk : {"verdict":"PASS","failedMarkers":[],"errors":[]}   (builds/verify-artifacts/walk-ampang.json)
drive: {"verdict":"PASS","failedMarkers":[],"errors":[]}   (builds/verify-artifacts/drive-ampang.json)
title: {"verdict":"PASS","failedMarkers":[],"errors":[]}   (builds/verify-artifacts/title-run.json)
```

## Self-Check: PASSED
