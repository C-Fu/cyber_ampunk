// LANDMARK-06, pack-time proof: the landmark name gate in `toolkit pack` can actually fail.
// Copies mods/ampang to a temp dir, packs the good copy (must succeed - the gate is not just
// always-red), then applies three mutants to fresh copies and requires each to fail for the
// INTENDED reason, naming the broken landmark:
//   (a) drop twr_lrt_cahaya from kit.json towers[]        -> "landmark name resolution failed", naming it
//   (b) rename twr_kl_tower in kit.json only (map untouched) -> same, naming twr_kl_tower
//   (c) strip _MATID from twr_saloma_link's primitives in kit.glb -> a matid failure for it
// Usage: node tools/check-landmark-pack.js [--json]
// Exit codes: 0 all four cases behave, 1 a case behaved wrongly, 2 harness error.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const REPO = path.resolve(__dirname, '..');
const MOD = path.join(REPO, 'mods', 'ampang');

function copyMod(dest) {
  fs.cpSync(MOD, dest, { recursive: true });
  return dest;
}

// Run pack on a copy and read its one-line JSON verdict.
function runPack(modDir) {
  try {
    const out = execFileSync(process.execPath, [path.join(REPO, 'toolkit', 'index.js'), 'pack', modDir], { cwd: REPO, encoding: 'utf8', stdio: 'pipe' });
    const line = out.split(/\r?\n/).filter(Boolean).pop();
    return { exit: 0, json: JSON.parse(line) };
  } catch (e) {
    const out = String((e.stdout || '') + (e.stderr || ''));
    const line = out.split(/\r?\n/).filter((l) => l.startsWith('{')).pop() || '';
    let json = null;
    try { json = JSON.parse(line); } catch { /* keep null */ }
    return { exit: e.status === undefined ? 2 : e.status, json };
  }
}

const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const writeJson = (f, j) => fs.writeFileSync(f, JSON.stringify(j));

// Rewrite a GLB's JSON chunk (the BIN chunk is byte-copied). The JSON chunk is 4-byte padded
// with spaces; the header lengths are recomputed.
function rewriteGlbJson(file, mutate) {
  const b = fs.readFileSync(file);
  const jsonLen = b.readUInt32LE(12);
  const json = JSON.parse(b.slice(20, 20 + jsonLen).toString('utf8'));
  const rest = b.slice(20 + jsonLen);
  mutate(json);
  let text = Buffer.from(JSON.stringify(json), 'utf8');
  while (text.length % 4) text = Buffer.concat([text, Buffer.from(' ')]);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0); // 'glTF'
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(20 + text.length + rest.length, 8);
  head.writeUInt32LE(text.length, 12);
  head.writeUInt32LE(0x4e4f534a, 16); // 'JSON'
  fs.writeFileSync(file, Buffer.concat([head, text, rest]));
}

function main() {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-pack-'));
  const cases = [];
  const kitJson = (dir) => path.join(dir, 'overlay', 'models', 'game', 'city', 'kit.json');
  const kitGlb = (dir) => path.join(dir, 'overlay', 'models', 'game', 'city', 'kit.glb');

  // good
  {
    const dir = copyMod(path.join(tmpRoot, 'good'));
    const r = runPack(dir);
    const rows = r.json && r.json.landmarkRows;
    cases.push({ name: 'good', pass: r.exit === 0 && Boolean(r.json && r.json.ok) && rows >= 9, exit: r.exit, landmarkRows: rows || 0, want: 'packs' });
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // (a) drop a station from kit.json towers[]
  {
    const dir = copyMod(path.join(tmpRoot, 'drop-station'));
    const kit = readJson(kitJson(dir));
    kit.towers = kit.towers.filter((t) => t.name !== 'twr_lrt_cahaya');
    writeJson(kitJson(dir), kit);
    const r = runPack(dir);
    const fs2 = (r.json && r.json.failures) || [];
    const named = fs2.some((f) => f.name === 'twr_lrt_cahaya' && f.check === 'tower');
    cases.push({ name: 'drop-station', pass: r.exit === 1 && Boolean(r.json) && r.json.error === 'landmark name resolution failed' && named, exit: r.exit, failures: fs2.map((f) => `${f.name}:${f.check}`), want: 'exit 1, landmark name resolution failed, naming twr_lrt_cahaya' });
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // (b) rename a tower in kit.json only
  {
    const dir = copyMod(path.join(tmpRoot, 'rename-tower'));
    const kit = readJson(kitJson(dir));
    const t = kit.towers.find((x) => x.name === 'twr_kl_tower');
    t.name = 'twr_kl_tower_x';
    writeJson(kitJson(dir), kit);
    const r = runPack(dir);
    const fs2 = (r.json && r.json.failures) || [];
    const named = fs2.some((f) => f.name === 'twr_kl_tower' && (f.check === 'tower' || f.check === 'mapAsset'));
    cases.push({ name: 'rename-tower', pass: r.exit === 1 && Boolean(r.json) && r.json.error === 'landmark name resolution failed' && named, exit: r.exit, failures: fs2.map((f) => `${f.name}:${f.check}`), want: 'exit 1, landmark name resolution failed, naming twr_kl_tower' });
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // (c) strip _MATID from one landmark mesh's primitives
  {
    const dir = copyMod(path.join(tmpRoot, 'strip-matid'));
    rewriteGlbJson(kitGlb(dir), (j) => {
      const node = j.nodes.find((n) => n.name === 'twr_saloma_link');
      for (const p of j.meshes[node.mesh].primitives) delete p.attributes._MATID;
    });
    const r = runPack(dir);
    const fs2 = (r.json && r.json.failures) || [];
    const named = fs2.some((f) => f.name === 'twr_saloma_link' && f.check === 'matid');
    cases.push({ name: 'strip-matid', pass: r.exit === 1 && Boolean(r.json) && r.json.error === 'landmark name resolution failed' && named, exit: r.exit, failures: fs2.map((f) => `${f.name}:${f.check}`), want: 'exit 1, landmark name resolution failed, matid failure for twr_saloma_link' });
    fs.rmSync(dir, { recursive: true, force: true });
  }

  fs.rmSync(tmpRoot, { recursive: true, force: true });
  const ok = cases.every((c) => c.pass);
  const out = { ok, verdict: ok ? 'PASS' : 'FAIL', cases };
  if (process.argv.includes('--json')) console.log(JSON.stringify(out));
  else console.log(`${out.verdict} ${cases.map((c) => `${c.name}:${c.pass ? 'pass' : 'FAIL'}(${c.exit})`).join(' ')}`);
  return ok ? 0 : 1;
}

try {
  process.exitCode = main();
} catch (e) {
  console.error('HARNESS ERROR:', e);
  process.exitCode = 2;
}
