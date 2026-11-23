// MCP tools check: exercise tools/call (CLI relay) + resources over stdio.
const { spawn } = require('node:child_process');
const process = require('node:process');
const fs = require('node:fs');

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

(async () => {
  await send('initialize', { protocolVersion: '2024-11-05' });

  // validate_data — positive
  let r = await send('tools/call', { name: 'validate_data', arguments: { file: 'captures/live/maps/metro/map.json' } });
  let payload = JSON.parse(r.result.content[0].text);
  check('validate_data (pristine map) relays ok:true', payload.ok === true && r.result.isError === false);

  // validate_data — negative
  r = await send('tools/call', { name: 'validate_data', arguments: { file: 'mods/test-broken/map.json' } });
  payload = JSON.parse(r.result.content[0].text);
  check('validate_data (broken mod) isError + field-level issues', r.result.isError === true && payload.ok === false && payload.issues.length >= 2);

  // get_asset_info
  r = await send('tools/call', { name: 'get_asset_info', arguments: { file: 'captures/live/models/game/city/kit.glb' } });
  payload = JSON.parse(r.result.content[0].text);
  check('get_asset_info relays extract summary (glb)', payload.ok === true && payload.format === 'glb' && payload.counts && payload.counts.nodes === 237);

  // read_extracted_data
  r = await send('tools/call', { name: 'read_extracted_data', arguments: { file: 'data/sigils.json' } });
  payload = JSON.parse(r.result.content[0].text);
  check('read_extracted_data returns sigils array', payload.ok === true && Array.isArray(payload.data) && payload.data.length === 54);

  // get_modding_guide
  r = await send('tools/call', { name: 'get_modding_guide', arguments: {} });
  payload = JSON.parse(r.result.content[0].text);
  check('get_modding_guide returns the guide', payload.ok === true && payload.guide.includes('mod loop'));

  // list_assets
  r = await send('tools/call', { name: 'list_assets', arguments: { area: 'schemas' } });
  payload = JSON.parse(r.result.content[0].text);
  check('list_assets (schemas) lists 7', payload.ok === true && payload.schemas.length === 7);

  // resources
  r = await send('resources/list', {});
  check('resources/list returns schemas + docs', r.result.resources.length >= 10);
  r = await send('resources/read', { uri: 'file://schemas/sigils.schema.json' });
  const expected = fs.readFileSync('schemas/sigils.schema.json', 'utf8');
  check('resources/read serves schema content', r.result.contents[0].text === expected);
  r = await send('resources/read', { uri: 'file://../package.json' });
  check('resources/read rejects traversal', !!r.error);

  // stdout purity audit
  let pure = 0;
  for (const line of stdoutLines) {
    try { if (JSON.parse(line).jsonrpc === '2.0') pure++; } catch {}
  }
  check(`stdout purity: ${pure}/${stdoutLines.length} lines JSON-RPC`, pure === stdoutLines.length && stdoutLines.length > 5);

  server.kill();
  console.log(failures === 0 ? 'MCP TOOLS PASS' : `MCP TOOLS FAIL (${failures})`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error('HARNESS ERROR:', e); server.kill(); process.exit(2); });

setTimeout(() => { console.log('TIMEOUT'); server.kill(); process.exit(1); }, 120000);
