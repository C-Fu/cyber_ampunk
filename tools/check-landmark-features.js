// Landmark feature gate (Phase 13, VER-03): each landmark judged on its
// DEFINING features inside its projected feature region (geometry-derived,
// recorded camera) — not mere presence. Reads the --shots capture outputs.
//   node tools/check-landmark-features.js [--build <dir>] [--shots <dir>]
//   node tools/check-landmark-features.js --self-check
// Exit 0 iff every feature assertion passes. Last line: verdict JSON.
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const pixels = require('../toolkit/lib/pixels.js');
const LM = require('./landmarks/data.js');

const ROOT = path.resolve(__dirname, '..');
const argv = process.argv;
const buildDir = (() => { const i = argv.indexOf('--build'); return i !== -1 && argv[i + 1] ? argv[i + 1] : path.join(ROOT, 'builds', 'ampang'); })();
const shotsDir = (() => { const i = argv.indexOf('--shots'); return i !== -1 && argv[i + 1] ? argv[i + 1] : path.join(ROOT, 'builds', 'verify-artifacts', 'landmarks'); })();

async function readKitGlb(file) {
  const { NodeIO } = require('@gltf-transform/core');
  const { KHRMeshQuantization, EXTMeshoptCompression } = require('@gltf-transform/extensions');
  const { MeshoptDecoder } = require('meshoptimizer');
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions([KHRMeshQuantization, EXTMeshoptCompression]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  return io.read(file);
}

// World-space bbox of a kit node's vertices carrying the listed _MATID rows
// (rows=null -> whole node). Placement from map.landmarks via data.js table.
function rowWorldBox(doc, nodeName, rows, placement, groundY) {
  const node = doc.getRoot().listNodes().find((n) => n.getName() === nodeName);
  if (!node || !node.getMesh()) return null;
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  let found = 0;
  const s = placement.scale || 1;
  const cr = Math.cos(placement.rotY || 0), sr = Math.sin(placement.rotY || 0);
  const toWorld = (lx, ly, lz) => [
    placement.x + (lx * cr + lz * sr) * s,
    groundY + (placement.yOff || 0) + ly * s,
    placement.z + (-lx * sr + lz * cr) * s,
  ];
  for (const prim of node.getMesh().listPrimitives()) {
    const pos = prim.getAttribute('POSITION');
    const mid = prim.getAttribute('_MATID');
    if (!pos) continue;
    const wide = mid && mid.getType && mid.getType() === 'VEC4';
    const n = pos.getCount();
    for (let v = 0; v < n; v++) {
      if (rows && mid) {
        const mv = Math.round(mid.getArray()[wide ? v * 4 : v]);
        if (!rows.includes(mv)) continue;
      }
      const p = pos.getElement(v, []);
      const w = toWorld(p[0], p[1], p[2]);
      found++;
      for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], w[k]); mx[k] = Math.max(mx[k], w[k]); }
    }
  }
  if (!found) return null;
  const corners = [];
  for (const x of [mn[0], mx[0]]) for (const y of [mn[1], mx[1]]) for (const z of [mn[2], mx[2]]) corners.push([x, y, z]);
  return { min: mn, max: mx, corners };
}

function projectBox(box, camPos, target, fovDeg, imgW, imgH) {
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
  const fwd = norm(sub(target, camPos));
  const right = norm(cross(fwd, [0, 1, 0]));
  const up = cross(right, fwd);
  const tanV = Math.tan(((fovDeg * Math.PI) / 180) / 2);
  const tanH = tanV * (imgW / imgH);
  const pts = box.corners.map((c) => {
    const rel = sub(c, camPos);
    const z = rel[0] * fwd[0] + rel[1] * fwd[1] + rel[2] * fwd[2];
    const x = rel[0] * right[0] + rel[1] * right[1] + rel[2] * right[2];
    const y = rel[0] * up[0] + rel[1] * up[1] + rel[2] * up[2];
    if (z <= 0) return null;
    return [((x / z) / tanH * 0.5 + 0.5) * imgW, (0.5 - (y / z) / tanV * 0.5) * imgH];
  }).filter(Boolean);
  if (!pts.length) return null;
  return {
    minX: Math.max(0, Math.floor(Math.min(...pts.map((p) => p[0])))),
    maxX: Math.min(imgW, Math.ceil(Math.max(...pts.map((p) => p[0])))),
    minY: Math.max(0, Math.floor(Math.min(...pts.map((p) => p[1])))),
    maxY: Math.min(imgH, Math.ceil(Math.max(...pts.map((p) => p[1])))),
    pts,
  };
}

