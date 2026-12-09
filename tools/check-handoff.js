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
//   deployFromWorld  - (21-03) the deploy generator-tree override: `--from-world
//                      <dir>` must assemble that world under the putrajaya_test
//                      id while the default deploy stays byte-identical, the
//                      metro tree stays the pristine capture, the ampang tree
//                      stays ampang, and the Putrajaya active pointer + pin tree
//                      never move. Two real CLI deploys into scratch builds; a
//                      negative (a tree without map.json) must fail closed.
//   censusAndDeploy - (21-03) one real pin-only job through serve --jobs: the
//                      done status carries `result` (pin/world/census arithmetically
//                      consistent with the manifest, sidecar and emitted map - the
//                      output hashes recomputed from the bytes on disk), `outDir`
//                      and a list summary `world`; /summary equals the status
//                      result; POST /deploy refuses a world dir whose map.json no
//                      longer matches the job's recorded census (409) and then
//                      assembles builds/creation from the job's own world (metro
//                      pristine, ampang overlay, the world just written), records
//                      `deployState` on the status, and refuses a second deploy, a
//                      deploy while another job runs, a non-empty body and an
//                      unknown id.
//   creationIndex    - (21-03) GET /__creation/index.json with --jobs OFF: the
//                      Putrajaya active pin first, creation pins newest-first,
//                      a hostile $ name never listed, counts numbers-or-null,
//                      JSON + no-store, a non-GET method answered 405, and the
//                      /__creation/ mount allowlist unchanged. Synthetic pin
//                      dirs are uniquely named, swept when stale and removed in
//                      a finally.
// Usage: node tools/check-handoff.js [--self-check]
//   --self-check feeds captured fixtures (in memory, no generation) to the SAME
//   predicates the run sections use: wiresProblems (control clean; five
//   mutations - road-moved, wires-empty, wire-y, sidecar-count, png-hash - each
//   caught), treeProblems (control clean; a mutated metro hash caught),
//   buildCensus (control clean; a +1 default bucket caught; an absent bucket
//   keeps fallbackPct/total null), deployIdentityProblems (control clean; a
//   stale recorded hash and a missing record caught), deployWorldProblem
//   (putrajaya accepted, metro refused), swapBuildDir (staging replaces the
//   target; a missing staging tree is refused with the target kept) and the
//   picker comparator (control ordered; a shuffled list caught). A predicate
//   that always returned [] would fail every mutation.
// Exit codes: 0 pass, 1 a check failed, 2 harness error.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');
const http = require('node:http');
const { serve, orderIndexPins, compareIndexPins } = require('../toolkit/lib/serve.js');
const { freePort } = require('../toolkit/lib/serve-contract.js');
const { buildCensus, deployIdentityProblems, deployWorldProblem } = require('../toolkit/lib/jobs.js');
const { swapBuildDir } = require('../toolkit/lib/deploy.js');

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

// Recursive file map of a tree: rel path → SHA-256 (sorted traversal; dirs
// recursed, files only). A missing directory yields {} - an absent tree is
// compared by key set like any other.
function treeHashes(dir) {
  const out = {};
  const walk = (d, relBase) => {
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const e of entries) {
      const full = path.join(d, e.name);
      const rel = relBase ? `${relBase}/${e.name}` : e.name;
      if (e.isDirectory()) walk(full, rel);
      else if (e.isFile()) out[rel] = sha256File(full);
    }
  };
  walk(dir, '');
  return out;
}

// Pure comparator over two file maps: empty only when the trees are identical.
// Names the FIRST class of difference per file (missing / unexpected / moved).
function treeProblems(expected, actual) {
  const problems = [];
  const exp = expected && typeof expected === 'object' ? expected : {};
  const act = actual && typeof actual === 'object' ? actual : {};
  const keys = new Set([...Object.keys(exp), ...Object.keys(act)]);
  for (const k of [...keys].sort()) {
    if (!(k in exp)) problems.push(`unexpected file: ${k}`);
    else if (!(k in act)) problems.push(`missing file: ${k}`);
    else if (exp[k] !== act[k]) problems.push(`hash differs: ${k} (${String(exp[k]).slice(0, 12)}… != ${String(act[k]).slice(0, 12)}…)`);
  }
  return problems;
}

// One digest for a whole tree (sorted rel:hash lines), for before/after identity
// of a tree that must not move.
function treeDigest(dir) {
  const h = treeHashes(dir);
  const text = Object.keys(h).sort().map((k) => `${k}\0${h[k]}`).join('\n');
  return crypto.createHash('sha256').update(text).digest('hex');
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

// Spawn one toolkit CLI verb (deploy) the same way: last stdout line is the verdict.
function runToolkit(args) {
  const r = cp.spawnSync(process.execPath, ['toolkit/index.js', ...args], { cwd: REPO, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  const lines = String(r.stdout || '').split(/\r?\n/).filter((l) => l.trim() !== '');
  const last = lines.length ? lines[lines.length - 1].trim() : '';
  let verdict = null;
  try { verdict = last ? JSON.parse(last) : null; } catch { verdict = null; }
  return { status: r.status, verdict, stderr: String(r.stderr || '').trim() };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// One HTTP request against a local check server; resolves (never rejects) with
// {status, headers, body}. agent:false: a fresh connection per request.
function request(port, method, rawPath, { headers = {}, body } = {}) {
  return new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port, path: rawPath, method, headers, agent: false }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { text += d; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: text }));
    });
    req.on('error', (e) => resolve({ status: 0, headers: {}, body: '', error: String(e && e.message ? e.message : e) }));
    if (body !== undefined) req.write(body);
    req.end();
  });
}

