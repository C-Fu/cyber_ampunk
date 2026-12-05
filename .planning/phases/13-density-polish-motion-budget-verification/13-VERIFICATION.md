---
phase: 13
name: Density Polish, Motion & Budget Verification
status: gaps_found
verified: 2026-12-05
gap_closure: 13-GAP-CLOSURE.md (2026-12-06) — VER-03 features and the VER-04 LED
  half now PASS; train half remains accepted-unmet (D-12) and the perf row
  reports insufficient: (adapter flipped back to NVIDIA vs the Intel-recorded
  ceiling; not re-baselined). Status stays gaps_found for those two rows.
per_adapter_perf: schema-2 per-adapter ceiling (2026-12-06 follow-up) — both
  intel|gen-9| and nvidia|ampere| entries recorded; gate 11/11 on NVIDIA.
  Sole remaining unmet row is the D-12 train clause (accepted).
verifier: gsd executor (13-05)
gate: node tools/run-verify-gate.js (two-world, 11/11 PASS)
capture: npm run check:capture (333/333 unmutated)
---

# Phase 13 Verification — Density Polish, Motion & Budget Verification

**Status: gaps_found.** The density and budget work is complete and gated; the
motion/evidence half is honestly partial. `gaps_found` (not `passed`) because
runnable evidence gates (`check-landmark-features`, `--motion`) FAIL on measured
misses that no threshold edit may fix — not only on the user-accepted train
decision. Every row below cites the command that produced it; evidence JSON is
committed under `assets-src/evidence/phase-13/` (PNG frames stay in the
gitignored `builds/verify-artifacts/` tree, as in Phase 12).

## Requirement rows

| Req | Verdict | Command | Artifact |
|---|---|---|---|
| DENSITY-01 | **PASS** | `node tools/check-sign-rows.js` + `node tools/probe-sign-instancer.js` | evidence/sign-rows.json, sign-instancer-probe.json — 473 signs (T2 6 / T3 229 / T4 239), live row order proven, drive PASS |
| DENSITY-02 | **PASS** | `node tools/check-density.js --buildings` | evidence/density-13.json — 886 buildings; corridor dark 3.8% / cool+pink 40.0%, downtown dark 7.7%, rest dark 24.9% |
| DENSITY-03 | **PARTIAL** | `node tools/check-lrt-statics.js` PASS; motion: none exists | evidence/lrt-statics.json — platforms/canopy/stairs + open carriageway + 6 static consists PASS; **motion clause unmet (D-12)** |
| DENSITY-04 | **PASS** | `node tools/check-density.js` | evidence/density-13.json — 6,219 props (kerb 0.82/25.4% empty, wall 0.70/43.5%, block 1.04), 272 wires, 197 trees; rain deferred per requirement |
| DENSITY-05 | **PASS** | `node tools/check-perf-budget.js` + gate row `ampang/perf` | evidence/perf-ampang.json, final-gate-13.json — ceiling in `assets-src/perf/perf-ceiling.json` |
| VER-03 | **PARTIAL (FAIL)** | `node tools/capture-landmarks.js --shots all --check-shots` PASS; `node tools/check-landmark-features.js` **FAIL** | evidence/13-landmarks.json, landmark-features-13.json — see Not met |
| VER-04 | **PARTIAL (FAIL)** | `node tools/capture-landmarks.js --motion` FAIL (`led_below_threshold` + `train_static`) | evidence/motion.json, motion-gate-selfcheck-13.json — LED motion 3.4% vs 5% plan floor (control 1.0%); train static by D-12 |

## Perf ceiling (DENSITY-05)

Measured on this machine, median of 3 pristine-metro repeats, same drive script
both builds. The adapter **flipped mid-session** (headless Chrome stopped
presenting the discrete NVIDIA GPU; verified by direct adapter probes) and the
ceiling was explicitly re-baselined per D-15 — never compared across GPUs:

| Adapter | Captured callsP95 | Limit (+15%) | Captured intervalP95 | Limit (+10%) | Stutters/s |
|---|---|---|---|---|---|
| intel\|gen-9\| (current, committed) | 21 | **25** | 62.5 ms | **68.75 ms** | 2.54 |
| nvidia\|ampere\| (13-01 recording, superseded) | 29 | 34 | 33.2 ms | 36.52 ms | 0.1 |

Ampang at final density: callsP95 21/25, intervalP95 31.7/68.75 ms — inside both
terms on the current adapter. **Ladder step reached: 0** (nothing cut; full
density, wires and trees included, stayed inside the ceiling on both adapters).

## Ambient motion (measured, feeds every pixel threshold)

