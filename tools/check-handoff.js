// Offline phase check for the Phase 21 handoff & deploy surfaces (plan 21-01).
// Runs without Chrome and proves, from real generations only:
//   wiresVisualOnly - the same pin generated twice (with --wires and without)
//                      into a scratch dir under builds/, then both runs fed to
//                      the pure wiresProblems predicate:
//                        1. the with-map stripped of `wires` is deep-equal to
//                           the without-map (roads, nodes, spawn, fillers,
//                           bridges, highways, landmarks, texture/minimap
//                           blocks - every other field),
//                        2. the without-map `wires` is exactly [],
//                        3. every with-map wire row is stride 7 with finite
//                           values, y exactly 0.3 on both endpoints, sag 0.1,
//                        4. the sidecars are deep-equal after deleting
//                           outputsSha256 and params.out (the documented path
//                           field) - no semantic sidecar field may move,
//                        5. map.json's SHA-256 differs between the runs while
//                           landuse.png and minimap.png are byte-identical.
//                      The proof is the hash diff between two real runs, never
//                      a declaration: a wire that leaked into roads, spawn or
//                      the rasters fails here.
// Usage: node tools/check-handoff.js [--self-check]
//   --self-check feeds a captured pair of run records (in memory, no
//   generation) to the SAME wiresProblems predicate: the unmutated control must
//   yield zero problems, and five mutations must each be caught -
//   road-moved (a non-wires map field), wires-empty, wire-y, sidecar-count (a
//   semantic sidecar field) and png-hash (a raster hash moved). A predicate
//   that always returned [] would fail road-moved.
// Exit codes: 0 pass, 1 a check failed, 2 harness error.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');

const REPO = path.join(__dirname, '..');
const SELF_CHECK = process.argv.includes('--self-check');
const START_MS = Date.now();

const failures = [];
const checks = {};
function expect(cond, check, message) { if (!cond) failures.push({ check, message }); }
function mark(name, before) { checks[name] = failures.length === before; }
function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}
function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

// Canonical JSON (objects sorted by key) so deep equality is order-insensitive.
function canonical(v) {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  }
  return JSON.stringify(v);
}
function deepEqual(a, b) { return canonical(a) === canonical(b); }
function diffKeys(a, b) {
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  return [...keys].filter((k) => !deepEqual(a ? a[k] : undefined, b ? b[k] : undefined));
}

// Engine wire-row constants (map-schema.js: stride 7 [x0,y0,z0,x1,y1,z1,sag],
// y is a yOff, glow is row-index derived).
const WIRE_STRIDE = 7;
const WIRE_Y = 0.3;
const WIRE_SAG = 0.1;

// Pure predicate over a pair of run records {map, sidecar, outputsSha256}.
// Returns an array of problem strings - empty only when the overlay is
// provably visual-only. Fed by the real runs in run mode and by mutated
// fixtures in --self-check, so the mutation proof exercises THIS function.
function wiresProblems(withRun, withoutRun) {
  const problems = [];
  const w = withRun && withRun.map && typeof withRun.map === 'object' ? withRun.map : {};
  const wo = withoutRun && withoutRun.map && typeof withoutRun.map === 'object' ? withoutRun.map : {};

  // 1. Everything except wires is deep-equal (wires is deleted from both
  //    sides; predicate 2 below locks the plain run's empty layer).
  const stripped = JSON.parse(JSON.stringify(w));
  delete stripped.wires;
  const woStripped = JSON.parse(JSON.stringify(wo));
  delete woStripped.wires;
  if (!deepEqual(stripped, woStripped)) {
    const diff = diffKeys(stripped, woStripped);
    problems.push(`non-wires map field differs between the --wires and plain runs: ${diff.length ? diff.join(', ') : '(key set)'}`);
  }

  // 2. The plain run keeps today's empty layer.
  if (!Array.isArray(wo.wires) || wo.wires.length !== 0) {
    problems.push(`plain run wires must be exactly []: got ${JSON.stringify(wo.wires)}`);
  }

  // 3. Every emitted row is well formed.
  const wires = Array.isArray(w.wires) ? w.wires : null;
  if (!wires || wires.length === 0) problems.push('--wires run emitted no wires');
  else if (wires.length % WIRE_STRIDE !== 0) problems.push(`wire values ${wires.length} not divisible by ${WIRE_STRIDE}`);
  else {
    const rows = wires.length / WIRE_STRIDE;
    let badFinite = null;
    let badY = null;
    let badSag = null;
    for (let r = 0; r < rows; r++) {
      for (let k = 0; k < WIRE_STRIDE; k++) {
        if (!Number.isFinite(wires[r * WIRE_STRIDE + k]) && badFinite === null) badFinite = { row: r, k, v: wires[r * WIRE_STRIDE + k] };
      }
      if ((wires[r * WIRE_STRIDE + 1] !== WIRE_Y || wires[r * WIRE_STRIDE + 4] !== WIRE_Y) && badY === null) badY = r;
      if (wires[r * WIRE_STRIDE + 6] !== WIRE_SAG && badSag === null) badSag = r;
    }
    if (badFinite) problems.push(`wire row ${badFinite.row} value ${badFinite.k} is not finite: ${badFinite.v}`);
    if (badY !== null) problems.push(`wire row ${badY} y is not exactly ${WIRE_Y} on both endpoints`);
    if (badSag !== null) problems.push(`wire row ${badSag} sag is not exactly ${WIRE_SAG}`);
  }

  // 4. No semantic sidecar field changed: only the output hashes and the
  // documented output path may differ.
  const sc = JSON.parse(JSON.stringify(withRun && withRun.sidecar && typeof withRun.sidecar === 'object' ? withRun.sidecar : {}));
  const scPlain = JSON.parse(JSON.stringify(withoutRun && withoutRun.sidecar && typeof withoutRun.sidecar === 'object' ? withoutRun.sidecar : {}));
  delete sc.outputsSha256;
  delete scPlain.outputsSha256;
  if (sc.params && typeof sc.params === 'object') delete sc.params.out;
  if (scPlain.params && typeof scPlain.params === 'object') delete scPlain.params.out;
  if (!deepEqual(sc, scPlain)) {
    const diff = diffKeys(sc, scPlain);
    problems.push(`sidecar differs beyond outputsSha256/params.out: ${diff.length ? diff.join(', ') : '(key set)'}`);
  }

  // 5. Hash identity: map.json changed (the wires live in it), the rasterised
  // maps did not.
  const hw = withRun && withRun.outputsSha256 && typeof withRun.outputsSha256 === 'object' ? withRun.outputsSha256 : {};
  const hp = withoutRun && withoutRun.outputsSha256 && typeof withoutRun.outputsSha256 === 'object' ? withoutRun.outputsSha256 : {};
  if (typeof hw['map.json'] !== 'string' || typeof hp['map.json'] !== 'string') problems.push('outputsSha256 is missing map.json');
  else if (hw['map.json'] === hp['map.json']) problems.push('map.json hash did not change between the runs (the wires must land in map.json)');
  for (const f of ['landuse.png', 'minimap.png']) {
    if (typeof hw[f] !== 'string' || typeof hp[f] !== 'string') problems.push(`outputsSha256 is missing ${f}`);
    else if (hw[f] !== hp[f]) problems.push(`${f} hash moved between the runs (${hw[f]} != ${hp[f]}) - the overlay must be visual-only`);
  }
  return problems;
}

