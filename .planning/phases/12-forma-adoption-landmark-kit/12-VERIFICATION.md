---
phase: 12
name: forma Adoption & Landmark Kit
status: passed
verified: 2026-12-04
verifier: gsd executor (12-05)
gate: node tools/run-verify-gate.js (two-world, 10/10 PASS)
capture: npm run check:capture (333/333 unmutated)
---

# Phase 12 Verification — forma Adoption & Landmark Kit

**Status: passed.** Every requirement owned by Phase 12 (TOOL-01..04, LANDMARK-01..06,
VER-06) is asserted by a repeatable command, and every command was re-run against the
current tree on 2026-12-04. Nothing was passed on prose.

Two things are recorded as observations rather than machine facts, and are called out in
§3 below: **sign lettering legibility** (judged by reading the game-camera PNGs) and
**`gltf-validator`** (optional; not installed → `skipped (not installed)`, D-14).

## 1. Requirement rows

One row per requirement. "Observed" is the verdict the command actually printed.

| Req | Command | Observed | Artifact |
|---|---|---|---|
| TOOL-01 | `npm run check:forma` | PASS — `forma-3d@0.4.2` pinned exactly, headless CLI eval, MCP `initialize`/`tools/list` handshake | terminal |
| TOOL-02 | `npm run check:forma-contract` | PASS — `forma-build` verb: strict eval → normalize → `lintglb` → validator, one JSON object, nothing written unless every stage passes; failure stages exit non-zero | terminal |
| TOOL-03 | `npm run check:merge-contract` | PASS — `merge-into-kit` accepts forma output by entry name (rename, `_MATID`, LOD emission, meshopt/quantization) and refuses an unnormalized `forma_mesh` export | terminal |
| TOOL-04 | `npm run check:gltf-validator` + `forma-build` output | PASS — optional gate read from `forma-build`'s `validator` field; on this machine `{"status":"skipped (not installed)"}` (D-14), `lintglb` green (`issueCount 0`), so the pipeline is green without it | `forma-build` JSON per landmark |
| LANDMARK-01 | `node tools/check-landmarks.js --mod mods/ampang --all --build builds/ampang --strict-ground` | PASS — `twr_kl_tower` resolved in all four places, ground contact, 1 702 / 560 tris (lod0/lod1), placed `(230, -880)` | `builds/verify-artifacts/check-landmarks-all.json` |
| LANDMARK-02 | same | PASS — `twr_saloma_link` resolved, ground contact, 4 970 / 286 tris, placed `(-150, -230)` rotY 90 | `builds/verify-artifacts/check-landmarks-all.json` |
| LANDMARK-03 | same | PASS — `twr_ampang_point` resolved, ground contact, 4 376 / 104 tris, placed `(560, 38)` scale 2 | `builds/verify-artifacts/check-landmarks-all.json` |
| LANDMARK-04 | `npm run check:lrt` + same | PASS — `twr_lrt_cempaka` / `twr_lrt_cahaya` / `twr_lrt_pandan_indah` resolved (3 132 / 2 972 / 3 480 tris), `check-lrt-names` PASS ×3 (watertight, 5.296 m cap, centred), `check-lrt-bands` PASS ×3, `check-glyph-legibility` PASS on all 35 glyphs; lettering read correctly as CEMPAKA / CAHAYA / PANDAN INDAH in camera (§3) | `builds/verify-artifacts/landmarks/landmark-twr_lrt_*-close.png` |
| LANDMARK-05 | `check-landmarks.js --all --strict-ground` | PASS — `twr_batu_caves` resolved, ground contact, 1 214 tris, placed `(-60, -830)` scale 2.2 | `builds/verify-artifacts/check-landmarks-all.json` |
| LANDMARK-06 | `check-landmarks.js --all --strict-ground` + `node tools/check-landmark-pack.js` | PASS — 9/9 landmarks: GLB node = `kit.json towers[].lods[].node` = `map.json landmarks.assets` = `kit.json towers[].name`, `_MATID` present, shared material, in bounds, no hull overlaps. Pack gate: good copy packs (18 landmark rows), and the three negative fixtures fail as intended (`drop-station` → exit 1 naming `twr_lrt_cahaya`, `rename-tower` → exit 1 naming `twr_kl_tower`, `strip-matid` → exit 1) | `builds/verify-artifacts/check-landmarks-all.json`, `builds/verify-artifacts/landmark-pack.json` |
| VER-06 | `node tools/check-minimap-landmarks.js --json` + `node tools/check-map-bounds.js mods/ampang/overlay/maps/ampang/map.json --json` | PASS — minimap/landuse regenerated from the same seed; `ampang:9/9` and `metro:9/9` dots within 2 px, `derived=true bounds=true landuse=true` (landuse classes unchanged vs the reference snapshot); bounds consistent for both the overlay map and the pristine metro map | `builds/verify-artifacts/minimap-landmarks.json`, `builds/verify-artifacts/map-bounds-12.json` |

Phase-level gate: `node tools/run-verify-gate.js` → **PASS, 10/10** rows across the Ampang
build and the **pristine** metro build (`deploy --pristine --from captures/live`), after
redeploying both builds (T-12-28). Artifact:
`builds/verify-artifacts/final-gate-12.json` (gate label `two-world`).

Capture integrity: `npm run check:capture --json` → **PASS**, `checked 333 / matched 333`,
RESULT `unmutated` — `captures/live/` was never written (artifact
`builds/verify-artifacts/capture-final-12.json`).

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

## 4. Known-good invariants recorded by this phase

1. **One primitive per kit node.** The engine instancer (`Dd`, deobfuscated `index.js:66480`)
   reads `assets[J].geometries[0]` and clones one instanced draw per geometry. A node with
   several primitives makes a clone read a missing `boundingBox` →
   `TypeError: … reading 'boundingBox'` → "LINK FAILED". Every landmark node ships exactly one.
2. **Rows are parts.** `forma-build` assigns each named part its kit row from
   `tools/landmarks/data.js faces` and writes `_MATID` as a VEC4 (`x` = row, `y..w` = 0);
   row counts are exact per part. `STATION_BANDS` is only the unmatted fallback.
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
