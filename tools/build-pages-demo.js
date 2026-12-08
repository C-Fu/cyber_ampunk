// Assemble the GitHub Pages demo of the offline MapLibre viewer.
// Publishes ONLY legally-clean content: the viewer shell + vendored MapLibre
// (BSD-3, licence included), the generated SDF glyphs, and the pinned
// Putrajaya extract (OpenStreetMap data, ODbL, attribution shown in the UI).
// Game assets (captured build bundle, kit models, textures, audio, title
// stills) are forbidden by an explicit allowlist plus a post-build scan.
// The viewer source is NOT modified: the published app.js is a derived copy
// with the two /__extract URL constants rewritten to relative paths.
// Usage: node tools/build-pages-demo.js [--out <dir>]   (default builds/pages-demo)
// Exit codes: 0 ok, 1 refusal/scan failure, 2 harness error.
const fs = require('node:fs');
const path = require('node:path');

const REPO = path.resolve(__dirname, '..');
const VIEWER = path.join(REPO, 'toolkit', 'viewer');
const EXTRACT = path.join(REPO, 'mods', 'putrajaya_test', 'extract');

function argValue(flag, dflt) {
  const i = process.argv.indexOf(flag);
  if (i < 0) return dflt;
  const v = process.argv[i + 1];
  if (!v || v.startsWith('--')) throw new Error(`${flag} requires a value`);
  return v;
}

