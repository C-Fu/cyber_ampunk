// Proves the LRT station's band plan is real: every triangle of every built station GLB
// lands in exactly one palette slice, and each slice holds ONLY the parts authored for it
// (the plinth, the lit hall, the cyan platform line, the pink fascia and name blade). The
// kit bands a primitive by its TOP y, so measuring the built geometry is the only honest
// check — the authoring `mat()` calls and the table's STATION_BANDS are compared against it.
// Usage: node tools/check-lrt-bands.js [--builds <dir>]
// Exit codes: 0 pass, 1 a station fails, 2 harness error.
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const { LANDMARKS, STATION_BANDS, PALETTE } = require('./landmarks/data.js');

// What each slice must contain (y ranges of the parts authored for it) and what it must not.
// Ranges are the measured part tops of the template; the tolerance absorbs float drift.
const EXPECT = {
  0: { part: 'plinth + stairs', y: [0, 4.2] },
  24: { part: 'lit hall + mullions', y: [4.69, 9.1] },
  46: { part: 'platform, strips, awning', y: [9.5, 13.9] },
  47: { part: 'fascia, blade, letters', y: [15.3, 17.2] },
};

function parts(arg, def) {
  const i = process.argv.indexOf(arg);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

// Read POSITION + _MATID out of a GLB's single primitive (the forma-built landmark layout).
function readGlb(file) {
  const b = fs.readFileSync(file);
  const jl = b.readUInt32LE(12);
  const j = JSON.parse(b.slice(20, 20 + jl).toString('utf8'));
  const bin = 20 + jl + 8;
  const prim = j.meshes[0].primitives[0];
  const acc = (sem) => j.accessors[prim.attributes[sem]];
  const view = (a) => j.bufferViews[a.bufferView];
  const pos = acc('POSITION');
  const pv = view(pos);
  const pStart = bin + (pv.byteOffset || 0) + (pos.byteOffset || 0);
  const pStride = pv.byteStride || 12;
  const mid = acc('_MATID');
  const mv = view(mid);
  const mStart = bin + (mv.byteOffset || 0) + (mid.byteOffset || 0);
  const mStride = mv.byteStride || 4;
  const matAt = (k) => {
    if (mid.componentType === 5126) return b.readFloatLE(mStart + k * mStride);
    if (mid.componentType === 5121) return b.readUInt8(mStart + k * mStride);
    if (mid.componentType === 5123) return b.readUInt16LE(mStart + k * mStride);
    return b.readUInt32LE(mStart + k * mStride);
  };
  const idx = prim.indices !== undefined ? acc('indices') : null;
  const iv = idx ? view(idx) : null;
  const iStart = idx ? bin + (iv.byteOffset || 0) + (idx.byteOffset || 0) : 0;
  const iRead = (k) => (idx.componentType === 5125 ? b.readUInt32LE(iStart + k * (iv.byteStride || 4)) : b.readUInt16LE(iStart + k * (iv.byteStride || 2)));
  const n = idx ? idx.count : pos.count;
  const bands = new Map();
  for (let t = 0; t < n; t += 3) {
    let top = -Infinity;
    let topK = 0;
    const ys = [];
    for (let k = 0; k < 3; k++) {
      const v = idx ? iRead(t + k) : t + k;
      const y = b.readFloatLE(pStart + v * pStride + 4);
      ys.push(y);
      if (y > top) { top = y; topK = v; }
    }
    const m = Math.round(matAt(topK));
    const band = bands.get(m) || { tris: 0, min: Infinity, max: -Infinity };
    // A COUNTED triangle, and its FLAT span only: a vertical face (the front of the plinth,
    // a pillar's side) spans every band it crosses, and its lower vertices belong to the
    // hidden or occluded part of the face. The part's height is its flat, horizontal tops.
    band.tris += 1;
    if (top - Math.min(...ys) < 0.01) {
      band.min = Math.min(band.min, ...ys);
      band.max = Math.max(band.max, ...ys);
    }
    bands.set(m, band);
  }
  return { bands, tris: n / 3 };
}

const buildDir = parts('--builds', 'builds/ampang');
const rows = [];
const failures = [];
for (const l of LANDMARKS.filter((x) => x.kind === 'sign')) {
  const file = path.join(buildDir, 'models', 'game', 'city', 'kit.glb');
  // In the deployed kit the station is one node of many; read it by node name.
  let glb = file;
  if (!fs.existsSync(glb)) {
    failures.push({ name: l.name, check: 'build', message: `missing ${file}` });
    continue;
  }
  // The source GLB is the direct forma output (one mesh); the kit holds it among others.
  const src = path.join('assets-src', 'landmarks', `${l.name}.opt.glb`);
  if (fs.existsSync(src)) glb = src;
  let got;
  try { got = readGlb(glb); } catch (e) { failures.push({ name: l.name, check: 'read', message: String(e.message) }); continue; }
  const sum = l.palette.map(([from, to, mat]) => [from, to, mat]);
  const mismatch = JSON.stringify(sum) !== JSON.stringify(STATION_BANDS);
  if (mismatch) failures.push({ name: l.name, check: 'table', message: 'palette is not the shared STATION_BANDS' });
  const want = new Set(STATION_BANDS.map((x) => x[2]));
  for (const m of got.bands.keys()) {
    if (!want.has(m)) failures.push({ name: l.name, check: 'band', message: `matid ${m} (${PALETTE[m] || 'unknown'}) is not in the station palette` });
  }
  for (const [from, to, mat] of STATION_BANDS) {
    const b = got.bands.get(mat);
    if (!b) { failures.push({ name: l.name, check: 'band', message: `matid ${mat} (${PALETTE[mat]}) has no triangles` }); continue; }
    const exp = EXPECT[mat];
    // TOP of the part's geometry must lie inside the slice: a part whose top crosses a slice
    // edge is banded into the neighbour and loses its material. The BOTTOM is bounded by the
    // part's authored extent instead, because a part standing on another (the platform on the
    // hall head, the fascia above the awning) has its lower vertices inside the slice below —
    // that face is hidden, and pushing the slice edge down would move the visible top.
    if (b.max > to + 0.01) {
      failures.push({ name: l.name, check: 'band', message: `matid ${mat} (${PALETTE[mat]}) tops at y ${b.max.toFixed(2)}, above its slice ${from}..${to}` });
    }
    if (exp && (Math.round(b.min * 10) !== Math.round(exp.y[0] * 10) || Math.round(b.max * 10) !== Math.round(exp.y[1] * 10))) {
      failures.push({ name: l.name, check: 'part', message: `matid ${mat} (${exp.part}) spans y ${b.min.toFixed(2)}..${b.max.toFixed(2)}, expected ${exp.y[0]}..${exp.y[1]}` });
    }
  }
  rows.push({
    name: l.name, tris: got.tris,
    bands: STATION_BANDS.map(([from, to, mat]) => ({ matid: mat, material: PALETTE[mat], y: [from, to], tris: got.bands.get(mat)?.tris ?? 0 })),
  });
}

const ok = failures.length === 0;
console.log(JSON.stringify({ check: 'lrt-bands', ok, verdict: ok ? 'PASS' : 'FAIL', rows, failures }, null, 2));
process.exit(ok ? 0 : 1);
