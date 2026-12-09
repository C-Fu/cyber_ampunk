// toolkit deploy: copy the pristine capture into a generated build directory and
// apply a mod overlay on top (CLI-04). The capture is READ-ONLY in this flow.
//
// Build kinds (Phase 11 D-10/D-14):
//   deploy <mod> <dir>                      — capture + overlay, world(s) as the
//                                             overlay leaves them (the capture's
//                                             metro); no world is invented.
//   deploy <mod> <dir> --map ampang         — Ampang base: capture assets, the
//                                             mod's maps/ REPLACED wholesale (one
//                                             world: ampang), shell on top.
//   deploy --pristine [--from src] <dir>    — verbatim capture (builds/metro).
//   deploy --shell <dir>                    — capture + overlay index.html only,
//                                             the title-only build for VER-01.
//   deploy --ampang <dir>                   — alias of `deploy mods/ampang <dir>
//                                             --map ampang`.
// The serve side is stateless and path-only, so the bundle's own
// `/maps/<world>/…` requests resolve directly against these directories.
const fs = require('node:fs');
const path = require('node:path');
const { log } = require('./output.js');

const CAPTURE = 'captures/live';
const { WORLDS } = require('./worlds.js');

function walkFiles(dir, base, acc) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walkFiles(full, base, acc);
    else if (e.isFile()) acc.push({ full, rel: path.relative(base, full).split(path.sep).join('/') });
  }
  return acc;
}