function copyFile(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

function main() {
  const out = path.resolve(REPO, argValue('--out', 'builds/pages-demo'));
  // Repo containment: never publish outside the repo scratch area, and never
  // into a tracked source tree.
  const rel = path.relative(REPO, out);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    console.log(JSON.stringify({ ok: false, verdict: 'FAIL', error: `--out must be inside the repo: ${out}` }));
    return 1;
  }
  const active = JSON.parse(fs.readFileSync(path.join(EXTRACT, 'active.json'), 'utf8'));
  const pin = active.pin;
  if (!/^[\w.-]+$/.test(pin) || pin.includes('..')) {
    console.log(JSON.stringify({ ok: false, verdict: 'FAIL', error: `invalid pin name: ${pin}` }));
    return 1;
  }
  const pinDir = path.join(EXTRACT, pin);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  // The viewer lives under /viewer/; the site root is a small landing page.
  const viewerOut = path.join(out, 'viewer');
  fs.mkdirSync(viewerOut, { recursive: true });

  // 1. Viewer shell + controller (derived copies; source untouched).
  const appSrc = fs.readFileSync(path.join(VIEWER, 'app.js'), 'utf8');
  const rewrites = [
    ["const ACTIVE_URL = '/__extract/active.json';", "const ACTIVE_URL = './static-extract/active.json';"],
    ['FEATURES_URL = `/__extract/${pin}/features.geojson`;', 'FEATURES_URL = `./static-extract/${pin}/features.geojson`;'],
  ];
  let app = appSrc;
  for (const [from, to] of rewrites) {
    const n = app.split(from).length - 1;
    if (n !== 1) {
      console.log(JSON.stringify({ ok: false, verdict: 'FAIL', error: `expected exactly 1 occurrence of ${JSON.stringify(from)}, found ${n}` }));
      return 1;
    }
    app = app.replace(from, to);
  }
  fs.writeFileSync(path.join(viewerOut, 'app.js'), app);
  fs.copyFileSync(path.join(VIEWER, 'index.html'), path.join(viewerOut, 'index.html'));

  // 2. Vendored MapLibre (BSD-3) with licence.
  const vendorDir = path.join(VIEWER, 'vendor');
  for (const f of fs.readdirSync(vendorDir)) copyFile(path.join(vendorDir, f), path.join(viewerOut, 'vendor', f));

  // 3. Glyphs (generated SDF subset).
  const glyphDir = path.join(VIEWER, 'glyphs');
  const walk = (d, base) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const src = path.join(d, e.name);
      const dst = path.join(base, e.name);
      if (e.isDirectory()) walk(src, dst);
      else copyFile(src, dst);
    }
  };
  if (fs.existsSync(glyphDir)) walk(glyphDir, path.join(viewerOut, 'glyphs'));

  // 4. Pinned extract: pin pointer + normalized features only (OSM/ODbL).
  fs.mkdirSync(path.join(viewerOut, 'static-extract', pin), { recursive: true });
  fs.writeFileSync(path.join(viewerOut, 'static-extract', 'active.json'), JSON.stringify({ pin }) + '\n');
  fs.copyFileSync(path.join(pinDir, 'features.geojson'), path.join(viewerOut, 'static-extract', pin, 'features.geojson'));

  // 4b. Landing page at the site root (no game content, no scripts).
  fs.writeFileSync(path.join(out, 'index.html'), `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Cyber Ampunk - Putrajaya extract viewer</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #070510; color: #e2e8f0;
         font: 16px/1.6 system-ui, -apple-system, 'Segoe UI', sans-serif; }
  main { max-width: 640px; padding: 32px; }
  h1 { margin: 0 0 8px; font-size: 28px; letter-spacing: 0.04em; }
  h1 span { color: #34f5e9; }
  p { margin: 0 0 16px; color: #94a3b8; }
  a.cta { display: inline-block; padding: 10px 18px; border: 1px solid #34f5e9; border-radius: 6px;
          color: #34f5e9; text-decoration: none; font-weight: 600; letter-spacing: 0.06em; }
  a.cta:hover, a.cta:focus-visible { background: #34f5e9; color: #05070a; }
  footer { margin-top: 24px; font-size: 12px; color: #64748b; }
  footer a { color: #94a3b8; }
</style>
</head>
<body>
<main>
  <h1>CYBER_<span>AMPUNK</span></h1>
  <p>Offline MapLibre preview of the pinned Putrajaya OpenStreetMap extract - 3D building boxes,
     class-coloured roads and the lake, rendered from a single pinned data set.
     This site contains no game assets; the playable game runs locally.</p>
  <a class="cta" href="./viewer/">OPEN THE MAP VIEWER</a>
  <footer>Map data &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> (ODbL) &middot; MapLibre GL JS (BSD-3)</footer>
</main>
</body>
</html>
`);

  // 5. Attribution + Pages plumbing.
  fs.writeFileSync(path.join(out, 'ATTRIBUTION.md'),
    '# Attribution\n\n' +
    '- Map data: (c) OpenStreetMap contributors, licensed under ODbL (https://www.openstreetmap.org/copyright). The pinned extract is derived from OpenFreeMap vector tiles / Geofabrik OSM data.\n' +
    '- MapLibre GL JS: BSD-3-Clause, see vendor/maplibre-gl-LICENSE.txt.\n' +
    '- Glyph subset: generated from a system font for this demo only.\n' +
    '- This demo contains no game assets: no captured build code, models, textures, audio or title art.\n');
  fs.writeFileSync(path.join(out, '.nojekyll'), '');

  // 6. Post-build guard: extension allowlist + forbidden names, fail closed.
  const allowedExt = new Set(['.html', '.js', '.mjs', '.css', '.pbf', '.geojson', '.json', '.txt', '.md']);
  const forbiddenName = /(^|\/)(index-[A-Za-z0-9_-]+\.js|kit\.json|map\.json|mod-manifest\.json)$/;
  const problems = [];
  let total = 0, files = 0;
  const scan = (d, relBase) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      const r = relBase ? `${relBase}/${e.name}` : e.name;
      if (e.isDirectory()) { scan(p, r); continue; }
      files += 1;
      total += fs.statSync(p).size;
      const ext = path.extname(e.name).toLowerCase();
      // .nojekyll is the single allowed extensionless file (Pages plumbing).
      if (!allowedExt.has(ext) && r !== '.nojekyll') problems.push(`forbidden extension: ${r}`);
      if (forbiddenName.test(r)) problems.push(`forbidden artifact name: ${r}`);
    }
  };
  scan(out, '');
  if (total > 15 * 1024 * 1024) problems.push(`demo exceeds 15 MB (${total} bytes)`);
  if (problems.length) {
    console.log(JSON.stringify({ ok: false, verdict: 'FAIL', problems }));
    return 1;
  }
  console.log(JSON.stringify({ ok: true, verdict: 'PASS', out: path.relative(REPO, out), pin, files, bytes: total }));
  return 0;
}

try { process.exitCode = main(); } catch (e) { console.error('HARNESS ERROR:', e); process.exitCode = 2; }
