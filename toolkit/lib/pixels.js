// Zero-dependency PNG pixel math (Phase 13): decode/encode 8-bit RGB/RGBA
// non-interlaced PNGs (all five filters), luma/HSV conversion, region
// statistics (hue classes, near-white share) and two-frame diffs. No external
// deps beyond node:zlib — sharp is only a transitive dependency, never declared.
// Interlaced or non-8-bit PNGs are rejected with an error, never mis-decoded.
const zlib = require('node:zlib');

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

// decodePng(buffer) -> {width, height, data: Uint8ClampedArray RGBA}
function decodePng(buffer) {
  if (!Buffer.isBuffer(buffer) && !(buffer instanceof Uint8Array)) throw new Error('decodePng: expected a Buffer');
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  const SIG = [137, 80, 78, 71, 13, 10, 26, 10];
  if (buf.length < 8 || SIG.some((v, i) => buf[i] !== v)) throw new Error('decodePng: not a PNG');
  let width = 0, height = 0, bitDepth = 0, colorType = -1, interlace = -1;
  const idat = [];
  let off = 8;
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    off += 8 + len + 4;
  }
  if (!width || !height) throw new Error('decodePng: missing IHDR');
  if (bitDepth !== 8) throw new Error(`decodePng: unsupported bit depth ${bitDepth} (8-bit only)`);
  if (interlace !== 0) throw new Error('decodePng: interlaced PNGs are rejected (never a wrong decode)');
  const channels = colorType === 2 ? 3 : colorType === 6 ? 4 : colorType === 0 ? 1 : -1;
  if (channels < 0) throw new Error(`decodePng: unsupported color type ${colorType} (RGB/RGBA/grey only)`);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = new Uint8ClampedArray(width * height * 4);
  let prevRow = new Uint8Array(stride);
  let p = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[p++];
    const row = new Uint8Array(stride);
    for (let x = 0; x < stride; x++) {
      const rawByte = raw[p++];
      const a = x >= channels ? row[x - channels] : 0;
      const b = prevRow[x];
      const c = x >= channels ? prevRow[x - channels] : 0;
      let v;
      switch (filter) {
        case 0: v = rawByte; break;
        case 1: v = rawByte + a; break;
        case 2: v = rawByte + b; break;
        case 3: v = rawByte + Math.floor((a + b) / 2); break;
        case 4: v = rawByte + paeth(a, b, c); break;
        default: throw new Error(`decodePng: unknown filter ${filter}`);
      }
      row[x] = v & 0xff;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (channels === 1) {
        out[o] = out[o + 1] = out[o + 2] = row[x];
        out[o + 3] = 255;
      } else {
        out[o] = row[x * channels];
        out[o + 1] = row[x * channels + 1];
        out[o + 2] = row[x * channels + 2];
        out[o + 3] = channels === 4 ? row[x * channels + 3] : 255;
      }
    }
    prevRow = row;
  }
  return { width, height, data: out };
}

function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function luma(r, g, b) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function hsv(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const d = mx - mn;
  let h = 0;
  if (d > 0) {
    if (mx === r) h = ((g - b) / d) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: mx === 0 ? 0 : d / mx, v: mx / 255 };
}

const HUE_CLASSES = [
  ['cyan', (h) => h >= 160 && h <= 200],
  ['magenta', (h) => h >= 280 && h <= 335],
  ['red', (h) => h < 15 || h > 345],
  ['amber', (h) => h >= 28 && h <= 58],
  ['green', (h) => h >= 85 && h <= 160],
];

