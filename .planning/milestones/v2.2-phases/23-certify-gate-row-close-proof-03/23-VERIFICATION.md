---
phase: 23-certify-gate-row-close-proof-03
verified: 2026-12-13T13:17:55Z
status: passed
score: 14/14 must-haves verified
overrides_applied: 0
re_verification:
  previous_status: gaps_found
  previous_score: 9/11
  gaps_closed:
    - "SC1: the record taken on an idle machine is now re-certified with the bridge-drive flake accepted in writing with the developer's sign-off (ROADMAP SC1's second clause), never re-run until green"
    - "SC4: the PROOF-03 evidence trail now reflects the accepted-flake decision - 22-GATE-EVIDENCE.md carries the Phase 23 addendum, 23-CERTIFICATION.md binds gate-after-fix.json (BCED4C18…0B5F), REQUIREMENTS.md reads [x]/Complete"
  gaps_remaining: []
  regressions: []
---

# Phase 23: Certify Gate Row & Close PROOF-03 Verification Report

**Phase Goal:** The full gate matrix is certified green (or the recorded bridge-drive flake is explicitly accepted with developer sign-off), so PROOF-03's "existing rows stay green" clause is closed and the v2.2 milestone audit's only gap is resolved.
**Verified:** 2026-12-13T13:17:55Z
**Status:** passed
**Re-verification:** Yes - after the accepted-flake certification (previous report: gaps_found 9/11, taken when the decision was still "fix")

## Goal Achievement

**Headline:** The phase goal is achieved through ROADMAP Phase 23 SC1's second clause: `builds/verify-artifacts/phase23/gate-after-fix.json` (sha256 `BCED4C18…0B5F`, recomputed locally: match) is verdict FAIL whose **only red gating row is `putrajaya_test/bridge-drive` [`bridgeCrossed`]**, and the developer accepted that flake in writing in `23-CERTIFICATION.md` (Decision **certify**, verbatim "certify - \"Accept the flake\"", 2026-12-13). The row is accepted, **not green**: the matrix was never re-run until green. PROOF-03 is checked/traceable in REQUIREMENTS.md and the evidence trail is updated.

### Observable Truths