// Spawn one real generate-world and parse its last stdout JSON line.
function generate(outRel, extra) {
  const args = ['toolkit/index.js', 'generate-world', '--from-pin', '--pin', 'mods/putrajaya_test/extract', '--out', outRel, ...(extra || [])];
  const r = cp.spawnSync(process.execPath, args, { cwd: REPO, encoding: 'utf8' });
  const lines = String(r.stdout || '').split(/\r?\n/).filter((l) => l.trim() !== '');
  const last = lines.length ? lines[lines.length - 1].trim() : '';
  let verdict = null;
  try { verdict = last ? JSON.parse(last) : null; } catch { verdict = null; }
  return { status: r.status, verdict, stderr: String(r.stderr || '').trim() };
}

// Read one generation back as a run record. outputsSha256 is recomputed from
// the bytes on disk (never trusted from the sidecar's own claim).
function loadRun(worldDirRel) {
  const sidecar = readJson(path.join(REPO, path.dirname(worldDirRel), 'generation-record.json'));
  const outputsSha256 = {};
  for (const f of ['map.json', 'landuse.png', 'minimap.png']) outputsSha256[f] = sha256File(path.join(REPO, worldDirRel, f));
  return { map: readJson(path.join(REPO, worldDirRel, 'map.json')), sidecar, outputsSha256 };
}

// Captured pair of run records for --self-check: a valid with/without-wires
// pair that the unmutated predicate accepts, so each mutation below proves a
// specific predicate is alive. No files are read and nothing is generated.
function fixturePair() {
  const withMap = {
    version: 1,
    name: 'putrajaya_test',
    bounds: { minX: -1200, maxX: 1200, minZ: -1000, maxZ: 1000 },
    texture: { url: 'landuse.png', bounds: { minX: -1200, maxX: 1200, minZ: -1200, maxZ: 1200 }, size: 2048, roadRange: 24, landRange: 48 },
    minimap: { url: 'minimap.png', bounds: { minX: -1200, maxX: 1200, minZ: -1000, maxZ: 1000 } },
    spawn: { position: [10, 20], yaw: 0.5, road: 0 },
    nodes: [[0, 0, 1], [5, 0, 1]],
    roads: [{ points: [[0, 0], [5, 0]], width: 8, type: 'street', a: 0, b: 1 }],
    buildings: [],
    fillers: [1, 2, 0, 3, 4, 5, 6],
    highways: [],
    bridges: [],
    landmarks: { assets: [], placements: [] },
    wires: [0, WIRE_Y, 0, 2.5, WIRE_Y, 0, WIRE_SAG, 2.5, WIRE_Y, 0, 5, WIRE_Y, 0, WIRE_SAG],
  };
  const plainMap = JSON.parse(JSON.stringify(withMap));
  plainMap.wires = [];
  const withSidecar = {
    pin: { pinDir: 'mods/putrajaya_test/extract/pin-1' },
    params: { center: { lat: 2.934, lon: 101.681 }, bboxW: 2400, bboxH: 2000, out: 'builds/x/run-wires/putrajaya_test', name: 'putrajaya_test' },
    counts: { roadFeatures: 1442, bridgeFeatures: 28 },
    graph: { nodes: 1500, edges: 1920 },
    spawn: { osm_id: 23844459 },
    outputsSha256: { 'map.json': 'a'.repeat(64), 'landuse.png': 'c'.repeat(64), 'minimap.png': 'd'.repeat(64) },
  };
  const plainSidecar = JSON.parse(JSON.stringify(withSidecar));
  plainSidecar.params.out = 'builds/x/run-plain/putrajaya_test';
  plainSidecar.outputsSha256['map.json'] = 'b'.repeat(64);
  return {
    with: { map: withMap, sidecar: withSidecar, outputsSha256: JSON.parse(JSON.stringify(withSidecar.outputsSha256)) },
    without: { map: plainMap, sidecar: plainSidecar, outputsSha256: JSON.parse(JSON.stringify(plainSidecar.outputsSha256)) },
  };
}