// regionStats(img, x0, y0, x1, y1) — fractional bounds in [0,1] of frame.
// Returns mean luma (0-255), mean saturation, near-white share (s<0.10 &&
// v>0.85), and per-hue-class shares of the region (lit pixels only:
// s>=0.25 and v>=0.45), each as a fraction of region pixels.
function regionStats(img, x0, y0, x1, y1) {
  const rx0 = Math.max(0, Math.floor(x0 * img.width));
  const ry0 = Math.max(0, Math.floor(y0 * img.height));
  const rx1 = Math.min(img.width, Math.ceil(x1 * img.width));
  const ry1 = Math.min(img.height, Math.ceil(y1 * img.height));
  let count = 0, lumaSum = 0, satSum = 0, nearWhite = 0;
  const hueCounts = {};
  for (const [name] of HUE_CLASSES) hueCounts[name] = 0;
  for (let y = ry0; y < ry1; y++) {
    for (let x = rx0; x < rx1; x++) {
      const o = (y * img.width + x) * 4;
      const r = img.data[o], g = img.data[o + 1], b = img.data[o + 2];
      const { h, s, v } = hsv(r, g, b);
      lumaSum += luma(r, g, b);
      satSum += s;
      if (s < 0.10 && v > 0.85) nearWhite++;
      if (s >= 0.25 && v >= 0.45) {
        for (const [name, test] of HUE_CLASSES) {
          if (test(h)) { hueCounts[name]++; break; }
        }
      }
      count++;
    }
  }
  const shares = {};
  for (const [name] of HUE_CLASSES) shares[name] = count ? hueCounts[name] / count : 0;
  return {
    pixels: count,
    meanLuma: count ? lumaSum / count : 0,
    meanSat: count ? satSum / count : 0,
    nearWhiteShare: count ? nearWhite / count : 0,
    hue: shares,
    hueCounts,
  };
}

// diff(imgA, imgB, bounds, threshold): pixels whose luma changed by >=
// threshold (default 16/255). bounds {x0,y0,x1,y1} fractional; null = whole frame.
function diff(imgA, imgB, bounds, threshold = 16) {
  if (imgA.width !== imgB.width || imgA.height !== imgB.height) throw new Error('diff: frame size mismatch');
  const b = bounds || { x0: 0, y0: 0, x1: 1, y1: 1 };
  const rx0 = Math.max(0, Math.floor(b.x0 * imgA.width));
  const ry0 = Math.max(0, Math.floor(b.y0 * imgA.height));
  const rx1 = Math.min(imgA.width, Math.ceil(b.x1 * imgA.width));
  const ry1 = Math.min(imgA.height, Math.ceil(b.y1 * imgA.height));
  let changed = 0, total = 0, absSum = 0;
  let cx = 0, cy = 0;
  for (let y = ry0; y < ry1; y++) {
    for (let x = rx0; x < rx1; x++) {
      const o = (y * imgA.width + x) * 4;
      const d = Math.abs(
        luma(imgA.data[o], imgA.data[o + 1], imgA.data[o + 2]) -
        luma(imgB.data[o], imgB.data[o + 1], imgB.data[o + 2]),
      );
      absSum += d;
      if (d >= threshold) { changed++; cx += x; cy += y; }
      total++;
    }
  }
  return {
    changedPx: changed,
    changedPct: total ? (changed / total) * 100 : 0,
    share: total ? changed / total : 0,
    meanAbs: total ? absSum / total : 0,
    centroid: changed ? { x: cx / changed, y: cy / changed } : null,
    pixels: total,
  };
}

function selfTest() {
  const img = { width: 2, height: 2, data: new Uint8ClampedArray([
    255, 0, 0, 255, 0, 255, 0, 255,
    0, 0, 255, 255, 255, 255, 255, 255,
  ]) };
  const png = encodePng(2, 2, img.data);
  const back = decodePng(png);
  const eq = back.width === 2 && back.height === 2 && Buffer.from(back.data).equals(Buffer.from(img.data));
  const knownLuma = Math.abs(luma(255, 0, 0) - 54.213) < 0.01;
  const stats = regionStats(back, 0, 0, 1, 1);
  const statOk = stats.pixels === 4 && stats.hue.red > 0;
  const d = diff(back, back);
  const diffOk = d.changedPx === 0;
  return eq && knownLuma && statOk && diffOk;
}

module.exports = { decodePng, encodePng, luma, hsv, regionStats, diff, selfTest, HUE_CLASSES };
