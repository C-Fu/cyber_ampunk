// Train-animator motion probe (D-16): boots a DEPLOYED build through the
// --probe seam and proves the spliced animator (tools/patch-train-animator.js)
// moves the twr_lrt_train instances — or, with --notrains, that the kill
// switch holds them static. Reads globalThis.__lmTrainMover items at t and
// t+2s and cross-checks the live city:towers instance matrices.
//   node tools/probe-train-motion.js [--build builds/ampang] [--notrains]
// Exit 0 iff every marker true (insufficient mover shape = FAIL, never pass).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const process = require('node:process');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright-core');
const VERIFY = require('../toolkit/lib/verify.js');

const ROOT = path.resolve(__dirname, '..');
const SPEED = 3.89;
const DT_S = 2.0;

function argVal(name, def) {
  const i = process.argv.indexOf(name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

async function main() {
  const build = path.resolve(ROOT, argVal('--build', 'builds/ampang'));
  const notrains = process.argv.includes('--notrains');
  const markers = { booted: false, moverPresent: false, sixItems: false, notrainsDisabled: false, itemsMovedAsExpected: false, meshAgrees: false };
  let reads = null;
  let serveProc = null, chromeProc = null, browser = null;
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tk-trainprobe-'));
  try {
    const browserExe = VERIFY.findBrowser();
    if (!browserExe) throw new Error('no Chrome/Edge found');
    const servePort = await VERIFY.freePort();
    const cdpPort = await VERIFY.freePort();
    serveProc = spawn(process.execPath, [path.join(ROOT, 'toolkit', 'index.js'), 'serve', build, '--port', String(servePort), '--probe'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    const startup = await new Promise((resolve) => {
      let buf = '';
      const onData = (d) => { buf += d; const nl = buf.indexOf('\n'); if (nl < 0) return; try { resolve(JSON.parse(buf.slice(0, nl))); } catch { resolve(null); } };
      serveProc.stdout.on('data', onData);
      serveProc.on('error', () => resolve(null));
      setTimeout(() => resolve(null), 15000);
    });
    if (!startup || !startup.ok || !startup.probe || !startup.probe.init) throw new Error(`serve --probe refused: ${JSON.stringify(startup && startup.error)}`);
    chromeProc = spawn(browserExe, [
      `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${profileDir}`, '--headless=new',
      '--no-first-run', '--no-default-browser-check', '--window-size=1280,720', 'about:blank',
    ], { stdio: 'ignore' });
    if (!(await VERIFY.waitForCdp(cdpPort, 30000))) throw new Error('CDP did not come up');
    browser = await chromium.connectOverCDP(`http://localhost:${cdpPort}`);
    const ctx = browser.contexts()[0] || (await browser.newContext());
    const page = await ctx.newPage();
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => {
        if (document.getElementById('lm-signprobe-style')) return;
        const l = document.createElement('link');
        l.id = 'lm-signprobe-style';
        l.rel = 'stylesheet';
        l.crossOrigin = '';
        l.href = '/assets/index-EZerhYt4.css';
        document.head.appendChild(l);
      });
    });
    await page.addInitScript(VERIFY.gpuInitScript);
    await page.addInitScript(VERIFY.baseInitScript);
    await page.addInitScript(({ src, announce }) => {
      if (location.hash !== announce) return;
      window.__lmHook = window.__lmHook || { camera: null, scene: null, renderer: null, loops: 0, armed: false };
      (0, eval)('(function(){\n' + src + '\n})();');
    }, { src: startup.probe.init, announce: '#lm-probe' });
    let metroLog = false;
    page.on('console', (m) => { if (m.text().includes('[metro]')) metroLog = true; });
    const qs = notrains ? '?map=ampang&nointro&notrains' : '?map=ampang&nointro';
    await page.goto(`http://localhost:${servePort}/${qs}#lm-probe`, { waitUntil: 'domcontentloaded' });
    const deadline = Date.now() + 240000;
    let live = false;
    while (Date.now() < deadline) {
      await page.waitForTimeout(2000);
      const body = await page.locator('body').innerText().catch(() => '');
      if (/LINK FAILED|Failed to load/i.test(body)) break;
      const hook = await page.evaluate(() => { const H = window.__lmHook; return H ? { live: !!H.live, camera: !!H.camera } : null; }).catch(() => null);
      if (metroLog && hook && hook.live) { live = true; break; }
    }
    markers.booted = live;
    if (!live) throw new Error('game did not reach live hook (LINK FAILED or timeout)');

    const readAll = () => page.evaluate(async () => {
      const H = window.__lmHook;
      const M = globalThis.__lmTrainMover;
      const out = { t: performance.now(), mover: null, meshes: [] };
      // Pin near Cempaka so tower cells stream in, then read BOTH the mover
      // items and the live matrices in the same settled instant.
      if (H && H.camera && H.scene) {
        H.pinCam = H.camera;
        H.pin = [190, 4, -90, 190, 0, -145];
        H.rendered = false;
        const dl = performance.now() + 15000;
        while (!H.rendered && performance.now() < dl) await new Promise((r) => requestAnimationFrame(r));
        await new Promise((r) => setTimeout(r, 1200));
        if (M) {
          out.mover = {
            enabled: M.enabled, every: M.every, speed: M.speed, groundY: M.groundY,
            hasLayer: typeof M.layer?.setInstanceTransform === 'function',
            items: M.items.map((it) => ({ u: it.u, x: it.x, y: it.y, z: it.z, baseX: it.baseX, baseZ: it.baseZ, rotY: it.rotY, baseRotY: it.baseRotY, scale: it.scale, dir: it.dir, phase: it.phase })),
          };
          out.t = performance.now();
        }
        H.scene.traverse((o) => {
          if (!o.isInstancedMesh || !/^city:towers:\d+:lod\d$/.test(o.name || '')) return;
          const m = o.instanceMatrix.array;
          for (let i = 0; i < o.count; i++) {
            const x = m[i * 16 + 12], z = m[i * 16 + 14];
            if (Math.abs(Math.abs(z + 150) - 19.5) <= 2) out.meshes.push({ draw: o.name, x: Number(x.toFixed(3)), y: Number(m[i * 16 + 13].toFixed(3)), z: Number(z.toFixed(3)) });
          }
        });
        H.pin = null;
        H.pinCam = null;
      }
      return out;
    });
    const r0 = await readAll();
    await page.waitForTimeout(DT_S * 1000);
    const r1 = await readAll();
    reads = { r0, r1 };

    markers.moverPresent = !!(r0.mover && r1.mover);
    markers.sixItems = !!(r0.mover && r1.mover && r0.mover.items.length === 6 && r1.mover.items.length === 6);
    markers.notrainsDisabled = notrains ? (!!r0.mover && r0.mover.enabled === false) : (!!r0.mover && r0.mover.enabled === true);
    const wrapDx = (a, b) => { let d = b - a; d = ((d % 1800) + 1800) % 1800; if (d > 900) d -= 1800; return d; };
    // Reads bracket a 2 s wait plus pin/settle time; use the page-clock
    // elapsed between the two settled reads as the true interval.
    const elapsedS = (r1.t - r0.t) / 1000;
    const expected = SPEED * elapsedS;
    let moved = markers.sixItems;
    // Mesh cross-check applies to streamed instances only (cells near the
    // pinned camera): every live train matrix must match a mover item on
    // the same lane within 2 m, and at least one must be streamed.
    let meshAgrees = markers.sixItems && r1.meshes.length >= 1;
    const per = [];
    if (markers.sixItems) {
      for (let i = 0; i < 6; i++) {
        const a = r0.mover.items[i], b = r1.mover.items[i];
        const dx = wrapDx(a.x, b.x);
        const dz = b.z - a.z;
        const ok = notrains
          ? Math.abs(dx) <= 0.5 && Math.abs(dz) <= 0.01
          : Math.abs(dx - a.dir * expected) <= 1.5 && Math.abs(dz) <= 0.01;
        if (!ok) moved = false;
        per.push({ u: a.u, dir: a.dir, z: a.z, x0: Number(a.x.toFixed(2)), x1: Number(b.x.toFixed(2)), dx: Number(dx.toFixed(2)), rotY0: Number(a.rotY.toFixed(3)), rotY1: Number(b.rotY.toFixed(3)) });
      }
      for (const mm of r1.meshes) {
        const hit = r1.mover.items.some((it) => Math.abs(it.z - mm.z) <= 2 && Math.abs(wrapDx(it.x, mm.x)) <= 2);
        if (!hit) meshAgrees = false;
      }
      reads.elapsedS = Number(elapsedS.toFixed(3));
      reads.expectedDx = Number(expected.toFixed(2));
    }
    reads.perItem = per;
    markers.itemsMovedAsExpected = moved;
    markers.meshAgrees = meshAgrees;
    await browser.close().catch(() => {});
    browser = null;
  } finally {
    try { if (browser) await browser.close(); } catch {}
    try { if (chromeProc) chromeProc.kill(); } catch {}
    try { if (serveProc) serveProc.kill(); } catch {}
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch {}
  }
  const ok = Object.values(markers).every((v) => v === true);
  console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', build, notrains, markers, elapsedS: reads?.elapsedS ?? null, expectedDx: reads?.expectedDx ?? null, perItem: reads?.perItem || null, r0Meshes: reads?.r0?.meshes || [], r1Meshes: reads?.r1?.meshes || [], moverMeta: reads?.r0?.mover ? { enabled: reads.r0.mover.enabled, every: reads.r0.mover.every, speed: reads.r0.mover.speed, groundY: reads.r0.mover.groundY, hasLayer: reads.r0.mover.hasLayer } : null }));
  process.exitCode = ok ? 0 : 1;
  const guard = setTimeout(() => process.exit(process.exitCode), 2000);
  guard.unref();
}

main().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
