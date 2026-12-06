---
phase: 12-forma-adoption-landmark-kit
researched: 2026-12-04
confidence: MEDIUM
status: complete
sources: [forma-3d@0.4.2 (npm tarball, read + executed in-repo-temp), forma-3d@0.4.4 (upstream README/docs at github.com/wrong-nebula/forma), captured bundle (tools/index.js + deobfuscated/index.js), toolkit/tools source
---

# Phase 12 — forma Adoption & Landmark Kit: Research

> Scope: everything the planner needs to write executable plans for TOOL-01..04,
> LANDMARK-01..06 and VER-06 — what forma actually emits, where it diverges from the
> kit contract, which files must change, how each requirement becomes a runnable
> check, and what the round-trip spike must prove before any landmark is authored.
> Confidence is MEDIUM because the forma→kit round trip has **never** been run
> in-repo: §2 is read from the shipped 0.4.2 package and exercised in a throwaway
> directory, but the merge → deploy → boot half is unproven until the spike.

## 1. What the pipeline must satisfy (facts, HIGH confidence)

### 1.1 The engine's landmark path (captured bundle)

```js
// deobfuscated/index.js:69637 (docs/engine/map-city-kit.md §6)
const _ = (s.landmarks?.assets ?? []).map(name => n.towers.find(t => t.name === name));
// only if EVERY asset resolves AND placements exist:
const cityLandmarks = _.length && _.every(Boolean) && s.landmarks.placements.length
  ? Zf({ name: "city:landmarks", assets: _, placements: s.landmarks.placements,
        stride: 6, groundY: l, lodDistances: [90 * p, 260 * p], ... })
  : null;
```

Consequences locked into every plan:

1. **One unresolved name silently removes the whole landmark set.** The gate must be
   per-name and hard (`tools/check-landmarks.js`), not "it booted".
2. `landmarks.assets[i]` must be a **`kit.json` `towers[]` entry name**; geometry must
   live in `kit.glb`. Standalone GLB files are not loadable.
3. Placement stride 6: `[assetIdx, x, yOff, z, rotY, scale]`, world y = `groundY + yOff`
   (`groundY` = map `groundY` = `-5.4` for ampang). Ground contact therefore means the
   model's local **min y == 0** (the kit's hull boxes also start at y = 0).
   *(Corrected 2026-12-05, review fix ORCH-01: this line originally transcribed the tuple as
   `[…, scale, rotY]`. The instancer `Dd` reads `A = c===6?3:2, g=A+1, b=A+2`, passes
   `t[U*c+g]` to `setFromAxisAngle` and multiplies width/depth/height by `t[U*c+b]`: rotation
   is at +4, scale at +5. Stride 5 is `[assetIdx, x, z, rotY, scale]`.)*
4. LOD selection is by **node name** (`<name>`, `<name>_lod1`, `<name>_lod2`); the kit
   loader (`vj`) traverses the GLB scene and keys meshes by the **nearest named
   ancestor**, then `kit.json lods[].node` selects geometry.
5. Each primitive must carry a `_MATID` SCALAR attribute — geometry processor `Ej`
   reads `r.attributes._matid` unconditionally (missing → crash, Phase 5 finding).
6. Kit-bound assets: **one shared material** (`city-uber`), `EXT_meshopt_compression` +
   `KHR_mesh_quantization`, hull boxes for towers, names `^(bld|twr|sign)_[a-z0-9]+(_lod[12])?$`
   (`toolkit/lib/lintglb.js`), tri budget lod0 ≤ 27 680 (captured max).

### 1.2 The two hardcoded lists a new name must enter

- `tools/merge-into-kit.js` line 22: `const NAME_RE = /twr_cube|twr_klcc/;` — only these
  get the shared material + `_MATID`. A new landmark name gets **neither**.
- `tools/generate-map.js` line 461: `map.landmarks.assets = ['twr_klcc_1','twr_klcc_2']`
  and stride-6 placements hardcoded after it; `buildPlacements` also has a KLCC plaza
  clearing (`Math.hypot(bx - KLCC.x, bz - KLCC.z) < 160 → continue`) only for the two
  twin towers' clearing.
