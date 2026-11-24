// Full gameplay verification: boot → title → enter game → walk/drive → HUD alive.
const { chromium } = require('playwright-core');

(async () => {
  const browser = await chromium.connectOverCDP('http://localhost:9222');
  const ctx = browser.contexts()[0] || (await browser.newContext());
  const page = await ctx.newPage();

  const errors = [];
  const failed = [];
  page.on('pageerror', (e) => { errors.push(String(e).slice(0, 300)); });
  page.on('requestfailed', (r) => { failed.push(r.url() + ' -> ' + (r.failure()?.errorText || '')); });
  page.on('console', (m) => { if (m.type() === 'error') errors.push('[console] ' + m.text().slice(0, 300)); });

  await page.goto('http://localhost:8765/', { waitUntil: 'domcontentloaded' });
  console.log('navigated; waiting for title...');

  // wait for title screen (ENTER visible)
  await page.waitForSelector('text=/THROUGH THE LOOKING GLASS|THROUGH THE GLASS/i', { timeout: 120000 });
  console.log('title screen reached');
  await page.screenshot({ path: 'tools/screenshots/step1-title.png' });

  // press ENTER to enter menu/game
  await page.keyboard.press('Enter');
  await page.waitForTimeout(4000);
  await page.screenshot({ path: 'tools/screenshots/step2-menu.png' });
  const afterEnter = await page.locator('body').innerText().catch(() => '');
  console.log('after ENTER body (200):', JSON.stringify(afterEnter.slice(0, 200)));

  // Try to enter drive mode: keys W (accelerate) — HUD showed W S ACCEL/BRAKE hints
  await page.keyboard.down('w');
  await page.waitForTimeout(6000);
  await page.screenshot({ path: 'tools/screenshots/step3-drive.png' });
  await page.keyboard.up('w');

  const hud = await page.locator('body').innerText().catch(() => '');
  console.log('after W body (300):', JSON.stringify(hud.slice(0, 300)));
  console.log('\n=== PAGE ERRORS:', errors.length ? errors.slice(0, 5) : 'none');
  console.log('=== FAILED REQUESTS:', failed.length ? failed.slice(0, 5) : 'none');

  // live check: is the speed HUD changing (game loop running)?
  const speed1 = await page.locator('body').innerText();
  await page.keyboard.down('w');
  await page.waitForTimeout(4000);
  const speed2 = await page.locator('body').innerText();
  await page.keyboard.up('w');
  console.log('HUD changed while driving:', speed1 !== speed2);
  await page.screenshot({ path: 'tools/screenshots/step4-live.png' });

  await page.close();
  await browser.close();
  process.exit(errors.length === 0 ? 0 : 1);
})().catch(e => { console.error('HARNESS ERROR:', e); process.exit(2); });
