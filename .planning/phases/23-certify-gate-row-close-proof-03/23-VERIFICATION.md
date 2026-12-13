---
phase: 23-certify-gate-row-close-proof-03
verified: 2026-12-13T04:27:42Z
status: gaps_found
score: 9/11 must-haves verified
overrides_applied: 0
gaps:
  - truth: "A full-matrix gate record is produced on an idle machine and either every gating row is green, or the bridge-drive flake is accepted in writing with the developer's sign-off and the record is re-certified (ROADMAP SC1)"
    status: failed
    reason: "The official record exists and was taken once on an idle machine, but neither closing condition is met: verdict FAIL with gating failures putrajaya_test/select [audioRunning, audioNodesCreated, screenshotsOk] and putrajaya_test/direct-url [screenshotsOk]. The bridge-drive flake was NOT accepted (bridge-drive PASSed this run) - the developer chose option-b 'Authorize a harness fix' on 2026-12-13, so no re-certification exists."
    artifacts:
      - path: "builds/verify-artifacts/phase23/gate.json"
        issue: "verdict FAIL (2 gating rows red; ampang/perf BLOCKED-ENV; bridge-drive PASS)"
    missing:
      - "The harness fix for putrajaya_test/select and putrajaya_test/direct-url (its own plan + source changes)"
      - "A re-certified full-matrix run after the fix (never re-run until green)"
  - truth: "The PROOF-03 evidence trail reflects the certified record or the accepted-flake decision (ROADMAP SC4)"
    status: failed
    reason: "Neither a certified record nor an accepted-flake decision exists. 22-GATE-EVIDENCE.md has no Phase 23 addendum (verified: no 'Phase 23 certification addendum' text) and REQUIREMENTS.md still reads '- [ ] **PROOF-03**' with '| PROOF-03 | Phase 23 | Pending |'. The trail honestly reflects a decision to fix, which is correct for that decision but does not satisfy SC4."
    artifacts:
      - path: ".planning/REQUIREMENTS.md"
        issue: "PROOF-03 remains unchecked/Pending (intentional per the fix decision)"
      - path: ".planning/phases/22-e2e-proof-gate-integration/22-GATE-EVIDENCE.md"
        issue: "No Phase 23 certification addendum (intentional per the fix decision)"
    missing:
      - "A certified record or accepted-flake decision to point the trail at"
---

# Phase 23: Certify Gate Row & Close PROOF-03 Verification Report

**Phase Goal:** The full gate matrix is certified green (or the recorded bridge-drive flake is explicitly accepted with developer sign-off), so PROOF-03's "existing rows stay green" clause is closed and the v2.2 milestone audit's only gap is resolved.
**Verified:** 2026-12-13T04:27:42Z
**Status:** gaps_found
**Re-verification:** No - initial verification (no previous 23-VERIFICATION.md)

## Goal Achievement

**Headline:** The phase goal is NOT achieved. The official gate record is verdict **FAIL** and the developer deliberately chose option-b (harness fix), so PROOF-03 stays open and the v2.2 milestone audit's only gap remains unresolved. This is the documented, signed outcome - not an execution defect - but it means the roadmap goal's closing condition was not met.

### Observable Truths

