<!-- GSD:project-start source:PROJECT.md -->

## Project

**Threejs-Punk Ampang — Engine Docs, Modding Tooling & Localized Map**

A modding project for the captured "Threejs-Punk Drive" cyberpunk driving game (Three.js/WebGPU/Rapier production build, offline in `captures/live/`). The goal is to (1) fully reverse-engineer and document the game engine, (2) build modding tooling (MCP server + CLI + Blender authoring pipeline) on top of that understanding, and (3) ship a localized Kuala Lumpur map — Ampang district with KLCC Petronas Twin Towers, Ampang streets/LRT rail, and other KL icons — keeping the game's futuristic cyberpunk theme. For the modder/agent working on it and the player who ultimately drives the result.

**Core Value:** Driving through a recognizable, cyberpunk-styled Ampang/KLCC map in the unmodified captured game build — the map must load and be playable in the existing game without patching its bundle logic.

### Constraints

- **Tech stack**: Node.js tooling (matches existing scripts); MCP server in Node; Blender (GLB/KTX2 export) for asset authoring; game build stays as captured (no rebuild).
- **Compatibility**: All map/data mods must load in the captured build unchanged — formats must match exactly what the bundle's loaders expect (validated via verification scripts + boot test).
- **Legal/ownership**: Game assets and bundle are third-party copyrighted work; mods are for personal use; no public redistribution.
- **Fragility**: Hashed filenames and WASM decoders are version-pinned; a future live-site rebuild invalidates bundle-derived knowledge — docs must record bundle offsets/names alongside semantic meaning.
- **Performance**: New map must keep the game's draw-call/budget conventions (city-kit instancing, KTX2 textures) or it won't run smoothly on WebGPU.

<!-- GSD:project-end -->

<!-- GSD:stack-start source:codebase/STACK.md -->

## Technology Stack

## Summary

## Core runtime stack

