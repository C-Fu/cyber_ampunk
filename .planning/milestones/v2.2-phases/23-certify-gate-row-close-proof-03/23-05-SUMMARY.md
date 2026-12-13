---
phase: 23-certify-gate-row-close-proof-03
plan: 05
subsystem: testing
tags: [halted, bridge-drive, gap-closure, superseded]
status: halted
superseded_by: 23-06
requirements-completed: []

# Dependency graph
requires:
  - phase: 23-certify-gate-row-close-proof-03
    provides: the 23-04 failure artifact and the signed authorization for a third fix cycle
provides: []
affects: [23-06, PROOF-03]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Offline replay of the recorded trajectory before spending browser time: a design that cannot enter the window is rejected on paper"
    - "A halted plan is recorded honestly (no record, no decision checkpoint) and superseded - never counted complete"

key-files:
  created:
    - .planning/phases/23-certify-gate-row-close-proof-03/23-05-DIAGNOSIS.md
    - tools/replay-bridge-approach.js
  modified:
    - toolkit/lib/drive-route.js
    - toolkit/lib/verify.js
    - tools/check-drive-route.js

key-decisions:
  - "HALTED at Task 4: standalone run 1 PASSed (62,122 ms) but run 2 FAILed [bridgeCrossed] (195,113 ms; dwell never started; 8.1 m lateral at t 0.09, 7/12 alignment attempts), so run 3 and the full matrix were not started"
  - "The approach hardening (staged governor + deck-axis pursuit) remains in the tree as an input for 23-06; the developer authorized the fourth fix cycle"

# Metrics
duration: ~2h
completed: 2026-12-13
---

# Phase 23 Plan 05: HALTED - approach hardening (not completed)

**The offline replay proved the recorded approach could not pass any honest entry rule, and the approach was hardened (staged governor 15/10 unsettled / 20/10 settled, near-bridge 20/10, deck-axis pursuit) - but a standalone run still failed, so no record was taken and the plan halted.**

## Outcome

- Tasks 1-2 completed and committed; Task 3 confirmed idle; Task 4 stopped at standalone run 2.
- Run 1 PASS 62,122 ms; run 2 FAIL [`bridgeCrossed`] 195,113 ms - align 7/12, last t 0.09 lateral 8.1 heading 16.5; `bridgeSpanCloseAll` span 0.8704 outside any dwell window.
- No matrix run; `gate.json` and `gate-after-fix.json` untouched.
- Follow-up: 23-06 (wide-aim lateral convergence), then the developer's certified accepted-flake decision.

## Issues Encountered

- An accidental `--help` invocation started a no-`--out` matrix run; it was killed during `ampang/perf`, wrote no artifacts and touched no record.
