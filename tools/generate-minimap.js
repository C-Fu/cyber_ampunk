// Procedural minimap/landuse regeneration from map.json (MAP-06): renders roads,
// blocks, landmarks, spawn to PNG with a zero-dependency PNG encoder.
// Usage: node tools/generate-minimap.js <map.json> [outDir]
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const process = require('node:process');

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
  // rgba: Uint8ClampedArray width*height*4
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
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit truecolor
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
  for (let i = 0; i < w * h; i++) { px[i * 4] = bg[0]; px[i * 4 + 1] = bg[1]; px[i * 4 + 2] = bg[2]; px[i * 4 + 3] = 255; }
  return px;
}
function setPx(px, w, h, x, y, c) {
  if (x < 0 || y < 0 || x >= w || y >= h) return;
  const i = (y * w + x) * 4;
  px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2];
}
function fillRect(px, w, h, x0, y0, rw, rh, c) {
  for (let y = y0; y < y0 + rh; y++) for (let x = x0; x < x0 + rw; x++) setPx(px, w, h, x, y, c);
}
function strokeLine(px, w, h, x0, y0, x1, y1, c, thickness) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2 + 1;
  for (let s = 0; s <= steps; s++) {
    const x = Math.round(x0 + (x1 - x0) * s / steps);
    const y = Math.round(y0 + (y1 - y0) * s / steps);
    for (let dy = -thickness; dy <= thickness; dy++) for (let dx = -thickness; dx <= thickness; dx++) {
      setPx(px, w, h, x + dx, y + dy, c);
    }
  }
}
function dot(px, w, h, cx, cy, r, c) {
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (dx * dx + dy * dy <= r * r) setPx(px, w, h, cx + dx, cy + dy, c);
  }
}

// ---------- map render ----------
function render(map, outDir) {
  const b = map.bounds;
  const toPx = (x, z, w, h) => [Math.round((x - b.minX) / (b.maxX - b.minX) * (w - 1)), Math.round((z - b.minZ) / (b.maxZ - b.minZ) * (h - 1))];

  // Minimap (image dims): dark base, roads, landmarks, spawn.
  const [mw, mh] = map.image;
  const mini = makeCanvas(mw, mh, [14, 15, 20]);
  const roadColor = { boulevard: [110, 118, 132], avenue: [90, 96, 110], street: [64, 68, 80], runway: [90, 96, 110] };
  for (const road of map.roads) {
    const c = roadColor[road.type] || [64, 68, 80];
    const th = road.width > 14 ? 2 : road.width > 10 ? 1 : 0;
    for (let i = 0; i < road.points.length - 1; i++) {
      const [x0, y0] = toPx(road.points[i][0], road.points[i][1], mw, mh);
      const [x1, y1] = toPx(road.points[i + 1][0], road.points[i + 1][1], mw, mh);
      strokeLine(mini, mw, mh, x0, y0, x1, y1, c, th);
    }
  }
  // Landmarks (KLCC) bright markers.
  const assets = map.landmarks.assets || [];
  for (let i = 0; i < (map.landmarks.placements || []).length; i += 6) {
    const [x, y] = toPx(map.landmarks.placements[i + 1], map.landmarks.placements[i + 3], mw, mh);
    dot(mini, mw, mh, x, y, 3, assets[map.landmarks.placements[i]]?.includes('klcc') ? [255, 196, 66] : [120, 220, 255]);
  }
  // Spawn marker.
  {
    const [x, y] = toPx(map.spawn.position[0], map.spawn.position[1], mw, mh);
    dot(mini, mw, mh, x, y, 2, [80, 255, 160]);
  }
  fs.writeFileSync(path.join(outDir, 'minimap.png'), encodePNG(mw, mh, mini));

  // Landuse (texture.size square, texture bounds): asphalt roads + land blocks.
  // CRITICAL ENGINE PHYSICS CONTRACT (deobfuscated/index.js boe):
  // Rapier heightfield derives physics height from the texture:
  //   const _ = h(y, b, 0) >= 131; (Red channel >= 131)
  //   const w = h(y, b, 1) >= 127.5; (Green channel >= 127.5)
  //   d[x * (a + 1) + g] = w || _ ? 0 : -9;
  // If (R < 131 && G < 127.5), ground drops to -9 (-9.0 - 5.4 = -14.4m, abyss/water)!
  // So ground/road/fillers MUST have R >= 140 or G >= 140 for solid drivable ground!
  const lw = map.texture.size;
  const lh = map.texture.size;
  const tb = map.texture.bounds;
  const toTex = (x, z) => [
    Math.round((x - tb.minX) / (tb.maxX - tb.minX) * (lw - 1)),
    Math.round((z - tb.minZ) / (tb.maxZ - tb.minZ) * (lh - 1)),
  ];
  // Solid base ground: R=160, G=160, B=160 so the entire map ground plane is solid at 0 offset (groundY)
  const land = makeCanvas(lw, lh, [160, 160, 160]);
  // Blocks from fillers (7-stride: x, z, yaw, width, depth, height, seed).
  for (let i = 0; i < (map.fillers || []).length; i += 7) {
    const x = map.fillers[i], z = map.fillers[i + 1];
    const w = map.fillers[i + 3], d = map.fillers[i + 4];
    const [px, py] = toTex(x, z);
    const sw = Math.max(1, Math.round(w / (tb.maxX - tb.minX) * lw));
    const sh = Math.max(1, Math.round(d / (tb.maxZ - tb.minZ) * lh));
    const seed = map.fillers[i + 6];
    const tone = 170 + (seed % 5) * 6;
    fillRect(land, lw, lh, px - (sw >> 1), py - (sh >> 1), sw, sh, [tone, tone + 2, tone + 5]);
  }
  // Roads as solid road surface (R=200, G=200, B=200) so they exceed the 131 threshold
  for (const road of map.roads) {
    const th = Math.max(1, Math.round(road.width / (tb.maxX - tb.minX) * lw / 2));
    for (let i = 0; i < road.points.length - 1; i++) {
      const [x0, y0] = toTex(road.points[i][0], road.points[i][1]);
      const [x1, y1] = toTex(road.points[i + 1][0], road.points[i + 1][1]);
      strokeLine(land, lw, lh, x0, y0, x1, y1, [200, 200, 200], th);
    }
  }
  fs.writeFileSync(path.join(outDir, 'landuse.png'), encodePNG(lw, lh, land));
  console.log(`tiles written: minimap.png (${mw}x${mh}), landuse.png (${lw}x${lh}) → ${outDir}`);
}

function main() {
  const mapPath = process.argv[2];
  if (!mapPath) { console.error('usage: node tools/generate-minimap.js <map.json> [outDir]'); process.exit(2); }
  const map = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
  const outDir = process.argv[3] || path.dirname(mapPath);
  render(map, outDir);
}

try { main(); } catch (e) { console.error('HARNESS ERROR:', e); process.exit(2); }
