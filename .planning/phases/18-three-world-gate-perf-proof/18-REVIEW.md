---
phase: 18-three-world-gate-perf-proof
reviewed: 2026-12-08T02:45:10Z
depth: standard
files_reviewed: 14
files_reviewed_list:
  - tools/run-verify-gate.js
  - toolkit/lib/verify.js
  - toolkit/lib/drive-route.js
  - toolkit/index.js
  - toolkit/viewer/app.js
  - tools/check-spawn-road.js
  - tools/check-putrajaya-world.js
  - tools/check-wrong-tree-binding.js
  - tools/check-parity.js
  - tools/check-reproducibility.js
  - tools/check-drive-route.js
  - tools/check-viewer-smoke.js
  - tools/check-perf-mechanism.js
  - package.json
findings:
  critical: 1
  warning: 9
  info: 12
  total: 22
status: issues_found
---

# Phase 18: Code Review Report

**Reviewed:** 2026-12-08T02:45:10Z
**Depth:** standard
**Files Reviewed:** 14 (source files from 18-01..18-06; `docs/modding-guide.md` is documentation and was excluded)
**Status:** issues_found

## Summary

The phase's source is the 35-row gate registry, the drive-route/drive-stop scenarios and helpers, and seven new house checks. The security-relevant parts are sound: every child process is spawned from a static argv array (no shell, no path/port interpolation into a command line), Chrome profiles and tamper fixtures live in `mkdtemp` scratch dirs that are removed in `finally`, the perf ceiling is read-only (mutants are written to `os.tmpdir`), and child output that reaches the gate log is control-character-stripped (`tail()` in `runCheckRow`). The tamper refusal in `check-perf-mechanism` is real: `validatePerfCeilingEntry` recomputes calls/interval/stutters from `captured` + `margins`, so the six mutants are refused by derivation, not by a stored flag. The check-row contract (last stdout line is JSON) holds for every script wired into the registry (verified the `console.log` ordering of `check-putrajaya-world`, `check-viewer`, `check-bake-extract`, `check-geo-module` and `check-capture --json`). The locked rules hold in code: a control FAIL never gates (`gatingFailures` filters `r.control !== true`) and `BLOCKED-ENV` never gates. Phase 17 evidence is preserved by the `outDir`/`priorRunPath` defaults, and the gate row isolates its own evidence under `builds/18-gate`.

The one Critical is a fail-open in the BLOCKED-ENV classification: a perf row that failed for a non-ceiling reason (page error, artifact write failure) can still be reclassified as machine state and let the gate exit 0. The Warnings are gate-reliability issues (the drive-stop `twoRunStable` knife-edge and its silent skip when the prior artifact is missing, no CDP-row timeout, orphaned browser/server processes), two proof metrics that accept non-circling/non-crossing trajectories, a viewer-smoke marker weaker than the evidence it is cited for, and `--skip-perf` still depending on a perf artifact.

## Critical Issues

### CR-01: `classifyBlockedEnv` can mask a non-ceiling FAIL as BLOCKED-ENV (fail-open)

**File:** `tools/run-verify-gate.js:329-334` (marker extraction), `tools/run-verify-gate.js:138-144` (classification)

**Issue:** The reclassification decision is made from `failedMarkers` only, and `failedMarkers` is populated solely from errors matching `marker failed: <name>`. Other errors never appear in it:

```js
// run-verify-gate.js:329-334
const failedMarkers = v.verdict === 'PASS'
  ? []
  : [...new Set((v.errors || []).map((e) => (e.match(/marker failed: ([^\s—]+)/) || [])[1]).filter(Boolean))];
```

```js
// run-verify-gate.js:143-144
const fm = Array.isArray(r.failedMarkers) ? r.failedMarkers : [];
if (!fm.length || !fm.every((m) => CEILING_MARKERS.includes(m))) return r;
```

