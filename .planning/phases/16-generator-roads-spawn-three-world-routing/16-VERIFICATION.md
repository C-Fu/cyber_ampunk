---
phase: 16-generator-roads-spawn-three-world-routing
verified: 2026-12-07T04:33:27Z
status: human_needed
score: 8/8 must-haves verified
overrides_applied: 0
re_verification: false
human_verification:
  - test: "Eyeball the PUTRAJAYA_TEST third-card still in the title shell (builds/putrajaya_test or mods/ampang/overlay/title/putrajaya_test-still.webp) and decide: accept the recorded solid #0d131a placeholder, or re-capture it with a working WebGPU screenshot path (headed browser / camera-seam framing)."
    expected: "A still that reads as the generated Putrajaya world, or an explicit maintainer sign-off that the recorded placeholder is acceptable for this phase."
    why_human: "Visual judgement; the shipped 1710-byte WebP is the UI-SPEC-sanctioned solid fallback (sidecar still.source='solid-fallback') because the WebGPU canvas does not composite into headless screenshots in this environment (16-04 task 3). 16-VALIDATION lists this as the phase's manual-only verification."
---

# Phase 16: Generator Roads, Spawn & Three-World Routing Verification Report

**Phase Goal:** Player can pick PUTRAJAYA_TEST from the same title shell as METRO/AMPANG, boot `?map=putrajaya_test` in the one build, spawn on a real Putrajaya road, and drive the road network while metro and Ampang stay green and the capture stays pristine
**Verified:** 2026-12-07T04:33:27Z
**Status:** human_needed (all automated tiers green; one visual sign-off pending)
**Re-verification:** No — initial verification

Every command below was re-run by the verifier against the working tree at `5e350a5`; nothing is quoted from a SUMMARY.

## Goal Achievement

### Observable Truths

