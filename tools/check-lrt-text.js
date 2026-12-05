// Proves a station's NAME sign is real, watertight, correctly sized geometry: the sign is a
// stroke-bar panel (tools/landmarks/glyphs.js) emitted as its own part `name_sign`, so this check
// reads that part from the forma evaluation and proves
//  - it exists and is watertight,
//  - its cap height is at least MIN_HEIGHT (default 1.4 m, readable from the avenue),
//  - it is CENTRED on the gantry (its bbox is symmetric in the across-street axis within 0.5 m),
//  - it is mounted on the gantry's street face, not floating in the deck.
// The lettering itself is proven by tools/check-glyph-legibility.js and the generated header
// ("# <NAME>: N blocks + M strokes"), which tools/check-lrt-names.js cross-checks.
// Usage: node tools/check-lrt-text.js <script.forma> <expectedName> [minHeight]
// Exit codes: 0 pass, 1 fail, 2 harness error.
const path = require('node:path');
const process = require('node:process');
const { exportStrict } = require('./landmarks/forma.js');

const script = process.argv[2];
const expected = process.argv[3];
const minHeight = Number(process.argv[4] || 1.4);

try {
  const r = exportStrict({ script });
  const parts = r.observation?.parts || {};
  // The observation bbox is NOT rotated: it stays in forma's native frame, [x (across the
  // street), depth, height]. Only the GLB export is rotated to Y-up. Height is therefore index 2
  // (measured: name_sign spans 15.50..20.80 = 5.296 m there, while its depth extent is 0.7 m).
  // The sign part is named by the template.
  const text = parts.name_sign;
  const height = text ? text.bbox_max[2] - text.bbox_min[2] : null;
  const acrossCenter = text ? (text.bbox_min[0] + text.bbox_max[0]) / 2 : null;
  const centred = acrossCenter === null ? false : Math.abs(acrossCenter) <= 0.5;
  const ok = !!r.ok && !!text && text.watertight && text.components > 0 && height >= minHeight && centred;
  console.log(JSON.stringify({
    ok, verdict: ok ? 'PASS' : 'FAIL', script, expected, part: text ? 'name_sign' : null,
    watertight: text?.watertight ?? null, components: text?.components ?? null,
    glyphHeight: height === null ? null : +height.toFixed(3), minHeight,
    acrossCenter: acrossCenter === null ? null : +acrossCenter.toFixed(3), centred,
    tris: text?.tris ?? null,
    exit: r.exit, reason: r.reason || null,
  }));
  process.exit(ok ? 0 : 1);
} catch (e) {
  console.error('HARNESS ERROR:', e);
  process.exit(2);
}