`toolkit/lib/verify.js` pushes errors that are not marker failures, e.g. `page errors: ...` (`verify.js:1038`) and `could not write perf artifact: ...` (`verify.js:2790`). A perf row with a page error (or an unwritable artifact) plus one ceiling-term failure therefore has `failedMarkers = ['frameP95WithinCeiling']`; if the control also failed a ceiling term, the row is reclassified `BLOCKED-ENV`, `gatingFailures` excludes it, and the gate exits 0 with `PASS-WITH-BLOCKED-PERF` while the page error is buried in the JSON `errors` array. This is exactly the fail-closed property the gate claims (and the self-check has no case for it).

A second-order detail: `errors` is sliced to 5 before being stored, so a consumer cannot recover the dropped error; the decision must be made before slicing.

**Fix:**
```js
// In the CDP branch, record an explicit flag next to failedMarkers:
const ceilingErr = (e) => /^marker failed: (drawCallsWithinCeiling|frameP95WithinCeiling|stuttersWithinCeiling)\b/.test(String(e));
const nonCeilingFailure = verdict !== 'PASS' && !(v.errors || []).every(ceilingErr);

// In classifyBlockedEnv:
if (r.nonCeilingFailure) return r; // a page error / write error is never machine state
```
Add a self-check case: `{ id: 'x/evidence', verdict: 'FAIL', failedMarkers: ['frameP95WithinCeiling'], nonCeilingFailure: true }` against `failingControl` must stay `FAIL`.

## Warnings

### WR-01: BLOCKED-ENV reclassification does not require the control to fail the *same* ceiling term

**File:** `tools/run-verify-gate.js:134-136`, `143-144`

**Issue:** `controlBlocked` only requires the control's failed markers to be a subset of `CEILING_MARKERS`; it never intersects them with the failing row's markers:

```js
const controlBlocked = !!controlRow && controlRow.verdict === 'FAIL'
  && controlFailedMarkers.length > 0
  && controlFailedMarkers.every((m) => CEILING_MARKERS.includes(m));
```

So a putrajaya row failing only `drawCallsWithinCeiling` (a content-driven count) is classified as machine state when the control failed only `frameP95WithinCeiling`. The observed matrix-1 case was same-term (`ampang/perf` and the control both failed `frameP95WithinCeiling`), so this is latent, but the rule is broader than the justification it records.

**Fix:** require overlap, and cover it in `--self-check`:
```js
if (!fm.every((m) => controlFailedMarkers.includes(m))) return r;
```

### WR-02: `twoRunStable` is a knife-edge when the prior run is 0 km/h (matrix-1 flake)

**File:** `toolkit/lib/verify.js:1496-1497`

**Issue:**
```js
const delta = Math.abs(a - b) / Math.max(a, b, 0.1);
stability = { checked: true, priorStopKmh: a, stopKmh: b, delta: round2(delta), limit: 0.2, pass: delta <= 0.2 };
```
With the Phase 17 prior `stopKmh: 0` (`builds/17-drive-stop/probe-run1.json`), any current reading above 0.1 gives `delta = 1.0`, so the "20 % relative" rule degenerates to an absolute ≤ 0.1 km/h test. That is what happened: matrix 1 FAILed (`priorStopKmh 0`, `stopKmh 4`, `delta 1`, peak 134 km/h), the isolated re-run PASSed (`stopKmh 0`, peak 54), and matrix 2 PASSed - same code, no threshold changed. The documentation is honest, but the gate verdict is not reproducible, and the root cause is measurement variance in the post-impact stop window, not the 0.20 rule itself.

**Fix:** stabilize the measurement rather than the threshold - govern the approach speed as the drive-route scenario does (`governor {releaseKmh, resumeKmh}`), or extend the settle window until two consecutive samples are within 1 km/h (capped), so the recorded stop window is a settled speed at any impact speed. Any change to the 0.20 rule is a recorded decision, not a silent edit.

