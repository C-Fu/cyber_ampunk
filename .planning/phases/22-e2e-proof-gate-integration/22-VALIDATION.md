---
phase: 22
slug: e2e-proof-gate-integration
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-12-10
---

# Phase 22 — Validation Strategy

> Derived from REQUIREMENTS PROOF-01..04 and 22-CONTEXT (no per-phase research: the milestone research covers this domain). The phase IS the gate work; its validation is the gate itself plus the E2E artifact.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | `tools/run-verify-gate.js` rows + `tools/check-creation-e2e.js` (CDP) + `22-VALIDATION.md` sign-off |
| **Config file** | none |
| **Quick run command** | `node tools/run-verify-gate.js --only check/` |
| **Full suite command** | `node tools/run-verify-gate.js` (full 35+ row matrix) + `node tools/check-creation-e2e.js` (opt-in E2E) |
| **Estimated runtime** | gate ~40-60 min (CDP rows dominate); E2E ~10-20 min |

---

## Sampling Rate

- **After every task commit:** the row/subset the task touches (`--only check/...`)
- **After every plan wave:** `node tools/run-verify-gate.js --only check/` + the browser-smoke row
- **Before `/gsd-verify-work`:** full gate matrix recorded (BLOCKED-ENV rows documented) + E2E artifact + progress artifact + capture 333/333
- **Max feedback latency:** n/a for the full matrix (long by nature); subset runs stay minutes

---

## Per-task Verification Map

| Requirement | Test Type | Automated Command | File Exists | Status |
|-------------|-----------|-------------------|-------------|--------|
| PROOF-01 check-create-ui as a gate row (+ right-reason negative) | gate | `node tools/run-verify-gate.js --only check/create-ui` + gate self-check fixture | ❌ Wave 0 (rows) | ⬜ pending |
| PROOF-02 check-jobs as a gate row (+ right-reason negative) | gate | `node tools/run-verify-gate.js --only check/jobs` + fixture | ❌ Wave 0 | ⬜ pending |
| PROOF-03 fresh-location E2E (pick -> job -> census -> viewer -> deploy -> boot + drive), Putrajaya unchanged, existing rows green | e2e (CDP) | `node tools/check-creation-e2e.js` + full gate matrix | ❌ Wave 0 | ⬜ pending |
| PROOF-04 multi-minute stage-progress evidence | artifact | poller sampling during the E2E bake -> `22-PROGRESS.json` asserted by the E2E check | ❌ Wave 0 | ⬜ pending |
| creation/browser-smoke row (blocked-network, compare on/off, measured pane height) | e2e (CDP) | `node tools/run-verify-gate.js --only creation/browser-smoke` | ❌ Wave 0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] Gate rows (check/create-ui, check/jobs, check/handoff) + gate self-check fixtures per row
- [ ] `creation/browser-smoke` CDP row
- [ ] `tools/check-creation-e2e.js` + `22-E2E.json` / `22-PROGRESS.json` artifacts
- [ ] `22-GATE-EVIDENCE.md` + `22-VALIDATION.md` sign-off
- [ ] package.json scripts (`verify:gate:e2e` or `--e2e`)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Synced-camera jitter feel, live Nominatim behaviour | PROOF-03 (recorded splits) | Environment-dependent / subjective; documented with exact commands | Run `node toolkit/index.js serve builds/creation --port 8765` and try the viewer; record observations |
| Intel-adapter perf PASS | (carried) | No Intel hardware | Exact command in ROADMAP.md on an Intel machine |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] `nyquist_compliant: true` only for truly green rows
- [ ] Signed from the final gate artifact

**Approval:** pending
