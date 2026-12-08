// BAKE-01/04/05 integration gate (Phase 14, plan 14-02): proves the pinned
// extract contract end to end, offline, on a synthetic fixture pin plus the
// live active pin under mods/putrajaya_test/extract/.
// Checks: bake-extract no-args contract; synthetic dissolve grouping
// (split building / two-part road collapse to one feature each); manifest
// required fields + locked thresholds; per-tile SHA-256 recompute from raw
// bytes; active.json pointer integrity; no-silent-overwrite refusal;
// --redecode hash parity on synthetic and live pins; ODbL attribution
// sidecar + manifest match; COVERAGE.md rendered from manifest counts; and
// the offline string scan (network and ESM decode packages confined to the
// bake verb; the TileJSON URL appears only in the bake verb). Plan 14-03 adds:
// dissolve stitch assertions, four-detector scan fixtures, the forced-PBF
// fixture spawn with frozen-schema identity, fail-closed/warn-band validity
// thresholds, and recorded artifact-scan consistency vs the active manifest. Plan 14-05 adds:
// projection-factor recompute, exact census-sum identities, synthetic-pin
// height/width lock equality plus synthetic banner present/absent proof, and
// --final-pin gating of the active-pin lock assertions (deferred-final-pin
// without the flag, hard-fail with it).
// Usage: node tools/check-bake-extract.js [--final-pin]
// Exit codes: 0 pass, 1 a check failed, 2 harness error.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const process = require('node:process');
const { spawnSync } = require('node:child_process');
const { bakeFromFeatures } = require('../toolkit/lib/bake-extract.js');
const { metresPerDegree, EARTH_R } = require('../toolkit/lib/geo/project.js');
const { DEFAULT_HEIGHT_M, CLAMP, LEVELS_FACTOR_M } = require('../toolkit/lib/geo/heights.js');
const { WIDTH_TABLE } = require('../toolkit/lib/geo/widths.js');

const FINAL_PIN = process.argv.includes('--final-pin');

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

function readTextSafe(p) {
  try {
    return fs.readFileSync(p, 'utf8');
  } catch {
    return null;
  }
}

function runVerb(args) {
  const r = spawnSync(process.execPath, ['toolkit/index.js', ...args], { cwd: REPO, encoding: 'utf8' });
  let parsed = null;
  try {
    parsed = JSON.parse(r.stdout.replace(/\s+$/, ''));
  } catch {
    parsed = null;
  }
  return { exit: r.status, stdout: r.stdout, parsed };
}

function listJsFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listJsFiles(p));
    else if (entry.isFile() && entry.name.endsWith('.js')) out.push(p);
  }
  return out;
}

const REQUIRED_MANIFEST_FIELDS = [
  'pin', 'source', 'pathTaken', 'tilejsonUrl', 'tilejsonVersion', 'tileVersionSegment',
  'tileUrlTemplate', 'fetchedAt', 'center', 'bbox', 'bboxM', 'zoom', 'origin',
  'projection', 'tiles', 'pbfArtifact', 'heightResolver', 'widthTable', 'thresholds',
  'scan', 'counts', 'attribution', 'featuresSha256', 'software',
];

