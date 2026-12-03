// Threejs-Punk Ampang modding toolkit CLI.
// Usage: node toolkit/index.js <verb> [args] [--pretty]
// Every verb prints exactly one JSON object to stdout: {ok, verb, ...payload}.
// Exit codes: 0 success / 1 operation failure / 2 harness error.
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const { emitResult } = require('./lib/output.js');

const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));

const verbs = {
  version: () => ({
    ok: true,
    verb: 'version',
    version: pkg.version,
    node: process.version,
  }),
};

// Verb modules: extract/validate/pack/deploy/serve.
const { extract } = require('./lib/extract.js');
const { validate } = require('./lib/validate.js');
const { pack } = require('./lib/pack.js');
const { deploy } = require('./lib/deploy.js');
const { serve } = require('./lib/serve.js');
const { verify } = require('./lib/verify.js');
const { doctor } = require('./lib/doctor.js');
const { lintGlb, selftest: lintSelftest } = require('./lib/lintglb.js');

verbs.doctor = () => doctor();
verbs.lintglb = (args) => {
  if (process.argv.includes('--selftest')) {
    return { ok: lintSelftest(), verb: 'lintglb', selftest: 'run' };
  }
  const file = args.find((a) => !a.startsWith('--'));
  return file ? lintGlb(file) : { ok: false, error: 'usage: lintglb <glb> [--selftest]' };
};
verbs.verify = async (args) => {
  const argv = process.argv.slice(2);
  const flag = (name) => {
    const i = argv.indexOf(name);
    return i !== -1 ? argv[i + 1] : undefined;
  };
  const dir = args.find((a) => !a.startsWith('--'));
  if (!dir) return { ok: false, error: 'usage: verify <dir> [--scenario boot|walk|drive] [--map-name <name>] [--headed]' };
  return verify(dir, {
    scenario: flag('--scenario'),
    mapName: flag('--map-name'),
    headed: argv.includes('--headed'),
  });
};

verbs.extract = (args) => (args[0] ? extract(args[0]) : { ok: false, error: 'usage: extract <file>' });
verbs.validate = (args) => (args[0] ? validate(args[0]) : { ok: false, error: 'usage: validate <file>' });
verbs.pack = (args) => (args[0] ? pack(args[0]) : { ok: false, error: 'usage: pack <mod-dir>' });
verbs.deploy = (args) => {
  if (!(args[0] && args[1])) return { ok: false, error: 'usage: deploy <mod-dir> <build-dir> [--map metro|ampang]' };
  const argv = process.argv.slice(2);
  const i = argv.indexOf('--map');
  const map = i !== -1 ? argv[i + 1] : undefined;
  return deploy(args[0], args[1], { map });
};
verbs.serve = async (rawArgs) => {
  // Parse --port / --host out of the raw argv (flags are stripped from positional args).
  const argv = process.argv.slice(2);
  const flag = (name) => {
    const i = argv.indexOf(name);
    return i !== -1 ? argv[i + 1] : undefined;
  };
  const result = await serve(rawArgs[0], flag('--port'), flag('--host'));
  if (result.ok) {
    // Long-running verb: print the startup object, keep serving, log to stderr.
    process.stdout.write(JSON.stringify({ verb: 'serve', ...result }, null, 0) + '\n');
    return null; // signal: already emitted, do not exit
  }
  return result;
};

async function main() {
  const argv = process.argv.slice(2);
  const pretty = argv.includes('--pretty');
  const positional = argv.filter((a) => !a.startsWith('--'));
  const verb = positional[0];

  if (!verb) {
    emitResult({ ok: false, verb: null, error: 'no verb given', usage: 'node toolkit/index.js <verb> [args] [--pretty]', verbs: Object.keys(verbs) }, pretty);
  }
  const handler = verbs[verb];
  if (!handler) {
    emitResult({ ok: false, verb, error: `unknown verb: ${verb}`, verbs: Object.keys(verbs) }, pretty);
  }
  const result = await handler(positional.slice(1));
  if (result === null) return; // long-running verb already emitted its startup object
  emitResult({ verb, ...result }, pretty);
}

try {
  main();
} catch (e) {
  console.error('HARNESS ERROR:', e);
  process.stdout.write(JSON.stringify({ ok: false, verb: process.argv[2] || null, error: String(e && e.message ? e.message : e) }) + '\n');
  process.exit(2);
}
