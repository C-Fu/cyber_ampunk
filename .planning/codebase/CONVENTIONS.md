# CONVENTIONS — cyber-ampunk (Threejs-Punk Drive capture workspace)

**Last updated:** 2026-11-24

This workspace is not a normal application codebase — it is a reverse-engineering
capture of the "Threejs-Punk Drive" WebGPU/Three.js cyberpunk driving game plus the
first-party Node/Bash tooling used to capture, extract, diff, and verify it. The only
first-party code lives in `rea-capture/`; `extracted-data/` holds derived JSON game
data; `game-assets-live/` (complete live build, 332 files / 124 MB) and `game-assets/`
(Wayback 2026-10-15 build) are verbatim production-build archives. Conventions below
are observed from files actually inspected.

## 1. Script style in `rea-capture/` (first-party tooling)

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
| Inline small helpers, no shared library | Every script is self-contained; no imports between rea-capture scripts; no package.json in `rea-capture/` |
| Bash downloaders with `set -u`, `BASE`/`OUT` constants, explicit path arrays | `download-live.sh` (`BASE="https://www.threejspunk.com"`, `OUT="../game-assets-live"`), older `dl.sh`/`dl3.sh` for Wayback CDX timestamps; raw download logs kept as `dl*.log` |
| CLI args over config files | `extract-live-assets.js` takes the bundle path as `process.argv[2]`; `serve.mjs` takes port as `argv[2]` (default 8765) |
| Zero dependencies where possible | `serve.mjs` is explicitly "dependency-free"; verification uses `playwright-core` `connectOverCDP('http://localhost:9222')` against an already-running Chrome rather than bundled browser launch |

## 2. Data file conventions in `extracted-data/`

| File | Shape / convention |
|---|---|
| `missions.json` | Array of 17 mission objects: `id` (kebab-case, e.g. `"first-fare"`), `name`, `icon` (Material icon name), `tier`, `from` (NPC id: pops/lux/fuse/rio/nyx), `brief` + `text` dialogue, `start: [x, z]`, `route: [[x,z], ...]` waypoints, rules (pace limit + slack, drift score, damage/crash budget, minSpeed, time limit) — see REPORT.md §1.3 |
| `races.json` | 23 race objects: start position + full gate-coordinate route arrays |
| `sigils.json` | 54 sigils: `id`, `icon`, `name`, `color`, lore text, world anchor `[x, z]` |
| `car-physics-specs.js` | Minified source slices: one full base spec ("Quadra Turbo-R": mass 1480, COM, inertia tensor, chassis colliders, per-axle suspension spring/damping/bump-stop/anti-roll, tire friction, steering) plus 7 override patches merged via `mh(Fu, {...})` |
| `raw-data-arrays.js` | Raw minified source slices kept deliberately for verification against the bundle (provenance, not readability) |
| `asset-manifest.txt` | Plain line-per-URL manifest (52 paths) |
| `index-CWmbkX4C.bundle.js` | Verbatim copy of the Wayback bundle kept next to the data extracted from it |

Derived-JSON style: pretty-printed (2-space), coordinate pairs as 2-element numeric
arrays, snake_case rule keys mirroring bundle minified fields, ids kebab-case.

## 3. Hashing and naming conventions

- **FNV-1a voice-line filenames**: `/audio/voice/{pops|lux|rio|fuse|nyx|hex}/{fnv-hash}.mp3`
  — 155 files, hex filenames (e.g. `audio/voice/pops/15790a59.mp3`) are FNV-1a hashes of
  `npcId|lineText` computed inside the bundle; enumerated via
  `/audio/voice/manifest.json`, where each line carries duration + content version
  (REPORT.md §1.0).
- **Vite hashed chunk names**: `name-{8-char base64ish hash}.ext` — e.g.
  `assets/index-BF0aHqAk.js`, `index-EZerhYt4.css`, `applyNeonLook-BCsOBN7s.js`,
  `loadVehicleRig-Bg1NjwK0.js`, `rapier-CGfTHJBj.js`,
  `basis_transcoder-VXdx5NbI.wasm`, `engineSampler.worklet-CiauAed6.js`. Chunk names
  are stable across the two builds (Wayback `index-CWmbkX4C.js` vs live
  `index-BF0aHqAk.js` share all decoder/worklet chunk hashes).
- **KTX2 texture naming**: `{material}_{maptype}.ktx2` under
  `game-assets-live/models/game/city/` — `plaster_color.ktx2`, `plaster_normal.ktx2`,
  `plaster_orm.ktx2`; billboard atlas is `textures/screens/ads.ktx2` paired with
  `ads.json`.
- **Car rig naming**: `models/game/{carId}_rig.glb` (`quadra_rig.glb`,
  `tachyon_rig.glb`, ...), plus `npc_car.glb` and `sigils.glb`.
- **Sigil SVGs**: `models/game/sigils/{id}.svg` keyed by sigil id.
- **Story portraits**: `textures/story/{npcId}.webp` + `{npcId}-thumb.webp`.
- **SHA-256 byte-identity** is the convention for proving WASM decoders unchanged
  between builds and vs the upstream repo (REPORT.md §1.0).

## 4. Directory layout (`game-assets-live/`, mirrors live site root)

```
game-assets-live/
├── index.html, index-BF0aHqAk.js, index-EZerhYt4.css, manifest.webmanifest
├── assets/        JS chunks, WASM (rapier/draco/basis), audio worklets
├── audio/         engine/{v8,v12}.json, radio/ (playlist.json + 15 tracks),
│                  turbo/{releases.json, releases.wav}, ui/, voice/{6 npc dirs}
├── fonts/ hdri/ icons/ libs/ (draco/, basis/) maps/metro/
├── models/        colider.glb, billboards.glb, cyberpunk_compressed.glb,
│                  game/ (rigs, alley_colliders.json, sigils/, city/)
└── textures/      story/, screens/, misc (smoke.png, wet-puddles-*.jpg)
```

Root-level loose files (e.g. `engine.mp3`, `wet_footstep-step-0*.mp3`,
`custom_noise.webp`) mirror the site's public root. Note the production typo
`models/colider.glb` (collider) is preserved verbatim.

## 5. Documentation conventions

- Root `REPORT.md`: dated header block (Date / Target), blockquote status banner,
  numbered sections ("What was done", "What remains to do" with struck-through
  completed items, "Folder map" ASCII tree), tables for size/location summaries.
  Facts are dated inline ("done 2026-11-24") and cross-referenced by section (§1.0).
- Root `INSTALL.md`: task-oriented — Requirements, numbered 3-step install with
  copy-paste commands, controls list, "What is included" inventory, troubleshooting
  table (symptom → fix), and a "Verification artifacts" pointer list into `rea-capture/`.
- `extracted-data/README.md`: target description, access note, bullet inventory,
  "Key technical facts" bullets citing bundle evidence.
- Paths in docs are always relative to the workspace root; every claim is tied to a
  named file.
