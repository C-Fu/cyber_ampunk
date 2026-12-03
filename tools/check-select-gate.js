// Negative self-checks for the selection gate (VER-02, BOOT-04). Four runs on
// copies under gitignored builds/ — never on builds/ampang itself:
//   control        clean build           → PASS
//   double-import  a second bundle import → FAIL on singleBundleRequest
//   silent-audio   audio node creation thrown away → FAIL on audioNodesCreated
//                  (map/audio-boot must still succeed, so the failure is attributable)
//   swapped-worlds maps/ampang holds the metro map → FAIL on mapNameMatches
//                  while the path still resolves.
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const { verify } = require('../toolkit/lib/verify.js');

const SRC = path.join('builds', 'ampang');
const CASES = {
  // Injected before the shell's boot loader runs (two modules => two bundle fetches).
  'double-import': path.join('builds', 'verify-neg-double-import'),
  'silent-audio': path.join('builds', 'verify-neg-silent-audio'),
  // The ampang URL serves a tree whose map.json declares a different world:
  // the path resolves, the content is not the requested world.
  'swapped-worlds': path.join('builds', 'verify-neg-swapped'),
};

function copyDir(from, to) {
  fs.rmSync(to, { recursive: true, force: true });
  fs.cpSync(from, to, { recursive: true });
}

// 1. Import-once is bypassed: the real boot loader stays untouched, and every
//    world pick ALSO dispatches a second, independent module import of the same
//    pinned entry (a click listener registered before one on `button.intro-
//    button`). That is the "import again on the pick" failure import-once exists
//    to prevent, and it is a second bundle request in the same task.
function makeDoubleImport(file, entry) {
  const html = fs.readFileSync(file, 'utf8');
  const driver = `<script>
  (function () {
    document.addEventListener('click', function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest('button.intro-button[data-world]') : null;
      if (!b) return;
      var el = document.createElement('script');
      el.type = 'module';
      // A second import of the same specifier is deduped by the module map; the
      // "import again" failure a build regresses into is a genuinely new module
      // request, so the fixture asks for the same entry under a fresh URL. It is
      // still the bundle: the gate counts bundle requests, not module instances.
      el.textContent = 'import(' + JSON.stringify(${JSON.stringify(entry)} + '?reimport') + ');';
      document.body.appendChild(el);
    }, true);
  })();
</script>`;
  // The shell page ends with the boot-loader <script> (no </body>): a late
  // classic script still runs before the user can click, and its capture-phase
  // listener fires before the shell's own pick handler.
  const at = html.lastIndexOf('</script>');
  if (at === -1) throw new Error('double-import fixture: no script to anchor the driver');
  const cut = at + '</script>'.length;
  fs.writeFileSync(file, html.slice(0, cut) + '\n' + driver + html.slice(cut));
}

// 2. Audio node creation is made impossible (throws on construction). The bundle's
//    engine-audio path must be the only thing this breaks; the world still loads.
function makeSilentAudio(file) {
  const stub = `<script>
  (function () {
    try {
      var P = (window.AudioContext || window.webkitAudioContext).prototype;
      ['createBufferSource', 'createOscillator', 'createConstantSource'].forEach(function (k) { P[k] = function () { throw new Error('neg: audio node creation disabled'); }; });
    } catch (e) {}
    try {
      var AW = window.AudioWorkletNode;
      if (AW) { window.AudioWorkletNode = function () { throw new Error('neg: worklet node disabled'); }; window.AudioWorkletNode.prototype = AW.prototype; }
    } catch (e) {}
  })();
</script>`;
  const html = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, html.replace('<head>', '<head>\n' + stub));
}

// 3. The ampang URL resolves to a tree whose map.json declares another world: the
//    path matches, the content does not. (builds/ampang's maps/metro is itself an
//    Ampang copy that declares name "ampang", so a plain directory swap would be
//    a no-op — the declaration is what the name marker reads.)
function makeSwappedWorlds(dir) {
  const file = path.join(dir, 'maps', 'ampang', 'map.json');
  const map = JSON.parse(fs.readFileSync(file, 'utf8'));
  map.name = 'metro';
  fs.writeFileSync(file, JSON.stringify(map, null, 2) + '\n');
}

