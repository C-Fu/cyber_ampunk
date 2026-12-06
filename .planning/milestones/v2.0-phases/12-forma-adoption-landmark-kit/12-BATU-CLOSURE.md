# Phase 12 — Batu Caves (LANDMARK-05) Gap Closure Record

**Date:** 2026-12-05 · **Worked:** directly on `master`, one commit per landed unit
**Verdict: PARTIAL — `12-VERIFICATION.md` frontmatter is `status: gaps_found`.**
The gold Murugan statue, gold gopuram and gold stair piers now render in colour
(row 43) at the foot, where every triangle previously wore row 0 plaster. Green (48),
blue (49) and purple (54) stringer rows are now present on their authored boxes.
A full six-colour rainbow is **not** achieved: the StairRed and StairOrange stringer
boxes (and the yellow StairGold band box) sit inside the cave/ridge solid in
`batu-caves.forma`, so the forma CSG union emits **no faces at all** for them — there
is nothing for a material mapping to colour. Fixing that means re-authoring those
boxes, which the task's same-triangles constraint forbids; it needs an orchestrator
decision (see §5). The new gate fails on exactly those two rows and nothing else.

## 1. What changed, per commit

| Commit | Unit |
|---|---|
| `3cc2a95` | Per-part material mapping in the normalizer: `materialRows` (forma material name → kit palette row) declared per landmark in `tools/landmarks/data.js`, applied in `tools/landmarks/normalize.js` **before** the height-band fallback (bands remain the fallback for unmapped materials: BatuRock ridge/cave, TownLit slabs). Wired through `tools/landmarks/build.js` and `toolkit/lib/forma-build.js`. Also fixes the non-shared index stream in the normalizer (see §4) — the station/shared path is untouched. Normalize selftest gains materialRows cases (mapped beats band; declared-but-absent reported missing). |
| `059e413` | Batu Caves rebuilt through the normal pipeline (forma → normalize → optimize → merge) and redeployed: `assets-src/landmarks/twr_batu_caves.opt.glb`, overlay `kit.glb` (kit.json byte-identical — tris and fits unchanged). |
| `f10712c` | `tools/check-batu-caves.js` (+ `npm run check:batu-caves`): deployed-kit gate with `--self-check` mutants. |
| `1dc1ac9` | Named `batu-foot` evidence pose in `tools/capture-landmarks.js` (south-approach foot-level shot, aim derived from the placement). |
| `06f69de` | `batu-foot` pose defaults tuned after four probe captures (55 m due south, elevated). |
| (docs commit) | This file + the `12-VERIFICATION.md` addendum (§6 there). |

Mapping used (material **names**, verified present in the source GLB — see §2):
`StairGold→43` (amber-gold emissive, kind 2), `StairRed→60`, `StairOrange→53`,
`StairGreen→48`, `StairBlue→49`, `StairPurple→54` (all kind 5). No new palette row,
no new KTX2, no new triangles.

## 2. Source census — what the forma export actually carries

Exporting `tools/landmarks/batu-caves.forma` headlessly and decoding the raw GLB:
10 materials are listed, but only **6 primitives** exist (one per material name,
each indexing into the whole-mesh corner buffer):

| primitive (material) | tris | where (authored GLB bbox) |
|---|---|---|
| BatuRock | 443 | whole ridge/cave/peaks |
| TownLit | 94 | town slabs, height 54–78 |
| StairGold | 447 | statue + gopuram + piers (x −10.5…19.9, height 0–26, south foot) |
| StairGreen | 112 | band_g box exactly |
| StairBlue | 40 | band_b box exactly |
| StairPurple | 14 | band_p box exactly |
| StairRed / StairOrange | **0 — no primitive** | boxes at forma y −15.5 / −18, fully inside the cave box (y −22…−14) and ridge base; CSG union eliminates their faces |
| PeakCyan / PeakPink | 0 — no primitive | lips fully inside the peak/crest bodies |

