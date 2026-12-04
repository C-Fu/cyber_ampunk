// VER-06 gate: the committed minimap and landuse are DERIVED from the landmark table and
// agree with the geometry that ships.
//   1. every landmark placement has a dot of its kind's colour within 2 px of the
//      GENERATOR'S OWN projection (projectPlacement / landmarkDotStyle, imported - not
//      re-implemented), in both map trees;
//   2. the derivation is real: regenerating with one placement moved 50 m changes the dots;
//   3. a landmark does not repaint the driving surface: the landuse class under each
//      footprint matches the pre-landmark reference snapshot;
//   4. bounds are unchanged and check-map-bounds still passes.
// Usage: node tools/check-minimap-landmarks.js [--trees ampang,metro] [--json]
// Exit codes: 0 pass, 1 a check failed, 2 harness error.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { execFileSync } = require('node:child_process');

const REPO = path.resolve(__dirname, '..');
const MM = require('./generate-minimap.js');

const REF_FILE = path.join(REPO, 'assets-src', 'landmarks', 'landuse-reference.json');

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
    out.push({ name: assets[l.placements[i]], x: l.placements[i + 1], z: l.placements[i + 3] });
  }
  return out;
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
  const failures = [];

  // 3. The pre-landmark reference: the landuse class under each footprint must not move.
  const ref = fs.existsSync(REF_FILE) ? JSON.parse(fs.readFileSync(REF_FILE, 'utf8')) : null;
  if (!ref) failures.push({ check: 'reference', message: `missing ${path.relative(REPO, REF_FILE)}` });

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
      // Landuse class under the footprint centre. The generator paints landmark aprons as
      // (1,255,20); roads are (158,255,128) asphalt, (70,255,220) curb, (1,255,0) solid.
      const tb = map.texture.bounds;
      const tx = Math.round((l.x - tb.minX) / (tb.maxX - tb.minX) * (land.w - 1));
      const tz = Math.round((l.z - tb.minZ) / (tb.maxZ - tb.minZ) * (land.h - 1));
      const cls = px(land, tx, tz);
      const want = ref && ref.trees && ref.trees[tree] && ref.trees[tree].landmarks && ref.trees[tree].landmarks[l.name];
      const near = (a, b) => a && b && Math.abs(a[0] - b[0]) <= 3 && Math.abs(a[1] - b[1]) <= 3 && Math.abs(a[2] - b[2]) <= 3;
      const classOk = !want || near(cls, want.landuse);
      if (!classOk) failures.push({ tree, name: l.name, check: 'landuse', message: `class ${JSON.stringify(cls)} under the footprint != pre-landmark ${JSON.stringify(want.landuse)} (a landmark repainted the ground)` });
      rows.push({ name: l.name, kind: style.kind, projected: [cx, cy], dot: hit ? hit.at : null, delta: hit ? hit.d : null, within2px: Boolean(hit), landuse: cls, landuseUnchanged: classOk });
    }

    // Bounds: the pre-landmark bounds recorded in the reference, and the live checker.
    const bounds = map.bounds;
    const refBounds = ref && ref.trees && ref.trees[tree] ? ref.trees[tree].bounds : null;
    const boundsEqual = refBounds ? JSON.stringify(bounds) === JSON.stringify(refBounds) : false;
    if (!boundsEqual) failures.push({ tree, check: 'bounds', message: `bounds ${JSON.stringify(bounds)} != pre-landmark ${JSON.stringify(refBounds)}` });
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
  else console.log(`${out.verdict} ${report.map((r) => `${r.tree}:${r.landmarks.filter((x) => x.within2px).length}/${r.landmarks.length} dots`).join(' ')} derived=${derived} bounds=${out.boundsEqual} landuse=${out.landuseClassesUnchanged}${ok ? '' : ' — ' + failures.map((f) => `${f.name || f.tree || ''}:${f.check}`).join(', ')}`);
  return ok ? 0 : 1;
}

main().then((c) => { process.exitCode = c; }, (e) => { console.error('HARNESS ERROR:', e); process.exitCode = 2; });
