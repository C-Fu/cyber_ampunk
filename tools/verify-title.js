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
  await page.waitForSelector('.intro-brand', { timeout: 40000 });
  await new Promise(r => setTimeout(r, 2500)); // wait for GSAP animation to complete

  await page.screenshot({ path: 'tools/screenshots/title-screen.png' });
  console.log('Final screenshot captured: tools/screenshots/title-screen.png');

  // Verify elements are on one line
  const check = await page.evaluate(() => {
    const brand = document.querySelector('.intro-brand');
    const line1 = brand.children[0].getBoundingClientRect();
    const line2 = brand.children[1].getBoundingClientRect();
    // In one line, their top coordinates should be identical (within 2px)
    const onOneLine = Math.abs(line1.top - line2.top) < 2;
    return {
      onOneLine,
      line1Top: line1.top,
      line2Top: line2.top,
      brandText: brand.textContent.trim(),
    };
  });

  console.log('Check result:', JSON.stringify(check, null, 2));

  await page.close();
  if (!check.onOneLine) {
    console.error('FAILED: Title lines are not aligned on one line!');
    process.exit(1);
  }
  process.exit(0);
})().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
