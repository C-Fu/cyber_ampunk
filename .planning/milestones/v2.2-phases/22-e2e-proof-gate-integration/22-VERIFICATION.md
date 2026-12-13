---
phase: 22-e2e-proof-gate-integration
verified: 2026-12-10T17:15:32Z
status: gaps_found
score: 22/23 must-haves verified
overrides_applied: 0
gaps:
  - truth: "SC3 (second half): every existing gate row stays green"
    status: failed
    reason: "The official gate record (builds/verify-artifacts/phase22/gate.json = run 1 of 3, verdict FAIL) has putrajaya_test/bridge-drive FAIL (bridgeCrossed) in all three full-matrix runs, plus two perf rows BLOCKED-ENV (machine state). The standalone row PASSes (29800 ms) and the post-fix/alignment-gate standalone runs PASS 3/3 (spans 0.90/0.94/0.95), but the full matrix was never re-run after the alignment gate, so the row is not certified green. No marker, ceiling or predicate was weakened - verified: BRIDGE_MIN_SPAN still 0.8, dwell band still 8 m, perf ceiling untouched since Phase 13."
    artifacts:
      - path: "builds/verify-artifacts/phase22/gate.json"
        issue: "run 1 (official record): putrajaya_test/bridge-drive FAIL[bridgeCrossed]; ampang/perf + putrajaya_test/perf BLOCKED-ENV[frameP95WithinCeiling]; metro/perf-control FAIL (control, never gates)"
      - path: "builds/verify-artifacts/phase22/gate-run2.json"
        issue: "same bridge-drive FAIL; ampang/perf BLOCKED-ENV; control FAIL"
      - path: "builds/verify-artifacts/phase22/gate-run3.json"
        issue: "same bridge-drive FAIL; ampang/perf BLOCKED-ENV; control FAIL"
      - path: "builds/verify-artifacts/phase22/gate-postfix.json"
        issue: "post-fix full matrix: bridge-drive still FAIL (dwell span 0.47 per the evidence doc), plus 3 additional load-sensitive rows that passed in runs 1-3"
    missing:
      - "A full-matrix run on an idle machine with the row green, or an explicit acceptance of the recorded flake by the developer (Escalation Gate decision), or a further harness fix - the record must then be re-certified, not re-run until green"
      - "Intel-adapter perf PASS remains BLOCKED-ENV (no hardware) - carried, with the exact command recorded"
audit_acknowledged:
  milestone: v2.2
  at: 2026-12-13
  status: gaps_found
---

# Phase 22: E2E Proof & Gate Integration Verification Report

