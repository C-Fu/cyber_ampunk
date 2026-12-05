// Motion gate negative self-checks (Phase 13, VER-04): every named FAIL mode
// reproduced from the real motion frames plus synthesized ones. The verdict
// formulas mirror capture-landmarks --motion exactly (thresholds are formulas
// over the measured control pair). No browser.
//   node tools/check-motion-gate.js
// Exit 0 iff every case fails the way it should.
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const pixels = require('../toolkit/lib/pixels.js');

const MOTION_DIR = path.join('builds', 'verify-artifacts', 'motion');

function load(name) {
  return pixels.decodePng(fs.readFileSync(path.join(MOTION_DIR, name)));
}
function hueLitBox(img, names) {
  let minX = Infinity, minY = Infinity, maxX = -1, maxY = -1;
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const o = (y * img.width + x) * 4;
      const { h, s, v } = pixels.hsv(img.data[o], img.data[o + 1], img.data[o + 2]);
      if (s < 0.25 || v < 0.45) continue;
      if (!names.some((nm) => pixels.HUE_CLASSES.find(([n]) => n === nm)[1](h))) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return null;
  return {
    x0: Math.max(0, minX - 8) / img.width,
    y0: Math.max(0, minY - 8) / img.height,
    x1: Math.min(img.width, maxX + 9) / img.width,
    y1: Math.min(img.height, maxY + 9) / img.height,
  };
}
function cyanCentroid(img) {
  let cx = 0, cy = 0, n = 0;
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const o = (y * img.width + x) * 4;
      const { h, s, v } = pixels.hsv(img.data[o], img.data[o + 1], img.data[o + 2]);
      if (s >= 0.25 && v >= 0.45 && h >= 160 && h <= 200) { cx += x; cy += y; n++; }
    }
  }
  return n ? { x: cx / n, y: cy / n, n } : null;
}
function nonTargetPct(a, b, box) {
  const whole = pixels.diff(a, b, null, 16);
  const inside = pixels.diff(a, b, box, 16);
  const outsideTotal = whole.pixels - inside.pixels;
  return outsideTotal > 0 ? ((whole.changedPx - inside.changedPx) / outsideTotal) * 100 : 0;
}
function shiftImage(img, dx) {
  const out = { width: img.width, height: img.height, data: new Uint8ClampedArray(img.data) };
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const sx = Math.max(0, Math.min(img.width - 1, x - dx));
      const so = (y * img.width + sx) * 4;
      const di = (y * img.width + x) * 4;
      out.data[di] = img.data[so];
      out.data[di + 1] = img.data[so + 1];
      out.data[di + 2] = img.data[so + 2];
      out.data[di + 3] = 255;
    }
  }
  return out;
}
function ledVerdict(motionPct, controlPct, motionNT, controlNT, matrixDiff = 0, outerLedPct = null) {
  // WR-08: the threshold is computed ONCE from the real control pair and
  // passed in (outerLedPct); recomputing it from a synthetic noisy control
  // named the failure led_period_alias instead of led_control_failed.
  const ledPct = outerLedPct != null ? outerLedPct : Math.max(5, Math.ceil(controlPct * 1.5 + 1));
  const nonTargetPct = Math.max(2, controlNT * 3);
  if (matrixDiff > 1e-4 || motionNT > nonTargetPct) return 'camera_moved';
  if (controlPct >= ledPct) return 'led_control_failed';
  if (motionPct < ledPct) return motionPct > controlPct * 1.5 ? 'led_below_threshold' : 'led_period_alias';
  return null;
}
function trainVerdict(instances, changedPx, centroidDx) {
  if (!instances) return 'no_instances';
  return changedPx >= 250 && centroidDx >= 40 ? null : 'train_static';
}