const HUE_TESTS = {
  amber: (h) => h >= 28 && h <= 58,
  red: (h) => h < 15 || h > 345,
  green: (h) => h >= 85 && h <= 160,
  cyan: (h) => h >= 160 && h <= 200,
  magenta: (h) => h >= 280 && h <= 335,
};
function hueCounts(img, box, sMin, vMin) {
  const counts = {};
  let union = 0;
  for (let y = box.minY; y < box.maxY && y < img.height; y++) {
    for (let x = box.minX; x < box.maxX && x < img.width; x++) {
      const o = (y * img.width + x) * 4;
      const { h, s, v } = pixels.hsv(img.data[o], img.data[o + 1], img.data[o + 2]);
      if (s < sMin || v < vMin) continue;
      for (const [name, test] of Object.entries(HUE_TESTS)) {
        if (test(h)) { counts[name] = (counts[name] || 0) + 1; union++; break; }
      }
    }
  }
  return { counts, union, classesPresent: Object.keys(counts).filter((k) => counts[k] > 0).length };
}

function readJson(p) { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); }
function loadImg(rel) {
  const p = path.isAbsolute(rel) ? rel : path.join(shotsDir, path.basename(rel));
  return pixels.decodePng(fs.readFileSync(p));
}
function placementOf(name) {
  const row = LM.byName(name);
  return row ? row.placement : null;
}

