// toolkit deploy: copy the pristine capture into a generated build directory and
// apply a mod overlay on top (CLI-04). The capture is READ-ONLY in this flow.
const fs = require('node:fs');
const path = require('node:path');

const CAPTURE = 'captures/live';

function walkFiles(dir, base, acc) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walkFiles(full, base, acc);
    else if (e.isFile()) acc.push({ full, rel: path.relative(base, full).split(path.sep).join('/') });
  }
  return acc;
}

function applyOverlay(modDir, buildDir) {
  const overlayDir = path.join(modDir, 'overlay');
  if (!fs.existsSync(overlayDir)) {
    return { ok: false, error: `no overlay/ directory in ${modDir}` };
  }
  const applied = [];
  for (const f of walkFiles(overlayDir, overlayDir, [])) {
    if (f.rel.includes('..') || path.isAbsolute(f.rel)) {
      return { ok: false, error: `unsafe overlay path: ${f.rel}` };
    }
    const target = path.join(buildDir, f.rel);
    const resolved = path.resolve(target);
    if (!resolved.startsWith(path.resolve(buildDir) + path.sep)) {
      return { ok: false, error: `overlay path escapes build dir: ${f.rel}` };
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(f.full, target);
    applied.push(f.rel);
  }
  return { ok: true, applied };
}

function deploy(modDir, buildDir) {
  if (!fs.existsSync(modDir)) return { ok: false, error: `mod dir not found: ${modDir}` };
  if (!fs.existsSync(CAPTURE)) return { ok: false, error: `capture not found: ${CAPTURE}` };
  if (!fs.existsSync(path.join(modDir, 'mod.json'))) {
    return { ok: false, error: `mod.json not found in ${modDir}` };
  }
  fs.rmSync(buildDir, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(path.resolve(buildDir)), { recursive: true });
  fs.cpSync(CAPTURE, buildDir, { recursive: true });
  const result = applyOverlay(modDir, buildDir);
  if (!result.ok) return { ok: false, build: buildDir, error: result.error };
  return {
    ok: true,
    build: buildDir,
    copiedFiles: walkFiles(buildDir, buildDir, []).length,
    appliedFiles: result.applied,
  };
}

module.exports = { deploy, walkFiles };
