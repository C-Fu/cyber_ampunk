# Phase 14: Bake Spikes, Pinned Extract & Shared Geo Module - Pattern Map

**Mapped:** 2026-12-06
**Files analyzed:** 14 new/modified (+1 conditional `.gitignore` decision, §Tracking Warning)
**Analogs found:** 13 / 14 (clip algorithm and dynamic-ESM-import are the only no-precedent pieces; both are research-specified)

## Collision & Tracking Warnings (read first)

- **No path collisions.** Verified absent on disk and in `git ls-files`: `toolkit/lib/bake-extract.js`, `toolkit/lib/geo/{project,heights,widths,validity,clip}.js`, `tools/check-geo-module.js`, `tools/check-bake-extract.js`, `tools/simulate-width-solidity.js`, `mods/putrajaya_test/`, `tools/fixtures/geo/`, `.planning/phases/14-…/width-sim/`. Planner may create all of them freely.
- **⚠️ `mods/putrajaya_test/extract/` is NOT gitignored.** `.gitignore` contains exactly: `node_modules/`, `captures/`, `upstream-threejs-conference/`, `experiments/`, `builds/`. `git check-ignore -v mods/putrajaya_test/extract/active.json` returns nothing, and `git ls-files -- mods/` shows generated artifacts under `mods/` ARE tracked (`mods/ampang/overlay/maps/ampang/landuse.png`, `map.json`, …). Consequence: the first bake (~1.2 MB raw tiles + `features.geojson`) will be staged by any blanket `git add -A`. **Planner must lock one:** (A) track the active pin deliberately (matches `mods/` precedent; lets Phases 15–18 + GATE-04 run offline from a fresh clone — orchestrator adds only `<pin>/` + `active.json`, never scratch dirs), or (B) add `mods/putrajaya_test/extract/` to `.gitignore` *before* the first bake commit (leaner repo, but downstream phases then depend on local disk only). Do not put the extract under `builds/` to dodge this — research locks `mods/putrajaya_test/extract/` and `builds/` semantics belong to deploy verbs. This PATTERNS file recommends (A) for the active pin only.
- **⚠️ `--out` containment vs check fixtures:** the forma-build repo-containment guard (copy verbatim, §Shared) rejects `os.tmpdir()` outputs — it is outside `REPO`. `tools/check-bake-extract.js` therefore cannot bake fixtures into an OS temp dir via the verb; it must use a repo-local scratch dir (e.g. `fs.mkdtempSync(path.join(REPO, '.tmp-bake-check-'))`, removed in `finally`) or call the imported `bakeExtract()` function directly. This differs from `serve-contract.selfcheck.js`, whose tmp dir is a *serve root*, not a verb `--out`.
- **⚠️ `tools/fixtures/` does not exist** (tools subdirs are only `landmarks`, `logs`, `schemas`, `screenshots`; grep for `fixtures` in `tools/` = no matches). Research says "colocate under `tools/fixtures/geo/` or phase dir (planner chooses)". Repo precedent is inline synthetic fixtures (`toolkit/lib/serve-contract.selfcheck.js:17-42`) and committed baseline JSON (`assets-src/landmarks/landuse-reference.json`, used by `tools/check-minimap-landmarks.js:27`). Planner should either put fixtures inline/phase-dir or explicitly lock `tools/fixtures/geo/` as a new convention — not silently invent it.
- **⚠️ Dynamic ESM `import()` has no precedent** in the CJS toolkit (package.json has no `"type"` field → CJS everywhere). Research Pattern 1 (`await import('@mapbox/vector-tile')`, `await import('pbf')` inside the async bake verb only) is the first use. Keep it confined to `bake-extract.js`; `toolkit/lib/geo/*` and both checks stay pure CJS with zero imports of these packages (BAKE-05 grep-assert depends on this).

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `toolkit/lib/bake-extract.js` | verb (async service) | fetch → transform → batch write | `toolkit/lib/forma-build.js` | exact (verb shape); network/dynamic-import new |
| `toolkit/index.js` (modified: register verb + flags) | route/registry | request-response | itself — `forma-build` registration lines 60-64 | exact |
| `toolkit/lib/geo/project.js` | utility library | transform (lng/lat ↔ game XZ, tile math) | `toolkit/lib/pixels.js` (pure-lib shape) + `tools/generate-minimap.js:273-282` `projectPlacement` + `tools/generate-map.js:11,19` BOUNDS/`r2` | role-match |
| `toolkit/lib/geo/heights.js` | utility library | transform (resolver + counters) | `toolkit/lib/pixels.js` | role-match (total-function variant) |
| `toolkit/lib/geo/widths.js` | config/table + utility | transform (class → width/type lookup) | `tools/generate-minimap.js:285-302` `KIND_STYLE`/`landmarkDotStyle` + `tools/schemas/map-schema.js:20,98` `roadType` | role-match |
| `toolkit/lib/geo/validity.js` | utility library | transform/validation (classify → repair/drop) | `toolkit/lib/pixels.js:65-69` (reject-don't-misdecode) + `tools/check-minimap-landmarks.js:158-160,301-303` (null → caller fails closed) | partial |
| `toolkit/lib/geo/clip.js` | utility library | transform (Sutherland–Hodgman / Liang–Barsky) | `toolkit/lib/pixels.js` (module shape only) | no algorithm analog (research-specified) |
| `tools/check-geo-module.js` | test (check script) | batch assertions, file-I/O read | `tools/check-minimap-landmarks.js` + `tools/check-serve-contract.js` (`--self-check`) | exact |
| `tools/check-bake-extract.js` | test (check script) | integration assertions + verb spawn | `tools/check-minimap-landmarks.js` + `tools/check-cli-contract.js:6-9,49-55` | exact |
| `tools/simulate-width-solidity.js` | generator script (sim) | batch simulation → JSON artifact | `tools/generate-minimap.js` (raster recipe) + `tools/generate-map.js` (script main/verdict) | role-match |
| Fixtures (`tools/fixtures/geo/**` **or** phase-dir `fixtures/**` — planner locks) | test data | file-I/O | `toolkit/lib/serve-contract.selfcheck.js:17-42` (inline) / `assets-src/landmarks/landuse-reference.json` (committed baseline) | partial — see warning above |
| `package.json` (modified: 3 scripts + 2 devDeps) | config | — | existing `check:*` scripts lines 8-45, `forma:build` line 18 | exact |
| `mods/putrajaya_test/extract/active.json` + `<pin>/{manifest.json,features.geojson,COVERAGE.md,ATTRIBUTION.md,tiles.json,raw/14/{x}/{y}.pbf}` | generated data artifact | file-I/O, batch | `mods/ampang/overlay/maps/ampang/{map.json,landuse.png}` (tracked generated outputs) | partial (pin/manifest layout is new) |
| `.planning/phases/14-…/14-artifact-scan.json`, `.planning/phases/14-…/width-sim/{widths.json,README.md}` | generated evidence | file-I/O | `assets-src/landmarks/landuse-reference.json` via `tools/check-minimap-landmarks.js:207-235` `--snapshot` | role-match |
| `.gitignore` (conditional, only if planner picks tracking option B) | config | — | itself (5-line file, quoted above) | exact |

## Pattern Assignments

### `toolkit/lib/bake-extract.js` (verb, fetch→transform→batch-write) — NEW

**Analog:** `toolkit/lib/forma-build.js` (whole file is the template) + `toolkit/lib/output.js` + `toolkit/index.js:60-64`

**Header pattern** (`forma-build.js` lines 1-13): purpose-on-line-1, why-the-order-matters, usage line, exit-code line. Copy the shape:
```js
// toolkit `forma-build` verb (TOOL-02): forma script → strict eval → normalize →
// lintglb → optional gltf-validator → one kit-ready GLB written atomically.
// ...
// Order of operations matters (T-12-10): eval, normalize and lintglb ALL complete
// before anything is written into --out, and the write itself is tmp + rename. A
// failing verb leaves --out exactly as it found it.
//
//   node toolkit/index.js forma-build <script> --out <dir> --name <twr_x|sign_y>
//        [--lod1 <script>] [--mode lods|single] ... [--pretty]
// Exit codes (via emitResult): 0 ok, 1 operation failure, 2 harness error.
```
For bake: header must state network is confined to this verb, stages are `fetch→decode→dissolve→scan→clip→validity→heights→write`, and the pin is written tmp+rename with `active.json` flipped last.

**Imports pattern** (`forma-build.js` lines 14-21): `node:`-prefixed core only at top; `log` from `./output.js`. Bake adds `node:crypto` (SHA-256) — no top-level ESM deps (dynamic import inside the async function only, per research Pattern 1).

**Stage-named failure pattern** (`forma-build.js` lines 66-68) — copy verbatim, change verb name:
```js
function fail(stage, error, extra) {
  return { ok: false, verb: 'forma-build', stage, error, ...(extra || {}) };
}
```
→ `fail('fetch'|'decode'|'dissolve'|'scan'|'validity'|'heights'|'write', …)`. Research's stage list maps 1:1.

**`--out` repo-containment guard** (`forma-build.js` lines 101-114) — copy verbatim:
```js
const outDir = path.resolve(REPO, flags.out);
const outRel = path.relative(REPO, outDir);
if (outRel.startsWith('..') || path.isAbsolute(outRel)) {
  return fail('args', `--out must be inside the repo: "${flags.out}" resolves to ${outDir}`);
}
```
with `const REPO = path.join(__dirname, '..', '..');` (line 23) — note geo/ verb lives at `toolkit/lib/bake-extract.js`, so `../..` is correct; files inside `toolkit/lib/geo/` would need one more `..` if they computed REPO (they should not — keep REPO in the verb/checks only).

**Nothing-written-until-all-stages-pass + atomic write** (`forma-build.js` lines 238-251, cleanup 274-276): build everything in memory / a tmp scratch, then staging-file + `renameSync` into `--out`; `finally { fs.rmSync(tmp, {recursive:true, force:true}) }`. Bake difference: staging is a whole `<pin>.tmp/` *directory* renamed to `<pin>/`, then `active.json` swapped last; additionally **fail if `<pin>/` already exists** (BAKE-01 no-silent-overwrite — forma-build has no equivalent; this guard is new, place it at the `args`/`write` stage boundary). Progress goes through `log()` → stderr (`output.js` lines 9-12), never stdout.

**Success return shape** (`forma-build.js` lines 257-273): `{ok:true, verb, name, glb: path.relative(REPO,outGlb).split(path.sep).join('/'), bytes, …}` — bake returns `{ok, verb:'bake-extract', pin, manifest: <repo-relative posix path>, featuresSha256, counts?, warnings?}`. Use the same `path.relative(...).split(path.sep).join('/')` idiom for every path in the payload.

**Differs from analog:** async network fetch (no toolkit verb fetches today — `serve.js` is a server, `forma-build.js:101` is the only async-verb precedent); dynamic ESM import (§warning); dated-pin existence guard; `--redecode` offline leg (read raw/ → recompute hash — pure file-I/O, modelled on the verb's own decode stage).

---

### `toolkit/index.js` (modified — verb registration only)

**Analog:** itself, `forma-build` registration (lines 60-64) and `FLAGS_WITH_VALUE` (lines 15-18).

Copy exactly:
```js
const { formaBuild, USAGE: FORMA_BUILD_USAGE } = require('./lib/forma-build.js');
verbs['forma-build'] = (args) => formaBuild(args.flags, args.pos);
verbs['forma-build'].usage = BAKE_USAGE;
```
→ `const { bakeExtract, USAGE: BAKE_USAGE } = require('./lib/bake-extract.js'); verbs['bake-extract'] = (args) => bakeExtract(args.flags, args.pos);`

**Flag registration (critical, WR-01/T-12-01):** `--out` is ALREADY in `FLAGS_WITH_VALUE` (line 18) — do not duplicate. Add only the new value flags `--center`, `--bbox`, `--redecode` to that Set (with a comment in the same style as lines 16-17). `--force-pbf` is boolean → do NOT add (unlisted `--flag` becomes `flags[name]=true`, lines 31-33). Forgetting `--center/--bbox/--redecode` makes their values leak into `pos` positionals (the exact WR-01 bug the comment at lines 12-14 warns about).

**Differs:** nothing — bump no other verb; `main()` (lines 142-162) and the harness-error catch (lines 164-170, exit 2) already handle the new async verb. Planner should also extend `tools/check-cli-contract.js` with a `bake-extract` (no-args) case modelled on its `forma-build` case (lines 49-55) — see check-bake assignment.

---

### `toolkit/lib/geo/project.js` (utility, transform) — NEW

**Analogs:** `toolkit/lib/pixels.js` (pure CJS lib shape), `tools/generate-minimap.js:273-282` (`projectPlacement`), `tools/generate-map.js:11,19` (BOUNDS, `r2`)

**Module shape to copy** — `toolkit/lib/pixels.js` lines 1-6 header + line 348 export:
```js
// Zero-dependency PNG pixel math (Phase 13): decode/encode ... No external
// deps beyond node:zlib — sharp is only a transitive dependency, never declared.
const zlib = require('node:zlib');
...
module.exports = { decodePng, encodePng, luma, hsv, regionStats, diff, selfTest, HUE_CLASSES, connectedComponents, rowPeaks, fitPeriod };
```
→ geo version: header states "the only place lng/lat math lives; zero imports" (pure math needs none — zero `node:` imports is fine and preferable), `module.exports = { toGame, fromGame, metresPerDegree, tileRangeForBbox, lon2tileX, lat2tileY, tileLon, tileLat, … }` at file bottom. No `fs`, no `fetch`, no globals: every function takes explicit `origin` (research §Geo contract) because the bake verb must record origin/factors in the manifest.

**Projection idiom to copy** — `generate-minimap.js` lines 273-282 (exported so checkers use the generator's own projection instead of re-implementing):
```js
function projectPlacement(map, x, z) {
  const b = map.bounds;
  const [w, h] = map.image;
  return [
    Math.round((x - b.minX) / (b.maxX - b.minX) * (w - 1)),
    Math.round((z - b.minZ) / (b.maxZ - b.minZ) * (h - 1)),
  ];
}
```
**Differs:** `project.js` is the inverse direction (lon/lat → game metres, `x=(lon−lon0)·mLon`, `z=−(lat−lat0)·mLat` — sign/index conventions from `generate-map.js:11` BOUNDS `{minX:-1200,maxX:1200,minZ:-1000,maxZ:1000}` + the house axis law `x=+east, z=−north`); no rounding inside `toGame/fromGame` (rounding is a *writer* concern: 7dp in `features.geojson`, `r2()` 2dp `generate-map.js:19` for game-metre outputs in later phases). Exporting the true function (not a copy) is what lets `check-geo-module.js` anchor-test it directly.

---

### `toolkit/lib/geo/heights.js` (utility, transform) — NEW

**Analog:** `toolkit/lib/pixels.js` (pure-lib shape), with inverted error policy.

Copy: line-1 purpose header, constants block at top (`pixels.js` CRC_TABLE lines 8-16 pattern → `LEVELS_FACTOR_M = 3.66`, `DEFAULT_HEIGHT_M`, `CLAMP` — the *only* literals allowed anywhere, per research Pitfall 5), bottom `module.exports = { resolveHeight, DEFAULT_HEIGHT_M, CLAMP, LEVELS_FACTOR_M }` (pixels line 348 idiom; export the constants so bake/check read the same values).

**Differs (load-bearing):** `pixels.js:65-69` *throws* on invalid input ("rejected with an error, never mis-decoded"):
```js
if (!width || !height) throw new Error('decodePng: missing IHDR');
if (bitDepth !== 8) throw new Error(`decodePng: unsupported bit depth ${bitDepth} (8-bit only)`);
```
`resolveHeight` must be a **total function**: junk tags (`height:"high"`, `levels:"yes"`) → `{…, quarantined:true}` + counter increment, never a throw (bake counts quarantined; a throw would fail the whole pin). Header must say so explicitly, mirroring pixels' "never mis-decoded" sentence inverted: "junk is quarantined and counted, never thrown and never silently coerced."

---

### `toolkit/lib/geo/widths.js` (config/table + utility) — NEW

**Analogs:** `tools/generate-minimap.js:285-302` (table + lookup-by-kind), `tools/schemas/map-schema.js:20,98` (`roadType` vocab)

**Table+lookup pattern** (`generate-minimap.js` lines 285-302):
```js
const KIND_STYLE = {
  twin: [255, 205, 50],
  tower: [120, 220, 255],
  ...
};
function landmarkDotStyle(map, assetName) {
  const LMK = require('./landmarks/data.js');
  ...
  return { kind, color: KIND_STYLE[kind] || [120, 220, 255], radius: kind === 'twin' ? 3 : 2 };
}
```
→ `WIDTH_TABLE = { motorway:{width, type}, … }` + `widthForClass(cls)` with the same unknown-key fallback (research: unknown → street 8, counted by caller). Header must cite the sim evidence file + date once locked (research §Width: "copy lockedWidth/type into widths.js with header citing sim output path + date") — same documentary style as `generate-minimap.js:273-274` ("Exported so a checker compares … instead of a re-implementation that can drift").

**Vocab source:** `tools/schemas/map-schema.js` line 20: `const roadType = z.enum(['street', 'avenue', 'boulevard', 'runway']);` exported line 98. `widths.js` must NOT import it (pulls `zod` into the pure geo lib consumers import); instead hardcode only those four strings, and let `check-geo-module.js` assert membership against the schema's enum. Differs from `KIND_STYLE`: values are locked by measured sim evidence (`width-sim/widths.json`), and the check asserts `widths.js ≡ widths.json` equality — the table is data-with-provenance, not authored constants.

---

### `toolkit/lib/geo/validity.js` (utility, validation/transform) — NEW

**Analogs:** `toolkit/lib/pixels.js:65-69` (fail-closed philosophy), `tools/check-minimap-landmarks.js:158-160,301-303` (null → caller hard-fails)

Copy the *policy*, not the throw: `classifyRing/repairBuilding` return `{action:'ok|repaired|dropped', reasons:[…]}` (research §Geo) — unrepairable (bowtie/self-intersecting) is a returned `dropped`, never an exception and never a repaired-by-guessing geometry. The check-minimap idiom to mirror in the bake verb's consumption:
```js
if (!footprint) {
  failures.push({ tree, name: l.name, check: 'footprint', message: `"${l.name}" is not a table landmark with a hull: its footprint cannot be measured` });
}
```
→ bake counts `dropped` per feature and fails closed at stage `validity` above 2% (research thresholds); a missing/unclassifiable footprint is counted, never skipped silently.

**Differs:** pixels throws; validity returns. Shoelace/winding/self-intersection have no codebase analog — pure functions, exported at bottom (pixels line 348 shape), zero imports expected.

---

### `toolkit/lib/geo/clip.js` (utility, transform) — NEW — no algorithm analog

**Analog (shape only):** `toolkit/lib/pixels.js`. Sutherland–Hodgman polygon clip + Liang–Barsky line clip are new code from RESEARCH.md §Geo (plan must implement from the research spec, not from a codebase excerpt — flagged here so the planner does not waste a task searching).

Copy only: line-1 header ("the only clip implementation; bbox rect in lon/lat plane"), bottom `module.exports = { clipPolygonRing, clipLineString }`. **Differs:** operates in lon/lat degrees (not pixels/metres); caller (bake) clips after dissolve only — header should carry that warning verbatim from research anti-patterns ("clipping per tile, then stitching reproduces straight cuts").

---

### `tools/check-geo-module.js` (test, batch assertions) — NEW

**Analogs:** `tools/check-minimap-landmarks.js` (primary), `tools/check-serve-contract.js` lines 1-20,72-83 (`--self-check`), `tools/check-cli-contract.js` (minimal verdict)

**Header pattern** (`check-minimap-landmarks.js` lines 1-16): numbered contract list + Usage + Exit codes — copy this block shape:
```js
// VER-06 gate: the committed minimap and landuse are DERIVED from the landmark table ...
// Usage: node tools/check-minimap-landmarks.js [--trees ampang,metro] [--json] | --snapshot
// Exit codes: 0 pass, 1 a check failed, 2 harness error.
```
→ geo header lists GEO-01..05 checks + `--self-check` + exit codes 0/1/2.

**Imports/REPO pattern** (lines 17-25): `node:fs/os/path`, `const REPO = path.resolve(__dirname, '..');`, then require the unit under test (`const MM = require('./generate-minimap.js')` line 24 pattern → `const { toGame, fromGame, … } = require('../toolkit/lib/geo/project.js')` etc.).

**Arg + failures + verdict pattern** (lines 49-52, 259, 363-379):
```js
function arg(name, def) { const i = process.argv.indexOf(name); return i !== -1 && process.argv[i+1] ? process.argv[i+1] : def; }
...
const ok = failures.length === 0;
const out = { ok, verdict: ok ? 'PASS' : 'FAIL', trees: report, ..., failures };
...
main().then((c) => { process.exitCode = c; }, (e) => { console.error('HARNESS ERROR:', e); process.exitCode = 2; });
```
Final line must be a single JSON verdict (`{ok, verdict:'PASS'|'FAIL', failures, …}` — check-cli-contract lines 57-59 is the minimal form) and exit 0/1, harness 2. Copy the **newer** 0/1/2 discipline (check-minimap/check-serve), not check-cli-contract's 0/1-only ending.

**`--self-check` negative-fixture pattern** (`check-serve-contract.js` lines 9-14, 72-83): the wrapper must PASS (exit 0) while inner deliberately-wrong cases are *detected*:
```js
// --self-check runs the real server against a staged fixture (must PASS), then
// three deliberately wrong servers (must make their marker FALSE): ...
...
if (process.argv.includes('--self-check')) return selfCheck();
```
→ geo `--self-check`: mirrored-x / mirrored-z transforms and junk height tags must be **detected as failures by the assertions**, while the check itself exits 0. Do not implement self-check as "expect exit 1" — that inverts the house pattern.

**Differs:** unit-scale, in-memory assertions (round-trip <1 m over a grid, quadrant anchors, resolver junk table, bowtie/winding/hole fixtures) — no PNG/tree walking like check-minimap; only file read is `width-sim/widths.json` equality (missing file = hard failure, per check-minimap lines 295-296 "never silently skipped" rule).

---

### `tools/check-bake-extract.js` (test, integration assertions) — NEW

**Analogs:** `tools/check-minimap-landmarks.js` (artifact-vs-manifest assertions), `tools/check-cli-contract.js` lines 6-9,49-55 (spawn the real verb), `toolkit/lib/serve-contract.selfcheck.js` lines 33-48 (throwaway staging)

**Verb-spawn pattern** (`check-cli-contract.js` lines 6-9):
```js
function run(args) {
  const r = spawnSync(process.execPath, ['toolkit/index.js', ...args], { encoding: 'utf8' });
  return { stdout: r.stdout, exit: r.status };
}
```
+ its `forma-build` no-args case (lines 49-55) is the exact template for a `bake-extract` no-args/`--redecode` case: one JSON object, `verb:'bake-extract'`, exit 1 on usage error. Use `spawnSync` (not import) for at least the contract cases so the registry + FLAGS_WITH_VALUE wiring is itself under test.

**Staging pattern** (`serve-contract.selfcheck.js` lines 33-48): `fs.mkdtempSync(path.join(os.tmpdir(), …))` + `realpathSync.native` — **with the §warning deviation**: bake `--out` must be repo-contained, so stage under `path.join(REPO, '.tmp-bake-check-')` (mkdtemp prefix inside repo) and `fs.rmSync(…, {recursive:true, force:true})` in `finally` (serve-contract.selfcheck lines 111-119 exit shape; forma-build lines 274-276 cleanup shape). Never write fixtures under `mods/putrajaya_test/` or `captures/` (capture-pristine gate).

**Artifact assertion pattern** (`check-minimap-landmarks.js` lines 295-296, 364-376): missing manifest field / missing `ATTRIBUTION.md` / hash mismatch = entry in `failures[]` with `{check, message}`, final JSON verdict line, exit 0/1/2 via `main().catch(HARNESS ERROR → 2)` (line 379). SHA-256 recompute idiom: `tools/generate-map.js:1454` `require('node:crypto').createHash('sha256').update(json).digest('hex')`.

**Differs:** exercises network-free legs only (`--redecode`, tiny synthetic fixtures, fail-closed >2% drop, overwrite refusal) — live fetch is a one-off execution smoke, not a check (research Validation). Offline/no-fetch assertion is a string scan over `toolkit/lib/geo/**` + checks (BAKE-05), modelled on the failures-array style above.

---

### `tools/simulate-width-solidity.js` (generator script, simulation) — NEW

**Analogs:** `tools/generate-minimap.js` (raster recipe — the substance), `tools/generate-map.js` (script shape)

**Raster primitives to copy verbatim** (`generate-minimap.js` lines 47-80): `makeCanvas`, `setPx`, `fillRect`, `strokeLine` (disc-stamp). Research confirms these are NOT exported (exports line 306 are only `{render, projectPlacement, KIND_STYLE, landmarkDotStyle}`) — so the sim carries its own copy and its header cites the source lines, exactly as research §Width prescribes. Do NOT copy `require('sharp')` (line 9) or the sharp blur (lines 254-260): sharp is transitive/unlisted in package.json; sim works on raw `Uint8ClampedArray` + its own 2×2 box downsample.

**Landuse recipe constants** (`generate-minimap.js` lines 169-252): base `[1,255,0]` (line 170), water `[1,0,0]` (line 177), curb `[70,255,220]` at `width/2+5` (lines 209-216), edge `[132,255,128]` at `width/2` (lines 220-227), asphalt `[158,255,128]` at `width/2−1.2` (lines 230-239), paint order base→water→curb→edge→asphalt→bridges (lines 242-252). Sim header must document these as mirrored-from-generate-minimap with line refs (house documentary style).

**Script shape to copy** (`generate-minimap.js` lines 265-271, 304-306; `generate-map.js` lines 21-28, 1434, 1459):
```js
if (require.main === module) main().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
module.exports = { render, projectPlacement, KIND_STYLE, landmarkDotStyle };
```
→ main-guard + exports, so `check-geo-module.js` can import helpers without running the sim. Human progress lines via `console.log` are correct here (generator scripts are not toolkit verbs — cf. `generate-minimap.js:262`, `generate-map.js` summary block); final machine output is the written `widths.json`, plus a one-line JSON verdict as the LAST stdout line (generate-map lines 1434, 1455 idiom). If synthetic fixtures need pseudo-random jitter, copy `mulberry32` (generate-map lines 21-28) — deterministic seed, no `Math.random`.

**Differs:** it's a measurement/sim deliverable, not a gate — exit 0 on successful write, 2 harness; its *output artifact* is what `check-geo-module.js` gates against. Output dir is the phase dir `width-sim/` (research), written with `JSON.stringify(…, null, 2) + '\n'` (check-minimap snapshot line 230 idiom) and sorted keys (line 189 idiom).

---

### Fixtures (location planner-locked) — NEW

**Analogs:** `toolkit/lib/serve-contract.selfcheck.js:17-18,39-42` (inline tiny constants + tmp writes), committed-baseline pattern `tools/check-minimap-landmarks.js:27,207-235`

Copy whichever the planner locks, with these house rules: fixtures are tiny, synthetic, network-free, and committed (phase dir is tracked — `git ls-files` shows 14-CONTEXT/RESEARCH/VALIDATION tracked); a fixture a check cannot load is a hard failure, never a skip (check-minimap lines 295-296). **Differs:** no `tools/fixtures/` directory exists today (§warning) — phase-dir `fixtures/` or inline-in-check are the precedent-consistent choices.

---

### `package.json` (modified) — scripts + devDependencies

**Analog:** existing scripts block lines 6-48; devDeps lines 53-61.

Copy naming: `check:<kebab>` → `"check:geo": "node tools/check-geo-module.js"`, `"check:bake": "node tools/check-bake-extract.js"` (cf. `check:minimap-landmarks`, `check:forma-contract`); verb-namespace for bake → `"bake:putrajaya": "node toolkit/index.js bake-extract …"` (cf. `forma:build` line 18, `landmark:build` line 16). Insert `check:geo`/`check:bake` adjacent to the other `check:*` entries. devDeps stay alphabetical: `"@mapbox/vector-tile": "^3.0.0"` before `@gltf-transform/core`, `"pbf": "^5.2.1"` between `meshoptimizer` and `playwright-core`. **Differs:** nothing structural; planner must not add `earcut`/`maplibre-gl` (research locks them out of Phase 14).

---

### `mods/putrajaya_test/extract/**` (generated artifacts) — NEW

**Analog:** `mods/ampang/overlay/maps/ampang/{map.json,landuse.png,minimap.png}` (tracked generator outputs) for the principle "generated map data lives under `mods/<world>/` and is tracked"; JSON write idiom `JSON.stringify(…, null, 2) + '\n'` (check-minimap line 230; compact `JSON.stringify(map)` in generate-map main is the alternative — research locks deterministic pretty/sorted output for manifest, so use the snapshot idiom).

**Differs:** pin layout (`active.json` pointer + dated `<pin>/` + `raw/` tiles + per-tile SHA-256 in manifest) has no precedent — implement from RESEARCH.md §Census + §Recommended Project Structure. Tracking decision per §Tracking Warning (planner locks A-track vs B-gitignore *before* first bake).

### Phase-dir evidence: `14-artifact-scan.json`, `width-sim/{widths.json,README.md}` — NEW

**Analog:** `assets-src/landmarks/landuse-reference.json` baseline recordings (`check-minimap-landmarks.js:207-235`): JSON with provenance notes + recorded date, written deterministically, later asserted by the check. Copy that documentary header style (`why:`/`recorded:` fields, lines 208-214) for both evidence files. Small, tracked under `.planning/` — no gitignore issue.

## Shared Patterns

### Purpose header + `node:` imports + CJS exports (every new JS file)
**Source:** `toolkit/lib/forma-build.js:1-21`, `toolkit/lib/pixels.js:1-6,348`, `tools/check-minimap-landmarks.js:1-25`
Line 1 states purpose (+ TOOL/GEO id); verbs/checks add Usage + Exit codes lines. Core imports use `node:` prefix (`node:fs`, `node:path`, `node:crypto`, `node:os`, `node:process`). `module.exports = { … }` at bottom; scripts add the `if (require.main === module)` guard (`generate-minimap.js:304`).

### One JSON object on stdout (toolkit verbs only)
**Source:** `toolkit/lib/output.js:1-14`, `toolkit/index.js:1-4,161-170`
```js
// Structured JSON output helpers — the CLI's stdout contract (CLI-08):
// exactly one JSON object per invocation; all logging goes to stderr.
function emitResult(payload, pretty) {
  const json = JSON.stringify(payload, null, pretty ? 2 : 0);
  process.stdout.write(json + '\n');
  process.exit(payload.ok ? 0 : 1);
}
function log(...args) { console.error(...args); }
```
Apply to: `bake-extract` (via `index.js` dispatch — the verb returns an object, never prints). Checks use their own final verdict line (§check pattern); generators/sim use human logs + last-line JSON (`generate-map.js:1434,1455`).

### Stage-named failures + nothing written unless all stages pass
**Source:** `toolkit/lib/forma-build.js:6-8,66-68,238-276`
`fail(stage, error, extra)` helper; all compute/lint/gate stages complete in tmp before `--out` is touched; write is staging+rename; `finally` removes tmp. Apply to: bake verb (stages fetch/decode/dissolve/scan/clip/validity/heights/write) — a >2%-drop validity failure writes no pin and leaves the previous `active.json` untouched.

### `--out` repo containment
**Source:** `toolkit/lib/forma-build.js:23,105-114` (`REPO = path.join(__dirname,'..','..')`; `path.relative` escape + cross-drive `path.isAbsolute` check at the `args` stage). Apply to: bake verb verbatim. Consequence for checks: fixtures bake repo-locally (§warning).

### Exit codes 0 / 1 / 2 with HARNESS ERROR
**Source:** `tools/check-minimap-landmarks.js:16,379`, `tools/check-serve-contract.js:14,72-83`, `toolkit/index.js:164-170`
0 pass, 1 check/operation failed, 2 harness error via `main().catch(e => { console.error('HARNESS ERROR:', e); process.exit(2); })`. Apply to: both new checks, the sim script, and (via index.js) the bake verb.

### Fail-closed on missing artifacts (never skip)
**Source:** `tools/check-minimap-landmarks.js:295-296` — "no baseline entry … is a HARD FAILURE — an unmatched name is never silently skipped". Apply to: check-geo (missing `widths.json`), check-bake (missing manifest fields, tiles, attribution), bake validity gate (>2% → stage `validity` exit 1, no pin).

### Deterministic JSON + repo-relative posix paths + SHA-256
**Source:** `tools/check-minimap-landmarks.js:189,230` (sorted keys; `JSON.stringify(ref,null,2)+'\n'`), `toolkit/lib/forma-build.js:261` (`path.relative(REPO,p).split(path.sep).join('/')`), `tools/generate-map.js:1454` (`createHash('sha256')`). Apply to: manifest/features/evidence writes; per-tile hashes in bake; `featuresSha256` recompute in `--redecode` and check-bake.

### `--self-check` must pass while detecting wrong fixtures
**Source:** `tools/check-serve-contract.js:9-14,72-83` + `toolkit/lib/serve-contract.selfcheck.js:101-119`. Apply to: `check-geo-module.js --self-check` (mirrored transforms / junk tags detected internally, wrapper exits 0).

## No Analog Found

| File / piece | Role | Data Flow | Reason |
|------|------|-----------|--------|
| `toolkit/lib/geo/clip.js` (algorithms) | utility | transform | No polygon/line clipping exists in the repo (grep: no Sutherland–Hodgman/Liang–Barsky). Module *shape* copies `pixels.js`; algorithms come from RESEARCH.md §Geo contract. |
| Dynamic ESM `import()` inside bake verb | verb internals | fetch/decode | First ESM-only dep reach-in in a CJS toolkit (research Pattern 1, probe-verified). No codebase excerpt exists; planner plans it as new-but-confined. |
| Seam-splice dissolve (`dedupe→splice→scan`) inside `bake-extract.js` | verb stage | transform | No geometry-union/fusion code exists; algorithm is research Pattern 3, gated by the measured artifact scan + PBF fallback. |
| Pinned-extract layout (`active.json` + dated pin + `raw/`) | generated artifact | file-I/O | `mods/` precedent covers tracked generated maps only; pin/pointer layout is research-specified (§Architecture). Tracking choice still open (§Tracking Warning). |

## Metadata

**Analog search scope:** `toolkit/index.js`, `toolkit/lib/{forma-build,output,serve,pixels,serve-contract.selfcheck}.js`, `tools/{check-cli-contract,check-minimap-landmarks,check-serve-contract,generate-map,generate-minimap}.js`, `tools/schemas/map-schema.js`, `package.json`, `.gitignore`, `git ls-files` / `git check-ignore` over `mods/`, `tools/fixtures/`, and all Phase-14 target paths
**Files scanned:** 14 target files classified; 11 analog files read in full or targeted sections (serve.js header only — not a shape analog beyond header/imports)
**Pattern extraction date:** 2026-12-06
