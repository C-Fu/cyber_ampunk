---
phase: 12-forma-adoption-landmark-kit
reviewed: 2026-12-04T00:00:00Z
depth: deep
files_reviewed: 76
files_reviewed_list:
  - package.json
  - toolkit/lib/forma-build.js
  - toolkit/lib/gltf-validator.js
  - toolkit/lib/lintglb.js
  - toolkit/lib/pack.js
  - toolkit/lib/output.js
  - toolkit/lib/verify.js
  - toolkit/lib/deploy.js
  - toolkit/lib/serve.js
  - toolkit/index.js
  - tools/landmarks/data.js
  - tools/landmarks/forma.js
  - tools/landmarks/forma-run.mjs
  - tools/landmarks/normalize.js
  - tools/landmarks/build.js
  - tools/landmarks/glyphs.js
  - tools/landmarks/kl-tower.forma
  - tools/landmarks/kl-tower-lod1.forma
  - tools/landmarks/saloma.forma
  - tools/landmarks/saloma-lod1.forma
  - tools/landmarks/ampang-point.forma
  - tools/landmarks/ampang-point-lod1.forma
  - tools/landmarks/batu-caves.forma
  - tools/landmarks/twr_lrt_cempaka.forma
  - tools/landmarks/twr_lrt_cahaya.forma
  - tools/landmarks/twr_lrt_pandan_indah.forma
  - tools/landmarks/lrt-station.forma.tmpl
  - tools/build-lrt-stations.js
  - tools/check-landmarks.js
  - tools/check-landmark-kit.js
  - tools/check-landmark-pack.js
  - tools/check-lrt-bands.js
  - tools/check-lrt-names.js
  - tools/check-lrt-text.js
  - tools/check-glyph-legibility.js
  - tools/check-minimap-landmarks.js
  - tools/check-requirements-12.js
  - tools/check-forma-build-contract.js
  - tools/check-forma-install.js
  - tools/check-forma-part.js
  - tools/check-merge-contract.js
  - tools/check-gltf-validator.js
  - tools/check-capture.js
  - tools/check-map-bounds.js
  - tools/check-cli-contract.js
  - tools/generate-minimap.js
  - tools/generate-map.js
  - tools/merge-into-kit.js
  - tools/capture-landmarks.js
  - tools/preview-landmarks.js
  - tools/patch-bounds.js
  - tools/run-verify-gate.js
  - tools/schemas/map-schema.js
  - tools/schemas/kit-schema.js
  - assets-src/landmarks/landuse-reference.json
  - mods/ampang/overlay/models/game/city/kit.json
  - mods/ampang/overlay/maps/ampang/map.json
  - mods/ampang/overlay/maps/metro/map.json
  - docs/modding-guide.md
  - docs/engine/map-city-kit.md
  - docs/engine/asset-conventions.md
findings:
  critical: 3
  warning: 5
  info: 4
  total: 12
status: issues_found
---

# Phase 12: Code Review Report

**Reviewed:** 2026-12-04
**Depth:** deep (standard + cross-file call-chain / data-flow tracing)
**Files Reviewed:** 76 changed under `toolkit tools mods assets-src package.json docs README.md` (diff base `71a148d`)
**Status:** issues_found

## Summary

Phase 12 lands a real capability: forma-authored landmarks (`twr_kl_tower`, `twr_saloma_link`, `twr_ampang_point`, three `twr_lrt_*` stations, `twr_batu_caves` + the KLCC twins) flow through `forma-build` → `normalize` → `merge-into-kit` into the captured `kit.glb`/`kit.json`, with stride-6 placement rows, derived minimap/landuse, and a thickets of gates. The material plan (one named root per kit row → per-vertex `_MATID` VEC4) is sound and the pack-time negative fixtures (`drop-station` / `rename-tower` / `strip-matid`) genuinely fail. Regeneration is **deterministic** (`generate-map` + `generate-minimap` re-run byte-identically; `forma-build` two-run output is byte-identical; `git status` stays clean).

The concern is that **several gates report success over data that is provably wrong**, so they cannot be trusted as evidence:

- `kit.json`'s declared `lods[].tris` disagree with the geometry that actually ships for 6 of 9 landmarks. `twr_lrt_pandan_indah` ships **7 836** tris (its one primitive holds all six row roots) while declaring **3 480** — a 2.25× understatement, and only 164 tris under the 8 000 gate budget. `check-landmarks` gates the budget on the *declared* value, so a stale table can hide a blown budget. `build.js` already computes a `tris-vs-table` mismatch but only records it in a step, and its `merge` step swallows failure into `steps.merge.ok:false` rather than failing the run.
- `check-landmark-kit.js` (the "admission control" gate) is **blind in both directions** to a landmark renamed/added/removed in only one of `kit.json` ↔ `kit.glb` (proved with two probes).
- `check-minimap-landmarks.js`'s landuse "unchanged" assertion **silently no-ops for all three LRT stations**, because `landuse-reference.json` still keys them `sign_lrt_*` while the map/table use `twr_lrt_*`. `ref` lookup returns `undefined` and `classOk = `!want` → `true` (line 163).
- `forma-build.js` writes its `--out` destination by `path.join(REPO, flags.out)`, which is **not** containment: `--out ../../../../Windows/System32` resolves to `X:\Windows\System32`.
- The verb resolves `script` against `REPO` for the existence check (line 120) but then passes the **raw argv** `script` into `exportStrict` (line 145), so a relative script path fails unless the process cwd is the repo root.

Correctness of the shipped geometry itself looks good: frames decode to identity TRS with baked float POSITIONs, hulls match the table, stride-6 placements round-trip, glyph output has no cross-glyph quad-overlap or invisible bars, and the pack-time landmark resolver correctly rejects dangling names. The defects are in **verification honesty** and **tool robustness**.

## Critical Issues

### CR-01: Declared landmark triangle counts drift from shipped geometry; tri-budget gate reads the stale value

**File:** `mods/ampang/overlay/models/game/city/kit.json` (6 entries) — gate in `tools/check-landmarks.js:184-188`, producer `tools/landmarks/build.js:75-79`, `tools/merge-into-kit.js:262`
**Issue:** For every LRT station the single shipped primitive carries all six row roots, so the node's real triangle count is far above the table. Decoded from the shipped `kit.glb`:

| landmark | declared `lods[0].tris` | actual node tris | ratio |
|---|---|---|---|
| `twr_lrt_cempaka` | 3132 | 7612 | 2.43× |
| `twr_lrt_cahaya` | 2972 | 6856 | 2.31× |
| `twr_lrt_pandan_indah` | 3480 | **7836** | 2.25× |
| `twr_batu_caves` | 1214 | 1150 | 0.95× |
| `twr_klcc_1` | 420 | 164 | 0.39× |
| `twr_klcc_2` | 420 | 140 | 0.33× |

`twr_kl_tower`, `twr_saloma_link`, `twr_ampang_point` match. `check-landmarks.js:185-187` derives the budget from the **declared** array (`const declared = [...lods.map(l => l.tris||0)].sort(...)`), then fails only if `tris.lod0 > 8000`. So `twr_lrt_pandan_indah` passes the LOD0 budget gate with 7836 real tris against a declared 3480 — a further 0.3% growth and the 8k budget (the documented "captured kit max" contract, `docs/engine/asset-conventions.md:23`) is blown, undetected. `build.js:75-78` already knows this (`trisMatch = obsTris.every((t,i) => tableTris[i] === undefined || tableTris[i] === t)`) but never fails on it, and `build.js:87-89` records `merge` failure as `ok:false` in a step rather than aborting — so the drift survives. The `docs/engine/map-city-kit.md` §per-row-export paragraph ("Row triangle counts are therefore exact per part") is the opposite of what the data records.

**Fix:** Make the gate read the **decoded** node tri count, not the table. In `check-landmarks.js`, replace the declared-array budget block with a per-LOD `decodedTriCount(cityDir/kit.glb, lod.node)` (the same `@gltf-transform` read `decodedYExtent` already does) and fail on `actual > 8000`. Then correct the table: for a merged multi-root node the honest value is the node's primitive count (3132→7612 etc.), and change `build.js` to `process.exit(1)` on `tris-vs-table` mismatch and on `merge.ok === false`.
```js
// check-landmarks.js  (inside the `if (lod0Node && placement)` block)
const extTris = await decodedTriCount(path.join(cityDir, 'kit.glb'), lods[0].node);
if (extTris != null && extTris > 8000) failures.push({ name, check: 'tris', message: `shipped lod0 ${extTris} > 8000` });
```
**Prove:** re-run `node tools/check-landmarks.js --all` after the fix; `twr_lrt_pandan_indah` must report 7836 and the table/kit.json must equal that. A negative fixture that pads one station by +300 tris must now FAIL.

### CR-02: `check-landmark-kit` cannot detect a landmark present in one name-space but not the other (neither direction)

**File:** `tools/check-landmark-kit.js:48-100`
**Issue:** The registry gate only iterates `expect` (a caller-supplied name list) and for each checks it *exists* in both spaces. It never iterates the *actual* contents to find orphans. Two probes (temp copies of `mods/ampang`) prove this:

1. Rename `twr_lrt_cempaka`→`twr_ghost_station` **in `kit.json` only** (the `.glb` node and both map `assets[]` untouched) → `--expect twr_kl_tower` returns `ok:true, failures:[]`.
2. Remove `twr_lrt_cempaka` from `kit.json` **only** (`.glb` node + map entries still reference it) → `ok:true, failures:[]`.

In case 1 the bundle's name-keyed `kit.towers.find(name)` now returns `undefined` for the map's `twr_lrt_cempaka` (a map asset with no kit entry → "the bundle would null the whole landmark set"), and case 2 has the mirror-image dangling reference. Both are the exact failures `check-landmarks.js`'s `resolveLandmarks` (`tools/check-landmarks.js:371-375`) is written to catch, but `package.json`'s `check:landmark-kit` is `--expect twr_kl_tower` only, so ordinary `npm run check:landmark-kit` never reaches them. The unit that is supposed to be the four-way registry check is a presence probe, not a registry check.

**Fix:** After the `expect` loop, add a closure pass over the union:
```js
const inKit = new Set(towerNames), inGlb = new Set((glb.nodes||[]).filter(n=>n.mesh!==undefined).map(n=>n.name)), inMap = new Set(maps.flatMap(m=>m.map.landmarks?.assets||[]));
for (const n of new Set([...inKit,...inGlb,...inMap])) {
  if (/^(twr|bld|sign)_/.test(n)===false) continue;                 // limit to kit-name form
  if (!inKit.has(n)) failures.push({name:n,check:'kit-missing',message:'in kit.glb/map but not kit.json'});
  if (kitlands(n) && !inGlb.has(n)) failures.push({name:n,check:'glb-missing',message:'in kit.json but no .glb node'});
  if (kitlands(n) && !inMap.has(n)) failures.push({name:n,check:'map-missing',message:'in kit.json but not placed in a map'});
}
```
(Where `kitlands` is "a table landmark", to avoid flagging the 24 captured gallery towers `twr_00..` that are legitimately unplaced.)
**Prove:** re-run the two probes above; both must now FAIL with `kit-missing` / `glb-missing`.

### CR-03: `check-minimap-landmarks` landuse assertion silently disabled for the three LRT stations

**File:** `assets-src/landmarks/landuse-reference.json:47-61,120-134` and `tools/check-minimap-landmarks.js:161-164`
**Issue:** The reference is keyed `sign_lrt_cempaka`/`sign_lrt_cahaya`/`sign_lrt_pandan_indah` (the pre-rename names) but the map `landmarks.assets`, the table and the kit are `twr_lrt_*`. The checker does `const want = ref.trees[tree].landmarks[l.name]` and sets `classOk = !want || near(cls, want.landuse)`. With `want === undefined`, `classOk` is forced `true`. Probe: for both `ampang` and `metro`, 3 of 9 landmark rows have `NO REF ENTRY -> landuse assertion skipped`. So the "a landmark does not repaint the driving surface" (VER-06 §3) invariant — the whole point of the reference snapshot — is unenforced for the three largest footprints (55×37 m each). The 2048² landuse PNG rewrite in this phase (90 975→98 379 bytes) did repaint ground under those stations, and nothing measured it.

**Fix:** Regenerate the reference under the current names (or rename keys to `twr_lrt_*`), and make a missing reference **fail** rather than pass:
```js
const classOk = !!want && near(cls, want.landuse);
if (!want) failures.push({ tree, name: l.name, check: 'reference', message: 'no pre-landmark reference for this landmark' });
```
**Prove:** rename the keys in `landuse-reference.json` → `node tools/check-minimap-landmarks.js --json` must keep PASS; then perturb one station's apron colour in `generate-minimap.js` and confirm the check now FAILS with `landuse` (previously it passed).

## Warnings

### WR-01: `forma-build --out` is not path-contained (`path.join(REPO, flags.out)` escapes on `..`)

**File:** `toolkit/lib/forma-build.js:224`
**Issue:** `path.join(REPO, '../../../../Windows/System32')` normalises to `X:\Windows\System32` (verified). `--out` is a CLI argument; a typo'd or hostile `--out` writes `kit.glb` outside the repo. The `--entries` file is safe (`path.join(REPO, …)` for a file is *also* escapable by `..`, but the read is a JSON parse and fails closed), the `--out` write is not. Note: the *script* path takes the opposite bug (WR-02), so the two path handling styles disagree.
**Fix:** resolve and verify containment:
```js
const outDir = path.resolve(REPO, flags.out);
const rel = path.relative(REPO, outDir);
if (rel.startsWith('..') || path.isAbsolute(rel)) return fail('args', `--out must be inside the repo: ${flags.out}`);
```
**Prove:** `node toolkit/index.js forma-build … --out ../../escape` must exit 1 with an `args` stage instead of writing to `X:\escape`.

