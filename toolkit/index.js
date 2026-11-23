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

// Verb modules: extract/validate register via requires below.
const { extract } = require('./lib/extract.js');
const { validate } = require('./lib/validate.js');
verbs.extract = (args) => (args[0] ? extract(args[0]) : { ok: false, error: 'usage: extract <file>' });
verbs.validate = (args) => (args[0] ? validate(args[0]) : { ok: false, error: 'usage: validate <file>' });

function main() {
  const argv = process.argv.slice(2);
  const pretty = argv.includes('--pretty');
  const verb = argv.find((a) => !a.startsWith('--'));

  if (!verb) {
    emitResult({ ok: false, verb: null, error: 'no verb given', usage: 'node toolkit/index.js <verb> [args] [--pretty]', verbs: Object.keys(verbs) }, pretty);
  }
  const handler = verbs[verb];
  if (!handler) {
    emitResult({ ok: false, verb, error: `unknown verb: ${verb}`, verbs: Object.keys(verbs) }, pretty);
  }
  const result = handler(argv.filter((a) => !a.startsWith('--') && a !== verb));
  emitResult({ verb, ...result }, pretty);
}

try {
  main();
} catch (e) {
  console.error('HARNESS ERROR:', e);
  process.stdout.write(JSON.stringify({ ok: false, verb: process.argv[2] || null, error: String(e && e.message ? e.message : e) }) + '\n');
  process.exit(2);
}
