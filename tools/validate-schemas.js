// Validate the captured map.json / kit.json against the zod schemas (DOCS-03),
// plus negative in-memory cases proving rejection with field-level errors.
// Usage: node tools/validate-schemas.js
// Exit codes: 0 = originals pass AND all negatives rejected, 1 = any failure, 2 = harness error.
const fs = require('node:fs');
const process = require('node:process');
const { mapSchema } = require('./schemas/map-schema.js');
const { kitSchema } = require('./schemas/kit-schema.js');

const MAP_PATH = 'captures/live/maps/metro/map.json';
const KIT_PATH = 'captures/live/models/game/city/kit.json';

function issues(result) {
  return (result.error?.issues || []).map((i) => `  ${i.path.join('.') || '(root)'}: ${i.message}`);
}

function negative(name, schema, data, expectPath) {
  const r = schema.safeParse(data);
  if (r.success) {
    console.log(`NEGATIVE FAIL: ${name} was ACCEPTED (expected rejection)`);
    return false;
  }
  const paths = r.error.issues.map((i) => i.path.join('.'));
  const hit = paths.some((p) => p === expectPath || p.startsWith(expectPath + '.') || p.startsWith(expectPath));
  console.log(`negative ${name}: rejected at [${paths.join(', ')}]${hit ? '' : ' — WARNING: expected path ' + expectPath}`);
  return hit;
}

(async () => {
  let ok = true;

  const map = JSON.parse(fs.readFileSync(MAP_PATH, 'utf8'));
  const mapResult = mapSchema.safeParse(map);
  if (mapResult.success) console.log('map.json: OK');
  else { console.log('map.json: ISSUES'); console.log(issues(mapResult).join('\n')); ok = false; }

  const kit = JSON.parse(fs.readFileSync(KIT_PATH, 'utf8'));
  const kitResult = kitSchema.safeParse(kit);
  if (kitResult.success) console.log('kit.json: OK');
  else { console.log('kit.json: ISSUES'); console.log(issues(kitResult).join('\n')); ok = false; }

  // Negative cases (in-memory copies; originals untouched)
  const m1 = JSON.parse(JSON.stringify(map));
  m1.buildings = m1.buildings.slice(0, m1.buildings.length - 1); // stride violation
  ok = negative('map buildings stride', mapSchema, m1, 'buildings') && ok;

  const m2 = JSON.parse(JSON.stringify(map));
  m2.roads[0].type = 'highway'; // not in enum
  ok = negative('map road type enum', mapSchema, m2, 'roads') && ok;

  const k1 = JSON.parse(JSON.stringify(kit));
  k1.palette[0].kind = 9; // out of 0..5
  ok = negative('kit palette kind range', kitSchema, k1, 'palette') && ok;

  const k2 = JSON.parse(JSON.stringify(kit));
  k2.signs[0].style = 'billboard'; // not in blade|flat
  ok = negative('kit sign style enum', kitSchema, k2, 'signs') && ok;

  console.log(ok ? 'RESULT: all schema checks passed' : 'RESULT: SCHEMA CHECKS FAILED');
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
