# Feature Research — Modding Tooling & Localized Map (Threejs-Punk Ampang)

**Domain:** Game reverse-engineering + modding toolchain (MCP server, CLI, Blender pipeline, data-driven map mods)
**Researched:** 2026-11-24
**Confidence:** MEDIUM — comparable-project claims grounded in web search URLs below; STS2/DayZ MCP feature sets read from primary READMEs. Claims about threejs-conference community mods are limited (the project is ~4 months old, MIT, has AGENTS.md/STRIP.md for forkers but no visible mod ecosystem yet) — marked unverified where thin.

**User of the features:** primarily an AI agent (via MCP) + the human modder; the end consumer is the player driving the new map in the unmodified captured build.

---

## 1. Comparable Projects (evidence base)

| Project | What it exposes | URL |
|---|---|---|
| **elliotttate/sts2-modding-mcp** (Slay the Spire 2) | 151-tool MCP: reverse-engineer game data, generate code, build/deploy, live engine inspection, automated playtesting w/ screenshots, built-in modding guides | https://github.com/elliotttate/sts2-modding-mcp |
| **covalschi/dayz-agentic-modding-mcp** (DayZ) | Build+sign, test-stand boot with "structured verdict" (ready-line, warning budget, forbidden-error regexes), Blender-to-mod asset pipeline tool, committed vs machine-local TOML profile split | https://github.com/covalschi/dayz-agentic-modding-mcp |
| **BeamNG Mapping Tools** (AlexKidd71) | Map shrinker (orphan-asset GC), rename map, OSM/GeoTiff terrain + building generation, corrupted-JSON repair, asset copying between maps | https://www.beamng.com/threads/beamng-mapping-tools-updated-2026-08-01.89058/ |
| **BeamNG Level Importer** (Blender addon) | Import game levels into Blender with materials/transforms correct; exporter path game-mesh→COLLADA/OBJ | https://github.com/PrzemekWolw/BeamNGLevelImporter |
| **GTA Explorer / GTA Tools** (FiveM, browser-based) | In-browser asset tools: GLB→prop, model inspector (open game formats, view 3D, download GLB), YTYP/meta editors, pack validators ("find missing meta files, wrong names"), AI Prop Creator ("describe an object → 3D") | https://gta.mics.dev/tools |
| **contextgg/map-editor** (mortar engine) | Collaborative Three.js 3D map editor: gizmos, entity placement, JSON map format compatible with engine, undo/redo | https://github.com/contextgg/map-editor |
| **ektogamat/threejs-conference** (upstream base) | Not a mod platform, but documents conventions for agents: AGENTS.md read-order, feature flags, STRIP.md minimal-fork guide, verification checklist | https://github.com/ektogamat/threejs-conference |

Key pattern: the two game-modding MCPs that work both converge on the same loop — **inspect/extract → generate → build/pack → deploy → boot-and-verify with a structured pass/fail verdict**. The STS2 MCP even plays the game itself and screenshots; the DayZ MCP judges boots by log signatures ("ready line", warning budget). Our project already has the verify-boot/verify-drive Playwright scripts — that maps directly to the "verify" half of the loop.

---

## 2. Feature Landscape by Area

### Area A — CLI toolkit core

**Table stakes**

| Feature (testable) | Complexity | Notes |
|---|---|---|
| `extract` — enumerate all asset paths + hashed chunk refs from the bundle producing a URL/manifest list | LOW | Already exists as tools/extract-live-assets.js; promote to CLI verb |
| `validate` — validate map.json / kit.json / missions.json etc. against JSON schemas, exit non-zero with file+line errors | MED | Schemas are a separate deliverable; ajv or zod |
| `pack` — copy/rename mod data + assets into captures/live/ layout (or a diff/overlay dir) without touching bundle files | MED | Overlay-dir approach keeps original capture intact |
| `verify` — run headless boot test (title → walk → drive) and report structured PASS/FAIL verdict | LOW | Wrap existing tools/verify-*.js |
| `diff` — semantic diff of two bundles or two map.json versions | LOW | Exists (diff-bundles.js) |
| `serve` — offline static server with correct MIME types (.wasm, .ktx2) | LOW | Exists (serve.mjs) |
| `doctor` — detect WebGPU-capable browser, Playwright/CDP availability, missing files | LOW | Mirrors DayZ MCP project_open/status |

