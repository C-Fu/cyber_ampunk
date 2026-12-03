# Plan 06-01 Summary: Ampang Map Generator & Bounds Enforcer

**Executed:** 2026-11-24
**Status:** Complete
**Requirements Satisfied:** MAP-01, MAP-02

## Accomplishments

1. **Parametric Generator Core (`tools/generate-map.js`)**:
   - Programmatically builds `mods/ampang/overlay/maps/ampang/map.json` and `mods/ampang/overlay/maps/metro/map.json`.
   - Generates header with version 1, name `ampang`, scale 4, image `[600, 500]`, bounds `±1200 / ±1000`, ground and water levels matching the engine conventions.
   - Generates the Jalan Ampang road spine (boulevard, width 17) running along the long axis with gentle sine curvature, connecting streets, and parallel avenue.
   - Emits canonical minified JSON with stable key ordering that round-trips byte-identically through `JSON.parse` → `JSON.stringify`.

2. **Bounds Consistency Checker (`tools/check-map-bounds.js`)**:
   - Verifies root bounds, texture bounds, minimap bounds, road polylines, and placement coordinates.
   - Verified against both captured ground truth (`captures/live/maps/metro/map.json`) and generated Ampang map.

3. **Verification**:
   - `toolkit validate mods/ampang/overlay/maps/ampang/map.json` passes with zero issues.
   - `node tools/check-map-bounds.js` confirms complete bounds consistency.
   - Round-trip assertion passes.
