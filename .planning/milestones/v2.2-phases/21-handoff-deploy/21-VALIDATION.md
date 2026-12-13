---
phase: 21
slug: handoff-deploy
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-12-09
---

# Phase 21 — Validation Strategy

> Derived from REQUIREMENTS RESULT-01..07 and the reconciled v2.2 research (per-phase research skipped: milestone research covers this domain). House check scripts + serve/CDP probes.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | House `tools/check-*.js` (extend `check-putrajaya-world.js` / new `check-handoff.js`) + `check-create-ui.js` + `check-viewer.js` extensions |
| **Config file** | none |
| **Quick run command** | `node tools/check-handoff.js` |
| **Full suite command** | `node tools/check-handoff.js && node tools/check-handoff.js --self-check && node tools/check-create-ui.js && node tools/check-viewer.js && node tools/check-putrajaya-world.js && npm run check:capture` |
| **Estimated runtime** | ~2 min (generation with/without wires + deploy assembly + static asserts) |

---

## Sampling Rate

- **After every task commit:** the phase check that the task extends
- **After every plan wave:** quick check + `check-viewer` + capture
- **Before `/gsd-verify-work`:** full suite green; Putrajaya pin/build hashes unchanged
- **Max feedback latency:** 120 s

---

## Per-task Verification Map

| Requirement | Test Type | Automated Command | File Exists | Status |
|-------------|-----------|-------------------|-------------|--------|
| RESULT-01 census summary (fallback share prominent) | static + integration | `check-handoff.js` + `check-create-ui.js` | ❌ Wave 0 | ⬜ pending |
| RESULT-02 `?pin=&root=` handoff, template preserved, pointer never written | static + serve | `check-viewer.js` extension + `check-handoff.js` | ✅ partial | ⬜ pending |
| RESULT-03 deploy into builds/creation + launch hint | integration | `check-handoff.js` (tree asserts: metro pristine hash, ampang overlay, world name) | ❌ Wave 0 | ⬜ pending |
| RESULT-04 compare view (counts table + visual pair) | static | `check-viewer.js` extension | ❌ Wave 0 | ⬜ pending |
| RESULT-05 title MAP VIEWER link, invariants kept | static + layout | `check-title-layout.js` extension | ✅ existing | ⬜ pending |
| RESULT-06 viewer map picker from `/__creation/index.json` | static + serve | `check-viewer.js` + `check-handoff.js` (index shape) | ❌ Wave 0 | ⬜ pending |
| RESULT-07 smoothed wires overlay, visual-only | unit/integration | `check-handoff.js` (generate with/without --wires → roads/spawn/fillers/sidecar identical, only map.wires differs) | ❌ Wave 0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] Results panel (create page) + jobs.js extensions (`result`/`world` fields, `/summary` route, deploy route)
- [ ] `generate-world --wires` + smoothed polyline emission
- [ ] `deploy.js --from-world` override + `builds/creation` assembly
- [ ] Viewer `?pin=&root=`, map picker (`/__creation/index.json`), compare view
- [ ] Title shell footer link + `check-title-layout` extension
- [ ] `tools/check-handoff.js` (+ `--self-check`) and script entry

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Compare visual pair usability, deploy launch actually runs the game | RESULT-03/04 | Browser-level proof is Phase 22 | Phase 22 gate row |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 120s
- [ ] `nyquist_compliant: true` (after Wave 0 lands)

**Approval:** pending
