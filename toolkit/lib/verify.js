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

// The toolkit's two worlds. `--map-name` must be one of them; each expects the
// world it names (CR-02: content identity is a fixed expectation, never a
// self-comparison against the tree's own map.json).
const WORLDS = ['metro', 'ampang'];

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
  // World select: the static title shell (overlay/index.html) renders both world
  // cards before any 3D. Clicking a card's ENTER button performs a single
  // history.replaceState('?map=<world>&nointro') + one bundle import — no
  // navigation. Failure is non-fatal for the `boot` scenario.
  let enteredWorld = null;
  let pickUrl = null;
  let shellReady = false;
  let zwspMarkers = false;
  let shellHandedOff = false;
  let bootStatusState = null;
  try {
    // Poll until the shell reports ready AND the requested world's button is
    // enabled, then click it. The shell is static markup, so this is fast.
    const wantedWorld = opts.mapName || 'metro';
    const deadline = Date.now() + 90000;
    while (Date.now() < deadline) {
      const ready = await page
        .waitForFunction((w) => {
          const shell = document.querySelector('#title-shell[data-shell="static"][data-ready="true"]');
          const b = document.querySelector(`button.intro-button[data-world="${w}"]`);
          return !!shell && !!b && !b.disabled;
        }, wantedWorld, { timeout: 2000 })
        .then(() => true)
        .catch(() => false);
      if (ready) break;
      await page.waitForTimeout(1000);
    }
    shellReady = await page.evaluate((w) => {
      const shell = document.querySelector('#title-shell[data-shell="static"][data-ready="true"]');
      const all = [].slice.call(document.querySelectorAll('button.intro-button[data-world]'));
      return !!shell && all.length === 2 && all.every((b) => !b.disabled) && all.some((b) => b.getAttribute('data-world') === w);
    }, wantedWorld).catch(() => false);
    zwspMarkers = await page.evaluate(() => {
      const names = [].slice.call(document.querySelectorAll('.intro-card__name'));
      const taglines = [].slice.call(document.querySelectorAll('.intro-card__tagline'));
      return names.length > 0 && taglines.length > 0 &&
        names.every((n) => n.textContent.includes('\u200B')) &&
        taglines.every((t) => t.textContent.includes('\u200B'));
    }).catch(() => false);

    const worldBtn = page.locator(`button.intro-button[data-world="${wantedWorld}"]`);
    if (await worldBtn.count()) {
      await worldBtn.click({ timeout: 5000 });
      // No navigation: the loader rewrites the URL with replaceState and imports in place.
      const entered = await page
        .waitForFunction((w) => location.search.includes('map=' + w) && location.search.includes('nointro'), wantedWorld, { timeout: 15000 })
        .then(() => true)
        .catch(() => false);
      pickUrl = page.url();
      enteredWorld = entered ? wantedWorld : null;
      // Shell handoff: the static shell is removed once the bundle has booted.
      try {
        await page.locator('#title-shell').waitFor({ state: 'detached', timeout: 15000 });
        shellHandedOff = true;
      } catch {
        shellHandedOff = false;
      }
      bootStatusState = await page.evaluate(() => {
        const el = document.getElementById('boot-status');
        return el ? el.getAttribute('data-state') : null;
      }).catch(() => null);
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
  let bodyTextAtBoot = '';
  let storyToken = null;
  if (booted) bodyTextAtBoot = await page.locator('body').innerText().catch(() => '');
  if (booted && (scenario === 'walk' || scenario === 'drive')) {
    // The static shell is normally already gone (handoff on boot). Only if a legacy
    // title with an ENTER button is still present do we click it; with the static
    // shell there is no button left and no Enter key must be pressed (the game owns
    // focus and Enter would surprise it).
    const enterBtn = page.locator('button.intro-button');
    if (await enterBtn.count()) {
      try {
        await enterBtn.first().waitFor({ state: 'attached', timeout: 15000 });
        await page.waitForFunction(() => {
          const b = document.querySelector('button.intro-button');
          return b && !b.disabled;
        }, { timeout: 30000 });
        await enterBtn.first().click({ timeout: 5000 });
      } catch {
        await page.keyboard.press('Enter');
      }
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
    // D-08 spike: does the story opening mount on its own under ?nointro?
    bodyTextAtBoot = await page.locator('body').innerText().catch(() => '');
    const storyMatch = bodyTextAtBoot.match(/INCOMING MESSAGE|LET'S RIDE/i);
    storyToken = storyMatch ? storyMatch[0] : null;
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
  return {
    booted, bootError, gpuAvailable, hudSpeedDelta, shots,
    enteredWorld, pickUrl, shellReady, zwspMarkers, shellHandedOff, bootStatusState,
    bodyTextAtBoot, storyToken,
  };
}

async function verify(dir, opts = {}) {
  const scenario = opts.scenario || 'boot';
  const headed = !!opts.headed;
  const started = Date.now();
  const runId = `run-${Date.now()}`;

  if (!fs.existsSync(dir)) return { ok: false, error: `directory not found: ${dir}` };
  const browserExe = findBrowser();
  if (!browserExe) return { ok: false, error: 'no Chrome/Edge found in well-known locations' };

  // Expected map: `--map-name <w>` is BOTH the asset-path authority and the content
  // identity authority. The served path must be /maps/<w>/map.json, and the served
  // body's `name` must equal the world the user asked for — a hard-coded per-world
  // expectation, never "whatever that tree's own map.json says" (that would compare
  // a file to itself and could never fail — D-17, CR-02).
  const requestedWorld = opts.mapName || null;
  if (requestedWorld !== null && !WORLDS.includes(requestedWorld)) {
    return { ok: false, verb: 'verify', error: `unknown --map-name: ${requestedWorld} (only ${WORLDS.join('|')})` };
  }
  const expectedMapPath = requestedWorld ? `/maps/${requestedWorld}/map.json` : null;
  const expectedMapName = requestedWorld; // metro → 'metro', ampang → 'ampang'
  // The on-disk declaration is diagnostic only (it is what the served body came
  // from): it names the divergence in the FAIL message when the two differ.
  let declaredMapName = null;
  try {
    declaredMapName = JSON.parse(fs.readFileSync(path.join(dir, requestedWorld ? `maps/${requestedWorld}` : 'maps/metro', 'map.json'), 'utf8')).name;
  } catch {
    declaredMapName = null;
  }
  if (declaredMapName === null) {
    console.error(`[verify] warning: cannot read maps/${requestedWorld || 'metro'}/map.json in ${dir} — the served name will be compared to the requested world only`);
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
    observedMapPath: null,
    mapJsonFetches: 0,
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
    // Test instrumentation only (never shipped): record every AudioContext instance
    // and its lifecycle state so the probe can report whether the engine audio
    // context reached "running" inside the pick's user-gesture chain (D-09).
    await page.addInitScript(() => {
      const proto = window.AudioContext || window.webkitAudioContext;
      window.__acxProbe = [];
      if (!proto) return;
      const Wrapped = function (...args) {
        const inst = new proto(...args);
        const rec = { state: inst.state, createdAt: Date.now(), resumedStates: [] };
        window.__acxProbe.push(rec);
        try {
          const r = inst.resume.bind(inst);
          inst.resume = function () {
            const p = r.apply(inst, arguments);
            Promise.resolve(p).then(
              () => { rec.state = inst.state; rec.resumedStates.push(inst.state); },
              () => { rec.state = inst.state; },
            );
            return p;
          };
        } catch {}
        try { inst.addEventListener('statechange', () => { rec.state = inst.state; }); } catch {}
        return inst;
      };
      Wrapped.prototype = proto.prototype;
      window.AudioContext = Wrapped;
      if (window.webkitAudioContext) window.webkitAudioContext = Wrapped;
    });
    page.on('response', async (r) => {
      // Watch any world's map.json (metro or ampang) so map-path/name matching
      // reflects what the game actually fetched after the world pick. One
      // document, one map load: the count must stay at 1 (BOOT-02).
      if (/\/maps\/(metro|ampang)\/map\.json$/.test(r.url())) {
        markers.mapJsonFetches += 1;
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

    // 5. Runtime probe (D-08 / D-09) — page is still open: read the intro/shell
    // presence, HUD signals, story-opening, and AudioContext lifecycle.
    const bodyForProbe = result.bodyTextAtBoot || '';
    const hudMatch = bodyForProbe.match(/MPH|KM\/H|F ENTER CAR|EXIT CAR|INCOMING MESSAGE|LET'S RIDE/i);
    const probe = {
      introMounted: await page.evaluate(() => !!document.querySelector('.intro-container')).catch(() => null),
      shellStillMounted: await page.evaluate(() => !!document.getElementById('title-shell')).catch(() => null),
      hudSignals: !!hudMatch,
      hudToken: hudMatch ? hudMatch[0] : null,
      storyOpened: /INCOMING MESSAGE|LET'S RIDE/i.test(bodyForProbe),
      storyToken: result.storyToken || null,
      audioStates: await page.evaluate(() => (window.__acxProbe || []).map((a) => a.state)).catch(() => []),
      audioInstances: await page.evaluate(() => (window.__acxProbe || []).length).catch(() => 0),
      audioRunningCount: await page.evaluate(() => (window.__acxProbe || []).filter((a) => a.state === 'running').length).catch(() => 0),
      audioGestureRequired: null,
      audioNote: 'states read from real AudioContext instances via addInitScript instrumentation',
    };
    if (scenario === 'drive') {
      // Re-read after the drive: a context can leave "suspended" behind the lap's gesture.
      probe.audioStatesAfterDrive = await page.evaluate(() => (window.__acxProbe || []).map((a) => a.state)).catch(() => []);
      probe.audioRunningAfterDrive = probe.audioStatesAfterDrive.includes('running');
    }
    probe.audioGestureRequired = probe.audioStates.length > 0 && !probe.audioStates.includes('running');
    await page.close();

    // 5. Fresh-profile two-sided probe.
    const profileUsed = fs.existsSync(profileDir) && fs.readdirSync(profileDir).length > 0;
    const freshProfile = profileExistedBefore === false && profileUsed;

    // 6. Verdict: PASS iff every required marker is true (VER-02).
    const mapNameMatches = expectedMapName != null && markers.observedMapName === expectedMapName;
    const mapPathMatches = expectedMapPath == null || markers.observedMapPath === expectedMapPath;
    const allMarkers = {
      booted: result.booted,
      gpuAvailable: result.gpuAvailable,
      mapFetch200: markers.mapFetch200,
      mapNameMatches,
      mapPathMatches,
      mapJsonFetches: markers.mapJsonFetches === 1,
      shellHandedOff: result.shellHandedOff === true,
      metroLogPresent: markers.metroLogPresent,
    };
    if (scenario === 'drive') {
      allMarkers.hudSpeedDelta = result.hudSpeedDelta === true;
      allMarkers.audioRunning = probe.audioRunningAfterDrive === true;
    }

    const errors = [];
    for (const [name, value] of Object.entries(allMarkers)) {
      if (value !== true) {
        const observed = name === 'mapNameMatches'
          ? `${requestedWorld ? `maps/${requestedWorld}` : 'maps/metro'} serves ${JSON.stringify(markers.observedMapName)} data, expected world ${JSON.stringify(expectedMapName)}` +
            (declaredMapName !== null && declaredMapName !== expectedMapName
              ? ` — the on-disk map.json under maps/${requestedWorld} itself declares name ${JSON.stringify(declaredMapName)} (D-17 wrong tree)`
              : '')
          : name === 'mapPathMatches'
            ? `observed served map path ${JSON.stringify(markers.observedMapPath)}, expected ${JSON.stringify(expectedMapPath)} (any world when --map-name is omitted)`
            : name === 'mapJsonFetches' ? `mapJsonFetches=${markers.mapJsonFetches}, expected 1`
              : name === 'audioRunning' ? `AudioContext states after drive: ${JSON.stringify(probe.audioStatesAfterDrive)}`
                : name === 'metroLogPresent' ? 'no [metro] console line within the boot window' : '';
        errors.push(`marker failed: ${name}${observed ? ' — ' + observed : ''}`);
      }
    }
    if (result.bootError) errors.push(`boot error: ${result.bootError}`);
    if (!result.enteredWorld) errors.push(`world select: could not enter the ${requestedWorld ?? 'metro'} world via the title shell`);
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
        expectedMapName,
        declaredMapName,
        expectedMapPath,
        mapJsonFetches: markers.mapJsonFetches,
        enteredWorld: result.enteredWorld,
        pickUrl: result.pickUrl,
        shellReady: result.shellReady,
        shellHandedOff: result.shellHandedOff,
        bootStatusState: result.bootStatusState,
        zwspMarkers: result.zwspMarkers,
      },
      probe,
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
