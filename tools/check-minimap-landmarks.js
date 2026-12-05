// VER-06 gate: the committed minimap and landuse are DERIVED from the landmark table and
// agree with the geometry that ships.
//   1. every landmark placement has a dot of its kind's colour within 2 px of the
//      GENERATOR'S OWN projection (projectPlacement / landmarkDotStyle, imported - not
//      re-implemented), in both map trees;
//   2. the derivation is real: regenerating with one placement moved 50 m changes the dots;
//   3. a landmark does not repaint the ground it stands on. Two measurements per landmark,
//      both against the recorded baseline in assets-src/landmarks/landuse-reference.json:
//      the landuse class under the footprint CENTRE, and the class mix over the WHOLE hull
//      footprint. A landmark with no baseline entry is a HARD FAILURE — an unmatched name is
//      never silently skipped (the three LRT stations once were, by a stale `sign_lrt_*` key);
//   4. bounds are unchanged and check-map-bounds still passes.
// The baseline is a regression baseline of the generator's own output, recorded with
//   node tools/check-minimap-landmarks.js --snapshot
// Usage: node tools/check-minimap-landmarks.js [--trees ampang,metro] [--json] | --snapshot
// Exit codes: 0 pass, 1 a check failed, 2 harness error.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { execFileSync } = require('node:child_process');

const REPO = path.resolve(__dirname, '..');
const MM = require('./generate-minimap.js');
const LM = require('./landmarks/data.js');

const REF_FILE = path.join(REPO, 'assets-src', 'landmarks', 'landuse-reference.json');

// The generator's landuse palette (tools/generate-minimap.js), named by the meaning it
// documents for each colour. A sampled pixel takes the NEAREST of these.
const LAND_CLASS = {
  solid: [1, 255, 0], // R=1 off-road, G=255 solid: dark pavement
  apron: [1, 255, 20], // landmark plaza: solid, near-black pavement
  park: [1, 255, 60], // KLCC park
  water: [1, 0, 0], // canal trench
  curb: [70, 255, 220], // sidewalk / curb
  line: [132, 255, 128], // painted road edge line
  asphalt: [158, 255, 128], // driving surface
};
// ...unless it is farther than this (squared RGB distance, 15 units) from EVERY colour: then it
// is a blend of two of them made by the generator's 0.8 px blur, and is reported as `blend`
// rather than attributed to whichever palette colour happens to be nearest (an apron/curb blend
// is not "park").
const BLEND_D2 = 225;
// A footprint's class share may drift this far from the baseline before it is a repaint
// (0.5 percentage points: the generator is deterministic, this only absorbs rounding).
const FOOTPRINT_TOL = 0.005;

