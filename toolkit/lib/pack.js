// toolkit pack: pre-deploy check + manifest for a mod directory (CLI-03).
// Validates mod.json, walks overlay/, checks path safety, validates known data
// files against schemas. Copies nothing.
const fs = require('node:fs');
const path = require('node:path');
const { walkFiles } = require('./deploy.js');
const { validate } = require('./validate.js');

function pack(modDir) {
  if (!fs.existsSync(modDir)) return { ok: false, error: `mod dir not found: ${modDir}` };
  const modJsonPath = path.join(modDir, 'mod.json');
  if (!fs.existsSync(modJsonPath)) {
    return { ok: false, error: `mod.json not found in ${modDir}` };
  }
  let mod;
  try {
    mod = JSON.parse(fs.readFileSync(modJsonPath, 'utf8'));
  } catch (e) {
    return { ok: false, error: `invalid mod.json: ${e.message}` };
  }
  const overlayDir = path.join(modDir, 'overlay');
  if (!fs.existsSync(overlayDir)) {
    return { ok: false, error: `no overlay/ directory in ${modDir}` };
  }
  const files = [];
  const issues = [];
  for (const f of walkFiles(overlayDir, overlayDir, [])) {
    if (path.isAbsolute(f.rel) || f.rel.split('/').includes('..')) {
      return { ok: false, error: `unsafe overlay path: ${f.rel}` };
    }
    files.push({ path: f.rel, bytes: fs.statSync(f.full).size });
    const base = path.basename(f.rel);
    if (base === 'map.json' || base === 'kit.json') {
      const v = validate(f.full);
      if (!v.ok) issues.push(...(v.issues || [{ path: f.rel, message: v.error }]));
    }
  }
  if (files.length === 0) {
    return { ok: false, error: 'overlay/ is empty — nothing to pack' };
  }
  if (issues.length) {
    return { ok: false, mod, files, error: `${issues.length} schema issue(s) in overlay data files`, issues };
  }
  // LANDMARK-06 at pack time: the overlay's OWN landmark names must resolve through the same
  // four-way rule the build gate uses (assets ↔ kit towers ↔ glb nodes ↔ _MATID ↔ placement).
  // A mod with no landmark data packs as before.
  const { resolveLandmarks } = require('../../tools/check-landmarks.js');
  let landmarks = null;
  try {
    landmarks = resolveLandmarks({ modDir });
  } catch (e) {
    return { ok: false, mod, files, error: `landmark resolution crashed: ${e.message}`, failures: [{ check: 'crash', message: e.message }] };
  }
  if (landmarks && !landmarks.ok) {
    return { ok: false, mod, files, error: 'landmark name resolution failed', failures: landmarks.failures };
  }
  return {
    ok: true,
    mod,
    files,
    landmarkRows: landmarks ? landmarks.landmarks.length : 0,
    validated: files.filter((f) => ['map.json', 'kit.json'].includes(path.basename(f.path))).map((f) => f.path),
  };
}

module.exports = { pack };
