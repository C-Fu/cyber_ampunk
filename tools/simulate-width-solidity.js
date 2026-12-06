// Width solidity simulation (Phase 14, GEO-04): offline boe landuse-solidity
// sim that locks the per-carriageway-way highway width table from measured
// centreline solidity on a synthetic shoreline leg plus the real pinned
// features leg. boe decode: a heightfield cell is solid iff R >= 131 OR
// G >= 127.5, at the 1024x1024 heightfield over a 2400 m square.
//
// Paint recipe mirrored from tools/generate-minimap.js (cited per constant):
//   base canvas [1,255,0]                 generate-minimap.js line 170
//   water carve [1,0,0]                   line 177 (canal) / water polygons
//   curb   [70,255,220]  at width/2 + 5 m lines 209-216 (curbExtraMeters 5.0)
//   edge   [132,255,128] at width/2       lines 220-227
//   asphalt [158,255,128] at width/2-1.2  lines 230-239 (asphaltWidth line 233)
//   bridges overpaint last                lines 242-252
// Paint order: base, water, curb, edge, asphalt, bridges.
// The raster primitives makeCanvas (lines 47-53), setPx (54-58), fillRect
// (59-65) and the strokeLine disc stamp (66-80) are copied below because
// generate-minimap.js does not export them (its exports are render,
// projectPlacement, KIND_STYLE, landmarkDotStyle). The disc offsets are
// precomputed from the same dx*dx + dy*dy <= th*th test; output is identical.
// sharp is never required: the sim works on raw Uint8ClampedArray with its
// own 2048 -> 1024 2x2 box downsample and one separable [1,2,1]/4 blur pass
// (blur leg ON, recorded in the output), approximating the heightfield
// sampling of the shipped recipe.
//
// Lock rule (pre-registered in 14-LOCKS.md, single lower bound): smallest
// candidate at or above max(startWidth - 4 m, STACK floor) reaching at least
// 99 percent solid centreline samples on BOTH legs; never above the ARCH cap;
// if 99 is unreachable the cap locks with a recorded residual gap.
// Floors: motorway 18, trunk 16, primary 14, secondary 11, tertiary 9,
// minor 8, service 4. PPJ reserve widths are never used.
//
// Usage: node tools/simulate-width-solidity.js [--extract <dir>] [--out <dir>]
//   --extract defaults to mods/putrajaya_test/extract (active.json resolves
//     the pin; manifest origin + features.geojson feed the real leg)
//   --out defaults to the phase width-sim directory
// Exit codes: 0 outputs written, 2 harness error.
const fs = require('node:fs');
const path = require('node:path');
const { toGame } = require('../toolkit/lib/geo/project.js');

const REPO = path.resolve(__dirname, '..');
const LOCK_THRESHOLD_PCT = 99;
const CANVAS = 2048;
const GRID = 1024;
const DOMAIN_M = 2400;
const SAMPLE_STEP_M = 2;

const CLASS_DEFS = {
  motorway: { startWidth: 24, archCap: 24, stackFloor: 18, type: 'boulevard' },
  trunk: { startWidth: 20, archCap: 20, stackFloor: 16, type: 'boulevard' },
  primary: { startWidth: 16, archCap: 16, stackFloor: 14, type: 'avenue' },
  secondary: { startWidth: 13, archCap: 13, stackFloor: 11, type: 'avenue' },
  tertiary: { startWidth: 11, archCap: 11, stackFloor: 9, type: 'street' },
  minor: { startWidth: 8, archCap: 8, stackFloor: 8, type: 'street' },
  service: { startWidth: 6, archCap: 6, stackFloor: 4, type: 'street' },
};
const CLASS_NAMES = Object.keys(CLASS_DEFS).sort();
const BASE_RGB = [1, 255, 0];
const WATER_RGB = [1, 0, 0];
const CURB_RGB = [70, 255, 220];
const EDGE_RGB = [132, 255, 128];
const ASPHALT_RGB = [158, 255, 128];

