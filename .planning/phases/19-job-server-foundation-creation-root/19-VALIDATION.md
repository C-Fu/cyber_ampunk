---
phase: 19
slug: job-server-foundation-creation-root
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-12-09
---

# Phase 19 — Validation Strategy

> Per-phase validation contract derived from REQUIREMENTS JOBS-01..04 and the reconciled v2.2 research (no per-phase research run: the milestone research covers this domain). House check scripts + `toolkit verify` probes; no test runner.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | House `tools/check-*.js` (new `tools/check-jobs.js`) with `--self-check` negatives + serve-contract probes |
| **Config file** | none |
| **Quick run command** | `node tools/check-jobs.js` |
| **Full suite command** | `node tools/check-jobs.js && node tools/check-jobs.js --self-check && npm run serve:contract && npm run check:capture` |
| **Estimated runtime** | ~60 s (spawns short fixture jobs on loopback; no browser needed) |

---

## Sampling Rate

- **After every task commit:** `node tools/check-jobs.js`
- **After every plan wave:** `node tools/check-jobs.js --self-check && npm run serve:contract`
- **Before `/gsd-verify-work`:** full suite green + capture 333/333 + Putrajaya pin/world hashes unchanged
- **Max feedback latency:** 90 s

---

## Per-task Verification Map

| Requirement | Test Type | Automated Command | File Exists | Status |
|-------------|-----------|-------------------|-------------|--------|
| JOBS-01 endpoint + guards (`--jobs` off → 404; non-loopback bind refused; Host/Origin/JSON/16 KiB) | integration | `node tools/check-jobs.js` | ❌ Wave 0 | ⬜ pending |
| JOBS-02 progress (stage, elapsed, log tail) + polling contract | integration | `node tools/check-jobs.js` | ❌ Wave 0 | ⬜ pending |
| JOBS-03 cancel kills the process tree + cleans out dirs + advances queue | integration | `node tools/check-jobs.js` | ❌ Wave 0 | ⬜ pending |
| JOBS-04 queue (one running, FIFO, duplicate-world refusal, isolated dirs) | integration | `node tools/check-jobs.js` | ❌ Wave 0 | ⬜ pending |
| Validation negatives (traversal, reserved names, argv injection, foreign Origin/Host, wrong type, oversized) | negative | `node tools/check-jobs.js --self-check` | ❌ Wave 0 | ⬜ pending |
| Control-plane serve-contract reconciliation (no retired tokens; docs/assets byte-identical with --jobs on/off) | integration | `npm run serve:contract` | ✅ existing suite (probes to add) | ⬜ pending |
| Creation-root isolation (Putrajaya active.json + world tree hashes unchanged; writes only under mods/creation/) | unit | `node tools/check-jobs.js` + `node tools/check-putrajaya-world.js` | ❌/✅ | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `toolkit/lib/jobs.js` (registry/queue/validation/argv templates) + `toolkit/lib/proc.js` (spawn/kill tree/log ring) + serve route wiring
- [ ] `--jobs` flag (+ non-loopback refusal) and `/__creation/` mount
- [ ] `tools/check-jobs.js` with `--self-check` fixtures (hostile submissions must be refused with no job started; cancel tree-kill proven with a child that spawns a grandchild)
- [ ] serve-contract probes for the control plane
- [ ] package.json `check:jobs` script

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Multi-minute real bake progress UX | JOBS-02 | A real bake is long; the check uses short fixture jobs | Run one real job on loopback and watch stages advance; record evidence in Phase 22 PROOF-04 |

All other phase behaviors have automated verification.

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 90s
- [ ] `nyquist_compliant: true` set in frontmatter (after Wave 0 lands)

**Approval:** pending
