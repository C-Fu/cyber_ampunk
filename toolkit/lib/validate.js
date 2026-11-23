// toolkit validate: schema validation with field-level errors (CLI-02).
// Schemas are zod-first (Phase 1 pattern); selection is by file basename.
const fs = require('node:fs');
const path = require('node:path');
const { mapSchema } = require('../../tools/schemas/map-schema.js');
const { kitSchema } = require('../../tools/schemas/kit-schema.js');

const SCHEMAS = {
  'map.json': mapSchema,
  'kit.json': kitSchema,
};

function validate(filePath) {
  if (!fs.existsSync(filePath)) {
    return { ok: false, error: `file not found: ${filePath}` };
  }
  const base = path.basename(filePath);
  const schema = SCHEMAS[base];
  if (!schema) {
    return { ok: false, file: filePath, error: `no schema registered for ${base}`, schemas: Object.keys(SCHEMAS) };
  }
  let data;
  try {
    data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (e) {
    return { ok: false, file: filePath, error: `invalid JSON: ${e.message}`, issues: [] };
  }
  const result = schema.safeParse(data);
  if (result.success) {
    return { ok: true, file: filePath, issues: [] };
  }
  return {
    ok: false,
    file: filePath,
    error: `${result.error.issues.length} validation issue(s)`,
    issues: result.error.issues.map((i) => ({ path: i.path.join('.') || '(root)', message: i.message })),
  };
}

module.exports = { validate };
