---
phase: 18-three-world-gate-perf-proof
verified: 2026-12-08T04:26:34+08:00
status: human_needed
score: "4/5 must-haves verified"
overrides_applied: 0
human_verification:
  - test: "Intel-adapter numeric perf PASS (GATE-05, SC5)"
    expected: "On an Intel-Gen9 machine run `node toolkit/index.js verify builds/putrajaya_test --scenario perf --map-name putrajaya_test --ceiling assets-src/perf/perf-ceiling.json`: the intel|gen-9| entry must be selected by exact key and measured inside its recorded ceiling (intervalP95Ms <= 68.75). Never re-record or weaken the ceiling to pass."
    why_human: "No Intel adapter is present on this machine and schema-2 selection is exact-key, so intel|gen-9| is recorded BLOCKED-ENV and never measured. 18-GATE-EVIDENCE.md states SC5 is NOT fully met; the numeric leg needs different hardware."
audit_acknowledged:
  milestone: v2.2
  at: 2026-12-13
  status: human_needed
---

# Phase 18: Three-World Gate & Perf Proof Verification Report

**Phase Goal:** Maintainer can trust `putrajaya_test` because the fail-closed gate proves title/boot/walk/drive identity, reproducibility, cross-consumer parity, and perf on both adapters — with metro and Ampang rows still green and no ceiling weakened
**Verified:** 2026-12-08T04:26:34+08:00
**Status:** human_needed (4/5 truths verified; the Intel perf leg is environment-blocked)
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth (ROADMAP Success Criterion) | Status | Evidence |
|---|---|---|---|
| 1 | SC1/GATE-01: putrajaya_test rows exist (title pick, direct URL, boot, walk, real-spawn drives over a bridge and around a roundabout, building-collision stop, spawn-to-road ~0, game-camera images) and the gate exits non-zero on regression | ✓ VERIFIED | `builds/18-gate/gate.json`: all ten `putrajaya_test/*` rows PASS with checked screenshots (`pngMagic`, sizes match on disk). Registry `tools/run-verify-gate.js` lines 42-108. `--self-check`: failing-subset exits 1 as PARTIAL (re-ran). `builds/18-gate/gate.matrix1.json` is a recorded failing matrix (verdict FAIL), so a failing row really gates. `check/spawn-road` re-ran: `spawnDistanceM 0.005389` (< 0.5 m), `headingDot 0.9999999999999486`, `largestComponentOk true`. Bridge/roundabout artifacts: `bridgeCrossed true`, `roundaboutCircled true`, `honestGap null` |
| 2 | SC2/GATE-02: every new marker fails for the right reason on its negative fixture (mirrored transform, Putrajaya data under the metro tree, empty buildings), v2.0 fail-closed convention | ✓ VERIFIED | Re-ran `check-geo-module.js --self-check` → `detected ["mirrored-x","mirrored-z","junk-height"]`; `check-wrong-tree-binding.js` → `wrongTreeRejected true`, `rightTreeAccepted true`, `predicateNotVacuous true` (observed both served bodies named `putrajaya_test`); `check-putrajaya-world.js --self-check` → `caughtCount 10/10` including `wrongTreeBinding true` and `emptyBuildings true`. Gate rows assert those exact expected-FAIL verdicts via `expectJson` (run-verify-gate.js lines 95-97), not merely that the scripts run |
| 3 | SC3/GATE-03: name == path == URL world binding, exactly one `map.json` fetch for the new world, viewer offline/no-secrets assertions | ✓ VERIFIED | `toolkit/lib/verify.js` lines 2450-2460 assert `mapJsonFetches === 1`, `mapPathMatches`, `mapNameMatches`, `urlWorldMatches` (pick URL `?map=`), `zeroOtherWorldFetches` (+ per-world `zeroMetroFetches`/`zeroAmpangFetches`); the select/direct-url rows PASS with `failedMarkers []`. Re-ran `tools/check-viewer-smoke.js`: `zeroBlocked true`, `blocked []`, `nonLoopback []`, `interceptionLive true`, `layers [water, road-surface, bld-3d, road-labels]`, counts `{buildings:485, roads:1442, water:4}` = active pin manifest, mechanism `route`; `--self-check`: `injectedDetected true`, `cleanZeroBlocked true`. `check/viewer` row PASS |
| 4 | SC4/GATE-04+06: re-bake and re-generate reproduce identical SHA-256 for extract and world outputs, capture pristine, and parity (counts, extents, spot features) across extract ≡ viewer ≡ game map | ✓ VERIFIED | Re-ran `check-reproducibility.js`: 7/7 markers, `featuresSha256 94b0322ab95ee84ef4a10be884aaff5a2f81558a79d14bf68bdb9a35c8683b59`, `map.json 59a9eecd…`, `landuse.png d2cf2f9f…`, `minimap.png 62e54a27…` (equal to the committed files and the generation sidecar). `check-capture.js --json`: `checked 333 / matched 333`, `RESULT: unmutated`. Re-ran `check-parity.js`: 7/7 markers (`extractServedIdentical`, `countsMatch`, `extentsMatch`, `spawnParity`, `spotRoadParity`, `spotBuildingParity`, `stillIdentical`; counts 485/1442/4, spawn [-337.84,169.23]) |
| 5 | SC5/GATE-05+07: perf measured against BOTH schema-2 per-adapter ceilings with tamper-refusing recompute and no ceiling weakened, all 11 legacy rows green | ◐ PARTIAL → human_needed | Present adapter `nvidia|ampere|` measured PASS: calls 29 ≤ 34, interval 16.8 ≤ 18.48 ms, stutters 0.05 ≤ 0.7 (`builds/18-gate/perf-putrajaya.json`; `check-perf-mechanism` re-ran with `bothEntriesLoaded`, `exactKeySelection`, `tamperRefused`, `ceilingFileUntouched`, `intelRecorded` all true; six tamper variants refused; ceiling SHA-256 `2ffa7553…469468a` identical before/after). `intel|gen-9|` is **BLOCKED-ENV** (no Intel GPU; never measured, never claimed as PASS). Ceiling file unchanged: `git diff --stat` empty, working-tree SHA-256 = `2FFA75530C3FBB0A11A9BE0D91AFEB76E64B30F54A57DE5DEDC6BF988469468A`, last commit touching it is Phase 13. All eleven legacy rows PASS in `gate.json` |

