// Optional glTF conformance gate (TOOL-04, D-04). `gltf-validator` is NOT a required
// dependency: when it is not installed the gate reports `skipped (not installed)` and
// the build stays green. When it IS installed (or `--validator-bin` resolves) it runs
// in-process against the GLB bytes with an external-resource function that resolves to
// empty bytes — nothing is ever fetched from the network or disk (T-12-12).
//
// Status enum (exhaustive):
//   'skipped (not installed)'  → module/CLI absent — never an error
//   'ok'                       → numErrors === 0
//   'errors'                   → numErrors > 0 (printed messages, capped)
//   'error'                    → the validator itself crashed — DOES fail the verb
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SKIPPED = 'skipped (not installed)';
const MAX_MESSAGES = 25;

function resolveValidator(validatorBin) {
  if (validatorBin) {
    // A loader shim (a .js module path) is `require`d like the npm module; any other
    // executable is spawned with the GLB path. Neither case fetches anything.
    if (!fs.existsSync(validatorBin)) return null;
    const shim = /\.(cjs|js|mjs)$/.test(validatorBin) || fs.statSync(validatorBin).isDirectory();
    return { kind: shim ? 'module' : 'binary', path: validatorBin };
  }
  try {
    const mod = require.resolve('gltf-validator', { paths: [process.cwd(), __dirname] });
    return { kind: 'module', path: mod };
  } catch {
    return null;
  }
}

function summarize(report) {
  const issues = report.issues || {};
  const pick = (list) => (list || []).slice(0, MAX_MESSAGES).map((m) => ({
    code: m.code,
    message: m.message,
    severity: m.severity,
    pointer: m.pointer || null,
  }));
  return {
    errors: issues.numErrors || 0,
    warnings: issues.numWarnings || 0,
    infos: issues.numInfos || 0,
    hints: issues.numHints || 0,
    messages: pick([...(issues.messages || [])].filter((m) => m.severity === 0)),
  };
}

async function runValidator(glbPath, { validatorBin } = {}) {
  const found = resolveValidator(validatorBin);
  if (!found) return { status: SKIPPED, reason: validatorBin ? `--validator-bin not found: ${validatorBin}` : 'gltf-validator is not installed' };
  try {
    const bytes = new Uint8Array(fs.readFileSync(glbPath));
    if (found.kind === 'binary') {
      const r = spawnSync(found.path, [glbPath, '--stdout'], { encoding: 'utf8' });
      if (r.status !== 0) return { status: 'error', reason: `validator exited ${r.status}`, stderr: String(r.stderr || '').slice(-1000) };
      const report = JSON.parse(String(r.stdout || '{}'));
      const s = summarize(report);
      return { status: s.errors > 0 ? 'errors' : 'ok', ...s, tool: 'gltf-validator (binary)' };
    }
    const validator = require(found.path);
    const report = await validator.validateBytes(bytes, {
      uri: path.basename(glbPath),
      // No external fetches: every URI flushes to empty bytes.
      externalResourceFunction: () => Promise.resolve(new Uint8Array(0)),
      maxIssues: 100,
    });
    const s = summarize(report);
    return { status: s.errors > 0 ? 'errors' : 'ok', ...s, tool: `gltf-validator ${report.validatorVersion || ''}`.trim() };
  } catch (e) {
    return { status: 'error', reason: String(e && e.message ? e.message : e), glb: path.resolve(glbPath) };
  }
}

module.exports = { runValidator, resolveValidator, SKIPPED };
