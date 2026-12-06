---
phase: 13
name: Density Polish, Motion & Budget Verification
status: passed
verified: 2026-12-05
gap_closure: 13-GAP-CLOSURE.md (2026-12-06) — VER-03 features and the VER-04 LED
  half now PASS; train half remains accepted-unmet (D-12) and the perf row
  reports insufficient: (adapter flipped back to NVIDIA vs the Intel-recorded
  ceiling; not re-baselined). Status stays gaps_found for those two rows.
per_adapter_perf: schema-2 per-adapter ceiling (2026-12-06 follow-up) — both
  intel|gen-9| and nvidia|ampere| entries recorded; gate 11/11 on NVIDIA.
  Sole remaining unmet row is the D-12 train clause (accepted).
train_animator: 13-TRAIN-ANIMATOR.md (2026-12-06, D-16) — user-authorized
  bundle splice animates the 6 consists; motion gate PASS (train centroid
  42px ≥ 40), gate 11/11, capture unmutated. Status now passed; static
  colliders for moving consists recorded as tech debt. See the D-16
  addendum below (first verdict preserved).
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

## Review-fix addendum (2026-12-06, 13-REVIEW + 13-UI-REVIEW)

Code-review fixes (5 Critical / 10 Warning / 3 Info + 2 UI BLOCKERs; detail in
`13-REVIEW-FIX.md`). No checker threshold was lowered and no ceiling number
was hand-edited; region fixes made the checkers stricter with mutant proofs.

- **Perf gate integrity (CR-01…04, WR-06, WR-10):** ceiling entries are now
  recomputed from `captured`+`margins` at load (draw ceil×1.15, frame
  round2×1.10, margins exactly {15,10}, stutter iff vsync floor) — raised
  limits, deleted `captured`, and deleted stutter terms are all refused
  `insufficient:`. Perf with no ceiling FAILs `insufficient:` (measurement
  mode verdicts MEASUREMENT, never PASS). Software-adapter detection tests
  all four `adapter.info` fields. GPU keys append a non-empty `description`;
  both recorded entries are explicitly **legacy-keyed** (device/description
  empty in this Chromium — same-architecture parts still share a key; the
  limitation is recorded in the ceiling file and the modding guide).
  `--repeats <3` refused, ceiling parse guarded, metro row verdict derived.
  NVIDIA baseline repeat artifacts are committed
  (`baseline-nvidia-ampere-repeat*.json`); the Intel repeats were overwritten
  by the NVIDIA re-record under the same filenames and are not recoverable.
  Self-check: 13/13 cases PASS. Gate: **11/11 PASS on nvidia|ampere|**
  (calls 29/34, interval 18.2/18.48 ms).
- **VER-03 regions (CR-05, WR-01, WR-03):** Batu bands are counted per-row in
  front-face strips (red 4602 / orange 2134 / green 2999 / blue 700 at its
  dim-row lit line; purple measured 0 — occluded by the gopuram in this pose,
  published not gated; statue amber separate). Saloma LED/lattice are scored
  in the rows-16/17 geometry box (cyan 7.67%, magenta 16.74%, median peaks
  62) with bands-greyed/lattice-greyed mutants failing. KL widths are
  strongest-edge medians with a distinct invalid state (wBase 66, wMid 35,
  podW 77, abovePod 18 — no longer the vacuous 1). Saloma slats moved
  row 15→16 (dim teal): fixed-box near-white 0.796% (was 1.03% on this adapter).
  Features PASS; self-check 8/8. Batu foot frame was captured in a dedicated
  session (roster-last frames wash the bands to amber via session bloom —
  measured red 0/green 0 roster vs 4602/2999 dedicated, pose recorded from
  the dedicated session and documented in 13-REVIEW-FIX.md).
- **Motion (WR-02/07/08):** LED box is now geometry-derived (rows 16/17
  projected, 10.85% of frame vs the old ~86% hue bbox): motion 19.63% vs 5%
  floor, control 1.64%, camera diff 0; train still `train_static` (D-12).
  Actual settled pose is recorded for main/fascia/station-close frames.
  Motion self-check asserts exact fail modes (led_control_failed fixed).
- **Signs (WR-04):** generator `facadeFor` searched the wrong side of the
  road (459/474 fictional facades). Fixed to same-side rectangle-edge
  association (≤30m) + inside-footprint emission skip + ring window repair.
  New set: **493 signs** (215 on recomputed real facades, 278 explicitly
  free-standing fallback counted in the verdict, 0 inside buildings).
  `check-sign-rows` recomputes facades from `map.json` buildings (never
  meta) with fictional-facade and inside-building self-check cases.
  Density + sign-instancer probe re-PASS.
- **Station glyphs (UI BLOCKER):** `A` rebuilt from bars (stepped legs +
  apex + crossbar, no block/cut ladder — a true diagonal stair would breach
  the 8000-tri station budget at 9032–11336 tris; measured 6792/5880/7604)
  and `N` diagonal corrected to top-left→bottom-right with the stray top
  bar removed, in both `glyphs.js` and the (gitignored) `builds/gen-glyphs.js`
  generator. Legibility regressions added. Rebuilt, merged, redeployed,
  re-captured and **read**: CEMPAKA, CAHAYA and PANDAN INDAH now spell
  correctly with separated glyphs in `landmark-twr_lrt_*-close.png`.
