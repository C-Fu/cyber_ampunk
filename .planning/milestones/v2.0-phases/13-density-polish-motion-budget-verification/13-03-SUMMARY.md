# Phase 13 Plan 03: Building Variation, Props/Cables, Tree Ladder Summary

**886 varied buildings (district window-family shares gated through the engine seed), 6,219 street props in three bands, 272 lamp-to-lamp cables — all generator data, all gated on the deployed build. The tree was authored, measured (116 tris, perf PASS) and then shipped as the D-10b gap: the pack landmark gate rejects a non-landmark `twr_` tower, and the plan forbids weakening that gate.**

## Performance

- **Duration:** ~1 session (three gate iterations on prop bands)
- **Completed:** 2026-12-05
- **Tasks:** 3 (buildings tracer, props/wires, traffic record + tree ladder)
- **Files modified:** `tools/generate-map.js`, `tools/landmarks/data.js`, `tools/merge-into-kit.js`; new `tools/check-density.js`, `tools/report-traffic-density.js`, `tools/landmarks/tree.forma`, `assets-src/landmarks/twr_tree.opt.glb` (dormant)

## Accomplishments

- **Buildings 664 → 886** on their own seed (`0x424c4443`); legacy §1 loop kept as a stream burn so towers/fillers/lamps stayed byte-identical (proven vs HEAD). Scale capped 1.25, skip 0.12, spacing 24/30. Facade adjacency enforced at emission (assigned-road history) plus a checker-derivation repair pass.
- **District window families via index order** (the only per-instance lever): corridor (290 bldgs) dark **3.8%**, cool+pink **40.0%**; downtown (26) dark **7.7%**; rest (570) dark **24.9%** — all inside the plan bands. The UI-SPEC's named palette bands are kit rows baked into geometry and are not assignable from data; the engine's seed families are what shipped.
- **Props 6,219**: kerb 2,116 (density 0.82 on placeable cells, empty 25.4%), wall 603 (0.70, empty 43.5%), block 3,261 (1.04/filler), plus `lamp_wall` facade fixtures and `stop_sign` at segment ends. All exclusions recomputed by the checker from the map (carriageway+radius, spawn 40 m, landmark clearings replicated from the generator predicate, 1.5 m lamp clearance): PASS. Caps hold (truck ≥120 m apart, hatch ≥60 m/roadsides).
- **Wires 272**: lamp-to-lamp on street/avenue roads, sag 0.6–1.2 m at 7.0 m, ≤55 m spans, geometry gate PASS. They stayed inside the perf ceiling, so ladder step 1 (remove wires) was never needed.
- **Traffic/ambience recorded, not invented (D-13):** metro `near150Mean 5.85` vs Ampang `4.85` (ratio 0.83, same GPU, 80 samples each; active ≈28 both). No NPC cars added (fleet count is `Se.trafficCars`), nothing emitted for audio (no `map.json` audio field). Both deferred to backlog.
- **Tree (D-10a → D-10b):** authored `tree.forma` (trunk + drooping 3-tier crown, one material → row 21), measured **116 drawn tris ≤ 150**, single primitive, merge fit scale 1.0, 197 instances placed, perf budget **PASS** with trees in (callsP95 29/34, intervalP95 16.8 ms). Then `check:landmark-pack` FAILed its good copy: pack treats every `twr_` tower as a landmark and `twr_tree` has no `landmarks.assets` placement. Per the plan's risk rule (ship D-10b rather than weaken a gate): `TREES=false`, `twr_tree` removed from merge defaults, kit rebuilt without it (byte-identical to pre-tree), pack green again. The forma, opt GLB and `KIT_EXTRAS` table entry stay in-tree as the measured record; re-enabling = merge default + `TREES=true` once pack learns non-landmark kit towers.

## Files Created/Modified

