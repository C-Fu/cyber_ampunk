# Phase 13 Plan 01: Perf Scenario + Recorded Ceiling Summary

**`toolkit verify --scenario perf` measures a 40 s scripted drive on both builds — draw calls, frame pacing and fleet density in one JSON artifact — against a ceiling derived from the pristine captured build and committed at `assets-src/perf/perf-ceiling.json` (NVIDIA Ampere, captured callsP95 29 → limit 34, intervalP95 33.2 ms → limit 36.52 ms), with six negative cases proving every fail-closed branch.**

## Performance

- **Duration:** ~1 session (five 40 s measurement runs plus three baseline repeats and the six-case gate proof)
- **Completed:** 2026-12-05
- **Tasks:** 3 (perf scenario tracer, ceiling recording, negative self-checks)
- **Files modified:** `toolkit/lib/verify.js`, `toolkit/index.js`, `toolkit/lib/serve.js` (probe only); new `tools/check-perf-budget.js`, `tools/check-perf-gate.js`, `assets-src/perf/perf-ceiling.json`

## Accomplishments

- `runPerfScenario` in the existing harness: probe-seam boot (`serve --probe`, `#lm-probe`, `quality=ultra&dpr=1`, 1280×720), page-init rAF sampler (stamps, callback durations, `renderer.info` once per `info.frame`, drawing-buffer heights, 2 Hz fleet count within 150 m), GPU identity via `adapter.info`, and a stuck-aware drive. Unknown scenarios now refuse up front (`unknown --scenario: perff`, exit 1).
- Ceiling recorded from the pristine build: median of 3 repeats — captured `callsP95 29` (noise 0%), `intervalP95Ms 33.2` (noise ~47%: repeats were 16.8 / 33.2 / 33.3 ms, i.e. p95 bimodal between one and two vsyncs on missed-vsync hitches), `stuttersPerSecond 0.1`. Limits: callsP95 ≤ 34 (+15%), intervalP95Ms ≤ 36.52 (+10%). No stutter term: |33.2 − modal 16.7| > 1 ms, so per plan step 3 the justification records "p95 above the vsync floor" — with the caveat that this session's p95 sat at the 2×-vsync hitch band, which is exactly the recorded noise. Frame pacing on this machine is bimodal; the draw term (noise 0%) is the tight gate.
- Pre-density Ampang is already inside the ceiling (`check-perf-budget.js` PASS: callsP95 29/34, intervalP95 16.8/36.52 ms) — no finding to stop on; density work starts from a green budget.
- Fleet density measured both builds: metro `trafficNear150Mean 7.34` (captured median), Ampang runs 5.2–6.0 near 150 m with 12–28 active — recorded for 13-03's traffic report, no cars added (D-13).
- Six negative cases all behave (`check-perf-gate.js` PASS): `draw-ceiling-exceeded` and `frame-ceiling-exceeded` fail after full drives naming only their term; `gpu-mismatch` fails with `insufficient: gpu mismatch` in ~19 s without driving; `ceiling-missing`, `window-too-short` (10 s) and the pure `software-adapter` classifier case all fail closed as specified. `check:capture` still `unmutated` (333/333); serve-contract selftest still PASS.

## Files Created/Modified

- `toolkit/lib/verify.js` — `SCENARIOS` validation, `runPerfScenario`, `perfInitScript`, `loadPerfCeiling` (schema + limit≥captured tamper guard), `isSoftwareAdapter`/`gpuNotSoftwareMarker` (pure, reused by the gate proof), percentile helper
- `toolkit/index.js` — `--seconds`, `--ceiling`, `--out` (already present), `--allow-software`; numeric validation
- `toolkit/lib/serve.js` — probe-only: binds `__lmHook.renderer` at the render call and pins `adaptiveDpr:!0 → !1` in the composed entry (in-memory only, never shipped)
- `tools/check-perf-budget.js` — `--record-baseline` (median-of-3, noise %, ceiling JSON) and `--check` (build/captured/ratio/verdict table)
- `tools/check-perf-gate.js` — six negative cases; mutant ceilings in `os.tmpdir()` only
- `assets-src/perf/perf-ceiling.json` — the committed ceiling (GPU key `nvidia|ampere|`, software false)

