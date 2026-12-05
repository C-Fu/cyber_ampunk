# Cyber-Ampunk — Threejs-Punk Drive: Ampang modding workspace

Personal-use reverse-engineering and modding workspace for the captured **Threejs-Punk
Drive** build (Three.js/WebGPU + Rapier, offline copy in `captures/live/`). The goal is a
playable, cyberpunk-styled **Kuala Lumpur / Ampang** map loaded into the unmodified
captured build — assets and data only, never a bundle rewrite.

| Doc | What it answers |
|---|---|
| `INSTALL.md` | Requirements, how to serve and open the captured build |
| `REPORT.md` | What the bundle is — renderer, physics, data, asset graph |
| `docs/modding-guide.md` | Mod layout, schemas, CLI/MCP verbs, the mod loop |
| `docs/engine/` | Cited engine findings: city kit, map discovery, physics, audio, missions |
| `docs/capture-integrity.md` | The `captures/live` SHA-256 baseline and `npm run check:capture` |
| `.planning/` | GSD project record — requirements, phases, plans, verification |

## Quick start

```powershell
npm install
node toolkit/index.js deploy mods/ampang builds/ampang --map ampang
node toolkit/index.js serve builds/ampang --port 8765   # open http://localhost:8765
```

## Commands

| Command | Proves |
|---|---|
| `npm run verify:gate` | The whole two-world boot/select/drive/serve/perf matrix (11 rows incl. `ampang/perf` vs the committed ceiling; exits non-zero on any regression or `insufficient:`) |
| `npm run perf:check` / `perf:baseline` | Ampang vs the recorded perf ceiling (`assets-src/perf/perf-ceiling.json`); re-record the baseline only as an explicit recorded action on the same GPU |
| `npm run capture:landmarks` / `capture:motion` | VER-03/VER-04 evidence frames from the game's own camera (`tools/shots.js` catalogue) |
| `npm run check:sign-rows` / `check:density` / `check:lrt-statics` / `check:landmark-features` / `check:motion-gate` | Density + evidence gates, each with negative self-checks (`verify:evidence:selftest` runs them all) |
| `npm run check:capture` | `captures/live/` is byte-identical to the recorded baseline |
| `npm run check:forma` | forma-3d is pinned and usable headless (CLI + MCP handshake) |
| `npm run check:lrt` | LRT station rows, names and sign glyphs (bands, watertight/centred signs, legible lettering) |
| `npm run check:landmarks` | Every landmark resolves through GLB → `kit.json` → `map.json` and touches the ground |
| `npm run check:minimap-landmarks` | Minimap + landuse regenerate from the same seed and show every landmark |
| `node toolkit/index.js lintglb <glb>` | A GLB obeys the kit's naming/LOD/material/extension contract |
| `node toolkit/index.js pack <mod>` | Mod data validates (map/kit schemas + landmark name resolution) |

## Authoring with forma

Landmark geometry is authored with **[forma-3d](https://github.com/wrong-nebula/forma)** — a
pure-WASM headless modelling engine driven by the `Forma-Pipe` language — instead of Blender.
forma is a **dev tool only**: it is a pinned `devDependency` and is always invoked as a
spawned binary (`node_modules/forma-3d/bin/forma.mjs`); no repo module imports it and nothing
of it ships inside the game build.

- **Pin:** `package.json` → `"forma-3d": "0.4.2"` (exact, no caret).
- **License:** forma-3d is **GPL-3.0-or-later**. Accepted as a dev tool on that basis: it is
  executed as a separate process, so no GPL code is linked into this repo's modules or into
  any shipped artifact. Everything the repo ships (GLBs, JSON, PNGs) is its own output.
- **Repo check:** `npm run check:forma` (`node tools/check-forma-install.js`) asserts the pin,
  the headless CLI version/eval, and a full MCP `initialize` + `tools/list` handshake with
  100 % JSON-RPC stdout purity.

### Global MCP registration (per-machine, not a repo artifact)

The forma MCP server (`forma-3d-mcp`, stdio JSON-RPC 2.0, tools `eval` / `inspect` / `tx` /
`export`) can be registered once per machine with OpenCode. This edits the **user-level**
config only — the repository never depends on it, and `npm run check:forma` proves the repo
path independently.

```powershell
opencode mcp add forma -- npx -y -p forma-3d@0.4.2 forma-3d-mcp
```

Equivalent entry in `%USERPROFILE%\.config\opencode\opencode.json` (merging into the existing
`mcp` object — do not replace other servers):

```json
{
  "mcp": {
    "forma": {
      "type": "local",
      "command": ["npx", "-y", "-p", "forma-3d@0.4.2", "forma-3d-mcp"],
      "enabled": true
    }
  }
}
```

After a restart the session exposes `forma` tools directly. Verify by running
`forma eval` with `box(1,1,1,z0=0)` — it must answer `WT=ok NM=0`.

### forma → kit pipeline

```
tools/landmarks/<name>.forma        Forma-Pipe source (no BOM — a BOM breaks eval)
  └─ forma-build <script> --name <twr_|sign_>… --mode lods --lod1 <lod1.forma>
       └─ strict eval → normalize (rename, drop materials, _MATID) → lintglb → [validator]
            └─ merge-into-kit --src <glb>   (entry names come from tools/landmarks/data.js)
                 └─ generate-map + generate-minimap → deploy → pack → check-landmarks
```

`tools/landmarks/data.js` is the **single source** for landmark names, hulls, palette bands
and placements; `kit.json`, `map.json`, the minimap and the checkers all read from it.

`forma-build` is a toolkit verb (`npm run forma:build -- <script> …`): one JSON object on
stdout, exit 0/1, stages `args → eval → normalize → lintglb → validator`, and nothing is written
into `--out` unless every stage passes. `merge-into-kit` accepts those GLBs **by entry name**
only — an unnormalized `forma_mesh` export is refused with exit 1 (the game would drop it
silently). `npm run check:forma-contract` and `npm run check:merge-contract` prove both.

The glTF conformance check is optional: install `gltf-validator` (`npm i -D --save-exact
gltf-validator`) to enforce it; without it `forma-build` reports `validator: {"status": "skipped
(not installed)"}` and stays green.

**Landmark kit contract.** The engine instancer reads `assets[J].geometries[0]` and clones one
instanced draw per geometry, so **each kit node must ship exactly ONE primitive** — forma exports
one primitive per material, so author **one named part per kit row** (`S_main`, `S_ice`, `S_warm`,
`S_red`, `S_name`, `S_legend`), each `| mat("kit_row", color=…)` with its own near-distinct colour.
The LRT station scripts are generated (`node tools/build-lrt-stations.js` from
`tools/landmarks/lrt-station.forma.tmpl` + `tools/landmarks/glyphs.js`) — edit the template or the
font, never the generated `.forma`. Landmark screenshots come from the game's own camera:
`node tools/capture-landmarks.js --build builds/ampang --expect twr_lrt_cempaka --close 120:14:1:0 --bearing 0 --aim 196:15:-150`.
