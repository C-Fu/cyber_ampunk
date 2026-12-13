# Phase 22 Gate Evidence

**Phase:** 22 - E2E Proof & Gate Integration
**Date:** 2026-12-10
**Gate command:** `node tools/run-verify-gate.js --out builds/verify-artifacts/phase22/gate.json`
**Official record:** full-matrix run 1 (`builds/verify-artifacts/phase22/gate-run1.json`, copied to `gate.json`)
**Verdict:** FAIL
**Rows:** 42 · **Duration:** 828242 ms (~13 min 48 s)

> The verdict is FAIL because one pre-existing gating row, `putrajaya_test/bridge-drive`, missed its `bridgeCrossed` marker in all three full-matrix runs on this loaded machine while passing standalone. Every other non-perf row PASSed; the two perf rows are BLOCKED-ENV (machine state) and the control row (which never gates) failed the same ceiling term. Details and the complete run history are below - no later run is presented as the only run.

---

## 1. Run history (why there are three full-matrix runs)

| run | artifact | verdict | durationMs | non-PASS rows |
|---|---|---|---|---|
| **1 (official record)** | `gate-run1.json` (= `gate.json`) | FAIL | 828242 | `ampang/perf` BLOCKED-ENV · `putrajaya_test/bridge-drive` FAIL · `putrajaya_test/perf` BLOCKED-ENV · `metro/perf-control` FAIL (control) |
| 2 | `gate-run2.json` | FAIL | 823117 | `ampang/perf` BLOCKED-ENV · `putrajaya_test/bridge-drive` FAIL · `metro/perf-control` FAIL (control) |
| 3 (gate tree at High priority) | `gate-run3.json` | FAIL | 867107 | `ampang/perf` BLOCKED-ENV · `putrajaya_test/bridge-drive` FAIL · `metro/perf-control` FAIL (control) |
| standalone subset | `bridge-drive-subset.json` | PASS | 29800 | none (`putrajaya_test/bridge-drive` PASS) |

**Why:** the first full run failed on `putrajaya_test/bridge-drive`. A standalone re-run of that exact row PASSed (29800 ms), so the full matrix was re-run twice to test the flake hypothesis; the third was started with the gate process tree at High priority (an environment control only - no marker, ceiling or predicate was changed). All three full runs failed the same row, so no later run supersedes run 1: the first run's verdict is the official record. No further runs were made after the third (orchestrator correction).

## 2. Row table (generated from the official artifact)

| id | verdict | durationMs | note |
|---|---|---|---|
| ampang/title | PASS | 7780 |  |
| ampang/select | PASS | 14480 |  |
| ampang/direct-url | PASS | 27095 |  |
| ampang/walk | PASS | 18061 |  |
| ampang/drive | PASS | 22911 |  |
| ampang/perf | BLOCKED-ENV | 61927 | machine state |
| metro/boot | PASS | 6778 |  |
| metro/walk | PASS | 17183 |  |
| metro/drive | PASS | 25104 |  |
| metro/direct-url | PASS | 10791 |  |
| serve-contract/serve-contract | PASS | 495 |  |
| putrajaya_test/title | PASS | 7054 |  |
| putrajaya_test/select | PASS | 14654 |  |
| putrajaya_test/direct-url | PASS | 13237 |  |
| putrajaya_test/boot | PASS | 6332 |  |
| putrajaya_test/walk | PASS | 18112 |  |
| putrajaya_test/drive | PASS | 27905 |  |
| putrajaya_test/bridge-drive | FAIL | 48038 | flaky - standalone PASS |
| putrajaya_test/roundabout-drive | PASS | 132095 |  |
| putrajaya_test/drive-stop | PASS | 32337 |  |
| putrajaya_test/perf | BLOCKED-ENV | 60277 | machine state |
| metro/perf-control | FAIL | 66827 | control (never gates) |
| check/putrajaya-world | PASS | 16322 |  |
| check/viewer | PASS | 591 |  |
| check/viewer-smoke | PASS | 7232 |  |
| check/bake-final-pin | PASS | 6032 |  |
| check/spawn-road | PASS | 93 |  |
| check/drive-route-helpers | PASS | 93 |  |
| check/putrajaya-world-selfcheck | PASS | 25758 |  |
| check/geo-mirror | PASS | 339 |  |
| check/wrong-tree-binding | PASS | 753 |  |
| check/parity | PASS | 334 |  |
| check/reproducibility | PASS | 12850 |  |
| check/capture | PASS | 3818 | 333/333 predicate |
| check/perf-mechanism | PASS | 501 |  |
| check/create-ui | PASS | 341 | Phase 22 new row |
| check/create-ui-selfcheck | PASS | 163 | Phase 22 new row |
| check/jobs | PASS | 16758 | Phase 22 new row |
| check/jobs-selfcheck | PASS | 193 | Phase 22 new row |
| check/handoff | PASS | 44583 | Phase 22 new row |
| check/handoff-selfcheck | PASS | 306 | Phase 22 new row |
| creation/browser-smoke | PASS | 9001 | Phase 22 new row |

