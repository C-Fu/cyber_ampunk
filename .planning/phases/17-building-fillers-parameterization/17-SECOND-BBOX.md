# Second-Bbox Parameterization Smoke (GEN-07)

- **Date:** 2026-12-07
- **Status:** **BLOCKED** — the MVT artifact scan exceeded its tolerance (`pathDecision: pbf`) and the PBF fallback cannot run because `osmium` is absent.
- **Centre:** Merdeka, Kuala Lumpur `3.1478,101.6937`
- **Bbox:** `800x800` metres
- **Scratch root:** `builds/17-second-bbox/` (gitignored)
- **Real active pin untouched:** `mods/putrajaya_test/extract/active.json` still names `2026-12-06T150400Z__pbf` (sha256 `f7e1cf7496e5d19207769a6ef332f1887f96ea4a6b3af784e8a0b38ca9abe301`; `manifestSha256 0772900752070ad7b48ce6a40149dc5e32a278d31909c1f82dffa08104607197`)
- **`builds/putrajaya_test` untouched:** `maps/putrajaya_test/map.json` sha256 `85b6924c5f52cda843b0b38d7025f55a4464f2e4ccc7907f049e57e591f8e10d`, LastWriteTime 2026-12-07 15:06:39 (before this run)

## Exact command

```
node toolkit/index.js bake-extract --center 3.1478,101.6937 --bbox 800x800 --out builds/17-second-bbox/pin
```

Duration: ~92 minutes wall (process start 15:55:16 → final output 17:27:14 local), single-core CPU-bound in the MVT dissolve/scan stages. Network is confined to this verb; it fetched 9 tiles (`segment 20261122_124456_pt`).

## Bake result (verbatim)

```json
{"verb":"bake-extract","ok":false,"stage":"fetch","error":"boundary-artifact scan affectedPct 7.383101 exceeds tolerancePct 1 (pathDecision pbf); osmium is not available (spawnSync osmium ENOENT) — install with: winget install osmium-tool.osmium (documented fallbacks: Chocolatey osmium and the official Windows binary), then re-run","scan":{"denominator":10971,"affected":810,"affectedPct":7.383101,"perDetector":{"straightCut":20,"sliver":3,"duplicate":586,"truncated":660},"stitched":8022,"residualSplits":982,"duplicatesRemoved":375,"containmentRemoved":291,"pathDecision":"pbf","tolerancePct":1}}
```

## Recorded fields

| Field | Value |
|---|---|
| Bake `pathDecision` | `pbf` (affectedPct 7.383101 > tolerancePct 1) |
| Scan denominator / affected | 10971 / 810 |
| Per-detector | straightCut 20, sliver 3, duplicate 586, truncated 660 |
| Dissolve | stitched 8022, residualSplits 982, duplicatesRemoved 375, containmentRemoved 291 |
| Scratch pin manifest centre/bbox | **not written** (the bake fails before the write stage; `builds/17-second-bbox/` is empty) |
| Scratch `active.json` | **not written** |
| Sidecar `pin` | n/a (no world generated) |
| Second map hash | n/a |
| Boot verdict | n/a (nothing to boot) |

## osmium install hint

```
winget install osmium-tool.osmium
```

Then download the Geofabrik extract with curl -O:

```
https://download.geofabrik.de/asia/malaysia-singapore-brunei-latest.osm.pbf
```

and re-run the same bake command (the bake switches to the PBF leg on its own decision; the MVT path was **not** forced, and the real pin pointer was never touched).

## Why this is BLOCKED and not forced

The whole-window switch is the bake's own recorded decision from the artifact scan (7.38% affected against a 1% tolerance). Forcing the MVT path would ship a pin with seam-cut/duplicate/truncated geometry at 7x the recorded tolerance; the plan records this branch BLOCKED instead. GEN-07 stays open until osmium is available (or a `--pbf-geojson` window artifact for this bbox is supplied) and the bake can complete.

## Toolchain reinstall and PBF re-download (2026-12-07, later session)

The osmium prerequisite recorded in 14-03 was no longer on disk, so it was rebuilt in scratch (no system install):

- micromamba: user-level win-64 binary from `https://micro.mamba.pm/api/micromamba/win-64/latest`, unpacked under `%TEMP%\opencode\bake17-osmium\`
- env: `micromamba create -y -p %TEMP%\opencode\bake17-osmium\env -c conda-forge osmium-tool` → `osmium version 1.19.1`, `libosmium version 2.23.1`
- PBF: `curl -sS -L -o %TEMP%\opencode\bake17-pbf\malaysia-singapore-brunei-latest.osm.pbf https://download.geofabrik.de/asia/malaysia-singapore-brunei-latest.osm.pbf`
  - bytes **254,415,059** (14-03 recorded 254,374,271 → **+40,788 B drift**; Geofabrik regenerates the extract, so feature counts may move slightly)
  - sha256 `A1A44DF62F85710DF1DD9484AF473540D164A44976ACAB6F69198BB99FEC9723`
- Nothing is committed for the env or the download: both live in system-temp scratch only.

