// [deprecated] Legacy static server for captures/live.
// Routing now has a single source of truth: toolkit/lib/serve.js (stateless,
// request-path only). This file is a thin shim kept because AGENTS.md and older
// docs reference its path. Use:  node toolkit/index.js serve <dir> --port <n>
//
// Usage (unchanged): node tools/serve.mjs [port] [dir]  →  http://localhost:8765
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const dir = process.argv[3]
  ? path.resolve(process.argv[3])
  : path.join(here, '..', 'captures', 'live');
const port = Number(process.argv[2] || 8765);

console.error('[deprecated] tools/serve.mjs delegates to toolkit serve; use node toolkit/index.js serve <dir> --port <n>');

const { serve } = require('../toolkit/lib/serve.js');
const result = await serve(dir, port);
if (!result.ok) {
  console.error(JSON.stringify({ verb: 'serve', via: 'tools/serve.mjs', ...result }));
  process.exit(1);
}
// Same startup contract as toolkit serve: exactly one JSON object on stdout.
process.stdout.write(JSON.stringify({ verb: 'serve', via: 'tools/serve.mjs', ...result }) + '\n');
