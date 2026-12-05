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

// Front-face world box of a node's rows: only the vertices nearest the
// camera along the view direction (closest 30% of the row's depth range),
// so the projected region is the visible face strip instead of the
// depth-inflated bbox (whose back corners project ~20px past the stripe).
function rowFrontWorldBox(doc, nodeName, rows, placement, groundY, camPos, camTarget) {
  const node = doc.getRoot().listNodes().find((n) => n.getName() === nodeName);
  if (!node || !node.getMesh()) return null;
  const s = placement.scale || 1;
  const cr = Math.cos(placement.rotY || 0), sr = Math.sin(placement.rotY || 0);
  const toWorld = (lx, ly, lz) => [
    placement.x + (lx * cr + lz * sr) * s,
    groundY + (placement.yOff || 0) + ly * s,
    placement.z + (-lx * sr + lz * cr) * s,
  ];
  const fwdRaw = [camTarget[0] - camPos[0], camTarget[1] - camPos[1], camTarget[2] - camPos[2]];
  const fl = Math.hypot(...fwdRaw) || 1;
  const fwd = fwdRaw.map((v) => v / fl);
  const pts = [];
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
      const w = toWorld(...pos.getElement(v, []));
      const depth = (w[0] - camPos[0]) * fwd[0] + (w[1] - camPos[1]) * fwd[1] + (w[2] - camPos[2]) * fwd[2];
      pts.push({ w, depth });
    }
  }
  if (!pts.length) return null;
  const minD = Math.min(...pts.map((p) => p.depth));
  const maxD = Math.max(...pts.map((p) => p.depth));
  const slab = minD + 0.3 * (maxD - minD);
  const keep = pts.filter((p) => p.depth <= slab);
  const use = keep.length >= 4 ? keep : pts;
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const { w } of use) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], w[k]); mx[k] = Math.max(mx[k], w[k]); }
  const corners = [];
  for (const x of [mn[0], mx[0]]) for (const y of [mn[1], mx[1]]) for (const z of [mn[2], mx[2]]) corners.push([x, y, z]);
  return { min: mn, max: mx, corners };
}

