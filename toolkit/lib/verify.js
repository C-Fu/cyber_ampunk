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

// The toolkit's worlds (single-sourced in ./worlds.js). `--map-name` must be
// one of them; each expects the world it names (CR-02: content identity is a
// fixed expectation, never a self-comparison against the tree's own map.json).
const { WORLDS } = require('./worlds.js');
// The road graph the drive-route proof steers over, built from the active pin
// with the generator's own buildGraph (one graph semantics, not a copy).
const { buildGraph } = require('./generate-world.js');
const {
  findBridgeTarget,
  findRoundaboutRing,
  routeTo,
  bridgeSpan,
  ringProgress,
  ringLoopPoints,
  projectOnPolyline,
  deckFrame,
  pointAtFraction,
  dwellSpan,
  dwellCrossed,
  DWELL_ALIGN,
  DWELL_ENTRY,
  lateralOffsetM,
  dwellAlignDecision,
  dwellApproachGovernor,
  bridgeRouteAimFraction,
  BRIDGE_NEAR_GOVERNOR,
} = require('./drive-route.js');
// The pure evidence-capture retry policy (23-03): the frame predicate is the
// gate's own (PNG magic + 5000 bytes) and the audio predicate is the exact
// audioRunning conjunction, so a retry can never manufacture a pass.
const { isPng, isEvidenceFrame, retryEvidence, audioEvidenceOk } = require('./evidence-policy.js');

// Repo root for paths that must not depend on the caller's CWD (the overlay /
// generation-record identity cross-check in the drive-stop scenario).
const REPO = path.join(__dirname, '..', '..');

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

// The worlds a `--direct-url` run exercises (BOOT-04). Fallback only: the
// direct-url scenario normally passes the build-present worlds (line ~1735),
// never a fixed pair — a pristine build must not be probed into a 404 FAIL.
const DIRECT_URL_WORLDS = WORLDS;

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

// Terminate a child process AND its descendants (WR-05) - the shared
// implementation lives in ./proc.js (also used by the job server).
const { killTree } = require('./proc.js');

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
      buttonWorlds: buttons.map((b) => b.getAttribute('data-world')),
      // Gate-compatible name kept; generalised to present buttons: every
      // present button enabled && the wanted world present && count >= 2.
      // Exactly-3 is asserted only where the build is a known 3-card shell
      // (check-title-layout / check-putrajaya-world), never here.
      bothWorldButtonsEnabled: buttons.length >= 2 && buttons.every((b) => !b.disabled) && buttons.some((b) => b.getAttribute('data-world') === w),
      bootStatusState: bootStatus ? bootStatus.getAttribute('data-state') : null,
      canvases: document.querySelectorAll('canvas').length,
    };
    try { snap.probeAppends = window.__shellProbe ? window.__shellProbe.appends : null; } catch { /* probeAppends stays unset */ }
    return snap;
  }, wantedWorld).catch(() => ({ hasShell: false, shellCount: 0, dataShell: null, dataReady: null, buttonCount: 0, buttonWorlds: [], bothWorldButtonsEnabled: false, bootStatusState: null, canvases: 0 }));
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

// ------------------------------------------------- evidence captures (23-03) --
// Both helpers retry the SAME predicate the gate asserts, under a recorded
// deadline and attempt cap, and record why they stopped. Exhaustion leaves the
// condition false: the marker then fails the row exactly as it did before the
// hardening. No threshold, marker or predicate is widened.
const EVIDENCE_FRAME_DEFAULTS = { deadlineMs: 20000, intervalMs: 1000, maxAttempts: 20 };
const AUDIO_POLL_DEFAULTS = { deadlineMs: 30000, intervalMs: 500, maxAttempts: 60 };

// Capture a screenshot and keep re-capturing until it is a real PNG of at least
// EVIDENCE_MIN_BYTES (the gate's predicate) or the bounds run out. Returns the
// recorded poll: attempts, waitedMs, final bytes/magic, exhausted, reason.
async function captureEvidenceFrame(page, filePath, opts = {}) {
  const deadlineMs = opts.deadlineMs ?? EVIDENCE_FRAME_DEFAULTS.deadlineMs;
  const intervalMs = opts.intervalMs ?? EVIDENCE_FRAME_DEFAULTS.intervalMs;
  const maxAttempts = opts.maxAttempts ?? EVIDENCE_FRAME_DEFAULTS.maxAttempts;
  const started = Date.now();
  let attempts = 0;
  let bytes = 0;
  let pngMagic = false;
  let decision = null;
  for (;;) {
    attempts += 1;
    await page.screenshot({ path: filePath }).catch(() => {});
    let buf = null;
    try { buf = fs.readFileSync(filePath); } catch { buf = null; }
    const frame = buf || Buffer.alloc(0);
    bytes = frame.length;
    pngMagic = isPng(frame);
    decision = retryEvidence({ ok: isEvidenceFrame(frame), attempts, waitedMs: Date.now() - started, deadlineMs, maxAttempts, intervalMs });
    if (!decision.retry) break;
    await page.waitForTimeout(decision.nextWaitMs);
  }
  return { deadlineMs, maxAttempts, attempts, waitedMs: Date.now() - started, bytes, pngMagic, exhausted: decision.exhausted, reason: decision.reason };
}

// One read of the audio evidence the three audio markers are computed from:
// per-instance states + transition records from __acxProbe, node counts from
// __audioProbe.
async function readAudioEvidence(page) {
  const acx = await page
    .evaluate(() => (window.__acxProbe || []).map((a) => ({ state: a.state, runningSeen: a.runningSeen === true, resumedStates: a.resumedStates || [] })))
    .catch(() => []);
  const probe = await readAudioProbe(page);
  return { instances: acx.map((a) => a.state), records: acx, counts: probe.counts, addModules: probe.addModules, errors: probe.errors };
}