// ---------- tiny raster (copied from tools/generate-minimap.js lines 47-80) ----------
function makeCanvas(w, h, bg) {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    px[i * 4] = bg[0]; px[i * 4 + 1] = bg[1]; px[i * 4 + 2] = bg[2]; px[i * 4 + 3] = 255;
  }
  return px;
}
function setPx(px, w, h, x, y, c) {
  if (x < 0 || y < 0 || x >= w || y >= h) return;
  const i = (y * w + x) * 4;
  px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2];
}
function fillRect(px, w, h, x0, y0, rw, rh, c) {
  for (let y = y0; y < y0 + rh; y++) {
    for (let x = x0; x < x0 + rw; x++) {
      setPx(px, w, h, x, y, c);
    }
  }
}
// Disc offsets precomputed from the copied disc test (dx*dx + dy*dy <= th*th,
// generate-minimap.js lines 66-80); stamping identical pixels, faster loop.
const discCache = new Map();
function discOffsets(thickness) {
  let offs = discCache.get(thickness);
  if (!offs) {
    offs = [];
    const thSq = thickness * thickness;
    for (let dy = -thickness; dy <= thickness; dy++) {
      for (let dx = -thickness; dx <= thickness; dx++) {
        if (dx * dx + dy * dy <= thSq) offs.push([dx, dy]);
      }
    }
    discCache.set(thickness, offs);
  }
  return offs;
}
function strokeLine(px, w, h, x0, y0, x1, y1, c, thickness) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2 + 1;
  const offs = discOffsets(thickness);
  for (let s = 0; s <= steps; s++) {
    const x = Math.round(x0 + (x1 - x0) * s / steps);
    const y = Math.round(y0 + (y1 - y0) * s / steps);
    for (let k = 0; k < offs.length; k++) {
      setPx(px, w, h, x + offs[k][0], y + offs[k][1], c);
    }
  }
}

// ---------- geometry helpers ----------
function toPx2048(x, z) {
  return [
    Math.round((x + DOMAIN_M / 2) / DOMAIN_M * (CANVAS - 1)),
    Math.round((z + DOMAIN_M / 2) / DOMAIN_M * (CANVAS - 1)),
  ];
}
function toPx1024(x, z) {
  return [
    Math.max(0, Math.min(GRID - 1, Math.round((x + DOMAIN_M / 2) / DOMAIN_M * (GRID - 1)))),
    Math.max(0, Math.min(GRID - 1, Math.round((z + DOMAIN_M / 2) / DOMAIN_M * (GRID - 1)))),
  ];
}
function linePartsOf(geom) {
  if (!geom) return [];
  if (geom.type === 'LineString') return [geom.coordinates];
  if (geom.type === 'MultiLineString') return geom.coordinates;
  if (geom.type === 'Polygon') return Array.isArray(geom.coordinates) && geom.coordinates.length ? [geom.coordinates[0]] : [];
  if (geom.type === 'MultiPolygon') return geom.coordinates.map((p) => p[0]).filter(Boolean);
  return [];
}
function polygonRingsOf(geom) {
  if (!geom) return [];
  if (geom.type === 'Polygon') return [geom.coordinates];
  if (geom.type === 'MultiPolygon') return geom.coordinates;
  return [];
}

// Even-odd scanline fill of projected polygon rings (shells + holes) in px.
function fillPolygonsPx(px, w, h, polysPx, c) {
  const edges = [];
  let minY = Infinity;
  let maxY = -Infinity;
  for (const poly of polysPx) {
    for (const ring of poly) {
      const pts = ring.slice();
      if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        if (a[1] === b[1]) continue;
        edges.push([a[0], a[1], b[0], b[1]]);
        if (a[1] < minY) minY = a[1];
        if (a[1] > maxY) maxY = a[1];
      }
    }
  }
  if (!edges.length) return;
  const y0 = Math.max(0, Math.floor(minY));
  const y1 = Math.min(h - 1, Math.ceil(maxY));
  for (let y = y0; y <= y1; y++) {
    const xs = [];
    for (const e of edges) {
      const yA = e[1];
      const yB = e[3];
      if ((yA <= y && y < yB) || (yB <= y && y < yA)) {
        xs.push(e[0] + (y - yA) * (e[2] - e[0]) / (yB - yA));
      }
    }
    if (xs.length < 2) continue;
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const xa = Math.max(0, Math.ceil(xs[i]));
      const xb = Math.min(w - 1, Math.floor(xs[i + 1]));
      for (let x = xa; x <= xb; x++) setPx(px, w, h, x, y, c);
    }
  }
}

