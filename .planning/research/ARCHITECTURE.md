# Architecture Research — cyber-ampunk modding workspace

**Domain:** game modding tooling (offline captured Three.js/WebGPU game, Node.js tooling, MCP server, Blender asset pipeline)
**Researched:** 2026-11-24
**Confidence:** HIGH (grounded in the actual capture layout; external claims sourced below; Blender-export specifics marked unverified where noted)

## System Overview

Four layers, each with a recommended pattern (options + rationale in §1–4):

```
┌──────────────────────────────────────────────────────────────────┐
│ AGENTS / USERS          Claude/ILMUcode (MCP client), human       │
├──────────────────────────────────────────────────────────────────┤
│ MCP SERVER (thin)       tool schemas → delegates to CLI core      │
│                         resources for docs/schemas/manifests      │
├──────────────────────────────────────────────────────────────────┤
│ CLI CORE (all logic)    extract · validate · pack · deploy ·      │
│                         preview · verify — pure Node, no MCP deps │
├──────────────────────────────────────────────────────────────────┤
│ ASSET PIPELINE          Blender (GLB export) → gltf-transform     │
│                         (draco + KTX2) → validators → deploy      │
├──────────────────────────────────────────────────────────────────┤
│ DATA                    mods/ (sources) → captures/live/ (deploy  │
│                         overlay) ← never hand-edited              │
└──────────────────────────────────────────────────────────────────┘
```

Key invariant: **`captures/live/` is treated as a read-only pristine baseline.** Mods are authored in `mods/`, packed by the CLI, and *deployed* into a served copy or overlay. This makes re-captures cheap and rollbacks trivial.

---

## 1. Modding workspace layout

### Option A — Overlay convention: `mods/<name>/` mirrors `captures/live/` paths (RECOMMENDED)
A mod directory mirrors only the paths it changes; deploy = copy/overlay onto the build.

```
cyber-ampunk/
├── captures/{wayback,live}/      # pristine baselines (read-only)
├── mods/
│   └── ampang-map/
│       ├── mod.json              # name, version, game-build hash, deploy manifest
│       ├── src/                  # authored sources (Blender .blend, png/tga)
│       │   ├── models/           # klcc.glb sources, .blend files
│       │   └── textures/         # pre-KTX2 png sources
│       ├── dist/                 # packed output (GLB, KTX2) — CLI writes here
│       └── overlay/              # paths EXACTLY as in captures/live/
│           ├── maps/ampang/{map.json, landuse.webp, minimap.webp}
│           └── models/game/city/{kit.json}   # extended kit if needed
├── tools/                        # existing capture scripts (keep; new CLI in tools/cli or toolkit/)
├── data/                         # extracted schemas + JSON (docs reference these)
└── docs/, .planning/research/    # engine docs, JSON schemas
```

**Why:** the game loads assets by fixed absolute paths (`/maps/metro/...`, `/models/game/city/kit.glb`); the bundle cannot be patched, so a mod IS an overlay of path-identical files. Mirroring paths makes deploy a pure file copy and the mod self-describing ("drop this onto the build"). `src/` vs `dist/` vs `overlay/` separation means lossy KTX2 output is never committed as source.

### Option B — Flat `mods/ampang-map/{models,textures,maps}/` without mirroring (rejected)
Simpler at first, but every mod then needs bespoke deploy logic mapping authored paths → game paths, and the mapping lives in code rather than in the mod. Rejected: convention over configuration is what keeps the MCP/CLI generic.

### Option C — Serve-time virtual FS (server rewrites URLs to mod files; build untouched) (defer)
Cleanest isolation (captures stay byte-identical forever) but adds a moving part to the serving layer, and "does the mod work when dropped on the real build" is exactly the acceptance criterion — the overlay answers that directly. Keep as fallback for multi-mod composition (load-order conflicts) later.

**Main risk:** deployment mutates `captures/live/` (or its copy), so a bad deploy can corrupt the baseline. Mitigation: deploy only into `captures/live-modded/` (CLI-generated copy with a manifest of overwritten files) or require `--target` and refuse default paths; pristine `captures/live/` is never a deploy target.

## 2. MCP server architecture