**Score:** 4/5 truths verified (SC5 mechanism verified; Intel numeric leg environment-blocked)

### Required Artifacts

| Artifact | Expected | Status | Details |
|---|---|---|---|
| `builds/18-gate/gate.json` | Full-matrix artifact of record | ✓ VERIFIED | 35 rows, `verdict PASS`, `durationMs 721858`; 34 PASS + exactly one control FAIL (`metro/perf-control`); all ten putrajaya rows PASS; all eleven legacy rows PASS |
| `.planning/phases/18-.../18-GATE-EVIDENCE.md` | Signed evidence doc | ✓ VERIFIED | Every claim spot-checked below holds; states "Gate verdict: PASS" and "SC5 is NOT fully met" |
| `.planning/phases/18-.../18-VALIDATION.md` | Signed validation contract | ✓ VERIFIED | `status: complete`, `nyquist_compliant: true`, `wave_0_complete: true`, GATE-01..07 rows carry ✅ or a recorded BLOCKED-ENV |
| `assets-src/perf/perf-ceiling.json` | Ceiling unweakened | ✓ VERIFIED | SHA-256 unchanged (`2ffa7553…469468a`); `git diff` empty; both schema-2 entries present (`intel|gen-9|`, `nvidia|ampere|`) |
| `tools/run-verify-gate.js` | 35-row three-world registry | ✓ VERIFIED | `--list-rows` returns the same 35 ids as gate.json; one gating rule; honest subset exit |
| `tools/check-{viewer-smoke,perf-mechanism,parity,reproducibility,wrong-tree-binding,drive-route,spawn-road}.js`, `toolkit/lib/drive-route.js` | New check tooling | ✓ VERIFIED | All re-ran PASS with non-trivial assertions and negative fixtures |

### Key Link Verification

