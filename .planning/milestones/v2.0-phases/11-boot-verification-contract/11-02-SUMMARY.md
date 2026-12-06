# Phase 11 Plan 02: Title Zero-3D Gate Summary

**`--scenario title` is a named, evidence-bearing gate: eight markers, a live WebGPU probe, the full request log, and three negative cases that each fail for the right reason.**

## Performance

- **Duration:** ~2 h 15 min (including diagnosis of a pre-existing deploy bug)
- **Started:** 2026-12-03T15:30Z
- **Completed:** 2026-12-03T17:45Z
- **Tasks:** 3
- **Files modified:** 3 tracked (`toolkit/lib/verify.js`, `toolkit/index.js`, `toolkit/lib/deploy.js`) + 2 support (`package.json`, this summary); 4 new (`tools/check-title-gate.js`, `tools/check-title-probe-source.js`, `tools/check-verify-exports.js`, `tools/check-gpu-probe-live.js`)

## Accomplishments

- `--scenario title` navigates the **root URL only** (no `?map`, no `?nointro`), waits for `#title-shell[data-shell="static"][data-ready="true"]`, settles 4 s (configurable via `--settle`), and verdicts on eight named markers:
  `titleShellReady`, `noMapBeforePick`, `noKitBeforePick`, `noKtx2BeforePick`, `noBundleBeforePick`, `noCanvasBeforePick`, `noWebGpuBeforePick`, `noAudioBeforePick` (D-12 amendment).
- Page-init **GPU probe** (`gpuInitScript` / `GPU_INIT_SCRIPT`): a Proxy over `navigator.gpu` that counts `requestAdapter`/`requestDevice` without altering behaviour; installed before navigation on every scenario. An absent `navigator.gpu` yields `null` and an explicit FAIL (`gpuProbeUnsupported`), never a skip (T-11-01).
- Title verdict now carries the **full evidence**: `requests` (sorted unique paths), `requestCount`, `classifications` (map/kit/ktx2/bundle/audio), `settleMs`, `gpuProbe {supported, how, requestAdapterCalls, firstCallAt, atReady}`, `shell` snapshot and `audioProbe`. The generic scenario path previously dropped the evidence body — fixed by a `withoutMarkers()` evidence pass-through.
- Probes are installed for **all** scenarios: `baseInitScript` also records AudioContext instances (`__acxProbe`), audio-node creation (`__audioProbe`), and `#title-shell` append/remove (`__shellProbe`) — harness groundwork 11-03 reads.
- `tools/check-title-gate.js`: three in-process verify runs — clean control, map+canvas leak, audio leak — asserting each verdict and each specific marker.
- `tools/check-gpu-probe-live.js`: proves the probe is **live** (the same instrumentation observes `requestAdapter` calls > 0 on a boot that really runs).
- **Found and fixed a pre-existing deploy bug** (present at `eb64fbe`/HEAD): `deployAmpangBase` copied the capture, then the overlay step called `deployDirectory`, which begins by `rmSync`-ing the build dir — throwing away `fonts/`, `hdri/`, `icons/`, `libs/`, all lazy chunks, `*.ktx2` and `audio/`. The build booted to `LINK FAILED`. The title gate had been *passing on an empty build*, which is exactly the "looked at nothing" failure mode T-11-01 names.

## Files Created/Modified

- `toolkit/lib/verify.js` — `GPU_INIT_SCRIPT`/`gpuInitScript`, `baseInitScript` observers, `attachCollector`, `classifyTitle`, `waitForShellReady`, `runTitleScenario`, `runSelectScenario` (11-03 draft), `runDirectUrlProbe`/`runDirectUrlScenario` (11-03 draft), `runPageProbe`, `titleDetail`, `withoutMarkers`, `isHashedEntry`, `freePort`; scenario branch for `title`/`select`.
- `toolkit/lib/deploy.js` — `deployDirectory` gains `opts.noClean` (overlay on top of an existing build); `deployAmpangBase` and `deployShell` use it. `deployShell` now copies the capture (all chunks) and applies the overlay shell on top, keeping the capture world (`maps/metro`) and skipping the mod's `maps/`.
- `toolkit/index.js` — `--shell` dispatch (`deploy --shell <dir> [--from <shell>]`), `--build-dir` flag value.
- `tools/check-title-gate.js` — 3-case negative gate.
- `tools/check-title-probe-source.js` — static tokens (`GPU_INIT_SCRIPT`, `__gpuProbe`, `requestAdapter`, `isHashedEntry`).
- `tools/check-verify-exports.js` — `verify-exported:function`.
- `tools/check-gpu-probe-live.js` — probe liveness via `select` on `builds/ampang`.
- `package.json` — `verify:title`, `verify:probe` scripts.

