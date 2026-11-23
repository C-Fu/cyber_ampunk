# RE Verdict: Map Discovery / Registration (SEL-01)

**Verdict: New maps CANNOT register without bundle changes.** Map selection is
hardcoded — a single compiled-in path constant with a two-way mode switch. There
is no map registry, no directory enumeration, no dynamic map list anywhere in
the bundle.

Evidence below is three-layered (static bundle analysis, runtime network probe,
directory experiment), each claim cross-referenced to
`deobfuscated/index.js` (webcrack 2.16.0 output of
`captures/live/assets/index-BF0aHqAk.js` — see `docs/deobfuscation.md` for the
regeneration/fragility contract).

## Layer 1 — Static bundle evidence

### The map path is a hardcoded constant

```js
// deobfuscated/index.js:69444
const Rm = "/maps/metro/";
```

`"/maps/metro/"` is the **only** occurrence of `maps/` in the entire 2 MB bundle
(one regex match over `captures/live/assets/index-BF0aHqAk.js`). Every map file
fetch is template-interpolated from this one constant:

```js
// deobfuscated/index.js:69574 (inside the metro loader zX)
const t = fetch(`${Rm}map.json`).then(Te => Te.json());
// :69579 — landuse texture
t.then(Te => new Nf().loadAsync(`${Rm}${Te.texture.url}`))
// :98178-98180 — minimap (UI layer)
url: `${Rm}${p.map.minimap.url}`
```

There is no code path that lists `/maps/`, reads a map index, or accepts a map
name from data. A new directory under `/maps/` is unreachable.

### Map selection is a binary mode switch, not a registry

```js
// deobfuscated/index.js:71281-71289
const kp = typeof location !== "undefined" ? new URLSearchParams(location.search) : new URLSearchParams();
const Xi = {
  cityMode: kp.has("alley") ? "alley" : "metro",
  ...
};
// deobfuscated/index.js:71323-71330 (world init mJ)
const o = Xi.cityMode === "metro";
i.push(o ? zX({ scene: r, renderer: e }).then(N => ({ city: null, boundsCollider: null, cityApi: N })) : AY(e));
```

The game chooses between exactly two compiled-in city modes — `zX` (metro map
loader, fetches map.json) and `AY` (:62131, alley scene GLBs) — selected solely
by the `?alley` URL parameter. No third mode, no data-driven extension point.

## Layer 2 — Runtime network probe

`tools/probe-map-discovery.js` boots the game over CDP with request/response
logging filtered to `/maps/` and `/models/game/city/`. Expected fetch set
(derived from the static code above):

- `/maps/metro/map.json`
- `/maps/metro/landuse.webp` (via `map.texture.url`)
- `/maps/metro/minimap.webp` (via `map.minimap.url`)
- `/models/game/city/kit.glb`, `kit.json`, `plaster_color.ktx2`,
  `plaster_normal.ktx2`, `plaster_orm.ktx2` (hardcoded — see
  `docs/engine/map-city-kit.md` §3)

**Result: CONFIRMED.** Run 2026-11-23 against the experiment copy (Layer 3 setup
below): the game booted (headless CDP Chrome 157) and fetched **exactly the 8
expected files, nothing else** — full log at
`experiments/map-discovery/network-log.txt`:

```
/maps/metro/map.json [200]
/models/game/city/kit.glb [200]
/models/game/city/kit.json [200]
/maps/metro/landuse.webp [200]
/models/game/city/plaster_color.ktx2 [200]
/models/game/city/plaster_normal.ktx2 [200]
/models/game/city/plaster_orm.ktx2 [200]
/maps/metro/minimap.webp [200]
```

## Layer 3 — Directory experiment

`tools/experiment-map-discovery.sh` copies the capture to a throwaway
`experiments/map-discovery/live-copy/`, adds `maps/ampang/` (copy of metro's
map files under a new name), and the probe is run against that copy.

**Expected observation:** zero requests to `maps/ampang` — the game never
enumerates the directory it doesn't know about. The pristine capture stays
untouched (`node tools/check-capture.js` exit 0 is the guard).

**Result: CONFIRMED — `maps/ampang` was never fetched.** Run 2026-11-23: with
`maps/ampang/` present in the served copy (containing valid map.json, landuse,
minimap), the game booted and the network log contains **zero** requests to
`maps/ampang` (grep count: 0). The game only ever fetched `/maps/metro/*` —
proving directory enumeration does not exist. The pristine capture stayed
untouched (`node tools/check-capture.js` exit 0 after the run).

## Consequences for the roadmap

1. **Map swap works without bundle changes:** `/maps/metro/` is a *fetch path*.
   A deployed copy can serve different content at that path (an Ampang map.json
   replacing metro's) — the game loads whatever is there. This is the minimal
   data-driven modding path, and it is what "the map must load in the
   unmodified build" means in practice.
2. **Two maps in one deployment (SEL-02, Phase 6) cannot be pure data:** since
   only one path is ever fetched, a second title-screen entry needs either
   (a) serve-time path routing (two deployments / a router that serves
   different `maps/metro/` content per chosen map), or (b) the documented
   minimal isolated UI patch fallback (already allowed by REQUIREMENTS SEL-02).
3. **URL params are a precedent, not an extension point:** `?alley` proves the
   game branches on query params, but only between the two compiled-in modes —
   a new mode requires bundle changes.
