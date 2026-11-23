# INTEGRATIONS — Threejs-Punk Drive (captured offline workspace)

**Last updated:** 2026-11-24
**Scope:** external services and network touchpoints the game expects, the offline-server setup, capture tooling dependencies, and data/file contracts (manifests, playlists, voice manifest, FNV hashing). Grounded in REPORT.md, INSTALL.md, `game-assets-live/index.html`, bundle inspection, and `rea-capture/` scripts.

## Summary

"Threejs-Punk Drive" is a fully client-side game: at runtime it fetches only static assets from its own origin (no backend API, no telemetry besides stripped Google Analytics, no live services). The workspace reproduces that origin offline with a dependency-free Node static server, and `rea-capture/` contains the Playwright/CDP and REA-MCP tooling used to capture, extract, and verify the build.

## External services referenced

| Service | Reference | Status in offline build |
|---|---|---|
| Google Analytics | was in live `index.html` | **Stripped** from `game-assets-live/index.html` for offline use (INSTALL.md §What is included) — the only outbound call the game made |
| threejspunk.com / threejspunk.workers.dev / threejspunk.vercel.app | production origins (REPORT.md header) | Replaced by localhost static server; all assets relative paths |
| threejspunkdrive.vercel.app + preview.jpg, andersonmancini.dev, schema.org | meta/OG tags only | Harmless meta links in `game-assets-live/index.html`; not fetched as game data |
| pixabay.com | license URL inside `audio/radio/playlist.json` | Metadata string only; tracks stored locally |
| Internal URLs in bundle (`gsap.com`, shadertoy, three.js issue, x.com/sea3dformat) | license/comment strings | Not fetched at runtime |

**No backend API, auth, save-server, or analytics remain.** The `cityApi` in the bundle is an in-process loader interface (loads local `/maps/metro/map.json` + models), not a network service.

## Network touchpoints at runtime (all same-origin, served by the offline server)

- `/assets/*` — Vite chunks, Rapier/Draco/Basis WASM, worklets, CSS
- `/models/**`, `/maps/metro/**`, `/textures/**`, `/hdri/**`, `/fonts/**`, `/icons/**`
- `/audio/**` — voice (per-NPC dirs), radio tracks, engine JSON configs, UI sounds
- JSON manifests fetched at boot/gameplay: `audio/voice/manifest.json`, `audio/radio/playlist.json`, `audio/turbo/releases.json`, `models/game/alley_colliders.json`, `models/game/city/kit.json`, `maps/metro/map.json`, `textures/screens/ads.json`
- Game must be served over HTTP (`file://` breaks fetches — INSTALL.md troubleshooting). Known false-positive: `audio/build-engine-...` 404 is a comment inside a worklet chunk, not a real fetch.

## Offline-server setup

- `rea-capture/serve.mjs` — dependency-free `node:http` static server rooted at `game-assets-live/`, default port 8765, explicit MIME table (`.wasm` → `application/wasm`, `.glb` → `model/binary.gltf`, `.ktx2` → `image/ktx2`, `.webmanifest`, etc.), path-traversal guard, `Cache-Control: no-store`.
- Alternatives per INSTALL.md: `npx serve -l 8765 .` or `python -m http.server 8765` from `game-assets-live/`.
- Requirements: Node.js (server only) + Chromium with WebGPU (Chrome/Edge 113+; verified Chrome 157). Firefox unsupported (hard `WebGPUBackend` requirement).
- Verified full boot + drive offline 2026-11-24 (REPORT.md §1.0; screenshots in `rea-capture/`).

## Capture tooling (`rea-capture/`)

| Tool | Role | Dependencies |
|---|---|---|
| `serve.mjs` | offline static server | node stdlib only |
| `verify-boot.js`, `verify-drive.js`, `verify-drive2.js`, `verify-gameplay.js` | automated boot/drive checks via Playwright **over CDP** (`chromium.connectOverCDP('http://localhost:9222')`), console/page-error/failed-request capture, screenshots | `playwright-core` (present in `node_modules/`) |
| `parse.js`, `parse2.js`, `extract.js`, `extract-live-assets.js` | regex/static extraction of asset paths + data arrays from minified bundles | node stdlib |
| `resolve-dynamic-templates.js` | enumerates dynamic path templates (voice, radio, sigils, story textures) | node stdlib |
| `diff-bundles.js` | semantic old-vs-new bundle comparison (missions, sigils, version, chunk hashes) | node stdlib |
| `dl.sh`/`dl3.sh`/`download-live.sh` + logs | curl-based downloaders (Wayback CDX timestamps; later direct from live site once Fortinet block lifted) | curl/shell |
| REA MCP 6.10.1 | `analyze_javascript_application` (bundle summary), `inspect_wasm_artifact` (WABT 1.0.42) to validate WASM chunks | external MCP tooling (REPORT.md §1.0) |

## File-format / data contracts

| Contract | Shape | Notes |
|---|---|---|
| Voice manifest `audio/voice/manifest.json` | `{ "lines": { "<hash>": { "dur": seconds, "v": "<content-version>" } } }` | 155 entries; files at `/audio/voice/{pops,lux,rio,fuse,nyx,hex}/{hash}.mp3` |
| FNV filename convention | voice filenames are **FNV-1a 32-bit hashes** of `npcId|lineText` computed in the bundle (constants `2166136261` / `5381` present); rendered hex without leading zeros (e.g. `015d2d9c`) | Verified in bundle + manifest; extraction tooling depends on this |
| Radio playlist `audio/radio/playlist.json` | `{ station, license, tracks: [{ display, title, artist, file, duration, page }] }` | 15 Pixabay-licensed MP3s; localStorage persistence under `threejs-punk:radio` |
| Turbo take map `audio/turbo/releases.json` | take → file mapping for turbo release sounds | plus raw `releases.wav` |
| Mission/race/sigil JSONs (`extracted-data/`) | missions: id/name/tier/npc/brief/start/waypoints/rules; races: start + gate coords; sigils: id/icon/name/color/lore/[x,z] anchor | Reconstructed contracts; same structures exist inline in the bundle |
| `manifest.webmanifest` | standard PWA manifest + 4 icons | in `game-assets-live/` |
| localStorage keys | `threejs-punk:radio`, `threejs-punk:car-volume`, `threejs-punk:drift-best`, `threejs-punk:engine-tuning`, `threejs-punk:mp-*`, `threejs-punk-quality`, `-development-mode`, `-look-preset`, `-mobile-resolution`, `-car-reflections` | read from bundle; progress/settings are local-only |
| GLB companions | `kit.json` (city kit placement), `alley_colliders.json`, `maps/metro/map.json` | geometry/collider/layout data alongside GLBs |
| Feature flags | `so.missions`, `ve.missions` (bundle minified symbols) | gate the driving-game layer |

## Deferred init notes

- Not applicable — no package manager, CI, or service configuration exists at the workspace root; integrations are entirely "static files + browser".