Roadmap success criteria are verified in addition to the PLAN frontmatter must-haves; the roadmap SCs always apply.

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | SC1: full-matrix record on an idle machine AND (all gating rows green OR accepted bridge-drive flake, re-certified) | ✗ FAILED | `builds/verify-artifacts/phase23/gate.json` (sha256 `3C6B514E…7669`, re-hashed locally: match) verdict FAIL, 42 rows; gating failures `putrajaya_test/select` [`audioRunning`,`audioNodesCreated`,`screenshotsOk`] and `putrajaya_test/direct-url` [`screenshotsOk`]; `bridge-drive` PASS 78,864 ms; no accepted flake, no re-certification |
| 2 | SC2: no threshold, dwell band, marker or perf ceiling weakened (`BRIDGE_MIN_SPAN` 0.8, 8 m band, ceiling untouched since Phase 13) | ✓ VERIFIED | `git status --porcelain toolkit/lib/verify.js toolkit/lib/drive-route.js assets-src/perf/perf-ceiling.json` empty; live constants: span 0.8, `DWELL_ALIGN {maxT:0.15,maxLateralM:8,maxHeadingDeg:40,maxAttempts:12}`, 2 × `dwellSpan(probe.samples, loaded.traversal.points, 8)`; ceiling last commit `c40afac` |
| 3 | SC3: Putrajaya pin pointer and capture unchanged; Intel-Gen9 perf leg recorded BLOCKED-ENV with exact command (never re-baselined) | ✓ VERIFIED | Live pointer sha256 `f7e1cf74…abe301` = baseline; capture check `333/333 PASS`; `ampang/perf` BLOCKED-ENV [`frameP95WithinCeiling`] with exact carried command in 23-GATE-EVIDENCE.md §5 |
| 4 | SC4: PROOF-03 evidence trail reflects the certified record or accepted-flake decision | ✗ FAILED | No addendum in 22-GATE-EVIDENCE.md; REQUIREMENTS.md PROOF-03 `[ ]` / Pending; no certified record or accepted flake exists |
| 5 | 23-01: official gate document exists at `builds/verify-artifacts/phase23/gate.json`, produced by exactly ONE run | ✓ VERIFIED | Artifact exists (11,954 B); `gate.log` contains exactly 1 `run-verify-gate.js … --out` invocation and 0 `--only` diagnostics; §9 re-run statement accurate |
| 6 | 23-01: row table in 23-GATE-EVIDENCE.md matches the gate document row-for-row (id, verdict, duration, markers) | ✓ VERIFIED | Programmatic comparison of the ROWTABLE block against gate.json: 42/42 rows identical |
| 7 | 23-01: protected baselines recorded BEFORE the run and unchanged after | ✓ VERIFIED | `23-BASELINE.json` recordedAt 2026-12-13T03:48:39Z precedes the run (11:50+08:00 = 03:50Z); all values re-checked against the live tree now: pointer, ceiling, capture, constants all match |
| 8 | 23-01: no threshold, dwell band, marker or perf ceiling edited to influence the record | ✓ VERIFIED | Same evidence as SC2; protected files clean, constants intact |
| 9 | 23-02: developer decision recorded in writing with date, verbatim answer and sign-off | ✓ VERIFIED | `23-CERTIFICATION.md`: Decision **fix**, "the developer on 2026-12-13", verbatim "option-b — Authorize a harness fix", bound to sha256 `3C6B514E…7669` |
| 10 | 23-02: on non-certify, neither REQUIREMENTS.md nor 22-GATE-EVIDENCE.md updated and the handoff names the next action (certify branch: PROOF-03 checked/traceable/addendum) | ✓ VERIFIED | Decision was fix: REQUIREMENTS.md untouched (PROOF-03 `[ ]`, Pending), no addendum, `## Next action` present naming the failing rows and `22-04B-NOTE.md` + §10 start point. The certify branch is vacuous (not triggered) |
| 11 | 23-02: pointer, capture and perf ceiling unchanged from 23-BASELINE.json; no protected source file modified | ✓ VERIFIED | Live hashes match baseline; `git status` on the three protected paths empty |

**Score:** 9/11 truths verified (2 FAILED: SC1, SC4)

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `.planning/phases/23-certify-gate-row-close-proof-03/23-BASELINE.json` | Pre-run hashes and proof constants | ✓ VERIFIED | All fields present; values match the live tree |
| `builds/verify-artifacts/phase23/gate.json` | The official Phase 23 gate record (one run) | ✓ VERIFIED | Exists; sha256 `3C6B514E79B5DB1F4EE41D02A4944E4C427D297468E0D5CD14B74D842DD87669` matches every document; verdict FAIL |
| `.planning/phases/23-certify-gate-row-close-proof-03/23-GATE-EVIDENCE.md` | Row table, classification, machine state and artifact hash | ✓ VERIFIED | 9 sections; ROWTABLE matches the artifact; hash recorded |
| `.planning/phases/23-certify-gate-row-close-proof-03/23-CERTIFICATION.md` | Signed decision bound to the gate artifact hash | ✓ VERIFIED | Decision fix, signed, hash-bound, next action written |
| `.planning/REQUIREMENTS.md` | PROOF-03 checkbox and traceability status | ✓ AS INTENDED (open) | `[ ]` / Pending - correct for a fix decision, but PROOF-03 is not closed |
| `.planning/phases/22-e2e-proof-gate-integration/22-GATE-EVIDENCE.md` | Append-only addendum pointing at the Phase 23 certification | N/A BY DECISION | No addendum - correct for a fix decision |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `builds/verify-artifacts/phase23/gate.json` | `23-GATE-EVIDENCE.md` | programmatic row-table generation between ROWTABLE markers | ✓ WIRED | 42/42 rows match |
| `23-BASELINE.json` | `23-GATE-EVIDENCE.md` | pointer/capture/ceiling section quoting recorded hashes | ✓ WIRED | §6 quotes `f7e1cf74…abe301`, `2ffa7553…468a`, `c40afac`, 0.8, 8 m, DWELL_ALIGN |
| `23-CERTIFICATION.md` | `builds/verify-artifacts/phase23/gate.json` | sha256 of the record quoted in the certification | ✓ WIRED | Quoted hash equals the re-hashed artifact |
| `.planning/REQUIREMENTS.md` | `23-CERTIFICATION.md` | PROOF-03 checkbox + traceability status | ✗ NOT WIRED | Intentionally absent: PROOF-03 stays `[ ]`/Pending because the decision was fix, not certify |

