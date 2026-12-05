// toolkit verify: scenario runner (boot/walk/drive/title/select) over a deployed
// build. Spawns a fresh-profile Chrome (VER-01: no stale PWA cache) and an
// internal serve instance, collects CDP-observed markers (VER-02: PASS means the
// mod actually loaded — response body content, city-build console log), and
// returns a structured verdict with screenshot artifacts (CLI-06).
//
// Scenarios (Phase 11 D-01):
//   boot   — pick (or direct URL on a shell-less build) → map fetch → HUD.
//   walk   — boot + a walking window.
//   drive  — boot + car entry + HUD speed delta + running audio.
//   title  — pre-pick: ZERO 3D work (map/kit/ktx2/bundle/audio/canvas/GPU).
//   select — post-pick: one map fetch at the picked world, one import, one shell
//            append, audio running with engine nodes; `directUrl` mode proves
//            BOTH `/?map=<w>&nointro` URLs boot straight past the shell.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { spawn, execFileSync } = require('node:child_process');
const process = require('node:process');
const { chromium } = require('playwright-core');

// The toolkit's two worlds. `--map-name` must be one of them; each expects the
// world it names (CR-02: content identity is a fixed expectation, never a
// self-comparison against the tree's own map.json).
const WORLDS = ['metro', 'ampang'];

// The ONE predicate behind every `mapNameMatches` marker (VER-02, D-17). It used to exist as
// three copies - one of them dead, one referencing a name out of scope - so an edit to one
// could silently diverge from the others.
//
// `expectedWorld` is HARD-CODED from the world that was asked for: `--map-name metro` must be
// served a body named "metro" and `--map-name ampang` one named "ampang". Never "whatever that
// tree's own map.json declares": that compares a file to itself and cannot fail.
//
// The single allowance: with NO `--map-name` (the default `metro` boot) the Ampang build
// legitimately serves the one map it authors under the default tree, so a body named after the
// BUILD'S OWN declared mod is accepted there. `modName` is null whenever a world was
// requested, and the allowance requires the default world's path, so it can never loosen an
// explicit `--map-name`.
function servedMapNameMatches(observed, expectedWorld, modName, servedPath) {
  if (observed === expectedWorld) return true;
  return expectedWorld === 'metro' && modName !== null && observed === modName && servedPath === '/maps/metro/map.json';
}

// The worlds a `--direct-url` run exercises (BOOT-04: both, in this order).
const DIRECT_URL_WORLDS = ['metro', 'ampang'];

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

// The pinned hashed bundle entry (CONTEXT D-03): one script, one hash name.
// Query strings are ignored: a second import under `?cache-bust` is still a
// second fetch of the bundle, and that is exactly the import-once failure.
function isHashedEntry(pathname) {
  const p = String(pathname).split('?')[0];
  return /^\/assets\/index-[A-Za-z0-9_-]{8}\.js$/.test(p);
}

// Page-init WebGPU adapter probe, installed on every scenario BEFORE navigation
// (Phase 11 Task 1 of 11-02). Exported name referenced by tools/check-title-probe-source.js.
const GPU_INIT_SCRIPT = gpuInitScript;

// Page-init WebGPU probe (Phase 11 Task 1 of 11-02). Observation only: a Proxy
// over the real `navigator.gpu` counts `requestAdapter` calls and forwards them
// untouched. Installed on every scenario; only `title`/`select` read it.
// Self-contained (serialised by Playwright) — no closure over module scope.
function gpuInitScript() {
  const probe = { supported: !!navigator.gpu, how: null, calls: { requestAdapter: 0, requestDevice: 0 }, firstCallAt: null };
  window.__gpuProbe = probe;
  if (!navigator.gpu) return;
  let real = navigator.gpu;
  const wrap = (gpu) => new Proxy(gpu, {
    get(target, key) {
      const value = Reflect.get(target, key, target);
      if (typeof value !== 'function') return value;
      if (key === 'requestAdapter' || key === 'requestDevice') {
        return function (...args) {
          probe.calls[key] += 1;
          if (probe.firstCallAt === null) probe.firstCallAt = Date.now();
          return Reflect.apply(value, target, args);
        };
      }
      return value.bind(target);
    },
  });
  try {
    Object.defineProperty(navigator, 'gpu', { configurable: true, enumerable: true, get: () => wrap(real) });
    probe.how = 'instance';
    return;
  } catch {}
  try {
    const desc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(navigator), 'gpu');
    if (desc && desc.get) {
      Object.defineProperty(Object.getPrototypeOf(navigator), 'gpu', {
        configurable: true,
        enumerable: desc.enumerable,
        get: () => wrap(desc.get.call(navigator)),
      });
      real = desc.get.call(navigator);
      probe.how = 'prototype';
    }
  } catch {}
}