Roadmap success criteria are verified in addition to the PLAN frontmatter must-haves; the roadmap SCs always apply.

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | SC1: full-matrix record on an idle machine AND (all gating rows green OR the bridge-drive flake accepted in writing with sign-off and the record re-certified, never re-run until green) | ✓ VERIFIED | Second clause: `23-CERTIFICATION.md` §"Re-certification (2026-12-13)" Decision **certify**, signed by the developer, bound to `gate-after-fix.json` sha256 `BCED4C18…0B5F` (locally recomputed: `BCED4C18CCCC5590E90D362740DF761447D003F1E1BB8BA4DFC4156C69FD0B5F`). Parsed record: verdict FAIL, 43 rows, only red gating row `putrajaya_test/bridge-drive[bridgeCrossed]`; `ampang/perf` BLOCKED-ENV; `metro/perf-control` control FAIL. `gate-after-fix.log` contains exactly 1 matrix invocation; no `gate-fourth-fix.json` exists (no re-run to green) |
| 2 | SC2: no threshold, dwell band, marker or perf ceiling weakened (`BRIDGE_MIN_SPAN` 0.8, 8 m band, ceiling untouched since Phase 13) | ✓ VERIFIED | Live `toolkit/lib/drive-route.js`: `BRIDGE_MIN_SPAN = 0.8` (L516), `dwellSpan(..., nearM = 8)` with the 8 m band at 2 call sites in `verify.js` (L2287, L2384), `DWELL_ALIGN {maxT 0.15, maxLateralM 8, maxHeadingDeg 40, maxAttempts 12}` (L537), `DWELL_ENTRY {minInBandStreak 3, maxLateralTrendPerM 0.35}` (L557). `git diff b32af5c..HEAD` on the proof files shows additions only for the predicate region - no removal/change of `BRIDGE_MIN_SPAN` or `dwellCrossed`; `bridgeCrossed` still is `dwellCrossed(bridgeSpanClose, closeFastSamples)` (one contiguous monotone in-band dwell run, entry→exit, ≥ 4 in-band samples, ≥ 2 close-fast samples). Perf ceiling sha256 `2ffa7553…9468A`; last commit `c40afac` |
| 3 | SC3: Putrajaya pin pointer and capture unchanged; Intel-Gen9 perf leg recorded BLOCKED-ENV with exact command (never re-baselined) | ✓ VERIFIED | Pointer `mods/putrajaya_test/extract/active.json` sha256 `F7E1CF74…ABE301` = baseline; `node tools/check-capture.js --json` → `{"ok":true,"verdict":"PASS","checked":333,"matched":333}`; `ampang/perf` BLOCKED-ENV [`frameP95WithinCeiling`] in both records with the exact carried command in `23-GATE-EVIDENCE(-AFTER-FIX).md` §5 and `ROADMAP.md` L118: `node toolkit/index.js verify builds/putrajaya_test --scenario perf --map-name putrajaya_test --ceiling assets-src/perf/perf-ceiling.json` |
| 4 | SC4: PROOF-03 evidence trail reflects the certified record or the accepted-flake decision | ✓ VERIFIED | `22-GATE-EVIDENCE.md` §"Phase 23 certification addendum (2026-12-13, accepted flake)" (L163-171) points at `23-CERTIFICATION.md` and the bound record; `REQUIREMENTS.md` L45 `- [x] **PROOF-03**` and L98 `| PROOF-03 | Phase 23 | Complete (re-certified: see 23-CERTIFICATION.md) |` |
| 5 | 23-01: official gate document exists at `builds/verify-artifacts/phase23/gate.json`, produced by exactly ONE run | ✓ VERIFIED | Exists (11,954 B), sha256 still `3C6B514E…7669` (byte-unchanged across every later cycle); log has exactly 1 `run-verify-gate.js --out` invocation and no `--only` diagnostics |
| 6 | 23-01: row table in 23-GATE-EVIDENCE.md matches the gate document row-for-row | ✓ VERIFIED | Programmatic comparison of the ROWTABLE block against `gate.json`: 42/42 rows identical (id, verdict, duration, markers) |
| 7 | 23-01: protected baselines recorded BEFORE the run and unchanged after | ✓ VERIFIED | `23-BASELINE.json` `recordedAt` 2026-12-13T03:48:39Z precedes the run (03:50Z). Re-checked now: pointer, ceiling hash, ceiling commit `c40afac`, capture 333/333, span 0.8, 8 m band at 2 call sites, DWELL_ALIGN all equal the live tree |
| 8 | 23-02: developer certification decision recorded in writing with date, verbatim answer and sign-off - never defaulted | ✓ VERIFIED | `23-CERTIFICATION.md` has three append-only decisions (fix → fix → **certify**), each with date 2026-12-13, decider, verbatim quote and bound record hash; the final one is the qualifying decision |
| 9 | 23-02 certify branch: PROOF-03 checked and traceable, and the evidence trail reflects the decision (accepted flake spelled out when bridge-drive is red) | ✓ VERIFIED | The certify branch was executed by 23-06: REQUIREMENTS.md `[x]` + Complete; `22-GATE-EVIDENCE.md` addendum spells out the accepted flake; certification states "accepted, not green" |
| 10 | 23-03: every marker keeps its exact meaning; an always-blank frame / never-created audio still FAILs (retry can never force a pass) | ✓ VERIFIED | `toolkit/lib/evidence-policy.js` + `tools/check-verify-hardening.js --self-check`: 11/11 cases pass, including `retry-always-blank-exhausts` (final frame still rejected by the 5000-byte PNG predicate), `audio-node-never-created`, `audio-suspended-rejected`, `audio-running-never-seen-rejected`, `exhaustion-reason-records-deadline`. Marker keys unchanged; `check/verify-hardening` PASS in the record |
| 11 | 23-03: the two affected rows PASS standalone; ONE new record; `gate.json` byte-unchanged | ✓ VERIFIED | `select-after-fix.json` → `putrajaya_test/select` PASS; `direct-url-after-fix.json` → `putrajaya_test/direct-url` PASS; both PASS in `gate-after-fix.json` too. `gate.json` sha256 unchanged `3C6B514E…7669` |
| 12 | 23-03: PROOF-03 closed only after a NEW explicit decision on the new record, and only when no red gating row other than an accepted bridge-drive flake | ✓ VERIFIED | The certify decision names `gate-after-fix.json` and the row `putrajaya_test/bridge-drive [bridgeCrossed]` as "the only red gating row" - parsed record confirms exactly that. No other gating row is red |
| 13 | 23-06: bridge proof predicate unchanged; DWELL_ALIGN/DWELL_ENTRY exact values; no span-keyed restart (structural proof) | ✓ VERIFIED | Predicate/const evidence in truth 2; `tools/check-drive-route.js` PASS including `noSpanKeyedRestartInSource` (`routeAssigns:1, nullResets:1, blockFound:true, spanInBlock:false, routeInBlock:false`), `bridgeRouteAimIgnoresSpan` and `dwellReversedDirectionRejected` |
| 14 | 23-06 fallback: fourth cycle stops at standalone run 1 FAIL with no retry and no matrix run; the fallback decision is presented to the developer | ✓ VERIFIED | `bridge-fix4-run1.json` → `putrajaya_test/bridge-drive` FAIL [`bridgeCrossed`]; no run 2/3, no `gate-fourth-fix.json`; the checkpoint answer "certify - Accept the flake" is recorded in `23-CERTIFICATION.md` and `23-06-SUMMARY.md` |

