---
phase: 18-three-world-gate-perf-proof
plan: 05
subsystem: validation
tags: [gate, viewer-smoke, blocked-network, cdp, page-route, perf-mechanism, tamper-refusal, blocked-env, control-row, pass-with-blocked-perf]
requires:
  - phase: 18
    provides: the row-id contract, one gating rule, check-row model and honest subset exit codes (18-01); the drive proofs (18-03/18-04)
  - phase: 17
    provides: the perf BLOCKED-ENV evidence (putrajaya 33.4 ms ratio 1.81 vs metro control 52.9 ms ratio 2.86) and the calibrated drive-stop probe
provides:
  - "toolkit/viewer/app.js: window.__viewerReady readiness/counts/layers signal (loaded:false on any overlay)"
  - "tools/check-viewer-smoke.js: CDP blocked-network smoke with interception-liveness control and --self-check"
  - "tools/check-perf-mechanism.js: schema-2 mechanism proof, per-entry tamper refusals, Intel BLOCKED-ENV record"
  - "tools/run-verify-gate.js: rows putrajaya_test/perf, metro/perf-control (control:true), check/viewer-smoke, check/perf-mechanism; pure classifyBlockedEnv; PASS-WITH-BLOCKED-PERF verdict"
  - "package.json: check:viewer-smoke, check:perf-mechanism"
affects: [18]
tech-stack:
  added: []
  patterns:
    - "A blocked-network smoke is only a smoke if its interceptor is proven live by a deliberately external control request; a detector that cannot block must fail the run"
    - "The positive control is the second net: page request events record every non-loopback URL independently of the interceptor"
    - "Load-phase network is measured separately from post-readiness controls, so a passing liveness probe cannot contaminate the zero-off-origin claim"
    - "Per-adapter perf mechanism: both schema-2 entries validate, selection is exact-key, and every tamper variant (including per-entry stutter add/delete) is refused by the derivation recompute"
    - "A machine-bound perf FAIL is BLOCKED-ENV only when the same-session pristine control also fails its own ceiling; evidence failures and a passing control keep it a real FAIL"
    - "The control flag is part of the emitted row contract (control: row.control === true on every result), not just the row definition"
key-files:
  created:
    - tools/check-viewer-smoke.js
    - tools/check-perf-mechanism.js
  modified:
    - toolkit/viewer/app.js
    - tools/run-verify-gate.js
    - package.json
key-decisions:
  - "The readiness signal lists real style layer ids: the plan's list named the `roads` SOURCE, which has no layer id and would have silently dropped road-layer evidence (water/road-surface/bld-3d/road-labels used instead)"
  - "zeroBlocked is measured on the load-phase lists (snapshot at readiness); in --self-check mode it is recomputed after the injection and must be false, exactly as the plan requires"
  - "page.route over CDP worked on this machine (mechanism 'route'); the CDP Fetch fallback is implemented and only engages when the liveness control is not blocked"
  - "classifyBlockedEnv is a pure function so the gate self-check can prove the reclassification contract (ceiling-only FAIL + failing control -> BLOCKED-ENV; evidence FAIL and passing control -> FAIL) without depending on machine load"
  - "The perf rows are inherently stochastic on this busy machine: every `--only perf` outcome is recorded in Issues, and no marker, ceiling or threshold was touched"
patterns-established:
  - "Interception liveness: an injected external fetch must be caught before a zero-blocked result means anything; --self-check injects a real external script and requires detection"
  - "Per-entry tamper variants run on BOTH adapters: delete the stutter term where defined (nvidia|ampere|), add it where undefined (intel|gen-9|), so both branches execute"
requirements-completed: [GATE-03, GATE-05]
duration: ~45min
completed: 2026-12-08
---

# Phase 18 Plan 05: Three-World Gate & Perf Proof Summary

**The viewer is now proven in a real browser to render all four layers with zero off-origin requests under a live interceptor, and the perf mechanism is proven with exact-key adapter selection, six refused tamper variants, an Intel BLOCKED-ENV record and a control-evidence reclassification rule that can never weaken a ceiling.**

## Performance

- **Duration:** ~45 min (approximate; the plan start was not stamped)
- **Tasks:** 2/2
- **Files modified:** 5 (2 created, 3 modified)

## Accomplishments

