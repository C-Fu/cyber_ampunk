// toolkit deploy: copy the pristine capture into a generated build directory and
// apply a mod overlay on top (CLI-04). The capture is READ-ONLY in this flow.
//
// Routed-tree contract (Phase 10, D-16): the produced build must carry BOTH world
// trees — maps/metro/ and maps/ampang/ — because the static title shell offers both
// cards in one build. `--map <w>` is the build's *default world intent*, recorded in
// <build>/mod-manifest.json; it never renames or deletes a tree. The serve side is
// stateless and path-only, so the bundle's own `/maps/<world>/…` requests resolve
// directly against these directories.
const fs = require('node:fs');
const path = require('node:path');
const { log } = require('./output.js');

const CAPTURE = 'captures/live';
const WORLDS = ['metro', 'ampang'];

function walkFiles(dir, base, acc) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walkFiles(full, base, acc);
    else if (e.isFile()) acc.push({ full, rel: path.relative(base, full).split(path.sep).join('/') });
  }
  return acc;
}

function applyOverlay(modDir, buildDir) {
  const overlayDir = path.join(modDir, 'overlay');
  if (!fs.existsSync(overlayDir)) {
    return { ok: false, error: `no overlay/ directory in ${modDir}` };
  }
  const applied = [];
  for (const f of walkFiles(overlayDir, overlayDir, [])) {
    if (f.rel.includes('..') || path.isAbsolute(f.rel)) {
      return { ok: false, error: `unsafe overlay path: ${f.rel}` };
    }
    const target = path.join(buildDir, f.rel);
    const resolved = path.resolve(target);
    if (!resolved.startsWith(path.resolve(buildDir) + path.sep)) {
      return { ok: false, error: `overlay path escapes build dir: ${f.rel}` };
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(f.full, target);
    applied.push(f.rel);
  }
  return { ok: true, applied };
}

// The boot loader pins the hashed bundle path in one attribute (D-18). Deploy keeps
// failing loudly if the bundle hash moves and nobody updates the overlay page.
function checkEntry(buildDir) {
  const htmlPath = path.join(buildDir, 'index.html');
  let html;
  try {
    html = fs.readFileSync(htmlPath, 'utf8');
  } catch {
    return { ok: false, error: 'build has no index.html' };
  }
  const m = html.match(/data-entry="([^"]+)"/);
  if (!m) return { ok: false, error: 'index.html has no data-entry (boot loader attribute)' };
  const entry = m[1];
  // Contain the entry under the build dir (WR-06): a tampered overlay carrying
  // data-entry="/../package.json" (or a backslash variant) must not certify as a
  // valid boot entry just because that file exists somewhere on disk.
  const buildRoot = path.resolve(buildDir);
  const onDisk = path.resolve(buildRoot, entry.replace(/^[\/\\]+/, ''));
  const withinBuild = (x) => x === buildRoot || x.toLowerCase().startsWith(buildRoot.toLowerCase() + path.sep);
  if (!withinBuild(onDisk)) {
    return { ok: false, error: 'data-entry escapes the build dir: ' + entry };
  }
  if (!fs.existsSync(onDisk)) {
    return { ok: false, error: 'data-entry points at a missing asset: ' + entry };
  }
  return { ok: true, entry };
}

function deploy(modDir, buildDir, opts = {}) {
  if (!fs.existsSync(modDir)) return { ok: false, error: `mod dir not found: ${modDir}` };
  if (!fs.existsSync(CAPTURE)) return { ok: false, error: `capture not found: ${CAPTURE}` };
  if (!fs.existsSync(path.join(modDir, 'mod.json'))) {
    return { ok: false, error: `mod.json not found in ${modDir}` };
  }
  if (opts.map !== undefined && !WORLDS.includes(opts.map)) {
    return { ok: false, error: `unknown --map: ${opts.map} (only metro|ampang)` };
  }
  fs.rmSync(buildDir, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(path.resolve(buildDir)), { recursive: true });
  fs.cpSync(CAPTURE, buildDir, { recursive: true });
  const result = applyOverlay(modDir, buildDir);
  if (!result.ok) return { ok: false, build: buildDir, error: result.error };

  // Routed-tree check: the title shell's two cards both need their tree.
  const missing = WORLDS.filter((w) => !fs.existsSync(path.join(buildDir, 'maps', w, 'map.json')));
  if (missing.length) {
    return {
      ok: false,
      build: buildDir,
      error: `build is missing maps/<world>/map.json for ${missing.join(', ')} — the title shell needs both worlds`,
    };
  }

  const entryCheck = checkEntry(buildDir);
  if (!entryCheck.ok) return { ok: false, build: buildDir, error: entryCheck.error };
  const entry = entryCheck.entry;

  let modName = path.basename(modDir);
  try { modName = JSON.parse(fs.readFileSync(path.join(modDir, 'mod.json'), 'utf8')).name || modName; } catch {}
  const buildDefaultMap = opts.map || 'metro';
  const manifest = {
    mod: modName,
    buildDefaultMap,
    maps: { metro: 'maps/metro', ampang: 'maps/ampang' },
    entry,
    deployedAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(buildDir, 'mod-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  log(`[deploy] routed trees ok; default world ${buildDefaultMap}; entry ${entry}`);

  return {
    ok: true,
    build: buildDir,
    copiedFiles: walkFiles(buildDir, buildDir, []).length,
    appliedFiles: result.applied,
    entry,
    buildDefaultMap,
    manifest: 'mod-manifest.json',
  };
}

module.exports = { deploy, walkFiles };