**Phase Goal:** One fresh location is proven through the whole flow in-phase, and the milestone's new checks are real gate rows that fail for the right reason.
**Verified:** 2026-12-10T17:15:32Z
**Status:** gaps_found
**Re-verification:** No - initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | **SC1** - `check-create-ui` is a gate row: create page references exactly `nominatim.openstreetmap.org` + the ODbL attribution URL, and the bbox-math mirror self-check catches a lat/lon swap, degrees-vs-metres and a missing square-bounds consequence | ✓ VERIFIED | Row `check/create-ui` PASS (my run 173 ms) + `check/create-ui-selfcheck` PASS (123 ms); self-check has `network-allowlist-self-check` and `bbox-math-self-check` true; `tools/check-create-ui.js` lines 656-666 assert swapped lat/lon does NOT match, degrees-only box does NOT match, `squareSpan` = max(w,h); mutation fixtures include `swapped-axes wrapper`, `degrees-only bbox`, `squareSpan returning w`. Host scan of `create.html`/`create.js`: only `nominatim.openstreetmap.org`, `www.openstreetmap.org` (attribution), `localhost` |
| 2 | **SC2** - `check-jobs` is a gate row: validation negatives (traversal, world-name incl. Windows reserved, argv injection, wrong Origin/Host, oversized body), serve-contract probes, cancel kills the tree | ✓ VERIFIED | Row `check/jobs` PASS (my run 15702 ms) + `check/jobs-selfcheck` PASS (176 ms). Run verdict sections all pass: `httpNegatives` "37 hostile rows pinned (403/415/413/400)" (source rows include `world traversal ../x`, `world reserved con`, `pin traversal ../x`, `pin reserved con`, foreign/wrong-port Host and Origin, missing Origin); `jobsOff` (404/404/200); `bindRefusal`; `templateAssertions` (frozen argv, shell:false); `cancelTreeKill` "grandchild 24072 alive before, absent after"; `putrajayaUntouched` 57 files byte-identical. Self-check has 13 cases incl. `validator-accepts-traversal`, `guard-ignores-origin`, `argv-forwards-body` |
| 3 | **SC3a** - one fresh location runs the full flow in-phase: pick -> job -> census -> viewer shows it -> deploy -> game boots and drives on `builds/creation` | ✓ VERIFIED | `22-E2E.json` (committed artifact): job `ffc05eae...` pin `2026-12-09T225622Z__pbf` (fresh), POST body read back `{kind:world, world:putrajaya_test, center:[3.1478,101.6937], bbox:[800,800]}`; census DOM Buildings 476 / Roads 932 == status; viewer `__viewerReady.pin` == job pin with counts 476/932/9 == manifest; deploy `data-state=deployed` with tree hashes == census outputs; boot PASS 9867 ms, drive PASS 24117 ms on builds/creation. Re-evaluated now: `node tools/check-creation-e2e.js --from-artifacts` -> `ok:true, verdict PASS, 12/12 markers, problems []` |
| 4 | **SC3b** - Putrajaya pin pointer and hard-locked gate hashes unchanged | ✓ VERIFIED | Recomputed `mods/putrajaya_test/extract/active.json` sha256 = `f7e1cf74...abe301` == the hash of record (22-E2E.json before/after, 21-05); last commit touching it is `4cc5038` (Phase 15); 22-E2E.json records 57 -> 57 files, firstChange null, unchanged true |
| 5 | **SC3c** - every existing gate row stays green | ✗ FAILED | Official record run 1: `putrajaya_test/bridge-drive` FAIL[bridgeCrossed] (also runs 2 and 3; post-fix matrix FAIL). Perf rows BLOCKED-ENV. See gap. The row PASSes standalone (`bridge-drive-subset.json` PASS 29800 ms) and post-fix standalone 3/3 (spans 0.94/0.88/0.82, then 0.90/0.94/0.95 after the alignment gate), but the full matrix was not re-run after the alignment gate - not certified |
| 6 | **SC4** - stage-progress evidence from a real job run recorded as a multi-stage timeline artifact (re-scoped 2026-12-10 with sign-off) | ✓ VERIFIED | `22-PROGRESS.json`: pollIntervalMs 2000, 36 samples every ~2 s, stageTransitions bake(0 ms) -> generate(52245 ms) -> done(70327 ms), final elapsed 68694 ms, plus fallback full-window job 7 samples / 12009 ms; `22-E2E.json` records `multiMinute:false`, `multiMinuteRequired:false`, measured durations and the re-scope reason; `--from-artifacts` accepts the contract (`stages:[bake,generate,done]`, problems []) |
| 7 | check-jobs prints ONE JSON line in both modes (gate last-line parse) | ✓ VERIFIED | My run output was a single parseable JSON line (parsed with node after stripping the PowerShell BOM) |
| 8 | Six new row ids exist exactly once; the 35 pre-existing ids keep order and spelling | ✓ VERIFIED | `--self-check` registry `{unique:true, newRowsPresent:true}`; `--list-rows` shows 43 rows with the original ids in their original order and the six new rows appended |
| 9 | Gate `--self-check` accepts each new row's clean document and rejects a one-marker-flipped copy (right-reason negative) | ✓ VERIFIED | `rowNegatives` 6/6 `pass:true` (`passAccepted:true, negativeRejected:true` for markers network-allowlist, bbox-math-self-check, httpNegatives, validator-accepts-traversal, wiresVisualOnly, wires-empty) |
| 10 | An `ok:false` document is a row FAIL even when the script exited 0 | ✓ VERIFIED | Row predicate is the parsed JSON (`expectJson`), never the exit code; `rowNegatives` negative docs are rejected while the process exits 0; classify cases `evidence-fail-never-reclassified` etc. pass |
| 11 | `creation/browser-smoke` is a gate row whose expectJson names the smoke markers, not merely `j.ok` | ✓ VERIFIED | `tools/run-verify-gate.js` line 127: predicate ANDs `j.ok` with all eleven `j.markers.*===true` |
| 12 | Create `#map` has a MEASURED height > 0 and the probe is proven live (display:none reads 0 through the same function) | ✓ VERIFIED | Row `creation/browser-smoke` PASS in my run (8975 ms) with markers `createMapPaneHeightPositive` + `heightProbeLive` required by the predicate; 22-02 records 805/0/805 px |
| 13 | The only non-loopback host on the create page is nominatim.openstreetmap.org (search actually triggered, blocked), with interception proven live | ✓ VERIFIED | Predicate requires `nominatimAttempted`, `createNetworkOnlyNominatim`, `interceptionLive` - all true in the PASSing row; host scan confirms no other external host in the page source |
| 14 | Viewer renders base + compare with measured heights > 0 and unchecking hides table/pane and removes the second map | ✓ VERIFIED | Predicate requires `viewerLoaded`, `viewerMapPaneHeightPositive`, `viewerCompareOn`, `viewerComparePaneHeightPositive`, `viewerCompareOff` - all true in the PASSing row |
| 15 | One fresh 800x800 m job at Merdeka through the real create page UI reaches done with a pin that did not exist before | ✓ VERIFIED | `22-E2E.json` postBody/freshPin + job done; recorded screenshots are gitignored run evidence and no longer on disk, the measurement record is committed |
| 16 | Census DOM matches status; viewer pin == job pin with counts == manifest | ✓ VERIFIED | 22-E2E.json `censusMatchesStatus:true`, `viewer.countsMatch:true`; re-checked by `--from-artifacts` |
| 17 | Deploy assembles builds/creation from the job's world dir (map.json identity) and shows the launch hint | ✓ VERIFIED | 22-E2E.json `identityMatch:true` (three tree hashes == census outputs), launch hint `node toolkit/index.js serve builds/creation --port 8765` -> `?map=putrajaya_test`. Note: builds/creation is a mutable derived tree re-deployed by later gate runs, so the current hash differs - the identity proof is the point-in-time artifact |
| 18 | The game boots and drives on builds/creation | ✓ VERIFIED | 22-E2E.json boot PASS 9867 ms (`mapNameMatches`, `mapPathMatches`, `shellHandedOff`, `metroLogPresent`) and drive PASS 24117 ms (`hudSpeedDelta`, `audioRunning`) |
| 19 | 22-PROGRESS.json holds the 2 s timeline (>=3 stages incl. generate, elapsed ms, fallback when under threshold); 22-E2E.json the full record | ✓ VERIFIED | See truth 6 |
| 20 | `creation/e2e` is OPT-IN: skipped by default, enabled by `--e2e` | ✓ VERIFIED | `--only creation/e2e` without `--e2e` errors exit 2 "matched no row"; row has `e2e:true` and exists in `--list-rows`; `package.json` `verify:gate:e2e` |
| 21 | Capture 333/333 stays green and no ceiling was re-recorded or weakened | ✓ VERIFIED | `node tools/check-capture.js` -> `checked 333 / matched 333`, `RESULT: unmutated`; `assets-src/perf/perf-ceiling.json` last touched Phase 13 (`c40afac`) |
| 22 | 22-VALIDATION.md is signed from the gate artifact; `nyquist_compliant` true only if no row is blocked; wave_0 complete; no pending marker | ✓ VERIFIED | `status: signed`, `wave_0_complete: true`, `nyquist_compliant: false` with the honest reason ("not satisfiable: the official record carries 2 BLOCKED-ENV perf rows and 1 flaky drive-route row"); runtime 828242 ms matches gate.json |
| 23 | 22-GATE-EVIDENCE.md carries verdict+command, full row table, E2E/progress refs, Putrajaya hash evidence, blocked-env list, unprovable-here commands, SC1-4 status | ✓ VERIFIED | Read in full: sections 1-10 present; row table = 42 rows matching gate-run1.json; non-PASS classification quotes failedMarkers; retry disclosures (runs 1-3, subset, post-fix, alignment pass) are all recorded, none presented as the only run |

