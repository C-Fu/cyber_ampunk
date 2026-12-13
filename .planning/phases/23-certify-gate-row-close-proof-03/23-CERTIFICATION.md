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
