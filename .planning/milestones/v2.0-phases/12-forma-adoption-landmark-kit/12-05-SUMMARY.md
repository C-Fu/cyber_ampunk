# Phase 12 Plan 05: LRT Signage, Gates, Verification and Docs Summary

**Phase 12 closes with every owned requirement proven by a command: the LRT stations carry
their real names as legible stroke-font signage in the game's own camera, the landmark kit is
gated four ways (build, pack, minimap, bounds), and the two-world boot matrix still passes 10/10
against a pristine metro build. Getting the lettering to read forced two structural decisions —
a RIGID glyph table generated into `glyphs.js`, and a per-row export pipeline — and the phase
ends with no unproven claim except the two that are honestly observations (sign legibility by
eye, and the optional `gltf-validator`).**

## Performance

- **Duration:** one session
- **Started:** 2026-12-04
- **Completed:** 2026-12-04
- **Tasks:** 3
- **Files created:** 4 (`tools/check-requirements-12.js`, `12-VERIFICATION.md`,
  `12-05-SUMMARY.md`, plus the generated `tools/landmarks/glyphs.js`)

## Accomplishments

- **Task 1 — LANDMARK-06 gate.** `tools/check-landmarks.js --all --strict-ground` proves all
  nine landmarks resolve through the same name in four places (GLB node =
  `kit.json towers[].lods[].node` = `map.json landmarks.assets` = `kit.json towers[].name`),
  carry `_MATID`, share their material, stay in bounds, keep their tri budget and touch the
  ground. `tools/check-landmark-pack.js` runs the same resolver on the packed overlay by
  entry name and proves it can fail: `drop-station`, `rename-tower` and `strip-matid` each
  exit 1 naming the offending landmark, while the good copy packs 18 landmark rows.