(async () => {
  if (!fs.existsSync(SRC)) {
    console.error(`HARNESS ERROR: prerequisite ${SRC} is missing — deploy it first (node toolkit/index.js deploy mods/ampang builds/ampang --map ampang)`);
    process.exit(2);
  }
  const entry = (fs.readFileSync(path.join(SRC, 'index.html'), 'utf8').match(/data-entry="([^"]+)"/) || [])[1];
  if (!entry) throw new Error('builds/ampang/index.html has no data-entry');

  copyDir(SRC, CASES['double-import']);
  makeDoubleImport(path.join(CASES['double-import'], 'index.html'), entry);
  copyDir(SRC, CASES['silent-audio']);
  makeSilentAudio(path.join(CASES['silent-audio'], 'index.html'));
  copyDir(SRC, CASES['swapped-worlds']);
  makeSwappedWorlds(CASES['swapped-worlds']);

  const run = async (dir) => verify(dir, { scenario: 'select', mapName: 'ampang' });
  const control = await run(SRC);
  const doubleImport = await run(CASES['double-import']);
  const silentAudio = await run(CASES['silent-audio']);
  const swapped = await run(CASES['swapped-worlds']);

  const cases = [
    { case: 'control', build: SRC, verdict: control.verdict, markers: control.markers, errors: control.errors },
    { case: 'double-import', build: CASES['double-import'], verdict: doubleImport.verdict, markers: doubleImport.markers, errors: doubleImport.errors, bundleRequests: doubleImport.probe && doubleImport.probe.bundleRequests },
    { case: 'silent-audio', build: CASES['silent-audio'], verdict: silentAudio.verdict, markers: silentAudio.markers, errors: silentAudio.errors, audioNodeCounts: silentAudio.probe && silentAudio.probe.audioNodeCounts },
    { case: 'swapped-worlds', build: CASES['swapped-worlds'], verdict: swapped.verdict, markers: swapped.markers, errors: swapped.errors, observedMapName: swapped.observedMapName, declaredMapName: swapped.declaredMapName },
  ];

  const assertions = [];
  const check = (name, holds, detail) => assertions.push({ name, holds: !!holds, detail });
  check('control PASS', control.verdict === 'PASS', `verdict=${control.verdict}`);
  check('double-import FAIL', doubleImport.verdict === 'FAIL', `verdict=${doubleImport.verdict}`);
  check('double-import singleBundleRequest === false', doubleImport.markers.singleBundleRequest === false,
    `singleBundleRequest=${doubleImport.markers.singleBundleRequest} requests=${JSON.stringify(doubleImport.probe && doubleImport.probe.bundleRequests)}`);
  check('silent-audio FAIL', silentAudio.verdict === 'FAIL', `verdict=${silentAudio.verdict}`);
  check('silent-audio audioNodesCreated === false', silentAudio.markers.audioNodesCreated === false,
    `audioNodesCreated=${silentAudio.markers.audioNodesCreated} counts=${JSON.stringify(silentAudio.probe && silentAudio.probe.audioNodeCounts)}`);
  check('silent-audio mapPathMatches === true (failure attributable to audio)', silentAudio.markers.mapPathMatches === true,
    `mapPathMatches=${silentAudio.markers.mapPathMatches}`);
  check('swapped-worlds FAIL', swapped.verdict === 'FAIL', `verdict=${swapped.verdict}`);
  check('swapped-worlds mapPathMatches === true', swapped.markers.mapPathMatches === true, `mapPathMatches=${swapped.markers.mapPathMatches}`);
  check('swapped-worlds mapNameMatches === false', swapped.markers.mapNameMatches === false,
    `mapNameMatches=${swapped.markers.mapNameMatches} body=${JSON.stringify(swapped.observedMapName)}`);

  const failed = assertions.filter((a) => !a.holds);
  const out = {
    gate: 'select',
    positives: {
      control: control.verdict,
      'double-import': doubleImport.verdict,
      'silent-audio': silentAudio.verdict,
      'swapped-worlds': swapped.verdict,
    },
    cases,
    assertions,
  };
  console.log(JSON.stringify(out, null, 2));
  if (failed.length) {
    console.error(`NEGATIVE CHECK FAILED: ${failed.map((a) => `${a.name} (${a.detail})`).join('; ')}`);
    process.exit(1);
  }
  process.exit(0);
})().catch((e) => {
  console.error('HARNESS ERROR:', e);
  process.exit(2);
});
