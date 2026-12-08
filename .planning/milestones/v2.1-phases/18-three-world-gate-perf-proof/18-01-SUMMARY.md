---
phase: 18-three-world-gate-perf-proof
plan: 01
subsystem: validation
tags: [gate, row-ids, putrajaya_test, screenshots, spawn, check-chain, url-world-matches]
requires:
  - phase: 16
    provides: the six putrajaya_test identity rows proven as one-off commands (16-05), the putrajaya_test build tree
  - phase: 11
    provides: the measured two-world gate (eleven legacy rows) and the CDP verify scenarios
provides:
  - "tools/run-verify-gate.js: 21-row registry (legacy 11 + putrajaya identity 6 + check chain 4) with stable row ids, kind:'check' rows, screenshot assertion, --list-rows/--out/--self-check and honest subset exit codes"
  - "toolkit/lib/verify.js: urlWorldMatches select marker, direct-url world restriction via opts.worlds, evidence-frame wait before select/direct screenshots"
  - "tools/check-spawn-road.js: standalone spawn≈0 assertion (point-to-segment < 0.5 m, heading dot > 0.999, largest component) with 3 caught mutations"
  - "package.json: check:spawn-road script"
affects: [18]
tech-stack:
  added: []
  patterns:
    - "Row id is the contract: <build>/<label> or check/<name>; --only matches rowId() so a new row kind is selectable without a new filter"
    - "check rows spawn argv arrays via spawnSync(process.execPath, args) and parse the LAST stdout line as JSON: exit code alone is never the verdict"
    - "One gating rule (not PASS, not BLOCKED-ENV, not control) drives both the full gate and every subset; a subset keeps verdict PARTIAL but exits 1 on a gating failure"
    - "Evidence screenshots are asserted (PNG magic + >= 5000 bytes), and the shot is taken after the loading overlay clears so the assertion measures a real frame"
key-files:
  created:
    - tools/check-spawn-road.js
  modified:
    - tools/run-verify-gate.js
    - toolkit/lib/verify.js
    - package.json
key-decisions:
  - "The putrajaya direct-url row passes worlds:['putrajaya_test'] so it probes exactly the world it asserts, not every tree the build ships"
  - "Screenshots are asserted at the gate level (screenshotsOk marker) instead of trusting that verify() wrote a path"
  - "The select/direct screenshots wait (bounded, text heuristic) for the shader-compile overlay to clear; the marker stayed PNG magic + >= 5000 bytes"
  - "check-spawn-road mirrors the bundle spawn semantics locally (point-to-segment, heading dot, union-find largest component) rather than importing generator internals"
patterns-established:
  - "A gate row result always leads with its id; build/scenario stay for existing readers"
  - "Negative fixture per check: --self-check mutations must each fail their own predicate while the control passes"
requirements-completed: [GATE-01, GATE-03, GATE-07]
duration: ~30min
completed: 2026-12-08
---

# Phase 18 Plan 01: Three-World Gate & Perf Proof Summary

**The measured gate is now three-world: putrajaya_test identity rows are contract rows with stable ids and asserted screenshots, subset runs can no longer pass over a failed row, and the offline check chain plus spawn≈0 run as parsed check rows with negative fixtures.**

## Performance

- **Duration:** ~30 min (approximate; the plan start was not stamped)
- **Tasks:** 3/3
- **Files modified:** 4 (3 modified, 1 created)

## Accomplishments

- `tools/run-verify-gate.js` is a 21-row registry: the eleven legacy rows unchanged and first, six putrajaya_test identity rows, four `check/` rows. Row ids are the audit contract and the `--only` match string.
- Honest subset exit codes: one `gatingFailures` rule (not PASS, not BLOCKED-ENV, not control) drives the full gate and every subset; `--self-check` proves failing-subset exits 1 as PARTIAL while BLOCKED-ENV-only and control-only exit 0.
- The six putrajaya identity rows PASS through the gate with checked screenshot artifacts (`screenshotsOk`), including `urlWorldMatches` on the select row.
- The offline chain (`check/putrajaya-world`, `check/viewer`, `check/bake-final-pin`, `check/spawn-road`) is a parsed check-row set: argv-array spawn, last-JSON-line verdict, control-character-stripped tails on failure.
- `tools/check-spawn-road.js` measures spawn distance 0.0054 m, heading dot 1.0 and largest-component membership, and catches all three mutations in `--self-check`.

## Task Commits

1. **task 1: three-world row registry, row-id contract and honest subset exit code** - `3f64dfc` (feat)
2. **task 2: run and prove the putrajaya identity group through the gate** - `278ad46` (fix; the wiring fix that made the group green)
3. **task 3: offline check-chain rows and the spawn-to-road row** - `dd79abc` (feat)

**Plan metadata:** the SUMMARY commit (docs: complete plan 18-01).

## Verify results per task

### Task 1

`REGISTRY OK 17 rows, ampang/title still PASS` (run before the check rows were added; the runner asserts the legacy eleven ids in order, the six putrajaya ids present, `--self-check` ok, failing-subset exit 1 with verdict PARTIAL, and a `--only ampang/title` subset still PASSing).

Self-check cases after task 3 (`node tools/run-verify-gate.js --self-check`):

| case | gating | subsetExit | verdict |
|---|---|---|---|
| all-pass | 0 | 0 | PARTIAL |
| failing-subset | 1 | **1** | PARTIAL |
| blocked-env-only | 0 | 0 | PARTIAL |
| control-only | 0 | 0 | PARTIAL |
| mixed-gating | 1 | 1 | PARTIAL |