### Option A — Thin MCP server over a CLI core: fine-grained tools, CLI as the only logic owner (RECOMMENDED)
- Every operation implemented once in the CLI toolkit (`toolkit extract|validate|pack|deploy|preview|verify`). The MCP server (stdio transport, `@modelcontextprotocol/sdk`) registers one tool per CLI verb, marshals JSON args, runs the core, returns structured JSON.
- Tool granularity: **one tool per operation** (~10–15 tools): `map_get_schema`, `map_read`, `map_validate`, `map_write`, `kit_inspect`, `kit_place_pieces`, `model_pack_glb`, `model_compress_ktx2`, `mod_pack`, `mod_deploy`, `game_serve`, `game_verify_boot`, `asset_list`, `doc_get`. Coarse composites (`build_whole_map`) hide intermediate state and make failure recovery opaque to the agent.
- **Resources** (not tools) for read-only context: JSON schemas, `mod.json`s, engine doc pages, `asset-manifest.txt` — `mcp://…` URIs so clients can pull docs without burning tool calls.
- **Stateless tools with explicit handles**: no hidden session. Long artifacts (running server, game window) are *externalized to the OS*: `game_serve` starts `tools/serve.mjs` and returns `{pid, url}`; `game_verify_boot` connects to that URL via Playwright/CDP. Any agent or CLI run sees identical state.

**Why:** matches the project constraint (Node CLI core shared by MCP) and the MCP SDK model (tool = one operation with zod input schema, structured content out; resources for file-like reads). Stateless tools survive server restarts and let Claude/ILMUcode/GSD phases interleave CLI and MCP calls without drift.

### Option B — Coarse composite tools + server-side session state (rejected)
`plan_map`, `build_map`, `publish_map` with an internal state machine is fewer tool calls, but the agent loses visibility into intermediate failures (which KTX2 file failed?), can't resume after a crash, and session state couples the server to one client. Rejected for an agent-workflow project where inspectability IS the product.

### Option C — MCP resources for everything / server owns filesystem views (rejected)
Exposing mods as browsable resources is nice for humans but agents mutate files — tools, not resources, are the write path per MCP concepts (resources = read-only file-like data). Keep resources strictly read-only.

**Main risk:** tool-list bloat degrades agent tool selection. Mitigation: strict ≤ ~15 tools, verb-prefixed naming, and one-page tool docs generated from the same registry the CLI uses.

## 3. Map build pipeline (Blender → GLB → KTX2 → validate → deploy → serve+verify)

### Option A — Deterministic staged pipeline, Blender export → gltf-transform post-process → validators → deploy (RECOMMENDED)

```
mods/ampang-map/src/*.blend
    ↓  blender --background --python export_glb.py     (authored GLB: clean PNG textures)
    ↓  gltf-transform: prune → dedup → weld → draco → resize → etc1s/uastc (KTX2)
    ↓  validators: gltf-transform validate + custom checks
       ( Draco present? KTX2 present? mesh/texture budgets? node naming? )
    ↓  mods/ampang-map/dist/*.glb, *.ktx2
    ↓  toolkit pack   → mod.json manifest (inputs, hashes, game-build id)
    ↓  toolkit deploy → target build copy (overlay, logged)
    ↓  toolkit serve + game_verify_boot (Playwright/CDP gate — §4)
```

Match the game's exact conventions, discovered from `captures/live/`: Draco-compressed GLBs, KTX2/Basis textures (`plaster_color/normal/orm.ktx2` naming), city-kit instancing, kit.json piece registry, map.json `{version, name, scale, bounds, texture, minimap, groundY, waterY, spawn, nodes[], …}` (verified in `captures/live/maps/metro/map.json`). ETC1S for most textures (smallest, matches plaster set style); UASTC only if quality demands. The ORM texture convention (occlusion/roughness/metal packed) must be reproduced from Blender — that's the fragile part.

**Why:** gltf-transform is the de-facto glTF optimization CLI (draco, etc1s/uastc, prune, validate commands — see Sources); using it post-Blender keeps Blender export settings simple (authors export plain GLB) and makes every compression decision scripted and re-runnable. Validate-before-deploy stops broken assets at the cheapest point.

### Option B — Do everything inside Blender (export presets for Draco/KTX2) (rejected)
Blender's glTF exporter does not produce KTX2/Basis textures natively (needs external toktx anyway — unverified for current Blender 4.x; historically PNG/WebP only). You'd be fighting the exporter and lose reproducibility. Rejected: keep Blender for geometry/materials only.

### Option C — Raw three.js-style asset rebuild in a headless script (node + three editors) (defer)
Programmatic GLB assembly (no Blender) suits kit-piece placement (generate kit.json placements from OSM-ish road data in code) and may become the *map.json/kit.json placement generator* — but not the landmark model pipeline, which needs visual authoring. Use C for placement data, A for models.

**Main risk:** format mismatch with the bundle's loaders (KTX2 flavor, Draco version, ORM channel order, kit.json piece keys) — discovered only at runtime. Mitigation: a `kit_inspect`/reference-extract step that pulls byte-level conventions from `captures/live/models/game/city/kit.glb` and makes the validators assert against them; iterate on a one-piece "hello tower" map before the full Ampang build.

## 4. Verification loop (automated gate)

