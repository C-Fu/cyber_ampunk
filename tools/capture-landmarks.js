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
//          [--map ampang] [--out builds/verify-artifacts/landmarks] [--pose batu-foot]
// Exit codes: 0 every expected landmark has a PNG and the boot markers passed,
//             1 a landmark is missing a PNG / the boot failed, 2 harness error.
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright-core');
const VERIFY = require('../toolkit/lib/verify.js');
const LMK = require('./landmarks/data.js');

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


// Placed landmarks from the overlay map: name → {x, yOff, z, rotY, scale} (the engine's
// stride-6 field order: rotY at +4, scale at +5).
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

// Page-side: does the game instance the expected landmark AT its placement while the camera is
// pinned? Reads the game's own instance matrices (not the map file), so a landmark that the
// camera or the occluder buffer hides is still proven present, and one that the kit/map never
// placed is caught. Returns { found, at, count, drawn } for the closest landmark draw.
async function landmarkAtPose(page, x, z, scale = 1) {
  return page.evaluate(({ px, pz, scale }) => {
    const H = window.__lmHook;
    const out = { found: false, at: null, count: 0, drawn: 0, best: null };
    if (!H || !H.scene) return out;
    H.scene.traverse((o) => {
      if (!o.name || !/^city:landmarks:\d+:lod/.test(o.name) || !o.isInstancedMesh) return;
      if (o.count > 0) out.drawn += 1;
      const m = o.instanceMatrix.array;
      for (let i = 0; i < o.count; i++) {
        const dx = m[i * 16 + 12] - px;
        const dz = m[i * 16 + 14] - pz;
        const d = Math.hypot(dx, dz);
        if (!out.best || d < out.best.d) out.best = { draw: o.name, d: Number(d.toFixed(2)), at: [Number(m[i * 16 + 12].toFixed(1)), Number(m[i * 16 + 14].toFixed(1))] };
        if (d <= 1.5) { out.found = true; out.at = out.best.at; out.count = o.count; out.draw = o.name; }
      }
    });
    // Which world-space box each landmark instance occupies (per-LOD geometry bounds × the
    // instance matrix), so a shot can tell "the world is there but the camera looks past it"
    // from "the draw is empty". Also reports where the camera is relative to it.
    const seen = [];
    H.scene.traverse((o) => {
      if (!o.name || !/^city:landmarks:\d+:lod/.test(o.name) || !o.isInstancedMesh || !o.geometry) return;
      const g = o.geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      const bb = g.boundingBox;
      const m = o.instanceMatrix.array;
      for (let i = 0; i < o.count; i++) {
        const e = m.slice(i * 16, i * 16 + 16);
        if (Math.abs(e[12] - px) > 1.5 || Math.abs(e[14] - pz) > 1.5) continue;
        const sy = scale;
        seen.push({ draw: o.name, base: Number((bb.min.y * sy + e[13]).toFixed(1)), top: Number((bb.max.y * sy + e[13]).toFixed(1)), count: o.count });
      }
    });
    // The model box straight from the group's lod0 geometry (index → asset). Positioning a big
    // landmark can force its LOD1, so the seen[] box may already be decimated; this one is not.
    let model = null;
    const group = H.scene.getObjectByName('city:landmarks');
    if (group && group.children.length) {
      const near = [];
      for (const o of group.children) {
        if (!/lod0$/.test(o.name || '') || !o.geometry) continue;
        const g = o.geometry;
        if (!g.boundingBox) g.computeBoundingBox();
        const bb = g.boundingBox;
        near.push({ draw: o.name, base: Number(bb.min.y.toFixed(1)), top: Number(bb.max.y.toFixed(1)), tris: (g.index ? g.index.count : g.attributes.position.count) / 3 });
      }
      model = near;
    }
    const cam = H.camera;
    return { found: true, seen, model, cam: cam ? [Number(cam.position.x.toFixed(1)), Number(cam.position.y.toFixed(1)), Number(cam.position.z.toFixed(1))] : null };
  }, { px: x, pz: z, scale }).catch((e) => ({ found: false, error: String(e && e.message ? e.message : e) }));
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
  // Defaults are in landmark heights, resolved once the landmark's own height is known
  // (`--height`/`--look-height` are absolute overrides).
  const heightArg = arg('--height', null);
  const lookArg = arg('--look-height', null);
  const bearing = Number(arg('--bearing', '0'));
  // A wide landmark is shot from a rotated bearing: a cardinal approach is blocked by the
  // mid-ground city, while the 3/4 view keeps the deck's span readable.
  const wideBearing = Number(arg('--wide-bearing', '60')) * (Math.PI / 180);
  // A close approach: a street-level shot along each landmark's own viewing bearing, aimed at
  // `--close-look` metres. The wide shot proves the whole landmark in the live frame; the close
  // shot proves the detail (a sign, a flight of stairs) reads at the scale a driver meets it.
  const close = String(arg('--close', ''));
  // Named evidence poses. `batu-foot` (LANDMARK-05): a foot-level shot on Batu Caves' south
  // approach, aimed at the authored foot pieces (Murugan statue, stair piers, gopuram,
  // rainbow stringers — model x≈5, height≈12, z≈20 in deployed kit units, scaled by the
  // placement) instead of the placement centre, so the gold/rainbow rows are judged at the
  // scale a driver meets them. Reuses the close-shot machinery below; writes
  // `landmark-<name>-foot.png`. Explicit --close/--aim still win over the pose defaults.
  const pose = String(arg('--pose', ''));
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
      // The serve line is newline-terminated; never wait for stdout to close (it stays open for
      // the server's lifetime) or every capture would hang until the 10 s timeout.
      const nl = buf.indexOf('\n');
      if (nl < 0) return;
      try {
        const info = JSON.parse(buf.slice(0, nl));
        if (info.ok && (!info.probe || info.probe.url)) resolve(info);
        else resolve(null);
      } catch { resolve(null); }
    };
    serveProc.stdout.on('data', onData);
    // Listeners are removed once the announce is consumed so the process can exit cleanly.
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
      const _dbg = (m) => console.log(['  ' + name + ': '].concat(m).join(''));
      const sized = await page.evaluate(({ px, pz }) => {
        const out = { height: null, found: [], box: null };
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
            out.box = {
              size: [(bb.max.x - bb.min.x) * Math.hypot(e[0], e[1], e[2]), (bb.max.y - bb.min.y) * Math.hypot(e[4], e[5], e[6]), (bb.max.z - bb.min.z) * Math.hypot(e[8], e[9], e[10])].map((v) => Number(v.toFixed(1))),
              draw: o.name,
            };
            out.found.push(o.name);
          }
        });
        return out;
      }, { px: p.x, pz: p.z }).catch(() => ({ height: null, found: [], box: null }));
      // The scene only instances what the current camera can see (LOD/distanced streaming), so a
      // landmark that is not yet instanced falls back to the kit height the gate already proves.
      const row = LMK.byName(name);
      const scale = (row && row.placement && row.placement.scale) || 1;
      const h = Math.max(sized.height || kitHeight(name) || 0, 2);
      const height = heightArg !== null ? Number(heightArg) : Math.max(h * 0.12, 4);
      const lookHeight = lookArg !== null ? Number(lookArg) : h * 0.4;
      // Frame the whole landmark: with a 62° vertical fov a camera at distance d covers
      // ±tan(31°)·d ≈ ±0.6·d vertically around the aim point, so it must stand ~1.1·h away to
      // hold the full shaft (h/2 above and below the middle) with a ~20 % margin. The camera
      // sits at mid-height and looks at the landmark's middle, so its base stays in frame.
      // A low, near-horizontal view then backs off by whatever the LEVEL camera at its own
      // eyeline covers above the aim point (0.8·d·tan(fov/2)), so the crown always fits.
      const fov = Number(arg('--fov', '62'));
      const half = Math.tan((fov / 2) * (Math.PI / 180));
      const eyeH = Math.max(height, h * 0.12);
      const aim = Math.max(lookHeight, h * 0.4);
      // A wide, low landmark (a deck or a long bridge) is framed by its CHORD, not by its crown:
      // the camera then stands ~1.4·span back at deck level, so adjacent towers cannot swallow it.
      const spanX = row && row.hull ? Math.max(...row.hull.map((b) => (b[3] - b[0]) * scale)) : 0;
      // A street set (kind 'sign') is a low, wide structure whose name board faces across its
      // avenue, so it is read level from the side at eye height, in a single level shot.
      const signKind = !!(row && row.kind === 'sign');
      const wide = !signKind && spanX > 2.5 * h;
      // A short landmark is aimed at the middle (a blank sky above it); a tall one at ~0.4 of its
      // crown so the shaft fills the frame.
      const aimWide = Math.max(h / 2, 2.5);
      const above = wide ? 0 : h - aim;
      // Which side to stand on: the half of the model its hull does NOT occupy (a station
      // straddles its avenue, so the road side is where a driver reads it; a plaza deck is viewed
      // from beside its long edge). The aim then uses the model's REAL box, read from the live
      // scene below, because a big landmark viewed from afar is instanced at LOD1 and its
      // decimated box is NOT the model's height.
      let hx = 0;
      let hz = 0;
      let side = bearing;
      if (row && Array.isArray(row.hull) && row.hull.length) {
        const bb = row.hull.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2]), Math.max(a[3], b[3]), Math.max(a[4], b[4]), Math.max(a[5], b[5])], [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
        hx = (bb[0] + bb[3]) / 2;
        hz = (bb[2] + bb[5]) / 2;
        const reach = ((bb[3] - bb[0]) + (bb[5] - bb[2])) * 0.8;
        let best = { score: -Infinity, b: bearing };
        for (const b of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
          const bx = hx + Math.sin(b) * reach;
          const bz = hz + Math.cos(b) * reach;
          const free = row.hull.every((q) => bx < q[0] || bx > q[3] || bz < q[2] || bz > q[5]);
          const score = (free ? 10 : 0) + Math.cos(b - bearing) * 2;
          if (score > best.score) best = { score, b };
        }
        side = best.b;
      }
      const cx = p.x + hx * scale;
      const cz = p.z + hz * scale;
      const frame = signKind
        ? { distance: Math.max(distance, spanX * 0.75, h * 2.2), height: eyeH, lookHeight: aim, bearing: side }
        : wide
        ? { distance: Math.max(distance, spanX * 0.75, h * 2), height: Math.max(eyeH, h * 0.6), lookHeight: aimWide, bearing: side }
        : {
            distance: Math.max(distance, h * 1.1, above / (0.8 * half)),
            height: eyeH,
            lookHeight: aim,
            bearing: side,
          };
      void above;
      try { cam = await focusLandmark(page, { x: cx, y: groundY, z: cz }, frame); } catch (e) { cam = { camera: null, reason: String(e && e.message ? e.message : e) }; }
      if (!cam.camera || cam.camera !== 'found') {
        console.log(`  ${name}: focus failed ${JSON.stringify(cam)} at frame ${JSON.stringify(frame)}`);
      }
      // Confirm the camera sees it: pin the focused pose through the game's own frame loop, then
      // read the live instance matrices and the camera — the landmark either instances at its
      // placement and projects inside the viewport, or it does not (judged, not assumed).
      if (cam.camera === 'found') {
        const from = [cx + Math.sin(frame.bearing) * frame.distance, frame.height, cz + Math.cos(frame.bearing) * frame.distance];
        await page.evaluate(({ from, look }) => {
          const H = window.__lmHook;
          H.pinCam = H.camera;
          H.pin = [from[0], from[1], from[2], look[0], look[1], look[2]];
          H.rendered = false;
        }, { from, look: [cx, frame.lookHeight, cz] }).catch(() => {});
        await page.waitForTimeout(700);
        const seen = await page.evaluate(({ px, pz, scale }) => {
          const H = window.__lmHook;
          const c = H.camera;
          const out = { drawn: 0, hit: null, ndc: null, inView: false };
          H.scene.traverse((o) => {
            if (!o.name || !/^city:landmarks:\d+:lod\d$/.test(o.name) || !o.count) return;
            out.drawn += 1;
            const mm = o.instanceMatrix.array;
            for (let i = 0; i < o.count; i++) {
              if (Math.abs(mm[i * 16 + 12] - px) > 1.5 || Math.abs(mm[i * 16 + 14] - pz) > 1.5) continue;
              out.hit = o.name;
              const p = c.position.clone().set(mm[i * 16 + 12], mm[i * 16 + 13], mm[i * 16 + 14]).project(c);
              out.ndc = [Number(p.x.toFixed(2)), Number(p.y.toFixed(2)), Number(p.z.toFixed(3))];
              out.inView = Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 && p.z < 1;
            }
          });
          out.cam = [Number(c.position.x.toFixed(1)), Number(c.position.y.toFixed(1)), Number(c.position.z.toFixed(1))];
          void scale;
          return out;
        }, { px: p.x, pz: p.z, scale: p.scale || 1 }).catch((e) => ({ error: String(e) }));
        cam.inView = seen;
        console.log(`  ${name}: camera ${JSON.stringify(seen.cam)} -> ${seen.hit ? `instanced ${seen.hit}` : 'NOT instanced'} ndc=${JSON.stringify(seen.ndc)} inView=${seen.inView}`);
      }
      // The focus re-applies its pose in the rAF callback that immediately precedes the draw, so
      // the screenshot must not wait: the next painted frame is already the framed one.
      const file = cam.camera === 'found'
        ? path.join(outDir, `landmark-${name}.png`)
        : path.join(outDir, `landmark-${name}-context.png`);
      await page.screenshot({ path: file, animations: 'disabled' });
      shots.push({ name, file, camera: cam.camera, placement: p, height: h, sized: sized.found, seen: sized.seen, frame: cam, inView: cam.inView || null });
      // HUD-free artifact (the scene pixels are unchanged; only the overlay is hidden for the
      // shot): the landmark must be judged on its own geometry, not behind the tutorial cards.
      const clean = path.join(outDir, `landmark-${name}-clean.png`);
      const hid = await page.evaluate(() => {
        // Fixed-position chrome (minimap, key strip) and any overlay card that carries its own
        // fixed backdrop (the inbox / mission toasts are not themselves `position: fixed`).
        const els = [...document.querySelectorAll('body *')].filter((el) => {
          if (el.tagName === 'CANVAS' || el.querySelector('canvas')) return false;
          const r = el.getBoundingClientRect();
          if (r.width <= 40 || r.height <= 20) return false;
          if (getComputedStyle(el).position === 'fixed') return true;
          const t = (el.textContent || '').slice(0, 160);
          return /INCOMING\s*·\s*LINK/i.test(t) || /READ MESSAGE/i.test(t) || /SIGIL SIGNAL/i.test(t);
        });
        els.forEach((el) => { el.dataset.lmHud = el.style.visibility; el.style.visibility = 'hidden'; });
        return els.length;
      }).catch(() => 0);
      // Re-pin the FINAL pose for the HUD-free artifact: the frame that draws with the pin armed
      // is the evidence; the clean copy differs only in the removed overlay.
      await page.evaluate(({ from, look }) => {
        const H = window.__lmHook;
        H.pinCam = H.camera;
        H.pin = [from[0], from[1], from[2], look[0], look[1], look[2]];
        H.rendered = false;
        void H.camera;
      }, { from: [cx + Math.sin(frame.bearing) * frame.distance, frame.height, cz + Math.cos(frame.bearing) * frame.distance], look: [cx, frame.lookHeight, cz] }).catch(() => {});
      await page.waitForTimeout(250);
      await page.screenshot({ path: clean, animations: 'disabled' });
      shots[shots.length - 1].clean = clean;
      shots[shots.length - 1].hudHidden = hid;
      // Close approach (opt-in per run): the same live camera, moved in along the landmark's
      // viewing bearing, aimed at the stated height — the detail a driver actually meets.
      const batuFoot = pose === 'batu-foot' && name === 'twr_batu_caves';
      if (close || batuFoot) {
        // The close approach is framed from the landmark's REAL placed extents (its world box
        // from the live lod0 geometry × the instance), not from a fixed metre count: a mall
        // taller than its depth needs a farther stand, and a 60 m stand for it put the camera
        // against its wall. `--close <0>:{height}:{look}:{bearing}` keeps the requested aim and
        // bearing while the distance is derived.
        // batu-foot defaults, tuned 2026-12-05: 55 m due south of the foot aim, camera
        // 25 m above it looking 5 m below it — far enough to hold statue + gopuram +
        // piers, close and high enough that the foreground city (the 70 m clearance
        // ends ~26 m south of the foot) does not swallow the shot. A 110 m stand put
        // the camera inside a generated tower east of the approach.
        const [cd, ch, cl, cb] = close ? close.split(':').map(Number) : [55, 25, -5, 0];
        const lb = sized.box;
        const across = lb ? Math.max(lb.size[0], lb.size[2]) : Math.max(spanX, h);
        const cdEff = Number.isFinite(cd) && cd > 0 ? cd : Math.max(h * 1.05, across * 1.2, 45);
        const target2 = { x: p.x, y: groundY, z: p.z };
        // `--aim x:y:z` aims the close shot at a point of the landmark (a gantry sign, a lit
        // entrance) instead of its footprint centre, while the stand-off distance is unchanged.
        const aim = arg('--aim', null);
        if (aim) {
          const [ax, ay, az] = String(aim).split(':').map(Number);
          if ([ax, ay, az].every(Number.isFinite)) { target2.x = ax; target2.y = ay; target2.z = az; }
        } else if (batuFoot) {
          // Foot centre in world units: placement + the deployed-model foot box centre
          // (x 5, height 12, z 20) at the placement scale — between the gopuram (z 20..24)
          // and the piers/statue (z 14..20), at stringer height.
          const s = p.scale || 1;
          target2.x = p.x + 5 * s;
          target2.y = groundY + 12 * s;
          target2.z = p.z + 20 * s;
        }
        let near = { camera: null, reason: 'close not attempted' };
        try {
          near = await focusLandmark(page, target2, {
            distance: cdEff,
            height: Number.isFinite(ch) ? ch : Math.max(eyeH, h * 0.2),
            lookHeight: Number.isFinite(cl) ? cl : h * 0.45,
            bearing: Number.isFinite(cb) ? cb : wideBearing,
          });
        } catch (e) { near = { camera: null, reason: String(e && e.message ? e.message : e) }; }
        const closeFile = path.join(outDir, batuFoot ? `landmark-${name}-foot.png` : `landmark-${name}-close.png`);
        await page.screenshot({ path: closeFile, animations: 'disabled' });
        shots[shots.length - 1].close = { file: closeFile, camera: near.camera, frame: near, ...(pose ? { pose } : {}) };
      }
      // Liveness proof, read AFTER the shot: the live render loop has drawn N frames since boot and
      // the scene it drew has M objects. A shot with frames=0 is not a frame of this app.
      const proof = await page.evaluate(() => {
        const H = window.__lmHook;
        const scene = H && H.scene;
        let objects = 0;
        let instanced = 0;
        let visibleInstances = 0;
        if (scene) {
          scene.traverse((o) => {
            objects++;
            if (o.isInstancedMesh) { instanced++; if (o.visible) visibleInstances += o.count; }
          });
        }
        return { frames: Number(globalThis.__lmRenders || 0), up: Number(globalThis.__lmUp || 0), objects, instanced, visibleInstances };
      }).catch(() => null);
      shots[shots.length - 1].proof = proof;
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
    // PASS needs the app's own render loop to have drawn the world behind every shot: a camera
    // pose is only evidence when real frames exist, and the scene they drew is populated.
    const unproven = shots.filter((s) => !s.proof || !(s.proof.frames > 0) || s.proof.objects < 100 || s.proof.visibleInstances < 1);
    for (const s of unproven) missing.push({ name: s.name, reason: `no live render proof (${JSON.stringify(s.proof)})` });
    // Presence + view: the game's own instance list must carry the landmark at the map's
    // placement while the final pose is pinned, and that instance must project inside the frame.
    // A landmark that never instances is a kit/map defect; one framed off-screen is a bad shot.
    const absent = shots.filter((s) => !(s.inView && s.inView.hit));
    for (const s of absent) missing.push({ name: s.name, reason: `not instanced at its placement (${JSON.stringify(s.inView)})` });
    const offFrame = shots.filter((s) => s.inView && s.inView.hit && !s.inView.inView);
    for (const s of offFrame) missing.push({ name: s.name, reason: `instanced but outside the frame (ndc ${JSON.stringify(s.inView.ndc)})` });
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
      camera: shots.map((s) => ({ name: s.name, camera: s.camera, released: s.released, frame: s.frame, proof: s.proof, clean: s.clean, inView: s.inView, ...(s.close ? { close: s.close } : {}) })),
      gpuProbe: probe,
      screenshots: shots,
      missing,
      pageErrors: pageErrors.slice(0, 5),
    };
    // The verdict is written next to the PNGs so each artifact carries its own evidence
    // (frame proof + pose) instead of relying on a console capture that a later run overwrites.
    fs.writeFileSync(path.join(outDir, 'capture-landmarks.json'), JSON.stringify(out, null, 2));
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
