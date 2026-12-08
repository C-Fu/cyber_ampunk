// GEO-01..05 Wave 0 gate (Phase 14): the shared geo module
// (toolkit/lib/geo/) is proven on synthetic fixtures before any bake runs.
//   1. round-trip lon/lat -> game -> lon/lat error < 0.01 m over a grid
//      including bbox corners and centre (requirement bound is < 1 m);
//   2. quadrant anchors: NE (+x,-z), SW (-x,+z), centre (0,0) — a mirrored
//      transform fails loudly here (GEO-02);
//   3. metresPerDegree(2.934) and the Putra z14 tile range (12 tiles) match
//      the locked research numbers;
//   4. the height resolver quarantines junk tags with counts, never throws
//      (GEO-03), asserted over tools/fixtures/geo/heights-junk-table.json;
//   5. footprint validity classifies ok/repaired/dropped with reasons and
//      never returns repaired geometry for a bowtie (GEO-05), asserted over
//      tools/fixtures/geo/rings-validity.json;
//   6. WIDTH_TABLE equals the width-sim locked values per class, every type
//      stays in the schema roadType vocabulary, *_link resolves to parent,
//      unknown classes fall back to minor, and the bake verb sources its
//      manifest widthTable from geo/widths.js (GEO-04).
// A missing fixture file is a hard entry in failures[], never a skip.
// Usage: node tools/check-geo-module.js [--self-check]
// --self-check additionally feeds internally mirrored-x and mirrored-z
// transforms and a junk height row through the real assertions: each wrong
// input must be DETECTED as a failure by the assertions, while this wrapper
// still exits 0 only when the real checks pass and all three negatives are
// detected (mirrored-x, mirrored-z, junk-height).
// Exit codes: 0 pass, 1 a check failed, 2 harness error.
const fs = require('node:fs');
const path = require('node:path');

const REPO = path.resolve(__dirname, '..');
const project = require('../toolkit/lib/geo/project.js');
const clip = require('../toolkit/lib/geo/clip.js');
const heights = require('../toolkit/lib/geo/heights.js');
const validity = require('../toolkit/lib/geo/validity.js');
const widths = require('../toolkit/lib/geo/widths.js');
const { toGame, fromGame, metresPerDegree, tileRangeForBbox } = project;

const ORIGIN = { lat0: 2.934, lon0: 101.681 };
const BBOX = { west: 101.670194, south: 2.925007, east: 101.691806, north: 2.942993 };
const EXPECTED_TILES = [];
for (let x = 12818; x <= 12821; x++) for (let y = 8057; y <= 8059; y++) EXPECTED_TILES.push({ x, y });

// Quadrant-anchor assertion against an arbitrary toGame implementation.
// Returns failure messages (empty = anchors hold for that implementation).
function quadrantFailures(fn) {
  const fails = [];
  const centre = fn(ORIGIN.lon0, ORIGIN.lat0, ORIGIN);
  if (centre[0] !== 0 || centre[1] !== 0) fails.push(`centre anchor expected [0,0], got [${centre[0]},${centre[1]}]`);
  const ne = fn(ORIGIN.lon0 + 0.01, ORIGIN.lat0 + 0.01, ORIGIN);
  if (!(ne[0] > 0 && ne[1] < 0)) fails.push(`NE anchor expected x>0,z<0, got [${ne[0]},${ne[1]}]`);
  const sw = fn(ORIGIN.lon0 - 0.01, ORIGIN.lat0 - 0.01, ORIGIN);
  if (!(sw[0] < 0 && sw[1] > 0)) fails.push(`SW anchor expected x<0,z>0, got [${sw[0]},${sw[1]}]`);
  return fails;
}

