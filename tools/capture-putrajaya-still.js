// Capture the PUTRAJAYA_TEST title-card still through the game's own camera.
// Uses the verify harness's probe seam (serve --probe + announce hash) to pin an
// oblique QA camera over the generated world, then screenshots with the
// settle -> shoot -> flush -> shoot discipline and encodes 1280x720 WebP via sharp
// into the overlay title dir.
// Fallback (UI-SPEC-defined, recorded never silent): if the frame is unusably dark
// or boot fails, write a solid #0d131a 1280x720 WebP and report solid-fallback
// (exit 0). Only a sharp/write failure exits 2.
// Usage: node tools/capture-putrajaya-still.js [--build builds/putrajaya_test]
// Exit codes: 0 ok (game-camera or recorded solid-fallback), 2 harness error.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');

const REPO = path.resolve(__dirname, '..');
const OUT_REL_DEFAULT = 'mods/ampang/overlay/title/putrajaya_test-still.webp';
const OUT_REL = (() => { const i = process.argv.indexOf('--out'); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : OUT_REL_DEFAULT; })();
const NO_SIDECAR = process.argv.includes('--no-sidecar');
const OUT = path.join(REPO, OUT_REL);
const SIDECAR = path.join(REPO, 'mods/putrajaya_test/overlay/generation-record.json');
const ANNOUNCE = '#pt-still-probe';
// Oblique QA pose over the lake-facing side of the Putra Mosque core: high enough
// to read the road network, angled to show the water edge and the street grid.
const POSE_DEFAULT = { from: [-450, 200, 420], look: [-80, 0, -60] };
const tri = (v, d) => { if (!v) return d; const p = v.split(',').map(Number); if (p.length !== 3 || p.some((n) => !Number.isFinite(n))) throw new Error('pose must be x,y,z'); return p; };
const POSE = { from: tri(argValue('--from', null), POSE_DEFAULT.from), look: tri(argValue('--look', null), POSE_DEFAULT.look) };

function argValue(flag, dflt) {
  const eq = process.argv.find((a) => a.startsWith(flag + '='));
  if (eq) return eq.slice(flag.length + 1);
  const i = process.argv.indexOf(flag);
  if (i < 0) return dflt;
  const v = process.argv[i + 1];
  if (!v || v.startsWith('--')) throw new Error(`${flag} requires a value`);
  return v;
}

async function writeSolidFallback(sharp) {
  const raw = Buffer.alloc(1280 * 720 * 4);
  for (let i = 0; i < raw.length; i += 4) { raw[i] = 0x0d; raw[i + 1] = 0x13; raw[i + 2] = 0x1a; raw[i + 3] = 255; }
  const info = await sharp(raw, { raw: { width: 1280, height: 720, channels: 4 } }).webp({ quality: 80 }).toFile(OUT);
  return { ok: true, source: 'solid-fallback', file: OUT_REL, bytes: info.size };
}

