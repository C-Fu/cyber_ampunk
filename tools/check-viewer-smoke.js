// Viewer blocked-network smoke (Phase 18, plan 18-05; GATE-03 viewer half,
// discharging the Phase 15 recorded split): open the offline viewer in a real
// CDP browser with EVERY non-loopback request intercepted, and prove the page
// loads its layers with zero off-origin requests. Interception liveness is
// itself controlled -- a deliberately external fetch must be caught -- and
// --self-check injects a real external script after readiness and requires it
// to be detected: a smoke that cannot block must never pass.
//
// Usage: node tools/check-viewer-smoke.js [--self-check]
// Exit codes: 0 pass, 1 a marker failed, 2 harness error.
// Last stdout line: one JSON document
//   { ok, verdict, markers, blocked, nonLoopback, counts, mechanism, layers[, selfCheck] }
// where markers = { viewerLoaded, countsMatch, overlayHidden, zeroBlocked,
// interceptionLive, layersPresent }, blocked/nonLoopback are the LOAD-PHASE
// lists (before the post-readiness controls), and selfCheck =
// { injectedDetected, cleanZeroBlocked } in --self-check mode.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const process = require('node:process');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright-core');
const { serve } = require('../toolkit/lib/serve.js');
const { findBrowser, waitForCdp, freePort, killTree } = require('../toolkit/lib/verify.js');

const ROOT = path.join(__dirname, '..');
const BUILD = path.join('builds', 'putrajaya_test');
const EXTRACT = path.join(ROOT, 'mods', 'putrajaya_test', 'extract');
const SHOT = path.join('builds', '18-gate', 'viewer-smoke.png');
const SELF_CHECK = process.argv.includes('--self-check');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The active pin's manifest counts: what the viewer's readiness signal must say.
function activeManifestCounts() {
  const active = JSON.parse(fs.readFileSync(path.join(EXTRACT, 'active.json'), 'utf8'));
  const man = JSON.parse(fs.readFileSync(path.join(EXTRACT, active.pin, 'manifest.json'), 'utf8'));
  return { pin: active.pin, counts: { buildings: man.counts.buildings, roads: man.counts.roads, water: man.counts.water } };
}

async function runOnce(ctx, servePort, manifest, opts) {
  const selfCheck = opts.selfCheck === true;
  const page = await ctx.newPage();
  const blocked = [];
  const nonLoopback = [];
  const isLoopback = (u) => {
    let x;
    try { x = new URL(u); } catch { return false; }
    return (x.protocol === 'http:' || x.protocol === 'https:')
      && (x.hostname === 'localhost' || x.hostname === '127.0.0.1')
      && x.port === String(servePort);
  };
  try {
    // Second net: every request the page issues, independent of the interceptor.
    page.on('request', (r) => {
      const u = r.url();
      if (/^(about|data|blob):/.test(u)) return;
      if (!isLoopback(u)) nonLoopback.push(u);
    });

    let mechanism = 'route';
    const onExternal = (u) => { blocked.push(u); };
    const routeHandler = async (route) => {
      const u = route.request().url();
      if (/^(about|data|blob):/.test(u) || isLoopback(u)) { await route.continue().catch(() => {}); return; }
      onExternal(u);
      await route.abort().catch(() => {});
    };
    await page.route('**/*', routeHandler);

    await page.goto(`http://127.0.0.1:${servePort}/__viewer/`, { waitUntil: 'domcontentloaded' });

    // Readiness: the viewer's own signal (never pixels). An overlay state is a
    // fatal short-circuit: it carries the heading that was shown.
    let ready = null;
    const deadline = Date.now() + 60000;
    while (Date.now() < deadline) {
      ready = await page.evaluate(() => window.__viewerReady || null).catch(() => null);
      if (ready && (ready.loaded === true || ready.loaded === false)) break;
      await sleep(500);
    }
    const overlayHidden = await page.evaluate(() => {
      const el = document.getElementById('overlay');
      return !!el && el.hidden === true;
    }).catch(() => false);
    const counts = ready && ready.counts ? ready.counts : null;
    const countsMatch = !!counts
      && counts.buildings === manifest.counts.buildings
      && counts.roads === manifest.counts.roads
      && counts.water === manifest.counts.water;
    const layers = ready && Array.isArray(ready.layers) ? ready.layers : [];
    // All four layers the evidence doc claims (WR-08): a regression that drops
    // road rendering or labels must fail the row, not pass on water + buildings.
    const layersPresent = ['water', 'road-surface', 'bld-3d', 'road-labels'].every((id) => layers.includes(id)) && layers.length > 0;
    const viewerLoaded = !!ready && ready.loaded === true && ready.pin === manifest.pin;
    // The load-phase view of the network: everything the VIEWER itself caused,
    // before any post-readiness control request is injected.
    const blockedAtReady = blocked.slice();
    const nonLoopbackAtReady = nonLoopback.slice();

    // One real frame of the rendered layers before the evidence screenshot.
    await sleep(1000);
    if (!selfCheck) {
      fs.mkdirSync(path.dirname(SHOT), { recursive: true });
      await page.screenshot({ path: SHOT }).catch(() => {});
    }

    // Interception liveness control: a deliberately external fetch MUST be
    // caught by the installed mechanism. page.route over CDP can silently not
    // intercept; if the control is not blocked, fall back to the CDP Fetch
    // domain on the page session and re-prove with the same control.
    const probeOnce = async () => {
      const before = blocked.length;
      await page.evaluate(() => { fetch('https://example.invalid/probe').catch(() => {}); }).catch(() => {});
      await sleep(1000);
      return blocked.slice(before).some((u) => u.includes('example.invalid'));
    };
    let interceptionLive = await probeOnce();
    if (!interceptionLive && mechanism === 'route') {
      await page.unroute('**/*', routeHandler).catch(() => {});
      mechanism = 'cdp-fetch';
      const cdp = await page.context().newCDPSession(page);
      cdp.on('Fetch.requestPaused', async (ev) => {
        const u = ev.request.url;
        try {
          if (/^(about|data|blob):/.test(u) || isLoopback(u)) {
            await cdp.send('Fetch.continueRequest', { requestId: ev.requestId });
          } else {
            onExternal(u);
            await cdp.send('Fetch.failRequest', { requestId: ev.requestId, errorReason: 'BlockedByClient' });
          }
        } catch { /* page closed / session gone */ }
      });
      await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
      interceptionLive = await probeOnce();
    }

    // --self-check: inject a real external script AFTER readiness. The
    // detector must record it -- a smoke that cannot catch an actual external
    // load is a rubber stamp.
    let injectedDetected = null;
    if (selfCheck) {
      const before = blocked.length;
      await page.evaluate(() => {
        const s = document.createElement('script');
        s.src = 'https://example.invalid/x.js';
        document.head.appendChild(s);
      }).catch(() => {});
      await sleep(1000);
      injectedDetected = blocked.slice(before).some((u) => u.includes('example.invalid/x.js'));
    }

    const markers = {
      viewerLoaded,
      countsMatch,
      overlayHidden,
      // Load-phase zero: the viewer attempted NO off-origin request while its
      // layers rendered. In --self-check mode this is recomputed over the
      // whole session after the injection -- it MUST be false (the plan's
      // "require zeroBlocked to become FALSE"): the detector saw external
      // traffic, so the run is no longer zero-blocked by construction.
      zeroBlocked: selfCheck
        ? blocked.length === 0 && nonLoopback.length === 0
        : blockedAtReady.length === 0 && nonLoopbackAtReady.length === 0,
      interceptionLive,
      layersPresent,
    };
    const ok = selfCheck
      ? markers.viewerLoaded && markers.countsMatch && markers.overlayHidden
        && markers.interceptionLive && markers.layersPresent
        && markers.zeroBlocked === false && injectedDetected === true
      : Object.values(markers).every((v) => v === true);
    return { ok, markers, blocked: blockedAtReady, nonLoopback: nonLoopbackAtReady, counts, mechanism, layers, injectedDetected, ready };
  } finally {
    await page.close().catch(() => {});
  }
}