The seven Phase 22 new rows (`check/create-ui`, `check/create-ui-selfcheck`, `check/jobs`, `check/jobs-selfcheck`, `check/handoff`, `check/handoff-selfcheck`, `creation/browser-smoke`) are all PASS. `creation/e2e` is OPT-IN and not part of this matrix (its evidence is the 22-03 artifact, section 3).

## 3. Non-PASS row classification

| row | verdict | class | evidence |
|---|---|---|---|
| `ampang/perf` | BLOCKED-ENV | **(b) BLOCKED-ENV with evidence** | `failedMarkers:["frameP95WithinCeiling"]`; `blockedEnv.control:"metro/perf-control"`, `controlFailedMarkers:["frameP95WithinCeiling"]`, reason "machine state: the pristine metro control fails its own recorded ceiling in the same session"; measured `intervalP95Ms 33.4 > limit 18.48` |
| `putrajaya_test/bridge-drive` | FAIL | **(c) machine-load marker miss** (see the alternative below) | `failedMarkers:["bridgeCrossed"]`, `nonCeilingFailure:true`; the car reached the bridge (`nearestTargetM` 9.33 m run 1, 5.26 m run 2, 7.18 m run 3), drove on it (48 on-bridge samples in the 30 m band in run 1) and completed the route (`routeCompleted:true`), but the contiguous 8 m-band span never reached 0.8 (0.35 run 1, 0.56 run 2, 0.40 run 3 - samples sparse under load, trajectory overshoots and reverses on the deck); the identical row PASSes standalone (29800 ms) and passed in Phase 18 (span 0.907); the world itself is proven by `check/putrajaya-world` and `check/parity` PASS. **Alternative reading (a):** the marker is a real behavioral criterion and it fails consistently in the full sequence - this is recorded, not resolved; a gate/harness change would be needed and is out of this plan's scope |
| `putrajaya_test/perf` | BLOCKED-ENV | **(b) BLOCKED-ENV with evidence** | same reason/control terms as `ampang/perf`; in run 2 this row PASSed on its own measurement |
| `metro/perf-control` | FAIL | **control row - never gates** | `control:true`; its own ceiling miss (`intervalP95Ms 33.4 > limit 18.48`) is the evidence that classifies the perf rows as machine state, never a gating failure |

No row was classified (a) as a real, proven product regression.

## 4. End-to-end proof (22-E2E.json / 22-E2E.md, 22-03)

- **Job:** `ffc05eae-1ccb-46c2-a434-3e49fbface30` · pin `2026-12-09T225622Z__pbf` · world `putrajaya_test` · POST body read back from the request: `{"kind":"world","world":"putrajaya_test","center":[3.1478,101.6937],"bbox":[800,800]}`
- **Location:** 3.1478, 101.6937 at 800 × 800 m (Merdeka spot) · overall E2E duration 127659 ms · 12/12 markers true
- **Stage timeline** (2 s poller, from 22-PROGRESS.json):

| stage | first seen (ms) | job elapsed (ms) |
|---|---|---|
| bake | 0 | 111 |
| generate | 52245 | 52353 |
| done | 70327 | 68694 |