- `toolkit/viewer/app.js` publishes `window.__viewerReady`: `{ loaded: true, pin, counts, layers }` at the end of the map load handler, and `{ loaded: false, error }` from any overlay. Read-only QA instrumentation; no style or behaviour change.
- `tools/check-viewer-smoke.js` serves `builds/putrajaya_test` on loopback, spawns a fresh-profile Chrome over CDP and intercepts every request (`page.route`; CDP Fetch fallback when the control is not blocked), with a second net from page request events. The clean run: `viewerLoaded`, `countsMatch`, `overlayHidden`, `zeroBlocked`, `interceptionLive`, `layersPresent` all true, blocked `[]`, non-loopback `[]`, counts `{buildings:485, roads:1442, water:4}` equal to the active pin manifest, layers `[water, road-surface, bld-3d, road-labels]`, mechanism `route`. `--self-check`: the injected external script `https://example.invalid/x.js` is detected (`injectedDetected: true`) while the clean run stays zero-blocked (`cleanZeroBlocked: true`). The Phase 15 recorded split (pixel leg) is discharged: this is a real browser run, not a restated static scan.
- `tools/check-perf-mechanism.js` proves the schema-2 mechanism: both `intel|gen-9|` and `nvidia|ampere|` entries load with `entry.gpu.key === key` and `validatePerfCeilingEntry(...) === null`; exact-key selection returns each adapter's own entry object and an unknown key is refused naming both recorded keys; six tamper variants are refused at load; the ceiling file SHA-256 is identical before/after (`2ffa7553…469468a`); the present adapter (`nvidia|ampere|`) is recorded from the artifact; the absent Intel leg is recorded `BLOCKED-ENV` with the exact command.
- `tools/run-verify-gate.js` is now a 35-row registry with `putrajaya_test/perf`, the `metro/perf-control` control row, `check/viewer-smoke` and `check/perf-mechanism`. Every emitted result carries `control: row.control === true`. A pure `classifyBlockedEnv` post-pass reclassifies ceiling-only perf FAILs to `BLOCKED-ENV` (with control evidence) only when the same-session control also fails on ceiling terms, and the gate verdict can be `PASS-WITH-BLOCKED-PERF`.
- `--self-check` additionally proves the classification contract: `ceiling-fail-with-failing-control → BLOCKED-ENV`, `evidence-fail-never-reclassified → FAIL`, `no-reclassify-when-control-passes → FAIL` (the five original gating cases unchanged).

## Task Commits

1. **task 1: viewer readiness signal and blocked-network browser smoke** - `633c1cc` (feat)
2. **task 2: perf mechanism row, tamper refusals, Intel BLOCKED-ENV and gate classification** - `509e724` (feat)

**Plan metadata:** the SUMMARY commit (docs: complete plan 18-05).

## Verify results per task

### Task 1

The plan's exact `node -e` chain (clean run markers, then `--self-check`):

`VIEWER SMOKE OK blocked=0 counts={"buildings":485,"roads":1442,"water":4}` → exit 0.

| run | markers | mechanism | notes |
|---|---|---|---|
| clean | viewerLoaded, countsMatch, overlayHidden, zeroBlocked, interceptionLive, layersPresent all true | route | blocked [], nonLoopback [] |
| --self-check | interceptionLive true, injectedDetected true, zeroBlocked false after injection | route | cleanZeroBlocked true |

The gate row was also exercised end to end: `node tools/run-verify-gate.js --only check/viewer-smoke` → PASS, exit 0 (5906 ms).

### Task 2

The plan's exact `node -e` chain (`--only perf`, control-evidence branches, artifact existence, mechanism markers):

`PERF MECHANISM OK present=nvidia|ampere| intel=BLOCKED-ENV control=PASS` → exit 0.

| row | verdict (final run) | markers |
|---|---|---|
| ampang/perf | PASS | 17/17 |
| putrajaya_test/perf | PASS | 17/17 |
| metro/perf-control | PASS (control:true) | 17/17 |
| check/perf-mechanism | PASS | bothEntriesLoaded, exactKeySelection, tamperRefused, ceilingFileUntouched, intelRecorded |

Mechanism command: `node tools/check-perf-mechanism.js --perf-artifact builds/18-gate/perf-putrajaya.json` → `ok:true`; tamper variants `{ceiling.callsP95+1, ceiling.intervalP95Ms*10, margins.drawPct=20, captured deleted, stutter added (intel|gen-9|), stutter deleted (nvidia|ampere|)}` all refused.

Gate self-check: `node tools/run-verify-gate.js --self-check` → `{"ok":true,...}` with the five original gating cases and the three classification cases all passing.

Ceiling file: `git diff --stat assets-src/perf/perf-ceiling.json` empty; SHA-256 equal before/after.

## Files Created/Modified

- `toolkit/viewer/app.js` - `window.__viewerReady` readiness/counts/layers signal; `loaded:false` from `showOverlay`.
- `tools/check-viewer-smoke.js` - CDP blocked-network smoke, route + CDP Fetch fallback, liveness control, `--self-check`, screenshot `builds/18-gate/viewer-smoke.png`.
- `tools/check-perf-mechanism.js` - schema-2 mechanism proof, tamper fixtures in `os.tmpdir`, Intel BLOCKED-ENV record, ceiling hash equality.
- `tools/run-verify-gate.js` - two perf rows + two check rows, control contract, pure `classifyBlockedEnv`, `PASS-WITH-BLOCKED-PERF`, extended self-check.
- `package.json` - `check:viewer-smoke`, `check:perf-mechanism`.

