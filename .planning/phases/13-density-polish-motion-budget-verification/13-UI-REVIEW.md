---
phase: "13"
slug: "density-polish-motion-budget-verification"
status: complete-advisory
overall_score: 13/24
audited: "2026-12-06"
baseline: "13-UI-SPEC.md (approved, rain-corrected), as amended by 13-CONTEXT.md D-12 / D-14 / D-15"
blocking: false
---

# Phase 13 — UI Review

**Audited:** 2026-12-06
**Baseline:** `13-UI-SPEC.md` (approved) as superseded where noted by `13-CONTEXT.md` amendments D-12 (static trains accepted, no bundle patch), D-14 (Saloma LED = engine-native breath at the measured 4.0 s period, not the authored 2.5 s cycle), D-15 (per-adapter perf ceiling). Ambient rain is a measured fact of every frame (control pair 1.02–1.34 %), not a defect.
**Screenshots:** existing evidence frames used (`builds/verify-artifacts/landmarks/`, `builds/verify-artifacts/motion/` — 18 frames read). No new capture: every pillar was judgeable from committed frames + manifests, so no dev server was started and `builds/ampang` was not touched. Screenshot-storage gitignore gate run (`.planning/ui-reviews/.gitignore`).
**Interaction captures:** off / not applicable — no DOM surface exists in this phase; motion was audited from the VER-04 frame pairs.

