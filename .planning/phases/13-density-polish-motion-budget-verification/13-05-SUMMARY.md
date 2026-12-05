# Phase 13 Plan 05: Evidence Views, Motion Proof, 11-Row Gate Summary

**Eleven catalogued landmark shots plus derived detail poses are captured through the game's own camera and judged on defining features (Batu gold/rainbow passes; Saloma/Ampang/KL-tower/station-letter assertions fail on measured misses, recorded plainly); the LED motion pair shows real breath motion under the plan threshold and the train pair reads `train_static` by the D-12 decision. The gate is now eleven rows — perf included — and passes 11/11 from fresh deploys.**

## Performance

- **Duration:** ~1 session (three shots captures, five checker iterations)
- **Completed:** 2026-12-05
- **Tasks:** 3 (VER-03 features tracer, VER-04 motion, gate/docs/close-out)
- **Files modified:** `tools/capture-landmarks.js`, `toolkit/lib/pixels.js`; new `tools/shots.js`, `tools/check-landmark-features.js`, `tools/check-motion-gate.js`, `tools/check-requirements-13.js`; gate/scripts/docs/records

## Accomplishments

- **`tools/shots.js` single catalogue** (9 landmarks with recomputed bearings + `batu-foot` feature-box + `saloma-fascia` long-side + 2 motion entries; `LED_PERIOD_S = 4.0` measured, superseding the 6.73 s estimate). `--shots all --check-shots` PASS: 9 landmarks × (png + clean) + foot + fascia pairs, manifest `13-landmarks.json` with fill/horizon per shot. `--check-shots` recomputes the hull-free bearing search and FAILs on catalogue drift (guard proven by construction; all nine bearings are 0).
- **Feature checker honest results** (`check-landmark-features`, self-check 6/6 FAIL-as-intended):
  - Batu Caves **PASS** in the first two captures (union 73k, amber 68k, red 2.2k, green 2.17k, 5 classes); final capture green sub-count **0** (row-18 stripe renders below the plan's v≥0.45 lit line; earlier green was city contamination in the bbox) — recorded as the current FAIL with variance documented, threshold untouched.
  - Saloma: cyan 5.3% ✓, magenta 2.1% ✓, lattice 70 peaks ✓; **near-white 1.25% > 1%** — FAIL.
  - KL Tower: pod + crown PASS; **base occluded** in this framing (wBase 0) — taper unprovable, FAIL.
  - Ampang Point: cyan crown 2.2% ✓; **lit bands = 1** (podium + crown are the only structurally lit bands) — FAIL.
  - Stations: Pandan Indah letters PASS (6 shapes ≥25px at the 44 m close stand); Cempaka/Cahaya FAIL (bloom bridges letters into one component) — names plainly readable in frames.
- **Motion (VER-04):** LED pair at measured period 4.0 s: motion 3.46% vs control 1.02% (threshold formula 5%) → `led_below_threshold`, margin −1.54; control passes, camera matrix diff exactly 0, deltas 1.99–2.01 s. Train pair: 12,710 changed px (rain), cyan centroid shift 0 px → **`train_static`** (D-12). Motion gate self-check 6/6 ( incl. camera-moved via the matrix arm; the NT arm's insensitivity to a 12 px shift in dark frames is documented in its metrics).
- **11-row gate:** `ampang/perf` added after `drive`; `insufficient:` counts as a failed marker; `--skip-perf` forces PARTIAL diagnostics-only. Final run from fresh deploys: **PASS 11/11**.
- **Records:** REQUIREMENTS ticks only DENSITY-01/02/04/05; DENSITY-03/VER-03/VER-04 partial with traceability + Not-met listings; `check-requirements-13` PASS. ROADMAP/STATE updated (ceiling + GPU, train decision, D-09/D-05 deferred). Evidence JSON committed under `assets-src/evidence/phase-13/` (14 files); PNGs remain in gitignored `builds/verify-artifacts/` (noted in VERIFICATION).

## Files Created/Modified

- `tools/shots.js`, `tools/check-landmark-features.js`, `tools/check-motion-gate.js`, `tools/check-requirements-13.js`
- `tools/capture-landmarks.js` — `--shots/--check-shots` (derived poses, fill/horizon measures, 13-landmarks.json), `--motion` (LED control pair + train pair, control-calibrated thresholds)
- `toolkit/lib/pixels.js` — `connectedComponents`, `rowPeaks`, `fitPeriod`
- `tools/run-verify-gate.js` — perf row 11, insufficient-as-failed-marker, `--skip-perf`
- `package.json` scripts (12 new), `README.md`, `docs/modding-guide.md` (Density and evidence)
- `.planning/REQUIREMENTS.md`, `ROADMAP.md`, `STATE.md`, `13-VERIFICATION.md` (status **gaps_found**)
- `assets-src/evidence/phase-13/` — 14 committed evidence JSONs

## Decisions Made

- **VER-03/VER-04 partial, VERIFICATION status `gaps_found`:** runnable evidence gates fail on measured misses (near-white, green sub-count, bands, letters, LED threshold) beyond the user-accepted train decision, so "passed" would be fabrication.
- **Station close poses at 44 m** (derived, beyond the plan's 11 catalogue entries): main framing puts the board at ~14–18px cap height, under the plan's own 25px letter rule; close frames are extra evidence files, main shots unchanged.
- **Feature-region definitions** documented in the checker: Batu = projected row-box; Saloma = probe band; KL/Ampang/stations = geometry-projected boxes with the recorded cameras.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] KL silhouette measured cityscape, not tower (axis not interpolated; unbounded runs)**
- **Fix:** per-row axis interpolation + bounded runs; result is now an honest FAIL (occluded base) instead of a vacuous PASS.

**2. [Rule 1 - Bug] Feature self-check didn't flatten station results**
- **Fix:** flatten nested station assertions before keyword matching.

**3. [Rule 2 - Missing] Train embedded invisibly at plan offset ±8.9 m (inside solid hall box)**
- **Found during:** first train motion frame (no consist visible)
- **Fix:** consists at depth ±19.5 m, outside the platform slab — visible band/doors/silhouette against the hall (verified in crop). Deviation from plan placement text, recorded in 13-04 summary chain.

## Verification

- `node tools/capture-landmarks.js --build builds/ampang --shots all --check-shots` → PASS (missing [])
- `node tools/check-landmark-features.js` → FAIL (batu green subcount, saloma near-white, KL base, Ampang bands, 2 station letter counts — see VERIFICATION); `--self-check` PASS 6/6
- `node tools/capture-landmarks.js --build builds/ampang --motion` → FAIL as truthfully expected (`led_below_threshold` 3.46% vs 5%, `train_static`); `check-motion-gate` PASS 6/6
- `node tools/run-verify-gate.js` (fresh deploys) → **PASS 11/11** incl. `ampang/perf`
- `npm run check:capture` → `RESULT: unmutated`; `npm run check:requirements-13` → PASS
