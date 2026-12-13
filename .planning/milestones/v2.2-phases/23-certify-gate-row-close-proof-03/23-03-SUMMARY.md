---
phase: 23-certify-gate-row-close-proof-03
plan: 03
subsystem: testing
tags: [gate, verify, evidence-retry, negative-fixtures, certification, bridge-drive, proof]

# Dependency graph
requires:
  - phase: 23-certify-gate-row-close-proof-03
    provides: the first official record (gate.json, 3C6B514E…7669) and the developer's option-b harness-fix decision (23-CERTIFICATION.md)
provides:
  - toolkit/lib/evidence-policy.js — pure retry policy over the gate's own frame predicate and the exact audio marker conjunction
  - hardened toolkit/lib/verify.js captures (captureEvidenceFrame / pollAudioEvidence with recorded bounds and exhaustion reasons)
  - tools/check-verify-hardening.js — 11-case negative fixture proving a retry cannot force a pass
  - the check/verify-hardening gate row
  - the second full-matrix record builds/verify-artifacts/phase23/gate-after-fix.json (BCED4C18…0B5F) + 23-GATE-EVIDENCE-AFTER-FIX.md
  - the developer's second decision (fix) recorded in 23-CERTIFICATION.md
affects: [PROOF-03, v2.2 milestone audit, bridge-drive harness work]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Bounded retries evaluate the SAME gate predicate and record exhaustion: a retry can never manufacture a pass"
    - "Standalone --only diagnostics are non-superseding; the official record is taken exactly once per decision cycle"
    - "A re-certification section is append-only and binds the prior section by sha256"

key-files:
  created:
    - toolkit/lib/evidence-policy.js
    - tools/check-verify-hardening.js
    - .planning/phases/23-certify-gate-row-close-proof-03/23-03-DIAGNOSIS.md
    - .planning/phases/23-certify-gate-row-close-proof-03/23-GATE-EVIDENCE-AFTER-FIX.md
  modified:
    - toolkit/lib/verify.js
    - tools/run-verify-gate.js
    - .planning/phases/23-certify-gate-row-close-proof-03/23-CERTIFICATION.md

key-decisions:
  - "The retry policy is the gate's own predicate (PNG magic + 5000 bytes) and the exact audioRunning conjunction, with negative fixtures proving always-blank and never-created audio still FAIL"
  - "The select/direct-url fix was proven under full-matrix load (both PASS in the new record) and the bridge-drive row went red instead; the developer chose fix again rather than certify or stop"
  - "PROOF-03 is NOT completed: the new record is FAIL and the developer authorized another harness fix; the record is never re-run until green"

patterns-established:
  - "Evidence hardening without weakening: same predicate, bounded attempts, recorded reason, exhaustion never sets a marker"

requirements-completed: []  # PROOF-03 is addressed but NOT completed: the developer chose fix on the new record (bridge-drive red); see 23-CERTIFICATION.md

# Metrics
duration: ~1h 29min
completed: 2026-12-13
---

# Phase 23 Plan 03: Harness Hardening & Second Record Summary

**Bounded evidence retries for the two load-sensitive gate rows (proven unable to force a pass), one new full-matrix record where select/direct-url are green and bridge-drive is red, and the developer's second fix decision keeping PROOF-03 open**

## Performance

- **Duration:** ~1 h 29 min (from the 23-03 plan dispatch at 12:59+08:00 to the decision commit at 14:28+08:00)
- **Started:** 2026-12-13T04:59Z
- **Completed:** 2026-12-13T06:28Z (last task commit `985b91d`; SUMMARY/state commit follows)
- **Tasks:** 5 (Task 2 and Task 4 were checkpoints answered by the developer: "idle", then "fix")
- **Files:** 4 code files (2 created, 2 modified) + 3 committed docs (+6 gitignored run artifacts)

## Accomplishments

