---
phase: 23-certify-gate-row-close-proof-03
reviewed: 2026-12-13T13:27:50Z
depth: standard
files_reviewed: 7
files_reviewed_list:
  - toolkit/lib/evidence-policy.js
  - toolkit/lib/verify.js
  - toolkit/lib/drive-route.js
  - tools/check-verify-hardening.js
  - tools/check-drive-route.js
  - tools/run-verify-gate.js
  - tools/replay-bridge-approach.js
findings:
  blocker: 0
  warning: 5
  total: 5
status: issues_found
---

# Phase 23: Code Review Report

**Reviewed:** 2026-12-13T13:27:50Z
**Depth:** standard
**Files Reviewed:** 7
**Status:** issues_found

## Summary

Phase 23 hardened the evidence-capture rows (bounded retries for screenshots/audio in
`putrajaya_test/select` and `putrajaya_test/direct-url`) and the bridge-drive entry
(gated dwell start, staged approach governor, wide-aim steering). I reviewed the six
phase commits (`e797548`, `abe4c9f`, `406b095`, `6f79943`, `30a436a`, `1739c95`) against
the current file state, ran the three pure self-checks (`check-drive-route`,
`check-verify-hardening`, `run-verify-gate --self-check` - all PASS), the replay tool on
the recorded probe, and re-hashed the bound artifacts.

No blocker was found: the retry policy re-evaluates the gate's own predicates and cannot
manufacture a pass (proven by the negative fixture); `BRIDGE_MIN_SPAN` (0.8), the 8 m
dwell band (2 call sites), `DWELL_ALIGN`, the `bridgeCrossed` expression and the perf
ceiling are unchanged; the two records hash exactly to their certified values
(`3C6B51…87669`, `BCED4C…0B5F`), the prior-certification hash chain in
`23-CERTIFICATION.md` reconstructs correctly (sha256 of the trimmed prior file states),
and the protected baselines (`active.json f7e1cf74…`, perf ceiling `2ffa7553…`, last
commit `c40afac`) still match `23-BASELINE.json`. The five warnings below are a latent
config-coupling trap in the entry gate, one unguarded probe dereference, one silent
mis-scope in the new replay tool, a missing negative fixture for the new gate row, and
the still-red bridge-drive row that was accepted in writing.

## Warnings

### W-01: Entry-gate configuration is duplicated instead of derived

**File:** `toolkit/lib/verify.js:2149` (with `toolkit/lib/drive-route.js:580-614`)
**Issue:** The harness keeps a 3-deep trailing window with a hard-coded literal
(`while (recentLaterals.length > 3) recentLaterals.shift();`) while the rule it feeds is
configured by `DWELL_ENTRY.minInBandStreak` (currently 3). If that constant is tuned
upward, the window can never satisfy the streak, the dwell can never start, and
`bridge-drive` becomes a guaranteed failure with no code change to point at. The same
plumbing gap exists in the pure layer: `dwellEntryHold` spreads `opts` into `cfg` but the
streak band is read directly from `DWELL_ALIGN.maxLateralM`, and `dwellAlignDecision`
calls `dwellEntryHold(recent, { alongTrackM })` without forwarding its own `opts`, so a
documented override (e.g. `minInBandStreak`) is silently ignored.
**Fix:**
```js
// verify.js
while (recentLaterals.length > DWELL_ENTRY.minInBandStreak) recentLaterals.shift();
// drive-route.js
const entry = dwellEntryHold(input.entry.recent, { ...opts, alongTrackM: input.entry.alongTrackM });
```

### W-02: Unguarded `probe.dwellAlign.entry` dereference can throw instead of reporting an honest gap

**File:** `toolkit/lib/verify.js:2434`
**Issue:** `probe.dwellAlign` is initialized only when `deckFrame(...)` returns non-null
(verify.js:2004-2031), but the new diagnostics line runs for every bridge row whose
`bridgeCrossed` marker is false and reads `probe.dwellAlign.entry` unconditionally. A
degenerate bridge edge (traversal points identical, so `deckFrame` returns null) makes
the row throw a `TypeError` instead of producing the intended honest-gap diagnostics -
the exact failure style this project's harness is built to avoid. The neighbouring
`alignNote` and `probe.dwell` reads are all short-circuit guarded; this one is not.
**Fix:**
```js
const diagEntry = probe.dwellAlign ? probe.dwellAlign.entry : null;
```

### W-03: Replay tool silently mis-scopes when `deckStartIdx` is absent from an artifact

**File:** `tools/replay-bridge-approach.js:65`
**Issue:** `if (s.waypoint < probe.deckStartIdx) continue;` - when an older or partial
probe artifact has no `deckStartIdx`, `s.waypoint < undefined` is always false, so every
sample (including the whole pre-deck approach) is treated as a deck row. The tool then
prints plausible-looking `firstInBandT`, `firstEntryHoldT` and `minLateralTighteningM`
values computed from the wrong window - a measurement tool that silently answers the
wrong question, which is worse than failing. The artifact used today has the field, so
this is latent.
**Fix:**
```js
if (!Number.isFinite(probe.deckStartIdx)) throw new Error('probe has no deckStartIdx: cannot scope deck rows');
```