async function checkFeatures(ctx) {
  const { doc, manifest, captureDoc, groundY } = ctx;
  const results = {};
  const camOf = (name, close) => {
    const shot = manifest.shots.find((s) => s.name === name);
    if (close && shot && shot.stationClose && shot.stationClose.frame) {
      const f = shot.stationClose.frame;
      return { pos: f.after, target: f.target, fov: f.fov || 62 };
    }
    const c = (captureDoc.camera || []).find((x) => x.name === name);
    const f = close ? (c && c.close && c.close.frame) : (c && c.frame);
    return f && f.after && f.target ? { pos: f.after, target: f.target, fov: f.fov || 62 } : null;
  };

  // Batu Caves foot: gold statue + rainbow stairs inside the row-projected box.
  {
    const name = 'twr_batu_caves';
    const shot = manifest.shots.find((s) => s.name === name && s.close);
    const cam = camOf(name, true);
    let pass = false, metrics = {}, failedAssertion = 'missing';
    if (shot && cam && shot.inView !== false) {
      const img = loadImg(shot.close);
      const pl = placementOf(name);
      const box = rowWorldBox(doc, name, [26, 25, 43, 18, 16, 17], pl, groundY);
      const region = box && projectBox(box, cam.pos, cam.target, cam.fov, img.width, img.height);
      if (region) {
        const { counts, union, classesPresent } = hueCounts(img, region, 0.35, 0.45);
        metrics = { union, amber: counts.amber || 0, red: counts.red || 0, green: counts.green || 0, classesPresent, region };
        pass = union >= 2000 && (counts.amber || 0) >= 400 && (counts.red || 0) >= 250 && (counts.green || 0) >= 250 && classesPresent >= 4;
        failedAssertion = pass ? null : 'batu-colour-counts';
      } else failedAssertion = 'batu-region';
    }
    results.batu = { pass, failedAssertion, metrics };
  }

  // Saloma fascia: LED colour + resolvable lattice.
  {
    const name = 'twr_saloma_link';
    const shot = manifest.shots.find((s) => s.name === name);
    let pass = false, metrics = {}, failedAssertion = 'missing';
    if (shot && shot.fascia && shot.inView !== false) {
      const img = loadImg(shot.fascia.file);
      const st = pixels.regionStats(img, 0.2, 0.35, 0.8, 0.65);
      let bestPeaks = 0;
      for (let y = Math.floor(img.height * 0.4); y < img.height * 0.6; y++) {
        const peaks = pixels.rowPeaks(img, y, Math.floor(img.width * 0.2), Math.floor(img.width * 0.8), 6, 10);
        if (peaks.length > bestPeaks) bestPeaks = peaks.length;
      }
      metrics = {
        cyanPct: Number((st.hue.cyan * 100).toFixed(3)),
        magentaPct: Number((st.hue.magenta * 100).toFixed(3)),
        nearWhitePct: Number((st.nearWhiteShare * 100).toFixed(3)),
        latticePeaks: bestPeaks,
      };
      pass = metrics.cyanPct >= 2 && metrics.magentaPct >= 0.5 && metrics.nearWhitePct <= 1 && bestPeaks >= 12;
      failedAssertion = pass ? null : 'saloma-led-or-lattice';
    }
    results.saloma = { pass, failedAssertion, metrics };
  }

  // KL Tower: taper + pod + lit crown from the silhouette column.
  {
    const name = 'twr_kl_tower';
    const shot = manifest.shots.find((s) => s.name === name);
    const cam = camOf(name, false);
    let pass = false, metrics = {}, failedAssertion = 'missing';
    if (shot && cam && shot.inView !== false) {
      const img = loadImg(shot.file);
      const pl = placementOf(name);
      const topY = groundY + 278.4 * pl.scale;
      const axisBox = { corners: [[pl.x, groundY, pl.z], [pl.x, topY, pl.z]] };
      const proj = projectBox({ corners: [...axisBox.corners, [pl.x, (groundY + topY) / 2, pl.z]] }, cam.pos, cam.target, cam.fov, img.width, img.height);
      if (proj) {
        const yBot = Math.round(proj.pts[0][1]), yTop = Math.round(proj.pts[1][1]);
        const xBot = proj.pts[0][0], xTop = proj.pts[1][0];
        const axisXAt = (y) => {
          const t = yBot === yTop ? 0 : (y - yTop) / (yBot - yTop);
          return Math.round(xTop + (xBot - xTop) * t);
        };
        // Sky colour from frame corners.
        const cornerPix = [];
        for (const [cx, cy] of [[5, 5], [img.width - 6, 5], [5, img.height - 6], [img.width - 6, img.height - 6]]) {
          const o = (cy * img.width + cx) * 4;
          cornerPix.push([img.data[o], img.data[o + 1], img.data[o + 2]]);
        }
        const sky = [0, 1, 2].map((k) => cornerPix.reduce((a, p) => a + p[k], 0) / cornerPix.length);
        const isTower = (x, y) => {
          if (x < 0 || x >= img.width || y < 0 || y >= img.height) return false;
          const o = (y * img.width + x) * 4;
          const d = Math.hypot(img.data[o] - sky[0], img.data[o + 1] - sky[1], img.data[o + 2] - sky[2]);
          return d > 28;
        };
        const widthAt = (y) => {
          const ax = axisXAt(y);
          if (!isTower(ax, y)) return 0;
          let lo = ax, hi = ax;
          // Bounded to the axis neighbourhood: an unbounded run measures the
          // whole cityscape row, not the tower silhouette.
          while (lo > ax - 45 && isTower(lo - 1, y)) lo--;
          while (hi < ax + 45 && isTower(hi + 1, y)) hi++;
          if (hi - lo + 1 > 90) return 0; // runaway background, not silhouette
          return hi - lo + 1;
        };
        const span = Math.max(1, yBot - yTop);
        const at = (frac) => widthAt(Math.round(yTop + span * (1 - frac)));
        const wBase = at(0.03), wMid = at(0.5);
        let podW = 0, podFrac = 0;
        for (let f = 0.5; f <= 0.75; f += 0.01) {
          const w = at(f);
          if (w > podW) { podW = w; podFrac = f; }
        }
        const abovePod = at(Math.min(0.98, podFrac + 0.08));
        let crownLit = 0;
        for (let y = yTop; y < yTop + span * 0.15; y++) {
          const axY = axisXAt(y);
          for (let x = axY - 8; x <= axY + 8; x++) {
            if (x < 0 || x >= img.width || y < 0 || y >= img.height) continue;
            const o = (y * img.width + x) * 4;
            const { h, s, v } = pixels.hsv(img.data[o], img.data[o + 1], img.data[o + 2]);
            if (v > 0.6 && (s < 0.25 || (h >= 160 && h <= 200))) crownLit++;
          }
        }
        metrics = { wBase, wMid, podW, podFrac: Number(podFrac.toFixed(2)), abovePod, crownLit };
        pass = wBase >= 1.3 * wMid && podW >= 1.3 * abovePod && crownLit > 20;
        failedAssertion = pass ? null : 'kl-tower-silhouette';
      }
    }
    results.klTower = { pass, failedAssertion, metrics };
  }

  // Ampang Point: >=3 storey bands + cyan crown share.
  {
    const name = 'twr_ampang_point';
    const shot = manifest.shots.find((s) => s.name === name);
    const cam = camOf(name, false);
    let pass = false, metrics = {}, failedAssertion = 'missing';
    if (shot && cam && shot.inView !== false) {
      const img = loadImg(shot.file);
      const pl = placementOf(name);
      const box = rowWorldBox(doc, name, null, pl, groundY);
      const region = box && projectBox(box, cam.pos, cam.target, cam.fov, img.width, img.height);
      if (region) {
        // Centre-strip scan: a row is lit when >=25% of the central strip
        // (centre ±12.5% of region width) is bright — window grids are sparse
        // in a single pixel column but read as bands across the strip.
        const stripW = Math.max(4, Math.floor((region.maxX - region.minX) * 0.125));
        const cx = Math.round((region.minX + region.maxX) / 2);
        let bands = 0, inBand = false, gap = 0;
        for (let y = region.minY; y < region.maxY; y++) {
          let litCount = 0, cnt = 0;
          for (let x = cx - stripW; x <= cx + stripW; x++) {
            if (x < 0 || x >= img.width) continue;
            const o = (y * img.width + x) * 4;
            if (pixels.luma(img.data[o], img.data[o + 1], img.data[o + 2]) > 90) litCount++;
            cnt++;
          }
          const lit = cnt > 0 && litCount / cnt >= 0.25;
          if (lit && !inBand) { bands++; inBand = true; gap = 0; }
          else if (lit) gap = 0;
          else if (inBand && ++gap >= 3) inBand = false;
        }
        const { counts } = hueCounts(img, region, 0.25, 0.45);
        const regionPx = Math.max(1, (region.maxX - region.minX) * (region.maxY - region.minY));
        const cyanPct = ((counts.cyan || 0) / regionPx) * 100;
        metrics = { bands, cyanPct: Number(cyanPct.toFixed(3)) };
        pass = bands >= 3 && cyanPct >= 0.3;
        failedAssertion = pass ? null : 'ampang-bands-or-crown';
      }
    }
    results.ampangPoint = { pass, failedAssertion, metrics };
  }

  // Stations: >=6 letter shapes >=25px in the name-board box.
  results.stations = {};
  for (const name of ['twr_lrt_cempaka', 'twr_lrt_cahaya', 'twr_lrt_pandan_indah']) {
    const shot = manifest.shots.find((s) => s.name === name);
    const useClose = !!(shot && shot.stationClose && shot.stationClose.file);
    const cam = camOf(name, useClose);
    let pass = false, metrics = {}, failedAssertion = 'missing';
    if (shot && cam && shot.inView !== false) {
      const img = loadImg(useClose ? shot.stationClose.file : shot.file);
      const pl = placementOf(name);
      const box = rowWorldBox(doc, name, [51], pl, groundY);
      const region = box && projectBox(box, cam.pos, cam.target, cam.fov, img.width, img.height);
      if (region) {
        const w = region.maxX - region.minX, h = region.maxY - region.minY;
        const mask = new Uint8Array(w * h);
        for (let yy = 0; yy < h; yy++) {
          for (let xx = 0; xx < w; xx++) {
            const o = ((region.minY + yy) * img.width + (region.minX + xx)) * 4;
            const { h: hue, s, v } = pixels.hsv(img.data[o], img.data[o + 1], img.data[o + 2]);
            if (s >= 0.25 && v >= 0.45 && hue >= 160 && hue <= 200) mask[yy * w + xx] = 1;
          }
        }
        // One-pixel dilation closes rain-streak gaps and diagonal joints that
        // would otherwise fragment stroke-built letters under 4-connectivity.
        const dilated = new Uint8Array(mask);
        for (let yy = 0; yy < h; yy++) {
          for (let xx = 0; xx < w; xx++) {
            if (!mask[yy * w + xx]) continue;
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
              const nx = xx + dx, ny = yy + dy;
              if (nx >= 0 && nx < w && ny >= 0 && ny < h) dilated[ny * w + nx] = 1;
            }
          }
        }
        const comps = pixels.connectedComponents({ width: w, height: h, data: dilated });
        const letters = comps.filter((c) => c.heightPx >= 25);
        metrics = { components: comps.length, letters: letters.length, region: { w, h } };
        pass = letters.length >= 6;
        failedAssertion = pass ? null : 'station-name-letters';
      }
    }
    results.stations[name] = { pass, failedAssertion, metrics };
  }

  const all = [
    results.batu.pass, results.saloma.pass, results.klTower.pass, results.ampangPoint.pass,
    ...Object.values(results.stations).map((s) => s.pass),
  ];
  return { ok: all.every(Boolean), results };
}

