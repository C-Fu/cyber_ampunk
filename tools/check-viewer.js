// VIEW-04 fresh-pin parity gate (Phase 15, plan 15-01) plus vendor pins
// (plan 15-02): proves the active dated pin is the Phase 14 historical pin
// plus populated road names only, and that the vendored MapLibre dist files
// are byte-identical to the pinned npm tarball bytes.
// Checks: fresh-pin-parity — resolves mods/putrajaya_test/extract/active.json,
// loads the active pin and the historical pin
// 2026-12-06T101444Z__pbf, and asserts equal per-kind lengths (building 485,
// road 1442, water 4, drivable 1197), per-index deep-equal on geometry and
// properties with road name masked (the only permitted difference), identical
// manifest census (counts, roadsByClass, height buckets, validity dropped,
// hide3d), a named-drivable-road count > 0 in the fresh pin, and the
// historical pin features SHA-256 unchanged. vendor-pins — SHA-256 and
// byte size of each vendored MapLibre dist file (maplibre-gl.mjs,
// maplibre-gl-worker.mjs, maplibre-gl.css) equal the constants measured at
// vendor time from the maplibre-gl@6.21.0 tarball, and the licence file
// exists and contains BSD. Later plans extend this harness with additional
// named check blocks; none are claimed here.
// Usage: node tools/check-viewer.js [--self-check]
//   --self-check runs the parity comparator over an in-memory fixture with
//   one mutated geometry coordinate and requires the mismatch to be detected
//   (house negative-fixture law), plus a name-only control that must pass.
// Exit codes: 0 pass, 1 a check failed, 2 harness error.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const process = require('node:process');

const SELF_CHECK = process.argv.includes('--self-check');

const HISTORICAL_PIN = '2026-12-06T101444Z__pbf';
const HISTORICAL_FEATURES_SHA256 = 'bdbf1249713405da64a1a3cb5fcd0dea032732671f1cb4fc593dcfcd51839e7f';
const EXPECTED_COUNTS = { buildings: 485, roads: 1442, water: 4, drivableRoads: 1197 };
const DRIVABLE_CLASSES = new Set([
  'motorway', 'trunk', 'primary', 'secondary', 'tertiary',
  'minor', 'residential', 'unclassified', 'service',
]);
// Vendored MapLibre GL JS 6.21.0 dist pins, measured from the npm pack
// tarball at vendor time (plan 15-02). Byte drift fails closed.
const VENDOR_PINS = {
  'maplibre-gl.mjs': { sha256: '4e2ae64b895d3e7830fafb50b17a3ef4a11ccd648e5ddcc7c35d6263a4e4b8f1', bytes: 1124871 },
  'maplibre-gl-worker.mjs': { sha256: 'ca8f8620e73ccfbb761624c9a54773630c7e2cff6ce1d2db52839a801aaddba8', bytes: 524310 },
  'maplibre-gl.css': { sha256: 'a90798a1953017790e590f7e1bd35ff103a8a4263972cb47290b78adf86f8c20', bytes: 71596 },
};

function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((v, i) => deepEqual(v, b[i]));
  }
  if (typeof a === 'object') {
    const ka = Object.keys(a).sort();
    const kb = Object.keys(b).sort();
    if (ka.length !== kb.length) return false;
    return ka.every((k, i) => k === kb[i] && deepEqual(a[k], b[k]));
  }
  return false;
}

const REPO = path.resolve(__dirname, '..');
const failures = [];
const checks = {};

function expect(cond, check, message) {
  if (!cond) failures.push({ check, message });
}

function mark(name, before) {
  checks[name] = failures.length === before;
}

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function readJsonSafe(p) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

function parentClass(cls) {
  return String(cls || '').replace(/_link$/, '');
}

function maskedProps(props) {
  const copy = { ...(props || {}) };
  if (copy.kind === 'road') delete copy.name;
  return copy;
}

// Parity comparator: returns capped mismatch descriptions. Geometry must be
// deep-equal per index; properties must be deep-equal with road name masked.
function parityDiffs(freshFeatures, histFeatures) {
  const diffs = [];
  if (!Array.isArray(freshFeatures) || !Array.isArray(histFeatures)) {
    return ['features must be arrays on both pins'];
  }
  if (freshFeatures.length !== histFeatures.length) {
    diffs.push(`feature length ${freshFeatures.length} !== ${histFeatures.length}`);
  }
  const n = Math.min(freshFeatures.length, histFeatures.length);
  for (let i = 0; i < n; i++) {
    const f = freshFeatures[i];
    const h = histFeatures[i];
    const fk = f && f.properties ? f.properties.kind : undefined;
    const hk = h && h.properties ? h.properties.kind : undefined;
    if (fk !== hk) {
      diffs.push(`index ${i}: kind ${fk} !== ${hk}`);
    } else {
      if (!deepEqual(f.geometry, h.geometry)) diffs.push(`index ${i}: geometry mismatch`);
      if (!deepEqual(maskedProps(f.properties), maskedProps(h.properties))) {
        diffs.push(`index ${i}: properties mismatch (road name masked)`);
      }
    }
    if (diffs.length >= 10) break;
  }
  return diffs;
}

