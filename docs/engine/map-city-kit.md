# Engine Docs: Map / City-Kit System

> Cross-references point into `deobfuscated/index.js` (webcrack 2.16.0 output of
> `captures/live/assets/index-BF0aHqAk.js`). See `docs/deobfuscation.md` for the
> fragility contract: every citation pairs a semantic name with a verbatim snippet
> so a future bundle rebuild can re-locate the logic.

## 1. Overview

The metro city is built by the async loader `zX({scene, renderer})` and returned
as a `cityApi` object with `kind: "metro"`. World initialization (`mJ`,
deobfuscated/index.js:71312) selects it via the compiled-in mode switch:

```js
// deobfuscated/index.js:71281-71289
const kp = typeof location !== "undefined" ? new URLSearchParams(location.search) : new URLSearchParams();
const Xi = {
  cityMode: kp.has("alley") ? "alley" : "metro",
  intro: !kp.has("nointro"),
  ...
};
// deobfuscated/index.js:71323-71330
const o = Xi.cityMode === "metro";
i.push(o ? zX({ scene: r, renderer: e }).then(N => ({ city: null, boundsCollider: null, cityApi: N })) : AY(e));
```

`AY` (:62131) is the alternative alley scene (two GLB loads, no map.json).
The mode is chosen **only** by the `?alley` URL parameter — there is no map
registry, directory enumeration, or dynamic map list anywhere in the bundle
(see `docs/engine/map-discovery-verdict.md`).

## 2. Map loading (`/maps/metro/`)

```js
// deobfuscated/index.js:69444
const Rm = "/maps/metro/";
// deobfuscated/index.js:69574 (inside zX)
const t = fetch(`${Rm}map.json`).then(Te => Te.json());
```

`zX` loads in parallel: `map.json`, the city kit (`vj(e)`), the landuse texture,
and optionally the billboard atlas. The landuse texture is fetched as
`` new Nf().loadAsync(`${Rm}${Te.texture.url}`) `` (:69579) — i.e.
`/maps/metro/landuse.webp` — with sRGB color space, no mipmaps, linear filtering.
The minimap is fetched by the UI layer as `` `${Rm}${p.map.minimap.url}` ``
(:98178-98180) — `/maps/metro/minimap.webp`.

## 3. City kit loading (`/models/game/city/`)

```js
// deobfuscated/index.js:66238
const Cp = "/models/game/city/";
// deobfuscated/index.js:66282-66283 (vj)
const [e, t] = await Promise.all([Mc(r).loadAsync(`${Cp}kit.glb`), fetch(`${Cp}kit.json`).then(l => l.json())]);
const [s, n, i] = await Promise.all([v_(r, `${Cp}plaster_color.ktx2`, true), v_(r, `${Cp}plaster_normal.ktx2`, false), v_(r, `${Cp}plaster_orm.ktx2`, false)]);
```

The **plaster texture triple is hardcoded** — one material system for the whole
city kit. `v_` (:66270) loads each KTX2 via the Basis transcoder with:

- `colorSpace = Es` (sRGB) for `plaster_color` (flag `true`), `ao` (Non-Color/linear)
  for `plaster_normal` and `plaster_orm` (flag `false`)
- `wrapS/wrapT = Bn` (repeat), `anisotropy = 4`

`kit.json` provides palette materials (61 entries), building/tower/prop/sign
definitions with LOD node names; geometry comes from `kit.glb` matched by those
node names. Kit entry shapes are frozen in `tools/schemas/kit-schema.js`
(emitted: `schemas/kit.schema.json`).

## 4. Placement strides

All placement collections are flat float arrays. The instancer `Dd`
(:66451-66510) decodes them:

```js
// deobfuscated/index.js:66469-66471
const m = c === 6 ? 2 : -1;   // y-offset index (stride 6) or none (stride 5)
const A = c === 6 ? 3 : 2;    // z index
```

- **Stride 5** (default — buildings, towers, props): `[assetIdx, x, z, rotY, scale]`.
  Y is always `groundY` (`QR.set(Q, n + x(U), ue)` with `x(U) = 0` when `m < 0`).
  Rotation `VR.setFromAxisAngle(Cj, K)` is a yaw around Y (radians, read at `A + 1`); scale
  is uniform (`hA.setScalar(V)`, read at `A + 2`).
