// Emit JSON Schema artifacts from the zod schemas (D-01: zod is the source of truth,
// these files are generated artifacts — regenerate with: npm run emit:schemas).
// Stride constraints on flat arrays are enforced in zod but not expressible as plain
// JSON Schema array constraints; they are recorded as x-stride annotations.
const fs = require('node:fs');
const path = require('node:path');
const { z } = require('zod');
const { mapSchema, flatFloats } = require('./map-schema.js');
const { kitSchema } = require('./kit-schema.js');

function emit(schema, outPath, strides) {
  const json = z.toJSONSchema(schema);
  for (const [key, stride] of Object.entries(strides)) {
    if (json.properties && json.properties[key]) {
      json.properties[key]['x-stride'] = stride;
      json.properties[key].description =
        `Flat array of ${stride}-float records. JSON Schema is structural only; the stride length constraint (length % ${stride} === 0) is enforced by the zod source (tools/schemas/).`;
    }
  }
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(json, null, 2) + '\n');
  console.log(`emitted: ${outPath}`);
}

emit(mapSchema, 'schemas/map.schema.json', {
  buildings: 5,
  towers: 5,
  props: 5,
  signs: 6,
  lamps: 4,
  wires: 7,
  screens: 7,
  fillers: 7,
});

emit(kitSchema, 'schemas/kit.schema.json', {});
