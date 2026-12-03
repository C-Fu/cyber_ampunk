// Negative self-checks for the selection gate (VER-02, BOOT-04). Six runs on
// copies under gitignored builds/ — never on builds/ampang itself:
//   control          clean build           → PASS
//   double-import    a second, distinct-URL bundle import → FAIL on singleBundleRequest
//   same-url-reimport  two requests to the IDENTICAL bundle URL (CR-01: the
//                    deduped collector used to collapse them and PASS) → FAIL
//   reload           a same-pathname location.reload() after the pick (WR-02:
//                    invisible to the URL filter) → FAIL on noRenavigation
//   silent-audio     audio node creation thrown away → FAIL on audioNodesCreated
//                    (map/audio-boot must still succeed, so the failure is attributable)
//   swapped-worlds   maps/ampang holds the metro map → FAIL on mapNameMatches
//                    while the path still resolves.
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const { verify } = require('../toolkit/lib/verify.js');

const SRC = path.join('builds', 'ampang');
const CASES = {
  // Injected before the shell's boot loader runs (two modules => two bundle fetches).
  'double-import': path.join('builds', 'verify-neg-double-import'),
  // CR-01: two requests to the IDENTICAL bundle URL (no distinct URL at all). The
  // deduped collector collapses them to one entry and the OLD marker PASSed; the
  // raw execution count must now fail it.
  'same-url-reimport': path.join('builds', 'verify-neg-same-url'),
  // WR-02: a same-pathname reload after the pick (invisible to the URL filter).
  'reload': path.join('builds', 'verify-neg-reload'),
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
//    world pick ALSO dispatches two independent module imports of the same pinned
//    entry (a click listener registered before one on `button.intro-button`) —
//    one at the EXACT same URL as the boot import (CR-01: the same-URL re-import
//    the old URL-deduped collector collapsed to one entry) and one cache-busted
//    (?reimport) as a distinct URL. Both are second bundle executions; the raw
//    request counter the gate now reads must see more than one.
function makeDoubleImport(file, entry) {
  const html = fs.readFileSync(file, 'utf8');
  const driver = `<script>
  (function () {
    document.addEventListener('click', function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest('button.intro-button[data-world]') : null;
      if (!b) return;
      // (a) CR-01 case: two network REQUESTS to the IDENTICAL entry URL. A plain
      // second \`import()\` of the same specifier is folded by the browser module
      // map into one fetch, so the "same URL counted twice" defect is reproduced
      // deterministically with two \`fetch()\`es of the exact bundle URL (e.g. a
      // duplicate modulepreload/preload next to the import). Both are requests for
      // the hashed entry; URL-dedup folded them to one and the old marker PASSed.
      fetch(${JSON.stringify(entry)}).catch(function () {});
      fetch(${JSON.stringify(entry)}).catch(function () {});
      // (b) distinct-URL case: the pre-existing cache-busted import, kept so the
      // suite also proves a genuinely new URL counts as a second bundle fetch.
      var rebust = document.createElement('script');
      rebust.type = 'module';
      rebust.textContent = 'import(' + JSON.stringify(${JSON.stringify(entry)} + '?reimport') + ');';
      document.body.appendChild(rebust);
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

// 1b. CR-01 exact regression: on the pick, request the IDENTICAL bundle URL twice
//    (no cache-buster, no distinct URL). The browser module map folds a repeat
//    import() into one fetch, so this uses two fetch()es of the exact hashed entry
//    — two real network requests to one URL. The old URL-deduped collector saw a
//    single distinct URL and PASSed; the raw execution count must now FAIL.
function makeSameUrlReimport(file, entry) {
  const html = fs.readFileSync(file, 'utf8');
  const driver = `<script>
  (function () {
    document.addEventListener('click', function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest('button.intro-button[data-world]') : null;
      if (!b) return;
      fetch(${JSON.stringify(entry)}).catch(function () {});
      fetch(${JSON.stringify(entry)}).catch(function () {});
    }, true);
  })();
</script>`;
  const at = html.lastIndexOf('</script>');
  if (at === -1) throw new Error('same-url fixture: no script to anchor the driver');
  const cut = at + '</script>'.length;
  fs.writeFileSync(file, html.slice(0, cut) + '\n' + driver + html.slice(cut));
}

// 1c. WR-02 exact regression: a same-pathname reload after the pick. `location
//    .reload()` keeps the URL, so no `realNavigation` (URL change) fires — the
//    reload is invisible to the URL filter. The fix reads Navigation Timing
//    `type === 'reload'`. Reload a beat after the click so the shell's own pick
//    handler (replaceState + import) runs first, exactly the "player picked, then
//    the page reloaded" regression.
function makeReload(file) {
  const html = fs.readFileSync(file, 'utf8');
  const driver = `<script>
  (function () {
    document.addEventListener('click', function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest('button.intro-button[data-world]') : null;
      if (!b) return;
      setTimeout(function () { try { location.reload(); } catch (e) {} }, 700);
    }, true);
  })();
</script>`;
  const at = html.lastIndexOf('</script>');
  if (at === -1) throw new Error('reload fixture: no script to anchor the driver');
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
  copyDir(SRC, CASES['same-url-reimport']);
  makeSameUrlReimport(path.join(CASES['same-url-reimport'], 'index.html'), entry);
  copyDir(SRC, CASES['reload']);
  makeReload(path.join(CASES['reload'], 'index.html'));
  copyDir(SRC, CASES['silent-audio']);
  makeSilentAudio(path.join(CASES['silent-audio'], 'index.html'));
  copyDir(SRC, CASES['swapped-worlds']);
  makeSwappedWorlds(CASES['swapped-worlds']);

  const run = async (dir) => verify(dir, { scenario: 'select', mapName: 'ampang' });
  const control = await run(SRC);
  const doubleImport = await run(CASES['double-import']);
  const sameUrl = await run(CASES['same-url-reimport']);
  const reload = await run(CASES['reload']);
  const silentAudio = await run(CASES['silent-audio']);
  const swapped = await run(CASES['swapped-worlds']);

  const cases = [
    { case: 'control', build: SRC, verdict: control.verdict, markers: control.markers, errors: control.errors },
    { case: 'double-import', build: CASES['double-import'], verdict: doubleImport.verdict, markers: doubleImport.markers, errors: doubleImport.errors, bundleFetchCount: doubleImport.probe && doubleImport.probe.bundleFetchCount, bundleRequests: doubleImport.probe && doubleImport.probe.bundleRequests },
    { case: 'same-url-reimport', build: CASES['same-url-reimport'], verdict: sameUrl.verdict, markers: sameUrl.markers, errors: sameUrl.errors, bundleFetchCount: sameUrl.probe && sameUrl.probe.bundleFetchCount, bundleRequests: sameUrl.probe && sameUrl.probe.bundleRequests },
    { case: 'reload', build: CASES['reload'], verdict: reload.verdict, markers: reload.markers, errors: reload.errors, documentReloaded: reload.probe && reload.probe.documentReloaded, navigationsAfterDocument: reload.probe && reload.probe.navigationsAfterDocument },
    { case: 'silent-audio', build: CASES['silent-audio'], verdict: silentAudio.verdict, markers: silentAudio.markers, errors: silentAudio.errors, audioNodeCounts: silentAudio.probe && silentAudio.probe.audioNodeCounts },
    { case: 'swapped-worlds', build: CASES['swapped-worlds'], verdict: swapped.verdict, markers: swapped.markers, errors: swapped.errors, observedMapName: swapped.observedMapName, declaredMapName: swapped.declaredMapName },
  ];

  const assertions = [];
  const check = (name, holds, detail) => assertions.push({ name, holds: !!holds, detail });
  check('control PASS', control.verdict === 'PASS', `verdict=${control.verdict}`);
  check('double-import FAIL', doubleImport.verdict === 'FAIL', `verdict=${doubleImport.verdict}`);
  check('double-import singleBundleRequest === false', doubleImport.markers.singleBundleRequest === false,
    `singleBundleRequest=${doubleImport.markers.singleBundleRequest} fetchCount=${doubleImport.probe && doubleImport.probe.bundleFetchCount} requests=${JSON.stringify(doubleImport.probe && doubleImport.probe.bundleRequests)}`);
  // CR-01: the same-URL repeats must be COUNTED as executions, not collapsed to
  // distinct URLs — the raw counter is the thing that made this marker fail.
  check('double-import bundleFetchCount >= 2 (same-URL repeats counted)',
    typeof (doubleImport.probe && doubleImport.probe.bundleFetchCount) === 'number' && doubleImport.probe.bundleFetchCount >= 2,
    `fetchCount=${doubleImport.probe && doubleImport.probe.bundleFetchCount}`);
  // CR-01 exact regression: two requests to the IDENTICAL URL. Distinct-URL list
  // must stay length 1 (they are one URL); only the raw count exposes the repeat.
  check('same-url-reimport FAIL', sameUrl.verdict === 'FAIL', `verdict=${sameUrl.verdict}`);
  check('same-url-reimport singleBundleRequest === false', sameUrl.markers.singleBundleRequest === false,
    `singleBundleRequest=${sameUrl.markers.singleBundleRequest} fetchCount=${sameUrl.probe && sameUrl.probe.bundleFetchCount} distinctUrls=${JSON.stringify(sameUrl.probe && sameUrl.probe.bundleRequests)}`);
  check('same-url-reimport bundleFetchCount >= 2', (sameUrl.probe && sameUrl.probe.bundleFetchCount) >= 2,
    `fetchCount=${sameUrl.probe && sameUrl.probe.bundleFetchCount}`);
  // WR-02: a same-pathname reload must FAIL noRenavigation (and the document must
  // report a reload) even though the URL never changed.
  check('reload noRenavigation === false', reload.markers.noRenavigation === false,
    `noRenavigation=${reload.markers.noRenavigation} documentReloaded=${reload.probe && reload.probe.documentReloaded} navigationsAfterDocument=${reload.probe && reload.probe.navigationsAfterDocument}`);
  check('reload documentReloaded === true', reload.probe && reload.probe.documentReloaded === true,
    `documentReloaded=${reload.probe && reload.probe.documentReloaded}`);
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
      'same-url-reimport': sameUrl.verdict,
      reload: reload.verdict,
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
