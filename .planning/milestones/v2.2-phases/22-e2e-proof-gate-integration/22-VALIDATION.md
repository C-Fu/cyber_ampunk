---
phase: 22
slug: e2e-proof-gate-integration
status: signed
nyquist_compliant: false
wave_0_complete: true
created: 2026-12-10
---

# Phase 22 — Validation Strategy

> Derived from REQUIREMENTS PROOF-01..04 and 22-CONTEXT (no per-phase research: the milestone research covers this domain). The phase IS the gate work; its validation is the gate itself plus the E2E artifact. Signed from the official gate record: `builds/verify-artifacts/phase22/gate.json` (full-matrix run 1 of 3, verdict FAIL) - see `22-GATE-EVIDENCE.md` for the complete run history.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | `tools/run-verify-gate.js` rows + `tools/check-creation-e2e.js` (CDP) + `22-VALIDATION.md` sign-off |
| **Config file** | none |
| **Quick run command** | `node tools/run-verify-gate.js --only check/` |
| **Full suite command** | `node tools/run-verify-gate.js` (full 42-row matrix) + `node tools/check-creation-e2e.js` (opt-in E2E) |
| **Estimated runtime** | gate 828242 ms measured (official run; 3 runs measured 823–867 s) · E2E 127659 ms measured |

---

## Sampling Rate

- **After every task commit:** the row/subset the task touches (`--only check/...`)
- **After every plan wave:** `node tools/run-verify-gate.js --only check/` + the browser-smoke row
- **Before `/gsd-verify-work`:** full gate matrix recorded (BLOCKED-ENV rows documented) + E2E artifact + progress artifact + capture 333/333
- **Max feedback latency:** n/a for the full matrix (long by nature); subset runs stay minutes

---

## Per-task Verification Map

Statuses are transcribed from the official artifact (`gate.json` = run 1); never re-judged. Durations are the artifact's `durationMs`.

| Requirement | Test Type | Automated Command | File Exists | Status |
|-------------|-----------|-------------------|-------------|--------|
| PROOF-01 | gate | `node tools/run-verify-gate.js --only check/create-ui` — row `check/create-ui` | ✅ | ✅ green — PASS 341 ms |
| PROOF-01 | gate self-check | `node tools/run-verify-gate.js --only check/create-ui-selfcheck` — row `check/create-ui-selfcheck` | ✅ | ✅ green — PASS 163 ms |
| PROOF-02 | gate | `node tools/run-verify-gate.js --only check/jobs` — row `check/jobs` | ✅ | ✅ green — PASS 16758 ms |
| PROOF-02 | gate self-check | `node tools/run-verify-gate.js --only check/jobs-selfcheck` — row `check/jobs-selfcheck` | ✅ | ✅ green — PASS 193 ms |
| PROOF-03 | gate | `node tools/run-verify-gate.js --only check/handoff` — row `check/handoff` | ✅ | ✅ green — PASS 44583 ms |
| PROOF-03 | gate self-check | `node tools/run-verify-gate.js --only check/handoff-selfcheck` — row `check/handoff-selfcheck` | ✅ | ✅ green — PASS 306 ms |
| PROOF-03 | browser smoke (CDP) | `node tools/run-verify-gate.js --only creation/browser-smoke` — row `creation/browser-smoke` | ✅ | ✅ green — PASS 9001 ms |
| PROOF-03 | e2e (CDP, opt-in) | `node tools/run-verify-gate.js --e2e --only creation/e2e` — row `creation/e2e`; recorded evidence `22-E2E.json` (22-03) | ✅ | ✅ green — opt-in: the full matrix does not run it; verdict from the 22-03 E2E artifact (PASS, 12/12 markers) |
| PROOF-04 | artifact | 2 s poller over `GET /__jobs/<id>` → `22-PROGRESS.json`, asserted by the E2E check | ✅ | ✅ green under the re-scoped contract (≥3 stage transitions incl. generate, monotonic timestamps with elapsed ms, 2 s poll interval; `multiMinute` false is measured, not required) |
| PROOF-03 | full matrix | `node tools/run-verify-gate.js --out builds/verify-artifacts/phase22/gate.json` | ✅ | ⚠️ flaky — `putrajaya_test/bridge-drive` FAIL in 3/3 full runs (`bridgeCrossed`: 8 m-band span 0.35 / 0.56 < 0.8) but ✅ PASS standalone (29800 ms); every other non-perf row PASS. Post-fix attempt (2026-12-10, commits `39cd75d`/`f711cfc`): standalone 3/3 PASS (spans 0.94/0.88/0.82) but the re-run full matrix (`gate-postfix.json`) still FAILs the row (dwell span 0.47) |
| (carried) | gate perf rows | rows `ampang/perf` + `putrajaya_test/perf` (+ `metro/perf-control`) | ✅ | ⚠️ BLOCKED-ENV — `frameP95WithinCeiling` 33.4 ms > limit 18.48 ms; the pristine control fails the same term (machine state: the pristine metro control fails its own recorded ceiling in the same session) |

