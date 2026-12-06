// Splice the three-world Rm routing into the DEPLOYED overlay bundle
// (Phase 16, Shape B). Patches ONLY
// mods/ampang/overlay/assets/index-BF0aHqAk.js — never the capture
// (captures/live/) and never the orphan root copy
// mods/ampang/overlay/index-BF0aHqAk.js (frozen `const Rm="/maps/metro/"`,
// never deployed; data-entry pins /assets/index-BF0aHqAk.js).
// The splice replaces the full counted OLD_RM ternary with NEW_RM, which
// adds ?map=putrajaya_test -> /maps/putrajaya_test/ ahead of the existing
// ampang/metro branches (semantics recorded in 16-SPIKE-RECORD.md).
// Guarded like tools/patch-train-animator.js: the full OLD_RM anchor must
// occur exactly once (the substring get("map")==="ampang" occurs 3x and is
// NEVER the anchor), MARK must be absent before apply, and every write is
// parse-checked with `node --check` before it lands.
// Usage: node tools/patch-worlds.js [--check|--revert] [--bundle <path>]
//   (default applies the splice; --check reports patched/unpatched;
//    --revert restores the exact OLD_RM text; --bundle is a test seam).
// Exit codes: 0 ok, 1 refusal/failure verdict, 2 harness error.
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const crypto = require('node:crypto');

const BUNDLE = 'mods/ampang/overlay/assets/index-BF0aHqAk.js';
const OLD_RM = 'const Rm=(typeof location!=="undefined"&&new URLSearchParams(location.search).get("map")==="ampang")?"/maps/ampang/":"/maps/metro/",cB=2';
const NEW_RM = 'const Rm=(typeof location!=="undefined"&&new URLSearchParams(location.search).get("map")==="putrajaya_test")?"/maps/putrajaya_test/":(typeof location!=="undefined"&&new URLSearchParams(location.search).get("map")==="ampang")?"/maps/ampang/":"/maps/metro/",cB=2';
const MARK = '/maps/putrajaya_test/';

function count(haystack, needle) {
  let n = 0;
  let i = 0;
  while ((i = haystack.indexOf(needle, i)) >= 0) { n++; i += needle.length; }
  return n;
}

function parseOk(content, bundlePath) {
  const tmp = path.join(path.dirname(bundlePath), '.patch-worlds-check.mjs');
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
  const anchorCount = count(content, OLD_RM);
  const spliceCount = count(content, NEW_RM);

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
      console.log(JSON.stringify({ ok: false, verdict: 'FAIL', error: `splice text (NEW_RM) occurs ${spliceCount} times, expected exactly 1; refusing to revert by hand-edited guess` }));
      process.exitCode = 1;
      return;
    }
    const shaBefore = sha256(content);
    const next = content.replace(NEW_RM, OLD_RM);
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
    console.log(JSON.stringify({ ok: false, verdict: 'FAIL', error: `refusal (ok:false): anchor OLD_RM occurs ${anchorCount} times and MARK ${MARK} occurs ${count(content, MARK)} times, expected anchor 1 and MARK 0; refusing to splice` }));
    process.exitCode = 1;
    return;
  }
  const shaBefore = sha256(content);
  const next = content.replace(OLD_RM, NEW_RM);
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
module.exports = { BUNDLE, OLD_RM, NEW_RM, MARK, count };
