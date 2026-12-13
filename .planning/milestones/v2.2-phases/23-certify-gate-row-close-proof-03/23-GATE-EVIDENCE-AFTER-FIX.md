# Phase 23 Gate Evidence After Fix

**Plan:** 23-03 (PROOF-03 gap closure, harness hardening)
**Date:** 2026-12-13
**Artifact:** `builds/verify-artifacts/phase23/gate-after-fix.json` (gitignored; bound by sha256 below)
**Log:** `builds/verify-artifacts/phase23/gate-after-fix.log`

## 1. Record

| Field | Value |
|---|---|
| Verdict | **FAIL** |
| Exit code | 1 (a FAIL verdict is data, not an error — the matrix was not re-run) |
| Wall time | 896,178 ms (≈14 min 56 s; log created 2026-12-13T13:21:35.679+08:00, last write 2026-12-13T13:36:31.857+08:00) |
| `durationMs` (in artifact) | 895,472 |
| Command | `node tools/run-verify-gate.js --out builds/verify-artifacts/phase23/gate-after-fix.json` |
| Timestamp | 2026-12-13T05:21:35Z → 2026-12-13T05:36:31Z |
| Artifact sha256 | `BCED4C18CCCC5590E90D362740DF761447D003F1E1BB8BA4DFC4156C69FD0B5F` |

The first official record `builds/verify-artifacts/phase23/gate.json` is byte-unchanged: sha256 `3C6B514E79B5DB1F4EE41D02A4944E4C427D297468E0D5CD14B74D842DD87669`, re-hashed after this run.

## 2. Machine state

