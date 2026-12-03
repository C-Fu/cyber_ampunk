// Modding guide — the get_modding_guide MCP tool payload. Compact agent-facing
// reference for modding the captured Threejs-Punk Drive build.

# Threejs-Punk Ampang Modding Guide

## Mod directory layout

A mod lives in `mods/<name>/`:

```
mods/<name>/
  mod.json              {"name": "<name>", "version": "0.1.0"}
  overlay/              files that mirror captures/live/ relative paths
    maps/metro/map.json   e.g. a modified map
    models/game/city/kit.json
```

The overlay is applied on top of a full copy of the capture at deploy time —
the pristine capture is never modified (guarded by a SHA-256 baseline).

## Schemas (7)

| Schema | Validates |
|---|---|
| `schemas/map.schema.json` | `maps/*/map.json` — placements are flat float arrays: stride 5 = [assetIdx, x, z, scale, rotY] (buildings/towers/props); stride 6 = [assetIdx, x, yOff, z, scale, rotY] (signs/landmarks); lamps 4, wires/screens/fillers 7. Stride enforcement lives in the zod source (`tools/schemas/`). |
| `schemas/kit.schema.json` | city kit: palette (61 materials), buildings/towers with hull + lods, props, signs (blade/flat) |
| `schemas/missions.schema.json` | story missions (17) — rules: pace/slack/drift/time/zone/damage/crashes/minSpeed/topSpeed/noNitro/smash/chain |
| `schemas/races.schema.json` | checkpoint races (23) |
| `schemas/sigils.schema.json` | collectible sigils (54) |
| `schemas/playlist.schema.json` | radio playlist (15 tracks) |
| `schemas/voice-manifest.schema.json` | voice line manifest (155 lines) |

## The mod loop

list → validate → pack → deploy → verify:

| Step | CLI | MCP tool |
|---|---|---|
| list | (readdir) | `list_assets` |
| validate | `node toolkit/index.js validate <file>` | `validate_data` |
| pack | `node toolkit/index.js pack <mod>` | `pack_deploy` (pack + deploy) |
| deploy | `node toolkit/index.js deploy <mod> <build> [--map metro\|ampang]` | `pack_deploy` (pack + deploy) |
| serve | `node toolkit/index.js serve <build> --port 8899 [--host 0.0.0.0]` — stateless; document requests with an unknown `?map=` return 400 | (manual) |
| verify | `node toolkit/index.js verify <build> --scenario boot\|walk\|drive\|title\|select\|serve [--map-name metro\|ampang] [--direct-url]` | `verify_boot` |
| serve contract | `node toolkit/index.js serve-contract <build>` (browser-free; same verdict as `verify --scenario serve`) | — |

Notes on deploy:

- `deploy` also validates that the overlay's `index.html` carries a `data-entry="/assets/<bundle>.js"` attribute and that the entry exists in the build, and writes `entry` into the manifest.
- Build kinds (each carries a `kind` in `<build>/mod-manifest.json`):

  | Command | Build | Worlds it carries |
  |---|---|---|
  | `deploy <mod> <build>` | capture + overlay modules/shell; the mod's `maps/` replace the capture's wholesale when it has any | whatever the mod ships |
  | `deploy <mod> <build> --map ampang` (or `deploy --ampang <build>`) | Ampang base: capture assets, the mod's `maps/` **replaced wholesale**, shell on top, entry rewritten | `maps/ampang/` (+ `maps/metro/` only if the mod ships one) |
  | `deploy --shell <build> [--from <dir>]` | title-only build: a verbatim copy of the overlay directory (no capture, no city assets) | none |
  | `deploy --pristine [--from captures/live] <build>` | verbatim capture copy, no overlay, no `mod.json`, no `data-entry` | `maps/metro/` only (`kind: "pristine-capture"`) |

- `--map ampang` requires the overlay's `maps/ampang/map.json` to declare `name: "ampang"` — a build must never serve a world under the wrong URL. The old "both routed trees" rule is retired: every world a build ships is a world its title cards can offer, and stateless serving selects the tree from the bundle's own `/maps/<world>/` URL.
- `builds/ampang` is the Ampang base; `builds/metro` is the pristine capture (`deploy --pristine`). Both are rebuilt by the verification gate, so a PASS always refers to freshly deployed output.
- `tools/serve.mjs` is a deprecated shim that forwards to `toolkit serve` (it prints a deprecation notice to stderr).