**Score:** 14/14 truths verified

### Superseded / bypassed normal-path truths (not counted)

These truths came from 23-04/23-05/23-06's *normal* path. They were **not** achieved, and that is recorded honestly: 23-04 and 23-05 are reconciled as halted/superseded SUMMARYs (ROADMAP L100-101 marks them superseded inputs; commit `c18f64a`), and 23-06 executed its own fallback case B (certify). They are not phase must-haves under SC1's accepted-flake clause, but they are listed so nothing looks greener than it is.

| # | Item | Outcome |
|---|------|---------|
| S1 | 23-04: three standalone bridge proofs PASS, then ONE matrix record `gate-second-fix.json` | NOT ACHIEVED - halted at standalone run 1 FAIL (dwell never started); no record; superseded by 23-06 |
| S2 | 23-05: three standalone bridge proofs PASS, then ONE matrix record `gate-third-fix.json` | NOT ACHIEVED - halted at standalone run 2 FAIL (run 1 PASS); no record; superseded by 23-06 |
| S3 | 23-06: three standalone bridge proofs PASS, then ONE matrix record `gate-fourth-fix.json` | NOT ACHIEVED - stopped at standalone run 1 FAIL; fallback case B (certify the flake) executed instead |

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `.planning/phases/23-certify-gate-row-close-proof-03/23-BASELINE.json` | Pre-run hashes and proof constants | ✓ VERIFIED | All fields present; values match the live tree |
| `builds/verify-artifacts/phase23/gate.json` | First official full-matrix record (one run) | ✓ VERIFIED | Exists; sha256 `3C6B514E…7669` unchanged; verdict FAIL (2 putrajaya rows red then, bridge-drive PASS) |
| `.planning/phases/23-certify-gate-row-close-proof-03/23-GATE-EVIDENCE.md` | Row table, classification, machine state, artifact hash | ✓ VERIFIED | 9 sections; ROWTABLE = 42/42 artifact rows |
| `builds/verify-artifacts/phase23/gate-after-fix.json` | Second official record - the one certified | ✓ VERIFIED | Exists; sha256 `BCED4C18…0B5F`; verdict FAIL; 43 rows; only red gating row bridge-drive[bridgeCrossed]; `check/verify-hardening` PASS |
| `.planning/phases/23-certify-gate-row-close-proof-03/23-GATE-EVIDENCE-AFTER-FIX.md` | Row table, deltas, hardening evidence | ✓ VERIFIED | 9 sections; ROWTABLE = 43/43 artifact rows |
| `.planning/phases/23-certify-gate-row-close-proof-03/23-CERTIFICATION.md` | Signed decision(s) bound to a record hash | ✓ VERIFIED | Three append-only sections; final Decision **certify**, bound to `BCED4C18…0B5F`; prior-section hashes match the committed prior file content (trailing-newline canonicalization, see anti-patterns) |
| `.planning/REQUIREMENTS.md` | PROOF-03 checkbox and traceability status | ✓ VERIFIED | `[x]` (L45); traceability `Complete (re-certified: see 23-CERTIFICATION.md)` (L98) |
| `.planning/phases/22-e2e-proof-gate-integration/22-GATE-EVIDENCE.md` | Append-only addendum pointing at the Phase 23 certification | ✓ VERIFIED | L163-171: accepted-flake addendum naming the record sha256 |
| `toolkit/lib/evidence-policy.js` | Pure evidence-retry policy | ✓ VERIFIED | Exists; required by `verify.js` and the hardening fixture; semantics proven by 11 negative cases |
| `tools/check-verify-hardening.js` | Negative fixtures for the retry policy | ✓ VERIFIED | `--self-check` PASS 11/11; `check/verify-hardening` PASS in the record |
| `builds/verify-artifacts/phase23/gate-second-fix.json`, `gate-third-fix.json`, `gate-fourth-fix.json` | Records planned by 23-04 / 23-05 / 23-06 normal paths | ✗ ABSENT | Never produced: the cycles halted or took the fallback. Not required under the certified accepted-flake path - the record that closes PROOF-03 is `gate-after-fix.json` |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `gate.json` | `23-GATE-EVIDENCE.md` | programmatic row table between ROWTABLE markers | ✓ WIRED | 42/42 rows match |
| `gate-after-fix.json` | `23-GATE-EVIDENCE-AFTER-FIX.md` | programmatic row table between ROWTABLE markers | ✓ WIRED | 43/43 rows match |
| `23-CERTIFICATION.md` | `gate-after-fix.json` | sha256 of the record quoted in the certify section | ✓ WIRED | Quoted `BCED4C18…0B5F` = locally recomputed hash |
| `.planning/REQUIREMENTS.md` | `23-CERTIFICATION.md` | PROOF-03 checkbox + traceability status | ✓ WIRED | `[x]` + `Complete (re-certified: see 23-CERTIFICATION.md)` |
| `22-GATE-EVIDENCE.md` | `23-CERTIFICATION.md` | Phase 23 addendum | ✓ WIRED | Addendum names the decision record and the bound sha256 |
| `23-BASELINE.json` | live tree | pointer/capture/ceiling/constants re-check | ✓ WIRED | All values match (truth 3/7) |

