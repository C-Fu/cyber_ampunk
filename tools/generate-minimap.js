// Procedural minimap & landuse texture generator (v3):
// Renders all 180+ roads, sidewalks, painted lines, canals, KLCC park,
// and AKLEH elevated highway into crisp minimap.png and shader-ready landuse.png.
// Usage: node tools/generate-minimap.js <map.json> [outDir]
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const process = require('node:process');
const sharp = require('sharp');

// ---------- zero-dep PNG encoder ----------
function crc32(buf) {
  let c; const table = [];
  for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; }
  let crc = 0xffffffff;
  for (const b of buf) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const t = Buffer.from(type);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, c]);
}
function encodePNG(width, height, rgba) {
  const raw = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 3)] = 0;
    for (let x = 0; x < width; x++) {
      const si = (y * width + x) * 4;
      const di = y * (1 + width * 3) + 1 + x * 3;
      raw[di] = rgba[si]; raw[di + 1] = rgba[si + 1]; raw[di + 2] = rgba[si + 2];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit truecolor RGB
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- tiny raster ----------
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
function strokeLine(px, w, h, x0, y0, x1, y1, c, thickness) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2 + 1;
  const thSq = thickness * thickness;
  for (let s = 0; s <= steps; s++) {
    const x = Math.round(x0 + (x1 - x0) * s / steps);
    const y = Math.round(y0 + (y1 - y0) * s / steps);
    for (let dy = -thickness; dy <= thickness; dy++) {
      for (let dx = -thickness; dx <= thickness; dx++) {
        if (dx * dx + dy * dy <= thSq) {
          setPx(px, w, h, x + dx, y + dy, c);
        }
      }
    }
  }
}
function dot(px, w, h, cx, cy, r, c) {
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy <= r * r) setPx(px, w, h, cx + dx, cy + dy, c);
    }
  }
}
// Scanline even-odd polygon fill (game-space ring -> pixels via toPx). Used only
// on the opts.waterPolys branch; the legacy Ampang canal path never calls it.
function fillPolygon(px, w, h, ring, toPx, color) {
  const pts = ring.map((p) => toPx(p[0], p[1]));
  if (pts.length < 3) return;
  let minY = pts[0][1], maxY = pts[0][1];
  for (const p of pts) { if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1]; }
  const y0 = Math.max(0, minY), y1 = Math.min(h - 1, maxY);
  for (let y = y0; y <= y1; y++) {
    const xs = [];
    for (let i = 0; i < pts.length; i++) {
      const [x0, ey0] = pts[i];
      const [x1, ey1] = pts[(i + 1) % pts.length];
      if ((ey0 <= y && ey1 > y) || (ey1 <= y && ey0 > y)) {
        xs.push(x0 + (y - ey0) * (x1 - x0) / (ey1 - ey0));
      }
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const xa = Math.max(0, Math.ceil(xs[i])), xb = Math.min(w - 1, Math.floor(xs[i + 1]));
      for (let x = xa; x <= xb; x++) setPx(px, w, h, x, y, color);
    }
  }
}

