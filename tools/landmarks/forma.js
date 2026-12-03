// Spawn the pinned forma-3d CLI (GPL-3.0 dev tool) as a CHILD PROCESS — this module
// never imports forma; it only executes node_modules/forma-3d/bin/forma.mjs and reads
// its JSON observation. That keeps the GPL boundary at "executed binary".
// Exit codes of the child: 0 ok, 3 strict invariant violation, other = forma error.
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const { spawnSync } = require('node:child_process');

const REPO = path.join(__dirname, '..', '..');
const CLI = path.join(REPO, 'node_modules', 'forma-3d', 'bin', 'forma.mjs');

function lastJsonLine(stdout) {
  const lines = String(stdout || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i].startsWith('{')) {
      try { return JSON.parse(lines[i]); } catch { /* keep looking */ }
    }
  }
  return null;
}

// Run `eval --strict --json` on a Forma-Pipe script. Resolves with
// {ok, exit, reason?, observation, outGlb, stdout, stderr}. A spawn failure throws
// (harness error, not a geometry verdict).
function exportStrict({ script, outGlb, extraArgs = [] }) {
  if (!fs.existsSync(script)) throw new Error(`forma script not found: ${script}`);
  if (!fs.existsSync(CLI)) throw new Error(`forma CLI not found: ${CLI} (run npm install)`);
  fs.mkdirSync(path.dirname(outGlb), { recursive: true });
  const args = [CLI, 'eval', '--strict', '--json', '--out', outGlb, ...extraArgs, script];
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
    stdout: res.stdout || '',
    stderr: res.stderr || '',
  };
}

// Count distinct named parts in an observation; used by checks that want the part list.
function parts(observation) {
  return observation && observation.parts ? Object.keys(observation.parts) : [];
}

module.exports = { exportStrict, lastJsonLine, parts, CLI };