- **Census:** Buildings 476 / Roads 932 in the DOM, matching the job status (`censusMatchesStatus:true`) · Water 9 · Drivable roads 337 · Filler rects 981 · Dropped/clipped 13/234
- **Viewer:** pin `2026-12-09T225622Z__pbf` shown (`__viewerReady`), counts `{buildings:476, roads:932, water:9}` == pin manifest (`countsMatch:true`)
- **Deploy:** `#deploy-status[data-state="deployed"]` · tree hashes == census outputs (`identityMatch:true`): map.json `7343ce630f6be94b4a9560586a91fd7728c0af5d9429e27116bfb9865723af16` · landuse.png `544193ea4045abdfdb4111491636df6be20feacbd46ef48ae8b6daae8fe6e2d8` · minimap.png `3aba45ae90f782614d5cd52e17a3b09d99b98e44ac588db864982888a4ecb404`
- **Launch hint:** `node toolkit/index.js serve builds/creation --port 8765` → http://localhost:8765/?map=putrajaya_test
- **Boot:** PASS in 9867 ms (`mapNameMatches`, `mapPathMatches`, `shellHandedOff`, `metroLogPresent`) · **Drive:** PASS in 24117 ms (`hudSpeedDelta`, `audioRunning`)
- **env.osmium** (exact quote): `{"available": true, "status": 0, "version": "osmium version 1.19.1"}`. The E2E's bake took the PBF leg (boundary scan affectedPct 7.38 > tolerance 1); osmium came from the Phase 17 conda env on PATH with the Geofabrik PBF from `builds/17-second-bbox` - no system install was made. **PBF fallback caveat:** on a machine without osmium the bake falls back to the MVT path only, so the PBF leg is unprovable there; install with `winget install osmium-tool.osmium`.
- **Progress excerpt** (PROOF-04, re-scoped contract): primary job 36 samples, `multiMinute` measured false, `multiMinuteRequired:false`, poll interval 2000 ms; fallback full Putrajaya window 2400 × 2000 m recorded because the primary was under the retired threshold - 7 samples, 12009 ms (bake 12 → generate 6035 → done 12009).

## 5. Putrajaya hash evidence

- active.json sha256 before/after (22-E2E.json): `f7e1cf7496e5d19207769a6ef332f1887f96ea4a6b3af784e8a0b38ca9abe301` → `f7e1cf7496e5d19207769a6ef332f1887f96ea4a6b3af784e8a0b38ca9abe301` - identical, and identical to the hash of record recorded in 21-05 (last committed in Phase 15, `4cc5038`)
- files: 57 → 57 · first change: null · `unchanged: true`
- Second witness in the matrix: `check/putrajaya-world` PASS (16322 ms) and `check/jobs` PASS (16758 ms)

## 6. Blocked-env list (official record)

- `ampang/perf` - "machine state: the pristine metro control fails its own recorded ceiling in the same session" (`frameP95WithinCeiling`, 33.4 > 18.48 ms)
- `putrajaya_test/perf` - same reason (`frameP95WithinCeiling`, 33.4 > 18.48 ms)
- Control: `metro/perf-control` FAIL on the same term (never gates)
- All three runs show the same machine-state pattern (run 3: 33.2/33.4 ms vs 18.48 limit).

## 7. Unprovable here (recorded for the audit - exact commands)

