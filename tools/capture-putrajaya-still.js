// Capture the PUTRAJAYA_TEST title-card still through the game's own camera.
// Boots builds/putrajaya_test via the verify harness recipe (fresh-profile system
// Chrome, loopback ports, CDP only - never a hand-launched :9222), settles at the
// spawn, screenshots with the settle -> shoot -> flush -> shoot discipline, and
// encodes 1280x720 WebP via sharp into the overlay title dir.
// Fallback (UI-SPEC-defined, recorded never silent): if capture or boot fails,
// write a solid #0d131a 1280x720 WebP and report source solid-fallback (exit 0).
// Only a sharp/write failure exits 2.
// Usage: node tools/capture-putrajaya-still.js [--build builds/putrajaya_test]
// Exit codes: 0 ok (game-camera or recorded solid-fallback), 2 harness error.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');

const REPO = path.resolve(__dirname, '..');
const OUT_REL = 'mods/ampang/overlay/title/putrajaya_test-still.webp';
const OUT = path.join(REPO, OUT_REL);
const SIDECAR = path.join(REPO, 'mods/putrajaya_test/overlay/generation-record.json');

function argValue(flag, dflt) {
  const i = process.argv.indexOf(flag);
  if (i < 0) return dflt;
  const v = process.argv[i + 1];
  if (!v || v.startsWith('--')) throw new Error(`${flag} requires a value`);
  return v;
}

function writeSolidFallback(sharp) {
  // UI-SPEC fallback rendering: solid #0d131a card placeholder at the locked size.
  const [r, g, b] = [0x0d, 0x13, 0x1a];
  const raw = Buffer.alloc(1280 * 720 * 4);
  for (let i = 0; i < raw.length; i += 4) { raw[i] = r; raw[i + 1] = g; raw[i + 2] = b; raw[i + 3] = 255; }
  return sharp(raw, { raw: { width: 1280, height: 720, channels: 4 } })
    .webp({ quality: 80 }).toFile(OUT)
    .then((info) => ({ ok: true, source: 'solid-fallback', file: OUT_REL, bytes: info.size }));
}

async function captureGameCamera(build) {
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
      const finish = (v) => { resolve(v); };
      serveProc.stdout.on('data', (d) => {
        buf += d;
        const nl = buf.indexOf('\n');
        if (nl < 0) return;
        try {
          const info = JSON.parse(buf.slice(0, nl));
          finish(info.ok ? info : null);
        } catch { finish(null); }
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
        l.id = id;
        l.rel = 'stylesheet';
        l.crossOrigin = '';
        l.href = '/assets/index-EZerhYt4.css';
        document.head.appendChild(l);
      });
    });
    await page.addInitScript(VERIFY.gpuInitScript);
    await page.addInitScript(VERIFY.baseInitScript);

    await page.goto(`http://localhost:${servePort}/?map=putrajaya_test&nointro`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    // Boot, mirroring the proven verify.js sequence: wait out the intro glass,
    // then dismiss any story screen (button first, Enter as backup).
    for (let i = 0; i < 20; i++) {
      await page.waitForTimeout(2000);
      const t = await page.locator('body').innerText().catch(() => '');
      if (!/THROUGH THE GLASS/.test(t)) break;
    }
    for (let i = 0; i < 15; i++) {
      const t = await page.locator('body').innerText().catch(() => '');
      if (!/INCOMING MESSAGE|LET'S RIDE/.test(t)) break;
      await page.locator('button.story-screen__go').first().click({ timeout: 3000 }).catch(() => {});
      await page.keyboard.press('Enter').catch(() => {});
      await page.waitForTimeout(2000);
    }
    // Settle at spawn, then roll forward briefly so the chase camera shows the
    // road network instead of the stationary near-black spawn frame.
    await page.waitForTimeout(3000);
    await page.keyboard.down('w').catch(() => {});
    await page.waitForTimeout(2500);
    await page.keyboard.up('w').catch(() => {});
    await page.waitForTimeout(1500);
    await page.screenshot({ animations: 'disabled' }); // settle shot (discarded)
    const first = await page.screenshot({ animations: 'disabled' });
    await page.waitForTimeout(900);
    const second = await page.screenshot({ animations: 'disabled' });
    const png = second.length >= first.length ? second : first;
    const sharp = require(path.join(REPO, 'node_modules', 'sharp'));
    const info = await sharp(png).resize(1280, 720).webp({ quality: 80 }).toFile(OUT);
    return { ok: true, source: 'game-camera', file: OUT_REL, bytes: info.size };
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
    verdict = await captureGameCamera(build);
  } catch (e) {
    console.error(`capture failed (${e.message}) - writing recorded solid fallback`);
    verdict = await writeSolidFallback(sharp);
  }
  // Record provenance in the sidecar (preserve field order, 2-space JSON + trailing newline).
  const sc = JSON.parse(fs.readFileSync(SIDECAR, 'utf8'));
  sc.still.source = verdict.source;
  fs.writeFileSync(SIDECAR, JSON.stringify(sc, null, 2) + '\n');
  console.log(JSON.stringify(verdict));
})().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