| From | To | Via | Status | Details |
|---|---|---|---|---|
| putrajaya select/direct-url row | served world + pick URL | `verify.js` select markers | ✓ WIRED | `mapJsonFetches===1`, `mapPathMatches`, `mapNameMatches`, `urlWorldMatches`, zero other-world fetches; rows PASS |
| perf row | `nvidia|ampere|` ceiling entry | `perf-putrajaya.json` GPU key + `check-perf-mechanism` | ✓ WIRED | `gpuMatch true`, measured values inside every term; Intel key recorded BLOCKED-ENV |
| viewer | `builds/putrajaya_test` served data | CDP blocked-network smoke | ✓ WIRED | 4 layers render, counts equal pin manifest, zero off-origin requests with a proven-live interceptor |
| single extract pin | viewer + game map | `check-parity` | ✓ WIRED | 7/7 comparator markers, each with a named mutant in `--self-check` |
| active pin raw bytes | extract `featuresSha256` + world outputs | `check-reproducibility` | ✓ WIRED | Redecode and generate re-run reproduce identical hashes |

### Data-Flow Trace (Level 4)

Not applicable: this phase adds no UI or data-rendering component. It is measurement tooling; the "data flow" is the marker chain verified above, and every rendering artifact it gates (screenshots) was checked for PNG magic and plausible size, with all files present at the recorded byte sizes.

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|---|---|---|---|
| Row contract | `node tools/run-verify-gate.js --list-rows` | 35 rows, matches gate.json | ✓ PASS |
| Gating/classification rule | `node tools/run-verify-gate.js --self-check` | `ok:true`; 5 gating cases + 3 classify cases all pass | ✓ PASS |
| Offline check chain | `node tools/run-verify-gate.js --only check/` | 13/13 check rows PASS, exit 0, 43191 ms (subset verdict PARTIAL by design) | ✓ PASS |
| Capture pristine | `node tools/check-capture.js --json` | `checked 333 / matched 333`, `RESULT: unmutated` | ✓ PASS |
| World patches applied | `node tools/patch-worlds.js --check`; `node tools/patch-empty-colliders.js --check` | both `verdict PATCHED` (same patched bundle sha `6f54f7d8…`) | ✓ PASS |
| Ceiling untouched | `git diff --stat assets-src/perf/perf-ceiling.json` + SHA-256 | empty diff; hash `2ffa7553…469468a` | ✓ PASS |
| Matrix artifact | read `builds/18-gate/gate.json` | 35 rows; exactly one control (FAIL); all gating rows PASS; no BLOCKED-ENV in this matrix | ✓ PASS |
| Screenshot artifacts | size/existence check over gate.json `screenshots[]` | all listed PNGs exist with the recorded byte sizes | ✓ PASS |
| Negative fixtures | `check-geo-module --self-check`; `check-wrong-tree-binding`; `check-putrajaya-world --self-check` | mirrored-x/z detected; binding markers true; 10/10 caught incl. emptyBuildings | ✓ PASS |
| Parity | `node tools/check-parity.js` | 7/7 markers | ✓ PASS |
| Reproducibility | `node tools/check-reproducibility.js` | 7/7 markers, `featuresSha256 94b0322a…` | ✓ PASS |
| Viewer smoke | `node tools/check-viewer-smoke.js` (+ `--self-check`) | zero blocked, interception live, counts match; self-check detects injected external script | ✓ PASS |
| Spawn-to-road | `node tools/check-spawn-road.js` | `spawnDistanceM 0.005389`, `headingDot ~1`, largest component | ✓ PASS |
| Perf mechanism | `node tools/check-perf-mechanism.js --perf-artifact builds/18-gate/perf-putrajaya.json` | present adapter 29/34, 16.8/18.48, 0.05/0.7; 6/6 tampers refused; Intel BLOCKED-ENV | ✓ PASS |
| Perf artifact within ceiling | read `builds/18-gate/perf-putrajaya.json` | callsP95 29 vs 34; intervalP95Ms 16.8 vs 18.48; stutters/s 0.05 vs 0.7 | ✓ PASS |
| Control recorded, not hidden | read `builds/18-gate/perf-control.json` | `intervalP95Ms 23.7 > 18.48` → FAIL, `control:true`, non-gating | ✓ RECORDED |
| Flake honesty | read `builds/18-gate/gate.matrix1.json` + `drive-stop.matrix1.json` | matrix 1 verdict FAIL: `drive-stop twoRunStable` false, `ampang/perf` BLOCKED-ENV, control FAIL; current `drive-stop.json` has 20/20 markers incl. `twoRunStable` | ✓ VERIFIED |
| No post-flake threshold edits | `git log` timestamps | Last code commit 03:33; matrix 1 ran 03:49-03:52; only docs commits (04:16, 04:18) after → code frozen across the re-run | ✓ VERIFIED |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|---|---|---|---|---|
| GATE-01 | 18-01/03/04 | putrajaya rows incl. bridge/roundabout/drive-stop/spawn≈0/screenshots, non-zero on regression | ✓ SATISFIED | gate.json: ten putrajaya rows PASS; spawn-road 0.0054 m; matrix 1 is a recorded failing run |
| GATE-02 | 18-02 | Negative fixture per new marker in the fail-closed convention | ✓ SATISFIED | 10/10 putrajaya-world mutations caught; mirrored transform both axes; wrong-tree binding rejected by the real predicate |
| GATE-03 | 18-01/05 | name==path==URL binding, exactly one map.json fetch, viewer offline/no-secrets | ✓ SATISFIED | verify.js:2450-2460; rows PASS; CDP viewer smoke zero off-origin with live interceptor |
| GATE-04 | 18-02/06 | Reproducibility of extract + world output SHA-256, capture pristine | ✓ SATISFIED | check-reproducibility 7/7; check-capture 333/333 |
| GATE-05 | 18-05/06 | Perf against both schema-2 ceilings, tamper-refusing, no ceiling weakened | ◐ PARTIALLY SATISFIED | Mechanism fully proven and present adapter measured PASS; `intel|gen-9|` BLOCKED-ENV on this machine → human item |
| GATE-06 | 18-02 | Parity extract ≡ viewer ≡ game | ✓ SATISFIED | check-parity 7/7 markers |
| GATE-07 | 18-01/06 | All 11 pre-existing metro/Ampang rows stay green | ✓ SATISFIED | gate.json: eleven legacy ids PASS unchanged |

