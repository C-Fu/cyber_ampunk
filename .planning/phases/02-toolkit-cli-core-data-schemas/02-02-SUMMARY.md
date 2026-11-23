# Plan 02-02 Summary: extract + validate Verbs

**Status:** COMPLETE
**Commit:** 79ee007
**Wave:** 1

## What was built
- `toolkit/lib/extract.js` — bundle (versionMarker 3.15.0, asset path literals), GLB (DataView header parse, node/mesh/material counts, extensions, lodNodeCount), map/kit JSON (keys, arrayLengths, strides) branches with 50 MB size guard
- `toolkit/lib/validate.js` — zod validation over Phase 1 map/kit schemas, basename routing, field-level issue paths
- `mods/test-broken/map.json` — negative fixture (buildings stride + road type violations)

## Verification
- extract on bundle/kit.glb/map.json — all structured summaries (kit.glb: 237 nodes, 158 LOD nodes)
- validate on captured map+kit — ok:true, zero issues
- validate on broken mod — ok:false, issues [roads.0.type, buildings stride], exit 1
- Contract gate still PASS

## Notes
- GLB summary needs only the JSON chunk — no 3D library dependency (research-validated).