// ---------- map render ----------
async function render(map, outDir, opts = {}) {
  // Opts are read by NAMED FIELD ONLY (no spread/merge of caller objects).
  // Defaults reproduce the legacy Ampang path exactly: waterPolys null (hardcoded
  // canal), park 'downtown', landmarkAprons true, bridgeRoads [], junctionDiscs false.
  // Malformed opts fail closed with TypeError BEFORE any canvas work.
  if (opts === null || typeof opts !== 'object' || Array.isArray(opts)) {
    throw new TypeError('render opts must be an object');
  }
  const waterPolys = opts.waterPolys === undefined ? null : opts.waterPolys;
  const park = opts.park === undefined ? 'downtown' : opts.park;
  const landmarkAprons = opts.landmarkAprons === undefined ? true : opts.landmarkAprons;
  const bridgeRoads = opts.bridgeRoads === undefined ? [] : opts.bridgeRoads;
  const junctionDiscs = opts.junctionDiscs === undefined ? false : opts.junctionDiscs;
  if (waterPolys !== null) {
    if (!Array.isArray(waterPolys)) throw new TypeError('opts.waterPolys must be an array of rings or null');
    for (const ring of waterPolys) {
      if (!Array.isArray(ring)) throw new TypeError('opts.waterPolys ring must be an array of [x,z] points');
      for (const pt of ring) {
        if (!Array.isArray(pt) || pt.length < 2 || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) {
          throw new TypeError('opts.waterPolys points must be [finite, finite] pairs');
        }
      }
    }
  }
  if (park !== null && park !== 'downtown') {
    throw new TypeError("opts.park must be 'downtown' (legacy default) or null");
  }
  if (!Array.isArray(bridgeRoads)) throw new TypeError('opts.bridgeRoads must be an array of roads[] indices');
  if (!Array.isArray(map.roads)) throw new TypeError('map.roads must be an array');
  for (const idx of bridgeRoads) {
    if (!Number.isInteger(idx) || idx < 0 || idx >= map.roads.length) {
      throw new TypeError('opts.bridgeRoads index out of range: ' + idx);
    }
  }
  if (junctionDiscs) {
    if (!Array.isArray(map.nodes)) throw new TypeError('map.nodes must be an array when junctionDiscs is true');
    for (const road of map.roads) {
      if (!Number.isInteger(road.a) || !Number.isInteger(road.b) ||
          road.a < 0 || road.b < 0 || road.a >= map.nodes.length || road.b >= map.nodes.length ||
          !Number.isFinite(road.width)) {
        throw new TypeError('junctionDiscs requires named roads[].a/b/width fields in range');
      }
    }
  }
  const b = map.bounds;
  const toPx = (x, z, w, h) => [
    Math.round((x - b.minX) / (b.maxX - b.minX) * (w - 1)),
    Math.round((z - b.minZ) / (b.maxZ - b.minZ) * (h - 1))
  ];

  // 1. MINIMAP (600x500): Cyberpunk UI map
  const [mw, mh] = map.image;
  const mini = makeCanvas(mw, mh, [14, 15, 20]);

  // Canal water on minimap (legacy stroke unless opts.waterPolys is set)
  if (waterPolys !== null) {
    for (const ring of waterPolys) {
      fillPolygon(mini, mw, mh, ring, (x, z) => toPx(x, z, mw, mh), [20, 32, 50]);
    }
  } else {
    const [c0x, c0y] = toPx(-450, -230, mw, mh);
    const [c1x, c1y] = toPx(950, -230, mw, mh);
    strokeLine(mini, mw, mh, c0x, c0y, c1x, c1y, [20, 32, 50], 3);
  }

  // KLCC Park green zone on minimap (skipped when opts.park is null)
  if (park !== null && map.downtown) {
    const [dtX, dtZ] = map.downtown;
    const [pcx, pcy] = toPx(dtX, dtZ + 60, mw, mh);
    const prw = Math.round(180 / (b.maxX - b.minX) * mw);
    const prh = Math.round(140 / (b.maxZ - b.minZ) * mh);
    fillRect(mini, mw, mh, pcx - (prw >> 1), pcy - (prh >> 1), prw, prh, [22, 40, 30]);
  }

  // Surface roads on minimap
  const roadColor = {
    boulevard: [205, 215, 235],
    avenue: [150, 160, 185],
    street: [95, 105, 125],
    runway: [150, 160, 185]
  };
  for (const road of map.roads) {
    const c = roadColor[road.type] || [95, 105, 125];
    const th = road.width >= 16 ? 2 : road.width >= 12 ? 1 : 0;
    for (let i = 0; i < road.points.length - 1; i++) {
      const [x0, y0] = toPx(road.points[i][0], road.points[i][1], mw, mh);
      const [x1, y1] = toPx(road.points[i + 1][0], road.points[i + 1][1], mw, mh);
      strokeLine(mini, mw, mh, x0, y0, x1, y1, c, th);
    }
  }

  // Elevated highways on minimap (cyber orange)
  if (map.highways) {
    for (const hwy of map.highways) {
      for (let i = 0; i < hwy.points.length - 1; i++) {
        const [x0, y0] = toPx(hwy.points[i][0], hwy.points[i][2], mw, mh);
        const [x1, y1] = toPx(hwy.points[i + 1][0], hwy.points[i + 1][2], mw, mh);
        strokeLine(mini, mw, mh, x0, y0, x1, y1, [255, 140, 40], 2);
      }
    }
  }

  // Landmarks (twins + forma-built KL landmarks) - colour + size from the table kind.
  const assets = map.landmarks.assets || [];
  for (let i = 0; i < (map.landmarks.placements || []).length; i += 6) {
    const [x, y] = toPx(map.landmarks.placements[i + 1], map.landmarks.placements[i + 3], mw, mh);
    const style = landmarkDotStyle(map, assets[map.landmarks.placements[i]]);
    dot(mini, mw, mh, x, y, style.radius, style.color);
  }

  // Spawn marker
  {
    const [x, y] = toPx(map.spawn.position[0], map.spawn.position[1], mw, mh);
    dot(mini, mw, mh, x, y, 3, [50, 255, 150]);
  }
  fs.writeFileSync(path.join(outDir, 'minimap.png'), encodePNG(mw, mh, mini));

  // 2. LANDUSE TEXTURE (2048x2048): WebGPU terrain shader + Rapier physics heightfield
  const lw = map.texture.size;
  const lh = map.texture.size;
  const tb = map.texture.bounds;
  const toTex = (x, z) => [
    Math.round((x - tb.minX) / (tb.maxX - tb.minX) * (lw - 1)),
    Math.round((z - tb.minZ) / (tb.maxZ - tb.minZ) * (lh - 1)),
  ];

  // Base canvas: Solid ground everywhere (R=1 => ws=0 off-road, G=255 => solid physics, B=0 => dark pavement)
  const land = makeCanvas(lw, lh, [1, 255, 0]);

  // Canal water trench along z = -230: R=1, G=0 (water alpha), B=0
  // (legacy stroke unless opts.waterPolys is set, then polygon carve instead)
  if (waterPolys !== null) {
    for (const ring of waterPolys) {
      fillPolygon(land, lw, lh, ring, (x, z) => toTex(x, z), [1, 0, 0]);
    }
  } else {
    const [c0x, c0y] = toTex(-450, -230);
    const [c1x, c1y] = toTex(950, -230);
    const thCanal = Math.round(18 / (tb.maxX - tb.minX) * lw);
    strokeLine(land, lw, lh, c0x, c0y, c1x, c1y, [1, 0, 0], thCanal);
  }

  // KLCC Park / Greenery zone (R=1, G=255, B=60 => lush green park ground; skipped when opts.park is null)
  if (park !== null && map.downtown) {
    const [dtX, dtZ] = map.downtown;
    const [pcx, pcy] = toTex(dtX, dtZ + 60);
    const prw = Math.round(220 / (tb.maxX - tb.minX) * lw);
    const prh = Math.round(180 / (tb.maxZ - tb.minZ) * lh);
    fillRect(land, lw, lh, pcx - (prw >> 1), pcy - (prh >> 1), prw, prh, [1, 255, 60]);
  }

  // Landmark plazas: a generous paved apron from the table's clearance radius
  // (R=1, G=255, B=20 => solid, near-black pavement under each landmark).
  if (landmarkAprons) {
    for (const l of require('./landmarks/data.js').LANDMARKS) {
      const [px, py] = toTex(l.placement.x, l.placement.z);
      const rad = Math.round((l.clearance || 90) / (tb.maxX - tb.minX) * lw);
      fillRect(land, lw, lh, px - rad, py - rad, rad * 2, rad * 2, [1, 255, 20]);
    }
  }

  // Building lots infill
  for (let i = 0; i < (map.fillers || []).length; i += 7) {
    const x = map.fillers[i], z = map.fillers[i + 1];
    const w = map.fillers[i + 3], d = map.fillers[i + 4];
    const [px, py] = toTex(x, z);
    const sw = Math.max(1, Math.round(w / (tb.maxX - tb.minX) * lw));
    const sh = Math.max(1, Math.round(d / (tb.maxZ - tb.minZ) * lh));
    fillRect(land, lw, lh, px - (sw >> 1), py - (sh >> 1), sw, sh, [1, 255, 0]);
  }

  // LAYER 1: Sidewalks / Curbs (flanking all roads)
  // R=70 (ws=0 off-road), G=255 (solid physics), B=220 (concrete curb dt color + Ts roughness)
  for (const road of map.roads) {
    const curbExtraMeters = 5.0; // 5 meters sidewalk on each side
    const thCurb = Math.max(2, Math.round((road.width / 2 + curbExtraMeters) / (tb.maxX - tb.minX) * lw));
    for (let i = 0; i < road.points.length - 1; i++) {
      const [x0, y0] = toTex(road.points[i][0], road.points[i][1]);
      const [x1, y1] = toTex(road.points[i + 1][0], road.points[i + 1][1]);
      strokeLine(land, lw, lh, x0, y0, x1, y1, [70, 255, 220], thCurb);
    }
  }

  // LAYER 2: Road Boundary / Painted Edge Lines
  // R=132 (ws=1.0, at=0.65 => painted white road edge markings), G=255, B=128
  for (const road of map.roads) {
    const thRoad = Math.max(2, Math.round((road.width / 2) / (tb.maxX - tb.minX) * lw));
    for (let i = 0; i < road.points.length - 1; i++) {
      const [x0, y0] = toTex(road.points[i][0], road.points[i][1]);
      const [x1, y1] = toTex(road.points[i + 1][0], road.points[i + 1][1]);
      strokeLine(land, lw, lh, x0, y0, x1, y1, [132, 255, 128], thRoad);
    }
  }

  // LAYER 3: Road Driving Asphalt Surface
  // R=158 (ws=1.0, at=0 => dark wet reflective road asphalt), G=255, B=128
  for (const road of map.roads) {
    const asphaltWidth = Math.max(1, road.width / 2 - 1.2);
    const thAsphalt = Math.max(1, Math.round(asphaltWidth / (tb.maxX - tb.minX) * lw));
    for (let i = 0; i < road.points.length - 1; i++) {
      const [x0, y0] = toTex(road.points[i][0], road.points[i][1]);
      const [x1, y1] = toTex(road.points[i + 1][0], road.points[i + 1][1]);
      strokeLine(land, lw, lh, x0, y0, x1, y1, [158, 255, 128], thAsphalt);
    }
  }

  // BRIDGE REPAINT (opts.bridgeRoads): re-strokes the listed roads[] edges after
  // the asphalt layer so bridge decks paint OVER the water carve (G restored solid).
  for (const idx of bridgeRoads) {
    const road = map.roads[idx];
    const thCurb = Math.max(2, Math.round((road.width / 2 + 5) / (tb.maxX - tb.minX) * lw));
    const thRoad = Math.max(2, Math.round((road.width / 2) / (tb.maxX - tb.minX) * lw));
    const thAsphalt = Math.max(1, Math.round(Math.max(1, road.width / 2 - 1.2) / (tb.maxX - tb.minX) * lw));
    for (let i = 0; i < road.points.length - 1; i++) {
      const [x0, y0] = toTex(road.points[i][0], road.points[i][1]);
      const [x1, y1] = toTex(road.points[i + 1][0], road.points[i + 1][1]);
      strokeLine(land, lw, lh, x0, y0, x1, y1, [70, 255, 220], thCurb);
      strokeLine(land, lw, lh, x0, y0, x1, y1, [132, 255, 128], thRoad);
      strokeLine(land, lw, lh, x0, y0, x1, y1, [158, 255, 128], thAsphalt);
    }
  }

  // JUNCTION DISCS (opts.junctionDiscs): solid pads at degree>=3 nodes so junction
  // physics does not depend on stroke overlap. Degree/widths from named fields only.
  if (junctionDiscs) {
    const degree = new Array(map.nodes.length).fill(0);
    const maxIncident = new Array(map.nodes.length).fill(0);
    for (const road of map.roads) {
      for (const nodeIdx of [road.a, road.b]) {
        degree[nodeIdx]++;
        if (road.width > maxIncident[nodeIdx]) maxIncident[nodeIdx] = road.width;
      }
    }
    for (let n = 0; n < map.nodes.length; n++) {
      if (degree[n] < 3) continue;
      const [cx, cy] = toTex(map.nodes[n][0], map.nodes[n][1]);
      const curbR = Math.max(1, Math.round((maxIncident[n] / 2 + 5) / (tb.maxX - tb.minX) * lw));
      const asphaltR = Math.max(1, Math.round((maxIncident[n] / 2) / (tb.maxX - tb.minX) * lw));
      dot(land, lw, lh, cx, cy, curbR, [70, 255, 220]);
      dot(land, lw, lh, cx, cy, asphaltR, [158, 255, 128]);
    }
  }

  // LAYER 4: Bridges crossing the canal (restores G=255 solid ground and road asphalt)
  if (map.bridges) {
    for (const br of map.bridges) {
      const thBr = Math.max(2, Math.round((br.width / 2) / (tb.maxX - tb.minX) * lw));
      for (let i = 0; i < br.points.length - 1; i++) {
        const [x0, y0] = toTex(br.points[i][0], br.points[i][1]);
        const [x1, y1] = toTex(br.points[i + 1][0], br.points[i + 1][1]);
        strokeLine(land, lw, lh, x0, y0, x1, y1, [158, 255, 128], thBr);
      }
    }
  }

  const rawPng = encodePNG(lw, lh, land);
  const outPath = path.join(outDir, 'landuse.png');

  // Mild 0.8px Gaussian blur pass via sharp for continuous bilinear sampling
  await sharp(rawPng)
    .blur(0.8)
    .toFile(outPath);

  console.log(`tiles written: minimap.png (${mw}x${mh}), landuse.png (${lw}x${lh}) -> ${outDir}`);
}