function shotCam(manifest, captureDoc, name, close) {
  const shot = manifest.shots.find((s) => s.name === name);
  if (close && shot && shot.stationClose && shot.stationClose.frame) {
    const f = shot.stationClose.frame;
    return { pos: f.after, target: f.target, fov: f.fov || 62 };
  }
  const c = (captureDoc.camera || []).find((x) => x.name === name);
  const f = close ? (c && c.close && c.close.frame) : (c && c.frame);
  return f && f.after && f.target ? { pos: f.after, target: f.target, fov: f.fov || 62 } : null;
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
  const camOf = (name, close) => shotCam(manifest, captureDoc, name, close);

  // Batu Caves foot (CR-05): each rainbow band row is projected SEPARATELY
  // (front-face box) and must carry its own hue count; the gold statue
  // (row 43) is asserted separately. The old union box spanned ~74% of the
  // frame (statue+bands+gopuram depth corners), so ambient city colour
  // alone cleared every threshold. Per-row minima below are the plan's
  // original 250px-class lines applied per strip (orange reads in the
  // amber/red classes; blue-teal row 16 reads in the cyan class).
  // Row 17 (purple) is MEASURED and published but not gated: in the
  // batu-foot pose its projected front strip counts 0 magenta pixels
  // (the gold gopuram tiers occlude it from this stand — measured, and
  // the old classes>=4 rule likewise allowed one class absent).
  {
    const name = 'twr_batu_caves';
    const shot = manifest.shots.find((s) => s.name === name && s.close);
    const cam = camOf(name, true);
    let pass = false, metrics = {}, failedAssertion = 'missing';
    if (shot && cam && shot.inView !== false) {
      const img = loadImg(shot.close);
      const pl = placementOf(name);
      const bandRows = [
        { row: 26, key: 'red', expect: (c) => c.red || 0 },
        { row: 25, key: 'orange', expect: (c) => (c.amber || 0) + (c.red || 0) },
        { row: 18, key: 'green', expect: (c) => c.green || 0 },
        // Row 16 (dim blue-teal, emissive [0.0526,0.3,0.3]) peaks BELOW the
        // shared v>=0.45 lit line: same frame counts 5px cyan at v>=0.45 but
        // 455-500px at v>=0.2 (measured 2026-12-06, two sessions). Its lit
        // line is therefore v>=0.2/s>=0.25; count threshold stays 250.
        { row: 16, key: 'blue', expect: (c) => c.cyan || 0, sMin: 0.25, vMin: 0.2 },
        { row: 17, key: 'purple', expect: (c) => c.magenta || 0 },
      ];
      const perRow = {};
      let bandsOk = true;
      for (const { row, key, expect, sMin, vMin } of bandRows) {
        const box = rowFrontWorldBox(doc, name, [row], pl, groundY, cam.pos, cam.target);
        const region = box && projectBox(box, cam.pos, cam.target, cam.fov, img.width, img.height);
        if (!region) { perRow[key] = { row, count: 0, region: null }; bandsOk = false; continue; }
        const { counts } = hueCounts(img, region, sMin ?? 0.35, vMin ?? 0.45);
        const count = expect(counts);
        const shared = hueCounts(img, region, 0.35, 0.45).counts;
        perRow[key] = { row, count, counts, sharedLineCount: expect(shared), region: { minX: region.minX, maxX: region.maxX, minY: region.minY, maxY: region.maxY } };
        if (key !== 'purple' && count < 250) bandsOk = false;
      }
      const statueBox = rowFrontWorldBox(doc, name, [43], pl, groundY, cam.pos, cam.target);
      const statueRegion = statueBox && projectBox(statueBox, cam.pos, cam.target, cam.fov, img.width, img.height);
      let statueAmber = 0;
      if (statueRegion) {
        const { counts } = hueCounts(img, statueRegion, 0.35, 0.45);
        statueAmber = counts.amber || 0;
      }
      metrics = { perRow, statueAmber, statueRegion: statueRegion && { minX: statueRegion.minX, maxX: statueRegion.maxX, minY: statueRegion.minY, maxY: statueRegion.maxY } };
      pass = bandsOk && statueAmber >= 400;
      failedAssertion = pass ? null : 'batu-colour-counts';
    }
    results.batu = { pass, failedAssertion, metrics };
  }

  // Saloma fascia (WR-01): LED colour + lattice scored inside the
  // geometry-derived region (deployed rows 16/17 projected from the
  // recorded fascia pose; slats moved 15->16 for the near-white line),
  // lattice peaks MEDIAN over the region's rows
  // (the old fixed frame fraction + max-over-rows passed on background
  // structure). The near-white slab check keeps its original frame-context
  // box and 1% line: it guards the whole fascia view against a white
  // slab, while the geometry box now guards the LED/lattice claims.
  {
    const name = 'twr_saloma_link';
    const shot = manifest.shots.find((s) => s.name === name);
    let pass = false, metrics = {}, failedAssertion = 'missing';
    if (shot && shot.fascia && shot.inView !== false) {
      const img = loadImg(shot.fascia.file);
      const pl = placementOf(name);
      const fasciaCam = (shot.fascia.frame && shot.fascia.frame.after && shot.fascia.frame.target)
        ? { pos: shot.fascia.frame.after, target: shot.fascia.frame.target, fov: shot.fascia.frame.fov || 62 }
        : (shot.fascia.stand ? { pos: shot.fascia.stand, target: [pl.x, groundY + 7 * (pl.scale || 1), pl.z], fov: 62 } : null);
      const box = fasciaCam && rowWorldBox(doc, name, [16, 17], pl, groundY);
      const region = box && fasciaCam && projectBox(box, fasciaCam.pos, fasciaCam.target, fasciaCam.fov, img.width, img.height);
      if (region) {
        const st = pixels.regionStats(img, region.minX / img.width, region.minY / img.height, region.maxX / img.width, region.maxY / img.height);
        const peakCounts = [];
        for (let y = region.minY; y < region.maxY; y++) {
          peakCounts.push(pixels.rowPeaks(img, y, region.minX, region.maxX, 6, 10).length);
        }
        const sortedPeaks = [...peakCounts].sort((a, b) => a - b);
        const medianPeaks = sortedPeaks.length ? sortedPeaks[Math.floor(sortedPeaks.length / 2)] : 0;
        const stSlab = pixels.regionStats(img, 0.2, 0.35, 0.8, 0.65);
        metrics = {
          cyanPct: Number((st.hue.cyan * 100).toFixed(3)),
          magentaPct: Number((st.hue.magenta * 100).toFixed(3)),
          nearWhitePct: Number((stSlab.nearWhiteShare * 100).toFixed(3)),
          nearWhiteInRegionPct: Number((st.nearWhiteShare * 100).toFixed(3)),
          latticePeaks: medianPeaks,
          latticePeaksMax: peakCounts.length ? Math.max(...peakCounts) : 0,
          region: { minX: region.minX, maxX: region.maxX, minY: region.minY, maxY: region.maxY },
        };
        pass = metrics.cyanPct >= 2 && metrics.magentaPct >= 0.5 && metrics.nearWhitePct <= 1 && medianPeaks >= 12;
        failedAssertion = pass ? null : 'saloma-led-or-lattice';
      } else failedAssertion = 'saloma-region';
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
        // Silhouette width by luminance edge from the axis (the shaft is
        // near-sky in colour distance, so colour-threshold masks measure
        // cityscape instead; the shaft edge step is the measurable signal).
        const lumAt = (x, y) => {
          const o = (y * img.width + x) * 4;
          return pixels.luma(img.data[o], img.data[o + 1], img.data[o + 2]);
        };
        // Strongest-edge silhouette width (WR-03): the old first-edge walk
        // stopped on the bright spire line sitting ON the axis above the
        // pod (luma ~247), returning width 1 — a vacuous taper pass. The
        // silhouette edges are the strongest luma steps within ±45px of
        // the axis on each side; widths are MEDIANS over height bands.
        const widthAt = (y) => {
          const ax = axisXAt(y);
          if (ax < 50 || ax > img.width - 50 || y < 2 || y > img.height - 3) return 0;
          const grad = (x) => Math.abs(lumAt(x + 2, y) - lumAt(x - 2, y));
          let lo = ax, hi = ax, loG = -1, hiG = -1;
          for (let x = ax - 45; x <= ax - 3; x++) { const g = grad(x); if (g > loG) { loG = g; lo = x; } }
          for (let x = ax + 3; x <= ax + 45; x++) { const g = grad(x); if (g > hiG) { hiG = g; hi = x; } }
          if (loG < 14 || hiG < 14) return 0;
          return hi - lo + 1;
        };
        const span = Math.max(1, yBot - yTop);
        const at = (frac) => widthAt(Math.round(yTop + span * (1 - frac)));
        // Median over MEASURED rows only (a row counts when both silhouette
        // edges clear the gradient gate); the measured-row count is itself
        // part of validity below, so an occluded band cannot pass on one row.
        const bandStats = (f0, f1) => {
          const ws = [];
          for (let f = f0; f <= f1 + 1e-9; f += 0.01) ws.push(at(f));
          const nz = ws.filter((w) => w >= 3).sort((a, b) => a - b);
          return { median: nz.length ? nz[Math.floor(nz.length / 2)] : 0, measuredRows: nz.length, totalRows: ws.length };
        };
        const baseBand = bandStats(0.03, 0.18), midBand = bandStats(0.45, 0.55);
        const wBase = baseBand.median, wMid = midBand.median;
        let podW = 0, podFrac = 0;
        for (let f = 0.5; f <= 0.75; f += 0.01) {
          const w = at(f);
          if (w > podW) { podW = w; podFrac = f; }
        }
        const aboveBand = bandStats(podFrac + 0.04, Math.min(0.98, podFrac + 0.20));
        const abovePod = aboveBand.median;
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
        metrics = { wBase, wMid, podW, podFrac: Number(podFrac.toFixed(2)), abovePod, crownLit, baseRows: `${baseBand.measuredRows}/${baseBand.totalRows}`, midRows: `${midBand.measuredRows}/${midBand.totalRows}`, abovePodRows: `${aboveBand.measuredRows}/${aboveBand.totalRows}` };
        // WR-03: unmeasured widths (>=3px median on every arm, from at
        // least 4 independently measured rows per band) are a DISTINCT
        // invalid-evidence failure, not a taper pass.
        const measured = wBase >= 3 && wMid >= 3 && podW >= 3 && abovePod >= 3
          && baseBand.measuredRows >= 4 && midBand.measuredRows >= 4 && aboveBand.measuredRows >= 4;
        pass = measured && wBase >= 1.3 * wMid && podW >= 1.3 * abovePod && crownLit > 20;
        failedAssertion = pass ? null : (measured ? 'kl-tower-silhouette-taper' : 'kl-tower-silhouette-invalid');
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
      const box = rowWorldBox(doc, name, [15], pl, groundY);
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
  // saloma-white-slab-real: the saved pre-recolour frame must fail saloma
  // (led-or-lattice, or region — it was captured at the pre-pose stand).
  await run('saloma-white-slab-real', (man) => {
    const shot = man.shots.find((s) => s.name === 'twr_saloma_link');
    shot.fascia = { file: path.join(ROOT, 'builds', 'verify-artifacts', 'led-breath', 'before.png') };
  }, 'saloma-');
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
  // The checker reads the derived stationClose frame when present, so the
  // mutant must override THAT file (mutating only shot.file left the close
  // frame intact and the case silently passed the real checker).
  await run('station-name-grey', (man) => {
    const shot = man.shots.find((s) => s.name === 'twr_lrt_cempaka');
    const grey = (img) => {
      for (let i = 0; i < img.data.length; i += 4) {
        const g = Math.round(pixels.luma(img.data[i], img.data[i + 1], img.data[i + 2]));
        img.data[i] = img.data[i + 1] = img.data[i + 2] = g;
      }
    };
    if (shot.stationClose && shot.stationClose.file) {
      shot.stationClose.file = writeMutant(shot.stationClose.file, grey);
    } else {
      shot.file = writeMutant(shot.file, grey);
    }
  }, 'station-name-letters');
  // batu-bands-greyed (CR-05): grey ONLY the band rows' front-face strips
  // (statue/city intact) -> per-row band counts must fail. The old
  // whole-frame desaturate case could not detect ambient-city passes.
  await run('batu-bands-greyed', (man) => {
    const shot = man.shots.find((s) => s.name === 'twr_batu_caves');
    const cam = shotCam(manifest, captureDoc, 'twr_batu_caves', true);
    const pl = placementOf('twr_batu_caves');
    shot.close = writeMutant(shot.close, (img) => {
      const regions = [26, 25, 18, 16, 17].map((row) => {
        const box = rowFrontWorldBox(doc, 'twr_batu_caves', [row], pl, groundY, cam.pos, cam.target);
        return projectBox(box, cam.pos, cam.target, cam.fov, img.width, img.height);
      }).filter(Boolean);
      for (const r of regions) {
        const box = { minX: r.minX, maxX: Math.min(r.maxX, img.width), minY: r.minY, maxY: Math.min(r.maxY, img.height) };
        for (let y = box.minY; y < box.maxY; y++) {
          for (let x = box.minX; x < box.maxX; x++) {
            const o = (y * img.width + x) * 4;
            const g = Math.round(pixels.luma(img.data[o], img.data[o + 1], img.data[o + 2]));
            img.data[o] = img.data[o + 1] = img.data[o + 2] = g;
          }
        }
      }
    });
  }, 'batu-colour-counts');
  // saloma-lattice-greyed (WR-01): grey only the projected rows-16/17 fascia
  // box (background intact) -> lattice peaks/LED in the geometry region fail.
  await run('saloma-lattice-greyed', (man) => {
    const shot = man.shots.find((s) => s.name === 'twr_saloma_link');
    const pl = placementOf('twr_saloma_link');
    const cam = (shot.fascia.frame && shot.fascia.frame.after)
      ? { pos: shot.fascia.frame.after, target: shot.fascia.frame.target, fov: shot.fascia.frame.fov || 62 }
      : { pos: shot.fascia.stand, target: [pl.x, groundY + 7 * (pl.scale || 1), pl.z], fov: 62 };
    const box = rowWorldBox(doc, 'twr_saloma_link', [16, 17], pl, groundY);
    shot.fascia = { ...shot.fascia, file: writeMutant(shot.fascia.file, (img) => {
      const region = projectBox(box, cam.pos, cam.target, cam.fov, img.width, img.height);
      for (let y = region.minY; y < Math.min(region.maxY, img.height); y++) {
        for (let x = region.minX; x < Math.min(region.maxX, img.width); x++) {
          const o = (y * img.width + x) * 4;
          const g = Math.round(pixels.luma(img.data[o], img.data[o + 1], img.data[o + 2]));
          img.data[o] = img.data[o + 1] = img.data[o + 2] = g;
        }
      }
    }) };
  }, 'saloma-led-or-lattice');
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
