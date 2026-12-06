# Phase 13 Plan 02: Sign-Row Live Probe + Denser Signage Summary

**The stride-6 row order is proven against the live instancer (authored rotY 0.7/scale 1.3 reads back exactly; the swapped control is told apart), the Saloma `rotY` degrees bug is confirmed live at 116.6° and corrected to π/2, and the Ampang map now carries 473 mount-pinned, street-facing, lit-index signs and 12 real billboards — all seed-deterministic generator output.**

## Performance

- **Duration:** ~1 session (three probe runs, four generator iterations against the new gate)
- **Completed:** 2026-12-05
- **Tasks:** 3 (live probe tracer, emitter + gate, engine docs)
- **Files modified:** `tools/generate-map.js`, `tools/landmarks/data.js` (Saloma rotY), `docs/engine/map-city-kit.md`, `tools/schemas/map-schema.js`, both map trees; new `tools/probe-sign-instancer.js`, `tools/check-sign-rows.js`, `sign-meta.json` (both trees)

## Accomplishments

- **Live probe PASS** (`builds/verify-artifacts/sign-instancer-probe.json`): rows `[0,-6,7,-300,0.7,1.3]`, `[1,6,12,-320,2.0,0.7]` read back from `city:signs` as rotY 0.7/scale 1.3 and 2.0/0.7 (within 1e-3); the swapped control `[0,-6,7,-340,1.3,0.7]` reads back as rotY 1.3/scale 0.7. Stride 6 is `[assetIdx, x, yOff, z, rotY, scale]`; no migration. (The plan's `atan2(e[2],e[0])` yields −θ for three's column-major Y-rotation; the probe records both and gates on `atan2(e[8],e[0])`.)
- **Saloma rotY unit confirmed and fixed:** live instance at (−150, −230) reads 2.035406 rad = **116.62°** (90 mod 2π) — `data.js` stored degrees where the engine reads radians. Fixed to `Math.PI / 2`; generator clearing logic now reads radians directly, preserving the alongZ decision. Map diff vs HEAD is exactly one placement value (`90 → 1.5707963267948966`); `buildings`/`towers`/`fillers`/`lamps`/`roads` arrays are byte-identical.
- **Real negative recorded:** `check-sign-rows.js` written first and run against the pre-change map — FAIL (345 signs; mount drift on most rows from the flat `yOff = 3 + rand·12`; windows/hue/lit-indices/screens all fail). All five mutants (`swap-fields`, `mount-drift`, `sliver-screen`, `dead-hero`, `count-low`) FAIL for their intended reasons on the new map.
- **New emitter:** per-section seeds (`signs 20261124^0x5249474e`, screens separate); compact 6-sign midpoint clusters on width≥12 segments (len≥60) with tiers 4/3/4/3/4/3 (every 4th cluster carries a Tier-2 big board, 200 m spacing enforced globally), KLCC ring signs every 4.5 m alternating side/tier, per-variant mount pinning (±1.45 m, clamped to facade), facade rule (`height·scale ≤ 0.34×facade` in-generator; checker asserts 0.35), street-facing rotation (blade = facadeRotY−π/2, flat = +π/2), tone-band caps per cluster/ring window, and final index-order assignment putting all 236 Tier-2/Tier-3 signs on lit/steady/not-dim indices (319 of 473 indices are good).
- **Final map:** 473 signs (Tier-2: 5, Tier-3: 231, Tier-4: 237), 41 skipped slots (facade/adjacency rejects + dropped unrepairable clusters), 443 anchored windows passing via the Tier-3 fallback recorded by the checker. Screens are now real billboards: `[1, x, 6, z, rotY, 6, 8]` parallel to their nearest road.
- **Fixer's gates untouched and green:** `check:landmarks`, `check:landmark-pack`, `check:minimap-landmarks` (9/9), `check-map-bounds` all PASS after regeneration; two generator runs print identical sha256 (`7aa74487…`); drive scenario PASS on the redeployed build; `check-perf-budget` PASS at 473 signs (callsP95 29/34) — no ladder step needed.
- **Docs:** `map-city-kit.md` §4 lamps/wires/screens rows corrected to the real decodes with deobfuscated line cites; new §4.1 "The per-instance seed"; schema comments corrected (shapes unchanged, `validate:schemas` PASS).

