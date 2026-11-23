---
phase: "01"
slug: "capture-protection-format-re-schema-freeze"
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-11-24"
---

# Phase 1 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Node scripts (repo's exit-code convention: 0 success / 1 failure / 2 harness error) — no unit-test framework this phase |
| **Config file** | none — per-task verification scripts in `tools/` |
| **Quick run command** | `node tools/check-capture.js` |
| **Full suite command** | `node tools/check-capture.js && node tools/validate-schemas.js && node tools/roundtrip-map.js && node tools/verify-doc-refs.js` |
| **Estimated runtime** | ~10 seconds |

---

## Sampling Rate

- **After every task commit:** Run `node tools/check-capture.js` (plus the task's own verify command)
- **After every plan wave:** Run the full suite command above
- **Before `$gsd-verify-work`:** Full suite must be green
- **Max feedback latency:** ~10 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 01-01-01 | 01 | 1 | VER-03 (manifest) | — | N/A | script | `node tools/check-capture.js` | ❌ W0 | ⬜ pending |
| 01-02-01 | 02 | 1 | DOCS-05 (deob tree) | — | N/A | script | `grep -c '"/maps/metro/"' deobfuscated/index.js` | ❌ W0 | ⬜ pending |
| 01-03-01 | 03 | 2 | DOCS-03 (schemas) | — | N/A | script | `node tools/validate-schemas.js` | ❌ W0 | ⬜ pending |
| 01-03-02 | 03 | 2 | DOCS-03 (round-trip) | — | N/A | script | `node tools/roundtrip-map.js` | ❌ W0 | ⬜ pending |
| 01-04-01 | 04 | 2 | SEL-01 (RE verdict) | — | N/A | script+manual | `node tools/probe-map-discovery.js` (network log artifact) | ❌ W0 | ⬜ pending |
| 01-04-02 | 04 | 2 | DOCS-01 (engine doc) | — | N/A | script | `node tools/verify-doc-refs.js` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `tools/check-capture.js` — SHA-256 manifest check (created by Plan 01)
- [ ] `tools/validate-schemas.js` — zod validation of captured map.json/kit.json (created by Plan 03)
- [ ] `tools/roundtrip-map.js` — byte-identical round-trip gate (created by Plan 03)
- [ ] `tools/probe-map-discovery.js` — CDP network probe (created by Plan 04)

*Each Wave 0 dependency is itself a phase deliverable — the scripts are the verification infrastructure.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Directory experiment observation (second maps/ dir ignored by game) | SEL-01 | Requires human-supervised browser boot on the throwaway copy | Serve `experiments/map-discovery/`, boot with ?debug logging, observe network panel; artifact log committed |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 10s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