// Junk-table row assertions against an arbitrary resolver. Returns failures.
function heightRowFailures(row, resolve) {
  const fails = [];
  let got;
  try {
    got = resolve(row.input);
  } catch (e) {
    return [`${row.name}: resolver threw on junk input: ${e.message}`];
  }
  for (const [field, expected] of Object.entries(row.expected)) {
    const actual = got[field];
    if (typeof expected === 'number') {
      if (!(typeof actual === 'number' && Math.abs(actual - expected) < 1e-6)) {
        fails.push(`${row.name}: ${field} expected ${expected}, got ${actual}`);
      }
    } else if (actual !== expected) {
      fails.push(`${row.name}: ${field} expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    }
  }
  return fails;
}

function loadFixture(rel, failures) {
  const file = path.join(REPO, rel);
  if (!fs.existsSync(file)) {
    failures.push({ check: 'fixture', message: `missing fixture ${rel} — hard failure, never a skip` });
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    failures.push({ check: 'fixture', message: `fixture ${rel} is not valid JSON: ${e.message}` });
    return null;
  }
}

function main() {
  const failures = [];
  const checks = { assertions: 0 };
  const fail = (check, message) => failures.push({ check, message });

  // GEO-01: round-trip grid error < 0.01 m.
  const m = metresPerDegree(ORIGIN.lat0);
  let maxErrM = 0;
  const grid = [];
  for (const lon of [BBOX.west, ORIGIN.lon0, BBOX.east]) {
    for (const lat of [BBOX.south, ORIGIN.lat0, BBOX.north]) grid.push([lon, lat]);
  }
  grid.push([ORIGIN.lon0 + 0.01, ORIGIN.lat0 + 0.01], [ORIGIN.lon0 - 0.01, ORIGIN.lat0 - 0.01]);
  for (const [lon, lat] of grid) {
    const [x, z] = toGame(lon, lat, ORIGIN);
    const [lon2, lat2] = fromGame(x, z, ORIGIN);
    const errM = Math.hypot((lon2 - lon) * m.lon, (lat2 - lat) * m.lat);
    if (errM > maxErrM) maxErrM = errM;
    checks.assertions++;
    if (!(errM < 0.01)) fail('roundtrip', `round-trip at (${lon},${lat}) error ${errM} m >= 0.01 m`);
  }
  checks.roundTripMaxErrorM = maxErrM;

  // GEO-02: quadrant anchors on the real transform.
  for (const msg of quadrantFailures(toGame)) fail('anchors', msg);
  checks.assertions += 3;

  // Locked numbers.
  const mpd = metresPerDegree(2.934);
  checks.assertions++;
  if (Math.abs(mpd.lat - 111195.0802) >= 0.01) fail('metresPerDegree', `lat factor ${mpd.lat} not within 0.01 of 111195.0802`);
  if (Math.abs(mpd.lon - 111049.3212) >= 0.01) fail('metresPerDegree', `lon factor ${mpd.lon} not within 0.01 of 111049.3212`);
  checks.metresPerDegree = mpd;

  const tiles = tileRangeForBbox(BBOX, 14, 1);
  const tileKey = (t) => `${t.x}/${t.y}`;
  checks.assertions++;
  if (tiles.length !== EXPECTED_TILES.length || EXPECTED_TILES.some((t) => !tiles.some((u) => tileKey(u) === tileKey(t)))) {
    fail('tileRangeForBbox', `expected the 12 Putra tiles x12818..12821/y8057..8059, got ${JSON.stringify(tiles)}`);
  }
  checks.tiles = tiles.length;

  // Clip sanity (task 2 acceptance, re-proven here).
  const rect = { west: 101.68, south: 2.93, east: 101.69, north: 2.94 };
  checks.assertions += 2;
  if (clip.clipPolygonRing([[101.0, 2.935], [101.01, 2.935], [101.01, 2.936], [101.0, 2.936]], rect).length !== 0) {
    fail('clipPolygonRing', 'ring fully west of rect.west must clip to []');
  }
  const crossingPart = clip.clipLineString([[101.67, 2.935], [101.70, 2.935]], rect);
  if (!(crossingPart.length >= 1 && crossingPart[0].length >= 2)) {
    fail('clipLineString', 'segment crossing the rect must return at least one inside part');
  }
  // Exact clipped coordinates (WR-13): a clip that returned the input
  // segment unclipped must fail here, not pass on part-count alone.
  checks.assertions++;
  const approxPt = (p, q) => Math.abs(p[0] - q[0]) <= 1e-9 && Math.abs(p[1] - q[1]) <= 1e-9;
  const expectedSeg = [[101.68, 2.935], [101.69, 2.935]];
  if (!(crossingPart.length === 1 && crossingPart[0].length === 2 &&
        crossingPart[0].every((p, i) => approxPt(p, expectedSeg[i])))) {
    fail('clipLineString', `crossing segment must clip exactly to ${JSON.stringify(expectedSeg)}, got ${JSON.stringify(crossingPart)}`);
  }
  checks.assertions++;
  const clippedPoly = clip.clipPolygonRing([[101.679, 2.934], [101.681, 2.934], [101.681, 2.936], [101.679, 2.936]], rect);
  const expectedPoly = [[101.68, 2.934], [101.681, 2.934], [101.681, 2.936], [101.68, 2.936]];
  if (!(clippedPoly.length === expectedPoly.length && clippedPoly.every((p, i) => approxPt(p, expectedPoly[i])))) {
    fail('clipPolygonRing', `crossing polygon must clip exactly to ${JSON.stringify(expectedPoly)}, got ${JSON.stringify(clippedPoly)}`);
  }
  // Tile-range cap (CR-04 backstop): a planet-scale bbox must throw
  // RangeError instead of allocating an unbounded tile list.
  checks.assertions++;
  let tileCapThrew = false;
  try {
    tileRangeForBbox({ west: -180, south: -85, east: 180, north: 85 }, 14, 1);
  } catch (e) {
    tileCapThrew = e instanceof RangeError;
  }
  if (!tileCapThrew) fail('tileRangeForBbox', 'planet-scale bbox at z14 must throw RangeError (tile cap) instead of allocating');

  // GEO-03: height resolver junk table.
  checks.assertions++;
  if (heights.DEFAULT_HEIGHT_M !== 5 || heights.LEVELS_FACTOR_M !== 3.66 ||
      !Array.isArray(heights.CLAMP) || heights.CLAMP[0] !== 3 || heights.CLAMP[1] !== 300) {
    fail('heights-constants', `heights constants drifted: DEFAULT_HEIGHT_M=${heights.DEFAULT_HEIGHT_M} CLAMP=${JSON.stringify(heights.CLAMP)} LEVELS_FACTOR_M=${heights.LEVELS_FACTOR_M}`);
  }
  const junkTable = loadFixture('tools/fixtures/geo/heights-junk-table.json', failures);
  if (junkTable) {
    checks.junkRows = junkTable.rows.length;
    for (const row of junkTable.rows) {
      checks.assertions++;
      for (const msg of heightRowFailures(row, heights.resolveHeight)) fail('resolveHeight', msg);
    }
  }

  // GEO-05: validity fixtures.
  const rings = loadFixture('tools/fixtures/geo/rings-validity.json', failures);
  if (rings) {
    checks.validityCases = Object.keys(rings.cases).length;
    for (const [name, tc] of Object.entries(rings.cases)) {
      checks.assertions++;
      const got = validity.repairBuilding(tc.feature);
      if (got.action !== tc.expected.action) {
        fail('repairBuilding', `${name}: action expected ${tc.expected.action}, got ${got.action} (reasons ${JSON.stringify(got.reasons)})`);
      }
      for (const tag of tc.expected.reasonsIncludes || []) {
        if (!got.reasons.includes(tag)) fail('repairBuilding', `${name}: reasons ${JSON.stringify(got.reasons)} missing ${tag}`);
      }
      if (tc.expected.outputRingCount !== undefined) {
        const geom = got.feature && got.feature.geometry;
        const count = !geom ? -1 : (geom.type === 'Polygon' ? geom.coordinates.length : geom.coordinates.flat().length);
        if (count !== tc.expected.outputRingCount) fail('repairBuilding', `${name}: output ring count expected ${tc.expected.outputRingCount}, got ${count}`);
      }
      if (tc.expected.outputGeometryType && (!got.feature || got.feature.geometry.type !== tc.expected.outputGeometryType)) {
        fail('repairBuilding', `${name}: output geometry type expected ${tc.expected.outputGeometryType}, got ${got.feature ? got.feature.geometry.type : 'none'}`);
      }
      if (tc.expected.action === 'dropped' && got.feature !== null) {
        fail('repairBuilding', `${name}: dropped case must not return repaired geometry`);
      }
    }
    // Bowtie must also classify as self-intersecting directly.
    checks.assertions++;
    const bowtieClass = validity.classifyRing(rings.cases.bowtie.feature.geometry.coordinates[0]);
    if (!bowtieClass.selfIntersects) fail('classifyRing', 'bowtie ring must classify selfIntersects=true');
  }

  // GEO-04: widths.js equals the recorded sim lock per class, types stay in
  // the schema roadType vocabulary, *_link resolves to the parent class,
  // unknown classes fall back to the minor entry, and the bake verb sources
  // its manifest widthTable from geo/widths.js (no local width literals).
  {
    // Live under .planning/phases/ while active, archived under milestones/ after close.
    const widthsDocPath = (() => {
      const dir = '14-bake-spikes-pinned-extract-shared-geo-module';
      const rel = path.join('width-sim', 'widths.json');
      const live = path.join(REPO, '.planning/phases', dir, rel);
      if (fs.existsSync(live)) return live;
      const ms = path.join(REPO, '.planning/milestones');
      if (fs.existsSync(ms)) {
        for (const d of fs.readdirSync(ms).sort()) {
          const p = path.join(ms, d, dir, rel);
          if (fs.existsSync(p)) return p;
        }
      }
      return live;
    })();
    let widthsDoc = null;
    if (!fs.existsSync(widthsDocPath)) {
      fail('widths', 'missing width-sim/widths.json — hard failure, never a skip');
    } else {
      try {
        widthsDoc = JSON.parse(fs.readFileSync(widthsDocPath, 'utf8'));
      } catch (e) {
        fail('widths', `width-sim/widths.json is not valid JSON: ${e.message}`);
      }
    }
    let roadTypeValues = null;
    try {
      const schema = require('./schemas/map-schema.js');
      roadTypeValues = schema.roadType && Array.isArray(schema.roadType.options) ? schema.roadType.options : null;
      if (!roadTypeValues) fail('widths', 'roadType enum options unavailable from tools/schemas/map-schema.js');
    } catch (e) {
      fail('widths', `cannot load roadType vocabulary from tools/schemas/map-schema.js: ${e.message}`);
    }
    const deepEq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    if (widthsDoc && widthsDoc.classes) {
      for (const cls of ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service']) {
        checks.assertions++;
        const locked = widthsDoc.classes[cls];
        const entry = widths.WIDTH_TABLE[cls];
        if (!locked) {
          fail('widths', `widths.json missing locked class ${cls}`);
          continue;
        }
        if (!entry || entry.width !== locked.lockedWidth || entry.type !== locked.lockedType) {
          fail('widths', `${cls}: WIDTH_TABLE ${JSON.stringify(entry)} != widths.json locked {width:${locked.lockedWidth}, type:${locked.lockedType}}`);
        }
      }
      checks.assertions++;
      if (!deepEq(widths.WIDTH_TABLE.residential, widths.WIDTH_TABLE.minor) ||
          !deepEq(widths.WIDTH_TABLE.unclassified, widths.WIDTH_TABLE.minor)) {
        fail('widths', 'residential/unclassified must alias the minor WIDTH_TABLE entry');
      }
      checks.widthsRecordedFromPin = widthsDoc.recordedFromPin || null;
    }
    if (roadTypeValues) {
      for (const [cls, entry] of Object.entries(widths.WIDTH_TABLE)) {
        checks.assertions++;
        if (!entry || !roadTypeValues.includes(entry.type)) {
          fail('widths', `${cls}: type "${entry && entry.type}" outside roadType vocabulary ${JSON.stringify(roadTypeValues)}`);
        }
      }
    }
    checks.assertions += 3;
    if (!deepEq(widths.widthForClass('motorway_link'), widths.widthForClass('motorway'))) {
      fail('widths', `widthForClass('motorway_link') must deep-equal widthForClass('motorway')`);
    }
    if (!deepEq(widths.widthForClass('primary_link'), widths.widthForClass('primary'))) {
      fail('widths', `widthForClass('primary_link') must deep-equal widthForClass('primary')`);
    }
    if (!deepEq(widths.widthForClass('unknown_class'), widths.WIDTH_TABLE.minor) ||
        !deepEq(widths.widthForClass('not_a_class'), widths.WIDTH_TABLE.minor)) {
      fail('widths', 'unknown classes must fall back to the minor WIDTH_TABLE entry');
    }
    checks.assertions += 2;
    const bakeSrc = fs.readFileSync(path.join(REPO, 'toolkit/lib/bake-extract.js'), 'utf8');
    if (!bakeSrc.includes("require('./geo/widths.js')") && !bakeSrc.includes('require("../lib/geo/widths.js")')) {
      fail('widths', 'bake-extract.js must import WIDTH_TABLE from ./geo/widths.js');
    }
    if (!/widthTable:\s*WIDTH_TABLE/.test(bakeSrc)) {
      fail('widths', 'bake-extract.js manifest widthTable must be sourced from WIDTH_TABLE (no local width literals)');
    }
  }

  // --self-check: deliberately wrong inputs must be detected by the real
  // assertions, while the wrapper verdict stays PASS (exit 0).
  let detected;
  if (process.argv.includes('--self-check')) {
    detected = [];
    const mirroredX = (lon, lat, o) => { const [x, z] = toGame(lon, lat, o); return [-x, z]; };
    if (quadrantFailures(mirroredX).length) detected.push('mirrored-x');
    const mirroredZ = (lon, lat, o) => { const [x, z] = toGame(lon, lat, o); return [x, -z]; };
    if (quadrantFailures(mirroredZ).length) detected.push('mirrored-z');
    // A resolver that silently coerces junk (no quarantine) must be caught
    // by the junk-table assertions on a junk height row.
    const brokenResolve = () => ({
      render_height: 5, render_min_height: 0, height_source: 'measured',
      bucket: 'measured', quarantined: false, suspectDefault: false, clamped: false,
    });
    const junkRow = {
      name: 'selfcheck-junk-height',
      input: { height: 'high' },
      expected: { height_source: 'default', bucket: 'default', quarantined: true },
    };
    if (heightRowFailures(junkRow, brokenResolve).length) detected.push('junk-height');
    for (const name of ['mirrored-x', 'mirrored-z', 'junk-height']) {
      checks.assertions++;
      if (!detected.includes(name)) fail('self-check', `negative fixture ${name} was NOT detected by the assertions`);
    }
    checks.detected = detected;
  }

  const ok = failures.length === 0;
  const out = { ok, verdict: ok ? 'PASS' : 'FAIL', failures, checks };
  if (detected) out.detected = detected;
  console.log(JSON.stringify(out));
  return ok ? 0 : 1;
}

try {
  process.exitCode = main();
} catch (e) {
  console.error('HARNESS ERROR:', e);
  process.exitCode = 2;
}
