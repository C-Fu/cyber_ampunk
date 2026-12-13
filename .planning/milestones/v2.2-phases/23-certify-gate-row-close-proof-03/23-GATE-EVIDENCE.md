# Phase 23 Gate Evidence

**Plan:** 23-01 (PROOF-03)
**Date:** 2026-12-13
**Artifact:** `builds/verify-artifacts/phase23/gate.json` (gitignored; bound by sha256 below)
**Log:** `builds/verify-artifacts/phase23/gate.log`

## 1. Record

| Field | Value |
|---|---|
| Verdict | **FAIL** |
| Exit code | 1 (a FAIL verdict is data, not an error — the matrix was not re-run) |
| Wall time | 1,096,080 ms (≈18 min 16 s; started 2026-12-13T11:50:15+08:00, finished 2026-12-13T12:08:32+08:00) |
| `durationMs` (in artifact) | 1,094,309 |
| Command | `node tools/run-verify-gate.js --out builds/verify-artifacts/phase23/gate.json` |
| Timestamp | 2026-12-13T03:50:15Z → 2026-12-13T04:08:32Z |
| Artifact sha256 | `3C6B514E79B5DB1F4EE41D02A4944E4C427D297468E0D5CD14B74D842DD87669` |

## 2. Machine state

- **Idle confirmation:** the developer confirmed the machine idle on 2026-12-13 (game and other browsers closed, no heavy apps) at the blocking checkpoint before the run. The `.planning/STATE.md` bookkeeping drift present at baseline time was accepted as orchestrator-owned phase-start bookkeeping.
- **Node:** v26.13.1 on win32.
- **Adapter (`perf.gpu.key` from `builds/18-gate/perf-putrajaya.json`, written by this run's perf row):** `nvidia|ampere|` (vendor `nvidia`, architecture `ampere`, identified true).

## 3. Row table

Generated programmatically from `gate.json`:

<!-- ROWTABLE:START -->
| Row | Verdict | Duration (ms) | Failed markers |
|---|---|---|---|
| ampang/title | PASS | 13932 | - |
| ampang/select | PASS | 15195 | - |
| ampang/direct-url | PASS | 24792 | - |
| ampang/walk | PASS | 15726 | - |
| ampang/drive | PASS | 28001 | - |
| ampang/perf | BLOCKED-ENV | 75147 | frameP95WithinCeiling |
| metro/boot | PASS | 6486 | - |
| metro/walk | PASS | 14297 | - |
| metro/drive | PASS | 27556 | - |
| metro/direct-url | PASS | 15692 | - |
| serve-contract/serve-contract | PASS | 426 | - |
| putrajaya_test/title | PASS | 7805 | - |
| putrajaya_test/select | FAIL | 14843 | audioRunning, audioNodesCreated, screenshotsOk |
| putrajaya_test/direct-url | FAIL | 11120 | screenshotsOk |
| putrajaya_test/boot | PASS | 27650 | - |
| putrajaya_test/walk | PASS | 24107 | - |
| putrajaya_test/drive | PASS | 37402 | - |
| putrajaya_test/bridge-drive | PASS | 78864 | - |
| putrajaya_test/roundabout-drive | PASS | 138180 | - |
| putrajaya_test/drive-stop | PASS | 39159 | - |
| putrajaya_test/perf | PASS | 71084 | - |
| metro/perf-control | FAIL | 69135 | frameP95WithinCeiling |
| check/putrajaya-world | PASS | 34168 | - |
| check/viewer | PASS | 602 | - |
| check/viewer-smoke | PASS | 9649 | - |
| check/bake-final-pin | PASS | 11858 | - |
| check/spawn-road | PASS | 143 | - |
| check/drive-route-helpers | PASS | 205 | - |
| check/putrajaya-world-selfcheck | PASS | 76854 | - |
| check/geo-mirror | PASS | 2732 | - |
| check/wrong-tree-binding | PASS | 1397 | - |
| check/parity | PASS | 611 | - |
| check/reproducibility | PASS | 24666 | - |
| check/capture | PASS | 1480 | - |
| check/perf-mechanism | PASS | 1344 | - |
| check/create-ui | PASS | 623 | - |
| check/create-ui-selfcheck | PASS | 217 | - |
| check/jobs | PASS | 32542 | - |
| check/jobs-selfcheck | PASS | 776 | - |
| check/handoff | PASS | 56259 | - |
| check/handoff-selfcheck | PASS | 119 | - |
| creation/browser-smoke | PASS | 10998 | - |
<!-- ROWTABLE:END -->

## 4. Gating failures

Gating rows (verdict neither `PASS` nor a recorded `BLOCKED-ENV`, not a control row):

### `putrajaya_test/select` — FAIL [`audioRunning`, `audioNodesCreated`, `screenshotsOk`]

Matching lines from `gate.log` (decoded; the raw log is UTF-16LE and shows `→`/`—` mojibake as `ΓåÆ`/`ΓÇö`):

```
[gate] putrajaya_test/select → FAIL (audioRunning, audioNodesCreated, screenshotsOk)
marker failed: audioRunning — AudioContext states ["running"] runningSeen [true] nodes {"worklet":0,"bufferSource":0,"oscillator":0,"constantSource":0} (instances true)
marker failed: audioNodesCreated — counts {"worklet":0,"bufferSource":0,"oscillator":0,"constantSource":0}
builds\verify-artifacts\run-1797134093557\select.png: 3643 bytes < 5000
```

### `putrajaya_test/direct-url` — FAIL [`screenshotsOk`]

```
[gate] putrajaya_test/direct-url → FAIL (screenshotsOk)
builds\verify-artifacts\run-1797134113426\direct-putrajaya_test.png: 3561 bytes < 5000
```

Note: `metro/perf-control` also FAILed [`frameP95WithinCeiling`], but it is a control row and never gates; it is the machine-state signal that classified `ampang/perf` as `BLOCKED-ENV` (section 5).

## 5. BLOCKED-ENV rows

### `ampang/perf` — BLOCKED-ENV [`frameP95WithinCeiling`]

```
"failedMarkers": ["marker failed: frameP95WithinCeiling — intervalP95Ms 33.4 > limit 18.48"]
"reason": "machine state: the pristine metro control fails its own recorded ceiling in the same session"
```

`putrajaya_test/perf` PASSed this run; `metro/perf-control` (control, never gates) FAILed its own recorded ceiling in the same session.

**Carried Intel-Gen9 leg (exact command, never re-baseline a ceiling):**

```
node toolkit/index.js verify builds/putrajaya_test --scenario perf --map-name putrajaya_test --ceiling assets-src/perf/perf-ceiling.json
```

## 6. Protected baselines

Recorded before the run in `23-BASELINE.json` and re-checked after it (all unchanged):

| Baseline | Value |
|---|---|
| Putrajaya pointer `mods/putrajaya_test/extract/active.json` sha256 | `f7e1cf7496e5d19207769a6ef332f1887f96ea4a6b3af784e8a0b38ca9abe301` |
| Capture | 333 / 333 (unmutated) |
| Perf ceiling `assets-src/perf/perf-ceiling.json` sha256 | `2ffa75530c3fbb0a11a9be0d91afeb76e64b30f54a57de5dedc6bf988469468a` |
| Perf ceiling last commit | `c40afac` |
| `BRIDGE_MIN_SPAN` | 0.8 |
| 8 m dwell band | `dwellSpan(probe.samples, loaded.traversal.points, 8)` at 2 call sites |
| `DWELL_ALIGN` | `{ maxT: 0.15, maxLateralM: 8, maxHeadingDeg: 40, maxAttempts: 12 }` |

`git status --porcelain toolkit/lib/verify.js toolkit/lib/drive-route.js assets-src/perf/perf-ceiling.json` is empty after the run. Nothing was weakened.

## 7. bridge-drive detail

| Field | Value |
|---|---|
| `putrajaya_test/bridge-drive` | **PASS** |
| Duration | 78,864 ms |
| Failed markers | none |

Dwell-span lines: **none present in `gate.log`** for this run (the row passed and the gate does not print spans). No span numbers are quoted here because none were recorded in the artifact or log.

## 8. Delta vs the Phase 22 official record (`builds/verify-artifacts/phase22/gate.json`)

| Row | Phase 22 | Phase 23 |
|---|---|---|
| `putrajaya_test/select` | PASS | FAIL |
| `putrajaya_test/direct-url` | PASS | FAIL |
| `putrajaya_test/bridge-drive` | FAIL | **PASS** |
| `putrajaya_test/perf` | BLOCKED-ENV | **PASS** |

Overall verdict: FAIL in both records. The bridge-drive flake did not reproduce in this run; two different `putrajaya_test` rows went red instead.

## 9. Re-run statement

Exactly one full-matrix run was made for this record. The log contains exactly one `run-verify-gate.js --out` invocation; no `--only` diagnostic run was made.
