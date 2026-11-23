# Threejs-Punk Drive — Capture & Analysis Report

**Date:** 2026-11-23 (updated 2026-11-24)
**Target:** https://threejspunk.com — "Threejs-Punk Drive", a cyberpunk driving game built on WebGPU + Three.js by Anderson Mancini and Sunag. Continuation of https://github.com/ektogamat/threejs-conference (package name: `threejs-punk`, live also at https://threejspunk.vercel.app/).

> **Reconstructed offline 2026-11-24 — see [INSTALL.md](./INSTALL.md).** The captured
> production build now runs the full game (missions, driving, radio, voice) offline
> from `game-assets-live/` with zero network access. Boot and gameplay were verified
> in Chrome 157 via Playwright/CDP: title → NYX briefing → walk → car entry (F) →
> driving HUD/minimap/GPS live. Two extra asset groups discovered during the offline
> boot verification were added: the metro city kit (`/models/game/city/kit.glb` +
> `kit.json` + plaster KTX2 textures + `/maps/metro/{map.json,landuse.webp,minimap.webp}`)
> and the decoder libs (`/libs/draco/`, `/libs/basis/`), plus all web fonts
> (orbitron/gloock/phosphor). Final capture: **332 files, 124 MB, complete**.

---

## 1. What was done

### 1.0 UPDATE 2026-11-24: full live capture complete — the gap is closed

The Fortinet block is gone; `www.threejspunk.com` is directly reachable (200 OK).
**Everything below in section 1.5 / 2.1 as "pending" has been downloaded** into `game-assets-live/`
(153 files, 103 MB, zero failed or empty files). The site serves a newer production build
(`index-BF0aHqAk.js`, 2028 KB vs the 2026-10-15 Wayback `index-CWmbkX4C.js`, 2057 KB) —
semantic comparison shows it is a **rebuild, not a content update**: mission briefs (40),
mission names, all 54 sigils, version marker (3.15.0), missions feature flag, and every
hashed chunk name (rapier, draco, basis, worklets) are identical between builds; all
WASM decoders are byte-identical (SHA-256) to the copies in the upstream GitHub repo.
The extracted data in `extracted-data/` therefore remains valid for the current live game.

New assets beyond the original urls.txt (enumerated from the live bundle + site probes):
- **155 NPC voice lines** — `/audio/voice/{pops|lux|rio|fuse|nyx|hex}/{fnv-hash}.mp3`,
  enumerated from `/audio/voice/manifest.json` (each line has duration + content version).
  Filenames are FNV-1a hashes of `npcId|lineText` computed in the bundle.
- **15 radio tracks** — `/audio/radio/*.mp3`, enumerated from `playlist.json`.
- **54 sigil SVGs** — `/models/game/sigils/{id}.svg`.
- **12 story portraits** — `/textures/story/{nyx|pops|lux|rio|fuse|hex}.webp` + `-thumb.webp`.
- **UI sounds** — `/audio/ui/{hover,click,open,close,confirm,drift-celebrate,typing}.mp3`.
- **Billboard ad atlas** — `/textures/screens/ads.ktx2` + `ads.json`.
- **PWA icons** (4), **turbo releases.wav**, **`/audio/turbo/releases.json` take map**.
- 3 new Vite chunks in the live build: `applyNeonLook-BCsOBN7s.js`, `loadVehicleRig-Bg1NjwK0.js`, `rapier-CGfTHJBj.js`.

Tooling for this pass (in `rea-capture/`): `extract-live-assets.js` (static path +
dynamic-template extraction from the bundle), `resolve-dynamic-templates.js` (template
enumeration), `diff-bundles.js` (semantic old-vs-new comparison), `download-live.sh`
(static + voice downloader). REA 6.10.1 MCP (`analyze_javascript_application` summary +
`inspect_wasm_artifact` with WABT 1.0.42) was used to validate the bundle and WASM chunks.

### 1.1 Access situation on this machine (historical, 2026-11-23)
- Direct HTTPS to `threejspunk.com` (and `threejspunk.workers.dev`) is **blocked by the local network's Fortinet web-filter proxy**: curl receives a 403 block page; browsers fail with `ERR_CERT_AUTHORITY_INVALID` (proxy TLS MITM). No direct route works.
- GitHub and the Internet Archive **are** reachable, so all work proceeded through those.

### 1.2 Captured from the Wayback Machine (snapshot 2026-10-15)
Saved in `game-assets/` and `extracted-data/`:

| Item | Size | Location |
|---|---|---|
| Full production JS bundle `index-CWmbkX4C.js` (entire game logic, missions, physics, world gen, audio, UI) | 2.06 MB | `game-assets/assets/` + copy in `extracted-data/index-CWmbkX4C.bundle.js` |
| `index-BBVc7FZS.css` | 249 KB | `game-assets/assets/` |
| `manifest.webmanifest` | 882 B | `game-assets/` |