- **Manifest honesty (UI BLOCKER 2):** `13-landmarks.json` verdict renamed
  `PASS` → `IN_VIEW` (+ note + featureVerdict pointer); no consumer read the
  old verdict (grep-verified). Capture verdicts carry the same note.
- **Train identity (UI WARNING, not restyled per D-12):** the static consist
  remains machine-proven (`train_static`, 486 tris) but does **not** read as
  a train to a human at evidence distance — it presents as a lit platform
  line. Identity restyle is polish deferred beyond this round.
- **Requirements gate (WR-05):** VER-03 is wired to the real feature evidence
  (gate PASS; FAILs when the artifact is removed). VER-04 remains honestly
  partial (LED met, train unmet, D-12).

Final sequence on this adapter (nvidia|ampere|): gate **11/11 PASS** ·
`check:capture` 333/333 unmutated · features PASS + self-check 8/8 · motion
LED PASS / train_static · perf self-check 13/13 · sign-rows PASS (493) ·
density PASS · batu-caves PASS · check:lrt PASS · requirements-13 PASS.
Status stays **gaps_found** solely for the accepted D-12 train clause.

## D-16 train-animator addendum (2026-12-06, same day — supersedes the D-12 rows above)

The user explicitly authorized revisiting D-12 ("train motion means revisiting
the D-12 no-bundle-patch constraint"; recorded as D-16 in `13-CONTEXT.md`).
Detail, splice anchor, and tooling: `13-TRAIN-ANIMATOR.md`. A guarded splice
in the deployed overlay bundle (`mods/ampang/overlay/assets/index-BF0aHqAk.js`
only, after the unique `a.add(A.root,g.root);` anchor; applied/reverted by
`tools/patch-train-animator.js`) animates the 6 `twr_lrt_train` instances
through the towers layer's `setInstanceTransform` at 3.89 m/s (14 km/h),
south lane +X / north lane −X, headlight leading, `?notrains` kill switch.

| Target | Before (first verdict) | After (D-16) | Verdict |
|---|---|---|---|
| Train motion | `train_static`, centroid 5.9px, at [190,-5.4,-130.5] | probe: dx ±12.42 m over settled 3.229 s (expected ±12.56), constant z, live matrices agree; `?notrains` dx 0. Gate pair: centroidDx **42px** (≥40), changedPx 31,845, at [323.33,-5.4,-130.5] | **PASS** |
| DENSITY-03 motion clause | unmet (D-12 accepted) | statics PASS + moving consists (above) | **PASS** |
| VER-04 | PARTIAL (LED met, train unmet) | `--motion` overall PASS (LED 20.13% vs 5% floor, control 2.48%, camera diff 0; train PASS) | **PASS** |
| Perf (animator cost) | nvidia\|ampere\| 29/34 calls, 16.8 ms interval | patched, full rate: **29/34, 16.8 ms**, stutters 0.05/s — no throttle, ceiling untouched | **PASS** |

Final sequence on this adapter: fresh deploy → probe PASS (+`?notrains` PASS)
· `capture-landmarks --motion` **PASS** · title/select/drive PASS ·
`run-verify-gate` **11/11 PASS** · `check:capture` 333/333 unmutated ·
`check-lrt-statics` PASS · `check-batu-caves` PASS · `check-landmarks --all
--strict-ground` PASS (9/9). `tools/capture-landmarks.js` train read is now
mover-aware (thresholds unchanged; legacy box kept for static pages).

**Status: passed.** Every requirement row is met. Recorded tech debt:
moving consists have no dynamic colliders (player collision uses the static
placement boxes at the stations) — see `13-TRAIN-ANIMATOR.md` limitations.
The first verdict above is preserved unedited.

**Post-milestone addendum 2026-12-06 (browser report):** the shell page linked no game stylesheet, so in a real browser the booted game rendered as unstyled white DOM (every marker still passed; probe captures masked it by styling the canvas themselves). Fixed by injecting /assets/index-EZerhYt4.css synchronously in importOnce() (click/RETRY/?nointro paths; still zero game assets pre-pick � title scenario request log unchanged). Verified in fresh-profile Chrome: drive scenario screenshot read by eye (car, speedo, minimap, MESSAGE chip all styled), title scenario PASS, check-title-layout PASS with new recover.gameStylesheetApplied + recover.canvasCoversViewport regression markers, probe capture spot-check PASS (gameStylesheet:true).

**Resize-refit addendum 2026-12-06 (browser report):** at ultrawide the 3D canvas covered only the left half until a late-boot resize handler missed resizes that happened during loading. Loader shim now re-dispatches resize while canvas size disagrees with the window (bundle handler refits via renderer.setSize once registered). Verified: resize probe 1280->2560 canvas refits to 2560x1080; check-title-layout PASS incl. recover.canvasRefitsOnResize.

**Hull addendum 2026-12-06 (browser report):** twr_klcc_2 hull carried a podium box its shaft-only mesh does not have (42 m invisible wall east of the real podium at KLCC), and twr_ampang_point hull overshot its footprint by 10 model units in z. Hulls corrected at the data.js source table (klcc_2 shaft-only box+22x22, ampang_point measured bbox) and kit regenerated by the merge; check-landmarks now asserts hull footprint within decoded geometry (+0.75m) and geometry within hull (+3.5m) � pre-fix kit FAILs naming exactly those two, post-fix PASS 0 failures.