## Map system essentials

- Landmarks are **kit tower entries**, not standalone GLBs: `map.json landmarks.assets` must name towers in `kit.json`; geometry must exist in `kit.glb` (add to the kit, don't ship separate files).
- The plaster texture triple (`plaster_{color,normal,orm}.ktx2`) is hardcoded — one material system for the whole city kit.
- Placement strides are decoded positionally by the instancer; wrong lengths crash the city builder.
- See `docs/engine/map-city-kit.md` (cited to deobfuscated bundle lines) for the full system.

## Map selection (SEL-01 verdict, updated for v2.0)

The bundle's map root is a **single constant read once at module-eval**: the document URL
containing `?map=ampang` yields `/maps/ampang/`, anything else yields `/maps/metro/`. There is
no directory enumeration and no runtime map swap — the choice is made from the URL before the
first map fetch, so one document loads exactly one map.

`/models/game/city/` stays a single **shared** kit path: both worlds are built from the same
`kit.glb` + `kit.json` and the same KTX2 materials.

`toolkit serve` is a **stateless** static server: the request path maps to a file, full stop.
There is no `/__map/` route and no `activeMap` global (both were removed in v2.0), so no request
can be steered to another world's tree and concurrent clients cannot leak state. The world is
chosen client-side by the title shell, which rewrites the URL with
`history.replaceState(null, '', '/?map=<world>&nointro')` and then imports the bundle once.
Documents carrying an unknown `?map=` value return `400 bad world: <value>` — for **every**
spelling of the document request (`/`, `/index.html`, `/./index.html`, `//index.html`,
`/INDEX.HTML` on a case-insensitive file system). The server resolves the request to its file
(normalise, decode once, case-fold the realpath) and classifies it as a document by extension, so a
raw-string comparison cannot be bypassed. Non-document requests (`/maps/…`, `/assets/…`) are not
subject to the whitelist. The whole spelling class is a machine-checkable gate: `node toolkit/index.js serve-contract <build>` (or `node tools/check-serve-contract.js`) drives the real server with no browser and exits non-zero if any marker fails; `node tools/check-serve-contract.js --self-check` proves each marker *can* fail by pointing it at deliberately wrong servers (the pre-Phase-10 `activeMap` server, a literal-only whitelist, a root-escaping server).

See `docs/engine/map-discovery-verdict.md` for the bundle evidence.

## What verify PASS means

A PASS verdict requires ALL markers true: the deployed map.json was fetched (HTTP 200) at the requested world's path (`/maps/<--map-name>/map.json`), exactly **one** map.json load occurred, the served response body's `name` equals the world named by `--map-name` (a fixed per-world expectation: `metro` expects `name === "metro"`, `ampang` expects `name === "ampang"` — **not** whatever that tree's own `map.json` declares, which would be a self-comparison and could never fail), the static title shell handed off (`#title-shell` detached), the game's `[metro]` city-build log appeared, the game booted (canvas + HUD), and WebGPU is available. drive scenarios additionally require an HUD speed delta and a **running** `AudioContext`. Anything less is a FAIL citing the failed marker.

World identity is therefore a real check: `verify builds/ampang --map-name metro` **FAILS** today with `maps/metro serves "ampang" data, expected world "metro"` because the Ampang overlay's metro tree is not pristine metro content (D-17). A pristine `builds/metro` and its PASS belong to Phase 11. The run also reports `declaredMapName` (what the on-disk `maps/<world>/map.json` says) next to `expectedMapName`, so a wrong-tree build names its divergence. Omitting `--map-name` keeps the legacy check (any world may be served; the name is not asserted).

The run also records a runtime `probe` block (not pass/fail on its own, except audio in drive):
`introMounted` (bundle intro — expected `false` under `?nointro`), `shellStillMounted`
(expected `false`), `hudSignals`/`hudToken`, `storyOpened`/`storyToken`, and every observed
`AudioContext` state. Use it to diagnose an unexpected boot.
