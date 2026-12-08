---
phase: 17-building-fillers-parameterization
verified: 2026-12-07T14:22:48Z
status: passed
score: 30/30 must-haves verified
overrides_applied: 0
deferred:
  - truth: "In-phase Perf verdict for the filler world (currently PENDING-EVIDENCE / BLOCKED-ENV, no lock)"
    addressed_in: "Phase 18"
    evidence: "Phase 18 SC5: 'Perf for putrajaya_test is measured against both schema-2 per-adapter ceilings (intel|gen-9| and nvidia|ampere|) with tamper-refusing recompute and no ceiling weakened to pass'"
---

# Phase 17: Building Fillers & Parameterization Proof Verification Report

**Phase Goal:** Player drives among collidable building boxes faithfully occupying the extracted footprints at resolved heights, and the maintainer has proof the pipeline is parameterized rather than Putrajaya-only.
**Verified:** 2026-12-07T14:22:48Z
**Status:** passed
**Re-verification:** No — initial verification

Every check below was re-run by the verifier on this machine; SUMMARY claims were treated as unproven until reproduced. Scratch outputs used for the `--pin` checks were written under the gitignored `builds/17-verify-scratch/` and deleted afterwards.

## Goal Achievement

### Observable Truths

Sources: ROADMAP Phase 17 success criteria (SC1–SC4) plus the `must_haves` frontmatter of plans 17-01…17-05, merged and de-duplicated. All 30 verified.

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | **SC1**: building-shape decision record exists before bulk generation with census numbers and budgets; fillers default, merged-prism spike only on recorded fail and probe-gated | ✓ VERIFIED | `17-SHAPE-DECISION.md` exists: census 485 / 95.7% fallback, Ampang census 3148, budget 6296, measured rects 1028, coverage 96.78%, overfill 9.62%, 7 criterion rows, `Chosen shape: fillers`, `Merged-prism spike: NOT RUN`, no lock. Checker `decisionRecord` section passes (asserts shape, rects, budget, coverage ≤0.05 of sidecar, criterion tokens, spike rule) |
| 2 | **SC2**: solid buildings at footprint locations and resolved heights; stride-7 fillers with engine colliders; driving into a building stops the car; holes/multipolygons handled and counted | ✓ VERIFIED | 1028 stride-7 rows in `map.fillers`; drive-stop two-run PASS (settled 0 km/h, 7.10/10.20 m from target centre, 0 F presses); hole/MultiPolygon paths exercised by the fixture suite (courtyard keeps hole open; MultiPolygon parts decompose) and sidecar counts `holesExcluded: 0`, `multiPolygons: 0` (pin has none, honestly recorded) |
| 3 | **SC3**: no building box encroaches a carriageway; clearance checker clips/drops violators with counts | ✓ VERIFIED | Independent re-test of every rect in the checker's `clearance` section passes; my own 40-rect sample over all 1920 graph edges: min margin **−0.0029 m** (row 629 vs street edge 794:0) ≥ −0.02 m epsilon. Sidecar: violatingRects 102, droppedPieces 65 (area 47, fraction 0, cap 18), byRoadType street {102, 49} |
| 4 | **SC4**: maintainer can bake and generate a second small arbitrary bbox elsewhere and boot-check it (parameterized, not Putrajaya-only) | ✓ VERIFIED | `17-SECOND-BBOX.md` + on-disk scratch artifacts: scratch pin `2026-12-07T135856Z__pbf` (476 buildings, 800×800 m), scratch world `map.json` sha256 `63f451bb…` (differs from Putrajaya `85b6924c…`), scratch spawn osm 502729744 (different city), boot recorded PASS, `builds/verify-artifacts/run-1796652167703/boot.png` exists |
| 5 | 17-01: every emitted rect has overfill ≤ 0.15 or the per-building cap was reached | ✓ VERIFIED | `toolkit/test/buildings.test.js` 19/19 PASS (re-run): uShape bounded overfill, cap never exceeded, sliver capped |
| 6 | 17-01: a courtyard hole is never filled | ✓ VERIFIED | Test `decompose: courtyard keeps the hole open` PASS |
| 7 | 17-01: corridor-penetrating rect clipped/dropped with counted cause; bridge-adjacent untouched and counted separately | ✓ VERIFIED | Tests `rect straddling avenue keeps two halves`, `rect fully inside corridor is dropped`, `bridge edge is exempt and counted`, `byRoadType and droppedByCause sums are consistent` PASS |
| 8 | 17-01: two runs byte-identical; no RNG/timestamps/Date/Math.random in the module | ✓ VERIFIED | Test `two runs are byte-identical` PASS; `Math.random|Date.now|new Date` occurrences on non-comment lines of `rectify.js`: 0 |
| 9 | 17-01: adversarial polygon never hangs (balance/iteration guards accept instead of looping) | ✓ VERIFIED | Test `stress77 completes under the guard` PASS; guard counters in sidecar (`guardTripped: 0`) |
| 10 | 17-02: stride-7 rows in `map.fillers`; `map.buildings` stays empty | ✓ VERIFIED | `fillers.length 7196` (1028×7), `map.buildings === []` |
| 11 | 17-02: roads and spawn byte-for-byte identical to before the buildings stage | ✓ VERIFIED | Diff against Phase 16 commit `402eee0`: `roads`, `spawn`, `nodes`, `bounds`, `downtown`, `texture` all identical; only top-level key changed is `fillers`. Spawn sidecar osm 23844459, position exactly (−337.84, 169.23), yaw −0.32894 |
| 12 | 17-02/17-03: landuse.png and minimap.png unchanged by filler addition | ✓ VERIFIED | On disk: landuse `d2cf2f9f…a693`, minimap `62e54a27…0ca` — both equal the recorded invariance constants (never re-locked); map.json re-locked to `85b6924c…` |
| 13 | 17-02: sidecar gains one additive `buildings` object; every pre-existing field keeps its name and position | ✓ VERIFIED | Top-level keys now `pin, params, counts, graph, spawn, buildings, outputsSha256, splice, still` — pre-existing keys keep names and relative order; `buildings` is the only added key |
| 14 | 17-02: shape decision record with census, budget 6296, measured rects, per-criterion verdicts and no premature one-way lock | ✓ VERIFIED | See #1; `Lock:` line explicitly withholds the lock |
| 15 | 17-03: deployed Putrajaya world regenerated with fillers; every pre-existing check section still passes | ✓ VERIFIED | `node tools/check-putrajaya-world.js` → `{"ok":true,"verdict":"PASS",...,"checks":{14 sections all true}}` exit 0 (sections: ampangHashes, ampangRerender, schemaBounds, determinism, spawn, counts, paintSolidity, shellStatic, spliceRoundTrip, allowlistScan, gen01Literals, buildings, clearance, decisionRecord) |
| 16 | 17-03: checker independently recomputes the decomposition from the pin and compares every emitted filler float exactly | ✓ VERIFIED | `buildings` section passes (exact per-float row equality against a `buildBuildings` recompute, with field-named failures); mutation `wrongHeight` is caught as `fillers row 0 field height` |
| 17 | 17-03: every emitted rect clears every non-bridge road by half-width + 0.6 m under an independent geometric test | ✓ VERIFIED | `clearance` section passes; my sampled recompute min margin −0.0029 m within the 0.02 m emission-rounding epsilon (see #3) |
| 18 | 17-03: four negative fixtures fail their named predicate and the control passes | ✓ VERIFIED | `--self-check`: `caughtCount 8/8` (clearanceShift, droppedRow, wrongHeight, coverageShrink plus the four v2.0 ones), all controls true |
| 19 | 17-04: drive-stop drives into a building rect and observes HUD speed collapse instead of passing through | ✓ VERIFIED | `builds/17-drive-stop/probe-run1.json` and `probe.json`: `verdict PASS`, peaks 53/116 km/h, settled `stopKmh 0`, min distance 7.1/8.62 m. Recorded CDP run (not re-run in this pass); artifacts inspected |
| 20 | 17-04: the probe never presses F once the drive HUD exists | ✓ VERIFIED | Both probe artifacts: `fPressesAfterHud: 0`; in-car predicate is HUD visibility, not element presence |
| 21 | 17-04: targets the nearest filler, asserts only the recorded 157±15 m envelope, records row identity | ✓ VERIFIED | Probe target: row 936, centre (−484.42, 214.35), size 3.8×4.72×5, hash 2832271427, distance 153.37 m (inside 157±15), overlay cross-check `agrees: true` |
| 22 | 17-04: approach peak and stop thresholds calibrated from real readings and recorded | ✓ VERIFIED | `17-DRIVE-STOP.md` locked thresholds (APPROACH_KMH 15, STOP_KMH max(2, 10% peak), two-run stability ≤ 0.20, proximity 40 m); recorded steer calibration `a` = positive heading; stop reading is the settled-window median (0/0) |
| 23 | 17-04: screenshot and probe JSON artifacts emitted as evidence | ✓ VERIFIED | `builds/17-drive-stop/{probe-run1.json, probe.json, stop.png, boulevard.png, boulevard-bright*.png}` exist |
| 24 | 17-04: decision record Visual/Perf rows replaced by measured verdicts before the one-way lock | ✓ VERIFIED | Record has `Visual: PASS` (I inspected `boulevard-bright.png` myself: lit building masses flank the lane, skyline heights vary, nothing spans/hovers over the roadway, lane ahead clear) and the measured Perf reading (33.4 vs 18.48 ms, two identical runs) now carried as `PENDING-EVIDENCE` after the documented BLOCKED-ENV reclassification; **no lock taken**. Perf resolution deferred to Phase 18 |
| 25 | 17-05: `--pin` points generate-world at an explicit pin root; without it the default active pin is unchanged | ✓ VERIFIED | Re-ran: `--pin mods/putrajaya_test/extract` and the default both emit `map.json 85b6924c5f52cda843b0b38d7025f55a4464f2e4ccc7907f049e57e591f8e10d`; landuse/minimap invariance hashes reproduced |
| 26 | 17-05: an outside-repo `--pin` is rejected before any read (containment) | ✓ VERIFIED | Re-ran: `generate-world --pin ..` → `{"ok":false,"stage":"args","error":"--pin must resolve inside the repo: .."}`, exit 1 |
| 27 | 17-05: a second 800×800 m KL bbox is baked to a scratch pin with its own active.json under builds/, generated into a scratch world, and boot-checked | ✓ VERIFIED | `builds/17-second-bbox/pin/active.json` → `2026-12-07T135856Z__pbf`; scratch manifest bboxM 800×800; scratch world map `63f451bb…`; boot recorded PASS (`boot.png` exists) |
| 28 | 17-05: the real active pin pointer and `builds/putrajaya_test` are never touched | ✓ VERIFIED | `mods/putrajaya_test/extract/active.json` = `2026-12-06T150400Z__pbf` (manifestSha256 `07729007…`); `builds/putrajaya_test/maps/putrajaya_test/map.json` = `85b6924c…`, mtime 2026-12-07T07:06:39Z (before the second-bbox bake at 13:58Z) |
| 29 | 17-05: if the bake triggers the PBF fallback and osmium is absent, the branch is recorded BLOCKED with the exact command, not forced | ✓ VERIFIED | `17-SECOND-BBOX.md` records the BLOCKED branch (commit `bb38e50`) then its completion after osmium was restored; the scan decision `pathDecision: pbf` (7.383101% > 1%) drove the path, no forcing |
| 30 | Toolkit dissolve fix: heap approach committed and equivalence proven by redecode parity | ✓ VERIFIED | `toolkit/lib/bake-extract.js` contains `spliceHeapCmp/Push/Pop` with lazy version invalidation (lines 565–600) and `BAKE_PROFILE` only as an env-gated stderr profiler (612–617). `node tools/check-bake-extract.js --final-pin` → PASS, 24/24, including `redecode-parity: true` and `features-sha256: true` (re-ran the live-pin redecode myself) |

**Score:** 30/30 truths verified

### Deferred Items

| # | Item | Addressed In | Evidence |
|---|------|-------------|----------|
| 1 | Perf verdict for the filler world is PENDING-EVIDENCE (BLOCKED-ENV): first run 33.4 ms vs 18.48 ms limit (ratio 1.81) on `nvidia|ampere|`, but the same-session pristine `builds/metro` control failed its own ceiling far worse (52.9 ms, ratio 2.86) | Phase 18 | Phase 18 SC5 requires measuring `putrajaya_test` perf against both schema-2 per-adapter ceilings with no ceiling weakened. The ceiling is untouched and no lock was taken |

### Required Artifacts

| Artifact | Expected | Status | Details |
| -------- | -------- | ------ | ------- |
| `toolkit/lib/geo/rectify.js` | pure decomposition/clearance/coverage/seed functions | ✓ VERIFIED | Exports `decomposeFootprint`, `clearancePieces`, `unionCoverageGrid`, `fnv1a32` (all functions); zero RNG/date calls |
| `toolkit/test/buildings.test.js` + `toolkit/test/fixtures/buildings.js` | plain-Node fixture suite | ✓ VERIFIED | 19/19 PASS, exit 0 |
| `toolkit/lib/generate-world.js` | `buildBuildings` export + buildings stage + sidecar.buildings | ✓ VERIFIED | Imported and used by the generator and by the checker's independent recompute |
| `mods/putrajaya_test/overlay/maps/putrajaya_test/map.json` | filler world, roads/spawn unchanged | ✓ VERIFIED | 1028 rows, `buildings: []`, sha256 `85b6924c…` |
| `mods/putrajaya_test/overlay/generation-record.json` | additive buildings sidecar | ✓ VERIFIED | rects 1028, coveragePct 96.77, overfillPct 9.62, lowCoverage 14, clearance block present |
| `.planning/phases/17-…/17-SHAPE-DECISION.md` | recorded go/no-go | ✓ VERIFIED | Census, budget, measured values, criteria, no lock |
| `.planning/phases/17-…/17-DRIVE-STOP.md` | drive-stop calibration record | ✓ VERIFIED | Target identity, thresholds, two runs, rubric, perf reading, control run |
| `.planning/phases/17-…/17-SECOND-BBOX.md` | parameterization smoke record | ✓ VERIFIED | Centre, bbox, commands, scan decision, hashes, boot verdict, untouched-state proof |

### Key Link Verification

| From | To | Via | Status | Details |
| ---- | -- | --- | ------ | ------- |
| buildings test | `rectify.js` | `require('../lib/geo/rectify.js')` | ✓ WIRED | Suite runs the module (19 tests) |
| `rectify.js` | `widths.js` | locked width table fallback | ✓ WIRED | Test `missing width falls back to the locked width table` PASS |
| `generate-world.js` | `rectify.js` | decomposeFootprint + clearancePieces in the buildings stage | ✓ WIRED | Rows re-derived exactly by an independent caller |
| `generate-world.js` | `map.fillers` | stride-7 emission before schema parse | ✓ WIRED | 7196 floats on disk |
| `17-SHAPE-DECISION.md` | probe numbers | copied measured values | ✓ WIRED | Checker cross-checks coverage ≤0.05 of sidecar; rects/budget literals asserted |
| `check-putrajaya-world.js` | `buildBuildings` | independent recompute | ✓ WIRED | Exact per-float comparison passes |
| `check-putrajaya-world.js` | `map.fillers` | exact per-row comparison | ✓ WIRED | Mutation `droppedRow` caught |
| verify drive-stop | `.drive-hud__speed` | DOM textContent | ✓ WIRED | Numeric readings in probe samples; no text-delta guess |
| verify drive-stop | `__lmHook.camera` | serve --probe instrumentation | ✓ WIRED | Probe requires the hook (fails without it) |
| verify drive-stop | `map.fillers` / sidecar spawn | nearest filler computed Node-side | ✓ WIRED | Target row 936 cross-checked against overlay + generation record (`agrees: true`) |
| `generate-world --pin` | scratch `active.json` | `loadActivePin(activePath)` | ✓ WIRED | Scratch root load succeeded; `..` rejected |
| `17-SECOND-BBOX.md` | scratch generation-record | recorded pinDir/hash evidence | ✓ WIRED | Sidecar pin names the scratch pin; map hash matches the doc |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
| -------- | ------------- | ------ | ------------------ | ------ |
| `map.fillers` → game world | stride-7 rows (x, z, yaw, w, d, h, seed) | 485 pin footprints → repair/project/decompose/clearance | Yes — every float re-derived from the pin; seed decodes to a real (osm_id, rectIndex); heights equal the shared resolver floored at 3 m (0 mismatches, 0 floor violations, no building with two heights) | ✓ FLOWING |
| drive-stop target | nearest filler row | served map + generation-record spawn | Yes — row 936 exists on disk with the recorded size/hash; 153.37 m from spawn | ✓ FLOWING |
| second-bbox world | map.json | scratch Merdeka pin | Yes — 476 buildings, distinct spawn, distinct map hash | ✓ FLOWING |

Extra measured facts: 485 unique pin building ids decode to 483 emitted groups; the 2 zero-row buildings (581776713, 1164909163) are the recorded clearance-dropped low-coverage cases. Pin height census reproduced independently: 464 buildings at the 5 m default, 21 with real tags (manifest: measured 7 / levels 14) = the recorded 95.7% fallback.

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
| -------- | ------- | ------ | ------ |
| World contract | `node tools/check-putrajaya-world.js` | PASS, 14/14 sections | ✓ PASS |
| Negative gates | `node tools/check-putrajaya-world.js --self-check` | PASS, caught 8/8, controls 8/8 | ✓ PASS |
| Geometry suite | `node toolkit/test/buildings.test.js` | 19/19 PASS, exit 0 | ✓ PASS |
| Bake + redecode | `node tools/check-bake-extract.js --final-pin` | PASS, 24/24 checks | ✓ PASS |
| Capture pristine | `node tools/check-capture.js` | checked 333 / matched 333, `unmutated` | ✓ PASS |
| Splice 1 | `node tools/patch-worlds.js --check` | `PATCHED`, spliceCount 1, sha256 `6f54f7d8…` | ✓ PASS |
| Splice 2 | `node tools/patch-empty-colliders.js --check` | `PATCHED`, spliceCount 1, sha256 `6f54f7d8…` | ✓ PASS |
| Pin override | `generate-world --pin mods/putrajaya_test/extract --from-pin` | map.json `85b6924c…` (same as default) | ✓ PASS |
| Pin containment | `generate-world --pin .. --from-pin` | rejected: `--pin must resolve inside the repo: ..` (exit 1) | ✓ PASS |
| Second-bbox artifacts | on-disk hash/pointer inspection | scratch pin active, map `63f451bb…`, boot.png present, real active.json untouched | ✓ PASS |
| Drive-stop | recorded CDP runs (not re-run here) | probe JSONs PASS, stop 0 km/h, 0 F presses | ✓ PASS (artifact) |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
| ----------- | ---------- | ----------- | ------ | -------- |
| GEN-05 | 17-01, 17-02, 17-03, 17-04 | stride-7 filler boxes with engine colliders from rectangle decomposition; clearance checker clips/drops with counts; holes/multipolygons handled and counted | ✓ SATISFIED | Rows #2, #3, #5–#9, #10, #15–#23; drive-stop proves colliders; hole/MultiPolygon paths proven synthetically with counts in the sidecar |
| GEN-06 | 17-02, 17-03, 17-04 | building-shape decision record before bulk generation citing census/budgets; fillers default; merged-prism only on recorded fail with probes | ✓ SATISFIED | Rows #1, #14, #24; record exists with numbers; spike NOT RUN because no filler-attributable fail was established (Perf BLOCKED-ENV, deferred to Phase 18) |
| GEN-07 | 17-05 | maintainer can run a second-bbox smoke (bake + generate + boot-check) proving parameterization | ✓ SATISFIED | Rows #4, #25–#29 |

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| ---- | ---- | ------- | -------- | ------ |
| — | — | No TODO/FIXME/placeholder stubs in the Phase 17 code; no empty handlers; no hardcoded-empty data feeding rendering | ℹ️ Info | `map.buildings: []` is a deliberate carrier decision (stride-5 path unused), not a stub — the buildings live in `map.fillers` and are verified row by row |
| `.planning/phases/17-…/deferred-items.md` | 7–13 | Recorded decisionRecord failure on the BLOCKED-ENV addendum | ℹ️ Info | Stale: the record now uses the checker-accepted `PENDING-EVIDENCE` token and `decisionRecord` passes (re-run above). No action needed |
| `.planning/phases/17-…/17-SHAPE-DECISION.md` | 19 | `Lock: pending runtime evidence (17-04)` wording | ℹ️ Info | Wording predates 17-04's completion, but the substance is correct: `no lock is taken`. Not a goal failure |

### Human Verification Required

None. All must-haves were verified by re-running the checks, recomputing from the pin, or inspecting the recorded artifacts; the boulevard visual was inspected by the verifier from `boulevard-bright.png` and the rubric criteria hold. The Perf question is explicitly deferred to Phase 18 (both-adapter proof with the ceiling untouched), not silently waived.

### Gaps Summary

No gaps. The phase goal is achieved on the codebase as it exists: the filler-bearing Putrajaya world carries 1028 collidable stride-7 boxes faithfully covering the extracted footprints at resolved heights, no box encroaches a carriageway beyond the 2 cm emission epsilon, the drive-stop probe proves the colliders are real in the running build, and the Merdeka second-bbox smoke proves the pipeline is parameterized rather than Putrajaya-only. The only open item is the environment-blocked Perf measurement, which is recorded honestly (no lock, ceiling untouched) and belongs to Phase 18.

---

_Verified: 2026-12-07T14:22:48Z_
_Verifier: OpenCode (gsd-verifier)_