Rain moves 1.0–2.8% of pixels per second at ground cameras (Phase 12 frames);
the 2.0 s control pair measured **1.02%** in the LED region (motion.json
`ambient.controlPct`), motion pair 3.46%. Every motion threshold is a formula
over that control (`ledPct = max(5, ceil(control×1.5+1)) = 5%`;
`nonTargetPct = max(2, controlNT×3) = 4.04%`); camera stability rests on
matrix read-back (measured diff exactly 0), not pixel counts.

## Not met

- **DENSITY-03 motion clause / VER-04 train half — `train_static`.** Recorded
  user decision D-12 (2026-12-05): static 4-car consists at each platform, no
  bundle patch. The captured build has no stateless data path that animates a
  new instance (`Dd.setInstanceTransform` is called only by knockable-prop
  physics; fleet count/seed/model are code/settings). Motion pair measured:
  changedPx 12,710 (rain), cyan-centroid shift 0 px → `train_static`. Never
  re-thresholded.
- **VER-04 LED half — `led_below_threshold`.** Breath is real and measured
  (period 4.0 s, fit R² 0.97, amplitude 7.7/255 — superseding the research
  6.73 s estimate), control pair passes (1.02% < 5%), camera stable (diff 0),
  but the motion pair's 3.4% changed share is under the plan's 5% floor:
  margin −1.54 points. Recorded FAIL, threshold untouched.
- **VER-03 feature misses** (checker FAIL, self-check PASS 6/6):
  - Batu Caves: union/amber/red/classes pass overwhelmingly (73k/68k/2.2k/5);
    green sub-count at the plan's v≥0.45 lit line measured **0 in the final
    capture** (row-18 stripe renders below that value line; an earlier capture
    counted 2,165 from city contamination inside the bbox — variance recorded,
    not hidden). Gold statue + rainbow bands are plainly in frame.
  - Saloma: cyan 5.3% ✓, magenta 2.1% ✓, lattice 70 peaks ✓; **near-white
    1.25% > 1%** plan line (same marginal miss as the breath probe's 1.07%).
  - KL Tower: pod + crown pass; **base width measures 0** (base occluded by
    foreground mass in this framing) so taper cannot be proven.
  - Ampang Point: cyan crown 2.2% ✓; **lit bands = 1** (podium+crown are the
    only structurally lit bands; terraces are plaster by the Phase-12 design).
  - Stations: Pandan Indah letters PASS (6 shapes ≥25px); Cempaka/Cahaya FAIL
    (bloom merges letters into one component at close framing; names are
    plainly readable in the frames).

## Train decision (D-12, recorded 2026-12-05)

**Accept static trains.** Static 4-car consists stand at all three platforms
(6 placements, lit/steady indices, measured 486 tris). No bundle patch was made
or planned. DENSITY-03's motion clause and VER-04's train half remain unmet
(`train_static`) — stated plainly here and in REQUIREMENTS traceability.

## Deferred (recorded, not shipped)

- **D-09 extra NPC traffic:** no data path (fleet count is `Se.trafficCars`);
  measured density reported instead (metro near-150 m mean 5.85 → Ampang 4.85
  on final artifacts, ratio 0.83; both ≈28 active). Deferred to backlog.
- **D-05 audio emitter hints:** no `map.json` audio field; nothing emitted.
  Deferred to backlog.
- **Rain/wet-surface shader:** deferred per DENSITY-04 (requirement text).

## Final gate (11 rows, fresh deploys)

`node tools/run-verify-gate.js` → **PASS 11/11** (evidence/final-gate-13.json):
ampang/title, ampang/select, ampang/direct-url, ampang/walk, ampang/drive,
**ampang/perf**, metro/boot, metro/walk, metro/drive, metro/direct-url,
serve-contract — all PASS. `npm run check:capture` → `RESULT: unmutated`.
Negative self-checks proving gates can fail: perf gate 6/6, sign rows 5/5,
density 6/6, LRT statics 5/5, landmark features 6/6, motion gate 6/6 — all
recorded in the plan summaries / evidence dir.

## Gap closure addendum (2026-12-06)

One fixup attempt for the fixable VER-03/VER-04 misses (units 13-06; detail in
`13-GAP-CLOSURE.md`). No threshold was lowered, widened or deleted anywhere
(T-13-21); fixes are poses, geometry, palette rows and capture fidelity only.
Evidence: `assets-src/evidence/phase-13/*-gapclosure.json`.

| Target | Before (first verdict) | After (gap closure) | Verdict |
|---|---|---|---|
| KL Tower | wBase 0 (occluded base) | north-elevated pose + luminance-edge widths: wBase 84, wMid 27, podW 91, podFrac 0.64, abovePod 1, crownLit 666 | **PASS** |
| Batu Caves | green 0 px | green row 48 measured blown white at the band face → row 18 kind-2 + band re-centred/raised, frontal 45 m stand, actual-pose region: green 297–7,435 across runs (variance recorded), amber/red/classes pass | **PASS** |
| Saloma LED | near-white 1.25%, motion 3.46% | low stand (sky replaces wet ground in band): near-white 0.74–0.91%; motion pair phase-targeted at fitted peak: **8.33%** vs 5% floor (control 1.34%, camera diff 0); probe PASS (cyan 4.6%, magenta 5.9%, period 4.0 s) | **PASS** |
| Ampang Point | bands 1 | cornice light rings on LOD0 **and LOD1** (frames draw LOD1 — the root cause), dim row 15: bands **4**, cyan 9.6% on the default framing | **PASS** |
| Stations | Cempaka/Cahaya letters 1 | name on row 15 kind-2 + gap-5 thin strokes: Cempaka 9, Cahaya 9, Pandan 11 letter shapes ≥25px | **PASS** |
| Train motion | `train_static` | unchanged (D-12 accepted) | **UNMET (accepted)** |
| Perf row | PASS (Intel ceiling) | `insufficient:` — headless adapter flipped back to nvidia\|ampere\| vs the Intel-recorded ceiling; **not re-baselined silently** per instruction | **FAIL (environment)** |

Final feature run: `check-landmark-features` **PASS** (all five landmarks +
all three stations). Final gate: `run-verify-gate` **10/11** — only
`ampang/perf` FAILs, on the `insufficient:` adapter mismatch above;
`npm run check:capture` → `RESULT: unmutated` (333/333). Negative self-checks
re-proven: landmark features 6/6 (grey-station mutant fixed to target the
close frame it actually reads), LRT statics 5/5, sign rows 5/5, density 6/6.

Status therefore stays **gaps_found**: VER-03 and the VER-04 LED half are now
met, but the train half is accepted-unmet (D-12) and the perf row cannot be
measured against the committed ceiling on the currently-presenting adapter.

## Per-adapter perf follow-up (2026-12-06, same day)

The perf ceiling is now **per-adapter (schema 2)** so the gate is robust to
this machine's headless adapter flipping: `assets-src/perf/perf-ceiling.json`
is `{ schema: 2, adapters: { "<gpuKey>": entry } }`; the loader accepts schema
2 and legacy schema-1 files, validates every entry (numeric terms,
ceiling ≥ captured — tamper refusal), and selects by the run's own GPU key.
No entry for the run adapter → `insufficient: gpu mismatch` naming the
recorded keys (fail closed, never a cross-GPU comparison — D-15's invariant
is per-adapter selection, not one GPU per file). `--record-baseline` upserts
only the repeats' adapter entry and preserves all others (mixed-GPU repeats
still refuse). The Intel entry migrated verbatim (verified field-for-field);
the NVIDIA entry was recorded by the command (3 pristine-metro repeats):