- **Stride 6** (signs, landmarks): `[assetIdx, x, yOff, z, rotY, scale]` —
  position = `(x, groundY + yOff, z)`; `K = t[U*c+4]` is the angle, `V = t[U*c+5]` the scale.
  (Corrected 2026-12-05: this line and the table below had the last two fields swapped.)

| Collection | Stride | Layout | Consumer |
|---|---|---|---|
| `buildings` | 5 | `[assetIdx, x, z, rotY, scale]` | `Dd` call :69600 (`city:buildings`) |
| `towers` | 5 | same | `Dd` call :69612 (`city:towers`, cellSize 240, seedOffset 100000) |
| `props` | 5 | same | `RX` :68753 → `Dd` (`city:props`); `RX.staticColliders()` builds physics boxes `[x, groundY+height*scale/2, z, w/2, h/2, d/2, rot]` |
| `signs` | 6 | `[assetIdx, x, yOff, z, rotY, scale]` | `Dd` :69629 (`city:signs`); impostor capacity = `signs.length / 6` |
| `landmarks.placements` | 6 | same, assetIdx indexes into `landmarks.assets` | `Dd` :69641 (`city:landmarks`, cellSize 240, seedOffset 400000) |
| `lamps` | 4 | `[x, z, rotY, glowFlag]` | `MX` (deobfuscated 68683–68698) — repacked to `[0, x, z, rotY, 1]` stride-5; `seedOf = glowFlag ? 1 : 0` |
| `wires` | 7 | `[x0,y0,z0, x1,y1,z1, sag]` | `BX` (68824–68839) — y = `groundY + yOff`; sag in metres (captured 0.51–2.1); glow is derived from the row index — one wire in seven — not from a flag |
| `screens` | 7 | `[shape 0=square\|1=portrait, x, yOff, z, rotY, width, height]` | `NX` (68951–68963): quad centre lifted by height/2; per-screen phase `ev(index + 500000)`; `WF` (62211–62237): 9 s per atlas frame |
| `fillers` | 7 | `[x, z, yaw, width, depth, height, seed]` | loop :69689-69698 → `Ij` blocks :66743 (`neon = seed % 5 === 0`) |

### 4.1 The per-instance seed

`Dd` sets `seed = ev(index + seedOffset)` per instance (`S[U] = u(U)`, deobfuscated
66512), where `ev` is the bundle's integer hash (`Math.imul` chain above `Dd`) and the
row index plus the collection's seed offset is hashed into `seed`: buildings 0,
towers 100000, props 200000, signs 300000, landmarks 400000, screens 500000 (screens via
`NX`). The kit material (`Mj`, 66327–66431) gates every emissive on that seed: windows
on/off and colour family, neon brightness, the dead-neon gate (~6% of instances off),
the kind-5 strobe class (~10%), and the kind-2 breath period are all functions of it.
**Modding consequence:** a generator chooses an instance's brightness family,
dead/strobe class and pulse period only through the order of its rows — there is no
per-instance material field in any placement row.

Other structures: `nodes` are `[x, z, w]` triples; `roads` are objects
`{points: [[x,z]…], width, type, a, b}` with `type ∈ {street, avenue, boulevard, runway}`
(road graph: `OX(s.roads)` :69768); `highways` `{name, width, points: [[x,y,z]…]}`
(deck/ramps via `gX` :69736); `bridges` `{width, points: [[x,z]…]}`; `seawalls`
are point lists (`yX` :69740); `guardrails` are `[run, start, count]` integer
triples (`_X` :69746).

## 5. kit.json entry shapes

- `palette[i]`: `{name, color[3], alpha, emissive[3], roughness, metalness, texture (0|1), kind (0..5)}`
- `buildings[i]` / `towers[i]`: `{name, source, width, depth, height, hull: [[minX,minY,minZ,maxX,maxY,maxZ]…], lods: [{node, tris}…]}`
  — hull boxes are the Rapier collider volumes. `tris` is the number of triangles the node
  **draws** (its index count / 3): in the captured kit all 72 entries equal that, and
  `merge-into-kit.js` measures it from the emitted `kit.glb` for authored landmarks. It is
  not `POSITION.count / 3` — a vertex buffer can carry unreferenced or duplicated corners.
