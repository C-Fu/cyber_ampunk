---
phase: 11-boot-verification-contract
milestone: v2.0
verified: 2026-12-04
status: passed
requirements:
  BOOT-04: passed
  BOOT-05: passed
  VER-01: passed
  VER-02: passed
  VER-05: passed
commits:
  - 84dfd4b   # 11-01 (part 1: serve contract + tools)
  - d5d960a   # 11-01 (part 2: deploy kinds / docs / summary)
  - 8e65f73   # 11-02 title zero-3D gate
  - 5293adf   # 11-03 select + direct-url gates
  - 9c68b9b   # 11-04 gate runner, pristine metro, MCP, docs
  - b7cc256   # 11-04 summary
evidence:
  gate: builds/verify-artifacts/final-gate.json
  deployAmpang: builds/verify-artifacts/final-deploy-ampang.json
  deployMetro: builds/verify-artifacts/final-deploy-metro.json
  serveSelfCheck: builds/verify-artifacts/final-serve-self.json
  titleGate: builds/verify-artifacts/final-title-gate.json
  selectGate: builds/verify-artifacts/final-select-gate.json
  mcp: builds/verify-artifacts/final-mcp.json
  gpuProbe: builds/verify-artifacts/final-gpu-probe.txt
---

# Phase 11 — Boot Verification Contract: Verification

**Verdict: PASSED.** The title-first boot and stateless serve are locked behind automated
browser tests. Every requirement is proven by a command in this document, every negative
case was observed to *fail* for its intended marker, and the whole contract runs as one
command (`npm run verify:gate`, ten rows) that exits non-zero on any regression.

All results below were produced **from clean builds**: both `builds/ampang` and
`builds/metro` were deleted, redeployed, then the gate and every self-check were run.

## Entry point

```
npm run verify:gate        # the gate: 10 rows across both worlds, exit 0/1/2
npm run verify:gate:selftest   # proves each marker CAN fail (deliberately broken fixtures)
```

## Two-world gate matrix (fresh deploy → gate)

Deploys:

```
$ node toolkit/index.js deploy mods/ampang builds/ampang --map ampang
{"verb":"deploy","ok":true,"build":"builds/ampang","copiedFiles":333,"worlds":["ampang","metro"],...}
$ node toolkit/index.js deploy --pristine --from captures/live builds/metro
{"verb":"deploy","ok":true,"pristine":true,"copiedFiles":333,"hasTitleShell":false,"maps":["metro"],
 "bundleRepairs":[{"file":"assets/index-BF0aHqAk.js","kind":"ampang-splice","count":1}]}
```

Gate (`node tools/run-verify-gate.js`, exit 0):

| # | Build | Scenario | Requirements | Verdict | Duration |
|---|---|---|---|---|---|
| 1 | `builds/ampang` | `title` | VER-01 | **PASS** | 5567 ms |
| 2 | `builds/ampang` | `select --map-name ampang` | VER-02 | **PASS** | 8272 ms |
| 3 | `builds/ampang` | `select --direct-url` | BOOT-04 (ampang + metro) | **PASS** | 11158 ms |
| 4 | `builds/ampang` | `walk` | VER-05 (ampang) | **PASS** | 17407 ms |
| 5 | `builds/ampang` | `drive` | VER-05 (ampang) | **PASS** | 26199 ms |
| 6 | `builds/metro` | `boot` | VER-05 (metro) | **PASS** | 4018 ms |
| 7 | `builds/metro` | `walk` | VER-05 (metro) | **PASS** | 15515 ms |
| 8 | `builds/metro` | `drive` | VER-05 (metro) | **PASS** | 25994 ms |
| 9 | `builds/metro` | `select --direct-url` | BOOT-04 (metro) | **PASS** | 5819 ms |
| 10 | `builds/ampang` | serve contract | BOOT-05 | **PASS** | 286 ms |

Overall `{"gate":"phase-11","verdict":"PASS","rows":10,"durationMs":121416}` —
artifact `builds/verify-artifacts/final-gate.json`.

`builds/ampang` is the complete shell build (title card → pick → one import). `builds/metro`
is the pristine capture build (no shell, no `data-entry`), so metro content is verified on
real captured data, never on `builds/ampang/maps/metro` (which carries Ampang data — D-17).
The gate detects the shell-less build from `index.html` (`shellExpected:false`) and boots the
direct URL `?map=metro&nointro`.

## Requirement verdicts

### BOOT-04 — direct URL skips the title shell and boots straight into that world