## Decisions Made

- **`AUDIO_PATH` widened to `/^\/audio\//`.** The original plan-era regex only matched audio *files* (`.mp3/.wav`), but the bundle's first audio action at module-eval is `fetch("/audio/engine/v8.json")`. The audio negative case exposed this: a preloaded `v8.json` did not trip the marker. Every `/audio/*` request now counts (the whole subtree is "audio started").
- **Title gate control build is `builds/ampang`, not `builds/game`.** `builds/game` (capture + shell overlay, no mod world) equally PASSes and is the build the title scenario's zero-leak proof is most meaningful against — see Verification §1b. `builds/ampang` is used as the control for the negative checker because it is the build every other gate in this phase boots.
- **`--shell` keeps the capture world tree.** A title-only build must still be a *complete* site (chunks, decoders, worklets) or a zero-fetch title run proves nothing. It ships the capture's `metro` tree so the shell's `data-entry` resolves, but no overlay `maps/` (no mod world is published in a title-only build).
- Evidence pass-through is generic (`withoutMarkers`) rather than title-specific, so 11-03's `select`/`direct-url` verdicts get the same treatment for free.

## Deviations from Plan

### Auto-fixed Issues

**[Rule 1 - Bug] Overlay step wiped the capture copy (pre-existing)**
- **Found during:** Task 2 verification (boot FAIL `LINK FAILED`, dozens of 404s)
- **Issue:** `deployDirectory` always `rmSync`es the build dir and re-copies `sourceDir`; `deployAmpangBase` called it a second time with the overlay as *both* source and overlay, so the freshly copied capture was deleted and the build kept only the 9 overlay files.
- **Fix:** added `opts.noClean` and used it for the overlay-on-top step in `deployAmpangBase` and `deployShell`.
- **Files modified:** `toolkit/lib/deploy.js`
- **Verification:** `get -ChildItem builds/ampang` now has 333 files incl. `fonts/`, `hdri/`, `icons/`, `libs/`, all 13 `assets/` chunks, `models/game/city/*.ktx2`, `audio/`; `verify --scenario boot --map-name ampang` → PASS.
- **Committed in:** 11-02 commit.

**[Rule 1 - Bug] `deploy --shell` required a shell-only source**
- **Found during:** Task 2 setup
- **Issue:** first `deployShell` copy was handed `mods/ampang/overlay` as the source, producing a build with 15 files and no chunks.
- **Fix:** copy `captures/live` first, overlay the shell directory with `skipTop:['maps']`.
- **Verification:** `builds/game` has 333 files, `maps: ["metro"]`, and `--scenario title` PASSes with 8 evidence requests (fonts/icons/manifest/stills only).
- **Committed in:** 11-02 commit.

**[Rule 1 - Bug] Title verdict dropped the evidence body**
- **Found during:** Task 3 (audio negative case had no request list to report)
- **Issue:** `runPageProbe` returned `{body: {...}}` but `verify()` spread `result.body` — a key that did not exist — so `requests`, `classifications` and `gpuProbe` never reached the verdict.
- **Fix:** renamed to `evidence` (minus markers/screenshots via `withoutMarkers`) and spread it.
- **Verification:** `builds/verify-artifacts/title-run.json` now carries `requests` (8), `classifications`, `gpuProbe.how = "instance"`.
- **Committed in:** 11-02 commit.

**[Rule 1 - Bug] D-12 audio marker could never fail**
- **Found during:** Task 3 (audio negative case PASSed)
- **Issue:** `AUDIO_PATH` matched only media extensions, not the `/audio/engine/v8.json` the bundle fetches first.
- **Fix:** `/^\/audio\//` for the whole subtree.
- **Verification:** preloaded `v8.json` now yields `noAudioBeforePick:false` and `marker failed: noAudioBeforePick — leaked ["/audio/engine/v8.json"]`.
- **Committed in:** 11-02 commit.

**[Rule 2 - Missing] Plan artifacts not in `files_modified`**
- **Issue:** the plan's frontmatter lists only `toolkit/lib/verify.js` and `tools/check-title-gate.js`, but Tasks 1/3 name `check-title-probe-source.js`, `check-verify-exports.js`; the probe-liveness must_have needs a runnable check.
- **Fix:** created those plus `tools/check-gpu-probe-live.js` and `package.json` scripts.
- **Committed in:** 11-02 commit.