- **Idle confirmation:** the developer confirmed the machine idle on 2026-12-13 at the blocking checkpoint before any run (heavy apps closed; the checkpoint had listed the top CPU consumers). No other work was started during the runs.
- **Node:** v26.13.1 on win32.
- **Adapter (`perf.gpu.key` from `builds/18-gate/perf-putrajaya.json`, written by this run's perf row):** `nvidia|ampere|` (vendor `nvidia`, architecture `ampere`, identified true).

## 3. Row table

Generated programmatically from `gate-after-fix.json`:

<!-- ROWTABLE:START -->
| Row | Verdict | Duration (ms) | Failed markers |
|---|---|---|---|
| ampang/title | PASS | 6948 | - |
| ampang/select | PASS | 16400 | - |
| ampang/direct-url | PASS | 27388 | - |
| ampang/walk | PASS | 19342 | - |
| ampang/drive | PASS | 29030 | - |
| ampang/perf | BLOCKED-ENV | 64144 | frameP95WithinCeiling |
| metro/boot | PASS | 5880 | - |
| metro/walk | PASS | 14532 | - |
| metro/drive | PASS | 29765 | - |
| metro/direct-url | PASS | 13265 | - |
| serve-contract/serve-contract | PASS | 270 | - |
| putrajaya_test/title | PASS | 6547 | - |
| putrajaya_test/select | PASS | 13422 | - |
| putrajaya_test/direct-url | PASS | 11943 | - |
| putrajaya_test/boot | PASS | 5402 | - |
| putrajaya_test/walk | PASS | 18470 | - |
| putrajaya_test/drive | PASS | 27341 | - |
| putrajaya_test/bridge-drive | FAIL | 59163 | bridgeCrossed |
| putrajaya_test/roundabout-drive | PASS | 145894 | - |
| putrajaya_test/drive-stop | PASS | 44651 | - |
| putrajaya_test/perf | PASS | 60525 | - |
| metro/perf-control | FAIL | 67201 | frameP95WithinCeiling |
| check/putrajaya-world | PASS | 21573 | - |
| check/viewer | PASS | 864 | - |
| check/viewer-smoke | PASS | 9151 | - |
| check/bake-final-pin | PASS | 6821 | - |
| check/spawn-road | PASS | 169 | - |
| check/drive-route-helpers | PASS | 222 | - |
| check/putrajaya-world-selfcheck | PASS | 41939 | - |
| check/geo-mirror | PASS | 218 | - |
| check/wrong-tree-binding | PASS | 355 | - |
| check/parity | PASS | 289 | - |
| check/reproducibility | PASS | 6639 | - |
| check/capture | PASS | 396 | - |
| check/perf-mechanism | PASS | 362 | - |
| check/create-ui | PASS | 297 | - |
| check/create-ui-selfcheck | PASS | 102 | - |
| check/jobs | PASS | 15658 | - |
| check/jobs-selfcheck | PASS | 136 | - |
| check/handoff | PASS | 44403 | - |
| check/handoff-selfcheck | PASS | 120 | - |
| check/verify-hardening | PASS | 69 | - |
| creation/browser-smoke | PASS | 9719 | - |
<!-- ROWTABLE:END -->

## 4. Gating failures

Gating rows (verdict neither `PASS` nor a recorded `BLOCKED-ENV`, not a control row):

### `putrajaya_test/bridge-drive` — FAIL [`bridgeCrossed`]

Matching lines from `gate-after-fix.log` (decoded; the raw log is UTF-16LE and shows `→`/`—` mojibake as `ΓåÆ`/`ΓÇö`):

```
[gate] putrajaya_test/bridge-drive …
[gate] putrajaya_test/bridge-drive → FAIL (bridgeCrossed)
marker failed: bridgeCrossed
```

This is the known bridge-drive flake (dwell span under full-matrix load) that ROADMAP Phase 23 SC1 authorizes accepting in writing with the developer's sign-off. It passed standalone in the Phase 23 first record and failed here; no re-run is made.

The two rows this plan hardened are **green in this record**: `putrajaya_test/select` PASS 13,422 ms and `putrajaya_test/direct-url` PASS 11,943 ms (they were FAIL in `gate.json`).

Note: `metro/perf-control` also FAILed [`frameP95WithinCeiling`] (intervalP95Ms 33.3 > limit 18.48), but it is a control row and never gates; it is the machine-state signal that classified `ampang/perf` as `BLOCKED-ENV` (section 5).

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

Re-checked after the runs (all unchanged from `23-BASELINE.json`):

| Baseline | Value |
|---|---|
| Putrajaya pointer `mods/putrajaya_test/extract/active.json` sha256 | `f7e1cf7496e5d19207769a6ef332f1887f96ea4a6b3af784e8a0b38ca9abe301` |
| Capture | 333 / 333 (unmutated) |
| Perf ceiling `assets-src/perf/perf-ceiling.json` sha256 | `2ffa75530c3fbb0a11a9be0d91afeb76e64b30f54a57de5dedc6bf988469468a` |
| Perf ceiling last commit | `c40afac` |
| `BRIDGE_MIN_SPAN` | 0.8 |
| 8 m dwell band | `dwellSpan(probe.samples, loaded.traversal.points, 8)` at 2 call sites |
| `DWELL_ALIGN` | `{ maxT: 0.15, maxLateralM: 8, maxHeadingDeg: 40, maxAttempts: 12 }` |

`git status --porcelain toolkit/lib/drive-route.js assets-src/perf/perf-ceiling.json` is empty after the runs. Nothing was weakened.

## 7. Hardening evidence (standalone diagnostics)

The two `--only` diagnostics are separate artifacts that never supersede the record:

| Artifact | Row | Verdict | Duration (ms) | Screenshot |
|---|---|---|---|---|
| `builds/verify-artifacts/phase23/select-after-fix.json` | `putrajaya_test/select` | **PASS** | 22570 | `run-1797139201769/select.png` 293,209 bytes, pngMagic true |
| `builds/verify-artifacts/phase23/direct-url-after-fix.json` | `putrajaya_test/direct-url` | **PASS** | 16671 | `run-1797139266599/direct-putrajaya_test.png` 293,578 bytes, pngMagic true |

For comparison, the red record's frames were 3,643 and 3,561 bytes.

**Poll bounds (from `toolkit/lib/verify.js`):** audio poll `deadlineMs 30000`, `intervalMs 500`, `maxAttempts 60`; evidence frame `deadlineMs 20000`, `intervalMs 1000`, `maxAttempts 20`.

**Honest limit of the artifact:** the gate row document carries the row verdict, duration and final screenshot only — verify's probe counters (`audioPoll`, `evidenceFrame`) are runtime data and are not serialized into the JSON. What the artifacts do prove: a PASS row means every audio marker evaluated true on the final read, i.e. the poll was **satisfied, not exhausted** (`retryEvidence` never reports satisfied from exhaustion, and `audioEvidenceOk` is the exact marker conjunction); and `screenshotsOk` PASS means the final captured frame was accepted by the gate's own predicate (`isEvidenceFrame`: PNG magic AND ≥ 5000 bytes), i.e. `evidenceFrame.exhausted` was false with `bytes` ≥ 5000.

## 8. Delta vs the first record and vs the Phase 22 record

Computed row-by-row with a Node one-liner.

**vs `builds/verify-artifacts/phase23/gate.json` (the first official record, 42 rows → 43 rows):**

| Row | gate.json | gate-after-fix.json |
|---|---|---|
| `putrajaya_test/select` | FAIL | **PASS** |
| `putrajaya_test/direct-url` | FAIL | **PASS** |
| `putrajaya_test/bridge-drive` | PASS | **FAIL** |
| `check/verify-hardening` | (absent) | **PASS** |

**vs the Phase 22 official record `builds/verify-artifacts/phase22/gate.json`:**

| Row | Phase 22 | gate-after-fix.json |
|---|---|---|
| `putrajaya_test/perf` | BLOCKED-ENV | **PASS** |
| `check/verify-hardening` | (absent) | **PASS** |

Overall verdict: FAIL in the first Phase 23 record and in this one (different red rows); the two rows this plan fixed are green under full-matrix load, and the bridge-drive row is red again.

## 9. Re-run statement

Exactly one full-matrix run was made into `gate-after-fix.json`: the log contains exactly one `run-verify-gate.js --out` invocation of the matrix. Two `--only` diagnostics were run BEFORE it (`putrajaya_test/select` and `putrajaya_test/direct-url`, artifacts named in section 7); they are declared **non-superseding** and are not part of the record. The matrix was not re-run for any reason and will not be re-run until green.