// 2048 -> 1024 2x2 box average per channel, then one separable [1,2,1]/4
// blur pass (horizontal then vertical, edge-replicated). Returns 1024 grid.
function downsampleBlur(px2048) {
  const small = new Uint8ClampedArray(GRID * GRID * 4);
  for (let gy = 0; gy < GRID; gy++) {
    for (let gx = 0; gx < GRID; gx++) {
      const di = (gy * GRID + gx) * 4;
      const x2 = gx * 2;
      const y2 = gy * 2;
      const i00 = (y2 * CANVAS + x2) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + CANVAS * 4;
      const i11 = i01 + 4;
      small[di] = (px2048[i00] + px2048[i10] + px2048[i01] + px2048[i11]) / 4;
      small[di + 1] = (px2048[i00 + 1] + px2048[i10 + 1] + px2048[i01 + 1] + px2048[i11 + 1]) / 4;
      small[di + 2] = (px2048[i00 + 2] + px2048[i10 + 2] + px2048[i01 + 2] + px2048[i11 + 2]) / 4;
      small[di + 3] = 255;
    }
  }
  const tmp = new Uint8ClampedArray(small);
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const xl = x > 0 ? x - 1 : x;
      const xr = x < GRID - 1 ? x + 1 : x;
      const di = (y * GRID + x) * 4;
      const li = (y * GRID + xl) * 4;
      const ri = (y * GRID + xr) * 4;
      for (let ch = 0; ch < 3; ch++) {
        tmp[di + ch] = (small[li + ch] + 2 * small[di + ch] + small[ri + ch]) / 4;
      }
    }
  }
  const out = new Uint8ClampedArray(small);
  for (let y = 0; y < GRID; y++) {
    const yu = y > 0 ? y - 1 : y;
    const yd = y < GRID - 1 ? y + 1 : y;
    for (let x = 0; x < GRID; x++) {
      const di = (y * GRID + x) * 4;
      const ui = (yu * GRID + x) * 4;
      const dIdx = (yd * GRID + x) * 4;
      for (let ch = 0; ch < 3; ch++) {
        out[di + ch] = (tmp[ui + ch] + 2 * tmp[di + ch] + tmp[dIdx + ch]) / 4;
      }
    }
  }
  return out;
}

function isSolid(grid, gx, gy) {
  const i = (gy * GRID + gx) * 4;
  return grid[i] >= 131 || grid[i + 1] >= 127.5;
}