- `toolkit/lib/lintglb.js` NAMING regex rejects uppercase / hyphen names; `sign_` is a
  legal prefix (3D sign geometry merges into the same contract).

### 1.3 The merge contract as it actually behaves (read in full)

`merge-into-kit.js` today (verified by reading the file):

| Step | Behaviour | Gap for forma |
|---|---|---|
| read | `io.read('captures/live/models/game/city/kit.glb')` (read-only capture) | OK |
| `mergeDocuments(kit, src)` | gltf-transform document merge | OK |
| scene linkage | re-adds source scene **children by node name**, only names present in the kit doc | forma's node is `forma_mesh` — never re-added → geometry lives in the doc but not the scene |
| buffer consolidation | one buffer | OK |
| material + `_MATID` | only `NAME_RE` meshes; `_MATID` filled with **zeros** (palette 0 = Black Painted Plaster, textured) | no per-part palette assignment; forma PBR materials leak in (lintglb max 1) |
| compress | `weld() + quantize({mode:'auto',quantizePosition:14}) + dedup()` + meshopt extension | OK; **does not rename nodes, does not create LODs, does not compute hulls** |
| kit.json | captured `kit.json` + `--entries` JSON pushed to `towers`; 1-space indent | dropped: surface `towers` before the captured 1-space body (one seed, one output) |

So "merge accepts forma output" (TOOL-03 / D-03) means the *pre-merge* stage must
produce, per landmark: nodes `<name>` and `<name>_lod1`, no source materials, a single
buffer, `_MATID` per primitive, and a JSON entry `{name, source, width, depth, height, hull, lods}`.
The only sane place for that logic is one shared normalizer module used by both the
`forma-build` verb and the icon-owned `tools/merge-into-kit.js` (one implementation).

## 2. forma-3d 0.4.2 — what it actually is (MEDIUM: read + executed, not merged)

### 2.1 Package facts (npm registry, tarball, and in-repo execution)

- `forma-3d@0.4.2`, published 2026-12-03, `license: GPL-3.0-or-later`, **zero
  dependencies**, `engines.node >= 18`, unpacked 855 KB, 12 files
  (sha512 `dceAkyhLYC/mOdGsyrTYkAbegrG3LoP0ADZlaKefiOcGYtaT8ObXWuaEzQwVN0a4hucXOKcHKR/yuhl79s5m4w==`).
- `bin`: `forma`, `forma-3d` → `bin/forma.mjs`; `forma-mcp`, `forma-3d-mcp` → `bin/forma-mcp.mjs`.
- `exports: ["."]` → `lib/index.mjs` (ESM only). **No `scripts/` directory** in 0.4.2.
- Latest published is **0.4.4**; upstream docs describe 0.4.4. Pin **0.4.2** (D-01) and
  record the delta: `--scene`/`scene: true` (multi-node GLB) exists in 0.4.4 only, and
  even there does not name nodes `<name>`/`<name>_lod1`.

### 2.2 CLI surface (executed)

```
forma-3d eval [--dialect pipe|compact] [--strict] [--json] [--out *.glb|obj|stl|3mf|step]
              [--render png] [--draw svg] [file|-]
forma-3d render [--size N] --out png [file|-]
forma-3d draw --out svg [file|-]
forma-3d spec [--dialect ...] [--gbnf]
forma-3d mcp
forma-3d --version
```

Exit codes (docs 0.4.4, consistent with 0.4.2 source): `0` ok, `1` eval/invariant/IO
error, `2` bad CLI argument, `3` `--strict` with `obs.ok == false`. Observed: a BOM in
the script file → `{"ok":false,"error":"line 1: unexpected character '\ufeff'"}` and
exit 1 — **scripts must be written without BOM** (PowerShell `Out-File -Encoding utf8`
emits one; use `[IO.File]::WriteAllText`).

### 2.3 GLB export shape (executed on 0.4.2)

