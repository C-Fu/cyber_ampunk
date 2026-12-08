---
phase: 14-bake-spikes-pinned-extract-shared-geo-module
plan: 04
subsystem: geo-constants-lock
tags: [height-census, width-solidity-sim, boe, locked-constants, geo-03, geo-04]
requires: ["14-03"]
provides:
  - toolkit/lib/geo/heights.js census-locked DEFAULT_HEIGHT_M=5 CLAMP=[3,300] LEVELS_FACTOR_M=3.66 with evidence header; bake manifest heightResolver.lockedFrom names census + pin
  - toolkit/lib/geo/widths.js WIDTH_TABLE + widthForClass locked from width-sim evidence (motorway 20 boulevard, trunk 16 boulevard, primary 14 avenue, secondary 11 avenue, tertiary 9 street, minor/residential/unclassified 8 street, service 4 street)
  - tools/simulate-width-solidity.js boe sim (exports runSimulation, LOCK_THRESHOLD_PCT=99) + width-sim/{widths.json,README.md} recorded evidence
  - .planning/phases/14-bake-spikes-pinned-extract-shared-geo-module/14-height-census.json honest bucket census for the active PBF pin
  - tools/check-geo-module.js GEO-04 widths equality/vocabulary/import block
affects: [14-05 final pin + COVERAGE banner, phase-15 viewer, phase-16 generator]
tech-stack:
  added: []
  patterns: ["census buckets recounted from pinned features and cross-checked against manifest counts before locking constants", "per-class isolated paint legs (base+water reused, class painted at candidate width) so each class solidity is attributable", "single-source constants with deep-equality gate widths.js == widths.json and tamper-negative check"]
key-files:
  created:
    - toolkit/lib/geo/widths.js
    - tools/simulate-width-solidity.js
    - .planning/phases/14-bake-spikes-pinned-extract-shared-geo-module/14-height-census.json
    - .planning/phases/14-bake-spikes-pinned-extract-shared-geo-module/width-sim/widths.json
    - .planning/phases/14-bake-spikes-pinned-extract-shared-geo-module/width-sim/README.md
  modified:
    - toolkit/lib/geo/heights.js
    - toolkit/lib/bake-extract.js
    - tools/check-geo-module.js
decisions:
  - "Census on the active PBF pin is fallback-dominant and reported plainly: default 464/485 (suspectShare 0.9567, fallbackDominant true); lockedDefaultM stays 5 because tileCertain=0 (<30) even though suspectShare>0.7; lockedClamp stays [3,300] (maxRenderHeight 100); LEVELS_FACTOR_M stays 3.66 (medianMPerLevel null, no tileCertain joined rows)"
  - "Overpass single attempt returned HTTP 502; recorded status unavailable with joinedBuildings 0 and medianMPerLevel null — pin never blocked, per plan"
  - "Every width class locked at its single lower bound max(startWidth-4, STACK floor) with 100% solid on both legs: motorway 20, trunk 16, primary 14, secondary 11, tertiary 9, minor 8, service 4; no residualGapPct classes (all zero)"
  - "Trunk real leg is vacuous: the pin contains zero drivable trunk centrelines, so real solidPct is recorded 100 at every candidate with the vacuity disclosed in widths.json lockRule and README; the synthetic leg governs the trunk lock"
duration: "~30 min"
completed: 2026-12-06
---

# Phase 14 Plan 04: Height Census Lock & Width Solidity Lock Summary

Height default/clamp/levels factor census-locked from the active PBF pin (`2026-12-06T095124Z__pbf`, 485 buildings: measured 7, levels 14, **default 464 — fallback-dominant at suspectShare 0.9567**, reported plainly, not buried) and per-carriageway widths locked by the offline boe solidity simulation (100% both legs at every lower bound: motorway 20, trunk 16, primary 14, secondary 11, tertiary 9, minor 8, service 4), with `check-geo-module` deep-equality gating `widths.js` against the recorded sim evidence.

## Locked values (the deliverable numbers)

**Heights** (`14-height-census.json` → `toolkit/lib/geo/heights.js`, manifest `heightResolver` sourced from the same exports):

