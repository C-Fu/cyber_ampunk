# Threejs-Punk Drive — REA capture & analysis
Target: https://threejspunk.com — "Threejs-Punk Drive", cyberpunk driving game in WebGPU & Three.js
by Anderson Mancini and Sunag (continuation of ektogamat/threejs-conference, cloned to `../upstream-threejs-conference`).

**Access note:** direct HTTPS to threejspunk.com is blocked by the local network's Fortinet proxy (403 + TLS MITM).
All captures were fetched via the Internet Archive Wayback Machine (snapshot 2026-10-15). `tools/` holds
the raw tooling: `urls.txt` (asset manifest), `dl3.sh` (CDX-timestamp downloader), `parse.js` (bundle data extractor).

## What's here
- `index-CWmbkX4C.bundle.js` — full Vite production bundle (2.0 MB), the entire game logic.
- `missions.json` — 17 story missions (id, name, tier, quest giver, brief, start coords, route waypoints, rules: pace/slack/drift/damage/minSpeed/time).
- `races.json` — 23 checkpoint races (start + gate route coordinates, rules).
- `sigils.json` — 54 collectible sigils (id, icon, name, color, lore, world anchor coords).
- `car-physics-specs.js` — full Rapier physics tuning for all 8 cars: base "Quadra Turbo-R" spec + 7 override patches
  (Tachyon, Tsurugi, Velora, Raijin, Vanta, Katana, Chrysalis). Mass, center of mass, inertia, chassis colliders,
  per-axle suspension (spring/damping/bump-stop/anti-roll), tire mu, steering.
- `asset-manifest.txt` — all game asset paths (models GLB, audio, HDR, textures, WASM decoders, engine audio JSON, radio playlist).
- `../captures/wayback/` — downloaded copies of every asset (via Wayback).

## Key technical facts (from bundle analysis)
- Physics: Rapier WASM (`RAPIER`, `@dimforge/rapier` style init), raycast-style vehicle with custom suspension model.
- Renderer: Three.js with WebGPU path; Draco + Basis/KTX2 decoders shipped as WASM.
- World: procedural-ish city ("metro" cityApi) with groundY, blocks/buildings, colliders in `/models/colider.glb` + `/models/game/alley_colliders.json`.
- Audio: engine synth worklets (`engineSampler`/`engineSynth`), v8/v12 engine JSON configs, radio playlist JSON.
- Feature gates: `so.missions`, `ve.missions` flags; progress persisted in localStorage (`threejs-punk:radio`, missions store).