### Anti-Patterns Found

None. The Phase 18 scripts and the drive-route module contain no TODO/FIXME/placeholder or empty-return stubs (the single grep hit in `tools/index.js` is a base64 asset blob). The gate's stubs-of-concern are covered by negative fixtures rather than accepted.

ℹ️ INFO (not a gap, not modified): `.planning/ROADMAP.md`'s Progress table still lists Phase 18 as "0/0 · Not started" although the phase is complete. This verification was instructed not to modify ROADMAP.md; the milestone audit should reconcile it.

### Human Verification Required

#### 1. Intel-adapter numeric perf PASS

**Test:** On an Intel-Gen9 machine run:
`node toolkit/index.js verify builds/putrajaya_test --scenario perf --map-name putrajaya_test --ceiling assets-src/perf/perf-ceiling.json`
**Expected:** The `intel|gen-9|` entry is selected by exact key and the run measures inside its recorded ceiling (intervalP95Ms ≤ 68.75). No ceiling may be re-recorded or weakened to pass.
**Why human:** No Intel adapter exists on this machine; schema-2 selection is exact-key, so the leg is recorded BLOCKED-ENV, never measured. `18-GATE-EVIDENCE.md` explicitly states SC5 is NOT fully met, and no document overstates it (all references to SC5 across `.planning/` and `docs/modding-guide.md` say BLOCKED-ENV / not fully met).

### Gaps Summary

No implementation gap was found. Every GATE-01/02/03/04/06/07 must-have was re-verified on disk or by re-running the cheap check, the full offline check chain re-ran 13/13 PASS, and the only non-PASS row in the artifact of record is the explicitly non-gating pristine control (`metro/perf-control`, frame p95 23.7 > 18.48), which is recorded as machine state with no ceiling re-baselined.

The single unmet must-have is SC5's Intel-adapter numeric perf measurement: the mechanism is proven (both entries load, exact-key selection, six refused tamper variants, unchanged ceiling hash, present adapter measured within its own entry), but the `intel|gen-9|` leg cannot run here. The honest flake record was also confirmed: matrix 1 is preserved with `putrajaya_test/drive-stop` FAIL on `twoRunStable`, `ampang/perf` BLOCKED-ENV and the control FAIL, while matrix 2 (artifact of record) is PASS; no marker, threshold or ceiling changed between them (code frozen since the last code commit before matrix 1).

A human decision is requested: run the Intel leg on Intel-Gen9 hardware (command above) before closing the milestone.

---

_Verified: 2026-12-08T04:26:34+08:00_
_Verifier: OpenCode (gsd-verifier)_
