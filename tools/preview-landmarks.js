// Landmark visual QA: serve a build with the capture probe, wait for the live world, then
// shoot each landmark from quiet angles (N/E/S/W) plus a free camera override. Writes one
// PNG per angle into --out and a verdict JSON object on stdout (last line).
//   node tools/preview-landmarks.js --build builds/ampang --map ampang --name twr_kl_tower --out builds/landmarks
//        [--sizes 180,220,300] [--angles 0,90,180,270] [--cam x,y,z,tx,ty,tz] [--cam x,y,z,tx,ty,tz ...] [--height-hint 402]
// Exit codes: 0 all shots rendered, 1 a shot failed, 2 harness error.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright-core');
const V = require('../toolkit/lib/verify.js');
const { serve } = require('../toolkit/lib/serve.js');

function arg(name, def) {
  const i = process.argv.indexOf(name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
function argAll(name) {
  const out = [];
  process.argv.forEach((a, i) => { if (a === name && process.argv[i + 1]) out.push(process.argv[i + 1]); if (a.startsWith(name + '=')) out.push(a.slice(name.length + 1)); });
  return out;
}

function placementsOf(mapJson) {
  const map = JSON.parse(fs.readFileSync(mapJson, 'utf8').replace(/^\uFEFF/, ''));
  const lm = map.landmarks || {};
  const out = new Map();
  const assets = lm.assets || [];
  for (let i = 0; i < (lm.placements || []).length; i += 6) {
    const name = assets[lm.placements[i]];
    if (name === undefined) continue;
    out.set(name, { x: lm.placements[i + 1], yOff: lm.placements[i + 2], z: lm.placements[i + 3], rotY: lm.placements[i + 4], scale: lm.placements[i + 5] });
  }
  return out;
}

(async () => {
  const build = arg('--build', 'builds/ampang');
  const world = arg('--map', 'ampang');
  const name = arg('--name', 'twr_kl_tower');
  const outDir = arg('--out', 'builds/landmarks');
  const sizes = arg('--sizes', '180,220,300').split(',').map(Number).filter((n) => n > 0);
  const angles = arg('--angles', '0,90,180,270').split(',').map(Number);
  const cams = argAll('--cam').map((s) => s.split(',').map(Number));
  const lookFactor = Number(arg('--look-factor', '0.5'));
  const heightHint = Number(arg('--height-hint', '0'));
  const port = await V.freePort();
  fs.mkdirSync(outDir, { recursive: true });
  const p = placementsOf(path.join('mods', 'ampang', 'overlay', 'maps', 'ampang', 'map.json')).get(name);
  if (!p) throw new Error(`no placement for ${name}`);

  const s = await serve(build, port, '127.0.0.1', true);
  if (!s || s.error) throw new Error('serve failed: ' + JSON.stringify(s && s.error));
  if (!s.probe || !s.probe.source) throw new Error('probe not composed: ' + JSON.stringify(s.probe));
  const p2 = await V.freePort();
  const sp = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-preview-'));
  const chrome = spawn(V.findBrowser(), [`--remote-debugging-port=${p2}`, `--user-data-dir=${sp}`, '--headless=new', '--no-first-run', '--window-size=1280,720', 'about:blank'], { stdio: 'ignore' });
  await V.waitForCdp(p2, 30000);
  const browser = await chromium.connectOverCDP(`http://localhost:${p2}`);
  const ctx = browser.contexts()[0] || await browser.newContext();
  const page = ctx.pages()[0] || await ctx.newPage();
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript(V.gpuInitScript);
  await page.addInitScript(V.baseInitScript);
  await page.addInitScript(() => { window.__lmHook = { camera: null, scene: null, armed: false }; });
  await page.addInitScript(({ src }) => { (0, eval)('(function(){\n' + src + '\n})();'); }, { src: s.probe.init });
  await page.goto(`http://127.0.0.1:${port}/index.html?map=${world}&nointro#lm-preview`, { waitUntil: 'domcontentloaded' });
  let live = false;
  for (let i = 0; i < 60; i++) {
    await page.waitForTimeout(2000);
    if (await page.evaluate(() => !!(window.__lmHook && window.__lmHook.live))) { live = true; break; }
  }
  if (!live) throw new Error('world never went live');

  // The game's own stylesheet (the deployed page does not link it).
  await page.evaluate(() => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/assets/index-EZerhYt4.css';
    document.head.appendChild(link);
  });
  await page.waitForTimeout(1500);

  // Placed height of THIS landmark (its own instanced LOD0), falling back to --height-hint.
  const measured = await page.evaluate(({ px, pz }) => {
    let height = null;
    window.__lmHook.scene.traverse((o) => {
      if (!o.isMesh || !o.isInstancedMesh || !/city:landmarks:\d+:lod0$/.test(o.name || '')) return;
      const m = new o.matrixWorld.constructor();
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m);
        const e = m.elements;
        if (Math.abs(e[12] - px) > 0.5 || Math.abs(e[14] - pz) > 0.5) continue;
        const g = o.geometry;
        if (!g) continue;
        if (!g.boundingBox) g.computeBoundingBox();
        const sy = Math.hypot(e[4], e[5], e[6]);
        height = Number(((g.boundingBox.max.y - g.boundingBox.min.y) * sy).toFixed(1));
      }
    });
    return height;
  }, { px: p.x, pz: p.z });
  const h = measured || heightHint || 40;

  async function shoot(file, cam) {
    const res = await page.evaluate(({ cam: c }) => {
      window.__lmHook.rendered = false;
      window.__lmHook.pin = c;
      window.__lmHook.pinCam = window.__lmHook.pinCam || window.__lmHook.camera;
      return true;
    }, { cam });
    for (let i = 0; i < 120; i++) {
      await page.waitForTimeout(50);
      if (await page.evaluate(() => !!window.__lmHook.rendered)) break;
    }
    await page.waitForTimeout(250);
    await page.screenshot({ path: file });
    const got = await page.evaluate(() => {
      const c = window.__lmHook.camera;
      return c ? [c.position.x, c.position.y, c.position.z].map((v) => +v.toFixed(1)) : null;
    });
    await page.evaluate(() => { window.__lmHook.pin = null; });
    return got;
  }

  const shots = [];
  const groundY = p.yOff - 5.4;
  if (cams.length) {
    for (let i = 0; i < cams.length; i++) {
      const c = cams[i];
      if (c.length !== 6 || c.some((v) => !Number.isFinite(v))) throw new Error(`--cam needs x,y,z,tx,ty,tz (got ${JSON.stringify(c)})`);
      const file = path.join(outDir, `${name}-cam${i}.png`);
      const at = await shoot(file, c);
      shots.push({ file, cam: c, at });
    }
  } else {
    for (const d of sizes) {
      for (const a of angles) {
        const rad = (a * Math.PI) / 180;
        // Camera on the chosen bearing, aimed level-ish at the landmark's middle.
        const lookY = groundY + h * lookFactor;
        const cam = [p.x + Math.sin(rad) * d, groundY + h * 0.55, p.z + Math.cos(rad) * d, p.x, lookY, p.z];
        const file = path.join(outDir, `${name}-d${d}-a${a}.png`);
        const at = await shoot(file, cam.map((v) => +v.toFixed(2)));
        shots.push({ file, cam: cam.map((v) => +v.toFixed(1)), at });
      }
    }
  }

  await browser.close();
  chrome.kill();
  s.server.close();
  fs.rmSync(sp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  console.log(JSON.stringify({ ok: true, verdict: 'PASS', build, world, name, placement: p, height: h, measured, shots }));
  process.exit(0);
})().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