async function main() {
  const kitGlb = path.join(buildDir, 'models', 'game', 'city', 'kit.glb');
  const doc = await readKitGlb(kitGlb);
  const manifest = readJson(path.join(shotsDir, '13-landmarks.json'));
  const captureDoc = readJson(path.join(shotsDir, 'capture-landmarks.json'));
  const map = readJson(path.join(buildDir, 'maps', 'ampang', 'map.json'));
  const groundY = Number.isFinite(map.groundY) ? map.groundY : -5.4;
  if (argv.includes('--self-check')) {
    process.exitCode = await selfCheck(doc, manifest, captureDoc, groundY);
    return;
  }
  const r = await checkFeatures({ doc, manifest, captureDoc, groundY });
  const markers = {
    batu: r.results.batu.pass,
    saloma: r.results.saloma.pass,
    klTower: r.results.klTower.pass,
    ampangPoint: r.results.ampangPoint.pass,
    stations: Object.values(r.results.stations).every((s) => s.pass),
  };
  const failed = Object.entries(r.results).filter(([, v]) => v.failedAssertion).map(([k, v]) => `${k}: ${v.failedAssertion}`);
  console.log(JSON.stringify({ ok: r.ok, verdict: r.ok ? 'PASS' : 'FAIL', markers, errors: failed, results: r.results }));
  process.exitCode = r.ok ? 0 : 1;
}