### WR-03: `twoRunStable` is silently skipped when the prior artifact is missing (and that artifact is gitignored)

**File:** `toolkit/lib/verify.js:1499-1500`, `1525`

**Issue:**
```js
} catch { /* no prior run artifact */ }
probe.twoRunStability = stability || { checked: false, reason: 'no probe-run1.json stop reading' };
...
if (probe.twoRunStability.checked) markers.twoRunStable = probe.twoRunStability.pass;
```
`priorRunPath` defaults to `builds/17-drive-stop/probe-run1.json`. `builds/` is gitignored (`.gitignore:5`), so on a fresh checkout the file is absent, the marker is never added, and the drive-stop row can PASS without any stability proof. The prior is also mutable evidence (a default drive-stop run overwrites `probe-run1.json`).

**Fix:** for the gate row, treat a missing prior as a failure: add `markers.twoRunChecked = probe.twoRunStability.checked` (or push `insufficient: prior run artifact missing` when `opts.priorRunPath`/world `putrajaya_test` expects it), or point the prior at a committed evidence file.

### WR-04: CDP rows have no per-row timeout

**File:** `tools/run-verify-gate.js:324-325` (vs `258`)

**Issue:** Check rows get a deadline (`spawnSync(..., { timeout: row.timeoutMs || 300000 })`), but CDP rows are `await verify(dir, row.opts)` with no deadline. Most waits inside `verify` have their own deadlines, but `page.evaluate` has no Playwright timeout, so a wedged renderer hangs the gate forever.

**Fix:** wrap each CDP row in a deadline (for example pass `deadlineMs` into `verify` and check it between waits, or `Promise.race` with a timer that records FAIL) so a stuck row is a named FAIL and `verify`'s `finally` still runs the cleanup.

### WR-05: Browser/server processes are orphaned on timeout or interrupt

**File:** `tools/run-verify-gate.js:258`; `toolkit/lib/verify.js:2708-2715`, `3112-3116`; `tools/check-viewer-smoke.js:193-211`

**Issue:** On a `spawnSync` timeout Node kills only the direct child; the Chrome instance and the in-process server spawned by `check-viewer-smoke` survive. Inside `verify`, cleanup is a `finally` with best-effort `chromeProc.kill()` / `serveProc.kill()`; a Ctrl+C during a CDP row exits through Node's default signal handler without unwinding `finally`, and `kill()` on Windows terminates only the browser process, not its process tree.

**Fix:** register `SIGINT`/`SIGTERM` handlers in the check scripts and in `verify` that terminate the Chrome tree (Windows: `taskkill /PID <pid> /T /F`) and close the server, and reuse the same tree-kill in the `finally`.

### WR-06: `bridgeSpan` accepts two isolated samples at the bridge ends (no traversal proof)

**File:** `toolkit/lib/drive-route.js:382-394`; marker at `toolkit/lib/verify.js:2030`

**Issue:** The span is `max(t) - min(t)` over every near sample, with no ordering or continuity requirement:
```js
const minT = Math.min(...ts);
const maxT = Math.max(...ts);
return { minT, maxT, span: maxT - minT, onBridgeSamples: ts.length };
```
Measured: `bridgeSpan([[0,5],[0,95]], [[0,0],[0,100]], 8)` returns `span 0.9, onBridgeSamples 2`, and `bridgeCrossed = span >= 0.8 && closeFastSamples >= 2` is true - the deck was never driven between the ends.

**Fix:** compute the span within a contiguous near-run and require monotone `t` (e.g., reject a run whose successive `t` gap exceeds 0.2), so the proof is a traversal, not two end touches. Keep the 8 m band.

### WR-07: `ringProgress` accumulates angle across separate in-band runs (three pass-bys "prove" circling)

**File:** `toolkit/lib/drive-route.js:404-419`; marker at `toolkit/lib/verify.js:2033`

