# Phase 23 Certification

- **Decision:** fix
- **Decided by:** the developer on 2026-12-13 (relayed by the orchestrator session)
- **Verbatim answer:** option-b — "Authorize a harness fix"
- **Gate record:** builds/verify-artifacts/phase23/gate.json sha256 3C6B514E79B5DB1F4EE41D02A4944E4C427D297468E0D5CD14B74D842DD87669
- **Verdict:** FAIL; gating failures: putrajaya_test/select(audioRunning, audioNodesCreated, screenshotsOk), putrajaya_test/direct-url(screenshotsOk)
- **bridge-drive:** PASS [none]
- **BLOCKED-ENV:** ampang/perf (frameP95WithinCeiling; intervalP95Ms 33.4 > limit 18.48; control metro/perf-control failed its own ceiling in the same session)
- **No weakening:** BRIDGE_MIN_SPAN 0.8, 8 m dwell band, perf ceiling untouched since c40afac (see 23-BASELINE.json).

## Next action

Harness fix authorized for this record's gating failures: `putrajaya_test/select` [`audioRunning`, `audioNodesCreated`, `screenshotsOk`] and `putrajaya_test/direct-url` [`screenshotsOk`] (both load-sensitive blank-frame/audio markers; `putrajaya_test/bridge-drive` PASSed this run). Start from `22-04B-NOTE.md` + `22-GATE-EVIDENCE.md` §10. PROOF-03 stays open: the fix needs its own plan and source changes, followed by a re-certified full-matrix run (never re-run until green; no threshold, dwell band, marker or perf ceiling may be weakened).

## Re-certification (2026-12-13)

- **Decision:** fix
- **Decided by:** the developer on 2026-12-13 (relayed by the orchestrator session)
- **Verbatim answer:** fix — "Authorize another harness fix"
- **Prior certification sha256:** 619715da9d1b506ae53069aa4f3a8486341a4c23d6e114a2b86a49adb54c8476
- **New gate record:** builds/verify-artifacts/phase23/gate-after-fix.json sha256 BCED4C18CCCC5590E90D362740DF761447D003F1E1BB8BA4DFC4156C69FD0B5F
- **Verdict:** FAIL; gating failures: putrajaya_test/bridge-drive(bridgeCrossed)
- **Gating failures:** putrajaya_test/bridge-drive [bridgeCrossed] (59,163 ms) — the only red gating row; the two hardened rows putrajaya_test/select and putrajaya_test/direct-url are PASS
- **bridge-drive:** FAIL [bridgeCrossed]
- **BLOCKED-ENV:** ampang/perf (frameP95WithinCeiling; intervalP95Ms 33.4 > limit 18.48; control metro/perf-control failed its own ceiling in the same session)
- **No weakening:** BRIDGE_MIN_SPAN 0.8, 8 m dwell band, perf ceiling untouched since c40afac (see 23-BASELINE.json)
- **Evidence:** .planning/phases/23-certify-gate-row-close-proof-03/23-GATE-EVIDENCE-AFTER-FIX.md (row table, deltas vs the first record and the Phase 22 record, hardening evidence)

## Next action

Harness fix authorized for the new record's only red gating row `putrajaya_test/bridge-drive` [`bridgeCrossed`]: start from `23-GATE-EVIDENCE-AFTER-FIX.md` section 7 (what the hardening proved and what it did not), `22-04B-NOTE.md` and `22-GATE-EVIDENCE.md` §10 (the bridge dwell/alignment history). PROOF-03 stays open: the record is never re-run until green and no threshold, dwell band, marker or perf ceiling may be weakened.