### Data-Flow Trace (Level 4)

Not applicable in the dynamic-data sense (documentation/certification phase). The equivalent trace was performed: record → evidence row table (matches for both records), certification → record sha256 (matches), baseline → live tree (matches), requirements → certification (points at it).

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Gating rule unchanged / self-check | `node tools/run-verify-gate.js --self-check` | `ok:true`; all classify/rowNegatives/registry cases pass | ✓ PASS |
| Drive-route proof + mutants | `node tools/check-drive-route.js` | `ok:true, verdict:PASS` (61 cases incl. `noSpanKeyedRestartInSource`, `bridgeRouteAimIgnoresSpan`) | ✓ PASS |
| Hardening fixture | `node tools/check-verify-hardening.js --self-check` | `ok:true, verdict:PASS`, 11/11 | ✓ PASS |
| Capture unmutated | `node tools/check-capture.js --json` | `{"ok":true,"verdict":"PASS","checked":333,"matched":333}` | ✓ PASS |
| Record sha256 binding | `Get-FileHash gate-after-fix.json` | `BCED4C18…0B5F` = certified | ✓ PASS |
| Evidence table derivation | Node row-for-row comparison | 42/42 and 43/43 rows identical | ✓ PASS |
| Protected constants intact | live reads + `git diff b32af5c..HEAD` | span 0.8, 8 m band ×2, DWELL_ALIGN/DWELL_ENTRY exact, no predicate weakening | ✓ PASS |
| Protected sources clean | `git status --porcelain` on verify.js/drive-route.js/ceiling/pointer | empty | ✓ PASS |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|-------------|--------|----------|
| PROOF-03 | 23-01 … 23-06 (every plan declares `requirements: [PROOF-03]`) | One fresh-location E2E proof in-phase; Putrajaya pointer and gate hashes unchanged and existing rows stay green | ✓ SATISFIED (certified accepted flake) | The E2E/pointer/deploy parts were proven in Phase 22 per the audit. The "existing rows stay green" clause is closed per ROADMAP SC1's second clause: the one non-green gating row (`bridge-drive[bridgeCrossed]`) is accepted in writing by the developer and the record is re-certified. `REQUIREMENTS.md` marks it Complete. No orphaned requirement: PROOF-03 is the only ID mapped to Phase 23 (L98) and every plan claims it |

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| `.planning/v2.2-MILESTONE-AUDIT.md` | frontmatter | Still `status: gaps_found` and lists PROOF-03 as unsatisfied - a dated snapshot (2026-12-13T11:00+08:00), never regenerated after the certification | ⚠️ Warning | Bookkeeping only: REQUIREMENTS.md (`Complete`), ROADMAP.md ("PROOF-03 closed") and the certification supersede it; no plan required updating the audit and milestone completion re-audits. The phase goal's "audit's only gap is resolved" holds in substance, not in that file |
| `23-CERTIFICATION.md` | 21, 40 | "Prior certification sha256" values match the committed prior file content only when the trailing newline is excluded | ℹ️ Info | Hash-chain canonicalization quirk, not a mismatch: both quoted priors reproduce exactly from the `e06fb57`/`985b91d` blobs minus the final newline. The record-binding hash (the load-bearing one) matches exactly |
| `23-CERTIFICATION.md`, `gate-after-fix.json` | - | `putrajaya_test/bridge-drive` stays red in the certified record | ℹ️ Info | Accepted in writing - accepted, not green; the matrix was never re-run until green (as SC1 forbids) |
| `ROADMAP.md` | 100-101 | Says 23-04/23-05 are "halted without a summary" while reconciled SUMMARYs now exist (`c18f64a`) | ℹ️ Info | Wording staleness; both plans remain marked superseded inputs and are not counted complete (Progress 4/6) |