So the mapping key is the material **name** (retained by the export), not a colour
fallback — no guessing was needed. The yellow band (`band_y`, also `StairGold`) is
likewise fully inside the cave box, so row 43's 447 triangles are statue+gopuram+piers
only. `materialRows` therefore declares all six rainbow materials as specified; the
normalizer and the gate both report StairRed/StairOrange as **missing** rather than
silently plastering a named feature (build step `material-rows` fails; the deployed
gate fails). The normalizer reports instead of throwing so the gold/green/blue/purple
improvement could land; the deployed gate is the fail-closed authority.

## 3. Before / after `_MATID` histograms and drawn triangles (deployed kit.glb, lod0 nodes)

Measured by decoding `mods/ampang/overlay/models/game/city/kit.glb` before the rebuild
and after (overlay and `builds/ampang` copies identical). "Tris" = drawn index triplets.

| landmark | tris before → after | rows before → after |
|---|---|---|
| `twr_klcc_1` | 164 → 164 | `{0:164}` → identical |
| `twr_klcc_2` | 140 → 140 | `{0:140}` → identical |
| `twr_kl_tower` | 1,702 → 1,702 | `{0:682, 1:284, 16:139, 46:597}` → identical |
| `twr_saloma_link` | 4,970 → 4,970 | `{0:4062, 46:774, 47:134}` → identical |
| `twr_ampang_point` | 4,376 → 4,376 | `{0:2949, 1:1181, 46:246}` → identical |
| `twr_lrt_cempaka` | 7,612 → 7,612 | `{3:360, 15:1024, 46:2452, 50:684, 51:2972, 52:120}` → identical |
| `twr_lrt_cahaya` | 6,856 → 6,856 | `{3:360, 15:1024, 46:2248, 50:684, 51:2420, 52:120}` → identical |
| `twr_lrt_pandan_indah` | 7,836 → 7,836 | `{3:360, 15:1024, 46:1860, 50:684, 51:3788, 52:120}` → identical |
| `twr_batu_caves` | **1,150 → 1,150** | `{0:894, 24:256}` → `{0:281, 24:256, 43:447, 48:112, 49:40, 54:14}` |

For the other eight, the full row-attributed triangle sets (vertex positions + row,
sorted, SHA-256) are **identical before/after** — their persisted `.opt.glb` inputs were
not rebuilt and the merge consumed them unchanged. For Batu Caves the position-only
triangle set is **identical** before/after (SHA-256 prefix `76689730356a` both times:
same triangles, same positions) and only `_MATID` values moved: 613 foot triangles left
row 0 for the feature rows (447 gold + 112 green + 40 blue + 14 purple); row 24 (town,
256) and the tris count (1,150) are unchanged. Batu vertex-buffer size changed
20,700 → 1,945 corners (the old buffer carried six whole-mesh copies, 17,250 of them
unreferenced; the rebuilt node is welded) — informational only, per the measured-tri
metric. Gold sub-regions in the deployed node (centroid in authored box): statue 98
gold tris, gopuram 291, piers 141; green 112/112 tris inside its band box, blue 40/40,
purple 14/14. Row 24 centroids are all ≥ 60 (60.00–99.00); row 0 is foot-only (≤ 59).

## 4. The normalizer index fix (blocking issue, Rule 3)