function countNamedDrivable(features) {
  if (!Array.isArray(features)) return 0;
  return features.filter((f) => {
    const p = f && f.properties ? f.properties : {};
    return p.kind === 'road'
      && DRIVABLE_CLASSES.has(parentClass(p.class))
      && typeof p.name === 'string'
      && p.name.trim() !== '';
  }).length;
}

function countByKind(features) {
  const out = { building: 0, road: 0, water: 0 };
  if (!Array.isArray(features)) return out;
  for (const f of features) {
    const k = f && f.properties ? f.properties.kind : undefined;
    if (Object.prototype.hasOwnProperty.call(out, k)) out[k] += 1;
  }
  return out;
}

async function main() {
  let scratchRoot = null;
  try {
    scratchRoot = fs.mkdtempSync(path.join(REPO, '.tmp-viewer-check-'));

    // --self-check: in-memory mutated fixture must be detected; a name-only
    // difference (road name populated) must pass the masked comparator.
    if (SELF_CHECK) {
      let before = failures.length;
      const base = [{
        type: 'Feature',
        properties: { kind: 'road', osm_id: 1, class: 'residential', subclass: 'street', oneway: false, brunnel: null, layer: 0, name: null },
        geometry: { type: 'LineString', coordinates: [[101.68, 2.934], [101.681, 2.935]] },
      }];
      const mutated = JSON.parse(JSON.stringify(base));
      mutated[0].geometry.coordinates[1][0] += 0.001;
      const detected = parityDiffs(mutated, base);
      expect(detected.length > 0, 'fresh-pin-parity-self-check',
        'mutated-geometry fixture must be detected as a parity mismatch');
      const namedOnly = JSON.parse(JSON.stringify(base));
      namedOnly[0].properties.name = 'Jalan Contoh';
      const control = parityDiffs(namedOnly, base);
      expect(control.length === 0, 'fresh-pin-parity-self-check',
        `name-only difference must pass masked parity (got: ${control.join('; ')})`);
      mark('fresh-pin-parity-self-check', before);
    } else {
      // fresh-pin-parity: active pin vs historical pin, road name masked.
      let before = failures.length;
      const extractRoot = path.join(REPO, 'mods/putrajaya_test/extract');
      const active = readJsonSafe(path.join(extractRoot, 'active.json'));
      expect(active !== null && typeof active.pin === 'string', 'fresh-pin-parity',
        'active.json must resolve to a pin name');
      const activePin = active && typeof active.pin === 'string' ? active.pin : '';
      expect(/^\d{4}-\d{2}-\d{2}T\d{6}Z__pbf(_\d+)?$/.test(activePin), 'fresh-pin-parity',
        `active pin ${activePin} must match the dated pin pattern`);
      expect(activePin !== HISTORICAL_PIN, 'fresh-pin-parity',
        'active pin must be the fresh pin, not the historical pin');

      const freshDir = path.join(extractRoot, activePin);
      const histDir = path.join(extractRoot, HISTORICAL_PIN);
      const freshFeaturesPath = path.join(freshDir, 'features.geojson');
      const histFeaturesPath = path.join(histDir, 'features.geojson');
      const freshMan = readJsonSafe(path.join(freshDir, 'manifest.json'));
      const histMan = readJsonSafe(path.join(histDir, 'manifest.json'));
      const freshFc = readJsonSafe(freshFeaturesPath);
      const histFc = readJsonSafe(histFeaturesPath);
      expect(freshMan !== null, 'fresh-pin-parity', `fresh pin manifest must load (${activePin})`);
      expect(histMan !== null, 'fresh-pin-parity', 'historical pin manifest must load');
      expect(freshFc !== null && Array.isArray(freshFc.features), 'fresh-pin-parity', 'fresh features must load');
      expect(histFc !== null && Array.isArray(histFc.features), 'fresh-pin-parity', 'historical features must load');

      // Historical pin byte-untouched: recomputed SHA-256 and its manifest
      // record both still equal the Phase 14 value.
      let histHash = null;
      try { histHash = sha256Hex(fs.readFileSync(histFeaturesPath)); } catch { histHash = null; }
      expect(histHash === HISTORICAL_FEATURES_SHA256, 'fresh-pin-parity',
        `historical features SHA-256 must remain ${HISTORICAL_FEATURES_SHA256} (got ${histHash})`);
      expect(histMan !== null && histMan.featuresSha256 === HISTORICAL_FEATURES_SHA256, 'fresh-pin-parity',
        'historical manifest featuresSha256 must remain unchanged');

      if (freshMan !== null && histMan !== null) {
        for (const [field, expected] of Object.entries(EXPECTED_COUNTS)) {
          expect(histMan.counts && histMan.counts[field] === expected, 'fresh-pin-parity',
            `historical counts.${field} must be ${expected} (got ${histMan.counts && histMan.counts[field]})`);
          expect(freshMan.counts && freshMan.counts[field] === histMan.counts[field], 'fresh-pin-parity',
            `fresh counts.${field} must equal historical (got ${freshMan.counts && freshMan.counts[field]} vs ${histMan.counts[field]})`);
        }
        expect(deepEqual(freshMan.counts && freshMan.counts.roadsByClass, histMan.counts.roadsByClass),
          'fresh-pin-parity', 'roadsByClass must be identical between pins');
        const fh = freshMan.counts && freshMan.counts.heights ? freshMan.counts.heights : {};
        const hh = histMan.counts && histMan.counts.heights ? histMan.counts.heights : {};
        expect(fh.measured === hh.measured && fh.levels === hh.levels && fh.default === hh.default,
          'fresh-pin-parity', 'height buckets (measured/levels/default) must be identical between pins');
        expect(freshMan.counts && histMan.counts
          && freshMan.counts.validity && histMan.counts.validity
          && freshMan.counts.validity.dropped === histMan.counts.validity.dropped,
          'fresh-pin-parity', 'validity.dropped must be identical between pins');
        expect(freshMan.counts && histMan.counts
          && freshMan.counts.hide3dBuildings === histMan.counts.hide3dBuildings,
          'fresh-pin-parity', 'hide3dBuildings must be identical between pins');
      }

      if (freshFc !== null && histFc !== null && Array.isArray(freshFc.features) && Array.isArray(histFc.features)) {
        const fk = countByKind(freshFc.features);
        const hk = countByKind(histFc.features);
        expect(fk.building === hk.building && fk.road === hk.road && fk.water === hk.water,
          'fresh-pin-parity',
          `per-kind lengths must match (fresh ${JSON.stringify(fk)} vs historical ${JSON.stringify(hk)})`);
        for (const d of parityDiffs(freshFc.features, histFc.features)) {
          expect(false, 'fresh-pin-parity', d);
        }
        expect(countNamedDrivable(freshFc.features) > 0, 'fresh-pin-parity',
          'fresh pin must carry at least one named drivable road');
      }
      mark('fresh-pin-parity', before);

      // vendor-pins: vendored MapLibre dist bytes equal the tarball-measured
      // SHA-256 + byte-size constants; licence retained and contains BSD.
      before = failures.length;
      const vendorDir = path.join(REPO, 'toolkit', 'viewer', 'vendor');
      for (const [name, pin] of Object.entries(VENDOR_PINS)) {
        const vendorPath = path.join(vendorDir, name);
        let data = null;
        try { data = fs.readFileSync(vendorPath); } catch { data = null; }
        expect(data !== null, 'vendor-pins',
          `vendored file must exist: toolkit/viewer/vendor/${name}`);
        if (data !== null) {
          expect(data.length === pin.bytes, 'vendor-pins',
            `vendored ${name} must be ${pin.bytes} bytes (got ${data.length})`);
          expect(sha256Hex(data) === pin.sha256, 'vendor-pins',
            `vendored ${name} SHA-256 must equal the pinned tarball value`);
        }
      }
      let licence = null;
      try { licence = fs.readFileSync(path.join(vendorDir, 'maplibre-gl-LICENSE.txt'), 'utf8'); } catch { licence = null; }
      expect(licence !== null && licence.includes('BSD'), 'vendor-pins',
        'vendored licence file must exist and contain BSD');
      mark('vendor-pins', before);
    }
  } finally {
    if (scratchRoot) fs.rmSync(scratchRoot, { recursive: true, force: true });
  }
  const ok = failures.length === 0;
  console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', failures, checks }));
  return ok ? 0 : 1;
}

main().then(
  (code) => { process.exitCode = code; },
  (e) => { console.error('HARNESS ERROR:', e); process.exitCode = 2; }
);