## Files Created/Modified

- `tools/probe-sign-instancer.js` — temp-build live probe (signs + Saloma instance read-back)
- `tools/check-sign-rows.js` — static gate: rows/mount/facade (via sign-meta), anchored 40 m tier windows, 80 m hue, 24 m adjacency, 200 m big-board spacing, lit indices via replicated `ev`, screens; `--self-check` (5 mutants), `--deterministic`
- `tools/generate-map.js` — §5/§6 rewrite (tiers, clusters, ring, index order, real screens), `sign-meta.json` output, `--print-sign-meta`, `sha256` in verdict line, radians clearing fix
- `tools/landmarks/data.js` — Saloma `rotY: Math.PI / 2` with provenance comment
- `mods/ampang/overlay/maps/{ampang,metro}/map.json` + `sign-meta.json` — generator output (PNGs regenerated, unchanged bytes)
- `docs/engine/map-city-kit.md`, `tools/schemas/map-schema.js` — decode corrections

## Decisions Made

- **Window semantics reconciled:** the plan's "every 40 m window" cannot hold over 16.5 km of road with a 520-sign cap (it would need ~2,500 signs). The checker asserts anchored ±20 m windows at each sign (both sides of its road) — every sign-bearing window must meet the tier minimums; empty corridor between clusters is the UI-SPEC's clustered-density model. The KLCC ring is measured as one continuous loop.
- **Checker road assignment** honours the generator's meta road when the sign is verifiably within 30 m of it (junction corners make pure nearest-segment a coin flip — measured 11.5 m vs 11.7 m); the distance bound is re-verified independently.
- **`sign_20` band = green** in both tables: the plan's band list omitted it (its glow `[0.268,1,0.229]` is green). `sign_14` remains in no tier and is never emitted, per plan tables.
- **Adjacency emitted stricter than gated:** generator forbids any same-variant pair within 24 m (checker allows ≤2 anchored), after a measured anchored-count failure.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Saloma degrees bug confirmed live; generator clearing conversion updated with it**
- **Found during:** Task 1 probe (116.62°)
- **Fix:** `data.js` rotY 90 → π/2; `generate-map.js` clearing `sin(p.rotY)` in radians (decision preserved, buildings byte-identical proven).
- **Files modified:** `tools/landmarks/data.js`, `tools/generate-map.js`

**2. [Rule 1 - Bug] Window/hue/adjacency semantics needed three reconciliations (anchored windows, meta-road assignment, ring loop)**
- **Found during:** Task 2 gate iterations (junction assignment steals, ring tail truncation, anchored adjacency count)
- **Fix:** as recorded under Decisions; each iteration recorded by the checker flipping from FAIL to PASS on the specific marker.
- **Files modified:** `tools/generate-map.js`, `tools/check-sign-rows.js`

## Verification

- `node tools/probe-sign-instancer.js` → PASS (rows exact, swapped detected, Saloma 116.62° recorded)
- `node tools/check-sign-rows.js` (pre-change map) → FAIL as required (345 signs, mount drift) — recorded as the real negative
- `node tools/check-sign-rows.js` → PASS (473 signs, all markers true); `--self-check` PASS (5/5 mutants fail correctly); `--deterministic` PASS (identical sha256 across runs and file)
- `npm run check:landmarks`, `check:landmark-pack`, `check:minimap-landmarks`, `check-map-bounds` → PASS
- `node toolkit/index.js verify builds/ampang --scenario drive --map-name ampang` → PASS; `node tools/check-perf-budget.js` → PASS (29/34 calls)
- `npm run validate:schemas` → PASS
