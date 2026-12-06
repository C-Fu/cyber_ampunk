// Guard the city-collision-proxy builder against an EMPTY collider list in the
// DEPLOYED overlay bundle (Phase 16, 16-04). Patches ONLY
// mods/ampang/overlay/assets/index-BF0aHqAk.js — never the capture
// (captures/live/) and never the orphan root copy
// mods/ampang/overlay/index-BF0aHqAk.js (frozen, never deployed).
//
// The bug: the bundle's GX() (the "city-collision-proxy" builder) does
// `const i=QD(e,!1)` where QD is THREE.BufferGeometryUtils.mergeGeometries —
// which dereferences `r[0].index` and CRASHES ("Cannot read properties of
// undefined (reading 'index')") when the geometry list is empty. Metro/Ampang
// never hit this (their worlds always carry thousands of buildings/fillers/
// props colliders), but the Phase 16 empty-lot putrajaya_test world
// legitimately ships zero colliders (buildings/fillers are Phase 17), so the
// scene boot dies and the world LINK FAILEDs.
//
// The fix is the minimal correctness guard, NOT content: when the collider
// list produced no boxes, GX now returns `null` — the exact value the bundle
// itself already uses and handles for every non-cityApi world
// (`m=f?GX(...):null`; downstream `m&&r.add(m)` and `city:m??d` are both
// null-safe). An empty collider set therefore yields "no collision proxy",
// which is the true state of an empty lot. No fake geometry, no visible
// change; when Phase 17 lands buildings/fillers the guard is simply inert.
//
// Guarded like tools/patch-worlds.js (patch-train-animator.js precedent):
// the full OLD anchor must occur exactly once, MARK must be absent before
// apply, and every write is parse-checked with `node --check` before it
// lands. The splice text does not touch the patch-worlds.js anchors (OLD_RM/
// MARK are disjoint strings), so the two splices compose.
// Usage: node tools/patch-empty-colliders.js [--check|--revert] [--bundle <path>]
//   (default applies the splice; --check reports patched/unpatched;
//    --revert restores the exact OLD text; --bundle is a test seam).
// Exit codes: 0 ok, 1 refusal/failure verdict, 2 harness error.
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const crypto = require('node:crypto');

const BUNDLE = 'mods/ampang/overlay/assets/index-BF0aHqAk.js';
// GX's merge call: `e` is the array of collider box geometries accumulated by
// the loop immediately above; unique in the bundle (verified 16-04).
const OLD = 'const i=QD(e,!1);';
const NEW = 'if(!e.length)return null;const i=QD(e,!1);';
const MARK = 'if(!e.length)return null;const i=QD(';

function count(haystack, needle) {
  let n = 0;
  let i = 0;
  while ((i = haystack.indexOf(needle, i)) >= 0) { n++; i += needle.length; }
  return n;
}

function parseOk(content, bundlePath) {
  const tmp = path.join(path.dirname(bundlePath), '.patch-empty-colliders-check.mjs');
  fs.writeFileSync(tmp, content, 'utf8');
  try {
    const r = cp.spawnSync(process.execPath, ['--check', tmp], { encoding: 'utf8' });
    return r.status === 0;
  } finally {
    try { fs.unlinkSync(tmp); } catch {}
  }
}

function sha256(content) {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

function bundlePath() {
  const idx = process.argv.indexOf('--bundle');
  if (idx >= 0) {
    const v = process.argv[idx + 1];
    if (!v || v.startsWith('--')) throw new Error('--bundle requires a path value');
    return v;
  }
  return BUNDLE;
}

function main() {
  const target = bundlePath();
  const mode = process.argv.includes('--revert') ? 'revert'
    : process.argv.includes('--check') ? 'check' : 'apply';
  if (!fs.existsSync(target)) {
    console.log(JSON.stringify({ ok: false, verdict: 'FAIL', error: `bundle missing: ${target}` }));
    process.exitCode = 1;
    return;
  }
  const content = fs.readFileSync(target, 'utf8');
  const patched = count(content, MARK) > 0;
  const anchorCount = count(content, OLD);
  const spliceCount = count(content, NEW);

  if (mode === 'check') {
    console.log(JSON.stringify({
      ok: true, bundle: target, patched, spliceCount,
      anchorCount, sha256: sha256(content),
      verdict: patched ? 'PATCHED' : 'UNPATCHED',
    }));
    return;
  }

  if (mode === 'revert') {
    if (spliceCount !== 1) {
      console.log(JSON.stringify({ ok: false, verdict: 'FAIL', error: `splice text (NEW) occurs ${spliceCount} times, expected exactly 1; refusing to revert by hand-edited guess` }));
      process.exitCode = 1;
      return;
    }
    const shaBefore = sha256(content);
    const next = content.replace(NEW, OLD);
    if (!parseOk(next, target)) {
      console.log(JSON.stringify({ ok: false, verdict: 'FAIL', error: 'reverted bundle fails node --check; not writing' }));
      process.exitCode = 1;
      return;
    }
    fs.writeFileSync(target, next, 'utf8');
    console.log(JSON.stringify({ ok: true, bundle: target, reverted: true, parses: true, sha256Before: shaBefore, sha256After: sha256(next) }));
    return;
  }

  // apply
  if (patched && spliceCount === 1 && anchorCount === 0 && parseOk(content, target)) {
    console.log(JSON.stringify({ ok: true, bundle: target, alreadyPatched: true, parses: true, sha256Before: sha256(content), sha256After: sha256(content) }));
    return;
  }
  if (anchorCount !== 1 || count(content, MARK) !== 0) {
    console.log(JSON.stringify({ ok: false, verdict: 'FAIL', error: `refusal (ok:false): anchor OLD occurs ${anchorCount} times and MARK ${MARK} occurs ${count(content, MARK)} times, expected anchor 1 and MARK 0; refusing to splice` }));
    process.exitCode = 1;
    return;
  }
  const shaBefore = sha256(content);
  const next = content.replace(OLD, NEW);
  if (!parseOk(next, target)) {
    console.log(JSON.stringify({ ok: false, verdict: 'FAIL', error: 'spliced bundle fails node --check; not writing' }));
    process.exitCode = 1;
    return;
  }
  fs.writeFileSync(target, next, 'utf8');
  console.log(JSON.stringify({ ok: true, applied: true, bundle: target, sha256Before: shaBefore, sha256After: sha256(next), anchor: 1, anchorCount: 1, parses: true }));
}

if (require.main === module) {
  try { main(); } catch (e) { console.error('HARNESS ERROR:', e); process.exitCode = 2; }
}
module.exports = { BUNDLE, OLD, NEW, MARK, count };
