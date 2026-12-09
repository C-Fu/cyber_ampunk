// toolkit serve: stateless static server for a deployed copy (CLI-05, BOOT-03).
// Generalizes tools/serve.mjs: any directory, configurable port, same URL contract.
// stdout carries exactly the single startup JSON object; all later logging → stderr.
//
// Stateless contract: no map state. The world is chosen client-side (`?map=` at
// bundle module-eval → the bundle requests `/maps/<world>/…` itself); this server
// only maps request path → file. The former process-global active-map variable and
// the map-switch mutation endpoint are gone: they made "which world?" dependent on
// request history
// (cross-tab/cross-world leakage). The only `?map=` touch is the document-request
// whitelist below (D-12); no path rewriting exists anywhere in this file.
//
// Dev-only control plane (--jobs, Phase 19): the /__jobs job API is process
// state, but it never participates in path→file mapping - the static branch
// receives no reference to it, and requests are intercepted under /__jobs only,
// after the viewer mounts and before document resolution. It is off by default
// and refuses a non-loopback --host. Jobs write only under the creation root
// mods/creation/; the generate-world verb additionally writes
// mods/creation/overlay/generation-record.json - inside the creation root but
// outside the two per-job subtrees (extract/<pin>, overlay/maps/<world>) - and
// overwrites it per generation.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

// `PROBE` here mirrors tools/landmarks/data.js (the source of truth). It is duplicated rather
// than required because the static server has no dependency on the modding tooling and must load
// even when `tools/` is absent; `tools/check-probe.js` asserts the two agree.
const PROBE = { camera: 'Zk', scene: 'xg' };
const PROBE_URL = '/__lm-probe.js';