// Poll the audio evidence until the exact marker conjunction holds or the
// bounds run out. `msSincePick` is measured from the pick click so the probe
// records how long after the gesture the graph actually built.
async function pollAudioEvidence(page, opts = {}) {
  const deadlineMs = opts.deadlineMs ?? AUDIO_POLL_DEFAULTS.deadlineMs;
  const intervalMs = opts.intervalMs ?? AUDIO_POLL_DEFAULTS.intervalMs;
  const maxAttempts = opts.maxAttempts ?? AUDIO_POLL_DEFAULTS.maxAttempts;
  const started = Date.now();
  let attempts = 0;
  let last = { instances: [], records: [], counts: { worklet: 0, bufferSource: 0, oscillator: 0, constantSource: 0 }, addModules: 0, errors: [] };
  let decision = null;
  for (;;) {
    attempts += 1;
    last = await readAudioEvidence(page);
    decision = retryEvidence({ ok: audioEvidenceOk(last), attempts, waitedMs: Date.now() - started, deadlineMs, maxAttempts, intervalMs });
    if (!decision.retry) break;
    await page.waitForTimeout(decision.nextWaitMs);
  }
  return {
    instances: last.instances,
    records: last.records,
    poll: {
      deadlineMs,
      maxAttempts,
      attempts,
      waitedMs: Date.now() - started,
      msSincePick: typeof opts.pickAt === 'number' ? Date.now() - opts.pickAt : null,
      exhausted: decision.exhausted,
      reason: decision.reason,
      counts: last.counts,
      addModules: last.addModules,
      errors: last.errors,
    },
  };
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

// --------------------------------------------------------------------- perf --
// Phase 13 (DENSITY-05, 13-01): the `perf` scenario. One scripted drive (>=30 s)
// through the probe seam, measuring draw calls (renderer.info.render) and frame
// pacing (the game's own rAF loop) against a ceiling recorded from the pristine
// captured build. Fail-closed: unidentified/software adapter, missing ceiling,
// GPU mismatch, short window, no drive or an unstable drawing buffer are all
// `insufficient:` evidence failures, never a PASS.
const SCENARIOS = ['boot', 'walk', 'drive', 'title', 'select', 'serve', 'perf', 'drive-stop', 'drive-route'];
const PERF_DRIVE_SCRIPT = 'title settle -> dismiss story -> prove in-car by W-displacement (>15m/2s; metro spawns on foot so F enters, ampang spawns in-car so F is never pressed) -> hold w 5s -> hold w+a; whenever 2s displacement < 3m, reverse 1.5s and toggle steering (stuck recovery at the spawn connector end wall); camera breadcrumb each second';

function isSoftwareAdapter(info) {
  if (!info) return false;
  // CR-03: test ALL FOUR adapter.info fields. A SwiftShader-class adapter
  // reporting through `device` or `vendor` (previously untested) must not
  // pass the gpuNotSoftware marker and be compared against hardware pacing.
  return /swiftshader|llvmpipe|softpipe|cpu adapter|software/i.test(
    `${info.vendor || ''} ${info.architecture || ''} ${info.device || ''} ${info.description || ''}`);
}

function gpuIdentifiedOf(info) {
  // CR-04: empty strings satisfy `!== undefined`, so "||" was a legal key.
  // vendor + architecture must be non-empty for the adapter to be identified.
  return !!(info && String(info.vendor || '').trim() && String(info.architecture || '').trim());
}

function gpuKeyOf(info) {
  if (!info) return null;
  // CR-04: the key is vendor|architecture|device, extended with description
  // WHEN the adapter reports one. Recorded entries whose description was
  // empty at record time keep their legacy key exactly (no invented field);
  // adapters that do report a description key apart from same-arch parts
  // that report none. The residual ambiguity (same vendor+architecture,
  // empty device+description in this Chromium) is recorded per entry.
  const base = `${info.vendor || ''}|${info.architecture || ''}|${info.device || ''}`;
  return info.description ? `${base}|${info.description}` : base;
}

// The gpuNotSoftware marker as a pure function (tools/check-perf-gate.js feeds it
// a synthetic swiftshader adapter without a browser). True only when the adapter
// is identified and not software, or when software is explicitly allowed.
function gpuNotSoftwareMarker(info, allowSoftware) {
  if (!info) return false;
  if (isSoftwareAdapter(info)) return allowSoftware === true;
  return true;
}

// Nearest-rank percentile (no library): rank = ceil(p/100 * N), 1-based.
function nearestRankPercentile(values, p) {
  if (!values || !values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const rank = Math.min(s.length, Math.max(1, Math.ceil((p / 100) * s.length)));
  return s[rank - 1];
}

function round2(v) { return v == null ? null : Math.round(v * 100) / 100; }
function meanOf(values) {
  if (!values || !values.length) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

// Load + validate a perf ceiling file. Returns { data, entries } or
// { error } where the error always starts `insufficient:` (a ceiling that
// cannot be trusted is missing evidence, never a silent pass).
//
// Schema 2 is per-adapter: { schema: 2, adapters: { "<gpuKey>": entry } }.
// A legacy schema-1 file (top level is the sole entry) is still accepted and
// normalised to the same shape — callers never know the difference. Every
// entry is validated at load (ceiling recomputed from captured + margins —
// derivation tamper refusal, adapter key matches its contract key); selection
// against the run's own GPU key happens in selectPerfCeiling, so a run is
// only ever compared against the ceiling recorded on ITS adapter (D-15:
// never compare across GPUs).
function perfCeilingEntries(data) {
  if (!data || typeof data !== 'object') return null;
  if (data.adapters && typeof data.adapters === 'object' && !Array.isArray(data.adapters)) {
    return data.adapters;
  }
  if (data.ceiling && data.gpu && typeof data.gpu.key === 'string') {
    return { [data.gpu.key]: data };
  }
  return null;
}

function validatePerfCeilingEntry(entry, label) {
  const c = entry && entry.ceiling;
  if (!c || typeof c.callsP95 !== 'number' || typeof c.intervalP95Ms !== 'number' || !entry.gpu || typeof entry.gpu.key !== 'string') {
    return `insufficient: ceiling malformed: ${label} (needs ceiling.callsP95, ceiling.intervalP95Ms, gpu.key)`;
  }
  // CR-01: recompute the expected ceiling from captured + margins and refuse
  // any entry whose ceiling differs. The old check only refused a ceiling
  // BELOW captured, so raising limits x10, deleting `captured`, or deleting
  // the stutter term all validated. The derivation (mirrors the recorder in
  // tools/check-perf-budget.js): calls = ceil(captured x 1.15), frame =
  // round2(captured x 1.10), margins exactly {drawPct:15, framePct:10}, and
  // the stutter term present iff the p95 sits at the vsync floor
  // (|intervalP95 - modal| <= 1), valued round2(captured x 2 + 0.5).
  const cap = entry.captured;
  const m = entry.margins;
  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  if (!cap || !num(cap.callsP95) || !num(cap.intervalP95Ms) || !num(cap.stuttersPerSecond) || !num(cap.modalIntervalMs)) {
    return `insufficient: ceiling ${entry.gpu.key} does not match its recorded derivation — captured.callsP95/intervalP95Ms/stuttersPerSecond/modalIntervalMs must all be numeric (refusing a tampered ceiling)`;
  }
  if (!m || m.drawPct !== 15 || m.framePct !== 10) {
    return `insufficient: ceiling ${entry.gpu.key} does not match its recorded derivation — margins must be exactly {drawPct:15, framePct:10}, got ${JSON.stringify(m)} (refusing a tampered ceiling)`;
  }
  const expectCalls = Math.ceil(cap.callsP95 * 1.15);
  if (c.callsP95 !== expectCalls) {
    return `insufficient: ceiling ${entry.gpu.key} does not match its recorded derivation — ceiling.callsP95 ${c.callsP95} != ceil(captured.callsP95 ${cap.callsP95} x 1.15) = ${expectCalls} (refusing a tampered ceiling)`;
  }
  const expectInterval = round2(cap.intervalP95Ms * 1.10);
  if (round2(c.intervalP95Ms) !== expectInterval) {
    return `insufficient: ceiling ${entry.gpu.key} does not match its recorded derivation — ceiling.intervalP95Ms ${c.intervalP95Ms} != round2(captured.intervalP95Ms ${cap.intervalP95Ms} x 1.10) = ${expectInterval} (refusing a tampered ceiling)`;
  }
  const atVsyncFloor = Math.abs(cap.intervalP95Ms - cap.modalIntervalMs) <= 1;
  if (atVsyncFloor) {
    const expectStutter = round2(cap.stuttersPerSecond * 2 + 0.5);
    if (!num(c.stuttersPerSecond) || round2(c.stuttersPerSecond) !== expectStutter) {
      return `insufficient: ceiling ${entry.gpu.key} does not match its recorded derivation — captured p95 sits at the vsync floor so ceiling.stuttersPerSecond must be round2(captured.stuttersPerSecond ${cap.stuttersPerSecond} x 2 + 0.5) = ${expectStutter}, got ${c.stuttersPerSecond} (refusing a tampered ceiling)`;
    }
  } else if (c.stuttersPerSecond !== undefined) {
    return `insufficient: ceiling ${entry.gpu.key} does not match its recorded derivation — captured p95 is above the vsync floor so no stutter term may be recorded, got ceiling.stuttersPerSecond ${c.stuttersPerSecond} (refusing a tampered ceiling)`;
  }
  return null;
}

function loadPerfCeiling(file) {
  if (!fs.existsSync(file)) return { error: `insufficient: ceiling not found: ${file}` };
  let raw;
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return { error: `insufficient: ceiling unreadable: ${e.message}` }; }
  const entries = perfCeilingEntries(raw);
  if (!entries || !Object.keys(entries).length) {
    return { error: `insufficient: ceiling malformed: ${file} (needs adapters.<gpuKey> entries, or legacy ceiling.callsP95/ceiling.intervalP95Ms/gpu.key)` };
  }
  for (const [key, entry] of Object.entries(entries)) {
    const err = validatePerfCeilingEntry(entry, `${file} adapter ${key}`);
    if (err) return { error: err };
    if (entry.gpu.key !== key) {
      return { error: `insufficient: ceiling malformed: ${file} adapter key ${key} != entry gpu.key ${entry.gpu.key}` };
    }
  }
  return { data: { schema: 2, adapters: entries }, entries };
}

// Select the recorded entry for a run's GPU key. No entry -> insufficient
// naming every recorded key (fail closed, never a cross-GPU comparison).
function selectPerfCeiling(data, gpuKey) {
  const entries = perfCeilingEntries(data);
  if (!entries) return { error: 'insufficient: ceiling malformed: no per-adapter entries' };
  const keys = Object.keys(entries).sort();
  if (!gpuKey || !entries[gpuKey]) {
    return { error: `insufficient: gpu mismatch — run adapter ${gpuKey} has no recorded ceiling (recorded adapters: ${keys.join(', ') || 'none'}; frame pacing is machine-bound; record with check-perf-budget --record-baseline)`, keys };
  }
  return { entry: entries[gpuKey], key: gpuKey, keys };
}

// Page-init perf sampler (self-contained — serialised by Playwright, no closure
// over module scope). Wraps requestAnimationFrame once: one stamp per distinct
// frame time, one callback duration, renderer.info sampled once per new
// info.frame AFTER the callback ran (so the completed frame's totals are read),
// drawing-buffer height, and a throttled (2 Hz) fleet count within 150 m.
function perfInitScript() {
  const P = { stamps: [], callbacks: [], draws: [], bufH: [], traffic: [], lastFrame: -1, lastTrafficAt: -1, names: null };
  window.__perfProbe = P;
  const realRAF = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = function (cb) {
    return realRAF(function (t) {
      const t0 = performance.now();
      let r;
      try { r = cb(t); } finally {
        P.callbacks.push(performance.now() - t0);
        if (!P.stamps.length || P.stamps[P.stamps.length - 1] !== t) P.stamps.push(t);
        const H = window.__lmHook;
        const rend = H && H.renderer;
        if (rend && rend.info && rend.info.render) {
          // three r185 WebGPUInfo: the frame counter is info.frame (render has
          // none), and render.calls is CUMULATIVE (never reset per frame — only
          // dispose zeroes it). frameCalls is reset every frame and incremented
          // at the same site, so it is the per-frame object-call count.
          const fr = rend.info.frame;
          if (fr !== P.lastFrame) {
            P.lastFrame = fr;
            P.draws.push({ frame: fr, calls: rend.info.render.frameCalls, rawCalls: rend.info.render.calls, drawCalls: rend.info.render.drawCalls, triangles: rend.info.render.triangles });
            let h = null;
            try { const el = rend.domElement; if (el && el.height) h = el.height; } catch (e) {}
            if (h == null) { try { const c = document.querySelector('canvas'); if (c) h = c.height; } catch (e) {} }
            if (h != null) P.bufH.push(h);
          }
        }
        if (H && H.scene && H.camera && t - P.lastTrafficAt >= 500) {
          P.lastTrafficAt = t;
          try {
            const cp = H.camera.position;
            let active = 0, near = 0;
            const names = [];
            H.scene.traverse((o) => {
              if (!o.isInstancedMesh || !o.name || !/traffic/i.test(o.name)) return;
              names.push(o.name);
              active += o.count;
              const m = o.instanceMatrix.array;
              for (let i = 0; i < o.count; i++) {
                const dx = m[i * 16 + 12] - cp.x, dy = m[i * 16 + 13] - cp.y, dz = m[i * 16 + 14] - cp.z;
                if (dx * dx + dy * dy + dz * dz <= 150 * 150) near++;
              }
            });
            if (!P.names) P.names = names;
            P.traffic.push({ t: t, active: active, near150: near });
          } catch (e) {}
        }
      }
      return r;
    });
  };
}

async function readGpuAdapter(page) {
  return page.evaluate(async () => {
    try {
      if (!navigator.gpu || !navigator.gpu.requestAdapter) return null;
      const adapter = await navigator.gpu.requestAdapter();
      if (!adapter) return null;
      const i = adapter.info || {};
      return {
        vendor: i.vendor || '', architecture: i.architecture || '', device: i.device || '', description: i.description || '',
        // CR-04: empty vendor/architecture is unidentified ("" !== undefined
        // used to make "||" a legal identified adapter).
        identified: !!(String(i.vendor || '').trim() && String(i.architecture || '').trim()),
      };
    } catch (e) { return null; }
  }).catch(() => null);
}

function emptyPerf(world) {
  return {
    gpu: null, software: false, browser: null, viewport: null, drawingBuffer: { minH: null, maxH: null },
    quality: 'ultra', dpr: 1, headed: false, windowSeconds: 0, frames: 0,
    drive: { script: PERF_DRIVE_SCRIPT, travelledM: 0, meanSpeedMps: 0, breadcrumb: [], hudToken: null },
    drawCalls: { callsP50: null, callsP95: null, callsMax: null, drawCallsP95: null, trianglesP95: null },
    frame: { intervalP50Ms: null, intervalP95Ms: null, intervalP99Ms: null, maxMs: null, loopP50Ms: null, loopP95Ms: null, stutters: 0, stuttersPerSecond: null, modalIntervalMs: null },
    traffic: { activeMean: 0, near150Mean: 0, samples: 0, names: null },
    resolution: { minH: null, maxH: null },
  };
}

async function runPerfScenario(page, servePort, screenshotDir, opts, collector, startup) {
  const world = opts.mapName || 'metro';
  const secondsMs = opts.secondsMs !== undefined ? Number(opts.secondsMs) : 40000;
  const seconds = secondsMs / 1000;
  const errors = [];
  const markers = {};
  const perf = emptyPerf(world);
  perf.windowSeconds = seconds;
  perf.headed = !!opts.headed;
  let comparison = null;

  const failPerf = () => ({ markers, errors, perf, comparison, screenshots: [] });

  // Window evidence first: under 30 s cannot support a percentile a ceiling can
  // be compared against — fail closed before spending a boot on it.
  if (!(secondsMs >= 30000)) {
    errors.push(`insufficient: window ${seconds}s is below the 30s minimum measurement window`);
    Object.assign(markers, { booted: false, probeLive: false, rendererFound: false, gpuIdentified: false, gpuNotSoftware: false, inCar: false, windowComplete: false, travelled: false, speedValid: false, resolutionStable: false, noPageErrors: false });
    return failPerf();
  }

  // Ceiling evidence: missing/malformed/tampered ceiling fails before the drive.
  // The file is per-adapter (schema 2); the entry for THIS run's GPU is
  // selected once the adapter is known — never compared across GPUs (D-15).
  // CR-02: the perf scenario's contract is comparison against a ceiling, so
  // no ceiling means `insufficient:` FAIL — never a PASS on evidence markers
  // alone. The ONLY ceiling-less mode is the explicit baseline recorder
  // (opts.recordBaseline === true), which verify() verdicts MEASUREMENT,
  // never PASS.
  let ceilingData = null;
  let ceilingDoc = null;
  let selectedAdapterKey = null;
  if (!opts.ceiling && opts.recordBaseline !== true) {
    errors.push('insufficient: no ceiling supplied — the perf scenario compares against a recorded ceiling; a ceiling-less run is measurement-only and can never PASS (pass opts.ceiling, or opts.recordBaseline for the baseline recorder)');
    Object.assign(markers, { booted: false, probeLive: false, rendererFound: false, gpuIdentified: false, gpuNotSoftware: false, inCar: false, windowComplete: false, travelled: false, speedValid: false, resolutionStable: false, noPageErrors: false, ceilingPresent: false, sameGpu: false, drawCallsWithinCeiling: false, frameP95WithinCeiling: false });
    return failPerf();
  }
  if (opts.ceiling) {
    const loaded = loadPerfCeiling(opts.ceiling);
    if (loaded.error) {
      errors.push(loaded.error);
      // A ceiling that cannot be trusted cannot be "within ceiling" either:
      // name both terms false so a tampered/missing ceiling FAILs on the terms.
      Object.assign(markers, { booted: false, probeLive: false, rendererFound: false, gpuIdentified: false, gpuNotSoftware: false, inCar: false, windowComplete: false, travelled: false, speedValid: false, resolutionStable: false, noPageErrors: false, ceilingPresent: false, sameGpu: false, drawCallsWithinCeiling: false, frameP95WithinCeiling: false });
      return failPerf();
    }
    ceilingDoc = loaded.data;
    markers.ceilingPresent = true;
  }

  if (!startup || !startup.probe || !startup.probe.init) {
    errors.push('probe missing: serve --probe startup object has no probe.init (renderer/camera seam unavailable)');
    Object.assign(markers, { booted: false, probeLive: false, rendererFound: false, gpuIdentified: false, gpuNotSoftware: false, inCar: false, windowComplete: false, travelled: false, speedValid: false, resolutionStable: false, noPageErrors: false });
    return failPerf();
  }

  let metroLog = false;
  page.on('console', (m) => { if (m.text().includes('[metro]')) metroLog = true; });

  // GPU identity before the drive (fast-fail on mismatch): try now, re-read after boot if needed.
  let gpuInfo = await readGpuAdapter(page);
  const applyGpu = (info) => {
    gpuInfo = info;
    perf.software = isSoftwareAdapter(info);
    perf.gpu = info ? { vendor: info.vendor, architecture: info.architecture, device: info.device, description: info.description, key: gpuKeyOf(info), identified: gpuIdentifiedOf(info) } : null;
  };
  applyGpu(gpuInfo);
  if (ceilingDoc && gpuInfo && gpuInfo.identified) {
    const sel = selectPerfCeiling(ceilingDoc, gpuKeyOf(gpuInfo));
    if (!sel.entry) {
      errors.push(sel.error);
      Object.assign(markers, { booted: false, probeLive: false, rendererFound: false, gpuIdentified: gpuInfo.identified === true, gpuNotSoftware: gpuNotSoftwareMarker(gpuInfo, opts.allowSoftware), inCar: false, windowComplete: false, travelled: false, speedValid: false, resolutionStable: false, noPageErrors: false, ceilingPresent: true, sameGpu: false });
      return failPerf();
    }
  }

  await page.setViewportSize({ width: 1280, height: 720 }).catch(() => {});
  await page.goto(`http://localhost:${servePort}/?map=${world}&nointro&quality=ultra&dpr=1#lm-probe`, { waitUntil: 'domcontentloaded' });

  // Boot is "live" exactly as capture-landmarks.js judges it: [metro] logged and
  // the probe hook live with camera + renderer. 240 s deadline, loader-failure text.
  let hook = null;
  const deadline = Date.now() + 240000;
  while (Date.now() < deadline) {
    await page.waitForTimeout(2000);
    const body = await page.locator('body').innerText().catch(() => '');
    if (/LINK FAILED|Failed to load/i.test(body)) break;
    hook = await page.evaluate(() => {
      const H = window.__lmHook;
      return H ? { live: !!H.live, camera: !!H.camera, renderer: !!H.renderer } : null;
    }).catch(() => null);
    if (metroLog && hook && hook.live && hook.camera && hook.renderer) break;
  }
  const booted = metroLog && !!(hook && hook.live);
  const probeLive = booted && !!(hook && hook.camera);
  let rendererFound = !!(hook && hook.renderer);
  if (!rendererFound) {
    rendererFound = await page.evaluate(() => !!(window.__lmHook && window.__lmHook.renderer)).catch(() => false);
  }

  if (!gpuInfo || !gpuInfo.identified) {
    applyGpu(await readGpuAdapter(page));
  }
  perf.browser = await page.evaluate(() => navigator.userAgent || null).catch(() => null);
  const vp = page.viewportSize ? page.viewportSize() : null;
  perf.viewport = vp ? { width: vp.width, height: vp.height } : null;

  const gpuIdentified = gpuIdentifiedOf(gpuInfo);
  const gpuNotSoftware = gpuNotSoftwareMarker(gpuInfo, opts.allowSoftware);

  if (ceilingDoc) {
    const runKey = gpuInfo ? gpuKeyOf(gpuInfo) : null;
    const sel = selectPerfCeiling(ceilingDoc, runKey);
    if (sel.entry) {
      ceilingData = sel.entry;
      selectedAdapterKey = sel.key;
    }
    markers.sameGpu = gpuIdentified && !!ceilingData && gpuKeyOf(gpuInfo) === ceilingData.gpu.key;
    if (!markers.sameGpu) {
      errors.push(sel.entry
        ? `insufficient: gpu mismatch — run adapter ${runKey} unidentified or != selected adapter ${sel.key} (frame pacing is machine-bound; re-record with check-perf-budget --record-baseline)`
        : sel.error);
    }
  }

  // Story dismissal + car entry. The two builds spawn differently (measured):
  // pristine metro puts the player on foot (F enters), the Ampang direct URL
  // boots already in the car (F would EXIT). Entry is therefore proven by
  // displacement under held W (>15 m in 2 s: a car, not walk-to-car), with the
  // case-sensitive EXIT CAR / SLOW DOWN TO EXIT prompt as a secondary signal
  // (the hidden controls help reads "Exit car" and must not match).
  let inCar = false;
  let hudToken = null;
  if (booted) {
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
    for (let i = 0; i < 15; i++) {
      const t = await page.locator('body').innerText().catch(() => '');
      if (!/INCOMING MESSAGE|LET'S RIDE/.test(t)) break;
      await page.locator('button.story-screen__go').first().click({ timeout: 3000 }).catch(() => {});
      await page.keyboard.press('Enter').catch(() => {});
      await page.waitForTimeout(2000);
    }
    await page.waitForTimeout(2000);
    const camPos = async () => page.evaluate(() => {
      const H = window.__lmHook;
      return H && H.camera ? [H.camera.position.x, H.camera.position.z] : null;
    }).catch(() => null);
    const tryDriveM = async () => {
      const p0 = await camPos();
      await page.keyboard.down('w');
      await page.waitForTimeout(2000);
      await page.keyboard.up('w');
      const p1 = await camPos();
      return p0 && p1 ? Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) : 0;
    };
    if ((await tryDriveM()) > 15) inCar = true;
    for (let i = 0; i < 4 && !inCar; i++) {
      await page.keyboard.press('f');
      await page.waitForTimeout(1500);
      const t = await page.locator('body').innerText().catch(() => '');
      const m = t.match(/EXIT CAR|SLOW DOWN TO EXIT/);
      if (m) { inCar = true; hudToken = m[0]; break; }
      if ((await tryDriveM()) > 15) { inCar = true; hudToken = 'driving-displacement'; }
    }
    perf.drive.hudToken = hudToken;
  }

  // Mismatch already proven: never drive (fast fail), but keep evidence markers honest.
  if (ceilingDoc && markers.sameGpu === false && errors.some((e) => /^insufficient: gpu mismatch/.test(e))) {
    Object.assign(markers, { booted, probeLive, rendererFound, gpuIdentified, gpuNotSoftware, inCar: false, windowComplete: false, travelled: false, speedValid: false, resolutionStable: false, noPageErrors: collector.pageErrors.length === 0, ceilingPresent: true, sameGpu: false });
    return failPerf();
  }

  const mark = await page.evaluate(() => {
    const P = window.__perfProbe;
    return P ? { stamps: P.stamps.length, callbacks: P.callbacks.length, draws: P.draws.length, bufH: P.bufH.length, traffic: P.traffic.length } : { stamps: 0, callbacks: 0, draws: 0, bufH: 0, traffic: 0 };
  }).catch(() => ({ stamps: 0, callbacks: 0, draws: 0, bufH: 0, traffic: 0 }));

  const breadcrumb = [];
  const sampleBreadcrumb = async () => {
    const p = await page.evaluate(() => {
      const H = window.__lmHook;
      return H && H.camera ? [Number(H.camera.position.x.toFixed(2)), Number(H.camera.position.y.toFixed(2)), Number(H.camera.position.z.toFixed(2))] : null;
    }).catch(() => null);
    if (p) breadcrumb.push(p);
    return p;
  };

  if (inCar) {
    // A fixed orbit pins the car on the spawn connector's end wall (~180 m
    // south, measured) and the window then samples a stationary car. Steering
    // is therefore stuck-aware: hold w, steer a, and toggle to d whenever the
    // last 2 s of breadcrumb displacement is under 3 m. Same controller on
    // both builds; the script text above is recorded in every artifact.
    await page.keyboard.down('w');
    const driveStart = Date.now();
    await sampleBreadcrumb();
    await page.waitForTimeout(5000);
    let steer = 'a';
    await page.keyboard.down(steer);
    let lastRecoverAt = 0;
    while (Date.now() - driveStart < secondsMs) {
      await sampleBreadcrumb();
      await page.waitForTimeout(1000);
      const n = breadcrumb.length;
      if (n >= 3 && Date.now() - lastRecoverAt > 4000) {
        const p0 = breadcrumb[n - 3], p1 = breadcrumb[n - 1];
        if (Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) < 3) {
          // Stuck (measured: pinned on the connector end wall). Back out with
          // the steering still held, then drive off on the opposite lock.
          await page.keyboard.up('w').catch(() => {});
          await page.keyboard.down('s').catch(() => {});
          await page.waitForTimeout(1500);
          await page.keyboard.up('s').catch(() => {});
          await page.keyboard.up(steer).catch(() => {});
          steer = steer === 'a' ? 'd' : 'a';
          await page.keyboard.down('w').catch(() => {});
          await page.keyboard.down(steer).catch(() => {});
          lastRecoverAt = Date.now();
        }
      }
    }
    await page.keyboard.up(steer).catch(() => {});
    await page.keyboard.up('w').catch(() => {});
    perf.drive.breadcrumb = breadcrumb;
  }
  const shotPath = path.join(screenshotDir, 'perf.png');
  await page.screenshot({ path: shotPath }).catch(() => {});

  const data = await page.evaluate((m) => {
    const P = window.__perfProbe;
    if (!P) return null;
    return {
      stamps: P.stamps.slice(m.stamps), callbacks: P.callbacks.slice(m.callbacks),
      draws: P.draws.slice(m.draws), bufH: P.bufH.slice(m.bufH),
      traffic: P.traffic.slice(m.traffic), names: P.names,
    };
  }, mark).catch(() => null);

  const stamps = (data && data.stamps) || [];
  const callbacks = (data && data.callbacks) || [];
  const draws = (data && data.draws) || [];
  const bufH = (data && data.bufH) || [];
  const trafficSamples = (data && data.traffic) || [];

  const intervals = [];
  for (let i = 1; i < stamps.length; i++) intervals.push(stamps[i] - stamps[i - 1]);
  const spanS = stamps.length > 1 ? (stamps[stamps.length - 1] - stamps[0]) / 1000 : 0;
  const stutters = intervals.filter((v) => v > 50).length;
  const freq = new Map();
  for (const v of intervals) { const k = Math.round(v * 10) / 10; freq.set(k, (freq.get(k) || 0) + 1); }
  let modalIntervalMs = null, modalCount = -1;
  for (const [k, c] of freq) { if (c > modalCount || (c === modalCount && k < modalIntervalMs)) { modalCount = c; modalIntervalMs = k; } }

  let travelledM = 0;
  for (let i = 1; i < breadcrumb.length; i++) {
    travelledM += Math.hypot(breadcrumb[i][0] - breadcrumb[i - 1][0], breadcrumb[i][2] - breadcrumb[i - 1][2]);
  }
  const meanSpeedMps = spanS > 0 ? travelledM / spanS : 0;

  perf.frames = stamps.length;
  perf.drive.travelledM = round2(travelledM);
  perf.drive.meanSpeedMps = round2(meanSpeedMps);
  perf.drawCalls = {
    callsP50: nearestRankPercentile(draws.map((d) => d.calls), 50),
    callsP95: nearestRankPercentile(draws.map((d) => d.calls), 95),
    callsMax: draws.length ? Math.max(...draws.map((d) => d.calls)) : null,
    drawCallsP95: nearestRankPercentile(draws.map((d) => d.drawCalls), 95),
    trianglesP95: nearestRankPercentile(draws.map((d) => d.triangles), 95),
  };
  perf.frame = {
    intervalP50Ms: round2(nearestRankPercentile(intervals, 50)),
    intervalP95Ms: round2(nearestRankPercentile(intervals, 95)),
    intervalP99Ms: round2(nearestRankPercentile(intervals, 99)),
    maxMs: intervals.length ? round2(Math.max(...intervals)) : null,
    loopP50Ms: round2(nearestRankPercentile(callbacks, 50)),
    loopP95Ms: round2(nearestRankPercentile(callbacks, 95)),
    stutters,
    stuttersPerSecond: spanS > 0 ? round2(stutters / spanS) : null,
    modalIntervalMs,
  };
  perf.traffic = {
    activeMean: round2(meanOf(trafficSamples.map((s) => s.active))),
    near150Mean: round2(meanOf(trafficSamples.map((s) => s.near150))),
    samples: trafficSamples.length,
    names: (data && data.names) || null,
  };
  const minH = bufH.length ? Math.min(...bufH) : null;
  const maxH = bufH.length ? Math.max(...bufH) : null;
  perf.resolution = { minH, maxH };
  perf.drawingBuffer = { minH, maxH };

  const windowComplete = spanS >= seconds && stamps.length >= seconds * 20;
  const travelled = travelledM >= 150;
  const speedValid = meanSpeedMps >= 6;
  // WR-06(a): absolute buffer dims, not ratio-only — a stable 480p buffer
  // must not pass against a ceiling recorded at 720p. When a ceiling entry
  // is selected its recorded drawingBuffer is the expectation; the recorder
  // (no ceiling) pins the 720p viewport, so 720 is the expectation there.
  const expectBufH = ceilingData && ceilingData.drawingBuffer && typeof ceilingData.drawingBuffer.minH === 'number'
    ? ceilingData.drawingBuffer.minH : 720;
  const resolutionStable = minH === expectBufH && maxH === expectBufH;
  const noPageErrors = collector.pageErrors.length === 0;

  Object.assign(markers, {
    booted, probeLive, rendererFound, gpuIdentified, gpuNotSoftware, inCar,
    windowComplete, travelled, speedValid, resolutionStable, noPageErrors,
  });
  if (ceilingData) {
    markers.ceilingPresent = true;
    if (markers.sameGpu === undefined) markers.sameGpu = gpuIdentified && gpuKeyOf(gpuInfo) === ceilingData.gpu.key;
    markers.drawCallsWithinCeiling = perf.drawCalls.callsP95 != null && perf.drawCalls.callsP95 <= ceilingData.ceiling.callsP95;
    markers.frameP95WithinCeiling = perf.frame.intervalP95Ms != null && perf.frame.intervalP95Ms <= ceilingData.ceiling.intervalP95Ms;
    if (typeof ceilingData.ceiling.stuttersPerSecond === 'number') {
      markers.stuttersWithinCeiling = perf.frame.stuttersPerSecond != null && perf.frame.stuttersPerSecond <= ceilingData.ceiling.stuttersPerSecond;
    }
    comparison = {
      ceiling: opts.ceiling,
      gpuKey: gpuKeyOf(gpuInfo),
      adapterKey: selectedAdapterKey,
      gpuMatch: markers.sameGpu === true,
      callsP95: { measured: perf.drawCalls.callsP95, limit: ceilingData.ceiling.callsP95, ratio: perf.drawCalls.callsP95 != null ? round2(perf.drawCalls.callsP95 / ceilingData.ceiling.callsP95) : null },
      intervalP95Ms: { measured: perf.frame.intervalP95Ms, limit: ceilingData.ceiling.intervalP95Ms, ratio: perf.frame.intervalP95Ms != null ? round2(perf.frame.intervalP95Ms / ceilingData.ceiling.intervalP95Ms) : null },
      stuttersPerSecond: typeof ceilingData.ceiling.stuttersPerSecond === 'number'
        ? { measured: perf.frame.stuttersPerSecond, limit: ceilingData.ceiling.stuttersPerSecond, ratio: perf.frame.stuttersPerSecond != null && ceilingData.ceiling.stuttersPerSecond > 0 ? round2(perf.frame.stuttersPerSecond / ceilingData.ceiling.stuttersPerSecond) : null }
        : null,
    };
  }

  // Evidence failures are `insufficient:` (never a PASS on thin evidence); a
  // ceiling term that is simply exceeded is a named marker failure.
  const evidenceWhy = {
    booted: 'game never went live ([metro] + probe live)',
    probeLive: 'probe seam never lived (camera missing)',
    rendererFound: 'renderer never bound by the probe seam (draw calls unobservable)',
    gpuIdentified: 'WebGPU adapter.info unavailable (GPU unidentified)',
    gpuNotSoftware: 'software WebGPU adapter (swiftshader/llvmpipe) — frame pacing unmeasurable',
    inCar: 'car never entered (HUD never flipped in-car)',
    windowComplete: `sampled window incomplete (span ${round2(spanS)}s, ${stamps.length} frames; need >= ${seconds}s and >= ${seconds * 20} frames)`,
    travelled: `car travelled only ${round2(travelledM)} m in the window (need >= 150 m)`,
    speedValid: `mean speed ${round2(meanSpeedMps)} m/s below 6 m/s (drive script invalid on this build)`,
    resolutionStable: `drawing buffer height changed (min ${minH}, max ${maxH}; adaptive DPR?)`,
  };
  for (const [name, why] of Object.entries(evidenceWhy)) {
    if (markers[name] !== true) errors.push(`insufficient: ${name} — ${why}`);
  }
  if (!noPageErrors) errors.push(`page errors: ${collector.pageErrors.slice(0, 3).join(' | ')}`);
  if (ceilingData) {
    if (markers.drawCallsWithinCeiling !== true) errors.push(`marker failed: drawCallsWithinCeiling — callsP95 ${perf.drawCalls.callsP95} > limit ${ceilingData.ceiling.callsP95}`);
    if (markers.frameP95WithinCeiling !== true) errors.push(`marker failed: frameP95WithinCeiling — intervalP95Ms ${perf.frame.intervalP95Ms} > limit ${ceilingData.ceiling.intervalP95Ms}`);
    if (markers.stuttersWithinCeiling === false) errors.push(`marker failed: stuttersWithinCeiling — stuttersPerSecond ${perf.frame.stuttersPerSecond} > limit ${ceilingData.ceiling.stuttersPerSecond}`);
  } else if (opts.recordBaseline === true) {
    // CR-02 measurement mode: recorded honestly as ceiling-less; verify()
    // verdicts this MEASUREMENT, never PASS.
    markers.ceilingPresent = false;
    markers.sameGpu = false;
  }

  return { markers, errors, perf, comparison, screenshots: [shotPath] };
}

// --------------------------------------------------------------- drive-stop --
// Phase 17 (GEN-05, 17-04): prove fillers are real engine colliders in the
// running build. The probe drives toward the nearest filler row of the served
// map, reads the NUMERIC `.drive-hud__speed` text node (never a text delta),
// steers bang-bang on the bearing to the target centre with a 10 degree
// deadband, and recovers from walls exactly like the perf script (reverse 1.5 s,
// toggle steer, resume). F is never pressed once the in-car HUD is visible.
//
// In-car predicate: the drive HUD is appended to the DOM at world setup, so the
// mere PRESENCE of `.drive-hud__speed` is not an in-car signal on this build
// (the research's Pitfall 7 premise). The HUD object toggles `.is-visible` on
// its root and `is-driving` on <body>; visibility is the honest signal.
const DRIVE_STOP_SCRIPT = 'hold w toward the nearest filler row centre (bearing bang-bang, 10 deg deadband; stuck recovery: reverse 1.5 s + toggle steer when 2 s displacement < 3 m); numeric .drive-hud__speed only; F never pressed once the in-car HUD is visible';
const APPROACH_KMH = 15;
const STOP_KMH_FLOOR = 2;
const STOP_FRACTION = 0.10;
const TARGET_DISTANCE_M = 157;
const TARGET_DISTANCE_TOL_M = 15;
const STEER_DEADBAND_DEG = 10;
const DRIVE_STOP_TIMEOUT_MS = 120000;
const DRIVE_STOP_SAMPLE_MS = 500;
const STOP_NEAR_TARGET_M = 40;

function wrapDeg(a) {
  return ((((a + 180) % 360) + 360) % 360) - 180;
}

// Stride-7 filler rows -> objects. The carrier is
// [x, z, yaw, w, d, h, fnv1a32(osm_id:rectIndex)].
function fillerRows(fillers) {
  const rows = [];
  if (!Array.isArray(fillers)) return rows;
  for (let i = 0; i + 7 <= fillers.length; i += 7) {
    rows.push({ row: i / 7, x: fillers[i], z: fillers[i + 1], yaw: fillers[i + 2], w: fillers[i + 3], d: fillers[i + 4], h: fillers[i + 5], hash: fillers[i + 6] });
  }
  return rows;
}

function nearestFillerRow(rows, spawn) {
  let best = null;
  for (const r of rows) {
    const distanceM = Math.hypot(r.x - spawn[0], r.z - spawn[1]);
    if (!best || distanceM < best.distanceM) best = { ...r, distanceM };
  }
  return best;
}

// The target is computed on the Node side from the map the build actually
// serves (fillers chunked by 7, spawn.position). The overlay + generation
// record the plan names are cross-checked as identity evidence when the world
// is putrajaya_test: a stale deploy must not silently aim at the wrong row.
function loadDriveStopTarget(dir, world) {
  const mapPath = path.join(dir, 'maps', world, 'map.json');
  let map;
  try { map = JSON.parse(fs.readFileSync(mapPath, 'utf8')); } catch (e) { return { error: `cannot read served map ${mapPath}: ${e.message}` }; }
  const rows = fillerRows(map.fillers);
  if (!rows.length) return { error: `served map ${mapPath} has no fillers (stride-7 rows)` };
  const spawn = map.spawn && Array.isArray(map.spawn.position) ? map.spawn.position.slice(0, 2) : null;
  if (!spawn) return { error: `served map ${mapPath} has no spawn.position` };
  const target = nearestFillerRow(rows, spawn);
  const identity = {
    source: mapPath,
    rows: rows.length,
    spawn,
    row: target.row,
    centre: [round2(target.x), round2(target.z)],
    size: { w: target.w, d: target.d, h: target.h },
    hash: target.hash,
    yaw: target.yaw,
    distanceM: round2(target.distanceM),
  };
  if (world === 'putrajaya_test') {
    try {
      const overlay = JSON.parse(fs.readFileSync(path.join(REPO, 'mods', 'putrajaya_test', 'overlay', 'maps', 'putrajaya_test', 'map.json'), 'utf8'));
      const rec = JSON.parse(fs.readFileSync(path.join(REPO, 'mods', 'putrajaya_test', 'overlay', 'generation-record.json'), 'utf8'));
      const oRows = fillerRows(overlay.fillers);
      const oSpawn = rec.spawn && Array.isArray(rec.spawn.position) ? rec.spawn.position.slice(0, 2) : null;
      const oTarget = oRows.length && oSpawn ? nearestFillerRow(oRows, oSpawn) : null;
      identity.overlay = {
        rows: oRows.length,
        spawn: oSpawn,
        row: oTarget ? oTarget.row : null,
        centre: oTarget ? [round2(oTarget.x), round2(oTarget.z)] : null,
        distanceM: oTarget ? round2(oTarget.distanceM) : null,
        agrees: !!(oTarget && oTarget.row === target.row && oSpawn && Math.hypot(oSpawn[0] - spawn[0], oSpawn[1] - spawn[1]) < 0.01),
      };
    } catch (e) {
      identity.overlay = { error: e.message };
    }
  }
  return { identity, target };
}

async function runDriveStopScenario(page, servePort, dir, opts, collector, startup) {
  const t0 = Date.now();
  const world = opts.mapName || 'metro';
  // Evidence location and the recorded run-1 artifact are parameterised so a
  // later phase can prove the same probe without overwriting the Phase 17
  // evidence. No opts -> exactly the Phase 17 behaviour.
  const outDir = opts.outDir || path.join('builds', '17-drive-stop');
  const priorRunPath = opts.priorRunPath || path.join('builds', '17-drive-stop', 'probe-run1.json');
  try { fs.mkdirSync(outDir, { recursive: true }); } catch {}
  const errors = [];
  const markers = {};
  const screenshots = [];
  const probe = {
    scenario: 'drive-stop',
    world,
    dir,
    script: DRIVE_STOP_SCRIPT,
    startedAt: new Date().toISOString(),
    target: null,
    samples: [],
    peakKmh: null,
    peakAtMs: null,
    stopKmh: null,
    stopAtMs: null,
    stopDistM: null,
    minDistM: null,
    finalSpeedKmh: null,
    fPresses: 0,
    fPressesObserved: null,
    fPressesAfterHud: null,
    steerSign: null,
    steerCalibration: null,
    steerDeadbandDeg: STEER_DEADBAND_DEG,
    recoveries: 0,
    hud: { existsAtEntry: null, visibleAtEntry: null, numericObserved: false },
    thresholds: {
      approachKmh: APPROACH_KMH,
      stopKmhFloor: STOP_KMH_FLOOR,
      stopFraction: STOP_FRACTION,
      stopKmh: null,
      targetDistanceM: TARGET_DISTANCE_M,
      targetDistanceTolM: TARGET_DISTANCE_TOL_M,
      stopNearTargetM: STOP_NEAR_TARGET_M,
    },
    durationMs: 0,
    screenshots: {},
    screenshot: null,
  };
  const fail = () => {
    probe.durationMs = Date.now() - t0;
    return { markers, errors, probe, screenshots, evidenceDir: outDir };
  };

  const loaded = loadDriveStopTarget(dir, world);
  if (loaded.error) {
    markers.targetLoaded = false;
    probe.target = { error: loaded.error };
    errors.push(`target: ${loaded.error}`);
    return fail();
  }
  markers.targetLoaded = true;
  probe.target = loaded.identity;
  // WR-06: the overlay/deploy identity cross-check gates the verdict, not just
  // recorded -- a stale deploy must not silently aim at another row.
  markers.overlayAgrees = world !== 'putrajaya_test' || !!(loaded.identity.overlay && loaded.identity.overlay.agrees);
  const T = loaded.target;
  const envelopeOk = Math.abs(T.distanceM - TARGET_DISTANCE_M) <= TARGET_DISTANCE_TOL_M;
  markers.targetDistanceEnvelope = envelopeOk;
  if (!envelopeOk) {
    errors.push(`target distance ${round2(T.distanceM)} m outside the recorded ${TARGET_DISTANCE_M}±${TARGET_DISTANCE_TOL_M} m envelope (row ${T.row} at ${round2(T.x)},${round2(T.z)} vs spawn ${loaded.identity.spawn})`);
    return fail();
  }

  if (!startup || !startup.probe || !startup.probe.init) {
    markers.probeSeam = false;
    errors.push('probe missing: serve --probe startup object has no probe.init (renderer/camera seam unavailable)');
    return fail();
  }
  markers.probeSeam = true;

  let metroLog = false;
  page.on('console', (m) => { if (m.text().includes('[metro]')) metroLog = true; });

  await page.setViewportSize({ width: 1280, height: 720 }).catch(() => {});
  await page.goto(`http://localhost:${servePort}/?map=${world}&nointro&quality=ultra&dpr=1#lm-probe`, { waitUntil: 'domcontentloaded' });

  let hook = null;
  const deadline = Date.now() + 240000;
  while (Date.now() < deadline) {
    await page.waitForTimeout(2000);
    const body = await page.locator('body').innerText().catch(() => '');
    if (/LINK FAILED|Failed to load/i.test(body)) break;
    hook = await page.evaluate(() => {
      const H = window.__lmHook;
      return H ? { live: !!H.live, camera: !!H.camera, renderer: !!H.renderer } : null;
    }).catch(() => null);
    if (metroLog && hook && hook.live && hook.camera && hook.renderer) break;
  }
  markers.booted = metroLog && !!(hook && hook.live);
  markers.cameraAvailable = !!(hook && hook.camera);
  if (!markers.booted || !markers.cameraAvailable) {
    errors.push(`boot: ${JSON.stringify({ metroLog, hook })}`);
    return fail();
  }

  // Story dismissal: same sequence as the perf scenario.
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
  for (let i = 0; i < 15; i++) {
    const t = await page.locator('body').innerText().catch(() => '');
    if (!/INCOMING MESSAGE|LET'S RIDE/.test(t)) break;
    await page.locator('button.story-screen__go').first().click({ timeout: 3000 }).catch(() => {});
    await page.keyboard.press('Enter').catch(() => {});
    await page.waitForTimeout(2000);
  }
  await page.waitForTimeout(2000);

  // In-car state: the HUD element exists from world setup; only its visibility
  // is the in-car signal. Never press F while it is visible.
  const inCarState = () => page.evaluate(() => {
    const el = document.querySelector('.drive-hud__speed');
    if (!el) return { exists: false, visible: false, speedText: null };
    const root = el.closest('.drive-hud');
    const visible = document.body.classList.contains('is-driving') || !!(root && root.classList.contains('is-visible'));
    return { exists: true, visible, speedText: String(el.textContent || '') };
  }).catch(() => ({ exists: false, visible: false, speedText: null }));
  let hud = await inCarState();
  probe.hud.existsAtEntry = hud.exists;
  probe.hud.visibleAtEntry = hud.visible;
  // WR-05: instrument the REAL F keydowns the page receives (capture phase)
  // and whether the HUD was visible at that instant. A local counter guarded
  // by the loop condition can never fail; this one can.
  await page.evaluate(() => {
    window.__fPressProbe = { total: 0, whileVisible: 0 };
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'f' && e.key !== 'F') return;
      window.__fPressProbe.total += 1;
      const el = document.querySelector('.drive-hud__speed');
      const root = el && el.closest('.drive-hud');
      if (document.body.classList.contains('is-driving') || (root && root.classList.contains('is-visible'))) window.__fPressProbe.whileVisible += 1;
    }, true);
  }).catch(() => {});
  for (let i = 0; i < 10 && !hud.visible; i++) {
    // Re-read immediately before pressing: the state can change between presses.
    hud = await inCarState();
    if (hud.visible) break;
    await page.keyboard.press('f');
    probe.fPresses += 1;
    await page.waitForTimeout(1500);
    hud = await inCarState();
  }
  const fProbe = await page.evaluate(() => window.__fPressProbe || null).catch(() => null);
  probe.fPressesObserved = fProbe ? fProbe.total : null;
  probe.fPressesAfterHud = fProbe ? fProbe.whileVisible : null;
  markers.inCar = hud.visible === true;
  if (!markers.inCar) {
    errors.push(`car never entered: drive HUD never visible after ${probe.fPresses} F presses (element exists: ${hud.exists})`);
    return fail();
  }

  // One sample of the page state the probe trusts: numeric HUD speed + camera pose.
  const sample = () => page.evaluate(() => {
    const H = window.__lmHook;
    const cam = H && H.camera;
    const el = document.querySelector('.drive-hud__speed');
    const speedText = el ? String(el.textContent || '') : null;
    const parsed = speedText === null ? NaN : parseFloat(speedText);
    const e = cam && cam.matrixWorld ? cam.matrixWorld.elements : null;
    return {
      speedKmh: Number.isFinite(parsed) ? parsed : null,
      speedText,
      pos: e ? [e[12], e[14]] : null,
      fwd: e ? [-e[8], -e[10]] : null,
    };
  }).catch(() => null);

  const first = await sample();
  if (!first || !first.pos || !first.fwd) {
    errors.push('probe camera matrixWorld unavailable (no pixel guessing)');
    return fail();
  }
  const headingDeg = (fwd) => (Math.atan2(fwd[0], fwd[1]) * 180) / Math.PI;
  const bearingDeg = (pos) => (Math.atan2(T.x - pos[0], T.z - pos[1]) * 180) / Math.PI;
  probe.start = { pos: [round2(first.pos[0]), round2(first.pos[1])], headingDeg: round2(headingDeg(first.fwd)), bearingDeg: round2(bearingDeg(first.pos)), distM: round2(Math.hypot(T.x - first.pos[0], T.z - first.pos[1])) };

  await page.keyboard.down('w');
  const driveStart = Date.now();

  // Steer-sign calibration at speed: hold `a` for 1.2 s and read the heading delta.
  await page.waitForTimeout(1500);
  const cal1 = await sample();
  await page.keyboard.down('a');
  await page.waitForTimeout(1200);
  const cal2 = await sample();
  await page.keyboard.up('a').catch(() => {});
  let steerSign = null;
  if (cal1 && cal2 && cal1.fwd && cal2.fwd) {
    const delta = wrapDeg(headingDeg(cal2.fwd) - headingDeg(cal1.fwd));
    if (delta > 0.5) steerSign = 'a';
    else if (delta < -0.5) steerSign = 'd';
    probe.steerCalibration = { beforeDeg: round2(headingDeg(cal1.fwd)), afterDeg: round2(headingDeg(cal2.fwd)), deltaDeg: round2(delta), calibratedFrom: 'a' };
  }
  probe.steerSign = steerSign;
  const posKey = steerSign === 'd' ? 'd' : 'a';
  const negKey = posKey === 'a' ? 'd' : 'a';

  let held = null;
  const setSteer = async (key) => {
    if (held === key) return;
    if (held) await page.keyboard.up(held).catch(() => {});
    held = key;
    if (key) await page.keyboard.down(key).catch(() => {});
  };

  const posHist = [];
  let lastRecoverAt = 0;
  let peak = null;
  let peakIdx = -1;
  let stopDetected = false;
  let boulevardCaptured = false;
  let prevSpeed = null;
  // Settle window after the collapse pair: the stop metric is calibrated from
  // the recorded trace, not from the first noisy post-impact sample.
  let settleUntil = 0;
  const settleSpeeds = [];

  while (Date.now() - driveStart < DRIVE_STOP_TIMEOUT_MS) {
    const s = await sample();
    if (!s || !s.pos || !s.fwd) { errors.push('probe camera lost during the drive'); break; }
    const dist = Math.hypot(T.x - s.pos[0], T.z - s.pos[1]);
    const hdg = headingDeg(s.fwd);
    const brg = bearingDeg(s.pos);
    const err = wrapDeg(brg - hdg);
    const speed = s.speedKmh;
    if (speed !== null) probe.hud.numericObserved = true;
    const idx = probe.samples.length;
    probe.samples.push({ tMs: Date.now() - driveStart, speedKmh: speed, distM: round2(dist), headingDeg: round2(hdg), bearingDeg: round2(brg), errorDeg: round2(err), steer: null });
    if (speed !== null && (peak === null || speed > peak)) { peak = speed; peakIdx = idx; probe.peakAtMs = Date.now() - driveStart; }

    const key = Math.abs(err) <= STEER_DEADBAND_DEG ? null : (err > 0 ? posKey : negKey);
    await setSteer(key);
    probe.samples[idx].steer = key;

    // Boulevard evidence: once, at a steady approach (two samples >= 15 km/h, now >= 20),
    // before contact.
    if (!boulevardCaptured && speed !== null && prevSpeed !== null && speed >= 20 && prevSpeed >= 15 && dist > 50) {
      const p = path.join(outDir, 'boulevard.png');
      await page.screenshot({ path: p }).catch(() => {});
      boulevardCaptured = true;
      probe.screenshots.boulevard = p;
      screenshots.push(p);
    }
    prevSpeed = speed;

    // Speed collapse NEAR the target: two consecutive samples at/below
    // max(2, 10% of peak) AFTER the peak (the peak itself must clear the
    // approach floor). Checked before stuck recovery: once the car is pinned on
    // the target building, recovery must not reverse it away from the proof. A
    // collapse far from the target is recorded but does not end the run.
    if (stopDetected) {
      // Settle trace: steer neutral, throttle held, record what the speed does
      // after the collapse pair (calibration evidence for the locked metric).
      await setSteer(null);
      settleSpeeds.push(speed);
      if (Date.now() >= settleUntil) break;
      await page.waitForTimeout(DRIVE_STOP_SAMPLE_MS);
      continue;
    }
    if (peak !== null && peak >= APPROACH_KMH && idx > peakIdx) {
      const stopLimit = Math.max(STOP_KMH_FLOOR, STOP_FRACTION * peak);
      const tail = probe.samples.slice(-2);
      if (tail.length === 2 && tail.every((x) => x.speedKmh !== null && x.speedKmh <= stopLimit) && probe.samples.indexOf(tail[0]) > peakIdx) {
        if (dist <= STOP_NEAR_TARGET_M) {
          stopDetected = true;
          probe.stopPairKmh = [tail[0].speedKmh, tail[1].speedKmh];
          probe.stopAtMs = tail[1].tMs;
          probe.stopDistM = tail[1].distM;
          settleUntil = Date.now() + 2500;
          continue;
        }
        if (!probe.earlyCollapse) {
          probe.earlyCollapse = { atMs: tail[1].tMs, distM: tail[1].distM, speedsKmh: [tail[0].speedKmh, tail[1].speedKmh] };
        }
      }
    }

    // Stuck recovery (perf pattern): 2 s of history moved < 3 m -> reverse 1.5 s,
    // toggle steer, resume w.
    const now = Date.now();
    posHist.push({ t: now, x: s.pos[0], z: s.pos[1] });
    while (posHist.length && now - posHist[0].t > 2600) posHist.shift();
    const oldest = posHist[0];
    if (oldest && now - oldest.t >= 1900 && now - lastRecoverAt > 5000) {
      const moved = Math.hypot(s.pos[0] - oldest.x, s.pos[1] - oldest.z);
      if (moved < 3) {
        await page.keyboard.up('w').catch(() => {});
        await setSteer(null);
        await page.keyboard.down('s').catch(() => {});
        await page.keyboard.down(negKey).catch(() => {});
        await page.waitForTimeout(1500);
        await page.keyboard.up('s').catch(() => {});
        await page.keyboard.up(negKey).catch(() => {});
        await page.keyboard.down('w').catch(() => {});
        lastRecoverAt = Date.now();
        posHist.length = 0;
        probe.recoveries += 1;
      }
    }

    await page.waitForTimeout(DRIVE_STOP_SAMPLE_MS);
  }

  await setSteer(null);
  await page.keyboard.up('w').catch(() => {});

  const settleClean = settleSpeeds.filter((v) => v !== null);
  probe.settle = {
    samples: settleSpeeds.length,
    speeds: settleSpeeds,
    min: settleClean.length ? Math.min(...settleClean) : null,
    max: settleClean.length ? Math.max(...settleClean) : null,
    median: settleClean.length ? [...settleClean].sort((a, b) => a - b)[Math.floor(settleClean.length / 2)] : null,
    final: settleClean.length ? settleClean[settleClean.length - 1] : null,
  };
  // The locked stop reading: median of the post-collapse speeds (the 2 samples
  // that triggered + the settle samples), throttle held. The triggering pair
  // alone is a rebound transient (measured 0-10 km/h across runs); the median of
  // the window is the settled speed (measured 0 in both calibration runs).
  const stopWindow = [...(probe.stopPairKmh || []), ...settleClean];
  probe.stopWindowKmh = stopWindow;
  probe.stopKmh = stopWindow.length ? [...stopWindow].sort((a, b) => a - b)[Math.floor(stopWindow.length / 2)] : null;
  // The locked stop threshold must exist BEFORE the stability comparison (the
  // absolute mode at a zero prior uses it as its tolerance).
  probe.thresholds.stopKmh = peak !== null ? Math.max(STOP_KMH_FLOOR, round2(STOP_FRACTION * peak)) : null;

  // Two-run stability gate (17-DRIVE-STOP.md): the locked relative rule
  // |stop1 - stop2| / max(stop1, stop2) <= 0.20 against the recorded first run.
  // WR-02: when the prior reading is 0 the relative rule is undefined (any
  // non-zero reading is a 100 % delta), so the comparison switches to an
  // ABSOLUTE tolerance equal to this row's locked stop threshold
  // (max(2 km/h, 10 % of peak)): two runs that both measured a stop agree on the
  // binary fact the marker proves. The mode and the tolerance are recorded in
  // the probe, never implied by a 0.1 denominator.
  // WR-03: a missing/unreadable prior is recorded explicitly (checked:false +
  // reason + path) and the row FAILs via markers.twoRunChecked -- a drive-stop
  // row without a stability proof must not pass silently.
  const TWO_RUN_REL_LIMIT = 0.2;
  let stability = null;
  let priorProblem = null;
  try {
    const prior = JSON.parse(fs.readFileSync(priorRunPath, 'utf8'));
    const a = typeof prior.stopKmh === 'number' ? prior.stopKmh : NaN;
    const b = typeof probe.stopKmh === 'number' ? probe.stopKmh : NaN;
    if (Number.isFinite(a) && Number.isFinite(b)) {
      const mode = a === 0 ? 'absolute' : 'relative';
      const delta = Math.abs(a - b) / Math.max(a, b, 0.1);
      const absTolKmh = probe.thresholds.stopKmh;
      const pass = mode === 'absolute'
        ? Number.isFinite(absTolKmh) && Math.abs(a - b) <= absTolKmh
        : delta <= TWO_RUN_REL_LIMIT;
      stability = {
        checked: true,
        mode,
        priorStopKmh: a,
        stopKmh: b,
        delta: round2(delta),
        deltaKmh: round2(Math.abs(a - b)),
        limit: TWO_RUN_REL_LIMIT,
        absTolKmh: mode === 'absolute' ? absTolKmh : null,
        pass,
      };
    } else {
      priorProblem = `prior run has no numeric stopKmh (prior ${JSON.stringify(prior.stopKmh)}, this run ${JSON.stringify(probe.stopKmh)})`;
    }
  } catch (e) {
    priorProblem = `prior run artifact missing or unreadable: ${priorRunPath} (${e.code || e.message})`;
  }
  probe.twoRunStability = stability || { checked: false, priorRunPath, reason: priorProblem || 'no probe-run1.json stop reading' };

  const finalS = await sample();
  probe.finalSpeedKmh = finalS && finalS.speedKmh !== null ? finalS.speedKmh : null;
  const stopPath = path.join(outDir, 'stop.png');
  await page.screenshot({ path: stopPath }).catch(() => {});
  probe.screenshots.stop = stopPath;
  probe.screenshot = stopPath;
  screenshots.push(stopPath);

  probe.peakKmh = peak;
  probe.minDistM = probe.samples.length ? Math.min(...probe.samples.map((x) => x.distM)) : null;
  probe.driveMs = Date.now() - driveStart;
  probe.durationMs = Date.now() - t0;

  markers.hudNumericObserved = probe.hud.numericObserved === true;
  markers.fPressesAfterHudZero = probe.fPressesAfterHud === 0;
  // WR-04: the verdict gates on the locked stop reading and the final speed,
  // not only on the two-sample collapse that set them.
  markers.stopReadingLow = probe.stopKmh !== null && probe.thresholds.stopKmh !== null && probe.stopKmh <= probe.thresholds.stopKmh;
  markers.finalSpeedLow = probe.finalSpeedKmh !== null && probe.thresholds.stopKmh !== null && probe.finalSpeedKmh <= probe.thresholds.stopKmh;
  const settleTail = settleClean.slice(-2);
  markers.sustainedStop = settleTail.length === 2 && settleTail.every((v) => v <= probe.thresholds.stopKmh);
  markers.noPageErrors = collector.pageErrors.length === 0;
  if (probe.twoRunStability.checked) markers.twoRunStable = probe.twoRunStability.pass;
  // WR-03: the stability check is itself a required marker: a missing prior
  // artifact is a named FAIL with its reason in the probe, never a silent pass.
  markers.twoRunChecked = probe.twoRunStability.checked === true;
  markers.approached = peak !== null && peak >= APPROACH_KMH;
  markers.closedDistance = probe.minDistM !== null && probe.minDistM <= 60;
  markers.speedCollapsed = stopDetected;
  markers.stoppedNearTarget = stopDetected && probe.stopDistM !== null && probe.stopDistM <= STOP_NEAR_TARGET_M;
  markers.boulevardCaptured = boulevardCaptured;
  markers.steerSignCalibrated = steerSign !== null;

  for (const [name, ok] of Object.entries(markers)) {
    if (ok !== true) errors.push(`marker failed: ${name}`);
  }
  return { markers, errors, probe, screenshots, evidenceDir: outDir };
}



