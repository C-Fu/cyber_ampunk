---
phase: 23-certify-gate-row-close-proof-03
plan: 04
subsystem: testing
tags: [halted, bridge-drive, gap-closure, superseded]
status: halted
superseded_by: 23-06
requirements-completed: []

# Dependency graph
requires:
  - phase: 23-certify-gate-row-close-proof-03
    provides: the two immutable gate records and the signed decision to fix the bridge-drive harness
provides: []
affects: [23-05, 23-06, PROOF-03]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "A halted plan is recorded honestly (no record, no decision checkpoint) and superseded - never counted complete"
    - "Entry hardening without an offline feasibility check can make the proof stricter than the approach can satisfy"

key-files:
  created:
    - .planning/phases/23-certify-gate-row-close-proof-03/23-04-DIAGNOSIS.md
  modified:
    - toolkit/lib/drive-route.js
    - toolkit/lib/verify.js
    - tools/check-drive-route.js

key-decisions:
  - "HALTED at Task 4: the first standalone bridge-drive proof FAILed [bridgeCrossed] (dwell never started; 8.2-9.0 m lateral in the deck-start window), so no full-matrix record was produced and the Task 5 decision checkpoint could not bind a new record"
  - "The entry-hold commits (abe4c9f, 406b095) and the Rule-1 wiring fix (6f79943) remain in the tree as inputs for later cycles; the developer authorized the next fix cycle (23-05)"

# Metrics
duration: ~1h
completed: 2026-12-13
---

# Phase 23 Plan 04: HALTED - bridge-drive entry hardening (not completed)

**The dwell entry was hardened (entry-hold streak + non-diverging trend + approach governor) with mutants and a whole-region no-restart proof, but the first standalone proof failed because no honest entry was possible inside the deck-start window - so no record was taken and the plan halted.**

## Outcome

- Tasks 1-2 completed and committed; Task 3 (idle checkpoint) confirmed by the developer; Task 4 stopped at standalone run 1.
- Fail details: `bridge-fix2-run1.json` - `bridgeCrossed`, 194,577 ms; align 5/12, last t 0.13 lateral 8.6 heading 31.48; first in-window sample was 9.6 m behind the deck start, then 8.2-9.0 m lateral.
- No browser run beyond that one; `gate.json` and `gate-after-fix.json` untouched.
- Follow-up: 23-05 (offline replay, approach hardening), then 23-06 (aim tightening), then the developer's certified accepted-flake decision in 23-CERTIFICATION.md.

## Issues Encountered

- The plan's own strictness exposed that the recorded approach could not settle inside the window; a harness-error run (`approachState is not defined`) was fixed under Rule 1 and kept as a non-evidence artifact.
