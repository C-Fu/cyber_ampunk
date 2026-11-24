const { spawn } = require('node:child_process');
const http = require('node:http');
const { chromium } = require('playwright-core');

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

function checkCDP() {
  return new Promise((resolve) => {
    http.get('http://127.0.0.1:9222/json/version', (res) => {
      resolve(res.statusCode === 200);
    }).on('error', () => resolve(false));
  });
}

async function waitForCDP(maxAttempts = 30) {
  for (let i = 0; i < maxAttempts; i++) {
    if (await checkCDP()) return true;
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

(async () => {
  const isRunning = await checkCDP();
  if (!isRunning) {
    spawn(CHROME_PATH, [
      '--remote-debugging-port=9222',
      '--user-data-dir=C:\\Users\\c_fu7\\AppData\\Local\\Temp\\chrome-webgpu-test',
      '--no-first-run',
      '--no-default-browser-check',
      '--enable-unsafe-webgpu',
      'about:blank'
    ], { detached: true, stdio: 'ignore' });
    await waitForCDP();
  }

  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const ctx = browser.contexts()[0] || (await browser.newContext());
  const page = await ctx.newPage();
  await page.setViewportSize({ width: 1440, height: 900 });

  console.log('Navigating to http://localhost:8765/ ...');
  await page.goto('http://localhost:8765/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.intro-button', { timeout: 40000 });
  await page.click('.intro-button:not([disabled])');

  console.log('Clicked ENTER, waiting for world load...');
  await page.waitForTimeout(6000);
  const skipBtn = page.locator('button.story-screen__skip');
  if (await skipBtn.count() > 0) {
    await skipBtn.click().catch(() => {});
  }
  await page.waitForTimeout(3000);

  // Take screenshot in walk mode
  await page.screenshot({ path: 'tools/screenshots/klcc-view-walk.png' });
  console.log('Saved klcc-view-walk.png');

  // Enter car (F)
  await page.keyboard.press('f');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'tools/screenshots/klcc-view-incar.png' });
  console.log('Saved klcc-view-incar.png');

  // Drive forward towards KLCC (W) for 3 seconds
  await page.keyboard.down('w');
  await page.waitForTimeout(3000);
  await page.keyboard.up('w');
  await page.waitForTimeout(1000);
  await page.screenshot({ path: 'tools/screenshots/klcc-view-driving.png' });
  console.log('Saved klcc-view-driving.png');

  await page.close();
  process.exit(0);
})().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
