---
phase: 13
plan: 06 (gap closure)
name: Density Polish, Motion & Budget Verification — gap closure
date: 2026-12-06
status: complete (VER-03 + VER-04 LED half met; train D-12 unmet; perf insufficient:)
---

# Phase 13 Gap Closure — fixup of the 13-VERIFICATION misses

One closure attempt for the fixable VER-03/VER-04 evidence misses, under the
standing constraints: no checker threshold lowered/widened/deleted (T-13-21);
fixes are poses, geometry, palette rows and capture fidelity only; train
motion stays unmet per D-12. Commits: `20c6fed` (KL pose + station stand),
`71df6fa` (Ampang strips first attempt + Batu row 48), `cb17ac6` (Saloma LED),
`bfece8a` (Batu band), `460c5d7` (LOD1 rings + Batu row 18 + station row 15 +
capture settle), `72ecd36` (self-check mutant fix). Evidence:
`assets-src/evidence/phase-13/*-gapclosure.json`.

## Per-target outcome

- **KL Tower — PASS.** North-elevated framing (pose catalogue) + silhouette
  measured by luminance-edge widths (shaft is near-sky in colour distance):
  wBase 84 vs wMid 27, podW 91, abovePod 1, crownLit 666.
- **Batu Caves — PASS.** Row 48 kind-5 measured blown white at the band face
  (only its ground reflection kept hue, outside the geometry region), so the
  green band returns to kind-2 row 18 (Dec-05 precedent: saturated green),
  1.2 m tall centred at 5.5 (0.625 m gap to the gold band below, blue bleed
  above lifts hue into range), frontal 45 m/14 m stand, and the checker
  region now projects from the *actual settled* camera pose. Green counts
  297–7,435 across runs (angle/bloom variance recorded, not hidden); amber,
  red and ≥4 classes pass overwhelmingly every run.
- **Saloma LED — PASS (both halves).** Motion-pair phase bug found and fixed:
  sampling timestamps were taken after each screenshot, and the rising-crossing
  target + half period lands back at mean brightness (harmless only under the
  superseded 6.73 s estimate). The pair now targets the fitted peak at the
  measured 4.0 s period: **8.33%** changed vs the 5% floor (control 1.34%,
  camera matrix diff 0). Near-white solved by a low stand (sky replaces the
  wet-ground reflection share of the band): 0.74–0.91%, cyan 5.2–6.8%,
  magenta 1.6–4.3% across the final runs; breath probe PASS.
- **Ampang Point — PASS (bands 4).** Root cause of the long miss: the framed
  distances draw **LOD1**, which had no strips at all. Cornice-edge light
  rings (1.6 m, full perimeter, 4 setbacks) now exist on LOD0 and LOD1, on the
  dim kind-2 row 15 (row 51 bloom-merged the rings into one lit column at
  220 m: gap luma 100–130). The derived north "wide" pin was removed —
  measured unreliable (intermittent empty/stale frames); the default framing
  shows the rings on LOD1 cleanly.
- **Stations — PASS (9/9/11 letters).** The mask inverts on hot row 51 at
  close range: letter cores blow to near-white (s<0.25, excluded) inside one
  continuous cyan halo field reading as a single component. Name plates moved
  to kind-2 row 15 (saturated cores, local halo — the Saloma-slats behaviour),
  ice mullions to dim row 16 so row 15 stays name-only for the
  geometry-derived region, plus gap-5 layout with thinner (0.45) strokes.
- **Train motion — UNMET (accepted, D-12).** `train_static` measured again
  (2.31% rain-only change, cyan centroid shift ~0). Not re-thresholded.
- **Perf row — `insufficient:` FAIL.** Headless Chrome again presents the
  discrete NVIDIA Ampere adapter; the committed ceiling was recorded on Intel
  gen-9 during the discrete-GPU outage. Per instruction the ceiling was **not**
  re-baselined silently; the row fails closed exactly as D-15 specifies.

## Capture fidelity (why several "geometry" misses were partly measurement)

Derived-pose screenshots intermittently caught TSL transition tearing and
pre-stream frames, and the checker region was projected from the *requested*
focus pose rather than the render camera. `capture-landmarks.js` now settles
(polls the live camera until stable, double-shots after a flush delay) and
records the actual settled pose for the foot/close frame. The landmark
self-check's grey-station mutant was fixed to override the station-close
frame the checker actually reads (it had silently gone untested since the
close pose was added) — re-proven 6/6.

## Final sequence (2026-12-06)

`check-landmark-features` PASS (+self-check 6/6) · `check-batu-caves` PASS ·
`capture-landmarks --shots all --check-shots` PASS · `--motion` LED PASS /
train_static · `probe-led-breath` PASS · `check-lrt-statics` PASS (+self-check
5/5) · `check-sign-rows` PASS (+self-check) · `check-density` PASS
(+self-check) · `check-perf-budget` FAIL `insufficient:` (adapter flip) ·
`run-verify-gate` **10/11** (only `ampang/perf` fails, on that mismatch) ·
`npm run check:capture` → `RESULT: unmutated` (333/333).

Phase status stays `gaps_found` in 13-VERIFICATION for the two remaining
honest rows: accepted-unmet train motion (D-12) and the environment-bound
perf row. VER-03 is ticked complete in REQUIREMENTS.md; VER-04 remains
partial (LED met, train unmet).

## Follow-up addendum (2026-12-06): per-adapter perf ceiling

The environment-bound perf row is now resolved structurally (schema 2): the
ceiling file holds one entry per GPU key (`intel|gen-9|` migrated verbatim;
`nvidia|ampere|` recorded by `--record-baseline`: captured 29 calls /
16.8 ms → limits 34 / 18.48 ms + stutters ≤0.7/s at the vsync floor). The
loader validates every entry and selects by the run's adapter; unknown
adapter → `insufficient:` naming recorded keys. Self-check extended to 8
cases (tampered-entry refusal; per-adapter selection proven at pure-function
level). Final gate **11/11 PASS on NVIDIA**; capture unmutated. The sole
remaining unmet row is the D-12 train clause. Detail: per-adapter addendum
in `13-VERIFICATION.md`; evidence `assets-src/evidence/phase-13/*peradapter*.json`.
