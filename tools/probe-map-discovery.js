// Runtime map-discovery probe: boot the game via CDP and log every request under
// /maps/ and /models/game/city/ — proves which map files the game actually fetches.
//
// Prerequisites (documented in INSTALL.md):
//   1. Serve the target directory:  node tools/serve.mjs <dir> 8765   (default: captures/live on :8765)
//   2. Chrome with CDP:             chrome --remote-debugging-port=9222 --user-data-dir=<fresh temp profile>
//
// Usage: node tools/probe-map-discovery.js [--url http://localhost:8765/] [--out experiments/map-discovery/network-log.txt]
// Exit codes: 0 = booted + log written, 1 = boot failure, 2 = harness error.
const { chromium } = require('playwright-core');
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');

function arg(name, def) {
  const i = process.argv.indexOf(name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const URL_ARG = arg('--url', 'http://localhost:8765/');
const OUT = arg('--out', 'experiments/map-discovery/network-log.txt');
const FILTERS = ['/maps/', '/models/game/city/'];
const EXPECTED = [
  '/maps/metro/map.json',
  '/maps/metro/landuse.webp',
  '/maps/metro/minimap.webp',
  '/models/game/city/kit.glb',
  '/models/game/city/kit.json',
  '/models/game/city/plaster_color.ktx2',
  '/models/game/city/plaster_normal.ktx2',
  '/models/game/city/plaster_orm.ktx2',
];

(async () => {
  const browser = await chromium.connectOverCDP('http://localhost:9222');
  const ctx = browser.contexts()[0] || (await browser.newContext());
  const page = await ctx.newPage();

  const requests = [];
  page.on('request', (r) => {
    const url = r.url();
    if (FILTERS.some((f) => url.includes(f))) requests.push(`${url} [requested]`);
  });
  page.on('response', (r) => {
    const url = r.url();
    if (FILTERS.some((f) => url.includes(f))) {
      const i = requests.findIndex((line) => line.startsWith(url));
      const status = `[${r.status()}]`;
      if (i === -1) requests.push(`${url} ${status}`);
      else requests[i] = `${url} ${status}`;
    }
  });

  await page.goto(URL_ARG, { waitUntil: 'domcontentloaded' });
  console.log('navigated; waiting for boot...');

  const deadline = Date.now() + 120000;
  let outcome = 'timeout';
  while (Date.now() < deadline) {
    await page.waitForTimeout(2000);
    const body = await page.locator('body').innerText().catch(() => '');
    const canvas = await page.locator('canvas').count();
    if (/LINK FAILED|Failed to load/i.test(body)) { outcome = 'failed'; break; }
    if (canvas > 0 && !/Loading|BOOTING|SPINNING|LINKING|STREAMING|COMPILING/i.test(body) && body.trim().length > 0) {
      outcome = 'booted'; break;
    }
  }

  const fetched = requests.map((l) => l.split(' ')[0].replace(URL_ARG, '/'));
  const expectedFound = EXPECTED.filter((e) => fetched.some((u) => u.endsWith(e)));
  const unexpected = fetched.filter((u) => !EXPECTED.some((e) => u.endsWith(e)));

  const lines = [
    `# Map discovery network probe`,
    `date: ${new Date().toISOString()}`,
    `url: ${URL_ARG}`,
    `outcome: ${outcome}`,
    ``,
    `## Requests under /maps/ and /models/game/city/`,
    ...requests.map((l) => l.replace(URL_ARG, '/')),
    ``,
    `## Expected set check`,
    `expected fetched: ${expectedFound.length}/${EXPECTED.length}`,
    ...EXPECTED.map((e) => `  ${fetched.some((u) => u.endsWith(e)) ? '✓' : '✗'} ${e}`),
    ...(unexpected.length ? [`unexpected fetches:`, ...unexpected.map((u) => `  ? ${u}`)] : []),
  ];
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, lines.join('\n') + '\n');
  console.log(`outcome: ${outcome}; ${expectedFound.length}/${EXPECTED.length} expected files fetched; log: ${OUT}`);

  await page.close();
  await browser.close();
  process.exit(outcome === 'booted' ? 0 : 1);
})().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