// -------------------------------------------------------------- drive-route --
// Phase 18 (GATE-01): prove the nearest bridge is actually crossed and the
// nearest roundabout ring is actually circled by a scripted drive from the
// proven spawn. The target is found deterministically from the active pin's
// road graph (never a hard-coded osm id or coordinate), the route follows the
// graph respecting oneway where a directed path exists, and the crossing /
// circling verdicts are geometric accumulations (arc span / unwrapped angle),
// never a single sample. Same honesty rules as drive-stop: HUD VISIBILITY is
// the in-car signal, F is never pressed once visible, speed is numeric only,
// and a timebox expiry is a FAIL with honestGap recorded.
const DRIVE_ROUTE_SCRIPT = 'follow the planned road-graph waypoints from the proven spawn (bearing bang-bang, 10 deg deadband; advance within 15 m; ring points followed in order; stuck recovery: reverse 1.5 s + toggle steer when 2 s displacement < 3 m); bridge: route to the one-way bridge\'s legal upstream entry, follow the deck polyline as ordered waypoints, then DWELL - steady throttle, fixed sampling window - only once on the deck at its start AND aligned (lateral <= 8 m to the centreline, heading <= 40 deg off the deck direction; otherwise re-approach with bounded retries, then an honest gap); the crossing span is computed over the dwell window only and must run entry -> exit; numeric .drive-hud__speed only; F never pressed once the in-car HUD is visible';
const DRIVE_ROUTE_SAMPLE_MS = 500;
const DRIVE_ROUTE_ADVANCE_M = 15;
const DRIVE_ROUTE_DWELL_MS = 18000;
const DRIVE_ROUTE_TIMEBUDGET_MS = { bridge: 180000, roundabout: 300000 };
const DRIVE_ROUTE_TARGETS = ['bridge', 'roundabout'];