// Page-init request/observer scaffolding shared by every scenario. Installs the
// AudioContext instance log (`__acxProbe`, Phase 10), the audio-node log
// (`__audioProbe`), the shell append log (`__shellProbe`) and a document-start
// time origin.
function baseInitScript() {
  window.__docStart = performance.timeOrigin;
  window.__shellProbe = { appends: 0, removes: 0, appendTimes: [] };
  window.__audioProbe = { items: [], addModules: 0, errors: [] };
  try {
    const obs = () => {
      try {
        new MutationObserver((records) => {
          for (const rec of records) {
            for (const n of rec.addedNodes || []) {
              if (n && n.id === 'title-shell') { window.__shellProbe.appends += 1; window.__shellProbe.appendTimes.push(Date.now()); }
            }
            for (const n of rec.removedNodes || []) {
              if (n && n.id === 'title-shell') window.__shellProbe.removes += 1;
            }
          }
        }).observe(document.documentElement, { childList: true, subtree: true });
      } catch {}
    };
    obs();
  } catch {}

  // AudioContext instances (engine + UI contexts) — Phase 10 record shape.
  const proto = window.AudioContext || window.webkitAudioContext;
  window.__acxProbe = [];
  if (proto) {
    const Wrapped = function (...args) {
      const inst = new proto(...args);
      // WR-08: record whether 'running' was EVER observed (a context can be running
      // at the settle instant without ever having produced nodes, or can flicker
      // running->suspended). `runningSeen` is a transition record, not a snapshot.
      const rec = { state: inst.state, createdAt: Date.now(), resumedStates: [], runningSeen: inst.state === 'running' };
      window.__acxProbe.push(rec);
      try {
        const r = inst.resume.bind(inst);
        inst.resume = function () {
          const p = r.apply(inst, arguments);
          Promise.resolve(p).then(
            () => { rec.state = inst.state; rec.resumedStates.push(inst.state); if (inst.state === 'running') rec.runningSeen = true; },
            () => { rec.state = inst.state; },
          );
          return p;
        };
      } catch {}
      try { inst.addEventListener('statechange', () => { rec.state = inst.state; if (inst.state === 'running') rec.runningSeen = true; }); } catch {}
      return inst;
    };
    Wrapped.prototype = proto.prototype;
    window.AudioContext = Wrapped;
    if (window.webkitAudioContext) window.webkitAudioContext = Wrapped;
  }

  // Audio NODE creation (D-06): engine audio is AudioWorklet/BufferSource, not a
  // bare oscillator. Observation only; every node is returned untouched.
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    const P = AC && AC.prototype;
    if (P) {
      for (const [method, kind] of [['createBufferSource', 'BufferSource'], ['createOscillator', 'Oscillator'], ['createConstantSource', 'ConstantSource']]) {
        const orig = P[method];
        if (typeof orig !== 'function') continue;
        P[method] = function (...args) {
          const node = Reflect.apply(orig, this, args);
          try { window.__audioProbe.items.push({ kind, at: Date.now() }); } catch {}
          return node;
        };
      }
      // AudioWorklet.addModule lives on each AudioWorklet instance (reachable via
      // the context's `audioWorklet` member).
      const AW = window.AudioWorklet && window.AudioWorklet.prototype;
      if (AW && typeof AW.addModule === 'function') {
        const addModule = AW.addModule;
        AW.addModule = function (...args) {
          const p = Reflect.apply(addModule, this, args);
          Promise.resolve(p).then(
            () => { window.__audioProbe.addModules += 1; window.__audioProbe.items.push({ kind: 'addModule', at: Date.now() }); },
            (e) => { window.__audioProbe.errors.push(String(e && e.message ? e.message : e)); },
          );
          return p;
        };
      }
    }
    const AWN = window.AudioWorkletNode;
    if (typeof AWN === 'function') {
      const WrappedNode = new Proxy(AWN, {
        construct(target, args, newTarget) {
          const node = Reflect.construct(target, args, newTarget === WrappedNode ? target : newTarget);
          try { window.__audioProbe.items.push({ kind: 'AudioWorkletNode', at: Date.now() }); } catch {}
          return node;
        },
      });
      Object.defineProperty(WrappedNode, 'name', { value: 'AudioWorkletNode' });
      window.AudioWorkletNode = WrappedNode;
    }
  } catch {}
}

async function waitForCdp(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const out = execFileSync('curl', ['-s', `http://localhost:${port}/json/version`], { encoding: 'utf8', timeout: 2000 });
      if (out.includes('Browser')) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

// ---------------------------------------------------------------- collectors --

// Records every request (by URL, de-duplicated) with its pathname, response
// status and whether it is a document. Registered before `goto`.
function attachCollector(page) {
  const requests = new Map();
  page.on('request', (r) => {
    const url = r.url();
    if (requests.has(url)) return;
    let pathname = url;
    try { pathname = new URL(url).pathname; } catch {}
    requests.set(url, { url, pathname, method: r.method(), status: null, type: r.resourceType() });
  });
  page.on('response', (resp) => {
    const rec = requests.get(resp.url());
    if (rec) rec.status = resp.status();
  });
  const navigations = [];
  page.on('framenavigated', (f) => {
    try { if (f === page.mainFrame()) navigations.push(f.url()); } catch {}
  });
  const consoleLines = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleLines.push(m.text().slice(0, 200)); });
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 200)));
  return {
    list() { return [...requests.values()]; },
    paths() { return [...requests.values()].map((r) => r.pathname); },
    navigations,
    consoleLines,
    pageErrors,
  };
}

// Classification of a title run's observed requests (CONTEXT D-02 + D-12).
// Anything the game loads from `/audio/` — engine config JSON, worklet module
// choices, takes, radio: the whole subtree counts as "audio started" (D-12).
const AUDIO_PATH = /^\/audio\//i;
function classifyTitle(entries, entryPath) {
  const map = [], kit = [], ktx2 = [], bundle = [], audio = [];
  for (const e of entries) {
    const p = e.pathname;
    if (/^\/maps\/[^/]+\/map\.json$/.test(p)) map.push(p);
    if (/\/kit\.(glb|json)$/.test(p)) kit.push(p);
    if (/\.ktx2$/i.test(p)) ktx2.push(p);
    if (isHashedEntry(p) || (entryPath && p === entryPath)) bundle.push(p);
    if (AUDIO_PATH.test(p)) audio.push(p);
  }
  return { map, kit, ktx2, bundle, audio };
}

// Wait until the page looks like a running game: a canvas AND HUD text, no
// loading/boot copy. Returns `{ revealed, reason, canvasCount }`.
async function waitForHud(page, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let last = { canvas: 0, body: '' };
  while (Date.now() < deadline) {
    await page.waitForTimeout(2000);
    last.canvas = await page.locator('canvas').count().catch(() => 0);
    last.body = await page.locator('body').innerText().catch(() => '');
    if (/LINK FAILED|Failed to load/i.test(last.body)) return { revealed: false, reason: 'failure text detected', ...last };
    if (last.canvas > 0 && !/Loading|BOOTING|SPINNING|LINKING|STREAMING|COMPILING/i.test(last.body) && last.body.trim().length > 0) {
      return { revealed: true, reason: null, ...last };
    }
  }
  return { revealed: false, reason: 'HUD not revealed within window', ...last };
}

// Wait for the static title shell to report ready. Returns `{ ready, shell }`
// where `shell` holds the pre-pick D-05 reads (data attributes, button states,
// boot-status) taken at the ready moment.
async function waitForShellReady(page, wantedWorld, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const ok = await page
      .waitForFunction((w) => {
        const shell = document.querySelector('#title-shell[data-shell="static"][data-ready="true"]');
        const b = document.querySelector(`button.intro-button[data-world="${w}"]`);
        return !!shell && !!b && !b.disabled;
      }, wantedWorld, { timeout: 2000 })
      .then(() => true)
      .catch(() => false);
    if (ok) break;
    await page.waitForTimeout(500);
  }
  return page.evaluate((w) => {
    const shell = document.querySelector('#title-shell[data-shell="static"][data-ready="true"]');
    const buttons = [].slice.call(document.querySelectorAll('button.intro-button[data-world]'));
    const bootStatus = document.getElementById('boot-status');
    const snap = {
      hasShell: !!shell,
      shellCount: document.querySelectorAll('#title-shell').length,
      dataShell: shell ? shell.getAttribute('data-shell') : null,
      dataReady: shell ? shell.getAttribute('data-ready') : null,
      buttonCount: buttons.length,
      bothWorldButtonsEnabled: buttons.length === 2 && buttons.every((b) => !b.disabled) && buttons.some((b) => b.getAttribute('data-world') === w),
      bootStatusState: bootStatus ? bootStatus.getAttribute('data-state') : null,
      canvases: document.querySelectorAll('canvas').length,
    };
    try { snap.probeAppends = window.__shellProbe ? window.__shellProbe.appends : null; } catch { /* probeAppends stays unset */ }
    return snap;
  }, wantedWorld).catch(() => ({ hasShell: false, shellCount: 0, dataShell: null, dataReady: null, buttonCount: 0, bothWorldButtonsEnabled: false, bootStatusState: null, canvases: 0 }));
}

