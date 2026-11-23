# ARCHITECTURE — Threejs-Punk Drive (offline capture workspace)

**Last updated:** 2026-11-24

This workspace is not source code; it is a reconstructed, offline-runnable copy of the
production build of "Threejs-Punk Drive" (https://threejspunk.com, package `threejs-punk`,
a WebGPU + Three.js + Rapier cyberpunk driving game by Anderson Mancini and Sunag,
continuation of `ektogamat/threejs-conference`), plus the extraction tooling used to
capture and analyze it. All "architecture" below is inferred from the minified Vite
production bundle (`game-assets-live/assets/index-BF0aHqAk.js`, 2,028,859 bytes), the
runtime data files, and the directory layout of the served build — see `REPORT.md`,
`INSTALL.md`, and `extracted-data/README.md` for the capture narrative.

## 1. Production build layout (Vite, hash-named chunks)

Entry is `game-assets-live/index.html`: a single `<script type="module" crossorigin src="/assets/index-BF0aHqAk.js">`
(Google Analytics was stripped for offline use; nothing else modified). The bundle lazily
loads sibling chunks in `assets/`:

| Chunk | Role |
|---|---|
| `index-BF0aHqAk.js` | Entire game logic: missions, races, sigils, car physics, world gen, audio, UI (2.0 MB) |
| `rapier-CGfTHJBj.js` | Rapier physics engine loader (WASM init) |
| `applyNeonLook-BCsOBN7s.js` | TSL/PostFX "neon look" pass |
| `loadVehicleRig-Bg1NjwK0.js` | Vehicle GLB rig loader (8 car rigs) |
| `engineSampler.worklet-CiauAed6.js`, `engineSynth.worklet-tkiTUezc.js` | AudioWorklets: procedural engine audio |
| `draco_decoder*.js/.wasm`, `draco_wasm_wrapper*.js`, `basis_transcoder*.js/.wasm` | Draco (GLB geometry) and Basis/KTX2 (texture) decoders |
| `index-EZerhYt4.css` | All styling (249 KB in Wayback build) |

Chunk names are `name-{8-char-base64 hash}.{js,wasm}` (Vite/rollup content hashes). All
WASM decoder bytes are SHA-256-identical to copies in the upstream GitHub repo.

## 2. Game subsystems (inferred from bundle + data)

- **Renderer / platform** — Three.js WebGPU backend (hard requirement, `WebGPUBackend`); PWA via
  `manifest.webmanifest` + `icons/` (192/512, maskable); feature flags `so.missions` / `ve.missions`;
  progress persisted in `localStorage` (`threejs-punk:radio`, missions store).
- **Car physics** — Rapier WASM with a custom per-axle suspension vehicle model (not Rapier's
  raycast controller). Full spec reconstructed in `extracted-data/car-physics-specs.js`: base
  "Quadra Turbo-R" (mass 1480, center of mass, inertia tensor, two chassis colliders, spring/
  damping/bump-stop/anti-roll/roll-center per axle, tire friction, steering) + 7 override
  patches (`mh(Fu, {...})`) for Tachyon, Tsurugi, Velora, Raijin, Vanta, Katana, Chrysalis.
- **Missions & races** — 17 story missions (`extracted-data/missions.json`: id, name, tier,
  quest-giver NPC, brief/dialogue, start coords, route waypoints, rules — pace limit + slack,
  drift score, damage budget, min-speed, time limit); 23 checkpoint races with gate-coordinate
  routes (`extracted-data/races.json`). All content lives in the bundle; JSON files are
  extractions, not runtime deps.
- **Sigils** — 54 collectibles (`extracted-data/sigils.json`: id, icon, name, color, lore,
  world anchor `[x,z]`); each anchors an SVG marker fetched via the dynamic template
  `/models/game/sigils/{id}.svg`.
- **NPCs & voice** — 6 characters (`pops`, `lux`, `rio`, `fuse`, `nyx`, `hex`). 155 voice lines
  under `game-assets-live/audio/voice/{npc}/{fnv1a-hash}.mp3`; filenames are FNV-1a hashes of
  `npcId|lineText` computed in the bundle. Enumerated from `audio/voice/manifest.json`, which
  maps hash → duration + content version. 12 story portraits in `textures/story/`.
- **Radio & audio** — 15 tracks + `playlist.json` in `audio/radio/`; engine synth via AudioWorklets
  with `audio/engine/{v8,v12}.json` configs; UI sounds `audio/ui/{hover,click,open,close,confirm,
  drift-celebrate,typing}.mp3`; turbo takes map `audio/turbo/releases.json`; ambience
  (rain/thunder/night) and wet footsteps at the build root.
- **World / metro city kit** — city accessed through a `cityApi` (kind "metro"):
  `maps/metro/map.json` (bounds ±1888/±1692, scale 4, groundY -5.4, waterY -7.2, spawn, road
  node graph) + `landuse.webp` terrain texture + `minimap.webp`; procedural building placement
  from the modular kit `models/game/city/kit.glb` + `kit.json` with plaster KTX2 textures
  (`plaster_color/normal/orm.ktx2`). Static colliders in `models/colider.glb` and
  `models/game/alley_colliders.json`. Billboard ads via `models/billboards.glb` +
  `textures/screens/ads.ktx2` + `ads.json`. HDRI sky `hdri/sunflowers_puresky_1k.hdr`.
- **Assets pipeline** — Draco-compressed GLBs for 8 car rigs + `npc_car.glb` + `sigils.glb`
  in `models/game/`; KTX2/Basis-compressed textures; fonts (orbitron/gloock/phosphor) in `fonts/`.

## 3. Offline-server approach

The game must be served over HTTP (runtime `fetch`es; no service worker, only a webmanifest).
`INSTALL.md` documents serving `game-assets-live/` with `npx serve`, `python -m http.server`,
or the dependency-free Node server `rea-capture/serve.mjs` (port 8765, correct MIME types
including `.wasm`, `.ktx2`, path-traversal guard). Verified 2026-11-24 in Chrome 157 via
Playwright/CDP: title → NYX briefing → walk → car entry (F) → driving HUD/minimap/GPS.
Verification scripts: `rea-capture/verify-boot.js`, `verify-drive.js`, `verify-drive2.js`,
`verify-gameplay.js`.

## 4. Capture & analysis pipeline (`rea-capture/`)

Historically two passes: (1) Fortinet proxy blocked the site, so bundle + data were pulled
from the Wayback Machine (snapshot 2026-10-15, bundle `index-CWmbkX4C.js`); (2) the block
lifted and the full live set (2026-11-23 build) was downloaded directly. Key scripts:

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

REA 6.10.1 MCP (`analyze_javascript_application`, `inspect_wasm_artifact` with WABT 1.0.42)
was used to validate bundle and WASM artifacts. Final capture: 332 files, 124 MB, complete.

## 5. Related directories

- `upstream-threejs-conference/` — cloned open-source base (`ektogamat/threejs-conference`,
  Vite + src/{app,audio,bootstrap,clouds,controls,intro,post,tsl,ui,world,...}): contains city
  loader, car loader, BVH walk mode, TSL post stack; source of byte-identical WASM decoders.
- `game-assets/` — older Wayback-only partial build (bundle, CSS, manifest, a few assets).
- `extracted-data/` — analysis outputs, see §2 above.
