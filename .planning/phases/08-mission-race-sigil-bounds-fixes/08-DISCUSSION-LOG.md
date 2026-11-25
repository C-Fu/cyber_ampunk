# Phase 8: Mission, Race & Sigil Bounds Fixes — Discussion Log

**Date:** 2026-11-25
**Phase:** 08-mission-race-sigil-bounds-fixes
**Mode:** Interactive Autonomous

## Decisions Reached

1. **Repositioning Strategy:**
   - **Decision:** Nearest navigable road snapping.
   - **Rationale:** Out-of-bounds coordinates are projected to the nearest valid road centerline in Ampang's `map.json` road graph (`roads` array: `x: [-450, 910], z: [-750, 700]`). This ensures every mission objective, race gate, and collectible token is on drivable asphalt or walkable pavement, avoiding buildings and void/water zones.

2. **Dataset Architecture:**
   - **Decision:** Dynamic map-conditional switch in the bundle.
   - **Rationale:** When `map=metro`, the original coordinates (`Gf`, `pl`, `ko`) remain active. When `map=ampang`, the road-snapped Ampang coordinates (`Gf_ampang`, `pl_ampang`, `ko_ampang`) are activated. This preserves 100% parity and bug-free gameplay in both worlds.
