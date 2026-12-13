---
phase: 23-certify-gate-row-close-proof-03
plan: 06
subsystem: verification/gate
tags: [bridge-drive, dwell-entry, wide-aim, replay, certification, accepted-flake, PROOF-03]

# Dependency graph
requires:
  - phase: 23-certify-gate-row-close-proof-03
    provides: the hardened select/direct-url evidence, the two immutable full-matrix records and the re-certification format
provides:
  - the run-2 lateral-convergence diagnosis (0.55 m, projected span 0.8705)
  - the pure bridgeRouteAimFraction helper wired into the route-phase bridge target
  - the fourth fix cycle's outcome (no record) and the accepted-flake certification of gate-after-fix.json
affects: [23-certify-gate-row-close-proof-03, v2.2 milestone audit, PROOF-03]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Aim tightens only while wide: a pure function of (t, lateral), never span/speed/state"
    - "18 s-capped dwell projection + feasible-start sweep over the REAL entry rule"
    - "Append-only certification bound to the bound record sha256 and the prior file state"

key-files:
  created:
    - .planning/phases/23-certify-gate-row-close-proof-03/23-06-DIAGNOSIS.md
  modified:
    - tools/replay-bridge-approach.js
    - toolkit/lib/drive-route.js
    - toolkit/lib/verify.js
    - tools/check-drive-route.js
    - .planning/phases/23-certify-gate-row-close-proof-03/23-CERTIFICATION.md
    - .planning/phases/22-e2e-proof-gate-integration/22-GATE-EVIDENCE.md
    - .planning/REQUIREMENTS.md

key-decisions:
  - "Accept the bridge-drive flake in writing (certify): gate-after-fix.json (BCED4C18...0B5F) is the bound record; PROOF-03 closed"
  - "The fourth fix cycle stopped at standalone run 1 FAIL - no retry, no matrix run (retry-until-green is forbidden)"

patterns-established:
  - "bridgeRouteAimFraction: 0.08 lead while more than half the 8 m band off axis, else the 0.2 pursuit, clamped"

requirements-completed: [PROOF-03]

# Metrics
duration: 1h 39m
completed: 2026-12-13
---

# Phase 23 Plan 06: Fourth Bridge Fix Cycle & Re-certification Summary

**Wide-aim entry helper shipped and proven by mutants, but the fourth standalone proof failed, so the developer accepted the recorded bridge-drive flake in writing and PROOF-03 closed over `gate-after-fix.json`**

## Performance

- **Duration:** 1 h 39 min
- **Started:** 2026-12-13T19:26:50+08:00 (first commit of this plan)
- **Completed:** 2026-12-13T21:06:05+08:00
- **Tasks:** 6 (Tasks 3 and 5 were blocking checkpoints answered by the developer)
- **Files modified:** 8 tracked (4 source, 4 docs) + generated artifacts under the gitignored `builds/`

## Accomplishments

- **The run-2 failure is diagnosed from the recorded probe** (`23-06-DIAGNOSIS.md`): the car enters wide (8.90 m swing-out) and the 0.2 lookahead stays almost axis-parallel (only -26.2 deg commanded), so the band - not the heading - is binding; the entry rule is unchanged.
- **The replay is now a measurement tool:** one 18 s-capped projection helper (the real `dwellSpan`, `DWELL_WINDOW_MS` mirroring `DRIVE_ROUTE_DWELL_MS`), a feasible-start sweep over the REAL `dwellEntryHold`, and the wide-aim comparison. Pinned: 0.55 m of earlier convergence at 40905 (t 0.1295) → projected span 0.8705 (increasing, 29 samples); wide-aim mean 39.42 vs recorded 20.61; swing-out -45.8/-53.0 vs -26.2/-27.8.
- **`bridgeRouteAimFraction({ t, lateralM })`** is exported from `drive-route.js` and wired exactly once into the route-phase bridge target after the transition end marker - a pure function of (t, lateral), never span, speed or state.
- **Mutants prove the aim's contract:** pinned outputs, the grid invariant `aim >= t && aim <= min(1, t + 0.2)`, span-invariance, plus the unchanged whole-file no-restart proof (exactly one `bridgePhase` route assignment and one `dwellStartedAt` null - the inits).
- **The fourth standalone proof failed and the cycle stopped:** `bridge-fix4-run1` FAIL [`bridgeCrossed`] 205718 ms (span 0, windowSamples 0, closeFastSamples 111, align 7/12, last t 0.04 lateral 8.64 heading 29.49, along 60.19 m). No run 2, no run 3, no full-matrix run, no `gate-fourth-fix.json`.
- **The developer certified the accepted flake:** `23-CERTIFICATION.md` gained an append-only section bound to `gate-after-fix.json` (`bced4c18...0b5f`) and the prior file state (`5200cf7b...8361`); `22-GATE-EVIDENCE.md` gained the Phase 23 addendum; `REQUIREMENTS.md` marks PROOF-03 complete.

