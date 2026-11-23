// toolkit doctor: workspace health report (CLI-07) — capture integrity (Phase 1
// baseline check), schema coverage, decoder presence, browser availability.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const REQUIRED_SCHEMAS = ['map', 'kit', 'missions', 'races', 'sigils', 'playlist', 'voice-manifest'];
const DECODERS = [
  'captures/live/libs/draco/draco_decoder.wasm',
  'captures/live/libs/basis/basis_transcoder.wasm',
  'captures/live/assets/draco_decoder-fzg4nYZr.js',
];
const BROWSERS = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];

function captureIntegrity() {
  try {
    const out = execFileSync('node', ['tools/check-capture.js'], { encoding: 'utf8', cwd: path.join(__dirname, '..', '..') });
    const checked = Number((out.match(/checked (\d+)/) || [])[1]);
    const matched = Number((out.match(/matched (\d+)/) || [])[1]);
    const unmutated = /RESULT: unmutated/.test(out);
    return { ok: unmutated, checked, matched };
  } catch (e) {
    return { ok: false, diverged: true, detail: String(e.stdout || e.message).split('\n').slice(0, 10) };
  }
}

function schemaCoverage() {
  const present = [];
  const missing = [];
  for (const name of REQUIRED_SCHEMAS) {
    const p = `schemas/${name}.schema.json`;
    if (fs.existsSync(p)) present.push(name);
    else missing.push(name);
  }
  return { ok: missing.length === 0, present, missing };
}

function decoders() {
  const found = DECODERS.filter((p) => fs.existsSync(p));
  return { ok: found.length === DECODERS.length, found, missing: DECODERS.filter((p) => !fs.existsSync(p)) };
}

function browsers() {
  const found = BROWSERS.filter((p) => fs.existsSync(p));
  return { ok: found.length > 0, found, missing: [] };
}

function doctor() {
  const report = {
    captureIntegrity: captureIntegrity(),
    schemaCoverage: schemaCoverage(),
    decoders: decoders(),
    browsers: browsers(),
    node: process.version,
  };
  report.ok = report.captureIntegrity.ok && report.schemaCoverage.ok && report.decoders.ok && report.browsers.ok;
  return report;
}

module.exports = { doctor };