### WR-02: `forma-build` passes the raw relative `script` to `exportStrict`; fails from any cwd ≠ repo root

**File:** `toolkit/lib/forma-build.js:120` vs `:145`
**Issue:** Line 120 computes `scriptRel = path.join(REPO, script)` and checks `fs.existsSync(scriptRel)`, but line 145 calls `exportStrict({ script, … })` with the **original argv** value. `forma.js:46` then does `fs.existsSync(script)` against the process cwd. Probe: run `node X:\…\toolkit\index.js forma-build tools/landmarks/kl-tower.forma …` from `C:\Users\…\Temp` → `Error: forma script not found: tools/landmarks/kl-tower.forma` even though the file exists. `check-gltf-validator.js` and `check-forma-build-contract.js` only pass because they run from the repo cwd. Any CI or tool invoked from elsewhere silently mis-resolves.
**Fix:** pass the resolved path: `exportStrict({ script: scriptRel, … })` (and `flags.lod1` → `lod1Rel` at line 178).
**Prove:** the cwd probe above must now succeed.

### WR-03: `check-glyph-legibility` only inspects `quads`; a swallowed or invisible *bar* is not caught

**File:** `tools/check-glyph-legibility.js:46`
**Issue:** Line 46 is `const lost = swallowed(textBoxes(ch).quads.map(q => q.box));` — bars are excluded from the swallow test, yet the file's own header says "a bar whose box is swallowed by a later block is invisible (…)". The shipped font currently has no swallowed bars (verified: 0 bars fully inside a block for `CEMPAKA`/`PANDAN INDAH`/`CAHAYA`), so this is latent, but a future glyph edit that buries a bar inside a block would ship invisible ink past this gate.
**Fix:** run `swallowed` over `textBars(ch).bars` too, and require the glyph to have `quads.length + bars.length > 0` after the swallow filter.
**Prove:** temporarily add a bar fully inside the `A`'s triangle block and confirm the check FAILS.

### WR-04: `merge-into-kit.js` distinguishes failure by `process.exitCode = 1` *after* both files are written; a partial failure leaves a written kit that a caller may consume

**File:** `tools/merge-into-kit.js:334-348`
**Issue:** The mesh-name one-per-node assertion (line 334) and the fitted-TRS assertion (line 347) set `process.exitCode = 1` but do **not** `process.exit(1)` — the function has already `fs.writeFileSync(jsonOut)` (line 285) and `io.write(glbOut, kit)` (line 278) by then. So on failure the bad kit is on disk and the process still exits non-zero; a caller that chains `merge → check-landmarks` in one shell line with `&&` will *not* run the check (exit code short-circuits) but a caller that ignores the code (or a human running the next step) picks up the corrupt kit. The other error paths in the same function correctly `process.exit(1)` before writing (lines 132, 300-304).
**Fix:** move both assertion blocks *above* the write, or `throw`/`process.exit(1)` before lines 277/285 and delete the partial output on failure.
**Prove:** force a mesh-name clash in a temp copy and confirm no `kit.glb` remains.

### WR-05: `verify.js` `mapNameMatches` widened to accept any `modDeclaredName`; `servedNameOk` helper added but unused