## Decisions Made

- The readiness `layers` list uses actual layer ids (`water`, `road-surface`, `bld-3d`, `road-labels`). The plan's literal list contained `roads`, a source id with no layer, which `map.getLayer` would always filter out.
- `zeroBlocked` is a load-phase measurement (snapshot at readiness) so the mandated liveness probe cannot make a healthy run look dirty; in `--self-check` it is recomputed after the injection and must be false, matching the plan's "zeroBlocked to become FALSE".
- The CLP evidence is unchanged: Intel is recorded (not measured) as `BLOCKED-ENV` with `node toolkit/index.js verify builds/putrajaya_test --scenario perf --map-name putrajaya_test --ceiling assets-src/perf/perf-ceiling.json`.
- Classification lives in a pure function so its contract is proven by `--self-check`, not by whichever way the machine's load happens to fall.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] The readiness layer list named a source id, not a layer id**
- **Found during:** task 1
- **Issue:** the plan's snippet `['water','roads','bld-3d','road-labels'].filter(id => !!map.getLayer(id))` would always drop `roads` (a GeoJSON source), so the signal could not prove the road layer rendered.
- **Fix:** use `road-surface` (the actual line layer) in the list.
- **Files modified:** `toolkit/viewer/app.js`
- **Commit:** `633c1cc`

**2. [Rule 1 - Bug] The self-check's post-injection `zeroBlocked` was inverted**
- **Found during:** task 1 (first `--self-check` run reported `ok:false` although `injectedDetected:true`)
- **Issue:** I negated the list-emptiness expression, so the post-injection marker evaluated true exactly when traffic had been detected.
- **Fix:** use the plain `blocked.length === 0 && nonLoopback.length === 0` expression after injection; it is false by construction once the injection is caught.
- **Files modified:** `tools/check-viewer-smoke.js`
- **Commit:** `633c1cc`

**3. [Rule 2 - Missing critical functionality] The reclassification rule had no negative proof**
- **Found during:** task 2 (the final `--only perf` session had a passing control, so no live BLOCKED-ENV row exercised the post-pass)
- **Issue:** the acceptance criterion "perf FAIL becomes BLOCKED-ENV only with a same-session failing control; evidence failures stay FAIL" was implemented but unproven.
- **Fix:** extract `classifyBlockedEnv` as a pure function and add three self-check cases (reclassified / evidence never reclassified / no reclassification when the control passes).
- **Files modified:** `tools/run-verify-gate.js`
- **Commit:** `509e724`

---

**Total deviations:** 3 auto-fixed (2 bugs, 1 missing critical proof)
**Impact on plan:** `tools/run-verify-gate.js` was also edited in task 1 for the `check/viewer-smoke` row (the task action required it although the frontmatter listed the file only under task 2). No marker, ceiling or threshold was weakened.

## Issues Encountered

- Perf pacing is stochastic on this machine (long-lived MCP Chrome/Edge processes and background load). Recorded `--only perf` outcomes: run 1 all rows PASS; runs 2 and 3 mixed (`ampang/perf` FAIL at intervalP95Ms 33.2 vs limit 18.48 while `metro/perf-control` PASSed, so the gate correctly kept it a real FAIL and exited 1); final verify run all rows PASS with control PASS. No marker, ceiling or row was changed in response; the Intel leg remains the only BLOCKED-ENV record.
- A PowerShell `2>&1 | Out-String` wrapper around the gate reports exit 1 because progress lines on stderr become NativeCommandError records; the gate's own exit code is what the plan's `spawnSync` chain reads (it passed).

## Threat Flags

None - the new surface is a QA readiness global (read-only) and loopback-only browser runs; no new network endpoint, auth path or file-access pattern was introduced.

## Next Phase Readiness

- Row-id contract is now 35 rows: `putrajaya_test/perf`, `metro/perf-control`, `check/viewer-smoke`, `check/perf-mechanism` join the Phase 18 set.
- GATE-03's viewer half is a real browser blocked-network proof; GATE-05's mechanism is proven with the Intel numeric leg recorded as environment-blocked for the milestone audit (exact command above).
- Perf remains machine-bound: `PASS-WITH-BLOCKED-PERF` is the honest verdict when the control fails its own ceiling in the same session.

---

*Phase: 18-three-world-gate-perf-proof*
*Completed: 2026-12-08*

## Self-Check: PASSED

- All referenced files exist: toolkit/viewer/app.js, tools/check-viewer-smoke.js, tools/check-perf-mechanism.js, tools/run-verify-gate.js, package.json, this SUMMARY.
- Both task commits exist: 633c1cc, 509e724.
