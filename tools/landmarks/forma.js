// Spawn the pinned forma-3d engine (GPL-3.0 dev tool) in a CHILD PROCESS — this module
// never `require`s forma; it only imports its ESM entry (node_modules/forma-3d/lib/index.mjs,
// the same entry the pinned CLI uses) and drives `eval` / `exportBytes` through it. That keeps
// the GPL boundary at "executed library", and it is what makes ONE export per named part
// possible: the CLI only ever exports the last-assigned part, while the session keeps every
// root addressable (`exportBytes('glb', {part})`).
//
// Why per-part export matters (proved by builds/forma-parts.mjs and builds/forma-faces.js):
// forma's GLB writes one primitive per material name and every primitive carries the WHOLE
// mesh with a per-vertex face-material selector. Re-`mat()`-ing an accumulated part therefore
// cannot reach the kit's per-primitive row mapping in tools/landmarks/normalize.js - a merged
// station arrives as a single row. A script authored as one named root per kit row exports
// each row faithfully.
//
// Exit codes of the child: 0 ok, 3 strict invariant violation, other = forma error.
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const { spawnSync } = require('node:child_process');

const REPO = path.join(__dirname, '..', '..');
const CLI = path.join(REPO, 'node_modules', 'forma-3d', 'bin', 'forma.mjs');
const LIB = path.join(REPO, 'node_modules', 'forma-3d', 'lib', 'index.mjs');
// The runner is ESM (the forma lib is ESM-only); a tiny child script keeps this module CJS.
const RUNNER = path.join(__dirname, 'forma-run.mjs');

function lastJsonLine(stdout) {
  const lines = String(stdout || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i].startsWith('{')) {
      try { return JSON.parse(lines[i]); } catch { /* keep looking */ }
    }
  }
  return null;
}

// Run `eval --strict` on a Forma-Pipe script and write one GLB per requested PART.
//
//   exportStrict({ script, outGlb })            -> the last-assigned part to `outGlb`
//   exportStrict({ script, outByPart })         -> { [partName]: outPath } for named roots
//   exportStrict({ script, outGlb, parts })     -> named roots to `parts` paths
//
// Resolves with {ok, exit, reason?, observation, outGlb, outByPart, stdout, stderr}. A spawn
// failure throws (harness error, not a geometry verdict).
function exportStrict({ script, outGlb, outByPart = null, extraArgs = [] }) {
  if (!fs.existsSync(script)) throw new Error(`forma script not found: ${script}`);
  if (!fs.existsSync(LIB)) throw new Error(`forma lib not found: ${LIB} (run npm install)`);
  const parts = outByPart ? Object.keys(outByPart) : [];
  for (const p of parts) fs.mkdirSync(path.dirname(outByPart[p]), { recursive: true });
  if (outGlb) fs.mkdirSync(path.dirname(outGlb), { recursive: true });
  const args = [RUNNER, LIB, script, outGlb || '', JSON.stringify(outByPart || {}), ...extraArgs];
  const res = spawnSync(process.execPath, args, { encoding: 'utf8', shell: false, maxBuffer: 64 * 1024 * 1024 });
  if (res.error) throw res.error;
  const observation = lastJsonLine(res.stdout);
  const exit = res.status;
  const reason = exit === 0 ? null : exit === 3 ? 'strict-invariant' : 'forma-error';
  return {
    ok: exit === 0 && observation?.ok === true,
    exit,
    reason,
    observation,
    outGlb,
    outByPart,
    stdout: res.stdout || '',
    stderr: res.stderr || '',
  };
}

// Count distinct named parts in an observation; used by checks that want the part list.
function parts(observation) {
  return observation && observation.parts ? Object.keys(observation.parts) : [];
}

module.exports = { exportStrict, lastJsonLine, parts, CLI, LIB };
