# Stack Research — v2.0 Additions (Forma Authoring + Title-First Boot)

**Domain:** Reverse-engineered mod tooling for a captured Three.js/WebGPU Vite game build (offline, personal use)
**Researched:** 2026-12-03
**Confidence:** HIGH on forma (npm registry + live CLI probe + source docs), HIGH on boot constraint (bundle/deobfuscation evidence), MEDIUM on validation-library choice (glTF-Validator is stale but authoritative)

Scope: **only** the two v2.0 capability areas — (1) forma (`forma-3d`) adoption as MCP server + repo dev dependency for landmark/kit GLB authoring, and (2) title-first boot in the minified bundle overlay. Existing stack (Node toolkit, serve router, Playwright/CDP verify, `@gltf-transform/*`, meshopt, `zod`) is unchanged and not re-researched.

## Recommended Stack

### Core Technologies

| Technology | Version | Purpose | Why Recommended |
|---|---|---|---|
| `forma-3d` | `^0.4.2` (latest as of 2026-12-03) | Pure-Rust headless polyhedral modeling engine — CLI (`forma`), WASM lib (ESM import), and MCP server (`forma-3d-mcp`) | Replaces headless Blender as the landmark authoring engine. ~0.8 MB WASM, zero dependencies (`dependencies` is empty in the published manifest), Node `>=18`. CLI probe on this machine: `eval` of a box tower produced a valid 2.3 KB GLB (glTF 2.0, one node `forma_mesh`, one material, `POSITION/NORMAL/TEXCOORD_0`) in ~100 ms with no GPU. GPL-3.0-or-later — used as a **build-time dev tool only**, nothing from it ships in the game build, so the GPL does not reach the mod output. |
| `@modelcontextprotocol/sdk` | `^1.32.2` (only if bridging forma into the existing `mcp/server.js`) | Optional wrapper to re-expose/expose forma tools through our single MCP endpoint instead of a second server entry | Our MCP server (`mcp/server.js`) is a hand-rolled stdio JSON-RPC 2.0 loop with **zero MCP SDK dependency** by convention (spawns the toolkit CLI for all logic). Two valid shapes: **A)** register `forma-3d-mcp` as a *separate* MCP server in the OpenCode config (recommended — zero new code, forma's own 4-tool, 789-token schema); **B)** add the SDK only if you want a single "ampunk" server that fronts both the toolkit and forma. Do **not** hand-roll forma's MCP protocol — forma already ships it. |
| Node `>=18` (existing) | current | Runs toolkit, MCP server, forma WASM/CLI | forma's `engines.node` is `>=18`; matches the existing toolkit runtime. No version bump needed. |

### Dev / Build Tooling (authoring pipeline, replaces Blender)

| Tool | Purpose | Notes |
|---|---|---|
| `forma-3d` CLI (`forma eval --strict --out <glb>`) | Deterministic GLB build from `Forma-Pipe` scripts | `--strict` auto-rolls back non-manifold results; prints a ~100-token spatial diff (`WT`, `NM`, `g`, `vol`, `bbox`) — parse that for the verified-watertight gate. **Emits unit `FORMAT`** of whatever the script says (Z-up meters in-pipe, exported as `glTF Y-up` with `extras.forma_yup: true`). |
| `forma-3d` WASM lib (`import { evalPipe, exportMesh } from 'forma-3d'`) | Programmatic build inside toolkit verbs (e.g. a `toolkit forma-build` verb) | Use only if you want forma embedded in Node code rather than shelling to the CLI. The CLI is enough for v2.0; prefer it (matches the repo's "spawn/exec, no in-process library" convention in `mcp/server.js` / `runCli`). |
| `forma-3d-mcp` | Agent-facing MCP server: `eval` / `inspect` / `tx` / `export` | Register as its own server (see integration below). Tools let the agent iterate: build → inspect bbox/manifold → export GLB → optionally render a 4-view PNG. |
| `@gltf-transform/core` + `/extensions` + `/functions` | **Post-process** forma GLBs into the kit merge contract | Already present (`^4.5.1`, used by `tools/merge-into-kit.js`). This is the critical bridge: forma's GLB has node `forma_mesh` — the kit loader matches geometry by **kit.json tower names**, so a rename + LOD-node + shared-material + `_MATID` pass is mandatory before merge. |
| `@gltf-transform/cli` (`^4.5.1`) | Optional one-shot CLI for quantize/optimize/meshopt on authored GLBs | Only if you want a shell step without writing a toolkit verb. `merge-into-kit.js` already does `weld → quantize → dedup` + meshopt in code; reuse that path rather than adding a second optimizer. |
| `gltf-validator` (`^2.0.0-dev.3.10`) | Spec conformance (glTF 2.0) validation of forma output and the final kit | **Authoritative** Khronos validator. Caveat: last publish 2024-10-22, still `dev` tag — acceptable as a conformance check, **not** as our kit-convention check. Pair with our `toolkit lintglb` (`toolkit/lib/lintglb.js`) which enforces the project rules (naming `bld_/twr_/sign_`, ≤3 LODs non-increasing, 1 material, `EXT_meshopt_compression` + `KHR_mesh_quantization`). |
| `trimesh` (Python) | Optional geometric checks (watertight, Hausdorff, IoU) during authoring | **Recommended skip for v2.0** — forma's `eval --strict` already returns `WT=ok NM=0` and genus, and Python adds a second runtime to the repo. Use only if you need closed-mesh verification beyond forma's own report. |

### Verification (existing, extended)

| Tool | Purpose | Notes |
|---|---|---|
| `playwright-core` `^1.65.1` + `toolkit verify` | Prove title-first boot and in-place selection | `toolkit/lib/verify.js` currently waits for `button.intro-button[data-world="<w>"]` and asserts the URL gains `?map=`. Title-first boot must update that scenario: assert **title renders with no `map.json` fetch**, and after click **no navigation** (URL unchanged) but gameplay markers present. |
| `toolkit lintglb` (existing) | Kit-convention gate | Run after every forma-authored GLB *before* `merge-into-kit.js`. Currently rejects `forma_mesh` naming (foreign-name rule) — that's the intended signal that a rename pass is needed. |

## Integration Points (concrete)

### (1) Forma — repo + OpenCode MCP

**OpenCode MCP config** (project-local; create `opencode.jsonc` at repo root — none exists today):

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "forma": {
      "type": "local",
      "command": ["npx", "-y", "-p", "forma-3d", "forma-3d-mcp"],
      "enabled": true
    }
  }
}
```
Alternative if you want it pinned to the repo install (no `npx` network at runtime): after `npm i -D forma-3d`, use `"command": ["./node_modules/.bin/forma-3d-mcp"]` (Windows: `node_modules\\.bin\\forma-3d-mcp.cmd`; running via `node node_modules/forma-3d/bin/forma-mcp.mjs` is the portable form).

**package.json additions**
```jsonc
"devDependencies": { "forma-3d": "^0.4.2" },
"scripts": {
  "forma:build": "node toolkit/index.js forma-build",
  "forma:mcp": "forma-3d-mcp"
}
```
Do **not** add forma to `dependencies` (it is a build/authoring tool, never referenced at serve time), and keep `mcp/server.js` (our server) unchanged in shape — forma is a *sibling* server, not a tool inside `mcp/server.js`.

### (2) Forma output → kit merge contract (the gap that must be closed)

Probed output of `forma eval --strict --out x.glb <<'tower = box(20,20,60) | mat(...)'`:
- `asset.generator: "forma-core 0.4"`, `extras.forma_yup: true`
- one node + one mesh named **`forma_mesh`**, one material (`steel`)
- attributes `POSITION, NORMAL, TEXCOORD_0` — no `_MATID`, no `EXT_meshopt_compression`

`tools/merge-into-kit.js` requires (Phase 5 contract): named nodes matching `twr_*/bld_*` (+ `_lod1/_lod2`), a single shared kit material, `_MATID` SCALAR attribute, meshopt extension, one buffer. Therefore the forma pipeline is:

1. `forma eval --strict` → authored `<landmark>.glb` under `assets-src/<landmark>/`.
2. **Rename pass** (new small toolkit verb or extension to `merge-into-kit.js`): rename `forma_mesh` → `twr_<id>` (and duplicate/decimate for `_lod1`, `_lod2` — forma supports `| decimate(0.5)`; do LOD emission in the forma script or a second eval pass).
3. `toolkit lintglb` — must pass.
4. `node tools/merge-into-kit.js --mod mods/ampang --src ... --entries ...` — applies shared material, `_MATID`, meshopt, writes `kit.glb` + `kit.json` overlay.
5. `gltf-validator` on the final `kit.glb` (conformance) + `toolkit verify` (boot + serve).

This rename/LOD step is the single highest-risk integration item — plan an explicit phase task for it, not an implicit assumption.

### (3) Title-first boot — options within "no bundle-logic patch"

Hard constraint from evidence (`docs/engine/map-city-kit.md`, grep of the overlay bundle):
- `index.html` has exactly one body script: `<script type="module" src="/assets/index-BF0aHqAk.js">` (overlay `index.html:134`).
- The bundle, at module init, reads `?map=` and sizes the renderer, then (async) runs `mJ` → `zX` → fetches `/maps/metro/map.json` + kit + landuse + billboards, **before** the intro overlay. The intro is the loader's exit path, not a gate.
- `Xi.intro = !kp.has("nointro")` and `?alley` are the only pre-existing URL branches — precedent, not an extension point.
- The overlay already ships a **patched `chooseWorld`** (overlay bundle lines ~1483) that does `location.href = ...map=<w>` when the world differs. That reload is the current "wrong content after reload" source, compounded by the module-level `activeMap` in `toolkit/lib/serve.js:40`.

| Option | What it is | Pros | Cons / risk | Verdict |
|---|---|---|---|---|
| **A. Static title shell in overlay `index.html`** | Overlay-only HTML/CSS: paint the CYBER_AMPUNK title in plain DOM **before** the module script; keep the module script but `defer` it (still a separate file, not edited) until the player picks a world by injecting it via a tiny inline `<script type="module">` that `import()`s `/assets/index-...js` on click with the chosen `?map=` | Truly **no WebGPU, no map.json fetch** before the pick; title is the first paint; no bundle edit; no reload (the import happens once) | Requires the inline loader glue in `index.html` (overlay-owned, not bundle), and the bundle's own internal intro must be suppressed for the chosen world — use `?nointro` in the injected import URL, or the existing intro just becomes a redundant second screen. Must keep the bundle's `?map=` contract intact. | **RECOMMENDED.** This is the only option that satisfies "title renders with no 3D and no map fetch" *and* "no bundle patch". |
| **B. Conditional bundle entry in HTML** | Overlay `index.html` ships **two** script tags (title first, bundle second) with the bundle's `src` set by a pre-script that reads `?map=` | Minimal | Still loads the bundle module immediately → renderer sizing + map fetch happen even before a pick, unless the bundle is gated (same as A). No added value over A for the boot-order requirement. | Redundant with A; use A. |
| **C. Overlay script guard (intercept `fetch` / `location`)** | A pre-bundle script that monkeypatches `window.fetch` to hold `/maps/metro/*` until a pick and stubs the title | Smallest diff | Fragile: the bundle captures references at module-eval; the intro overlay is bundled, not DOM-injectable; renderer sizing already ran. High chance of breaking the `?map=` renderer-sizing path. | **Reject** — violates the "keep the build byte-identical where possible" spirit with invisible coupling. |
| **D. Patch the existing overlay bundle's `chooseWorld` (current path)** | Edit `overlay/assets/index-BF0aHqAk.js` to not `location.href` on world change | Already present | Is a *bundle logic edit* (the project explicitly lists this out of scope), and cannot defer map fetch (fetch runs at init). | **Do not extend.** A supersedes it: with A, no reload path exists to fix because the import happens once with the chosen `?map=`. |

**Selected approach: A.** Concretely:
- Overlay `index.html` gets a title `<div id="ampunk-title">` + inline styles + two buttons (`data-world="metro"`, `data-world="ampang"` labelled **ENTER AMPUNK** for `ampang`).
- Replace the single body script with an inline `<script type="module">` that, on click, does `import('/assets/index-BF0aHqAk.js?map=' + id + '&nointro')` after removing the title DOM. (The query string on the module specifier is fine for the browser and lets the bundle's `URLSearchParams(location.search)` — which reads `location.search`, **not** the module URL — still work only if you also `history.replaceState` the search before import. **Verify this:** the bundle reads `location.search`, so the chosen map must be written to `location.search` *before* the import, e.g. `history.replaceState(null,'', '?map='+id+'&nointro'); import('/assets/index-BF0aHqAk.js')`. This is an HTML-level navigation state change, not a reload.)
- Determinism: set `?map=` **and** `?nointro` in `location.search` before the single import, so the bundle sees one world and one intro flag for its whole lifetime.

**Serve router (`toolkit/lib/serve.js`) must also change** (still not a game-bundle change): the module-level `activeMap` global is a race source. Replace with a **stateless** rule: resolve map from the request's `?map=`/`Referer`-derived map per request (or per-session cookie), and default to `metro`. This is the toolkit's own code (allowed), and removes the "wrong content after reload" class of bug regardless of boot flow.

### Suggested new toolkit verbs (no bundler)
- `toolkit/index.js forma-build <script.forma> --name twr_<id> --lods 0.5,0.2` → eval strict, rename, LOD emit, lintglb, writes `assets-src/<id>/*.glb`.
- `toolkit verify` gains `--scenario title` asserting: title visible **before** any `/maps/*` or `/models/game/city/*` request, zero `navigator.gpu` pipeline creation before click, then in-place boot with gameplay markers and **unchanged URL path**.

## Installation

```bash
# Forma as repo dev dependency + CLI/MCP binaries
npm install -D forma-3d@^0.4.2

# Already present (no change): @gltf-transform/{core,extensions,functions}, meshoptimizer, ktx2tools, playwright-core
# Add only if you take the conformance gate:
npm install -D gltf-validator@^2.0.0-dev.3.10

# Only if opting into single-endpoint MCP (Option B for MCP shape):
npm install @modelcontextprotocol/sdk@^1.32.2
```

```bash
# OpenCode: create repo-local opencode.jsonc (see Integration Points)
# Smoke test forma without touching the repo:
npx -y -p forma-3d forma spec           # ~355-token language reference
npx -y -p forma-3d forma eval --strict --out out.glb <<< 't = box(20,20,60)'
```

## Alternatives Considered

| Recommended | Alternative | When to Use Alternative |
|---|---|---|
| `forma-3d` (CLI + MCP) | Headless Blender (`tools/blender-export.py`, existing) | Only if a model needs features forma lacks (texture baking, UV unwrap beyond LSCM/triplanar, NURBS/STEP export with analytic cylinders, skeletal animation). Architectural kit + landmarks do not. |
| `forma-3d-mcp` as a separate MCP server | Embed forma calls into `mcp/server.js` | If the product decision is "one MCP server for everything". Costs an SDK dependency and duplicating forma's tool schemas. |
| `toolkit lintglb` for kit-convention gate | `@gltf-transform` custom script | Never — `lintglb` already encodes this project's exact rules and selftests greedily. |
| `gltf-validator` (spec) + `lintglb` (project) | `trimesh` (Python) | Only if you want independent closed-mesh/distance math; adds a Python runtime. |

## What NOT to Use

| Avoid | Why | Use Instead |
|---|---|---|
| Bundler (Vite/esbuild/rollup) for the overlay | Overlay is a plain file-mirror applied at deploy; adding a build step breaks "captured build stays byte-identical" and the serve contract | Plain KB-sized Node scripts + `@gltf-transform` in code, invoked from `toolkit` |
| Blender import into the new pipeline | 953 MB install, brittle `bpy`, contradicts v2.0 decision; forma output already validates | `forma-3d` + `merge-into-kit.js` |
| `trimesh` npm (`0.0.8`) | Deprecated since 2018, dead | Python `trimesh` only if truly needed; otherwise forma's `WT/NM` + `lintglb` |
| Editing `overlay/assets/index-BF0aHqAk.js` for boot flow | Is a bundle logic patch — explicitly out of scope; fetch-at-init cannot be deferred by editing `chooseWorld` alone | Static title shell in `index.html` (Option A) |
| `npx` at serve/runtime for forma | `npx` may fetch from the network; the project is offline-first | `npm i -D` then invoke `node_modules/forma-3d/bin/...` |

## Stack Patterns by Variant

**If you only need a handful of landmarks:**
- Use `forma eval --strict --out` via a toolkit verb; skip the MCP server. forma's CLI is sufficient; MCP is a convenience for iterative agent loops.

**If landmarks need many booleans/subsurf and LODs:**
- Use forma's `tx checkpoint/rollback`, `| decimate(0.5)` for LOD1, `| decimate(0.2)` for LOD2, `subsurf(1, crease=true)` for curvature; then the rename+merge pass.

**If title-first boot must keep the bundle literally unmodified *including* query params:**
- Have the inline HTML loader write `location.search` via `history.replaceState` and call `import('/assets/index-BF0aHqAk.js')` with **no** module-specifier query — this is the closest to "unmodified entry".

**If the deployment needs two maps simultaneously with no shared server state:**
- Serve router resolves per-request map (stateless). No change to bundle.

## Version Compatibility

| Package A | Compatible With | Notes |
|---|---|---|
| `forma-3d@0.4.2` | Node `>=18` | Zero npm dependencies; WASM + native CLI. `engines.node: >=18.0.0`. |
| `forma-3d@0.4.2` | `@gltf-transform/core@4.5.1` | Verified: produced GLB parses in `NodeIO` (one mesh, `POSITION/NORMAL/TEXCOORD_0`). Rename/LOD required before merge. |
| `@gltf-transform/cli@4.5.1` | `@gltf-transform/core@4.5.1` | Same minor — use together or not at all. |
| `gltf-validator@2.0.0-dev.3.10` | any glTF 2.0 input | `dev.x` tag; last publish 2024-10-22. Treat as conformance-only. |
| `@modelcontextprotocol/sdk@1.32.2` | Node `>=18`, existing `mcp/server.js` shape (if adopted) | Only for Option B; keep stdout JSON-only (matches `mcp/server.js` rule). |

## Sources

- npm registry (`npm view forma-3d …`) — version `0.4.2` (latest, modified 2026-12-03), license `GPL-3.0-or-later`, bins `forma` / `forma-3d` / `forma-mcp` / `forma-3d-mcp`, `engines.node >=18`, `dependencies: {}`, `dist.unpackedSize: 855514` — **HIGH**
- forma repo README/AGENTS.md (`github.com/wrong-nebula/forma`) — MCP config, CLI (`eval --strict --out`), tool list, `Forma-Pipe`, rename-not-applied behavior — **HIGH**
- Live CLI probe on this machine — box → valid 2.3 KB GLB (2.3 KB), node `forma_mesh`, material `steel`, glTF 2.0 Y-up, ~100 ms, no GPU — **HIGH**
- `mods/ampang/overlay/index.html` (single body module script, line 134); overlay bundle `chooseWorld` (`location.href=…`) and `Xi.intro = !kp.has("nointro")` — **HIGH**
- `docs/engine/map-city-kit.md`, `docs/engine/map-discovery-verdict.md`, `docs/modding-guide.md`, `toolkit/lib/serve.js:40`, `toolkit/lib/verify.js:48-79`, `tools/merge-into-kit.js`, `toolkit/lib/lintglb.js` — boot-order and kit-merge constraints — **HIGH**
- npm registry `gltf-validator@2.0.0-dev.3.10`, `@gltf-transform/cli@4.5.1`, `trimesh@0.0.8` (deprecated) — **MEDIUM/HIGH**

---
*Stack research for: Forma authoring adoption + title-first boot overlay, Milestone v2.0*
*Researched: 2026-12-03*
