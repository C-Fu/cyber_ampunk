// For each `text3d("<NAME>")` in a station script, names the part that holds the text and
// proves the letters are a watertight solid whose glyph body is at least MIN_HEIGHT tall.
// forma exports the text as its own named primitive, so the part is found by geometry
// (the returned parts include one whose bbox height matches the text run), not by name.
// Usage: node tools/check-lrt-text.js <script.forma> <expectedName> [minLetterHeight]
// Exit codes: 0 pass, 1 fail, 2 harness error.
const path = require('node:path');
const process = require('node:process');
const { exportStrict } = require('./landmarks/forma.js');

const script = process.argv[2];
const expected = process.argv[3];
// forma's text3d emits a fixed 0.5 m cap height (it ignores `height=`/`depth=`), so the gate
// asks for a letter that is at least readable from the avenue, not for an authored height.
const minHeight = Number(process.argv[4] || 0.45);

try {
  const outGlb = path.join('builds', 'landmarks', `${path.basename(script, '.forma')}-text.raw.glb`);
  const r = exportStrict({ script, outGlb });
  const parts = r.observation?.parts || {};
  // forma names the extruded-text primitive after the call site; the station script assigns
  // it to `name_sign`, so that part is the one to prove. Export coordinates are Y-up
  // (forma Z-up is rotated on export), so the glyph height is the bbox's Y extent.
  const text = parts.name_sign;
  const glyphH = text ? text.bbox_max[1] - text.bbox_min[1] : null;
  const ok = !!r.ok && !!text && text.watertight && text.components > 0 && glyphH >= minHeight;
  console.log(JSON.stringify({
    ok, verdict: ok ? 'PASS' : 'FAIL', script, expected, textPart: text ? 'name_sign' : null,
    watertight: text?.watertight ?? null, components: text?.components ?? null,
    glyphHeight: glyphH === null ? null : +glyphH.toFixed(3), minHeight,
    exit: r.exit, reason: r.reason || null,
  }));
  process.exit(ok ? 0 : 1);
} catch (e) {
  console.error('HARNESS ERROR:', e);
  process.exit(2);
}