### Data-Flow Trace (Level 4)

Not applicable in the dynamic-data sense (documentation/certification phase). The equivalent trace was performed: artifact → evidence table (matches), baseline → live tree (matches), certification hash → artifact (matches).

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Gating rule unchanged / self-check | `node tools/run-verify-gate.js --self-check` | exit 0, all classify/rowNegatives/registry cases pass | ✓ PASS |
| Artifact sha256 binding | `Get-FileHash gate.json` | `3C6B514E…7669` = recorded | ✓ PASS |
| Evidence table derivation | Node row-for-row comparison | 42/42 rows identical | ✓ PASS |
| Capture unmutated | `node tools/check-capture.js --json` | `{"ok":true,"verdict":"PASS","checked":333,"matched":333}` | ✓ PASS |
| Protected constants intact | live `drive-route.js`/`verify.js` read | span 0.8, 2 × 8 m dwell call sites, DWELL_ALIGN unchanged | ✓ PASS |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|-------------|--------|----------|
| PROOF-03 | 23-01, 23-02 (both declare `requirements: [PROOF-03]`) | One fresh-location E2E proof in-phase; Putrajaya pointer and gate hashes unchanged and **existing rows stay green** | ✗ NOT SATISFIED (open) | E2E/pointer/deploy parts were proven in Phase 22 per the audit; this phase's clause ("existing rows stay green") is NOT certified: the Phase 23 record is FAIL and the developer chose a harness fix. REQUIREMENTS.md keeps it `[ ]`/Pending. No orphaned requirement: PROOF-03 is the only ID mapped to Phase 23 and both plans claim it |

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| - | - | No stub/placeholder patterns found in the Phase 23 artifacts (no TODO/FIXME/placeholder text; the certification's "Next action" is a real handoff, not a stub) | ℹ️ Info | - |

### Human Verification Required

None outstanding. The one human decision this phase needed (certify / harness fix / documented re-run) was already taken by the developer on 2026-12-13 and is recorded verbatim (option-b). Everything else is machine-verifiable and was verified.

### Gaps Summary

**One root gap - the phase goal was deliberately not closed:** The full-matrix record taken once on an idle machine is verdict **FAIL**. Two gating `putrajaya_test` rows are red (`select`: zero audio nodes + sub-5 KB screenshot; `direct-url`: sub-5 KB screenshot), `ampang/perf` is BLOCKED-ENV (the pristine control row also failed its own ceiling in-session, so this is machine state, with the Intel-Gen9 command carried), and `bridge-drive` PASSed - the Phase 22 flake did not reproduce. With the developer's signed decision **option-b: authorize a harness fix**, PROOF-03 was intentionally left open and REQUIREMENTS.md intentionally not updated.

What is solidly verified: the record is genuine and sha256-bound, the evidence is derived from it, exactly one run was made, nothing was re-run until green, and nothing was weakened (pointer `f7e1cf74…abe301`, capture 333/333, ceiling untouched since `c40afac`, `BRIDGE_MIN_SPAN` 0.8, 8 m dwell band at 2 call sites). The phase's process succeeded; its goal did not.

**Consequence:** the v2.2 milestone cannot be certified complete - the audit's only gap is still open - until the harness fix is planned and a re-certified full-matrix run (or an explicit accepted-flake decision) closes PROOF-03.

---

_Verified: 2026-12-13T04:27:42Z_
_Verifier: OpenCode (gsd-verifier)_
