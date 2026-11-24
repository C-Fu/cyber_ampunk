// Drive test: ENTER intro, wait for story screen to settle, walk forward, F to enter
// the car, drive with W, confirm HUD speed changes and take screenshots.
const { chromium } = require('playwright-core');

(async () => {
  const browser = await chromium.connectOverCDP('http://localhost:9222');
  const ctx = browser.contexts()[0] || (await browser.newContext());
  const page = await ctx.newPage();

  const consoleErrors = [];
  page.on('pageerror', (e) => consoleErrors.push(String(e).slice(0, 200)));
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200)); });

  await page.goto('http://localhost:8765/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('text=/THROUGH THE LOOKING GLASS|THROUGH THE GLASS/i', { timeout: 120000 });
  console.log('title reached');

  // press ENTER to start intro flow
  await page.keyboard.press('Enter');
  await page.waitForTimeout(8000); // intro rain-glass fade + story message
  await page.screenshot({ path: 'tools/screenshots/drive-1-after-enter.png' });

  // walk forward a bit (game starts on foot)
  await page.keyboard.down('w');
  await page.waitForTimeout(3000);
  await page.keyboard.up('w');
  await page.screenshot({ path: 'tools/screenshots/drive-2-walk.png' });

  // try entering vehicle (F) — game hints 'F EXIT CAR' while driving, F toggles
  await page.keyboard.press('f');
  await page.waitForTimeout(3000);
  await page.screenshot({ path: 'tools/screenshots/drive-3-after-f.png' });

  // drive
  await page.keyboard.down('w');
  await page.waitForTimeout(5000);
  const hudA = await page.locator('body').innerText().catch(() => '');
  await page.waitForTimeout(4000);
  const hudB = await page.locator('body').innerText().catch(() => '');
  await page.keyboard.up('w');
  await page.screenshot({ path: 'tools/screenshots/drive-4-driving.png' });

  console.log('HUD A (120):', JSON.stringify(hudA.slice(0, 120)));
  console.log('HUD B (120):', JSON.stringify(hudB.slice(0, 120)));
  console.log('HUD changing (game loop alive):', hudA !== hudB);
  console.log('console/page errors:', consoleErrors.length ? consoleErrors.slice(0, 4) : 'none');

  await page.close();
  await browser.close();
})().catch(e => { console.error('HARNESS ERROR:', e); process.exit(2); });