### Option A — Playwright/CDP boot-and-drive script promoted to a CLI verb + CI-style gate (RECOMMENDED)
Formalize the existing `tools/verify-*.js` into `toolkit verify --target <build> --scenario boot|walk|drive|drive-through-ampang`:
1. Serve target build (`serve.mjs`, port 8765, correct `.wasm`/`.ktx2` MIME).
2. Launch Chrome (WebGPU enabled) via Playwright CDP; assert the already-proven chain: title → briefing → walk → car entry → HUD/minimap/GPS.
3. Map-specific additions: navigate/teleport near KLCC spawn area; assert no console errors, target FPS window (read via injected `requestAnimationFrame` sampler), screenshot landmarks, optional pixel-diff against expected minimap region.
4. Exit non-zero + JSON report (`tools/logs/verify-<ts>.json`) on any failure.

**Why:** the exact pattern is already validated in this workspace (Chrome 157, full boot→drive chain verified 2026-11-24). Making it a verb turns it into the universal gate every other layer calls (`deploy` → `verify`; MCP `game_verify_boot`; GSD phases use it as UAT).

### Option B — Unit/JSON-schema validation only (rejected)
Schema checks catch malformed data but not loader-level rejections (wrong KTX2 flavor, bad kit.json reference, WebGPU OOM from too many instances). The game has no test harness and the bundle can't be patched; only the real browser is ground truth. Rejected as sole gate; keep schema validation as stage 1 of the same pipeline.

### Option C — Headless GPU-free smoke test (mock WebGPU / parse bundle logs) (fallback only)
Fast and CI-friendly, but WebGPU behavior is the thing being verified; mocking it verifies nothing real. Use only as a pre-flight syntax/asset-availability check (all overlay URLs resolvable) before the real browser run.

**Main risk:** verification flakiness (GPU driver, timing) erodes trust in the gate. Mitigation: generous but capped timeouts, screenshot evidence per step, retry-once semantics, and stable scenario scripts (fixed teleport coords) rather than open-ended driving.

---

## Recommended end-state structure

```
toolkit/                     # new Node package (CLI core; zero MCP deps)
├── src/commands/            # extract, validate, pack, deploy, serve, verify, kit, map
├── src/schemas/             # JSON schemas for map.json, kit.json, mod.json, missions…
└── src/blender/             # export_glb.py + bpy helpers invoked via subprocess
mcp-server/                  # thin @modelcontextprotocol/sdk server → spawns toolkit
mods/ampang-map/             # src/ + dist/ + overlay/ + mod.json (§1 Option A)
tools/                       # legacy capture scripts + serve.mjs (kept, reused)
captures/live/               # pristine baseline — never a deploy target
docs/                        # engine reference (Markdown) generated alongside schemas
```

## Key data flows

1. **Author → game:** blend → glb → draco+ktx2 → validate → pack → deploy → serve → verify-boot. Every stage emits JSON; any stage can be re-run from `mod.json` manifest.
2. **Agent → game state:** MCP tool → CLI verb → filesystem/OS process handles (pid, url) → Playwright CDP report. No server-side state.
3. **Docs ↔ tooling:** schemas are the single source of truth; engine docs cite schema fields + bundle offsets; validators and MCP resource listings read the same schema files.

## Anti-patterns (project-specific)

1. **Hand-editing `captures/live/`.** No manifest, no rollback; a re-capture would destroy work. Do: always via `mods/*/overlay/` + `toolkit deploy`.
2. **Encoding map knowledge only in prose.** The bundle is minified and rebuild-pinned; prose rots. Do: every discovered convention becomes a schema constraint or validator assertion.
3. **One mega-tool / one mega-script** for the whole pipeline. Failure at KTX2 stage re-runs Blender needlessly. Do: staged, manifest-driven, resumable.

## Sources

- MCP server concepts & SDK build guide (tools vs resources, stdio transport, structured content, tool registry): https://modelcontextprotocol.io/docs/develop/build-server and https://modelcontextprotocol.io/docs/2026-07-28/learn/server-concepts.md (fetched 2026-11-24)
- glTF-Transform CLI pipeline (draco, etc1s/uastc, prune, dedup, validate, recommended order): https://gltf-transform.dev/cli (fetched 2026-11-24)
- KTX2 / Basis Universal container + transcode rationale, toktx tooling: https://registry.khronos.org/KTX (via Khronos spec index, fetched 2026-11-24)
- Blender glTF exporter KTX2/Basis support: **unverified** (not fetched; historically not native — plan assumes post-export compression, which holds regardless)
- Local ground truth: `captures/live/maps/metro/map.json` (schema shape), `captures/live/models/game/city/` (kit + KTX2 naming), `tools/serve.mjs` + `tools/verify-*.js` (working serve/verify pattern), `.planning/codebase/ARCHITECTURE.md`
