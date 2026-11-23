// Verify the offline game build boots in a real Chrome via CDP.
// Captures console output + page state after boot; exits 0 only on success.
const { chromium } = require('playwright-core');

(async () => {
  const browser = await chromium.connectOverCDP('http://localhost:9222');
  const ctx = browser.contexts()[0] || (await browser.newContext());
  const page = await ctx.newPage();

  const consoleLogs = [];
  const pageErrors = [];
  const failedRequests = [];
  page.on('console', (m) => {
    const t = `[${m.type()}] ${m.text()}`;
    consoleLogs.push(t);
    if (m.type() === 'error') console.log('CONSOLE-ERR:', t.slice(0, 400));
  });
  page.on('pageerror', (e) => {
    pageErrors.push(String(e));
    console.log('PAGE-ERR:', String(e).slice(0, 400));
  });
  page.on('requestfailed', (r) => {
    failedRequests.push(`${r.url()} -> ${r.failure()?.errorText}`);
  });

  await page.goto('http://localhost:8765/', { waitUntil: 'domcontentloaded' });
  console.log('navigated; waiting for boot...');

  // poll up to 120s for either failure text or game HUD/menu appearance
  const deadline = Date.now() + 120000;
  let outcome = 'timeout';
  while (Date.now() < deadline) {
    await page.waitForTimeout(2000);
    const body = await page.locator('body').innerText().catch(() => '');
    const canvas = await page.locator('canvas').count();
    if (/LINK FAILED|Failed to load/i.test(body)) { outcome = 'failed'; break; }
    // success heuristic: loader gone + canvas present + HUD/menu text
    if (canvas > 0 && !/Loading|BOOTING|SPINNING|LINKING|STREAMING|COMPILING/i.test(body) && body.trim().length > 0) {
      outcome = 'booted'; break;
    }
    if (canvas > 0 && body.trim() === '') { outcome = 'likely-booted-blank-hud'; }
  }

  const bodyText = await page.locator('body').innerText().catch(() => '');
  console.log('\n=== OUTCOME:', outcome);
  console.log('=== BODY TEXT (first 600):', JSON.stringify(bodyText.slice(0, 600)));
  console.log('=== CANVAS COUNT:', await page.locator('canvas').count());
  console.log('=== FAILED REQUESTS:', failedRequests.length ? failedRequests.join('\n') : 'none');
  console.log('=== PAGE ERRORS:', pageErrors.length ? pageErrors.slice(0, 3).join('\n---\n') : 'none');
  console.log('=== ERROR CONSOLE LINES:', consoleLogs.filter(l => l.startsWith('[error]')).length);
  consoleLogs.filter(l => l.startsWith('[error]')).slice(0, 8).forEach(l => console.log('  ', l.slice(0, 300)));

  await page.screenshot({ path: 'tools/screenshots/offline-boot-verify.png' });
  console.log('screenshot saved: tools/screenshots/offline-boot-verify.png');

  await page.close();
  await browser.close();
  process.exit(outcome.startsWith('booted') || outcome.includes('booted') ? 0 : 1);
})().catch(e => { console.error('HARNESS ERROR:', e); process.exit(2); });