### Task 2 (putrajaya identity group, `--only putrajaya_test --out builds/18-gate/rows-identity.json`)

Exit 0, gate duration 81945 ms, 6/6 PASS. The select row has `mapJsonFetches`, `mapPathMatches`, `mapNameMatches`, `urlWorldMatches`, `zeroOtherWorldFetches`, `zeroMetroFetches`, `zeroAmpangFetches`, `titleNotRemounted`, `audioRunning`, `audioInstances`, `audioNodesCreated`, `singleBundleRequest`, `noRenavigation`, `hudRevealed` all true.

| row | verdict | duration | checked screenshots (bytes) |
|---|---|---|---|
| putrajaya_test/title | PASS | 5682 ms | run-1796663891312/title.png (161461) |
| putrajaya_test/select | PASS | 13540 ms | run-1796663897210/select.png (290308) |
| putrajaya_test/direct-url | PASS | 12394 ms | run-1796663910870/direct-putrajaya_test.png (288815) |
| putrajaya_test/boot | PASS | 5615 ms | run-1796663923383/boot.png (9057) |
| putrajaya_test/walk | PASS | 17180 ms | run-1796663929234/boot.png (9055), walk.png (420050) |
| putrajaya_test/drive | PASS | 26605 ms | run-1796663946527/boot.png (9143), walk.png (434041), drive.png (415850) |

Standalone select marker table (same code): `node toolkit/index.js verify builds/putrajaya_test --scenario select --map-name putrajaya_test` → exit 0, verdict PASS, `urlWorldMatches=True`.

### Task 3

`SPAWN+CHAIN OK {"spawnDistanceM":0.005389141152917592,"headingDot":0.9999999999999486,"largestComponentOk":true}`

`node tools/run-verify-gate.js --only check/ --out builds/18-gate/rows-check.json` → exit 0, 4/4 PASS, rows selected exactly once each:

| row | verdict | exitCode | duration |
|---|---|---|---|
| check/putrajaya-world | PASS | 0 | 11195 ms |
| check/viewer | PASS | 0 | 260 ms |
| check/bake-final-pin | PASS | 0 | 3228 ms |
| check/spawn-road | PASS | 0 | 114 ms |

`node tools/check-spawn-road.js --self-check` → exit 0, control PASS, mutations caught: `spawn-off-road-x` (distance), `spawn-yaw-quarter-turn` (heading), `spawn-next-road` (distance/component).

## Files Created/Modified

- `tools/run-verify-gate.js` - row registry (`rowId`, `gatingFailures`, `assertRowScreenshots`, `runCheckRow`), `--list-rows`/`--out`/`--self-check`, honest subset exit code.
- `toolkit/lib/verify.js` - `urlWorldMatches` select marker; direct-url honors `opts.worlds`; select/direct evidence screenshots wait out the shader-compile overlay.
- `tools/check-spawn-road.js` - spawn≈0 assertion with `--self-check` mutations.
- `package.json` - `check:spawn-road`.

## Decisions Made

- `worlds: ['putrajaya_test']` on the putrajaya direct-url row: the row asserts one world, so it probes one world.
- Screenshot evidence is a gate-level marker (`screenshotsOk`), not an implicit artifact: a row fails when its PNGs are missing, not PNG, or < 5000 bytes.
- Check rows parse the last stdout line as JSON and additionally require exit 0: neither signal alone decides the row.
- `check-spawn-road` re-derives the smallest primitives locally (like `check-putrajaya-world`) instead of importing generator internals.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Select/direct evidence screenshots were black loading frames**
- **Found during:** task 2 (putrajaya identity group)
- **Issue:** at HUD time the page still shows the "COMPILING SHADERS" overlay, so `select.png` (3531 B) and `direct-putrajaya_test.png` (3683 B) were 99.87% black and failed the plan's own screenshot assertion (>= 5000 bytes). All other markers were green.
- **Fix:** wait (bounded, the same loading-text heuristic walk/drive already use) for the overlay to clear plus one settle frame before the screenshot. The marker (PNG magic + >= 5000 bytes) was not touched; the frames now show the world (290 KB / 289 KB).
- **Files modified:** toolkit/lib/verify.js
- **Verification:** `--only putrajaya_test` re-run → exit 0, 6/6 PASS with checked screenshots.
- **Committed in:** `278ad46` (task 2 commit)

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** Necessary for the plan's own screenshot contract; no marker, ceiling or check was weakened.

## Issues Encountered

- The first `--only putrajaya_test` run exited 1 on `screenshotsOk` for select/direct-url; resolved by the evidence-frame wait above.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- The row-id contract (`putrajaya_test/{title,select,direct-url,boot,walk,drive}`, `check/{putrajaya-world,viewer,bake-final-pin,spawn-road}`) is in place for the later Phase 18 plans to extend (bridge/roundabout, drive-stop, negative fixtures, parity, perf, reproducibility).
- Perf remains BLOCKED-ENV on this machine (17-DRIVE-STOP evidence): the gate records it, never converts it to PASS or FAIL.

---
*Phase: 18-three-world-gate-perf-proof*
*Completed: 2026-12-08*

## Self-Check: PASSED

- All referenced files exist: tools/run-verify-gate.js, toolkit/lib/verify.js, tools/check-spawn-road.js, package.json, this SUMMARY.
- All task commits exist: 3f64dfc, 278ad46, dd79abc.

