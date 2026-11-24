// Drive test v2: click the ENTER button with the mouse (real user gesture also
// unlocks the audio context), then walk, enter car (F), drive, verify HUD moves.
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

  // click the ENTER button (real click gesture)
  const enterBtn = page.getByRole('button', { name: /enter/i }).or(page.locator('text=ENTER'));
  const n = await enterBtn.count();
  console.log('enter candidates:', n);
  if (n > 0) {
    await enterBtn.first().click({ force: true }).catch(async (e) => {
      console.log('click failed, trying coordinates:', String(e).slice(0, 80));
    });
  } else {
    await page.keyboard.press('Enter');
  }

  // intro fade + performance notice can take ~10s
  for (let i = 0; i < 15; i++) {
    await page.waitForTimeout(2000);
    const t = await page.locator('body').innerText().catch(() => '');
    if (!/THROUGH THE GLASS/.test(t)) { console.log('intro left after', (i + 1) * 2, 's'); break; }
  }
  await page.screenshot({ path: 'tools/screenshots/d2-1-after-enter.png' });

  // walk forward
  await page.keyboard.down('w');
  await page.waitForTimeout(4000);
  await page.keyboard.up('w');
  await page.screenshot({ path: 'tools/screenshots/d2-2-walk.png' });

  // enter car
  await page.keyboard.press('f');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'tools/screenshots/d2-3-in-car.png' });

  // drive and watch HUD
  await page.keyboard.down('w');
  await page.waitForTimeout(6000);
  const hudA = (await page.locator('body').innerText().catch(() => '')).slice(0, 120);
  await page.waitForTimeout(4000);
  const hudB = (await page.locator('body').innerText().catch(() => '')).slice(0, 120);
  await page.keyboard.up('w');
  await page.screenshot({ path: 'tools/screenshots/d2-4-driving.png' });

  console.log('HUD A:', JSON.stringify(hudA));
  console.log('HUD B:', JSON.stringify(hudB));
  console.log('HUD changing:', hudA !== hudB);
  console.log('errors:', consoleErrors.length ? consoleErrors.slice(0, 4) : 'none');

  await page.close();
  await browser.close();
})().catch(e => { console.error('HARNESS ERROR:', e); process.exit(2); });
