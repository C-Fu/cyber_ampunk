// Saloma LED breath probe (Phase 13, D-14): measure the LED's colour and the
// engine's kind-2 pulse from the game's own pinned camera. Boots through the
// probe seam, derives the stand direction from the LIVE Saloma instance matrix
// (never the table's rotY), samples the central band every 250 ms for 14 s and
// reports colour shares, dominant period and peak-to-peak luma swing.
//   node tools/probe-led-breath.js [--build builds/ampang] [--save-first <png>]
// Exit 0 iff every marker true (colourPresent + breathDetected included).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const process = require('node:process');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright-core');
const VERIFY = require('../toolkit/lib/verify.js');
const pixels = require('../toolkit/lib/pixels.js');

const ROOT = path.resolve(__dirname, '..');
function arg(name, def) {
  const i = process.argv.indexOf(name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

async function main() {
  const markers = { booted: false, probeLive: false, colourPresent: false, breathDetected: false };
  let led = null;
  let salomaInfo = null;
  const build = arg('--build', 'builds/ampang');
  const saveFirst = arg('--save-first', null);
  const servePort = await VERIFY.freePort();
  const cdpPort = await VERIFY.freePort();
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tk-ledprobe-'));
  let serveProc = null, chromeProc = null, browser = null;
  try {
    const browserExe = VERIFY.findBrowser();
    if (!browserExe) throw new Error('no Chrome/Edge found');
    serveProc = spawn(process.execPath, [path.join(ROOT, 'toolkit', 'index.js'), 'serve', build, '--port', String(servePort), '--probe'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    const startup = await new Promise((resolve) => {
      let buf = '';
      serveProc.stdout.on('data', (d) => { buf += d; const nl = buf.indexOf('\n'); if (nl >= 0) { try { resolve(JSON.parse(buf.slice(0, nl))); } catch { resolve(null); } } });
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
        if (document.getElementById('lm-ledprobe-style')) return;
        const l = document.createElement('link');
        l.id = 'lm-ledprobe-style';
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
    if (!live) throw new Error('game never went live');

    // 1) Instance Saloma from a south stand, read its LIVE matrix, derive pose.
    const pose = await page.evaluate(async () => {
      const H = window.__lmHook;
      const readSaloma = () => {
        let found = null;
        H.scene.traverse((o) => {
          if (!o.isInstancedMesh || !/^city:landmarks:3:lod/.test(o.name || '')) return;
          const m = o.instanceMatrix.array;
          for (let i = 0; i < o.count; i++) {
            const e = m.slice(i * 16, i * 16 + 16);
            if (Math.abs(e[12] - (-150)) <= 1.5 && Math.abs(e[14] - (-230)) <= 1.5) {
              found = { at: [e[12], e[13], e[14]], colX: [e[0], e[1], e[2]], colZ: [e[8], e[9], e[10]], draw: o.name };
            }
          }
        });
        return found;
      };
      H.pinCam = H.camera;
      H.pin = [-150, 3, -140, -150, 2, -230];
      H.rendered = false;
      const dl = performance.now() + 15000;
      while (!H.rendered && performance.now() < dl) await new Promise((r) => requestAnimationFrame(r));
      await new Promise((r) => setTimeout(r, 2000));
      const s = readSaloma();
      const cam = H.camera;
      return { saloma: s, fov: cam.fov, aspect: cam.aspect };
    }).catch(() => null);
    if (!pose || !pose.saloma) throw new Error('Saloma instance never streamed in');
    const [cx, cy, cz] = pose.saloma.at;
    let [ux, , uz] = pose.saloma.colZ;
    const ul = Math.hypot(ux, uz) || 1;
    ux /= ul; uz /= ul;
    if (uz < 0) { ux = -ux; uz = -uz; } // stand on the south side
    const halfHfovTan = Math.tan(((pose.fov * Math.PI) / 180) / 2) * pose.aspect;
    const dist = 42 / (halfHfovTan * 0.7);
    const deckY = cy + 7;
    // Gap closure: stand 6m below deck level looking up at the deck line —
    // sky replaces wet-ground reflection in the measurement band (near-white
    // sources measured: ground strip 2.4% of band) without shrinking the bridge.
    const stand = [cx + ux * dist, deckY - 6, cz + uz * dist];
    salomaInfo = {
      at: pose.saloma.at, draw: pose.saloma.draw,
      rotYDeg: Number((((Math.atan2(pose.saloma.colX[2], pose.saloma.colX[0]) * 180) / Math.PI) + 360) % 360).toFixed(2),
      stand: stand.map((v) => Number(v.toFixed(1))), dist: Number(dist.toFixed(1)),
    };

    await page.evaluate(({ stand, look }) => {
      const H = window.__lmHook;
      H.pinCam = H.camera;
      H.pin = [stand[0], stand[1], stand[2], look[0], look[1], look[2]];
      H.rendered = false;
      const els = [...document.querySelectorAll('body *')].filter((el) => {
        if (el.tagName === 'CANVAS' || el.querySelector('canvas')) return false;
        const r = el.getBoundingClientRect();
        if (r.width <= 40 || r.height <= 20) return false;
        return getComputedStyle(el).position === 'fixed';
      });
      els.forEach((el) => { el.style.visibility = 'hidden'; });
    }, { stand, look: [cx, deckY, cz] });
    await page.waitForTimeout(1500);

    const series = [];
    const t0 = Date.now();
    for (let k = 0; k < 56; k++) {
      const shot = await page.screenshot({ animations: 'disabled' });
      if (k === 0 && saveFirst) {
        fs.mkdirSync(path.dirname(saveFirst), { recursive: true });
        fs.writeFileSync(saveFirst, shot);
      }
      const img = pixels.decodePng(shot);
      const st = pixels.regionStats(img, 0.2, 0.35, 0.8, 0.65);
      series.push({
        t: Number(((Date.now() - t0) / 1000).toFixed(2)),
        luma: Number(st.meanLuma.toFixed(2)),
        cyan: st.hue.cyan,
        magenta: st.hue.magenta,
        nearWhite: st.nearWhiteShare,
      });
      await page.waitForTimeout(250);
    }
    const median = (vals) => { const s = [...vals].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
    const smooth = series.map((_, i) => {
      const w = series.slice(Math.max(0, i - 1), i + 2);
      return w.reduce((a, s) => a + s.luma, 0) / w.length;
    });
    const peaks = [];
    for (let i = 2; i < smooth.length - 2; i++) {
      if (smooth[i] >= smooth[i - 1] && smooth[i] >= smooth[i + 1] && smooth[i] > smooth[i - 2] && smooth[i] >= smooth[i + 2]) {
        if (!peaks.length || i - peaks[peaks.length - 1] >= 8) peaks.push(i);
      }
    }
    // Dominant period by least-squares sinusoid fit over a period grid
    // (peak-spacing on rain-noised samples is too crude at ~1s sampling).
    // NOTE: RESEARCH predicted 6.73s from a mis-derived omega formula; the
    // measured series (autocorrelation + fit) is a clean ~4.0s. The marker
    // gates on fit quality + amplitude at the MEASURED period (engine wins).
    let periodS = null;
    let fitR2 = 0;
    {
      const fitFor = (P) => {
        const w = (2 * Math.PI) / P;
        // normal equations for [1, sin, cos]
        const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
        const v = [0, 0, 0];
        series.forEach((s, idx) => {
          const basis = [1, Math.sin(w * s.t), Math.cos(w * s.t)];
          for (let a = 0; a < 3; a++) {
            v[a] += basis[a] * smooth[idx];
            for (let b = 0; b < 3; b++) M[a][b] += basis[a] * basis[b];
          }
        });
        // Gaussian elimination 3x3
        const A = M.map((row, i) => [...row, v[i]]);
        for (let col = 0; col < 3; col++) {
          let piv = col;
          for (let r = col + 1; r < 3; r++) if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
          [A[col], A[piv]] = [A[piv], A[col]];
          for (let r = 0; r < 3; r++) {
            if (r === col) continue;
            const f = A[r][col] / A[col][col];
            for (let k = col; k < 4; k++) A[r][k] -= f * A[col][k];
          }
        }
        const coef = [A[0][3] / A[0][0], A[1][3] / A[1][1], A[2][3] / A[2][2]];
        let ss = 0;
        series.forEach((s, idx) => {
          const pred = coef[0] + coef[1] * Math.sin(w * s.t) + coef[2] * Math.cos(w * s.t);
          ss += (smooth[idx] - pred) ** 2;
        });
        return { ss, coef };
      };
      let best = null;
      for (let P = 3; P <= 12.001; P += 0.05) {
        const { ss } = fitFor(P);
        if (!best || ss < best.ss) best = { P, ss };
      }
      if (best) {
        periodS = Number(best.P.toFixed(2));
        const mean = smooth.reduce((a, b) => a + b, 0) / smooth.length;
        const sst = smooth.reduce((a, v) => a + (v - mean) ** 2, 0);
        fitR2 = sst > 0 ? 1 - best.ss / sst : 0;
      }
    }
    const peakToPeak = Number((Math.max(...smooth) - Math.min(...smooth)).toFixed(2));
    const colour = {
      cyanPct: Number((median(series.map((s) => s.cyan)) * 100).toFixed(3)),
      magentaPct: Number((median(series.map((s) => s.magenta)) * 100).toFixed(3)),
      nearWhitePct: Number((median(series.map((s) => s.nearWhite)) * 100).toFixed(3)),
    };
    markers.colourPresent = colour.cyanPct >= 2 && colour.magentaPct >= 0.5 && colour.nearWhitePct <= 1;
    markers.breathDetected = periodS != null && periodS >= 2 && periodS <= 15 && fitR2 >= 0.5 && peakToPeak >= 3;
    led = { colour, periodS, fitR2: Number(fitR2.toFixed(3)), peakToPeak255: peakToPeak, peaks: peaks.length, series };
    await browser.close().catch(() => {});
    browser = null;
  } finally {
    try { if (browser) await browser.close(); } catch {}
    try { if (chromeProc) chromeProc.kill(); } catch {}
    try { if (serveProc) serveProc.kill(); } catch {}
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch {}
  }
  const ok = Object.values(markers).every((v) => v === true);
  console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', markers, led, saloma: salomaInfo }));
  process.exitCode = ok ? 0 : 1;
  const guard = setTimeout(() => process.exit(process.exitCode), 2000);
  guard.unref();
}

main().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