## Decisions Made

- **Draw-call metric is `renderer.info.render.frameCalls`, not `render.calls`.** In this three version `render.calls` is cumulative (never reset per frame — only `dispose()` zeroes it); `frameCalls` is reset every frame and incremented at the same site, so it is the per-frame object-call count. `drawCalls` (backend draws, p95 ≈ 310) and `triangles` (p95 ≈ 2.17 M) are recorded in every artifact for evidence.
- **Adaptive DPR is pinned off in the probe composition.** There is no URL switch (`dpr` only caps `maxPixelRatio`; the ultra profile leaves `adaptiveDpr:!0`), and one run measured the buffer dropping 720 → 648 mid-window. The perf scenario still fails closed (`resolutionStable`) if the buffer moves for any other reason.
- **Final drive script** (recorded verbatim in the ceiling): title settle → dismiss story → prove in-car by W-displacement (>15 m/2 s) → hold W 5 s → hold W+A with stuck recovery (2 s displacement < 3 m ⇒ reverse 1.5 s, toggle steering). Two measured facts forced this shape: pristine metro spawns on foot while the Ampang direct URL boots already in-car (pressing F there exits; displacement discriminates), and a fixed left orbit pins on the spawn connector's end wall (~180 m south) for the rest of the window.
- **Ampang spawns in-car; metro spawns on foot.** Entry is proven by displacement, never by HUD text alone (hidden controls help reads "Exit car"; case-sensitive prompt matching is secondary).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `__lmHook.renderer` was never bound**
- **Found during:** Task 1 (plan assumed serve.js binds it; the payload only nulls it)
- **Fix:** probe-only edit in `serve.js` binds `__lmHook.renderer = a` at the unique render call (`a` is pce's renderer param in the deployed entry). No shipped byte changes.
- **Files modified:** `toolkit/lib/serve.js`

**2. [Rule 1 - Bug] Sampler read `info.render.frame` / cumulative `render.calls`**
- **Found during:** first metro measurement (draws empty, buffer unobserved)
- **Fix:** sample `info.frame` once per new frame; per-frame calls from `frameCalls`.
- **Files modified:** `toolkit/lib/verify.js`

**3. [Rule 3 - Blocking] Fixed-orbit drive invalid; adaptive DPR unpinnable by URL**
- **Found during:** Task 1/2 measurements (wall pin at 124 m; buffer 720 → 648)
- **Fix:** stuck-aware steering with reverse recovery; probe pins `adaptiveDpr` off. Both recorded in the ceiling's `driveScript`/`notes`.
- **Files modified:** `toolkit/lib/verify.js`, `toolkit/lib/serve.js`

**4. [Rule 1 - Bug] Ampang car entry: in-car spawn + unstyled DOM**
- **Found during:** Task 2 check run (`inCar:false` on Ampang)
- **Fix:** displacement-proven entry; stylesheet seam copied from `capture-landmarks.js` so hidden HUD stays hidden.
- **Files modified:** `toolkit/lib/verify.js`

## Verification

- `node toolkit/index.js verify builds/ampang --scenario perff` → exit 1, `unknown --scenario: perff`
- `--seconds 10` → FAIL with `insufficient: window 10s is below the 30s minimum`
- Metro measurement → PASS (480 m travelled, 11.5 m/s mean, buffer 720 stable)
- `node tools/check-perf-budget.js --record-baseline` → PASS (3/3 repeats, same GPU, ceiling committed)
- `node tools/check-perf-budget.js` → PASS (Ampang within both terms pre-density)
- `node tools/check-perf-gate.js` → PASS, 6/6 cases (draw/frame mutants fail on their comparison term alone after full drives)
- `npm run check:capture` → `RESULT: unmutated`
