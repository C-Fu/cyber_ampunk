// ESM runner for tools/landmarks/forma.js: evaluates one Forma-Pipe script in a fresh session,
// then exports the last-assigned part (CLI-compatible) and/or each named PART to its own GLB.
//
//   node tools/landmarks/forma-run.mjs <forma-lib.mjs> <script.forma> [lastOut.glb] [partsJSON]
//
// partsJSON is { "<partName>": "<outPath.glb>", ... }. The last stdout line is the engine's
// eval observation as JSON (same shape the pinned CLI prints with --json), so the caller can
// keep using one parser for both. Exit codes: 0 ok, 3 strict violation, 2 harness error.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [libArg, scriptArg, lastOutArg, partsArg] = process.argv.slice(2);
if (!libArg || !scriptArg) {
  process.stderr.write('usage: forma-run.mjs <forma-lib.mjs> <script.forma> [lastOut.glb] [partsJSON]\n');
  process.exit(2);
}
const outByPart = partsArg ? JSON.parse(partsArg) : {};

try {
  const forma = await import(pathToFileURL(path.resolve(libArg)).href);
  const engine = await forma.loadForma();
  const session = engine.createSession();
  try {
    const src = fs.readFileSync(scriptArg, 'utf8');
    const started = Date.now();
    const obs = session.eval(src, { dialect: 'pipe', strict: true });
    obs.elapsed_ms = Date.now() - started;
    if (lastOutArg) fs.writeFileSync(lastOutArg, session.exportBytes('glb'));
    for (const [part, out] of Object.entries(outByPart)) {
      if (!obs.parts || !(part in obs.parts)) {
        throw new Error(`part "${part}" is not a root the script defines (roots: ${Object.keys(obs.parts || {}).join(', ')})`);
      }
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, session.exportBytes('glb', { part }));
    }
    process.stdout.write(JSON.stringify(obs) + '\n');
    process.exit(obs.ok ? 0 : 3);
  } finally {
    session.free();
  }
} catch (err) {
  process.stdout.write(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }) + '\n');
  process.exit(2);
}