*Status legend: ✅ green · ❌ red · ⚠️ flaky · ⚠️ BLOCKED-ENV (machine state, exact reason required — never converted to ✅).*

---

## Wave 0 Requirements

- [x] Gate rows (check/create-ui, check/jobs, check/handoff) + gate self-check fixtures per row — 22-01 (`--self-check` `rowNegatives` 6/6)
- [x] `creation/browser-smoke` CDP row — 22-02
- [x] `tools/check-creation-e2e.js` + `22-E2E.json` / `22-PROGRESS.json` artifacts — 22-03
- [x] `22-GATE-EVIDENCE.md` + `22-VALIDATION.md` sign-off — 22-04 (this plan)
- [x] package.json scripts (`verify:gate:e2e`) — 22-03

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Synced-camera jitter feel, live Nominatim behaviour | PROOF-03 (recorded splits) | Environment-dependent / subjective; documented with exact commands | `node toolkit/index.js serve builds/creation --port 8765`, open `/__viewer/?pin=<creation pin>&root=creation` with Compare + Sync cameras on; and open the create page with real network and search once |
| Intel-adapter perf PASS | (carried) | No Intel hardware | `node toolkit/index.js verify builds/putrajaya_test --scenario perf --map-name putrajaya_test --ceiling assets-src/perf/perf-ceiling.json` on an Intel-Gen9 machine |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [ ] `nyquist_compliant: true` only for truly green rows — not satisfiable: the official record carries 2 BLOCKED-ENV perf rows and 1 flaky drive-route row
- [x] Signed from the final gate artifact

**Approval:** signed 2026-12-10 from builds/verify-artifacts/phase22/gate.json (verdict FAIL) — official record is full-matrix run 1 of 3 (later runs gate-run2/gate-run3 fail the same rows and do not supersede it); every row green except `putrajaya_test/bridge-drive` (⚠️ flaky: 3/3 full-run FAIL, standalone PASS) and the perf rows (⚠️ BLOCKED-ENV, machine state).

**Post-fix attempt (2026-12-10, user-approved harness fix; commits `39cd75d`, `f711cfc`):** the bridge row now passes 3/3 standalone (dwell spans 0.94/0.88/0.82, all entry→exit) with the 0.8 threshold, the 8 m band and every marker unchanged, and the helper self-check covers 26 cases / 15 mutants. The re-run full matrix (`builds/verify-artifacts/phase22/gate-postfix.json`) nevertheless still FAILs the row (dwell span 0.47) under full-matrix load, plus three additional load-sensitive rows that passed in runs 1-3 (`putrajaya_test/select`, `putrajaya_test/direct-url`, `putrajaya_test/drive-stop`) and the perf rows. This approval is NOT superseded: the official record remains run 1, `nyquist_compliant` stays false, and no run was repeated until green. See 22-GATE-EVIDENCE.md section 10 and 22-04B-NOTE.md.
