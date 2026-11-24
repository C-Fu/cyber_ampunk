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

  // Wait for game transition
  await page.waitForTimeout(6000);
  const skipBtn = page.locator('button.story-screen__skip');
  if (await skipBtn.count() > 0) {
    await skipBtn.click().catch(() => {});
  }
  await page.waitForTimeout(4000);

  // Inspect city:landmarks in the scene
  const landmarkData = await page.evaluate(() => {
    // Traverse all Three.js objects reachable from window
    // Look for object named 'city:landmarks'
    let found = null;
    function search(obj, depth = 0) {
      if (!obj || depth > 8 || found) return;
      try {
        if (obj.name === 'city:landmarks') {
          found = obj;
          return;
        }
        if (obj.children && Array.isArray(obj.children)) {
          for (const c of obj.children) search(c, depth + 1);
        }
      } catch (e) {}
    }

    // Try finding via global or canvas
    // Or traverse window properties
    for (const k of Object.keys(window)) {
      try {
        const v = window[k];
        if (v && typeof v === 'object' && v.isScene) {
          search(v);
        }
      } catch (e) {}
    }

    if (!found) {
      // Find scene attached to canvases or query window
      for (const k of Object.keys(window)) {
        try {
          const v = window[k];
          if (v && v.scene && v.scene.isScene) search(v.scene);
        } catch (e) {}
      }
    }

    if (found) {
      const meshes = [];
      found.traverse(o => {
        if (o.isInstancedMesh || o.isMesh) {
          meshes.push({
            name: o.name,
            type: o.type,
            count: o.count,
            visible: o.visible,
          });
        }
      });
      return { found: true, name: found.name, children: found.children.length, meshes };
    }
    return { found: false };
  });

  console.log('Landmark data:', JSON.stringify(landmarkData, null, 2));

  // Let's teleport the camera / car to face KLCC from Persiaran KLCC:
  // KLCC is at [0, -500]. Let's position camera at [0, 20, -360] looking at [0, 80, -500].
  await page.evaluate(() => {
    // Find camera
    for (const k of Object.keys(window)) {
      try {
        const v = window[k];
        if (v && v.camera && v.camera.isCamera) {
          v.camera.position.set(0, 30, -360);
          v.camera.lookAt(0, 80, -500);
          v.camera.updateProjectionMatrix();
        }
      } catch (e) {}
    }
  });

  await page.waitForTimeout(1000);
  await page.screenshot({ path: 'tools/screenshots/klcc-teleport-view.png' });
  console.log('Saved klcc-teleport-view.png');

  await page.close();
  process.exit(0);
})().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
