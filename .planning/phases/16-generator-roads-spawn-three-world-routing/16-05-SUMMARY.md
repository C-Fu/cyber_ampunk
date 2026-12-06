---
phase: 16-generator-roads-spawn-three-world-routing
plan: 05
subsystem: validation
tags: [gen-01, gen-02, gen-03, gen-04, gen-08, route-01, route-02, route-03, cdp, title-layout, determinism, splice, capture]
requires:
  - phase: 16
    provides: generate-world verb + real putrajaya_test tree (16-03), worlds.js allowlist + guarded worlds splice (16-01), parameterised rasteriser + Ampang scaffold (16-02), three-world deploy + third card + still + empty-collider splice (16-04)
provides:
  - "tools/check-putrajaya-world.js full offline contract (+ --self-check 4/4 negative fixtures)"
  - "tools/check-title-layout.js 3-card backstops (17 copy strings, 768x1024 row, name-fit/button-in-card/pinned-row, partial-font, per-build tab order)"
  - "In-phase CDP proof on builds/putrajaya_test: boot/walk/drive/select/select --direct-url/title PASS"
  - "Ampang + pristine metro regression and the verbatim VALIDATION full suite green"
affects: [18]
tech-stack:
  added: []
  patterns:
    - "Hard-coded expectation constants (hashes, census counts, spawn lock, splice states) never read back from the tree under test"
    - "--self-check runs the SAME section predicates over in-memory mutations and requires each to fail while the unmutated control passes"
    - "Composed splice round-trip: each guarded splice reverts and re-applies to its recorded SHA, ending at the current entry state"
key-files:
  created: []
  modified:
    - tools/check-putrajaya-world.js
    - tools/check-title-layout.js
key-decisions:
  - "Spawn osm_id is compared from the sidecar (map.spawn carries only position/yaw/road); both are cross-checked equal"
  - "Water interiors are sampled at a guaranteed even-odd interior point, not the raw centroid (ring 0 is concave: its centroid lies outside the polygon)"
  - "Splice round-trip composes both splices (revert empty-colliders -> 34237762, revert worlds -> 7fd63c2c, re-apply worlds -> 34237762, re-apply empty-colliders -> 6f54f7d8) so the plan's pre-patch constant and the current entry state are both proven"
  - "Button row is asserted pinned on the shared bottom edge: the UI-SPEC sanctions the 2-line wrap of ENTER PUTRAJAYA_TEST, so identical top y is impossible by construction"
  - "Determinism compares the three output hashes plus sidecar outputsSha256/counts/graph/spawn; params.out, splice.sha256 and still.source are excluded by design (documented in the check)"
  - "Water rings are re-derived locally (waterPolysFromFeatures is not exported); the check also asserts the spawn winner is identical without them, so the local copy cannot hide a water-dependent spawn"
patterns-established:
  - "A phase check that can prove its own gates non-vacuous (--self-check mutations) is the template for later phase gates"
requirements-completed: [GEN-01, GEN-02, GEN-03, GEN-04, GEN-08, ROUTE-01, ROUTE-02, ROUTE-03]
duration: ~45min
completed: 2026-12-07
---

# Phase 16 Plan 05: Full Suite, CDP Proof & Regression Summary

**Every GEN/ROUTE requirement now runs as a measured gate: the full offline phase check (11 sections, 4/4 self-check mutations caught), the 8-viewport 3-card title gate, and real-build CDP boot/walk/drive/select/direct-url/title proof on builds/putrajaya_test with Ampang + pristine metro regression and the verbatim VALIDATION full suite green.**

## Performance

- **Duration:** ~45 min (approximate; the plan start was not stamped)
- **Tasks:** 3/3
- **Files modified:** 2 (both check scripts; tasks 2–3 are proof-only over gitignored build outputs)

## Task Commits

1. **task 1: Expand check-putrajaya-world to full contract + title-layout backstops** - `13eeb5a` (feat)
2. **task 2: CDP in-phase proof on builds/putrajaya_test** - no commit (proof-only; no tracked changes)
3. **task 3: Regression minimum + exact VALIDATION full suite** - no commit (proof-only; no tracked changes)

## Verify results per task

### Task 1 (offline contract)

- `node tools/check-putrajaya-world.js` → exit 0 `{"ok":true,"verdict":"PASS","checks":{ampangHashes:true,ampangRerender:true,schemaBounds:true,determinism:true,spawn:true,counts:true,paintSolidity:true,shellStatic:true,spliceRoundTrip:true,allowlistScan:true,gen01Literals:true}}`
- `node tools/check-putrajaya-world.js --self-check` → exit 0 `{"ok":true,"verdict":"PASS","caught":{nonSquareBounds:true,wrongNameTree:true,spawnOffRoad:true,duplicateThirdCard:true},"controls":{all true},"caughtCount":4,"total":4}`
- `node tools/check-title-layout.js builds/putrajaya_test` → exit 0 PASS, 8/8 viewports (1280x720, 1366x768, 1536x864, 1920x1080, **768x1024**, 375x812, 320x568, 640x360), 359 markers, `partialFont.readableShell:true`, no failed markers, 24.5 s.
- `node tools/check-title-layout.js builds/ampang` → exit 0 PASS, 8/8 viewports (regression of the extended check on the two-map build; not required by the plan chain but run to prove no two-card-era marker was weakened).
- `git diff tools/run-verify-gate.js` empty (never touched).

