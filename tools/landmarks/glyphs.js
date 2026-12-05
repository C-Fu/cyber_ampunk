// The LANDMARK SIGN FONT: a rigid table of blocks, counters and strokes.
//
// forma has no useful class for big building signage, so a station name is written as explicit
// bars: every stroke is one thin box, every bowl a block with its counter cut out. The sign is
// deterministic and manhattan, and it merges cleanly.
//
// Ids: A-Z 0-9, space. Coordinates are a 4 x 6 unit cell (x 0..4, y 0..6, y up); the table below
// is normalised to x 0..1, y 0..1 and scaled on load.
//
// Kinds, in painted order:
//   ['block', x0, y0, x1, y1]  a filled rectangle; a later block overpaints an earlier one
//   ['cut',   x0, y0, x1, y1]  a counter: the overlap with the MOST RECENT block is removed
//   ['bar',   x0, y0, x1, y1]  a stroke; the builder boxes it, so a diagonal bar is its own bbox
//
// Legibility is a property of the SHIPPED BOXES, not of this table:
//  - a chain that doubles back gives its first segment the bbox of everything after it (that
//    is how an M once collapsed into a block), so no glyph below is chained backwards;
//  - a bar whose box is swallowed by a later block is invisible (check-glyph-legibility.js).
const GLYPHS_01 = {
  '0': [
    ['block', 0.05, 0, 0.95, 1],
    ['cut', 0.24, 0.16, 0.76, 0.84],
  ],
  '1': [
    ['bar', 0.47, 0, 0.47, 1],
    ['bar', 0.22, 0.8, 0.47, 1],
  ],
  '2': [
    ['bar', 0.05, 1, 0.9, 1],
    ['bar', 0.9, 0.5, 0.9, 1],
    ['bar', 0.05, 0.5, 0.9, 0.5],
    ['bar', 0.05, 0, 0.05, 0.5],
    ['bar', 0.05, 0, 0.9, 0],
  ],
  '3': [
    ['bar', 0.05, 1, 0.9, 1],
    ['bar', 0.9, 0, 0.9, 1],
    ['bar', 0.05, 0, 0.9, 0],
    ['bar', 0.35, 0.5, 0.9, 0.5],
  ],
  '4': [
    ['bar', 0.62, 1, 0.05, 0.42],
    ['bar', 0.05, 0.42, 0.9, 0.42],
    ['bar', 0.62, 0, 0.62, 1],
  ],
  '5': [
    ['bar', 0.9, 1, 0.05, 1],
    ['bar', 0.05, 0.5, 0.05, 1],
    ['bar', 0.05, 0.5, 0.9, 0.5],
    ['bar', 0.9, 0, 0.9, 0.5],
    ['bar', 0.05, 0, 0.9, 0],
  ],
  '6': [
    ['bar', 0.05, 0, 0.9, 0],
    ['bar', 0.05, 0, 0.05, 1],
    ['bar', 0.05, 1, 0.9, 1],
    ['bar', 0.9, 0, 0.9, 0.5],
    ['bar', 0.05, 0.5, 0.9, 0.5],
  ],
  '7': [
    ['bar', 0.05, 1, 0.9, 1],
    ['bar', 0.9, 1, 0.62, 0],
  ],
  '8': [
    ['bar', 0.05, 1, 0.9, 1],
    ['bar', 0.05, 0.5, 0.05, 1],
    ['bar', 0.9, 0.5, 0.9, 1],
    ['bar', 0.05, 0.5, 0.9, 0.5],
    ['bar', 0.05, 0, 0.05, 0.5],
    ['bar', 0.9, 0, 0.9, 0.5],
    ['bar', 0.05, 0, 0.9, 0],
  ],
  '9': [
    ['bar', 0.05, 1, 0.9, 1],
    ['bar', 0.05, 0.5, 0.05, 1],
    ['bar', 0.9, 0, 0.9, 1],
    ['bar', 0.05, 0.5, 0.9, 0.5],
  ],
  O: [
    ['block', 0.05, 0, 0.95, 1],
    ['cut', 0.24, 0.16, 0.76, 0.84],
  ],
  D: [
    ['block', 0.05, 0, 0.95, 1],
    ['cut', 0.18, 0.1, 0.9, 0.9],
    ['bar', 0.05, 0, 0.05, 1],
  ],
  Q: [
    ['block', 0.05, 0, 0.95, 1],
    ['cut', 0.24, 0.16, 0.76, 0.84],
    ['bar', 0.62, 0.22, 0.92, 0],
  ],
  A: [
    ['bar', 0.12, 0, 0.12, 0.34],
    ['bar', 0.23, 0.25, 0.23, 0.59],
    ['bar', 0.33, 0.5, 0.33, 0.84],
    ['bar', 0.44, 0.75, 0.44, 1],
    ['bar', 0.83, 0, 0.83, 0.34],
    ['bar', 0.72, 0.25, 0.72, 0.59],
    ['bar', 0.61, 0.5, 0.61, 0.84],
    ['bar', 0.5, 0.75, 0.5, 1],
    ['bar', 0.22, 0.42, 0.73, 0.42],
  ],
  P: [
    ['block', 0.05, 0.48, 0.95, 1],
    ['cut', 0.27, 0.68, 0.73, 0.88],
    ['bar', 0.05, 0, 0.05, 0.48],
  ],
  R: [
    ['block', 0.05, 0.5, 0.95, 1],
    ['cut', 0.24, 0.62, 0.76, 0.9],
    ['bar', 0.05, 0, 0.05, 0.5],
    ['bar', 0.5, 0.02, 0.9, 0.32],
  ],
  B: [
    ['block', 0.05, 0.55, 0.95, 1],
    ['cut', 0.24, 0.64, 0.76, 0.92],
    ['block', 0.05, 0, 0.95, 0.45],
    ['cut', 0.24, 0.1, 0.76, 0.36],
    ['bar', 0.05, 0, 0.05, 1],
  ],
  C: [
    ['bar', 0.05, 0, 0.05, 1],
    ['bar', 0.05, 1, 0.95, 1],
    ['bar', 0.05, 0, 0.95, 0],
  ],
  E: [
    ['bar', 0.05, 0, 0.05, 1],
    ['bar', 0.05, 1, 0.9, 1],
    ['bar', 0.05, 0.5, 0.72, 0.5],
    ['bar', 0.05, 0, 0.9, 0],
  ],
  F: [
    ['bar', 0.05, 0, 0.05, 1],
    ['bar', 0.05, 1, 0.9, 1],
    ['bar', 0.05, 0.5, 0.72, 0.5],
  ],
  G: [
    ['bar', 0.05, 0, 0.05, 1],
    ['bar', 0.05, 1, 0.95, 1],
    ['bar', 0.05, 0, 0.95, 0],
    ['bar', 0.95, 0, 0.95, 0.5],
    ['bar', 0.55, 0.5, 0.95, 0.5],
  ],
  H: [
    ['bar', 0.05, 0, 0.05, 1],
    ['bar', 0.9, 0, 0.9, 1],
    ['bar', 0.05, 0.5, 0.9, 0.5],
  ],
  I: [
    ['bar', 0.45, 0, 0.45, 1],
    ['bar', 0.15, 1, 0.75, 1],
    ['bar', 0.15, 0, 0.75, 0],
  ],
  J: [
    ['bar', 0.85, 0, 0.85, 1],
    ['bar', 0.05, 0, 0.85, 0],
  ],
  K: [
    ['bar', 0.05, 0, 0.05, 1],
    ['bar', 0.05, 0.5, 0.18, 0.62],
    ['bar', 0.18, 0.62, 0.9, 1],
    ['bar', 0.18, 0.38, 0.9, 0],
  ],
  L: [
    ['bar', 0.05, 0, 0.05, 1],
    ['bar', 0.05, 0, 0.88, 0],
  ],
  M: [
    ['bar', 0.05, 0, 0.05, 1],
    ['bar', 0.9, 0, 0.9, 1],
    ['bar', 0.05, 1, 0.5, 0.44],
    ['bar', 0.5, 0.44, 0.9, 1],
  ],
  N: [
    ['bar', 0.05, 0, 0.05, 1],
    ['bar', 0.9, 0, 0.9, 1],
    ['bar', 0.1, 0.95, 0.85, 0.05],
  ],
  S: [
    ['bar', 0.05, 1, 0.9, 1],
    ['bar', 0.05, 0.5, 0.05, 1],
    ['bar', 0.05, 0.5, 0.9, 0.5],
    ['bar', 0.9, 0, 0.9, 0.5],
    ['bar', 0.05, 0, 0.9, 0],
  ],
  T: [
    ['bar', 0.05, 1, 0.9, 1],
    ['bar', 0.47, 0, 0.47, 1],
  ],
  U: [
    ['bar', 0.05, 0, 0.05, 1],
    ['bar', 0.9, 0, 0.9, 1],
    ['bar', 0.05, 0, 0.9, 0],
  ],
  V: [
    ['bar', 0.05, 1, 0.47, 0],
    ['bar', 0.47, 0, 0.9, 1],
  ],
  W: [
    ['bar', 0.05, 1, 0.18, 0],
    ['bar', 0.18, 0, 0.47, 0.75],
    ['bar', 0.47, 0.75, 0.76, 0],
    ['bar', 0.76, 0, 0.9, 1],
  ],
  X: [
    ['bar', 0.05, 0, 0.9, 1],
    ['bar', 0.05, 1, 0.9, 0],
  ],
  Y: [
    ['bar', 0.05, 1, 0.47, 0.42],
    ['bar', 0.47, 0.42, 0.9, 1],
    ['bar', 0.47, 0, 0.47, 0.42],
  ],
  Z: [
    ['bar', 0.05, 1, 0.9, 1],
    ['bar', 0.05, 0, 0.9, 0],
    ['bar', 0.74, 0.94, 0.2, 0.06],
  ],
};

