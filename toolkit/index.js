// Threejs-Punk Ampang modding toolkit CLI.
// Usage: node toolkit/index.js <verb> [args] [--pretty]
// Every verb prints exactly one JSON object to stdout: {ok, verb, ...payload}.
// Exit codes: 0 success / 1 operation failure / 2 harness error.
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const { emitResult } = require('./lib/output.js');

const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));

// Flags that take a value. Parsed ONCE here so a flag's value can never leak into
// the positional list (WR-01: `deploy mods/ampang --map metro` must never read
// 'metro' as the build dir). Every other `--flag` is a boolean.
const FLAGS_WITH_VALUE = new Set(['--port', '--host', '--map', '--scenario', '--map-name', '--from', '--settle', '--only', '--mod', '--build-dir', '--seconds', '--ceiling', '--target',
  // generate-world (GEN-07): --pin takes a contained pin source path; the
  // pin-defaults flag (--from-pin) stays BOOLEAN and must never join this set.
  '--pin',
  // deploy (21-03): --from-world overrides the generated putrajaya_test tree
  // (only valid with --map putrajaya_test).
  '--from-world',
  // forma-build (TOOL-02): every verb flag that consumes a following token is listed
  // here, so `--out builds/x` can never be read as the <script> positional (T-12-01).
  '--out', '--name', '--lod1', '--mode', '--matid', '--validator-bin', '--entries',
  // bake-extract (BAKE-01): --center/--bbox/--redecode take values (WR-01); --out is
  // already registered above and must not be duplicated. --force-pbf stays boolean.
  // 14-03 PBF leg: --pbf-geojson/--pbf-file take values; --force-pbf stays boolean.
  '--center', '--bbox', '--redecode', '--pbf-geojson', '--pbf-file']);
function splitArgs(argv) {
  const flags = {};
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const name = a.slice(2);
      if (FLAGS_WITH_VALUE.has(a)) {
        const v = argv[i + 1];
        if (v === undefined || v.startsWith('--')) return { flags, pos, error: `flag ${a} requires a value` };
        flags[name] = v;
        i += 1;
      } else {
        flags[name] = true;
      }
    } else {
      pos.push(a);
    }
  }
  return { flags, pos };
}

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
const { deploy, deployPristine, deployShell, deployAmpangBase } = require('./lib/deploy.js');
const { serve } = require('./lib/serve.js');
const { serveContract } = require('./lib/serve-contract.js');
const { WORLDS } = require('./lib/worlds.js');
const { verify } = require('./lib/verify.js');
const { doctor } = require('./lib/doctor.js');
const { lintGlb, selftest: lintSelftest } = require('./lib/lintglb.js');
const { formaBuild, USAGE: FORMA_BUILD_USAGE } = require('./lib/forma-build.js');
const { bakeExtract, USAGE: BAKE_USAGE } = require('./lib/bake-extract.js');

// forma-build: async (regex-gen + lintglb + optional validator), one JSON on stdout.
verbs['forma-build'] = (args) => formaBuild(args.flags, args.pos);
verbs['forma-build'].usage = FORMA_BUILD_USAGE;

// bake-extract: async (network fetch stage confined to this verb), offline --redecode.
verbs['bake-extract'] = (args) => bakeExtract(args.flags, args.pos);
verbs['bake-extract'].usage = BAKE_USAGE;

const { generateWorld, USAGE: GENERATE_WORLD_USAGE } = require('./lib/generate-world.js');
// generate-world: its pin-defaults flag stays BOOLEAN (never added to
// FLAGS_WITH_VALUE, like --force-pbf above): a bare pin-defaults flag
// followed by --out must parse true, whereas a value-flagged pin-defaults
// flag followed by --out would error in splitArgs. The center/bbox/out
// value flags are already registered above; do not duplicate them.
verbs['generate-world'] = (args) => generateWorld(args.flags, args.pos);
verbs['generate-world'].usage = GENERATE_WORLD_USAGE;

verbs.doctor = () => doctor();
verbs.lintglb = (args) => {
  if (args.flags.selftest) {
    return { ok: lintSelftest(), verb: 'lintglb', selftest: 'run' };
  }
  const file = args.pos[0];
  return file ? lintGlb(file) : { ok: false, error: 'usage: lintglb <glb> [--selftest]' };
};
const VERIFY_USAGE = 'usage: verify <dir> [--scenario boot|walk|drive|title|select|serve|perf|drive-stop|drive-route] [--map-name <w>] [--target bridge|roundabout] [--direct-url] [--settle <ms>] [--num <name>] [--headed] [--seconds <s>] [--ceiling <file>] [--out <file>] [--allow-software]';
verbs.verify = async (args) => {
  const dir = args.pos[0];
  if (!dir) return { ok: false, error: VERIFY_USAGE };
  // `--scenario serve` is the browser-free stateless serve contract (BOOT-05):
  // one implementation (lib/serve-contract.js), two entry points. IN-06: keep the
  // INVOKED verb (`verify`) in the reported output — serveContract() labels its
  // own result `verb: 'serve-contract'`, which surprises a consumer keying on the
  // command that was actually run.
  if (args.flags.scenario === 'serve') return { ...(await serveContract(dir)), verb: 'verify' };
  const settleRaw = args.flags.settle;
  const settleMs = settleRaw === undefined ? undefined : Number(settleRaw);
  if (settleRaw !== undefined && !(settleMs > 0)) return { ok: false, verb: 'verify', error: `invalid --settle: ${settleRaw} (milliseconds)` };
  const secondsRaw = args.flags.seconds;
  const secondsFloat = secondsRaw === undefined ? undefined : Number(secondsRaw);
  if (secondsRaw !== undefined && !(secondsFloat > 0)) return { ok: false, verb: 'verify', error: `invalid --seconds: ${secondsRaw} (positive number of seconds)` };
  return verify(dir, {
    scenario: args.flags.scenario,
    mapName: args.flags['map-name'],
    target: args.flags.target,
    directUrl: args.flags['direct-url'] === true,
    settleMs,
    headed: args.flags.headed === true,
    secondsMs: secondsFloat === undefined ? undefined : secondsFloat * 1000,
    ceiling: args.flags.ceiling,
    outPath: args.flags.out,
    allowSoftware: args.flags['allow-software'] === true,
  });
};
verbs['serve-contract'] = async (args) => serveContract(args.pos[0] || 'builds/ampang');

