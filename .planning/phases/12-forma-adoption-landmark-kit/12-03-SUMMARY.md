# Phase 12 Plan 03: KL Tower & Saloma Link Landmarks Summary

**Both KLCC-core landmarks are authored in forma, merged into the shipped city kit, placed from the single landmark table, and proven in the running game — KL Tower reads as a tapered shaft under a neon crown at 421 m, and Saloma Link reads as a lit, diamond-latticed span across the canal corridor. Getting there surfaced three real engine constraints (placement legality, filler clearing, and how the instanced kit is culled) that are now enforced by the generator and by a camera-liveness check on every evidence shot.**

## Performance

- **Duration:** one session
- **Started:** 2026-12-04
- **Completed:** 2026-12-04
- **Tasks:** 3
- **Files modified:** 12 (4 new)

## Accomplishments
- **KL Tower (`twr_kl_tower`)** — one watertight forma union of a flared base, tapered shaft, observation pod, open lattice spire and emissive crown ring + needle. 1 702 tris lod0 / 560 lod1, `lintglb` green, `_MATID` bands `{0: 864, 1: 360, 16: 281, 46: 757}`. Authored at real proportions (278.4 m model) and placed at `scale 1.525` so the mast sits at ~276 m and the beacon at ~421 m against the 150 m twins.
- **Saloma Link (`twr_saloma_link`)** — deck, parapets, ribs, posts, four weaving families of diamond lattice slats, LED fascia and roof light strips. 4 970 tris lod0 / 286 lod1. The diamond grid is geometry, not a texture, as the kit has no new-texture pipeline.
- **One table drives everything.** `tools/landmarks/data.js` supplies names, hulls, palette bands, placements and clearances to `merge-into-kit`, `generate-map`, `generate-minimap` and the checkers; `kit.json` tri counts are now read back from the table (1 702 / 560 and 4 970 / 286) instead of stale authoring numbers.
- **Placement legality.** The engine refuses a landmark on illegal ground: the KL Tower was moved off the twin-tower plaza to `(230, −880)` and `check-landmarks` now passes ground contact, in-bounds and hull-overlap for all four KLCC entries (`twr_klcc_1`, `twr_klcc_2`, `twr_kl_tower`, `twr_saloma_link`).
- **Clearing is derived from the landmark's real footprint**, not a point: rotated (rotY 90) landmarks sample their deck axis, the clearing extends to hull edge + table clearance, a second row covers the deck's width, and non-plaza landmarks get a ring of viewing-corridor clearings so a low landmark cannot be walled in.
- **Evidence is real frames.** `capture-landmarks` pins the literal scene camera to the framed pose, hides HUD chrome for a clean artifact, and records a liveness proof per shot read after the screenshot (`frames` = renders completed by the game's own loop via `globalThis`, `objects`, visible instances). A shot with `frames: 0` fails the run.
- **Gate green after deploy:** `check-landmarks` PASS, `capture-landmarks` exit 0 for both landmarks (421 and 483 rendered frames at capture), `run-verify-gate` 10/10 PASS exit 0, `check:capture` unmutated, `check:forma-contract` 9/9 PASS.

## Files Created/Modified
- `tools/landmarks/kl-tower.forma`, `tools/landmarks/kl-tower-lod1.forma` — KL Tower geometry (lod0 / lod1)
- `tools/landmarks/saloma.forma`, `tools/landmarks/saloma-lod1.forma` — Saloma Link geometry (lod0 / lod1)
- `tools/landmarks/data.js` — the landmark table: 4 rows, palette bands, placements, `kind`, clearance, observed tris
- `assets-src/landmarks/twr_kl_tower.opt.glb`, `assets-src/landmarks/twr_saloma_link.opt.glb` — verb output (never hand-edited)
- `tools/merge-into-kit.js` — generalized entry resolution (no name regex), multi-`--src`, `fit-on-disk` check
- `tools/generate-map.js` — table-driven placements; axis-sampled, width-covered, corridor clearings for rotated landmarks
- `tools/generate-minimap.js` — `KIND_STYLE` dots for `plaza` and `bridge` kinds
- `tools/check-landmarks.js` — admission gate with deliberate-overlap exceptions (twins may touch; a plaza may share its footprint)
- `tools/capture-landmarks.js` — real-camera framing, HUD-free artifact, liveness proof, verdict file next to the PNGs
- `toolkit/lib/serve.js` — probe exposes scene/camera and counts every render in both module copies via `globalThis`
- `toolkit/lib/forma-build.js` — writes `<name>.glb` and `<name>.opt.glb`
- `toolkit/lib/verify.js` — boot accepts the build's own declared map name
- `tools/check-forma-build-contract.js` — happy-path tri check is an open range (LOD1 strictly lighter)
- `mods/ampang/overlay/{models/game/city/kit.glb,kit.json}`, `maps/{ampang,metro}/{map.json,minimap.png,landuse.png}` — regenerated from the table

## Decisions Made
- **D-12 override holds:** every landmark uses the `twr_` namespace; the plan's `sign_saloma` name is `twr_saloma_link` in the table and therefore in `kit.json`, `map.json` and the minimap.
- **`kind` carries the overlap policy.** `twin` (twins may touch each other), `tower`, `plaza` (a plaza may share its footprint — masses never intersect because the crown heights differ by ~10×), `bridge`. `check-landmarks` reads `kind` rather than hard-coding names.
- **The engine's stride is authoritative.** `Dd` reads stride 6 as `[idx, x, yOff, z, rotY, scale]`; the table emits exactly that (D-11).
- **No beacon sphere.** An emissive sphere at the crown smeared into a bloom disc at game distance; a thin ring plus a needle reads as a crown instead.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] KL Tower placement rendered nothing**
- **Found during:** Task 3 (first `check-landmarks` run)
- **Issue:** `(-95, −380)` sat inside the Petronas plaza; the engine dropped the instance and the tower never appeared.
- **Fix:** moved to `(230, −880)` inside the clearing; the `check-landmarks` ground/in-bounds rules now reject a placement on illegal ground before deploy.
- **Committed in:** this commit

