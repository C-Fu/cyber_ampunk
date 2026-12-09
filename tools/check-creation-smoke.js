// Creation surfaces browser smoke (Phase 22, plan 22-02; PROOF-03): serve
// builds/creation once and open the create page and the viewer in a real CDP
// browser with EVERY non-loopback request intercepted. The assertions are the
// ones a static scan cannot see: a MEASURED non-zero map pane (the Phase 21
// CR-01 zero-height class), the exact one-host network surface of the create
// page (Nominatim, actually attempted and blocked), and the viewer's compare
// on/off lifecycle. Each probe is controlled: a display:none mutation must
// read 0 through the same height function, and an injected external fetch must
// be caught before the network surface may pass.
//
// Usage: node tools/check-creation-smoke.js
// Exit codes: 0 pass, 1 a marker failed, 2 harness error.
// Last stdout line: one JSON document
//   { ok, verdict, markers, blocked, nonLoopback, measured, selfCheck }
// where markers = { createPageLoaded, createMapPaneHeightPositive, heightProbeLive,
// nominatimAttempted, createNetworkOnlyNominatim, interceptionLive, viewerLoaded,
// viewerMapPaneHeightPositive, viewerCompareOn, viewerComparePaneHeightPositive,
// viewerCompareOff }, blocked/nonLoopback are the create page's lists at the
// moment the one-host surface is judged (before the liveness probe), and
// measured records the raw heights behind every layout marker.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const process = require('node:process');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright-core');
const { serve } = require('../toolkit/lib/serve.js');
const { findBrowser, waitForCdp, freePort, killTree } = require('../toolkit/lib/verify.js');

const ROOT = path.join(__dirname, '..');
const BUILD = path.join('builds', 'creation');
const CREATE_PATH = '/__viewer/create.html';
const VIEWER_PATH = '/__viewer/';
const SHOT_DIR = path.join('builds', '22-smoke');
const DEPLOY_HINT = 'node toolkit/index.js deploy mods/ampang builds/creation --map putrajaya_test --from-world mods/creation/overlay/maps/putrajaya_test';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A layout probe is only a measurement if it can read zero: the same function
// is used before, during and after a display:none mutation.
function heightOf(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    return el ? el.getBoundingClientRect().height : -1;
  }, selector);
}

function setDisplay(page, selector, value) {
  return page.evaluate(({ sel, v }) => {
    const el = document.querySelector(sel);
    if (el) el.style.display = v;
  }, { sel: selector, v: value });
}

// The active Putrajaya pin the viewer must report (the pointer is read-only).
function activePin() {
  const active = JSON.parse(fs.readFileSync(path.join(ROOT, 'mods', 'putrajaya_test', 'extract', 'active.json'), 'utf8'));
  return active.pin;
}

// One fresh page guarded by the two nets: a page.route interceptor that aborts
// every non-loopback request, and an independent page.on('request') recorder
// that sees every request regardless of the interceptor's behaviour.
async function openGuardedPage(ctx, servePort) {
  const page = await ctx.newPage();
  const net = { blocked: [], nonLoopback: [], mechanism: 'route' };
  const isLoopback = (u) => {
    let x;
    try { x = new URL(u); } catch { return false; }
    return (x.protocol === 'http:' || x.protocol === 'https:')
      && (x.hostname === 'localhost' || x.hostname === '127.0.0.1')
      && x.port === String(servePort);
  };
  page.on('request', (r) => {
    const u = r.url();
    if (/^(about|data|blob):/.test(u)) return;
    if (!isLoopback(u)) net.nonLoopback.push(u);
  });
  const routeHandler = async (route) => {
    const u = route.request().url();
    if (/^(about|data|blob):/.test(u) || isLoopback(u)) { await route.continue().catch(() => {}); return; }
    net.blocked.push(u);
    await route.abort().catch(() => {});
  };
  await page.route('**/*', routeHandler);
  return { page, net, isLoopback, routeHandler };
}

