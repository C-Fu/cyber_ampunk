# Plan 01-03 Summary: zod-first Schemas + Round-Trip Gate

**Status:** COMPLETE
**Commit:** f4b7762
**Wave:** 2 (depends on 01-01)

## What was built
- `tools/schemas/map-schema.js` — zod schema for map.json (24 top-level keys, all flat-array strides enforced: 5/6/4/7)
- `tools/schemas/kit-schema.js` — zod schema for kit.json (palette enums, hull/lods shapes, sign style enum)
- `tools/schemas/emit.js` — z.toJSONSchema() emission to `schemas/map.schema.json` + `schemas/kit.schema.json` (stride constraints recorded as x-stride annotations)
- `tools/validate-schemas.js` — validates captured originals + 4 negative cases
- `tools/roundtrip-map.js` — byte-identical round-trip gate + mutated-copy negative test
- zod 4.6.7 installed (legitimacy checked: repository colinhacks/zod)

## Verification (all exit 0)
- `node tools/validate-schemas.js` → map.json: OK, kit.json: OK, all 4 negatives rejected at expected paths (buildings, roads.0.type, palette.0.kind, signs.0.style)
- `node tools/roundtrip-map.js` → map.json IDENTICAL (987,048 bytes), kit.json IDENTICAL (59,670 bytes), negative DETECTED
- zod parse does not mutate the object (validated object still serializes byte-identically)
- `node tools/schemas/emit.js` → both JSON Schema artifacts parse

## Discovery during execution
Research said props/signs carry `hull` — the captured file proves otherwise: **buildings/towers have hull; props/signs do not** (props get runtime colliders from RX.staticColliders()). Schema fixed accordingly (hulled/unhulled split) — a data-grounded correction, not a scope change.

## Decisions implemented
- D-01: zod-first, emitted JSON Schemas are committed generated artifacts

## Notes
- kit.json round-trip requires `JSON.stringify(obj, null, 1)`; map.json plain stringify. Neither has a trailing newline.
