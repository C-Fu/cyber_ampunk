// toolkit/lib/proc.js: process-tree helpers shared by verify, the job server and
// their checks (the ONE tree-kill implementation).
const { execFileSync } = require('node:child_process');

// Terminate a child process AND its descendants (WR-05). On Windows
// `proc.kill()` terminates only the direct child, leaving Chrome's renderer/GPU
// children (or a spawned server / a bake's osmium grandchild) alive;
// `taskkill /T /F` walks the tree. Elsewhere SIGKILL on the child; callers never
// rely on grandchild cleanup.
function killTree(proc) {
  if (!proc) return;
  if (process.platform === 'win32' && proc.pid) {
    try { execFileSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore', timeout: 15000 }); } catch { /* already gone */ }
    return;
  }
  try { proc.kill('SIGKILL'); } catch { /* already gone */ }
}

module.exports = { killTree };
