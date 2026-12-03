// MCP server for the Threejs-Punk Ampang mod loop — thin stdio JSON-RPC 2.0
// wrapper over the toolkit CLI (MCP-02: tools spawn the CLI; no logic duplicated).
// stdout carries ONLY JSON-RPC protocol lines; all diagnostics go to stderr (MCP-04).
// Usage: node mcp/server.js  (npm run mcp)
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const process = require('node:process');

const REPO_ROOT = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));

function log(...args) {
  console.error('[mcp]', ...args); // stderr only
}

function writeMsg(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

function rpcResult(id, result) {
  writeMsg({ jsonrpc: '2.0', id, result });
}

function rpcError(id, code, message) {
  writeMsg({ jsonrpc: '2.0', id, error: { code, message } });
}

// ---------- CLI spawning (the whole tool logic) ----------
function runCli(args, timeoutMs = 120000) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['toolkit/index.js', ...args], {
      cwd: REPO_ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    const timer = setTimeout(() => {
      child.kill();
      resolve({ ok: false, error: `CLI timed out after ${timeoutMs}ms`, _timeout: true });
    }, timeoutMs);
    child.stdout.on('data', (d) => { out += d; });
    child.on('error', (e) => { clearTimeout(timer); resolve({ ok: false, error: String(e) }); });
    child.on('close', (code) => {
      clearTimeout(timer);
      try {
        resolve(JSON.parse(out.trim().split('\n').filter(Boolean).pop()));
      } catch {
        resolve({ ok: false, error: `CLI produced unparseable output (exit ${code})`, raw: out.slice(0, 500) });
      }
    });
  });
}

function listDirFiles(dir, base, acc) {
  const full = path.join(base, dir);
  if (!fs.existsSync(full)) return acc;
  for (const e of fs.readdirSync(full, { withFileTypes: true })) {
    const rel = path.posix.join(dir, e.name);
    if (e.isDirectory()) listDirFiles(rel, base, acc);
    else acc.push(rel);
  }
  return acc;
}

// ---------- The 7 tools (MCP-01) ----------
const TOOLS = [
  {
    name: 'list_assets',
    description: 'List moddable assets: game capture files (captures/live/), mod directories (mods/), and schemas. Returns [{path, bytes}].',
    inputSchema: { type: 'object', properties: { area: { type: 'string', enum: ['capture', 'mods', 'schemas', 'all'], description: 'Which area to list (default all)' } } },
  },
  {
    name: 'get_asset_info',
    description: 'Get a structured summary of any captured asset or data file (bundle, GLB, map/kit JSON). Wraps `toolkit extract`.',
    inputSchema: { type: 'object', properties: { file: { type: 'string', description: 'Path relative to repo root, e.g. captures/live/models/game/city/kit.glb' } }, required: ['file'] },
  },
  {
    name: 'validate_data',
    description: 'Validate a mod data file against the JSON schemas. Returns field-level issues on failure. Wraps `toolkit validate`.',
    inputSchema: { type: 'object', properties: { file: { type: 'string', description: 'Path to the map.json / kit.json to validate' } }, required: ['file'] },
  },
  {
    name: 'pack_deploy',
    description: 'Pack a mod directory (schema checks + manifest) and deploy it into a generated build copy of the capture. The pristine capture is never modified. Wraps `toolkit pack` + `toolkit deploy`.',
    inputSchema: { type: 'object', properties: { mod: { type: 'string', description: 'Mod directory, e.g. mods/test-mod' }, build: { type: 'string', description: 'Output build directory, e.g. builds/my-build' } }, required: ['mod', 'build'] },
  },
  {
    name: 'verify_boot',
    description: 'Boot-verify a deployed build in a fresh-profile Chrome. Scenarios: boot (default; world entry, map fetch, city-build log), walk, drive (movement + HUD), title (VER-01: static shell up, no 3D/city requests), select (VER-02: one bundle import, one map fetch at the picked world, audio running, no re-navigation). Takes ~5-90 seconds. Returns the full structured verdict. Wraps `toolkit verify --scenario <scenario>`.',
    inputSchema: { type: 'object', properties: { build: { type: 'string', description: 'Deployed build directory, e.g. builds/my-build' }, mapName: { type: 'string', description: 'Expected map name / world (metro|ampang)' }, scenario: { type: 'string', enum: ['boot', 'walk', 'drive', 'title', 'select'], description: 'Verification scenario (default: boot — the pre-Phase-11 behaviour)' } }, required: ['build'] },
  },
  {
    name: 'read_extracted_data',
    description: 'Read an extracted game-data file (data/ directory JSONs: missions, races, sigils, etc.).',
    inputSchema: { type: 'object', properties: { file: { type: 'string', description: 'Path relative to repo root, e.g. data/missions.json' } }, required: ['file'] },
  },
  {
    name: 'get_modding_guide',
    description: 'Read the modding guide: mod layout, schemas, the mod loop, map-system essentials, verification contract.',
    inputSchema: { type: 'object', properties: {} },
  },
];