**File:** `toolkit/lib/verify.js:771-774`, `:946`, `:1133-1135`
**Issue:** Phase 12 changed the map-name assertion from `observed === expected` to `observed === expected || (expected === 'metro' && modDeclaredName !== null && observed === modDeclaredName)`. For the default (no `--map-name`) select scenario, this means *any* build that declares a mod name passes the `metro` gate without proving the served body is actually the Ampang map — it only proves the body's `name` equals the build's declared mod name. A build whose `maps/metro/map.json` is a broken stub that happens to carry `name:"ampang"` would pass. Line 946 defines `servedNameOk` and never uses it (line 774 duplicates the logic inline; line 1133 re-implements it a third time) — three copies of one predicate, one of them dead, so a future edit to one copy silently diverges.
**Fix:** use the one `servedNameOk` helper at all three sites, and additionally assert `declaredMapName` (the on-disk map's `name`) matches `observedMapName` so the served body and the on-disk declaration cannot disagree. Keep the Ampang-over-`metro`-tree allowance but make it check the served path is `/maps/metro/map.json`.
**Prove:** serve a build whose `maps/metro/map.json` is the Ampang map but whose served bytes carry `name:"metro"` — the stricter check must FAIL.

## Info

### IN-01: `check-lrt-text.js` height axis comment vs code

**File:** `tools/check-lrt-text.js:26`
**Issue:** The comment says the bbox is "rotated to Y-up, so … z (height)" but `height = text.bbox_max[2] - text.bbox_min[2]` reads index 2. This is only correct if the observation bbox is Z-up (forma's native), which contradicts the comment; the `minHeight` assertion therefore depends on a reading the comment mis-describes. It works today (the station part spans z 10.2..20.6 = 10.4 m > 1.4) but the axis is unverified against the exporter.
**Fix:** assert the height on the axis the observation actually uses, or change the comment to say the bbox stays in forma's Z-up frame.

### IN-02: `check-capture.js` writes its PASS/FAIL JSON on the last line only under `--json`; the flag has no positional constraint

**File:** `tools/check-capture.js:76,80`
**Issue:** `process.argv.includes('--json')` is checked after the human summary is printed; fine. But the flag is unbounded — `node tools/check-capture.js --dir X --json` and `node tools/check-capture.js --json --dir X` behave the same, while `inspect-verdict --run` reads the *last* line; a stray later `console.log` in the DIVERGED branch (line 81-82 prints the FAIL JSON after the RESULT line) is correct today but fragile. Low priority.
**Fix:** emit the JSON first and the human summary last, or print the JSON *only* when `--json` and suppress the human RESULT line in that mode.

### IN-03: `check-lrt-bands` validates the persisted source (`twr_lrt_*.opt.glb`), not the deployed `kit.glb` it separately locates

**File:** `tools/check-lrt-bands.js:84-88`
**Issue:** `src` points at `assets-src/landmarks/${l.name}.opt.glb` and that is what `readGlb(src)` (line 126) measures. The `deployed` path is computed (line 86) and checked only for *existence* (line 88) — never decoded. So the row plan is proven for the source, not for the file the game loads. `merge-into-kit` could in principle perturb `_MATID` and this gate would not see it (it happens not to today).
**Fix:** run the same row-partition assertion on `deployed` (or assert `src` and the matching kit node have equal per-row tri counts).

### IN-04: Stale tri counts in the phase summary; `sign_lrt_*` reference keys survive the rename

**File:** `.planning/phases/12-forma-adoption-landmark-kit/12-04-SUMMARY.md:16`, `assets-src/landmarks/landuse-reference.json:47`
**Issue:** The 12-04 summary advertises "2 636 / 2 524 / 3 518 tris" for the stations, which matches neither the declared table (3132/2972/3480) nor the shipped geometry (7612/6856/7836), and still calls the assets `sign_lrt_*`. The landuse reference also carries `sign_lrt_*` keys. Per the phase goal, all landmark assets are `twr_`-named and no `sign_lrt_*` should remain — the rename is complete in code/data but not in these two artifacts.
**Fix:** correct the summary's numbers (or delete the stale note) and rename/regenerate the reference keys (see CR-03).

---

## Verified-good (for the fixer's context — do not regress)

- Color/MATID plan: every `kind:'sign'` landmark's `faces` row exists in `PALETTE`; template `mat("kit_row", …)` per row root; `normalize` writes VEC4 `_MATID`, `.x` = row.
- Geometry in `kit.glb`: landmark nodes decode with **identity TRS** (fitted, baked float VEC3), hulls equal the table exactly (`bad 0` for all 9), station rows span their `EXPECT` windows.
- Stride-6 placements round-trip exactly against the table in **both** `ampang` and `metro` (`bad 0`).
- Determinism: `generate-map.js` re-run leaves `git status` clean; `generate-minimap.js` ampang vs metro output byte-identical; `forma-build` two runs byte-identical; `build-lrt-stations.js` regenerates the three `.forma` files identically.
- `exportStrict` uses `spawnSync(..., {shell:false})` with an argv array — no shell injection on Windows. `forma-run.mjs` reads/parses parts JSON safely.
- `pack.js` → `resolveLandmarks` correctly rejects a map asset name missing from `kit.json` (`exit 1`), and `check-landmarks --all --build builds/ampang --strict-ground` returns `PASS []`.
- `lintglb` name form `^(bld|twr|sign)_…` and `forma-build`'s `NAME_FORM` agree; no `sign_lrt_*` in source code (only the two stale data/doc artifacts above).
- Nothing in the phase writes into `captures/live/` (all writers target `mods/ampang/overlay` or `builds/`); `merge-into-kit` reads the capture read-only; `generate-map`/`generate-minimap` write only `mods/`.

---

_Reviewed: 2026-12-04_
_Reviewer: OpenCode (gsd-code-reviewer)_
_Depth: deep_
