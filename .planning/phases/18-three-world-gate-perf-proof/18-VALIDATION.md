---
phase: 18
slug: three-world-gate-perf-proof
status: complete
nyquist_compliant: true
wave_0_complete: true
created: 2026-12-07
---

# Phase 18 — Validation Strategy

> Per-phase validation contract derived from REQUIREMENTS GATE-01..07 and the on-disk research of Phases 15–17 (no fresh research: ROADMAP flags Phase 18 as standard patterns). House check scripts + `toolkit verify` CDP scenarios; no test runner.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | House `tools/check-*.js` + `toolkit verify` CDP scenarios + `tools/run-verify-gate.js` |
| **Config file** | none |
| **Quick run command** | `npm run verify:gate` (full matrix; per-row filtering available) |
| **Full suite command** | `npm run verify:gate` + `node tools/check-putrajaya-world.js --self-check` + `node tools/check-viewer.js --self-check` + `node tools/check-bake-extract.js --final-pin` + `node tools/check-capture.js` |
| **Estimated runtime** | 30–45 min (CDP rows dominate; recorded budget) |

---

## Sampling Rate

- **After every task commit:** the offline rows (`check-putrajaya-world`, `check-viewer`, `check-bake-extract --final-pin`)
- **After every plan wave:** offline rows + one CDP row relevant to the wave
- **Before `/gsd-verify-work`:** full matrix run with per-row verdicts recorded
- **Max feedback latency:** offline <90 s; CDP rows per-row minutes (expected)

---

## Per-task Verification Map

Task IDs/plan/wave assignments are locked by the planner; requirement-level map:

| Requirement | Test Type | Automated Command | File Exists | Status |
|-------------|-----------|-------------------|-------------|--------|
| GATE-01 putrajaya rows (title/select/direct-url/boot/walk/drive incl. bridge+roundabout, drive-stop, spawn≈0, screenshots) | e2e gate | `npm run verify:gate` (putrajaya group) | ✅ Wave 0 | ✅ all ten putrajaya_test rows PASS in the recorded matrix (drive-stop twoRunStable flaked once in matrix 1; preserved and documented in 18-GATE-EVIDENCE.md) |
| GATE-02 negative fixture per new marker (mirrored transform, putrajaya-under-metro, empty buildings) | negative | gate rows assert expected-FAIL verdicts + `check-* --self-check` | ✅ Wave 0 | ✅ `check/geo-mirror`, `check/putrajaya-world-selfcheck`, `check/wrong-tree-binding` PASS |
| GATE-03 name==path==URL binding, exactly one map.json fetch, viewer offline/no-secrets (incl. blocked-network browser smoke) | e2e + scan | `verify --scenario select` markers + `check-viewer` + new smoke row | ✅ Wave 0 | ✅ select/direct-url rows PASS; `check/viewer` and `check/viewer-smoke` PASS (CDP blocked-network proof with a live interceptor) |
| GATE-04 re-bake reproducibility (offline `--redecode` featuresSha256 + generate re-run 3 hashes) and capture pristine | unit | `node toolkit/index.js bake-extract --redecode mods/putrajaya_test/extract` + generate re-run + `check-capture` | ✅ rows exist | ✅ `check/reproducibility` PASS; `check/capture` PASS at 333/333 byte-pristine |
| GATE-05 perf both schema-2 ceilings, tamper-refusing recompute, no weakening | e2e | `verify --scenario perf --ceiling assets-src/perf/perf-ceiling.json` (present adapter measured; absent adapter recorded BLOCKED-ENV) + tamper fixture | ✅ scenario + tamper fixture | ✅ `nvidia|ampere|` measured PASS (29/34 calls, 16.8/18.48 ms, 0.05/0.7 stutters) · `intel|gen-9|` recorded BLOCKED-ENV (no Intel GPU on this machine; exact command in 18-GATE-EVIDENCE.md) · mechanism row PASS, ceiling SHA-256 unchanged |
| GATE-06 single-extract parity (extract ≡ viewer ≡ game counts/extents/spot) | unit | `check-putrajaya-world` parity section (or new `tools/check-parity.js`) | ✅ `check/parity` | ✅ `check/parity` PASS |
| GATE-07 pre-existing metro/ampang rows stay green | e2e gate | `npm run verify:gate` (legacy group) | ✅ existing | ✅ all eleven legacy row ids PASS unchanged (ampang/perf was BLOCKED-ENV in preserved matrix 1 with control evidence, PASS in the recorded matrix) |

*Status: ✅ green · ❌ red · ⚠️ flaky · BLOCKED-ENV recorded (environment-blocked, never counted as PASS)*

---

## Wave 0 Requirements

- [x] Putrajaya gate rows wired in `tools/run-verify-gate.js` (title/select/direct-url/boot/walk/drive/bridge/roundabout/drive-stop/spawn≈0/screenshots)
- [x] Negative-fixture gate rows: mirrored-transform (existing self-check), putrajaya-under-metro serve fixture, empty-buildings mutation
- [x] Viewer blocked-network browser smoke row (GATE-03 discharge of the Phase 15 split)
- [x] Parity row (extract ≡ viewer ≡ game) as a check section or script
- [x] Perf tamper fixture (recompute refuses a tampered ceiling entry) + BLOCKED-ENV recording for the absent Intel adapter
- [x] Reproducibility row: offline redecode hash + generate re-run hash identity

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Intel-adapter numeric perf PASS | GATE-05 | No Intel GPU on this machine (exact-key schema-2 selection) — environment-blocked, recorded in the milestone audit | Run `npm run verify:gate` on an Intel-Gen9 machine; the intel entry must be measured, not weakened |
| Game-camera screenshot judgement | GATE-01 | Images are evidence artifacts; machine checks assert presence + camera liveness | Maintainer eyeballs the captured PNGs in the gate artifacts dir |

All other phase behaviors have automated verification.

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] `nyquist_compliant: true` set in frontmatter (after Wave 0 lands)

**Approval:** signed 2026-12-08 by the 18-06 executor (gate artifact `builds/18-gate/gate.json`, verdict PASS); Intel numeric perf remains an environment-blocked item for the milestone audit.
