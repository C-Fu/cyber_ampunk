// Generates the per-station forma scripts from tools/landmarks/lrt-station.forma.tmpl.
// Each station differs only in its NAME (stroke-bar signage) and the script's row-part names,
// so one template keeps the three stations visually consistent and the diff small.
// The script is authored as ONE NAMED PART PER KIT ROW (S_main/S_ice/S_warm/S_red/S_name):
// forma's GLB carries one primitive per material over the whole mesh, so only separate parts
// export their material faithfully (see the template header). tools/landmarks/forma.js exports
// every root; includeInScene names the `lrt_station` union the watertight check reads.
// Usage: node tools/build-lrt-stations.js
// Exit codes: 0 ok, 1 a station is missing from the table, 2 harness error.
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');

const LANDMARKS = require('./landmarks/data.js').LANDMARKS;
const { PALETTE, STATION_BANDS } = require('./landmarks/data.js');
const { textBoxes } = require('./landmarks/glyphs.js');
const TMPL = path.join(__dirname, 'landmarks', 'lrt-station.forma.tmpl');

// The kit bands each primitive by its centroid y inside the band's window (tools/landmarks/
// normalize.js bandFor), so a band is a horizontal slice of the set. The plan is only a
// FALLBACK for a part that reaches the kit without a material: every part names its kit row
// with forma's `mat()`, and the normalizer writes that row into `_MATID`.
const BANDS = [
  { top: 4.2, mat: 0 },
  { top: 9.5, mat: 24 },
  { top: 26.0, mat: 50 },
];

// `part` is the watertight union the eval verifies; `rows` are the per-row roots the exporter
// reads, in the template's order. Station names are D-12 `twr_lrt_*`.
const STATIONS = [
  { name: 'twr_lrt_cempaka', label: 'CEMPAKA', abbr: 'CPK', part: 'lrt_station', role: 'interchange', area: 'Star-Line / Kelana Jaya', legend: 'INTERCHANGE' },
  { name: 'twr_lrt_cahaya', label: 'CAHAYA', abbr: 'CHY', part: 'lrt_station', role: 'elevated', area: 'Jalan Cahaya', legend: 'ELEVATED' },
  { name: 'twr_lrt_pandan_indah', label: 'PANDAN INDAH', abbr: 'PNI', part: 'lrt_station', role: 'elevated', area: 'Pandan Indah', legend: 'ELEVATED' },
];

const tmpl = fs.readFileSync(TMPL, 'utf8');
// The name plates: a lit board over the street, on the gantry's far (-depth) face. The plate is
// authored in forma's box convention `box(x, depth, height)` at `(x, depth, height)`: `y` is the
// plate's centre HEIGHT, `depth` its thickness toward the street, FACE_D the gantry's plane.
const PLATE = { y: 18.15, h: 4.8, depth: 0.7 };
const CODE = { y: 11.4, h: 2.0, depth: 0.5 };
// The gantry's lower crossbar (template `S_main`) is 0.5 deep at depth -10.0, i.e. -10.25..-9.75;
// any sign on that plane is swallowed by it. Letter bars stand `FACE_D - 0.7` (a 0.3 m stand-off
// in front of the bar's face), while the plate/bar Y and THICKNESS are unchanged.
const STAND = 0.7;
const FACE_D = -10.0;

// A one-line station service legend: the name's own glyph strokes at a small cell size, under
// the short code. It is what turns two odd initials into a sign a driver recognises ("INTERCHANGE",
// the line, the area) - generated from the same glyph table as the name, never a bitmap.
function fmt(n) {
  return Number(n.toFixed(3)).toString();
}

const LEGEND = { y: 9.6, h: 1.0, depth: 0.5, scale: 0.62 };
function legendSet(st) {
  // Short service legend (Phase 13 tri budget: the long role+area string cost
  // ~450 authored tris per station and pushed two stations over the 8000 cap).
  const { boxes, width } = textBoxes(st.legend || `${st.role} - ${st.area}`);
  const k = LEGEND.h / 6;
  const t = Math.max(0.08, 0.62 * k);
  const s = LEGEND.depth / 2 + STAND;
  const xShift = (width / 2) * k;
  const exprs = boxes.map((q) => {
    const x0 = q[0] * k - xShift, x1 = q[2] * k - xShift;
    const y0 = LEGEND.y + (q[1] - 3) * k, y1 = LEGEND.y + (q[3] - 3) * k;
    const w = Math.max(t, x1 - x0), h = Math.max(t, y1 - y0);
    return `box(${fmt(w)}, ${fmt(LEGEND.depth)}, ${fmt(h)}, at=(${fmt((x0 + x1) / 2)}, ${fmt(FACE_D - s)}, ${fmt((y0 + y1) / 2)}))`;
  });
  const out = [];
  // Re-assigning one root REPLACES it in forma, so each bar gets its own root and the template
  // unions them once (`S_legend = legend_0 | add(legend_1) ...`) before matting. One root per bar
  // keeps every `add` a manifold box (coincident bars welded into one root roll the eval back).
  for (let i = 0; i < exprs.length; i++) out.push(`legend_${i} = ${exprs[i]}`);
  if (exprs.length) out.push(`S_legend = legend_0${exprs.slice(1).map((_, i) => ` | add(legend_${i + 1})`).join('')}`);
  return out;
}