| Adapter | Captured callsP95 / intervalP95Ms | Ceiling (+15% / +10%) | Notes |
|---|---|---|---|
| intel\|gen-9\| | 21 / 62.5 ms | **25 / 68.75 ms** | Dec-05 recording, migrated verbatim |
| nvidia\|ampere\| | 29 / 16.8 ms | **34 / 18.48 ms** (+ stutters ≤0.7/s, vsync-floor term) | recorded 2026-12-06 |

Self-check (`tools/check-perf-gate.js`) now proves 8 cases: the original six
(draw/frame ceiling exceeded, gpu-mismatch, ceiling-missing,
window-too-short, software-adapter) plus **tampered-entry refused** (browser
run) and **per-adapter-selection (pure-function)**: two entries with different
limits select correctly per key, an unknown key is refused naming both
recorded keys, and a legacy schema-1 file loads/selects as its sole entry.
All 8 PASS.

Final gate on this follow-up: `run-verify-gate` **11/11 PASS** — the perf row
ran on **nvidia|ampere|** against its own entry (ampang callsP95 29/34,
intervalP95 16.8/18.48 ms); `check-perf-budget` check mode PASS;
`npm run check:capture` unmutated (333/333). Evidence:
`assets-src/evidence/phase-13/*peradapter*.json`.

Status: still **gaps_found**, and now for exactly one reason — the D-12 train
clause (DENSITY-03 motion half / VER-04 train half) is accepted-unmet by
recorded user decision. Every runnable gate passes; VER-04 is **not** claimed
fully met (its train half remains unmet, stated plainly above and in
REQUIREMENTS traceability).