**Differentiators**

| Feature | Complexity | Notes |
|---|---|---|
| `verify --screenshot` producing before/after drive-through images an agent can read | LOW | Playwright already captures; make it an artifact |
| Hash-drift audit: re-scan live site, report which hashed chunks changed since last capture | MED | Protects against the "future rebuild invalidates knowledge" fragility (PROJECT.md constraint) |
| Single `mod up` pipeline verb: validate → pack → serve → verify in one command | LOW | The DayZ MCP "structured verdict instead of logs" UX |

**Anti-features**

| Feature | Why avoid | Instead |
|---|---|---|
| GUI desktop app for the CLI | Huge cost, MCP + agent already is the UI | CLI verbs + MCP tools sharing one core module |
| Hot-reload / file-watcher server for the game | Game caches assets in WASM/loaders; reload semantics unknown; high risk | Re-serve + re-verify cycle (seconds) |

### Area B — MCP server

**Table stakes** (grounded: both STS2 and DayZ MCPs do all of these)

| Feature | Complexity | Notes |
|---|---|---|
| `list_assets` — browse/extracted asset index by type (models, textures, audio, maps, voice) with sizes | LOW | From asset-manifest + file scan |
| `get_asset_info` — metadata for one asset (path, hash, loader conventions: Draco GLB, KTX2) | LOW | |
| `validate_data` — run schema validation on a data file, return structured errors | LOW | Wraps CLI validate |
| `pack_deploy` — stage mod files into a served build copy | MED | |
| `verify_boot` — run boot test, return verdict + screenshot path + console errors | MED | |
| `read_extracted_data` — serve missions.json/races.json/sigils.json/car specs as queryable context | LOW | Agent-onboarding docs; STS2 calls this its most-used category |
| `get_modding_guide` — built-in docs on map format, kit conventions, placement rules | LOW | STS2 author: "MCPs live and die on how up-to-date the guides are" |

**Differentiators**

| Feature | Complexity | Notes |
|---|---|---|
| `place_landmark` — high-level tool: given model + world coords, updates map.json + reports collision/scale implications | MED | The game-specific intelligence no generic tool has |
| Live in-game inspection via CDP: read car position, nearby map nodes, screenshot from an arbitrary viewpoint | MED-HIGH | STS2's live scene tree is its headline feature; our analogue is CDP-driven |
| `regenerate_minimap` — re-render minimap/landuse tiles from new map.json | MED | Required for any real map change; nothing comparable offers it automatically |
| Structured verdicts: every verify returns machine-readable {verdict, failingChecks, evidence} | LOW | DayZ pattern |

**Anti-features**

| Feature | Why avoid | Instead |
|---|---|---|
| 150+ fine-grained tools (STS2 scale) | Tool-list bloat confuses agents; our domain is narrower | ~10-15 coarse tools mapped to pipeline stages |
| Bundle-patching tools | Violates core constraint (bundle stays byte-identical) | Data/asset-only modding; source-rebuild fallback if wall hit |
| Public mod distribution/sharing server | Legal constraint (no redistribution of captured assets) | Local overlay dirs, personal use |

### Area C — Blender authoring pipeline

**Table stakes** (grounded: BeamNG Level Importer + DayZ MCP Blender tool)

| Feature | Complexity | Notes |
|---|---|---|
| Inspect captured GLBs in Blender with correct scale/orientation (import kit.glb, car rigs) | LOW | Blender glTF importer handles Draco via addon |
| Export GLB with Draco compression matching game conventions (naming, node structure) | MED | Match what loadVehicleRig/city loader expects |
| Export KTX2/Basis-compressed textures matching game's plaster texture conventions | MED | toktx / gltfpack / basisu wrapper script |
| Orientation/scale checker: warn when exported model deviates from kit.json piece conventions | MED | |

