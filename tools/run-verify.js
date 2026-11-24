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
    console.log('Launching Chrome with remote debugging on port 9222...');
    spawn(CHROME_PATH, [
      '--remote-debugging-port=9222',
      '--user-data-dir=C:\\Users\\c_fu7\\AppData\\Local\\Temp\\chrome-webgpu-test',
      '--no-first-run',
      '--no-default-browser-check',
      '--enable-unsafe-webgpu',
      'about:blank'
    ], { detached: true, stdio: 'ignore' });
    
    const ready = await waitForCDP();
    if (!ready) {
      console.error('Failed to connect to Chrome on port 9222');
      process.exit(2);
    }
  }

  console.log('Chrome CDP ready! Connecting via Playwright...');
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const ctx = browser.contexts()[0] || (await browser.newContext());
  const page = await ctx.newPage();

  page.on('console', (m) => {
    const text = m.text();
    if (m.type() === 'error' || text.includes('highways') || text.includes('metro') || text.includes('drive')) {
      console.log(`[console] ${text.slice(0, 300)}`);
    }
  });

  console.log('Navigating to http://localhost:8765/ ...');
  await page.goto('http://localhost:8765/', { waitUntil: 'domcontentloaded' });

  console.log('Waiting for title screen and enabled ENTER button...');
  const enterBtn = page.locator('button.intro-button:not([disabled])');
  await enterBtn.waitFor({ state: 'visible', timeout: 90000 });
  await page.screenshot({ path: 'tools/screenshots/title-screen.png' });

  console.log('Clicking on ENTER button...');
  await enterBtn.click({ force: true });

  console.log('Waiting for story-screen dialog...');
  const storySkip = page.locator('button.story-screen__skip');
  await storySkip.waitFor({ state: 'visible', timeout: 20000 });
  console.log('Story screen appeared! Clicking SKIP to enter world directly...');
  await page.waitForTimeout(500);
  await storySkip.click({ force: true });

  console.log('Waiting for 3D world render (4s)...');
  await page.waitForTimeout(4000);
  await page.screenshot({ path: 'tools/screenshots/1-spawn-walk.png' });
  console.log('Saved spawn screenshot: tools/screenshots/1-spawn-walk.png');

  // Check if player is on foot near car: press F to enter car
  console.log('Pressing F to enter vehicle...');
  await page.keyboard.press('f');
  await page.waitForTimeout(3000);
  await page.screenshot({ path: 'tools/screenshots/2-in-car.png' });
  console.log('Saved in-car screenshot: tools/screenshots/2-in-car.png');

  // Accelerate with W
  console.log('Accelerating along Jalan Ampang with W for 7s...');
  await page.keyboard.down('w');
  await page.waitForTimeout(7000);
  await page.keyboard.up('w');
  await page.screenshot({ path: 'tools/screenshots/3-driving-down-jalan-ampang.png' });
  console.log('Saved road driving screenshot: tools/screenshots/3-driving-down-jalan-ampang.png');

  // Steer and drive to view streetscape
  console.log('Steering to show highway and skyline...');
  await page.keyboard.down('w');
  await page.keyboard.down('d');
  await page.waitForTimeout(3000);
  await page.keyboard.up('d');
  await page.waitForTimeout(2000);
  await page.keyboard.up('w');
  await page.screenshot({ path: 'tools/screenshots/4-corner-turn.png' });
  console.log('Saved corner turn screenshot: tools/screenshots/4-corner-turn.png');

  // Open map with TAB or M
  console.log('Pressing Tab to toggle in-game Minimap/Map view...');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(2000);
  await page.screenshot({ path: 'tools/screenshots/5-ingame-minimap.png' });
  console.log('Saved in-game minimap view: tools/screenshots/5-ingame-minimap.png');

  console.log('All verification tasks completed successfully!');
  await page.close();
  process.exit(0);
})().catch((err) => {
  console.error('Test harness error:', err);
  process.exit(2);
});