## Task Commits

Each task was committed atomically:

1. **task 1: Extend the offline replay and write the run-1-vs-run-2 diagnosis** - `ef33e5c` (docs)
2. **task 2: Add the pure wide-aim helper, wire it, extend the self-check** - `1739c95` (fix) - TDD: RED observed (`bridgeRouteAimFraction is not a function`), then GREEN
3. **task 3: Confirm the machine is idle** - checkpoint, no commit (developer answered "idle")
4. **task 4: Three standalone proofs, then ONE full-matrix run** - stopped at standalone run 1 FAIL; its artifact `builds/verify-artifacts/phase23/bridge-fix4-run1.json/.log` is gitignored; no commit
5. **task 5: Re-certification decision (fallback case B)** - checkpoint, no commit (developer answered "certify - Accept the flake")
6. **task 6: Record the decision, close PROOF-03, final integrity re-check** - `6ab5373` (docs)

**Plan metadata:** this SUMMARY commit (docs: complete plan)

## Files Created/Modified

- `tools/replay-bridge-approach.js` - capped projection helper, feasible-start sweep, wide-aim comparison; imports the shipped helper (no local copy)
- `.planning/phases/23-certify-gate-row-close-proof-03/23-06-DIAGNOSIS.md` - run 1 vs run 2, the run-2 probe, the timeline, the cause chain, the 0.55 m requirement, the aim comparison, the honest limits
- `toolkit/lib/drive-route.js` - `bridgeRouteAimFraction` (exported) below `BRIDGE_NEAR_GOVERNOR`; no constant changed
- `toolkit/lib/verify.js` - the route-phase target uses `bridgeRouteAimFraction({ t, lateralM })` after `// bridge-dwell-transition:end`; the adjacent comment cites the run-2 numbers
- `tools/check-drive-route.js` - `bridgeRouteAimTightensWhenWide` (control), `bridgeRouteAimNeverFurtherThanPursuit` and `bridgeRouteAimIgnoresSpan` (mutants); every existing case byte-identical
- `.planning/phases/23-certify-gate-row-close-proof-03/23-CERTIFICATION.md` - append-only Re-certification section (certify)
- `.planning/phases/22-e2e-proof-gate-integration/22-GATE-EVIDENCE.md` - append-only Phase 23 certification addendum
- `.planning/REQUIREMENTS.md` - PROOF-03 checkbox `[x]` + traceability row `Complete (re-certified: see 23-CERTIFICATION.md)`

## Decisions Made

- **Certify, not fix again:** the fourth standalone proof failed the same marker as the record; the developer accepted the flake in writing (ROADMAP Phase 23 SC1), binding `gate-after-fix.json` - the record is never re-run until green.
- **Stop at one failed standalone run:** the plan's no-retry rule was followed exactly; the failure is data, not a reason to run again.
- **Nothing weakened:** `BRIDGE_MIN_SPAN` 0.8, the 8 m dwell band, `DWELL_ALIGN`, `DWELL_ENTRY`, the marker expression, the proof moment and the perf ceiling are as recorded.

## Deviations from Plan

None - the plan executed through its own fallback branches exactly as written: Task 4 stopped at standalone run 1 FAIL, Task 5 ran as case B, and Task 6 ran the certify branch bound to the second record.

## Issues Encountered

- `bridge-fix4-run1` FAILED (`bridgeCrossed`): the car was still 8.64 m lateral at t 0.04 with 7/12 alignment rejections; the dwell never started (`span 0`, `windowSamples 0`). This is the fourth consecutive record/standalone bridge miss and the basis of the accepted-flake decision.
- The installed `gsd-sdk` state handlers target a different STATE.md layout (named args and table fields this project does not use) - `state.add-decision` returned `summary required`, so STATE.md and ROADMAP.md were updated manually in their established style.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- PROOF-03 is closed; the v2.2 milestone audit's only gap is resolved.
- The Intel-Gen9 perf leg stays carried as BLOCKED-ENV with its exact command (never re-baselined).
- The bridge-drive flake remains red in the certified record - accepted in writing, not green.

---
*Phase: 23-certify-gate-row-close-proof-03*
*Completed: 2026-12-13*
