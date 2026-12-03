// Verify forma-3d is pinned (exact devDependency) and usable headless on this
// machine: CLI version, one strict eval to a GLB, and the MCP stdio handshake
// (initialize + tools/list) with 100% JSON-RPC stdout purity (TOOL-01).
// Exit codes: 0 all hold, 1 a check failed, 2 harness error.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const process = require('node:process');
const { spawn, spawnSync } = require('node:child_process');

const PIN = '0.4.2';
const TOOLS = ['eval', 'inspect', 'tx', 'export'];
const CLI = path.join('node_modules', 'forma-3d', 'bin', 'forma.mjs');
const MCP = path.join('node_modules', 'forma-3d', 'bin', 'forma-mcp.mjs');

function cliCheck() {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  const pinned = (pkg.devDependencies || {})['forma-3d'] === PIN && !(pkg.dependencies || {})['forma-3d'];
  const version = spawnSync(process.execPath, [CLI, '--version'], { encoding: 'utf8', shell: false });
  const versionOut = (version.stdout || '').trim();
  const versionOk = version.status === 0 && new RegExp(`^forma ${PIN.replace(/\./g, '\\.')}`).test(versionOut);

  const tmpGlb = path.join(os.tmpdir(), `forma-selftest-${Date.now()}.glb`);
  const evalRes = spawnSync(process.execPath, [CLI, 'eval', '--strict', '--json', '--out', tmpGlb, '-'], {
    encoding: 'utf8', shell: false, input: 'box(2,2,2,z0=0)\n',
  });
  let evalJson = null;
  try { evalJson = JSON.parse((evalRes.stdout || '').trim().split(/\r?\n/).pop()); } catch {}
  const glbBytes = fs.existsSync(tmpGlb) ? fs.statSync(tmpGlb).size : 0;
  try { fs.rmSync(tmpGlb, { force: true }); } catch {}
  const evalOk = evalRes.status === 0 && evalJson && evalJson.ok === true && glbBytes > 0;
  return {
    ok: pinned && versionOk && evalOk,
    forma: { version: versionOut, pinned },
    cli: { exit: evalRes.status, glbBytes, ok: evalJson?.ok === true },
  };
}

function mcpCheck(timeoutMs = 15000) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [MCP], { stdio: ['pipe', 'pipe', 'pipe'], shell: false });
    let buf = '';
    const lines = [];
    const impure = [];
    let done = false;
    const finish = (result) => {
      if (done) return;
      done = true;
      try { child.kill(); } catch {}
      resolve(result);
    };
    const timer = setTimeout(() => finish({ tools: [], stdoutPure: lines.length > 0 && impure.length === 0, error: `timeout after ${timeoutMs} ms`, lines }), timeoutMs);
    child.on('error', (e) => { clearTimeout(timer); finish({ tools: [], stdoutPure: false, error: String(e.message || e), lines }); });
    child.stdout.on('data', (d) => {
      buf += d.toString('utf8');
      let i;
      while ((i = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line) continue;
        lines.push(line);
        let obj = null;
        try { obj = JSON.parse(line); } catch { impure.push(line); continue; }
        if (!obj || obj.jsonrpc !== '2.0') { impure.push(line); continue; }
        if (obj.id === 1) {
          child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
          child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) + '\n');
        } else if (obj.id === 2) {
          clearTimeout(timer);
          const tools = (obj.result?.tools || []).map((t) => t.name).sort();
          finish({ tools, stdoutPure: impure.length === 0, lines });
        }
      }
    });
    child.stdin.write(JSON.stringify({
      jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'cyber-ampunk-check', version: '1' } },
    }) + '\n');
  });
}

(async () => {
  const cliRes = cliCheck();
  const mcp = await mcpCheck();
  const toolsOk = TOOLS.every((t) => mcp.tools.includes(t)) && mcp.tools.length === TOOLS.length;
  const ok = cliRes.ok && toolsOk && mcp.stdoutPure === true;
  if (!ok) {
    console.error(JSON.stringify({ cli: cliRes, mcp: { tools: mcp.tools, stdoutPure: mcp.stdoutPure, error: mcp.error } }));
  }
  console.log(JSON.stringify({
    ok,
    verdict: ok ? 'PASS' : 'FAIL',
    forma: cliRes.forma,
    cli: cliRes.cli,
    mcp: { tools: mcp.tools, stdoutPure: mcp.stdoutPure, lines: mcp.lines?.length ?? 0 },
  }));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