async function selfCheck(doc, manifest, captureDoc, groundY) {
  const cases = [];
  const cloneImg = (img) => ({ width: img.width, height: img.height, data: new Uint8ClampedArray(img.data) });
  // Run feature checks against mutated in-memory frames by temporarily
  // swapping loadImg sources: simplest faithful route is mutating the
  // decoded buffers via a ctx override of loadImg is not available, so the
  // mutants rewrite temp PNGs and point the manifest at them.
  const os = require('node:os');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lmfeat-'));
  const writeMutant = (srcRel, mutate) => {
    const img = loadImg(srcRel);
    const copy = cloneImg(img);
    mutate(copy);
    const out = path.join(tmp, path.basename(srcRel));
    fs.writeFileSync(out, pixels.encodePng(copy.width, copy.height, copy.data));
    return out;
  };
  const run = async (name, mutateManifest, keyword) => {
    const man = JSON.parse(JSON.stringify(manifest));
    mutateManifest(man);
    const r = await checkFeatures({ doc, manifest: man, captureDoc, groundY });
    const flat = [];
    for (const v of Object.values(r.results)) {
      if (v && typeof v === 'object' && 'pass' in v) flat.push(v);
      else if (v && typeof v === 'object') flat.push(...Object.values(v));
    }
    const hit = flat.find((v) => v.failedAssertion === keyword || (v.failedAssertion || '').includes(keyword));
    cases.push({ name, pass: !r.ok && !!hit, verdict: r.ok ? 'PASS' : 'FAIL', failedAssertion: hit?.failedAssertion || flat.find((v) => v.failedAssertion)?.failedAssertion || null });
  };
  // batu-all-plaster-real: desaturate the foot frame entirely -> batu must fail.
  await run('batu-all-plaster-real', (man) => {
    const shot = man.shots.find((s) => s.name === 'twr_batu_caves');
    shot.close = writeMutant(shot.close, (img) => {
      for (let i = 0; i < img.data.length; i += 4) {
        const g = Math.round(pixels.luma(img.data[i], img.data[i + 1], img.data[i + 2]));
        img.data[i] = img.data[i + 1] = img.data[i + 2] = g;
      }
    });
  }, 'batu-colour-counts');
  // saloma-white-slab-real: the saved pre-recolour frame must fail saloma.
  await run('saloma-white-slab-real', (man) => {
    const shot = man.shots.find((s) => s.name === 'twr_saloma_link');
    shot.fascia = { file: path.join(ROOT, 'builds', 'verify-artifacts', 'led-breath', 'before.png') };
  }, 'saloma-led-or-lattice');
  // kl-tower-flat-box: flatten the tower column region to one colour.
  await run('kl-tower-flat-box', (man) => {
    const shot = man.shots.find((s) => s.name === 'twr_kl_tower');
    shot.file = writeMutant(shot.file, (img) => {
      for (let y = 0; y < img.height; y++) {
        for (let x = Math.floor(img.width * 0.44); x < img.width * 0.56; x++) {
          const o = (y * img.width + x) * 4;
          img.data[o] = 40; img.data[o + 1] = 40; img.data[o + 2] = 60;
        }
      }
    });
  }, 'kl-tower-silhouette');
  // ampang-single-band: flatten facade region to one grey.
  await run('ampang-single-band', (man) => {
    const shot = man.shots.find((s) => s.name === 'twr_ampang_point');
    shot.file = writeMutant(shot.file, (img) => {
      for (let y = 0; y < img.height; y++) {
        for (let x = Math.floor(img.width * 0.3); x < img.width * 0.7; x++) {
          const o = (y * img.width + x) * 4;
          img.data[o] = 90; img.data[o + 1] = 90; img.data[o + 2] = 90;
        }
      }
    });
  }, 'ampang-bands-or-crown');
  // station-name-grey: desaturate Cempaka frame -> letter shapes must vanish.
  await run('station-name-grey', (man) => {
    const shot = man.shots.find((s) => s.name === 'twr_lrt_cempaka');
    shot.file = writeMutant(shot.file, (img) => {
      for (let i = 0; i < img.data.length; i += 4) {
        const g = Math.round(pixels.luma(img.data[i], img.data[i + 1], img.data[i + 2]));
        img.data[i] = img.data[i + 1] = img.data[i + 2] = g;
      }
    });
  }, 'station-name-letters');
  // landmark-missing: inView false in manifest -> that landmark must fail.
  await run('landmark-missing', (man) => {
    const shot = man.shots.find((s) => s.name === 'twr_kl_tower');
    shot.inView = false;
    shot.file = path.join(tmp, 'does-not-exist.png');
  }, 'missing');
  const ok = cases.every((c) => c.pass);
  console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', cases }));
  return ok ? 0 : 1;
}

main().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