// Body of tools/landmarks/glyphs.js appended after the generated table (builds/gen-glyphs.js).
// The table is normalised: x,y in 0..1 of the letter cell, y up.
const UNIT_X = 4; // cell width in laid-out units
const UNIT_Y = 6; // cell height in laid-out units
const strokeW = 0.62; // stroke thickness in cell units
const gapW = 2.0; // letter gap in cell units

// Convert the normalised table to laid-out units: y up, x from 0 to the cell width.
const RIGID = {};
for (const [ch, items] of Object.entries(GLYPHS_01)) {
  RIGID[ch] = items.map(([kind, x0, y0, x1, y1]) => {
    // A bar keeps its direction (a diagonal is drawn from its first point to its second); blocks
    // and counters are normalised to x0 <= x1, y0 <= y1.
    if (kind === 'bar') return [kind, x0 * UNIT_X, y0 * UNIT_Y, x1 * UNIT_X, y1 * UNIT_Y];
    return [kind, Math.min(x0, x1) * UNIT_X, Math.min(y0, y1) * UNIT_Y, Math.max(x0, x1) * UNIT_X, Math.max(y0, y1) * UNIT_Y];
  });
}

// A glyph's strokes in laid-out units (y up, x from 0 to its cell width):
// [{ kind: 'bar'|'block'|'cut', x0, y0, x1, y1 }]. Bars keep direction; blocks are normalised.
function glyphStrokes(ch) {
  const items = GLYPHS_01[ch.toUpperCase()];
  if (!items) return [];
  return items.map(([kind, x0, y0, x1, y1]) => {
    if (kind === 'bar') return { kind, x0: x0 * UNIT_X, y0: y0 * UNIT_Y, x1: x1 * UNIT_X, y1: y1 * UNIT_Y };
    return {
      kind,
      x0: Math.min(x0, x1) * UNIT_X,
      y0: Math.min(y0, y1) * UNIT_Y,
      x1: Math.max(x0, x1) * UNIT_X,
      y1: Math.max(y0, y1) * UNIT_Y,
    };
  });
}