- Diagnosed both red rows from the recorded artifacts (`23-03-DIAGNOSIS.md`): the failing frames are valid 764×485 PNGs with only 134/95 distinct inflated byte values (title: 256), and the ampang/select frame is equally blank but not gated; the audio context was running with zero engine nodes at a single fixed-instant read.
- Added `toolkit/lib/evidence-policy.js` (EVIDENCE_MIN_BYTES 5000, isPng, isEvidenceFrame, retryEvidence, audioEvidenceOk) and wired `captureEvidenceFrame` / `pollAudioEvidence` into `toolkit/lib/verify.js` with recorded bounds (frame 20 s/20 attempts/1 s; audio 30 s/60 attempts/0.5 s), metrics in the probe, and unchanged marker keys.
- `tools/check-verify-hardening.js --self-check`: 11 cases all pass, including `retry-always-blank-exhausts` (final frame still rejected by the gate predicate), `audio-node-never-created`, `audio-suspended-rejected`, `audio-running-never-seen-rejected` and `exhaustion-reason-records-deadline`; registered as the additive `check/verify-hardening` gate row (PASS in the new record).
- Both affected rows PASS standalone into new artifacts: select 22,570 ms / 293,209 B; direct-url 16,671 ms / 293,578 B.
- Took ONE full-matrix record into `gate-after-fix.json` (sha256 `BCED4C18CCCC5590E90D362740DF761447D003F1E1BB8BA4DFC4156C69FD0B5F`, 43 rows, 895,472 ms, exit 1): `putrajaya_test/select` and `direct-url` PASS, `putrajaya_test/bridge-drive` FAIL [`bridgeCrossed`], `ampang/perf` BLOCKED-ENV, control row failed its own ceiling. `gate.json` remains byte-unchanged (`3C6B514E…7669`).
- Generated `23-GATE-EVIDENCE-AFTER-FIX.md` (9 sections, ROWTABLE between markers, new sha256, deltas) and recorded the developer's re-certification decision (**fix**) in an append-only section of `23-CERTIFICATION.md`, bound to the prior section by sha256 `619715da…8476`.

## Task Commits

1. **Task 1: Diagnose and harden the evidence captures with negative fixtures** - `e797548` (fix)
2. **Task 2: Confirm the machine is idle** - checkpoint, no commit (developer answered "idle")
3. **Task 3: Standalone proofs + ONE full-matrix run + generated evidence** - `d13ac29` (docs)
4. **Task 4: Re-certification decision** - checkpoint, no commit (developer answered "fix")
5. **Task 5: Record the decision, final integrity re-check** - `985b91d` (docs)

**Plan metadata:** (this SUMMARY + STATE.md + ROADMAP.md commit)

## Files Created/Modified

- `toolkit/lib/evidence-policy.js` (new) - pure retry policy over the gate's frame predicate and the exact audio conjunction.
- `toolkit/lib/verify.js` (modified) - `captureEvidenceFrame`, `readAudioEvidence`, `pollAudioEvidence`; select/direct-world captures use them; marker keys unchanged.
- `tools/check-verify-hardening.js` (new) - 11-case negative fixture (`--self-check` prints one JSON line).
- `tools/run-verify-gate.js` (modified) - additive `check/verify-hardening` row; `assertRowScreenshots` untouched.
- `23-03-DIAGNOSIS.md`, `23-GATE-EVIDENCE-AFTER-FIX.md`, `23-CERTIFICATION.md` - the evidence trail.
- Gitignored: `select-after-fix.{json,log}`, `direct-url-after-fix.{json,log}`, `gate-after-fix.{json,log}`.

## Decisions Made

- TDD was done as RED→GREEN locally (the fixture was written first and observed failing before the policy module existed), but committed as the plan's single mandated commit (`e797548`) with its exact message rather than split test/feat commits.
- No extra browser runs were made to recover probe counters: the gate row document does not serialize `audioPoll`/`evidenceFrame`, so section 7 of the evidence quotes what the artifacts carry and states the non-exhaustion implication instead of fabricating numbers.
- Did not mark PROOF-03 complete: the developer's explicit answer on the new record was fix.

## Deviations from Plan

None in code or thresholds. One evidence-format gap: the plan's §7 asked to quote `audioPoll`/`evidenceFrame` metrics from the standalone JSONs, but those probe counters are runtime data not serialized into the gate document; the evidence records that limit honestly (verdict, duration, screenshot bytes, bounds constants, and why PASS implies satisfied-not-exhausted).

## Issues Encountered

- The new record is FAIL: bridge-drive red (`bridgeCrossed`) after select/direct-url were fixed. Recorded as data; no re-run.
- `ampang/perf` BLOCKED-ENV again (control row also over ceiling); the Intel-Gen9 command stays carried.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- PROOF-03 stays OPEN. Next action (written in `23-CERTIFICATION.md`): another harness fix for `putrajaya_test/bridge-drive` [`bridgeCrossed`], starting from `23-GATE-EVIDENCE-AFTER-FIX.md` §7 + `22-04B-NOTE.md` + `22-GATE-EVIDENCE.md` §10.
- The protected baselines are unchanged (pointer `f7e1cf74…abe301`, capture 333/333, ceiling `2ffa7553…468a` at `c40afac`, `BRIDGE_MIN_SPAN` 0.8, 8 m dwell band).

---
*Phase: 23-certify-gate-row-close-proof-03*
*Completed: 2026-12-13*

## Self-Check: PASSED