(async () => {
  const manifest = activeManifestCounts();
  const servePort = await freePort();
  const cdpPort = await freePort();
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'viewer-smoke-'));
  const browserExe = findBrowser();
  if (!browserExe) throw new Error('no Chrome/Edge found in well-known locations');
  let server = null;
  let chromeProc = null;
  let browser = null;
  let clean = null;
  let self = null;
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
      'about:blank',
    ], { stdio: 'ignore' });
    if (!(await waitForCdp(cdpPort, 30000))) throw new Error(`Chrome CDP endpoint did not come up on port ${cdpPort}`);
    browser = await chromium.connectOverCDP(`http://localhost:${cdpPort}`);
    const ctx = browser.contexts()[0] || (await browser.newContext());

    clean = await runOnce(ctx, servePort, manifest, { selfCheck: false });
    if (SELF_CHECK) self = await runOnce(ctx, servePort, manifest, { selfCheck: true });
  } finally {
    process.removeListener('SIGINT', onSignal);
    process.removeListener('SIGTERM', onSignal);
    try { if (browser) await browser.close(); } catch { /* already gone */ }
    try { if (chromeProc) killTree(chromeProc); } catch { /* already gone */ }
    try { if (server) { if (typeof server.closeAllConnections === 'function') server.closeAllConnections(); server.close(); } } catch { /* already closed */ }
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch { /* best effort */ }
  }

  const selfOk = !SELF_CHECK || (!!self && self.ok && self.injectedDetected === true && clean.markers.zeroBlocked === true);
  const ok = !!clean && clean.ok && selfOk;
  const out = {
    ok,
    verdict: ok ? 'PASS' : 'FAIL',
    markers: clean ? clean.markers : {},
    blocked: clean ? clean.blocked : [],
    nonLoopback: clean ? clean.nonLoopback : [],
    counts: clean ? clean.counts : null,
    mechanism: clean ? clean.mechanism : null,
    layers: clean ? clean.layers : [],
    ...(SELF_CHECK ? { selfCheck: { injectedDetected: !!(self && self.injectedDetected), cleanZeroBlocked: !!(clean && clean.markers.zeroBlocked) } } : {}),
  };
  console.log(JSON.stringify(out));
  process.exitCode = ok ? 0 : 1;
})().catch((e) => {
  console.error('HARNESS ERROR:', e);
  process.exit(2);
});