// Start toolkit serve on a free loopback port; returns {port, close}.
async function startServe({ jobs }) {
  const port = await freePort();
  const startup = await serve(REPO, port, '127.0.0.1', false, jobs);
  if (!startup || !startup.ok) throw new Error(`serve failed: ${startup && startup.error}`);
  return { port, startup, close: () => new Promise((r) => startup.server.close(r)) };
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

  // deployTree: the pure tree comparator over a synthetic deployed tree. The
  // control is identical; one mutated metro hash must be caught.
  const treeRunCase = (name, expected, mutate) => {
    const control = { 'map.json': 'a'.repeat(64), 'landuse.png': 'b'.repeat(64), 'minimap.png': 'c'.repeat(64) };
    const actual = { ...control };
    if (mutate) mutate(actual);
    const problems = treeProblems(control, actual);
    const pass = expected === 'pass' ? problems.length === 0 : problems.length > 0;
    cases.push({
      case: name,
      expected,
      observed: expected === 'pass'
        ? (problems.length === 0 ? 'clean' : `flagged: ${problems[0]}`)
        : (problems.length > 0 ? `caught: ${problems[0]}` : 'not caught'),
      pass,
    });
  };
  treeRunCase('deployTree/control', 'pass');
  treeRunCase('deployTree/metro-hash', 'caught', (t) => { t['map.json'] = 'd'.repeat(64); });

  // censusArithmetic: the real buildCensus over a synthetic {map, sidecar,
  // manifest}. The expected fallback share is arithmetic from the buckets; a
  // +1 default mutation must both move it and be caught by the comparator.
  const censusFixture = () => ({
    map: {
      fillers: [0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1],
      wires: [0, 0.3, 0, 1, 0.3, 0, 0.1],
    },
    sidecar: { buildings: { droppedRects: 2, clippedRects: 3, coverageSkipped: 4 }, outputsSha256: { 'map.json': 'a'.repeat(64) } },
    manifest: { counts: { buildings: 10, roads: 5, drivableRoads: 4, water: 1, heights: { measured: 1, levels: 2, default: 7 } } },
    pin: 'fixture-pin',
    world: 'putrajaya_test',
  });
  const censusProblems = (c) => {
    const problems = [];
    const expectedPct = Math.round(7 / 10 * 1000) / 10;
    if (c.pin !== 'fixture-pin') problems.push(`pin ${c.pin}`);
    if (c.world !== 'putrajaya_test') problems.push(`world ${c.world}`);
    if (c.census.fillerRects !== 2) problems.push(`fillerRects ${c.census.fillerRects}`);
    if (c.census.fallbackPct !== expectedPct) problems.push(`fallbackPct ${c.census.fallbackPct} != ${expectedPct}`);
    if (c.census.wires !== 1) problems.push(`wires ${c.census.wires}`);
    if (c.census.dropped !== 2 || c.census.clipped !== 3 || c.census.skipped !== 4) problems.push('sidecar counts');
    if (!deepEqual(c.census.outputs, { 'map.json': 'a'.repeat(64) })) problems.push('outputs');
    return problems;
  };
  const censusControl = buildCensus(censusFixture());
  const mutatedFixture = censusFixture();
  mutatedFixture.manifest.counts.heights.default += 1;
  const censusMutated = buildCensus(mutatedFixture);
  const controlProblems = censusProblems(censusControl);
  const mutatedProblems = censusProblems(censusMutated);
  cases.push({
    case: 'censusArithmetic/control',
    expected: 'pass',
    observed: controlProblems.length === 0 ? 'clean' : `flagged: ${controlProblems[0]}`,
    pass: controlProblems.length === 0,
  });
  cases.push({
    case: 'censusArithmetic/mutation',
    expected: 'caught',
    observed: mutatedProblems.length > 0 ? `caught: ${mutatedProblems[0]}` : 'not caught',
    pass: censusMutated.census.fallbackPct !== censusControl.census.fallbackPct && mutatedProblems.length > 0,
  });

  // censusAbsentBucket (IN-01): with one height bucket absent the share is
  // not computable - it must be null (and the bucket itself null), never 0.
  const partialCensus = buildCensus({ map: {}, sidecar: {}, manifest: { counts: { heights: { measured: 5 } } } });
  cases.push({
    case: 'censusAbsentBucket/nullPct',
    expected: 'pass',
    observed: `fallbackPct ${partialCensus.census.fallbackPct}, default ${partialCensus.census.heights.default}, total ${partialCensus.census.heights.total}`,
    pass: partialCensus.census.fallbackPct === null && partialCensus.census.heights.default === null
      && partialCensus.census.heights.total === null,
  });

  // deployWorld (WR-03): only the three-world identity may deploy.
  cases.push({
    case: 'deployWorld/putrajaya',
    expected: 'pass',
    observed: String(deployWorldProblem('putrajaya_test')),
    pass: deployWorldProblem('putrajaya_test') === null,
  });
  cases.push({
    case: 'deployWorld/metro-refused',
    expected: 'pass',
    observed: String(deployWorldProblem('metro')),
    pass: typeof deployWorldProblem('metro') === 'string',
  });

  // deployIdentity (WR-02): the recorded census hash is the identity - the
  // matching world passes, a stale hash is caught, and a job without a
  // recorded hash is refused.
  const identityDir = fs.mkdtempSync(path.join(os.tmpdir(), 'handoff-identity-'));
  try {
    fs.writeFileSync(path.join(identityDir, 'map.json'), '{"name":"putrajaya_test"}\n');
    const realHash = sha256File(path.join(identityDir, 'map.json'));
    const identityArgs = { worldDir: identityDir, worldRel: 'mods/creation/overlay/maps/putrajaya_test' };
    const identityClean = deployIdentityProblems({ ...identityArgs, result: { census: { outputs: { 'map.json': realHash } } } });
    const identityStale = deployIdentityProblems({ ...identityArgs, result: { census: { outputs: { 'map.json': 'a'.repeat(64) } } } });
    const identityMissing = deployIdentityProblems({ ...identityArgs, result: null });
    cases.push({ case: 'deployIdentity/control', expected: 'pass', observed: identityClean.join('; ') || 'clean', pass: identityClean.length === 0 });
    cases.push({ case: 'deployIdentity/stale-hash', expected: 'caught', observed: identityStale[0] || 'not caught', pass: identityStale.length > 0 });
    cases.push({ case: 'deployIdentity/no-recorded-hash', expected: 'caught', observed: identityMissing[0] || 'not caught', pass: identityMissing.length > 0 });
  } finally {
    fs.rmSync(identityDir, { recursive: true, force: true });
  }

  // swapBuild (WR-10): the staged tree replaces the target; a missing staging
  // tree is refused and the target is left exactly as it was.
  const swapRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'handoff-swap-'));
  try {
    const swapTarget = path.join(swapRoot, 'target');
    const swapStaging = path.join(swapRoot, 'staging');
    fs.mkdirSync(swapTarget);
    fs.mkdirSync(swapStaging);
    fs.writeFileSync(path.join(swapTarget, 'a.txt'), 'old');
    fs.writeFileSync(path.join(swapStaging, 'a.txt'), 'new');
    const swapped = swapBuildDir(swapStaging, swapTarget);
    const replaceOk = swapped.ok === true
      && fs.readFileSync(path.join(swapTarget, 'a.txt'), 'utf8') === 'new'
      && !fs.existsSync(swapStaging);
    cases.push({ case: 'swapBuild/replace', expected: 'pass', observed: swapped.ok ? 'swapped' : swapped.error, pass: replaceOk });
    const refused = swapBuildDir(path.join(swapRoot, 'missing'), swapTarget);
    cases.push({
      case: 'swapBuild/missing-staging-keeps-target',
      expected: 'pass',
      observed: refused.ok ? 'unexpected ok' : 'refused',
      pass: refused.ok === false && fs.readFileSync(path.join(swapTarget, 'a.txt'), 'utf8') === 'new',
    });
  } finally {
    fs.rmSync(swapRoot, { recursive: true, force: true });
  }

  // indexOrder: the pure picker sorter/comparator. The control must return
  // putrajaya-first then createdAt desc (name asc tiebreak); a shuffled list
  // must fail the adjacent-pair comparator.
  const indexFixture = () => [
    { name: 'zeta', root: 'creation', createdAt: null },
    { name: 'alpha', root: 'creation', createdAt: '2099-01-01T00:00:00Z' },
    { name: 'active-pin', root: 'putrajaya', createdAt: '2026-12-06T15:04:00.949Z' },
    { name: 'bravo', root: 'creation', createdAt: '2099-01-02T00:00:00Z' },
  ];
  const orderProblems = (pins) => {
    const problems = [];
    for (let i = 1; i < pins.length; i++) {
      if (compareIndexPins(pins[i - 1], pins[i]) > 0) problems.push(`out of order: ${pins[i - 1].name} before ${pins[i].name}`);
    }
    return problems;
  };
  const ordered = orderIndexPins(indexFixture());
  const expectedOrder = ['active-pin', 'bravo', 'alpha', 'zeta'];
  const orderedProblems = orderProblems(ordered);
  const orderControlOk = ordered.map((p) => p.name).join(',') === expectedOrder.join(',') && orderedProblems.length === 0;
  cases.push({
    case: 'indexOrder/control',
    expected: 'pass',
    observed: orderControlOk ? 'clean' : `flagged: ${ordered.map((p) => p.name).join(',')} ${orderedProblems[0] || ''}`,
    pass: orderControlOk,
  });
  const shuffledProblems = orderProblems(indexFixture());
  cases.push({
    case: 'indexOrder/shuffled',
    expected: 'caught',
    observed: shuffledProblems.length ? `caught: ${shuffledProblems[0]}` : 'not caught',
    pass: shuffledProblems.length > 0,
  });
  const ok = cases.every((c) => c.pass);
  const failed = cases.filter((c) => !c.pass).map((c) => ({ check: 'selfCheck', message: `${c.case} (expected ${c.expected}): ${c.observed}` }));
  console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', mode: 'self-check', cases, failures: failed, durationMs: Date.now() - START_MS }));
  return ok ? 0 : 1;
}

