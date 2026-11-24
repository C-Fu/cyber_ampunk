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

  await page.goto('http://localhost:8765/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.intro-brand', { timeout: 40000 });
  await new Promise(r => setTimeout(r, 2000));

  await page.evaluate(() => {
    const brand = document.querySelector('.intro-brand');
    brand.style.flexDirection = 'row';
    brand.style.justifyContent = 'center';
    brand.style.whiteSpace = 'nowrap';
    brand.style.gap = '0';
    for (const node of [...brand.childNodes]) {
      if (node.nodeType === Node.TEXT_NODE) node.remove();
    }
    const lines = document.querySelectorAll('.intro-brand-line');
    for (const line of lines) {
      line.style.fontSize = 'clamp(1.6rem, min(6.2vw, 8.5vh), 4.25rem)';
    }
  });

  await new Promise(r => setTimeout(r, 500));
  await page.screenshot({ path: 'tools/screenshots/title-oneline-scaled-1440.png' });

  await page.setViewportSize({ width: 1024, height: 768 });
  await new Promise(r => setTimeout(r, 500));
  await page.screenshot({ path: 'tools/screenshots/title-oneline-scaled-1024.png' });

  await page.setViewportSize({ width: 768, height: 1024 });
  await new Promise(r => setTimeout(r, 500));
  await page.screenshot({ path: 'tools/screenshots/title-oneline-scaled-768.png' });

  console.log('Saved scaled screenshots');
  await page.close();
  process.exit(0);
})().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