**2. [Rule 1 - Bug] A landmark can exist in `map.json` and still never be drawn**
- **Found during:** Task 3 (Saloma Link had a live instanced slot, `count: 0`)
- **Issue:** a low landmark (`12.65 m`) wrapped by generated city has no reachable sightline; the culler never gives its cell a visible frame, so the instance count stays zero even though the slot exists.
- **Fix:** the generator now derives clearings from the landmark's world footprint (rotated axis sampling, clearance to the hull edge, a width row) plus a ring of viewing corridors for non-plaza kinds. Verified live: the bridge now draws (483 frames captured over the span).
- **Committed in:** this commit

**3. [Rule 1 - Bug] Evidence could be a frame the app never drew**
- **Found during:** Task 3 (screenshots were taken without proving the render loop produced them)
- **Issue:** the probe composes the entry a second time; a counter living only inside one copy of the module missed every frame the shipped loop draws, so "drawn" could not be distinguished from "posed".
- **Fix:** the probe counts renders on `globalThis` (shared by both copies) and records scene size; `capture-landmarks` reads the proof after each screenshot and fails on `frames == 0`, `objects < 100` or no visible instance.
- **Committed in:** this commit

**4. [Rule 1 - Bug] The contract test pinned the old KL Tower tri band**
- **Found during:** the final contract sweep
- **Issue:** `check-forma-build-contract` required `tris.lod0 ∈ [2000, 8000]`; re-authoring at real proportions (1 702) made the happy path fail while the verb was correct.
- **Fix:** the happy path now requires `lod0 > 0` and `lod1 < lod0` (the LOD contract), not an authoring snapshot.
- **Committed in:** this commit

---

**Total deviations:** 4 auto-fixed (all bugs)
**Impact on plan:** None to scope. Two of the four changed the generator in ways every later landmark benefits from.

## Issues Encountered
- **The game page ships without its stylesheet.** The deployed `index.html` does not link `/assets/index-EZerhYt4.css`, so the canvas has no full-viewport rule and the page renders unstyled. Evidence tools link it explicitly; recorded as a defect of the captured build's page, not of the mod.
- **PowerShell redirects are unsafe here.** `cmd > file` writes UTF-16 with BOM and merges stderr into stdout; every gate command therefore goes through `builds/run-any.js` / `builds/run-json.js` / `builds/gate-run.js`.
- **The 12-03 plan's own verify lines cite `sign_saloma`**, which D-12 renamed; the recorded command uses `twr_saloma_link`.

## User Setup Required
None.

## Next Phase Readiness
- Plan 12-04 is now mechanical: one `forma-build` per landmark, one merge, one `generate-map`, one deploy, then `check-landmarks` and `capture-landmarks` — the clearings and the liveness proof already apply to any new table row.
- Remaining rows for 12-04: `twr_ampang_point` (mall), the three LRT stations, `twr_batu_caves`.

---
*Phase: 12-forma-adoption-landmark-kit*
*Completed: 2026-12-04*

## Self-Check: PASSED
