// Landmark in-world capture: first-person evidence that an authored landmark is
// actually in the deployed world, seen through the game's OWN camera.
//
// It reuses the verify harness's boot path (same serve verb, same fresh Chrome
// profile, same CDP connection, same page-init probes) and adds one observation:
// which object graph object the WebGPU device is wired to. The bundle keeps no
// global handle on its renderer, so the production camera is identified by
// walking every global object graph for `isPerspectiveCamera` and ranking the
// hits by the length of their ANIMATED ancestor chain (the rig: scene → group →
// camera chat) and by whether they are wired into the live GPU device. If no
// camera is reachable the tool says so (`camera:null`) and writes the post-boot
// `-context.png` instead — it never invents a view.
//
// Usage: node tools/capture-landmarks.js --build builds/ampang --expect twr_kl_tower
//          [--map ampang] [--out builds/verify-artifacts/landmarks]
// Exit codes: 0 every expected landmark has a PNG and the boot markers passed,
//             1 a landmark is missing a PNG / the boot failed, 2 harness error.
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright-core');
const VERIFY = require('../toolkit/lib/verify.js');

function arg(name, def) {
  const i = process.argv.indexOf(name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

// Kit heights from the overlay kit.json (the same table the landmark gate checks), so a shot can
// frame a landmark the camera has not streamed in yet.
function kitHeights(mod) {
  const kit = JSON.parse(fs.readFileSync(path.join(mod, 'overlay', 'models', 'game', 'city', 'kit.json'), 'utf8').replace(/^\uFEFF/, ''));
  const out = new Map();
  for (const t of kit.towers || []) out.set(t.name, t.height);
  return out;
}

// Placed landmarks from the overlay map: name → {x, yOff, z, scale, rotY}.
function landmarksOf(mapJson) {
  const map = JSON.parse(fs.readFileSync(mapJson, 'utf8').replace(/^\uFEFF/, ''));
  const lm = map.landmarks || {};
  const assets = lm.assets || [];
  const out = new Map();
  for (let i = 0; i < lm.placements.length; i += 6) {
    const name = assets[lm.placements[i]];
    if (name === undefined) continue;
    out.set(name, { x: lm.placements[i + 1], yOff: lm.placements[i + 2], z: lm.placements[i + 3], rotY: lm.placements[i + 4], scale: lm.placements[i + 5] });
  }
  return { map, placements: out };
}

// `probe mode` (toolkit serve --probe) serves the deployed entry with one extra capture point in
// the boot main: the camera the game itself constructs (`const e=<factory>()`) is also stored on
// `window.__lmHook.camera`. Everything else runs byte-for-byte as deployed — the game boots its
// world normally, and the screenshot is taken through the VERY camera it renders with. Only
// numbers and plain objects ever cross back into Node (three objects carry parent cycles).
//
// A focus moves the camera, waits for frames the game actually draws, and returns; the caller
// screenshots. Leaving probe mode disarms the hook, so nothing later is touched.
// Probe mode is announced by the URL fragment, never by the server: the document and every
// subresource keep the game's exact URLs, and each page started here has its own fresh world.
const PROBE_ANNOUNCE = '#lm-probe';

async function focusLandmark(page, target, opts) {
  return page.evaluate(async ({ t, distance, height, lookHeight, bearing }) => {
    const H = window.__lmHook;
    if (!H) {
      return { camera: null, reason: 'probe hook absent: page was not booted with #lm-probe (or --probe refused)' };
    }
    if (!H.camera) {
      return { camera: null, reason: 'render camera not captured (boot did not run the instrumented call)' };
    }
    const cam = H.camera;
    const fmt = (v) => [Number(v.x.toFixed(2)), Number(v.y.toFixed(2)), Number(v.z.toFixed(2))];
    const dirOf = () => {
      // three writes the direction through a Vector3 method; a plain object is not enough.
      const o = cam.position.clone().set(cam.matrixWorld.elements[8], cam.matrixWorld.elements[9], cam.matrixWorld.elements[10]);
      if (cam.getWorldDirection) cam.getWorldDirection(o);
      return [Number(o.x.toFixed(3)), Number(o.y.toFixed(3)), Number(o.z.toFixed(3))];
    };
    const before = fmt(cam.position);
    const fov = Number(cam.fov);
    const beforeDir = dirOf();

    // Framing: stand back from the target along a bearing (the default looks into -z, toward the
    // skyline), at a height and distance that keep the whole landmark in view.
    const from = [
      t.x + Math.sin(bearing) * distance,
      t.y + height,
      t.z + Math.cos(bearing) * distance,
    ];
    cam.position.set(from[0], from[1], from[2]);
    cam.up.set(0, 1, 0);
    if (cam.lookAt) cam.lookAt(t.x, t.y + lookHeight, t.z);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);

    // Let the app draw with the new pose. The game's director overwrites the camera every step,
    // so the pose is re-applied in the rAF callback of every frame between the director's write
    // and the renderer's use of the transform — and only while this capture is armed.
    H.pinCam = cam;
    H.pin = [from[0], from[1], from[2], t.x, t.y + lookHeight, t.z];
    H.rendered = false;
    let drawnFrames = 0;
    const deadline = performance.now() + 20000;
    while (!H.rendered && performance.now() < deadline) {
      await new Promise((r) => requestAnimationFrame(r));
      if (!H.rendered) {
        cam.position.set(from[0], from[1], from[2]);
        cam.up.set(0, 1, 0);
        cam.lookAt(t.x, t.y + lookHeight, t.z);
        cam.updateMatrixWorld(true);
      }
      drawnFrames++;
    }
    const after = fmt(cam.position);
    const dir2 = cam.position.clone().set(cam.matrixWorld.elements[8], cam.matrixWorld.elements[9], cam.matrixWorld.elements[10]);
    if (cam.getWorldDirection) cam.getWorldDirection(dir2);
    return {
      camera: 'found',
      method: 'probe-camera',
      className: H.className || null,
      fov,
      before,
      after,
      beforeDir,
      afterDir: [Number(dir2.x.toFixed(3)), Number(dir2.y.toFixed(3)), Number(dir2.z.toFixed(3))],
      target: [t.x, t.y + lookHeight, t.z],
      drawnFrames,
    };
  }, { t: { x: target.x, y: target.y, z: target.z }, distance: opts.distance, height: opts.height, lookHeight: opts.lookHeight, bearing: opts.bearing });
}

// Page-side: release the pose pin. The game keeps its own camera and continues from there.
async function releaseLandmark(page) {
  return page.evaluate(() => {
    const H = window.__lmHook;
    if (!H) return { released: false, reason: 'no probe hook' };
    H.pin = null;
    H.pinCam = null;
    return { released: true };
  }).catch((e) => ({ released: false, reason: String(e && e.message ? e.message : e) }));
}

async function main() {
  const build = arg('--build', 'builds/ampang');
  const world = arg('--map', 'ampang');
  const outDir = arg('--out', path.join('builds', 'verify-artifacts', 'landmarks'));
  const expect = String(arg('--expect', '')).split(',').map((s) => s.trim()).filter(Boolean);
  const distance = Number(arg('--distance', '150'));
  const height = Number(arg('--height', '60'));
  const lookHeight = Number(arg('--look-height', '80'));
  const bearing = Number(arg('--bearing', '0'));
  if (!expect.length) { console.error('usage: node tools/capture-landmarks.js --build <dir> --expect a,b,c'); return 2; }
  if (!fs.existsSync(build)) { console.error(`HARNESS ERROR: build dir not found: ${build}`); return 2; }
  fs.mkdirSync(outDir, { recursive: true });

  const mod = arg('--mod', 'mods/ampang');
  const { map, placements } = landmarksOf(path.join(mod, 'overlay', 'maps', 'ampang', 'map.json'));
  const kitH = kitHeights(mod);
  const kitHeight = (name) => {
    const base = kitH.get(name);
    const pl = placements.get(name);
    return base !== undefined && pl ? base * (pl.scale || 1) : null;
  };
  const groundY = Number.isFinite(map.groundY) ? map.groundY : -5.4;

  const browserExe = VERIFY.findBrowser();
  if (!browserExe) { console.error('HARNESS ERROR: no Chrome/Edge found'); return 2; }

  const servePort = await VERIFY.freePort();
  const cdpPort = await VERIFY.freePort();
  const os = require('node:os');
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tk-landmark-'));
  let serveProc = null;
  let chromeProc = null;
  let browser = null;
  const shots = [];
  const missing = [];
  try {
    serveProc = spawn(process.execPath, ['toolkit/index.js', 'serve', build, '--port', String(servePort), '--probe'], { stdio: ['ignore', 'pipe', 'pipe'] });
    const up = await new Promise((resolve) => {
      let buf = '';
      const onData = (d) => {
        buf += d;
        const nl = buf.indexOf('\n');
        if (nl < 0) return;
        try {
          const info = JSON.parse(buf.slice(0, nl));
          if (info.ok && (!info.probe || info.probe.url)) resolve(info);
          else resolve(null);
        } catch { resolve(null); }
      };
      serveProc.stdout.on('data', onData);
      serveProc.on('error', () => resolve(false));
      setTimeout(() => resolve(false), 10000);
    });
    if (!up) { console.error(`HARNESS ERROR: serve failed on port ${servePort}`); return 2; }
    if (!up.probe || !up.probe.init) { console.error(`HARNESS ERROR: serve refused the probe: ${(up.probe && up.probe.error) || up.error || 'no probe payload'}`); return 2; }

    chromeProc = spawn(browserExe, [
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${profileDir}`,
      '--headless=new',
      '--no-first-run',
      '--no-default-browser-check',
      '--window-size=1280,720',
      'about:blank',
    ], { stdio: 'ignore' });
    if (!(await VERIFY.waitForCdp(cdpPort, 30000))) { console.error('HARNESS ERROR: CDP did not come up'); return 2; }

    browser = await chromium.connectOverCDP(`http://localhost:${cdpPort}`);
    const ctx = browser.contexts()[0] || (await browser.newContext());
    const page = await ctx.newPage();
    // The game styles its DOM (HUD, overlays, canvas stack) from a bundled stylesheet. The probe is
  // a measurement seam, never a rendering change: show the game exactly as deployed, and let the
  // screenshot capture whatever the player would see — including the game's own layout defects.
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const id = 'lm-game-style';
      if (document.getElementById(id)) return;
      const l = document.createElement('link');
      l.id = id;
      l.rel = 'stylesheet';
      l.crossOrigin = '';
      l.href = '/assets/index-EZerhYt4.css';
      document.head.appendChild(l);
    });
  });
  await page.addInitScript(VERIFY.cameraInitScript);
    await page.addInitScript(VERIFY.gpuInitScript);
    await page.addInitScript(VERIFY.baseInitScript);
    // Camera seam: the served probe entry re-exports the app's boot main; its boot-time camera
    // factory is bound to the hook by this payload (the server generated it from the bundle's own
    // text, and it may only be installed when the document announces probe mode — the page's
    // own script runs before subresources, so the player's app never sees the hook).
    await page.addInitScript(({ src, announce }) => {
      if (location.hash !== announce) return;
      // The page's module graph evaluates its dependencies (the composed entry) while the
      // document is still parsing — BEFORE the rest of this script. The hook object must exist by
      // then, so it is created first and the (small) payload binds to it.
      window.__lmHook = window.__lmHook || { camera: null, scene: null, renderer: null, loops: 0, armed: false };
      (0, eval)('(function(){\n' + src + '\n})();');
    }, { src: up.probe.init, announce: PROBE_ANNOUNCE });
    const collector = VERIFY.attachCollector(page);
    let metroLog = false;
    page.on('console', (m) => { if (m.text().includes('[metro]')) metroLog = true; });

    await page.goto(`http://localhost:${servePort}/?map=${world}&nointro${PROBE_ANNOUNCE}`, { waitUntil: 'domcontentloaded' });

    // Boot: the city must be LIVE. The served probe raises `__lmHook.live` in the boot main's
    // final statement only, so this flag cannot be reached by a loader, a warm-up or a partial
    // boot. It is the same moment the player first sees the game.
    const deadline = Date.now() + 240000;
    let booted = false;
    let bootWhy = 'timeout';
    let lastSeen = null;
    while (Date.now() < deadline) {
      await page.waitForTimeout(2000);
      const body = await page.locator('body').innerText().catch(() => '');
      const hook = await page.evaluate(() => {
        const H = window.__lmHook;
        return H ? { live: !!H.live, camera: !!H.camera, scene: !!H.scene, armed: H.armed } : null;
      }).catch(() => null);
      if (hook) lastSeen = { metroLog, hook };
      if (/LINK FAILED|Failed to load/i.test(body)) { bootWhy = 'loader reported failure'; break; }
      if (metroLog && hook && hook.live && hook.camera) { booted = true; bootWhy = 'live'; break; }
    }
    // Let the world settle (city kit streamed, first frames drawn).
    await page.waitForTimeout(4000);
    // The stylesheet is applied before the first shot (it arrives with the bundle).
    await page.waitForTimeout(1500);
    const cssSeen = await page.evaluate(() => [...document.styleSheets].some((s) => /index-.*\.css$/.test(s.href || ''))) .catch(() => false);
    await page.screenshot({ path: path.join(outDir, `landmark-boot-${world}.png`) });

    for (const name of expect) {
      const p = placements.get(name);
      if (!p) { missing.push({ name, reason: 'no placement in map.landmarks' }); continue; }
      const target = { x: p.x, y: groundY, z: p.z };
      // The landmark's own height: its placed instance (scale applied), read from the scene the
      // game built. KL Tower is 402 m and the twins 150 m, so a scene-wide max would frame the
      // wrong landmark. The placement's x/z + the scale identify the twin slot exactly.
      const sized = await page.evaluate(({ px, pz }) => {
        const out = { height: null, found: [] };
        window.__lmHook.scene.traverse((o) => {
          if (!o.isMesh || !o.isInstancedMesh || !/city:landmarks:\d+:lod0$/.test(o.name || '')) return;
          const m = new o.matrixWorld.constructor();
          for (let i = 0; i < o.count; i++) {
            o.getMatrixAt(i, m);
            const e = m.elements;
            out.seen = out.seen || [];
            out.seen.push([o.name, i, Number(e[12].toFixed(2)), Number(e[14].toFixed(2)), Math.hypot(e[0], e[1], e[2]).toFixed(3)]);
            if (Math.abs(e[12] - px) > 0.5 || Math.abs(e[14] - pz) > 0.5) continue;
            const g = o.geometry;
            if (!g) continue;
            if (!g.boundingBox) g.computeBoundingBox();
            const bb = g.boundingBox;
            const sy = Math.hypot(e[4], e[5], e[6]);
            out.height = Number(((bb.max.y - bb.min.y) * sy).toFixed(1));
            out.found.push(o.name);
          }
        });
        return out;
      }, { px: p.x, pz: p.z }).catch(() => ({ height: null, found: [] }));
      // The scene only instances what the current camera can see (LOD/distanced streaming), so a
      // landmark that is not yet instanced falls back to the kit height the gate already proves.
      const h = Math.max(sized.height || kitHeight(name) || 40, 40);
      // Frame the whole landmark: with a 62° vertical fov a camera at distance d covers
      // ±tan(31°)·d ≈ ±0.6·d vertically around the aim point, so it must stand ~1.1·h away to
      // hold the full shaft (h/2 above and below the middle) with a ~20 % margin. The camera
      // sits at mid-height and looks at the landmark's middle, so its base stays in frame.
      const frame = {
        distance: Math.max(distance, h * 1.1),
        height: Math.max(height, h * 0.5),
        lookHeight: h * 0.45,
        bearing,
      };
      let cam = { camera: null, reason: 'focus not attempted' };
      try { cam = await focusLandmark(page, target, frame); } catch (e) { cam = { camera: null, reason: String(e && e.message ? e.message : e) }; }
      // The focus re-applies its pose in the rAF callback that immediately precedes the draw, so
      // the screenshot must not wait: the next painted frame is already the framed one.
      const file = cam.camera === 'found'
        ? path.join(outDir, `landmark-${name}.png`)
        : path.join(outDir, `landmark-${name}-context.png`);
      await page.screenshot({ path: file, animations: 'disabled' });
      shots.push({ name, file, camera: cam.camera, placement: p, height: h, sized: sized.found, seen: sized.seen, frame: cam });
      if (!fs.existsSync(file)) missing.push({ name, reason: 'screenshot file missing on disk' });
      const rel = await releaseLandmark(page);
      shots[shots.length - 1].released = rel.released;
    }

    const probe = await page.evaluate(() => window.__cameraProbe || null).catch(() => null);
    const finalHook = await page.evaluate(() => {
      const H = window.__lmHook;
      return H ? { camera: !!H.camera, renderer: !!H.renderer, frames: H.frames || 0, canvas: (() => { const c = document.querySelector('canvas'); return c ? [c.width, c.height, getComputedStyle(c).display, getComputedStyle(c).opacity] : null; })() } : null;
    }).catch(() => null);
    const pageErrors = collector.pageErrors || [];
    const ok = booted && missing.length === 0 && shots.every((s) => s.camera === 'found');
    const out = {
      ok,
      verdict: ok ? 'PASS' : 'FAIL',
      build,
      world,
      booted,
      bootWhy,
      lastSeen,
      gameStylesheet: cssSeen,
      finalHook,
      metroLogPresent: metroLog,
      camera: shots.map((s) => ({ name: s.name, camera: s.camera, released: s.released, frame: s.frame })),
      gpuProbe: probe,
      screenshots: shots,
      missing,
      pageErrors: pageErrors.slice(0, 5),
    };
    console.log(JSON.stringify(out));
    return ok ? 0 : 1;
  } finally {
    try { if (browser) await browser.close(); } catch { /* already gone */ }
    try { if (chromeProc) chromeProc.kill(); } catch { /* already gone */ }
    try { if (serveProc) serveProc.kill(); } catch { /* already gone */ }
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch { /* locked */ }
  }
}

main().then((code) => process.exit(code), (e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
