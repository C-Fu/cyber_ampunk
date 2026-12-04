// toolkit `forma-build` verb (TOOL-02): forma script → strict eval → normalize →
// lintglb → optional gltf-validator → one kit-ready GLB written atomically.
// This module NEVER imports forma (GPL-3.0-or-later): the eval step spawns the pinned
// node_modules/forma-3d CLI through tools/landmarks/forma.js.
//
// Order of operations matters (T-12-10): eval, normalize and lintglb ALL complete
// before anything is written into --out, and the write itself is tmp + rename. A
// failing verb leaves --out exactly as it found it.
//
//   node toolkit/index.js forma-build <script> --out <dir> --name <twr_x|sign_y>
//        [--lod1 <script>] [--mode lods|single] [--matid <bands>] [--validator-bin <path>]
//        [--entries <json-file>] [--pretty]
// Exit codes (via emitResult): 0 ok, 1 operation failure, 2 harness error.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { log } = require('./output.js');
const { lintGlb } = require('./lintglb.js');
const { exportStrict } = require('../../tools/landmarks/forma.js');
const { normalize, parseBands } = require('../../tools/landmarks/normalize.js');
const { runValidator } = require('./gltf-validator.js');

const REPO = path.join(__dirname, '..', '..');
const USAGE = 'usage: forma-build <script> --out <dir> --name <twr_x|sign_y> [--lod1 <script>] [--mode lods|single] [--matid <bands>] [--validator-bin <path>] [--entries <json-file>]';
// The data-table name form (bld/twr/sign + lowercase/digits/underscore). The underscore
// is required: the table's entries are all `twr_kl_tower`-shaped, and kit names carry
// `_lod1`/`_lod2` suffixes.
const NAME_FORM = /^(bld|twr|sign)_[a-z0-9]+(_[a-z0-9]+)*$/;
const MODES = new Set(['lods', 'single']);

function fail(stage, error, extra) {
  return { ok: false, verb: 'forma-build', stage, error, ...(extra || {}) };
}

// The landmark table is the entry registry: `--name` must address an entry there,
// unless the caller supplies its own `--entries` file (fixtures, future kits).
function tableEntry(name, entriesFile) {
  if (entriesFile) {
    const rows = JSON.parse(fs.readFileSync(path.join(REPO, entriesFile), 'utf8'));
    const list = Array.isArray(rows) ? rows : rows.entries || rows.towers || [];
    return list.find((e) => e && (e.name === name || e.source === name)) || null;
  }
  const { byName } = require('../../tools/landmarks/data.js');
  return byName(name);
}

// World height over `source` (one material-name model): the tallest POSITION y.
function heightOf(glb) {
  const buf = fs.readFileSync(glb);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
  const bbox = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (const mesh of gltf.meshes || []) {
    for (const prim of mesh.primitives || []) {
      const acc = gltf.accessors[prim.attributes.POSITION];
      if (!acc || !acc.min) continue;
      for (let k = 0; k < 3; k++) {
        bbox.min[k] = Math.min(bbox.min[k], acc.min[k]);
        bbox.max[k] = Math.max(bbox.max[k], acc.max[k]);
      }
    }
  }
  return bbox;
}

