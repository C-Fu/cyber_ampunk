# Deferred Items — Phase 17

Out-of-scope discoveries logged during execution (not fixed here).

## 2026-12-07 (17-05)

### `check-putrajaya-world.js` decisionRecord section fails on the BLOCKED-ENV addendum

- **Found during:** the per-commit regression run of `node tools/check-putrajaya-world.js` after the 17-05 `--pin` change.
- **Evidence:** `{"check":"decisionRecord","message":"decisionRecord: criterion row without PASS/FAIL/PENDING-EVIDENCE: - Perf: BLOCKED-ENV - first run measured intervalP95Ms 33.4 > 18.48 limit (ratio 1.81, adapter `nvid…"}`; all other 13 sections pass (`ampangHashes`, `ampangRerender`, `schemaBounds`, `determinism`, `spawn`, `counts`, `paintSolidity`, `shellStatic`, `spliceRoundTrip`, `allowlistScan`, `gen01Literals`, `buildings`, `clearance`).
- **Cause:** commit `3d5d19a` (orchestrator addendum) reclassified the Perf row in `17-SHAPE-DECISION.md` to `BLOCKED-ENV`, which the decision-record parser does not accept as a criterion token.
- **Why not fixed here:** 17-SHAPE-DECISION.md is owned by the orchestrator addendum, and the failure predates this plan; the executor scope is the 17-05 plan files.
- **Suggested resolution:** either give the addendum row a PASS/FAIL/PENDING-EVIDENCE token (e.g. append the measured FAIL of the first run as the criterion verdict plus a BLOCKED-ENV annotation), or teach the parser that `BLOCKED-ENV` is a valid verdict with a mandatory measured-evidence suffix. The ceiling itself must stay untouched.
  status: acknowledged