| # | Truth (ROADMAP SC / requirement) | Status | Evidence (verifier-run) |
|---|----------------------------------|--------|--------------------------|
| 1 | GEN-01: parameterized `generate-world` verb (`--center`/`--bbox`/`--out`), no Putrajaya constants in the pipeline core, no geocoder | ✓ VERIFIED | `node toolkit/index.js generate-world --center 2.934,101.681 --bbox 2400x2000 --out builds/16-verify-probe` → `ok:true`, identical counts/graph/spawn to the committed world (only the out-derived name differs); no-arg `--from-pin` re-run below. Literal scan of `toolkit/lib/generate-world.js`: `putrajaya` appears only at line 16 (`ACTIVE_JSON_REL` pin path), USAGE docs (629-630) and the still path (927) — no `2.934`/`101.681`/`23844459`. `gen01Literals` check section PASS. |
| 2 | GEN-02: emitted world validates against the unchanged map schema; byte-stable across re-runs (identical SHA-256) | ✓ VERIFIED | `schemaBounds` PASS (`mapSchema.parse` against `tools/schemas/map-schema.js`, untouched in `28006cf..HEAD`). Independent determinism re-run: `generate-world --from-pin --out mods/putrajaya_test/overlay-probe/maps/putrajaya_test` → recomputed SHA-256 of the three probe outputs MATCH the committed sidecar 3/3 (`map.json 2cc27ea6…`, `landuse.png d2cf2f9f…`, `minimap.png 62e54a27…`); probe deleted, tree clean. |
| 3 | GEN-03: roads ship as `map.roads` graph and are painted into landuse (junction discs, bridge over water carve), tunnels dropped and counted, square `texture.bounds` from the same transform as placements | ✓ VERIFIED | `paintSolidity` PASS: every bridge-edge centreline ≥99% solid at ≤2 m steps, every degree≥3 junction centre solid, every pin water-ring interior non-solid. map.json: `texture.bounds` X span 2400 and Z span 2400, centred on 0; world bounds `±1200×±1000`; road-point extent exactly `[-1200,1200]×[-1000,1000]` → a road at the east edge maps inside `maxX=1200` (sanity computed by verifier). Counts: tunnels 6 features / 0 drivable parts dropped; bridges 28 features / 17 edges; clippedRoadFeatures 138 (= pin census); layerNeg 11; graph nodes 1500 (envelope 1400–1550), edges 1920 (1750–1950), largest component 1325 ≥ 1200, degree0 0. |
| 4 | GEN-04: deterministic spawn on a real drivable road (long, straight, land-side, inside bbox, heading respecting oneway, never bridge/roundabout), chosen way recorded, spawn-to-road ≈ 0 | ✓ VERIFIED | Sidecar spawn `osm_id 23844459`, position `[-337.84,169.23]`, yaw `-0.32894`, road 55 (avenue, width 14), length 803.4 m, straightness 0.998766. Verifier recomputed point-to-segment distance on the emitted data: **0.0054 m** (< 0.5 m); spawn yaw equals the containing segment yaw (diff 0.00000, cos 1.000000). `pickSpawn` skips `bridge`/`tunnel` edges, closed ways (roundabouts), water, outside-bbox and <60 m / <0.98-straightness ways; `oneway=-1` geometry is reversed upstream so heading follows travel direction. `spawn` check section PASS (recompute == emitted, largest component, heading dot > 0.999). |
| 5 | GEN-08: parameterising the rasteriser leaves Ampang byte-stable | ✓ VERIFIED | Verifier-recomputed Ampang SHA-256 = recorded constants: `map.json 81a9bb55…`, `landuse.png 12dd40ff…`, `minimap.png 819a4231…`; `ampangRerender` (default-opts re-render hash-equal) PASS; `node tools/check-minimap-landmarks.js` → `PASS ampang:9/9 dots 9/9 ground metro:9/9 dots 9/9 ground derived=true bounds=true landuse=true`. Zero changes under `mods/ampang/overlay/maps/` in the phase range. |
| 6 | ROUTE-01: PUTRAJAYA_TEST pickable from the same shell, boots `?map=putrajaya_test` in the one build (directory, `map.json.name`, `data-world`, URL all `putrajaya_test`), guarded `Rm` overlay splice with spike go/no-go | ✓ VERIFIED | `verify builds/putrajaya_test --scenario select --map-name putrajaya_test` → PASS (`buttonWorlds ["metro","ampang","putrajaya_test"]`, `observedMapName putrajaya_test`, `mapPathMatches`, `zeroOtherWorldFetches`, `singleBundleRequest`, `titleNotRemounted`, `hudRevealed`, 0 console errors). Drive scenario PASS with `hudSpeedDelta` and in-car HUD (`km/h`), no spawn override. Shell has exactly 3 cards in order (index.html:600/618/636), each `data-world` correct; build tree `maps/putrajaya_test/map.json` name `putrajaya_test`. Spike GO recorded with anchor count 1; `parseOk` (`node --check`) runs before every write; `--check`/`--revert` proven below. |
| 7 | ROUTE-02: world allowlist single-sourced across serve, serve-contract, deploy, verify, shell | ✓ VERIFIED | `toolkit/lib/worlds.js` exports frozen `['metro','ampang','putrajaya_test']`; serve.js:223, serve-contract.js:15, deploy.js:23, verify.js:26, toolkit/index.js:61 and tools/check-title-layout.js:40 all import it. No `['metro','ampang']` literal outside serve-contract's wrong-server fixtures (below its line-437 marker, by design). Shell's own literal `{metro:1, ampang:1, putrajaya_test:1}` is the documented static exception and is asserted set-equal by the check. `serve-contract builds/putrajaya_test` → PASS `presentCount 3`, `putrajayaDocumentOk`, `worldPathIsolation`, `GET /?map=putrajaya_test → 200`, `activeMapOccurrences 0`. |
| 8 | ROUTE-03: `captures/live` byte-pristine after all splice tooling; reverting the routing splice restores the overlay entry byte-identically | ✓ VERIFIED | `node tools/check-capture.js` → `checked 333 / matched 333`, `RESULT: unmutated`. Verifier-run splice round-trip on a scratch copy: start `6f54f7d8…` → revert empty-colliders → `34237762…` → revert worlds → **`7fd63c2c…` (pre-patch, byte-identical)** → re-apply worlds → `34237762…` → re-apply empty-colliders → `6f54f7d8…`; every leg `parses:true`, scratch dir deleted. `patch-worlds --check` and `patch-empty-colliders --check` both report PATCHED on the same entry. |