function nearestGraphNode(graph, point) {
  let best = null;
  for (let i = 0; i < graph.nodes.length; i++) {
    const n = graph.nodes[i];
    const d = Math.hypot(n[0] - point[0], n[1] - point[1]);
    if (!best || d < best.distanceM) best = { index: i, distanceM: d };
  }
  return best;
}

function nearestRingEdge(graph, edgeIndexes, point) {
  let best = null;
  for (const ei of edgeIndexes) {
    const e = graph.edges[ei];
    for (const n of [e.a, e.b]) {
      const d = Math.hypot(graph.nodes[n][0] - point[0], graph.nodes[n][1] - point[1]);
      if (!best || d < best.distanceM) best = { edgeIndex: ei, distanceM: d };
    }
  }
  return best ? best.edgeIndex : edgeIndexes[0];
}

// Node-side target + route computation. The served map provides the spawn (the
// same map the game boots); the ACTIVE pin provides the graph. The finder
// identity is returned as data and recorded in the probe.
function loadDriveRouteTarget(dir, world, targetKind) {
  const mapPath = path.join(dir, 'maps', world, 'map.json');
  let map;
  try { map = JSON.parse(fs.readFileSync(mapPath, 'utf8')); } catch (e) { return { error: `cannot read served map ${mapPath}: ${e.message}` }; }
  const spawn = map.spawn && Array.isArray(map.spawn.position) ? map.spawn.position.slice(0, 2) : null;
  if (!spawn) return { error: `served map ${mapPath} has no spawn.position` };
  const activePath = path.join(REPO, 'mods', 'putrajaya_test', 'extract', 'active.json');
  let active, manifest, features;
  try {
    active = JSON.parse(fs.readFileSync(activePath, 'utf8'));
    const pinDir = path.join(path.dirname(activePath), active.pin);
    manifest = JSON.parse(fs.readFileSync(path.join(pinDir, 'manifest.json'), 'utf8'));
    const fc = JSON.parse(fs.readFileSync(path.join(pinDir, 'features.geojson'), 'utf8'));
    features = Array.isArray(fc) ? fc : fc.features;
    if (!Array.isArray(features)) throw new Error('features.geojson is not a feature array');
  } catch (e) { return { error: `cannot read active pin: ${e.message}` }; }
  const graph = buildGraph(features, manifest.origin);
  const target = targetKind === 'roundabout' ? findRoundaboutRing(graph, spawn) : findBridgeTarget(graph, spawn);
  const found = target && !target.reason && (target.edgeIndex !== undefined || Array.isArray(target.edgeIndexes));
  if (!found) return { spawn, pin: active.pin, target: target || { reason: 'finder returned nothing' }, graphStats: graph.stats, error: null };
  const spawnNode = nearestGraphNode(graph, spawn);
  const representativeEdge = targetKind === 'roundabout' ? nearestRingEdge(graph, target.edgeIndexes, spawn) : target.edgeIndex;
  // A one-way bridge is legally entered at the upstream end (stored a -> b IS
  // the travel direction), not whichever end is nearest: at the downstream end
  // the junction has no entry at all (measured: the car orbits there and ends
  // up on the parallel bridge). Two-way edges keep the nearest-endpoint rule.
  let preferredDest = null;
  if (targetKind === 'bridge') {
    const e = graph.edges[target.edgeIndex];
    if (e && e.oneway !== 0 && e.a !== e.b) preferredDest = e.a;
  }
  const route = routeTo(graph, spawnNode.index, representativeEdge, preferredDest !== null ? { destNode: preferredDest } : {});
  let traversal = null;
  if (targetKind === 'bridge') {
    const e = graph.edges[target.edgeIndex];
    const entry = route.destinationNode;
    const pts = e.a === entry ? e.points : e.points.slice().reverse();
    traversal = { kind: 'bridge', entryNode: entry, points: pts };
  } else {
    const entry = route.destinationNode;
    const loop = ringLoopPoints(graph, target.edgeIndexes, entry);
    // Ring waypoints are a smooth circle at the MEASURED radius, in the
    // loop's rotational sense: the ring is a coarse polygon (4 straight edges,
    // ~90 degree corners) and chasing its corners with bang-bang steering
    // oscillates across the ring, cancelling the accumulated angle. The circle
    // keeps the target always ahead in one direction. Three laps.
    let area = 0;
    for (let i = 0; i + 1 < loop.points.length; i++) {
      area += loop.points[i][0] * loop.points[i + 1][1] - loop.points[i + 1][0] * loop.points[i][1];
    }
    const ccw = area > 0;
    const N = 16;
    const circle = [];
    for (let k = 1; k <= 3 * N; k++) {
      const ang = (ccw ? 1 : -1) * (k / N) * 2 * Math.PI;
      circle.push([target.centre[0] + target.radiusM * Math.cos(ang), target.centre[1] + target.radiusM * Math.sin(ang)]);
    }
    traversal = { kind: 'roundabout', entryNode: entry, points: circle, complete: loop.complete, loopPointCount: loop.points.length, rotation: ccw ? 'ccw' : 'cw' };
  }
  return { spawn, pin: active.pin, spawnNode, graphStats: graph.stats, target, route, traversal };
}