// Sample polylines (game metres) at steps of at most 2 m on the 1024 grid.
function samplePolylines(grid, polylinesGame) {
  let solid = 0;
  let total = 0;
  for (const line of polylinesGame) {
    if (!Array.isArray(line) || line.length < 2) continue;
    const pts = [];
    for (let s = 0; s + 1 < line.length; s++) {
      const a = line[s];
      const b = line[s + 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.max(1, Math.ceil(len / SAMPLE_STEP_M));
      for (let k = 0; k < n; k++) {
        const t = k / n;
        pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    pts.push([line[line.length - 1][0], line[line.length - 1][1]]);
    for (const p of pts) {
      const gp = toPx1024(p[0], p[1]);
      total++;
      if (isSolid(grid, gp[0], gp[1])) solid++;
    }
  }
  return { solid, total };
}

function round2(v) { return Math.round(v * 100) / 100; }
function pctOf(solid, total) {
  return total === 0 ? 100 : round2(100 * solid / total);
}

// Paint one width's curb/edge/asphalt layers for game-metre polylines
// (generate-minimap recipe thicknesses; bridges overpaint last by caller).
function paintRoadAtWidth(canvas, polylinesGame, widthM) {
  const thCurb = Math.max(2, Math.round((widthM / 2 + 5) / DOMAIN_M * CANVAS));
  const thEdge = Math.max(2, Math.round((widthM / 2) / DOMAIN_M * CANVAS));
  const thAsphalt = Math.max(1, Math.round(Math.max(1, widthM / 2 - 1.2) / DOMAIN_M * CANVAS));
  const pxLines = polylinesGame.map((line) => line.map((p) => toPx2048(p[0], p[1])));
  const layers = [[CURB_RGB, thCurb], [EDGE_RGB, thEdge], [ASPHALT_RGB, thAsphalt]];
  for (const [color, th] of layers) {
    for (const pl of pxLines) {
      for (let i = 0; i + 1 < pl.length; i++) {
        strokeLine(canvas, CANVAS, CANVAS, pl[i][0], pl[i][1], pl[i + 1][0], pl[i + 1][1], color, th);
      }
    }
  }
  return thEdge;
}
function paintBridges(canvas, polylinesGame, widthM) {
  const thBr = Math.max(2, Math.round((widthM / 2) / DOMAIN_M * CANVAS));
  for (const line of polylinesGame) {
    const pl = line.map((p) => toPx2048(p[0], p[1]));
    for (let i = 0; i + 1 < pl.length; i++) {
      strokeLine(canvas, CANVAS, CANVAS, pl[i][0], pl[i][1], pl[i + 1][0], pl[i + 1][1], ASPHALT_RGB, thBr);
    }
  }
}

function bucketForClass(rawClass) {
  if (typeof rawClass !== 'string' || !rawClass) return null;
  let cls = rawClass.endsWith('_link') ? rawClass.slice(0, -'_link'.length) : rawClass;
  if (cls === 'residential' || cls === 'unclassified') cls = 'minor';
  return Object.prototype.hasOwnProperty.call(CLASS_DEFS, cls) ? cls : null;
}

function candidatesFor(def) {
  const lo = Math.max(def.startWidth - 4, def.stackFloor);
  const out = [];
  for (let w = lo; w <= def.archCap; w++) out.push(w);
  return out;
}

function insideRepo(absPath) {
  let base = REPO;
  try { base = fs.realpathSync(REPO); } catch { /* lexical base */ }
  let target = path.resolve(absPath);
  try { target = fs.realpathSync(absPath); } catch { /* not yet created: lexical */ }
  const rel = path.relative(base, target);
  return !(rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel));
}

function resolvePin(extractDir) {
  const activePath = path.join(extractDir, 'active.json');
  if (!fs.existsSync(activePath)) throw new Error(`active.json not found in extract dir ${extractDir}`);
  const active = JSON.parse(fs.readFileSync(activePath, 'utf8'));
  if (!active || typeof active.pin !== 'string' || !active.pin) throw new Error('active.json has no pin field');
  const pinDir = path.resolve(extractDir, active.pin);
  const relPin = path.relative(path.resolve(extractDir), pinDir);
  if (relPin === '..' || relPin.startsWith('..' + path.sep) || path.isAbsolute(relPin)) {
    throw new Error(`active.json pin "${active.pin}" escapes the extract root`);
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(pinDir, 'manifest.json'), 'utf8'));
  const features = JSON.parse(fs.readFileSync(path.join(pinDir, 'features.geojson'), 'utf8'));
  return { pin: active.pin, pinDir, manifest, features: Array.isArray(features.features) ? features.features : [] };
}

function runSimulation(opts) {
  const o = opts || {};
  const extractDir = path.resolve(REPO, o.extractDir || 'mods/putrajaya_test/extract');
  const outDir = path.resolve(REPO, o.outDir || '.planning/phases/14-bake-spikes-pinned-extract-shared-geo-module/width-sim');
  if (!insideRepo(extractDir)) throw new Error(`--extract must be inside the repo: ${extractDir}`);
  if (!insideRepo(outDir)) throw new Error(`--out must be inside the repo: ${outDir}`);
  const log = typeof o.log === 'function' ? o.log : () => {};
  const { pin, manifest, features } = resolvePin(extractDir);
  // Never silently substitute a default origin: a pin without a valid
  // manifest origin would be projected from the wrong place unnoticed.
  const origin = manifest.origin;
  if (!origin || !Number.isFinite(origin.lat0) || !Number.isFinite(origin.lon0)) {
    throw new Error(`manifest.origin missing or invalid in pin ${pin} — refusing to default the projection origin`);
  }
  log(`width-sim: active pin ${pin} (pathTaken ${manifest.pathTaken})`);

  // Real geometry in game metres via the shared geo projection.
  const waterPolysGame = [];
  const roadsByClass = new Map(CLASS_NAMES.map((c) => [c, []]));
  const bridgesByClass = new Map(CLASS_NAMES.map((c) => [c, []]));
  let excludedParkingAisle = 0;
  for (const f of features) {
    const p = f.properties || {};
    if (p.kind === 'water') {
      for (const poly of polygonRingsOf(f.geometry)) {
        waterPolysGame.push(poly.map((ring) => ring.map((c) => toGame(c[0], c[1], origin))));
      }
    } else if (p.kind === 'road') {
      // parking_aisle discrimination (14-SPIKE-NOTES.md): exact value match
      // on either spelling; the frozen pin schema may carry neither, in
      // which case the exclusion is vacuous and the count records 0.
      if (p.service === 'parking_aisle' || p.subclass === 'parking_aisle') {
        excludedParkingAisle++;
        continue;
      }
      const bucket = bucketForClass(p.class);
      if (!bucket) continue;
      const lines = linePartsOf(f.geometry)
        .map((part) => part.map((c) => toGame(c[0], c[1], origin)))
        .filter((line) => line.length >= 2);
      if (!lines.length) continue;
      for (const line of lines) roadsByClass.get(bucket).push(line);
      if (p.brunnel === 'bridge') for (const line of lines) bridgesByClass.get(bucket).push(line);
    }
  }
  log(`width-sim: water polygons ${waterPolysGame.length}, parking_aisle excluded ${excludedParkingAisle}`);

  // Real base canvas: land everywhere, water carved (paint order base, water).
  const realBase = makeCanvas(CANVAS, CANVAS, BASE_RGB);
  if (waterPolysGame.length) {
    const polysPx = waterPolysGame.map((poly) => poly.map((ring) => ring.map((pt) => toPx2048(pt[0], pt[1]))));
    fillPolygonsPx(realBase, CANVAS, CANVAS, polysPx, WATER_RGB);
  }

  // Synthetic base canvas: straight shoreline water half-plane (x < 0 water).
  const synthBase = makeCanvas(CANVAS, CANVAS, BASE_RGB);
  const waterCols = Math.floor((DOMAIN_M / 2) / DOMAIN_M * CANVAS);
  fillRect(synthBase, CANVAS, CANVAS, 0, 0, waterCols, CANVAS, WATER_RGB);
  const synthRoads = [
    [[-600, 0], [600, 0]], // shore-perpendicular crossing
    [[10, -600], [10, 600]], // shore-parallel, 10 m landward
  ];

  // Synthetic solidity per distinct candidate width (shared across classes).
  const synthByWidth = new Map();
  const distinctWidths = new Set();
  for (const name of CLASS_NAMES) for (const w of candidatesFor(CLASS_DEFS[name])) distinctWidths.add(w);
  for (const w of Array.from(distinctWidths).sort((a, b) => a - b)) {
    const canvas = synthBase.slice();
    paintRoadAtWidth(canvas, synthRoads, w);
    const grid = downsampleBlur(canvas);
    const r = samplePolylines(grid, synthRoads);
    synthByWidth.set(w, pctOf(r.solid, r.total));
  }
  log(`width-sim: synthetic leg done (${synthByWidth.size} widths)`);

  const classes = {};
  const emptyClasses = [];
  for (const name of CLASS_NAMES) {
    const def = CLASS_DEFS[name];
    const cands = candidatesFor(def);
    const classLines = roadsByClass.get(name);
    const bridgeLines = bridgesByClass.get(name);
    if (!classLines.length) emptyClasses.push(name);
    const synth = {};
    const real = {};
    for (const w of cands) {
      synth[w] = synthByWidth.get(w);
      if (!classLines.length) {
        // No pinned centrelines for this class: solidity is vacuous. Record
        // 100 (zero samples, zero failures) and disclose in lockRule text;
        // the synthetic leg governs the lock. No measurement is claimed.
        real[w] = 100;
        continue;
      }
      const canvas = realBase.slice();
      paintRoadAtWidth(canvas, classLines, w);
      if (bridgeLines.length) paintBridges(canvas, bridgeLines, w);
      const grid = downsampleBlur(canvas);
      const r = samplePolylines(grid, classLines);
      real[w] = pctOf(r.solid, r.total);
    }
    const lo = Math.max(def.startWidth - 4, def.stackFloor);
    let lockedWidth = null;
    for (const w of cands) {
      if (synth[w] >= LOCK_THRESHOLD_PCT && real[w] >= LOCK_THRESHOLD_PCT) { lockedWidth = w; break; }
    }
    let residualGapPct = 0;
    let lockRule;
    if (lockedWidth !== null) {
      lockRule = `smallest candidate >= max(startWidth-4, stackFloor)=${lo} with synthetic>=99 and real>=99 (both legs, blur on); never above archCap ${def.archCap}`;
    } else {
      lockedWidth = def.archCap;
      residualGapPct = round2(100 - Math.min(synth[def.archCap], real[def.archCap]));
      lockRule = `cap fallback: no candidate reached 99 on both legs at or below archCap ${def.archCap}; locked at archCap, residualGapPct=${residualGapPct} (100 - min(synthetic, real) solidPct at cap)`;
    }
    if (!classLines.length) {
      lockRule += `; real leg empty for ${name} in pin ${pin} (0 centrelines sampled): real solidPct recorded vacuous 100 at every candidate, synthetic leg governs`;
    }
    classes[name] = {
      startWidth: def.startWidth,
      archCap: def.archCap,
      stackFloor: def.stackFloor,
      candidatesTried: cands,
      solidPctByWidth: { synthetic: synth, real },
      lockedWidth,
      lockedType: def.type,
      lockRule,
      residualGapPct,
    };
    log(`width-sim: ${name} locked ${lockedWidth} m ${def.type} (synth@d ${synth[lockedWidth]}, real@d ${real[lockedWidth]})`);
  }

  const widthsDoc = {
    recordedAt: new Date().toISOString(),
    recordedFromPin: pin,
    method: 'boe-2x2-box-blur-separable-1-2-1-4',
    lockThresholdPct: LOCK_THRESHOLD_PCT,
    blurLeg: true,
    classes,
  };
  fs.mkdirSync(outDir, { recursive: true });
  const widthsPath = path.join(outDir, 'widths.json');
  fs.writeFileSync(widthsPath, JSON.stringify(widthsDoc, null, 2) + '\n', 'utf8');

  const rel = (abs) => path.relative(REPO, abs).split(path.sep).join('/');
  const readmeLines = [
    `# Width solidity lock (GEO-04) — recorded ${widthsDoc.recordedAt.slice(0, 10)} from pin ${pin}`,
    '',
    `Method: tools/simulate-width-solidity.js paints the generate-minimap landuse recipe (base [1,255,0], water [1,0,0], curb [70,255,220] at width/2+5 m, edge [132,255,128] at width/2, asphalt [158,255,128] at width/2-1.2 m, bridges last) on a 2048x2048 canvas over a 2400 m square, downsamples 2048 -> 1024 by 2x2 box average, applies one separable [1,2,1]/4 blur pass (blur leg ON), then samples centrelines every 2 m: solid iff R >= 131 or G >= 127.5 (boe decode). Synthetic leg: shoreline half-plane with a perpendicular crossing and a parallel road 10 m landward. Real leg: pinned water carved, drivable centrelines painted per class (parking_aisle excluded when the discriminator is present; ${excludedParkingAisle} excluded in this pin).`,
    '',
    'Lock rule (14-LOCKS.md, single lower bound): smallest candidate width at or above max(startWidth - 4 m, STACK floor) with at least 99 percent solid samples on both legs, blur on; never above the ARCH cap; unreachable 99 locks the cap with a residual gap. STACK floors: motorway 18, trunk 16, primary 14, secondary 11, tertiary 9, minor 8, service 4.',
    '',
    'PPJ reserve widths (32/22/16 m) were rejected per CONTEXT and are never used; widths are per carriageway way.',
    '',
    '| class | start | floor | cap | candidates | locked width (m) | type | synthetic % @ locked | real % @ locked |',
    '|---|---:|---:|---:|---|---:|---|---:|---:|',
  ];
  for (const name of ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service']) {
    const c = classes[name];
    readmeLines.push(`| ${name} | ${c.startWidth} | ${c.stackFloor} | ${c.archCap} | ${c.candidatesTried.join(', ')} | ${c.lockedWidth} | ${c.lockedType} | ${c.solidPctByWidth.synthetic[c.lockedWidth]} | ${c.solidPctByWidth.real[c.lockedWidth]} |`);
  }
  readmeLines.push('');
  for (const name of emptyClasses) {
    readmeLines.push(`Note: the pinned extract contains no drivable ${name} centrelines, so the real leg for ${name} sampled 0 points; its real solidPct is recorded vacuous 100 and the synthetic leg governs its lock (see widths.json lockRule).`);
    readmeLines.push('');
  }
  for (const name of CLASS_NAMES) {
    const c = classes[name];
    if (c.residualGapPct > 0) {
      readmeLines.push(`Residual gap: ${name} locked at cap ${c.lockedWidth} m with residualGapPct ${c.residualGapPct} (see widths.json).`);
      readmeLines.push('');
    }
  }
  readmeLines.push('Machine record: widths.json in this directory (recordedAt, recordedFromPin, per-class candidatesTried, solidPctByWidth, lockedWidth, lockedType, lockRule). toolkit/lib/geo/widths.js transcribes the locked values; tools/check-geo-module.js asserts equality.');
  readmeLines.push('');
  const readmePath = path.join(outDir, 'README.md');
  fs.writeFileSync(readmePath, readmeLines.join('\n'), 'utf8');

  return {
    ok: true,
    recordedFromPin: pin,
    widthsJson: rel(widthsPath),
    readme: rel(readmePath),
    excludedParkingAisle,
    locked: CLASS_NAMES.map((n) => ({ class: n, width: classes[n].lockedWidth, type: classes[n].lockedType })),
  };
}

function parseFlags(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--extract' || argv[i] === '--out') {
      // A trailing flag with no value must fail loudly (exit 2 via the
      // harness catch), never silently fall back to a different pin.
      if (!argv[i + 1] || argv[i + 1].startsWith('--')) throw new Error(`flag ${argv[i]} requires a value`);
      if (argv[i] === '--extract') out.extractDir = argv[++i];
      else out.outDir = argv[++i];
    }
  }
  return out;
}

if (require.main === module) {
  try {
    const flags = parseFlags(process.argv.slice(2));
    const result = runSimulation({ extractDir: flags.extractDir, outDir: flags.outDir, log: (...a) => console.log(...a) });
    console.log(JSON.stringify({ ok: true, pin: result.recordedFromPin, widths: result.widthsJson, readme: result.readme, locked: result.locked }));
  } catch (e) {
    console.error('HARNESS ERROR:', e);
    process.exit(2);
  }
}

module.exports = { runSimulation, LOCK_THRESHOLD_PCT };
