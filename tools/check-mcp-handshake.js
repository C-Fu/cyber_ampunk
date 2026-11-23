// MCP handshake check: spawn the server, run initialize → initialized → tools/list
// over stdio, assert the 7 table-stakes tools come back, assert stdout purity.
const { spawn } = require('node:child_process');
const process = require('node:process');

const server = spawn(process.execPath, ['mcp/server.js'], { cwd: process.cwd(), stdio: ['pipe', 'pipe', 'pipe'] });

const stdoutLines = [];
let buffer = '';
let step = 0;
let failures = 0;

function send(obj) {
  server.stdin.write(JSON.stringify(obj) + '\n');
}

function nextId() { return step; }

function check(name, cond) {
  console.log(cond ? `✓ ${name}` : `✗ ${name}`);
  if (!cond) failures++;
}

server.stdout.on('data', (d) => {
  buffer += d;
  let idx;
  while ((idx = buffer.indexOf('\n')) !== -1) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;
    stdoutLines.push(line);
    try {
      const msg = JSON.parse(line);
      if (msg.id === 0) {
        check('initialize responds with serverInfo + capabilities', !!(msg.result && msg.result.serverInfo && msg.result.capabilities));
        send({ jsonrpc: '2.0', method: 'notifications/initialized' });
        step = 1;
        send({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
      } else if (msg.id === 1) {
        const tools = (msg.result && msg.result.tools) || [];
        check(`tools/list returns 7 tools (got ${tools.length})`, tools.length === 7);
        const names = tools.map((t) => t.name).sort();
        const expected = ['get_asset_info', 'get_modding_guide', 'list_assets', 'pack_deploy', 'read_extracted_data', 'validate_data', 'verify_boot'].sort();
        check('tool names match the 7 table-stakes tools', JSON.stringify(names) === JSON.stringify(expected));
        finish();
      }
    } catch {
      check('stdout line parses as JSON-RPC', false);
    }
  }
});

server.stderr.on('data', (d) => process.stderr.write('[server] ' + d));

let done = false;
function finish() {
  if (done) return;
  done = true;
  // stdout purity: every captured line must have parsed (checked inline) and be JSON-RPC.
  let pure = 0;
  for (const line of stdoutLines) {
    try {
      const m = JSON.parse(line);
      if (m.jsonrpc === '2.0') pure++;
    } catch {}
  }
  check(`stdout purity: ${pure}/${stdoutLines.length} lines are JSON-RPC`, pure === stdoutLines.length && stdoutLines.length >= 2);
  server.kill();
  console.log(failures === 0 ? 'MCP HANDSHAKE PASS' : `MCP HANDSHAKE FAIL (${failures})`);
  process.exit(failures === 0 ? 0 : 1);
}

send({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'handshake-check', version: '0.0.1' } } });
setTimeout(() => { if (!done) { console.log('TIMEOUT'); server.kill(); process.exit(1); } }, 15000);