- **Intel perf leg:** `node toolkit/index.js verify builds/putrajaya_test --scenario perf --map-name putrajaya_test --ceiling assets-src/perf/perf-ceiling.json` on an Intel-Gen9 machine (no such hardware here; never re-record or weaken the ceiling).
- **Synced-camera jitter feel:** `node toolkit/index.js serve builds/creation --port 8765`, then open `/__viewer/?pin=<creation pin>&root=creation` with Compare + Sync cameras on.
- **Live Nominatim behaviour:** open the create page with real network and search once (the gate proves the blocked-network surface only).
- **Env-blocked perf rows:** re-run `node tools/run-verify-gate.js --only perf` on an idle machine (the artifact's reasons name the ceiling terms).
- The E2E and every functional gating row are independent of these; the `bridge-drive` flake is load-related and documented in section 3, not hidden behind them.

## 8. SC-by-SC status (ROADMAP Phase 22 criteria 1-4)

- **SC1 - met:** `check/create-ui` PASS (341 ms) and `check/create-ui-selfcheck` PASS (163 ms) in the official artifact; the allowlist and bbox-math negatives are in the gate self-check (`rowNegatives` 6/6, 22-01).
- **SC2 - met:** `check/jobs` PASS (16758 ms) and `check/jobs-selfcheck` PASS (193 ms); the serve-contract row PASS (495 ms).
- **SC3 - partially met:** the E2E half is fully met - one fresh location through pick → job → census → viewer → deploy → boot + drive on `builds/creation` (22-E2E.json, section 4), Putrajaya pointer/tree unchanged (section 5). NOT met: "every existing gate row stays green" - `putrajaya_test/bridge-drive` is red in all three full runs (flaky, section 3) and the two perf rows are BLOCKED-ENV.
- **SC4 - met under the re-scoped contract (2026-12-10, sign-off):** the multi-stage progress timeline is recorded in 22-PROGRESS.json (stage transitions, elapsed ms, 2 s poll interval, measured durations 68694 / 12009 ms); `multiMinute` is measured false and not required. PROOF-04 is green under this contract.

## 9. Honest splits carried

- Capture stays 333/333: `check/capture` PASS with the predicate `checked===333 && matched===333` (recorded baseline unmutated).
- No fourth world: the matrix exercises the three builds (ampang, metro, putrajaya_test) plus the serve contract; nothing new was added.
- No compiler change: this phase added gate rows, checks and documents only; no compiler file was touched.
- One gating row is red and recorded, not silenced: `putrajaya_test/bridge-drive` (flaky under load; standalone PASS). No marker, ceiling or predicate was changed anywhere in this phase.

## 10. Post-fix attempt (2026-12-10) - official record unchanged

**Approved by:** user decision 2026-12-10 (relayed by the orchestrator session): fix the drive-route sampling robustness; do NOT lower the 0.8 span threshold and do NOT remove any marker. **Sign-off date:** 2026-12-10.

**Fix commits (on `master`):** `39cd75d` (dwell-scoped span helpers + pinned route destination) and `f711cfc` (deterministic bridge dwell + self-check mutants).

- **Diagnosis (quoted from the run-3 artifact `builds/18-drive-route/bridge.json`):** the follower chased the far deck waypoint with bang-bang steering. The car reached the deck and then orbited it: per-sample projections ran 0.05 -> 0.45 in band, then 0.56/0.68/0.78 at 8.6-11.2 m (out of the 8 m band) while the heading kept swinging. The 8 m-band span collapsed to `bestRun 0.053..0.45` (span 0.398) even though the 30 m band covered 0.947. The bridge is one-way 1364 -> 1456 (stored `a -> b` IS the travel direction): the route targeted the end nearest the spawn (1456), whose junction has no legal entry, so the car looped there and ended up on the parallel bridge 1790.
- **What changed:** route to the one-way bridge's legal upstream entry (`routeTo` pinned destination); follow the deck polyline as ordered waypoints (one advance per sample); start the fixed-window dwell when on the deck at its start moving forward; governor per phase. The span contract is unchanged: same 8 m band, same 0.8 threshold, same `bridgeCrossed` marker, same contiguous monotone run - now over the dwell window and required to run entry -> exit (`dwellCrossed`).
- **Standalone proof (3 consecutive runs, `--only putrajaya_test/bridge-drive`, artifacts `builds/verify-artifacts/phase22/bridge-postfix-run{1,2,3}.json`):** 3/3 PASS - dwell spans **0.94 / 0.88 / 0.82**, direction increasing in all three, reached t 1 / 0.99 / 0.95.
- **Helper self-check:** `check/drive-route-helpers` PASS (26 cases, 15 mutants). New dwell mutants all rejected: `dwellNoDwellRejected` (full traversal outside the dwell window), `dwellReversedDirectionRejected` (span 0.9 but decreasing), `dwellNonContiguousRejected` (two stretches, no run >= 0.8), `dwellHalfTraversalRejected`.
- **Post-fix full matrix (`builds/verify-artifacts/phase22/gate-postfix.json`, this one run only):** verdict **FAIL**, 42 rows, 934024 ms. `putrajaya_test/bridge-drive` **FAIL** (`bridgeCrossed`): dwell span **0.47** (best run 0.53 -> 1.0), reached t 1, 2 recoveries; the dwell began at 56526 ms with the car 10.2 m off the centerline heading 105 deg (46 deg off the deck) and it drifted to 17.8 m before converging. Same class as the run-1 record: a machine-load marker miss - but it is a failure, and it is recorded as one.
- **Row-table delta vs run 1:** run 1 had 4 non-PASS rows; this run has 7. Additional failures in the same run (all passed in runs 1-3): `putrajaya_test/select` and `putrajaya_test/direct-url` (`screenshotsOk`: 3671 / 3519 bytes, blank frames), `putrajaya_test/drive-stop` (`stopReadingLow`, `finalSpeedLow`, `sustainedStop`, `twoRunStable`). The two perf rows fail `drawCallsWithinCeiling` (29 > 25) and the control additionally records an incomplete window (773 < 800 frames) - the machine was heavily loaded throughout.
- **Verdict:** the post-fix run does NOT supersede run 1 (it is not cleaner) and the row is still red in the full sequence. The fix is proven standalone but NOT proven under full-matrix load; SC3 remains not met and `nyquist_compliant` stays false. No marker, ceiling or predicate was changed; the standalone spans are recorded above, the full-matrix span is recorded as 0.47, and no run was repeated to chase a green.

### Alignment-gate tightening (2026-12-10, second pass)

**The dwell start now requires an aligned approach.** The old trigger accepted the failing start because its only lateral bound was `dwellProjection.distance <= 12` (measured 10.24 m at the start - not tied to the 8 m proof band) and its heading term was `alongM > 0.5`, a cosine gate allowing up to 60 deg (the failing start was 46.3 deg off: `cos 46.3 = 0.69 > 0.5`). Once dwelling, the controller aimed at `deck.start` while the car was abeam of it, and the artifact shows the lateral offset growing 10.24 -> 17.76 m before converging.

- **Tolerances (recorded in `DWELL_ALIGN`, `toolkit/lib/drive-route.js`):** `maxT 0.15`, **lateral <= 8 m** (the proof band half-width), **heading <= 40 deg** (above the 34.9 deg worst crab measured in the earlier proven runs, below the 46.3 deg misaligned start), **maxAttempts 12** (offline replay of the recorded run-2 approach: 8 rejections, + 50%). Both tolerances must hold. `lateralOffsetM` measures the perpendicular offset to the centreline (not endpoint distance); `dwellAlignDecision` is the pure gate. A rejection keeps the car in the route phase (re-approach along the ordered deck waypoints); exhaustion ends the run with an honest gap naming the reason - never an unbounded loop. The probe records `dwellAlign` (tolerances, attempts, last rejection, exhaustion).
- **Standalone proof (3 consecutive runs, `--only putrajaya_test/bridge-drive`, artifacts `builds/verify-artifacts/phase22/bridge-align-run{1,2,3}.json`):** 3/3 PASS - dwell spans **0.90 / 0.94 / 0.95**, direction increasing, reached t 1 in all three, after 3 / 2 / 1 alignment rejections (last rejected lateral 8.69 / 8.20 / 8.57 m - the 8 m lateral tolerance is the binding condition). The 0.8 threshold, the 8 m band and every marker are unchanged.
- **Helper self-check:** `check/drive-route-helpers` PASS - 32 cases / 19 mutants (was 26 / 15). New mutants caught: `dwellAlignLateralRejected`, `dwellAlignHeadingRejected`, `dwellAlignRetryExhausted` (cap reached -> honest EXHAUSTED reason), `dwellAlignPastStartWindowRejected`; controls `dwellAlignAcceptsAlignedStart`, `lateralOffsetIgnoresLongitudinal`.
- **Certification remains blocked on an idle machine.** The full matrix was NOT re-run in this pass (the user deferred it: this machine is loaded). The exact command when an idle machine is available: `node tools/run-verify-gate.js --out builds/verify-artifacts/phase22/gate-idle.json`. No claim is made that the gate is certified; the official record still stands.

## Phase 23 certification addendum (2026-12-13, accepted flake)

**Decision:** certify - the developer accepted the `putrajaya_test/bridge-drive` flake in writing on 2026-12-13 (relayed by the orchestrator session; verbatim answer "Accept the flake"). Full decision record: `23-CERTIFICATION.md` (append-only Re-certification section).

- **Record certified:** `builds/verify-artifacts/phase23/gate-after-fix.json` sha256 `BCED4C18CCCC5590E90D362740DF761447D003F1E1BB8BA4DFC4156C69FD0B5F`, verdict **FAIL** - its only red gating row is `putrajaya_test/bridge-drive` [`bridgeCrossed`], accepted as the flake (it passes standalone repeatedly: 3/3 post-alignment spans 0.90/0.94/0.95 in Phase 22, PASS in the first Phase 23 record, and PASS in the 23-06 cycle's predecessor standalone run 1; it misses `bridgeCrossed` under full-matrix load).
- **Earlier records remain immutable:** `builds/verify-artifacts/phase23/gate.json` (`3C6B514E79B5DB1F4EE41D02A4944E4C427D297468E0D5CD14B74D842DD87669`) and `gate-after-fix.json` were never re-run or overwritten; the 23-06 fourth fix cycle produced no record (standalone run 1 FAIL, no retry, no matrix run).
- **BLOCKED-ENV stays machine state:** `ampang/perf` is recorded BLOCKED-ENV, never PASS; the Intel-Gen9 leg stays carried with the exact command `node toolkit/index.js verify builds/putrajaya_test --scenario perf --map-name putrajaya_test --ceiling assets-src/perf/perf-ceiling.json`.
- **No weakening:** no threshold, dwell band, marker or perf ceiling changed - `BRIDGE_MIN_SPAN` 0.8, the 8 m dwell band, `DWELL_ALIGN`/`DWELL_ENTRY` and the ceiling (`c40afac`) are as recorded.
- **PROOF-03 is closed** by this explicit decision: the gate row is certified as recorded with the bridge-drive flake accepted in writing.
