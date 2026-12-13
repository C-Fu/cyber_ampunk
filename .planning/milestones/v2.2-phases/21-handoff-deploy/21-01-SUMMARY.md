---
phase: 21-handoff-deploy
plan: 01
subsystem: generator-tooling
tags: [map-generator, wires, chaikin, visual-only-invariant, hash-identity, check-jobs, create-flow]

# Dependency graph
requires:
  - phase: 16-putrajaya-base-world
    provides: generate-world verb, Putrajaya pin/world, map schema, check harness patterns
  - phase: 17-building-fillers-parameterization
    provides: stride-7 filler emission, measured-invariant check style with negative fixtures
  - phase: 20-create-page
    provides: create page selection model feeding the /__jobs submission (world fixed to putrajaya_test)
provides:
  - "map.wires emission behind --wires (Chaikin-2 drivable-road centerlines, y 0.3, sag 0.1, stride 7)"
  - "tools/check-handoff.js: wiresVisualOnly hash-diff proof + --self-check mutation proof"
  - "--wires in both frozen create-flow generate templates (pin-only and center+bbox)"
affects: [21-02-viewer-deploy, phase-22-gates]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Visual-only layer invariant: two real generations diffed by field and by SHA-256 (map.json must move, rasters must not)"
    - "Pure predicate (wiresProblems) fed by real runs in run mode and by in-memory mutations in --self-check"

key-files:
  created:
    - tools/check-handoff.js
  modified:
    - toolkit/lib/generate-world.js
    - toolkit/lib/jobs.js
    - tools/check-jobs.js
    - package.json

key-decisions:
  - "No sidecar field for the wires flag: the task action forbids it, and map.json's changed hash plus the wires rows are the evidence (the sidecar stays identical except outputsSha256 and params.out)."
  - "Predicate 1 deletes wires from BOTH maps before the deep-equal; the plain run's wires === [] is asserted separately (a literal one-sided delete compares a missing key against [] and can never pass)."
  - "The frozen create-flow template is asserted in three places in check-jobs.js (templateAssertions, argvTemplates, the --self-check fixture) - all three were updated rather than weakening any gate."
  - "No viewer toggle for the overlay: it is baked into map.json (UC-23); whether the captured engine can toggle the wires layer at runtime is unknown and no toggle is specified until evidence exists (UC-24)."

patterns-established:
  - "With/without-flag hash diff: prove a generator layer visual-only by deep-equality of every other field plus per-artifact SHA-256 identity"
  - "Self-check fixtures for a pair predicate: one clean control plus one mutation per sub-predicate"

requirements-completed: [RESULT-07]

# Metrics
duration: ~18min
completed: 2026-12-09
---

# Phase 21 Plan 01: Wires Overlay & Handoff Check Summary

**Chaikin-2 smoothed neon centerlines emitted as engine wire rows (y 0.3, sag 0.1) behind `--wires`, proven visual-only by a real with/without hash diff that a self-check can falsify, and enabled by default in the create flow's frozen generate argv**

## Performance

- **Duration:** ~18 min (derived from the three task commits, 22:42-22:48 +08:00, plus the preceding read/verify work)
- **Started:** not recorded (session start predates the first commit)
- **Completed:** 2026-12-09T22:48:03+08:00 (task 3 commit)
- **Tasks:** 3/3
- **Files modified:** 5 (1 created, 4 modified)

## Accomplishments

- `generate-world --wires` fills `map.wires` from the drivable-road edges: pure `chaikin(points, 2)` (closed rings deduped and re-closed, open endpoints fixed, input never mutated) then `buildWires` emitting stride-7 `[x0, 0.3, z0, x1, 0.3, z1, 0.1]` rows with r2-rounded finite coordinates, collapsed segments skipped, deterministic edge order. Emission sits before `mapSchema.parse`, so the schema validates every row.
- A plain run keeps `wires: []` and every other output byte-identical: `check-putrajaya-world` determinism still reproduces the committed map.json/landuse.png/minimap.png hashes exactly.
- `tools/check-handoff.js` proves the visual-only invariant on two real generations of the active pin: map fields deep-equal after deleting `wires`, plain `wires` exactly `[]`, row shape (stride 7, finite, y 0.3, sag 0.1), sidecars deep-equal after deleting `outputsSha256`/`params.out`, and `map.json`'s SHA-256 moved while `landuse.png`/`minimap.png` are byte-identical.
- `--self-check` feeds a captured in-memory run-record pair to the same predicate: the control is clean and five mutations (road-moved, wires-empty, wire-y, sidecar-count, png-hash) are each caught - a comparator that always returned `[]` would fail road-moved.
- The create flow now generates with `--wires` by default in both templates (pin-only and center+bbox); the bake-extract template is unchanged.

## Measured Evidence (active Putrajaya pin)

| Measurement | Value |
|---|---|
| Wire rows with `--wires` | 20,339 rows (142,373 values) - recorded evidence, never pinned in the check |
| Wire y / sag values | all exactly 0.3 / 0.1 |
| map.json hash | `e6cc458d…` (wired) vs `59a9eecd…` (plain, == committed world) |
| landuse.png / minimap.png | `11352d97…` / `039d371e…` identical in both runs |
| Sidecar | equal after deleting `outputsSha256` and `params.out` |
| check-handoff run | ~12 s (two generations) |

## Task Commits

Each task was committed atomically:

1. **task 1: emit Chaikin-smoothed wires and create the check-handoff wires section** - `26cc0d7` (feat)
2. **task 2: prove the wires invariant can fail (--self-check mutations)** - `6eb5b7b` (test)
3. **task 3: pass --wires in the frozen create-flow generate templates** - `151601c` (feat)

## Verification

| Check | Result |
|---|---|
| `node tools/check-handoff.js` | PASS - `{"ok":true,"verdict":"PASS","mode":"run","checks":{"wiresVisualOnly":true}}` |
| `node tools/check-handoff.js --self-check` | PASS - 6 cases (control + 5 mutations), each `pass:true` |
| `node tools/check-jobs.js` | PASS - 25/25 sections, `putrajayaUntouched` last |
| `node tools/check-jobs.js --self-check` | PASS - 13/13 cases |
| `node tools/check-putrajaya-world.js` | PASS - 14/14 sections incl. `determinism` |
| Capture regression (pre-commit hook) | `checked 333 / matched 333` on every commit |

## Files Created/Modified

- `tools/check-handoff.js` (new) - `wiresProblems` pure predicate, real-run section, self-check fixture
- `toolkit/lib/generate-world.js` - `CHAIKIN_ITERATIONS`/`WIRE_Y_OFF`/`WIRE_SAG`, `chaikin`, `buildWires`, `if (f.wires === true) map.wires = buildWires(graph.edges);`
- `toolkit/lib/jobs.js` - `--wires` appended to both generate-world argv templates in `buildArgv`
- `tools/check-jobs.js` - expected templates, owned/allowed flag sets and the self-check fixture updated
- `package.json` - `check:handoff` and `check:handoff:selftest` scripts

## Decisions Made

- No sidecar field records the wires flag: the task action explicitly forbids one, and the acceptance criterion is "no new sidecar key exists" - the flag is evidenced by map.json's hash change and the wire rows.
- Predicate 1 compares the two maps with `wires` deleted from both sides; predicate 2 separately locks the plain run's `wires` to `[]`. This matches the acceptance wording ("deep-equal after deleting wires") and keeps the must-have ("every other map field identical") measurable.
- `module.exports` of generate-world is unchanged; the check recomputes nothing from private helpers it does not need.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] check-jobs asserts the frozen template in three places, not one**
- **Found during:** task 3 (frozen generate templates)
- **Issue:** The plan named only `argvTemplatesSection`, but `templateAssertionsSection` (exact argv + owned-flag sets) and the `--self-check` fixture `argv-forwards-body` also pin the same generate argv. Appending `--wires` made both fail (`real matches: false`, `unexpected flag --wires`).
- **Fix:** Updated the expected arrays and owned/allowed sets in all three spots instead of loosening any assertion.
- **Files modified:** tools/check-jobs.js
- **Verification:** `node tools/check-jobs.js` 25/25 green and `node tools/check-jobs.js --self-check` 13/13 green.
- **Committed in:** `151601c` (task 3 commit)

**2. [Rule 1 - Bug] One-sided `delete map.wires` can never deep-equal a map that still has `wires: []`**
- **Found during:** task 1 (check-handoff wires section)
- **Issue:** The literal predicate ("with-map after delete map.wires deep-equal to the without-map") fails on the key presence alone, even when every field matches - the first check run reported `non-wires map field differs: wires`.
- **Fix:** Delete `wires` from both copies for the deep-equal; the plain run's `wires` is still required to be exactly `[]` by the separate predicate.
- **Files modified:** tools/check-handoff.js
- **Verification:** `node tools/check-handoff.js` PASS with 20,339 wire rows; the `wires-empty` mutation still caught by the self-check.
- **Committed in:** `6eb5b7b` (task 2 commit, after the predicate settled)

**3. [Rule 1 - Bug] Self-check fixture in check-jobs pinned the old center+pin argv**
- **Found during:** task 3 (running `check:jobs:selftest`)
- **Issue:** `argv-forwards-body` hard-codes the expected center+pin template; it reported `real matches: false` after the `--wires` suffix.
- **Fix:** Appended `--wires` to that expected array too.
- **Files modified:** tools/check-jobs.js
- **Verification:** `node tools/check-jobs.js --self-check` exit 0.
- **Committed in:** `151601c` (task 3 commit)

---

**Total deviations:** 3 auto-fixed (all Rule 1 - test assertions pinned to the pre-change template shape)
**Impact on plan:** No behavior change beyond the plan; every assertion was updated to the new locked truth rather than weakened. No scope creep.

## Issues Encountered

- None beyond the deviations above. The generator's wire layer is bounded by the already-capped graph (20,339 rows on the active pin), every value is finite-checked, and collapsed rounded segments are skipped (T-21-01).

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- RESULT-07 delivered at the generator/CI level; the create flow turns the overlay on by default, so 21-02's deploy path inherits it.
- No viewer toggle exists for the overlay (UC-23: the census caption is the documentation surface). Whether the captured engine can toggle the wires layer at runtime stays unresolved (UC-24) until the Phase 22 browser proof or a captured-build bundle inspection provides evidence.
- Phase 22 can turn `check-handoff` (run + self-check) into gate rows; the check is offline, Chrome-free and completes in ~12 s.

## Self-Check: PASSED

- Files: `tools/check-handoff.js` FOUND; `toolkit/lib/generate-world.js`, `toolkit/lib/jobs.js`, `tools/check-jobs.js`, `package.json` modified and committed.
- Commits: `26cc0d7`, `6eb5b7b`, `151601c` all present in `git log`.

---
*Phase: 21-handoff-deploy*
*Completed: 2026-12-09*