// forma statements: one bar-box per glyph stroke, appended with add() so every stroke stays its
// own manifold box. A bar is the stroke's bounding box: `dx` along x, `dy` along y, `t` thick.
// The material is applied ONCE to the whole plate by the template (`S_name = name | mat(...)`),
// so only the bars are emitted here.
function signSet(label, abbr) {
  const out = [];
  const plate = (text, cfg, varName) => {
    // The SHIPPED shapes (tools/landmarks/glyphs.js `textBoxes`): a block is a box, a horizontal or
    // vertical stroke is a box, and a DIAGONAL stroke is a stair of small boxes stepped along its
    // own axis. A diagonal emitted as its axis-aligned bbox would be a square blob that swallows
    // the strokes beside it - that is what once turned the M's valley (and the N) into a solid block.
    const isName = varName === 'name_sign';
    // Phase 13 gap closure: the name plate lays its letters with a wider gap
    // (5.0 vs the 2.0 default) and a thinner stroke (0.45 vs 0.62 of a cell) —
    // at the framed stands the row-51 bloom halo bridged the default 1.6 m
    // gaps and the whole word measured as ONE component (gap 3.5 at 30 m still
    // bridged via halo + background specks in the gap columns). The
    // metre-per-unit scale is capped so the wider layout never exceeds the
    // width the default gap produced (PANDAN INDAH stays on its gantry).
    const NAME_GAP = 5.0;
    const { quads, bars, width } = textBoxes(text, isName ? NAME_GAP : undefined);
    let k = cfg.h / 6; // metres per cell unit
    if (isName) {
      const capW = textBoxes(text).width * k;
      k = Math.min(k, capW / width);
    }
    const t = Math.max(0.08, (isName ? 0.45 : 0.62) * k); // stroke thickness in metres
    const s = cfg.depth / 2; // the stroke is centred on its face plane
    const D = FACE_D - s - STAND; // the sign's depth coordinate
    // The sign is CENTRED on the gantry: `toM` shifts the cell x so the text's width is centred on
    // x = 0 (a long name like PANDAN INDAH is 67 cells, far wider than the gantry otherwise).
    const xShift = (width / 2) * k;
    const toM = (x, y) => [x * k - xShift, cfg.y + (y - 3) * k]; // [metres across, metres up]
    const exprs = [];
    const boxAt = (cx, cy, w, h) => `box(${fmt(w)}, ${fmt(cfg.depth)}, ${fmt(h)}, at=(${fmt(cx)}, ${fmt(D)}, ${fmt(cy)}))`;
    for (const q of quads) {
      const [mx0, my0] = toM(q.box[0], q.box[1]);
      const [mx1, my1] = toM(q.box[2], q.box[3]);
      exprs.push(boxAt((mx0 + mx1) / 2, (my0 + my1) / 2, Math.max(t, mx1 - mx0), Math.max(t, my1 - my0)));
    }
    for (const b of bars) {
      const [x0, z0] = toM(b.x0, b.y0);
      const [x1, z1] = toM(b.x1, b.y1);
      const dx = x1 - x0, dz = z1 - z0;
      const len = Math.hypot(dx, dz);
      // Every stroke runs END to END (+t/2 at each end), so joints close without a separate cap.
      if (Math.abs(dz) < 1e-6) {
        exprs.push(boxAt((x0 + x1) / 2, z0, len + t, t));
        continue;
      }
      if (Math.abs(dx) < 1e-6) {
        exprs.push(boxAt(x0, (z0 + z1) / 2, t, len + t));
        continue;
      }
      // Diagonal: forma has no rotated primitive that merges cleanly here, so the stroke is built
      // as a stair of small flat BOXES stepped along its own axis. Each step is at most one stroke
      // thick, so the stair reads as a clean diagonal at sign scale, and boxes never weld badly.
      const steps = Math.max(2, Math.ceil(len / Math.max(t * 0.6, 0.05)));
      const ux = dx / len, uz = dz / len;
      for (let i = 0; i < steps; i++) {
        const f0 = (i + 0.5) / steps;
        const cx = x0 + dx * f0;
        const cz = z0 + dz * f0;
        // The step's footprint: wide in the dominant axis (the whole run of that axis over the
        // step plus t/2 for the mitre), and t in the other.
        const w = Math.abs(ux) * (len / steps) + t;
        const h = Math.abs(uz) * (len / steps) + t;
        exprs.push(boxAt(cx, cz, Math.max(t, w), Math.max(t, h)));
      }
    }
    out.push(`# ${text}: ${quads.length} blocks + ${bars.length} strokes, ${fmt(width * k)} m wide x ${fmt(cfg.h)} m high, stroke ${fmt(t)} m`);
    out.push(`${varName} = ${exprs[0]}`);
    for (const e of exprs.slice(1)) out.push(`${varName} = ${varName} | add(${e})`);
    return width * k;
  };
  plate(label, PLATE, 'name_sign');
  plate(abbr, CODE, 'code');
  return out;
}

