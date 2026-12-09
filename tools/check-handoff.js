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
// Usage: node tools/check-handoff.js [--self-check]
//   --self-check feeds captured fixtures (in memory, no generation) to the SAME
//   predicates the run sections use: wiresProblems (control clean; five
//   mutations - road-moved, wires-empty, wire-y, sidecar-count, png-hash - each
//   caught) and treeProblems (control clean; a mutated metro hash caught). A
//   predicate that always returned [] would fail road-moved / the tree mutation.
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
  const CREATION_WORLD_REL = 'mods/creation/overlay/maps/putrajaya_test';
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

  // The creation world is the override source: generate it when absent (the
  // create flow writes the same tree with --wires).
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
  } finally {
    if (scratch) fs.rmSync(scratch, { recursive: true, force: true });
  }

  const ok = failures.length === 0;
  console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', mode: 'run', checks, failures, durationMs: Date.now() - START_MS }));
  return ok ? 0 : 1;
}

main().then((code) => { process.exitCode = code; }, (e) => { console.error('HARNESS ERROR:', e); process.exitCode = 2; });
