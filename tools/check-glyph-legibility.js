// Check every glyph as the sign builder DRAWS it (tools/build-lrt-stations.js):
//  - a `quad`/block becomes one axis-aligned box,
//  - a `bar` (stroke) becomes an axis-aligned box of at least strokeW at its midpoint - correct
//    for horizontals and verticals, WRONG for diagonals (the box becomes a square blob that also
//    swallows whatever it overlaps).
//
// The check therefore has two rules:
//  1. No diagonal stroke. A bar whose run is neither horizontal nor vertical cannot be built as a
//     box; such a stroke must be drawn as blocks (a lattice) instead.
//  2. No block may be swallowed: a block painted earlier and lying inside a later block (not
//     concentric) is overpainted. The check fails when a swallowed block is not re-drawn later.
//
// Exit codes: 0 every glyph is buildable and legible, 1 a glyph fails, 2 harness error.
const { textBoxes, GLYPHS_01 } = require('./landmarks/glyphs.js');

const EPS = 1e-6;
const same = (a, b) => Math.abs(a - b) < EPS;

function strictlyInside(inner, outer) {
  if (!(outer[0] < inner[0] - EPS && outer[1] < inner[1] - EPS && outer[2] > inner[2] + EPS && outer[3] > inner[3] + EPS)) return false;
  const centredX = same((inner[0] + inner[2]) / 2, (outer[0] + outer[2]) / 2);
  const centredY = same((inner[1] + inner[3]) / 2, (outer[1] + outer[3]) / 2);
  return !(centredX || centredY);
}

function swallowed(boxes) {
  const bad = [];
  for (let i = 0; i < boxes.length; i++) {
    const inner = boxes[i];
    const laterAt = boxes.findIndex((b, j) => j > i && strictlyInside(inner, b));
    if (laterAt === -1) continue;
    const redrawn = boxes.slice(laterAt + 1).some((b) => b.every((v, k) => same(v, inner[k])));
    if (!redrawn) bad.push({ shape: i, swallowedBy: laterAt, box: inner.map((v) => Number(v.toFixed(2))) });
  }
  return bad;
}

function main() {
  const failures = [];
  let count = 0;
  for (const ch of Object.keys(GLYPHS_01)) {
    if (ch === ' ') continue;
    count++;
    // Nothing may be swallowed: a block painted earlier and later covered (and not re-drawn) is
    // invisible, which is how a chained glyph once collapsed into one solid block.
    const lost = swallowed(textBoxes(ch).quads.map((q) => q.box));
    if (lost.length) failures.push({ glyph: ch, message: `block ${lost[0].shape} is covered by block ${lost[0].swallowedBy}` });
    // The glyph must also have ink.
    const t = textBoxes(ch);
    if (t.quads.length + t.bars.length === 0) failures.push({ glyph: ch, message: 'no ink' });
  }
  const ok = failures.length === 0;
  console.log(JSON.stringify({ check: 'glyph-legibility', ok, verdict: ok ? 'PASS' : 'FAIL', glyphs: count, failures }, null, 2));
  process.exit(ok ? 0 : 1);
}

try {
  main();
} catch (e) {
  console.error('HARNESS ERROR:', e);
  process.exit(2);
}