**Issue:** `prev` resets when a sample leaves the band, but `degrees` keeps accumulating across runs. Measured with the real helper: three straight passes along `z=5` (each ~-152 deg) yield `degrees = -455.8`, and `roundaboutCircled = Math.abs(degrees) >= 300` is true without ever circling the ring.

**Fix:** track the angle per contiguous in-band run and gate on `max |run| >= 300` (return `maxRunDegrees`); the recorded three-lap run stays green because it is one continuous run.

### WR-08: Viewer-smoke `layersPresent` requires only 2 of the 4 layers it is cited for

**File:** `tools/check-viewer-smoke.js:92`

**Issue:**
```js
const layersPresent = ['water', 'bld-3d'].every((id) => layers.includes(id)) && layers.length > 0;
```
`18-GATE-EVIDENCE.md` states the viewer "loaded all four layers (`water`, `road-surface`, `bld-3d`, `road-labels`)". A regression that drops road rendering or labels still passes the gate.

**Fix:** `['water', 'road-surface', 'bld-3d', 'road-labels'].every((id) => layers.includes(id))` (all four exist in the style; the recorded run reported all four).

### WR-09: `--skip-perf` still runs `check/perf-mechanism`, which requires the perf artifact

**File:** `tools/run-verify-gate.js:296-298`, row at `107`

**Issue:** `--skip-perf` filters rows whose `opts.scenario === 'perf'`, but the check row `check/perf-mechanism` consumes `builds/18-gate/perf-putrajaya.json`. `builds/` is gitignored, so on a fresh environment `--skip-perf` still fails (or, with a stale artifact, proves the mechanism against a previous run). The flag cannot do what its name says.

**Fix:** when `skipPerf`, also skip check rows that consume a perf artifact (or make the artifact section of `check-perf-mechanism` optional under an explicit flag).

## Info

### IN-01: `--only` is an unanchored substring match

**File:** `tools/run-verify-gate.js:297`

`ROWS.filter((r) => rowId(r).includes(only))` is documented as a subset, but the match set is not surfaced as such: measured, `--only drive` selects 7 rows (including the 183 s `roundabout-drive`) and `--only perf` selects 4. It is visible in the per-row log and the output JSON, but an exact-id mode (or printing "matched N rows: ...") would remove the surprise.

### IN-02: Probe-then-bind port race (serve and CDP)

**File:** `tools/check-viewer-smoke.js:179-180`; `toolkit/lib/verify.js:2666-2667`

Both ports are obtained by binding port 0 and closing before either is bound for real; the second probe can in principle reuse the first port, and another process can grab either in the gap. Measured 0 collisions in 300 sequential probe pairs on this machine, so this is theoretical - but a collision surfaces as a 30 s CDP timeout, not a named failure. Retry on `EADDRINUSE` (or hold the sockets until the real bind) would make it explicit.

### IN-03: Perf artifact consistency is not asserted for the present adapter; Intel is "recorded" even with no artifact

**File:** `tools/check-perf-mechanism.js:117-146`

For the Intel branch the code checks `presentAdapter.ceiling.adapterKey === INTEL_KEY` (line 136), but the non-Intel branch never checks that the artifact's `comparison.adapterKey` equals its `perf.gpu.key`. And when `--perf-artifact` is missing, a failure is pushed but the JSON still records `markers.intelRecorded = true` and a `blockedEnv` object. Assert `comparison.adapterKey === presentAdapter.key` for whichever adapter is present, and only emit the BLOCKED-ENV record when an artifact was actually read.

### IN-04: Viewer-smoke screenshot is best-effort and not part of `ok`

**File:** `tools/check-viewer-smoke.js:101-104`

`await page.screenshot({ path: SHOT }).catch(() => {})` - a failed write is swallowed and `ok` does not include it, so the `viewer-smoke.png` artifact cited in the evidence can be absent while the row passes. Add a marker (`screenshotOk`: exists, PNG magic, plausible size), as the gate's `assertRowScreenshots` does for CDP rows.