**Score:** 8/8 must-haves verified

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `mods/putrajaya_test/overlay/maps/putrajaya_test/{map.json,landuse.png,minimap.png}` | Generated world tree | ✓ VERIFIED | Present; hashes equal the sidecar `outputsSha256`; regenerated bytes identical. |
| `mods/putrajaya_test/overlay/generation-record.json` | Frozen sidecar provenance | ✓ VERIFIED | Pin/params/counts/graph/spawn/outputsSha256/splice/still recorded; no timestamps or RNG. |
| `toolkit/lib/generate-world.js` | Parameterized generator (graph, spawn, square bounds, sidecar) | ✓ VERIFIED | Exports used by the check; no Putrajaya constants in core paths. |
| `tools/generate-minimap.js` | `render(map, outDir, opts)` with legacy-identical defaults | ✓ VERIFIED | Ampang default re-render hash-equal; exports preserved. |
| `toolkit/lib/worlds.js` | Single-source allowlist | ✓ VERIFIED | Frozen list consumed by all five touchpoints. |
| `tools/patch-worlds.js`, `tools/patch-empty-colliders.js` | Guarded splices with `--check`/`--revert`, counted anchors, parse check | ✓ VERIFIED | Both PATCHED; round-trip reproduced by verifier. |
| `tools/check-putrajaya-world.js` | 11-section offline contract + `--self-check` | ✓ VERIFIED | PASS; self-check caught 4/4 mutations with all controls passing. |
| `mods/ampang/overlay/index.html` | 3-card shell per UI-SPEC | ✓ VERIFIED | 3 cards/buttons in order; shared `#34f5e9` accent, no new hue; WORLDS literal == worlds.js; still img present. |
| `builds/putrajaya_test` | One build carrying all three map trees + shell | ✓ VERIFIED | `maps: ampang, metro, putrajaya_test`; 3-card shell; still present; serve-contract presentCount 3. |
| `title/putrajaya_test-still.webp` | Third-card still | ⚠️ PLACEHOLDER | 1710-byte solid `#0d131a` fallback; sidecar `still.source: "solid-fallback"`; human sign-off requested below. |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| Title shell card/button | `?map=putrajaya_test` boot | `enter()` pick wiring | ✓ WIRED | Select CDP PASS: pick navigated, one map fetch `/maps/putrajaya_test/map.json`, no other-world fetches. |
| Overlay entry `Rm` | `/maps/putrajaya_test/` | Guarded ternary splice | ✓ WIRED | Spike GO; anchor count 1 before write; `node --check` passes; round-trip reverts to `7fd63c2c…`. |
| `toolkit serve` | `WORLDS_SET` | import | ✓ WIRED | serve-contract PASS; `activeMapOccurrences 0`. |
| `map.spawn` | `map.roads[55]` | point-to-segment | ✓ WIRED | 0.0054 m; heading cos 1.0; largest component. |
| `map.texture.bounds` | placements | same origin/bbox transform | ✓ WIRED | Square 2400×2400 centred; road extent reaches exactly ±1200 X inside maxX. |
| Bridge centrelines | landuse water carve | bridge repaint opts | ✓ WIRED | ≥99% boe-solid on every bridge edge. |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
|----------|---------------|--------|--------------------|--------|
| `builds/putrajaya_test` boot | map tree fetch | `/maps/putrajaya_test/map.json` served from the overlay tree | Yes (mapFetch200, name/path match, HUD live) | ✓ FLOWING |
| landuse raster | road/water/bridge paint | generated `map.roads` + pin water rings | Yes (solidity sampled on emitted PNG) | ✓ FLOWING |
| Title shell | `WORLDS`/card list | static HTML literal | Yes (3 buttons, pick drives boot) | ✓ FLOWING |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Offline phase contract | `node tools/check-putrajaya-world.js` | exit 0, PASS, 11/11 sections true | ✓ PASS |
| Self-check non-vacuous | `node tools/check-putrajaya-world.js --self-check` | exit 0, caught 4/4, controls 4/4 | ✓ PASS |
| Ampang + metro minimap landmarks | `node tools/check-minimap-landmarks.js` | exit 0, 9/9 dots / 9/9 ground both trees | ✓ PASS |
| Capture pristine | `node tools/check-capture.js` | 333/333 matched, unmutated | ✓ PASS |
| Three-world serve contract | `node toolkit/index.js serve-contract builds/putrajaya_test` | exit 0, PASS, presentCount 3 | ✓ PASS |
| Title select on putrajaya build | `node toolkit/index.js verify builds/putrajaya_test --scenario select --map-name putrajaya_test` | exit 0, PASS | ✓ PASS |
| Real-spawn drive | `node toolkit/index.js verify builds/putrajaya_test --scenario drive --map-name putrajaya_test` | exit 0, PASS, `hudSpeedDelta`, in-car | ✓ PASS |
| Ampang regression | `node toolkit/index.js verify builds/ampang --scenario select --map-name ampang` | exit 0, PASS | ✓ PASS |
| Metro regression | `node toolkit/index.js verify builds/metro --scenario boot --map-name metro` | exit 0, PASS | ✓ PASS |
| 3-card title layout | `node tools/check-title-layout.js builds/putrajaya_test` | exit 0, PASS 8/8 viewports, `failedMarkers: []` | ✓ PASS |
| Determinism re-run | `generate-world --from-pin` into probe, SHA-256 compare | 3/3 MATCH, probe deleted | ✓ PASS |
| Splice round-trip | revert/re-apply both splices on scratch copy | `7fd63c2c…` restored byte-identically, re-applied `6f54f7d8…` | ✓ PASS |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|-------------|--------|----------|
| GEN-01 | 16-03 | Parameterized generator verb | ✓ SATISFIED | Explicit `--center/--bbox/--out` run; literal scan clean |
| GEN-02 | 16-03 | Schema-valid, byte-stable world | ✓ SATISFIED | schemaBounds PASS; 3/3 SHA-256 re-run match |
| GEN-03 | 16-02/16-03 | Roads graph + paint, tunnels, square bounds | ✓ SATISFIED | paintSolidity PASS; counts; square bounds |
| GEN-04 | 16-03 | Deterministic spawn on real road | ✓ SATISFIED | osm 23844459; 0.0054 m recomputed; sidecar way recorded |
| GEN-08 | 16-02 | Ampang byte-stable | ✓ SATISFIED | Recorded hashes recomputed equal; default rerender equal |
| ROUTE-01 | 16-01/16-04/16-05 | Shell pick + boot new world, guarded splice | ✓ SATISFIED | Select/drive CDP PASS; spike GO; round-trip |
| ROUTE-02 | 16-01 | Single-sourced allowlist | ✓ SATISFIED | Imports verified; serve-contract PASS |
| ROUTE-03 | 16-01/16-05 | Capture pristine + splice reversible | ✓ SATISFIED | 333/333; `7fd63c2c…` restored |