### Task 2 (CDP proof on builds/putrajaya_test, 6/6 PASS)

| Leg | Verdict | Key markers |
|---|---|---|
| boot --map-name putrajaya_test | PASS | booted, mapFetch200, mapNameMatches/PathMatches, shellHandedOff, observedMapName putrajaya_test |
| walk --map-name putrajaya_test | PASS | same + HUD live |
| drive --map-name putrajaya_test | PASS | **hudSpeedDelta true**, real spawn (no override), audioRunning |
| select --map-name putrajaya_test | PASS | buttonWorlds [metro,ampang,putrajaya_test], singleBundleRequest, zeroOtherWorldFetches, titleNotRemounted, hudRevealed |
| select --direct-url | PASS | all three deep links (metro/ampang/putrajaya_test): noShellOnDirect, singleBundleRequest, mapPathMatches, hudRevealed |
| title | PASS | zero-preload: no map/kit/ktx2/bundle/audio requests, no canvas, no WebGPU adapter call; 9 requests total (document, 2 fonts, 2 icons, manifest, 3 title stills) |

**Spawn mode recorded (recon first, assert second):** the bundle spawns the player **in-car** on this world — the boot/walk probe shows the driving HUD (`hudToken: "km/h"`, hudSignals true) with no F-prompt interaction; the drive leg passed from that real spawn (HUD speed delta after `w`). No teleport/spawn override was added.

### Task 3 (regression minimum + verbatim full suite)

| Leg | Verdict |
|---|---|
| ampang select --direct-url | PASS (worlds [metro,ampang], all per-world markers true) |
| ampang drive --map-name ampang | PASS (hudSpeedDelta, mapPathMatches) |
| ampang title | PASS (3-card shell, bothWorldButtonsEnabled true, buttonWorlds [metro,ampang,putrajaya_test], zero pre-pick map/kit/ktx2/bundle/audio) |
| metro boot --map-name metro | PASS |
| metro drive --map-name metro | PASS (hudSpeedDelta) |
| serve-contract builds/putrajaya_test | PASS (presentCount 3 [metro,ampang,putrajaya_test], putrajayaDocumentOk, worldsByteDistinct true, worldPathIsolation true) |
| check-putrajaya-world | PASS |
| check-minimap-landmarks | PASS (9/9 dots, 9/9 ground both trees, derived true, bounds true) |
| check-capture | 333/333 unmutated |
| putrajaya select --direct-url | PASS (three worlds) |
| putrajaya drive --map-name putrajaya_test | PASS (hudSpeedDelta) |

No metro title leg (pristine metro has no static shell). builds/putrajaya_test and builds/ampang already matched the current overlay entry (`6f54f7d8…`) before the CDP rows, so no redeploy was needed (manifest kinds three-world / ampang-base verified).

**VALIDATION full suite (16-VALIDATION line 23), run verbatim in order:** `check-putrajaya-world → check-minimap-landmarks → check-capture → verify builds/putrajaya_test --scenario select --direct-url → verify builds/putrajaya_test --scenario drive --map-name putrajaya_test` → all exit 0.

## Determinism hashes (re-run `generate-world --from-pin` into a gitignored tmp tree, SHA-256 equal to committed)

- `map.json` `2cc27ea6ca1456cce467dfb81d5a642a8f5884d11e9e33049a7d3ef2975feaae`
- `landuse.png` `d2cf2f9f1352d938477fbf0d8542e2cddee993b0506e9ffd737b278ac8f4a693`
- `minimap.png` `62e54a2731d89765bd1fa3104e44b699e5753113bc664073eac0cee3371750ca`
- Sidecar `outputsSha256`, `counts`, `graph` and `spawn` identical between re-run and committed generation-record.json.

## Files Created/Modified

- `tools/check-putrajaya-world.js` — full offline contract: schemaBounds, determinism, spawn (osm 23844459, ±5 m, ±0.02 rad, point-to-segment <0.5 m, heading dot >0.999, largest component), counts + envelope, boe paint solidity (bridge centrelines ≥99%, junction discs, water interiors), shell static (3 cards/buttons/WORLDS literal/still), composed splice round-trip, allowlist scan, GEN-01 literal scan; `--self-check` runs the same predicates over 4 mutations.
- `tools/check-title-layout.js` — 17 copy strings (incl. Three cities tagline), putrajaya button/ZWSP hooks, three stills, 768x1024 desktop row, card-name-fit / button-inside-card / pinned-button-row backstops, partial-font readable-shell marker, last-button tab order derived from the served build.

## Decisions Made

- Hard-coded expectations only (hashes, census, spawn lock, splice states) per T-16-12; nothing is read back from the tree under test to define its own pass condition.
- `--self-check` evaluates the same section predicates used by the normal run, with both a mutated run (must fail) and an unmutated control (must pass), so a mutation can neither pass silently nor "fail" a vacuous section.

