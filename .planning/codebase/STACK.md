# STACK — Threejs-Punk Drive (captured offline workspace)

**Last updated:** 2026-11-24
**Scope:** technologies, runtimes, dependencies, build/production setup, and asset formats found across `extracted-data/`, `game-assets-live/`, and `upstream-threejs-conference/`. Grounded in REPORT.md, INSTALL.md, `extracted-data/README.md`, `upstream-threejs-conference/package.json`, and inspection of the production bundle and live-build directory tree.

## Summary

This workspace is not a source project — it is a captured, reverse-engineered copy of a deployed WebGPU game. The playable artifact (`game-assets-live/`, 332 files / 124 MB) is the minified Vite production build of "Threejs-Punk Drive" (package name `threejs-punk`, version marker `3.15.0` inside the bundle), served statically and running entirely client-side in Chrome/Edge 113+. The technology stack (Three.js WebGPU renderer, Rapier WASM physics, GLB/KTX2 assets, AudioWorklet engine synth) was established by analyzing the bundle; the upstream open-source base lives in `upstream-threejs-conference/`.

## Core runtime stack

| Layer | Technology | Evidence |
|---|---|---|
| Rendering | Three.js with the **WebGPU** backend (hard requirement, `WebGPUBackend`); TSL post-processing stack in upstream | REPORT.md §1.4; INSTALL.md requirements |
| Physics | **Rapier (WASM)** — chunk `assets/rapier-CGfTHJBj.js` + WASM; custom per-axle suspension vehicle model (not Rapier's raycast controller) | `game-assets-live/assets/`; `extracted-data/car-physics-specs.js` |
| Build tool | **Vite** (hashed `name-8char` chunks); upstream uses `vite ^6.3.5` + `@vitejs/plugin-basic-ssl` | `upstream-threejs-conference/package.json`; chunk naming in `game-assets-live/assets/` |
| Audio | WebAudio with **AudioWorklets** (`engineSampler.worklet-CiauAed6.js`, `engineSynth.worklet-tkiTUezc.js`); procedural synth engine fallback | `extracted-data/README.md`; asset manifest |
| Compression decoders | **Draco** (`draco_decoder-*.wasm` x2 + JS wrappers) and **Basis/KTX2** (`basis_transcoder-*.wasm` + JS) | `extracted-data/asset-manifest.txt`; `game-assets-live/libs/{draco,basis}/` |
| Animation/tweening | gsap `^3.15.0` (bundle contains gsap license strings) | upstream package.json; bundle strings |
| Spatial queries | `three-mesh-bvh ^0.9.13` (walk-mode BVH collision) | upstream package.json; REPORT.md §1.4 |

## Version pins (discoverable)

| Component | Version | Source |
|---|---|---|
| Game build marker | `3.15.0` | string in `extracted-data/index-CWmbkX4C.bundle.js` (identical in live build, per REPORT.md §1.0) |
| three | `^0.185.1` | `upstream-threejs-conference/package.json` |
| vite | `^6.3.5` | same |
| gsap | `^3.15.0` | same |
| three-mesh-bvh | `^0.9.13` | same |
| Deployment | Vercel (`deploy: vercel --prod`; live also at threejspunk.vercel.app) | upstream package.json; REPORT.md header |

## Bundle / production setup

- Two builds exist and are semantically identical (rebuild, not content update):
  - Wayback 2026-10-15: `index-CWmbkX4C.js` (2057 KB) — copy at `extracted-data/index-CWmbkX4C.bundle.js`
  - Live 2026-11-23: `game-assets-live/assets/index-BF0aHqAk.js` (2028 KB)
- Vite lazy chunks in the live build: `applyNeonLook-BCsOBN7s.js`, `loadVehicleRig-Bg1NjwK0.js`, `rapier-CGfTHJBj.js`.
- **All JS is minified production code — no source maps, no readable source.** Game data was recovered by static analysis (see `extracted-data/` and `rea-capture/parse.js`).
- Feature flags observed in bundle: `so.missions`, `ve.missions`; `cityApi` handles world loading (`kind: "metro"`).
- PWA: `manifest.webmanifest` + 4 icons in `game-assets-live/icons/`.

## Asset formats

| Format | Used for | Location |
|---|---|---|
| `.glb` | car rigs (8), npc_car, city kit (`models/game/city/kit.glb` + `kit.json`), colliders (`colider.glb`), billboards, city geometry | `game-assets-live/models/` |
| `.ktx2` | GPU textures (plaster city textures, billboard atlas `textures/screens/ads.ktx2`) | `game-assets-live/models/game/city/`, `textures/screens/` |
| `.webp/.png/.jpg` | noise maps, puddle PBR set, story portraits, minimap/landuse | `game-assets-live/textures/`, `maps/metro/` |
| `.hdr` | HDRI sky (`hdri/sunflowers_puresky_1k.hdr`) | `game-assets-live/hdri/` |
| `.mp3/.wav` | voice lines, radio, UI, ambience, engine, turbo takes | `game-assets-live/audio/` |
| JSON | `missions.json` (17), `races.json` (23), `sigils.json` (54), engine configs (`audio/engine/v8.json`, `v12.json`), `playlist.json`, `voice/manifest.json`, `alley_colliders.json`, turbo `releases.json` | `extracted-data/` + `game-assets-live/audio/` |
| `.svg` | 54 sigil icons | `game-assets-live/models/game/sigils/` |
| `.woff2` | fonts: Orbitron, Gloock, Phosphor | `game-assets-live/fonts/` |

## Extracted game data (analysis deliverables)

- `extracted-data/missions.json` — missions with tiers, NPC quest-givers, waypoints, rule budgets (pace/slack/drift/damage/minSpeed/time).
- `extracted-data/races.json` — 23 checkpoint races with gate routes.
- `extracted-data/sigils.json` — 54 sigils with world anchors `[x,z]`.
- `extracted-data/car-physics-specs.js` — full Rapier tuning for 8 cars (base "Quadra Turbo-R" + 7 override patches).
- `extracted-data/raw-data-arrays.js` — raw minified source slices kept for verification.
- Full inventory in `extracted-data/asset-manifest.txt` (52 paths) — superseded by the complete live capture.

## Local tooling stack (`rea-capture/`)

- Node.js scripts (CommonJS + ESM mix), no bundled package.json; dependency used: `playwright-core` (see `node_modules/`).
- Static extraction via regex over the bundle: `extract-live-assets.js`, `parse.js`, `resolve-dynamic-templates.js`; semantic bundle diff: `diff-bundles.js`.
- Downloads via shell + curl: `dl3.sh`, `download-live.sh`; dependency-free static server `serve.mjs` (node:http).
- REA 6.10.1 MCP (`analyze_javascript_application`, `inspect_wasm_artifact` with WABT 1.0.42) used to validate bundle/WASM (REPORT.md §1.0).

## How to run

- Playable artifact: serve `game-assets-live/` over HTTP (e.g. `node rea-capture/serve.mjs` → http://localhost:8765), open in desktop Chrome/Edge 113+ with WebGPU (INSTALL.md).
- Source-level base only (walk mode + alley, no driving layer): `npm install && npm run dev` in `upstream-threejs-conference/`.

## Deferred init notes

- This workspace has no git repo, no package-lock at root, and no build pipeline of its own; version pins above come from the upstream clone and bundle strings, not from a lockfile.
- If a future phase rebuilds the game from source, the driving layer must be reimplemented — it exists only in minified form; `extracted-data/` is the reconstruction reference.