// --self-check: the SAME wiresProblems predicate must pass the control and
// catch every mutation. Exits 0 only when all six cases hold.
function selfCheckSection() {
  const cases = [];
  const runCase = (name, expected, mutate) => {
    const pair = fixturePair();
    if (mutate) mutate(pair);
    const problems = wiresProblems(pair.with, pair.without);
    const pass = expected === 'pass' ? problems.length === 0 : problems.length > 0;
    cases.push({
      case: name,
      expected,
      observed: expected === 'pass'
        ? (problems.length === 0 ? 'clean' : `flagged: ${problems[0]}`)
        : (problems.length > 0 ? 'caught' : 'not caught'),
      pass,
    });
  };
  runCase('control', 'pass');
  runCase('road-moved', 'caught', (p) => { p.with.map.roads[0].points[0][0] += 1; });
  runCase('wires-empty', 'caught', (p) => { p.with.map.wires = []; });
  runCase('wire-y', 'caught', (p) => { p.with.map.wires[1] = 0.31; });
  runCase('sidecar-count', 'caught', (p) => { p.with.sidecar.counts.bridgeFeatures += 1; });
  runCase('png-hash', 'caught', (p) => { p.with.outputsSha256['landuse.png'] = 'e'.repeat(64); });
  const ok = cases.every((c) => c.pass);
  const failed = cases.filter((c) => !c.pass).map((c) => ({ check: 'selfCheck', message: `${c.case} (expected ${c.expected}): ${c.observed}` }));
  console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', mode: 'self-check', cases, failures: failed, durationMs: Date.now() - START_MS }));
  return ok ? 0 : 1;
}

async function main() {
  if (SELF_CHECK) return selfCheckSection();
  let scratch = null;
  try {
    fs.mkdirSync(path.join(REPO, 'builds'), { recursive: true });
    scratch = fs.mkdtempSync(path.join(REPO, 'builds', '.handoff-check-'));

    // Section: wiresVisualOnly -- the same pin twice, with and without the flag.
    {
      const before = failures.length;
      const wiredRel = path.join(scratch, 'run-wires', 'putrajaya_test');
      const plainRel = path.join(scratch, 'run-plain', 'putrajaya_test');
      const wired = generate(wiredRel, ['--wires']);
      const plain = generate(plainRel);
      expect(wired.status === 0 && !!wired.verdict && wired.verdict.ok === true, 'wiresVisualOnly',
        `--wires generation failed (status ${wired.status}): ${wired.verdict ? JSON.stringify(wired.verdict).slice(0, 400) : wired.stderr.slice(0, 400)}`);
      expect(plain.status === 0 && !!plain.verdict && plain.verdict.ok === true, 'wiresVisualOnly',
        `plain generation failed (status ${plain.status}): ${plain.verdict ? JSON.stringify(plain.verdict).slice(0, 400) : plain.stderr.slice(0, 400)}`);
      if (wired.status === 0 && plain.status === 0) {
        const withRun = loadRun(path.relative(REPO, wiredRel));
        const withoutRun = loadRun(path.relative(REPO, plainRel));
        const problems = wiresProblems(withRun, withoutRun);
        for (const m of problems) expect(false, 'wiresVisualOnly', m);
        if (problems.length === 0) {
          console.error(`wiresVisualOnly: ${withRun.map.wires.length / WIRE_STRIDE} wire rows; map fields, sidecar and rasters identical`);
        }
      }
      mark('wiresVisualOnly', before);
    }
  } finally {
    if (scratch) fs.rmSync(scratch, { recursive: true, force: true });
  }

  const ok = failures.length === 0;
  console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', mode: 'run', checks, failures, durationMs: Date.now() - START_MS }));
  return ok ? 0 : 1;
}

main().then((code) => { process.exitCode = code; }, (e) => { console.error('HARNESS ERROR:', e); process.exitCode = 2; });