## Deviations from Plan

### Auto-fixed / interpretation issues

**1. [Rule 1 - Bug] Spawn `osm_id` lives in the sidecar, not `map.spawn`**
- **Found during:** task 1 first run (spawn section failed with `emitted undefined`)
- **Issue:** `map.spawn` is `{position, yaw, road}`; `osm_id` is recorded in `generation-record.json`.
- **Fix:** the spawn predicate reads `osm_id` from the sidecar spawn and position/yaw/road from `map.spawn`, and cross-checks the sidecar's position/yaw/road equal `map.spawn`'s.
- **Committed in:** `13eeb5a`

**2. [Rule 1 - Bug] Concave water ring centroid is outside the polygon**
- **Found during:** task 1 first run (`water ring 0 centroid … is solid`)
- **Issue:** ring 0 (28 vertices, near the map corner) is concave; both its shoelace centroid and vertex average lie outside it, so the sample hit solid land.
- **Fix:** an even-odd interior point is computed per ring (widest span between sorted edge crossings at a candidate z, verified inside) and asserted non-solid.
- **Committed in:** `13eeb5a`

**3. [Documented interpretation] Splice round-trip composes both guarded splices**
- **Found during:** task 1 design
- **Issue:** the plan's literal `apply → revert → SHA == 7fd63c2c` predates 16-04's empty-collider splice; the entry now also carries that splice, so reverting only the worlds splice cannot reach `7fd63c2c`.
- **Fix:** in a tmp copy: revert empty-colliders (→ `34237762…`), revert worlds (→ `7fd63c2c…` the plan constant), re-apply worlds (→ `34237762…`, parses), re-apply empty-colliders (→ `6f54f7d8…` the current entry state); then `--check` on the real entry reports patched:true spliceCount:1 for both tools. Full round-trip identity proven, nothing weakened.
- **Committed in:** `13eeb5a`

**4. [Documented interpretation] Button row pinned on the shared bottom edge, not identical top y**
- **Found during:** task 1 first title-layout run (`buttonTopsAligned` false: putrajaya top 605.92 vs 613.52, bottoms all 657.52)
- **Issue:** the UI-SPEC sanctions the 2-line wrap of `ENTER PUTRAJAYA_TEST` at 3-across widths, and the pin rule is `margin-top:auto` inside `flex:1` bodies — the shared edge is the bottom; identical top y is impossible while the sanctioned wrap exists.
- **Fix:** marker `buttonRowPinned` asserts identical bottom y (≤0.5 px) on every ≥768 px row and records tops. No shell CSS changed; no existing marker weakened.
- **Committed in:** `13eeb5a`

**5. [Documented interpretation] Determinism sidecar comparison excludes three non-deterministic fields**
- **Found during:** task 1 design
- **Issue:** a re-run sidecar differs only in `params.out` (tmp path), `splice.sha256` (entry state at generation time, owned by spliceRoundTrip) and `still.source` (set by the still tool after emit).
- **Fix:** the check compares `outputsSha256`, `counts`, `graph` and `spawn` exactly and documents the three exclusions inline.

**6. [Documented interpretation] Water rings re-derived locally**
- **Found during:** task 1 design
- **Issue:** `waterPolysFromFeatures` is not exported by generate-world.js, and the plan's files_modified covers only the two check scripts.
- **Fix:** the check reproduces the 20-line recipe and additionally asserts `pickSpawn` returns the identical winner with water omitted, so the local copy can never mask a water-dependent spawn.

**Total deviations:** 6 documented (2 Rule 1 fixes, 4 interpretation decisions with evidence).
**Impact on plan:** none on the shipped world bytes or builds; the gates are equal or stronger than the plan text.

## Issues Encountered

- PowerShell `>` redirection writes UTF-16LE: the first full title-layout run was captured that way and re-read as UTF-16 for inspection (the run itself was PASS).
- `git status` clean after `13eeb5a`; captures/live pristine (capture hook 333/333 on the commit and in the full suite).

## Known Stubs

None from this plan. The third-card still remains the recorded solid-fallback placeholder from 16-04 (a maintainer re-capture item, not a stub introduced here); this plan only asserts its file presence/size/sidecar source, never its visual content.

## TDD Gate Compliance

Not applicable — plan type is `execute`, not `tdd`.

## Next Phase Readiness

- Phase 16 proof is complete: every GEN/ROUTE requirement is asserted by a runnable command; gate row assembly/perf stays in Phase 18 (tools/run-verify-gate.js untouched).
- Bridge-deck solidity is proven offline (boe sampling ≥99% on every bridge centreline) per RESEARCH Q7; the scripted bridge drive row remains Phase 18 GATE-01.
- Open item carried forward: re-capture the putrajaya title still with a working WebGPU screenshot path (16-04 fallback).

## Self-Check: PASSED

Both files present and committed (`13eeb5a`); `node --check` clean on both; full check, self-check, title-layout (putrajaya + ampang), six CDP legs, six regression legs, serve-contract, capture 333/333 and the verbatim full suite all exit 0.