| Layer | Technology | Evidence |
|---|---|---|
| Rendering | Three.js with the **WebGPU** backend (hard requirement, `WebGPUBackend`); TSL post-processing stack in upstream | REPORT.md §1.4; INSTALL.md requirements |
| Physics | **Rapier (WASM)** — chunk `assets/rapier-CGfTHJBj.js` + WASM; custom per-axle suspension vehicle model (not Rapier's raycast controller) | `captures/live/assets/`; `data/car-physics-specs.js` |
| Build tool | **Vite** (hashed `name-8char` chunks); upstream uses `vite ^6.3.5` + `@vitejs/plugin-basic-ssl` | `upstream-threejs-conference/package.json`; chunk naming in `captures/live/assets/` |
| Audio | WebAudio with **AudioWorklets** (`engineSampler.worklet-CiauAed6.js`, `engineSynth.worklet-tkiTUezc.js`); procedural synth engine fallback | `data/README.md`; asset manifest |
| Compression decoders | **Draco** (`draco_decoder-*.wasm` x2 + JS wrappers) and **Basis/KTX2** (`basis_transcoder-*.wasm` + JS) | `data/asset-manifest.txt`; `captures/live/libs/{draco,basis}/` |
| Animation/tweening | gsap `^3.15.0` (bundle contains gsap license strings) | upstream package.json; bundle strings |
| Spatial queries | `three-mesh-bvh ^0.9.13` (walk-mode BVH collision) | upstream package.json; REPORT.md §1.4 |

## Version pins (discoverable)

| Component | Version | Source |
|---|---|---|
| Game build marker | `3.15.0` | string in `data/index-CWmbkX4C.bundle.js` (identical in live build, per REPORT.md §1.0) |
| three | `^0.185.1` | `upstream-threejs-conference/package.json` |
| vite | `^6.3.5` | same |
| gsap | `^3.15.0` | same |
| three-mesh-bvh | `^0.9.13` | same |
| Deployment | Vercel (`deploy: vercel --prod`; live also at threejspunk.vercel.app) | upstream package.json; REPORT.md header |

## Bundle / production setup

- Two builds exist and are semantically identical (rebuild, not content update):
- Vite lazy chunks in the live build: `applyNeonLook-BCsOBN7s.js`, `loadVehicleRig-Bg1NjwK0.js`, `rapier-CGfTHJBj.js`.
- **All JS is minified production code — no source maps, no readable source.** Game data was recovered by static analysis (see `data/` and `tools/parse.js`).
- Feature flags observed in bundle: `so.missions`, `ve.missions`; `cityApi` handles world loading (`kind: "metro"`).
- PWA: `manifest.webmanifest` + 4 icons in `captures/live/icons/`.

## Asset formats

| Format | Used for | Location |
|---|---|---|
| `.glb` | car rigs (8), npc_car, city kit (`models/game/city/kit.glb` + `kit.json`), colliders (`colider.glb`), billboards, city geometry | `captures/live/models/` |
| `.ktx2` | GPU textures (plaster city textures, billboard atlas `textures/screens/ads.ktx2`) | `captures/live/models/game/city/`, `textures/screens/` |
| `.webp/.png/.jpg` | noise maps, puddle PBR set, story portraits, minimap/landuse | `captures/live/textures/`, `maps/metro/` |
| `.hdr` | HDRI sky (`hdri/sunflowers_puresky_1k.hdr`) | `captures/live/hdri/` |
| `.mp3/.wav` | voice lines, radio, UI, ambience, engine, turbo takes | `captures/live/audio/` |
| JSON | `missions.json` (17), `races.json` (23), `sigils.json` (54), engine configs (`audio/engine/v8.json`, `v12.json`), `playlist.json`, `voice/manifest.json`, `alley_colliders.json`, turbo `releases.json` | `data/` + `captures/live/audio/` |
| `.svg` | 54 sigil icons | `captures/live/models/game/sigils/` |
| `.woff2` | fonts: Orbitron, Gloock, Phosphor | `captures/live/fonts/` |

## Extracted game data (analysis deliverables)

- `data/missions.json` — missions with tiers, NPC quest-givers, waypoints, rule budgets (pace/slack/drift/damage/minSpeed/time).
- `data/races.json` — 23 checkpoint races with gate routes.
- `data/sigils.json` — 54 sigils with world anchors `[x,z]`.
- `data/car-physics-specs.js` — full Rapier tuning for 8 cars (base "Quadra Turbo-R" + 7 override patches).
- `data/raw-data-arrays.js` — raw minified source slices kept for verification.
- Full inventory in `data/asset-manifest.txt` (52 paths) — superseded by the complete live capture.

## Local tooling stack (`tools/`)

- Node.js scripts (CommonJS + ESM mix), no bundled package.json; dependency used: `playwright-core` (see `node_modules/`).
- Static extraction via regex over the bundle: `extract-live-assets.js`, `parse.js`, `resolve-dynamic-templates.js`; semantic bundle diff: `diff-bundles.js`.
- Downloads via shell + curl: `dl3.sh`, `download-live.sh`; dependency-free static server `serve.mjs` (node:http).
- REA 6.10.1 MCP (`analyze_javascript_application`, `inspect_wasm_artifact` with WABT 1.0.42) used to validate bundle/WASM (REPORT.md §1.0).

## How to run

- Playable artifact: serve `captures/live/` over HTTP (e.g. `node tools/serve.mjs` → http://localhost:8765), open in desktop Chrome/Edge 113+ with WebGPU (INSTALL.md).
- Source-level base only (walk mode + alley, no driving layer): `npm install && npm run dev` in `upstream-threejs-conference/`.

## Deferred init notes

- This workspace has no git repo, no package-lock at root, and no build pipeline of its own; version pins above come from the upstream clone and bundle strings, not from a lockfile.
- If a future phase rebuilds the game from source, the driving layer must be reimplemented — it exists only in minified form; `data/` is the reconstruction reference.

<!-- GSD:stack-end -->

<!-- GSD:conventions-start source:CONVENTIONS.md -->

## Conventions

## 1. Script style in `tools/` (first-party tooling)

| Convention | Evidence |
|---|---|
| Two module systems, split by purpose | CommonJS (`require('node:fs')`) for analysis/verification scripts — `extract-live-assets.js`, `diff-bundles.js`, `verify-boot.js`, `verify-drive.js`, `parse.js`; ESM for servers/utilities — `serve.mjs` uses `import http from 'node:http'` |
| `node:` protocol prefix on core imports | All inspected scripts: `node:fs`, `node:path`, `node:http`, `node:url` |
| Purpose-header comment on line 1 | `serve.mjs`: "Dependency-free static server..."; `diff-bundles.js`: "Semantic diff of old (Wayback 2026-10-15) vs new (live 2026-11-23) game bundle."; `verify-boot.js`: "Verify the offline game build boots in a real Chrome via CDP." |
| Top-level async IIFE with `.catch(e => { console.error('HARNESS ERROR:', e); process.exit(2); })` | `verify-boot.js`, `verify-drive.js` — uniform harness error pattern with exit code 2 |
| Exit codes encode outcome | `verify-boot.js`: exit 0 on boot success, 1 on failure/timeout, 2 on harness error |
| Event-listener capture of console/page/request errors | `verify-boot.js` collects `consoleLogs`, `pageErrors`, `failedRequests` arrays and prints a summary block (`=== OUTCOME`, `=== FAILED REQUESTS`, etc.) |
| Polling loops with deadline, not awaits on unknown UI | `verify-boot.js` polls body text + canvas count every 2 s up to 120 s; regex heuristics (`/LINK FAILED|Failed to load/i` for failure, loader-text absence for success) |
| Regex scraping over minified bundles as the core technique | `parse.js` uses a hand-rolled balanced-bracket scanner (`balanced()`) to slice arrays/objects out of the minified bundle; `extract-live-assets.js` and `diff-bundles.js` use match-all regexes for paths, briefs, mission names, sigils, car spec keys |
| Inline small helpers, no shared library | Every script is self-contained; no imports between tools/ scripts; no package.json in `tools/` |
| Bash downloaders with `set -u`, `BASE`/`OUT` constants, explicit path arrays | `download-live.sh` (`BASE="https://www.threejspunk.com"`, `OUT="../captures/live"`), older `dl.sh`/`dl3.sh` for Wayback CDX timestamps; raw download logs kept as `dl*.log` |
| CLI args over config files | `extract-live-assets.js` takes the bundle path as `process.argv[2]`; `serve.mjs` takes port as `argv[2]` (default 8765) |
| Zero dependencies where possible | `serve.mjs` is explicitly "dependency-free"; verification uses `playwright-core` `connectOverCDP('http://localhost:9222')` against an already-running Chrome rather than bundled browser launch |

## 2. Data file conventions in `data/`

| File | Shape / convention |
|---|---|
| `missions.json` | Array of 17 mission objects: `id` (kebab-case, e.g. `"first-fare"`), `name`, `icon` (Material icon name), `tier`, `from` (NPC id: pops/lux/fuse/rio/nyx), `brief` + `text` dialogue, `start: [x, z]`, `route: [[x,z], ...]` waypoints, rules (pace limit + slack, drift score, damage/crash budget, minSpeed, time limit) — see REPORT.md §1.3 |
| `races.json` | 23 race objects: start position + full gate-coordinate route arrays |
| `sigils.json` | 54 sigils: `id`, `icon`, `name`, `color`, lore text, world anchor `[x, z]` |
| `car-physics-specs.js` | Minified source slices: one full base spec ("Quadra Turbo-R": mass 1480, COM, inertia tensor, chassis colliders, per-axle suspension spring/damping/bump-stop/anti-roll, tire friction, steering) plus 7 override patches merged via `mh(Fu, {...})` |
| `raw-data-arrays.js` | Raw minified source slices kept deliberately for verification against the bundle (provenance, not readability) |
| `asset-manifest.txt` | Plain line-per-URL manifest (52 paths) |
| `index-CWmbkX4C.bundle.js` | Verbatim copy of the Wayback bundle kept next to the data extracted from it |

## 3. Hashing and naming conventions

- **FNV-1a voice-line filenames**: `/audio/voice/{pops|lux|rio|fuse|nyx|hex}/{fnv-hash}.mp3`
- **Vite hashed chunk names**: `name-{8-char base64ish hash}.ext` — e.g.
- **KTX2 texture naming**: `{material}_{maptype}.ktx2` under
- **Car rig naming**: `models/game/{carId}_rig.glb` (`quadra_rig.glb`,
- **Sigil SVGs**: `models/game/sigils/{id}.svg` keyed by sigil id.
- **Story portraits**: `textures/story/{npcId}.webp` + `{npcId}-thumb.webp`.
- **SHA-256 byte-identity** is the convention for proving WASM decoders unchanged

## 4. Directory layout (`captures/live/`, mirrors live site root)

## 5. Documentation conventions

- Root `REPORT.md`: dated header block (Date / Target), blockquote status banner,
- Root `INSTALL.md`: task-oriented — Requirements, numbered 3-step install with
- `data/README.md`: target description, access note, bullet inventory,
- Paths in docs are always relative to the workspace root; every claim is tied to a

<!-- GSD:conventions-end -->

<!-- GSD:architecture-start source:ARCHITECTURE.md -->

## Architecture

## 1. Production build layout (Vite, hash-named chunks)

| Chunk | Role |
|---|---|
| `index-BF0aHqAk.js` | Entire game logic: missions, races, sigils, car physics, world gen, audio, UI (2.0 MB) |
| `rapier-CGfTHJBj.js` | Rapier physics engine loader (WASM init) |
| `applyNeonLook-BCsOBN7s.js` | TSL/PostFX "neon look" pass |
| `loadVehicleRig-Bg1NjwK0.js` | Vehicle GLB rig loader (8 car rigs) |
| `engineSampler.worklet-CiauAed6.js`, `engineSynth.worklet-tkiTUezc.js` | AudioWorklets: procedural engine audio |
| `draco_decoder*.js/.wasm`, `draco_wasm_wrapper*.js`, `basis_transcoder*.js/.wasm` | Draco (GLB geometry) and Basis/KTX2 (texture) decoders |
| `index-EZerhYt4.css` | All styling (249 KB in Wayback build) |

## 2. Game subsystems (inferred from bundle + data)

- **Renderer / platform** — Three.js WebGPU backend (hard requirement, `WebGPUBackend`); PWA via
- **Car physics** — Rapier WASM with a custom per-axle suspension vehicle model (not Rapier's
- **Missions & races** — 17 story missions (`data/missions.json`: id, name, tier,
- **Sigils** — 54 collectibles (`data/sigils.json`: id, icon, name, color, lore,
- **NPCs & voice** — 6 characters (`pops`, `lux`, `rio`, `fuse`, `nyx`, `hex`). 155 voice lines
- **Radio & audio** — 15 tracks + `playlist.json` in `audio/radio/`; engine synth via AudioWorklets
- **World / metro city kit** — city accessed through a `cityApi` (kind "metro"):
- **Assets pipeline** — Draco-compressed GLBs for 8 car rigs + `npc_car.glb` + `sigils.glb`

## 3. Offline-server approach

## 4. Capture & analysis pipeline (`tools/`)

| Script | Purpose |
|---|---|
| `extract-live-assets.js` | Regex-scans a bundle for static asset paths (audio/models/textures/hdri) and Vite hash-named chunk references → full URL list |
| `resolve-dynamic-templates.js` | Finds dynamic path templates (`/models/game/sigils/${...}.svg`, story textures, voice, city models) and prints call-site context to identify the identifier arrays feeding them |
| `diff-bundles.js` | Semantic diff of old vs new bundle: mission briefs, mission names, sigil id/icon/name triples, car spec keys — proved the live build is a rebuild, not a content update (version marker 3.15.0 unchanged) |
| `download-live.sh` | Static downloader for the current asset set (bundle chunks, decoders, models, textures, maps, fonts, icons); voice/radio enumerated separately from manifests |
| `serve.mjs` | Static server for the offline build (see §3) |
| `parse.js`, `extract.js`, `parse2.js`, `car-specs.js` | Wayback-era bundle data extractors (missions, races, sigils, car specs) |
| `verify-*.js` | Playwright/CDP boot & gameplay verification |
| `urls.txt`, `dl3.sh` | Original Wayback asset manifest + CDX-timestamp downloader |

## 5. Related directories

- `upstream-threejs-conference/` — cloned open-source base (`ektogamat/threejs-conference`,
- `captures/wayback/` — older Wayback-only partial build (bundle, CSS, manifest, a few assets).
- `data/` — analysis outputs, see §2 above.

<!-- GSD:architecture-end -->

<!-- GSD:skills-start source:skills/ -->

## Project Skills

No project skills found. Add skills to any of: `.claude/skills/`, `.agents/skills/`, `.cursor/skills/`, `.github/skills/`, or `.codex/skills/` with a `SKILL.md` index file.
<!-- GSD:skills-end -->

<!-- GSD:workflow-start source:GSD defaults -->

## GSD Workflow Enforcement

Before using Edit, Write, or other file-changing tools, start work through a GSD command so planning artifacts and execution context stay in sync.

Use these entry points:
- `$gsd-fast` for a trivial task inline, with no subagents and no PLAN.md
- `$gsd-quick` for small fixes, doc updates, and ad-hoc tasks
- `$gsd-debug` for investigation and bug fixing
- `$gsd-execute-phase` for planned phase work

Do not make direct repo edits outside a GSD workflow unless the user explicitly asks to bypass it.
<!-- GSD:workflow-end -->

<!-- GSD:profile-start -->

## Developer Profile

> Profile not yet configured. Run `$gsd-profile-user` to generate your developer profile.
> This section is managed by `generate-claude-profile` -- do not edit manually.
<!-- GSD:profile-end -->
