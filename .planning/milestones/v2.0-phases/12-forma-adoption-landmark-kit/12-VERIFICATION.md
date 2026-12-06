---
phase: 12
name: forma Adoption & Landmark Kit
status: passed
verified: 2026-12-04
reverified: 2026-12-05
batu_closure: 12-BATU-CLOSURE.md (LANDMARK-05 closed 2026-12-05 round 2: rainbow bands re-authored, gate PASS — see §6/§7)
verifier: gsd executor (12-05)
gate: node tools/run-verify-gate.js (two-world, 10/10 PASS)
capture: npm run check:capture (333/333 unmutated)
---

# Phase 12 Verification — forma Adoption & Landmark Kit

**Status: passed.** Every requirement owned by Phase 12 (TOOL-01..04, LANDMARK-01..06,
VER-06) is asserted by a repeatable command, and every command was re-run against the
current tree on 2026-12-04. Nothing was passed on prose.

**Re-verified 2026-12-05 after the code-review fixes** (`12-REVIEW-FIX.md`). Every command
below was re-run on `master` after redeploying `builds/ampang`, and each row was corrected
where the review showed its claim was not literally true; the rows say what changed. Tri
figures are now the triangles a node **draws**, measured from the decoded `kit.glb` (index
count / 3 — the captured kit's own meaning of `lods[].tris`), no longer a table declaration.

Two things are recorded as observations rather than machine facts, and are called out in
§3 below: **sign lettering legibility** (judged by reading the game-camera PNGs) and
**`gltf-validator`** (optional; not installed → `skipped (not installed)`, D-14).

## 1. Requirement rows

One row per requirement. "Observed" is the verdict the command actually printed.

| Req | Command | Observed | Artifact |
|---|---|---|---|
| TOOL-01 | `npm run check:forma` | PASS — `forma-3d@0.4.2` pinned exactly, headless CLI eval, MCP `initialize`/`tools/list` handshake | terminal |
| TOOL-02 | `npm run check:forma-contract` | PASS — `forma-build` verb: strict eval → normalize → `lintglb` → validator, one JSON object, nothing written unless every stage passes; failure stages exit non-zero; `--out` must resolve inside the repo and the verb runs from any working directory (review fix WR-01/02) | terminal |
| TOOL-03 | `npm run check:merge-contract` | PASS — `merge-into-kit` accepts forma output by entry name (rename, `_MATID`, LOD emission, meshopt/quantization) and refuses an unnormalized `forma_mesh` export; the kit is staged, re-read from disk and proven before `kit.glb` / `kit.json` are published, so a failed merge leaves no kit behind (review fix WR-04) | terminal |
| TOOL-04 | `npm run check:gltf-validator` + `forma-build` output | PASS — optional gate read from `forma-build`'s `validator` field; on this machine `{"status":"skipped (not installed)"}` (D-14), `lintglb` green (`issueCount 0`), so the pipeline is green without it | `forma-build` JSON per landmark |
| LANDMARK-01 | `node tools/check-landmarks.js --mod mods/ampang --all --build builds/ampang --strict-ground` | PASS — `twr_kl_tower` resolved in all four places, ground contact, 1 702 / 560 tris (lod0/lod1), placed `(230, -880)` | `builds/verify-artifacts/check-landmarks-all.json` |
| LANDMARK-02 | same | PASS — `twr_saloma_link` resolved, ground contact, 4 970 / 286 tris, placed `(-150, -230)` rotY 90 | `builds/verify-artifacts/check-landmarks-all.json` |
| LANDMARK-03 | same | PASS — `twr_ampang_point` resolved, ground contact, 4 376 / 104 tris, placed `(560, 38)` scale 2 | `builds/verify-artifacts/check-landmarks-all.json` |
| LANDMARK-04 | `npm run check:lrt` + same | PASS — `twr_lrt_cempaka` / `twr_lrt_cahaya` / `twr_lrt_pandan_indah` resolved (7 612 / 6 856 / 7 836 triangles **drawn**, measured from the decoded `kit.glb`; each station is indexed twice over its 3 806 / 3 428 / 3 918 authored triangles — see §3 and `12-REVIEW-FIX.md` §4-B), `check-lrt-names` PASS ×3 (watertight, 5.296 m cap, centred), `check-lrt-bands` PASS ×3 (and the deployed kit nodes carry the source's rows), `check-glyph-legibility` PASS on all 36 glyphs, blocks and strokes both asserted (review fix WR-03); lettering read correctly as CEMPAKA / CAHAYA / PANDAN INDAH in camera (§3) | `builds/verify-artifacts/landmarks/landmark-twr_lrt_*-close.png` |
| LANDMARK-05 | `check-landmarks.js --all --strict-ground` + `node tools/check-batu-caves.js` | **PASS — see §6/§7 addenda (2026-12-05).** `twr_batu_caves` resolved, ground contact, **1 518 tris** (measured, round-2 re-authoring; 1 150 before), placed `(-60, -830)` scale 2.2. Rows after round 2: `{0:480, 24:256, 43:512, 26:52, 25:55, 18:55, 16:55, 17:53}` (gold incl. yellow band). `check-batu-caves.js` PASS (all six rainbow rows at the foot with minima, gold statue/gopuram/piers regions, rock/town intact; mutants fail). Gold Murugan/gopuram identifiable in the elevated foot frame; six rainbow stripes countable in ascending order in the street-level frame (§7 caveats per colour). | `builds/verify-artifacts/landmarks/landmark-twr_batu_caves-foot.png`, `…-street.png`, `12-BATU-CLOSURE.md` |
| LANDMARK-06 | `check-landmarks.js --all --strict-ground` + `node tools/check-landmark-pack.js` | PASS — 9/9 landmarks: GLB node = `kit.json towers[].lods[].node` = `map.json landmarks.assets` = `kit.json towers[].name`, `_MATID` present, shared material, in bounds, no hull overlaps, triangle budget asserted on the **decoded** geometry (`lods[].tris` in `kit.json` is measured by `merge-into-kit` from the emitted kit, never copied from a table — review fix CR-01). Registry gate: `npm run check:landmark-kit` is a two-way closure over `kit.json` / `kit.glb` / every map tree, run on the overlay and on the deployed build (review fix CR-02). Pack gate: good copy packs (18 landmark rows), and the three negative fixtures fail as intended (`drop-station` → exit 1 naming `twr_lrt_cahaya`, `rename-tower` → exit 1 naming `twr_kl_tower`, `strip-matid` → exit 1) | `builds/verify-artifacts/check-landmarks-all.json`, `builds/verify-artifacts/landmark-pack.json` |
| VER-06 | `node tools/check-minimap-landmarks.js --json` + `node tools/check-map-bounds.js mods/ampang/overlay/maps/ampang/map.json --json` | PASS — minimap/landuse regenerated from the same seed; `ampang:9/9` and `metro:9/9` dots within 2 px, `derived=true bounds=true landuse=true` — 9/9 landmarks in each tree match the recorded baseline at the footprint centre **and** over the whole hull footprint, and a landmark with no baseline entry fails hard (review fix CR-03; the baseline is a regression baseline of the generator's output, keyed from the live map); bounds consistent for both the overlay map and the pristine metro map | `builds/verify-artifacts/minimap-landmarks.json`, `builds/verify-artifacts/map-bounds-12.json` |

Phase-level gate: `node tools/run-verify-gate.js` → **PASS, 10/10** rows across the Ampang
build and the **pristine** metro build (`deploy --pristine --from captures/live`), after
redeploying both builds (T-12-28). Artifact:
`builds/verify-artifacts/final-gate-12.json` (gate label `two-world`).

**Re-run 2026-12-05 (after the review fixes and a redeploy of `builds/ampang`, manifest
`deployedAt 2026-12-05T09:32:15Z`): PASS, 10/10, exit 0** — `ampang/title`, `ampang/select`,
`ampang/direct-url`, `ampang/walk`, `ampang/drive`, `metro/boot`, `metro/walk`, `metro/drive`,
`metro/direct-url`, `serve-contract`, every row PASS. The 12-04 artifact above is the earlier
run; the 12-05 output is quoted in `12-REVIEW-FIX.md` §6 and was not saved under `builds/`.

Capture integrity: `npm run check:capture --json` → **PASS**, `checked 333 / matched 333`,
RESULT `unmutated` — `captures/live/` was never written (artifact
`builds/verify-artifacts/capture-final-12.json`). **Re-run 2026-12-05: `checked 333 / matched
333`, `RESULT: unmutated`, exit 0.**

Bookkeeping: `node tools/check-requirements-12.js` → PASS (`requirements: 11`, `missing: []`,
all five `12-0x-PLAN.md` listed in the ROADMAP Phase 12 block).

## 2. Landmark evidence (the game's own camera)

`node tools/capture-landmarks.js --build builds/ampang --expect <all 9>` → **PASS**,
`bootWhy: "live"`, `missing: []`. Each landmark was drawn by its own
`city:landmarks:<n>:lod<k>` instanced draw and was inside the view frustum:

| # | Landmark | Draw | In view |
|---|---|---|---|
| 0 | `twr_klcc_1` | `city:landmarks:0:lod0` | true |
| 1 | `twr_klcc_2` | `city:landmarks:1:lod0` | true |
| 2 | `twr_kl_tower` | `city:landmarks:2:lod1` | true |
| 3 | `twr_saloma_link` | `city:landmarks:3:lod1` | true |
| 4 | `twr_ampang_point` | `city:landmarks:4:lod1` | true |
| 5 | `twr_lrt_cempaka` | `city:landmarks:5:lod0` | true |
| 6 | `twr_lrt_cahaya` | `city:landmarks:6:lod0` | true |
| 7 | `twr_lrt_pandan_indah` | `city:landmarks:7:lod0` | true |
| 8 | `twr_batu_caves` | `city:landmarks:8:lod0` | true |

Manifest: `builds/verify-artifacts/landmarks/capture-final-12.json`; PNGs
`landmark-<name>{,-clean,-close}.png` (the `-clean` frame hides the HUD).

## 3. What is observed, not asserted

- **Sign legibility.** A capture PASS proves a landmark was drawn and in frame, not that its
  lettering read. The station names were judged by reading the close-up frames from the game
  camera (`--close 120:14:1:0 --bearing 0 --aim <station>:15:-150`, and
  `--close 62:12:1:0` for Pandan Indah): **CEMPAKA / CPK**, **CAHAYA / CHY**,
  **PANDAN INDAH / PIN** all read, with the cyan service legend below. CAHAYA's H/Y diagonals
  soften slightly under bloom but remain correct. This is a human visual judgement.
- **`gltf-validator`.** Not installed → `skipped (not installed)` (D-14). The GLB contract is
  still enforced by `lintglb` (`issueCount: 0` on every landmark) and by the pack gates.
- **Sound.** Not in scope here; audibility remains a human listen (see Phase 11 notes).
- **What a triangle count is (recorded 2026-12-05).** The gate budgets the triangles a node
  **draws** — its index count / 3 — which is how the captured `kit.json` declares `tris` (all
  72 entries), how the engine's instancer `Dd` counts for LOD selection, and what `lintglb`
  counts. It is not `POSITION.count / 3`, which counts a vertex buffer that may never be
  referenced. Measured on the shipped kit, the highest is `twr_lrt_pandan_indah` at 7 836
  (budget 8 000); `twr_saloma_link` draws 4 970.
- **Known geometry defects — measured, recorded, NOT fixed.** Each needs a geometry change and
  is the user's decision (details in `12-REVIEW-FIX.md` §4):
  - the three stations are drawn **twice over** — 7 612 / 6 856 / 7 836 triangles submitted
    for 3 806 / 3 428 / 3 918 distinct ones (`normalize.js` writes two index triplets per row
    triangle);
  - six landmark nodes carry a **4–6× bloated vertex buffer** — `twr_saloma_link` 44 730
    unreferenced vertices of 59 640, `twr_batu_caves` 17 250 of 20 700, `twr_kl_tower` 15 318 of
    20 424, plus their LOD1 nodes. `check-landmarks` reports these beside the tri count;
  - the **current normalizer cannot rebuild the six non-station landmarks** without corrupting
    them (it double-indexes every node and emits out-of-range indices on LOD1). `merge-into-kit`
    now refuses the drift and publishes nothing, so such a rebuild fails loudly instead.
- **Landuse under the three stations** (measured 2026-12-05 against the last pre-station
  landuse, `git 39c6fde`): 22.5–22.7 % of each 55.1 × 37.2 m footprint changed from solid ground
  `[1,255,0]` to apron `[1,255,20]` — the B channel only; R and G identical, the centre pixel
  road asphalt before and after, and no road-class pixel changed. The baseline records the
  current state; whether this is an explicitly recorded **allowance** is still undecided.
- **Not re-captured.** `capture-landmarks` was not re-run after the review fixes. The shipped
  `kit.glb` is byte-identical (SHA-256 unchanged), so §2 cannot have changed — an inference from
  a hash, not a new capture.

## 4. Known-good invariants recorded by this phase

1. **One primitive per kit node.** The engine instancer (`Dd`, deobfuscated `index.js:66480`)
   reads `assets[J].geometries[0]` and clones one instanced draw per geometry. A node with
   several primitives makes a clone read a missing `boundingBox` →
   `TypeError: … reading 'boundingBox'` → "LINK FAILED". Every landmark node ships exactly one.
2. **Rows are parts.** `forma-build` assigns each named part its kit row from
   `tools/landmarks/data.js faces` and writes `_MATID` as a VEC4 (`x` = row, `y..w` = 0);
   each part's **material row** is exact (assigned per named part, not inferred from height
   bands). The node's **triangle count** is a separate matter: all row sources are concatenated
   into one primitive and `normalize.js` currently writes two index triplets per row triangle,
   so a station draws twice its authored triangles (§3). `STATION_BANDS` is only the unmatted
   fallback. *(Corrected 2026-12-05: this item used to say "row counts are exact per part".)*
3. **Stride 6 (D-11).** `landmarks.placements` is `[assetIdx, x, yOff, z, rotY, scale]`
   (z at index 3, rotY at 4, scale at 5; the angle is radians) — read from `Dd` itself
   (`A = c===6?3:2, g=A+1, b=A+2`; `t[U*c+g]` → `setFromAxisAngle`, `t[U*c+b]` ×
   width/depth/height). The generator always emitted this order. *(Corrected 2026-12-05,
   review fix ORCH-01: this item, the schema comment and `map-city-kit.md` had the last two
   fields swapped; stride 5 is `[assetIdx, x, z, rotY, scale]`.)*
4. **Naming (D-10, D-12).** All nine landmarks are `twr_`-prefixed, in table order
   `klcc_1 … batu_caves`, with the three stations at indices 5/6/7 in AG order
   CEMPAKA → CAHAYA → PANDAN INDAH.

## 5. Verdict

**passed** — all 11 owned requirements verified by command, the two-world gate at 10/10, the
capture unmutated, and every landmark drawn in the game's real render camera with its sign
legible.

*Re-confirmed 2026-12-05 after the code-review fixes: same gate result (10/10, capture
unmutated). The items listed in §3 are recorded decisions and measured defects, not failed
gates.*

## 6. Addendum 2026-12-05 — LANDMARK-05 (Batu Caves) gap closure

**Status downgraded to `gaps_found` for LANDMARK-05 only.** The §1 row above previously
claimed PASS on "resolved, in frame" evidence; the defining features (gold Murugan,
rainbow stairs) rendered in row 0 plaster and were not visible in any frame. Full record:
`12-BATU-CLOSURE.md`.

**What changed.** The normalizer now applies a per-landmark `materialRows` map (forma
material name → kit row, declared in `tools/landmarks/data.js`) before the height-band
fallback: `StairGold→43`, `StairRed→60`, `StairOrange→53`, `StairGreen→48`, `StairBlue→49`,
`StairPurple→54`. Batu Caves was rebuilt and redeployed with **no new triangles** (1,150
drawn before and after; position-only triangle set hash-identical, only `_MATID` moved).
The other eight landmarks' row-attributed triangle sets are hash-identical before/after.
A new deployed-kit gate, `tools/check-batu-caves.js`, asserts the feature rows at the foot
and in their authored regions, with `--self-check` mutants (foot→plaster, green→plaster,
gold→plaster) that must fail.

**Before/after (deployed `kit.glb`, `twr_batu_caves`).** Rows `{0:894, 24:256}` →
`{0:281, 24:256, 43:447, 48:112, 49:40, 54:14}`; tris 1,150 → 1,150. Gold by region:
statue 98 tris, gopuram 291, piers 141. `node tools/check-batu-caves.js` → **FAIL, exit 1**,
sole failures: `StairRed→60 has no triangles`, `StairOrange→53 has no triangles`. All
pre-existing gates still pass (`run-verify-gate` 10/10, `check-landmarks --all
--strict-ground` 9/9, pack, minimap, `check:lrt`, `check:landmark-kit`, `check:capture`
unmutated).

**Evidence frame.** `builds/verify-artifacts/landmarks/landmark-twr_batu_caves-foot.png`
(new named `--pose batu-foot` in `capture-landmarks.js`: 55 m due south of the foot aim,
elevated). Read by the closure agent: gold Murugan (right, spear shaft off-frame top),
gold stepped gopuram (centre) and gold pier posts are unmistakable; blue stringers show
as bloom-whitened cyan blocks beside the tiers; green/purple boxes are behind the
gopuram tiers from the south (present in the data, not identifiable in frame).

**Why not `passed`.** The forma source census shows StairRed, StairOrange (and the
yellow band box) have **zero faces** — their boxes lie inside the cave/ridge solid and
the CSG union eliminates them — so no material mapping within the same-triangles
constraint can render a six-colour rainbow. Closing that remainder needs a re-authoring
decision (see `12-BATU-CLOSURE.md` §6); the gate is left red on exactly those two rows
rather than weakened.

## 7. Addendum 2026-12-05 (round 2) — LANDMARK-05 closed

**Decision taken:** re-author the rainbow onto visible faces (same-triangles constraint
lifted for Batu Caves). The buried/occluded stringer boxes in `batu-caves.forma` were
replaced by six full-width bands across the cave mouth (x ±10.4 between the jambs,
south face proud of the cave face at forma y −23.8, embedded 0.6 into the cave), stacked
at 1.45 pitch entirely below the gopuram tiers so they read through the gateway bay from
the south. Bands are 1.0 tall with 0.45 dark cave-face gaps (contiguous bands
bloom-merged into one slab in the first round-2 capture). Gold statue/gopuram/piers,
ridge and town geometry unchanged; the yellow band is its own box on `StairGold` and
joins row 43's count. Other eight landmarks: row-attributed triangle hashes identical
before/after (lod0 + measured lod1 nodes), tris unchanged.

**Before → after (deployed `kit.glb`, `twr_batu_caves`).** Tris 1,150 → **1,518**.
Rows `{0:281, 24:256, 43:447, 48:112, 49:40, 54:14}` →
`{0:480, 24:256, 43:512, 26:52, 25:55, 18:55, 16:55, 17:53}`.
Final row choices (after capture iterations, see `12-BATU-CLOSURE.md`): red 26,
orange 25, gold/yellow 43, green 18, blue 16, purple 17 — kind-2 rows, chosen because
the kind-5 rows (60/53/48/49/54) bloom-merged wide stripes into a white slab while
kind-2 row 43 rendered saturated gold.

**Gates.** `check-batu-caves.js` **PASS** (all six rows present at the foot above
stated minima — measured emit red 52 / orange 55 / green 55 / blue 55 / purple 53 /
gold 512 — gold in statue/gopuram/piers/band regions, row 24 town-only, tris = table
1,518); `--self-check` mutants (foot→0, green→0, gold→0) each FAIL naming the right row.
`build.js --name twr_batu_caves` PASS incl. `material-rows` (missing `[]`).
Full set re-run: `run-verify-gate` 10/10 exit 0, `check-landmarks --all --strict-ground`
9/9, pack/minimap/`check:lrt`/`check:landmark-kit` PASS, `check:capture` unmutated.

**Frames (read by the closure agent).**
`landmark-twr_batu_caves-foot.png` (elevated `batu-foot` pose): gold Murugan (right,
full figure + spear), gold gopuram tiers and pier posts unmistakable; rainbow stripes
visible between the pylons (green and gold clearest; blue/purple pale slivers under
the tier edge at this height). `landmark-twr_batu_caves-street.png` (same pose at
street level, `--close 60:-8:-14:0`): **six stripes countable in ascending order**
between the pylons — bottom→top salmon-red, pale orange, gold-yellow, green,
pale grey-blue, pink-purple — separated by dark gaps, no white bloom slab. Per-colour
caveats, stated plainly: blue (16) renders pale grey-teal and orange (25) pale
pink-orange (kind-2 white base colour washes both); red (26) renders salmon rather
than saturated red; purple (17) renders pink. Each is nevertheless a distinct stripe
in the correct position, and the gold statue is identifiable in the elevated/wide
frames. On that evidence — gate PASS plus six ordered, separable bands in pixels —
LANDMARK-05 is recorded **passed**; the hue-washing caveats above are the honest
residue, not a hidden failure.
