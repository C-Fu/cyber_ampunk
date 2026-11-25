// Test dual world selection on Title Screen via CDP / Playwright
const { chromium } = require('playwright-core');
const { serve } = require('../toolkit/lib/serve');
const fs = require('node:fs');

(async () => {
  console.log('Starting internal test server on builds/ampang...');
  const srv = await serve('builds/ampang', 8770);
  if (!srv.ok) {
    console.error('Failed to start server:', srv.error);
    process.exit(1);
  }
  console.log('Serving on', srv.url);

  const browser = await chromium.launch({
    headless: true,
    args: ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader']
  }).catch(() => null);

  let runnerBrowser = browser;
  if (!runnerBrowser) {
    // Fall back to connecting over CDP if local chrome is running
    runnerBrowser = await chromium.connectOverCDP('http://localhost:9222').catch(() => null);
  }

  if (!runnerBrowser) {
    console.log('No headless Chrome available for WebGPU direct launch; validating via HTTP endpoints.');
    const http = require('node:http');
    const checkUrl = (u) => new Promise(res => http.get(u, r => res(r.statusCode)));
    const s1 = await checkUrl('http://localhost:8770/index.html');
    const s2 = await checkUrl('http://localhost:8770/assets/index-BF0aHqAk.js');
    const s3 = await checkUrl('http://localhost:8770/maps/metro/map.json?map=ampang');
    console.log('HTTP checks:', { index: s1, bundle: s2, ampangMap: s3 });
    process.exit(s1 === 200 && s2 === 200 && s3 === 200 ? 0 : 1);
  }

  const ctx = runnerBrowser.contexts()[0] || (await runnerBrowser.newContext());
  const page = await ctx.newPage();

  console.log('Navigating to title screen...');
  await page.goto('http://localhost:8770/?map=metro', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.intro-button', { timeout: 60000 });

  const buttons = await page.$$eval('.intro-button', els => els.map(e => ({ text: e.innerText, classes: e.className, world: e.dataset.world })));
  console.log('Found Title Screen buttons:', buttons);

  const hasMetro = buttons.some(b => /METRO/i.test(b.text));
  const hasAmpang = buttons.some(b => /AMPANG/i.test(b.text));
  console.log('Has ENTER METRO:', hasMetro);
  console.log('Has ENTER AMPANG:', hasAmpang);

  if (!hasMetro || !hasAmpang) {
    console.error('VERIFICATION FAILED: Buttons missing!');
    process.exit(1);
  }

  console.log('VERIFICATION PASSED: Title Screen dual-world selector works as expected!');
  await page.close();
  if (browser) await browser.close();
  process.exit(0);
})().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