### IN-05: Self-check `zeroBlocked` is trivially false; load-phase snapshot excludes the settle frame

**File:** `tools/check-viewer-smoke.js:91-104`, `155-163`

In `--self-check` mode `zeroBlocked` is computed over the whole session and the liveness probe alone already made it false - the injection is really proven by `injectedDetected`, not by `zeroBlocked === false`. Separately, `blockedAtReady` is snapshotted before the 1 s settle frame, so a request fired during settle is not counted in the clean run. Snapshot after the settle, and compute the self-check's zero-blocked over the injection window only (or drop the redundant assertion).

### IN-06: `predicateNotVacuous` does not prove path sensitivity

**File:** `tools/check-wrong-tree-binding.js:69`; predicate at `toolkit/lib/verify.js:57-60`

The marker calls `servedMapNameMatches(observed.metroTreeName, 'putrajaya_test', null, '/maps/metro/map.json')` and gets `true` purely from name equality - the predicate ignores `servedPath` outside the metro-default allowance. It proves the predicate is not constant-false, but not that the path participates. Either rename the marker or prove path sensitivity through the one branch that uses it (the metro-default allowance with `modName`).

### IN-07: `check-parity` recomputes `pickSpawn` with different arguments than the generator

**File:** `tools/check-parity.js:273-274` vs `toolkit/lib/generate-world.js:1067`

The check passes `{ bounds: map.bounds, waterPolys: [], centre: [map.downtown[0], map.downtown[1]] }`; the generator passes the real water polygons and `centre: [0, 0]`. I verified the result is identical on the current pin (`road 55`, `position [-337.84,169.23]` for both), but the comparator would silently diverge if the candidate set changed. Pass the generator's exact inputs.

### IN-08: `check-drive-route`'s `--self-check` flag is never read

**File:** `tools/check-drive-route.js:6` (usage) - the script has no `process.argv` reference

The script always runs the full control/mutant set, with or without the flag. Either read the flag (and default to something lighter) or drop it from the usage line and `package.json`.

### IN-09: Drive-route steer calibration is not a gating marker

**File:** `toolkit/lib/verify.js:1856-1865`

If the calibration delta is within ±0.5 deg, `steerSign` stays `null` and `posKey` silently defaults to `'a'`. Drive-stop records `markers.steerSignCalibrated`, drive-route does not. Add `markers.steerSignCalibrated = steerSign !== null`.

### IN-10: Drive-route graph source ignores `world`

**File:** `toolkit/lib/verify.js:1588`

`const activePath = path.join(REPO, 'mods', 'putrajaya_test', 'extract', 'active.json');` is used regardless of `opts.mapName`, while the spawn comes from the served map of `world`. `--scenario drive-route --map-name metro` would plan on the putrajaya graph and produce a misleading FAIL. Parameterize the pin by world or refuse a non-putrajaya world for this scenario.

### IN-11: Ring finder accepts any small closed loop (no roundabout tag)

**File:** `toolkit/lib/drive-route.js:138-229`

Candidates are filtered only by perimeter (30-160 m) and circularity (>= 0.6); a small square block loop has circularity ~0.707 and would qualify. The OSM `junction=roundabout` identity (if present in the pin) is never consulted, so `roundaboutCircled` could in principle prove circling a block. Prefer tagged edges when available, or tighten circularity.

### IN-12: The gate does not run `check-viewer-smoke --self-check`

**File:** `tools/run-verify-gate.js:85`

The row runs the smoke without `--self-check`, so the injection-detection proof is not part of the gate (only the liveness probe is). Running with `--self-check` costs one extra short browser pass and would put the "a smoke that cannot block must never pass" proof in the 35-row matrix.

---

_Reviewed: 2026-12-08T02:45:10Z_
_Reviewer: OpenCode (gsd-code-reviewer)_
_Depth: standard_