### W-04: `bridge-drive` is still red in the certified record (accepted in writing, not fixed)

**File:** `builds/verify-artifacts/phase23/gate-after-fix.json` (`putrajaya_test/bridge-drive` FAIL [`bridgeCrossed`], 59,163 ms) - source: `toolkit/lib/verify.js` dwell entry
**Issue:** The bound record's only red gating row is the bridge drive: the dwell never
started under full-matrix load. Four fix cycles (23-04 through 23-06) produced no green
record; the latest standalone run (`bridge-fix4-run1`) also failed with align 7/12, t 0.04,
lateral 8.64 m, span 0, windowSamples 0. The developer certified acceptance (ROADMAP Phase 23
SC1), and PROOF-03 is closed on that basis. As a reviewer I record that the acceptance is a
project decision, not evidence the entry convergence works: the underlying defect (the
approach cannot settle inside the 0.15 deck-start window under load) remains open, and the
bound record predates the 23-04..23-06 harness changes, so none of this phase's bridge code
is exercised by the certified record.
**Fix:** No re-run is authorized by the record. If the row is ever to be green, the next
step is a diagnosed, offline-feasible entry change (the replay tool is the right instrument),
not another threshold change - and it must be proven by a new full-matrix record, never by
re-running until green.

### W-05: New gate row has no negative fixture in the gate's own `--self-check`

**File:** `tools/run-verify-gate.js:126` (row) vs `tools/run-verify-gate.js:262-299` (`rowNegativeFixtures`)
**Issue:** The established Phase 22 pattern (stated in the self-check's own comment: "for
each new check row, expectJson must ACCEPT the row's clean document and REJECT a copy with
ONE named marker flipped") is not applied to the new `check/verify-hardening` row. Its
`expectJson` names two case clauses (`retry-always-blank-exhausts`,
`audio-node-never-created`), but nothing at the gate layer proves those clauses can fail -
`--self-check` still reports PASS with the row absent from `rowNegativeFixtures`. The row's
own `--self-check` proves the underlying mutations, so this is a guard-layer gap, not a
hole in today's behavior.
**Fix:** Add a `rowNegativeFixtures` entry:
```js
{
  id: 'check/verify-hardening',
  marker: 'retry-always-blank-exhausts',
  pass:     { ok: true,  verdict: 'PASS', cases: { 'retry-always-blank-exhausts': { pass: true }, 'audio-node-never-created': { pass: true } } },
  negative: { ok: false, verdict: 'FAIL', cases: { 'retry-always-blank-exhausts': { pass: false }, 'audio-node-never-created': { pass: true } } },
}
```

---

## Measured evidence (not findings)

- `node tools/check-drive-route.js --self-check` → PASS (48 cases), exit 0.
- `node tools/check-verify-hardening.js --self-check` → PASS (11 cases), exit 0.
- `node tools/run-verify-gate.js --self-check` → PASS (gating, classify and 6 row negatives), exit 0.
- `node tools/replay-bridge-approach.js builds/18-drive-route/bridge.json` → runs clean; on the
  current (mutable, gitignored) artifact it reports `minLateralTighteningM 0.64` and
  `projectedSpanFromFirstFeasibleStart 0.8867`, while the 23-06 comments cite 0.55 m / 0.8705
  from the earlier run-2 artifact - the artifact was overwritten by later runs, so those
  numbers are not reproducible from the present file. The source code makes no claim that
  depends on it.
- sha256 `builds/verify-artifacts/phase23/gate.json` = `3C6B514E…2DD87669` (matches certification).
- sha256 `builds/verify-artifacts/phase23/gate-after-fix.json` = `BCED4C18…69FD0B5F` (matches certification).
- sha256 `assets-src/perf/perf-ceiling.json` = `2FFA7553…8469468A` (matches `23-BASELINE.json`; last commit `c40afac`).
- sha256 `mods/putrajaya_test/extract/active.json` = `F7E1CF74…A9ABE301` (matches `23-BASELINE.json`).
- `BRIDGE_MIN_SPAN` 0.8, `DWELL_ALIGN { maxT: 0.15, maxLateralM: 8, maxHeadingDeg: 40, maxAttempts: 12 }`,
  8 m dwell band at both `dwellSpan` call sites - all unchanged.
- No hardcoded secrets, debug artifacts, `TODO`/`FIXME` or dangerous functions in the changed files.

---

_Reviewed: 2026-12-13T13:27:50Z_
_Reviewer: OpenCode (gsd-code-reviewer)_
_Depth: standard_