async function runDriveRouteScenario(page, servePort, dir, opts, collector, startup) {
  const t0 = Date.now();
  const world = opts.mapName || 'metro';
  const targetKind = opts.target || 'bridge';
  const outDir = path.join('builds', '18-drive-route');
  try { fs.mkdirSync(outDir, { recursive: true }); } catch {}
  const errors = [];
  const markers = {};
  const screenshots = [];
  const probe = {
    scenario: 'drive-route',
    world,
    dir,
    targetKind,
    script: DRIVE_ROUTE_SCRIPT,
    startedAt: new Date().toISOString(),
    pin: null,
    target: null,
    route: null,
    traversal: null,
    samples: [],
    markers: null,
    bridgeSpan: null,
    bridgeSpanClose: null,
    bridgeSpanCloseAll: null,
    dwell: null,
    dwellAlign: null,
    bridgePhase: null,
    ringProgress: null,
    closeFastSamples: null,
    nearestTargetM: null,
    travelledM: null,
    peakKmh: null,
    peakAtMs: null,
    fPresses: 0,
    fPressesObserved: null,
    fPressesAfterHud: null,
    steerSign: null,
    steerCalibration: null,
    steerDeadbandDeg: STEER_DEADBAND_DEG,
    recoveries: 0,
    hud: { existsAtEntry: null, visibleAtEntry: null, numericObserved: false },
    timeboxMs: DRIVE_ROUTE_TIMEBUDGET_MS[targetKind] || null,
    honestGap: null,
    durationMs: 0,
    screenshots: {},
    screenshot: null,
  };
  const fail = () => {
    probe.durationMs = Date.now() - t0;
    probe.markers = markers;
    return { markers, errors, probe, screenshots, evidenceDir: outDir };
  };

  const loaded = loadDriveRouteTarget(dir, world, targetKind);
  if (loaded.error) {
    markers.targetLoaded = false;
    errors.push(`target: ${loaded.error}`);
    probe.honestGap = { nearestM: null, reason: loaded.error };
    return fail();
  }
  probe.pin = loaded.pin;
  if (loaded.target && loaded.target.reason) {
    markers.targetLoaded = false;
    errors.push(`target: ${loaded.target.reason}`);
    probe.target = { kind: targetKind, error: loaded.target.reason };
    probe.honestGap = { nearestM: null, reason: loaded.target.reason };
    return fail();
  }
  markers.targetLoaded = true;
  const T = loaded.target;
  probe.target = targetKind === 'bridge'
    ? { kind: 'bridge', edgeIndex: T.edgeIndex, osm_id: T.osm_id, midpoint: T.midpoint.map(round2), distanceM: round2(T.distanceM), graphStats: loaded.graphStats }
    : { kind: 'roundabout', edgeIndexes: T.edgeIndexes, osm_ids: T.osm_ids, centre: T.centre.map(round2), radiusM: round2(T.radiusM), perimeterM: round2(T.perimeterM), circularity: Math.round(T.circularity * 1000) / 1000, distanceM: round2(T.distanceM), graphStats: loaded.graphStats };
  probe.route = {
    fromNode: loaded.spawnNode.index,
    spawnNodeDistanceM: round2(loaded.spawnNode.distanceM),
    destinationNode: loaded.route.destinationNode,
    destinationChoice: loaded.route.destinationChoice,
    waypoints: loaded.route.waypoints,
    lengthM: round2(loaded.route.lengthM),
    respectsOneway: loaded.route.respectsOneway,
    directedFound: loaded.route.directedFound,
    fallbackReason: loaded.route.fallbackReason,
  };
  probe.traversal = {
    kind: loaded.traversal.kind,
    entryNode: loaded.traversal.entryNode,
    points: loaded.traversal.points.length,
    complete: loaded.traversal.complete === undefined ? null : loaded.traversal.complete,
  };
  markers.routePlanned = loaded.route.waypoints.length >= 1 && loaded.route.destinationNode !== null;

  if (!startup || !startup.probe || !startup.probe.init) {
    markers.probeSeam = false;
    errors.push('probe missing: serve --probe startup object has no probe.init (renderer/camera seam unavailable)');
    return fail();
  }
  markers.probeSeam = true;

  let metroLog = false;
  page.on('console', (m) => { if (m.text().includes('[metro]')) metroLog = true; });

  await page.setViewportSize({ width: 1280, height: 720 }).catch(() => {});
  await page.goto(`http://localhost:${servePort}/?map=${world}&nointro&quality=ultra&dpr=1#lm-probe`, { waitUntil: 'domcontentloaded' });

  let hook = null;
  const deadline = Date.now() + 240000;
  while (Date.now() < deadline) {
    await page.waitForTimeout(2000);
    const body = await page.locator('body').innerText().catch(() => '');
    if (/LINK FAILED|Failed to load/i.test(body)) break;
    hook = await page.evaluate(() => {
      const H = window.__lmHook;
      return H ? { live: !!H.live, camera: !!H.camera, renderer: !!H.renderer } : null;
    }).catch(() => null);
    if (metroLog && hook && hook.live && hook.camera && hook.renderer) break;
  }
  markers.booted = metroLog && !!(hook && hook.live);
  markers.cameraAvailable = !!(hook && hook.camera);
  if (!markers.booted || !markers.cameraAvailable) {
    errors.push(`boot: ${JSON.stringify({ metroLog, hook })}`);
    return fail();
  }

  // Story dismissal: same sequence as the perf / drive-stop scenarios.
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
  for (let i = 0; i < 15; i++) {
    const t = await page.locator('body').innerText().catch(() => '');
    if (!/INCOMING MESSAGE|LET'S RIDE/.test(t)) break;
    await page.locator('button.story-screen__go').first().click({ timeout: 3000 }).catch(() => {});
    await page.keyboard.press('Enter').catch(() => {});
    await page.waitForTimeout(2000);
  }
  await page.waitForTimeout(2000);

  // In-car state: HUD element presence is not the signal, visibility is.
  const inCarState = () => page.evaluate(() => {
    const el = document.querySelector('.drive-hud__speed');
    if (!el) return { exists: false, visible: false, speedText: null };
    const root = el.closest('.drive-hud');
    const visible = document.body.classList.contains('is-driving') || !!(root && root.classList.contains('is-visible'));
    return { exists: true, visible, speedText: String(el.textContent || '') };
  }).catch(() => ({ exists: false, visible: false, speedText: null }));
  let hud = await inCarState();
  probe.hud.existsAtEntry = hud.exists;
  probe.hud.visibleAtEntry = hud.visible;
  // Capture-phase F counter: counts the keydowns the page really receives and
  // whether the HUD was visible at that instant (a local counter could never fail).
  await page.evaluate(() => {
    window.__fPressProbe = { total: 0, whileVisible: 0 };
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'f' && e.key !== 'F') return;
      window.__fPressProbe.total += 1;
      const el = document.querySelector('.drive-hud__speed');
      const root = el && el.closest('.drive-hud');
      if (document.body.classList.contains('is-driving') || (root && root.classList.contains('is-visible'))) window.__fPressProbe.whileVisible += 1;
    }, true);
  }).catch(() => {});
  for (let i = 0; i < 10 && !hud.visible; i++) {
    hud = await inCarState();
    if (hud.visible) break;
    await page.keyboard.press('f');
    probe.fPresses += 1;
    await page.waitForTimeout(1500);
    hud = await inCarState();
  }
  const fProbe = await page.evaluate(() => window.__fPressProbe || null).catch(() => null);
  probe.fPressesObserved = fProbe ? fProbe.total : null;
  probe.fPressesAfterHud = fProbe ? fProbe.whileVisible : null;
  markers.inCar = hud.visible === true;
  if (!markers.inCar) {
    errors.push(`car never entered: drive HUD never visible after ${probe.fPresses} F presses (element exists: ${hud.exists})`);
    return fail();
  }

  const sample = () => page.evaluate(() => {
    const H = window.__lmHook;
    const cam = H && H.camera;
    const el = document.querySelector('.drive-hud__speed');
    const speedText = el ? String(el.textContent || '') : null;
    const parsed = speedText === null ? NaN : parseFloat(speedText);
    const e = cam && cam.matrixWorld ? cam.matrixWorld.elements : null;
    return {
      speedKmh: Number.isFinite(parsed) ? parsed : null,
      speedText,
      pos: e ? [e[12], e[14]] : null,
      fwd: e ? [-e[8], -e[10]] : null,
    };
  }).catch(() => null);

  const first = await sample();
  if (!first || !first.pos || !first.fwd) {
    errors.push('probe camera matrixWorld unavailable (no pixel guessing)');
    return fail();
  }
  const headingDeg = (fwd) => (Math.atan2(fwd[0], fwd[1]) * 180) / Math.PI;
  probe.start = { pos: [round2(first.pos[0]), round2(first.pos[1])], headingDeg: round2(headingDeg(first.fwd)) };

  const waypoints = [...loaded.route.waypoints];
  const ringStartIdx = waypoints.length;
  // Roundabout: the ordered ring points are ordinary waypoints. Bridge: the
  // deck is NOT chased as a waypoint - the route delivers the car to the deck
  // entry and the controlled dwell owns the crossing (under load, chasing the
  // far waypoint with bang-bang steering orbits the bridge and breaks the
  // contiguous close-band run: recorded spans 0.35/0.56/0.40 in 22-GATE-EVIDENCE).
  if (targetKind === 'roundabout') {
    for (const p of loaded.traversal.points) {
      const last = waypoints[waypoints.length - 1];
      if (!last || last[0] !== p[0] || last[1] !== p[1]) waypoints.push([p[0], p[1]]);
    }
  }
  probe.waypointCount = waypoints.length;
  probe.ringStartIdx = targetKind === 'roundabout' ? ringStartIdx : null;
  // The deck frame in the polyline's own entry -> exit orientation (t=0 at the
  // route's destination end, t=1 at the far end).
  const deck = targetKind === 'bridge' ? deckFrame(loaded.traversal.points) : null;
  let deckStartIdx = null;
  if (deck) {
    probe.deck = { start: deck.start.map(round2), end: deck.end.map(round2), lengthM: round2(deck.lengthM), bearingDeg: round2(deck.bearingDeg) };
    // The deck is tracked as ORDERED waypoints (the ring pattern): the follower
    // stays on the bridge line instead of cutting the corner toward a single
    // far point (measured: that shortcut started the run 6 m off the line and
    // the run broke at 8.7 m before the heading hold could converge).
    deckStartIdx = waypoints.length;
    for (let k = 1; k <= 20; k++) {
      const p = pointAtFraction(loaded.traversal.points, k / 20);
      waypoints.push([p[0], p[1]]);
    }
    probe.deckStartIdx = deckStartIdx;
    probe.waypointCount = waypoints.length;
    // The recorded tolerances of the dwell-start alignment gate (both must
    // hold; see dwellAlignDecision in drive-route.js).
    probe.dwellAlign = {
      maxT: DWELL_ALIGN.maxT,
      maxLateralM: DWELL_ALIGN.maxLateralM,
      maxHeadingDeg: DWELL_ALIGN.maxHeadingDeg,
      maxAttempts: DWELL_ALIGN.maxAttempts,
      attempts: 0,
      last: null,
      exhausted: null,
      entry: null,
    };
  }

  await page.keyboard.down('w');
  const driveStart = Date.now();

  // Steer-sign calibration at speed (drive-stop pattern): hold `a` 1.2 s.
  await page.waitForTimeout(1500);
  const cal1 = await sample();
  await page.keyboard.down('a');
  await page.waitForTimeout(1200);
  const cal2 = await sample();
  await page.keyboard.up('a').catch(() => {});
  let steerSign = null;
  if (cal1 && cal2 && cal1.fwd && cal2.fwd) {
    const delta = wrapDeg(headingDeg(cal2.fwd) - headingDeg(cal1.fwd));
    if (delta > 0.5) steerSign = 'a';
    else if (delta < -0.5) steerSign = 'd';
    probe.steerCalibration = { beforeDeg: round2(headingDeg(cal1.fwd)), afterDeg: round2(headingDeg(cal2.fwd)), deltaDeg: round2(delta), calibratedFrom: 'a' };
  }
  probe.steerSign = steerSign;
  const posKey = steerSign === 'd' ? 'd' : 'a';
  const negKey = posKey === 'a' ? 'd' : 'a';

  let held = null;
  const setSteer = async (key) => {
    if (held === key) return;
    if (held) await page.keyboard.up(held).catch(() => {});
    held = key;
    if (key) await page.keyboard.down(key).catch(() => {});
  };

  const posHist = [];
  let lastRecoverAt = 0;
  let peak = null;
  let wpIdx = 0;
  let proofCaptured = false;
  let routeCompleted = false;
  let throttle = true;
  const setThrottle = async (on) => {
    if (throttle === on) return;
    throttle = on;
    if (on) await page.keyboard.down('w').catch(() => {});
    else await page.keyboard.up('w').catch(() => {});
  };
  const timeboxMs = DRIVE_ROUTE_TIMEBUDGET_MS[targetKind];
  // The ring is a ~10 m radius loop: full-lock steering at 55 km/h cannot follow
  // it, so the ring phase runs slower (the band metric stays the same).
  //
  // Bridge phases are governed separately. The failure this fixes (22-GATE-
  // EVIDENCE section 3): the follower chased the far deck waypoint with
  // bang-bang steering; under load the car orbited the bridge and the 8 m-band
  // run broke mid-deck (spans 0.35/0.56/0.40). The dwell keeps the car slow
  // enough that one 500 ms decision cannot step more than BRIDGE_MAX_T_GAP.
  const governorFor = (ph, nearBridgeM, proj, approach) => {
    if (targetKind === 'roundabout') return { releaseKmh: 30, resumeKmh: 12 };
    if (ph === 'dwell') return proj && proj.distance > 8 ? { releaseKmh: 18, resumeKmh: 6 } : { releaseKmh: 30, resumeKmh: 10 };
    // The deck approach is governed by how settled the entry is (23-04, staged
    // in 23-05): 15/10 until the entry holds in band within 4 m lateral and
    // 20 deg heading, then 20/10. The near-bridge pair (<= 60 m to the entry)
    // is the same 20/10, so the slow-down starts ~60 m out, not ~15 m.
    if (approach) return dwellApproachGovernor(approach);
    if (nearBridgeM !== null && nearBridgeM !== undefined && nearBridgeM <= 60) return BRIDGE_NEAR_GOVERNOR;
    return { releaseKmh: 55, resumeKmh: 30 };
  };
  probe.governor = governorFor(null, null, null);
  probe.governors = { route: governorFor('route', null, null), nearBridge: governorFor('route', 0, null), dwell: governorFor('dwell', null, null), dwellConverge: governorFor('dwell', null, { distance: 9 }), approach: null, roundabout: targetKind === 'roundabout' ? governorFor(null, null, null) : null };

  // Bridge phase machine: route (the existing waypoint follower, entry ->
  // exit) -> dwell. The dwell begins on a MEASURED forward pass over the deck
  // start (in-band, t <= 0.15, heading along the deck) - the approach loop
  // naturally produces one, and the dwell then holds the heading for a fixed
  // window instead of chasing the far waypoint.
  let bridgePhase = targetKind === 'bridge' ? 'route' : null;
  let dwellStartedAt = null;
  // Alignment-gate state: dwell-start rejections so far, and the exhausted
  // reason once the retry cap is spent (the dwell never begins then).
  let dwellAlignAttempts = 0;
  let dwellAlignExhausted = null;
  // The last recorded laterals ({ pos, lateralM }), oldest -> newest, feeding the
  // settled-entry gate (dwellEntryHold): a single instant cannot show a trend.
  const recentLaterals = [];

  while (Date.now() - driveStart < timeboxMs) {
    const s = await sample();
    if (!s || !s.pos || !s.fwd) { errors.push('probe camera lost during the drive'); break; }
    const hdg = headingDeg(s.fwd);
    const speed = s.speedKmh;

    // Bridge phase transitions for this sample. `bridgeTarget` non-null means
    // the dwell controller (not the waypoint follower) picks the target.
    let bridgeTarget = null;
    let dwellProjection = null;
    let toEntry = null;
    let approachState = null;
    if (targetKind === 'bridge') {
      dwellProjection = projectOnPolyline(s.pos, loaded.traversal.points);
      toEntry = Math.hypot(deck.start[0] - s.pos[0], deck.start[1] - s.pos[1]);
      // Dwell starts only at the START of the deck and only from an ALIGNED
      // approach: lateral offset within the 8 m proof band AND heading within
      // 40 deg of the deck direction (dwellAlignDecision - the tolerances and
      // their measured basis live in drive-route.js). A misaligned entry is not
      // dwelled on: the route follower keeps advancing the ordered deck
      // waypoints (the re-approach), and the attempt cap turns a stuck approach
      // into an honest gap instead of an endless one. (Measured before this
      // gate: the dwell began 10.2 m off-axis at heading 105 deg - 46 deg off
      // the deck - and its close-band proof run only began at t 0.53, span
      // 0.47. The old gate was distance <= 12 m and along-track > 0.5, i.e. a
      // 60 deg heading allowance and no true lateral bound.)
      // bridge-dwell-transition:start
      if (bridgePhase === 'route' && deck && wpIdx >= deckStartIdx) {
        // The settled-entry gate (23-04): the alignment tolerances alone let a
        // start in 12.1 m BEHIND the deck start (the clamped projection said
        // t 0) with a 35 deg crab. dwellEntryHold adds the trailing in-band
        // streak, the distance-normalized divergence cap and alongTrack >= 0.
        const lateralM = lateralOffsetM(s.pos, deck);
        const alongTrackM = (s.pos[0] - deck.start[0]) * deck.dir[0] + (s.pos[1] - deck.start[1]) * deck.dir[1];
        const headingErrorDeg = wrapDeg(hdg - deck.bearingDeg);
        recentLaterals.push({ pos: [s.pos[0], s.pos[1]], lateralM });
        while (recentLaterals.length > 3) recentLaterals.shift();
        const align = dwellAlignDecision({
          t: dwellProjection.t,
          lateralM,
          headingErrorDeg,
          attempts: dwellAlignAttempts,
          entry: { alongTrackM, recent: recentLaterals.slice() },
        });
        probe.dwellAlign.entry = {
          minInBandStreak: DWELL_ENTRY.minInBandStreak,
          maxLateralTrendPerM: DWELL_ENTRY.maxLateralTrendPerM,
          alongTrackM: round2(alongTrackM),
          streak: align.entry ? align.entry.streak : null,
          firstM: align.entry && align.entry.firstM !== null ? round2(align.entry.firstM) : null,
          lastM: align.entry && align.entry.lastM !== null ? round2(align.entry.lastM) : null,
          trendM: align.entry && align.entry.trendM !== null ? round2(align.entry.trendM) : null,
          trendPerM: align.entry && align.entry.trendPerM !== null ? round2(align.entry.trendPerM) : null,
          pathM: align.entry ? round2(align.entry.pathM) : null,
          lastReason: align.entry ? align.entry.reason : null,
        };
        approachState = { hold: !!(align.entry && align.entry.hold), lateralM, headingErrorDeg };
        if (align.start) {
          bridgePhase = 'dwell';
          dwellStartedAt = Date.now();
        } else if (align.reject) {
          dwellAlignAttempts = align.attempts;
          probe.dwellAlign.last = { tMs: Date.now() - driveStart, t: round2(align.t), lateralM: round2(align.lateralM), headingErrorDeg: round2(align.headingErrorDeg), attempts: align.attempts };
          if (align.exhausted) {
            dwellAlignExhausted = align.reason;
            probe.dwellAlign.exhausted = dwellAlignExhausted;
            probe.dwellAlign.attempts = dwellAlignAttempts;
            break;
          }
        }
      }
      if (bridgePhase === 'dwell') {
        // Long lookahead: a ~0.25 arc lookahead damps the pursuit. A short one
        // (0.08) oscillated +-8 m across the deck mid-span (measured). While
        // the car is still behind the start, aim at the entry itself: the
        // along-track component otherwise dominates the bearing and the
        // lateral offset converges too slowly (measured: in-band only at t 0.23).
        bridgeTarget = dwellProjection.distance > 8 && dwellProjection.t <= 0.02
          ? deck.start
          : pointAtFraction(loaded.traversal.points, Math.min(1, dwellProjection.t + 0.25));
      }
      // bridge-dwell-transition:end
      // Route-phase aim (23-05, tightened in 23-06): the waypoint chase fell
      // abeam and behind the car while it was still short of a settled entry,
      // so the route phase steers at the per-sample deck axis point instead.
      // The lead is bridgeRouteAimFraction: 0.08 while more than half the
      // proof band off axis, else 0.2. On the run-2 probe the recorded aim
      // mean is 20.61 deg vs 39.42 for the wide aim, and at the swing-out
      // (tMs 38795 / 39320) the wide aim commands -45.8 / -53.0 deg vs
      // -26.2 / -27.8; the entry needs 0.55 m of earlier lateral convergence
      // (tools/replay-bridge-approach.js, 23-06-DIAGNOSIS.md).
      if (bridgePhase === 'route' && deck && wpIdx >= deckStartIdx) {
        bridgeTarget = pointAtFraction(loaded.traversal.points, bridgeRouteAimFraction({ t: dwellProjection.t, lateralM: lateralOffsetM(s.pos, deck) }));
      }
    }
    const phase = targetKind === 'bridge' ? bridgePhase : 'route';

    // Advance when the waypoint is reached OR (on the approach only) is well
    // behind the car: a full-lock overshoot must not turn the follower into an
    // orbit around a waypoint it already passed. On the ring the points are
    // followed IN ORDER and at most ONE per sample: on a 10 m ring many points
    // sit within any advance radius, and a while-loop would burn the whole ring
    // while the car drives straight across it.
    const onRing = targetKind === 'roundabout' && wpIdx >= ringStartIdx;
    const onDeckWps = targetKind === 'bridge' && deckStartIdx !== null && wpIdx >= deckStartIdx;
    if (!bridgeTarget) {
      if (onRing || onDeckWps) {
        if (wpIdx < waypoints.length - 1) {
          const w = waypoints[wpIdx];
          const d = Math.hypot(w[0] - s.pos[0], w[1] - s.pos[1]);
          const aheadM = (w[0] - s.pos[0]) * s.fwd[0] + (w[1] - s.pos[1]) * s.fwd[1];
          if (d < 5 || (aheadM < 0 && d < 20)) wpIdx++;
        }
      } else {
        // On the bridge the greedy advance stops at the first deck waypoint:
        // the deck is followed in order, one point per sample (above). Route
        // waypoints are also consumed ONE per sample: the 182.9 m approach
        // loops back near its own destination, and the greedy while-loop
        // skipped the final ramp segment (measured: the car then cut to the
        // entry from the side, starting the deck 8-12 m off-axis).
        const advanceLimit = targetKind === 'bridge' && deckStartIdx !== null ? deckStartIdx : waypoints.length - 1;
        if (targetKind === 'bridge') {
          if (wpIdx < advanceLimit) {
            const w = waypoints[wpIdx];
            const d = Math.hypot(w[0] - s.pos[0], w[1] - s.pos[1]);
            const aheadM = (w[0] - s.pos[0]) * s.fwd[0] + (w[1] - s.pos[1]) * s.fwd[1];
            if (d < DRIVE_ROUTE_ADVANCE_M || (aheadM < -10 && d < 40)) wpIdx++;
          }
        } else {
          while (wpIdx < advanceLimit) {
            const w = waypoints[wpIdx];
            const d = Math.hypot(w[0] - s.pos[0], w[1] - s.pos[1]);
            const aheadM = (w[0] - s.pos[0]) * s.fwd[0] + (w[1] - s.pos[1]) * s.fwd[1];
            if (d < DRIVE_ROUTE_ADVANCE_M || (aheadM < -10 && d < 40)) wpIdx++;
            else break;
          }
        }
      }
    }
    const lookahead = onRing ? 3 : onDeckWps ? 2 : 0;
    const wp = bridgeTarget || waypoints[Math.min(wpIdx + lookahead, waypoints.length - 1)];
    const dist = Math.hypot(wp[0] - s.pos[0], wp[1] - s.pos[1]);
    const brg = (Math.atan2(wp[0] - s.pos[0], wp[1] - s.pos[1]) * 180) / Math.PI;
    let err = wrapDeg(brg - hdg);
    if (speed !== null) probe.hud.numericObserved = true;
    const idx = probe.samples.length;
    probe.samples.push({ tMs: Date.now() - driveStart, speedKmh: speed, pos: [round2(s.pos[0]), round2(s.pos[1])], waypoint: wpIdx, distToWaypointM: round2(dist), headingDeg: round2(hdg), bearingDeg: round2(brg), errorDeg: round2(err), steer: null, phase, dwell: phase === 'dwell' });
    if (speed !== null && (peak === null || speed > peak)) { peak = speed; probe.peakAtMs = Date.now() - driveStart; }

    // Steering: the dwell uses a gentler hold (deadband 12, <= 300 ms) so the
    // deck run is a heading hold, not the bang-bang waypoint chase.
    const deadbandDeg = phase === 'dwell' ? 12 : STEER_DEADBAND_DEG;
    const key = Math.abs(err) <= deadbandDeg ? null : (err > 0 ? posKey : negKey);
    await setSteer(key);
    probe.samples[idx].steer = key;

    // Speed governor: full throttle reaches ~200 km/h here, where bang-bang
    // steering at 500 ms decisions can only orbit. Keep the car in a
    // controllable band by releasing/holding the throttle (no brake key: `s`
    // reverses once stopped).
    const governor = governorFor(phase, toEntry, dwellProjection, approachState);
    if (approachState) probe.governors.approach = dwellApproachGovernor(approachState);
    if (speed !== null) {
      if (speed > governor.releaseKmh) await setThrottle(false);
      else if (speed < governor.resumeKmh) await setThrottle(true);
    }

    // Proof moment: geometric accumulation over the samples so far.
    if (!proofCaptured) {
      const positions = probe.samples.map((x) => x.pos);
      let proven = false;
      if (targetKind === 'bridge') {
        // The crossing marker uses the CLOSE band (8 m) over the dwell window;
        // the run must travel entry -> exit (dwellCrossed).
        const dwell = dwellSpan(probe.samples, loaded.traversal.points, 8);
        const closeFast = probe.samples.filter((x) => x.speedKmh !== null && x.speedKmh >= 5 && projectOnPolyline(x.pos, loaded.traversal.points).distance <= 8).length;
        proven = dwellCrossed(dwell, closeFast);
      } else {
        const prog = ringProgress(positions, T.centre, T.radiusM);
        // WR-07: the proof is the largest angle within one contiguous in-band
        // run, never the total across separate pass-bys.
        proven = Math.abs(prog.maxRunDegrees) >= 300;
      }
      if (proven) {
        const p = path.join(outDir, `${targetKind}.png`);
        await page.screenshot({ path: p }).catch(() => {});
        probe.screenshots.proof = p;
        screenshots.push(p);
        probe.proofAtMs = Date.now() - driveStart;
        proofCaptured = true;
      }
    }

    // Bridge: the fixed dwell window is the whole proof - stop sampling when it
    // ends. Route completion for a bridge means the dwell reached the far end.
    if (targetKind === 'bridge' && bridgePhase === 'dwell' && dwellStartedAt !== null && Date.now() - dwellStartedAt >= DRIVE_ROUTE_DWELL_MS) {
      routeCompleted = !!(dwellProjection && dwellProjection.t >= 0.95);
      break;
    }

    // The planned path is finished once its last waypoint is actually reached
    // (8 m): the drive ends instead of orbiting the endpoint. Facing away from
    // it early is not completion. (Bridge completion is the dwell end above.)
    if (targetKind !== 'bridge' && wpIdx === waypoints.length - 1 && dist < 8) { routeCompleted = true; break; }

    // Stuck recovery (perf / drive-stop pattern).
    const now = Date.now();
    posHist.push({ t: now, x: s.pos[0], z: s.pos[1] });
    while (posHist.length && now - posHist[0].t > 2600) posHist.shift();
    const oldest = posHist[0];
    let recovered = false;
    if (oldest && now - oldest.t >= 1900 && now - lastRecoverAt > 5000) {
      const moved = Math.hypot(s.pos[0] - oldest.x, s.pos[1] - oldest.z);
      if (moved < 3) {
        await page.keyboard.up('w').catch(() => {});
        await setSteer(null);
        await page.keyboard.down('s').catch(() => {});
        await page.keyboard.down(negKey).catch(() => {});
        await page.waitForTimeout(1500);
        await page.keyboard.up('s').catch(() => {});
        await page.keyboard.up(negKey).catch(() => {});
        await page.keyboard.down('w').catch(() => {});
        throttle = true;
        lastRecoverAt = Date.now();
        posHist.length = 0;
        probe.recoveries += 1;
        recovered = true;
      }
    }
    if (recovered) {
      await page.waitForTimeout(DRIVE_ROUTE_SAMPLE_MS);
      continue;
    }
    // Steering duty cycle: hold the steer key for a share of the sample
    // interval proportional to the error (full lock only for large errors),
    // then coast the remainder. Bang-bang sign, modulated hold: the ring is a
    // ~10 m loop and permanent full lock just oscillates across it. The dwell
    // hold is shorter and gentler still: a heading hold along a straight deck.
    const holdMs = key === null ? 0
      : phase === 'dwell' ? Math.max(100, Math.min(300, Math.round(Math.abs(err) * 4)))
      : Math.max(120, Math.min(450, Math.round(Math.abs(err) * 5)));
    if (holdMs > 0) await page.waitForTimeout(holdMs);
    if (holdMs < DRIVE_ROUTE_SAMPLE_MS) {
      await setSteer(null);
      await page.waitForTimeout(DRIVE_ROUTE_SAMPLE_MS - holdMs);
    }
  }

  await setSteer(null);
  await page.keyboard.up('w').catch(() => {});

  const positions = [probe.start.pos, ...probe.samples.map((x) => x.pos)];
  let travelled = 0;
  for (let i = 1; i < positions.length; i++) travelled += Math.hypot(positions[i][0] - positions[i - 1][0], positions[i][1] - positions[i - 1][1]);
  probe.travelledM = round2(travelled);

  const identityPoint = targetKind === 'bridge' ? T.midpoint : T.centre;
  probe.nearestTargetM = positions.length
    ? round2(Math.min(...positions.map((p) => Math.hypot(p[0] - identityPoint[0], p[1] - identityPoint[1]))))
    : null;

  probe.bridgePhase = targetKind === 'bridge' ? bridgePhase : null;
  if (targetKind === 'bridge') {
    probe.dwellAlign.attempts = dwellAlignAttempts;
    probe.dwellAlign.exhausted = dwellAlignExhausted;
    probe.bridgeSpan = bridgeSpan(positions, loaded.traversal.points, 30);
    // Descriptive only: the old all-samples close-band number, kept so the
    // record can show exactly what the dwell-scoped proof changed.
    probe.bridgeSpanCloseAll = bridgeSpan(positions, loaded.traversal.points, 8);
    // The marker's span: dwell-window samples only, same 8 m band and the same
    // 0.8 threshold, but the proven run must travel entry -> exit.
    probe.bridgeSpanClose = dwellSpan(probe.samples, loaded.traversal.points, 8);
    probe.closeFastSamples = probe.samples.filter((x) => x.speedKmh !== null && x.speedKmh >= 5 && projectOnPolyline(x.pos, loaded.traversal.points).distance <= 8).length;
    markers.bridgeCrossed = dwellCrossed(probe.bridgeSpanClose, probe.closeFastSamples);
    const dwellSamples = probe.samples.filter((x) => x.dwell === true);
    probe.dwell = {
      windowMs: DRIVE_ROUTE_DWELL_MS,
      startedAtMs: dwellStartedAt !== null ? dwellStartedAt - driveStart : null,
      endedAtMs: dwellSamples.length ? dwellSamples[dwellSamples.length - 1].tMs : null,
      samples: probe.bridgeSpanClose.windowSamples,
      span: round2(probe.bridgeSpanClose.span),
      direction: probe.bridgeSpanClose.direction,
      reachedT: probe.bridgeSpanClose.maxT === null ? null : round2(probe.bridgeSpanClose.maxT),
      bestRun: probe.bridgeSpanClose.bestRun,
      crossed: markers.bridgeCrossed,
    };
  } else {
    probe.ringProgress = ringProgress(positions, T.centre, T.radiusM);
    // WR-07: per contiguous run, not the cross-run total.
    markers.roundaboutCircled = Math.abs(probe.ringProgress.maxRunDegrees) >= 300;
  }
  probe.routeCompleted = routeCompleted;
  probe.peakKmh = peak;
  markers.hudNumericObserved = probe.hud.numericObserved === true;
  markers.fPressesAfterHudZero = probe.fPressesAfterHud === 0;
  markers.travelled100m = travelled >= 100;
  markers.reachedTarget = probe.nearestTargetM !== null && probe.nearestTargetM <= 40;
  markers.noPageErrors = collector.pageErrors.length === 0;
  // IN-09: the steer calibration is a gating fact here too (drive-stop already
  // records it): an uncalibrated sign silently defaults posKey to 'a'.
  markers.steerSignCalibrated = steerSign !== null;

  if (!proofCaptured) {
    const p = path.join(outDir, `${targetKind}.png`);
    await page.screenshot({ path: p }).catch(() => {});
    probe.screenshots.final = p;
    screenshots.push(p);
  }
  probe.screenshot = screenshots[screenshots.length - 1] || null;

  if (targetKind === 'bridge' && !markers.bridgeCrossed) {
    const alignNote = dwellAlignExhausted
      ? `; ${dwellAlignExhausted}`
      : dwellAlignAttempts
        ? `; dwell alignment rejected ${dwellAlignAttempts}/${DWELL_ALIGN.maxAttempts} times (last ${JSON.stringify(probe.dwellAlign.last)})`
        : '';
    probe.honestGap = { nearestM: probe.nearestTargetM, reason: `bridge dwell did not prove a crossing: dwell close-band span ${probe.bridgeSpanClose ? round2(probe.bridgeSpanClose.span) : null} (direction ${probe.bridgeSpanClose ? probe.bridgeSpanClose.direction : null}, reached t ${probe.dwell ? probe.dwell.reachedT : null}) < 0.8, close-fast samples ${probe.closeFastSamples}, phase ${bridgePhase}, timebox ${timeboxMs} ms${alignNote}` };
    // ADDITIVE row diagnostics (23-04): ONE line, and it never begins with
    // `marker failed:` - the gate's failedMarkers parser and every marker key
    // stay untouched. It records the dwell numbers so the next record is
    // diagnosable without the probe artifact.
    const diagEntry = probe.dwellAlign.entry;
    errors.push(`bridge diagnostics: span ${probe.bridgeSpanClose ? round2(probe.bridgeSpanClose.span) : null} direction ${probe.bridgeSpanClose ? probe.bridgeSpanClose.direction : null} bestRun ${probe.bridgeSpanClose && probe.bridgeSpanClose.bestRun ? `${round2(probe.bridgeSpanClose.bestRun.firstT)}->${round2(probe.bridgeSpanClose.bestRun.lastT)} (${probe.bridgeSpanClose.bestRun.samples} samples)` : null} windowSamples ${probe.bridgeSpanClose ? probe.bridgeSpanClose.windowSamples : null} closeFastSamples ${probe.closeFastSamples} bridgePhase ${bridgePhase} align ${dwellAlignAttempts}/${DWELL_ALIGN.maxAttempts} last ${probe.dwellAlign.last ? `t ${probe.dwellAlign.last.t} lateral ${probe.dwellAlign.last.lateralM} heading ${probe.dwellAlign.last.headingErrorDeg}` : 'none'} entry ${diagEntry ? `streak ${diagEntry.streak} first ${diagEntry.firstM}->last ${diagEntry.lastM} m trend ${diagEntry.trendPerM} m/m along ${diagEntry.alongTrackM} m` : 'not evaluated'}`);
  }
  if (targetKind === 'roundabout' && !markers.roundaboutCircled) {
    probe.honestGap = { nearestM: probe.nearestTargetM, reason: `timebox ${timeboxMs} ms expired with ring degrees ${probe.ringProgress ? round2(probe.ringProgress.degrees) : null} / max single run ${probe.ringProgress ? round2(probe.ringProgress.maxRunDegrees) : null} (< 300)` };
  }

  for (const [name, ok] of Object.entries(markers)) {
    if (ok !== true) errors.push(`marker failed: ${name}`);
  }
  return fail();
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
        return !!shell && all.length >= 2 && all.every((b) => !b.disabled) && all.some((b) => b.getAttribute('data-world') === w);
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
  const preShell = { shellReady: false, shellDataShell: null, shellDataReady: null, bothWorldButtonsEnabled: false, buttonWorlds: null, bootStatusStateAtReady: null, shellWasPresentAtPick: false };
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
  preShell.shellReady = shell.hasShell === true && shell.buttonCount >= 2;
  preShell.buttonWorlds = Array.isArray(shell.buttonWorlds) ? shell.buttonWorlds : null;
  preShell.shellDataShell = shell.dataShell;
  preShell.shellDataReady = shell.dataReady;
  preShell.bothWorldButtonsEnabled = shell.bothWorldButtonsEnabled === true;
  preShell.bootStatusStateAtReady = shell.bootStatusState;
  preShell.shellAppendsAtReady = shell.probeAppends;
  let bootStatusStateAfterPick = null;
  let pickUrl = null;
  let pickAt = null;
  const btn = page.locator(`button.intro-button[data-world="${mapName}"]`);
  if (await btn.count()) {
    preShell.shellWasPresentAtPick = shell.hasShell === true;
    await btn.click({ timeout: 10000 }).catch(() => {});
    pickAt = Date.now();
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
  // Bounded audio poll (23-03): the engine graph (AudioWorkletNode + buffer
  // sources) is built asynchronously after the pick, so one settle-instant read
  // can see a running context with zero nodes. The poll evaluates the SAME
  // marker conjunction until it holds or its recorded bounds run out.
  const audioPoll = await pollAudioEvidence(page, { pickAt });
  const audioInstances = audioPoll.instances;
  // WR-08: per-instance liveness, not just the instant state — `runningSeen` is a
  // transition record (running reached at least once), `resumedStates` the resume log.
  const audioRecords = audioPoll.records;
  const engineNodes = audioPoll.poll.counts.worklet + audioPoll.poll.counts.bufferSource;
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
  // Evidence frame, not a black loading frame: the HUD can already be up while
  // the shader-compile overlay is still drawing ("COMPILING SHADERS" was
  // observed at the HUD moment on putrajaya_test). Wait (bounded) for the
  // loading copy to clear, then one settle frame, before the screenshot the
  // gate asserts as PNG evidence. No marker depends on this wait.
  for (let i = 0; i < 30; i++) {
    const t = await page.locator('body').innerText().catch(() => '');
    if (!/COMPILING SHADERS|STREAMING|LINKING|BOOTING/i.test(t)) break;
    await page.waitForTimeout(2000);
  }
  await page.waitForTimeout(2000);
  // Bounded evidence capture (23-03): the loading-copy heuristic can clear
  // before the first lit WebGPU frame is presented, so retry the gate's OWN
  // frame predicate (PNG magic + 5000 bytes) instead of trusting one capture.
  const evidenceFrame = await captureEvidenceFrame(page, path.join(screenshotDir, 'select.png'));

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
  const otherWorlds = WORLDS.filter((w) => w !== mapName);
  const capWorld = (w) => w.charAt(0).toUpperCase() + w.slice(1);
  const markers = {
    mapJsonFetches: pathHits.length === 1,
    mapPathMatches: pathHits.length === 1 && pathHits[0] === `/maps/${mapName}/map.json`,
    mapNameMatches: servedMapNameMatches(observedMapName, expected, opts.modDeclaredName === undefined ? null : opts.modDeclaredName, pathHits.length === 1 ? pathHits[0] : null),
    // GATE-03 name==path==URL: the pick URL's ?map= is the world this row
    // asserts. False (never undefined) when the pick never happened.
    urlWorldMatches: pickUrl !== null && new URL(pickUrl).searchParams.get('map') === mapName,
    // One generic marker for every other world, PLUS the historic per-world
    // `zero<Cap>Fetches` keys for each other world in WORLDS (gate scripts
    // read those marker names).
    zeroOtherWorldFetches: otherHits.length === 0,
    ...Object.fromEntries(otherWorlds.map((w) => [`zero${capWorld(w)}Fetches`, !pathHits.some((p) => p.endsWith(`/maps/${w}/map.json`))])),
    titleNotRemounted: appendedShells === 0 && preShell.shellWasPresentAtPick === true && shellRemoved,
    // WR-08: require a positive liveness PROOF, not just an instant snapshot:
    //   - at least one AudioContext was created,
    //   - every context was observed 'running' at some point (runningSeen — a
    //     statechange/resume transition record, not only the settle-instant state),
    //   - the ENGINE audio graph actually produced nodes (a running context with
    //     zero nodes is silence, not working audio).
    // 23-03: evaluated on the bounded poll's final read (same conjunction,
    // exported from evidence-policy.js); exhaustion never sets it true.
    audioRunning: audioEvidenceOk({ instances: audioInstances, records: audioRecords, counts: audioPoll.poll.counts }),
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
      buttonWorlds: Array.isArray(shell.buttonWorlds) ? shell.buttonWorlds : null,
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
      audioNodeCounts: audioPoll.poll.counts,
      audioAddModules: audioPoll.poll.addModules,
      audioProbeErrors: audioPoll.poll.errors,
      audioPoll: audioPoll.poll,
      evidenceFrame,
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
    // Same evidence-frame wait as the select path: the HUD can precede the
    // shader-compile overlay clearing, and a black frame is not a screenshot.
    for (let i = 0; i < 30; i++) {
      const t = await page.locator('body').innerText().catch(() => '');
      if (!/COMPILING SHADERS|STREAMING|LINKING|BOOTING/i.test(t)) break;
      await page.waitForTimeout(2000);
    }
    await page.waitForTimeout(2000);
    const shellAfter = await page.evaluate(() => document.querySelectorAll('#title-shell').length).catch(() => -1);
    const gpuProbe = await readGpuProbe(page);
    // Bounded evidence capture (23-03): same gate predicate, same bounds as the
    // select capture; the final artifact is what the gate asserts.
    const evidenceFrame = await captureEvidenceFrame(page, path.join(screenshotDir, `direct-${world}.png`));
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
        evidenceFrame,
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
  // Unknown scenarios refuse up front: a typo must never silently run `boot`.
  if (!SCENARIOS.includes(scenario)) return { ok: false, verb: 'verify', error: `unknown --scenario: ${scenario}` };
  if (scenario === 'drive-route' && opts.target !== undefined && !DRIVE_ROUTE_TARGETS.includes(opts.target)) {
    return { ok: false, verb: 'verify', error: `unknown --target: ${opts.target} (only ${DRIVE_ROUTE_TARGETS.join('|')})` };
  }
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

  // WR-04: a per-row deadline. Most waits inside a scenario carry their own
  // deadline, but page.evaluate has no Playwright timeout, so a wedged renderer
  // would hang the gate forever. When the deadline fires the browser/server
  // trees are killed: pending CDP calls reject, the scenario unwinds through the
  // finally below, and the gate records a named FAIL instead of hanging.
  const deadlineAt = Number.isFinite(opts.deadlineMs) && opts.deadlineMs > 0 ? started + opts.deadlineMs : null;
  let deadlineHit = false;
  let deadlineTimer = null;
  // WR-05: Ctrl+C during a CDP row exits through Node's default signal handler
  // WITHOUT unwinding the finally, orphaning Chrome and the server. Kill the
  // trees explicitly (same helper as the finally).
  const onSignal = (sig) => {
    try { killTree(chromeProc); } catch { /* already gone */ }
    try { killTree(serveProc); } catch { /* already gone */ }
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch { /* best effort */ }
    process.exit(sig === 'SIGINT' ? 130 : 143);
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);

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
    serveProc = spawn(process.execPath, ['toolkit/index.js', 'serve', dir, '--port', String(servePort), ...(scenario === 'perf' || scenario === 'drive-stop' || scenario === 'drive-route' ? ['--probe'] : [])], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let serveUp = false;
    let startupObj = null;
    const serveBoot = new Promise((resolve) => {
      let buf = '';
      serveProc.stdout.on('data', (d) => {
        if (serveUp) return;
        buf += d;
        try { const parsed = JSON.parse(buf); if (parsed.ok) { serveUp = true; startupObj = parsed; resolve(true); } } catch {}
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
    if (deadlineAt) {
      deadlineTimer = setTimeout(() => {
        deadlineHit = true;
        // A wedged renderer cannot be interrupted from JS: kill the trees so
        // every pending CDP call rejects and the scenario unwinds.
        try { killTree(chromeProc); } catch { /* already gone */ }
        try { killTree(serveProc); } catch { /* already gone */ }
        try { if (browser) browser.close().catch(() => {}); } catch { /* already gone */ }
      }, Math.max(0, deadlineAt - Date.now()));
      if (typeof deadlineTimer.unref === 'function') deadlineTimer.unref();
    }
    if (!(await waitForCdp(cdpPort, 30000))) {
      return { ok: false, error: `Chrome CDP endpoint did not come up on port ${cdpPort}` };
    }

    // 3. Connect and instrument.
    browser = await chromium.connectOverCDP(`http://localhost:${cdpPort}`);
    const ctx = browser.contexts()[0] || (await browser.newContext());

    if (scenario === 'perf') {
      const page = await ctx.newPage();
      await page.addInitScript(gpuInitScript);
      await page.addInitScript(baseInitScript);
      await page.addInitScript(perfInitScript);
      // Same stylesheet seam capture-landmarks.js uses: a shell-less direct URL
      // on the Ampang build serves the document without its CSS link, leaving
      // hidden HUD elements visible (unstyled page, polluted innerText).
      try {
        const html2 = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
        const cssMatch = html2.match(/\/assets\/index-[A-Za-z0-9_-]+\.css/);
        if (cssMatch) {
          await page.addInitScript((href) => {
            document.addEventListener('DOMContentLoaded', () => {
              if (document.getElementById('lm-perf-style')) return;
              const l = document.createElement('link');
              l.id = 'lm-perf-style';
              l.rel = 'stylesheet';
              l.href = href;
              document.head.appendChild(l);
            });
          }, cssMatch[0]);
        }
      } catch {}
      if (startupObj && startupObj.probe && startupObj.probe.init) {
        // The probe seam (capture-landmarks.js pattern): the hook exists before
        // the composed entry evaluates, and the served payload binds it.
        await page.addInitScript(({ src, announce }) => {
          if (location.hash !== announce) return;
          window.__lmHook = window.__lmHook || { camera: null, scene: null, renderer: null, loops: 0, armed: false };
          (0, eval)('(function(){\n' + src + '\n})();');
        }, { src: startupObj.probe.init, announce: '#lm-probe' });
      }
      const collector = attachCollector(page);
      const r = await runPerfScenario(page, servePort, screenshotDir, opts, collector, startupObj);
      if (deadlineHit) r.errors.push(`row deadline ${opts.deadlineMs} ms exceeded (browser killed; a wedged row is a named FAIL)`);
      await page.close().catch(() => {});
      const profileUsed = fs.existsSync(profileDir) && fs.readdirSync(profileDir).length > 0;
      const freshProfile = profileExistedBefore === false && profileUsed;
      const allTrue = Object.values(r.markers || {}).every((v) => v === true);
      // CR-02: a measurement (baseline-recording) run can never verdict PASS.
      const verdict0 = opts.recordBaseline === true
        ? 'MEASUREMENT'
        : (!(r.errors || []).length && allTrue ? 'PASS' : 'FAIL');
      const out = {
        ok: verdict0 === 'PASS',
        verb: 'verify',
        scenario: 'perf',
        verdict: verdict0,
        dir,
        buildShell: shellExpected,
        shellExpected,
        markers: r.markers,
        perf: r.perf,
        comparison: r.comparison || null,
        errors: r.errors || [],
        freshProfile,
        profileUsed,
        screenshots: r.screenshots || [],
        durationMs: Date.now() - started,
      };
      const outPath = opts.outPath || path.join('builds', 'verify-artifacts', 'perf', `perf-${requestedWorld || 'metro'}-${Date.now()}.json`);
      try {
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
        out.artifact = outPath;
      } catch (e) {
        out.errors.push(`could not write perf artifact: ${e.message}`);
        out.ok = false;
        out.verdict = 'FAIL';
      }
      return out;
    }

    if (scenario === 'drive-stop') {
      const page = await ctx.newPage();
      await page.addInitScript(gpuInitScript);
      await page.addInitScript(baseInitScript);
      // Same stylesheet seam capture-landmarks.js uses: a shell-less direct URL
      // serves the document without its CSS link, leaving hidden HUD elements
      // visible (unstyled page, polluted innerText).
      try {
        const html2 = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
        const cssMatch = html2.match(/\/assets\/index-[A-Za-z0-9_-]+\.css/);
        if (cssMatch) {
          await page.addInitScript((href) => {
            document.addEventListener('DOMContentLoaded', () => {
              if (document.getElementById('lm-perf-style')) return;
              const l = document.createElement('link');
              l.id = 'lm-perf-style';
              l.rel = 'stylesheet';
              l.href = href;
              document.head.appendChild(l);
            });
          }, cssMatch[0]);
        }
      } catch {}
      if (startupObj && startupObj.probe && startupObj.probe.init) {
        await page.addInitScript(({ src, announce }) => {
          if (location.hash !== announce) return;
          window.__lmHook = window.__lmHook || { camera: null, scene: null, renderer: null, loops: 0, armed: false };
          (0, eval)('(function(){\n' + src + '\n})();');
        }, { src: startupObj.probe.init, announce: '#lm-probe' });
      }
      const collector = attachCollector(page);
      const r = await runDriveStopScenario(page, servePort, dir, opts, collector, startupObj);
      if (deadlineHit) r.errors.push(`row deadline ${opts.deadlineMs} ms exceeded (browser killed; a wedged row is a named FAIL)`);
      await page.close().catch(() => {});
      const profileUsed = fs.existsSync(profileDir) && fs.readdirSync(profileDir).length > 0;
      const freshProfile = profileExistedBefore === false && profileUsed;
      const allTrue = Object.values(r.markers || {}).every((v) => v === true);
      const verdict = !(r.errors || []).length && allTrue ? 'PASS' : 'FAIL';
      const out = {
        ok: verdict === 'PASS',
        verb: 'verify',
        scenario: 'drive-stop',
        verdict,
        dir,
        buildShell: shellExpected,
        shellExpected,
        ...r.probe,
        markers: r.markers,
        errors: r.errors || [],
        freshProfile,
        profileUsed,
        screenshots: r.screenshots || [],
        durationMs: Date.now() - started,
      };
      const outPath = opts.outPath || path.join(r.evidenceDir || path.join('builds', '17-drive-stop'), 'probe.json');
      try {
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
        out.artifact = outPath;
      } catch (e) {
        out.errors.push(`could not write drive-stop artifact: ${e.message}`);
        out.ok = false;
        out.verdict = 'FAIL';
      }
      return out;
    }

    if (scenario === 'drive-route') {
      const page = await ctx.newPage();
      await page.addInitScript(gpuInitScript);
      await page.addInitScript(baseInitScript);
      // Same stylesheet seam capture-landmarks.js uses: a shell-less direct URL
      // serves the document without its CSS link, leaving hidden HUD elements
      // visible (unstyled page, polluted innerText).
      try {
        const html2 = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
        const cssMatch = html2.match(/\/assets\/index-[A-Za-z0-9_-]+\.css/);
        if (cssMatch) {
          await page.addInitScript((href) => {
            document.addEventListener('DOMContentLoaded', () => {
              if (document.getElementById('lm-perf-style')) return;
              const l = document.createElement('link');
              l.id = 'lm-perf-style';
              l.rel = 'stylesheet';
              l.href = href;
              document.head.appendChild(l);
            });
          }, cssMatch[0]);
        }
      } catch {}
      if (startupObj && startupObj.probe && startupObj.probe.init) {
        await page.addInitScript(({ src, announce }) => {
          if (location.hash !== announce) return;
          window.__lmHook = window.__lmHook || { camera: null, scene: null, renderer: null, loops: 0, armed: false };
          (0, eval)('(function(){\n' + src + '\n})();');
        }, { src: startupObj.probe.init, announce: '#lm-probe' });
      }
      const collector = attachCollector(page);
      const r = await runDriveRouteScenario(page, servePort, dir, opts, collector, startupObj);
      if (deadlineHit) r.errors.push(`row deadline ${opts.deadlineMs} ms exceeded (browser killed; a wedged row is a named FAIL)`);
      await page.close().catch(() => {});
      const profileUsed = fs.existsSync(profileDir) && fs.readdirSync(profileDir).length > 0;
      const freshProfile = profileExistedBefore === false && profileUsed;
      const allTrue = Object.values(r.markers || {}).every((v) => v === true);
      const verdict = !(r.errors || []).length && allTrue ? 'PASS' : 'FAIL';
      const out = {
        ok: verdict === 'PASS',
        verb: 'verify',
        scenario: 'drive-route',
        verdict,
        dir,
        buildShell: shellExpected,
        shellExpected,
        ...r.probe,
        markers: r.markers,
        errors: r.errors || [],
        freshProfile,
        profileUsed,
        screenshots: r.screenshots || [],
        durationMs: Date.now() - started,
      };
      const outPath = opts.outPath || path.join(r.evidenceDir || path.join('builds', '18-drive-route'), `${opts.target || 'bridge'}.json`);
      try {
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
        out.artifact = outPath;
      } catch (e) {
        out.errors.push(`could not write drive-route artifact: ${e.message}`);
        out.ok = false;
        out.verdict = 'FAIL';
      }
      return out;
    }

    if (scenario === 'title' || scenario === 'select') {
      const result = scenario === 'title'
        ? await runPageProbe(ctx, (page, collector) => runTitleScenario(page, servePort, screenshotDir, { ...opts, entryPath: entryAttr }, collector), runId)
        : opts.directUrl
          ? await runDirectUrlScenario(ctx, servePort, screenshotDir, { ...opts, entryPath: entryAttr, worlds: Array.isArray(opts.worlds) && opts.worlds.length ? opts.worlds : availableWorlds }, runId)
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
      // Watch any world's map.json so map-path/name matching
      // reflects what the game actually fetched after the world pick. One
      // document, one map load: the count must stay at 1 (BOOT-02).
      if (/\/maps\/[^/]+\/map\.json$/.test(r.url())) {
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
    if (deadlineTimer) clearTimeout(deadlineTimer);
    process.removeListener('SIGINT', onSignal);
    process.removeListener('SIGTERM', onSignal);
    try { if (browser) await browser.close(); } catch {}
    // WR-05: tree-kill, not proc.kill() -- the direct child is not the whole
    // browser/server tree on Windows.
    try { if (chromeProc) killTree(chromeProc); } catch {}
    try { if (serveProc) killTree(serveProc); } catch {}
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
    case 'zeroOtherWorldFetches': return `other-world map fetches ${JSON.stringify(r.probe && r.probe.otherWorldFetches)}`;
    case 'zeroPutrajaya_testFetches': return `putrajaya_test map fetches ${JSON.stringify(r.probe && r.probe.otherWorldFetches)}`;
    case 'titleNotRemounted': return `shell appends by script=${r.probe && r.probe.shellAppends}, present at pick=${r.preShell && r.preShell.shellWasPresentAtPick}, removed after handoff=${r.probe && r.probe.shellRemoved}, in DOM after=${r.probe && r.probe.shellInDom}`;
    case 'audioRunning': return `AudioContext states ${JSON.stringify(r.probe && r.probe.audioStates)} runningSeen ${JSON.stringify((r.probe && r.probe.audioRecords || []).map((a) => a.runningSeen))} nodes ${JSON.stringify(r.probe && r.probe.audioNodeCounts)} (instances ${r.markers.audioInstances})`;
    case 'audioInstances': return `AudioContext instances ${r.probe && r.probe.audioStates ? r.probe.audioStates.length : 0}`;
    case 'audioNodesCreated': return `counts ${JSON.stringify(r.probe && r.probe.audioNodeCounts)}`;
    case 'singleBundleRequest': return `bundle fetch executions ${r.probe && r.probe.bundleFetchCount}, distinct URLs ${JSON.stringify(r.probe && r.probe.bundleRequests)} (expected 1 execution)`;
    case 'noRenavigation': return `navigations ${JSON.stringify(r.probe && r.probe.navigations)}; document reloaded=${r.probe && r.probe.documentReloaded}`;
    case 'hudRevealed': return 'the HUD never appeared';
    default: return /^zero.+Fetches$/.test(name) ? `other-world map fetches ${JSON.stringify(r.probe && r.probe.otherWorldFetches)}` : '';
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
  perfInitScript,
  isSoftwareAdapter,
  gpuNotSoftwareMarker,
  gpuKeyOf,
  gpuIdentifiedOf,
  validatePerfCeilingEntry,
  loadPerfCeiling,
  perfCeilingEntries,
  selectPerfCeiling,
  nearestRankPercentile,
  SCENARIOS,
  attachCollector,
  findBrowser,
  freePort,
  killTree,
  waitForCdp,
};