- **Command:** gate rows 3 and 9 (each row = `verify <build> --scenario select --direct-url`), plus `builds/verify-artifacts/metro-boot.json` / `ampang-boot.json`.
- **Verdict:** PASS. On `builds/ampang` both `/?map=ampang&nointro` and `/?map=metro&nointro` boot with `noShellOnDirect:true`, `mapPathMatches:true`, `hudRevealed:true`, `gpuAdapterRequested:true`. On `builds/metro` the metro direct URL boots with `observedMapPath /maps/metro/map.json` and `observedMapName "metro"`.
- **Artifact:** `builds/verify-artifacts/final-gate.json` rows `ampang/direct-url`, `metro/direct-url`; per-run shots `builds/verify-artifacts/<runId>/direct-<world>.png`.
- **Note:** `--direct-url` probes only worlds the build actually ships (`maps/<w>/map.json` exists). Probing a world a build does not ship would manufacture a 404 FAIL, not prove the contract.

### BOOT-05 — serve resolves the map from the request path only

- **Command:** gate row 10 (`serveContract('builds/ampang')`, browser-free); `node tools/check-serve-contract.js --self-check`.
- **Verdict:** PASS. All gating markers true; `worldsByteDistinct` recorded as informational. `worldPathIsolation` is a REQUIRED gate marker: `run-verify-gate` fails the row unless it is exactly `true`. If a build lacks the second world tree the probe records `worldPathIsolation:null` and an `insufficient:` error, which fails the gate (an unproven isolation is not a pass).
- **Negative self-check observed (all four cases, `final-serve-self.json`):**
  - `real-serve` → **PASS**
  - `pre-phase10-activeMap-server` → **FAIL** with `badWorldRejected`, `controlEndpointGone`, `unknownMapPath404`, `worldPathIsolation` all **false**
  - `literal-only-whitelist` → **FAIL** with `badWorldRejected` **false**
  - `traversal-leak` → **FAIL** with `traversalRefused` **false**
- **Artifact:** `builds/verify-artifacts/final-serve-self.json`.

### VER-01 — title-first test asserts no map/kit/GPU activity before the world pick

- **Command:** gate row 1; `node tools/check-title-gate.js` (control + two leaked fixtures).
- **Verdict:** PASS — `titleShellReady`, `noMapBeforePick`, `noKitBeforePick`, `noKtx2BeforePick`, `noBundleBeforePick`, `noCanvasBeforePick`, `noWebGpuBeforePick`, `gpuProbeLive`, `noAudioBeforePick` all true (9/9 on `builds/ampang` and on `builds/game`). `noWebGpuBeforePick` and `gpuProbeLive` both require the probe to have actually installed (`gpuProbe.how !== null`); a probe that cannot wrap `navigator.gpu` fails closed instead of reporting a false zero.
- **Negative self-check observed (`final-title-gate.json`):**
  - `control` (`builds/ampang`) → **PASS**, all 9 true
  - `leaked` (`builds/verify-neg-title`) → **FAIL**, `noMapBeforePick:false` (`leaked ["/maps/ampang/map.json"]`), `noCanvasBeforePick:false`
  - `leaked-audio` (`builds/verify-neg-title-audio`) → **FAIL**, `noAudioBeforePick:false` (`leaked ["/audio/engine/v8.json"]`)
- **Artifact:** `builds/verify-artifacts/final-title-gate.json`.

### VER-02 — selection test: one map fetch, zero other-world fetches, name AND path match, title not re-mounted, audio running

- **Command:** gate row 2 (`verify builds/ampang --scenario select --map-name ampang`); `node tools/check-select-gate.js` (control + five broken fixtures).
- **Verdict:** PASS — 11/11 markers on the control: `mapJsonFetches`, `mapPathMatches`, `mapNameMatches`, `zeroMetroFetches`, `titleNotRemounted`, `audioRunning`, `audioInstances`, `audioNodesCreated`, `singleBundleRequest`, `noRenavigation`, `hudRevealed`.
- **Negative self-check observed (`final-select-gate.json`) — each fixture fails for its intended marker:**
  - `control` → **PASS**
  - `double-import` → **FAIL**: `singleBundleRequest:false` (raw bundle fetch count 4 — two same-URL `fetch()`es plus the cache-busted `?reimport` import), plus the second map fetch it causes (`mapJsonFetches:false`)
  - `same-url-reimport` → **FAIL**: `singleBundleRequest:false` with raw `bundleFetchCount` ≥ 2 while the distinct-URL list stays length 1 (`["/assets/index-BF0aHqAk.js"]`) — the exact URL-dedup false-PASS that `singleBundleRequest` now counts raw executions to catch
  - `reload` → **FAIL**: `noRenavigation:false` with `documentReloaded:true` (a same-pathname `location.reload()` that produces zero real URL navigations — only Navigation Timing `type==='reload'` exposes it)
  - `silent-audio` → **FAIL**: `audioNodesCreated:false` and `audioRunning:false` (states `["running"]`, `runningSeen [true]`, counts all `0`) with `mapPathMatches:true` — failure attributable to audio alone
  - `swapped-worlds` → **FAIL**: `mapNameMatches:false` (`body="metro"`) with `mapPathMatches:true` — path and name are independently checked
