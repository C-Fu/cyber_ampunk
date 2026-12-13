# Phase 23: Certify Gate Row & Close PROOF-03 - Context

**Gathered:** 2026-12-13
**Status:** Ready for planning

<domain>
## Phase Boundary

The full gate matrix is certified green (or the recorded bridge-drive flake is explicitly accepted with developer sign-off), so PROOF-03's "existing rows stay green" clause is closed and the v2.2 milestone audit's only gap is resolved. Requirements: PROOF-03.

This phase produces ONE official full-matrix gate record at `builds/verify-artifacts/phase23/gate.json`, classifies every non-PASS row honestly, records the protected baselines (Putrajaya pointer `f7e1cf74…abe301`, capture 333/333, perf ceiling `c40afac`, `BRIDGE_MIN_SPAN` 0.8, 8 m dwell band), obtains the developer's explicit certification decision, and closes PROOF-03 only when that decision authorizes it. It never weakens a threshold, dwell band, marker or perf ceiling and never re-runs until green.

</domain>

<decisions>
## Implementation Decisions

### The Official Record & Machine State
- Exactly ONE official full-matrix run → `builds/verify-artifacts/phase23/gate.json` (+ `gate.log`); never re-run until green. Standalone row diagnostics are allowed only under different filenames and never supersede the record.
- The default 42-row matrix is the record; the opt-in `creation/e2e` row is NOT included (the E2E was already proven in Phase 22).
- The idle-machine precondition is a blocking confirmation from the developer before the ~15 min run.
- The `builds/` artifact is gitignored: its sha256 is recorded in the evidence doc and bound into the certification. No copy is committed to the phase dir.

### Classification, Certification & Closure
- A red gating row is recorded and classified honestly; no re-run to chase green.
- Perf rows that are BLOCKED-ENV stay BLOCKED-ENV with the exact Intel-Gen9 command carried; never counted as PASS.
- The certification decision (certify as recorded / harness fix / one documented re-run) is the developer's explicit answer at the checkpoint; the executor never defaults it, even in yolo mode.
- On certify: update PROOF-03's checkbox and traceability row plus a `22-GATE-EVIDENCE.md` addendum only. Other stale REQUIREMENTS bookkeeping is out of scope.
- If not certified: PROOF-03 stays open, the next action is written, and the evidence is untouched.

### OpenCode's Discretion
- Exact wording/formatting of the evidence and certification documents, the row-table generation command, and how the delta-vs-Phase-22 section is laid out.

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `tools/run-verify-gate.js` — row registry, `--only`, `--list-rows`, `--self-check`, `--out`, gating rule (a row gates when its verdict is neither PASS nor a recorded BLOCKED-ENV and it is not a control row; `metro/perf-control` never gates).
- `toolkit/lib/drive-route.js` — `BRIDGE_MIN_SPAN = 0.8`, `DWELL_ALIGN { maxT: 0.15, maxLateralM: 8, maxHeadingDeg: 40, maxAttempts: 12 }`.
- `toolkit/lib/verify.js` — two 8 m dwell-band call sites: `dwellSpan(probe.samples, loaded.traversal.points, 8)`.
- `assets-src/perf/perf-ceiling.json` — per-adapter ceiling, last commit `c40afac`, untouched since Phase 13.
- Prior gate artifacts and evidence: `builds/verify-artifacts/phase22/gate.json`, `.planning/phases/22-e2e-proof-gate-integration/22-GATE-EVIDENCE.md`, `22-04B-NOTE.md`.

### Established Patterns
- Measured-not-declared gates: every marker fails for the right reason on a fixture; BLOCKED-ENV is recorded, never converted to PASS.
- Hash-identity evidence for "nothing else changed" claims (Putrajaya pointer/tree, capture 333/333).
- The official record is the first run; later runs never supersede it.
- Evidence documents are generated from artifacts (sha256-bound), never hand-written tables.

### Integration Points
- `.planning/REQUIREMENTS.md` (PROOF-03 checkbox + traceability), `.planning/phases/22-e2e-proof-gate-integration/22-GATE-EVIDENCE.md` (append-only addendum), `.planning/v2.2-MILESTONE-AUDIT.md` (the gap this phase closes), and the milestone lifecycle (audit → complete → cleanup) that follows.

</code_context>

<specifics>
## Specific Ideas

- The record must be provably derived from the artifact: row table generated programmatically between `ROWTABLE` markers, artifact sha256 quoted in the evidence and the certification.
- The bridge-drive row is the crux: it passes standalone (post-alignment spans 0.90/0.94/0.95) but missed `bridgeCrossed` under full-matrix load. Its outcome in this record decides whether certification is an accepted-flake sign-off or a clean green.
- Never re-baseline the perf ceiling or lower the 0.8 span threshold.

</specifics>

<deferred>
## Deferred Ideas

- None — discussion stayed within phase scope.

</deferred>