async function formaBuild(flags, pos) {
  const script = pos[0];
  if (!script) return fail('args', USAGE);
  if (!flags.out) return fail('args', `missing --out (${USAGE})`);
  if (!flags.name) return fail('args', `missing --name (${USAGE})`);
  const name = flags.name;
  const mode = flags.mode || 'lods';
  if (!MODES.has(mode)) return fail('args', `invalid --mode "${mode}" (lods|single)`);
  // A bad NAME is a naming failure of the produced asset, reported at the stage that
  // owns naming so the contract checks can tell "bad input" from "bad output".
  if (!NAME_FORM.test(name)) {
    return fail('lintglb', `name "${name}" violates the kit naming convention ${NAME_FORM}`,
      { issues: [{ path: 'name', message: `"${name}" does not match ${NAME_FORM}` }], issueCount: 1 });
  }
  const entry = flags.entries ? tableEntry(name, flags.entries) : tableEntry(name, null);
  if (!entry) {
    return fail('args', `"${name}" is not an entry in ${flags.entries || 'tools/landmarks/data.js'} (add the row, or pass --entries <json>)`);
  }
  if (mode === 'lods' && !flags.lod1) return fail('args', `--mode lods requires --lod1 <script> (${USAGE})`);
  const scriptRel = path.isAbsolute(script) ? script : path.join(REPO, script);
  const lod1Rel = flags.lod1 ? (path.isAbsolute(flags.lod1) ? flags.lod1 : path.join(REPO, flags.lod1)) : null;
  if (!fs.existsSync(scriptRel)) return fail('args', `script not found: ${script}`);
  if (lod1Rel && !fs.existsSync(lod1Rel)) return fail('args', `--lod1 script not found: ${flags.lod1}`);

  // Palette bands: explicit --matid wins; else the table's palette; else one band.
  let bands;
  try {
    bands = parseBands(flags.matid || (entry && entry.palette ? entry.palette.map((b) => b.join(',')).join(';') : '0,1e9,0'));
    // A band slice is [bottom, top, matid]; the set is sliced from y = 0 so every triangle
    // lands in exactly one band.
    if (!bands.length) return fail('args', 'invalid --matid bands: no bands');
    if (Number(bands[0][0]) !== 0) return fail('args', `invalid --matid bands: must start at y = 0 (got ${bands[0][0]})`);
  } catch (e) {
    return fail('args', `invalid --matid bands: ${e.message}`);
  }

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'forma-build-'));
  try {
    const outGlb0 = path.join(tmp, `${name}.raw.glb`);
    const lod0 = exportStrict({ script, outGlb: outGlb0 });
    if (lod0.stderr) log(lod0.stderr.trim().split('\n').slice(-5).join('\n'));
    if (!lod0.ok) {
      return fail('eval', `strict forma eval failed (exit ${lod0.exit}${lod0.reason ? `: ${lod0.reason}` : ''})`,
        { observation: lod0.observation || null, exit: lod0.exit });
    }
    const sources = [{ file: lod0.outGlb, nodeName: name }];
    if (mode === 'lods') {
      const lod1 = exportStrict({ script: flags.lod1, outGlb: path.join(tmp, `${name}_lod1.raw.glb`) });
      if (lod1.stderr) log(lod1.stderr.trim().split('\n').slice(-5).join('\n'));
      if (!lod1.ok) {
        return fail('eval', `strict forma eval failed for --lod1 (exit ${lod1.exit}${lod1.reason ? `: ${lod1.reason}` : ''})`,
          { observation: lod1.observation || null, exit: lod1.exit });
      }
      sources.push({ file: lod1.outGlb, nodeName: `${name}_lod1` });
    }

    const normalizedGlb = path.join(tmp, `${name}.normalized.glb`);
    let norm;
    try {
      norm = await normalize({ sources, bands, out: normalizedGlb });
    } catch (e) {
      return fail('normalize', String(e && e.message ? e.message : e));
    }

    // Write candidate in the temp area, lint IT (never a half-written --out file).
    const candidate = path.join(tmp, `${name}.glb`);
    fs.copyFileSync(normalizedGlb, candidate);
    const lint = lintGlb(candidate);
    if (!lint.ok) {
      return fail('lintglb', `lintglb rejected ${name}.glb`, { issues: lint.issues, issueCount: lint.issueCount });
    }

    // Optional conformance gate: absence is 'skipped (not installed)' and stays green;
    // installed-and-broken is an error and fails the verb.
    const validator = await runValidator(candidate, { validatorBin: flags['validator-bin'] });
    if (validator.status === 'errors' || validator.status === 'error') {
      return fail('validator', `gltf-validator ${validator.status}`, { validator });
    }

    // Only now touch --out, atomically.
    const outDir = path.join(REPO, flags.out);
    fs.mkdirSync(outDir, { recursive: true });
    const outGlb = path.join(outDir, `${name}.glb`);
    // The persisted source the merge consumes is `<name>.opt.glb` (the same name the configured
    // table path resolves through sourceFiles()); the verb writes it byte-for-byte, not a
    // transform, because the normalizer has already produced the final mesh.
    const optGlb = path.join(outDir, `${name}.opt.glb`);
    const staging = `${outGlb}.tmp-${process.pid}`;
    const stagingOpt = `${optGlb}.tmp-${process.pid}`;
    fs.copyFileSync(candidate, staging);
    fs.copyFileSync(candidate, stagingOpt);
    fs.renameSync(staging, outGlb);
    fs.renameSync(stagingOpt, optGlb);

    const tris = norm.report.nodes.map((n) => n.tris);
    const bbox = heightOf(outGlb);
    const nodeNames = norm.report.nodes.map((n) => n.name);
    const lods = nodeNames.map((node, i) => ({ node, tris: tris[i] }));
    return {
      ok: true,
      verb: 'forma-build',
      name,
      glb: path.relative(REPO, outGlb).split(path.sep).join('/'),
      bytes: fs.statSync(outGlb).size,
      mode,
      tris: { lod0: tris[0], lod1: tris[1] === undefined ? null : tris[1] },
      matid: { primitives: norm.report.matid.primitives, distribution: norm.report.matid.distribution },
      lintglb: { ok: lint.ok, issueCount: lint.issueCount },
      validator,
      hull: [[
        Math.round(bbox.min[0] * 100) / 100, Math.round(bbox.min[1] * 100) / 100, Math.round(bbox.min[2] * 100) / 100,
        Math.round(bbox.max[0] * 100) / 100, Math.round(bbox.max[1] * 100) / 100, Math.round(bbox.max[2] * 100) / 100,
      ]],
      lods,
    };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

module.exports = { formaBuild, USAGE, NAME_FORM };