- `props[i]`: same minus `hull` (props get colliders from `RX.staticColliders()` at runtime).
- `signs[i]`: `{name, source, width, depth, height, mount (y-offset), style ∈ {blade, flat}, glow[3], lods}`.

## 6. Landmarks are kit towers, not standalone GLBs

```js
// deobfuscated/index.js:69637
const _ = (((te = s.landmarks) == null ? void 0 : te.assets) ?? []).map(Te => n.towers.find(ge => ge.name === Te));
```

`landmarks.assets` entries must name **kit.json tower entries**; geometry must
already exist in `kit.glb`. Standalone landmark GLB files are NOT loadable via
map.json. A new landmark (e.g. KLCC Twin Towers) must be authored into the kit
(added tower entry + geometry) — this is the Phase 5 delivery strategy.

## 7. cityApi surface

`zX` returns (:69836-69866):

```js
{ kind: "metro", root, map, buildings, towers, signs, signImpostors, occlusion,
  landmarks, screens, blocks, water, proxies, highways, guardrails, props, lamps,
  lightPools, material, uniforms, spawn, bounds, landuse, update, collectColliders(), ... }
```

- `landuse` = `{texture, url, bounds, span, size, roadRange, landRange}` from
  `map.texture` (span = `bounds.maxX - bounds.minX`, :69771).
- `update(camera, opts)` advances all instancers/occlusion (:69792-69817);
  occlusion re-renders at most when the camera moved >2 units, turned >2°, or 300 ms elapsed.
- `collectColliders()` (:69823) = buildings + towers + landmarks + blocks + props colliders.
- `console.info("[metro]", …)` logs instance counts at build time (:69829-69835) —
  useful as a boot-observation point for verification harnesses.

## 8. Performance conventions

- LOD distances scale by `Se.cityLodScale` (e.g. buildings `[p*60, p*180]`,
  towers `[p*180, p*520]`, signs `[p*35, p*110]`, landmarks `[p*90, p*260]`).
- Each collection is a single instanced mesh per LOD (`Dd` builds
  `InstancedMesh` per geometry per LOD with `matrixAutoUpdate = false`,
  `frustumCulled = false` — culling is manual per-cell).
- Draw distance caps: `Se.cityDrawDistance` (towers ×1.85, lamps ×0.8, signs min 360).
- A new map must keep these stride/instancing conventions or the game's
  performance budget breaks (see PROJECT.md constraint).

## 9. Authoring landmarks as kit towers (forma → kit → map)

This is the pipeline the Ampang mod uses for its nine landmarks
(`twr_klcc_1`, `twr_klcc_2`, `twr_kl_tower`, `twr_saloma_link`,
`twr_ampang_point`, `twr_lrt_cempaka`, `twr_lrt_cahaya`,
`twr_lrt_pandan_indah`, `twr_batu_caves`).

**The engine contract (`Dd`, :66480-66486).** For every asset the instancer reads
`assets[J].geometries[0]` and caches its bounding box for culling, then clones ONE
instanced draw per geometry. A kit node that ships more than one primitive therefore
makes `geometries[0].boundingBox` the only box the culler ever sees, and any clone that
reads a later primitive throws `TypeError: … reading 'boundingBox'` → the loader
degrades to "LINK FAILED". **Rule: each kit node ships exactly ONE primitive.**

**forma's export shape.** forma emits one primitive per MATERIAL, so a shape with two
materials violates the contract. The station template therefore keeps ONE neutral
material name (`kit_row`) per row part and lets the row's *colour* distinguish rows:
`S_main` `(0.03,0.03,0.035)`, `S_ice` `(0.36,0.97,1.0)`, `S_warm` `(1.6,1.2,0.75)`,
`S_red` `(1.0,0.10,0.06)`, `S_name` `(1,1,1)`, `S_legend` a second white — near-identical
whites (`WHITE2`/`WHITE3`) still count as distinct materials for the exporter.

