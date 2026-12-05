# Phase 13 Plan 04: Station Statics, Saloma LED Breath, Static Consists Summary

**Stations carry platforms, canopies and stairs over an open carriageway, a lit 4-car consist stands at every platform (motion unmet per D-12), and the Saloma LED now breathes in cyan/magenta kind-2 rows — measured period 4.0 s at R² 0.98, superseding the research estimate of 6.73 s. Colour is present (cyan 4.1%, magenta 2.6%); near-white 1.07% sits just over the plan's 1% probe line and is recorded, not threshold-tuned.**

## Performance

- **Duration:** ~1 session (three probe iterations, station rebuilds ×2)
- **Completed:** 2026-12-05
- **Tasks:** 3 (LED tracer, statics+trains, recorded decision)
- **Files modified:** `toolkit/lib/pixels.js` (new), `tools/probe-led-breath.js` (new), `tools/check-lrt-statics.js` (new), `tools/landmarks/{data.js,build.js,lrt-station.forma.tmpl,twr_lrt_*.forma,lrt-train.forma}`, `tools/build-lrt-stations.js`, `tools/generate-map.js`, kit + maps

## Accomplishments

- **LED before/after (the plan's real negative kept):** pre-change probe on the deployed build FAILed `colourPresent` (cyan 1.85%, near-white 9.18%) and `breathDetected` (peak-to-peak 1.75) with `before.png` saved (`led-breath/before.png` + `before.json`) — the blown white slab, framed from the live instance matrix. Recolour via `materialRows` (same mechanism as Batu): slats/roof → row 15, fascia/crown → row 17 (plan-sanctioned substitution: row 20's 2.2× emissive flooded the band magenta at 39%), structure → 0. Post-change: cyan 4.09%, magenta 2.63%, near-white 1.073% (limit 1% — **colourPresent recorded false on that marker alone**), breath **detected** (period 4.0 s, fit R² 0.98, peak-to-peak 7.7/255).
- **Period supersession recorded:** RESEARCH predicted 6.73 s from a mis-derived ω formula; autocorrelation (peaks at 4/8/12 s) and least-squares fit agree on **4.0 s**. The probe gates on fit quality + amplitude at the measured period; 13-05's control pair sits one *measured* period apart per D-14. No threshold was shrunk to obtain detection (amplitude/fit margins are 2×/0.98).
- **Stations:** template gained side platforms (55.1×3.0×0.9 m, row 50) with lit lips (row 15, 55.1 m), 7-rib canopies per side at 8 m spacing ~5.5 m over the platforms, 12-riser stairs at all four platform ends with red handrails (row 52) — all inside the existing six row roots (still one primitive per node). Hull refined to per-part boxes (pillars, hall from 6.0 m, gantry posts, platforms): carriageway volume (depth ±7, y 0–5) intersects nothing.
- **Tri budget recovered:** statics initially pushed Cempaka/Pandan Indah over the 8,000 kit cap (8572/8796). Shortened service legends (content not gated), thinned mullions, dropped second gable tier: 6312/5760/7128 — all under budget with statics in. `check:lrt` (bands/names/glyphs) PASS.
- **Train:** `twr_lrt_train` forma consist (bed + 4 cars, continuous cyan window band, ice head, red tail, pink doors; 486 tris, rows {50,46,15,58,47}), merged as a non-landmark kit tower. Generator places 6 consists (one per platform side per station) on lit/steady tower indices. No minimap dot (not in `landmarks.assets`).
- **Perf environment event (recorded):** headless Chrome stopped presenting the discrete NVIDIA GPU mid-session (default/high-performance/D3D11 all select `intel|gen-9|`; Vulkan angle returns null). Per D-15 the ceiling was explicitly re-baselined on Intel (calls 21→25, interval 62.5→68.75 ms) with `rebasedFrom` recorded in the ceiling file; Ampang passes on the same adapter. If the discrete GPU returns, re-record again — never compare across GPUs.
- **Rule-1 fix carried in:** `byName()` reverted to landmarks-only (see 13-03 correction) — pack's landmark test depends on it; tree + train both merge as non-landmark towers with pack green.

## Files Created/Modified

- `toolkit/lib/pixels.js` — zero-dep PNG decode/encode, luma/HSV, `regionStats`, `diff`, `selfTest` (passes; verified on a real 1264×625 frame)
- `tools/probe-led-breath.js` — live-matrix-derived stand, 56-frame band sampling, sinusoid-fit period
- `tools/landmarks/data.js` — Saloma `materialRows`, station per-part hulls + measured tris (6312/5760/7128), `STATION_STATICS`, `twr_lrt_train` KIT_EXTRAS, `byName`/`extraByName` split
- `tools/landmarks/lrt-station.forma.tmpl` + regenerated `twr_lrt_*.forma`, `tools/build-lrt-stations.js` (short legends), `tools/landmarks/lrt-train.forma`
- `tools/generate-map.js` — TRAINS placements + lit/steady tower index assignment
- `tools/check-lrt-statics.js` — deployed-kit gate + 5 mutants (carriageway-blocked, dead-train-index, missing-ribs, unmeasured-tris, extra-primitive)
- Kit GLB/JSON + maps regenerated; `assets-src/perf/perf-ceiling.json` re-baselined (Intel)

## Decisions Made

- **Accept-static (D-12, pre-recorded 2026-12-05):** TRAINS stays true, six consists stand at platforms, bundle unedited. DENSITY-03's motion clause and VER-04's train half are recorded **unmet (`train_static`)** in 13-VERIFICATION.md. Rejected options (`drop-trains`, `approve-bundle-logic`) preserved in plan history only.
- **Measured period (4.0 s) supersedes the 6.73 s research estimate** for the LED (see above). `LED_PERIOD_S` in 13-05's `shots.js` must use the measured value.
- **Checker row-set semantics:** station/train nodes ship ONE primitive with six/five `_MATID` rows (the kit contract), not six primitives as the plan text says — the gate asserts the row set in the single primitive.
- **Train spacing rule reconciled:** ≥120 m applies same-side (same track); opposite-side consists (17.8 m apart across the avenue) are different tracks, exempt — the plan's checker text conflicts with its own placement text otherwise. Train centre aligned to station centre x (±3 m).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `byName()` extension broke pack's landmark test (found in 13-04 prep)**
- **Fix:** landmarks-only `byName` + separate `extraByName` for build.js; tree restored (see 13-03 correction). Pack mutants still fail correctly.

**2. [Rule 1 - Bug] Stations over the 8,000-tri kit budget after statics**
- **Fix:** shortened service legends, thinned mullions, dropped second gable tier (template-level, all stations): 6312/5760/7128.

**3. [Rule 3 - Blocking] Headless adapter flip NVIDIA → Intel**
- **Fix:** explicit D-15 re-baseline on `intel|gen-9|`; recorded in ceiling file. Not a code change.

## Verification

- `node tools/probe-led-breath.js` (pre) → FAIL colour/breath as required (before.png kept); (post) → breathDetected true, colourPresent false only on near-white 1.073% vs 1%
- `node tools/check-lrt-statics.js` → PASS; `--self-check` PASS 5/5
- `npm run check:lrt`, `check:landmarks`, `check:minimap-landmarks` (9/9), `check:landmark-pack` → PASS
- `node tools/capture-landmarks.js --expect twr_saloma_link,twr_lrt_cempaka,twr_lrt_cahaya,twr_lrt_pandan_indah` → PASS (missing [])
- Drive → PASS; perf budget (Intel ceiling) → PASS
- `npm run check:capture` → `RESULT: unmutated`