async function callTool(name, args) {
  switch (name) {
    case 'list_assets': {
      const area = (args && args.area) || 'all';
      const areas = {};
      if (area === 'all' || area === 'capture') {
        areas.capture = listDirFiles('', path.join(REPO_ROOT, 'captures/live'), []).map((p) => ({
          path: `captures/live/${p}`, bytes: fs.statSync(path.join(REPO_ROOT, 'captures/live', p)).size,
        }));
      }
      if (area === 'all' || area === 'mods') {
        areas.mods = listDirFiles('', path.join(REPO_ROOT, 'mods'), []).map((p) => ({
          path: `mods/${p}`, bytes: fs.statSync(path.join(REPO_ROOT, 'mods', p)).size,
        }));
      }
      if (area === 'all' || area === 'schemas') {
        areas.schemas = listDirFiles('', path.join(REPO_ROOT, 'schemas'), []).map((p) => ({
          path: `schemas/${p}`, bytes: fs.statSync(path.join(REPO_ROOT, 'schemas', p)).size,
        }));
      }
      return { ok: true, ...areas };
    }
    case 'get_asset_info':
      return runCli(['extract', args.file]);
    case 'validate_data':
      return runCli(['validate', args.file]);
    case 'pack_deploy': {
      const packResult = await runCli(['pack', args.mod]);
      if (!packResult.ok) return packResult;
      const deployResult = await runCli(['deploy', args.mod, args.build]);
      return deployResult.ok
        ? { ok: true, pack: packResult, deploy: deployResult }
        : deployResult;
    }
    case 'verify_boot': {
      // Backward compatible: no scenario means boot, exactly as before Phase 11.
      const VERIFY_SCENARIOS = ['boot', 'walk', 'drive', 'title', 'select'];
      const scenario = args.scenario || 'boot';
      if (!VERIFY_SCENARIOS.includes(scenario)) {
        return { ok: false, error: `unknown scenario: ${scenario} (only ${VERIFY_SCENARIOS.join('|')})` };
      }
      const cliArgs = ['verify', args.build, '--scenario', scenario];
      if (args.mapName) cliArgs.push('--map-name', args.mapName);
      return runCli(cliArgs, 240000);
    }
    case 'read_extracted_data': {
      const f = path.resolve(REPO_ROOT, args.file);
      if (!f.startsWith(REPO_ROOT) || !fs.existsSync(f)) {
        return { ok: false, error: `file not found or outside repo: ${args.file}` };
      }
      const stat = fs.statSync(f);
      if (stat.size > 5 * 1024 * 1024) {
        return { ok: false, error: `file too large (${stat.size} bytes)` };
      }
      try {
        return { ok: true, file: args.file, data: JSON.parse(fs.readFileSync(f, 'utf8')) };
      } catch (e) {
        return { ok: false, error: `invalid JSON: ${e.message}` };
      }
    }
    case 'get_modding_guide': {
      const p = path.join(REPO_ROOT, 'docs', 'modding-guide.md');
      if (!fs.existsSync(p)) return { ok: false, error: 'docs/modding-guide.md not found' };
      return { ok: true, guide: fs.readFileSync(p, 'utf8') };
    }
    default:
      return { ok: false, error: `unknown tool: ${name}` };
  }
}

// ---------- Resources (MCP-03) ----------
function resourceFiles() {
  const out = [];
  for (const p of listDirFiles('', path.join(REPO_ROOT, 'schemas'), [])) {
    out.push({ uri: `file://schemas/${p}`, name: p, mimeType: 'application/schema+json', path: `schemas/${p}` });
  }
  for (const dir of ['docs/engine', 'docs']) {
    for (const p of listDirFiles('', path.join(REPO_ROOT, dir), [])) {
      if (p.endsWith('.md')) out.push({ uri: `file://${dir}/${p}`, name: `${dir}/${p}`, mimeType: 'text/markdown', path: `${dir}/${p}` });
    }
  }
  return out;
}

// ---------- JSON-RPC dispatcher ----------
async function handleMessage(msg) {
  if (msg.method === 'initialize') {
    rpcResult(msg.id, {
      protocolVersion: msg.params && msg.params.protocolVersion ? msg.params.protocolVersion : '2024-11-05',
      capabilities: { tools: {}, resources: {} },
      serverInfo: { name: 'threejs-punk-ampang-mcp', version: pkg.version },
    });
  } else if (msg.method === 'notifications/initialized') {
    // notification — no response
  } else if (msg.method === 'tools/list') {
    rpcResult(msg.id, { tools: TOOLS });
  } else if (msg.method === 'tools/call') {
    const { name, arguments: args = {} } = msg.params || {};
    const result = await callTool(name, args);
    rpcResult(msg.id, {
      content: [{ type: 'text', text: JSON.stringify(result) }],
      isError: result.ok === false,
    });
  } else if (msg.method === 'resources/list') {
    rpcResult(msg.id, { resources: resourceFiles().map(({ uri, name, mimeType }) => ({ uri, name, mimeType })) });
  } else if (msg.method === 'resources/read') {
    const uri = (msg.params && msg.params.uri) || '';
    const rel = uri.replace(/^file:\/\//, '');
    const resolved = path.resolve(REPO_ROOT, rel);
    if (!resolved.startsWith(REPO_ROOT) || rel.includes('..') || path.isAbsolute(rel)) {
      rpcError(msg.id, -32602, `invalid resource uri: ${uri}`);
    } else if (!fs.existsSync(resolved)) {
      rpcError(msg.id, -32002, `resource not found: ${uri}`);
    } else {
      rpcResult(msg.id, {
        contents: [{ uri, mimeType: rel.endsWith('.json') ? 'application/schema+json' : 'text/markdown', text: fs.readFileSync(resolved, 'utf8') }],
      });
    }
  } else if (msg.id !== undefined) {
    rpcError(msg.id, -32601, `method not found: ${msg.method}`);
  }
}

// Line-buffered stdin.
let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  let idx;
  while ((idx = buffer.indexOf('\n')) !== -1) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;
    try {
      handleMessage(JSON.parse(line));
    } catch (e) {
      log('parse error:', String(e).slice(0, 120));
      writeMsg({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } });
    }
  }
});
process.stdin.on('end', () => { log('stdin closed, exiting'); process.exit(0); });
