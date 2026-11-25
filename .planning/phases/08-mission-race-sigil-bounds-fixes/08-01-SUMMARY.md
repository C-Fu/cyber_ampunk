# Phase 8: Mission, Race & Sigil Bounds Fixes — Summary

**Phase:** 08-mission-race-sigil-bounds-fixes
**Status:** Completed ✅
**Date:** 2026-11-25

## Accomplishments
1. **Automated Road Snapping (`tools/snap-bounds.js`)**:
   - Calculated closest points on Ampang's 189 road segments for all out-of-bounds mission waypoints, race gates, and sigils.
   - Snapped 16 mission coordinates, 57 race gate points, and 20 sigil anchors to navigable road centerlines.
2. **Ampang Datasets Generated**:
   - Produced `data/missions-ampang.json`, `data/races-ampang.json`, and `data/sigils-ampang.json`.
   - Verified 100% of points are within Ampang's `[-1200, 1200] x [-1000, 1000]` map boundary with zero out-of-bounds items (`tools/verify-bounds-clean.js`).
3. **Dynamic Bundle Integration**:
   - Patched `index-BF0aHqAk.js` with dynamic coordinate override logic that checks `?map=ampang` and applies road-snapped positions at runtime, leaving Metro coordinates unchanged when playing Metro.
4. **Deployed**:
   - Updates mirrored to `mods/ampang/overlay/` and deployed to `builds/ampang`.