### 1.3 Data extracted by analyzing the bundle
All in `extracted-data/` (tooling in `rea-capture/`):

- **`missions.json`** — 17 story missions (e.g. First Fare, Smoke Show, Dead Man's Pedal, Overdrive). Each has id, name, tier, quest-giver NPC (`pops`, `lux`, `fuse`, `rio`, `nyx`), brief/dialogue, start coords, route waypoints, and rules (pace limit + slack, drift score, damage/crash budget, min-speed, time limit).
- **`races.json`** — 23 checkpoint races with start position and full gate-coordinate routes.
- **`sigils.json`** — 54 collectible sigils (id, icon, name, color, lore text, world anchor `[x,z]`).
- **`car-physics-specs.js`** — complete Rapier physics config for all 8 cars. One full base spec ("Quadra Turbo-R": mass 1480, center of mass, inertia tensor, two chassis collider boxes, per-axle suspension with spring/damping/bump-stop/anti-roll/roll-center, tire friction, steering) plus 7 override patches merged onto it (`mh(Fu, {...})`): Tachyon, Tsurugi, Velora, Raijin, Vanta, Katana, Chrysalis.
- **`asset-manifest.txt`** — every asset path the game loads (52 URLs).
- **`raw-data-arrays.js`** — raw minified source slices of the data arrays (for verification).
- **`README.md`** — technical notes.

### 1.4 Technical facts established
- Physics: **Rapier (WASM)**, custom vehicle model with per-axle suspension simulation (not Rapier's raycast controller).
- Renderer: Three.js **WebGPU** path; Draco and Basis/KTX2 decoders shipped as WASM chunks.
- World: city accessed through a `cityApi` ("metro" kind), `groundY`, buildings, colliders in `/models/colider.glb` + `/models/game/alley_colliders.json`.
- Audio: engine synth **AudioWorklets** (`engineSampler`, `engineSynth`), v8/v12 engine JSON configs, radio playlist JSON, ambient rain/thunder tracks.
- Feature flags `so.missions` / `ve.missions`; progress in localStorage (`threejs-punk:radio`, missions store).
- The upstream repo (`upstream-threejs-conference/`, cloned) already contains: city loader, car loader, BVH walk mode, TSL post stack, and 38 MB of public assets including `quadra.glb`, `colider.glb`, `cyberpunk_compressed.glb`, HDRI skies.

### 1.5 What could NOT be downloaded (and why) — RESOLVED 2026-11-24

Originally the site's binary assets were unreachable (Wayback had none of them; the live
site was proxy-blocked). With the block lifted, **all assets were downloaded into
`game-assets-live/`**: 8 car rigs + npc_car + sigils.glb + 54 sigil SVGs +
alley_colliders.json, billboards.glb, colider.glb, cyberpunk_compressed.glb, plane.glb,
HDRI sky, 5 textures, all audio (footsteps, ambience, rain/thunder, engine synth JSONs,
tire squeal, turbo releases + takes map, 15 radio tracks, 7 UI sounds, 155 voice lines),
ads.ktx2 + ads.json, PWA icons, and the Draco/Basis WASM decoders + JS wrappers + worklet
chunks. Radio tracks are Pixabay-licensed MP3s, captured locally. No other runtime
fetches are known.

---

## 2. What remains to do

1. ~~Download the missing binary assets~~ — **done 2026-11-24** (see 1.0).
2. ~~Optionally archive the newer bundle~~ — **done**: `game-assets-live/assets/index-BF0aHqAk.js`
   (live 2026-11-23 build) archived; verified content-identical to the 2026-10-15 snapshot
   (same missions/sigils/version/chunk hashes), so `rea-capture/parse.js` output stays current.
3. ~~Missing asset names~~ — **none**; the live extraction superseded urls.txt and additionally
   found voice/radio/sigils/story/UI/screens assets.
4. **To rebuild/run the game locally:** `npm install && npm run dev` in
   `upstream-threejs-conference/` gives the open-source base (walk mode + alley). The
   driving-game layer (missions, races, cars, physics) exists only in the minified
   bundle; the extracted JSONs + car specs in `extracted-data/` are the reconstruction
   reference, and `game-assets-live/` now supplies every runtime asset it references.

## 3. Folder map
```
threejspunk/
├── extracted-data/        ← analysis deliverables (README, missions/races/sigils JSON, car specs, bundle copy)
├── game-assets/           ← Wayback 2026-10-15 capture (bundle JS/CSS/manifest only)
├── game-assets-live/      ← COMPLETE live capture 2026-11-23 (153 files, 103 MB: all models/audio/textures/WASM/voice/radio)
├── rea-capture/           ← tooling: urls.txt, dl3.sh, parse.js, extract-live-assets.js, resolve-dynamic-templates.js, diff-bundles.js, download-live.sh
└── upstream-threejs-conference/  ← public GitHub repo clone (38 MB assets, source of walk-mode base)
```