- **Artifact:** `builds/verify-artifacts/final-select-gate.json`.
- **World identity both directions:** `verify builds/ampang --map-name metro` **FAILS** (`maps/metro serves "ampang" data, expected world "metro"`, D-17); `verify builds/metro --map-name metro` **PASSES**.

### VER-05 — existing boot/walk/drive scenarios still pass on both worlds

- **Command:** gate rows 4–8.
- **Verdict:** PASS. `ampang` walk + drive, `metro` boot + walk + drive — all PASS with `booted`, `gpuAvailable`, `mapFetch200`, `mapNameMatches`, `mapPathMatches`, `mapJsonFetches`, `metroLogPresent`, and (drive) `hudSpeedDelta` + `audioRunning`.
- **Artifact:** `builds/verify-artifacts/final-gate.json`; per-run `builds/verify-artifacts/<runId>/*.png`.

## Gate integrity (the gate itself can fail)

- `node tools/run-verify-gate.js --only serve-contract` → exit 0, `verdict:"PARTIAL"` — a subset run is never reported as a gate result.
- `node tools/run-verify-gate.js --only nosuchrow` → exit 2, prints the row list (`HARNESS ERROR`).
- With `builds/metro` hidden (`builds/test-missing-build.js`) → **exit 2**, stdout empty, stderr:
  `missing build metro: builds\metro — deploy it first: node toolkit/index.js deploy --pristine --from captures/live builds/metro`
  — the gate refuses to silently run fewer rows than it promises. Build restored afterwards.
- `node tools/check-gate-scripts.js` → `verify:gate:true` / `verify:gate:selftest:true`, exit 0.
- `node tools/check-gpu-probe-live.js` → exit 0 (live `navigator.gpu.requestAdapter` observed). GPU-probe liveness is now also folded into the gate itself: the `ampang/title` row fails unless `gpuProbeLive` is true.

## MCP compatibility

`node tools/check-mcp-verify.js` (real stdio handshake, legacy call shape `{build, mapName}` with
no `scenario`):

```
{"isError":false,"ok":true,"verdict":"PASS","scenario":"boot",
 "schema":{"scenarios":["boot","walk","drive","title","select"],"defaultBoot":true}}
exit 0
```

The new `scenario` property is optional and defaults to `boot`, so pre-Phase-11 clients see no
change. Artifact `builds/verify-artifacts/final-mcp.json`.

## Capture integrity

```
$ node tools/check-capture.js
checked 333 / matched 333
RESULT: unmutated
```

`captures/live/` is byte-identical; the only build-side change on the pristine path is the
recorded statement-splice repair in `mod-manifest.json.bundleRepairs` (see 11-04-SUMMARY,
Deviation 1). `mods/ampang/overlay/assets/index-BF0aHqAk.js` was not edited.

## Requirement traceability

| Requirement | Phase | Status | Evidence |
|---|---|---|---|
| BOOT-04 | 11 | Passed | gate rows `ampang/direct-url`, `metro/direct-url` |
| BOOT-05 | 11 | Passed | gate row `serve-contract` + serve self-check |
| VER-01 | 11 | Passed | gate row `ampang/title` + title gate negatives |
| VER-02 | 11 | Passed | gate row `ampang/select` + select gate negatives |
| VER-05 | 11 | Passed | gate rows `ampang/walk`, `ampang/drive`, `metro/boot|walk|drive` |

## Open notes (non-blocking)

- The capture-splice repair is signature-matched to this capture's exact bytes. A re-captured
  bundle must re-derive it; `deployPristine` now fails loudly (not silently) when: there is no
  `index-*.js` bundle, the bundle is still repairable after the pass, or the broken splice
  footprint (`…,VT=new Map(…)` followed by a `\n})();\n` closer) survives — with a message to
  update `repairCaptureSplice`.
- Audibility of engine audio is still a human listen; the machine side is `audioRunning`
  (requires every context `runningSeen` + state `running` + `engineNodes > 0`) +
  `audioInstances` + `audioNodesCreated`.

## Requirement coverage

| Requirement | Status |
|---|---|
| BOOT-04 | SATISFIED |
| BOOT-05 | SATISFIED |
| VER-01 | SATISFIED |
| VER-02 | SATISFIED |
| VER-05 | SATISFIED |

**Status: passed**