async function main() {
  const mapPath = process.argv[2];
  if (!mapPath) { console.error('usage: node tools/generate-minimap.js <map.json> [outDir]'); process.exit(2); }
  const map = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
  const outDir = process.argv[3] || path.dirname(mapPath);
  await render(map, outDir);
}

// The projection the minimap is drawn with. Exported so a checker compares the committed
// PNG against THE GENERATOR'S OWN projection instead of a re-implementation that can drift.
function projectPlacement(map, x, z) {
  const b = map.bounds;
  const [w, h] = map.image;
  return [
    Math.round((x - b.minX) / (b.maxX - b.minX) * (w - 1)),
    Math.round((z - b.minZ) / (b.maxZ - b.minZ) * (h - 1)),
  ];
}

// Landmark dot colour by table kind (the same table that picks the geometry).
const KIND_STYLE = {
  twin: [255, 205, 50],
  tower: [120, 220, 255],
  // LRT stations are a street set: one colour for all three, so they read as a line.
  sign: [255, 90, 200],
  // plaza landmarks are cool cyan; the orbital bridge reads magenta so it is distinct
  // from the tower it crosses; the karst massif is warm limestone.
  plaza: [120, 220, 255],
  bridge: [255, 120, 200],
  mountain: [255, 170, 90],
};

function landmarkDotStyle(map, assetName) {
  const LMK = require('./landmarks/data.js');
  const row = LMK.byName(assetName);
  const kind = (row && row.kind) || (String(assetName).includes('klcc') ? 'twin' : 'tower');
  return { kind, color: KIND_STYLE[kind] || [120, 220, 255], radius: kind === 'twin' ? 3 : 2 };
}

if (require.main === module) main().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });

module.exports = { render, projectPlacement, KIND_STYLE, landmarkDotStyle };
