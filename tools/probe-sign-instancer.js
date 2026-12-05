// Live-instancer regression probe (Phase 13, 13-02 Task 1): prove the engine's
// stride-6 sign decode against the RUNNING game, not a comment. Deploys a
// throwaway build under os.tmpdir() whose signs[] is exactly three probe rows
// (rotY 0.7/scale 1.3, rotY 2.0/scale 0.7, and a swapped-field control), boots it
// through the probe seam, and reads the live city:signs instance matrices back.
// Also records the Saloma Link instance rotation (the data.js rotY unit question).
//   node tools/probe-sign-instancer.js
// Exit 0 iff every marker true. The temp build is removed in `finally`.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const process = require('node:process');
const { spawn, execFileSync } = require('node:child_process');
const { chromium } = require('playwright-core');
const VERIFY = require('../toolkit/lib/verify.js');

const ROOT = path.resolve(__dirname, '..');
const PROBE_ROWS = [
  [0, -6, 7, -300, 0.7, 1.3],
  [1, 6, 12, -320, 2.0, 0.7],
  [0, -6, 7, -340, 1.3, 0.7], // swapped control: rotY/scale exchanged
];

async function main() {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ampang-probe-'));
  const markers = { booted: false, probeLive: false, tempBuildRemoved: false, signsDrawn: false, rowOrderMatches: false, swappedRowDetected: false };
  let rowsOut = [];
  let drawsSeen = null;
  let saloma = { found: false, rotYRad: null, rotYDeg: null, at: null };
  let serveProc = null, chromeProc = null, browser = null;
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tk-signprobe-'));
  try {
    execFileSync(process.execPath, [path.join(ROOT, 'toolkit', 'index.js'), 'deploy', 'mods/ampang', tmpRoot, '--map', 'ampang'], { cwd: ROOT, encoding: 'utf8', stdio: 'pipe' });
    for (const w of ['ampang', 'metro']) {
      const p = path.join(tmpRoot, 'maps', w, 'map.json');
      const map = JSON.parse(fs.readFileSync(p, 'utf8'));
      map.signs = PROBE_ROWS.flat();
      fs.writeFileSync(p, JSON.stringify(map));
    }
    const browserExe = VERIFY.findBrowser();
    if (!browserExe) throw new Error('no Chrome/Edge found');
    const servePort = await VERIFY.freePort();
    const cdpPort = await VERIFY.freePort();
    serveProc = spawn(process.execPath, [path.join(ROOT, 'toolkit', 'index.js'), 'serve', tmpRoot, '--port', String(servePort), '--probe'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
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
    await page.goto(`http://localhost:${servePort}/?map=ampang&nointro#lm-probe`, { waitUntil: 'domcontentloaded' });
    const deadline = Date.now() + 240000;
    let live = false;
    while (Date.now() < deadline) {
      await page.waitForTimeout(2000);
      const body = await page.locator('body').innerText().catch(() => '');
      if (/LINK FAILED|Failed to load/i.test(body)) break;
      const hook = await page.evaluate(() => { const H = window.__lmHook; return H ? { live: !!H.live, camera: !!H.camera, scene: !!H.scene } : null; }).catch(() => null);
      if (metroLog && hook && hook.live) { live = true; markers.probeLive = !!hook.camera && !!hook.scene; break; }
    }
    markers.booted = live;
    await page.waitForTimeout(4000);
    const read = await page.evaluate((arg) => {
      const probes = arg.probes;
      const H = window.__lmHook;
      const out = { signs: [], saloma: null, totalSignInstances: 0, draws: [] };
      const rotOf = (e) => {
        let r = Math.atan2(e[8], e[0]);
        if (r < 0) r += Math.PI * 2;
        return { rotY: Number(r.toFixed(6)), rawAtan2E2E0: Number(Math.atan2(e[2], e[0]).toFixed(6)), scale: Number(Math.hypot(e[0], e[1], e[2]).toFixed(6)) };
      };
      if (H && H.scene) {
        H.scene.traverse((o) => {
          if (!o.isInstancedMesh || !o.name) return;
          if (/sign|landmark/.test(o.name)) out.draws.push({ name: o.name, count: o.count });
          if (/^city:signs:\d+:lod\d$/.test(o.name)) {
            const m = o.instanceMatrix.array;
            out.totalSignInstances += o.count;
            for (let i = 0; i < o.count; i++) {
              const e = m.slice(i * 16, i * 16 + 16);
              for (const pr of probes) {
                if (Math.abs(e[12] - pr.x) <= 1 && Math.abs(e[14] - pr.z) <= 1) {
                  out.signs.push({ probe: pr.id, draw: o.name, at: [Number(e[12].toFixed(2)), Number(e[13].toFixed(2)), Number(e[14].toFixed(2))], ...rotOf(e) });
                }
              }
            }
          }
          if (/^city:landmarks:3:lod/.test(o.name)) {
            const m = o.instanceMatrix.array;
            for (let i = 0; i < o.count; i++) {
              const e = m.slice(i * 16, i * 16 + 16);
              if (Math.abs(e[12] - (-150)) <= 1.5 && Math.abs(e[14] - (-230)) <= 1.5) {
                const r = rotOf(e);
                out.saloma = { draw: o.name, at: [Number(e[12].toFixed(2)), Number(e[13].toFixed(2)), Number(e[14].toFixed(2))], rotYRad: r.rotY, rotYDeg: Number(((r.rotY * 180) / Math.PI).toFixed(3)) };
              }
            }
          }
        });
      }
      return out;
    }, { probes: PROBE_ROWS.map((r, i) => ({ id: i, x: r[1], z: r[3] })) }).catch((e) => ({ error: String(e && e.message ? e.message : e), signs: [], saloma: null, totalSignInstances: 0 }));

    // Saloma instance read: pin the game's camera south of the bridge so its
    // landmark draw streams in (at spawn it instances count 0), then read the
    // live matrix for the data.js rotY unit question.
    const salomaRead = await page.evaluate(async () => {
      const H = window.__lmHook;
      if (!H || !H.camera) return null;
      const H2 = H;
      H2.pinCam = H2.camera;
      H2.pin = [-150, 8, -140, -150, 2, -230];
      H2.rendered = false;
      const deadline = performance.now() + 15000;
      while (!H2.rendered && performance.now() < deadline) await new Promise((r) => requestAnimationFrame(r));
      await new Promise((r) => setTimeout(r, 1500));
      let found = null;
      H2.scene.traverse((o) => {
        if (!o.isInstancedMesh || !/^city:landmarks:3:lod/.test(o.name || '')) return;
        const m = o.instanceMatrix.array;
        for (let i = 0; i < o.count; i++) {
          const e = m.slice(i * 16, i * 16 + 16);
          if (Math.abs(e[12] - (-150)) <= 1.5 && Math.abs(e[14] - (-230)) <= 1.5) {
            let r = Math.atan2(e[8], e[0]);
            if (r < 0) r += Math.PI * 2;
            found = { draw: o.name, at: [Number(e[12].toFixed(2)), Number(e[13].toFixed(2)), Number(e[14].toFixed(2))], rotYRad: Number(r.toFixed(6)), rotYDeg: Number(((r * 180) / Math.PI).toFixed(3)) };
          }
        }
      });
      H2.pin = null;
      H2.pinCam = null;
      return found;
    }).catch(() => null);
    if (salomaRead) read.saloma = salomaRead;

    const byProbe = (id) => (read.signs || []).find((s) => s.probe === id) || null;
    rowsOut = PROBE_ROWS.map((r, i) => ({ authored: { rotY: r[4], scale: r[5], x: r[1], yOff: r[2], z: r[3] }, observed: byProbe(i) }));
    markers.signsDrawn = rowsOut.filter((r) => r.observed).length >= 3;
    const close = (a, b) => Math.abs(a - b) <= 1e-3;
    markers.rowOrderMatches = [0, 1].every((i) => rowsOut[i].observed && close(rowsOut[i].observed.rotY, PROBE_ROWS[i][4]) && close(rowsOut[i].observed.scale, PROBE_ROWS[i][5]));
    markers.swappedRowDetected = !!(rowsOut[2].observed && close(rowsOut[2].observed.rotY, 1.3) && close(rowsOut[2].observed.scale, 0.7));
    drawsSeen = (read.draws || []).filter((d) => d.count > 0);
    if (read.saloma) saloma = { found: true, rotYRad: read.saloma.rotYRad, rotYDeg: read.saloma.rotYDeg, at: read.saloma.at, draw: read.saloma.draw };
    await browser.close().catch(() => {});
    browser = null;
  } finally {
    try { if (browser) await browser.close(); } catch {}
    try { if (chromeProc) chromeProc.kill(); } catch {}
    try { if (serveProc) serveProc.kill(); } catch {}
    try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch {}
    markers.tempBuildRemoved = !fs.existsSync(tmpRoot);
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch {}
  }
  const ok = Object.values(markers).every((v) => v === true);
  console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', markers, rows: rowsOut, saloma, tempBuild: tmpRoot, draws: drawsSeen }));
  process.exitCode = ok ? 0 : 1;
  const guard = setTimeout(() => process.exit(process.exitCode), 2000);
  guard.unref();
}

main().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
