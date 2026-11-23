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

- **Stride 5** (default — buildings, towers, props): `[assetIdx, x, z, scale, rotY]`.
  Y is always `groundY` (`QR.set(Q, n + x(U), ue)` with `x(U) = 0` when `m < 0`).
  Rotation `VR.setFromAxisAngle(Cj, K)` is a yaw around Y; scale is uniform (`hA.setScalar(V)`).
- **Stride 6** (signs, landmarks): `[assetIdx, x, yOff, z, scale, rotY]` —
  position = `(x, groundY + yOff, z)`.

| Collection | Stride | Layout | Consumer |
|---|---|---|---|
| `buildings` | 5 | `[assetIdx, x, z, scale, rotY]` | `Dd` call :69600 (`city:buildings`) |
| `towers` | 5 | same | `Dd` call :69612 (`city:towers`, cellSize 240, seedOffset 100000) |
| `props` | 5 | same | `RX` :68753 → `Dd` (`city:props`); `RX.staticColliders()` builds physics boxes `[x, groundY+height*scale/2, z, w/2, h/2, d/2, rot]` |
| `signs` | 6 | `[assetIdx, x, yOff, z, scale, rotY]` | `Dd` :69629 (`city:signs`); impostor capacity = `signs.length / 6` |
| `landmarks.placements` | 6 | same, assetIdx indexes into `landmarks.assets` | `Dd` :69641 (`city:landmarks`, cellSize 240, seedOffset 400000) |
| `lamps` | 4 | `[x, y, z, glowFlag]` | `MX` :68656 — repacked to stride-5 internally; glow flag → `seedOf` |
| `wires` | 7 | `[x0,y0,z0, x1,y1,z1, flags]` | `BX` :68803 — sagging catenary wires between endpoints; 7th value seeds glow |
| `screens` | 7 | ad-screen placement | `NX` (count = len/7, atlas-indexed billboards) |
| `fillers` | 7 | `[x, z, yaw, width, depth, height, seed]` | loop :69689-69698 → `Ij` blocks :66743 (`neon = seed % 5 === 0`) |

Other structures: `nodes` are `[x, z, w]` triples; `roads` are objects
`{points: [[x,z]…], width, type, a, b}` with `type ∈ {street, avenue, boulevard, runway}`
(road graph: `OX(s.roads)` :69768); `highways` `{name, width, points: [[x,y,z]…]}`
(deck/ramps via `gX` :69736); `bridges` `{width, points: [[x,z]…]}`; `seawalls`
are point lists (`yX` :69740); `guardrails` are `[run, start, count]` integer
triples (`_X` :69746).

## 5. kit.json entry shapes

- `palette[i]`: `{name, color[3], alpha, emissive[3], roughness, metalness, texture (0|1), kind (0..5)}`
- `buildings[i]` / `towers[i]`: `{name, source, width, depth, height, hull: [[minX,minY,minZ,maxX,maxY,maxZ]…], lods: [{node, tris}…]}`
  — hull boxes are the Rapier collider volumes.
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
