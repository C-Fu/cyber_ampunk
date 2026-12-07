# Phase 18 Gate Evidence: Three-World Matrix & Perf Proof

**Recorded:** 2026-12-08
**Artifact of record:** `builds/18-gate/gate.json` (gitignored) — every row id, verdict, duration and marker below is copied from this file; nothing is restated from memory.
**Gate verdict: PASS**

## Commands

| Purpose | Command |
|---|---|
| full matrix (artifact of record) | `node tools/run-verify-gate.js --out builds/18-gate/gate.json` |
| row inventory / diagnostics | `node tools/run-verify-gate.js --list-rows` · `node tools/run-verify-gate.js --only <row id>` |
| perf mechanism proof | `node tools/check-perf-mechanism.js --perf-artifact builds/18-gate/perf-putrajaya.json` |
| Intel numeric perf leg (on an Intel machine) | `node toolkit/index.js verify builds/putrajaya_test --scenario perf --map-name putrajaya_test --ceiling assets-src/perf/perf-ceiling.json` |

## Builds consumed (deploy line)

| Build | Kind | Deployed (manifest) | Deploy command |
|---|---|---|---|
| `builds/ampang` | ampang-base (worlds ampang, metro) | 2026-12-07T01:38:52Z | `node toolkit/index.js deploy mods/ampang builds/ampang --map ampang` |
| `builds/metro` | pristine-capture (metro only) | 2026-12-05T15:15:11Z | `node toolkit/index.js deploy --pristine --from captures/live builds/metro` |
| `builds/putrajaya_test` | three-world (ampang, metro, putrajaya_test) | 2026-12-07T15:36:41Z | `node toolkit/index.js deploy mods/ampang builds/putrajaya_test --map putrajaya_test` |

All three builds were current (newer than their sources); no redeploy was needed for this run.

## Full matrix (35 rows, artifact of record)

`verdict: PASS · rows: 35 · durationMs: 721858` (12 min 2 s). Every row is listed; the only non-PASS row is the non-gating control.

| # | Row id | Kind | Verdict | Duration | Evidence |
|---|---|---|---|---|---|
| 1 | `ampang/title` | cdp | PASS | 6.0 s | gate.json row (CDP scenario title) |
| 2 | `ampang/select` | cdp | PASS | 14.5 s | gate.json row (CDP scenario select) |
| 3 | `ampang/direct-url` | cdp | PASS | 21.3 s | gate.json row (CDP scenario select --direct-url) |
| 4 | `ampang/walk` | cdp | PASS | 17.0 s | gate.json row (CDP scenario walk) |
| 5 | `ampang/drive` | cdp | PASS | 27.7 s | gate.json row (CDP scenario drive) |
| 6 | `ampang/perf` | cdp | PASS | 60.2 s | `builds/verify-artifacts/perf/perf-gate.json` |
| 7 | `metro/boot` | cdp | PASS | 4.8 s | gate.json row (CDP scenario boot) |
| 8 | `metro/walk` | cdp | PASS | 18.5 s | gate.json row (CDP scenario walk) |
| 9 | `metro/drive` | cdp | PASS | 27.9 s | gate.json row (CDP scenario drive) |
| 10 | `metro/direct-url` | cdp | PASS | 8.4 s | gate.json row (CDP scenario select --direct-url) |
| 11 | `serve-contract/serve-contract` | cdp | PASS | 0.4 s | `toolkit/lib/serve-contract.js` markers (13 server markers) |
| 12 | `putrajaya_test/title` | cdp | PASS | 6.6 s | `builds/verify-artifacts/run-1796673702705/title.png` |
| 13 | `putrajaya_test/select` | cdp | PASS | 14.1 s | `builds/verify-artifacts/run-1796673709457/select.png` |
| 14 | `putrajaya_test/direct-url` | cdp | PASS | 12.3 s | `builds/verify-artifacts/run-1796673723629/direct-putrajaya_test.png` |
| 15 | `putrajaya_test/boot` | cdp | PASS | 6.4 s | `builds/verify-artifacts/run-1796673736075/boot.png` |
| 16 | `putrajaya_test/walk` | cdp | PASS | 15.0 s | `builds/verify-artifacts/run-1796673742593/{boot,walk}.png` |
| 17 | `putrajaya_test/drive` | cdp | PASS | 27.4 s | `builds/verify-artifacts/run-1796673757734/{boot,walk,drive}.png` |
| 18 | `putrajaya_test/bridge-drive` | cdp | PASS | 27.2 s | `builds/18-drive-route/bridge.png` |
| 19 | `putrajaya_test/roundabout-drive` | cdp | PASS | 183.2 s | `builds/18-drive-route/roundabout.png` |
| 20 | `putrajaya_test/drive-stop` | cdp | PASS | 39.9 s | `builds/18-gate/boulevard.png`, `builds/18-gate/stop.png`, `builds/18-gate/drive-stop.json` |
| 21 | `putrajaya_test/perf` | cdp | PASS | 60.3 s | `builds/18-gate/perf-putrajaya.json` |
| 22 | `metro/perf-control` | cdp (control) | FAIL | 62.2 s | `builds/18-gate/perf-control.json` — control row, never gates |
| 23 | `check/putrajaya-world` | check | PASS | 14.0 s | `tools/check-putrajaya-world.js` |
| 24 | `check/viewer` | check | PASS | 0.3 s | `tools/check-viewer.js` |
| 25 | `check/viewer-smoke` | check | PASS | 5.9 s | `tools/check-viewer-smoke.js` |
| 26 | `check/bake-final-pin` | check | PASS | 3.8 s | `tools/check-bake-extract.js --final-pin` |
| 27 | `check/spawn-road` | check | PASS | 0.1 s | `tools/check-spawn-road.js` |
| 28 | `check/drive-route-helpers` | check | PASS | 0.1 s | `tools/check-drive-route.js --self-check` |
| 29 | `check/putrajaya-world-selfcheck` | check | PASS | 26.6 s | `tools/check-putrajaya-world.js --self-check` |
| 30 | `check/geo-mirror` | check | PASS | 0.2 s | `tools/check-geo-module.js --self-check` |
| 31 | `check/wrong-tree-binding` | check | PASS | 0.5 s | `tools/check-wrong-tree-binding.js` |
| 32 | `check/parity` | check | PASS | 0.6 s | `tools/check-parity.js` |
| 33 | `check/reproducibility` | check | PASS | 4.3 s | `tools/check-reproducibility.js` |
| 34 | `check/capture` | check | PASS | 1.0 s | `tools/check-capture.js --json` |
| 35 | `check/perf-mechanism` | check | PASS | 0.6 s | `tools/check-perf-mechanism.js --perf-artifact builds/18-gate/perf-putrajaya.json` |