**Differentiators**

| Feature | Complexity | Notes |
|---|---|---|
| Reference-photo→model assist for KL landmarks (AI mesh-gen or photo-plate modeling workflow) | HIGH | GTA Tools "AI Prop Creator" proves demand; quality uncertain — keep as stretch |
| Procedural KLCC twin-tower generator (parametric: floor count, spire) in Blender python | MED | Landmarks repeat tower motifs; pays off across KLCC/Menara KL/Merdeka 118 |
| Round-trip: place in Blender coordinate frame mapped to game world coords | MED | BeamNG importer's core trick applied to our map.json |

**Anti-features**

| Feature | Why avoid | Instead |
|---|---|---|
| Custom Blender addon UI for everything | Maintenance cost; pipeline scripts suffice | Plain `blender --background --python` scripts invoked by CLI/MCP |
| Re-authoring game's existing assets from scratch | Huge effort, no value | Import + modify + re-export only what the map needs |

### Area D — Ampang/KLCC map v1 (the content deliverable)

**Table stakes**

| Feature | Complexity | Notes |
|---|---|---|
| map.json replacement: road node graph, bounds, spawn, groundY/waterY consistent with loader expectations | HIGH | Core reverse-engineering work |
| City-kit placement authored for Ampang street layout (procedural kit pieces following map data) | HIGH | |
| KLCC Twin Towers landmark model (centerpiece) | MED | |
| Additional KL icons: Menara KL, Merdeka 118, TRX | MED | v1 if time allows; each independent |
| Collider updates (colider.glb / alley_colliders.json) matching new geometry | MED | Without this cars drive through buildings |
| Regenerated minimap.webp / landuse.webp for new map | MED | |
| Performance parity: keep draw-call budget via kit instancing + KTX2 | MED | PROJECT.md constraint |
| End-to-end verification: boot → walk → drive past landmarks, scripted | LOW | Existing verify scripts |

**Differentiators**

| Feature | Complexity | Notes |
|---|---|---|
| Cyberpunk restyle of real KL landmarks (neon versions) preserving recognizable silhouettes | MED | The project's identity; theme constraint from PROJECT.md |
| OSM-derived street layout for Ampang accuracy (BeamNG Mapping Tools precedent: OSM→roads/buildings) | MED | Real-map data as authoring aid, hand-finished |
| In-browser map previewer (standalone Three.js viewer rendering map.json + kit.glb before in-game test) | MED | Fast iteration without booting game; contextgg/map-editor precedent |

**Anti-features**

| Feature | Why avoid | Instead |
|---|---|---|
| New missions/races/voice for the new map (v2 content) | Deferred by PROJECT.md; risks map pipeline focus | Reuse existing missions coordinates where they still land on the new map, else accept breakage in v1 |
| Whole-city KL rebuild | Scope explosion | Ampang district + skyline icons |
| Vehicle/livery mods | Deferred v2 | — |

### Area E — Docs & schemas (enabler layer)

**Table stakes:** JSON Schemas for map.json, kit.json, missions.json, races.json, sigils.json, playlist.json, voice manifest — each validated by CLI (`validate`) and shipped as `get_modding_guide` context. Engine reference docs recording **bundle offset/name + semantic meaning** pairs (fragility constraint from PROJECT.md).

**Differentiator:** docs auto-checked for staleness by the hash-drift audit tool (Area A) — no comparable project does this; STS2 handles game patches with a manual re-decompile step.

---

## 3. Feature Dependencies

