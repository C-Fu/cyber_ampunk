# Threejs-Punk Drive — Offline Install

Run the complete production game — the full driving layer with missions, races,
sigils, cars, physics, radio, and voice — entirely offline from the captured
production build (`game-assets-live/`, 332 files, 124 MB). No build step, no
internet, no source reconstruction required.

**Verified working on 2026-11-24:** title screen → NYX story briefing (jobs 0/11,
races 0/23, sigils 0/54, rides 2/8) → walk mode → vehicle entry (F) → driving
with live HUD, minimap, GPS, sigil markers, synth engine audio, and radio.

## Requirements

- **Node.js** (any recent version) — only for the tiny static file server, not the game
- **A Chromium browser with WebGPU**: Chrome 113+ / Edge 113+. Verified with **Chrome 157**.
  Firefox does not support WebGPU. The game hard-requires it (`WebGPUBackend`).
- Windows / macOS / Linux — all assets are platform-independent

## Install (3 steps)

### 1. Serve the captured build

Any static file server works. The game must be served over HTTP (not `file://`)
because it fetches assets at runtime. From this repository root:

```bash
cd game-assets-live
npx serve -l 8765 .
```

or with Python:

```bash
cd game-assets-live
python -m http.server 8765
```

A dependency-free Node one-liner is also included:

```bash
node ../rea-capture/serve.mjs   # serves game-assets-live on http://localhost:8765
```

### 2. Open in a WebGPU-capable browser

Navigate to **http://localhost:8765**

> Note: some embedded/automation browser views (e.g. in-app browser panes) ship a
> Chromium whose WebGPU adapter cannot complete the game's shader link stage and
> will show `LINK FAILED`. Use a regular desktop Chrome/Edge window.

### 3. Play

- **ENTER** (or click ENTER) → story briefing → **LET'S RIDE**
- On foot: **W/A/S/D** move, mouse look
- **F** to enter the parked car
- Drive: **W/S** throttle/brake, **A/D** steer, **SPACE** drift, **SHIFT** nitro,
  **Q/E** gears, **C** camera, **R** reset, **TAB** map, **M** radio

## What is included

Everything the live site (www.threejspunk.com, 2026-11-23 build
`index-BF0aHqAk.js`) serves, archived verbatim:

- `assets/` — production JS bundle + CSS + WASM chunks (Rapier physics, Draco,
  Basis decoders, AudioWorklets)
- `models/` — 8 car rigs, city kit (`kit.glb` + `kit.json` + plaster KTX2 textures),
  collider/geometry GLBs, 54 sigil SVGs
- `maps/metro/` — the full city layout (`map.json`, landuse/minimap textures)
- `audio/` — 155 NPC voice lines (all 6 characters), 15 radio tracks, engine
  synth configs, UI sounds, footsteps, ambience, turbo releases
- `textures/`, `hdri/`, `fonts/`, `icons/`, `libs/` — complete
- Google Analytics was stripped from `index.html` for offline use; nothing else
  was modified. Game content is identical to the live deployment (verified by
  semantic diff — see REPORT.md §1.0).

## Optional: source-level rebuild of the open-source base

The upstream open-source project (walk mode + alley, without the driving-game
layer) can be run from source:

```bash
cd upstream-threejs-conference
npm install
npm run dev
```

The driving layer (missions, races, cars, physics tuning) exists only in the
minified production bundle; `extracted-data/` contains its extracted game data
for study, and `game-assets-live/` is the runnable artifact.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `LINK FAILED` after loading | Browser lacks WebGPU. Use desktop Chrome/Edge (113+), check `chrome://gpu`. Embedded webviews may not work. |
| Page loads but stays at 0% | You opened via `file://` — serve over HTTP instead. |
| No engine sound, console shows `engine sample unavailable, using the synth` | Expected fallback: WebAudio cannot decode the recorded engine sample, so the game uses its procedural synth engine. Radio/voice/UI sounds are unaffected. |
| 404 in console for `audio/build-engine-...` | Not a real fetch — it's a comment inside a worklet chunk. Ignore. |

## Verification artifacts

- `rea-capture/verify-boot.js`, `rea-capture/verify-drive.js` — automated
  boot/drive checks (Playwright over CDP)
- `rea-capture/offline-boot-verify.png`, `rea-capture/step1-title.png`,
  `rea-capture/h3-driving.png`, `rea-capture/f4-drive.png`,
  `rea-capture/ride4.png` — screenshots of title screen, story briefing,
  in-car view, driving HUD, and city map from the offline build