// ---- section: wires visual-only -------------------------------------------
async function wiresVisualOnlySection(scratch) {
  // Section: wiresVisualOnly -- the same pin twice, with and without the flag.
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
}

// ---- section: deploy --from-world ----------------------------------------
async function deployFromWorldSection(scratch) {
  // The generated tree lives in the scratch dir, never the shared creation
  // root (IN-05): --from-world takes any contained tree, so this section has
  // no reason to mutate mods/creation.
  const CREATION_WORLD_REL = path.relative(REPO, path.join(scratch, 'from-world', 'putrajaya_test')).split(path.sep).join('/');
  const creationWorld = path.join(REPO, CREATION_WORLD_REL);
  const putrajayaSource = path.join(REPO, 'mods', 'putrajaya_test', 'overlay', 'maps', 'putrajaya_test');
  const putrajayaExtract = path.join(REPO, 'mods', 'putrajaya_test', 'extract');
  const activePath = path.join(putrajayaExtract, 'active.json');
  const activePin = readJson(activePath).pin;
  const activePinDir = path.join(putrajayaExtract, activePin);
  // The Putrajaya pointer + pin tree are the guard: byte-identical before and
  // after every command in this section.
  const pointerBefore = sha256File(activePath);
  const pinTreeBefore = treeDigest(activePinDir);
  const fileHash = (p) => (fs.existsSync(p) ? sha256File(p) : null);

  // The creation world is the override source: generate it inside the
  // scratch tree (the create flow writes the same tree with --wires).
  if (!fs.existsSync(path.join(creationWorld, 'map.json'))) {
    const gen = generate(CREATION_WORLD_REL, ['--wires']);
    expect(gen.status === 0 && !!gen.verdict && gen.verdict.ok === true, 'deployFromWorld',
      `creation world generation failed (status ${gen.status}): ${gen.verdict ? JSON.stringify(gen.verdict).slice(0, 400) : gen.stderr.slice(0, 400)}`);
  }

  const defaultBuild = path.join(scratch, 'default');
  const overBuild = path.join(scratch, 'over');
  const def = runToolkit(['deploy', 'mods/ampang', defaultBuild, '--map', 'putrajaya_test']);
  const over = runToolkit(['deploy', 'mods/ampang', overBuild, '--map', 'putrajaya_test', '--from-world', CREATION_WORLD_REL]);

  const expectedWorlds = ['ampang', 'metro', 'putrajaya_test'];
  for (const [label, r] of [['default', def], ['from-world', over]]) {
    expect(r.status === 0 && !!r.verdict && r.verdict.ok === true, 'deployFromWorld',
      `${label} deploy failed (status ${r.status}): ${r.verdict ? JSON.stringify(r.verdict).slice(0, 400) : r.stderr.slice(0, 400)}`);
    const worlds = r.verdict && Array.isArray(r.verdict.worlds) ? r.verdict.worlds : null;
    expect(!!worlds && worlds.join(',') === expectedWorlds.join(','), 'deployFromWorld',
      `${label} deploy worlds ${JSON.stringify(worlds)} (expected ${expectedWorlds.join(',')})`);
  }

  // The default tree is the Putrajaya source; the override is the creation world.
  expect(fileHash(path.join(defaultBuild, 'maps', 'putrajaya_test', 'map.json')) === fileHash(path.join(putrajayaSource, 'map.json')),
    'deployFromWorld', 'the default deploy did not ship the Putrajaya source tree (default genTree moved)');
  expect(fileHash(path.join(overBuild, 'maps', 'putrajaya_test', 'map.json')) === fileHash(path.join(creationWorld, 'map.json')),
    'deployFromWorld', '--from-world did not ship the creation world');

  // Metro is the pristine capture and ampang is the overlay world in BOTH builds.
  const captureMetroTree = treeHashes(path.join(REPO, 'captures', 'live', 'maps', 'metro'));
  for (const [label, build] of [['default', defaultBuild], ['from-world', overBuild]]) {
    for (const m of treeProblems(captureMetroTree, treeHashes(path.join(build, 'maps', 'metro')))) {
      expect(false, 'deployFromWorld', `${label} deploy metro tree differs from the pristine capture: ${m}`);
    }
    let ampangName = null;
    try { ampangName = readJson(path.join(build, 'maps', 'ampang', 'map.json')).name; } catch { ampangName = null; }
    expect(ampangName === 'ampang', 'deployFromWorld', `${label} deploy ampang tree declares name ${JSON.stringify(ampangName)}`);
  }

  // Negative: a --from-world directory without map.json fails closed, naming it.
  const emptyWorld = path.join(scratch, 'empty-world');
  fs.mkdirSync(emptyWorld, { recursive: true });
  const negBuild = path.join(scratch, 'neg');
  const neg = runToolkit(['deploy', 'mods/ampang', negBuild, '--map', 'putrajaya_test', '--from-world', emptyWorld]);
  expect(neg.status !== 0, 'deployFromWorld', `--from-world over a tree without map.json exited ${neg.status} (must fail)`);
  const negError = neg.verdict && typeof neg.verdict.error === 'string' ? neg.verdict.error : '';
  expect(negError.includes('map.json not found') && negError.includes('empty-world'), 'deployFromWorld',
    `negative deploy error ${JSON.stringify(negError)} does not name the missing tree`);
  expect(!fs.existsSync(negBuild), 'deployFromWorld', 'the negative deploy wrote a build before failing');

  // Negative: --from-world without --map putrajaya_test is refused.
  const mism = runToolkit(['deploy', 'mods/ampang', path.join(scratch, 'mism'), '--from-world', CREATION_WORLD_REL]);
  expect(mism.status !== 0 && !!mism.verdict && String(mism.verdict.error || '').includes('--from-world requires --map putrajaya_test'),
    'deployFromWorld', `--from-world without --map putrajaya_test: status ${mism.status} ${JSON.stringify(mism.verdict && mism.verdict.error)}`);

  // The guard: the Putrajaya pointer and active pin tree never moved.
  expect(sha256File(activePath) === pointerBefore, 'deployFromWorld', 'the Putrajaya active pointer changed');
  expect(treeDigest(activePinDir) === pinTreeBefore, 'deployFromWorld', 'the Putrajaya active pin tree changed');
}

