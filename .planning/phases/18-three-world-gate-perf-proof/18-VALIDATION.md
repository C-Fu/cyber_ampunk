---
phase: 18
slug: three-world-gate-perf-proof
status: draft
nyquist_compliant: false
wave_0_complete: false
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
| GATE-01 putrajaya rows (title/select/direct-url/boot/walk/drive incl. bridge+roundabout, drive-stop, spawn≈0, screenshots) | e2e gate | `npm run verify:gate` (putrajaya group) | ❌ Wave 0 (rows) | ⬜ pending |
| GATE-02 negative fixture per new marker (mirrored transform, putrajaya-under-metro, empty buildings) | negative | gate rows assert expected-FAIL verdicts + `check-* --self-check` | ❌ Wave 0 | ⬜ pending |
| GATE-03 name==path==URL binding, exactly one map.json fetch, viewer offline/no-secrets (incl. blocked-network browser smoke) | e2e + scan | `verify --scenario select` markers + `check-viewer` + new smoke row | ❌ Wave 0 (smoke) | ⬜ pending |
| GATE-04 re-bake reproducibility (offline `--redecode` featuresSha256 + generate re-run 3 hashes) and capture pristine | unit | `node toolkit/index.js bake-extract --redecode mods/putrajaya_test/extract` + generate re-run + `check-capture` | ✅ commands exist / ❌ gate rows | ⬜ pending |
| GATE-05 perf both schema-2 ceilings, tamper-refusing recompute, no weakening | e2e | `verify --scenario perf --ceiling assets-src/perf/perf-ceiling.json` (present adapter measured; absent adapter recorded BLOCKED-ENV) + tamper fixture | ✅ scenario / ❌ tamper fixture | ⬜ pending |
| GATE-06 single-extract parity (extract ≡ viewer ≡ game counts/extents/spot) | unit | `check-putrajaya-world` parity section (or new `tools/check-parity.js`) | ❌ Wave 0 | ⬜ pending |
| GATE-07 pre-existing metro/ampang rows stay green | e2e gate | `npm run verify:gate` (legacy group) | ✅ existing | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] Putrajaya gate rows wired in `tools/run-verify-gate.js` (title/select/direct-url/boot/walk/drive/bridge/roundabout/drive-stop/spawn≈0/screenshots)
- [ ] Negative-fixture gate rows: mirrored-transform (existing self-check), putrajaya-under-metro serve fixture, empty-buildings mutation
- [ ] Viewer blocked-network browser smoke row (GATE-03 discharge of the Phase 15 split)
- [ ] Parity row (extract ≡ viewer ≡ game) as a check section or script
- [ ] Perf tamper fixture (recompute refuses a tampered ceiling entry) + BLOCKED-ENV recording for the absent Intel adapter
- [ ] Reproducibility row: offline redecode hash + generate re-run hash identity

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Intel-adapter numeric perf PASS | GATE-05 | No Intel GPU on this machine (exact-key schema-2 selection) — environment-blocked, recorded in the milestone audit | Run `npm run verify:gate` on an Intel-Gen9 machine; the intel entry must be measured, not weakened |
| Game-camera screenshot judgement | GATE-01 | Images are evidence artifacts; machine checks assert presence + camera liveness | Maintainer eyeballs the captured PNGs in the gate artifacts dir |

All other phase behaviors have automated verification.

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] `nyquist_compliant: true` set in frontmatter (after Wave 0 lands)

**Approval:** pending