Two-part script (`shaft = cone(...) | mat(...)`, `pod = cyl(...) | on(shaft) | mat(...)`,
`tower = shaft | add(pod)`), exported three ways:

| Export | Result |
|---|---|
| session `exportBytes("glb", {part: ""})` / CLI `--out` | **one node `forma_mesh`**, one mesh with N primitives, one material **per distinct `mat()`**, `POSITION/NORMAL/TEXCOORD_0`, **no `_MATID`**, no compression, `asset.extras.forma_yup: true` |
| session `exportBytes("glb", {part: "shaft"})` | same: single `forma_mesh` node, only that part's geometry |
| `--scene` | not implemented in 0.4.2 (no flag; `exportBytes` has no `scene` option) |

Captured kit for comparison: `POSITION/NORMAL/TEXCOORD_0/_MATID`, **1** material
`city-uber`, 237 named nodes, meshopt + KHR_mesh_quantization.

So the forma → kit gap is exactly four things: **(a) node names, (b) LOD nodes,
(c) materials/`_MATID`, (d) compression**. Compression the merge already does; (a)–(c)
must be done by a normalizer. Because the exporters all emit a single `forma_mesh`
node, **one GLB per LOD level, one export call per landmark part that must be a
separate node** is the only way to get multiple named nodes; the normalizer then sets
`node.name = <name>` / `<name>_lod1` and mesh names likewise (kit loader keys by name).

### 2.4 Observation / invariant API (executed)

`session.eval(code, {strict: true})` returns
`{ok, parts: {<var>: {tris, verts, watertight, non_manifold_edges, boundary_edges,
genus, volume, bbox_min, bbox_max, size, tags}}, diff, warnings}`.
`bbox_min/bbox_max/size` per part is what the hull generator needs (it is **not**
a hull, only an AABB — see §4.3). `decimate(ratio)` works (44 → 10 tris on a beveled
box). `text3d("CEMPAKA", height=1.6, depth=0.15)` works and yields a watertight part
(912 tris) — station signage is authorable, but we go through `sign_`/`_MATID` anyway.

### 2.5 MCP surface (read from 0.4.2 source)

`forma-3d-mcp` = stdio JSON-RPC 2.0, `protocolVersion: 2024-11-05`, 4 tools: `eval`,
`inspect`, `tx`, `export`. Zero deps; spawns nothing. Registration does not affect the
repo; the repo needs only `forma-3d` as a devDependency plus a check script that
proves (i) the CLI runs headless from `node_modules` and (ii) the MCP server answers
`initialize`/`tools/list` with the four tools.

### 2.6 License

GPL-3.0-or-later. CI/verification scripts may invoke the forma **binary** from
`node_modules` (separate process, no linking). Any repo module that **imports**
`forma-3d` (e.g. a normalizer using `loadForma`) is GPL-derived by the usual reading —
so the plan keeps forma usage behind spawned CLI processes (`node_modules/.bin/forma-3d`)
and writes the normalizer against `@gltf-transform/*` (MIT) only. Record this in the
SUMMARY as an explicit choice.

## 3. Known vs assumed (the risk statement for the phase)

| Claim | State | Evidence |
|---|---|---|
| forma 0.4.2 exports one `forma_mesh` node, no `_MATID`, N materials | **known** | executed (§2.3) |
| forma 0.4.2 has no `--scene` / multi-node GLB | **known** | CLI help + `lib/index.mjs` signature |
| strict mode rejects non-watertight output, exit 3 | **assumed (docs)** | README/CLI docs 0.4.4; not exercised for a failing part |
| `decimate` produces an acceptable LOD1 at lod0's pivot/scale | **assumed** | 44→10 tris executed; quality unverified |
| a renamed single-node GLB merges + boots and the landmark renders at its placement | **assumed — THE SPIKE** | never run in-repo |
| meshopt+quantize after rename preserves names | **assumed** | gltf-transform keeps node names; check in spike |
| per-primitive `_MATID` with palette indices gives the intended colours | **known contract, assumed authoring** | Phase 5/6 (`_MATID` zeros = palette 0); palette index semantics read from bundle (`Ej` → `matid` attribute) |
| minimap/landuse need no regeneration for new **geometries** (they render roads/fillers/landmark dots) | **known** | `tools/generate-minimap.js` reads bounds/roads/highways/bridges/fillers/downtown/landmarks |

