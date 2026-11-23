# Stack Research

**Domain:** JS bundle reverse-engineering + glTF/KTX2 asset pipeline + Node MCP server for modding a captured Three.js WebGPU game
**Researched:** 2026-11-24
**Confidence:** HIGH (versions verified via npm/GitHub/docs on 2026-11-24; see Sources)

## Recommended Stack

### Core Technologies

| Technology | Version | Purpose | Why Recommended |
|---|---|---|---|
| Node.js | 22 LTS | Runtime for all tooling, CLI, and MCP server | webcrack 2.16.0 requires Node 22 or 24 (Node 18/20 dropped); matches existing `tools/` scripts |
| webcrack | 2.16.0 | Deobfuscate/unminify `index-BF0aHqAk.js`, AST-level plugin API for mapping minified names to semantic names | Purpose-built for this exact task (Vite/Rollup minified bundles); `mappings` option lets us persist name → path maps across rebuilds (directly addresses the fragility constraint); plugin hooks (`afterDeobfuscate` etc.) for custom Three.js-pattern matchers. Pitfall: it unpacks webpack/browserify only — Vite bundles come out as one unminified file, not modules; still valuable for readability. |
| @babel/parser + @babel/traverse | ^7.29 | Custom AST analysis where webcrack matchers fall short (string-constant folding, FNV-1a call sites, cityApi schema extraction) | Already webcrack's engine; same AST nodes. Use only when webcrack's plugin API is insufficient. |
| @gltf-transform/core + functions + cli | 4.5.1 | Inspect (`inspect`), edit, validate, and KTX2-compress all game GLBs (kit.glb, car rigs, colider.glb); programmatic API inside the CLI/MCP server | The standard glTF SDK for Node; supports KHR_draco_mesh_compression and KHR_texture_basisu round-trip; `gltf-transform inspect` gives per-texture/per-mesh reports needed for "inspect captured GLBs" requirement. Pitfall: KTX2 commands shell out to `toktx` (KTX-Software ≥4.3, v4.4 used in 4.5.x) which must be installed separately and on PATH — not an npm dep. |
| KTX-Software (`toktx`) | 4.4.x | Actual ETC1S/UASTC Basis compression for new textures | glTF-Transform CLI 4.5 bundles KTX-Software v4.4 dependency; verify `toktx --version` ≥ 4.3. Windows installer available. |
| @modelcontextprotocol/sdk | 1.32.2 | MCP server exposing map/asset/data tools to agents | Official TS SDK, mature (v1 maintenance line implements 2025-11-25 spec); `stdio` transport is the standard local-server pattern; zod peer dep for tool schemas. Pitfall: v2 (`@modelcontextprotocol/server`) now exists for the 2026-07-28 spec — fine for a local stdio tool server, v1 keeps 6+ months of fixes; pin ^1.32. |
| zod | ^4.x (or ^3.25) | Tool input/output schemas in MCP server + shared with JSON-schema mod formats | Required peer dep of MCP SDK; SDK imports `zod/v4` with v3.25+ back-compat. |
| Blender | 5.x (LTS if available; 4.5 LTS acceptable) | Authoring landmark models (KLCC towers, LRT rail, Menara KL), inspecting captured GLBs | Built-in glTF 2.0 I/O addon (v5.4.15 requires Blender 5.3+; bundled in 4.5 as v4.x). Pitfall: **Blender glTF export cannot produce KTX2 textures** (PNG/JPEG only; KTX export PR merged Oct 2026 but needs Blender KTX2 support that isn't shipped) — export PNG, then run gltf-transform + toktx as a post-step. This defines the pipeline shape. |
| three | ^0.185.1 (match game) | Only for analysis/preview tooling (headless scene checks, kit.json placement preview) | Must mirror the game's exact version (`upstream-threejs-conference/package.json`) — KTX2Loader/Basis transcoder behavior and TSL differ across releases. Do NOT upgrade preview tooling independently. |

### Supporting Libraries

| Library | Version | Purpose | When to Use |
|---|---|---|---|
| draco3dgltf | ^1.5 | Node-side Draco decode/encode in glTF-Transform NodeIO | Reading `colider.glb` and Draco-compressed car rigs programmatically |
| sharp | ^0.34 | Texture resize/pre-processing before toktx; generating minimap/landuse tiles | Required encoder for `gltf-transform resize`/`textureCompress` on Node |
| playwright-core | latest 1.x | Boot-and-drive verification of modded maps in the captured build | Already in `tools/`; reuse for MCP "verify" tool |
| zod-to-json-schema | ^3.25 | Emit the moddable-format JSON Schemas from zod definitions | Single source of truth: zod → MCP tool args + `schemas/*.json` files |
| comlink (optional) | ^4.4 | Worker isolation for long webcrack/toktx runs in CLI | Only if CLI needs progress/parallelism; defer |
| playwright MCP / CDP scripts | n/a (existing) | Dynamic analysis: hook runtime objects (cityApi, vehicle rigs) to confirm static findings | Complements static webcrack analysis; no new dep |

### Development Tools

| Tool | Purpose | Notes |
|---|---|---|
| toktx CLI (KTX-Software) | Direct KTX2 encoding for standalone textures (minimap tiles if ever KTX'd) | Windows: install via release installer; ensure on PATH |
| gltf.report | Browser-based visual inspect/diff of GLBs | Quick sanity check before/after transforms |
| three.js WebGPU + Inspector (in offline build) | Verifying KTX2 textures transcode correctly under the game's renderer | Test through `tools/serve.mjs`, not a custom viewer — transcoder paths are version-pinned |
| tsx | Run TypeScript MCP server in dev | Same dev dep the MCP SDK itself uses |
| vitest | Unit tests for CLI core + schema validation | Fast, ESM-native |

## Installation

```bash
# One tooling package at repo root (new package.json — none exists today)
npm init -y
npm install webcrack@2.16.0 @gltf-transform/core@^4.5 @gltf-transform/functions@^4.5 @gltf-transform/extensions@^4.5
npm install @modelcontextprotocol/sdk@^1.32 zod@^4 zod-to-json-schema@^3.25 draco3dgltf sharp
npm install -D tsx vitest typescript playwright-core

# Global/native
npm install --location=global @gltf-transform/cli@4.5.1   # needs toktx on PATH for ktx2 cmds
# KTX-Software 4.4 Windows installer: https://github.com/KhronosGroup/KTX-Software/releases
# Blender 5.x from blender.org (glTF I/O addon built in)
```

## Alternatives Considered

| Recommended | Alternative | When to Use Alternative |
|---|---|---|
| webcrack | manual regex over bundle (current `tools/parse.js`) | Regex stays useful for quick extraction of known JSON literals; webcrack for structural understanding. Keep both — regex scripts are proven on this bundle. |
| webcrack | sourcemap reconstruction (e.g., `source-map-support` tricks) | Only if source maps appear — they don't exist in this build (verified: no .map files). |
| gltf-transform + toktx | gltfpack (meshoptimizer) | gltfpack's `-ktx2` mode via Blender's "Use Gltfpack" export option is simpler, but less controllable and Blender's bundled gltfpack version is opaque; use gltf-transform for reproducible scripted pipeline. Blender's built-in gltfpack checkbox can be a quick-path fallback. |
| gltf-transform | basisu CLI directly | Only for raw .ktx2 files outside GLBs (e.g., ads.ktx2 decompress); gltf-transform also has `ktxdecompress` (added v4.1) — prefer it. |
| MCP TypeScript SDK v1 | Python `mcp` SDK | Python breaks the Node-only tooling constraint; keep one runtime. |
| Blender + post-process KTX2 | Blender KTX2-native export | Not viable today: Blender lacks KTX2 support in OpenImageIO; merged exporter PR (Oct 2026) is dormant until Blender core ships KTX2. Revisit if Blender ships it in 2026 as maintainer hinted. |

## What NOT to Use

| Avoid | Why | Use Instead |
|---|---|---|
| Patching/rebuilding the game bundle (esbuild/rollup re-bundling) | Violates core constraint (byte-identical build); hashed WASM decoders are version-pinned | Data + asset mods only (map.json, kit.glb) |
| three versions ≠ 0.185.1 in analysis tooling | KTX2Loader features (BC4/BC5, RGB9E5, mipmaps) landed r180+; game's exact loader behavior matters | Pin three@0.185.1 in the tooling package |
| Babylon.js / gltf-vscode pipelines | Different runtime assumptions; game is Three.js-specific (InstancedMesh + KTX2Loader + DRACOLoader paths) | gltf-transform + the offline build itself for verification |
| Meshopt-compressing new GLBs | Game's DRACOLoader/Basis decoder chunks exist; no meshopt decoder chunk observed in live build — risk of unloadable assets | Draco geometry (game ships draco_decoder wasm) + KTX2 textures, exactly matching game conventions |
| Running webcrack on untrusted captures with `sandbox: eval` default-free | Arbitrary code execution risk (webcrack docs warn) | Pass a sandboxed eval or run on the known game bundle only |

## Stack Patterns by Variant

**If static analysis stalls (cityApi logic too tangled after deobfuscation):**
- Use runtime instrumentation via existing Playwright/CDP setup (hook `cityApi`, dump map.json loaders live)
- Because dynamic confirmation is cheaper than perfect static recovery of minified control flow

**If a future live-site rebuild changes hashed chunks:**
- Re-run webcrack with the saved `mappings` name-matcher config; diff with `tools/diff-bundles.js`
- Because webcrack mappings are the mechanism designed for "reverse-engineering across multiple versions of a bundle"

**If toktx/Windows PATH issues block KTX2 in CI-like automation:**
- Fall back to Blender's gltfpack integration (`export_use_gltfpack` + `export_gltfpack_tc`) for interactive authoring; keep gltf-transform for scripted runs
- Because Blender ships gltfpack binaries with its addon (meshopt/basisu bridges are DLL-checked at addon init)

## Version Compatibility

| Package A | Compatible With | Notes |
|---|---|---|
| webcrack 2.16.0 | Node 22 / 24 only | Node 18/20 unsupported since 2.16.0 |
| @modelcontextprotocol/sdk ^1.32 | zod ^3.25 or ^4 | peer dep; import `zod/v4` internally supported |
| @gltf-transform/cli 4.5.x | KTX-Software ≥ 4.3 (shipped dep uses 4.4) | ktx2 commands fail without toktx on PATH |
| gltf-transform KTX2 output | three KTX2Loader @0.185.1 + game's basis_transcoder wasm | ETC1S and UASTC(+zstd supercompression) both supported by Basis transcoder; keep power-of-two dimensions, multiple-of-4 |
| Blender 5.x glTF addon | glTF 2.0 with Draco/meshopt export | KTX2 export merged in addon source but inert until Blender core supports KTX2 — do not rely on it |
| New GLBs | captured build loaders | Match kit.glb conventions exactly (Draco? instancing structure, node naming in kit.json) — verify per-asset with boot test |

## Key Decisions for the Roadmapper

1. **Tooling package at repo root** (`package.json` + lockfile) — none exists today; `tools/` scripts get migrated into it as the CLI core.
2. **Blender → PNG GLB → gltf-transform → toktx KTX2** is the mandated asset pipeline; Blender never writes KTX2 directly.
3. **Zod as single schema source**: mod-format JSON Schemas, MCP tool arg validation, and CLI validation all derive from one definition.
4. **Match game pins**: three@0.185.1, Draco geometry, ETC1S/UASTC KTX2 — no meshopt, no WebP textures for game assets (bundle has no webp-decoder path for GLBs; minimap uses raw .webp files which the game loads as HTMLImageElement, unaffected).

## Sources

- https://www.npmjs.com/package/webcrack — v2.16.0, Node 22/24 requirement, mappings/plugins API (HIGH)
- https://github.com/j4k0xb/webcrack/releases/tag/v2.16.0 — breaking changes, plugin stages (HIGH)
- https://www.npmjs.com/package/@gltf-transform/cli — v4.5.1, KTX-Software v4.4 dep (HIGH)
- https://gltf-transform.dev/ — scripting API, toktx dependency, ktxdecompress (HIGH)
- https://github.com/KhronosGroup/3D-Formats-Guidelines/blob/main/subpages/KTXArtistGuide_glTF-Transform.md — ETC1S vs UASTC recipe, slots, inspect usage (HIGH)
- https://github.com/KhronosGroup/glTF-Blender-IO/issues/1896 — Blender lacks KTX2 support (OpenImageIO); maintainer timeline (HIGH)
- https://github.com/KhronosGroup/glTF-Blender-IO/pull/2698 — KHR_texture_basisu export merged 2026-10-17 but "needs KTX2 management in Blender, not the case for now" (HIGH)
- https://www.npmjs.com/package/@modelcontextprotocol/sdk — v1.32.2, v1 maintenance vs v2 packages, zod peer dep (HIGH)
- https://github.com/mrdoob/three.js/releases/tag/r180 — KTX2Loader feature additions (BC4/BC5, mipmaps, RGB9E5) (HIGH)
- https://threejs.org/docs/pages/GLTFLoader — setKTX2Loader/setDRACOLoader contract (HIGH)
- https://www.akshaypachouri.com/blog/threejs-gltf-optimization-draco-ktx2/ — Draco vs Meshopt vs KTX2 trade-offs, decoder path conventions (MEDIUM)
- Local evidence: `upstream-threejs-conference/package.json`, `captures/live/assets/` chunk list, `data/asset-manifest.txt` (from `.planning/codebase/STACK.md`)

---
*Stack research for: Threejs-Punk Drive modding toolchain (RE + assets + MCP)*
*Researched: 2026-11-24*