### Human Verification Required

None outstanding. The only human decision this phase needed - accept the flake or keep fixing - was taken by the developer on 2026-12-13 and is recorded verbatim in `23-CERTIFICATION.md`. Everything else is machine-verifiable and was verified.

### Gaps Summary

No gaps remain. The phase goal is achieved via the roadmap's own accepted-flake clause, not via a green matrix: `gate-after-fix.json` (`BCED4C18…0B5F`) is FAIL with `putrajaya_test/bridge-drive` [`bridgeCrossed`] as its only red gating row, `ampang/perf` BLOCKED-ENV (machine state; pristine control row failed its own ceiling in the same session), and the developer accepted that flake in writing. PROOF-03 is `[x]`/Complete, the Phase 22 evidence addendum exists, and nothing was weakened: pointer `f7e1cf74…abe301`, capture 333/333, ceiling `2ffa7553…468a` untouched since `c40afac`, `BRIDGE_MIN_SPAN` 0.8, 8 m dwell band at 2 call sites, `DWELL_ALIGN`/`DWELL_ENTRY` exact, and the proof predicate was only added to (never loosened) across the fix cycles.

The honest caveat: the certified record's bridge-drive row is red and accepted, not green; the v2.2 audit file itself has not been regenerated to reflect the closure.

---

_Verified: 2026-12-13T13:17:55Z_
_Verifier: OpenCode (gsd-verifier)_