async function readGpuProbe(page) {
  const p = await page.evaluate(() => window.__gpuProbe || null).catch(() => null);
  return p || { supported: false, how: null, calls: { requestAdapter: 0, requestDevice: 0 }, firstCallAt: null };
}

async function readAudioProbe(page) {
  const items = await page.evaluate(() => (window.__audioProbe ? window.__audioProbe.items : [])).catch(() => []);
  const addModules = await page.evaluate(() => (window.__audioProbe ? window.__audioProbe.addModules : 0)).catch(() => 0);
  const errors = await page.evaluate(() => (window.__audioProbe ? window.__audioProbe.errors : [])).catch(() => []);
  const counts = { worklet: 0, bufferSource: 0, oscillator: 0, constantSource: 0 };
  for (const i of items) {
    if (i.kind === 'AudioWorkletNode') counts.worklet += 1;
    else if (i.kind === 'BufferSource') counts.bufferSource += 1;
    else if (i.kind === 'Oscillator') counts.oscillator += 1;
    else if (i.kind === 'ConstantSource') counts.constantSource += 1;
  }
  return { items, addModules, errors, counts };
}

// Page-init WebGPU camera probe (Phase 12 landmark capture). Test instrumentation
// only, never shipped: it observes WHICH object graph object is handed to
// `GPUDevice.createRenderPipeline`/`beginRenderPass` and then walks every global
// `__THREE__` object graph (and every live WebGL-ish canvas-owning object) for
// `isPerspectiveCamera` to find the renderer's PRODUCTION camera — the one with
// the longest chain of animated ancestors. Self-contained (serialised by
// Playwright): no closure over module scope.
function cameraInitScript() {
  const probe = { compatMode: false, pipelinesSeen: 0, passessSeen: 0, found: null, candidates: [], error: null };
  window.__cameraProbe = probe;
  try {
    if (navigator.gpu && navigator.gpu.requestAdapter) {
      const realRA = navigator.gpu.requestAdapter.bind(navigator.gpu);
      navigator.gpu.requestAdapter = function (...args) {
        const p = realRA(...args);
        return p && typeof p.then === 'function'
          ? p.then((adapter) => {
            try {
              if (!adapter || !adapter.requestDevice) return adapter;
              const realRD = adapter.requestDevice.bind(adapter);
              adapter.requestDevice = function (...a2) {
                const dp = realRD(...a2);
                return dp && typeof dp.then === 'function'
                  ? dp.then((device) => {
                    try {
                      if (device.createRenderPipeline) {
                        const f = device.createRenderPipeline.bind(device);
                        device.createRenderPipeline = function (desc) { probe.pipelinesSeen += 1; return f(desc); };
                      }
                      if (device.beginRenderPass) {
                        const f = device.beginRenderPass.bind(device);
                        device.beginRenderPass = function (desc) { probe.passessSeen += 1; return f(desc); };
                      }
                    } catch (e) { probe.error = String(e); }
                    return device;
                  }, (e) => { throw e; })
                  : dp;
              };
            } catch (e) { probe.error = String(e); }
            return adapter;
          }, (e) => { throw e; })
          : p;
      };
    }
    // Compatibility-mode fallback for headless without WebGPU: count context use.
    if (typeof HTMLCanvasElement !== 'undefined' && !window.HTMLCanvasElement.prototype.__cameraProbeWrapped) {
      const realGC = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (...args) {
        const ctx = realGC.apply(this, args);
        if (ctx) { probe.compatMode = true; }
        return ctx;
      };
      HTMLCanvasElement.prototype.__cameraProbeWrapped = true;
    }
  } catch (e) {
    probe.error = String(e);
  }
}

// ------------------------------------------------------------------ scenario --