**Per-row export and `_MATID`.** A landmark is authored as one named part per kit row
(`S_main`, `S_ice`, `S_warm`, `S_red`, `S_name`, `S_legend`). `toolkit/lib/forma-build.js`
reads each part's own vertex stream and assigns the kit row from the table's `faces`
(`S_name` → row 51, `S_legend` → row 46, …), writing `_MATID` as a `VEC4` (only `.x` is
read by the shader; `.y..w` stay 0). Each part's **material row** is therefore exact rather
than inferred from height bands — the bands in `tools/landmarks/data.js`
(`STATION_BANDS`) remain only as the fallback for a part that reaches the kit unmatted.
The node's **triangle count** is a separate matter. All six row sources are concatenated
into ONE primitive, and `tools/landmarks/normalize.js` currently writes TWO index triplets
for every row triangle (one source-space, one sequential), so a station node *draws* twice
its authored triangles (`twr_lrt_cempaka`: 3 806 authored, 7 612 drawn).
`tools/merge-into-kit.js` measures that drawn count on the emitted `kit.glb` and records it
in `kit.json`; it is never taken from a table. Because row counts depend on exact part
streams, every row root must be
`| mat("kit_row", color=…)`; an unmatted root exports a 12-triangle placeholder.

**Row anchoring.** Each row also emits a degenerate anchor root
`kit_row_anchor_<row> = box(0.01,0.01,0.01, at=(0,60,-5))`. `tools/landmarks/normalize.js`
cuts the merged vertex stream at the anchor's first vertex, so a row's `_MATID` covers
exactly that row's triangles even when the exporter merges same-named sources.

**Kit rows on named signs.** Row 3 (`Meshpart26Mtl`) runs the building window shader,
which smears letterforms into noise; a name must use row 51 (a signage row) and the
service legend row 46 (`Blue_Neon`, kind 5, emissive). Emission, not area, is what makes
a letter read: the rows above render thin bars as lit lines while broad pale faces bloom
into solid blocks, which is why a sign is drawn as a stroke font
(`tools/landmarks/glyphs.js`) and not as extruded `text3d`.

**Glyph construction.** The font is a rigid table of blocks, counters and strokes in a
4×6 cell. `tools/build-lrt-stations.js` turns a block into one `box`, a horizontal or
vertical stroke into one `box` (run + stroke thickness), and a **diagonal** into a short
stair of boxes along its axis — a diagonal emitted as its axis-aligned bbox would be a
square blob that swallows the strokes beside it (this is what once turned an M and an N
into solid blocks). `tools/check-glyph-legibility.js` fails the build if any block is
overpainted by a later block that does not redraw it.

**Registration (D-10, D-12).** Every landmark is `twr_`-prefixed and appears in all four
places with the SAME name: the GLB node, `kit.json towers[].lods[].node`,
`map.json landmarks.assets`, and `kit.json towers[].name`. Map placements are stride 6
`[assetIdx, x, yOff, z, rotY, scale]` (z at index 3, rotY at 4, scale at 5 — see
`tools/schemas/map-schema.js`), and each landmark's footprint must touch the ground.

**Verification.** `npm run check:landmarks` proves the name chain, ground contact and the
triangle budget — counted from the DECODED `kit.glb` (index triplets), with `kit.json`'s and
the table's declared `lods[].tris` only compared against it; `npm run check:landmark-kit`
is a two-way closure over `kit.json` / `kit.glb` / every map tree, run on the overlay AND on
the deployed build (which must be byte-identical to it); `npm run check:landmark-pack`
proves pack-time name resolution (including negative
cases); `tools/capture-landmarks.js --close W:H:D:x --bearing 0 --aim x:y:z` frames a
landmark from the game's real chase camera (an `--aim` point is required for `--close`);
`npm run check:minimap-landmarks` and `tools/check-map-bounds.js` prove the minimap,
landuse and bounds follow the same generator seed.

**Tooling boundary (D-13).** `forma-3d` is GPL-3.0-or-later. It is a dev dependency only,
spawned as a child process (`tools/landmarks/forma.js`), never imported into repo code or
shipped in the build. `gltf-validator` is optional; when absent the gate reports
`skipped (not installed)` (D-14).