**Score:** 22/23 truths verified (SC3 is split into its three verifiable parts; 22-04's "full matrix exits 0" truth is folded into SC3c - it is the same failure)

### Required Artifacts

| Artifact | Expected | Status | Details |
| -------- | ----------- | ------ | ------- |
| `tools/run-verify-gate.js` | six check rows + browser-smoke + opt-in e2e, rowNegatives, registry | ✓ VERIFIED | Rows present at lines 116-133; self-check ok |
| `tools/check-jobs.js` | one-line JSON verdicts | ✓ VERIFIED | Single line observed in both modes |
| `tools/check-creation-smoke.js` | measured CDP smoke | ✓ VERIFIED | Row PASS 8975 ms (mine) / 9001 ms (record) |
| `tools/check-creation-e2e.js` | CDP E2E + self-check + --from-artifacts | ✓ VERIFIED | `--from-artifacts` PASS 12/12 |
| `22-E2E.json` | machine E2E record | ✓ VERIFIED | Full record: job, census, viewer, deploy hashes, boot/drive, Putrajaya hashes, markers, measured durations |
| `22-PROGRESS.json` | stage-progress timeline | ✓ VERIFIED | 2 s samples, transitions with elapsed ms, fallback timeline |
| `22-E2E.md` | human record | ✓ VERIFIED | Rendered excerpt consistent with the JSON |
| `22-GATE-EVIDENCE.md` | milestone-closing evidence record | ✓ VERIFIED | Complete, honest retry disclosure |
| `22-VALIDATION.md` | signed validation strategy | ✓ VERIFIED | Signed from run 1; nyquist false with reason |
| `builds/verify-artifacts/phase22/gate.json` | official gate document | ✓ VERIFIED (exists, FAIL verdict) | Byte-identical to gate-run1.json (checked) |
| `22-04B-NOTE.md` | post-fix + alignment record | ✓ VERIFIED | Spans, tolerances, verdict "certification remains blocked on an idle machine" |

### Key Link Verification

| From | To | Via | Status | Details |
| ---- | --- | --- | ------ | ------- |
| gate row expectJson | the marker each check's self-check proves producible | rowNegatives in the gate self-check | ✓ WIRED | 6/6 pass |
| bridge `bridgeCrossed` marker | 0.8 span over the 8 m band | `dwellCrossed(dwellSpan(...,8))` | ✓ WIRED, unchanged | Pre-fix `close.span >= 0.8 && closeFast >= 2` (8 m); post-fix `BRIDGE_MIN_SPAN = 0.8`, `dwellSpan(..., nearM = 8)`, entry->exit; DWELL_ALIGN lateral 8 m / heading 40 deg |
| E2E deploy identity | builds/creation map.json | sha256 vs census outputs | ✓ WIRED at run time | Recorded equal; current tree re-deployed later (derived tree) |
| progress poller | GET /__jobs/<id> | 2 s sampling -> 22-PROGRESS.json | ✓ WIRED | 36 samples, monotonic |
| Putrajaya pin | active.json | hash before/after | ✓ WIRED | Recomputed identical |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
| -------- | ------------- | ------ | ------------------ | ------ |
| `creation/browser-smoke` | measured pane heights | `getBoundingClientRect` on the real panes, live mutation control | Yes (805 px, 0 under display:none, 805 restored) | ✓ FLOWING |
| `creation/browser-smoke` | network request lists | real triggered Nominatim search + injected liveness probe | Yes (non-vacuous) | ✓ FLOWING |
| `22-E2E.json` | job/census/viewer/deploy/boot markers | the product's own surfaces during a real run | Yes (re-evaluated 12/12 by `--from-artifacts`) | ✓ FLOWING |
| `22-PROGRESS.json` | stage samples | real `GET /__jobs/<id>` every 2 s | Yes (36 samples, 2 transitions + final) | ✓ FLOWING |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
| -------- | ------- | ------ | ------ |
| Gate self-check | `node tools/run-verify-gate.js --self-check` | `ok:true`, rowNegatives 6/6, registry `{unique:true,newRowsPresent:true}` | ✓ PASS |
| Six creation rows | `--only check/create-ui` / `check/jobs` / `check/handoff` (pairs) | create-ui PASS 173/123 ms; jobs PASS 15702/176 ms; handoff PASS 34944/219 ms | ✓ PASS |
| Browser smoke | `--only creation/browser-smoke` | PASS 8975 ms | ✓ PASS |
| E2E artifact contract | `node tools/check-creation-e2e.js --from-artifacts` | PASS, 12/12 markers, problems [] | ✓ PASS |
| Drive-route helpers | `node tools/check-drive-route.js --self-check` | `ok:true`, 32 cases, 19 mutants, all pass | ✓ PASS |
| Capture baseline | `node tools/check-capture.js` | `checked 333 / matched 333`, `RESULT: unmutated` | ✓ PASS |
| Putrajaya pointer | `Get-FileHash mods/putrajaya_test/extract/active.json` | `f7e1cf74...abe301` == hash of record | ✓ PASS |
| Opt-in row default | `--only creation/e2e` (no `--e2e`) | exit 2 "matched no row" | ✓ PASS |
| Full matrix | not run (13+ min, instructed not to) | - | ? SKIP (official record inspected instead) |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
| ----------- | ---------- | ----------- | ------ | -------- |
| PROOF-01 | 22-01 | create-ui gate row + bbox-math mirror self-check | ✓ SATISFIED | Truths 1, 9 |
| PROOF-02 | 22-01 | jobs gate row: negatives, serve contract, cancel tree-kill | ✓ SATISFIED | Truth 2 |
| PROOF-03 | 22-02, 22-03, 22-04 | fresh-location E2E, Putrajaya unchanged, existing rows green | ✗ BLOCKED (partially) | E2E + hashes verified (truths 3, 4, 15-18); "existing rows stay green" FAILED (truth 5) |
| PROOF-04 | 22-03, 22-04 | multi-stage progress timeline artifact (re-scoped) | ✓ SATISFIED | Truth 6 |

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| ---- | ---- | ------- | -------- | ------ |
| `builds/verify-artifacts/phase22/gate.log` | - | `gate.log`'s mtime (11:01) matches run 3, not the official run 1 - the unqualified log name is misleading | ℹ️ Info | The official record is gate-run1.json = gate.json (verified byte-identical); the log is gitignored evidence |
| `22-GATE-EVIDENCE.md` | §3, §10 | The exact bridge spans (0.35/0.56/0.40, 0.47) are quoted from run output but not stored in the gate JSON artifacts (rows carry only failedMarkers) | ℹ️ Info | The FAIL + marker are artifact-verified; the span numbers are doc-quoted only |
| `toolkit/lib/verify.js`, `toolkit/lib/drive-route.js` | - | No weakened threshold/band/marker found | ℹ️ Info | 0.8 threshold, 8 m band, bridgeCrossed marker all intact; ceiling untouched since Phase 13 |

No TODO/FIXME/placeholder or empty-implementation stubs were found in the Phase 22 files.

### Human Verification Required

The perf BLOCKED-ENV and bridge-drive items are recorded for the milestone audit; the manual-only items from 22-VALIDATION.md stay open:

1. **Bridge-drive certification** - run `node tools/run-verify-gate.js --out builds/verify-artifacts/phase22/gate-idle.json` on an idle machine, or accept the recorded flake.
2. **Intel-adapter perf PASS** - `node toolkit/index.js verify builds/putrajaya_test --scenario perf --map-name putrajaya_test --ceiling assets-src/perf/perf-ceiling.json` on Intel-Gen9 hardware.
3. **Synced-camera jitter feel / live Nominatim** - `node toolkit/index.js serve builds/creation --port 8765` then the viewer with Compare + Sync on, and one real-network search on the create page.

### Gaps Summary

The phase's goal is achieved: one fresh Merdeka location was proven end-to-end through the product path in-phase (12/12 markers, re-evaluated today), and the seven new gate rows are real rows that fail for the right reason (rowNegatives 6/6, browser smoke measured-not-declared). PROOF-01, PROOF-02 and PROOF-04 (re-scoped, signed) are satisfied; Putrajaya is byte-untouched.

One roadmap criterion is NOT met: SC3's clause "every existing gate row stays green". The official record is FAIL because `putrajaya_test/bridge-drive` misses `bridgeCrossed` in all three full runs (it passes standalone), and the two perf rows are BLOCKED-ENV machine state. A post-fix and an alignment-gate pass improved the standalone proof (3/3 PASS, spans 0.90/0.94/0.95, tolerances recorded, 19 mutants caught) but the full matrix was not re-run, so certification remains open. No threshold, band, marker or ceiling was weakened. This needs a developer decision (Escalation Gate): certify on an idle machine, accept the recorded flake, or continue the harness fix.

---

_Verified: 2026-12-10T17:15:32Z_
_Verifier: OpenCode (gsd-verifier)_
