---
phase: 17
slug: building-fillers-parameterization
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-12-07
---

# Phase 17 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. Derived from `17-RESEARCH.md` §Validation Architecture (plain Node check scripts; no test runner).

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | House `tools/check-*.js` Node scripts + `toolkit verify` CDP scenarios |
| **Config file** | none |
| **Quick run command** | `node tools/check-putrajaya-world.js` |
| **Full suite command** | `node tools/check-putrajaya-world.js && node tools/check-putrajaya-world.js --self-check && node tools/check-minimap-landmarks.js && node tools/check-capture.js` plus the CDP legs (`verify builds/putrajaya_test --scenario drive-stop --map-name putrajaya_test`, second-bbox boot leg) |
| **Estimated runtime** | ~60 s quick + CDP legs |

---

## Sampling Rate

- **After every task commit:** `node tools/check-putrajaya-world.js`
- **After every plan wave:** `node tools/check-putrajaya-world.js --self-check` + the CDP drive-stop leg
- **Before `/gsd-verify-work`:** full suite + drive-stop + recorded second-bbox smoke; capture 333/333 pristine
- **Max feedback latency:** 90 seconds

---

## Per-task Verification Map

Task IDs/plan/wave assignments are locked by the planner; requirement-level map from research:

| Requirement | Test Type | Automated Command | File Exists | Status |
|-------------|-----------|-------------------|-------------|--------|
| GEN-05 filler rows = recomputed decomposition; every row clears roads by half-width+0.6; heights resolved; counts match sidecar | unit/integration | `node tools/check-putrajaya-world.js` (buildings + clearance sections) | ❌ Wave 0 (sections to add) | ⬜ pending |
| GEN-05 mutations fail for the right reason (shifted rect → clearance; dropped row → count; wrong height → height; low coverage → aggregate) | negative | `node tools/check-putrajaya-world.js --self-check` | ❌ Wave 0 (4 fixtures) | ⬜ pending |
| GEN-05 driving into a building stops the car (colliders real) | e2e (CDP) | `node toolkit/index.js verify builds/putrajaya_test --scenario drive-stop --map-name putrajaya_test` | ❌ Wave 0 (scenario) | ⬜ pending |
| GEN-06 decision record exists with census numbers, rect total, budget PASS, chosen shape | static | check section asserting `17-SHAPE-DECISION.md` fields + `buildings.rects <= 6296` | ❌ Wave 0 | ⬜ pending |
| GEN-07 second bbox baked/generated/booted from a different pin | recorded smoke | commands in `17-SECOND-BBOX.md`; boot leg `verify builds/17-second-bbox/build --scenario boot --map-name putrajaya_test` | ❌ Wave 0 (needs `--pin`) | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `toolkit/lib/geo/rectify.js` + synthetic fixtures: square-with-hole, MultiPolygon, 77-vertex stress, 1.1 m² degenerate, sliver split (the pin has 0 holes / 0 multipolygons, so these paths are only exercised synthetically)
- [ ] `tools/check-putrajaya-world.js` buildings/clearance/decision-record sections + 4 self-check mutations
- [ ] `drive-stop` scenario in `toolkit/lib/verify.js` (SCENARIOS list, `--probe` serve flag for it, HUD speed read, steering loop, screenshot)
- [ ] `--pin <dir>` flag on `generate-world`
- [ ] `17-SHAPE-DECISION.md`, `17-SECOND-BBOX.md`

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Boulevard legibility of the 5 m-slab skyline (95.7% fallback) | GEN-06 (visual criterion) | Visual judgement is the recorded criterion | Executor captures a chase-cam boulevard screenshot after redeploy; maintainer eyeballs in verification. Decision record states the fallback-dominant reality plainly |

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
