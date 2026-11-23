// MCP-05 full-loop walkthrough: drive the complete mod loop through MCP tools
// alone (list → validate → pack → deploy → verify), then audit stdout purity.
const { spawn } = require('node:child_process');
const process = require('node:process');

const server = spawn(process.execPath, ['mcp/server.js'], { stdio: ['pipe', 'pipe', 'pipe'] });
const stdoutLines = [];
let buffer = '';
let failures = 0;
const waiters = new Map();
let nextId = 1;

function send(method, params) {
  const id = nextId++;
  return new Promise((resolve) => {
    waiters.set(id, resolve);
    server.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
}

function callTool(name, args) {
  return send('tools/call', { name, arguments: args });
}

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
      if (msg.id !== undefined && waiters.has(msg.id)) {
        waiters.get(msg.id)(msg);
        waiters.delete(msg.id);
      }
    } catch {}
  }
});
server.stderr.on('data', () => {});

(async () => {
  await send('initialize', { protocolVersion: '2024-11-05' });

  // 1. tools/list — tool count audit
  const tl = await send('tools/list', {});
  check(`tool-count audit: ${tl.result.tools.length} tools (≤15)`, tl.result.tools.length <= 15);

  // 2. list_assets
  let r = await callTool('list_assets', { area: 'all' });
  let p = JSON.parse(r.result.content[0].text);
  check('list_assets returns capture + mods + schemas', p.ok === true && p.capture.length > 300 && p.mods.length > 0 && p.schemas.length === 7);

  // 3. validate_data on the test-mod overlay (the mod being deployed)
  r = await callTool('validate_data', { file: 'mods/test-mod/overlay/maps/metro/map.json' });
  p = JSON.parse(r.result.content[0].text);
  check('validate_data (test-mod overlay) ok', p.ok === true);

  // 4. pack_deploy
  r = await callTool('pack_deploy', { mod: 'mods/test-mod', build: 'builds/mcp-loop' });
  p = JSON.parse(r.result.content[0].text);
  check('pack_deploy ok with applied files', p.ok === true && p.deploy && p.deploy.appliedFiles.length > 0);

  // 5. verify_boot — the long step (~5-40s)
  console.log('· verify_boot running (fresh Chrome boot, may take ~40s)...');
  r = await callTool('verify_boot', { build: 'builds/mcp-loop' });
  p = JSON.parse(r.result.content[0].text);
  check('verify_boot returns structured PASS verdict', p.verdict === 'PASS' && p.markers.mapNameMatches === true && p.markers.metroLogPresent === true && r.result.isError === false);

  // 6. resources/read
  r = await send('resources/read', { uri: 'file://schemas/map.schema.json' });
  check('resources/read serves map schema', !!(r.result && r.result.contents && r.result.contents[0].text.includes('json-schema')));

  // 7. stdout purity audit (MCP-04)
  let pure = 0;
  for (const line of stdoutLines) {
    try { if (JSON.parse(line).jsonrpc === '2.0') pure++; } catch {}
  }
  check(`stdout purity: ${pure}/${stdoutLines.length} lines JSON-RPC`, pure === stdoutLines.length && stdoutLines.length >= 7);

  server.kill();
  console.log(failures === 0 ? 'MCP FULL LOOP PASS' : `MCP FULL LOOP FAIL (${failures})`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error('HARNESS ERROR:', e); server.kill(); process.exit(2); });

setTimeout(() => { console.log('TIMEOUT'); server.kill(); process.exit(1); }, 300000);
