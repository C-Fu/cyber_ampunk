// Check every glyph as the sign builder DRAWS it (tools/build-lrt-stations.js):
//  - a `quad`/block becomes one axis-aligned box,
//  - a `bar` (stroke) becomes an axis-aligned box of at least strokeW at its midpoint - correct
//    for horizontals and verticals, WRONG for diagonals (the box becomes a square blob that also
//    swallows whatever it overlaps). The builder therefore steps a diagonal as a stair of small
//    boxes, all of which lie inside that bbox - so testing every stroke by its bbox is sound
//    for "buried" (a stair cannot stick out of its own bbox).
//
// The builder paints every BLOCK first and every STROKE after it. The check has two rules:
//  1. No shape is SWALLOWED: one lying strictly inside a LATER shape (not concentric) is
//     overpainted, unless an identical shape is painted again after it. This covers the
//     historic defect - a diagonal's bbox covering the blocks/strokes before it, which turned
//     an M and an N into solid blocks.
//  2. No STROKE is invisible ink (WR-03 - strokes used to be excluded from every check): a
//     stroke lying strictly inside a block painted BEFORE it adds nothing, because the block
//     already fills that area.
// The gate also COUNTS blocks and strokes per glyph, so a font edit cannot drop them silently.
//
// Exit codes: 0 every glyph is buildable and legible, 1 a glyph fails, 2 harness error.
const { textBoxes, textBars, GLYPHS_01 } = require('./landmarks/glyphs.js');

const EPS = 1e-6;
const same = (a, b) => Math.abs(a - b) < EPS;

function strictlyInside(inner, outer) {
  if (!(outer[0] < inner[0] - EPS && outer[1] < inner[1] - EPS && outer[2] > inner[2] + EPS && outer[3] > inner[3] + EPS)) return false;
  const centredX = same((inner[0] + inner[2]) / 2, (outer[0] + outer[2]) / 2);
  const centredY = same((inner[1] + inner[3]) / 2, (outer[1] + outer[3]) / 2);
  return !(centredX || centredY);
}

// Shapes that lie strictly inside a LATER shape and are not painted again after it.
// `shape` / `swallowedBy` are indices into the given list.
function swallowed(boxes) {
  const bad = [];
  for (let i = 0; i < boxes.length; i++) {
    const inner = boxes[i];
    const laterAt = boxes.findIndex((b, j) => j > i && strictlyInside(inner, b));
    if (laterAt === -1) continue;
    const redrawn = boxes.slice(laterAt + 1).some((b) => b.every((v, k) => same(v, inner[k])));
    if (!redrawn) bad.push({ shape: i, swallowedBy: laterAt });
  }
  return bad;
}

const round = (b) => b.map((v) => Number(v.toFixed(2)));
const nameOf = (i, nBlocks) => (i < nBlocks ? `block ${i}` : `stroke ${i - nBlocks}`);

function main() {
  const failures = [];
  const counts = [];
  let blocks = 0;
  let strokes = 0;
  for (const ch of Object.keys(GLYPHS_01)) {
    if (ch === ' ') continue;
    const t = textBoxes(ch);
    const nBlocks = t.quads.length;
    const nStrokes = t.bars.length;
    blocks += nBlocks;
    strokes += nStrokes;
    counts.push({ glyph: ch, blocks: nBlocks, strokes: nStrokes });

    // The whole painted sequence: every block's box, then every stroke's box.
    const painted = textBars(ch).bars;
    if (painted.length !== nBlocks + nStrokes) {
      failures.push({ glyph: ch, message: `painted sequence has ${painted.length} boxes for ${nBlocks} blocks + ${nStrokes} strokes` });
      continue;
    }
    const invisible = new Set();
    for (const l of swallowed(painted)) {
      invisible.add(l.shape);
      failures.push({ glyph: ch, message: `${nameOf(l.shape, nBlocks)} is covered by later ${nameOf(l.swallowedBy, nBlocks)}` });
    }
    t.bars.forEach((bar, i) => {
      const host = t.quads.findIndex((q) => strictlyInside(bar.box, q.box));
      if (host !== -1) {
        invisible.add(nBlocks + i);
        failures.push({ glyph: ch, message: `stroke ${i} lies inside block ${host} (${round(bar.box)} in ${round(t.quads[host].box)}): it adds nothing` });
      }
    });
    // The glyph must have ink that is actually visible.
    if (!nBlocks && !nStrokes) failures.push({ glyph: ch, message: 'no ink' });
    else if (invisible.size >= nBlocks + nStrokes) failures.push({ glyph: ch, message: 'no visible ink: every shape is swallowed or buried' });
  }
  // UI-review regressions: A must be apex+legs+crossbar BARS (the old block/
  // cut ladder read as a solid "8/B"); N's diagonal must run top-left ->
  // bottom-right with no stray top bar (the old "/" read as Cyrillic И).
  const aItems = GLYPHS_01.A || [];
  if (aItems.some(([kind]) => kind === 'block')) {
    failures.push({ glyph: 'A', message: 'contains a block (old ladder: reads as 8/B) — A must be bars only' });
  }
  const aApex = aItems.some(([, x0, y0, x1, y1]) => y1 >= 0.99 && x1 > 0.3 && x1 < 0.65);
  const aFeet = aItems.some(([, x0, y0]) => y0 <= 0.01 && x0 < 0.2) && aItems.some(([, x0, y0]) => y0 <= 0.01 && x0 > 0.75);
  const aCrossbar = aItems.some(([, x0, y0, x1, y1]) => Math.abs(y0 - y1) < 1e-9 && y0 > 0.25 && y0 < 0.6 && x0 < 0.35 && x1 > 0.6);
  if (!aApex) failures.push({ glyph: 'A', message: 'no apex (no leg segment reaches the top centre)' });
  if (!aFeet) failures.push({ glyph: 'A', message: 'legs do not splay to both bottom corners' });
  if (!aCrossbar) failures.push({ glyph: 'A', message: 'no horizontal crossbar between the legs at mid height' });
  const nItems = GLYPHS_01.N || [];
  const nDiag = nItems.filter(([, x0, y0, x1, y1]) => x1 > x0 && y1 < y0);
  if (!nDiag.some(([, x0, y0, x1, y1]) => x0 < 0.3 && y0 > 0.8 && x1 > 0.7 && y1 < 0.2)) {
    failures.push({ glyph: 'N', message: 'diagonal does not run top-left -> bottom-right (expected \\ direction)' });
  }
  if (nItems.some(([, x0, y0, x1, y1]) => Math.abs(y0 - y1) < 1e-9 && y0 > 0.9 && x1 - x0 > 0.5)) {
    failures.push({ glyph: 'N', message: 'stray top bar present (the old reversed-diagonal defect)' });
  }
  const ok = failures.length === 0;
  console.log(JSON.stringify({
    check: 'glyph-legibility', ok, verdict: ok ? 'PASS' : 'FAIL', glyphs: counts.length,
    blocks, strokes, shapes: blocks + strokes,
    perGlyph: counts,
    failures,
  }, null, 2));
  process.exit(ok ? 0 : 1);
}

try {
  main();
} catch (e) {
  console.error('HARNESS ERROR:', e);
  process.exit(2);
}