## Legacy rows (GATE-07: the eleven pre-existing rows stay green)

| Row id | Verdict |
|---|---|
| `ampang/title` | PASS |
| `ampang/select` | PASS |
| `ampang/direct-url` | PASS |
| `ampang/walk` | PASS |
| `ampang/drive` | PASS |
| `ampang/perf` | PASS |
| `metro/boot` | PASS |
| `metro/walk` | PASS |
| `metro/drive` | PASS |
| `metro/direct-url` | PASS |
| `serve-contract/serve-contract` | PASS |

No legacy row id, marker or order changed. In the preserved matrix 1 (below) `ampang/perf` was `BLOCKED-ENV` (ceiling-only FAIL) because the control also failed its own ceiling in that session; in the recorded matrix it measured PASS.

## putrajaya_test rows (GATE-01, GATE-06)

`putrajaya_test/{title,select,direct-url,boot,walk,drive,bridge-drive,roundabout-drive,drive-stop,perf}` are all PASS. Each identity row asserts the map path/name binding with a checked screenshot artifact (real PNG, ≥ 5000 bytes); the bridge and roundabout rows assert their route markers (`bridgeCrossed`, `roundaboutCircled`); drive-stop asserts the sustained-stop markers; perf is covered below.

## Perf (GATE-05)