- `lockedDefaultM 5`, `lockedClamp [3, 300]`, `levelsFactorM 3.66` — all three constants unchanged from 14-01, now census-evidenced (Pitfall 5 branches: suspectShare 0.9567 > 0.7 but tileCertain 0 < 30 → default stays 5; maxRenderHeight 100 ≤ 300 → clamp stays; medianMPerLevel null → factor stays)
- Buckets: `tileCertain 0, tileSuspectDefault5m 0, measured 7, levels 14, default 464` (sum 485 exact; quarantined 464 / clamped 0 overlays from bake counts, cross-checked against the manifest recount)
- `fallbackDominant true` — the default bucket dominates this pin (raw `height`/`building:levels` tags are sparse: only 21/485 buildings carry either); the 14-05 COVERAGE banner consumes this boolean and the bake already renders the fallback-dominant line from counts
- Overpass: `status unavailable` (single attempt, HTTP 502, 30 s timeout, `joinedBuildings 0`, `medianMPerLevel null`) — classification aid only, pin never blocked

**Widths** (`width-sim/widths.json` → `toolkit/lib/geo/widths.js` `WIDTH_TABLE`, bake manifest `widthTable` sourced from the import):

| class | locked m | type | bound max(start−4, floor) | synthetic % | real % |
|---|---:|---|---|---:|---:|
| motorway | 20 | boulevard | 20 | 100 | 100 |
| trunk | 16 | boulevard | 16 | 100 | 100* |
| primary | 14 | avenue | 14 | 100 | 100 |
| secondary | 11 | avenue | 11 | 100 | 100 |
| tertiary | 9 | street | 9 | 100 | 100 |
| minor (+residential/unclassified) | 8 | street | 8 | 100 | 100 |
| service | 4 | street | 4 | 100 | 100 |

\* Trunk real leg sampled 0 centrelines (the pin has no trunk ways): recorded vacuous 100 with disclosure in `lockRule` + README; synthetic leg governs. No class needed the cap fallback; `residualGapPct` is 0 everywhere. Under the shipped recipe the curb swath (width/2+5 m, min-radius clamps) keeps every painted centreline solid over water at all candidates ≥ bound — proven discriminating by a throwaway probe (unpainted water crossing 301/601 solid, carved voids detected after blur), not assumed.

## What was built

- **Task 1 — census lock** (`ad7ff64`): one-off census over the active pin (manifest `pathTaken` + `features.geojson` buildings), bucketed by the locked 14-LOCKS mapping verbatim (raw path via stored `height_source`: height→measured, levels→levels, else default; tile buckets zero on `pbf`), recount asserted equal to manifest counts, histogram/max recomputed, exactly one Overpass attempt (UA `cyber-ampunk-bake-extract/0.1`, 30 s abort), Pitfall 5 lock rule applied with numeric `lockRationale`. `heights.js` header now cites the census path + pin + date (constants equal the locked values); bake `lockedFrom` names `14-height-census.json` + pin, with `defaultM`/`clamp`/`levelsFactorM` already sourced from the imported constants and no local numeric literals.
- **Task 2 — width sim, TDD** (`5624406` RED skeleton exit 2 → `67b6b96` GREEN): `tools/simulate-width-solidity.js` copies `makeCanvas`/`setPx`/`fillRect`/`strokeLine` from `generate-minimap.js:47-80` with per-constant line citations, never requires sharp, paints base→water→curb→edge→asphalt→bridges on 2048² over a 2400 m square via geo `toGame`, downsamples 2×2 box + separable `[1,2,1]/4` blur, samples centrelines ≤2 m with boe solidity (R≥131 ‖ G≥127.5). Synthetic leg (perpendicular crossing + parallel 10 m landward) and real leg (pinned water scanline-carved, drivable painted per class, `parking_aisle` exclusion applied — 0 matched in pin) both recorded per candidate in `width-sim/widths.json` (deterministic sorted JSON) + human `README.md` with the PPJ-rejection note. Runtime ~2.6 s.
- **Task 3 — widths lock + gate** (`e1af541`): `widths.js` in the `KIND_STYLE` table+lookup shape (`*_link`→parent, unknown→minor entry, fresh copies), header citing `width-sim/widths.json` + recordedAt; bake manifest `widthTable` now the `WIDTH_TABLE` import verbatim; `check-geo-module` GEO-04 block asserts per-class deep equality vs `widths.json` (missing file = hard failure), residential/unclassified aliasing minor, every type in the schema `roadType` vocabulary (required from `map-schema.js`, no zod in widths.js), link/unknown lookups, and the bake import/`widthTable: WIDTH_TABLE` string scan.