function arg(name, def) {
  const i = process.argv.indexOf(name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

// PNG -> {w, h, rgba} for 8-bit RGB/RGBA, non-interlaced (what encodePNG writes and what
// sharp writes back after the blur pass).
function readPng(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32BE(0) !== 0x89504e47) throw new Error(`${file}: not a PNG`);
  let off = 8;
  let w = 0; let h = 0; let depth = 0; let color = 0; let interlace = 0;
  const idat = [];
  while (off < b.length) {
    const len = b.readUInt32BE(off);
    const type = b.toString('ascii', off + 4, off + 8);
    const data = b.slice(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      depth = data[8]; color = data[9]; interlace = data[12];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (depth !== 8 || interlace !== 0 || (color !== 2 && color !== 6)) {
    throw new Error(`${file}: unsupported PNG (depth ${depth}, colour ${color}, interlace ${interlace})`);
  }
  const bpp = color === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * bpp;
  const out = Buffer.alloc(w * h * 3);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const ft = raw[y * (stride + 1)];
    const line = Buffer.from(raw.slice(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? line[i - bpp] : 0;
      const up = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      let v = line[i];
      if (ft === 1) v += a;
      else if (ft === 2) v += up;
      else if (ft === 3) v += (a + up) >> 1;
      else if (ft === 4) {
        const p = a + up - c;
        const pa = Math.abs(p - a); const pb = Math.abs(p - up); const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c;
      }
      line[i] = v & 0xff;
    }
    for (let x = 0; x < w; x++) {
      out[(y * w + x) * 3] = line[x * bpp];
      out[(y * w + x) * 3 + 1] = line[x * bpp + 1];
      out[(y * w + x) * 3 + 2] = line[x * bpp + 2];
    }
    prev = line;
  }
  return { w, h, rgb: out };
}

const px = (img, x, y) => (x < 0 || y < 0 || x >= img.w || y >= img.h ? null : [img.rgb[(y * img.w + x) * 3], img.rgb[(y * img.w + x) * 3 + 1], img.rgb[(y * img.w + x) * 3 + 2]]);
const close = (a, b, tol) => a && b && Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol && Math.abs(a[2] - b[2]) <= tol;

// The nearest pixel of a colour within r of (cx, cy), searched ring by ring from the centre.
function nearestDot(img, cx, cy, color, r, tol) {
  for (let d = 0; d <= r; d++) {
    for (let dy = -d; dy <= d; dy++) {
      for (let dx = -d; dx <= d; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue;
        const p = px(img, cx + dx, cy + dy);
        if (close(p, color, tol)) return { at: [cx + dx, cy + dy], d, rgb: p };
      }
    }
  }
  return null;
}

function landmarksOf(map) {
  const l = map.landmarks || {};
  const assets = l.assets || [];
  const out = [];
  for (let i = 0; i < (l.placements || []).length; i += 6) {
    out.push({
      name: assets[l.placements[i]],
      x: l.placements[i + 1],
      z: l.placements[i + 3],
      rotY: l.placements[i + 4],
      scale: l.placements[i + 5],
    });
  }
  return out;
}

function landClass(rgb) {
  if (!rgb) return null;
  let best = null;
  let bestD = Infinity;
  for (const [name, c] of Object.entries(LAND_CLASS)) {
    const d = (rgb[0] - c[0]) ** 2 + (rgb[1] - c[1]) ** 2 + (rgb[2] - c[2]) ** 2;
    if (d < bestD) { bestD = d; best = name; }
  }
  return bestD > BLEND_D2 ? 'blend' : best;
}

// The class mix over a landmark's WHOLE hull footprint: the table's hull box × the placement
// scale, centred on the placement. rotY 0 samples the exact rectangle; any other yaw samples
// the square that circumscribes the rotated rectangle, so the result never depends on a
// rotation convention. -> { samples, classes: { <class>: share } }, or null when the name is
// not a table landmark with a hull (unmeasurable — the caller fails that closed).
function footprintClasses(map, land, l) {
  const row = LM.byName(l.name);
  if (!row || !Array.isArray(row.hull) || !row.hull.length) return null;
  const box = row.hull.reduce((b, h) => ({
    x0: Math.min(b.x0, h[0]), z0: Math.min(b.z0, h[2]), x1: Math.max(b.x1, h[3]), z1: Math.max(b.z1, h[5]),
  }), { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity });
  const s = l.scale === undefined || l.scale === null ? 1 : l.scale;
  const r = l.rotY
    ? Math.hypot(Math.max(Math.abs(box.x0), Math.abs(box.x1)) * s, Math.max(Math.abs(box.z0), Math.abs(box.z1)) * s)
    : null;
  const wx0 = r ? l.x - r : l.x + box.x0 * s;
  const wz0 = r ? l.z - r : l.z + box.z0 * s;
  const wx1 = r ? l.x + r : l.x + box.x1 * s;
  const wz1 = r ? l.z + r : l.z + box.z1 * s;
  const tb = map.texture.bounds;
  const toTex = (x, z) => [
    Math.round((x - tb.minX) / (tb.maxX - tb.minX) * (land.w - 1)),
    Math.round((z - tb.minZ) / (tb.maxZ - tb.minZ) * (land.h - 1)),
  ];
  const [px0, pz0] = toTex(wx0, wz0);
  const [px1, pz1] = toTex(wx1, wz1);
  const counts = {};
  let n = 0;
  for (let z = pz0; z <= pz1; z++) {
    for (let x = px0; x <= px1; x++) {
      const c = landClass(px(land, x, z));
      counts[c] = (counts[c] || 0) + 1;
      n += 1;
    }
  }
  const classes = {};
  for (const k of Object.keys(counts).sort()) classes[k] = Math.round((counts[k] / n) * 1e4) / 1e4;
  return { samples: n, classes };
}

// Classes whose share moved by more than FOOTPRINT_TOL: ["asphalt: 0.38 -> 0.2", ...].
function footprintDrift(now, want) {
  const out = [];
  for (const k of new Set([...Object.keys(now || {}), ...Object.keys(want || {})])) {
    const a = (want && want[k]) || 0;
    const b = (now && now[k]) || 0;
    if (Math.abs(b - a) > FOOTPRINT_TOL) out.push(`${k}: ${a} -> ${b}`);
  }
  return out;
}

// (Re)record the baseline from the maps as they are now: bounds, the centre class and the
// footprint class mix of every landmark, per tree. Keys come from the LIVE map, so a renamed
// landmark cannot leave a stale key behind — and the gate fails hard on a missing one anyway.
function snapshot(trees) {
  const ref = {
    why: 'regression baseline of the generator\'s landuse under every landmark footprint: bounds, the class under the footprint centre, and the class mix over the whole hull footprint. Recorded from the committed maps by `node tools/check-minimap-landmarks.js --snapshot`; it is NOT a pre-landmark capture.',
    recorded: new Date().toISOString().slice(0, 10),
    notes: [
      'A pixel\'s class is the nearest of the generator\'s palette colours (solid, apron, park, water, curb, line, asphalt); a pixel that is a blur blend of two of them (farther than 15 RGB units from every colour) is "blend". Shares are rounded to 1e-4.',
      'Measured 2026-12-05 against the last pre-station landuse (git 39c6fde, before the LRT stations existed), identical in both trees: under each station footprint (55.1 x 37.2 m, 1536 px) 345-348 px (22.5-22.7%) changed from solid ground [1,255,0] to landmark apron [1,255,20], and 47-56% of the 46 / 52 m clearance square around it. Every changed pixel kept R and G (off-road, solid physics): only B moved (0 -> 20 in the apron, at most 15 on blur edges). The footprint centre is road asphalt before and after, and no road-class pixel changed. The apron is generate-minimap.js\'s deliberate "landmark plazas" paint.',
    ],
    trees: {},
  };
  for (const tree of trees) {
    const dir = path.join(REPO, 'mods', 'ampang', 'overlay', 'maps', tree);
    const map = JSON.parse(fs.readFileSync(path.join(dir, 'map.json'), 'utf8'));
    const land = readPng(path.join(dir, 'landuse.png'));
    const tb = map.texture.bounds;
    const landmarks = {};
    for (const l of landmarksOf(map)) {
      const tx = Math.round((l.x - tb.minX) / (tb.maxX - tb.minX) * (land.w - 1));
      const tz = Math.round((l.z - tb.minZ) / (tb.maxZ - tb.minZ) * (land.h - 1));
      landmarks[l.name] = { landuse: px(land, tx, tz), footprint: footprintClasses(map, land, l) };
    }
    ref.trees[tree] = { bounds: map.bounds, landmarks };
  }
  fs.writeFileSync(REF_FILE, JSON.stringify(ref, null, 2) + '\n');
  for (const [tree, t] of Object.entries(ref.trees)) {
    console.log(`${tree}: ${Object.entries(t.landmarks).map(([n, v]) => `${n} ${v.landuse.join('/')} ${v.footprint ? `${v.footprint.samples}px` : 'NO FOOTPRINT'}`).join(' | ')}`);
  }
  console.log(`baseline written -> ${path.relative(REPO, REF_FILE)}`);
}

// A deterministic fingerprint of just the landmark dots (a square around each projected
// centre, so the city's own pixels never enter it).
function dotFingerprint(map, img) {
  const parts = [];
  for (const l of landmarksOf(map)) {
    const [cx, cy] = MM.projectPlacement(map, l.x, l.z);
    const s = MM.landmarkDotStyle({}, l.name);
    let hits = 0;
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const p = px(img, cx + dx, cy + dy);
        if (close(p, s.color, 12)) hits += 1;
      }
    }
    parts.push(`${l.name}@${cx},${cy}:${hits}`);
  }
  return parts.join(';');
}

async function main() {
  const trees = String(arg('--trees', 'ampang,metro')).split(',').map((s) => s.trim()).filter(Boolean);
  if (process.argv.includes('--snapshot')) return snapshot(trees);
  const failures = [];

  // 3. The recorded baseline: the landuse under every landmark footprint must not move.
  const ref = fs.existsSync(REF_FILE) ? JSON.parse(fs.readFileSync(REF_FILE, 'utf8')) : null;
  if (!ref) failures.push({ check: 'reference', message: `missing ${path.relative(REPO, REF_FILE)} (record it with: node tools/check-minimap-landmarks.js --snapshot)` });

  const report = [];
  for (const tree of trees) {
    const dir = path.join(REPO, 'mods', 'ampang', 'overlay', 'maps', tree);
    const map = JSON.parse(fs.readFileSync(path.join(dir, 'map.json'), 'utf8'));
    const mini = readPng(path.join(dir, 'minimap.png'));
    const land = readPng(path.join(dir, 'landuse.png'));

    const pngSize = [mini.w, mini.h];
    const sizeOk = pngSize[0] === map.image[0] && pngSize[1] === map.image[1];
    if (!sizeOk) failures.push({ tree, check: 'pngSize', message: `minimap ${pngSize.join('x')} != map.image ${map.image.join('x')}` });

    const rows = [];
    for (const l of landmarksOf(map)) {
      // The pixel radius shrinks with the map: 2 px of a 600-px map is ~13 m of world.
      const [cx, cy] = MM.projectPlacement(map, l.x, l.z);
      const style = MM.landmarkDotStyle(map, l.name);
      const hit = nearestDot(mini, cx, cy, style.color, 2, 24);
      if (!hit) failures.push({ tree, name: l.name, check: 'dot', message: `no ${style.kind} dot (${style.color}) within 2 px of ${cx},${cy}; found ${px(mini, cx, cy)}` });
      // 3. The ground a landmark stands on, measured two ways and compared to the baseline:
      //    the class under the footprint centre, and the class mix over the whole hull
      //    footprint. No baseline entry is a hard failure, never a skip.
      const tb = map.texture.bounds;
      const tx = Math.round((l.x - tb.minX) / (tb.maxX - tb.minX) * (land.w - 1));
      const tz = Math.round((l.z - tb.minZ) / (tb.maxZ - tb.minZ) * (land.h - 1));
      const cls = px(land, tx, tz);
      const want = ref && ref.trees && ref.trees[tree] && ref.trees[tree].landmarks ? ref.trees[tree].landmarks[l.name] : null;
      const near = (a, b) => a && b && Math.abs(a[0] - b[0]) <= 3 && Math.abs(a[1] - b[1]) <= 3 && Math.abs(a[2] - b[2]) <= 3;
      let centreOk = false;
      let footprint = null;
      let footprintOk = false;
      if (!want) {
        failures.push({ tree, name: l.name, check: 'reference', message: `no landuse baseline for "${l.name}" in ${path.relative(REPO, REF_FILE)} — a renamed or new landmark is never skipped; re-record with: node tools/check-minimap-landmarks.js --snapshot` });
      } else {
        centreOk = near(cls, want.landuse);
        if (!centreOk) failures.push({ tree, name: l.name, check: 'landuse', message: `class ${JSON.stringify(cls)} under the footprint centre != baseline ${JSON.stringify(want.landuse)} (a landmark repainted the ground)` });
        footprint = footprintClasses(map, land, l);
        if (!footprint) {
          failures.push({ tree, name: l.name, check: 'footprint', message: `"${l.name}" is not a table landmark with a hull: its footprint cannot be measured` });
        } else if (!want.footprint) {
          failures.push({ tree, name: l.name, check: 'reference', message: `the baseline for "${l.name}" has no footprint record (it predates the footprint check); re-record with: node tools/check-minimap-landmarks.js --snapshot` });
        } else {
          const moved = footprintDrift(footprint.classes, want.footprint.classes);
          if (moved.length) failures.push({ tree, name: l.name, check: 'landuseFootprint', message: `class mix under the footprint moved vs baseline: ${moved.join(', ')} (a landmark repainted the ground)` });
          footprintOk = moved.length === 0;
        }
      }
      rows.push({
        name: l.name, kind: style.kind, projected: [cx, cy], dot: hit ? hit.at : null, delta: hit ? hit.d : null, within2px: Boolean(hit),
        landuse: cls, landuseUnchanged: centreOk && footprintOk,
        centreUnchanged: centreOk, footprint: footprint ? footprint.classes : null, footprintUnchanged: footprintOk,
      });
    }

    // Bounds: those recorded in the baseline, and the live checker.
    const bounds = map.bounds;
    const refBounds = ref && ref.trees && ref.trees[tree] ? ref.trees[tree].bounds : null;
    const boundsEqual = refBounds ? JSON.stringify(bounds) === JSON.stringify(refBounds) : false;
    if (!boundsEqual) failures.push({ tree, check: 'bounds', message: `bounds ${JSON.stringify(bounds)} != baseline ${JSON.stringify(refBounds)}` });
    let mapBoundsExit = null;
    try {
      execFileSync(process.execPath, [path.join(REPO, 'tools', 'check-map-bounds.js'), path.join(dir, 'map.json')], { cwd: REPO, stdio: 'pipe' });
      mapBoundsExit = 0;
    } catch (e) {
      mapBoundsExit = e.status === undefined ? 2 : e.status;
    }
    if (mapBoundsExit !== 0) failures.push({ tree, check: 'mapBounds', message: `check-map-bounds.js exited ${mapBoundsExit}` });

    report.push({
      tree,
      pngSize,
      sizeOk,
      boundsEqual,
      bounds,
      mapBoundsExit,
      landmarks: rows,
      fingerprint: dotFingerprint(map, mini),
      landuseClassesUnchanged: rows.every((r) => r.landuseUnchanged),
    });
  }

  // 2. Derivation fixture: move one placement 50 m, regenerate, and the dots must change.
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-minimap-'));
  const tree0 = trees[0];
  const mapPath = path.join(REPO, 'mods', 'ampang', 'overlay', 'maps', tree0, 'map.json');
  const base = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
  const moved = { ...landmarksOf(base)[0] };
  const idx = landmarksOf(base).findIndex((l) => l.name === moved.name);
  const movedMap = JSON.parse(JSON.stringify(base));
  movedMap.landmarks.placements[idx * 6 + 1] += 50;
  await MM.render(movedMap, work);
  const before = readPng(path.join(REPO, 'mods', 'ampang', 'overlay', 'maps', tree0, 'minimap.png'));
  const after = readPng(path.join(work, 'minimap.png'));
  const fpBefore = dotFingerprint(base, before);
  const fpAfter = dotFingerprint(movedMap, after);
  const derived = fpBefore !== fpAfter && dotFingerprint(base, after) !== fpBefore;
  if (!derived) failures.push({ check: 'derivation', message: `moving ${moved.name} 50 m did not change the minimap dots (the PNG is stale or hand-edited)` });
  fs.rmSync(work, { recursive: true, force: true });

  const ok = failures.length === 0;
  const out = {
    ok,
    verdict: ok ? 'PASS' : 'FAIL',
    trees: report,
    boundsEqual: report.every((r) => r.boundsEqual),
    landuseClassesUnchanged: report.every((r) => r.landuseClassesUnchanged),
    derived,
    derivation: { moved: moved.name, metres: 50, before: fpBefore.slice(0, 60), after: fpAfter.slice(0, 60) },
    failures,
  };
  if (process.argv.includes('--json')) console.log(JSON.stringify(out));
  else console.log(`${out.verdict} ${report.map((r) => `${r.tree}:${r.landmarks.filter((x) => x.within2px).length}/${r.landmarks.length} dots ${r.landmarks.filter((x) => x.landuseUnchanged).length}/${r.landmarks.length} ground`).join(' ')} derived=${derived} bounds=${out.boundsEqual} landuse=${out.landuseClassesUnchanged}${ok ? '' : ' — ' + failures.map((f) => `${f.name || f.tree || ''}:${f.check}`).join(', ')}`);
  return ok ? 0 : 1;
}

main().then((c) => { process.exitCode = c; }, (e) => { console.error('HARNESS ERROR:', e); process.exitCode = 2; });