const cellW = (ch) => (ch === 'I' ? 2 : ch === ' ' ? 3 : 4);

// A stroke as painted: {a:false, x0, y0, x1, y1, cx, cy, w, h, t, run, dx, dy, box}. The builder
// turns every stroke into a box of max(t, span) per axis, so `box` is what the GLB contains, while
// x0..y1 are the stroke's own axis endpoints (the preview draws these).
function barShape(x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const h = strokeW / 2;
  const ex = (dx / len) * h, ey = (dy / len) * h;
  const bx0 = Math.min(x0 - ex, x1 + ex), bx1 = Math.max(x0 - ex, x1 + ex);
  const by0 = Math.min(y0 - ey, y1 + ey), by1 = Math.max(y0 - ey, y1 + ey);
  const w = Math.max(strokeW, bx1 - bx0), hh = Math.max(strokeW, by1 - by0);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return { a: false, x0, y0, x1, y1, cx, cy, w, h: hh, t: strokeW, run: len, dx, dy, box: [cx - w / 2, cy - hh / 2, cx + w / 2, cy + hh / 2] };
}

function shift(shape, pen) {
  if (shape.a) return { ...shape, box: [shape.box[0] + pen, shape.box[1], shape.box[2] + pen, shape.box[3]] };
  return {
    ...shape,
    x0: shape.x0 + pen,
    x1: shape.x1 + pen,
    cx: shape.cx + pen,
    box: [shape.box[0] + pen, shape.box[1], shape.box[2] + pen, shape.box[3]],
  };
}