// Interception liveness: a deliberately external fetch MUST be caught by the
// installed mechanism. page.route over CDP can silently not intercept; if the
// control is not blocked, fall back to the CDP Fetch domain and re-prove with
// the same control.
async function proveInterception({ page, net, isLoopback, routeHandler }) {
  const probeOnce = async () => {
    const before = net.blocked.length;
    await page.evaluate(() => { fetch('https://example.invalid/probe').catch(() => {}); }).catch(() => {});
    await sleep(1000);
    return net.blocked.slice(before).some((u) => u.includes('example.invalid'));
  };
  let live = await probeOnce();
  if (!live && net.mechanism === 'route') {
    await page.unroute('**/*', routeHandler).catch(() => {});
    net.mechanism = 'cdp-fetch';
    const cdp = await page.context().newCDPSession(page);
    cdp.on('Fetch.requestPaused', async (ev) => {
      const u = ev.request.url;
      try {
        if (/^(about|data|blob):/.test(u) || isLoopback(u)) {
          await cdp.send('Fetch.continueRequest', { requestId: ev.requestId });
        } else {
          net.blocked.push(u);
          await cdp.send('Fetch.failRequest', { requestId: ev.requestId, errorReason: 'BlockedByClient' });
        }
      } catch { /* page closed / session gone */ }
    });
    await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
    live = await probeOnce();
  }
  return live;
}

async function runCreateSession(ctx, servePort) {
  const guarded = await openGuardedPage(ctx, servePort);
  const { page, net } = guarded;
  const measured = {};
  try {
    await page.goto(`http://127.0.0.1:${servePort}${CREATE_PATH}`, { waitUntil: 'domcontentloaded', timeout: 60000 });

    // The MapLibre canvas is the create page's real "map is alive" signal; the
    // error card must stay hidden (the watchdog/error path shows it instead).
    let canvasAppeared = false;
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      canvasAppeared = await page.evaluate(() => !!document.querySelector('#map canvas')).catch(() => false);
      if (canvasAppeared) break;
      await sleep(250);
    }
    const mapErrorHidden = await page.evaluate(() => {
      const el = document.getElementById('map-error');
      return !!el && el.hidden === true;
    }).catch(() => false);
    const createPageLoaded = canvasAppeared && mapErrorHidden;

    // Measured layout with a live probe: display:none must read 0 through the
    // SAME height function, and the restore must read positive again.
    const before = await heightOf(page, '#map');
    await setDisplay(page, '#map', 'none');
    const hidden = await heightOf(page, '#map');
    await setDisplay(page, '#map', '');
    const restored = await heightOf(page, '#map');
    measured.createMap = { before, hidden, restored };
    const createMapPaneHeightPositive = before > 0;
    const heightProbeLive = hidden === 0 && restored > 0;

    // A real search: without it the Nominatim exception would be vacuous.
    await page.fill('#search-input', 'Ampang');
    await page.click('#search-submit');
    await sleep(1500);

    // The one-host surface, judged before the liveness probe adds its own
    // example.invalid request to the same lists.
    const NOMINATIM = /^https:\/\/nominatim\.openstreetmap\.org\//;
    const nonLoopbackAtSearch = net.nonLoopback.slice();
    const blockedAtSearch = net.blocked.slice();
    const nominatimAttempted = nonLoopbackAtSearch.some((u) => NOMINATIM.test(u));
    const externalViolations = nonLoopbackAtSearch.filter((u) => !NOMINATIM.test(u));
    const createNetworkOnlyNominatim = externalViolations.length === 0
      && nonLoopbackAtSearch.every((u) => blockedAtSearch.includes(u));

    const interceptionLive = await proveInterception(guarded);

    fs.mkdirSync(SHOT_DIR, { recursive: true });
    await page.screenshot({ path: path.join(SHOT_DIR, 'creation.png') }).catch(() => {});

    return {
      markers: { createPageLoaded, createMapPaneHeightPositive, heightProbeLive, nominatimAttempted, createNetworkOnlyNominatim, interceptionLive },
      measured,
      blocked: blockedAtSearch,
      nonLoopback: nonLoopbackAtSearch,
      externalViolations,
      mechanism: net.mechanism,
    };
  } finally {
    await page.close().catch(() => {});
  }
}

