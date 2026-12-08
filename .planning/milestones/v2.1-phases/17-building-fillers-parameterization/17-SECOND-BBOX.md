# Second-Bbox Parameterization Smoke (GEN-07)

- **Date:** 2026-12-07
- **Status:** **COMPLETE** - the MVT pre-scan exceeded its tolerance (`pathDecision: pbf`) so the bake took its own PBF leg; with osmium restored it baked, generated a scratch world and boot-checked **PASS**.
- **Centre:** Merdeka, Kuala Lumpur `3.1478,101.6937`
- **Bbox:** `800x800` metres
- **Scratch root:** `builds/17-second-bbox/` (gitignored)
- **Real active pin untouched:** `mods/putrajaya_test/extract/active.json` still names `2026-12-06T150400Z__pbf` (sha256 `f7e1cf7496e5d19207769a6ef332f1887f96ea4a6b3af784e8a0b38ca9abe301`; `manifestSha256 0772900752070ad7b48ce6a40149dc5e32a278d31909c1f82dffa08104607197`)
- **`builds/putrajaya_test` untouched:** `maps/putrajaya_test/map.json` sha256 `85b6924c5f52cda843b0b38d7025f55a4464f2e4ccc7907f049e57e591f8e10d` (LastWriteTime 2026-12-07 15:06:39, before this run)

## Prerequisites (scratch toolchain, no system install)

The osmium prerequisite recorded in 14-03 was no longer on disk, so it was rebuilt in scratch:

- micromamba: user-level win-64 binary from `https://micro.mamba.pm/api/micromamba/win-64/latest`, unpacked under `%TEMP%\opencode\bake17-osmium\`
- env: `micromamba create -y -p %TEMP%\opencode\bake17-osmium\env -c conda-forge osmium-tool` → `osmium version 1.19.1`, `libosmium version 2.23.1`
- PBF: `curl -sS -L -o %TEMP%\opencode\bake17-pbf\malaysia-singapore-brunei-latest.osm.pbf https://download.geofabrik.de/asia/malaysia-singapore-brunei-latest.osm.pbf`
  - bytes **254,415,059** (14-03 recorded 254,374,271 → **+40,788 B drift**; Geofabrik regenerates the extract, so feature counts may move slightly)
  - sha256 `A1A44DF62F85710DF1DD9484AF473540D164A44976ACAB6F69198BB99FEC9723`
- The PBF was copied under the gitignored scratch root for the bake (`builds/17-second-bbox/pbf/`); nothing is committed for the env or the download.

## Exact commands

```
node toolkit/index.js bake-extract --center 3.1478,101.6937 --bbox 800x800 --out builds/17-second-bbox/pin --pbf-file builds/17-second-bbox/pbf/malaysia-singapore-brunei-latest.osm.pbf
node toolkit/index.js deploy mods/ampang builds/17-second-bbox/build --map putrajaya_test
node toolkit/index.js generate-world --pin builds/17-second-bbox/pin --from-pin --out builds/17-second-bbox/build/maps/putrajaya_test
node toolkit/index.js verify builds/17-second-bbox/build --scenario boot --map-name putrajaya_test
```

`osmium` was on PATH for the bake via `%TEMP%\opencode\bake17-osmium\env\Library\bin`.

Execution correction: the plan's deploy form `deploy mods/putrajaya_test ...` is not a standalone modDir (`deployThreeWorld` requires `mod.json`, which `mods/putrajaya_test` does not carry). `generate-world`'s USAGE documents the correct tree-source form `deploy mods/ampang <build> --map putrajaya_test`, which is what ran.

## Bake result (exit 0, WALL 55,064 ms)

```json
{"verb":"bake-extract","ok":true,"pin":"2026-12-07T135856Z__pbf","manifest":"builds/17-second-bbox/pin/2026-12-07T135856Z__pbf/manifest.json","featuresSha256":"44d1e34c46180fdc54b83503bf346e36a798d7f38de6370b2bd2a7191b523e8f","counts":{"buildings":476,"roads":932,"water":9,"drivableRoads":337,"oneway":215,"tunnels":8,"bridges":31,"heights":{"measured":124,"levels":58,"default":294,"quarantined":294,"clamped":1},"validity":{"ok":476,"repaired":0,"dropped":0,"droppedPct":0},"dissolve":{"duplicatesRemoved":0,"stitched":0,"residualSplits":0,"polygonRoadsNormalized":20},"clippedAtBboxEdge":{"buildings":67,"roads":128}},"scan":{"denominator":10971,"affected":810,"affectedPct":7.383101,"perDetector":{"straightCut":20,"sliver":3,"duplicate":586,"truncated":660},"stitched":8022,"residualSplits":982,"duplicatesRemoved":375,"containmentRemoved":291,"pathDecision":"pbf","tolerancePct":1},"pathTaken":"pbf","warnings":[]}
```

(abridged counts; the full verbatim object is in the shell log)

## Recorded fields

| Field | Value |
|---|---|
| Bake `pathDecision` | `pbf` (MVT pre-scan affectedPct 7.383101 > tolerancePct 1) |
| Scan denominator / affected | 10971 / 810 |
| Per-detector | straightCut 20, sliver 3, duplicate 586, truncated 660 |
| Dissolve (tile pre-scan) | stitched 8022, residualSplits 982, duplicatesRemoved 375, containmentRemoved 291 |
| Scratch pin | `2026-12-07T135856Z__pbf` (`featuresSha256 44d1e34c…`) |
| Scratch pin manifest centre/bbox | `3.1478,101.6937` / `800x800` |
| Scratch `active.json` | `builds/17-second-bbox/pin/active.json` → `2026-12-07T135856Z__pbf` |
| Sidecar `pin` | `builds/17-second-bbox/pin/2026-12-07T135856Z__pbf` (scratch; `source geofabrik-osmium-pbf`) |
| Second map hash | `map.json 63f451bb388f473ed5676e0f160d52c2008ba3c9b21084792f1cabda55b46deb` (Putrajaya `85b6924c…`, differs) |
| Sidecar other outputs | `landuse.png c32c68807eb1c8b397681b4c7776ef9bef3c26b6dacaf04bd7b1deae86fd5974`, `minimap.png 301a1e50a49fd9144069434176421b2af21c7882566938de7cba74a04d404b31` |
| Graph | nodes 412, edges 457, components 18, largest 306, degree0 0 |
| Spawn | osm_id 502729744, position [-292.93,-313.09], yaw -1.549156, road 139 |
| Boot verdict | **PASS** (durationMs 6338; screenshot `builds\verify-artifacts\run-1796652167703\boot.png`) |

## Boot markers

`booted true, gpuAvailable true, mapFetch200 true, mapNameMatches true, mapPathMatches true, mapJsonFetches 1, shellHandedOff true, enteredWorld putrajaya_test, observedMapName putrajaya_test, observedMapPath /maps/putrajaya_test/map.json, hudSignals true, audioStates ["running"], errors []`.

## History: the recorded BLOCKED branch

Before osmium was restored, the same bake reached the identical scan decision and then failed the PBF leg with `spawnSync osmium ENOENT`; that branch was recorded BLOCKED rather than forcing the MVT path (commit `bb38e50`). The scan decision and payload above are unchanged - this document now records the completed path of that same decision.