verbs.extract = (args) => (args.pos[0] ? extract(args.pos[0]) : { ok: false, error: 'usage: extract <file>' });
verbs.validate = (args) => (args.pos[0] ? validate(args.pos[0]) : { ok: false, error: 'usage: validate <file>' });
verbs.pack = (args) => (args.pos[0] ? pack(args.pos[0]) : { ok: false, error: 'usage: pack <mod-dir>' });
verbs.deploy = (args) => {
  // --from-world overrides the generated tree of the three-world build only:
  // it is meaningless (and would be silently ignored) for any other --map.
  if (args.flags['from-world'] !== undefined && args.flags.map !== 'putrajaya_test') {
    return { ok: false, error: '--from-world requires --map putrajaya_test' };
  }
  if (args.flags.pristine === true) {
    const from = args.flags.from || 'captures/live';
    if (!args.pos[0]) return { ok: false, pristine: true, error: 'usage: deploy --pristine [--from captures/live] <build-dir>' };
    return deployPristine(from, args.pos[0]);
  }
  if (args.flags.shell === true) {
    if (!args.pos[0]) return { ok: false, shell: true, error: 'usage: deploy --shell <build-dir> [--from <shell-dir>]' };
    return deployShell(args.flags.from || 'mods/ampang/overlay', args.pos[0]);
  }
  // Documented alias (deploy.js header): `deploy --ampang <build-dir>` is exactly
  // `deploy mods/ampang <build-dir> --map ampang`. It was advertised in the header
  // and the modding guide but never dispatched (integration-check BLOCKER, v2.0 audit).
  if (args.flags.ampang === true) {
    if (!args.pos[0] || args.pos[1]) return { ok: false, error: 'usage: deploy --ampang <build-dir>' };
    if (args.flags.map !== undefined && args.flags.map !== 'ampang') return { ok: false, error: `deploy --ampang conflicts with --map ${args.flags.map}` };
    return deploy('mods/ampang', args.pos[0], { map: 'ampang' });
  }
  // WR-03: pass --map through UNCONDITIONALLY so deploy() validates it. Previously
  // only `--map ampang` was routed and every other value was silently dropped,
  // letting `--map bogus` exit 0 with the default build. deploy() rejects any
  // value outside the worlds allowlist and routes `ampang` to the Ampang base.
  if (!(args.pos[0] && args.pos[1])) return { ok: false, error: `usage: deploy <mod-dir> <build-dir> [--map ${WORLDS.join('|')}] [--from-world <world-dir>] | deploy --ampang <build-dir> | deploy --pristine [--from <dir>] <build-dir> | deploy --shell <build-dir>` };
  const deployOpts = {};
  if (args.flags.map !== undefined) deployOpts.map = args.flags.map;
  if (args.flags['from-world'] !== undefined) deployOpts.fromWorld = args.flags['from-world'];
  return deploy(args.pos[0], args.pos[1], deployOpts);
};
verbs.serve = async (args) => {
  const result = await serve(args.pos[0], args.flags.port, args.flags.host, args.flags.probe, args.flags.jobs);
  if (result.ok) {
    // Long-running verb: print the startup object, keep serving, log to stderr.
    process.stdout.write(JSON.stringify({ verb: 'serve', ...result }, null, 0) + '\n');
    return null; // signal: already emitted, do not exit
  }
  return result;
};

async function main() {
  const parsed = splitArgs(process.argv.slice(2));
  const pretty = parsed.flags.pretty === true;
  if (parsed.error) {
    emitResult({ ok: false, verb: parsed.pos[0] || null, error: parsed.error }, pretty);
    return;
  }
  const { flags, pos } = parsed;
  const verb = pos[0];

  if (!verb) {
    emitResult({ ok: false, verb: null, error: 'no verb given', usage: 'node toolkit/index.js <verb> [args] [--pretty]', verbs: Object.keys(verbs) }, pretty);
  }
  const handler = verbs[verb];
  if (!handler) {
    emitResult({ ok: false, verb, error: `unknown verb: ${verb}`, verbs: Object.keys(verbs) }, pretty);
  }
  const result = await handler({ pos: pos.slice(1), flags });
  if (result === null) return; // long-running verb already emitted its startup object
  emitResult({ verb, ...result }, pretty);
}

// main() is async: a synchronous try/catch cannot catch a later promise
// rejection from a verb handler, so attach .catch as well — a crashing
// verb still prints exactly one JSON object and exits 2 (CR-01).
try {
  main().catch((e) => {
    console.error('HARNESS ERROR:', e);
    process.stdout.write(JSON.stringify({ ok: false, verb: process.argv[2] || null, error: String(e && e.message ? e.message : e) }) + '\n');
    process.exit(2);
  });
} catch (e) {
  console.error('HARNESS ERROR:', e);
  process.stdout.write(JSON.stringify({ ok: false, verb: process.argv[2] || null, error: String(e && e.message ? e.message : e) }) + '\n');
  process.exit(2);
}
