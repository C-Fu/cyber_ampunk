---
phase: "2"
slug: "toolkit-cli-core-data-schemas"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-11-24"
---

# Phase 2 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | {pytest 7.x / jest 29.x / vitest / go test / other} |
| **Config file** | {path or "none — Wave 0 installs"} |
| **Quick run command** | `{quick command}` |
| **Full suite command** | `{full command}` |
| **Estimated runtime** | ~2 seconds |

---

## Sampling Rate

- **After every task commit:** Run `{quick run command}`
- **After every plan wave:** Run `{full suite command}`
- **Before `$gsd-verify-work`:** Full suite must be green
- **Max feedback latency:** 2 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 02-01-01 | 01 | 1 | CLI-08 | — | N/A | script | `node toolkit/index.js doctor --pretty` (JSON parse check) | ❌ W0 | ⬜ pending |
| 02-02-01 | 02 | 2 | CLI-01 | — | N/A | script | `node toolkit/index.js extract captures/live/assets/index-BF0aHqAk.js` | ❌ W0 | ⬜ pending |
| 02-02-02 | 02 | 2 | CLI-02 | — | N/A | script | `node toolkit/index.js validate mods/test-broken/map.json` | ❌ W0 | ⬜ pending |
| 02-03-01 | 03 | 2 | CLI-03, CLI-04 | — | N/A | script | `node toolkit/index.js deploy mods/test-mod builds/test` | ❌ W0 | ⬜ pending |
| 02-03-02 | 03 | 2 | CLI-05 | — | N/A | script | `node toolkit/index.js serve builds/test --port 8899` (curl probe) | ❌ W0 | ⬜ pending |
| 02-04-01 | 04 | 2 | CLI-07, VER-03 | — | N/A | script | `node toolkit/index.js doctor` (full report JSON) | ❌ W0 | ⬜ pending |
| 02-04-02 | 04 | 2 | DOCS-04 | — | N/A | script | `node tools/validate-data-schemas.js` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `{tests/test_file.py}` — stubs for REQ-{XX}
- [ ] `{tests/conftest.py}` — shared fixtures
- [ ] `{framework install}` — if no framework detected

*If none: "Existing infrastructure covers all phase requirements."*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| {behavior} | REQ-{XX} | {reason} | {steps} |

*If none: "All phase behaviors have automated verification."*

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 2s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** {pending / approved YYYY-MM-DD}