Present adapter key: **`nvidia|ampere|`** (exact key in the schema-2 ceiling's `adapters` object; `gpuMatch: true`; device/description empty on this Chromium, so the key is legacy-keyed per the documented CR-04 limitation).

| Row | callsP95 | intervalP95Ms | stutters/s | Ceiling (calls / interval / stutters) | Ratios |
|---|---|---|---|---|---|
| `putrajaya_test/perf` (PASS) | 29 | 16.8 | 0.05 | 34 / 18.48 / 0.7 | 0.85 / 0.91 / 0.07 |
| `metro/perf-control` (control, FAIL) | 29 | 23.7 | 0.12 | 34 / 18.48 / 0.7 | 0.85 / **1.28** / 0.17 |

- The putrajaya world measured inside every term of its selected entry (travelled 2062.79 m, mean speed 50.43 m/s over the 40 s window).
- The control is the pristine metro capture against its OWN entry: draw-call and stutter terms pass, frame p95 fails (23.7 > 18.48). It never gates; it exists so a ceiling-only perf FAIL can be classified as machine state. Its FAIL is recorded, not converted to a PASS, and no ceiling was re-baselined.
- Intel leg: **`intel|gen-9|`** is a real entry in the ceiling file (captured intervalP95Ms 62.5 → ceiling 68.75), but no Intel adapter is present on this machine, so it is recorded **BLOCKED-ENV** (never measured, never claimed as PASS). To close it, run on an Intel machine: `node toolkit/index.js verify builds/putrajaya_test --scenario perf --map-name putrajaya_test --ceiling assets-src/perf/perf-ceiling.json`.
- Mechanism row `check/perf-mechanism` PASS: both schema-2 entries load, selection is exact-key, and six tamper variants (raised calls, raised frame, altered margin, deleted captured, stutter added to `intel|gen-9|`, stutter deleted from `nvidia|ampere|`) are refused by the derivation recompute. Ceiling file SHA-256 unchanged: `2ffa75530c3fbb0a11a9be0d91afeb76e64b30f54a57de5dedc6bf988469468a`.

## Capture (GATE-04)

`check/capture` PASS with the row's asserted contract `ok && checked === 333 && matched === 333` → **333/333** captured files byte-pristine. The capture was not modified by this phase.

## Viewer blocked-network smoke (GATE-03, the Phase 15 split discharged)

`check/viewer-smoke` PASS. The recorded run (18-05-SUMMARY.md, artifacts under `builds/18-gate/`) is a real browser run over CDP: the viewer loaded all four layers (`water`, `road-surface`, `bld-3d`, `road-labels`) with counts `{buildings:485, roads:1442, water:4}` equal to the active pin manifest, **zero** blocked requests and **zero** non-loopback requests, while the interceptor was proven live by a deliberately external control request (`--self-check` injects `https://example.invalid/x.js` and requires it to be detected). This is the requested CDP proof, not a restated static scan.

## Runtime budget (measured, reconciles the estimates)

| Run | Wall time |
|---|---|
| Matrix of record (`gate.json`) | 721858 ms = 12 min 2 s |
| Preserved matrix 1 (`gate.matrix1.json`) | 890464 ms = 14 min 50 s |

18-CONTEXT estimated ~30–45 min before the 35-row assembly and the plan expected 45–75 min for the assembled matrix. The measured 12–15 min supersedes both estimates: this is an INFO-level deviation (faster, not a functional change), recorded rather than silently self-superseded. The bulk is the CDP rows (`roundabout-drive` 183.2 s; the three 40 s perf windows; drive-stop 39.9 s); the offline check chain runs in under a minute combined.

## Stochastic rows and the preserved prior matrix

The CDP rows are stochastic on this machine. Both full-matrix runs are preserved and reported:

- **Matrix 1** (`builds/18-gate/gate.matrix1.json`, logs `gate.matrix1.*.log`, failing drive-stop artifact `drive-stop.matrix1.json`, matrix-1 perf artifacts `perf-*.matrix1.json`): verdict **FAIL**; `putrajaya_test/drive-stop` FAIL on `twoRunStable` (the locked rule |stop1−stop2|/max(…,0.1) ≤ 0.20, measured delta 1.0: prior 0 km/h vs 4 km/h median, peak 134 km/h; every other stop marker passed, stopKmh 4 ≤ threshold 13.4); `ampang/perf` `BLOCKED-ENV` (ceiling-only FAIL with the control also failing); `metro/perf-control` FAIL (frame p95 33.3, ratio 1.8). All other rows PASS.
- **Diagnostic re-run** of the affected row: `node tools/run-verify-gate.js --only putrajaya_test/drive-stop` → PASS (peak 54 km/h, stopKmh 0, threshold 5.4, delta 0).
- **Matrix 2** (artifact of record): every row PASS except the control (`metro/perf-control`, frame p95 23.7 > 18.48).

No marker, threshold, ceiling or row was changed in response to either outcome. The drive-stop variance is impact-speed dependent, and the control's frame-time FAIL is machine load: both are recorded as such.

## Closure

The mechanism is proven: both schema-2 adapter entries load, selection is exact-key, a tampered ceiling is refused, the present adapter is measured against its own entry, and the absent Intel adapter is recorded BLOCKED-ENV with the exact command above. The both-adapter numeric PASS remains an environment-blocked verification item for the milestone audit (it needs an Intel-Gen9 machine). **SC5 is NOT fully met** on this machine.