async function runViewerSession(ctx, servePort, pin) {
  const guarded = await openGuardedPage(ctx, servePort);
  const { page } = guarded;
  const measured = {};
  try {
    await page.goto(`http://127.0.0.1:${servePort}${VIEWER_PATH}`, { waitUntil: 'domcontentloaded', timeout: 60000 });

    // Readiness is the viewer's own signal, never pixels.
    let ready = null;
    const readyDeadline = Date.now() + 60000;
    while (Date.now() < readyDeadline) {
      ready = await page.evaluate(() => window.__viewerReady || null).catch(() => null);
      if (ready && ready.loaded === true) break;
      await sleep(500);
    }
    const viewerLoaded = !!ready && ready.loaded === true && ready.pin === pin;

    // Base mode (compare OFF): the CR-01 class -- #map is absolutely
    // positioned, so its pane must carry a real height.
    const pane = await heightOf(page, '.map-pane');
    const map = await heightOf(page, '#map');
    await setDisplay(page, '.map-pane', 'none');
    const paneHidden = await heightOf(page, '.map-pane');
    await setDisplay(page, '.map-pane', '');
    const paneRestored = await heightOf(page, '.map-pane');
    measured.viewerMapPane = { pane, map, paneHidden, paneRestored };
    const viewerMapPaneHeightPositive = pane > 0 && map > 0;

    // Compare ON: the table must show reference numbers and the second map
    // must exist and be MEASURED, not merely created.
    await page.waitForSelector('#compare-toggle:not([disabled])', { timeout: 60000 });
    await page.click('#compare-toggle');
    let compareReady = false;
    const compareDeadline = Date.now() + 60000;
    while (Date.now() < compareDeadline) {
      compareReady = await page.evaluate(() => {
        const table = document.getElementById('compare-table');
        if (!table || table.hidden) return false;
        const refCell = table.querySelector('tbody tr td:nth-child(3)');
        if (!refCell || !refCell.textContent.trim()) return false;
        return !!document.querySelector('#map-compare canvas');
      }).catch(() => false);
      if (compareReady) break;
      await sleep(500);
    }
    const viewerCompareOn = await page.evaluate(() => document.body.classList.contains('compare')).catch(() => false);
    const mapCompareOn = await heightOf(page, '#map');
    const compareMap = await heightOf(page, '#map-compare');
    measured.viewerComparePanes = { map: mapCompareOn, compare: compareMap };
    const viewerComparePaneHeightPositive = mapCompareOn > 0 && compareMap > 0;

    await page.screenshot({ path: path.join(SHOT_DIR, 'viewer-compare.png') }).catch(() => {});

    // Compare OFF: the table and the second pane hide AND the second map is
    // removed (not merely hidden behind the pane).
    await page.click('#compare-toggle');
    let off = null;
    const offDeadline = Date.now() + 10000;
    while (Date.now() < offDeadline) {
      off = await page.evaluate(() => ({
        compareClass: document.body.classList.contains('compare'),
        tableHidden: (document.getElementById('compare-table') || {}).hidden === true,
        paneBHidden: (document.getElementById('map-pane-b') || {}).hidden === true,
        compareCanvasGone: document.querySelector('#map-compare canvas') === null,
      })).catch(() => null);
      if (off && !off.compareClass && off.tableHidden && off.paneBHidden && off.compareCanvasGone) break;
      await sleep(250);
    }
    const viewerCompareOff = !!off && !off.compareClass && off.tableHidden && off.paneBHidden && off.compareCanvasGone;

    return {
      markers: { viewerLoaded, viewerMapPaneHeightPositive, viewerCompareOn, viewerComparePaneHeightPositive, viewerCompareOff },
      measured,
      compareReady,
      off,
    };
  } finally {
    await page.close().catch(() => {});
  }
}