async function captureGameCamera(build, sharp) {
  const { chromium } = require('playwright-core');
  const VERIFY = require(path.join(REPO, 'toolkit', 'lib', 'verify.js'));
  const browserExe = VERIFY.findBrowser();
  if (!browserExe) throw new Error('no Chrome/Edge found');
  const servePort = await VERIFY.freePort();
  const cdpPort = await VERIFY.freePort();
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tk-putrajaya-still-'));
  let serveProc = null, chromeProc = null, browser = null;
  try {
    serveProc = spawn(process.execPath, ['toolkit/index.js', 'serve', build, '--port', String(servePort), '--probe'], { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'] });
    const up = await new Promise((resolve) => {
      let buf = '';
      const finish = (v) => resolve(v);
      serveProc.stdout.on('data', (d) => {
        buf += d;
        const nl = buf.indexOf('\n');
        if (nl < 0) return;
        try { const info = JSON.parse(buf.slice(0, nl)); finish(info.ok ? info : null); } catch { finish(null); }
      });
      serveProc.on('error', () => finish(null));
      setTimeout(() => finish(null), 15000);
    });
    if (!up) throw new Error(`serve failed on port ${servePort}`);
    if (!up.probe || !up.probe.init) throw new Error(`serve refused the probe: ${(up.probe && up.probe.error) || up.error || 'no probe payload'}`);

    chromeProc = spawn(browserExe, [
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${profileDir}`,
      '--headless=new',
      '--no-first-run',
      '--no-default-browser-check',
      '--window-size=1280,720',
      'about:blank',
    ], { stdio: 'ignore' });
    if (!(await VERIFY.waitForCdp(cdpPort, 30000))) throw new Error('CDP did not come up');

    browser = await chromium.connectOverCDP(`http://localhost:${cdpPort}`);
    const ctx = browser.contexts()[0] || (await browser.newContext());
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => {
        const id = 'pt-game-style';
        if (document.getElementById(id)) return;
        const l = document.createElement('link');
        l.id = id; l.rel = 'stylesheet'; l.crossOrigin = '';
        l.href = '/assets/index-EZerhYt4.css';
        document.head.appendChild(l);
      });
    });
    await page.addInitScript(VERIFY.gpuInitScript);
    await page.addInitScript(VERIFY.baseInitScript);
    // Probe seam: the served probe entry re-exports the boot main and binds the
    // camera factory to __lmHook; inject only when the announce hash matches.
    await page.addInitScript(({ src, announce }) => {
      if (location.hash !== announce) return;
      window.__lmHook = window.__lmHook || { camera: null, scene: null, renderer: null, loops: 0, armed: false };
      (0, eval)('(function(){\n' + src + '\n})();');
    }, { src: up.probe.init, announce: ANNOUNCE });

    await page.goto(`http://localhost:${servePort}/?map=putrajaya_test&nointro${ANNOUNCE}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    // Boot: the hook goes live only at the boot main's final statement.
    const deadline = Date.now() + 240000;
    let live = false;
    while (Date.now() < deadline) {
      await page.waitForTimeout(2000);
      const st = await page.evaluate(() => {
        const H = window.__lmHook;
        return H ? { live: !!H.live, camera: !!H.camera } : null;
      }).catch(() => null);
      if (st && st.live && st.camera) { live = true; break; }
    }
    if (!live) throw new Error('probe hook never went live');
    // Dismiss story if it opened, then pin the QA camera through the game loop.
    for (let i = 0; i < 15; i++) {
      const t = await page.locator('body').innerText().catch(() => '');
      if (!/INCOMING MESSAGE|LET'S RIDE/.test(t)) break;
      await page.locator('button.story-screen__go').first().click({ timeout: 3000 }).catch(() => {});
      await page.keyboard.press('Enter').catch(() => {});
      await page.waitForTimeout(2000);
    }
    await page.evaluate(({ from, look }) => {
      const H = window.__lmHook;
      H.pinCam = H.camera;
      H.pin = [from[0], from[1], from[2], look[0], look[1], look[2]];
      H.rendered = false;
    }, POSE);
    await page.waitForTimeout(1500);
    await page.screenshot({ animations: 'disabled' }); // settle shot (discarded)
    const first = await page.screenshot({ animations: 'disabled' });
    await page.waitForTimeout(900);
    const second = await page.screenshot({ animations: 'disabled' });
    const png = second.length >= first.length ? second : first;
    // Judge the frame before accepting it: a near-black shot is not a still.
    const meta = await sharp(png).metadata();
    const stats = await sharp(png).stats();
    const maxCh = Math.max(...stats.channels.map((c) => c.max));
    if (maxCh < 30) throw new Error(`frame unusably dark (max channel ${maxCh}) - not a still`);
    const info = await sharp(png).resize(1280, 720).webp({ quality: 80 }).toFile(OUT);
    return { ok: true, source: 'game-camera', file: OUT_REL, bytes: info.size, pngSize: [meta.width, meta.height], maxChannel: maxCh };
  } finally {
    try { if (browser) await browser.close(); } catch { /* already gone */ }
    try { if (chromeProc) chromeProc.kill(); } catch { /* already gone */ }
    try { if (serveProc) serveProc.kill(); } catch { /* already gone */ }
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch { /* best effort */ }
  }
}

(async () => {
  const build = argValue('--build', 'builds/putrajaya_test');
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const sharp = require(path.join(REPO, 'node_modules', 'sharp'));
  let verdict;
  try {
    verdict = await captureGameCamera(build, sharp);
  } catch (e) {
    console.error(`capture failed (${e.message}) - writing recorded solid fallback`);
    verdict = await writeSolidFallback(sharp);
  }
  if (!NO_SIDECAR) {
    const sc = JSON.parse(fs.readFileSync(SIDECAR, 'utf8'));
    sc.still.source = verdict.source;
    fs.writeFileSync(SIDECAR, JSON.stringify(sc, null, 2) + '\n');
  }
  console.log(JSON.stringify(verdict));
})().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