## Verification (commands actually run)

- Task 1: `node tools/check-geo-module.js` exit 0 PASS; `node tools/check-bake-extract.js` exit 0 PASS (16/16).
- Task 2 RED: `node tools/simulate-width-solidity.js` exit 2 HARNESS ERROR before implementation; GREEN exit 0 with final JSON `{ok:true,...}`; throwaway acceptance recompute ALL PASS (lock rule recomputes from `solidPctByWidth`, bounds/types/candidates exact, README carries motorway 20 + PPJ + 99, exports correct, no sharp require); throwaway void probe 9/9 PASS (water carved both fill paths, blurred voids detected, unpainted crossing fails) — probe copies deleted, nothing extra committed.
- Task 3: `node tools/check-geo-module.js --self-check` exit 0 PASS (62 assertions, negatives detected); `node tools/check-bake-extract.js` exit 0 PASS; tamper test (motorway 20→21 in widths.js) exit 1 with `failures[0].check=widths` naming motorway, restored byte-identical and re-PASS.
- Final sweep: geo `--self-check` PASS, bake PASS, `check-cli-contract` PASS; capture-pristine hook 333/333 unmutated on every commit.

Requirements addressed: GEO-03 (default/clamp/levels factor locked from census with recorded evidence, junk quarantined/counted, `height_source` vocabulary unchanged, suspect bucket honest on the raw path), GEO-04 (per-carriageway table locked by offline boe sim on synthetic + real legs, types within schema vocabulary, PPJ reserves never used, `widths.js`≡`widths.json` enforced by check).

## Commits

- `ad7ff64` feat(14-04): census-locked height constants from active PBF pin
- `5624406` test(14-04): add failing width solidity sim skeleton (RED)
- `67b6b96` feat(14-04): width solidity simulation locks per-class widths
- `e1af541` feat(14-04): lock WIDTH_TABLE from sim evidence with equality gate

## TDD Gate Compliance

RED `5624406` (test commit, verify exit 2) precedes GREEN `67b6b96` (feat commit); no refactor commit needed. Gates satisfied.

## Deviations from Plan

### Auto-fixed Issues

None — no Rule 1–4 deviations were required. Two interpretation choices inside plan latitude, recorded for 14-05/Phase-16 consumers:

- **PBF census bucketing source:** finalized `features.geojson` retains no raw tags, so raw-path buckets are recounted from the stored `height_source` (the bake resolver's bucket record) and asserted equal to manifest counts before locking — never re-derived by feeding finalized props (which carry `render_height`) to the tile path.
- **Empty-class real leg (trunk):** the pin has zero trunk centrelines (and no literal `minor` ways — residential/unclassified bucket to minor with 182 ways). Trunk real solidity is recorded vacuous 100 at every candidate, disclosed in its `lockRule` text and the README note, keeping the lock recomputable from `solidPctByWidth` without fabricating samples. `medianMPerLevel` is likewise null on the raw path (no tileCertain rows), per the plan's literal tileCertain filter.

## Known Stubs

None. TODO/FIXME/placeholder scan over `widths.js`, `simulate-width-solidity.js`, `heights.js`, `bake-extract.js` edits: no matches. (Known honest limitations, not stubs: Overpass unavailable this run; trunk real leg vacuous as disclosed — both recorded in evidence files.)

## Threat Flags

None — no surface beyond the plan threat model: T-14-12 drift mitigated by the widths equality gate + heights single-literal rule (tamper-proven); T-14-13 Overpass non-blocking classification-only (502 recorded, lock from pinned buckets); sim paths are maintainer-local defaults resolving the repo pin (T-14-14 accept).

## Self-Check: PASSED

Verified on disk after writing this summary: `toolkit/lib/geo/widths.js`, `toolkit/lib/geo/heights.js`, `toolkit/lib/bake-extract.js`, `tools/simulate-width-solidity.js`, `tools/check-geo-module.js`, `14-height-census.json`, `width-sim/widths.json` + `README.md` present; commits `ad7ff64`, `5624406`, `67b6b96`, `e1af541` verified in `git log`; heights exports equal census locked values (5 / [3,300] / 3.66); no unintended deletions; working tree clean except this SUMMARY (committed with it). STATE.md/ROADMAP.md untouched (orchestrator-owned).
