// Negative self-check for the title gate (VER-01): a copy of the build with a
// leaking map.json preload AND an early canvas must FAIL `--scenario title`,
// while the untouched control build PASSes in the same run. Owns no fixture:
// it copies builds/ampang → builds/verify-neg-title (gitignored) and never
// mutates the source build.
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const { verify } = require('../toolkit/lib/verify.js');

const SRC = path.join('builds', 'ampang');
const NEG = path.join('builds', 'verify-neg-title');
const NEG_AUDIO = path.join('builds', 'verify-neg-title-audio');

function copyDir(from, to) {
  fs.rmSync(to, { recursive: true, force: true });
  fs.cpSync(from, to, { recursive: true });
}

function corrupt(file) {
  let html = fs.readFileSync(file, 'utf8');
  if (!html.includes('<head>')) {
    throw new Error('fixture source has no <head> to anchor the leak');
  }
  // A head preload is exactly the kind of "start loading the city early" leak a
  // site author adds for perceived speed: it fires before the pick gate.
  html = html.replace(
    '<head>',
    '<head>\n    <link rel="preload" as="fetch" href="/maps/ampang/map.json" crossorigin>',
  );
  // The shell has no </body>; the canvas leak goes after the boot script instead.
  if (html.includes('</body>')) {
    html = html.replace(
      '</body>',
      '<script>window.__negCanvas=document.createElement("canvas");document.body.appendChild(window.__negCanvas)</script>\n  </body>',
    );
  } else {
    const anchor = '</script>';
    const at = html.lastIndexOf(anchor);
    if (at === -1) throw new Error('fixture source has no script to anchor the canvas leak');
    html = html.slice(0, at + anchor.length) +
      '\n  <script>window.__negCanvas=document.createElement("canvas");document.body.appendChild(window.__negCanvas)</script>' +
      html.slice(at + anchor.length);
  }
  fs.writeFileSync(file, html);
}

function corruptAudio(file) {
  let html = fs.readFileSync(file, 'utf8');
  if (!html.includes('<head>')) throw new Error('fixture source has no <head> to anchor the audio leak');
  // D-12: the engine config is fetched at bundle module-eval when any world is
  // picked; preloading it in the shell is precisely the "audio before the pick"
  // leak the seventh marker exists for.
  html = html.replace('<head>', '<head>\n    <link rel="preload" as="fetch" href="/audio/engine/v8.json" crossorigin>');
  fs.writeFileSync(file, html);
}

(async () => {
  if (!fs.existsSync(SRC)) {
    console.error(`HARNESS ERROR: prerequisite ${SRC} is missing — deploy it first (node toolkit/index.js deploy mods/ampang builds/ampang --map ampang)`);
    process.exit(2);
  }
  copyDir(SRC, NEG);
  corrupt(path.join(NEG, 'index.html'));
  copyDir(SRC, NEG_AUDIO);
  corruptAudio(path.join(NEG_AUDIO, 'index.html'));

  const cases = [];
  const control = await verify(SRC, { scenario: 'title' });
  cases.push({
    case: 'control',
    build: SRC,
    verdict: control.verdict,
    markers: control.markers,
    errors: control.errors,
  });
  const leaked = await verify(NEG, { scenario: 'title' });
  cases.push({
    case: 'leaked',
    build: NEG,
    verdict: leaked.verdict,
    markers: leaked.markers,
    errors: leaked.errors,
  });
  const leakedAudio = await verify(NEG_AUDIO, { scenario: 'title' });
  cases.push({
    case: 'leaked-audio',
    build: NEG_AUDIO,
    verdict: leakedAudio.verdict,
    markers: leakedAudio.markers,
    errors: leakedAudio.errors,
  });

  const assertions = [];
  const check = (name, holds, detail) => assertions.push({ name, holds: !!holds, detail });
  check('control PASS', control.verdict === 'PASS', `verdict=${control.verdict}`);
  check('control ok', control.ok === true, `ok=${control.ok}`);
  check('leaked FAIL', leaked.verdict === 'FAIL', `verdict=${leaked.verdict}`);
  check('leaked !ok', leaked.ok === false, `ok=${leaked.ok}`);
  check('leaked noMapBeforePick === false', leaked.markers && leaked.markers.noMapBeforePick === false,
    `noMapBeforePick=${leaked.markers && leaked.markers.noMapBeforePick}`);
  check('leaked noCanvasBeforePick === false', leaked.markers && leaked.markers.noCanvasBeforePick === false,
    `noCanvasBeforePick=${leaked.markers && leaked.markers.noCanvasBeforePick}`);
  check('leaked error cites noMapBeforePick',
    Array.isArray(leaked.errors) && leaked.errors.some((e) => String(e).startsWith('marker failed: noMapBeforePick')),
    JSON.stringify((leaked.errors || []).filter((e) => /noMapBeforePick/.test(e))));
  check('leaked-audio FAIL', leakedAudio.verdict === 'FAIL', `verdict=${leakedAudio.verdict}`);
  check('leaked-audio noAudioBeforePick === false', leakedAudio.markers && leakedAudio.markers.noAudioBeforePick === false,
    `noAudioBeforePick=${leakedAudio.markers && leakedAudio.markers.noAudioBeforePick}`);
  check('leaked-audio error cites noAudioBeforePick',
    Array.isArray(leakedAudio.errors) && leakedAudio.errors.some((e) => String(e).startsWith('marker failed: noAudioBeforePick')),
    JSON.stringify((leakedAudio.errors || []).filter((e) => /noAudioBeforePick/.test(e))));

  const failed = assertions.filter((a) => !a.holds);
  const out = {
    gate: 'title',
    positives: { control: control.verdict, leaked: leaked.verdict, leakedAudio: leakedAudio.verdict },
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