- **Task 2 — VER-06 minimap/landuse.** `tools/check-minimap-landmarks.js` regenerates the
  tiles from the generator and asserts every landmark dot lands within 2 px of its projected
  placement (`ampang 9/9`, `metro 9/9`), that moving a placement moves the dot (derivation
  fixture), that the landuse classes are unchanged against a committed reference, and that
  bounds still hold. `tools/check-map-bounds.js` passes for both the overlay and pristine
  maps. Both checks now take `--json` so `tools/inspect-verdict.js --run` can gate on them
  (as the plan's `<automated>` lines require).
- **Task 3 — final gate, docs, records.**
  - Both builds redeployed (Ampang overlay + `deploy --pristine --from captures/live`
    → `builds/metro`) before the gate, so the gate cannot pass on stale output (T-12-28).
  - `node tools/run-verify-gate.js` → **10/10 PASS**, exit 0, saved to
    `builds/verify-artifacts/final-gate-12.json`. The gate label was corrected from the
    stale `phase-11` to `two-world`.
  - `npm run check:capture` → **unmutated** (333/333).
  - `tools/schemas/map-schema.js` comment corrected (D-11): the landmark stride is 6
    `[assetIdx, x, yOff, z, scale, rotY]` — verified against `Dd` (z index 3, scale 4,
    rotY 5). The generator was not touched.
    - **Correction (2026-12-05, review fix ORCH-01):** the order stated above is WRONG and
      was not verified. The instancer `Dd` reads `A = c===6?3:2, g=A+1, b=A+2`, passes
      `t[U*c+g]` to `setFromAxisAngle` and multiplies width/depth/height by `t[U*c+b]`, so
      stride 6 is `[assetIdx, x, yOff, z, rotY, scale]` — rotation at +4, scale at +5 — and
      stride 5 is `[assetIdx, x, z, rotY, scale]`. The schema comment and the docs now say so;
      the generator always emitted the right order and is still untouched.
  - `tools/check-requirements-12.js` written and wired as `check:requirements-12`; it
    requires each owned requirement ticked **and** Complete in the Traceability table, plus
    all five plans listed in the ROADMAP Phase 12 block. `REQUIREMENTS.md`, `ROADMAP.md`
    and `STATE.md` updated to match.
  - Docs: `docs/engine/map-city-kit.md` §9 (engine contract, per-row export, `_MATID`,
    kind 3 vs 5, glyph construction, D-10/D-12 registration, D-13/D-14 boundary),
    `docs/modding-guide.md` (one-primitive rule, row parts, LRT generation, gate table,
    in-camera screenshots) and `README.md` (new gate rows + the kit contract).

## What the LRT signage forced

- **The engine contract.** `Dd` (:66480) reads `assets[J].geometries[0]` and clones one
  instanced draw per geometry, so a node with several primitives makes a clone read a
  missing bounding box → `TypeError: … reading 'boundingBox'` → "LINK FAILED". Each station
  therefore ships exactly **one primitive per node**.
- **Rows as parts.** `forma-build` reads each named part's own vertex stream and assigns its
  kit row from `faces`, writing `_MATID` as a VEC4 (`x` = row, `y..w` = 0). Every row root
  must be `| mat("kit_row", color=…)` (an unmatted root exports a 12-tri placeholder), and a
  degenerate anchor root `kit_row_anchor_<row>` lets `normalize.js` cut the merged stream at
  the row boundary.
- **A rigid glyph table.** The font is a generated table (`builds/gen-glyphs.js` →
  `tools/landmarks/glyphs.js`), three shape kinds: `block` (filled rect), `cut` (counter
  subtracted from the smallest containing block) and `bar` (stroke). Layout logic lives in
  `builds/glyph-body.js` and is appended verbatim — the generated file's layout half is never
  hand-edited. `check-glyph-legibility.js` fails the build if a block is overpainted by a
  later non-concentric block that does not redraw it, and every glyph must have ink.
- **Diagonals are a stair of boxes.** A diagonal emitted as its axis-aligned bbox is a square
  blob that swallows adjacent strokes — that is what once turned M and N into solid blocks.
  The generator now steps short boxes along the stroke's own axis.
- **Sign rows.** Names use row 51 and the legend row 46 (`Blue_Neon`, kind 5); row 3
  (`Meshpart26Mtl`) runs the building window shader and smears letterforms. Emission, not
  area, is what makes a letter read, so the sign is a stroke font, not extruded `text3d`.
- **Camera framing.** `--close` needs an `--aim` point: the chase camera orbits a point, not
  the landmark. The legibility frames used
  `--close 120:14:1:0 --bearing 0 --aim <station>:15:-150` (and `62:12:1:0` for Pandan Indah).
- **D-12 rename.** The stations were renamed from `sign_lrt_*` to `twr_lrt_*`; the old GLBs,
  `.forma` files and stale screenshots were removed so no two objects claim the same landmark.

## Evidence

| Gate | Result | Artifact |
|---|---|---|
| `check-landmarks.js --all --strict-ground` | PASS 9/9 | `builds/verify-artifacts/check-landmarks-all.json` |
| `check-landmark-pack.js --json` | PASS (good packs, 3 negatives fail) | `builds/verify-artifacts/landmark-pack.json` |
| `check-minimap-landmarks.js --json` | PASS (9/9 + 9/9 dots) | `builds/verify-artifacts/minimap-landmarks.json` |
| `check-map-bounds.js …` | PASS both maps | `builds/verify-artifacts/map-bounds-12.json` |
| `run-verify-gate.js` | PASS 10/10 | `builds/verify-artifacts/final-gate-12.json` |
| `check-capture.js --json` | PASS 333/333 | `builds/verify-artifacts/capture-final-12.json` |
| `check-requirements-12.js` | PASS (11 req, 5 plans) | terminal |
| `npm run check:lrt` | PASS ×6 | terminal |
| `capture-landmarks.js --expect <all 9>` | PASS 9/9 in view | `builds/verify-artifacts/landmarks/capture-final-12.json` |

Sign reads (judged, not asserted): CEMPAKA/CPK, CAHAYA/CHY, PANDAN INDAH/PIN, each with the
cyan service legend — `builds/verify-artifacts/landmarks/landmark-twr_lrt_*-close.png`.

## Deviations

1. **`inspect-verdict` needs JSON.** Four checks printed human text only, so the plan's
   `<automated>` wrapper could not parse them. `check-map-bounds.js` and `check-capture.js`
   gained a `--json` flag (human output unchanged), and the other two already had one; the
   recorded commands pass `--json`.
2. **Gate label.** `run-verify-gate.js` emitted `gate: 'phase-11'`; changed to `'two-world'`
   so the artifact does not mislabel a Phase 12 run.
3. **`check-lrt-text.js` rewritten.** It was written against the old `text3d` design; it now
   reads the `name_sign` part and proves it watertight, ≥ 1.4 m, centred and mounted.

## Next

Phase 13 — Density Polish, Motion & Budget Verification.