## 4. Design decisions the plans take (within CONTEXT D-01..D-10)

### 4.1 One name source

`tools/landmarks/data.js` (CommonJS constants) exports `LANDMARKS` — the single table of
`{name, kind, source, script, lod1Script, hull, placement: {x, z, yOff?, scale, rotY}}` —
and is imported by `tools/generate-map.js`, `tools/merge-into-kit.js` (entries),
`tools/check-landmarks.js` and the forma-build verb. Three name spaces stay aligned by
construction (T-12-03).

### 4.2 Names (lowercase, schema-safe, `twr_`/`sign_`)

| Landmark | kit name | parts |
|---|---|---|
| KL Tower | `twr_kl_tower` | tapered shaft, pod, lattice spire, emissive crown (one watertight union, `_MATID` per band) |
| Saloma Link | `sign_saloma` (`sign_` prefix = legal, models a bridge/deck) | curved deck + diamond-panel canopy grid + LED bands |
| Ampang Point | `twr_ampang_point` | mall block + setback levels + roof sign band |
| LRT stations | `sign_lrt_cempaka`, `sign_lrt_cahaya`, `sign_lrt_pandan_indah` | station headhouse + platform slab + AG-order name board (`text3d("CEMPAKA")` etc.) |
| Batu Caves | `twr_batu_caves` | limestone massif + rainbow stair setpiece + gold Murugan statue |

All are **landmarks** in `map.json`, hence kit **towers** entries (the bundle resolves
assets against `towers[]` regardless of the `sign_` prefix; `sign_` only satisfies
lintglb and expresses "not a building"). If the plan author prefers `twr_saloma` /
`twr_lrt_*` that is fine — lintglb accepts both; the data table is the only place to
change.

### 4.3 Hulls — honesty first

forma gives **one AABB per part**, not a decomposition. The kit's own towers use 4–10
boxes. Plan: hull = the part AABB, decomposed into ≤ 6 boxes by vertical band (each
band = the x/z extent of all parts intersecting that band, height-sliced at part
boundaries). Ground contact: hull band 0 `minY == 0` and the model's `bbox_min.y == 0`
enforced in the forma script (`z0=0` on every part / `align_z0(0)`), checked again on the
GLB accessor POSITION min after normalization.

### 4.4 Placement data (producer-side, from the road graph)

From `tools/generate-map.js` (roads §1–4; Jalan Ampang spine = z 0, KLCC ring x ±120 / z
−620…−380; `KLCC = {0,−500}`; spawn `(0,−320)` facing north):