**[Rule 3 - Blocker] Existing build was stale**
- **Issue:** `builds/ampang` on disk had already been half-overwritten by my first `--shell` experiment, so every result in this plan was re-derived from a fresh `deploy mods/ampang builds/ampang --map ampang`.
- **Fix:** fresh deploy before all final runs; `builds/` is gitignored.

---

**Total deviations:** 6 auto-fixed (4 bugs, 1 missing artifact set, 1 stale-build recovery)
**Impact on plan:** the deploy bug had to be fixed or the title gate would certify a broken site. Marker set now has 8 (7 from the plan + D-12 audio), as decided in CONTEXT.

## Issues Encountered

- PowerShell `>` writes UTF-16, which `node -e "require('./x.json')"` cannot parse. Final artifacts are written with `| Out-File -Encoding utf8` or re-encoded before inspection.
- The `select` scenario is drafted but does not yet pass (11-03 owns it): `titleNotRemounted` sees `appends=0` (the observer starts after the shell already exists), `noRenavigation` counts the `?nointro` `replaceState` as a navigation, and `mapNameMatches` reads `null` (body names are read from disk by the caller, not yet wired). Not touched in this plan beyond liveness use.

## Verification (observed output)

### 1a. `builds/game --scenario title` (complete site, shell on top of capture) → PASS
```
[deploy] shell-only build: #title-shell present; maps metro
{"verb":"deploy","ok":true,"build":"builds/game","shell":true,"copiedFiles":335,"hasTitleShell":true,"entry":"/assets/index-BF0aHqAk.js","maps":["metro"]}

verdict PASS
  titleShellReady true, noMapBeforePick true, noKitBeforePick true, noKtx2BeforePick true,
  noBundleBeforePick true, noCanvasBeforePick true, noWebGpuBeforePick true, noAudioBeforePick true
requests: ["/","/fonts/gloock-latin.woff2","/fonts/orbitron-latin.woff2","/icons/favicon-32.png",
           "/icons/icon-192.png","/manifest.webmanifest","/title/ampang-still.webp","/title/metro-still.webp"]
gpuProbe: {supported:true, how:"instance", requestAdapterCalls:0, firstCallAt:null, atReady:{requestAdapter:0,requestDevice:0}}
```
(333 capture files + 2 overlay-only, all lazy chunks and `v8.json` present on disk and **not** fetched.)

### 1b. `node tools/inspect-verdict.js --run "node toolkit/index.js verify builds/ampang --scenario title --pretty" --save builds/verify-artifacts/title-run.json` → exit 0
```
{"source":"builds/verify-artifacts/title-run.json","verdict":"PASS","ok":true,"failedMarkers":[],"failedCases":[],"errors":[]}
```

### 2. `node tools/check-title-gate.js` → exit 0
```
positives: {control:"PASS", leaked:"FAIL", leakedAudio:"FAIL"}
PASS    control:     all 8 markers true, errors []
FAIL    leaked:      noMapBeforePick=false, noCanvasBeforePick=false
        errors: ["marker failed: noMapBeforePick — leaked [\"/maps/ampang/map.json\"]",
                 "marker failed: noCanvasBeforePick — canvases at ready=1, after settle=1"]
FAIL    leaked-audio: noAudioBeforePick=false
        errors: ["marker failed: noAudioBeforePick — leaked [\"/audio/engine/v8.json\"]"]
```
Fixtures: `builds/verify-neg-title` (`<link rel="preload" href="/maps/ampang/map.json">` in `<head>` + inline canvas append) and `builds/verify-neg-title-audio` (`<link rel="preload" href="/audio/engine/v8.json">`), both copies under gitignored `builds/`; `builds/ampang` is never mutated.

Artifact: `builds/verify-artifacts/title-gate-selfcheck.json`

### 3. GPU probe proven live — `node tools/check-gpu-probe-live.js` → exit 0
```
{"gate":"gpu-probe-live","build":"builds/ampang","scenario":"select","gpuAdapterRequests":2,"live":true}
```
Artifact: `builds/verify-artifacts/gpu-probe-live.json`

### 4. Regression — `boot` unchanged on the repaired build → PASS
```
{"source":"builds/verify-artifacts/boot-ampang.json","verdict":"PASS","ok":true,"failedMarkers":[],"failedCases":[],"errors":[]}
```
`builds/ampang/assets/`: all 13 capture chunks present (sha-identical copy); `missing: []`.

### 5. Static checks
```
$ node tools/check-title-probe-source.js      → GPU_INIT_SCRIPT:true __gpuProbe:true requestAdapter:true isHashedEntry:true
$ node tools/check-verify-exports.js          → verify-exported:function
```
Both exit 0.

## Self-Check: PASSED