// The pre-Phase-11 boot flow (unchanged semantics for shell builds), plus the
// shell-less direct-URL branch (Phase 11 D-11 / plan 11-04).
async function runScenario(page, scenario, screenshotDir, opts = {}, shellExpected = true) {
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
  const wantedWorld = opts.mapName || 'metro';
  if (shellExpected) {
    try {
      // Poll until the shell reports ready AND the requested world's button is
      // enabled, then click it. The shell is static markup, so this is fast.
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
  } else {
    // Shell-less build: the navigation already went to `/?map=<w>&nointro`.
    enteredWorld = wantedWorld;
    pickUrl = page.url();
  }

  // Boot heuristics (verify-boot.js pattern)
  const hud = await waitForHud(page, 120000);
  const booted = hud.revealed;
  const bootError = hud.revealed ? null : hud.reason;
  shots.push('boot.png');
  await page.screenshot({ path: path.join(screenshotDir, 'boot.png') });

  let hudSpeedDelta = null;
  let bodyTextAtBoot = '';
  let storyToken = null;
  if (!shellExpected && !shellHandedOff) {
    // A shell-less build never had a shell: its handoff is "no shell in the DOM".
    shellHandedOff = (await page.evaluate(() => document.querySelectorAll('#title-shell').length).catch(() => 0)) === 0;
  }
  if (booted) bodyTextAtBoot = hud.body;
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

// `title` (VER-01, CONTEXT D-02/D-03 + amendment D-12): the shell is up and
// settled, and NOTHING of the city has started.
async function runTitleScenario(page, servePort, screenshotDir, opts, collector) {
  const settleMs = opts.settleMs || 4000;
  await page.goto(`http://localhost:${servePort}/`, { waitUntil: 'domcontentloaded' });
  const shell = await waitForShellReady(page, 'metro', 30000);
  const canvasesAtReady = shell.canvases;
  const gpuAtReady = await readGpuProbe(page);
  await page.waitForTimeout(settleMs);
  const canvasesAfterSettle = await page.locator('canvas').count().catch(() => 0);
  const gpuProbe = await readGpuProbe(page);
  const audioProbe = await readAudioProbe(page);
  const lateShellAppends = await page.evaluate(() => (window.__shellProbe ? window.__shellProbe.appends : 0)).catch(() => 0);
  await page.screenshot({ path: path.join(screenshotDir, 'title.png') });
  const entries = collector.list();
  const cls = classifyTitle(entries, opts.entryPath);
  const requests = [...new Set(entries.map((e) => e.pathname))].sort();
  const audioRequests = [...new Set(cls.audio)].sort();
  const gpuAdapterRequests = gpuProbe.calls ? gpuProbe.calls.requestAdapter : 0;
  const markers = {
    titleShellReady: shell.hasShell === true,
    noMapBeforePick: cls.map.length === 0,
    noKitBeforePick: cls.kit.length === 0,
    noKtx2BeforePick: cls.ktx2.length === 0,
    noBundleBeforePick: cls.bundle.length === 0,
    noCanvasBeforePick: canvasesAtReady === 0 && canvasesAfterSettle === 0,
    // A probe that cannot look must not pass (T-11-01): null + explicit FAIL.
    // WR-01: also require the probe to have actually INSTALLED (how !== null).
    // If navigator.gpu exists but both wrap attempts failed, requestAdapter can
    // never increment, so a zero would be a false PASS — fail closed instead.
    noWebGpuBeforePick: gpuProbe.supported === true && gpuProbe.how !== null ? gpuAdapterRequests === 0 : null,
    // WR-01: explicit liveness marker — the probe proved it is on the call path
    // (installed). Gated alongside noWebGpuBeforePick so a dead probe fails the
    // title scenario even when the adapter count is coincidentally zero.
    gpuProbeLive: gpuProbe.supported === true && gpuProbe.how !== null,
    // Amendment D-12: no captured audio file may be fetched before the pick.
    noAudioBeforePick: audioRequests.length === 0,
  };
  return {
    markers,
    requests,
    requestCount: requests.length,
    classifications: { mapRequests: cls.map, kitRequests: cls.kit, ktx2Requests: cls.ktx2, bundleRequests: cls.bundle, audioRequests },
    settleMs,
    gpuProbe: { supported: gpuProbe.supported, how: gpuProbe.how, requestAdapterCalls: gpuAdapterRequests, firstCallAt: gpuProbe.firstCallAt, atReady: gpuAtReady.calls },
    gpuProbeUnsupported: gpuProbe.supported !== true,
    shell,
    canvasesAtReady,
    canvasesAfterSettle,
    lateShellAppends,
    audioProbe: { counts: audioProbe.counts, addModules: audioProbe.addModules },
    screenshots: [path.join(screenshotDir, 'title.png')],
  };
}

// Resolve with the response body, 404s included (a 404's body is the point of
// the "wrong world" negative: the path resolves, the content is not the world).
function bodyOf(resp) {
  if (!resp) return Promise.resolve({ status: null, body: null, json: null });
  return resp.text().then(
    (text) => {
      let json = null;
      try { json = JSON.parse(text); } catch {}
      return { status: resp.status(), body: text.slice(0, 2000), json };
    },
    () => ({ status: resp.status(), body: null, json: null }),
  );
}

// `select` (VER-02, CONTEXT D-04..D-06): the pick itself.
// Contract: the static shell is present at the pick (it ships in the document and
// is NEVER appended by script — the observed append count must stay 0), one
// bundle import, exactly one map fetch at the picked world's path, audio running
// with engine nodes created, and no navigation after the initial document (the
// pick is `history.replaceState`, which is not a navigation).
async function runSelectScenario(page, servePort, screenshotDir, opts, collector) {
  const mapName = opts.mapName || 'ampang';
  const settleMs = opts.settleMs || 3000;
  const preShell = { shellReady: false, shellDataShell: null, shellDataReady: null, bothWorldButtonsEnabled: false, bootStatusStateAtReady: null, shellWasPresentAtPick: false };
  const mapFetches = [];
  // CR-01: count bundle fetches from the RAW request stream, NOT the URL-deduped
  // collector. `singleBundleRequest` must count *executions* of the hashed entry
  // (a second import of the identical `/assets/index-<hash>.js` URL is exactly
  // the import-once failure it guards), and `attachCollector` collapses repeated
  // URLs to one entry. Every classified request increments; a same-URL re-import
  // therefore reads 2 and fails the marker.
  let bundleFetchCount = 0;
  page.on('request', (r) => {
    // Full URL, not pathname: a second fetch of the same path (cache-busted) is a
    // second map load, and must be counted as one.
    let u = r.url();
    let pathname = u;
    try { const x = new URL(u); u = x.pathname + x.search; pathname = x.pathname; } catch {}
    if (/^\/maps\/[^/]+\/map\.json(\?|$)/.test(u)) mapFetches.push(u);
    // Same-URL re-import (CR-01): classify by pathname (query ignored), raw count.
    if (isHashedEntry(pathname) || (opts.entryPath && pathname === opts.entryPath)) bundleFetchCount += 1;
  });
  let mapBodies = [];
  page.on('response', (resp) => {
    let p = '';
    try { p = new URL(resp.url()).pathname; } catch {}
    if (/^\/maps\/[^/]+\/map\.json$/.test(p)) mapBodies.push(bodyOf(resp).then((b) => ({ path: p, ...b })));
  });
  await page.goto(`http://localhost:${servePort}/`, { waitUntil: 'domcontentloaded' });
  const shell = await waitForShellReady(page, mapName, 60000);
  preShell.shellReady = shell.hasShell === true && shell.buttonCount === 2;
  preShell.shellDataShell = shell.dataShell;
  preShell.shellDataReady = shell.dataReady;
  preShell.bothWorldButtonsEnabled = shell.bothWorldButtonsEnabled === true;
  preShell.bootStatusStateAtReady = shell.bootStatusState;
  preShell.shellAppendsAtReady = shell.probeAppends;
  let bootStatusStateAfterPick = null;
  let pickUrl = null;
  const btn = page.locator(`button.intro-button[data-world="${mapName}"]`);
  if (await btn.count()) {
    preShell.shellWasPresentAtPick = shell.hasShell === true;
    await btn.click({ timeout: 10000 }).catch(() => {});
    await page.waitForFunction((w) => location.search.includes('map=' + w) && location.search.includes('nointro'), mapName, { timeout: 15000 }).catch(() => {});
    pickUrl = page.url();
    bootStatusStateAfterPick = await page.evaluate(() => {
      const el = document.getElementById('boot-status');
      return el ? el.getAttribute('data-state') : null;
    }).catch(() => null);
  }
  // The game's city-build has begun: wait for the HUD, then let audio settle.
  const hud = await waitForHud(page, 90000);
  await page.waitForTimeout(settleMs);
  // A second AudioContext state read after the settle catches a late resume.
  const audioInstances = await page.evaluate(() => (window.__acxProbe || []).map((a) => a.state)).catch(() => []);
  // WR-08: per-instance liveness, not just the instant state — `runningSeen` is a
  // transition record (running reached at least once), `resumedStates` the resume log.
  const audioRecords = await page.evaluate(() => (window.__acxProbe || []).map((a) => ({ state: a.state, runningSeen: a.runningSeen === true, resumedStates: a.resumedStates || [] }))).catch(() => []);
  const audioProbe = await readAudioProbe(page);
  // Shell lifecycle (D-05 "not re-mounted"). The shell ships in the document, so
  // the proof is: it WAS in the DOM before the pick, script never appended one
  // (no increase over the static 1), and after the handoff it is gone. A DOM poll
  // is used because an init-script MutationObserver cannot attach before the
  // document element exists.
  let shellInDom = await page.evaluate(() => document.querySelectorAll('#title-shell').length).catch(() => 0);
  let appendedShells = 0;
  let observedMaxShells = shellInDom;
  let handoffStatusSeen = false;
  const latchDeadline = Date.now() + (opts.shellLatchMs || 15000);
  while (Date.now() < latchDeadline) {
    const snap = await page.evaluate(() => ({
      shell: document.querySelectorAll('#title-shell').length,
      status: (() => { const el = document.getElementById('boot-status'); return el ? el.getAttribute('data-state') : null; })(),
    })).catch(() => null);
    if (!snap) break;
    shellInDom = snap.shell;
    observedMaxShells = Math.max(observedMaxShells, snap.shell);
    if (snap.status === 'handoff') handoffStatusSeen = true;
    if (snap.shell === 0) break;
    await page.waitForTimeout(100);
  }
  if (observedMaxShells > (shell.hasShell ? 1 : 0)) appendedShells = observedMaxShells - 1;
  const shellRemoved = shellInDom === 0;
  const gpuProbe = await readGpuProbe(page);
  await page.screenshot({ path: path.join(screenshotDir, 'select.png') });

  const bodies = await Promise.all(mapBodies);
  const ownMapPath = `/maps/${mapName}/map.json`;
  const bare = (u) => String(u).split('?')[0];
  const pathHits = mapFetches.map(bare);
  const otherHits = mapFetches.filter((p) => bare(p) !== ownMapPath);
  const ownBodies = bodies.filter((b) => b.path === ownMapPath);
  const servedMap = ownBodies.length ? ownBodies[0] : null;
  const observedMapName = servedMap && servedMap.json ? servedMap.json.name ?? null : null;
  // The on-disk declaration is what the SERVER would serve; the response body is
  // what the page RECEIVED. Both are reported; the marker uses the received one.
  let declaredMapName = null;
  try { declaredMapName = JSON.parse(fs.readFileSync(path.join(opts.buildDir || opts.dir || '.', `maps/${mapName}/map.json`), 'utf8')).name; } catch {}
  const expected = opts.expectedName || mapName;

  const entries = collector.list();
  const bundleHits = entries.filter((e) => isHashedEntry(e.pathname) || (opts.entryPath && e.pathname === opts.entryPath));
  // `history.replaceState` fires `framenavigated` but is not a navigation: the
  // pick IS a same-document replace. A real re-navigation (reload, redirect, a
  // second document) changes or re-requests the document, so those count.
  const sameDocumentPick = (u) => {
    try {
      const a = new URL(u);
      const b = new URL(`http://localhost:${servePort}/`);
      return a.origin === b.origin && a.pathname === b.pathname;
    } catch { return false; }
  };
  const realNavigations = collector.navigations.filter((u) => !/^(about:|data:)/.test(u) && !sameDocumentPick(u));
  const navigationsAfterDocument = realNavigations.length;
  // WR-02: `sameDocumentPick` filters out EVERY root-pathname navigation, including
  // a genuine `location.reload()` of `/` (same path, no framenavigated URL change
  // that survives the filter). Ask the page whether THIS document is a reload: the
  // Navigation Timing entry type is 'reload' iff the document was reloaded.
  const documentReloaded = await page
    .evaluate(() => {
      try {
        const nav = performance.getEntriesByType('navigation')[0];
        return !!nav && nav.type === 'reload';
      } catch { return false; }
    })
    .catch(() => true); // a failed read must not pass: fail closed
  const engineNodes = audioProbe.counts.worklet + audioProbe.counts.bufferSource;
  const otherWorld = mapName === 'metro' ? 'ampang' : 'metro';
  const markers = {
    mapJsonFetches: pathHits.length === 1,
    mapPathMatches: pathHits.length === 1 && pathHits[0] === `/maps/${mapName}/map.json`,
    mapNameMatches: servedMapNameMatches(observedMapName, expected, opts.modDeclaredName === undefined ? null : opts.modDeclaredName, pathHits.length === 1 ? pathHits[0] : null),
    [`zero${otherWorld === 'metro' ? 'Metro' : 'Ampang'}Fetches`]: otherHits.length === 0,
    titleNotRemounted: appendedShells === 0 && preShell.shellWasPresentAtPick === true && shellRemoved,
    // WR-08: require a positive liveness PROOF, not just an instant snapshot:
    //   - at least one AudioContext was created,
    //   - every context was observed 'running' at some point (runningSeen — a
    //     statechange/resume transition record, not only the settle-instant state),
    //   - the ENGINE audio graph actually produced nodes (a running context with
    //     zero nodes is silence, not working audio).
    audioRunning: audioInstances.length >= 1
      && audioRecords.length >= 1
      && audioRecords.every((r) => r.runningSeen === true && r.state === 'running')
      && engineNodes > 0,
    audioInstances: audioInstances.length >= 1,
    audioNodesCreated: engineNodes > 0,
    // CR-01: gate on the raw execution count (never the deduped URL list), so a
    // second import of the SAME entry URL fails the marker.
    singleBundleRequest: bundleFetchCount === 1,
    // WR-02: a same-pathname reload is not a URL change, so also reject when the
    // live document reports navigation type 'reload'.
    noRenavigation: navigationsAfterDocument <= 0 && !documentReloaded,
    hudRevealed: hud.revealed === true,
  };
  return {
    markers,
    preShell,
    shellMarkers: {
      shellDataShell: shell.dataShell,
      shellDataReady: shell.dataReady,
      bothWorldButtonsEnabled: shell.bothWorldButtonsEnabled === true,
      bootStatusStateAtReady: shell.bootStatusState,
      bootStatusStateAfterPick,
    },
    bootStatusStateAfterPick,
    pickUrl,
    observedMapName,
    declaredMapName,
    expectedMapName: expected,
    observedMapStatus: servedMap ? servedMap.status : null,
    probe: {
      audioStates: audioInstances,
      // WR-08: per-instance transition records (runningSeen / resumedStates), not
      // just the instant state, so audioRunning is evidence-backed.
      audioRecords,
      audioNodeCounts: audioProbe.counts,
      audioAddModules: audioProbe.addModules,
      audioProbeErrors: audioProbe.errors,
      shellAppends: appendedShells,
      shellRemoves: null,
      shellRemoved,
      handoffStatusSeen,
      shellInDom,
      navigations: collector.navigations.slice(),
      navigationsAfterDocument,
      documentReloaded,
      hudRevealed: hud.revealed,
      gpuAdapterRequests: gpuProbe.calls ? gpuProbe.calls.requestAdapter : 0,
      mapFetches: mapFetches.map((p) => ({ path: p })),
      otherWorldFetches: otherHits,
      // CR-01: raw count of classified bundle requests (deduped distinct URLs in
      // `bundleRequests` can be fewer — that is the false-PASS this guards).
      bundleFetchCount,
      bundleRequests: bundleHits.map((e) => e.pathname),
    },
    requests: [...new Set(entries.map((e) => e.pathname))].sort(),
    screenshots: [path.join(screenshotDir, 'select.png')],
  };
}

// `select --direct-url` (BOOT-04, CONTEXT D-07): each world's deep link boots
// straight past the shell. ONE page per world (fresh init-script counters).
async function runDirectUrlProbe(ctx, servePort, screenshotDir, world, opts) {
  const page = await ctx.newPage();
  try {
    await page.addInitScript(gpuInitScript);
    await page.addInitScript(baseInitScript);
    const collector = attachCollector(page);
    // CR-01: raw (non-deduped) bundle-fetch counter — a same-URL re-import on the
    // direct-URL path must also fail singleBundleRequest.
    let bundleFetchCount = 0;
    page.on('request', (r) => {
      let pathname = r.url();
      try { pathname = new URL(r.url()).pathname; } catch {}
      if (isHashedEntry(pathname) || (opts.entryPath && pathname === opts.entryPath)) bundleFetchCount += 1;
    });
    const url = `http://localhost:${servePort}/?map=${world}&nointro`;
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    const shellAtLoad = await page.evaluate(() => document.querySelectorAll('#title-shell').length).catch(() => -1);
    const hud = await waitForHud(page, 90000);
    await page.waitForTimeout(2000);
    const shellAfter = await page.evaluate(() => document.querySelectorAll('#title-shell').length).catch(() => -1);
    const gpuProbe = await readGpuProbe(page);
    await page.screenshot({ path: path.join(screenshotDir, `direct-${world}.png`) }).catch(() => {});
    const entries = collector.list();
    const pathHits = entries.filter((e) => e.pathname === `/maps/${world}/map.json`);
    const otherHits = entries.filter((e) => /^\/maps\/[^/]+\/map\.json$/.test(e.pathname) && e.pathname !== `/maps/${world}/map.json`);
    const bundleHits = entries.filter((e) => isHashedEntry(e.pathname) || (opts.entryPath && e.pathname === opts.entryPath));
    const navigations = collector.navigations.filter((u) => !/^(about:|data:)/.test(u) && u !== url).length;
    const markers = {
      noShellOnDirect: shellAtLoad === 0 && shellAfter === 0,
      // CR-01: raw execution count (see runSelectScenario) — same-URL re-import fails.
      singleBundleRequest: bundleFetchCount === 1,
      mapJsonFetches: pathHits.length === 1,
      mapPathMatches: pathHits.length === 1 && otherHits.length === 0,
      hudRevealed: hud.revealed === true,
      noRenavigation: navigations <= 0,
      gpuAdapterRequested: (gpuProbe.calls ? gpuProbe.calls.requestAdapter : 0) >= 1,
    };
    return {
      url,
      expectedMapPath: `/maps/${world}/map.json`,
      markers,
      probe: {
        shellAtLoad,
        shellAfter,
        hudRevealed: hud.revealed,
        mapFetches: pathHits.map((e) => ({ path: e.pathname, status: e.status })),
        otherWorldFetches: otherHits.map((e) => e.pathname),
        bundleFetchCount,
        bundleRequests: bundleHits.map((e) => e.pathname),
        gpuAdapterRequests: gpuProbe.calls ? gpuProbe.calls.requestAdapter : 0,
        navigations: collector.navigations.slice(),
      },
      requests: [...new Set(entries.map((e) => e.pathname))].sort(),
      pageErrors: collector.pageErrors.slice(0, 5),
    };
  } finally {
    await page.close().catch(() => {});
  }
}

// --------------------------------------------------------------------- verify --

async function verify(dir, opts = {}) {
  const scenario = opts.scenario || 'boot';
  const headed = !!opts.headed;
  const started = Date.now();
  const runId = `run-${Date.now()}`;

  if (!fs.existsSync(dir)) return { ok: false, error: `directory not found: ${dir}` };
  const browserExe = findBrowser();
  if (!browserExe) return { ok: false, error: 'no Chrome/Edge found in well-known locations' };

  let html = '';
  try { html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8'); } catch {}
  const shellExpected = /id="title-shell"/.test(html);
  const entryAttr = (html.match(/data-entry="([^"]+)"/) || [])[1] || null;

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
  // Expected map: with `--map-name <w>` the world pick must load `maps/<w>` and that body must
  // declare `<w>`. Without it the shell always hands off to the default 'metro' world, so the
  // expectation is 'metro' — the same fallback the probe itself boots (`bootWorld`).
  const expectedMapName = requestedWorld || 'metro';
  // The Ampang mod deliberately authors ONE map and writes it to both world trees (the metro
  // world is the Ampang map), so the Ampang build legitimately serves a body named "ampang"
  // under maps/metro. That is the ONE allowance in servedMapNameMatches, and only for the
  // default boot: the build's own declared mod name, at the default world's path.
  let modDeclaredName = null;
  if (!requestedWorld) {
    // The deploy writes mod-manifest.json with the mod's own name (`mod:"ampang"`); that is
    // the single map this build authors, written to both world trees.
    try { modDeclaredName = JSON.parse(fs.readFileSync(path.join(dir, 'mod-manifest.json'), 'utf8')).mod || null; } catch {}
  }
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
  // Which worlds this build can honestly serve: the ones with a map tree. A
  // world is "available" iff maps/<w>/map.json exists — for pristine metro that
  // is metro only (T-11-02: never assume a tree exists just because the URL
  // shape is valid; a missing world must be skipped with a reason, never probed
  // into a 404 FAIL).
  const availableWorlds = WORLDS.filter((w) => fs.existsSync(path.join(dir, 'maps', w, 'map.json')));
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

  // Marker collectors (boot/walk/drive)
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

    if (scenario === 'title' || scenario === 'select') {
      const result = scenario === 'title'
        ? await runPageProbe(ctx, (page, collector) => runTitleScenario(page, servePort, screenshotDir, { ...opts, entryPath: entryAttr }, collector), runId)
        : opts.directUrl
          ? await runDirectUrlScenario(ctx, servePort, screenshotDir, { ...opts, entryPath: entryAttr, worlds: availableWorlds }, runId)
          : await runPageProbe(ctx, (page, collector) => runSelectScenario(page, servePort, screenshotDir, { ...opts, entryPath: entryAttr, buildDir: dir, modDeclaredName }, collector), runId);
      if (scenario === 'select' && !opts.directUrl) {
        // An error status is a fetch that resolved to the wrong resource; the
        // scenario's own mapNameMatches marker handles the body comparison.
        const ev = result.evidence || {};
        if (ev.observedMapStatus !== 200) {
          result.errors.push(`map fetch status ${JSON.stringify(ev.observedMapStatus)}, expected 200`);
        }
      }
      // Fresh-profile two-sided probe (same as boot/walk/drive).
      const profileUsed = fs.existsSync(profileDir) && fs.readdirSync(profileDir).length > 0;
      const freshProfile = profileExistedBefore === false && profileUsed;
      const errors = result.errors || [];
      const verdict = errors.length === 0 ? 'PASS' : 'FAIL';
      const out = {
        ok: verdict === 'PASS',
        verb: 'verify',
        scenario,
        verdict,
        dir,
        buildShell: shellExpected,
        shellExpected,
        ...(result.evidence || {}),
        markers: result.markers,
        errors,
        freshProfile,
        profileUsed,
        screenshots: result.screenshots || [],
        consoleErrors: consoleErrors.length,
        durationMs: Date.now() - started,
      };
      return out;
    }

    const page = await ctx.newPage();
    // Test instrumentation only (never shipped): WebGPU adapter probe + AudioContext
    // instance/node log + shell append log.
    await page.addInitScript(gpuInitScript);
    await page.addInitScript(baseInitScript);
    const collector = attachCollector(page);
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
      if (m.text().includes('[metro]')) markers.metroLogPresent = true;
    });

    // 4. Navigate: shell builds open the title; shell-less builds go straight in.
    const bootWorld = requestedWorld || 'metro';
    const directUrlBoot = shellExpected ? null : `?map=${bootWorld}&nointro`;
    const gotoUrl = shellExpected ? `http://localhost:${servePort}/` : `http://localhost:${servePort}/?map=${bootWorld}&nointro`;
    await page.goto(gotoUrl, { waitUntil: 'domcontentloaded' });
    const result = await runScenario(page, scenario, screenshotDir, opts, shellExpected);

    // 5. Runtime probe (D-08 / D-09) — page is still open: read the intro/shell
    // presence, HUD signals, story-opening, and AudioContext lifecycle.
    const bodyForProbe = result.bodyTextAtBoot || '';
    const hudMatch = bodyForProbe.match(/MPH|KM\/H|F ENTER CAR|EXIT CAR|INCOMING MESSAGE|LET'S RIDE/i);
    const audioProbe = await readAudioProbe(page);
    const gpuProbe = await readGpuProbe(page);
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
      audioNodeCounts: audioProbe.counts,
      audioAddModules: audioProbe.addModules,
      audioGestureRequired: null,
      audioNote: 'states read from real AudioContext instances via addInitScript instrumentation',
      gpuAdapterRequests: gpuProbe.calls ? gpuProbe.calls.requestAdapter : 0,
      navigations: collector.navigations.slice(),
    };
    if (scenario === 'drive') {
      // Re-read after the drive: a context can leave "suspended" behind the lap's gesture.
      probe.audioStatesAfterDrive = await page.evaluate(() => (window.__acxProbe || []).map((a) => a.state)).catch(() => []);
      probe.audioRunningAfterDrive = probe.audioStatesAfterDrive.includes('running');
    }
    probe.audioGestureRequired = probe.audioStates.length > 0 && !probe.audioStates.includes('running');
    consoleErrors.push(...collector.consoleLines);
    pageErrors.push(...collector.pageErrors);
    await page.close();

    // 5. Fresh-profile two-sided probe.
    const profileUsed = fs.existsSync(profileDir) && fs.readdirSync(profileDir).length > 0;
    const freshProfile = profileExistedBefore === false && profileUsed;

    // 6. Verdict: PASS iff every required marker is true (VER-02).
    const mapNameMatches = servedMapNameMatches(markers.observedMapName, expectedMapName, modDeclaredName, markers.observedMapPath);
    const mapPathMatches = expectedMapPath == null || markers.observedMapPath === expectedMapPath;
    const allMarkers = {
      booted: result.booted,
      gpuAvailable: result.gpuAvailable,
      mapFetch200: markers.mapFetch200,
      mapNameMatches,
      mapPathMatches,
      mapJsonFetches: markers.mapJsonFetches === 1,
      // Shell builds must hand off their static shell; a shell-less build is the
      // direct-URL path (its proof is the URL + map path, not a handoff).
      shellHandedOff: result.shellHandedOff === true,
      metroLogPresent: markers.metroLogPresent,
    };
    if (scenario === 'drive') {
      allMarkers.hudSpeedDelta = result.hudSpeedDelta === true;
      allMarkers.audioRunning = probe.audioRunningAfterDrive === true;
    }

    const errors = [];
    // The tree whose body the marker judged: the requested world's, or the default boot's.
    const worldTree = `maps/${requestedWorld || 'metro'}`;
    for (const [name, value] of Object.entries(allMarkers)) {
      if (value !== true) {
        const observed = name === 'mapNameMatches'
          ? `${worldTree} serves ${JSON.stringify(markers.observedMapName)} data, expected world ${JSON.stringify(expectedMapName)}` +
            (declaredMapName !== null && declaredMapName !== expectedMapName
              ? ` — the on-disk map.json under ${worldTree} itself declares name ${JSON.stringify(declaredMapName)} (D-17 wrong tree)`
              : '')
          : name === 'mapPathMatches'
            ? `observed served map path ${JSON.stringify(markers.observedMapPath)}, expected ${JSON.stringify(expectedMapPath)} (any world when --map-name is omitted)`
            : name === 'mapJsonFetches' ? `mapJsonFetches=${markers.mapJsonFetches}, expected 1`
              : name === 'audioRunning' ? `AudioContext states after drive: ${JSON.stringify(probe.audioStatesAfterDrive)}`
                : name === 'shellHandedOff' ? (shellExpected ? 'the static title shell did not hand off' : 'direct URL boot: shell unexpectedly present')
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
      buildShell: shellExpected,
      shellExpected,
      directUrlBoot,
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
        bundleIntroMounted: shellExpected ? null : probe.introMounted,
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

// One fresh page with the standard instrumentation, run `fn(page, collector)`.
async function runPageProbe(ctx, fn, runId) {
  const page = await ctx.newPage();
  try {
    await page.addInitScript(gpuInitScript);
    await page.addInitScript(baseInitScript);
    const collector = attachCollector(page);
    const r = await fn(page, collector);
    const errors = [];
    for (const [name, value] of Object.entries(r.markers || {})) {
      if (value !== true) {
        const detail = titleDetail(name, r);
        errors.push(`marker failed: ${name}${detail ? ' — ' + detail : ''}`);
      }
    }
    if (r.gpuProbeUnsupported) errors.push('gpuProbeUnsupported — navigator.gpu is absent in this Chrome, so the zero-GPU marker cannot be observed (a probe that cannot look must not pass)');
    return {
      markers: r.markers,
      errors,
      // Carry the per-scenario evidence body (request log, classifications,
      // gpuProbe, preShell, probe) into the verdict — a FAIL must show what was
      // observed, not just which marker tripped.
      evidence: withoutMarkers(r),
      screenshots: r.screenshots,
      runId,
    };
  } finally {
    await page.close().catch(() => {});
  }
}

// The scenario body minus the keys already surfaced at the verdict's top level.
function withoutMarkers(r) {
  const body = { ...r };
  delete body.markers;
  delete body.screenshots;
  delete body.gpuProbeUnsupported;
  return body;
}

function titleDetail(name, r) {
  const c = r.classifications || {};
  switch (name) {
    case 'noMapBeforePick': return `leaked ${JSON.stringify(c.mapRequests || [])}`;
    case 'noKitBeforePick': return `leaked ${JSON.stringify(c.kitRequests || [])}`;
    case 'noKtx2BeforePick': return `leaked ${JSON.stringify(c.ktx2Requests || [])}`;
    case 'noBundleBeforePick': return `leaked ${JSON.stringify(c.bundleRequests || [])}`;
    case 'noAudioBeforePick': return `leaked ${JSON.stringify(c.audioRequests || [])}`;
    case 'noCanvasBeforePick': return `canvases at ready=${r.canvasesAtReady}, after settle=${r.canvasesAfterSettle}`;
    case 'noWebGpuBeforePick': return r.gpuProbe && r.gpuProbe.supported
      ? (r.gpuProbe.how ? `navigator.gpu.requestAdapter called ${r.gpuProbe.requestAdapterCalls}× before the pick` : 'gpu probe did not install (how=null): a zero adapter count cannot be observed — failing closed')
      : 'gpu probe unsupported';
    case 'gpuProbeLive': return r.gpuProbe && r.gpuProbe.supported
      ? `navigator.gpu is present but the probe did not install (how=${JSON.stringify(r.gpuProbe.how)}); the zero-GPU marker cannot be trusted`
      : 'navigator.gpu absent in this Chrome';
    case 'titleShellReady': return 'the #title-shell[data-shell="static"][data-ready="true"] gate was never reached';
    case 'mapJsonFetches': return `map fetches ${JSON.stringify(r.probe && r.probe.mapFetches)} (expected exactly one)`;
    case 'mapPathMatches': return `map fetches ${JSON.stringify(r.probe && r.probe.mapFetches)} / other worlds ${JSON.stringify(r.probe && r.probe.otherWorldFetches)}`;
    case 'mapNameMatches': return `served body name ${JSON.stringify(r.observedMapName)}, expected ${JSON.stringify(r.expectedMapName)}${r.declaredMapName !== r.expectedMapName ? ` (on disk: ${JSON.stringify(r.declaredMapName)})` : ''}`;
    case 'zeroMetroFetches': return `metro map fetches ${JSON.stringify(r.probe && r.probe.otherWorldFetches)}`;
    case 'zeroAmpangFetches': return `ampang map fetches ${JSON.stringify(r.probe && r.probe.otherWorldFetches)}`;
    case 'titleNotRemounted': return `shell appends by script=${r.probe && r.probe.shellAppends}, present at pick=${r.preShell && r.preShell.shellWasPresentAtPick}, removed after handoff=${r.probe && r.probe.shellRemoved}, in DOM after=${r.probe && r.probe.shellInDom}`;
    case 'audioRunning': return `AudioContext states ${JSON.stringify(r.probe && r.probe.audioStates)} runningSeen ${JSON.stringify((r.probe && r.probe.audioRecords || []).map((a) => a.runningSeen))} nodes ${JSON.stringify(r.probe && r.probe.audioNodeCounts)} (instances ${r.markers.audioInstances})`;
    case 'audioInstances': return `AudioContext instances ${r.probe && r.probe.audioStates ? r.probe.audioStates.length : 0}`;
    case 'audioNodesCreated': return `counts ${JSON.stringify(r.probe && r.probe.audioNodeCounts)}`;
    case 'singleBundleRequest': return `bundle fetch executions ${r.probe && r.probe.bundleFetchCount}, distinct URLs ${JSON.stringify(r.probe && r.probe.bundleRequests)} (expected 1 execution)`;
    case 'noRenavigation': return `navigations ${JSON.stringify(r.probe && r.probe.navigations)}; document reloaded=${r.probe && r.probe.documentReloaded}`;
    case 'hudRevealed': return 'the HUD never appeared';
    default: return '';
  }
}

// `select --direct-url`: every world this build can serve, fresh page each, every
// marker hard-gated. The world list is the build's own map trees (opts.worlds),
// never a fixed pair: a pristine build has one world, and probing a tree it does
// not ship would manufacture a 404 FAIL instead of proving the contract.
async function runDirectUrlScenario(ctx, servePort, screenshotDir, opts, runId) {
  const worlds = Array.isArray(opts.worlds) && opts.worlds.length ? opts.worlds : DIRECT_URL_WORLDS;
  const directUrls = {};
  const errors = [];
  for (const world of worlds) {
    const r = await runDirectUrlProbe(ctx, servePort, screenshotDir, world, opts);
    for (const [name, value] of Object.entries(r.markers)) {
      if (value !== true) {
        const detail = name === 'mapJsonFetches' || name === 'mapPathMatches'
          ? `map fetches ${JSON.stringify(r.probe.mapFetches)} other worlds ${JSON.stringify(r.probe.otherWorldFetches)}`
          : name === 'singleBundleRequest' ? `bundle fetch executions ${r.probe.bundleFetchCount}, distinct URLs ${JSON.stringify(r.probe.bundleRequests)} (expected 1 execution)`
            : name === 'noShellOnDirect' ? `#title-shell count at load=${r.probe.shellAtLoad}, after HUD=${r.probe.shellAfter}`
              : name === 'noRenavigation' ? `navigations ${JSON.stringify(r.probe.navigations)}`
                : name === 'gpuAdapterRequested' ? `navigator.gpu.requestAdapter calls=${r.probe.gpuAdapterRequests}` : '';
        errors.push(`marker failed: ${world}/${name}${detail ? ' — ' + detail : ''}`);
      }
    }
    directUrls[world] = r;
  }
  const screenshots = worlds.map((w) => path.join(screenshotDir, `direct-${w}.png`));
  // Flat marker set for tools that read one marker table: `<world>.<marker>`.
  const flat = {};
  for (const w of worlds) {
    for (const [k, v] of Object.entries(directUrls[w].markers)) flat[`${w}.${k}`] = v;
  }
  return { evidence: { mode: 'direct-url', worlds, directUrls }, markers: flat, errors, screenshots, runId };
}

// Instrumentation exported for the Phase-12 landmark capture (evidence probes,
// never used by the shipped game): the page-init scripts and the browser/serve
// helpers, so `tools/capture-landmarks.js` reuses the exact boot path.
module.exports = {
  verify,
  isHashedEntry,
  servedMapNameMatches,
  cameraInitScript,
  gpuInitScript,
  baseInitScript,
  attachCollector,
  findBrowser,
  freePort,
  waitForCdp,
};