// One plan: data.js STATION_BANDS is what the build bands by, and BANDS is derived from it so
// the generated comment can never drift from the table the build reads.
if (JSON.stringify(BANDS.map((b) => b.mat).concat(BANDS.map((b) => b.top))) !==
    JSON.stringify(STATION_BANDS.map((b) => b[2]).concat(STATION_BANDS.map((b) => b[1])))) {
  console.error('BANDS and tools/landmarks/data.js STATION_BANDS disagree — fix one');
  process.exit(1);
}

const bandPlan = [
  '# Band FALLBACK — only for a part that reaches the kit without a material, written by',
  '# tools/build-lrt-stations.js from BANDS; tools/check-lrt-bands.js proves the built GLB rows',
  '# agree with the template and with tools/landmarks/data.js STATION_BANDS:',
  ...BANDS.map((b, i) => `#   ${(i === 0 ? 0 : BANDS[i - 1].top).toFixed(1)}..${b.top.toFixed(1)} m  matid ${b.mat}  ${PALETTE[b.mat]}`),
  '',
].join('\n');

for (const st of STATIONS) {
  const row = LANDMARKS.find((l) => l.name === st.name);
  if (!row) {
    console.error(`station ${st.name} is not an entry in tools/landmarks/data.js`);
    process.exit(1);
  }
  const st0 = st;
  const label = st0 && st0.label ? st0.label : st.label;
  const words = signSet(label, st.abbr);
  words.push(...legendSet(st));
  const lines = tmpl.split(/\r?\n/).map((line) => {
    if (/^\s*__SIGN_WORDS__\s*$/.test(line)) return words.join('\n');
    const out = line
      .replace(/^lrt_station = /, `${st.part} = `)
      .replace(/^# Cyberpunk re-skin of a KL LRT station,.*$/,
        `# ${label} LRT station - generated by tools/build-lrt-stations.js from lrt-station.forma.tmpl; edit the template, not this file.`);
    // A row's export is a material export: forma hands it every face of that material GROUP.
    // Each row therefore emits a 1 cm anchor root of its own colour right after it, and the
    // builder keeps only the triangles before the anchor (see toolkit/lib/forma-build.js).
    if (/^S_[a-z]+ = .*mat\("kit_row"/.test(out)) {
      const row = out.slice(0, out.indexOf(' ='));
      return `${out}\nkit_row_anchor_${row} = box(0.01, 0.01, 0.01, at=(0, 60, -5))`;
    }
    // The band plan sits right before the export line.
    if (/^lrt_station = /.test(out)) return `${bandPlan}${out}`;
    // Comments are free text, so they are exempt from the bracket balance check.
    if (line.trim().startsWith('#')) return out;
    const open = (out.match(/\(/g) || []).length;
    const close = (out.match(/\)/g) || []).length;
    if (open !== close || (out.match(/\[/g) || []).length !== (out.match(/\]/g) || []).length) {
      console.error(`parenthesis/bracket imbalance in the template at:\n  ${line}`);
      process.exit(1);
    }
    return out;
  });
  const file = path.join(__dirname, 'landmarks', `${st.name}.forma`);
  fs.writeFileSync(file, lines.join('\n'));
  console.log('wrote', file);
}