Rebuilding Batu through the current normalizer was impossible: for non-shared sources
it pushed **two** index streams (input indices + sequential), drawing 2,300 scrambled
triangles and failing the merge's measured-tri drift check — the corruption recorded
in `12-VERIFICATION.md` §3. The fix emits only the sequential stream for non-shared
sources, offset **per node** (a lod1 node no longer inherits lod0's offset). The
shared/station path (including its known duplicate-stream defect, explicitly out of
scope) is byte-for-byte the old logic: for a shared source the sequential base is still
the global counter and both pushes still happen. Evidence the stations did not move:
§3's identical row-triangles, plus `npm run check:lrt` PASS and `check:forma-contract`
PASS after the change (its happy path now also yields KL Tower's correct 1,702/560).

## 5. Evidence and gate verdicts (2026-12-05, after redeploy)

Evidence frames (in `builds/verify-artifacts/landmarks/`, git-ignored build output,
kept on disk):

- **`landmark-twr_batu_caves-foot.png`** (`--pose batu-foot`: camera (−49, 46, −731) →
  target (−49, 16, −786), south approach). My reading of the frame: the **gold Murugan**
  is unmistakable at right (head, torso, robe, plinth, spear shaft running off-frame
  top-right); the **gold gopuram** (stepped tiers, finial, pylons) is centre-frame;
  the two **gold stair piers** flank the tiers. The **blue stringers** are the two
  blown-out white-cyan blocks beside the tiers (row 49, bloom-whitened — identifiable
  as a cool emissive band, not saturated blue). Green (48) and purple (54) are present
  in the data in their authored boxes (gate, §1) but sit behind the gopuram tiers from
  every south/SE/top-down probe I ran, so they are **not identifiable in this frame**.
  Red/orange/yellow-band colours cannot appear: no faces exist (§2).
- `landmark-twr_batu_caves-clean.png` (wide shot, same run): a bright gold mass is now
  visible at the foot centre-right where the pre-closure frames showed only dark plaster.
- Pose tuning history: the first 110 m stand put the camera inside a generated tower
  south-east of the foot (frame = dark wall); a 75 m SE stand and a 120 m top-down stand
  confirmed gold+blue but never exposed green/purple (behind the tiers). The baked
  defaults (55 m due south, elevated) are the clearest sightline.

Gates, all re-run on the redeployed build:

| command | result |
|---|---|
| `node tools/run-verify-gate.js` | **PASS 10/10, exit 0** |
| `node tools/check-landmarks.js --all --strict-ground` | **PASS 9/9, exit 0** |
| `node tools/check-landmark-pack.js` | PASS, exit 0 |
| `node tools/check-minimap-landmarks.js` | PASS 9/9 both worlds, exit 0 |
| `npm run check:lrt` | PASS (bands/names/glyphs), exit 0 |
| `npm run check:capture` | `checked 333 / matched 333`, `RESULT: unmutated`, exit 0 |
| `npm run check:landmark-kit` | PASS (overlay + deployed closure), exit 0 |
| `npm run check:forma-contract`, `check:merge-contract`, normalize `--selftest` | PASS, exit 0 |
| `node tools/check-batu-caves.js` | **FAIL, exit 1** — only failures: `StairRed→60 has no triangles`, `StairOrange→53 has no triangles` |
| `node tools/check-batu-caves.js --self-check` | mutants (a) foot→plaster, (b) 48→0, (c) 43→0 each **FAIL as required** (correct row named); deployed case fails on red/orange only ⇒ overall exit 1 |
| `node tools/landmarks/build.js --name twr_batu_caves` | merge + kit-tris PASS (1,150 = table); `material-rows` step FAIL naming missing StairRed/StairOrange |

## 6. Deferred — needs a decision (not done here)

1. **Red/orange (and yellow-band) stringers have no geometry.** Their boxes are inside
   the cave solid in `batu-caves.forma`. Making a six-colour rainbow render requires
   re-authoring those boxes onto a visible surface (e.g. the pier fronts or cave face)
   — new/changed CSG splits, so the drawn tri count and the "same triangles" property
   in the closure brief cannot both hold. Options for the orchestrator: (a) accept
   gold + green/blue/purple as the rainbow (gate relaxed to the four existing rows —
   **not** done here); (b) re-author the three buried bands onto visible faces and
   update the table's measured tris; (c) move the stringers off the piers entirely
   (they are behind the gopuram pylons at low heights even where they exist).
2. **Green/purple visibility:** even where the boxes exist, the gopuram occludes them
   from the south approach. Same re-authoring decision as (1) if they must read in-frame.
3. The stations' duplicate index stream and Saloma's rotation were explicitly out of
   scope and are untouched.

## 7. Round 2 (2026-12-05, later) — re-authoring decision executed, LANDMARK-05 closed

**Decision:** option (b)+(c) from §6 above — re-author the rainbow onto visible faces;
the same-triangles constraint was lifted for Batu Caves by the orchestrator.

**Geometry change** (`89e1e81` forma + `5092d55` gap tuning): the six band boxes are now
full-width stripes across the cave mouth — `box(20.8, 2.4, 1.0)` at `(0,-22.6,zc)`,
zc = 0.875…8.125 in ascending order (red, orange, gold/yellow, green, blue, purple).
South face at forma y −23.8 (proud of cave face −22 and pier faces −22.7, embedded 0.6
into the cave so CSG retains faces; 0.1 clear of the gopuram pylons' north faces), ends
at x ±10.4 between the jambs (±10.5), stack top 8.625 below the gopuram tiers (z ≥ 9) so
all six read through the gateway bay from the south. Bands are 1.0 tall on a 1.45 pitch:
0.45 dark cave-face gaps separate the stripes. The yellow band is its own `StairGold`
box and joins row 43's count. Statue/gopuram/piers/ridge/town untouched.

**Capture iterations (why the rows changed).** (1) Contiguous bands on the original
kind-5 rows (60/53/48/49/54): bloom-merged into one white slab in the foot frame.
(2) All kind-2 counterparts (26/25/18/16/17 + gold 43): blaze gone, green/blue/purple
read, but red/orange (white base colour) washed salmon and merged. (3) Gapped bands
with kind-5 red/orange restored: those two stripes blew white-yellow. (4) Final:
gapped bands, red 26 / orange 25 / green 18 / blue 16 / purple 17 / gold 43 — the frame
in §Evidence below. Commits: `89e1e81` (forma+data+gate regions), `b8fc9ba` (rebuild,
1,008 tris contiguous), `5092d55` (gapped forma), `3929db6` (final row choices +
gate minima), `743c1bf` (rebuild, 1,518 tris), plus this docs commit.

**Before → after (deployed kit.glb).** Drawn tris 1,150 → **1,518** (table in
`data.js` updated to the measured 1,518; `kit.json` re-measured by the merge).
Rows `{0:281, 24:256, 43:447, 48:112, 49:40, 54:14}` →
`{0:480, 24:256, 43:512, 26:52, 25:55, 18:55, 16:55, 17:53}`.
Per-band emit is balanced (52–55 tris per rainbow row; gold 512 incl. statue/gopuram/
piers/yellow band). Other eight landmarks (lod0) and measured lod1 nodes: tris, rows
and row-attributed triangle hashes identical before/after (their `.opt.glb` inputs
were not rebuilt).

**Gate verdicts.** `check-batu-caves.js` **PASS** (each rainbow row present at the foot
above its stated minimum — minima are half the measured emit: red 26, orange 27,
green 27, blue 27, purple 26, gold 256 — gold in statue/gopuram/piers/band_gold
regions, row 24 town-only ≥ 60, tris = table); `--self-check`: deployed PASS, mutants
foot→0 / green→0 / gold→0 each FAIL naming the correct row. `build.js` PASS incl.
`material-rows` (`missing: []`). Full set: verify-gate 10/10, landmarks 9/9 strict,
pack, minimap, `check:lrt`, `check:landmark-kit` PASS, `check:capture` unmutated.

**Evidence frames (read by the agent).**
- `landmark-twr_batu_caves-foot.png` (elevated `batu-foot` pose): gold Murugan at right
  (full figure + spear shaft), gold gopuram tiers + pier posts centre; rainbow stripes
  between the pylons with green/gold clearest and blue/purple as pale slivers under
  the tier edge at this height.
- `landmark-twr_batu_caves-street.png` (same pose, `--close 60:-8:-14:0`, street level;
  copied from that run's `-foot.png` output which the pose machinery names uniformly):
  **six stripes countable in ascending order** — bottom→top salmon-red (26),
  pale orange (25), gold-yellow (43), green (18), pale grey-blue (16), pink (17) —
  separated by dark gaps, no bloom slab. Statue is partially cropped behind a
  foreground building at right in this frame (full statue in the elevated frame).
- Per-colour honesty: purple renders pink ✓; green renders pale lime-green ✓;
  gold/yellow saturated ✓; blue renders washed pale grey-teal (distinct stripe,
  weakest hue); orange renders pale pink-orange; red renders salmon. Red↔orange and
  the washed blue are the residue of the kind-2 white base colour; the alternative
  (kind-5) blew the same stripes white, which was worse. Order and count are
  unambiguous in the street frame; on gate PASS + this frame, LANDMARK-05 is recorded
  passed in `12-VERIFICATION.md` §7.