| Landmark | Placement (x, z) | Rationale | Clearance |
|---|---|---|---|
| KL Tower | `(-95, -445)` | SW of the twin towers (hull x −47.5..47.5, z −537.5..−462.5), inside the ring's west side, ~90 m from the towers' hull | keep ≥ 60 m from the twin towers' hulls; outside the KLCC park pad |
| Saloma Link | `(-150, -230)` | deck crossing the canal trench (z −230, x −450..950) at the Tun Razak boulevard, replacing the generated bridge segment `[-150,-250]→[-150,-170]` — the real Saloma Link spans the Klang river / Jalan Ampang near Kampung Baru | deck is a `sign_` (no collider mismatch: the map's own bridge already restores solid ground there) |
| Ampang Point | `(560, 6)` | Jalan Ampang spine (z 0, boulevard), east of the core in the embassy-row block | set back 26 m from the spine centreline so the road stays open |
| LRT Cempaka | `(190, -120)` | elevated corridor along the z −150 avenue (east grid), beside the AKLEH crossing | platform parallel to the avenue |
| LRT Cahaya | `(430, -120)` | same corridor, one block east | |
| LRT Pandan Indah | `(670, -120)` | corridor east of Jalan Jelatek (x 790) — before the AKLEH on-ramp at (920,−80) | |
| Batu Caves | `(-60, -960)` | northern map edge (minZ −1000), west of the Tun Razak axis, away from the KLCC ring and the AKLEH west off-ramp | massif may extend past the 60 m filler margin; landmark dots come from the placement only |

Ampang station (the AG18 terminus) is **not** in scope: LANDMARK-04 is satisfied by
Cempaka / Cahaya / Pandan Indah carrying their AG-order names (D-06).

Every value is **data**, so the executor may nudge within ±40 m after the spike as long
as `tools/check-landmarks.js` (bounds, ground, clearance to the KLCC twin hulls, and no
landmark inside another's hull) passes and the minimap/landuse diff is reviewed.

### 4.5 Generator integration (D-09)

- `buildPlacements` gains §7 "REAL-WORLD LANDMARKS": `landmarks.assets = LANDMARKS.map(l => l.name)`,
  `placements` built stride-6 from `data.js` (asset index, x, yOff, z, rotY, scale). KLCC
  entries stay first (index 0, 1) so existing minimap colours (`includes('klcc')` → gold)
  remain.
- A clearing step for fillers: `for (const l of LANDMARKS) if (dist < clearance) continue;`
  — so no generated building pokes through a landmark (existing KLCC-clearing pattern
  generalised).
- `map.json` and `mod.json` are written to `mods/ampang/overlay/maps/ampang` **and**
  `maps/metro` — D-17 keeps this (builds/ampang's metro tree is a copy; `verify
  --map-name metro` is only ever run against `builds/metro`).
- Minimap: landmark dot colour by kind (gold = twin towers/`klcc`, cyan = the rest);
  landuse: a "landmark pad" is **not** painted (the terrain shader's road/land classes
  are what physics reads; painting a new class would change driving surface). VER-06 is
  satisfied by regeneration + a consistency check that every landmark placement has a
  minimap dot pixel within ±2 px of its projected position (read back from the PNG) and
  that bounds/placement checks (`tools/check-map-bounds.js`) still pass.

### 4.6 kit.json without the merge

`merge-into-kit.js` today writes `captures/live/.../kit.json` + appended entries. The
Ampang overlay already ships a `kit.json` with `twr_klcc_1/2` that (a) is not in the
capture and (b) was written before anything that could regenerate it. Decision for the
plans: **`tools/merge-into-kit.js` writes the overlay kit.json from one source** —
capture `kit.json` + `LANDMARKS` entries — and the twin-tower entries move into
`tools/landmarks/data.js` too (so the KLCC overlay stays reproducible). The executor
runs the merge, then diffs the regenerated `kit.json` against the committed one and
commits the reproducible output (one seed → one file).

## 5. Merged-file specs

### 5.1 `toolkit forma-build` (D-02, TOOL-02)

```
node toolkit/index.js forma-build <script.forma|dir> --out <dir> --name <twr_x|sign_y>
     [--lod1 <script.forma>] [--mode lods|single] [--matid <json|inline>] [--validator] [--entries <json>]
```

- `FLAGS_WITH_VALUE` gains `--out --name --lod1 --mode --matid --entries --validator-bin` (T-12-01: a flag value never becomes a positional).
- strict eval via a **spawned** `node_modules/.bin/forma-3d eval --strict --json --out <tmp.glb> <script>`; exit ≠ 0 → `{ok:false, error}` + verb exit 1 (harness failure of forma itself → exit 2).
- normalize with `tools/landmarks/normalize.js` (§5.2), then `lintglb` (mandatory), then optional `gltf-validator` (D-04: absent → `validator:'skipped (not installed)'`, present with errors → exit 1, warnings don't fail).
- stdout: exactly one JSON `{ok, verb:'forma-build', name, glb, tris:{lod0,lod1}, lintglb:{ok,issueCount}, validator:{status,errors,warnings}, matid:{primitives,palette}, hull:[...]}`; all compiler chatter → stderr.

### 5.2 `tools/landmarks/normalize.js` (the rename/_MATID/LOD stage)

`normalize({srcGlb, lod1Glb?, name, matid})` → GLB bytes + report:

1. read each source GLB with NodeIO; take its first node's mesh primitives;
2. `node.name = <name>` (lod0) / `<name>_lod1` (lod1); `mesh.name` likewise;
3. drop all source materials (`prim.setMaterial(null)`); keep only POSITION/NORMAL/TEXCOORD_0/_MATID (strip COLOR_0 if forma writes it);
4. `_MATID` per primitive from the partition map (default: 1 primitive for lod0 with one palette key; multi-band landmarks export one prim per band and map band → palette index);
5. one document, one buffer, one scene with the nodes; `dedup()` only (weld/quantize/meshopt stay in the merge, matching the Phase 5 contract);
6. deterministic output (same script → same bytes), asserted by running twice.

### 5.3 `merge-into-kit.js` extension (TOOL-03)

`--entries` becomes optional: when `tools/landmarks/data.js` has entries for the merged
names, they are used; `NAME_RE` is replaced by "name is in the entries set" (no regex
allow-list — T-12-02); `--matid` passthrough remains zero for legacy fixtures; kit.json
written from capture + `data.js` (KLCC + landmarks). A `--check` mode re-reads the
written kit.glb and asserts every `lods[].node` exists and carries `_MATID` (this is
also what `tools/check-landmarks.js` does on the shipped file).

## 6. The spike (D-03) — PASS/FAIL contract

Selection: **KL Tower** (`twr_kl_tower`) — its tapered shaft exercises `cone`/`revolve`, the
pod exercises CSG `add`/`cut`, and a tower forces tower registration + LODs (the CONTEXT
suggestion).

| Step | PASS | FAIL |
|---|---|---|
| install | `npm i -D --save-exact forma-3d@0.4.2`; `node -e "require('./package.json').devDependencies['forma-3d']==='0.4.2'"` | any other version |
| headless CLI | `npx forma-3d --version` prints `forma 0.4.2` and `npx forma-3d eval --strict --out tmp.glb box(1,1,1,z0=0)` exits 0 | non-zero / not 0.4.2 |
| MCP handshake | `node tools/check-forma-mcp.js` → initialize + tools/list returns `eval,inspect,tx,export`; stdout purity 100 % | missing tool / impure stdout |
| forma→GLB→normalize | `forma-build tools/landmarks/kl-tower.forma --out builds/landmarks --name twr_kl_tower --mode lods` exit 0, lintglb ok, one material, `_MATID` on every primitive, two nodes `twr_kl_tower` + `twr_kl_tower_lod1` | any lintglb issue |
| merge | merge exit 0; kit.glb contains both nodes + `_MATID`; kit.json has the entry with 2 LODs + hull | node missing / entry missing |
| deploy | `deploy mods/ampang builds/ampang --map ampang` ok; `check:capture` pristine | capture mutated |
| boot + visible | `check-landmarks.js --build builds/ampang` → every name resolves in kit.json towers, lods, map assets, and the GLB; screenshot `builds/verify-artifacts/landmarks/kl-tower.png` shows the tower at its placement; `verify:gate` 10/10 still PASS | any check red |

Any FAIL → plan 12-01 ends the phase with a `12-SPIKE-FAIL.md` note naming the failed
step and the fallback (forma geometry → `@gltf-transform` normalizer used **without**
the merge extension, or per-part pop-out: ship landmarks as `towers[]` entries whose
`lods[].node` are the renamed nodes only, leaving `merge-into-kit.js` untouched).

## 7. Verification mapping (every requirement → one command)

| Req | Command (PowerShell, repo root) | Exit |
|---|---|---|
| TOOL-01 | `node tools/check-forma-install.js` (devDep pinned + CLI version + MCP handshake) | 0/1/2 |
| TOOL-02 | `node tools/check-forma-build-contract.js` (usage errors exit 1, non-JSON stdout, strict failure, lintglb failure) | 0/1 |
| TOOL-03 | `node tools/check-merge-contract.js` (normalized GLB → merge → node names/`_MATID`/material/extensions) | 0/1 |
| TOOL-04 | `node tools/check-gltf-validator.js` (absent → skipped; present → runs) | 0/1 |
| LANDMARK-01..05 | `node tools/check-landmarks.js --expect kl-tower,saloma,ampang-point,lrt-cempaka,lrt-cahaya,lrt-pandan-indah,batu-caves` (name resolution + bounds + ground + tri budget per name); screenshots via `node tools/capture-landmarks.js` | 0/1 |
| LANDMARK-06 | same checker (4-way name + ground + lintglb) + `node toolkit/index.js pack mods/ampang` | 0/1 |
| VER-06 | `node tools/check-minimap-landmarks.js` (regenerated minimap dot within 2 px of placement; landuse unchanged-class; bounds check) | 0/1 |
| all | `node tools/run-verify-gate.js` 10/10 PASS | 0/1/2 |

Gate commands that wrap other scripts end with
`node tools/inspect-verdict.js --run "<cmd>" --save <file>` so the exit code follows the
verdict and the plan's `<verify>` never gates on a PowerShell expression.

## 8. Pitfalls

1. **BOM** in forma scripts (PowerShell) → eval error. Write with `[IO.File]::WriteAllText` /
   repository files via the editor (no BOM).
2. **Single node**: two parts in one script export as **one** node. One `eval` per node
   (`--out` twice), then normalize into one document.
3. **`forma_mesh` name collision**: merging two forma GLBs both named `forma_mesh` makes
   gltf-transform dedupe/reuse them; rename **before** merging (normalizer).
4. **Palette 0 is a textured material** (Black Painted Plaster) — `_MATID` zeros make a
   landmark look like plaster, not neon. Use the palette indices observed in the kit
   (`1` window, `16/46` blue neon, `47` pink neon, `48` green neon, `53/54` text).
   The plans record the chosen indices in `tools/landmarks/data.js`.
5. **Landmark yOff** is relative to `groundY (-5.4)`; a model with local min y = 0 sits on
   the surface. A model authored with `z0` set wrongly will fall or float.
6. **`GLB` determinism**: gltf-transform's dedup orders by content; two runs must be
   byte-identical for committed artifacts (assert in the check script).
7. **Windows paths / long paths**: `merge-into-kit` and the verifier already run from the
   repo root; keep new scripts cwd-relative like the existing ones.
8. **Kit copy size**: `mods/ampang/overlay/.../kit.glb` ≈ 9.5 MB; each merge rewrites it —
   budget time for `npm run verify:gate` (≈ minutes) and never run gate and merge at once.
9. **LICENSE**: GPL tool used only as a spawned binary; normalizer stays MIT-only
   (`@gltf-transform`). Document in SUMMARY/README.

## 9. Plan decomposition proposed

| Plan | Wave | Requirements | What it proves |
|---|---|---|---|
| 12-01 spike gate | 0 (gate) | TOOL-01 (+ spike for TOOL-03) | forma installed/pinned, MCP handshake, one KL Tower through forma → normalize → merge → deploy → visible; **stops the phase on FAIL** |
| 12-02 forma-build verb | 1 | TOOL-02, TOOL-04, TOOL-03 | the verb + normalizer + optional validator + merge extension as reusable code |
| 12-03 KL Tower + Saloma Link | 2 | LANDMARK-01, LANDMARK-02 | tower-vs-sign authoring, curved canopy + diamond grid |
| 12-04 Ampang Point + LRT stations + Batu Caves | 2 | LANDMARK-03, LANDMARK-04, LANDMARK-05 | mall, three AG-order stations with signage, northern-edge cave complex |
| 12-05 registration gate + docs | 3 | LANDMARK-06, VER-06 | generator tables, minimap/landuse regeneration, `check-landmarks`, pack-time name resolution, 10/10 gate, docs/STATE/ROADMAP/REQUIREMENTS |

12-01 depends on nothing; 12-02..12-05 each start with a `depends_on` on 12-01 so a
failed spike prevents them from running (and 12-05 on 12-02..12-04).