> **Advisory, non-blocking.** This review fails no gate. `BLOCKER` / `WARNING` below are the rubric severity classes (a defect that breaks the user's task / degrades quality), recorded so the backlog can prioritise. The phase's own status (`gaps_found` for the D-12 train clause alone, per `13-VERIFICATION.md`) is unchanged by this document. Where the spec was amended by D-12/D-14, the implementation is scored against the amendment, not the superseded text — and the amendment's *own* honesty (never re-thresholded, `train_static` recorded) is credited under Pillar 6.

---

## Pillar Scores

| Pillar | Score | Key Finding |
|--------|-------|-------------|
| 1. Copywriting | 2/4 | Station names render misspelled to the eye: every name contains the ladder-`A`, and PANDAN INDAH additionally has mirror-drawn `N`s — the string is correct in data, wrong on the building |
| 2. Visuals | 2/4 | KL Tower and the Saloma lattice read; Batu Caves does not (yellow cake/garage mass, statue indistinguishable), KLCC twins are generic dark slabs, stations are floating letters over a black slab, the train reads as a platform line |
| 3. Color | 3/4 | Authored discipline genuinely holds (rows 55/59 never assigned as light; hue checker PASS; dark-dominant night holds) — docked for white-blown cores on the KL Tower spire, Ampang rings and station letters |
| 4. Typography | 2/4 | Sizes and placement meet spec, but the `A` glyph is a solid block with three slots (`glyphs.js:93-98`) and the `N` diagonal runs the wrong way (`glyphs.js:174`); letter counters bloom-fill at evidence distance |
| 5. Spacing | 2/4 | Density bands pass in data (kerb 0.81 / wall 0.69 / block 1.04 per cell), but 7 of 9 default landmark frames sit below the spec's ≥18 % fill floor — the manifest still says PASS |
| 6. Experience Design | 2/4 | Harness honesty and the perf ladder (step 0, gate 11/11 per-adapter) are strong; motion itself does not read to a human — the LED pair is visually identical and the static consist is ambiguous |

**Overall: 13/24**

---

## Top 3 Priority Fixes

1. **BLOCKER — Station name glyphs `A` and `N` are mis-drawn in the font table** (`tools/landmarks/glyphs.js:93-98`, `:170-175`) — every station name misreads (`CEMP8K8`, `C8H8Y8`, `P∀Иᗡ∀И IИᗡ∀H`) and Pandan Indah cannot be read confidently by a stranger — rebuild `A` as apex/crossbar bars and reverse the `N` diagonal to top-left→bottom-right, then re-capture the three `-close.png` frames and read them without the manifest open; also dim the name row or add a backplate so counters don't bloom-fill.
2. **BLOCKER — The VER-03 manifest verdict overstates the default frames** (`builds/verify-artifacts/landmarks/13-landmarks.json`) — it records `verdict: PASS` while `fillPct` is 7.02 (KL Tower), 0.54 (Saloma default), 12.25 (Ampang Point), 4.59 (Batu), 2.36 (each station) against the spec's ≥18 % floor (`13-UI-SPEC.md` Evidence §2), and the Batu checker region spans `minX 26 … maxX 1238` (essentially the whole frame) — make the manifest verdict actually enforce `fillPct`/`skyShare` (or rename it `inView: PASS`), and shrink the Batu feature region to statue+stairs geometry so colour counts can't pass on city contamination.
3. **WARNING (motion legibility) — LED breath and the parked train don't read as motion/identity to a human** (`builds/verify-artifacts/motion/saloma-t0.png` vs `saloma-t2.png`; `train-cempaka-t0.png`) — the pair is machine-proven (8.33 % vs 5 % floor, control 1.34 %) but peak-to-peak is only 12/255, so the two frames are visually indistinguishable, violating the spec's "must also read as motion to a human" clause; the consist's cyan window line is indistinguishable from the station's platform lip line — separate them (dim lip to row 16 like the mullions, keep the train band on row 46, make car gaps/doors/headlight read) or explicitly downgrade the pair's claim to "machine-proven, human-subtle" in `motion.json`.

---

## Detailed Findings

### Pillar 1: Copywriting (2/4)

Scope here = the fixed in-world strings and the evidence labels (the spec's Copywriting Contract). No CTAs/empty-states exist.

- **PASS — evidence labelling discipline.** Landmark names live in the manifest and file names only, never burned into the world (`13-UI-SPEC.md` Copywriting; confirmed across all 18 frames read). No frame crops a label or carries a caption. Forbidden-copy rule held: no prices, taxi/civic or Malaysian real-brand copy in any frame (an anonymous background sign, "NICE TECH…", in `landmark-twr_lrt_cempaka-close.png` is the closest thing and is fine).
- **BLOCKER — the rendered station names are misspellings.** The strings are correct in the build table (`tools/build-lrt-stations.js:32-34`: CEMPAKA / CAHAYA / PANDAN INDAH + CPK / CHY / PNI), but as rendered:
  - `landmark-twr_lrt_cempaka-close.png` reads **CEMP8K8** — both `A`s are closed ladders.
  - `landmark-twr_lrt_cahaya-close.png` reads **C8H8Y8** — all three `A`s.
  - `landmark-twr_lrt_pandan_indah-close.png` reads as mirrored glyphs in the correct positions — `∀` for `A` and reversed `N`s throughout; its code reads as a smeared `PQI`-like cluster instead of PNI.
  Root cause is Pillar 4's font table, but the copywriting consequence is scored here: a driver who does not already know the KL station list cannot confidently decode any of the three names from the board alone. The codes partially rescue Cempaka (`CPK` legible) and Cahaya (`CHY` legible but struck through by the white/red rule lines passing behind it); Pandan's code does not rescue it.
- **WARNING — the default (non-close) station frames carry copy below legibility.** `landmark-twr_lrt_cempaka.png` / `…_cahaya.png` / `…_pandan_indah.png` show the names at roughly 10–15 px cap height — under the spec's 18 px floor (`13-UI-SPEC.md` Readability §1) — so at the distance a driver first sees the station, the Tier-1 name is decoration, not identification. Only the derived `-close` poses prove the string.

### Pillar 2: Visuals (2/4)

Scope = landmark legibility to an eye (not to a checker region) and focal hierarchy at speed vs standstill.

**Reads without the label:**

- **KL Tower** (`landmark-twr_kl_tower.png`) — taper, pod disc and lit spire read instantly; the strongest frame in the set. Two deductions: the spire lines bloom to a white core (see Pillar 3), and the surrounding city at the base is multicolour confetti speckle that competes with the shaft's lower third. Sky share is ≈55–60 % of frame — at/over the spec's ≤55 % tower ceiling (Evidence §2).
- **Saloma Link, fascia pose** (`landmark-twr_saloma_link-fascia.png`, `motion/saloma-t0.png`) — the diamond lattice geometry plus cyan slats and pink crown read clearly and are **not** the white slab of Phase 12. Deductions: the bridge is a thin ribbon (≈70 % of width but ≈10 % of height) floating over ≈40 % dead foreground (wet ground), and a bright yellow billboard in the background right is a stronger focal mass than the bridge itself — hierarchy inversion. The right-edge foreground building is cropped mid-façade and its flat pink ground floor pulls the eye.
- **Ampang Point, default** (`landmark-twr_ampang_point.png`) — the stepped setbacks with four lit cornice bands read as a tiered mall slab; bands now exist on the drawn LOD (the Phase-13 root-cause fix is visible). Deductions: the base has no ground contact in frame (dark void + foreground blocks occlude it, so it floats), the bands render near-white rather than cyan, and the KL Tower spire inside the same frame is brighter and pulls focal priority away from the subject.

**Does not read to an eye (checker PASS notwithstanding):**

- **BLOCKER — Batu Caves** (`landmark-twr_batu_caves-foot.png`, `…-street.png`, `… .png`):
  - *Foot pose:* a flat yellow stepped mass with five thin pastel stripes across its front — reads as a cake/garage door, not a gold statue + rainbow staircase. The Murugan figure (right pillar) is the identical flat gold as the gopuram frame around the stairs, so statue, frame and one rainbow band are one undifferentiated yellow silhouette (`tools/landmarks/batu-caves.forma:90,101,114,132` — statue, gopuram and yellow band all share `StairGold`). The camera is also elevated/oblique, compressing the stair bands.
  - *Street pose:* the whole mass blows into a yellow halo silhouette; the rainbow survives only as washed pink/grey/green/orange stripes, blue is effectively absent, and a dark foreground building occludes ≈30 % of the right frame with a lamp-post silhouette intruding centre-right.
  - *Default pose:* the landmark is a sub-1 % yellow speck in the centre distance behind two cropped KLCC slabs — the frame proves nothing about Batu at all; only the derived foot/street poses carry the evidence, and the checker region for them spans nearly the whole frame (see Pillar 5).
- **WARNING — KLCC twins** (`landmark-twr_klcc_1-clean.png`) — two blunt-topped dark slabs; the skybridge is a minor stub. Without the manifest name they read as generic twin towers, not Petronas. In the HUD-on pair (`landmark-twr_klcc_1.png`) the HUD occupies the left/bottom third and the "SIGIL SIGNAL" banner sits over the tower tops — acceptable as the player-view file, but it is the weaker of the pair as evidence.
- **WARNING — stations as buildings are invisible.** In all three `-close.png` frames the station is a floating name gantry over a black slab with two thin lines (red rule + cyan lip) across the lower third; the platform/canopy/stairs that pass `check-lrt-statics` (7 ribs, 12 risers — `assets-src/evidence/phase-13/lrt-statics.json`) are dark-on-dark and uncapturable in these poses. A viewer sees a sign, not a station.
- **WARNING — the train does not read as a train.** `motion/train-cempaka-t0.png` (identical in `-t2`): one continuous cyan line with three tiny pink ticks over a black rectangle that merges with the station slab behind it. No car separations (0.4 m gaps in near-black row 50, `tools/landmarks/lrt-train.forma:8-9`), no distinguishable headlight/tail at the ends, doors read as specks. It is indistinguishable from the platform lip line it sits on — the spec's own silhouette test ("station is vertical lines, train is a horizontal band", Density §7, extended here: *lip is also a horizontal band*) fails. As a parked consist it reads, at best, as a lit platform edge.
- **WARNING — a magenta "laser" wire crosses the train frame.** `train-cempaka-t0/t2.png`: a straight pink line from the top-left corner to the station centre, plus a black diagonal wire right — the new `wires[]` clutter (272 wires, glow 0.6–1.2 at `tools/generate-map.js:961`) renders as a laser beam across the sky rather than a sagging cable, and it terminates exactly on the subject. In the station close frames the same pink diagonal intrudes from the bottom edge.

### Pillar 3: Color (3/4)

This is the strongest pillar on authored discipline; deductions are for bloom blowout in execution.

- **PASS — rows 55/59 are kept out of light roles.** Neither forbidden row (55 `Material.010` ≈2.2:1, 59 `sign pink off` ≈2.1:1, spec Color) is assigned anywhere in the authored face maps: stations use rows 50/16/3/52/15/46 (`tools/landmarks/data.js:166-184`), the train uses 50/46/15/58/47 (`data.js:444`), Saloma/landmark faces likewise avoid them. No blue-on-blue neon was found in any frame.
- **PASS — hue/adjacency discipline in the sign field.** The generator caps tone bands per cluster and forbids same-variant adjacency within 24 m (`tools/generate-map.js:980-984, 1036-1043`), and the independent checker passes all markers (`assets-src/evidence/phase-13/sign-rows.json`: 474 signs — T2 6 / T3 229 / T4 239 + 12 screens; `hue`, `adjacency`, `bigBoardSpacing`, `litIndices` all true). That satisfies DENSITY-01's ≤55 %-per-band and ≤2-identical-within-24 m rules in data.
- **PASS — 60/30/10 as surface/lum ratios.** Night frames remain dark-dominant (sky + unlit plaster ≈60 %+, warm interior secondary, accent sparse): Saloma region cyan 5.6 % / magenta 3.5 % / near-white 0.84 % (`landmark-features-gapclosure.json`) is balanced, and the fascia is coloured, not a white slab — the Phase-13 recolour worked.
- **WARNING — white blowout on thin emissive elements.** The KL Tower spire (`landmark-twr_kl_tower.png`), Ampang Point's four cornice rings (`landmark-twr_ampang_point.png` — they render white, not row-15 cyan), and the station letter cores (white centres inside cyan halos in all `-close.png` frames) all clip to near-white. The spec's own guidance is "cut area, not brightness" for elements that bloom to white (Readability §3); a ≤6 %-of-frame check exists only for Saloma (≤1 % near-white line, now passing at 0.74–0.91 %). No equivalent near-white budget is measured for Ampang/KL Tower/stations.
- **WARNING — pastel test-card ground floors.** Multiple buildings in `landmark-twr_saloma_link.png` (default) and `train-cempaka-t0.png` carry flat cyan/grey/pink/yellow block bands at ground-floor height that read as unfinished SMPTE inserts and compete with Tier-4 wall strips. Whether these are captured-kit texture or a Phase-13 palette-band assignment, they are the loudest flat colour in street-level frames and are not in the spec's reserved-accent list as a ground-floor treatment — verify origin and darken.
- **WARNING — T2 scarcity vs the layering rule.** Only 6 Tier-2 big boards exist map-wide (plus 12 atlas screens). The spec's layering rule ("within any 40 m: ≥1 Tier-2…", Density §1) cannot hold corridor-wide on 6 boards; in practice the screens and Tier-3 blades carry the hierarchy, and street frames (`landmark-twr_klcc_1.png` HUD view) show signs mostly as confetti-scale specks at speed — hierarchy at 50 km/h is asserted by the checker, not demonstrated by a corridor drive frame (none exists in the evidence set).

### Pillar 4: Typography (2/4)

Scope = the rigid stroke font as shipped (spec Typography: cap ≥3.5 m, row 51 names / row 46 legends, all-caps, stroke font only).

- **PASS — the system rules.** Names are all-caps stroke-font boxes (no `text3d`, no row-3 window-shader text), cap heights are the Phase-12 5.296 m boards, and the close frames genuinely deliver ≥25 px caps. The gap-closure row change (name 51→15 kind-2, mullions 15→16 dim, `data.js:168-184`) is a documented, reasoned deviation from the spec's "row 51 for names" — bloom had merged the letters into one component on row 51 — and it is scored as a deviation with cause, not a silent breach.
- **BLOCKER — `A` is not an `A` in the shipped table** (`tools/landmarks/glyphs.js:93-98`): a full block minus three horizontal slots. The result is a three-bar ladder with closed sides — the `8`/`B`-like glyph seen in every station name in Pillar 1. A correct `A` needs diagonal apex strokes (stair-of-boxes, per the project's own diagonal rule) plus a crossbar, open at the bottom.
- **BLOCKER — `N`'s diagonal is reversed** (`glyphs.js:174`): the bar runs top-right→bottom-left (`/`), producing a Cyrillic-`И`-like glyph (compare `Z` at `:214`, where `/` is correct). Pandan Indah contains three `N`s and is the worst-affected name; `D` (`:83-87`) is borderline — its right wall is only the block's 0.05-unit edge and renders as `O`-like at frame distance.
- **WARNING — bloom fills the counters.** Even on row 15, letter cores blow to white and counters (A's slots, P's bowl) partially fill with halo + background speckle showing through the gaps between floating strokes (no backplate). The checker now counts 9/9/11 letter shapes ≥25 px (`landmark-features-gapclosure.json`), but shape-counting is not legibility: with counters filled, `A`/`8` and `P`/`R` discrimination depends on context.
- **WARNING — codes are struck through.** The service code line (CPK/CHY/PNI, row 46) sits on the same sightline as the red rule and white lip lines; in `landmark-twr_lrt_cahaya-close.png` the white line crosses `CHY`, and in Pandan the code is illegible outright. The redundant channel that should rescue a misread name is itself degraded.

### Pillar 5: Spacing (2/4)

Scope = spec Spacing Scale as mapped (kerb-offset / mount bands / prop-band) plus Evidence framing (`shot-margin ≥8 %`, `landmark-fill ≥18 % ≤45 %`, sky share).

- **PASS — in-world density bands in data.** Mount pinning is implemented as specified (±1.45 m of variant mount, height ≤0.34× façade, street-facing rotY by blade/flat style — `tools/generate-map.js:1032-1078`); prop bands measure kerb 0.81 (25.9 % empty), wall 0.69 (44.3 % empty), block 1.04 per 15 m cell against spec targets 1.0/0.6/1.2 (`density-13.json`; `propExclusions`/`propCaps` markers true, carriageway open per `lrt-statics.json`). Ladder step 0 is credible: gate 11/11 PASS on the per-adapter ceiling (`verify-gate-peradapter.json`), nothing cut.
- **BLOCKER — default landmark frames fail the fill floor while the manifest passes them.** `13-landmarks.json` `fillPct`: KL Tower 7.02, Saloma (default) 0.54, Ampang Point 12.25, Batu 4.59, each station 2.36 — all under the ≥18 % floor; only KLCC (18.83) passes. The manifest `verdict: PASS` evidently checks `inView`/`missing[]` only. The derived poses (Saloma fascia, station close, Batu foot) are not given `fillPct` at all in the manifest, so the frames that actually carry the proof are unaudited against the framing contract. `horizonDeg` 12.64 on KLCC/Ampang/Batu also sits far from level for frames meant to prove ground contact.
- **WARNING — overfill and margin at the other extreme.** Batu foot fills ≈70 % of frame width with the gold mass nearly touching top/right edges (spec ≤45 % area, ≥8 % margin); Saloma fascia wastes the bottom ≈40 % on wet ground. Both derived poses were chosen to make a checker pass, not to satisfy the framing table.
- **WARNING — the Batu checker region is frame-sized.** `landmark-features-gapclosure.json` Batu region: `minX 26, maxX 1238, minY 0, maxY 566` with negative off-frame projection points — colour counts (amber 167k, green 6,603, variance 297–7,435 across runs per `13-GAP-CLOSURE.md`) are harvested from effectively the whole image, so city contamination can contribute. The green band's own evidence is unstable run-to-run; the region, not the threshold, is the problem.
- **WARNING — wire/prop sightline intrusion.** The glowing pink wire (Pillar 2) violates the spirit of the clearance rules: a clutter element crossing the primary sightline to the subject at readable brightness. Two dark prop cubes sit at the carriageway edges in `train-cempaka-t0.png` foreground — ambiguous from the frame (kerb band or on-road?) and worth a top-down check against the `prop-band` 0.6 m walk-line rule; the data checker says exclusions pass, the eye cannot confirm it from this pose.
- **Minor — count drift between artifacts.** Signs: 474 (checker) vs 473 (`13-VERIFICATION.md`); props: 6,178 (`density-13.json`) vs 6,219 (verification text); trees: 197 claimed in verification text with no tree stat in `density-13.json` (generator `TREES=true`, `generate-map.js:718`). Immaterial individually; collectively they mean the evidence JSON, not the prose, should be cited.

### Pillar 6: Experience Design (2/4)

Scope = motion readability (LED breath, static trains, rain/traffic interaction), evidence-view contract honesty, and budget-ladder behaviour.

- **PASS — the harness is honest, and that matters.** The train's failure is recorded as `train_static` with centroid shift ≈0 px and never re-thresholded (`motion-gapclosure.json`); the LED control pair (1.34 %) sits below the 5 % floor while the motion pair (8.33 %) clears it, camera matrix diff is exactly 0, and rain is correctly treated as a measured ambient (≈1–2.8 % px/s) rather than assumed zero. Negative self-checks are re-proven (landmark features 6/6, LRT statics 5/5, signs/density 6/6). The perf row fails closed on GPU mismatch instead of comparing across adapters (D-15), and the resolved per-adapter ceiling passes 11/11. This is exactly the evidence discipline the spec asked for.
- **WARNING — LED motion does not read to a human.** Spec Motion §2 intro: motion "must also read as motion to a human — not just change pixels." The measured breath is real (period 4.0 s, R² 0.97, margin +3.33 pts over floor) but amplitude is 12.12/255 peak-to-peak (`led-breath-gapclosure.json`), and `saloma-t0.png` vs `saloma-t2.png` are visually indistinguishable side-by-side — the difference lives in cyan-slats brightness that rain speckle and bloom mask. Safety is not in question (see accessibility below); legibility of the *effect* is.
- **WARNING — static trains' visual honesty is ambiguous in the other direction.** D-12 accepts static consists, and the paperwork says so plainly — credited. But visually the consist does not read as "parked train" (Pillar 2): a viewer shown `train-cempaka-t0.png` without context would most likely read a platform edge. If static is the settled design, the consist needs identity cues a parked train actually has (car end walls, door rectangles at full height, a lit cab end facing the platform/camera, gap shadows between cars) — several exist in geometry (`lrt-train.forma`) but render below visibility at the evidence distance and at night against a black shell.
- **WARNING — evidence presentation is thinner than the contract.** The spec asks for pairs presented side-by-side in manifest/reports with separate PNGs (Evidence §3–4); the PNGs are separate and unstyled (correct), but `motion.json` is numbers-only — a human reviewer must manually flip two near-identical frames to discover that the LED difference is imperceptible and the train difference is rain. A diff-amplified side-by-side (clearly labelled as visualisation, pixels-only diff kept as the gate) would have surfaced both findings at review time. Likewise there is no corridor drive frame at speed, so signage hierarchy "at speed" (audit question 1) rests on checker windows, not on a view any driver-surrogate actually sees.
- **PASS — no spawn/despawn or strobe hazards introduced.** Ambient traffic count is measured and deferred (D-13, ratio 0.83, ≈28 active both builds) rather than faked; nothing in the new content flashes. Perf ladder step 0 held on both adapters — density was not bought by cutting the must-keep floor (landmarks, name boards, LED cycle, two-frame proof all present).

---

## Accessibility-adjacent summary (cross-pillar)

- **Bloom strobe safety: PASS.** The measured LED breath (4.0 s period, sinusoidal, ≈0.25 cycles/s, long dwell, never extinguishes) is far inside the spec's ≤2 transitions/s / ≥250 ms dwell class rules (Motion §3), and the moon-shot alternative (authored 2.5 s cycle) was superseded by D-14 with measured data. Trains are static (zero transitions). Rain streaks and window-shader speckle are engine ambient, pre-existing, and in three frames they are the dominant pixel motion — noted, not charged to Phase 13.
- **Glyph legibility distance: FAIL at default range, PASS on pixels at close range.** Spec floor is ≥18 px cap + ≥5:1 contrast (Readability §1): close poses deliver ≈55 px caps at high contrast; default poses deliver ≈10–15 px. The binding constraint at close range is glyph *shape* (Pillar 4), not size or contrast.
- **Colour-only meaning: PARTIAL FAIL.** Batu's rainbow is positional (stacked bands, ascending red→purple in `batu-caves.forma:130-135`), so order is in principle readable without colour vision — but the yellow band shares its material with the statue/gopuram (`StairGold`) and in the street frame all six bands compress toward similar luminance, so neither hue nor luminance reliably separates them there. Station identity beyond colour rests on the name glyphs + codes — the redundant channel — which are themselves the weakest element (Pillars 1/4). Saloma identity (lattice geometry) and KL Tower (silhouette) are the good examples: readable in monochrome.

---

## Landmark legibility at a glance (evidence pose, no label)

| Subject | Reads to an eye? | Basis |
|---------|------------------|-------|
| KL Tower | **Yes** | taper + pod + spire silhouette (`landmark-twr_kl_tower.png`) |
| Saloma Link (fascia pose) | **Yes** | lattice + cyan/pink LED, not a white slab (`…-fascia.png`) |
| Saloma Link (default pose) | **No** | 0.54 % fill — a speck (`landmark-twr_saloma_link.png`) |
| KLCC Twin Towers | **Partly** | twin dark slabs + skybridge stub; generic (`…-clean.png`) |
| Ampang Point | **Partly** | stepped bands read; floating base, white bands, KL Tower steals focus |
| Batu Caves (foot/street) | **No** | undifferentiated yellow mass; statue = frame = band (`…-foot.png`, `…-street.png`) |
| Batu Caves (default) | **No** | sub-1 % speck behind KLCC (`landmark-twr_batu_caves.png`) |
| LRT Cempaka / Cahaya | **Partly** | word shape + code decipherable; every `A` reads `8` |
| LRT Pandan Indah | **No** | mirrored `N`/`D` construction + `A` ladders; code illegible |
| Train consist | **No** | cyan line = platform lip; no car identity (`train-cempaka-t0.png`) |

---

## Registry Safety

Skipped per rubric: `shadcn_initialized: false`, no `components.json`, spec Registry Safety = `Tool: none` (`13-UI-SPEC.md` §Registry Safety). No third-party blocks exist to vet.

## Files Audited

- Contract & context: `.planning/phases/13-density-polish-motion-budget-verification/13-UI-SPEC.md`, `13-CONTEXT.md` (D-01…D-15), `13-VERIFICATION.md`, `13-GAP-CLOSURE.md`
- Pose catalogue: `tools/shots.js`
- Font & station build: `tools/landmarks/glyphs.js`, `tools/build-lrt-stations.js`, `tools/landmarks/data.js` (station faces/placements, train faces), `tools/landmarks/lrt-train.forma`, `tools/landmarks/batu-caves.forma`
- Density generation: `tools/generate-map.js` (§5 signs lines 970–1149, wires line 961, trees line 718)
- Kit vocabulary: `mods/ampang/overlay/models/game/city/kit.json` (palette rows 15/16/18/46/47/48/49/51/52/54/55/58/59/60, 23 sign variants with mounts/glows)
- Evidence JSON: `assets-src/evidence/phase-13/{sign-rows, density-13, landmark-features-gapclosure, motion-gapclosure, motion-verdict-gapclosure, led-breath-gapclosure, lrt-statics, perf-ampang-peradapter, verify-gate-peradapter}.json`
- Evidence frames read (18): `builds/verify-artifacts/landmarks/13-landmarks.json`, `landmark-twr_kl_tower.png`, `landmark-twr_klcc_1.png`, `landmark-twr_klcc_1-clean.png`, `landmark-twr_saloma_link.png`, `landmark-twr_saloma_link-fascia.png`, `landmark-twr_ampang_point.png`, `landmark-twr_batu_caves.png`, `landmark-twr_batu_caves-foot.png`, `landmark-twr_batu_caves-street.png`, `landmark-twr_lrt_cempaka.png`, `landmark-twr_lrt_cempaka-close.png`, `landmark-twr_lrt_cahaya-close.png`, `landmark-twr_lrt_pandan_indah.png`, `landmark-twr_lrt_pandan_indah-close.png`; `builds/verify-artifacts/motion/{saloma-t0, saloma-t2, train-cempaka-t0, train-cempaka-t2}.png`
