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
// The neutral row name the station template applies per row part (`S_name` -> `kit_row`, etc.):
// the row root's own geometry is the primitive under this name, whatever kit row the table maps
// it to. See tools/landmarks/forma.js for why a merged export cannot carry per-row materials.
const ROOT_MARK = {
  S_main: 'kit_row',
  S_ice: 'kit_row',
  S_warm: 'kit_row',
  S_red: 'kit_row',
  S_name: 'kit_row',
  S_legend: 'kit_row',
};

// A row export is really a MATERIAL export: forma's GLB carries one primitive per material, each
// holding every face matted with it. Every row root's `mat("kit_row", color=...)` therefore has to
// carry a DISTINCT colour (the colours are equal, one per row). The template emits one anchor root
// per row group (`kit_row_anchor_<n>`, a 1 cm box below the ground) AFTER that group's rows, so an
// export's triangle stream ends with its own anchor; the normalizer drops everything from the
// anchor to the end of the stream (`exportAbove` = triangles before the anchor).
const ANCHOR_PREFIX = 'kit_row_anchor_';
function anchorName(n) {
  return `${ANCHOR_PREFIX}${n}`;
}
// The anchor's triangle count, per row. The template emits one anchor root per row AFTER that
// row's root (`kit_row_anchor_<row>`), matted with a colour no other row uses; the row's material
// export therefore ends with that anchor, and the normalizer keeps exactly `exportAbove` triangles
// of the stream - a bound that cannot be confused with another row sharing the stock colour.
function rowAnchors(rowNames, parts) {
  const out = new Map();
  for (const r of rowNames) {
    if (!parts[r]) continue;
    const a = parts[anchorName(r)];
    if (a) out.set(r, Number(a.tris) || 0);
  }
  return out;
}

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
  // `--out` is CONTAINED to the repo (WR-01). `path.join(REPO, '../../../../Windows/System32')`
  // normalises to a directory outside it, and the verb used to write the kit there. Resolve,
  // then prove the result is inside REPO: a `..` escape and an absolute path on another
  // drive both fail HERE, at the `args` stage, before anything is evaluated or written.
  // (`path.relative` returns an absolute path when the target is on another drive.)
  const outDir = path.resolve(REPO, flags.out);
  const outRel = path.relative(REPO, outDir);
  if (outRel.startsWith('..') || path.isAbsolute(outRel)) {
    return fail('args', `--out must be inside the repo: "${flags.out}" resolves to ${outDir}`);
  }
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
  // The RESOLVED path goes to the driver (WR-02): `exportStrict` checks `fs.existsSync(script)`
  // against the process cwd, so the raw argv value only worked when the cwd was the repo root.
  // `scriptRel` is what the existence check right below already proves.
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
    // A station authoring names ONE ROOT PER KIT ROW (`rows` in the table); forma's GLB carries
    // one primitive per material over the whole mesh, so each row root is exported separately and
    // normalize sees the material it was authored with. Everything else exports the last part.
    const rowNames = mode === 'single' && Array.isArray(entry.rows) && entry.rows.length ? entry.rows : null;
    const rowGlbs = rowNames ? Object.fromEntries(rowNames.map((r) => [r, path.join(tmp, `${name}.${r}.raw.glb`)])) : null;
    const lod0 = exportStrict({ script: scriptRel, outGlb: rowGlbs ? null : outGlb0, outByPart: rowGlbs });
    if (lod0.stderr) log(lod0.stderr.trim().split('\n').slice(-5).join('\n'));
    if (!lod0.ok) {
      return fail('eval', `strict forma eval failed (exit ${lod0.exit}${lod0.reason ? `: ${lod0.reason}` : ''})`,
        { observation: lod0.observation || null, exit: lod0.exit });
    }
    const partsNowObs = (lod0.observation && lod0.observation.parts) || {};
    const anchors = (lod0.observation && lod0.observation.parts) ? rowAnchors(rowNames || [], partsNowObs) : new Map();
    if (rowNames) {
      const missing = rowNames.filter((r) => !partsNowObs[r]);
      if (missing.length) return fail('eval', `row parts missing from the scene: ${missing.join(', ')} (roots: ${Object.keys(partsNowObs).join(', ')})`);
      for (const r of rowNames) {
        if (!entry.faces || entry.faces[r] === undefined) {
          return fail('args', `row part ${r} has no kit row in faces (${Object.keys(entry.faces || {}).join(', ')})`);
        }
        if (!partsNowObs[r].tris || partsNowObs[r].tris === 0) return fail('eval', `row part ${r} has no triangles`);
        if (!anchors.has(r)) return fail('eval', `row part ${r} has no anchor root (${anchorName(r)} missing from the scene)`);
      }
    }
    // Every row root lands under the SAME node name: the kit keys geometry by node name and
    // expects ONE node per kit entry, so the rows merge into `<name>`'s single primitive with
    // each row's `_MATID` intact (normalize merges same-named sources). `exportAbove` bounds the
    // export to its anchor, so a per-material export cannot leak another row's triangles.
    const sources = rowNames
      ? rowNames.map((r) => ({ file: rowGlbs[r], nodeName: name, row: r, face: entry.faces[r], anchor: anchors.get(r), materialMark: ROOT_MARK[r] || null, materialOfRow: r }))
      : [{ file: lod0.outGlb, nodeName: name }];
    if (mode === 'lods') {
      // A row-per-part landmark has exactly one root per row; its LOD1 varies the same rows.
      // LOD1 ships the same row roots (same anchors), exactly like lod0.
      const lod1RowGlbs = rowGlbs
        ? Object.fromEntries(rowNames.map((r) => [r, path.join(tmp, `${name}_lod1.${r}.raw.glb`)]))
        : null;
      const lod1Paths = lod1RowGlbs ? Object.fromEntries(Object.entries(lod1RowGlbs).map(([r, p]) => [r, p])) : null;
      const lod1 = exportStrict({ script: lod1Rel, outGlb: lod1Paths ? null : path.join(tmp, `${name}_lod1.raw.glb`), outByPart: lod1Paths });
      if (lod1.stderr) log(lod1.stderr.trim().split('\n').slice(-5).join('\n'));
      if (!lod1.ok) {
        return fail('eval', `strict forma eval failed for --lod1 (exit ${lod1.exit}${lod1.reason ? `: ${lod1.reason}` : ''})`,
          { observation: lod1.observation || null, exit: lod1.exit });
      }
      if (lod1Paths) {
        // LOD1 ships the same rows (re-exported, so its own anchor counts apply).
        const lod1Parts = (lod1.observation && lod1.observation.parts) || {};
        const lod1Anchors = rowAnchors(rowNames, lod1Parts);
        if (rowNames.some((r) => !lod1Anchors.has(r))) return fail('eval', 'lod1 row root has no anchor root');
        for (const r of rowNames) {
          sources.push({ file: lod1Paths[r], nodeName: `${name}_lod1`, row: r, face: entry.faces[r], anchor: lod1Anchors.get(r), materialMark: ROOT_MARK[r] || null });
        }
      } else {
        sources.push({ file: lod1.outGlb, nodeName: `${name}_lod1` });
      }
    }

    const normalizedGlb = path.join(tmp, `${name}.normalized.glb`);
    let norm;
    try {
      // A station's material plan is authored: forma's per-face material wins where it names
      // a kit row, and the table bands place whatever is un-matted. A landmark may instead
      // declare `materialRows` (forma material name -> kit row, applied before the bands);
      // stations declare `faces`, not `materialRows`, so their path is unchanged.
      const matNames = entry.faces ? entry.faces : null;
      norm = await normalize({ sources, bands, out: normalizedGlb, matNames, materialRows: entry.materialRows || null });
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

    // Only now touch --out, atomically. `outDir` was resolved and proven inside the repo at
    // the args stage.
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
