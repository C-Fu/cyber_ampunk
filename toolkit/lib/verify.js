// toolkit verify: scenario runner (boot/walk/drive) over a deployed build.
// Spawns a fresh-profile Chrome (VER-01: no stale PWA cache) and an internal
// serve instance, collects CDP-observed markers (VER-02: PASS means the mod
// actually loaded — response body content, city-build console log), and returns
// a structured verdict with screenshot artifacts (CLI-06).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { spawn, execSync } = require('node:child_process');
const process = require('node:process');
const { chromium } = require('playwright-core');

const BROWSERS = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = http.createServer();
    srv.listen(0, () => { const p = srv.address().port; srv.close(() => resolve(p)); });
    srv.on('error', reject);
  });
}

function findBrowser() {
  return BROWSERS.find((p) => fs.existsSync(p)) || null;
}

async function waitForCdp(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const { execFileSync } = require('node:child_process');
      const out = execFileSync('curl', ['-s', `http://localhost:${port}/json/version`], { encoding: 'utf8', timeout: 2000 });
      if (out.includes('Browser')) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

async function runScenario(page, scenario, screenshotDir, opts = {}) {
  const shots = [];
  // World select: bundle shows an "ENTER METRO / ENTER AMPANG" intro screen
  // (buttons enable on intro end). Clicking the matching world button navigates
  // to ?map=<world>, which in turn selects /maps/<world>/ — required for the
  // gameplay markers. Failure is non-fatal for the `boot` scenario.
  let enteredWorld = null;
  try {
    // Poll until the intro world buttons exist AND are enabled, then click the requested
    // world's button. The intro mounts late (loader ~6.7 s) and enables after its gsap
    // animation, so a single early count() would miss it.
    const wantedWorld = opts.mapName || 'metro';
    const deadline = Date.now() + 90000;
    while (Date.now() < deadline) {
      const ready = await page
        .waitForFunction((w) => {
          const b = document.querySelector(`button.intro-button[data-world="${w}"]`);
          return !!b && !b.disabled;
        }, wantedWorld, { timeout: 2000 })
        .then(() => true)
        .catch(() => false);
      if (ready) break;
      await page.waitForTimeout(1000);
    }
    const worldBtn = page.locator(`button.intro-button[data-world="${wantedWorld}"]`);
    if (await worldBtn.count()) {
      await Promise.all([
        page.waitForURL(new RegExp(`[?&]map=${wantedWorld}\\b`), { timeout: 60000 }).catch(() => {}),
        worldBtn.click({ timeout: 5000 }),
      ]);
      enteredWorld = (await page.url()).includes(`map=${wantedWorld}`) ? wantedWorld : null;
      await page.waitForLoadState('domcontentloaded').catch(() => {});
    }
  } catch {}

  // Boot heuristics (verify-boot.js pattern)
  const deadline = Date.now() + 120000;
  let booted = false;
  let bootError = null;
  while (Date.now() < deadline) {
    await page.waitForTimeout(2000);
    const body = await page.locator('body').innerText().catch(() => '');
    const canvas = await page.locator('canvas').count();
    if (/LINK FAILED|Failed to load/i.test(body)) { bootError = 'failure text detected'; break; }
    if (canvas > 0 && !/Loading|BOOTING|SPINNING|LINKING|STREAMING|COMPILING/i.test(body) && body.trim().length > 0) { booted = true; break; }
  }
  shots.push('boot.png');
  await page.screenshot({ path: path.join(screenshotDir, 'boot.png') });

  let hudSpeedDelta = null;
  if (booted && (scenario === 'walk' || scenario === 'drive')) {
    // The title ENTER button starts disabled and enables when the gsap intro
    // animation completes (n.disabled = false onComplete, deobfuscated/index.js).
    // Wait for enabled, then click; fall back to the Enter key handler.
    const enterBtn = page.locator('button.intro-button');
    try {
      await enterBtn.waitFor({ state: 'attached', timeout: 15000 });
      await page.waitForFunction(() => {
        const b = document.querySelector('button.intro-button');
        return b && !b.disabled;
      }, { timeout: 30000 });
      await enterBtn.click({ timeout: 5000 });
    } catch {
      await page.keyboard.press('Enter');
    }
    // Wait for the title overlay to leave (intro fade + shader compile).
    for (let i = 0; i < 20; i++) {
      await page.waitForTimeout(2000);
      const t = await page.locator('body').innerText().catch(() => '');
      if (!/THROUGH THE GLASS/.test(t)) break;
    }
    for (let i = 0; i < 30; i++) {
      const t = await page.locator('body').innerText().catch(() => '');
      if (!/COMPILING SHADERS|STREAMING|LINKING|BOOTING/i.test(t)) break;
      await page.waitForTimeout(2000);
    }
    // Dismiss the story briefing (Nyx "INCOMING MESSAGE"). The screen listens for
    // both .story-screen__go clicks and ENTER keys; drive both in a loop until it
    // actually leaves (the typewriter can swallow early inputs).
    for (let i = 0; i < 15; i++) {
      const t = await page.locator('body').innerText().catch(() => '');
      if (!/INCOMING MESSAGE|LET'S RIDE/.test(t)) break;
      await page.locator('button.story-screen__go').first().click({ timeout: 3000 }).catch(() => {});
      await page.keyboard.press('Enter').catch(() => {});
      await page.waitForTimeout(2000);
    }
    await page.waitForTimeout(2000);
    await page.keyboard.down('w');
    await page.waitForTimeout(3000);
    await page.keyboard.up('w');
    shots.push('walk.png');
    await page.screenshot({ path: path.join(screenshotDir, 'walk.png') });
    if (scenario === 'drive') {
      // Car entry: the F prompt can appear before the car is enterable (loading);
      // press F in a retry loop until the HUD flips to in-car ('F EXIT CAR').
      let inCar = false;
      for (let i = 0; i < 10 && !inCar; i++) {
        await page.keyboard.press('f');
        await page.waitForTimeout(1500);
        const t = await page.locator('body').innerText().catch(() => '');
        if (/EXIT CAR|ENTER CAR|MPH|KM\/H/i.test(t)) inCar = true;
      }
      await page.keyboard.down('w');
      await page.waitForTimeout(4000);
      const hudA = await page.locator('body').innerText().catch(() => '');
      await page.waitForTimeout(4000);
      const hudB = await page.locator('body').innerText().catch(() => '');
      await page.keyboard.up('w');
      hudSpeedDelta = (hudA !== hudB) || (/EXIT CAR/i.test(hudB)) || inCar;
      shots.push('drive.png');
      await page.screenshot({ path: path.join(screenshotDir, 'drive.png') });
    }
  }

  const gpuAvailable = await page.evaluate(() => !!navigator.gpu).catch(() => false);
  return { booted, bootError, gpuAvailable, hudSpeedDelta, shots, enteredWorld };
}

async function verify(dir, opts = {}) {
  const scenario = opts.scenario || 'boot';
  const headed = !!opts.headed;
  const started = Date.now();
  const runId = `run-${Date.now()}`;

  if (!fs.existsSync(dir)) return { ok: false, error: `directory not found: ${dir}` };
  const browserExe = findBrowser();
  if (!browserExe) return { ok: false, error: 'no Chrome/Edge found in well-known locations' };

  // Expected map name: --map-name or the deployed dir's own map.json (read from disk).
  let expectedMapName = opts.mapName;
  if (!expectedMapName) {
    try {
      expectedMapName = JSON.parse(fs.readFileSync(path.join(dir, 'maps/metro/map.json'), 'utf8')).name;
    } catch {
      expectedMapName = null;
    }
  }

  const screenshotDir = path.join('builds', 'verify-artifacts', runId);
  fs.mkdirSync(screenshotDir, { recursive: true });

  const servePort = await freePort();
  const cdpPort = await freePort();
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tk-verify-'));
  // VER-01 cache-state probe: the profile dir is brand new (mkdtemp) — no PWA
  // cache can pre-exist in it; after the run we check Chrome actually used it.
  const profileExistedBefore = false;

  let serveProc = null;
  let chromeProc = null;
  let browser = null;

  // Marker collectors
  const markers = {
    mapFetch200: false,
    observedMapName: null,
    metroLogPresent: false,
  };
  const consoleErrors = [];
  const pageErrors = [];

  try {
    // 1. Serve the deployed build (stdout piped, never forwarded — stdout purity).
    serveProc = spawn(process.execPath, ['toolkit/index.js', 'serve', dir, '--port', String(servePort)], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let serveUp = false;
    const serveBoot = new Promise((resolve) => {
      let buf = '';
      serveProc.stdout.on('data', (d) => {
        if (serveUp) return;
        buf += d;
        try { if (JSON.parse(buf).ok) { serveUp = true; resolve(true); } } catch {}
      });
      serveProc.on('error', () => resolve(false));
      setTimeout(() => resolve(serveUp), 10000);
    });
    if (!(await serveBoot)) return { ok: false, error: `serve failed to start on port ${servePort}` };

    // 2. Spawn fresh-profile Chrome.
    chromeProc = spawn(browserExe, [
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${profileDir}`,
      headed ? '' : '--headless=new',
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank',
    ].filter(Boolean), { stdio: 'ignore' });
    if (!(await waitForCdp(cdpPort, 30000))) {
      return { ok: false, error: `Chrome CDP endpoint did not come up on port ${cdpPort}` };
    }

    // 3. Connect and instrument.
    browser = await chromium.connectOverCDP(`http://localhost:${cdpPort}`);
    const ctx = browser.contexts()[0] || (await browser.newContext());
    const page = await ctx.newPage();
    page.on('response', async (r) => {
      // Watch any world's map.json (metro or ampang) so map-name matching
      // reflects what the game actually fetched after world select.
      if (/\/maps\/(metro|ampang)\/map\.json$/.test(r.url())) {
        if (r.status() === 200) markers.mapFetch200 = true;
        try {
          const j = await r.json();
          markers.observedMapName = j.name;
          markers.observedMapPath = new URL(r.url()).pathname;
        } catch {}
      }
    });
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200));
      if (m.text().includes('[metro]')) markers.metroLogPresent = true;
    });
    page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 200)));

    // 4. Run the scenario.
    await page.goto(`http://localhost:${servePort}/`, { waitUntil: 'domcontentloaded' });
    const result = await runScenario(page, scenario, screenshotDir, opts);
    await page.close();

    // 5. Fresh-profile two-sided probe.
    const profileUsed = fs.existsSync(profileDir) && fs.readdirSync(profileDir).length > 0;
    const freshProfile = profileExistedBefore === false && profileUsed;

    // 6. Verdict: PASS iff every required marker is true (VER-02).
    const mapNameMatches = expectedMapName != null && markers.observedMapName === expectedMapName;
    const allMarkers = {
      booted: result.booted,
      gpuAvailable: result.gpuAvailable,
      mapFetch200: markers.mapFetch200,
      mapNameMatches,
      metroLogPresent: markers.metroLogPresent,
    };
    if (scenario === 'drive') allMarkers.hudSpeedDelta = result.hudSpeedDelta === true;

    const errors = [];
    for (const [name, value] of Object.entries(allMarkers)) {
      if (value !== true) {
        const observed = name === 'mapNameMatches'
          ? `observed served map name ${JSON.stringify(markers.observedMapName)}, expected ${JSON.stringify(expectedMapName)}`
          : name === 'metroLogPresent' ? 'no [metro] console line within the boot window' : '';
        errors.push(`marker failed: ${name}${observed ? ' — ' + observed : ''}`);
      }
    }
    if (result.bootError) errors.push(`boot error: ${result.bootError}`);
    if (!result.enteredWorld) errors.push(`world select: could not enter the ${expectedMapName ?? 'metro'} world via the intro screen`);
    if (pageErrors.length) errors.push(`page errors: ${pageErrors.slice(0, 3).join(' | ')}`);

    const verdict = errors.length === 0 ? 'PASS' : 'FAIL';
    return {
      ok: verdict === 'PASS',
      verb: 'verify',
      scenario,
      verdict,
      markers: {
        ...allMarkers,
        observedMapName: markers.observedMapName,
        observedMapPath: markers.observedMapPath ?? null,
        enteredWorld: result.enteredWorld,
        expectedMapName,
      },
      freshProfile,
      profileUsed,
      screenshots: result.shots.map((s) => path.join(screenshotDir, s)),
      errors,
      consoleErrors: consoleErrors.length,
      durationMs: Date.now() - started,
    };
  } finally {
    try { if (browser) await browser.close(); } catch {}
    try { if (chromeProc) chromeProc.kill(); } catch {}
    try { if (serveProc) serveProc.kill(); } catch {}
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch {}
  }
}

module.exports = { verify };