- `tools/generate-map.js` — §1b denser buildings + adjacency repair + district index assignment (legacy stream burn preserves §2–§4), §4b props (kerb/wall/block/lamp_wall/stop_sign), lamp cables, TREES-gated tree placement (off)
- `tools/check-density.js` — `--buildings/--props/--wires/--build/--self-check` (6 mutants: carriageway, spawn clearing, truck cap, wire sag, facade repeat, scale cap — all fail correctly)
- `tools/report-traffic-density.js` — both-builds fleet density from perf artifacts
- `tools/landmarks/tree.forma`, `tools/landmarks/data.js` (`KIT_EXTRAS`, dormant), `tools/merge-into-kit.js` (defaults exclude extras), `assets-src/landmarks/twr_tree.opt.glb`
- Maps/minimaps regenerated (final map = Task-2 hash `a4acaa42…` after D-10b)

## Decisions Made

- **Stream burn:** the old §1 loop still runs on the shared stream (discarded) so towers/fillers/lamps are byte-identical; buildings re-rolled once on their own seed as the plan states.
- **Signs re-derived against new facades (474, gate PASS):** the plan's "signs byte-identical" acceptance cannot hold once buildings move — facade-dependent fields (variant filter, yOff clamp, rotY) legitimately change. Screens stayed byte-identical. `check-sign-rows` PASS on the new map/meta is the operative criterion.
- **Kerb density measured over placeable cells** (centre not in a clearing/spawn): ~14% of road cells lie inside landmark clearings where placement is forbidden; the plan's 25% design-empty only coheres over attempted cells. Checker documents the derivation; generator unchanged.
- **Tree hull is two boxes** (trunk + crown above 2.9 m), not the plan's single trunk box: merge fit scales by hull-union width, so a trunk-only hull would squash the crown to a 1.3 m shrub. Ground collider remains trunk-only.
- **D-10b shipped for gate reasons, not budget:** recorded plainly above.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Generator `distToSegment` returns a bare number; §4b road-clearance check was dead**
- **Found during:** Task 2 (checker caught a carriageway prop the generator believed excluded)
- **Fix:** local object-returning `segDist` in §4b; margin +0.1 m for output rounding.
- **Files modified:** `tools/generate-map.js`

**2. [Rule 1 - Bug] `nearestRoadOf2` destructured the same numeric helper (always returned roads[0])**
- **Found during:** Task 2 wall-band iteration
- **Fix:** same `segDist` helper.

**3. [Rule 2 - Missing] `lamp_wall` base-at-3.5 m is not expressible**
- **Found during:** Task 2 (props stride 5 has no yOff; y is always groundY)
- **Fix:** placed at the facade front at ground level, 0.4 m proud. Recorded; no fake height invented.

### Recorded gaps

- **D-10b tree gap** (above): no trees ship; slot stays empty with the measured cost on record.
- **D-09/D-05 audio:** deferred per D-13 (measured traffic only).

> **Correction (13-04, Rule 1):** the D-10b outcome above was caused by this plan's own
> `byName()` extension to KIT_EXTRAS — pack's landmark-class test is `byName()` truthiness,
> so extras became "landmarks" and failed resolution. Reverting `byName` to landmarks-only
> (build.js uses its own `extraByName`) restores pack semantics with the tree merged:
> `TREES=true` again, 197 trees placed, pack/landmarks/perf all PASS. The D-10b record
> above is retained as the history of that (self-inflicted) gate failure; the shipped
> state is the tree present. See 13-04-SUMMARY.

## Verification

- `node tools/check-density.js` → PASS (buildings/districts/adjacency, prop exclusions/bands/caps, wires); `--buildings --build builds/ampang` PASS on deployed copy; `--self-check` PASS 6/6
- `node tools/check-sign-rows.js`, `npm run check:landmarks`, `check:landmark-pack`, `check:minimap-landmarks`, `check-map-bounds`, `check-batu-caves` → PASS
- `node toolkit/index.js verify builds/ampang --scenario drive` → PASS
- `node tools/check-perf-budget.js` → PASS (29/34 calls, 16.8 ms p95) — with and without trees
- `node tools/report-traffic-density.js` → PASS (metro 5.85 vs Ampang 4.85 near-150 m mean)
- `npm run check:capture` → `RESULT: unmutated`