// Compose the probe entry. Everything the capture needs lives in the closure of the app's boot
// main: the render camera (\`const e=oie()\`) and the frame loop. Neither is reachable from the
// window, the scene graph or three's devtools hook (Camera never announces itself, and the camera
// is not a child of the world scene). The probe therefore adds ONE module-scope export — the boot
// main — plus a claim mark on the entry's boot statement, and nothing else:
//
//   before: const tk=Fee();Mce(tk).catch(r=>{…
//   after : const tk=Fee();__lmClaim(false),(__lmArm(),__lmClaim=null),__lmMain=Mce;Mce(tk).catch(…
//
// \`__lmClaim(false)\` is the PLAYER's claim and runs first (the entry is an ES module; the probe
// payload is appended after it). The probe's \`__lmClaim(true)\` supersedes it only when it replays
// the boot: exactly one camera is ever under capture control, and the loser's app stops on its
// next animation frame. \`__lmArm\` is the boot camera factory under capture: a plain function
// (created only after the page declares probe mode) that yields a stand-in camera which records
// itself on construction and then hands the real instance back.
//
// Every anchor is required: if the bundle's text moves (a live-site rebuild) the probe refuses to
// serve with a loud \`probe:\` error rather than capturing nothing.
const ENTRY_BOOT = 'const tk=Fee();Mce(tk).catch(';
// Through the chain the camera really is: the boot calls the factory, the factory constructs a
// PerspectiveCamera, which extends Camera. Both are instrumented (plain functions from a
// function declaration, so live binding is not an issue for them).
const CAMERA_FACTORY_RE = /\bfunction ([A-Za-z_$][\w$]*)\(\)\{const [A-Za-z_$][\w$]*=new ([A-Za-z_$][\w$]*)\(NP,window\.innerWidth\//;
// The boot main: async function <name>(<loader>){…<loader>.setProgress(.03),<loader>.setStatus("BOOTING SCENE")
const MAIN_RE = /\basync function ([A-Za-z_$][\w$]*)\(([A-Za-z_$][\w$]*)\)\{[\s\S]{0,600}?\.setProgress\(\.03\),[A-Za-z_$][\w$]*\.setStatus\("BOOTING SCENE"\)/;
// The frame step that carries the render camera into the pipeline.
const ONSTEPDOWN_RE = /\bonStepDown:\(([\w$]+),([\w$]+)\)=>\{/;
// The boot main's final call (after the world loaded, the intro ran and the loop started).
const INSPECTOR_TAIL = 'M.bootstrapInspector(R.settingsPanel)';
// The frame step calls `onFrame` (HUD update) exactly once; the pin is applied right after it.
const ONFRAME_CALL = 'u==null||u(A)';
// The frame's render call — a capture is only "drawn" once this runs with the pin armed.
const POST_RENDER = '(G=l==null?void 0:l())==null||G.update(),i.render()';

// The page-side payload: declares probe mode, then defines the hook.
// The page-side payload (served as \`init\`): declares probe mode, then defines the hook.
//   - \`__lmClaim\` is resolved by the composed entry: the player's claim runs first (module eval),
//     the probe's second (replay). The newest claim wins; the older one's loop stops on its next
//     frame, so only one app ever owns the camera.
//   - \`__lmArm\` yields a stand-in boot camera that records the real instance on construction and
//     on every subsequent world-matrix update.
function payload(factoryName, classNames, mainName) {
  return [
    '/* probe mode: capture hook for the app boot main, see toolkit/lib/serve.js */',
    'window.__lmProbeMode=true;',
    'const __lmHook=window.__lmHook;',
    '__lmHook.armed=false;__lmHook.camera=null;',
    // The hook is bound from the entry body itself: `var __lmHook=window.__lmHook` there is a
    // module binding, in scope for the exported boot main.
    '__lmHook.className=' + JSON.stringify(classNames.persp) + ';',
    // Liveness: `live` is raised by the boot main's very last statement (the world has loaded,
    // the intro has run and the render loop is started) — the same moment the player sees the
    // game, so a screenshot can never be taken of a loader. `scene` records the live scene there.
    '__lmHook.renderer=null;__lmHook.scene=null;__lmHook.live=false;',
    // The pin holds a capture pose across the frame that is drawn: the director would overwrite it
    // every step, so the frame step re-applies `pin` to `pinCam` right before the frame lands.
    '__lmHook.pin=null;__lmHook.pinCam=null;__lmHook.rendered=false;',
  ].join('\n');
}

function buildProbe(root) {
  const assetsDir = path.join(root, 'assets');
  if (!fs.existsSync(assetsDir)) return { error: 'probe: no assets/ directory' };
  const entries = fs.readdirSync(assetsDir).filter((n) => /^index-.*\.js$/.test(n));
  if (entries.length !== 1) return { error: 'probe: expected one entry chunk, found ' + entries.length };
  const entry = path.join(root, 'assets', entries[0]);
  const base = fs.readFileSync(entry, 'utf8');

  const at = base.lastIndexOf('export{');
  const end = at < 0 ? -1 : base.indexOf('}', at);
  if (at < 0 || end < 0) return { error: 'probe: entry has no final export{…} list' };
  if (base.includes('__lmMain')) return { error: 'probe: entry already composed' };

  const factory = CAMERA_FACTORY_RE.exec(base);
  if (!factory) return { error: 'probe: boot camera factory not found (bundle reordered?)' };
  const main = MAIN_RE.exec(base);
  if (!main) return { error: 'probe: boot main not found (bundle reordered?)' };
  if (!ONSTEPDOWN_RE.test(base)) return { error: 'probe: frame step handler not found (bundle reordered?)' };
  const factoryName = factory[1];
  const perspName = factory[2];
  const mainName = main[1];
  if (factoryName === mainName) return { error: 'probe: boot main and camera factory share a name' };
  // The Camera class the perspective camera extends.
  const camRe = new RegExp('\\bclass ' + perspName + ' extends ([A-Za-z_$][\\w$]*)');
  const camM = camRe.exec(base);
  if (!camM) return { error: 'probe: camera base class not found (bundle reordered?)' };
  const cameraName = camM[1];
  // The cache rewrite makes scopes interchangeable: this shape must also select the boot main
  // when the probe entry itself is composed (the boot statement is then `Mce`s only).
  const mainAt = base.indexOf('async function ' + mainName + '(');
  if (mainAt < 0 || base.indexOf('async function ' + mainName + '(', mainAt + 1) >= 0) {
    return { error: 'probe: boot main declaration not found exactly once (bundle reordered?)' };
  }
  const boot = ENTRY_BOOT.replace('Mce(', mainName + '(');
  const bootAt = base.indexOf(boot);
  if (bootAt < 0 || base.indexOf(boot, bootAt + 1) >= 0) return { error: 'probe: bootstrap statement not found exactly once (bundle reordered?)' };
  // Everything before the final top-level `export{…}` is the module body — that is where the
  // hook must live, because a binding declared after an export statement is not in scope.
  // Only the BODY is edited: every edit keeps the export list (and its closing statements)
  // byte-identical, so the cuts above can never move.
  const body = base.slice(0, at);
  if (body.includes('__lmHook')) return { error: 'probe: entry already composed' };

  // The camera call: `const e=<factory>(),` right after the boot progress marks. It is the only
  // place the game creates its camera, and it is replaced by one expression that stores the
  // camera in the hook and then yields it — evaluation order is unchanged, so the boot is not.
  const camCall = 'const e=' + factoryName + '(),';
  if (body.split(camCall).length !== 2) return { error: 'probe: boot camera call not found exactly once (bundle reordered?)' };
  // World liveness: the LAST statement of the boot main is the inspector bootstrap — it runs only
  // after the world loaded, the intro ran, and the render loop started. Recording the scene
  // there is the one signal that cannot be faked by shader warm-up or an early frame.
  if (body.split(INSPECTOR_TAIL).length !== 2) return { error: 'probe: boot tail not found exactly once (bundle reordered?)' };
  // The frame step: the director writes the camera every step, so the pin is re-applied right
  // after `onFrame` (HUD) and before the render — the last write of the transform the renderer
  // uses. It does nothing unless the capture armed it. A frame that renders with the pin armed
  // sets `rendered`, so the capture can wait for the framed pose to reach the screen.
  const stepM = ONSTEPDOWN_RE.exec(body);
  if (!stepM) return { error: 'probe: frame step handler not found (bundle reordered?)' };
  if (body.split(stepM[0]).length !== 2) return { error: 'probe: frame step handler not unique (bundle reordered?)' };
  if (body.split(ONFRAME_CALL).length !== 2) return { error: 'probe: frame step body not found exactly once (bundle reordered?)' };
  if (body.split(POST_RENDER).length !== 2) return { error: 'probe: render call not found exactly once (bundle reordered?)' };
  // Liveness proof shared by every copy of the entry (see `UP` / `RENDERS` below).
  const UP = 'globalThis.__lmUp=1';
  const RENDERS = 'globalThis.__lmRenders=(globalThis.__lmRenders||0)+1';
  const EDITS = [
    [camCall, 'const e=(__lmHook.camera=' + factoryName + '(),__lmHook.camera),'],
    [INSPECTOR_TAIL, UP + ',__lmHook.scene=s,__lmHook.live=true,' + INSPECTOR_TAIL],
    [ONFRAME_CALL, ONFRAME_CALL +
      ',__lmHook.pin&&(__lmHook.pinCam.position.set(__lmHook.pin[0],__lmHook.pin[1],__lmHook.pin[2]),' +
      '__lmHook.pinCam.up.set(0,1,0),__lmHook.pinCam.lookAt(__lmHook.pin[3],__lmHook.pin[4],__lmHook.pin[5]),' +
      '__lmHook.pinCam.updateMatrixWorld(true))'],
    // EVERY render in the bundle counts, not just renders inside this copy of the module: the
    // probe composes the entry a second time, and the live render loop belongs to the other copy.
    // `globalThis` is the one place both copies share.
    // Phase 13 (13-01): also bind the renderer (`a` in this scope is pce's
    // renderer param, proven against the deployed entry) so the perf scenario
    // can sample renderer.info. Probe-only, served from memory, never shipped.
    [POST_RENDER, RENDERS + ',__lmHook.renderer=a,' + POST_RENDER + ',__lmHook.pin&&(__lmHook.rendered=true)'],
    // Phase 13 (13-01): pin the drawing buffer. The bundle's adaptive-DPR
    // scaler (default `adaptiveDpr:!0` in the settings object; no URL switch
    // exists — `dpr` only caps maxPixelRatio) lowers the buffer below the cap
    // whenever fps dips, which would mask a frame-time regression and make
    // two perf runs incomparable. Probe-only, in-memory, never shipped; the
    // perf scenario still fails closed if the buffer moves for any other reason.
    ['adaptiveDpr:!0', 'adaptiveDpr:!1'],
  ];
  if (body.split('adaptiveDpr:!0').length !== 2) return { error: 'probe: adaptiveDpr default not unique (bundle reordered?)' };
  const atBoot = boot.replace('Fee()', 'Fee();var __lmMain=' + mainName + ';__lmClaim(false);');
  // The splice runs FIRST, on the exact text the offset was measured on; the edits follow, and
  // every pattern is verified unique and outside the mark beforehand, so none can touch it.
  let sliced = base.slice(0, bootAt) + atBoot + base.slice(bootAt + boot.length);
  if (sliced.length !== base.length + atBoot.length - boot.length) return { error: 'probe: bootstrap splice failed' };
  for (const [from, to] of EDITS) {
    sliced = sliced.split(from).join(to);
  }
  if (sliced.split(atBoot).length !== 2) return { error: 'probe: edits disturbed the bootstrap mark' };
  const injectedBody = sliced;
  // The export list is located in the EDITED text (edits are length-changing).
  const expAt = injectedBody.lastIndexOf('export{');
  const expEnd = expAt < 0 ? -1 : injectedBody.indexOf('}', expAt);
  if (expAt < 0 || expEnd < 0) return { error: 'probe: edited body has no final export{…} list' };
  // Ownership: the probe runs first (it is a preceding import) and installs the capture hook on
  // `window`; the entry body below makes the player's claim, and the probe's claim (already made)
  // keeps the hook armed for the single capture of the boot camera.
  const source =
    'var __lmMain;window.__lmClaim=window.__lmClaim||function(r){window.__lmOwner=r?"probe":"player"};' +
    'var __lmHook=window.__lmHook;' +
    'if(window.__lmProbeMode)window.__lmClaim(true);else window.__lmClaim(false);\n' +
    // The export list is cut from the EDITED text: every edit changed the offsets after it.
    injectedBody.slice(0, expAt) +
    injectedBody.slice(expAt, expEnd) +
    ',__lmMain,__lmHook' +
    injectedBody.slice(expEnd);

  return {
    entry,
    source: '/* probe mode: deployed entry verbatim + capture hook, served in memory */\n' + source,
    module: '/* probe mode: re-exports the entry\'s boot main and hook */\nexport{__lmMain,__lmHook}from' + JSON.stringify('/assets/' + entries[0]) + ';\n',
    init: payload(factoryName, { camera: cameraName, persp: perspName }, mainName),
    url: PROBE_URL,
    anchors: { factory: factoryName, camera: cameraName, persp: perspName, main: mainName },
  };
}
const MIME = {
  '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.hdr': 'application/octet-stream', '.glb': 'model/binary.gltf', '.gltf': 'model/gltf+json',
  '.ktx2': 'image/ktx2',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.txt': 'text/plain',
  '.pbf': 'application/octet-stream',
};

const REPO_ROOT = path.join(__dirname, '..', '..');
const VIEWER_MOUNTS = [
  ['/__viewer/', path.join(REPO_ROOT, 'toolkit', 'viewer')],
  ['/__extract/', path.join(REPO_ROOT, 'mods', 'putrajaya_test', 'extract')],
  // The creation-root preview: same contracted shapes as /__extract/, served
  // from the job-created extract tree instead of the locked Putrajaya one.
  ['/__creation/', path.join(REPO_ROOT, 'mods', 'creation', 'extract')],
];

// ---------------------------------------------------------------------------
// GET /__creation/index.json (Phase 21): the viewer picker's data - the
// Putrajaya active pin plus every creation pin. Entry names are validated by
// the pin grammar and resolved as DIRECT children of their extract root; only
// manifest counts/timestamps are echoed (T-21-07). A missing root is an empty
// list, never an error.
// ---------------------------------------------------------------------------
const INDEX_PIN_RE = /^[\w.-]+$/;

function pinNameOk(name) {
  return typeof name === 'string' && INDEX_PIN_RE.test(name) && !name.includes('..') && name !== '.';
}

function readJsonOrNull(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function indexCounts(manifest) {
  const c = manifest && manifest.counts && typeof manifest.counts === 'object' ? manifest.counts : null;
  if (!c) return null;
  const pick = (v) => (Number.isFinite(v) ? v : null);
  return { buildings: pick(c.buildings), roads: pick(c.roads), water: pick(c.water) };
}

function indexCreatedAt(manifest) {
  return manifest && typeof manifest.fetchedAt === 'string' ? manifest.fetchedAt : null;
}

// Pure ordering: Putrajaya first, then createdAt descending (null last), then
// name ascending (the UI-SPEC list order).
function compareIndexPins(a, b) {
  const rank = (e) => (e && e.root === 'putrajaya' ? 0 : 1);
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  const ca = a && typeof a.createdAt === 'string' ? a.createdAt : null;
  const cb = b && typeof b.createdAt === 'string' ? b.createdAt : null;
  if (ca !== cb) {
    if (ca === null) return 1;
    if (cb === null) return -1;
    return ca < cb ? 1 : -1;
  }
  const na = a && typeof a.name === 'string' ? a.name : '';
  const nb = b && typeof b.name === 'string' ? b.name : '';
  return na < nb ? -1 : na > nb ? 1 : 0;
}

function orderIndexPins(pins) {
  return [...(Array.isArray(pins) ? pins : [])].sort(compareIndexPins);
}

function creationIndex() {
  const putrajayaExtract = path.join(REPO_ROOT, 'mods', 'putrajaya_test', 'extract');
  const creationExtract = path.join(REPO_ROOT, 'mods', 'creation', 'extract');
  const pointer = readJsonOrNull(path.join(putrajayaExtract, 'active.json'));
  const activePin = pointer && pinNameOk(pointer.pin) ? pointer.pin : null;
  const pins = [];
  if (activePin) {
    const manifest = readJsonOrNull(path.join(putrajayaExtract, activePin, 'manifest.json'));
    pins.push({ name: activePin, root: 'putrajaya', createdAt: indexCreatedAt(manifest), counts: indexCounts(manifest) });
  }
  let entries = [];
  try { entries = fs.readdirSync(creationExtract, { withFileTypes: true }); } catch { entries = []; }
  for (const e of entries) {
    // Direct child directories only (a symlink is not isDirectory), grammar-validated.
    if (!e.isDirectory() || !pinNameOk(e.name)) continue;
    const dir = path.join(creationExtract, e.name);
    if (!fs.existsSync(path.join(dir, 'manifest.json')) || !fs.existsSync(path.join(dir, 'features.geojson'))) continue;
    const manifest = readJsonOrNull(path.join(dir, 'manifest.json'));
    pins.push({ name: e.name, root: 'creation', createdAt: indexCreatedAt(manifest), counts: indexCounts(manifest) });
  }
  return { ok: true, active: activePin ? { pin: activePin } : null, pins: orderIndexPins(pins) };
}

const { WORLDS_SET } = require('./worlds.js');
const { createJobManager } = require('./jobs.js');

// Is this request path a document (the title shell) rather than an asset?
// Decided by extension — `path.extname` ('.html', '' for extensionless/directory
// spellings) — never by comparing a raw request string to a literal. Takes the
// already-decoded, already-normalised pathname.
function isDocumentPath(p) {
  const clean = p.replace(/[\\/]+$/, '').split('?')[0];
  const ext = path.extname(clean).toLowerCase();
  return ext === '' || ext === '.html' || ext === '.htm';
}

function latestBuild() {
  const builds = 'builds';
  if (!fs.existsSync(builds)) return null;
  const entries = fs.readdirSync(builds)
    .map((n) => ({ n, mtime: fs.statSync(path.join(builds, n)).mtimeMs }))
    .filter((e) => fs.statSync(path.join(builds, e.n)).isDirectory())
    .sort((a, b) => b.mtime - a.mtime);
  return entries.length ? path.join(builds, entries[0].n) : null;
}

function serve(dirArg, portArg, hostArg, probeArg, jobsArg, optsArg) {
  const opts = optsArg && typeof optsArg === 'object' ? optsArg : {};
  const dir = dirArg || latestBuild();
  if (!dir || !fs.existsSync(dir)) {
    return { ok: false, error: dir ? `directory not found: ${dir}` : 'no directory given and no builds/ found' };
  }
  const root = path.resolve(dir);
  const port = Number(portArg || 8766);
  // Default '' → Node binds all interfaces (dual-stack ::). Pass --host 0.0.0.0 / 127.0.0.1 to pin.
  const host = hostArg || '';
  if (!(port > 0 && port < 65536)) {
    return { ok: false, error: `invalid port: ${portArg}` };
  }

  // --jobs (dev-only /__jobs control plane) executes local verbs: it must never
  // be reachable from a non-loopback bind. Refused before anything listens.
  const jobsOn = jobsArg === true || jobsArg === 'true';
  if (jobsOn && !['127.0.0.1', 'localhost', '::1'].includes(host)) {
    return { ok: false, error: `--jobs requires a loopback --host (127.0.0.1, localhost or ::1); got "${host || '(all interfaces)'}"` };
  }

  const indexPath = path.join(root, 'index.html');

  // --probe: read-only inspection seam for the landmark capture. The served entry keeps every
  // byte of the deployed game, followed by a second module whose static `import{}` names the
  // bundle's minified camera class and whose `export` re-exports it. The game executes
  // identically (the appended code only reads bindings); only the module's export surface grows,
  // and only while this flag is on. Off by default, so the stateless serve contract and
  // `verify` are unaffected.
  // Probe composition below.
  const probeOn = probeArg === true || probeArg === 'true';
  const probe = probeOn ? buildProbe(root) : null;
  if (probe && probe.error) return { ok: false, dir: root, port, error: probe.error };

  // The dev-only job registry (null unless --jobs). It is handed to the /__jobs
  // branch only - the static path→file code below never sees it.
  const jobs = jobsOn ? createJobManager({ repoRoot: REPO_ROOT, sweep: opts.sweep !== false }) : null;

  const server = http.createServer((req, res) => {
    // A hostile Host header (`Host: :::`, `Host: [::1`) makes the WHATWG URL
    // parser throw synchronously in this listener; uncaught, that kills the
    // whole process (and, with --jobs, a running job via the exit handler).
    // It is a client error: answer 400 and keep serving (CR-01).
    let urlObj;
    try {
      urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: false, error: 'bad Host header' }));
      return;
    }
    let p;
    try {
      p = decodeURIComponent(urlObj.pathname);
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      res.end('bad path');
      return;
    }
    // A decoded NUL (%00) would make the fs calls below throw synchronously
    // and kill the process; reject it before any path or fs use (CR-01).
    if (p.includes('\0')) {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      res.end('bad path');
      return;
    }
    // Canonicalise the request path before it is used for any decision, so every
    // spelling that reaches the same file gets the same treatment (CR-01):
    // decode once (above), backslashes → '/', posix-normalise (collapses `./`,
    // `..`, `//`, and strips a trailing slash). `/phone/../index.html`,
    // `//index.html` and `/INDEX.HTML` all end up as `/index.html`-shaped paths.
    p = path.posix.normalize(p.replace(/\\/g, '/'));
    if (!p.startsWith('/')) p = '/' + p;
    // Directory spelling (`/`, `/index.html/`, `/./`) → that directory's index
    // document. A plain path → file mapping, not a rewrite of "the world": the
    // extension test below is what decides "this request is a document".
    const dirSpelling = p === '/' || p.endsWith('/');
    if (dirSpelling) p += 'index.html';

    // Picker index (Phase 21): intercepted BEFORE the viewer mounts - the
    // /__creation/ mount allowlist serves only active.json and
    // <pin>/features.geojson, so it would 404 this path otherwise. Read-only,
    // no-store, never CORS; works with or without --jobs.
    if (p === '/__creation/index.json') {
      // Read-only route: the picker only ever GETs it (IN-06).
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Allow: 'GET, HEAD' });
        res.end(JSON.stringify({ ok: false, error: 'method not allowed' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(creationIndex()));
      return;
    }

    // Viewer mounts (VIEW-05): two immutable static prefixes resolved
    // per-request from the normalized path. No pin state is kept here; the
    // viewer page reads the pointer itself.
    for (const [prefix, mountRoot] of VIEWER_MOUNTS) {
      // Bare mount (/__viewer, no trailing slash): redirect to the slash
      // form so relative assets resolve under the mount instead of the
      // build root. The query string is preserved (WR-02).
      if (p === prefix.slice(0, -1)) {
        res.writeHead(301, { Location: prefix + (urlObj.search || '') });
        res.end();
        return;
      }
      if (!p.startsWith(prefix)) continue;
      const rel = p.slice(prefix.length);
      const mountFile = path.resolve(mountRoot, rel);
      let mReal = mountRoot;
      try { mReal = fs.realpathSync.native(mountRoot); } catch { /* mount may not exist yet */ }
      let mountFileReal = mountFile;
      try { mountFileReal = fs.realpathSync.native(mountFile); } catch { /* path may not exist yet */ }
      const inMount = (x) => x === mReal || x.toLowerCase().startsWith(mReal.toLowerCase() + path.sep);
      if (!inMount(path.resolve(mountFile)) || (fs.existsSync(mountFile) && !inMount(mountFileReal))) { res.writeHead(403); res.end(); return; }
      // The extract mounts serve only the two contracted shapes (the pin
      // pointer and the active features file); every other file in the
      // extract tree (manifests, coverage notes, raw intermediates,
      // historical pins' extras) stays off the network (IN-07). The
      // creation-root preview mirrors that allowlist exactly.
      if ((prefix === '/__extract/' || prefix === '/__creation/') && rel !== 'active.json' && !/^[^/]+\/features\.geojson$/.test(rel)) {
        res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('404 ' + p); return;
      }
      fs.readFile(mountFile, (err, data) => {
        if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('404 ' + p); return; }
        res.writeHead(200, {
          'Content-Type': MIME[path.extname(mountFile)] || 'application/octet-stream',
          'Cache-Control': 'no-store',
        });
        res.end(data);
      });
      return;
    }

    // Dev-only job control plane (--jobs): intercepted AFTER the mounts and
    // BEFORE document resolution - /__jobs/<id> is extensionless, so the
    // document branch would otherwise treat it as a document request. The
    // manager always writes exactly one response and never falls through, and
    // the static mapping below never consults it.
    if (jobs && (p === '/__jobs' || p.startsWith('/__jobs/'))) {
      jobs.handle(req, res, p, urlObj);
      return;
    }

    // The *file* (not the spelling) decides what the request is. On a
    // case-insensitive FS (Windows/macOS) `/INDEX.HTML` reads the same on-disk
    // file, so containment + identity are checked against the realpath,
    // case-folded. Every document spelling — `/`, `/index.html`, `/./index.html`,
    // `//index.html`, `/INDEX.HTML` — resolves to the same `resolvedIndex` and
    // therefore hits the same whitelist check.
    const f = path.resolve(root, '.' + p);
    let rootReal = root;
    let fReal = f;
    try { rootReal = fs.realpathSync.native(root); } catch { /* root always exists here */ }
    try { fReal = fs.realpathSync.native(f); } catch { /* path may not exist yet */ }
    const rootNorm = path.resolve(rootReal);
    const withinRoot = (p2) => p2 === rootNorm || p2.toLowerCase().startsWith(rootNorm.toLowerCase() + path.sep);
    const resolvedIndex = path.resolve(indexPath);
    const isDoc = withinRoot(fReal) &&
      (fReal.toLowerCase() === resolvedIndex.toLowerCase() || dirSpelling || isDocumentPath(p));

    // Document request only: whitelist the world. Nothing is stored — the value
    // is validated and dropped; the bundle re-reads it from its own URL.
    if (isDoc) {
      const w = urlObj.searchParams.get('map');
      if (w !== null && !WORLDS_SET.has(w)) {
        res.writeHead(400, { 'Content-Type': 'text/plain' });
        res.end('bad world: ' + w);
        return;
      }
    }

    // Plain path → file. No rewriting of any kind. Non-document requests are
    // untouched by the whitelist above; the only containment guard is the root
    // prefix (string-resolved, and again against the realpath when the file exists).
    if (!withinRoot(f) || (fs.existsSync(f) && !withinRoot(fReal))) { res.writeHead(403); res.end(); return; }
    // Probe mode: the camera re-export module is composed on demand from the served entry.
    if (probe && p === PROBE_URL) {
      res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' });
      res.end(probe.module);
      return;
    }
    // Probe mode: the entry module is served from memory (deployed bytes + camera re-export).
    if (probe && fs.existsSync(f) && fReal.toLowerCase() === probe.entry.toLowerCase()) {
      res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' });
      res.end(probe.source);
      return;
    }
    fs.readFile(f, (err, data) => {
      if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('404 ' + p); return; }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(f)] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      res.end(data);
    });
  });

  return new Promise((resolve) => {
    // --jobs owns child processes: kill them on server close and on process
    // exit (a Ctrl+C must not orphan a running verb). The exit listener exists
    // only while jobs are on and is removed when the server closes OR when the
    // listen fails: on EADDRINUSE no 'close' is ever emitted, so the error
    // branch must clean up too or every retry leaks a listener (IN-05).
    let onExit = null;
    server.once('error', (e) => {
      if (!server.listening && onExit) process.removeListener('exit', onExit);
      resolve({ ok: false, dir: root, port, error: `cannot listen on port ${port}: ${e.code}` });
    });
    if (jobsOn) {
      onExit = () => jobs.shutdown();
      process.on('exit', onExit);
      server.once('close', () => {
        jobs.shutdown();
        if (onExit) process.removeListener('exit', onExit);
      });
    }
    server.listen(port, host, () => {
      const addr = server.address() || {};
      const boundHost = addr.address || host || 'localhost';
      const startup = {
        ok: true, serving: true, dir: root, port,
        host: boundHost,
        url: `http://${boundHost === '::' || boundHost === '0.0.0.0' ? 'localhost' : boundHost}:${port}/`,
      };
      // Dev-only control plane: new opt-in output only; every existing key
      // keeps its order and value, and the key is absent when --jobs is off.
      if (jobsOn) startup.jobs = { enabled: true, route: '/__jobs' };
      // Hand the listening http.Server to programmatic callers (serve-contract
      // needs to close it). Non-enumerable so the `toolkit serve` startup JSON is
      // byte-identical to before.
      Object.defineProperty(startup, 'server', { value: server, enumerable: false });
      // Probe mode: the served entry and the payload its capture hook needs. Enumerable, so the
      // `toolkit serve --probe` startup object tells the caller exactly which bindings the
      // bundle resolved and where the hook lives.
      if (probe) Object.defineProperty(startup, 'probe', { value: probe, enumerable: true });
      resolve(startup);
    });
  });
}

module.exports = { serve, latestBuild, isDocumentPath, creationIndex, orderIndexPins, compareIndexPins };