(async () => {
  if (!fs.existsSync(BUILD)) {
    console.error(`missing build: ${BUILD} - deploy it first:\n  ${DEPLOY_HINT}`);
    process.exit(2);
  }
  const pin = activePin();
  const servePort = await freePort();
  const cdpPort = await freePort();
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'creation-smoke-'));
  const browserExe = findBrowser();
  if (!browserExe) throw new Error('no Chrome/Edge found in well-known locations');
  let server = null;
  let chromeProc = null;
  let browser = null;
  let create = null;
  let viewer = null;
  // WR-05: an interrupt must not orphan Chrome or the in-process server: the
  // default signal handler exits without unwinding the finally below.
  const onSignal = (sig) => {
    try { killTree(chromeProc); } catch { /* already gone */ }
    try { if (server) { if (typeof server.closeAllConnections === 'function') server.closeAllConnections(); server.close(); } } catch { /* already closed */ }
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch { /* best effort */ }
    process.exit(sig === 'SIGINT' ? 130 : 143);
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  try {
    const started = await serve(BUILD, String(servePort), '127.0.0.1');
    if (!started || started.ok !== true) throw new Error(`serve failed: ${started && started.error}`);
    server = started.server;
    chromeProc = spawn(browserExe, [
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${profileDir}`,
      '--headless=new',
      '--no-first-run',
      '--no-default-browser-check',
      // Deterministic desktop layout (the >=900px contract both pages are
      // designed around) so a measured height is comparable across runs.
      '--window-size=1280,900',
      'about:blank',
    ], { stdio: 'ignore' });
    if (!(await waitForCdp(cdpPort, 30000))) throw new Error(`Chrome CDP endpoint did not come up on port ${cdpPort}`);
    browser = await chromium.connectOverCDP(`http://localhost:${cdpPort}`);
    const ctx = browser.contexts()[0] || (await browser.newContext());

    create = await runCreateSession(ctx, servePort);
    viewer = await runViewerSession(ctx, servePort, pin);
  } finally {
    process.removeListener('SIGINT', onSignal);
    process.removeListener('SIGTERM', onSignal);
    try { if (browser) await browser.close(); } catch { /* already gone */ }
    try { if (chromeProc) killTree(chromeProc); } catch { /* already gone */ }
    try { if (server) { if (typeof server.closeAllConnections === 'function') server.closeAllConnections(); server.close(); } } catch { /* already closed */ }
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch { /* best effort */ }
  }

  // Exactly the eleven named markers, in plan order; a missing session would
  // have thrown above, so each value is a real measurement or a false.
  const c = (create && create.markers) || {};
  const v = (viewer && viewer.markers) || {};
  const markers = {
    createPageLoaded: c.createPageLoaded === true,
    createMapPaneHeightPositive: c.createMapPaneHeightPositive === true,
    heightProbeLive: c.heightProbeLive === true,
    nominatimAttempted: c.nominatimAttempted === true,
    createNetworkOnlyNominatim: c.createNetworkOnlyNominatim === true,
    interceptionLive: c.interceptionLive === true,
    viewerLoaded: v.viewerLoaded === true,
    viewerMapPaneHeightPositive: v.viewerMapPaneHeightPositive === true,
    viewerCompareOn: v.viewerCompareOn === true,
    viewerComparePaneHeightPositive: v.viewerComparePaneHeightPositive === true,
    viewerCompareOff: v.viewerCompareOff === true,
  };
  const ok = Object.values(markers).every((m) => m === true);
  const out = {
    ok,
    verdict: ok ? 'PASS' : 'FAIL',
    markers,
    blocked: create ? create.blocked : [],
    nonLoopback: create ? create.nonLoopback : [],
    measured: {
      ...(create ? create.measured : {}),
      ...(viewer ? viewer.measured : {}),
    },
    selfCheck: null,
  };
  console.log(JSON.stringify(out));
  process.exitCode = ok ? 0 : 1;
})().catch((e) => {
  console.error('HARNESS ERROR:', e);
  process.exit(2);
});