No ORPHANED requirements: all eight IDs mapped to this phase are claimed by plans and satisfied.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| `title/putrajaya_test-still.webp` | — | Solid-fallback placeholder still (recorded, never silent) | ⚠️ Warning | Cosmetic only; routed to human verification, not a functional gap |
| `toolkit/lib/serve-contract.js` | 451-494 | `['metro','ampang']` literals | ℹ️ Info | Inside the wrong-server fixture functions (marker line 437) that deliberately simulate pre-Phase-10 servers; not a duplicated allowlist |

No TODO/FIXME/empty-implementation stubs were found in the phase's tracked files.

### Human Verification Required

#### 1. Third-card still: accept placeholder or re-capture

**Test:** Eyeball the PUTRAJAYA_TEST card still in `builds/putrajaya_test` (or `mods/ampang/overlay/title/putrajaya_test-still.webp`) and decide whether the recorded solid `#0d131a` placeholder is acceptable for this phase, or re-capture it with a working WebGPU screenshot path (headed browser or camera-seam framing).
**Expected:** A still that reads as the generated Putrajaya world, or an explicit maintainer sign-off that the recorded placeholder is acceptable.
**Why human:** Visual judgement. The shipped 1710-byte WebP is the UI-SPEC-sanctioned fallback (`generation-record.json` → `still.source: "solid-fallback"`); headless WebGPU canvas frames were near-black (mean luma 10) in 16-04. 16-VALIDATION lists this as the phase's manual-only verification.

### Gaps Summary

No functional gaps. All 8 must-have truths verify with re-run evidence: the generator is parameterized and deterministic, the world is schema-valid with a square texture bounds, the spawn is on a real road (0.0054 m), the three-world shell boots PUTRAJAYA_TEST in one build, the allowlist is single-sourced, Ampang stays byte-stable, and the capture is pristine 333/333 with the splice round-trip byte-identical. The only open item is human visual sign-off on the placeholder still.

---

_Verified: 2026-12-07T04:33:27Z_
_Verifier: OpenCode (gsd-verifier)_

## Human Verification Resolution (2026-12-07)

- Third-card still: **re-captured** at the user's request via the camera seam (commit 3174d3c) - real game frame, `still.source: game-camera`; the solid-fallback placeholder is superseded. Phase 16 human validation: passed.