// ---- section: census, summary and the deploy route -----------------------
async function censusAndDeploySection() {
  const creation = path.join(REPO, 'mods', 'creation');
  const extractRoot = path.join(creation, 'extract');
  // A unique fixture pin plus a start sweep (IN-05): a killed earlier run's
  // fake pin is removed here instead of being listed by the picker forever.
  // Only entries older than an hour are swept, so a concurrent run's live
  // fixture is never removed.
  const FIXTURE_PREFIX = 'handoff-fixture-';
  try {
    for (const name of fs.readdirSync(extractRoot)) {
      if (!name.startsWith(FIXTURE_PREFIX)) continue;
      const st = fs.statSync(path.join(extractRoot, name));
      if (Date.now() - st.mtimeMs > 60 * 60 * 1000) fs.rmSync(path.join(extractRoot, name), { recursive: true, force: true });
    }
  } catch { /* no creation root yet */ }
  const fixturePin = `${FIXTURE_PREFIX}${process.pid}-${Date.now().toString(36)}`;
  const fixtureDir = path.join(extractRoot, fixturePin);
  const worldRel = 'mods/creation/overlay/maps/putrajaya_test';
  const worldDir = path.join(REPO, worldRel);
  const putrajayaExtract = path.join(REPO, 'mods', 'putrajaya_test', 'extract');
  const activePath = path.join(putrajayaExtract, 'active.json');
  const activePin = readJson(activePath).pin;
  const activePinDir = path.join(putrajayaExtract, activePin);
  const pointerBefore = sha256File(activePath);
  const pinTreeBefore = treeDigest(activePinDir);

  fs.mkdirSync(fixtureDir, { recursive: true });
  fs.copyFileSync(path.join(activePinDir, 'manifest.json'), path.join(fixtureDir, 'manifest.json'));
  fs.copyFileSync(path.join(activePinDir, 'features.geojson'), path.join(fixtureDir, 'features.geojson'));

  const srv = await startServe({ jobs: true });
  try {
    const origin = `http://127.0.0.1:${srv.port}`;
    const postJson = (rawPath, obj) => request(srv.port, 'POST', rawPath, {
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify(obj),
    });
    const getJson = async (rawPath) => {
      const r = await request(srv.port, 'GET', rawPath);
      let json = null;
      try { json = JSON.parse(r.body); } catch { json = null; }
      return { ...r, json };
    };

    const post = await postJson('/__jobs', { kind: 'world', world: 'putrajaya_test', pin: fixturePin });
    let submitted = null;
    try { submitted = JSON.parse(post.body); } catch { submitted = null; }
    const id = submitted && typeof submitted.id === 'string' ? submitted.id : null;
    expect(post.status === 202 && id !== null, 'censusAndDeploy', `POST /__jobs → ${post.status} ${post.body.slice(0, 200)}`);

    // Before done: the summary is refused (409), an unknown id is 404.
    if (id) {
      const early = await getJson(`/__jobs/${id}/summary`);
      expect(early.status === 409 && early.json && early.json.error === 'job has no summary', 'censusAndDeploy',
        `summary before done → ${early.status} ${early.body.slice(0, 120)} (expected 409)`);
    }
    const unknownId = '00000000-0000-4000-8000-000000000000';
    const unknownSummary = await getJson(`/__jobs/${unknownId}/summary`);
    expect(unknownSummary.status === 404, 'censusAndDeploy', `summary of an unknown id → ${unknownSummary.status} (expected 404)`);

    // Poll the real job to its terminal state (the generate runs for real).
    let status = null;
    const deadline = Date.now() + 120000;
    while (id && Date.now() < deadline) {
      const s = await getJson(`/__jobs/${id}`);
      if (s.status !== 200) break;
      status = s.json;
      if (status && ['done', 'failed', 'cancelled'].includes(status.state)) break;
      await sleep(250);
    }
    expect(!!status && status.state === 'done', 'censusAndDeploy',
      `job terminal ${status && status.state}${status && status.error ? ' ' + JSON.stringify(status.error) : ''} (expected done)`);

    if (status && status.state === 'done') {
      const result = status.result;
      const map = fs.existsSync(path.join(worldDir, 'map.json')) ? readJson(path.join(worldDir, 'map.json')) : null;
      const sidecar = fs.existsSync(path.join(creation, 'overlay', 'generation-record.json')) ? readJson(path.join(creation, 'overlay', 'generation-record.json')) : null;
      const fixtureManifest = readJson(path.join(fixtureDir, 'manifest.json'));
      const h = (fixtureManifest.counts && fixtureManifest.counts.heights) || {};
      const total = (h.measured || 0) + (h.levels || 0) + (h.default || 0);
      const expectedFallback = total ? Math.round((h.default || 0) / total * 1000) / 10 : null;

      expect(!!result && result.pin === fixturePin, 'censusAndDeploy', `result.pin ${result && result.pin} != ${fixturePin}`);
      expect(!!result && result.world === 'putrajaya_test', 'censusAndDeploy', `result.world ${result && result.world}`);
      expect(!!result && !!map && result.census.fillerRects === map.fillers.length / 7, 'censusAndDeploy',
        `census.fillerRects ${result && result.census.fillerRects} != ${map ? map.fillers.length / 7 : '?'} (fillers on disk)`);
      expect(!!result && result.census.fallbackPct === expectedFallback, 'censusAndDeploy',
        `census.fallbackPct ${result && result.census.fallbackPct} != ${expectedFallback} (manifest buckets)`);
      // The census hashes must be the bytes on disk (IN-02), not the sidecar
      // read back against itself, and the manifest-derived counts must match
      // the pin the job actually consumed.
      const worldOutputs = {};
      for (const f of ['map.json', 'landuse.png', 'minimap.png']) worldOutputs[f] = sha256File(path.join(worldDir, f));
      expect(!!result && deepEqual(result.census.outputs, worldOutputs), 'censusAndDeploy',
        'census.outputs differs from the bytes on disk in the world dir');
      expect(!!sidecar && deepEqual(sidecar.outputsSha256, worldOutputs), 'censusAndDeploy',
        'the generation-record outputsSha256 differs from the bytes on disk');
      const fixtureCounts = fixtureManifest.counts || {};
      for (const [field, want] of [['buildings', fixtureCounts.buildings], ['roads', fixtureCounts.roads],
        ['water', fixtureCounts.water], ['drivable', fixtureCounts.drivableRoads]]) {
        expect(!!result && result.census[field] === want, 'censusAndDeploy',
          `census.${field} ${result && result.census[field]} != ${want} (pin manifest)`);
      }
      expect(status.outDir === worldRel, 'censusAndDeploy', `status.outDir ${status.outDir} != ${worldRel}`);

      const list = await getJson('/__jobs');
      const entry = list.json && Array.isArray(list.json.jobs) ? list.json.jobs.find((j) => j.id === id) : null;
      expect(!!entry && entry.world === 'putrajaya_test', 'censusAndDeploy', `list summary world ${entry && entry.world} (expected putrajaya_test)`);

      const summary = await getJson(`/__jobs/${id}/summary`);
      expect(summary.status === 200, 'censusAndDeploy', `summary after done → ${summary.status} ${summary.body.slice(0, 120)}`);
      if (summary.json && result) {
        expect(summary.json.id === id && summary.json.state === 'done', 'censusAndDeploy', 'summary id/state mismatch');
        expect(deepEqual({ pin: summary.json.pin, world: summary.json.world, census: summary.json.census }, result), 'censusAndDeploy',
          'summary payload differs from the status result');
      }

      // A second job (another world) makes the deploy refuse while it runs.
      const post2 = await postJson('/__jobs', { kind: 'world', world: 'metro', pin: fixturePin });
      let id2 = null;
      try { id2 = JSON.parse(post2.body).id; } catch { id2 = null; }
      expect(post2.status === 202 && !!id2, 'censusAndDeploy', `second job submit → ${post2.status} ${post2.body.slice(0, 120)}`);
      const busy = await postJson(`/__jobs/${id}/deploy`, {});
      expect(busy.status === 409, 'censusAndDeploy', `deploy while a job runs → ${busy.status} (expected 409)`);
      if (id2) {
        const cancelled = await postJson(`/__jobs/${id2}/cancel`, {});
        expect(cancelled.status === 202, 'censusAndDeploy', `cancel of the second job → ${cancelled.status}`);
        const cancelDeadline = Date.now() + 15000;
        let second = null;
        while (Date.now() < cancelDeadline) {
          second = await getJson(`/__jobs/${id2}`);
          if (second.json && second.json.state === 'cancelled') break;
          await sleep(100);
        }
        expect(!!second && !!second.json && second.json.state === 'cancelled', 'censusAndDeploy',
          `second job settled ${second && second.json && second.json.state} (expected cancelled)`);
      }

      // WR-02: the deploy identity is the job's recorded census hashes. The
      // helper accepts the real world; one byte appended to map.json is
      // refused with 409 before anything is assembled, and the original
      // bytes are restored for the successful deploy below.
      const identityClean = deployIdentityProblems({ worldDir, worldRel, result });
      expect(identityClean.length === 0, 'censusAndDeploy', `deploy identity flagged the real world: ${identityClean.join('; ')}`);
      const mapPath = path.join(worldDir, 'map.json');
      const mapBytes = fs.readFileSync(mapPath);
      fs.writeFileSync(mapPath, Buffer.concat([mapBytes, Buffer.from('\n')]));
      const staleDeploy = await postJson(`/__jobs/${id}/deploy`, {});
      fs.writeFileSync(mapPath, mapBytes);
      expect(staleDeploy.status === 409, 'censusAndDeploy', `deploy of an overwritten world → ${staleDeploy.status} (expected 409)`);
      let staleBody = null;
      try { staleBody = JSON.parse(staleDeploy.body); } catch { staleBody = null; }
      expect(!!staleBody && String(staleBody.error).includes('no longer matches this job'), 'censusAndDeploy',
        `mismatch refusal ${staleBody && staleBody.error} must name the mismatch`);

      const dep = await postJson(`/__jobs/${id}/deploy`, {});
      let depBody = null;
      try { depBody = JSON.parse(dep.body); } catch { depBody = null; }
      expect(dep.status === 200 && !!depBody && depBody.ok === true, 'censusAndDeploy', `deploy → ${dep.status} ${dep.body.slice(0, 200)}`);
      expect(!!depBody && depBody.build === 'builds/creation', 'censusAndDeploy', `deploy build ${depBody && depBody.build}`);
      expect(!!depBody && Array.isArray(depBody.worlds) && depBody.worlds.join(',') === 'ampang,metro,putrajaya_test', 'censusAndDeploy',
        `deploy worlds ${depBody && JSON.stringify(depBody.worlds)}`);
      expect(!!depBody && typeof depBody.entry === 'string' && /^\/assets\/index-[^/]+\.js$/.test(depBody.entry), 'censusAndDeploy',
        `deploy entry ${depBody && depBody.entry}`);

      const build = path.join(REPO, 'builds', 'creation');
      const metroMap = path.join(build, 'maps', 'metro', 'map.json');
      const captureMetro = path.join(REPO, 'captures', 'live', 'maps', 'metro', 'map.json');
      expect(fs.existsSync(metroMap) && sha256File(metroMap) === sha256File(captureMetro), 'censusAndDeploy',
        'builds/creation/maps/metro/map.json is not the pristine capture');
      let ampangName = null;
      try { ampangName = readJson(path.join(build, 'maps', 'ampang', 'map.json')).name; } catch { ampangName = null; }
      expect(ampangName === 'ampang', 'censusAndDeploy', `builds/creation ampang tree declares ${JSON.stringify(ampangName)}`);
      const builtWorld = path.join(build, 'maps', 'putrajaya_test', 'map.json');
      expect(fs.existsSync(builtWorld) && sha256File(builtWorld) === sha256File(path.join(worldDir, 'map.json')), 'censusAndDeploy',
        'builds/creation/maps/putrajaya_test/map.json is not the job world (a default-tree deploy would fail this)');

      // IN-07: the deploy state is part of the status payload, so a reload
      // restores the Deployed state instead of re-offering Deploy.
      const depStatus = await getJson(`/__jobs/${id}`);
      expect(depStatus.status === 200 && !!depStatus.json && depStatus.json.deployState === 'deployed', 'censusAndDeploy',
        `status deployState after deploy: ${depStatus.json && depStatus.json.deployState} (expected deployed)`);

      const dep2 = await postJson(`/__jobs/${id}/deploy`, {});
      expect(dep2.status === 409, 'censusAndDeploy', `second deploy → ${dep2.status} (expected 409)`);
      const badBody = await postJson(`/__jobs/${id}/deploy`, { x: 1 });
      expect(badBody.status === 400, 'censusAndDeploy', `deploy with a non-empty body → ${badBody.status} (expected 400)`);
      const unknownDeploy = await postJson(`/__jobs/${unknownId}/deploy`, {});
      expect(unknownDeploy.status === 404, 'censusAndDeploy', `deploy of an unknown id → ${unknownDeploy.status} (expected 404)`);
    }
  } finally {
    await srv.close();
    fs.rmSync(fixtureDir, { recursive: true, force: true });
    expect(sha256File(activePath) === pointerBefore, 'censusAndDeploy', 'the Putrajaya active pointer changed');
    expect(treeDigest(activePinDir) === pinTreeBefore, 'censusAndDeploy', 'the Putrajaya active pin tree changed');
  }
}

