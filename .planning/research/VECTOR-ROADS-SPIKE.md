# Vector-road spike findings (2026-12-09)

Question: can a crisp vector road layer be drawn in the captured build, and why did the first wires attempt look squiggly?

## Measured evidence
- Source geometry is the cause of the squiggle, not the renderer. On the longest emitted road (32 points): 24 of 30 vertices turn more than 5 deg, turns range 5-33 deg, segment lengths 5-27 m. OSM node chains plus junction-snap offsets produce these kinks; the 1.2 m/px landuse raster blurred them, a 1-px vector line cannot.
- Only 1 of 1,001 multi-point road edges has a direction reversal, so the polylines are not scrambled - they are just not smooth.
- Engine `wires` (`[x0,y0,z0,x1,y1,z1,sag]`, glow index-derived, no colliders) render arbitrary 3D segments and can trace roads at y = 0.3 m. Injected as 1 wire per road segment: no colliders, no gate impact (map.roads unchanged).
- Fillers are geometrically exact road slabs but always create colliders (proven by the Phase 17 drive-stop), so they are not viable for a road surface overlay.
- Chaikin smoothing (2 iterations) on the visual polylines produced a visibly smoother overlay (1,709 -> 6,874 wire segments in the spike build), with the gameplay graph untouched.

## Decision (user, 2026-12-09)
Adopt the smoothed neon centerline overlay as a v2.2 requirement (RESULT-07): visual-only smoothing, opt-in, never touching the drivable graph/spawn/colliders/gates.

## Spike artifacts (gitignored)
- `builds/vec-spike/build` - scratch world with injected wires
- `builds/vec-spike/shots/*.webp` - game-camera captures (baseline, wires, smoothed)