```
JSON Schemas (E) ──requires──> Bundle/data reverse-engineering (done, data/)
CLI validate (A) ──requires──> Schemas (E)
MCP validate/pack/verify (B) ──requires──> CLI core verbs (A)   [thin wrapper, one core]
Blender export conventions (C) ──requires──> captured-GLB inspection + kit.json understanding
Landmark models (D) ──requires──> Blender pipeline (C)
map.json v1 (D) ──requires──> Schemas (E) + cityApi/map format RE
Regenerated minimap (D) ──requires──> map.json v1
End-to-end verification (D) ──requires──> pack (A/B) + verify (A)
In-browser previewer ──enhances──> map authoring loop; requires map.json schema, NOT the game
CDP live inspection ──enhances──> verify_boot; independent of map content
AI landmark assist ──conflicts with──> v1 timeline (HIGH cost, uncertain quality)
Minimap regen ──independent of──> Blender pipeline (2D compositing only)
```

Notes:
- **CLI-before-MCP ordering is forced**: MCP tools should wrap CLI verbs (shared core), matching the "CLI toolkit core shared by the MCP server" decision in PROJECT.md.
- **Map v1 needs every table-stakes layer (A, B-min, C, E)** — it is the integration test for the toolchain.
- **Previewer conflicts with nothing** and de-risks map authoring before in-game verification; cheap to slot after schemas.

## 4. MVP Recommendation

**Launch with (v1):**
1. CLI core: extract, validate, pack, serve, verify (table stakes A) — the pipeline spine
2. Schemas for map.json + kit.json first (other formats follow) — unblocks validation and preview
3. MCP server with the 7 table-stakes tools — agent-driven workflow
4. Blender: inspect + export GLB/KTX2 conventions — unblocks landmarks
5. Map v1 content: map.json + kit placement + KLCC towers + colliders + minimap + verify — the actual goal
6. One differentiator in the pipeline: structured PASS/FAIL verdicts with screenshots (cheap, huge agent UX gain)

**Add after validation (v1.x):** in-browser map previewer; place_landmark MCP tool; OSM street import; remaining KL icons (Menara KL, Merdeka 118, TRX); hash-drift audit.

**Defer (v2+):** missions/races/voice content for new map; vehicle mods; AI photo→landmark mesh generation; CDP live scene inspection; multiplayer-era features.

## 5. Prioritization Matrix (top items)

| Feature | User Value | Cost | Priority |
|---|---|---|---|
| verify with structured verdict + screenshots | HIGH | LOW | P1 |
| map.json/kit.json schemas | HIGH | MED | P1 |
| CLI validate/pack/verify | HIGH | MED | P1 |
| MCP table-stakes tools | HIGH | LOW (wraps CLI) | P1 |
| Blender GLB/KTX2 export conventions | HIGH | MED | P1 |
| KLCC landmark + colliders + minimap | HIGH | HIGH | P1 |
| In-browser map previewer | MED | MED | P2 |
| place_landmark MCP tool | MED | MED | P2 |
| OSM street import | MED | MED | P2 |
| Hash-drift audit | MED | MED | P2 |
| AI landmark generation | MED | HIGH | P3 |
| CDP live inspection | MED | HIGH | P3 |

## Sources

- https://github.com/elliotttate/sts2-modding-mcp — STS2 modding MCP (151 tools; build/deploy/live-inspect/playtest)
- https://github.com/covalschi/dayz-agentic-modding-mcp — DayZ agentic modding MCP (structured verdicts, profile split, Blender tool)
- https://www.beamng.com/threads/beamng-mapping-tools-updated-2026-08-01.89058/ — BeamNG Mapping Tools (OSM import, orphan-asset GC, JSON repair)
- https://github.com/PrzemekWolw/BeamNGLevelImporter — Blender level import/export conventions
- https://gta.mics.dev/tools — browser-based GTA/FiveM asset tools incl. AI prop creation
- https://github.com/contextgg/map-editor — Three.js collaborative map editor, JSON map format
- https://github.com/ektogamat/threejs-conference — upstream base (AGENTS.md, feature flags, STRIP.md)
- Workspace-internal: .planning/PROJECT.md, .planning/codebase/ARCHITECTURE.md, REPORT.md (existing tools/data inventory)

---
*Feature research for: Threejs-Punk Ampang modding toolchain & localized map*
*Researched: 2026-11-24*