// The filled parts of a glyph as shapes, in cell units. A counter removes the overlap with the
// most recent block, splitting it into the strips around the hole; bars are never cut (a bar
// wholly inside a counter is dropped, since it could only be a mistake).
function glyphShapes(ch) {
  const quads = [];
  const bars = [];
  for (const s of glyphStrokes(ch)) {
    if (s.kind === 'bar') {
      bars.push(barShape(s.x0, s.y0, s.x1, s.y1));
      continue;
    }
    if (s.kind === 'block') {
      quads.push({ a: true, box: [s.x0, s.y0, s.x1, s.y1] });
      continue;
    }
    // cut: subtract from the SMALLEST block that contains it (the letter's body), so several cuts
    // can carve the same block without re-declaring it.
    const c = [s.x0, s.y0, s.x1, s.y1];
    let host = -1;
    let hostArea = Infinity;
    for (let i = 0; i < quads.length; i++) {
      const b = quads[i].box;
      if (!(b[0] <= c[0] + 1e-6 && b[1] <= c[1] + 1e-6 && b[2] >= c[2] - 1e-6 && b[3] >= c[3] - 1e-6)) continue;
      const area = (b[2] - b[0]) * (b[3] - b[1]);
      if (area < hostArea) {
        hostArea = area;
        host = i;
      }
    }
    if (host < 0) continue;
    const b = quads[host].box;
    const ix0 = Math.max(b[0], c[0]), ix1 = Math.min(b[2], c[2]);
    const iy0 = Math.max(b[1], c[1]), iy1 = Math.min(b[3], c[3]);
    if (ix1 <= ix0 + 1e-6 || iy1 <= iy0 + 1e-6) continue;
    const strips = [];
    if (iy1 < b[3] - 1e-6) strips.push([b[0], iy1, b[2], b[3]]);
    if (iy0 > b[1] + 1e-6) strips.push([b[0], b[1], b[2], iy0]);
    if (ix0 > b[0] + 1e-6) strips.push([b[0], iy0, ix0, iy1]);
    if (ix1 < b[2] - 1e-6) strips.push([ix1, iy0, b[2], iy1]);
    quads.splice(host, 1, ...strips.map((box) => ({ a: true, box })));
    const keep = bars.filter((s2) => !(s2.box[0] >= c[0] - 1e-6 && s2.box[1] >= c[1] - 1e-6 && s2.box[2] <= c[2] + 1e-6 && s2.box[3] <= c[3] + 1e-6));
    bars.length = 0;
    bars.push(...keep);
  }
  return [...quads, ...bars];
}

// Lay a string out as SHIPPED SHAPES: exactly what tools/build-lrt-stations.js builds.
// `quads` are blocks ({a:true, box}), `bars` are strokes ({x0..y1, cx, cy, box}).
// `gap` overrides the default letter gap (Phase 13 gap closure: the station NAME
// plate uses a wider gap so bloom cannot bridge neighbouring letters at the
// framed distance; legends/codes keep the default).
function textBoxes(text, gap = gapW) {
  const quads = [];
  const bars = [];
  let pen = 0;
  for (const ch of text.toUpperCase()) {
    for (const s of glyphShapes(ch)) {
      if (s.a) quads.push(shift(s, pen));
      else bars.push(shift(s, pen));
    }
    pen += cellW(ch) + gap;
  }
  const boxes = quads.map((q) => q.box);
  return { quads, bars, boxes, width: pen - gap, text: text.toUpperCase() };
}

// The bars the SIGN actually builds for a string, in cell units: every painted box.
function textBars(text) {
  const { quads, bars, width, text: t } = textBoxes(text);
  const out = quads.map((q) => q.box.slice());
  for (const s of bars) out.push(s.box.slice());
  return { bars: out, width, text: t };
}

module.exports = { GLYPHS_01, RIGID, glyphStrokes, glyphShapes, barShape, textBoxes, textBars, cellW, strokeW, gapW };