// ---- section: the creation index -----------------------------------------
async function creationIndexSection() {
  const creationExtract = path.join(REPO, 'mods', 'creation', 'extract');
  const putrajayaExtract = path.join(REPO, 'mods', 'putrajaya_test', 'extract');
  const activePin = readJson(path.join(putrajayaExtract, 'active.json')).pin;
  const pinA = '2099-01-01T000000Z__test-a';
  const pinB = '2099-01-02T000000Z__test-b';
  const hostile = 'bad$pin';
  const synthetic = [pinA, pinB, hostile];
  const writePin = (name, fetchedAt) => {
    const dir = path.join(creationExtract, name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ fetchedAt, counts: { buildings: 2, roads: 1, water: 0 } }) + '\n');
    fs.writeFileSync(path.join(dir, 'features.geojson'), JSON.stringify({ type: 'FeatureCollection', features: [] }) + '\n');
  };
  writePin(pinA, '2099-01-01T00:00:00.000Z');
  writePin(pinB, '2099-01-02T00:00:00.000Z');
  writePin(hostile, '2099-01-03T00:00:00.000Z'); // fails the pin grammar: must never be listed

  const srv = await startServe({ jobs: false });
  try {
    const r = await request(srv.port, 'GET', '/__creation/index.json');
    let body = null;
    try { body = JSON.parse(r.body); } catch { body = null; }
    expect(r.status === 200, 'creationIndex', `GET /__creation/index.json → ${r.status}`);
    // IN-06: the index is read-only - any other method is a 405, not a JSON answer.
    const postIndex = await request(srv.port, 'POST', '/__creation/index.json');
    expect(postIndex.status === 405, 'creationIndex', `POST /__creation/index.json → ${postIndex.status} (expected 405)`);
    expect(String(postIndex.headers.allow || '').includes('GET'), 'creationIndex',
      `405 must name Allow: GET, HEAD (got ${postIndex.headers.allow})`);
    expect(!!body && body.ok === true, 'creationIndex', `index ok ${body && body.ok}`);
    expect(!!body && !!body.active && body.active.pin === activePin, 'creationIndex', `active.pin ${body && body.active && body.active.pin} != ${activePin}`);
    expect(!!body && Array.isArray(body.pins) && body.pins.length > 0 && body.pins[0].name === activePin && body.pins[0].root === 'putrajaya',
      'creationIndex', `pins[0] ${body && body.pins && JSON.stringify(body.pins[0])} (expected the Putrajaya active pin)`);
    const names = body && Array.isArray(body.pins) ? body.pins.map((p) => p.name) : [];
    const ia = names.indexOf(pinA);
    const ib = names.indexOf(pinB);
    expect(ia >= 0 && ib >= 0 && ib < ia, 'creationIndex', `creation order: ${pinB} at ${ib} must precede ${pinA} at ${ia}`);
    expect(!names.includes(hostile), 'creationIndex', `hostile pin ${hostile} was listed`);
    for (const p of (body && body.pins) || []) {
      expect(p.root === 'putrajaya' || p.root === 'creation', 'creationIndex', `entry root ${JSON.stringify(p.root)}`);
      const c = p.counts;
      expect(c === null || (typeof c === 'object' && ['buildings', 'roads', 'water'].every((k) => c[k] === null || typeof c[k] === 'number')),
        'creationIndex', `entry counts ${JSON.stringify(c)} (numbers or null)`);
    }
    expect(String(r.headers['content-type'] || '').startsWith('application/json'), 'creationIndex', `content-type ${r.headers['content-type']}`);
    expect(r.headers['cache-control'] === 'no-store', 'creationIndex', `cache-control ${r.headers['cache-control']}`);

    // The existing mount allowlist is unchanged: a pin's features serve, its
    // manifest does not.
    const features = await request(srv.port, 'GET', `/__creation/${pinA}/features.geojson`);
    expect(features.status === 200, 'creationIndex', `/__creation/${pinA}/features.geojson → ${features.status} (mount changed?)`);
    const manifest = await request(srv.port, 'GET', `/__creation/${pinA}/manifest.json`);
    expect(manifest.status === 404, 'creationIndex', `/__creation/${pinA}/manifest.json → ${manifest.status} (allowlist changed?)`);
  } finally {
    await srv.close();
    for (const n of synthetic) fs.rmSync(path.join(creationExtract, n), { recursive: true, force: true });
  }
}

// Run one section, recording it even when it throws, and mark it in `checks`.
async function runSection(name, fn) {
  const before = failures.length;
  try {
    await fn();
  } catch (e) {
    expect(false, name, `threw: ${e && e.message ? e.message : e}`);
  }
  mark(name, before);
}

async function main() {
  if (SELF_CHECK) return selfCheckSection();
  let scratch = null;
  try {
    fs.mkdirSync(path.join(REPO, 'builds'), { recursive: true });
    scratch = fs.mkdtempSync(path.join(REPO, 'builds', '.handoff-check-'));
    await runSection('wiresVisualOnly', () => wiresVisualOnlySection(scratch));
    await runSection('deployFromWorld', () => deployFromWorldSection(scratch));
    await runSection('censusAndDeploy', () => censusAndDeploySection());
    await runSection('creationIndex', () => creationIndexSection());
  } finally {
    if (scratch) fs.rmSync(scratch, { recursive: true, force: true });
  }

  const ok = failures.length === 0;
  console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', mode: 'run', checks, failures, durationMs: Date.now() - START_MS }));
  return ok ? 0 : 1;
}

main().then((code) => { process.exitCode = code; }, (e) => { console.error('HARNESS ERROR:', e); process.exitCode = 2; });
