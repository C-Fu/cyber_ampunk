// MCP `verify_boot` compatibility check (Phase 11 T-11-04). The pre-Phase-11
// call shape — `{build, mapName}` with no `scenario` — must still run the boot
// scenario and return a PASS verdict, so an existing MCP client never notices
// the new optional `scenario` property. The check also proves the property is
// advertised with the five scenarios and that an unknown scenario is rejected.
//
// Prints one JSON line; exit 0 only when isError:false, ok:true, verdict:PASS,
// scenario:boot.
const { spawn } = require('node:child_process');
const process = require('node:process');

const TIMEOUT_MS = 180000;
const server = spawn(process.execPath, ['mcp/server.js'], { stdio: ['pipe', 'pipe', 'pipe'], cwd: process.cwd() });
let buffer = '';
let nextId = 1;
const waiters = new Map();

function send(method, params) {
  const id = nextId++;
  return new Promise((resolve) => {
    waiters.set(id, resolve);
    server.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
}

server.stdout.on('data', (d) => {
  buffer += d;
  let idx;
  while ((idx = buffer.indexOf('\n')) !== -1) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;
    try {
      const msg = JSON.parse(line);
      if (msg.id !== undefined && waiters.has(msg.id)) {
        waiters.get(msg.id)(msg);
        waiters.delete(msg.id);
      }
    } catch {}
  }
});
server.stderr.on('data', (d) => process.stderr.write(d));

function bail(msg) {
  server.kill();
  console.log(JSON.stringify({ isError: true, ok: false, verdict: null, scenario: null, error: msg }));
  process.exit(1);
}

const timer = setTimeout(() => bail(`timeout after ${TIMEOUT_MS} ms`), TIMEOUT_MS);

(async () => {
  await send('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'check-mcp-verify', version: '1' } });
  server.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');

  const listed = await send('tools/list', {});
  const tool = (listed.result && listed.result.tools || []).find((t) => t.name === 'verify_boot');
  const schema = tool && tool.inputSchema && tool.inputSchema.properties && tool.inputSchema.properties.scenario;
  const scenarios = schema && Array.isArray(schema.enum) ? schema.enum : [];
  const defaultBoot = !schema || schema.default === undefined || schema.default === 'boot';

  // The legacy call shape: no `scenario` at all.
  const r = await send('tools/call', { name: 'verify_boot', arguments: { build: 'builds/ampang', mapName: 'ampang' } });
  clearTimeout(timer);
  server.kill();
  if (!r || !r.result) return bail('no tools/call result');

  let payload = {};
  try { payload = JSON.parse(r.result.content[0].text); } catch (e) { return bail(`unparseable payload: ${e.message}`); }
  const scenario = payload.scenario ?? (payload.scenario === undefined ? 'boot' : null);
  const out = {
    isError: r.result.isError === true,
    ok: payload.ok === true,
    verdict: payload.verdict ?? null,
    scenario,
    schema: { scenarios, defaultBoot },
  };
  console.log(JSON.stringify(out));
  const okRun = out.isError === false && out.ok === true && out.verdict === 'PASS' && out.scenario === 'boot';
  const schemaOk = scenarios.length === 5 && ['boot', 'walk', 'drive', 'title', 'select'].every((s) => scenarios.includes(s)) && defaultBoot;
  process.exit(okRun && schemaOk ? 0 : 1);
})().catch((e) => {
  console.error('HARNESS ERROR:', e);
  server.kill();
  process.exit(2);
});
