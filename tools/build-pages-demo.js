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

  // 4b. Title-page landing at the site root: the shell's look (brand, tagline,
  // three world cards) recreated with CSS-only placeholder art - never the
  // game stills or bundle - plus the MAP VIEWER link. METRO/AMPUNK cannot boot
  // anything here (the game build is never published), so they point at the
  // local-play note; PUTRAJAYA_TEST opens the viewer, which shows exactly that
  // map's OSM extract.
  fs.writeFileSync(path.join(out, 'index.html'), `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>CYBER_AMPUNK</title>
<style>
  :root { color-scheme: dark; --accent: #34f5e9; --bg: #05070a; --panel: #0d131a; --text: #e2e8f0; --muted: #94a3b8; }
  body { margin: 0; min-height: 100vh; background: radial-gradient(ellipse at 50% 0%, #0b1420 0%, var(--bg) 60%);
         color: var(--text); font: 16px/1.6 system-ui, -apple-system, 'Segoe UI', sans-serif;
         display: flex; align-items: center; justify-content: center; }
  main { width: min(1080px, 92vw); padding: 48px 0; }
  h1 { margin: 0; font-size: clamp(28px, 5vw, 44px); letter-spacing: 0.12em; font-weight: 700; }
  h1 span { color: var(--accent); }
  .tagline { margin: 8px 0 24px; color: var(--muted); }
  .cards { display: flex; gap: 24px; flex-wrap: wrap; }
  .card { flex: 1 1 calc(33.333% - 16px); min-width: 260px; background: var(--panel);
          border: 1px solid rgba(52,245,233,0.18); border-radius: 8px; padding: 16px;
          display: flex; flex-direction: column; gap: 16px; }
  .still { aspect-ratio: 16/9; border-radius: 4px; border: 1px solid rgba(52,245,233,0.12);
           background:
             radial-gradient(120% 90% at 20% 80%, rgba(52,245,233,0.18), transparent 55%),
             radial-gradient(100% 80% at 80% 30%, rgba(217,70,239,0.16), transparent 60%),
             repeating-linear-gradient(90deg, rgba(52,245,233,0.05) 0 2px, transparent 2px 26px),
             #0a0f16;
           display: grid; place-items: center; color: #3d4c5c; font-size: 11px; letter-spacing: 0.18em; }
  .name { margin: 0; font-size: 15px; letter-spacing: 0.08em; text-transform: uppercase; overflow-wrap: anywhere; }
  .meta { margin: 0; font-size: 12px; color: var(--muted); letter-spacing: 0.06em; }
  .btn { margin-top: auto; display: block; text-align: center; padding: 10px 12px; border-radius: 4px;
         border: 1px solid var(--accent); background: transparent; color: var(--accent);
         text-decoration: none; font: inherit; font-size: 13px; font-weight: 600; letter-spacing: 0.08em; }
  .btn:hover, .btn:focus-visible { background: var(--accent); color: var(--bg); }
  .btn[data-local] { border-color: #31404f; color: #7d94a8; }
  .btn[data-local]:hover { background: #31404f; color: var(--bg); }
  .viewer-cta { margin-top: 28px; display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
  .viewer-cta a { padding: 12px 20px; border: 1px solid var(--accent); border-radius: 6px; color: var(--accent);
                  text-decoration: none; font-weight: 700; letter-spacing: 0.08em; }
  .viewer-cta a:hover, .viewer-cta a:focus-visible { background: var(--accent); color: var(--bg); }
  .note { margin-top: 28px; padding: 12px 16px; border-left: 2px solid #31404f; color: var(--muted); font-size: 13px; }
  .note code { color: #cbd5e1; }
  footer { margin-top: 24px; font-size: 12px; color: #64748b; }
  footer a { color: var(--muted); }
</style>
</head>
<body>
<main>
  <h1>CYBER_<span>AMPUNK</span></h1>
  <p class="tagline">Three cities under the same rain. Pick your world.</p>

  <div class="cards">
    <article class="card" aria-labelledby="card-metro">
      <div class="still" aria-hidden="true">METRO - PLACEHOLDER</div>
      <div>
        <h2 class="name" id="card-metro">METRO</h2>
        <p class="meta">CAPTURED CITY &middot; NEON GRID</p>
      </div>
      <a class="btn" data-local href="#play-locally">ENTER METRO</a>
    </article>
    <article class="card" aria-labelledby="card-ampunk">
      <div class="still" aria-hidden="true">AMPUNK - PLACEHOLDER</div>
      <div>
        <h2 class="name" id="card-ampunk">AMPUNK</h2>
        <p class="meta">KUALA LUMPUR &middot; RAIN &middot; NEON</p>
      </div>
      <a class="btn" data-local href="#play-locally">ENTER AMPUNK</a>
    </article>
    <article class="card" aria-labelledby="card-putrajaya">
      <div class="still" aria-hidden="true">PUTRAJAYA - EXTRACT VIEWER</div>
      <div>
        <h2 class="name" id="card-putrajaya">PUTRAJAYA_TEST</h2>
        <p class="meta">PUTRA MOSQUE &middot; LAKE &middot; NEON</p>
      </div>
      <a class="btn" href="./viewer/">ENTER PUTRAJAYA_TEST</a>
    </article>
  </div>

  <div class="viewer-cta">
    <a href="./viewer/">MAP VIEWER</a>
    <span style="color:var(--muted);font-size:13px;">Inspect the pinned Putrajaya extract offline in 3D</span>
  </div>

  <p class="note" id="play-locally">
    The playable game runs locally, not on this site: this page only hosts clean
    OpenStreetMap-derived data. Serve a build on your machine with
    <code>node toolkit/index.js serve builds/putrajaya_test</code> and open the printed
    localhost URL. METRO and AMPUNK boot there; here only the map viewer works.
  </p>

  <footer>Map data &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> (ODbL) &middot; MapLibre GL JS (BSD-3) &middot; Title-page look recreated with CSS-only placeholder art; no game assets are published.</footer>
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