async function main() {
  const cases = [];
  const t0 = load('saloma-t0.png');
  const t2 = load('saloma-t2.png');
  const cP = load('saloma-cP.png');
  const tr0 = load('train-cempaka-t0.png');
  const tr2 = load('train-cempaka-t2.png');
  const motionDoc = JSON.parse(fs.readFileSync(path.join(MOTION_DIR, 'motion.json'), 'utf8'));
  // WR-02: prefer the geometry-derived LED box recorded by the capture
  // (motion.json pair.box); the whole-frame hue bbox is the legacy fallback.
  const recordedBox = ((motionDoc.pairs || []).find((p) => p.prefix === 'saloma-led' && p.box) || {}).box;
  const box = recordedBox ? { x0: recordedBox.x0, y0: recordedBox.y0, x1: recordedBox.x1, y1: recordedBox.y1 } : hueLitBox(t0, ['cyan', 'magenta']);
  const boxSource = recordedBox ? (recordedBox.source || 'recorded') : 'hue-bbox-fallback';
  if (!box) throw new Error('no LED region in saloma-t0.png — recapture motion first');

  const controlD = pixels.diff(t0, cP, box, 16);
  const controlNT = nonTargetPct(t0, cP, box);
  const ledPct = Math.max(5, Math.ceil(controlD.changedPct * 1.5 + 1));
  const nonTargetThresh = Math.max(2, controlNT * 3);

  // 1) train-static: real pair, rain-grade changedPx but no coherent centroid shift.
  {
    const whole = pixels.diff(tr0, tr2, null, 16);
    const c0 = cyanCentroid(tr0), c2 = cyanCentroid(tr2);
    const dx = c0 && c2 ? Math.abs(c2.x - c0.x) : 0;
    const mode = trainVerdict(true, whole.changedPx, dx);
    cases.push({ name: 'train-static', pass: mode === 'train_static', verdict: mode || 'PASS', failMode: mode, metrics: { changedPx: whole.changedPx, centroidDx: Number(dx.toFixed(1)) } });
  }
  // 2) same-phase-led-as-motion: control pair judged as motion stays below
  // threshold with EXACTLY the period-alias mode (WR-08: no null acceptance).
  {
    const mode = ledVerdict(controlD.changedPct, controlD.changedPct, controlNT, controlNT, 0, ledPct);
    const pass = mode === 'led_period_alias' && controlD.changedPct < ledPct;
    cases.push({ name: 'same-phase-led-as-motion', pass, verdict: mode || 'PASS', failMode: mode, metrics: { controlPct: Number(controlD.changedPct.toFixed(3)), ledPct, boxSource } });
  }
  // 3) camera-moved: frame B shifted 12px. The NT arm alone does NOT catch a
  // 12px shift in this dark frame (2.85% < calibrated 4.04% tolerance — rain
  // ambient is high); the matrix-readback arm (primary in real captures,
  // measured diff exactly 0 on the real pair) names it. Both arms recorded.
  {
    const shifted = shiftImage(t0, 12);
    const nt = nonTargetPct(t0, shifted, box);
    const inside = pixels.diff(t0, shifted, box, 16);
    const mode = ledVerdict(inside.changedPct, controlD.changedPct, nt, controlNT, 0.5);
    cases.push({ name: 'camera-moved', pass: mode === 'camera_moved', verdict: mode || 'PASS', failMode: mode, metrics: { nonTargetPct: Number(nt.toFixed(3)), threshold: Number(nonTargetThresh.toFixed(3)), matrixDiffSimulated: 0.5, note: 'NT arm insensitive to 12px shift in dark frame; matrix arm catches it' } });
  }
  // 4) led-control-failed: 6%-of-region luma noise in the control frame.
  {
    const noisy = { width: cP.width, height: cP.height, data: new Uint8ClampedArray(cP.data) };
    let seed = 1234567;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const rx0 = Math.floor(box.x0 * cP.width), rx1 = Math.ceil(box.x1 * cP.width);
    const ry0 = Math.floor(box.y0 * cP.height), ry1 = Math.ceil(box.y1 * cP.height);
    for (let y = ry0; y < ry1; y++) {
      for (let x = rx0; x < rx1; x++) {
        if (rnd() > 0.3) continue;
        const o = (y * cP.width + x) * 4;
        const d = rnd() > 0.5 ? 42 : -42;
        noisy.data[o] = Math.max(0, Math.min(255, noisy.data[o] + d));
        noisy.data[o + 1] = Math.max(0, Math.min(255, noisy.data[o + 1] + d));
        noisy.data[o + 2] = Math.max(0, Math.min(255, noisy.data[o + 2] + d));
      }
    }
    const nd = pixels.diff(t0, noisy, box, 16);
    // WR-08: threshold is the OUTER ledPct from the real control pair, so
    // the noisy control names led_control_failed (not period_alias).
    const mode = ledVerdict(nd.changedPct, nd.changedPct, controlNT, controlNT, 0, ledPct);
    cases.push({ name: 'led-control-failed', pass: mode === 'led_control_failed' && nd.changedPct >= ledPct, verdict: mode || 'PASS', failMode: mode, metrics: { noisyControlPct: Number(nd.changedPct.toFixed(3)), ledPct } });
  }
  // 5) no-instances: zero consists found -> no_instances regardless of pixels.
  {
    const mode = trainVerdict(false, 99999, 999);
    cases.push({ name: 'no-instances', pass: mode === 'no_instances', verdict: mode, failMode: mode, metrics: {} });
  }
  // 6) led-period-alias: same-phase pair (t0 vs cP) as the motion pair.
  {
    const mode = ledVerdict(controlD.changedPct, controlD.changedPct, controlNT, controlNT, 0, ledPct);
    cases.push({ name: 'led-period-alias', pass: mode === 'led_period_alias', verdict: mode || 'PASS', failMode: mode, metrics: { motionPct: Number(controlD.changedPct.toFixed(3)), controlPct: Number(controlD.changedPct.toFixed(3)), boxSource } });
  }

  const ok = cases.every((c) => c.pass);
  console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', cases, recorded: { verdict: motionDoc.verdict, pairs: (motionDoc.pairs || []).map((p) => ({ prefix: p.prefix, failMode: p.failMode })) } }));
  process.exitCode = ok ? 0 : 1;
}

main().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
