# STRUCTURE — cyber-ampunk workspace

**Last updated:** 2026-11-24

Offline capture and analysis workspace for "Threejs-Punk Drive" (WebGPU/Three.js/Rapier
cyberpunk driving game). Root docs `REPORT.md` and `INSTALL.md` narrate the capture
(REPORT) and how to run the game offline (INSTALL). Binary assets (mp3/glb/webp/wasm/ktx2)
are catalogued by name only.

## Top-level layout

```
cyber-ampunk/
├── REPORT.md                        # capture & analysis report (2026-11-23/24)
├── INSTALL.md                       # offline install + verified-boot notes
├── extracted-data/       (~2.2 MB)  # JSON/data extracted from the game bundle
├── game-assets/          (3 files, ~2.3 MB)  # Wayback-only partial build (2026-10-15)
├── game-assets-live/     (332 files, 124 MB) # complete live production build (2026-11-23)
├── rea-capture/          (71 files, ~58 MB)  # capture/download/analysis scripts + screenshots
├── upstream-threejs-conference/ (186 files, ~72 MB) # cloned ektogamat/threejs-conference source repo (ignore internals)
└── node_modules/                    # ignore
```

## extracted-data/

| File | Purpose |
|---|---|
| `game-data.json` | Combined extraction (2449 lines) of missions/races/sigils |
| `missions.json` | 17 story missions: id, name, tier, quest-giver NPC, brief, coords, waypoints, rules (465 lines) |
| `races.json` | 23 checkpoint races with gate routes (1058 lines) |
| `sigils.json` | 54 collectible sigils: id, icon, name, color, lore, anchor [x,z] (595 lines) |
| `car-physics-specs.js` | Reconstructed Rapier vehicle specs, all 8 cars (24 lines, dense) |
| `raw-data-arrays.js` | Raw minified source slices for verification |
| `index-CWmbkX4C.bundle.js` | Copy of the Wayback 2026-10-15 bundle (2.0 MB, minified ~1854 lines) |
| `asset-manifest.txt` | 52 asset URLs the game loads |
| `README.md` | Technical notes from bundle analysis |

## game-assets-live/ — the runnable offline build

| Entry | Contents |
|---|---|
| `index.html` | Entry; single module script → `assets/index-BF0aHqAk.js` (GA stripped) |
| `assets/` | 14 files: main bundle (2,028,859 B), CSS, `rapier-CGfTHJBj.js`, `applyNeonLook-BCsOBN7s.js`, `loadVehicleRig-Bg1NjwK0.js`, 2 AudioWorklet chunks, Draco/Basis JS wrappers + WASM decoders |
| `models/` | `colider.glb`, `billboards.glb`, `cyberpunk_compressed.glb`, `plane.glb`; `game/` = 8 car rigs (`*_rig.glb`), `npc_car.glb`, `sigils.glb`, `alley_colliders.json`, `city/` (kit.glb + kit.json + 3 plaster KTX2), `sigils/` (54 SVGs) |
| `maps/metro/` | City layout: `map.json`, `landuse.webp`, `minimap.webp` |
| `audio/voice/` | 155 mp3s in 6 NPC dirs (`fuse/hex/lux/nyx/pops/rio`); filenames are FNV-1a hashes of `npcId|lineText`; enumerated by `audio/voice/manifest.json` (dur + content version per line) |
| `audio/radio/` | 15 mp3 tracks + `playlist.json` |
| `audio/{engine,ui,turbo}/` | v8/v12 synth JSONs; 7 UI sounds; turbo releases + `releases.json` take map |
| `audio/` (root) | `engine.mp3`, `nitro-turbo.mp3`, `tire-squeal.wav`, rain/thunder/night ambience, 6 wet footsteps |
| `textures/` | `story/` (6 NPCs x {portrait,thumb}.webp), `screens/` (ads.ktx2 + ads.json), wet-puddle set, smoke, water-splash |
| `hdri/`, `fonts/`, `icons/` | 1 HDRI sky; orbitron/gloock/phosphor woff2; 6 PWA icons |
| root extras | `manifest.webmanifest`, `preview.jpg`, noise webps |

Naming conventions: Vite chunks are `name-{8-char-hash}.{js,wasm}`; GLB models end in
`_rig.glb` per car; voice lines are 8-hex-char FNV hashes.

## game-assets/ (historical Wayback capture, superseded)

`assets/index-CWmbkX4C.js` (old bundle, 2.06 MB), `index-BBVc7FZS.css` (249 KB),
`manifest.webmanifest` — plus a few audio/hdri/models/textures dirs; kept for bundle diffing.

## rea-capture/

| Group | Files |
|---|---|
| Core pipeline | `extract-live-assets.js`, `resolve-dynamic-templates.js`, `diff-bundles.js`, `download-live.sh` |
| Offline serving | `serve.mjs` (dependency-free static server, port 8765) |
| Wayback era | `extract.js`, `parse.js`, `parse2.js`, `car-specs.js`, `dl.sh`/`dl3.sh` + `dl*.log`, `urls.txt`, `wayback.html` |
| Data dumps | `missions-defs.js`, `missions-context.txt`, `cars.js`/`cars-raw.txt`, `car-specs.js`/`car-specs-raw.js`/`car-specs-raw.txt`, `carspecs.txt`, `races-raw.txt`, `game-data.json`, `site-jina.md`, `site-jina2.md` |
| Verification | `verify-boot.js`, `verify-drive.js`, `verify-drive2.js`, `verify-gameplay.js` |
| Screenshots (~30 png) | `step*.png`, `d2-*.png`, `drive-*.png`, `f*/h*/g*/r*/ride*.png`, `offline-boot-verify.png`, `click-*.png`, `speed-check.png` |

## upstream-threejs-conference/

Cloned source of the open-source base game (Vite app: `src/{app,audio,bootstrap,clouds,
controls,debug,intro,platform,post,runtime,tsl,ui,world}`, `public/`, `vite.config.js`,
`package.json` name `threejs-conference`). Reference only; its WASM decoder copies are
byte-identical (SHA-256) to those in the live build. Ignore internals.