async function main() {
  let scratchRoot = null;
  try {
    // No-args verb contract (spawned through the real CLI registry).
    let before = failures.length;
    const noArgs = runVerb(['bake-extract']);
    expect(noArgs.exit === 1, 'verb-args', `bake-extract with no args must exit 1 (got ${noArgs.exit})`);
    expect(noArgs.parsed !== null && noArgs.parsed.ok === false && noArgs.parsed.verb === 'bake-extract' && noArgs.parsed.stage === 'args',
      'verb-args', 'bake-extract with no args must print one JSON object {ok:false, verb:bake-extract, stage:args}');
    mark('verb-args', before);

    // Synthetic fixture bake into a repo-local scratch extract root.
    before = failures.length;
    scratchRoot = fs.mkdtempSync(path.join(REPO, '.tmp-bake-check-'));
    const synthOut = path.join(scratchRoot, 'extract');
    const fixturePath = path.join(REPO, 'tools/fixtures/geo/split-building.json');
    const fixture = readJsonSafe(fixturePath);
    expect(fixture !== null && Array.isArray(fixture.features), 'synthetic-bake', 'split-building fixture must load as a FeatureCollection');
    const synthOpts = {
      outDir: synthOut,
      pin: 'fixture-pin',
      center: { lat: 2.934, lon: 101.681 },
      bboxM: { w: 2400, h: 2000 },
      source: 'geofabrik-osmium-pbf',
      pathTaken: 'pbf',
      tiles: [],
      pbfArtifact: null,
      fetchedAt: '2026-12-06T00:00:00Z',
      tileVersionSegment: 'fixture',
      tilejsonVersion: null,
      tileUrlTemplate: '',
    };
    let synthResult = null;
    let synthManifest = null;
    let synthFeatures = null;
    let synthPinDir = path.join(synthOut, 'fixture-pin');
    if (fixture) {
      synthResult = await bakeFromFeatures(JSON.parse(JSON.stringify(fixture.features)), synthOpts);
      expect(synthResult !== null && synthResult.ok === true, 'synthetic-bake',
        `bakeFromFeatures on the split fixture must succeed (got ${JSON.stringify(synthResult && synthResult.error)})`);
    }
    if (synthResult && synthResult.ok === true) {
      synthManifest = readJsonSafe(path.join(synthPinDir, 'manifest.json'));
      const fc = readJsonSafe(path.join(synthPinDir, 'features.geojson'));
      synthFeatures = fc && Array.isArray(fc.features) ? fc.features : null;
      expect(synthManifest !== null, 'synthetic-bake', 'synthetic pin manifest.json must exist');
      expect(synthFeatures !== null, 'synthetic-bake', 'synthetic pin features.geojson must exist');
    }
    mark('synthetic-bake', before);

    // Grouping: fragments collapse to one feature per osm_id.
    before = failures.length;
    if (synthFeatures) {
      const b = synthFeatures.filter((f) => f.properties && f.properties.kind === 'building' && f.properties.osm_id === 990001);
      const r = synthFeatures.filter((f) => f.properties && f.properties.kind === 'road' && f.properties.osm_id === 990002);
      const w = synthFeatures.filter((f) => f.properties && f.properties.kind === 'water' && f.properties.osm_id === 990003);
      expect(b.length === 1, 'synthetic-grouping', `osm_id 990001 must collapse to exactly one building feature (got ${b.length})`);
      expect(r.length === 1, 'synthetic-grouping', `osm_id 990002 must collapse to exactly one road feature (got ${r.length})`);
      expect(w.length === 1, 'synthetic-grouping', `osm_id 990003 water must survive as one feature (got ${w.length})`);
      if (b.length === 1) {
        expect(b[0].properties.render_height === 25, 'synthetic-grouping', `grouped building render_height must be 25 (got ${b[0].properties.render_height})`);
      }
    } else {
      expect(false, 'synthetic-grouping', 'synthetic features missing — grouping cannot be asserted');
    }
    mark('synthetic-grouping', before);

    // Full dissolve (14-03 T1): seam splice excises the cut edge, exact plus
    // containment duplicates counted, road parts within 1.5 m chained and
    // the orphan road part counted as a residual split.
    before = failures.length;
    if (synthFeatures && synthManifest) {
      const b = synthFeatures.filter((f) => f.properties && f.properties.kind === 'building' && f.properties.osm_id === 990001);
      const r = synthFeatures.filter((f) => f.properties && f.properties.kind === 'road' && f.properties.osm_id === 990002);
      expect(b.length === 1, 'dissolve-stitch', `osm_id 990001 must be exactly one spliced building feature (got ${b.length})`);
      if (b.length === 1) {
        const polys = b[0].geometry.type === 'Polygon' ? [b[0].geometry.coordinates] : b[0].geometry.coordinates;
        let seamEdgeM = 0;
        for (const poly of polys) {
          for (const ring of poly) {
            for (let i = 0; i + 1 < ring.length; i++) {
              const p = ring[i], q = ring[i + 1];
              const onSeam = Math.abs(p[0] - 101.681) <= 1e-7 && Math.abs(q[0] - 101.681) <= 1e-7;
              if (!onSeam) continue;
              const dx = (p[0] - q[0]) * 111049.3212;
              const dy = (p[1] - q[1]) * 111195.0802;
              seamEdgeM = Math.max(seamEdgeM, Math.sqrt(dx * dx + dy * dy));
            }
          }
        }
        expect(seamEdgeM <= 10, 'dissolve-stitch', `spliced 990001 must have no edge on the fixture seam line longer than 10 m (got ${seamEdgeM.toFixed(2)} m)`);
      }
      const counts = synthManifest.counts || {};
      const dissolve = counts.dissolve || {};
      expect(Number(dissolve.duplicatesRemoved) >= 2, 'dissolve-stitch', `synthetic manifest counts.dissolve.duplicatesRemoved must be at least 2 (exact plus containment, got ${dissolve.duplicatesRemoved})`);
      expect(Number(dissolve.stitched) >= 1, 'dissolve-stitch', `synthetic manifest counts.dissolve.stitched must be at least 1 (got ${dissolve.stitched})`);
      expect(Number(dissolve.residualSplits) >= 1, 'dissolve-stitch', `orphan road part must count in residualSplits (got ${dissolve.residualSplits})`);
      expect(r.length === 1, 'dissolve-stitch', `osm_id 990002 must stay one road feature (got ${r.length})`);
      if (r.length === 1) {
        const parts = r[0].geometry.type === 'LineString' ? [r[0].geometry.coordinates] : r[0].geometry.coordinates;
        const joined = parts.some((part) => part.length >= 5);
        expect(joined, 'dissolve-stitch', 'road parts with endpoints about 1 m apart must chain into one joined line of at least 5 points');
      }
    } else {
      expect(false, 'dissolve-stitch', 'synthetic pin missing — dissolve stitch assertions cannot run');
    }
    mark('dissolve-stitch', before);

    // Four-detector scan (14-03 T2, synthetic only — the live decision bake
    // and the recorded artifact land in T3): one straight-cut polygon on a
    // real tileLon line, one hairline sliver, one overlapping duplicate-id
    // pair and one single-point truncated road must each fire their detector,
    // with affected equal to the distinct dissolved crafted features.
    before = failures.length;
    const TILE_LON = 101.689453125; // tileLon(12820, 14)
    const crafted = [
      {
        type: 'Feature',
        properties: { kind: 'building', osm_id: 990101, render_height: 10, render_min_height: 0 },
        geometry: {
          type: 'Polygon',
          coordinates: [[
            [TILE_LON, 2.934], [101.690453125, 2.934], [101.690453125, 2.935], [TILE_LON, 2.935], [TILE_LON, 2.934],
          ]],
        },
      },
      {
        type: 'Feature',
        properties: { kind: 'building', osm_id: 990102, render_height: 8, render_min_height: 0 },
        geometry: {
          type: 'Polygon',
          coordinates: [[
            [101.68, 2.936], [101.68045, 2.936], [101.68045, 2.9360002], [101.68, 2.9360002], [101.68, 2.936],
          ]],
        },
      },
      {
        type: 'Feature',
        properties: { kind: 'building', osm_id: 990103, render_height: 12, render_min_height: 0 },
        geometry: {
          type: 'Polygon',
          coordinates: [[
            [101.681, 2.936], [101.682, 2.936], [101.682, 2.937], [101.681, 2.937], [101.681, 2.936],
          ]],
        },
      },
      {
        type: 'Feature',
        properties: { kind: 'building', osm_id: 990103, render_min_height: 0 },
        geometry: {
          type: 'Polygon',
          coordinates: [[
            [101.6815, 2.9365], [101.6825, 2.9365], [101.6825, 2.9375], [101.6815, 2.9375], [101.6815, 2.9365],
          ]],
        },
      },
      {
        type: 'Feature',
        properties: { kind: 'road', osm_id: 990104, class: 'primary', subclass: null, oneway: 0, brunnel: null, layer: 0, name: null },
        geometry: { type: 'LineString', coordinates: [[101.683, 2.937]] },
      },
    ];
    const scanOptsBase = {
      center: { lat: 2.934, lon: 101.681 },
      bboxM: { w: 2400, h: 2000 },
      source: 'geofabrik-osmium-pbf',
      tiles: [],
      pbfArtifact: null,
      fetchedAt: '2026-12-06T00:00:00Z',
      tileVersionSegment: 'fixture',
      tilejsonVersion: null,
      tileUrlTemplate: '',
    };
    let scanResult = null;
    let scanManifest = null;
    if (scratchRoot) {
      scanResult = await bakeFromFeatures(JSON.parse(JSON.stringify(crafted)), {
        ...scanOptsBase,
        outDir: path.join(scratchRoot, 'scan-extract'),
        pin: 'scan-pin',
        pathTaken: 'pbf',
      });
      expect(scanResult !== null && scanResult.ok === true, 'scan-detectors',
        `crafted scan bake must succeed on the supplied-input leg (got ${JSON.stringify(scanResult && scanResult.error)})`);
      if (scanResult && scanResult.ok === true) {
        scanManifest = readJsonSafe(path.join(scratchRoot, 'scan-extract', 'scan-pin', 'manifest.json'));
        expect(scanManifest !== null, 'scan-detectors', 'crafted scan pin manifest must exist');
      }
    } else {
      expect(false, 'scan-detectors', 'scratch root missing — scan detector assertions cannot run');
    }
    if (scanManifest && scanManifest.scan) {
      const sc = scanManifest.scan;
      const pd = sc.perDetector || {};
      expect(pd.straightCut >= 1, 'scan-detectors', `straightCut detector must fire at least once (got ${pd.straightCut})`);
      expect(pd.sliver >= 1, 'scan-detectors', `sliver detector must fire at least once (got ${pd.sliver})`);
      expect(pd.duplicate >= 1, 'scan-detectors', `duplicate detector must fire at least once (got ${pd.duplicate})`);
      expect(pd.truncated >= 1, 'scan-detectors', `truncated detector must fire at least once (got ${pd.truncated})`);
      expect(sc.affected === 4, 'scan-detectors', `affected must equal the 4 distinct dissolved crafted features (got ${sc.affected})`);
      expect(sc.denominator === 4, 'scan-detectors', `denominator must be the 4 dissolved buildings+roads (got ${sc.denominator})`);
      expect(sc.tolerancePct === 1, 'scan-detectors', `scan tolerancePct must be 1 (got ${sc.tolerancePct})`);
      expect(!Object.prototype.hasOwnProperty.call(sc, 'containmentRemoved'), 'scan-detectors', 'manifest.scan must not carry containmentRemoved (phase artifact only)');
      expect(scanResult !== null && scanResult.scan && scanResult.scan.affectedPct === sc.affectedPct, 'scan-detectors', 'success payload scan must carry the same affectedPct as manifest.scan');
    } else {
      expect(false, 'scan-detectors', 'crafted scan manifest missing — detector assertions cannot run');
    }
    // Over-tolerance on the tile path with no PBF input fails stage fetch
    // carrying the full scan object (path decision recordable from failure).
    if (scratchRoot) {
      const over = await bakeFromFeatures(JSON.parse(JSON.stringify(crafted)), {
        ...scanOptsBase,
        outDir: path.join(scratchRoot, 'scan-over-extract'),
        pin: 'scan-over-pin',
        pathTaken: 'mvt',
      });
      expect(over !== null && over.ok === false && over.stage === 'fetch', 'scan-detectors',
        `over-tolerance tile-path bake must fail at the fetch stage, got ok=${over && over.ok} stage=${over && over.stage}`);
      const osc = over && over.scan ? over.scan : null;
      expect(osc !== null && osc.affectedPct > 1, 'scan-detectors', `failure payload scan affectedPct must exceed 1 (got ${osc && osc.affectedPct})`);
      expect(osc !== null && osc.pathDecision === 'pbf', 'scan-detectors', `failure payload scan pathDecision must be pbf (got ${osc && osc.pathDecision})`);
      expect(osc !== null && osc.tolerancePct === 1 && typeof osc.denominator === 'number' && osc.perDetector && typeof osc.perDetector.straightCut === 'number',
        'scan-detectors', 'failure payload scan must carry tolerancePct, denominator and perDetector counts');
      expect(!fs.existsSync(path.join(scratchRoot, 'scan-over-extract', 'scan-over-pin')), 'scan-detectors', 'failed over-tolerance bake must write no pin directory');
    }
    // Stage order in the shared tail: dissolve, then scan, then clip.
    const bakeSrc = readTextSafe(path.join(REPO, 'toolkit/lib/bake-extract.js'));
    expect(bakeSrc !== null, 'scan-detectors', 'bake-extract source must be readable for stage-order assertion');
    if (bakeSrc !== null) {
      const procStart = bakeSrc.indexOf('function processIntermediates');
      const procSlice = procStart >= 0 ? bakeSrc.slice(procStart, procStart + 4000) : '';
      const iDiss = procSlice.indexOf('dissolveFragments');
      const iScan = procSlice.indexOf('scanArtifacts');
      const iClip = procSlice.indexOf('clipStage');
      expect(iDiss >= 0 && iScan > iDiss && iClip > iScan, 'scan-detectors',
        'scan stage must run between dissolve and clip in processIntermediates source order');
    }
    mark('scan-detectors', before);

    // PBF fixture spawn (14-03 T3): forced PBF leg on the tiny osmium-shaped
    // fixture window must emit the identical frozen schema, with pbfArtifact
    // hashing the fixture bytes and raw-tag height sources per building.
    before = failures.length;
    if (scratchRoot) {
      const relPbfOut = path.relative(REPO, path.join(scratchRoot, 'pbf-extract')).split(path.sep).join('/');
      const pbfRun = runVerb([
        'bake-extract', '--center', '2.934,101.681', '--bbox', '2400x2000',
        '--out', relPbfOut, '--force-pbf', '--pbf-geojson', 'tools/fixtures/geo/pbf-window.geojson',
      ]);
      expect(pbfRun.exit === 0 && pbfRun.parsed !== null && pbfRun.parsed.ok === true, 'pbf-fixture',
        `forced PBF fixture bake must exit 0 ok:true (exit ${pbfRun.exit})`);
      expect(pbfRun.parsed !== null && pbfRun.parsed.pathTaken === 'pbf', 'pbf-fixture',
        `forced PBF fixture payload pathTaken must be pbf (got ${pbfRun.parsed && pbfRun.parsed.pathTaken})`);
      const pbfManifestPath = pbfRun.parsed && typeof pbfRun.parsed.manifest === 'string'
        ? path.join(REPO, pbfRun.parsed.manifest) : null;
      const pbfManifest = pbfManifestPath ? readJsonSafe(pbfManifestPath) : null;
      const pbfFeaturesPath = pbfManifestPath ? path.join(path.dirname(pbfManifestPath), 'features.geojson') : null;
      const pbfFc = pbfFeaturesPath ? readJsonSafe(pbfFeaturesPath) : null;
      const pbfFeatures = pbfFc && Array.isArray(pbfFc.features) ? pbfFc.features : null;
      expect(pbfManifest !== null, 'pbf-fixture', 'PBF fixture pin manifest must exist');
      expect(pbfFeatures !== null, 'pbf-fixture', 'PBF fixture pin features.geojson must exist');
      if (pbfManifest) {
        expect(pbfManifest.pathTaken === 'pbf' && pbfManifest.source === 'geofabrik-osmium-pbf', 'pbf-fixture',
          `PBF fixture manifest must record pathTaken pbf and source geofabrik-osmium-pbf (got ${pbfManifest.pathTaken}/${pbfManifest.source})`);
        expect(Array.isArray(pbfManifest.tiles) && pbfManifest.tiles.length === 0, 'pbf-fixture', 'PBF fixture manifest tiles must be an empty array');
        // Forced-PBF scan record (WR-04): pathDecision must agree with
        // pathTaken instead of re-scanning against synthetic tile lines.
        expect(pbfManifest.scan && pbfManifest.scan.pathDecision === 'pbf', 'pbf-fixture',
          `forced-PBF manifest scan.pathDecision must be pbf (got ${pbfManifest.scan && pbfManifest.scan.pathDecision})`);
        expect(pbfManifest.scan && pbfManifest.scan.why === 'forced-pbf', 'pbf-fixture',
          `forced-PBF manifest scan.why must be forced-pbf (got ${pbfManifest.scan && pbfManifest.scan.why})`);
        const fixtureBytes = fs.readFileSync(path.join(REPO, 'tools/fixtures/geo/pbf-window.geojson'));
        const pa = pbfManifest.pbfArtifact || {};
        expect(pa.bytes === fixtureBytes.length, 'pbf-fixture', `pbfArtifact.bytes ${pa.bytes} must equal fixture byte length ${fixtureBytes.length}`);
        expect(pa.sha256 === sha256Hex(fixtureBytes), 'pbf-fixture', 'pbfArtifact.sha256 must equal SHA-256 of the fixture bytes');
      }
      if (pbfFeatures) {
        const frozen = {
          building: ['hide_3d', 'height_source', 'kind', 'osm_id', 'render_height', 'render_min_height', 'repair', 'suspect_default'],
          road: ['brunnel', 'class', 'kind', 'layer', 'name', 'oneway', 'osm_id', 'subclass'],
          water: ['class', 'intermittent', 'kind', 'osm_id'],
        };
        for (const f of pbfFeatures) {
          const kind = f.properties && f.properties.kind;
          const keys = f.properties ? Object.keys(f.properties).sort() : [];
          expect(JSON.stringify(keys) === JSON.stringify((frozen[kind] || []).slice().sort()), 'pbf-fixture',
            `feature kind ${kind} osm_id ${f.properties && f.properties.osm_id} must carry exactly the frozen property keys (got ${keys.join(',')})`);
        }
        const byId = (id) => pbfFeatures.find((f) => f.properties && f.properties.osm_id === id);
        const b101 = byId(101), b102 = byId(102), b103 = byId(103), r203 = byId(203);
        expect(!!b101 && b101.properties.height_source === 'height', 'pbf-fixture', 'building 101 (height tag) must resolve height_source height');
        expect(!!b102 && b102.properties.height_source === 'levels', 'pbf-fixture', 'building 102 (building:levels tag) must resolve height_source levels');
        expect(!!b103 && b103.properties.height_source === 'default', 'pbf-fixture', 'building 103 (no height tags) must resolve height_source default');
        expect(!!r203 && r203.properties.class === 'motorway', 'pbf-fixture', 'road 203 motorway_link must normalize to parent class motorway');
      }
    } else {
      expect(false, 'pbf-fixture', 'scratch root missing — PBF fixture assertions cannot run');
    }
    mark('pbf-fixture', before);

    // Fail-closed validity thresholds (14-03 T3): over 2 percent dropped
    // fails stage validity writing no pin; the 0.5 to 2 percent warn band
    // writes a pin with a droppedPct warning and a COVERAGE threshold banner.
    before = failures.length;
    if (scratchRoot) {
      const droppedPath = path.join(REPO, 'tools/fixtures/geo/dropped-over-threshold.json');
      const droppedFixture = readJsonSafe(droppedPath);
      expect(droppedFixture !== null && droppedFixture.overThreshold && droppedFixture.warnBand, 'validity-thresholds',
        'dropped-over-threshold fixture must load with overThreshold and warnBand sets');
      if (droppedFixture) {
        const countPinDirs = (dir) => {
          if (!fs.existsSync(dir)) return 0;
          return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).length;
        };
        const overOut = path.join(scratchRoot, 'dropped-extract');
        const beforeCount = countPinDirs(overOut);
        const over = await bakeFromFeatures(JSON.parse(JSON.stringify(droppedFixture.overThreshold.features)), {
          ...scanOptsBase,
          outDir: overOut,
          pin: 'over-pin',
          pathTaken: 'pbf',
        });
        expect(over !== null && over.ok === false && over.stage === 'validity', 'validity-thresholds',
          `over-threshold bake must fail stage validity (got ok=${over && over.ok} stage=${over && over.stage})`);
        expect(countPinDirs(overOut) === beforeCount, 'validity-thresholds',
          'over-threshold bake must write no new pin directory');
        const warn = await bakeFromFeatures(JSON.parse(JSON.stringify(droppedFixture.warnBand.features)), {
          ...scanOptsBase,
          outDir: overOut,
          pin: 'warn-pin',
          pathTaken: 'pbf',
        });
        expect(warn !== null && warn.ok === true, 'validity-thresholds',
          `warn-band bake must succeed with a pin (got ${JSON.stringify(warn && warn.error)})`);
        expect(warn !== null && Array.isArray(warn.warnings) && typeof warn.warnings[0] === 'string' && warn.warnings[0].includes('droppedPct'), 'validity-thresholds',
          'warn-band bake warnings[0] must name droppedPct');
        const warnCov = readTextSafe(path.join(overOut, 'warn-pin', 'COVERAGE.md'));
        expect(warnCov !== null && warnCov.includes('droppedPct') && warnCov.includes('threshold'), 'validity-thresholds',
          'warn-band COVERAGE.md must carry the droppedPct threshold banner');
        const warnManifest = readJsonSafe(path.join(overOut, 'warn-pin', 'manifest.json'));
        expect(warnManifest !== null && warnManifest.counts && warnManifest.counts.validity && warnManifest.counts.validity.dropped === 1, 'validity-thresholds',
          'warn-band manifest validity must record exactly 1 dropped footprint of 100');
      }
    } else {
      expect(false, 'validity-thresholds', 'scratch root missing — threshold assertions cannot run');
    }
    mark('validity-thresholds', before);

    // Synthetic-pin lock equality (14-05 T1): the fixture pin baked by the
    // current code carries the census-locked heightResolver and WIDTH_TABLE
    // from the shared tail, so both deep-equal the geo module exports here.
    // The active pin predates the 14-04 locks; its versions of these checks
    // are gated behind --final-pin (see final-pin-locks below).
    before = failures.length;
    if (synthManifest) {
      const hr = synthManifest.heightResolver || {};
      expect(hr.defaultM === DEFAULT_HEIGHT_M, 'synthetic-locks',
        `synthetic manifest heightResolver.defaultM must equal heights.js DEFAULT_HEIGHT_M ${DEFAULT_HEIGHT_M} (got ${hr.defaultM})`);
      expect(deepEqual(hr.clamp, CLAMP), 'synthetic-locks',
        `synthetic manifest heightResolver.clamp must deep-equal heights.js CLAMP ${JSON.stringify(CLAMP)} (got ${JSON.stringify(hr.clamp)})`);
      expect(hr.levelsFactorM === LEVELS_FACTOR_M, 'synthetic-locks',
        `synthetic manifest heightResolver.levelsFactorM must equal heights.js LEVELS_FACTOR_M ${LEVELS_FACTOR_M} (got ${hr.levelsFactorM})`);
      expect(deepEqual(synthManifest.widthTable, WIDTH_TABLE), 'synthetic-locks',
        'synthetic manifest widthTable must deep-equal widths.js WIDTH_TABLE');
    } else {
      expect(false, 'synthetic-locks', 'synthetic manifest missing — height/width lock equality cannot be asserted');
    }
    mark('synthetic-locks', before);

    // Fallback banner iff (14-05 T1, synthetic pins only): an all-5 m tile
    // fixture pin must render the banner and an all-25 m fixture pin must
    // not. The active 14-03 pin COVERAGE predates this finalization, so the
    // active-pin banner iff is gated behind --final-pin below.
    before = failures.length;
    if (scratchRoot) {
      const bannerBuilding = (id, rh, lon0, lat0) => ({
        type: 'Feature',
        properties: { kind: 'building', osm_id: id, render_height: rh, render_min_height: 0 },
        geometry: {
          type: 'Polygon',
          coordinates: [[
            [lon0, lat0], [lon0 + 0.001, lat0], [lon0 + 0.001, lat0 + 0.001], [lon0, lat0 + 0.001], [lon0, lat0],
          ]],
        },
      });
      const banner5 = await bakeFromFeatures([
        bannerBuilding(990201, 5, 101.680, 2.933),
        bannerBuilding(990202, 5, 101.682, 2.935),
      ], {
        ...scanOptsBase,
        outDir: path.join(scratchRoot, 'banner5-extract'),
        pin: 'banner5-pin',
        pathTaken: 'pbf',
      });
      expect(banner5 !== null && banner5.ok === true, 'synthetic-banner',
        `all-render_height-5 synthetic bake must succeed (got ${JSON.stringify(banner5 && banner5.error)})`);
      const banner5Cov = readTextSafe(path.join(scratchRoot, 'banner5-extract', 'banner5-pin', 'COVERAGE.md'));
      expect(banner5Cov !== null && banner5Cov.includes('Fallback-dominant skyline:'), 'synthetic-banner',
        'all-render_height-5 COVERAGE.md must contain the Fallback-dominant skyline banner (share 1.0 over 0.7)');
      const banner25 = await bakeFromFeatures([
        bannerBuilding(990203, 25, 101.680, 2.933),
        bannerBuilding(990204, 25, 101.682, 2.935),
      ], {
        ...scanOptsBase,
        outDir: path.join(scratchRoot, 'banner25-extract'),
        pin: 'banner25-pin',
        pathTaken: 'pbf',
      });
      expect(banner25 !== null && banner25.ok === true, 'synthetic-banner',
        `all-render_height-25 synthetic bake must succeed (got ${JSON.stringify(banner25 && banner25.error)})`);
      const banner25Cov = readTextSafe(path.join(scratchRoot, 'banner25-extract', 'banner25-pin', 'COVERAGE.md'));
      expect(banner25Cov !== null && !banner25Cov.includes('Fallback-dominant skyline:'), 'synthetic-banner',
        'all-render_height-25 COVERAGE.md must not contain the Fallback-dominant skyline banner (share 0)');
      const bakeSrcNow = readTextSafe(path.join(REPO, 'toolkit/lib/bake-extract.js'));
      expect(bakeSrcNow !== null && bakeSrcNow.includes('Fallback-dominant skyline:') && bakeSrcNow.includes('> 0.7'),
        'synthetic-banner', 'renderCoverage in bake-extract.js must carry the banner literal computed from counts with threshold 0.7');
    } else {
      expect(false, 'synthetic-banner', 'scratch root missing — synthetic banner assertions cannot run');
    }
    mark('synthetic-banner', before);

    // Live pin resolution (shared by the remaining sections).
    const extractRoot = path.join(REPO, 'mods/putrajaya_test/extract');
    const active = readJsonSafe(path.join(extractRoot, 'active.json'));
    const livePinDir = active && typeof active.pin === 'string' ? path.join(extractRoot, active.pin) : null;
    const liveManifestPath = livePinDir ? path.join(livePinDir, 'manifest.json') : null;
    const liveManifest = liveManifestPath ? readJsonSafe(liveManifestPath) : null;

    // Manifest required fields + locked thresholds (synthetic and live).
    before = failures.length;
    for (const [label, man] of [['synthetic', synthManifest], ['live', liveManifest]]) {
      if (!man) {
        expect(false, 'manifest-fields', `${label} manifest missing — required fields cannot be asserted`);
        continue;
      }
      for (const field of REQUIRED_MANIFEST_FIELDS) {
        expect(Object.prototype.hasOwnProperty.call(man, field), 'manifest-fields', `${label} manifest is missing required field "${field}"`);
      }
      const th = man.thresholds || {};
      expect(th.artifactTolerancePct === 1 && th.droppedFailPct === 2 && th.droppedWarnPct === 0.5,
        'manifest-fields', `${label} manifest thresholds must equal {artifactTolerancePct:1, droppedFailPct:2, droppedWarnPct:0.5}`);
    }
    mark('manifest-fields', before);

    // Projection factors recomputed from geo/project.js (14-05 T1).
    before = failures.length;
    for (const [label, man] of [['synthetic', synthManifest], ['live', liveManifest]]) {
      if (!man) {
        expect(false, 'projection-factors', `${label} manifest missing — projection factors cannot be asserted`);
        continue;
      }
      const proj = man.projection || {};
      const expected = metresPerDegree(man.origin ? man.origin.lat0 : NaN);
      expect(proj.R === 6371008.8 && proj.R === EARTH_R, 'projection-factors',
        `${label} manifest projection.R must equal 6371008.8 (got ${proj.R})`);
      expect(typeof proj.mPerDegLat === 'number' && Math.abs(proj.mPerDegLat - expected.lat) <= 0.01, 'projection-factors',
        `${label} manifest projection.mPerDegLat ${proj.mPerDegLat} must be within 0.01 of metresPerDegree(origin.lat0).lat ${expected.lat}`);
      expect(typeof proj.mPerDegLon === 'number' && Math.abs(proj.mPerDegLon - expected.lon) <= 0.01, 'projection-factors',
        `${label} manifest projection.mPerDegLon ${proj.mPerDegLon} must be within 0.01 of metresPerDegree(origin.lat0).lon ${expected.lon}`);
    }
    mark('projection-factors', before);

    // Census sums (14-05 T1): road-class values sum to total roads, the five
    // height buckets sum exactly to buildings (quarantined/clamped are
    // overlays outside the sum), surviving validity ok+repaired equals
    // buildings (dropped footprints are pre-validity exclusions, so
    // ok+repaired+dropped equals buildings+dropped), and clipped-at-edge
    // counts are non-negative integers.
    before = failures.length;
    for (const [label, man] of [['synthetic', synthManifest], ['live', liveManifest]]) {
      if (!man || !man.counts) {
        expect(false, 'census-sums', `${label} manifest counts missing — census sums cannot be asserted`);
        continue;
      }
      const c = man.counts;
      const classSum = Object.values(c.roadsByClass || {}).reduce((s, n) => s + n, 0);
      expect(classSum === c.roads, 'census-sums',
        `${label} roadsByClass values must sum to counts.roads ${c.roads} (got ${classSum})`);
      const h = c.heights || {};
      const bucketSum = (h.tileCertain || 0) + (h.tileSuspectDefault5m || 0) + (h.measured || 0) + (h.levels || 0) + (h.default || 0);
      expect(bucketSum === c.buildings, 'census-sums',
        `${label} height buckets tileCertain+tileSuspectDefault5m+measured+levels+default must equal counts.buildings ${c.buildings} (got ${bucketSum})`);
      const v = c.validity || {};
      expect((v.ok || 0) + (v.repaired || 0) === c.buildings, 'census-sums',
        `${label} validity ok+repaired must equal surviving counts.buildings ${c.buildings} (got ${(v.ok || 0) + (v.repaired || 0)}; dropped ${v.dropped} are pre-validity exclusions)`);
      const clipped = c.clippedAtBboxEdge || {};
      expect(Number.isInteger(clipped.buildings) && clipped.buildings >= 0, 'census-sums',
        `${label} clippedAtBboxEdge.buildings must be a non-negative integer (got ${clipped.buildings})`);
      expect(Number.isInteger(clipped.roads) && clipped.roads >= 0, 'census-sums',
        `${label} clippedAtBboxEdge.roads must be a non-negative integer (got ${clipped.roads})`);
    }
    mark('census-sums', before);

    // No silent overwrite: a second bake to the same explicit pin fails and
    // leaves the existing pin byte-identical.
    before = failures.length;
    if (synthManifest && fixture) {
      const featPath = path.join(synthPinDir, 'features.geojson');
      const manPath = path.join(synthPinDir, 'manifest.json');
      const featBefore = fs.readFileSync(featPath);
      const manBefore = fs.readFileSync(manPath);
      const second = await bakeFromFeatures(JSON.parse(JSON.stringify(fixture.features)), synthOpts);
      expect(second !== null && second.ok === false, 'no-overwrite', 'second bakeFromFeatures to the same pin must fail (ok:false)');
      const featAfter = fs.readFileSync(featPath);
      const manAfter = fs.readFileSync(manPath);
      expect(featBefore.equals(featAfter), 'no-overwrite', 'existing pin features.geojson must be byte-identical after the refused second bake');
      expect(manBefore.equals(manAfter), 'no-overwrite', 'existing pin manifest.json must be byte-identical after the refused second bake');
      expect(sha256Hex(featAfter) === synthManifest.featuresSha256, 'no-overwrite', 'existing pin featuresSha256 must still hash its features.geojson bytes');
    } else {
      expect(false, 'no-overwrite', 'synthetic pin missing — no-overwrite cannot be asserted');
    }
    mark('no-overwrite', before);

    // Per-tile SHA-256 recompute from stored raw bytes (live pin). On the
    // PBF branch the live pin carries no tiles: pbfArtifact must instead
    // hash the stored raw window bytes.
    before = failures.length;
    if (liveManifest && livePinDir && liveManifest.pathTaken === 'pbf') {
      const tiles = liveManifest.tiles;
      expect(Array.isArray(tiles) && tiles.length === 0, 'tile-sha256-recompute',
        `live PBF manifest.tiles must be an empty array (got ${Array.isArray(tiles) ? tiles.length : 'non-array'})`);
      const pa = liveManifest.pbfArtifact;
      expect(pa !== null && typeof pa === 'object' && pa.file === 'raw/window.geojson', 'tile-sha256-recompute',
        'live PBF manifest.pbfArtifact must name raw/window.geojson');
      const rawWin = path.join(livePinDir, 'raw', 'window.geojson');
      expect(fs.existsSync(rawWin), 'tile-sha256-recompute', 'live PBF stored raw/window.geojson must exist');
      if (pa && fs.existsSync(rawWin)) {
        const bytes = fs.readFileSync(rawWin);
        expect(bytes.length === pa.bytes, 'tile-sha256-recompute', `window.geojson byte length ${bytes.length} != pbfArtifact.bytes ${pa.bytes}`);
        expect(sha256Hex(bytes) === pa.sha256, 'tile-sha256-recompute', 'window.geojson sha256 must recompute from stored bytes');
      }
    } else if (liveManifest && livePinDir) {
      const tiles = liveManifest.tiles;
      expect(Array.isArray(tiles) && tiles.length === 12, 'tile-sha256-recompute',
        `live manifest.tiles must hold exactly 12 tiles (got ${Array.isArray(tiles) ? tiles.length : 'non-array'})`);
      if (Array.isArray(tiles)) {
        for (const t of tiles) {
          const rawPath = path.join(livePinDir, 'raw', '14', String(t.x), `${t.y}.pbf`);
          if (!fs.existsSync(rawPath)) {
            expect(false, 'tile-sha256-recompute', `stored raw tile missing for ${t.z}/${t.x}/${t.y}`);
            continue;
          }
          const bytes = fs.readFileSync(rawPath);
          expect(bytes.length === t.bytes, 'tile-sha256-recompute', `tile ${t.z}/${t.x}/${t.y} byte length ${bytes.length} != manifest bytes ${t.bytes}`);
          expect(bytes.length >= 1024, 'tile-sha256-recompute', `tile ${t.z}/${t.x}/${t.y} is short (${bytes.length} bytes)`);
          expect(sha256Hex(bytes) === t.sha256, 'tile-sha256-recompute', `tile ${t.z}/${t.x}/${t.y} sha256 does not recompute from stored bytes`);
        }
      }
    } else {
      expect(false, 'tile-sha256-recompute', 'live manifest missing — tile hashes cannot be recomputed');
    }
    mark('tile-sha256-recompute', before);

    // featuresSha256 recomputes from the live pin features.geojson bytes.
    before = failures.length;
    if (liveManifest && livePinDir) {
      const featPath = path.join(livePinDir, 'features.geojson');
      expect(fs.existsSync(featPath), 'features-sha256', 'live pin features.geojson must exist');
      if (fs.existsSync(featPath)) {
        expect(sha256Hex(fs.readFileSync(featPath)) === liveManifest.featuresSha256, 'features-sha256',
          'live features.geojson bytes must hash to manifest.featuresSha256');
      }
    } else {
      expect(false, 'features-sha256', 'live manifest missing — features hash cannot be recomputed');
    }
    mark('features-sha256', before);

    // Active pointer integrity.
    before = failures.length;
    if (active && liveManifest && liveManifestPath) {
      expect(active.pin === liveManifest.pin, 'active-pointer', 'active.json pin must equal manifest.pin');
      const manBytes = fs.readFileSync(liveManifestPath);
      expect(sha256Hex(manBytes) === active.manifestSha256, 'active-pointer', 'active.json manifestSha256 must hash manifest.json bytes');
    } else {
      expect(false, 'active-pointer', 'active.json or live manifest missing — pointer cannot be asserted');
    }
    mark('active-pointer', before);

    // Redeode parity: synthetic pin (pin-dir form) and live extract root.
    before = failures.length;
    if (synthManifest) {
      const relSynth = path.relative(REPO, synthPinDir).split(path.sep).join('/');
      const rr = runVerb(['bake-extract', '--redecode', relSynth]);
      expect(rr.exit === 0 && rr.parsed !== null && rr.parsed.ok === true, 'redecode-parity',
        `redecode of the synthetic pin must exit 0 ok:true (exit ${rr.exit})`);
      expect(rr.parsed !== null && rr.parsed.featuresSha256 === synthManifest.featuresSha256, 'redecode-parity',
        'redecode of the synthetic pin must reproduce its featuresSha256');
    } else {
      expect(false, 'redecode-parity', 'synthetic manifest missing — redecode cannot be asserted');
    }
    if (liveManifest) {
      const rr = runVerb(['bake-extract', '--redecode', 'mods/putrajaya_test/extract']);
      expect(rr.exit === 0 && rr.parsed !== null && rr.parsed.ok === true, 'redecode-parity',
        `redecode of the live extract root must exit 0 ok:true (exit ${rr.exit})`);
      expect(rr.parsed !== null && rr.parsed.featuresSha256 === liveManifest.featuresSha256, 'redecode-parity',
        'redecode of the live pin must reproduce manifest.featuresSha256');
    } else {
      expect(false, 'redecode-parity', 'live manifest missing — redecode cannot be asserted');
    }
    mark('redecode-parity', before);

    // Attribution sidecar + manifest match (live pin).
    before = failures.length;
    if (liveManifest && livePinDir) {
      const attrText = readTextSafe(path.join(livePinDir, 'ATTRIBUTION.md'));
      expect(attrText !== null, 'attribution', 'live pin ATTRIBUTION.md must exist');
      if (attrText !== null) {
        expect(attrText.includes('© OpenStreetMap contributors'), 'attribution', 'ATTRIBUTION.md must contain the OSM contributors copyright line');
        expect(attrText.includes('https://www.openstreetmap.org/copyright'), 'attribution', 'ATTRIBUTION.md must contain the ODbL copyright URL');
      }
      const manAttr = typeof liveManifest.attribution === 'string' ? liveManifest.attribution : '';
      expect(manAttr.includes('© OpenStreetMap contributors'), 'attribution', 'manifest.attribution must contain the OSM contributors line');
      expect(manAttr.includes('https://www.openstreetmap.org/copyright'), 'attribution', 'manifest.attribution must contain the ODbL copyright URL');
    } else {
      expect(false, 'attribution', 'live manifest missing — attribution cannot be asserted');
    }
    mark('attribution', before);

    // COVERAGE.md rendered from manifest counts (live pin).
    before = failures.length;
    if (liveManifest && livePinDir) {
      const covText = readTextSafe(path.join(livePinDir, 'COVERAGE.md'));
      expect(covText !== null, 'coverage-from-counts', 'live pin COVERAGE.md must exist');
      if (covText !== null && liveManifest.counts) {
        expect(covText.includes(String(liveManifest.counts.buildings)), 'coverage-from-counts',
          `COVERAGE.md must contain the buildings count (${liveManifest.counts.buildings}) rendered from manifest.counts`);
        expect(covText.includes(String(liveManifest.counts.roads)), 'coverage-from-counts',
          `COVERAGE.md must contain the roads count (${liveManifest.counts.roads}) rendered from manifest.counts`);
        expect(covText.includes(String(Math.round(liveManifest.counts.waterAreaM2))), 'coverage-from-counts',
          `COVERAGE.md must contain the waterAreaM2 integer (${Math.round(liveManifest.counts.waterAreaM2)}) rendered from manifest.counts`);
        expect(covText.includes(String(liveManifest.pathTaken)), 'coverage-from-counts',
          `COVERAGE.md must contain the pathTaken string (${liveManifest.pathTaken})`);
        expect(covText.includes('© OpenStreetMap contributors'), 'coverage-from-counts',
          'COVERAGE.md must contain the exact OSM contributors copyright string');
      }
    } else {
      expect(false, 'coverage-from-counts', 'live manifest missing — coverage cannot be asserted');
    }
    mark('coverage-from-counts', before);

    // Final-pin active-pin locks (14-05 T1/T2): without --final-pin the
    // heightResolver, widthTable, and banner-iff assertions against the
    // active pin report deferred-final-pin and never fail the verdict (the
    // pre-final active pin predates the 14-04 locks). With --final-pin they
    // run against the active pin and hard-fail on any mismatch.
    {
      let fpBefore = failures.length;
      if (FINAL_PIN) {
        if (liveManifest) {
          const hr = liveManifest.heightResolver || {};
          expect(hr.defaultM === DEFAULT_HEIGHT_M && deepEqual(hr.clamp, CLAMP) && hr.levelsFactorM === LEVELS_FACTOR_M,
            'final-pin-height-resolver',
            `final pin heightResolver must equal heights.js exports (defaultM ${DEFAULT_HEIGHT_M}, clamp ${JSON.stringify(CLAMP)}, levelsFactorM ${LEVELS_FACTOR_M})`);
        } else {
          expect(false, 'final-pin-height-resolver', 'live manifest missing — final-pin heightResolver cannot be asserted');
        }
      }
      checks['final-pin-height-resolver'] = FINAL_PIN ? (failures.length === fpBefore && !!liveManifest) : 'deferred-final-pin';
      fpBefore = failures.length;
      if (FINAL_PIN) {
        if (liveManifest) {
          expect(deepEqual(liveManifest.widthTable, WIDTH_TABLE), 'final-pin-width-table',
            'final pin widthTable must deep-equal widths.js WIDTH_TABLE');
        } else {
          expect(false, 'final-pin-width-table', 'live manifest missing — final-pin widthTable cannot be asserted');
        }
      }
      checks['final-pin-width-table'] = FINAL_PIN ? (failures.length === fpBefore && !!liveManifest) : 'deferred-final-pin';
      fpBefore = failures.length;
      if (FINAL_PIN) {
        if (liveManifest && liveManifest.counts && livePinDir) {
          const covNow = readTextSafe(path.join(livePinDir, 'COVERAGE.md'));
          const hc = liveManifest.counts.heights || {};
          const share = liveManifest.counts.buildings > 0
            ? ((hc.default || 0) + (hc.tileSuspectDefault5m || 0)) / liveManifest.counts.buildings
            : 0;
          const bannerPresent = covNow !== null && covNow.includes('Fallback-dominant skyline:');
          expect(covNow !== null && bannerPresent === (share > 0.7), 'final-pin-banner',
            `final pin banner must be present iff fallback share over 0.7 (share ${(share * 100).toFixed(1)}%, banner present ${bannerPresent})`);
        } else {
          expect(false, 'final-pin-banner', 'live manifest or COVERAGE.md missing — final-pin banner iff cannot be asserted');
        }
      }
      checks['final-pin-banner'] = FINAL_PIN ? (failures.length === fpBefore && !!liveManifest) : 'deferred-final-pin';
    }

    // Recorded artifact scan (14-03 T3): the phase-dir artifact must exist,
    // carry the full scan shape plus live prerequisites, and — when recorded
    // from a pin — match the active manifest scan including the pathTaken.
    before = failures.length;
    // Live under .planning/phases/ while active, archived under milestones/ after close.
    const artifactPath = (() => {
      const dir = '14-bake-spikes-pinned-extract-shared-geo-module';
      const live = path.join(REPO, '.planning/phases', dir, '14-artifact-scan.json');
      if (fs.existsSync(live)) return live;
      const ms = path.join(REPO, '.planning/milestones');
      if (fs.existsSync(ms)) {
        for (const d of fs.readdirSync(ms).sort()) {
          const p = path.join(ms, d, dir, '14-artifact-scan.json');
          if (fs.existsSync(p)) return p;
        }
      }
      return live;
    })();
    const artifact = readJsonSafe(artifactPath);
    expect(artifact !== null, 'artifact-scan', '14-artifact-scan.json must exist in the phase dir');
    if (artifact !== null) {
      for (const field of ['denominator', 'affected', 'affectedPct', 'stitched', 'residualSplits', 'duplicatesRemoved', 'containmentRemoved']) {
        expect(typeof artifact[field] === 'number', 'artifact-scan', `artifact field ${field} must be a number (got ${artifact[field]})`);
      }
      const apd = artifact.perDetector || {};
      for (const det of ['straightCut', 'sliver', 'duplicate', 'truncated']) {
        expect(typeof apd[det] === 'number', 'artifact-scan', `artifact perDetector.${det} must be a number (got ${apd[det]})`);
      }
      expect(artifact.pathDecision === 'mvt' || artifact.pathDecision === 'pbf', 'artifact-scan', `artifact pathDecision must be mvt or pbf (got ${artifact.pathDecision})`);
      expect(artifact.tolerancePct === 1, 'artifact-scan', `artifact tolerancePct must be 1 (got ${artifact.tolerancePct})`);
      expect(typeof artifact.why === 'string' && artifact.why.length > 0, 'artifact-scan', 'artifact must carry a why field explaining the recording');
      const pre = artifact.prerequisites || {};
      expect(['osmium', 'supplied-export', 'unavailable-after-install-attempt', 'unavailable'].includes(pre.resolution), 'artifact-scan',
        `artifact prerequisites.resolution must name the leg outcome (got ${pre.resolution})`);
      expect(Object.prototype.hasOwnProperty.call(pre, 'pbfFilePath'), 'artifact-scan', 'artifact prerequisites must record pbfFilePath explicitly');
      expect(Object.prototype.hasOwnProperty.call(pre, 'pbfFileBytes'), 'artifact-scan', 'artifact prerequisites must record pbfFileBytes');
      expect(typeof pre.osmiumVersion === 'string' || typeof pre.installError === 'string', 'artifact-scan',
        'artifact prerequisites must record osmiumVersion or installError');
      if (artifact.recordedFromPin !== null && artifact.recordedFromPin !== undefined) {
        expect(typeof artifact.recordedFromPin === 'string' && artifact.recordedFromPin.length > 0, 'artifact-scan',
          'artifact recordedFromPin must be a non-empty pin name when present');
        expect(active !== null && artifact.recordedFromPin === active.pin, 'artifact-scan',
          `artifact recordedFromPin ${artifact.recordedFromPin} must equal the active pin ${active && active.pin}`);
        expect(liveManifest !== null && liveManifest.scan && artifact.affectedPct === liveManifest.scan.affectedPct, 'artifact-scan',
          'artifact affectedPct must equal active manifest.scan affectedPct');
        expect(liveManifest !== null && liveManifest.scan && artifact.pathDecision === liveManifest.scan.pathDecision, 'artifact-scan',
          'artifact pathDecision must equal active manifest.scan pathDecision');
        expect(liveManifest !== null && liveManifest.pathTaken === artifact.pathDecision, 'artifact-scan',
          'active manifest pathTaken must equal artifact pathDecision');
      } else {
        expect(artifact.recordedFromPin === null, 'artifact-scan', 'artifact recordedFromPin must be a pin name or null');
      }
    }
    mark('artifact-scan', before);

    // Offline string scan: network calls absent from the geo module, the
    // geo/bake checks, and the width sim; decode packages and the
    // TileJSON URL confined to the bake verb among toolkit/lib and check
    // scripts. The pattern is assembled from fragments so this file does
    // not itself match it, and it tolerates whitespace/callee variants
    // (WR-13) instead of one exact token.
    before = failures.length;
    const netRe = new RegExp('fet' + 'ch\\s*\\(|https?\\.get|XMLHttp' + 'Request|WebS' + 'ocket');
    const geoFiles = listJsFiles(path.join(REPO, 'toolkit/lib/geo'));
    const netScanFiles = [...geoFiles, path.join(REPO, 'tools/check-geo-module.js'), path.join(REPO, 'tools/simulate-width-solidity.js'), __filename];
    for (const f of netScanFiles) {
      const txt = readTextSafe(f);
      expect(txt !== null, 'offline-scan', `network-scan file missing: ${path.relative(REPO, f)}`);
      if (txt !== null) {
        expect(!netRe.test(txt), 'offline-scan', `${path.relative(REPO, f)} must not contain a network call token`);
      }
    }
    const vtToken = '@mapbox/vector' + '-tile';
    const SQ = String.fromCharCode(39);
    const DQ = String.fromCharCode(34);
    const pbfTokens = [
      `from ${SQ}pbf${SQ}`, `from ${DQ}pbf${DQ}`,
      `import(${SQ}pbf${SQ})`, `import(${DQ}pbf${DQ})`,
      `require(${SQ}pbf${SQ})`, `require(${DQ}pbf${DQ})`,
    ];
    const tilejsonToken = 'https://tiles.' + 'openfreemap.org/planet';
    const bakePath = path.join(REPO, 'toolkit/lib/bake-extract.js');
    const bakeRel = path.relative(REPO, bakePath).split(path.sep).join('/');
    const bakeTxt = readTextSafe(bakePath);
    expect(bakeTxt !== null && bakeTxt.includes(vtToken), 'offline-scan', 'bake verb must be the file carrying the vector-tile decode package');
    const toolkitFiles = listJsFiles(path.join(REPO, 'toolkit/lib'));
    const toolsDir = path.join(REPO, 'tools');
    const checkFiles = fs.existsSync(toolsDir)
      ? fs.readdirSync(toolsDir).filter((n) => n.startsWith('check-') && n.endsWith('.js')).map((n) => path.join(toolsDir, n))
      : [];
    for (const f of [...toolkitFiles, ...checkFiles]) {
      if (path.resolve(f) === path.resolve(bakePath)) continue;
      const txt = readTextSafe(f);
      if (txt === null) continue;
      const rel = path.relative(REPO, f).split(path.sep).join('/');
      expect(!txt.includes(vtToken), 'offline-scan', `${rel} must not reference the vector-tile decode package (confined to ${bakeRel})`);
      for (const tok of pbfTokens) {
        expect(!txt.includes(tok), 'offline-scan', `${rel} must not reference the pbf decode package (confined to ${bakeRel})`);
      }
      expect(!txt.includes(tilejsonToken), 'offline-scan', `${rel} must not contain the fixed TileJSON URL (confined to ${bakeRel})`);
    }
    mark('offline-scan', before);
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