function deployDirectory(sourceDir, overlayDir, buildDir, opts = {}) {
  // `opts.noClean`: apply the overlay ON TOP of an existing build (the capture
  // copy already written by an earlier step) instead of wiping it first.
  if (!opts.noClean) {
    fs.rmSync(buildDir, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(path.resolve(buildDir)), { recursive: true });
    fs.cpSync(sourceDir, buildDir, { recursive: true });
  }
  if (overlayDir === null || overlayDir === undefined) {
    return { ok: true, copiedFiles: walkFiles(buildDir, buildDir, []).length, appliedFiles: [] };
  }
  const skipTop = new Set(opts.skipTop || []);
  const applied = [];
  if (!fs.existsSync(overlayDir)) return { ok: false, error: `no overlay directory: ${overlayDir}` };
  for (const f of walkFiles(overlayDir, overlayDir, [])) {
    if (f.rel.includes('..') || path.isAbsolute(f.rel)) {
      return { ok: false, error: `unsafe overlay path: ${f.rel}` };
    }
    if (skipTop.has(f.rel.split('/')[0])) continue;
    const target = path.join(buildDir, f.rel);
    const resolved = path.resolve(target);
    if (!resolved.startsWith(path.resolve(buildDir) + path.sep)) {
      return { ok: false, error: `overlay path escapes build dir: ${f.rel}` };
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(f.full, target);
    applied.push(f.rel);
  }
  return { ok: true, copiedFiles: walkFiles(buildDir, buildDir, []).length, appliedFiles: applied };
}

// The bundle path as pinned on disk (or null when the overlay carries no entry).
function readEntry(buildDir) {
  try {
    const m = fs.readFileSync(path.join(buildDir, 'index.html'), 'utf8').match(/data-entry="([^"]+)"/);
    return m ? m[1] : null;
  } catch { return null; }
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
  // WR-03: reject an unknown --map FIRST. It is a bad argument regardless of the
  // filesystem state, so the error must name the map, not a missing capture.
  if (opts.map !== undefined && !WORLDS.includes(opts.map)) {
    return { ok: false, error: `unknown --map: ${opts.map} (only ${WORLDS.join('|')})` };
  }
  // Three-world assembly (16-04, replaces the 16-01 interim guard): the
  // putrajaya_test build carries ALL THREE trees, with metro sourced from the
  // pristine capture — never from the overlay (see deployThreeWorld).
  // `opts.fromWorld` (CLI --from-world) overrides only the generated tree;
  // `opts.captureDir` pins the capture when the caller is cwd-independent.
  if (opts.map === 'putrajaya_test') {
    return deployThreeWorld(modDir, buildDir, { genTree: opts.fromWorld, captureDir: opts.captureDir });
  }
  if (!fs.existsSync(modDir)) return { ok: false, error: `mod dir not found: ${modDir}` };
  if (!fs.existsSync(CAPTURE)) return { ok: false, error: `capture not found: ${CAPTURE}` };
  if (!fs.existsSync(path.join(modDir, 'mod.json'))) {
    return { ok: false, error: `mod.json not found in ${modDir}` };
  }

  // `--map ampang` produces the Ampang base (one world, replaced wholesale).
  if (opts.map === 'ampang') return deployAmpangBase(modDir, buildDir);

  // Without `--map` the build keeps the capture's own world (metro) and the mod
  // overlay sits on top, EXCEPT `maps/` — a mod that ships a world of its own
  // (ampang) replaces the worlds wholesale there too, with the same URL/name
  // integrity check. Module-scope code, shaders, data and the shell are merged.
  const overlayDir = path.join(modDir, 'overlay');
  const modMaps = path.join(overlayDir, 'maps');
  let modWorlds = [];
  if (fs.existsSync(modMaps)) {
    modWorlds = fs.readdirSync(modMaps, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
    // A world directory must carry its map.json (a bare directory would be a 404
    // world at a whitelisted URL).
    for (const w of modWorlds) {
      if (!fs.existsSync(path.join(modMaps, w, 'map.json'))) {
        return { ok: false, error: `${modMaps}/${w} has no map.json — a world directory must carry its map` };
      }
    }
  }
  const source = modWorlds.length ? { source: CAPTURE, replaceMapsFrom: modMaps } : { source: CAPTURE };
  let copy;
  if (source.replaceMapsFrom) {
    // Capture first, then the mod's worlds replace the capture's maps/ wholesale.
    copy = deployDirectory(source.source, null, buildDir);
    if (copy.ok) {
      fs.rmSync(path.join(buildDir, 'maps'), { recursive: true, force: true });
      fs.cpSync(source.replaceMapsFrom, path.join(buildDir, 'maps'), { recursive: true });
    }
  } else {
    copy = deployDirectory(source.source, null, buildDir);
  }
  if (!copy.ok) return { ok: false, build: buildDir, error: copy.error };
  const rest = deployDirectory(overlayDir, overlayDir, buildDir, source.replaceMapsFrom ? { skipTop: ['maps'] } : {});
  if (!rest.ok) return { ok: false, build: buildDir, error: rest.error };
  copy.appliedFiles = rest.appliedFiles;
  const applied = copy.appliedFiles;

  const entryCheck = checkEntry(buildDir);
  if (!entryCheck.ok) return { ok: false, build: buildDir, error: entryCheck.error };
  const entry = entryCheck.entry;

  const maps = fs.readdirSync(path.join(buildDir, 'maps'), { withFileTypes: true })
    .filter((e) => e.isDirectory()).map((e) => e.name).sort();
  let modName = path.basename(modDir);
  try { modName = JSON.parse(fs.readFileSync(path.join(modDir, 'mod.json'), 'utf8')).name || modName; } catch {}
  // IN-05: derive the default world from the worlds actually shipped. The capture
  // default is metro; prefer it only when present. Otherwise fall back to `--map`
  // when it names a shipped world, then to the first shipped world (null only if a
  // build genuinely has no maps). A mod shipping ONLY overlay/maps/ampang must not
  // advertise a default world (metro) that the build does not contain.
  const buildDefaultMap = maps.includes('metro')
    ? 'metro'
    : (opts.map && maps.includes(opts.map) ? opts.map : (maps[0] || null));
  const manifest = {
    mod: modName,
    buildDefaultMap,
    worlds: maps,
    entry,
    deployedAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(buildDir, 'mod-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  log(`[deploy] overlay applied; worlds ${maps.join(', ')}; entry ${entry}`);

  return {
    ok: true,
    build: buildDir,
    worlds: maps,
    copiedFiles: walkFiles(buildDir, buildDir, []).length,
    appliedFiles: applied,
    entry,
    buildDefaultMap,
    manifest: 'mod-manifest.json',
  };
}

// Capture-only copy with an overlay, but NO mod.json requirement, NO routed-tree
// requirement and NO mod manifest: the title-only build for the title scenario
// (Phase 11 D-14). It is a copy of the SHELL directory (`mods/ampang/overlay`),
// whose `data-entry` pins a hashed bundle that this build does not ship — so the
// title cards render, and NOTHING of the city (map/kit/GPU/bundle) may be fetched
// before the pick. `?map=` still names a world in the URL, but no world tree
// is needed to prove the zero-3D gate.
function deployShell(dir, buildDir) {
  if (!buildDir) return { ok: false, shell: true, error: 'usage: deploy --shell <build-dir> [--from <shell-dir>]' };
  if (!fs.existsSync(CAPTURE)) return { ok: false, shell: true, error: `capture not found: ${CAPTURE}` };
  if (!fs.existsSync(dir)) return { ok: false, shell: true, error: `source not found: ${dir}` };
  const dirReal = path.resolve(fs.realpathSync.native(dir));
  const buildReal = path.resolve(buildDir);
  if (dirReal.toLowerCase() === buildReal.toLowerCase()) {
    return { ok: false, shell: true, error: `refusing to deploy onto the source itself (${buildDir})` };
  }
  // Capture (all lazy chunks, decoders, worklets) + the overlay's shell files.
  // The overlay's `maps/` is NOT copied: a title-only build ships one (capture)
  // world tree — the shell must not have any preloaded world to reach for.
  const copy = deployDirectory(CAPTURE, null, buildDir);
  if (!copy.ok) return { ok: false, shell: true, error: copy.error };
  // Keep the capture's own world tree; apply the overlay's shell files on top.
  const overlay = deployDirectory(CAPTURE, dir, buildDir, { skipTop: ['maps'], noClean: true });
  if (!overlay.ok) return { ok: false, shell: true, error: overlay.error };
  let html = '';
  try { html = fs.readFileSync(path.join(buildDir, 'index.html'), 'utf8'); } catch {}
  const hasTitleShell = /id="title-shell"/.test(html);
  if (!hasTitleShell) {
    return { ok: false, shell: true, build: buildDir, error: `${dir}/index.html has no #title-shell — not a shell build` };
  }
  const entryMatch = html.match(/data-entry="([^"]+)"/);
  const mapsDir = path.join(buildDir, 'maps');
  const maps = fs.existsSync(mapsDir)
    ? fs.readdirSync(mapsDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()
    : [];
  const manifest = {
    kind: 'shell-only',
    source: dir.split(path.sep).join('/'),
    entry: entryMatch ? entryMatch[1] : null,
    maps,
    deployedAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(buildDir, 'mod-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  log(`[deploy] shell-only build: #title-shell present; maps ${maps.length ? maps.join(', ') : '(none)'}`);
  return {
    ok: true,
    build: buildDir,
    shell: true,
    source: dir,
    copiedFiles: copy.copiedFiles,
    hasTitleShell,
    entry: manifest.entry,
    maps,
    manifest: 'mod-manifest.json',
  };
}

// The `ampang` visual base: the raw capture (all assets the mod expects) with the
// MOD'S maps/ replaced wholesale — no leftover `maps/metro` tree carrying a second
// (metro) world. This is what `builds/ampang` is: one world, named ampang, title
// shell on top, entry rewritten to the mod's bundle. Routing the same map to both
// trees (the old deploy) meant a "metro" pick in the Ampang build was an Ampang
// map under a metro URL — a second world that does not exist in the mod.
function deployAmpangBase(modDir, buildDir) {
  if (!fs.existsSync(modDir)) return { ok: false, error: `mod dir not found: ${modDir}` };
  if (!fs.existsSync(CAPTURE)) return { ok: false, error: `capture not found: ${CAPTURE}` };
  if (!fs.existsSync(path.join(modDir, 'mod.json'))) return { ok: false, error: `mod.json not found in ${modDir}` };
  const overlayDir = path.join(modDir, 'overlay');
  const modMaps = path.join(overlayDir, 'maps');
  const overlayWorlds = fs.existsSync(modMaps)
    ? fs.readdirSync(modMaps, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)
    : [];
  for (const w of overlayWorlds) {
    const probe = path.join(modMaps, w, 'map.json');
    if (!fs.existsSync(probe)) {
      return { ok: false, error: `${modMaps}/${w} has no map.json — a world directory must carry its map` };
    }
  }
  // URL/name integrity for the world this build serves as its default: the
  // ampang tree must declare itself ampang (a mislabelled default would be
  // caught by the deploy gate before the build ever boots).
  const ampangMap = path.join(modMaps, 'ampang', 'map.json');
  if (!fs.existsSync(ampangMap)) {
    return { ok: false, error: `${ampangMap} not found — an Ampang build needs the Ampang world` };
  }
  let ampangName = null;
  try { ampangName = JSON.parse(fs.readFileSync(ampangMap, 'utf8')).name; } catch {}
  if (ampangName !== 'ampang') {
    return { ok: false, error: `${ampangMap} declares name "${ampangName}", not "ampang" — the Ampang build must serve the Ampang world` };
  }
  if (overlayWorlds.length === 0) {
    return { ok: false, error: `${modDir}/overlay/maps has no world directory (${modDir} → --map ampang needs maps/ampang)` };
  }

  const copy = deployDirectory(CAPTURE, null, buildDir);
  if (!copy.ok) return { ok: false, build: buildDir, error: copy.error };

  // 1. Replace the worlds wholesale (request-path resolution needs exactly the
  //    worlds this build ships — nothing more, nothing stale).
  fs.rmSync(path.join(buildDir, 'maps'), { recursive: true, force: true });
  fs.cpSync(modMaps, path.join(buildDir, 'maps'), { recursive: true });

  // 2. Overlay everything else (shell, assets, models, title art) on top.
  const rest = deployDirectory(overlayDir, overlayDir, buildDir, { skipTop: ['maps'], noClean: true });
  if (!rest.ok) return { ok: false, build: buildDir, error: rest.error };

  const entryCheck = checkEntry(buildDir);
  if (!entryCheck.ok) return { ok: false, build: buildDir, error: entryCheck.error };
  const maps = fs.readdirSync(path.join(buildDir, 'maps'), { withFileTypes: true })
    .filter((e) => e.isDirectory()).map((e) => e.name).sort();
  return finishAmpangBuild(modDir, buildDir, rest.appliedFiles, copy.copiedFiles, entryCheck.entry, maps);
}

function finishAmpangBuild(modDir, buildDir, applied, copiedFiles, entry, maps) {
  let modName = path.basename(modDir);
  try { modName = JSON.parse(fs.readFileSync(path.join(modDir, 'mod.json'), 'utf8')).name || modName; } catch {}
  const manifest = {
    mod: modName,
    kind: 'ampang-base',
    buildDefaultMap: 'ampang',
    worlds: maps,
    entry,
    deployedAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(buildDir, 'mod-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  log(`[deploy] ampang base: world ${maps.join(', ')}; entry ${entry}`);
  return { ok: true, build: buildDir, kind: 'ampang-base', worlds: maps, entry, copiedFiles, appliedFiles: applied, manifest: 'mod-manifest.json' };
}

// The three-world build (Phase 16, Shape B): `builds/putrajaya_test` carries ALL
// THREE trees, and each tree's `map.json.name` must equal its directory:
//   metro           — the PRISTINE capture tree, kept exactly as captured. The
//                     overlay's `maps/metro` is a byte-identical AMPANG clone
//                     (name "ampang"); copying it would ship wrong content
//                     under the metro URL. It is never copied here: the overlay
//                     is applied with skipTop ['maps'] and the metro tree stays
//                     as the capture wrote it.
//   ampang          — copied from the overlay (overlay/maps/ampang), name-asserted.
//   putrajaya_test  — copied from the generated tree
//                     (mods/putrajaya_test/overlay/maps/putrajaya_test, no
//                     mod.json/shell of its own — a tree source, not a modDir),
//                     name-asserted.
// Accepted consequence (Shape B, recorded): a redeployed builds/ampang routes
// the PUTRAJAYA_TEST pick to LINK FAILED (no putrajaya tree there by design);
// world-3 gate rows target builds/putrajaya_test only. builds/metro (pristine)
// is explicitly not promised the new world.
function deployThreeWorld(modDir, buildDir, opts = {}) {
  // Prerequisites fail closed BEFORE any write (house style of the Ampang-base
  // refusals): a wrong input must never leave a half-assembled build.
  // opts.genTree overrides the generated world (the /__jobs deploy route hands
  // it the job's own world dir); opts.captureDir pins the pristine capture for
  // callers whose cwd is not the repo root. The defaults are today's behaviour.
  const genTree = opts.genTree || path.join('mods', 'putrajaya_test', 'overlay', 'maps', 'putrajaya_test');
  const captureDir = opts.captureDir || CAPTURE;
  if (!fs.existsSync(modDir)) return { ok: false, error: `mod dir not found: ${modDir}` };
  if (!fs.existsSync(captureDir)) return { ok: false, error: `capture not found: ${captureDir}` };
  if (!fs.existsSync(path.join(modDir, 'mod.json'))) return { ok: false, error: `mod.json not found in ${modDir}` };
  const overlayDir = path.join(modDir, 'overlay');
  const overlayMaps = path.join(overlayDir, 'maps');
  const ampangTree = path.join(overlayMaps, 'ampang');
  const captureMetroTree = path.join(captureDir, 'maps', 'metro');
  if (!fs.existsSync(path.join(genTree, 'map.json'))) {
    return { ok: false, error: `${genTree}/map.json not found — a three-world build needs the generated putrajaya_test world` };
  }
  if (!fs.existsSync(path.join(ampangTree, 'map.json'))) {
    return { ok: false, error: `${ampangTree}/map.json not found — a three-world build needs the overlay Ampang world` };
  }
  if (!fs.existsSync(path.join(captureMetroTree, 'map.json'))) {
    return { ok: false, error: `${captureMetroTree}/map.json not found — a three-world build needs the pristine capture metro world` };
  }
  // Per-tree name==directory integrity (the deployAmpangBase probe, run per
  // tree). The metro check is the clone-trap tripwire: if the capture tree
  // itself ever reads "ampang", the sourcing is wrong — stop, never write.
  const readName = (tree) => {
    try { return JSON.parse(fs.readFileSync(path.join(tree, 'map.json'), 'utf8')).name; } catch { return null; }
  };
  const metroName = readName(captureMetroTree);
  if (metroName !== 'metro') {
    return { ok: false, error: `${captureMetroTree} declares name "${metroName}", not "metro" — the three-world build must serve the PRISTINE capture metro tree (clone trap)` };
  }
  const ampangName = readName(ampangTree);
  if (ampangName !== 'ampang') {
    return { ok: false, error: `${ampangTree} declares name "${ampangName}", not "ampang" — the three-world build must serve the Ampang world` };
  }
  const putName = readName(genTree);
  if (putName !== 'putrajaya_test') {
    return { ok: false, error: `${genTree} declares name "${putName}", not "putrajaya_test" — the three-world build must serve the generated world` };
  }

  // 1. Capture copy: builds/putrajaya_test starts as the pristine capture, so
  //    its maps/metro IS the pristine capture metro tree (name "metro") —
  //    kept, never overwritten by the overlay clone (skipTop below).
  const copy = deployDirectory(captureDir, null, buildDir);
  if (!copy.ok) return { ok: false, build: buildDir, error: copy.error };

  // 2. Overlay everything else (3-card shell, spliced bundle, kit, title art)
  //    on top; the overlay's own maps/ (ampang + the metro Ampang-clone) is
  //    NOT copied — metro must remain the capture tree.
  const rest = deployDirectory(overlayDir, overlayDir, buildDir, { skipTop: ['maps'], noClean: true });
  if (!rest.ok) return { ok: false, build: buildDir, error: rest.error };

  // 3. ampang tree from the overlay.
  fs.cpSync(ampangTree, path.join(buildDir, 'maps', 'ampang'), { recursive: true });
  // 4. generated putrajaya_test tree from the generator verb's output.
  fs.cpSync(genTree, path.join(buildDir, 'maps', 'putrajaya_test'), { recursive: true });

  // 5. Post-assembly tripwire re-check on the BUILT trees: every tree's
  //    map.json.name must equal its directory (metro must still read "metro"
  //    — if it reads "ampang" the sourcing went wrong; stop).
  const maps = fs.readdirSync(path.join(buildDir, 'maps'), { withFileTypes: true })
    .filter((e) => e.isDirectory()).map((e) => e.name).sort();
  for (const w of maps) {
    const built = readName(path.join(buildDir, 'maps', w));
    if (built !== w) {
      return { ok: false, build: buildDir, error: `builds tree maps/${w} declares name "${built}", not "${w}" — tree/URL integrity failed` };
    }
  }

  const entryCheck = checkEntry(buildDir);
  if (!entryCheck.ok) return { ok: false, build: buildDir, error: entryCheck.error };
  const entry = entryCheck.entry;

  let modName = path.basename(modDir);
  try { modName = JSON.parse(fs.readFileSync(path.join(modDir, 'mod.json'), 'utf8')).name || modName; } catch {}
  const manifest = {
    mod: modName,
    kind: 'three-world',
    buildDefaultMap: 'metro',
    worlds: maps,
    entry,
    deployedAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(buildDir, 'mod-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  log(`[deploy] three-world build: worlds ${maps.join(', ')}; entry ${entry}`);

  return {
    ok: true,
    build: buildDir,
    kind: 'three-world',
    worlds: maps,
    entry,
    copiedFiles: walkFiles(buildDir, buildDir, []).length,
    appliedFiles: rest.appliedFiles,
    manifest: 'mod-manifest.json',
  };
}

// Repair the one statement-boundary break the captured bundle ships with (see
// deployPristine). Idempotent: a bundle already carrying the repaired shape no
// longer matches the signature, so a second deploy is a no-op. Any other module
// layout returns unchanged — a future capture change must fail loudly at boot,
// never be silently rewritten.
function repairCaptureSplice(src) {
  const M = ',VT=new Map(ko.map(r=>[r.id,r]));';
  const i = src.indexOf(M);
  if (i === -1) return src;
  // `close` is the newline before the injected IIFE's closer `})();`. The run is
  // `\n(function(){ … })();` and the list resumes at `,gj=` (close + 7).
  const close = src.indexOf('\n})();\n', i);
  if (close === -1) return src;
  const tail = src.slice(close + 7, close + 10);
  if (tail !== ',gj') return src;
  const run = src.slice(i + 1 + M.length, close + 6);
  if (!/^\(function\(\)\{/.test(run) || !run.endsWith(')();')) return src;
  return src.slice(0, i) + M + ';' + run + ';const ' + src.slice(close + 8);
}

// Pristine capture-only build (Phase 11 D-10/D-11): a verbatim copy of the
// captured site, with NO mod.json, NO overlay, NO data-entry rewrite and NO
// second routed tree. This is what `builds/metro` is — the real purchased metro
// content, walked and driven through the direct URL `/?map=metro&nointro`
// (the capture has no title shell, so there is no other entry path).
function deployPristine(captureDir, buildDir) {
  const source = captureDir || CAPTURE;
  if (!buildDir) return { ok: false, pristine: true, error: 'usage: deploy --pristine [--from captures/live] <build-dir>' };
  if (!fs.existsSync(source)) return { ok: false, pristine: true, error: `capture not found: ${source}` };
  const capReal = path.resolve(fs.realpathSync.native(source));
  const buildReal = path.resolve(buildDir);
  const sameResolved = capReal.toLowerCase() === buildReal.toLowerCase();
  if (sameResolved) {
    return { ok: false, pristine: true, error: `refusing to deploy onto the capture itself (${buildDir}) — captures/live is read-only` };
  }
  const repoRoot = path.resolve(__dirname, '..', '..');
  const within = (x) => x.toLowerCase() === repoRoot.toLowerCase() || x.toLowerCase().startsWith(repoRoot.toLowerCase() + path.sep);
  if (!within(buildReal)) {
    return { ok: false, pristine: true, error: `build dir must live inside the repo (${repoRoot}): ${buildDir}` };
  }
  if (capReal.toLowerCase().startsWith(buildReal.toLowerCase() + path.sep)) {
    return { ok: false, pristine: true, error: `build dir must not contain the capture: ${buildDir}` };
  }

  const copy = deployDirectory(source, null, buildDir);
  if (!copy.ok) return { ok: false, pristine: true, error: copy.error };

  // The captured bundle carries a hand-spliced Ampang data patch that broke a
  // statement boundary: the patch block was injected after the last sigil of the
  // `…,ko=[ …],VT=new Map(…)` list and closes with `})();` — i.e. INSIDE that
  // list, where a statement cannot exist — then the list resumes with `,gj={…}`.
  // V8 refuses the whole module, so the pristine build cannot boot. The repair
  // restores the intended shape and nothing more: close the list where the patch
  // hijacked it, run the patch as its own IIFE statement, then re-declare the
  // list's remaining bindings (`const gj=…`). The capture itself stays
  // byte-untouched (`npm run check:capture`); the repair is recorded in the build
  // manifest and only applies to this exact splice signature.
  const bundleRepairs = [];
  const assetsDir = path.join(buildDir, 'assets');
  const bundleNames = fs.existsSync(assetsDir)
    ? fs.readdirSync(assetsDir).filter((n) => /^index-[A-Za-z0-9_-]{8}\.js$/.test(n))
    : [];
  // WR-04: a pristine build with no bundle cannot boot — fail loudly, never a
  // silent ok:true with bundleRepairs:[].
  if (!bundleNames.length) {
    return { ok: false, pristine: true, build: buildDir, error: `no index-[A-Za-z0-9_-]{8}.js bundle under ${assetsDir} — the pristine build cannot boot` };
  }
  for (const name of bundleNames) {
    const file = path.join(assetsDir, name);
    const src = fs.readFileSync(file, 'latin1');
    const repaired = repairCaptureSplice(src);
    if (repaired !== src) {
      fs.writeFileSync(file, repaired, 'latin1');
      bundleRepairs.push({ file: `assets/${name}`, kind: 'ampang-splice', count: 1 });
    }
    // WR-04: verify the on-disk bundle is now REPAIRED. If the repair still wants
    // to change it, the splice survived our pass — a pristine build that cannot
    // boot must not report success.
    const written = fs.readFileSync(file, 'latin1');
    if (repairCaptureSplice(written) !== written) {
      return { ok: false, pristine: true, build: buildDir, error: `assets/${name} still carries the broken splice after repair — the pristine build cannot boot; update repairCaptureSplice` };
    }
    // WR-04: residual broken-splice detection. The broken shape is the injected
    // `})();` closer sitting inside the `…,VT=new Map(…)` list, i.e. a `\n})();\n`
    // between the splice footprint and the point the list resumes. Search by the
    // GENERIC footprint `,VT=new Map(` (not the exact signature) so a future
    // capture that drifts the argument while keeping the broken closer still fails
    // loudly instead of reporting a successful (unbootable) pristine build.
    const footIdx = written.indexOf(',VT=new Map(');
    if (footIdx !== -1 && written.indexOf('\n})();\n', footIdx) !== -1) {
      return { ok: false, pristine: true, build: buildDir, error: `assets/${name} still carries the broken splice (a '\\n})();\\n' closer inside the VT=new Map list) after repair — a future capture change likely moved the signature; update repairCaptureSplice` };
    }
  }

  let html = '';
  try { html = fs.readFileSync(path.join(buildDir, 'index.html'), 'utf8'); } catch {}
  const entryMatch = html.match(/data-entry="([^"]+)"/);
  const mapsDir = path.join(buildDir, 'maps');
  const maps = fs.existsSync(mapsDir)
    ? fs.readdirSync(mapsDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()
    : [];
  const inventory = {
    hasTitleShell: /id="title-shell"/.test(html),
    entry: entryMatch ? entryMatch[1] : null,
    moduleScript: /type="module"/.test(html),
    maps,
    bundleHeadScriptCount: (html.match(/src="\/assets\/index-/g) || []).length,
  };
  const manifest = {
    kind: 'pristine-capture',
    source: source.split(path.sep).join('/'),
    maps,
    entry: inventory.entry,
    bundleRepairs,
    deployedAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(buildDir, 'mod-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  log(`[deploy] pristine capture build: no shell (${!inventory.hasTitleShell}); maps ${maps.join(', ')}; direct URL ?map=<w>&nointro`);

  return {
    ok: true,
    build: buildDir,
    pristine: true,
    source,
    copiedFiles: copy.copiedFiles,
    ...inventory,
    bundleRepairs,
    manifest: 'mod-manifest.json',
  };
}

// Replace targetDir with stagingDir without ever leaving the target half
// written (PITFALLS H1): the swap is two renames - the old tree is moved
// aside, then the staged tree is renamed in. Renames are retried because
// Windows holds directory handles (an open game tab, antivirus); on a failed
// second rename the previous tree is restored, and every error names the
// locked path. A missing staging tree fails before the target moves.
const RENAME_RETRY_MS = [0, 50, 100, 200, 400, 800, 1500, 2000];

function sleepSync(ms) {
  if (!(ms > 0)) return;
  // The deploy route is synchronous, so the retry wait blocks the thread
  // (Atomics.wait is allowed on the Node main thread).
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function renameWithRetry(from, to) {
  let lastError = null;
  for (const delay of RENAME_RETRY_MS) {
    sleepSync(delay);
    try {
      fs.renameSync(from, to);
      return null;
    } catch (e) {
      lastError = e;
      const retryable = e && (e.code === 'EPERM' || e.code === 'EBUSY' || e.code === 'EACCES' || e.code === 'ENOTEMPTY');
      if (!retryable) break;
    }
  }
  return lastError;
}

function swapBuildDir(stagingDir, targetDir) {
  if (!fs.existsSync(stagingDir)) return { ok: false, error: `staged build is missing: ${stagingDir}` };
  const oldDir = `${targetDir}.old-${process.pid}`;
  try { fs.rmSync(oldDir, { recursive: true, force: true }); } catch { /* locked leftover: rename below will retry */ }
  let hadOld = false;
  if (fs.existsSync(targetDir)) {
    const moved = renameWithRetry(targetDir, oldDir);
    if (moved) {
      return { ok: false, error: `could not move the previous build aside (locked?): ${targetDir} (${moved.code || moved.message})` };
    }
    hadOld = true;
  }
  const placed = renameWithRetry(stagingDir, targetDir);
  if (placed) {
    let restored = true;
    if (hadOld) restored = renameWithRetry(oldDir, targetDir) === null;
    return {
      ok: false,
      error: `could not move the new build into place (locked?): ${targetDir} (${placed.code || placed.message})`
        + (restored ? '' : `; the previous build is kept at ${oldDir}`),
    };
  }
  if (hadOld) {
    try { fs.rmSync(oldDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* locked: leave evidence */ }
  }
  return { ok: true };
}

module.exports = { deploy, deployPristine, deployShell, deployAmpangBase, deployThreeWorld, deployDirectory, walkFiles, swapBuildDir };
