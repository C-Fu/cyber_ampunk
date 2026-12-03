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
| deploy | `node toolkit/index.js deploy <mod> <build>` | `pack_deploy` |
| serve | `node toolkit/index.js serve <build> --port 8899 [--host 0.0.0.0]` | (manual) |
| verify | `node toolkit/index.js verify <build> --scenario boot\|walk\|drive` | `verify_boot` |

## Map system essentials

- Landmarks are **kit tower entries**, not standalone GLBs: `map.json landmarks.assets` must name towers in `kit.json`; geometry must exist in `kit.glb` (add to the kit, don't ship separate files).
- The plaster texture triple (`plaster_{color,normal,orm}.ktx2`) is hardcoded — one material system for the whole city kit.
- Placement strides are decoded positionally by the instancer; wrong lengths crash the city builder.
- See `docs/engine/map-city-kit.md` (cited to deobfuscated bundle lines) for the full system.

## Map selection (SEL-01 verdict)

Map loading is **hardcoded** to `/maps/metro/` (the only map path in the bundle; no directory enumeration). A mod swaps map **content** at that path — adding a second map directory does nothing. Dual-map deployment needs serve-time path routing or the documented minimal UI patch. See `docs/engine/map-discovery-verdict.md`.

## What verify PASS means

A PASS verdict requires ALL markers true: the deployed map.json was fetched (HTTP 200), its **served response body** name matches the expected map, the game's `[metro]` city-build log appeared, the game booted (canvas + HUD), and WebGPU is available. drive scenarios additionally require an HUD speed delta. Anything less is a FAIL citing the failed marker.
