# Pitfalls Research

**Domain:** Modding a captured minified Three.js/WebGPU game (data-driven map mods, Blender→glTF/KTX2 asset pipeline, MCP server tooling, PWA/browser verification)
**Researched:** 2026-11-24
**Confidence:** HIGH for locally-grounded items (verified in `captures/live/`), MEDIUM for web-sourced items (sources listed at bottom; unverified claims marked)

## Critical Pitfalls

### Pitfall 1: Assuming map.json / kit.json are "loose" schemas — fields are positionally packed and the bundle is the only validator

**What goes wrong:**
A hand-edited `map.json` looks correct but the game silently renders nothing, or crashes inside a minified function with no stack meaning. Local evidence: `captures/live/maps/metro/map.json` packs structured data as *flat numeric arrays*, not objects — `landmarks` is `{assets: ["twr_21","twr_22","twr_23"], placements: [0,-629.31,0,-1190.8,2.33,1,...]}` where every 6 numbers are (assetIndex, x, y, z, yaw, ?) and `assets` indexes into **kit.json names**, not standalone GLB files. `buildings` entries are `[15, 922.49]` (indices into kit categories + scale), `roads[].points` reference `nodes[]` via `a`/`b` indices. Guessing object-shaped JSON "looks done" to humans but is ignored or throws deep in the loader.

**Why it happens:** Modders write idiomatic JSON; the game's actual format was designed for compactness by a minification-friendly bundler, and there is no schema or error message (minified code only).

**How to avoid:**
1. Reverse-engineer the loader functions in `index-BF0aHqAk.js` (search for `landmarks`, `placements`, `groundY`) *before* writing any new map.
2. Round-trip rule: every tool that writes `map.json` must first be able to re-read and re-serialize the pristine `metro/map.json` byte-identically. Only then extend.
3. JSON schemas (per PROJECT.md) must be derived from this dump, not invented — including the 6-float placement stride and the kit-name cross-reference.

**Warning signs:** Map loads with missing landmarks; collider/layout mismatch (drivable through buildings); console shows no errors (silent indexing fallback).

**Phase to address:** Map-pipeline phase 0 (format RE + schema freeze before any authoring).

---

### Pitfall 2: kit.glb is Draco-compressed and node-name-coupled to kit.json — Blender re-export breaks the contract

**What goes wrong:**
Adding landmark models by editing/extends `models/game/city/kit.glb` fails to load or renders untextured/unlit. Local evidence: `kit.json` entries reference exact GLB node names (`source: "Cube.001"`, `lods: [{node:'bld_00',tris:27680},{node:'bld_00_lod1',...}]`) and multi-LOD naming convention `<name>_lod1`, `_lod2`. `width/depth/height/hull` are authoritative AABB/collider data the game uses for physics — a Blender re-export that renames nodes, changes scale by 1%, or drops LODs desynchronizes rendering vs collision. The bundle ships **two** decoder sets (`draco_decoder-C32yEggz.wasm` + `draco_wasm_wrapper-DxJM36Ib.js` AND `draco_decoder-Z1_iN-Ht.wasm` + `draco_decoder-fzg4nYZr.js` js-fallback in `captures/live/assets/`) — decoder pinning means the GLB's Draco version must match.

**Why it happens:** Blender export rewrites node names, applies object transforms, and defaults to no LOD support; authors don't know the JSON↔GLB name coupling exists.

**How to avoid:**
1. Never edit kit.glb in place for v1 — ship new landmarks as separate GLB assets referenced through `landmarks.assets` if the loader supports it; verify that path exists in the bundle first (it does: `landmarks.assets` lists distinct kit names).
2. If kit.glb must change: keep node names byte-equal, keep LOD node naming convention, and run a diff of parsed GLB JSON chunk (old vs new) as a gate.
3. Export with Draco at the same compressor version family; verify the captured decoder decodes the new file offline before booting the game.

**Warning signs:** GLB loads but pieces appear at origin or float; buildings have wrong collision hulls; console `draco` decode error.

**Phase to address:** Blender-pipeline phase (first deliverable: "round-trip kit.glb through Blender unchanged, game still boots").

---

### Pitfall 3: KTX2/Basis texture conventions — ETC1S vs UASTC, sRGB, and missing mipmaps break the city look

**What goes wrong:**
New landmark textures exported as KTX2 fail to decode, show as black, wrong brightness, or shimmering (no mips). The captured city textures follow a PBR triple convention (local evidence: `models/game/city/plaster_color.ktx2`, `plaster_normal.ktx2`, `plaster_orm.ktx2` — color/normal/occlusion-roughness-metalness). Basis Universal requires: `basis_transcoder-VXdx5NbI.wasm` + JS wrapper present at the path `KTX2Loader.setTranscoderPath()` expects — a new KTX2 in an unsupported format combination (e.g., UASTC HDR variant, or R/G-only channels the pinned transcoder handles differently) will fail at transcode time.

**Why it happens:** KTX2 is a container with many internal formats; the game only exercises a subset, and the pinned transcoder version defines that subset.

**How to avoid:**
1. Inspect the existing 3 plaster textures' internal format (toktx/ktxinfo or the KTX2Loader probe) and match: same supercompression, same transcode target family, mips present.
2. Color texture = sRGB (ETC1S/UASTC sRGB variants); normal + ORM = linear. glTF 2.0 spec: base color MUST be treated as sRGB, metallic-roughness/normal linear — KTX2 preserves this distinction via the sRGB flag in the header.
3. Validation step: decode the new KTX2 offline with the *captured* transcoder in a Node harness before in-game test.
4. Unverified: whether the bundle hardcodes the plaster texture path or derives it — check `index-BF0aHqAk.js` for `"plaster"` before assuming new texture filenames are discoverable.

**Warning signs:** Textures black/magenta, console `KTX2Loader: transcode failed`, engine falls back to solid color.

**Phase to address:** Blender/KTX2 pipeline phase; schema/samples phase 0.

---

### Pitfall 4: Blender → glTF unit/axis/colorspace defaults corrupt world placement

**What goes wrong:**
Models exported from Blender land 1000× too big, sideways, buried under the ground, or lit wrong. Root causes (glTF 2.0 spec, verified): glTF is right-handed **+Y up, meters**; Blender default is +Z up, and scene scale is unitless (often mm/cm assumptions). `map.json` coordinates are in game meters (`bounds ±1888`, `groundY: -5.4`) — a model authored at cm scale sits 100× off. Colorspace: Blender base-color textures default to sRGB (correct) but normal maps must be set to **Non-Color** or normals compute wrong (subtle shading artifacts, not crashes).

**Why it happens:** Blender's exporter converts Z-up→Y-up automatically, but scene unit scale still multiplies through; Non-Color is a per-image manual setting.

**How to avoid:**
1. Set Blender scene unit to meters, scale 1.0; author landmarks directly at map.json scale (measure against an imported, untransformed kit.glb piece).
2. Pipeline checklist: +Y up check, 1.0 unit scale, base color = sRGB, normal/ORM = Non-Color, apply transforms before export.
3. Ground-truth test: export a unit cube at a known map.json coordinate, drive to it in-game (spawn `position: [-84.074, -518]`, yaw 3.14 gives a navigable origin).

**Warning signs:** Landmark visible but enormous/tiny/rotated 90°; shading looks bumpy-inverted (normal colorspace).

**Phase to address:** Blender pipeline phase (first milestone: unit cube at known coords visible in-game).

---

### Pitfall 5: Minimap/landuse regeneration mismatch — texture bounds, `image`, and `scale` must stay consistent

**What goes wrong:**
New map.json for Ampang references `landuse.webp`/`minimap.webp` painted at the wrong extent or resolution. Local evidence: `map.json` carries `image: [944, 846]` (pixel size), `scale: 4`, and **three separate bounds objects** — top-level `bounds` (±1888/±1692) vs `texture.bounds` (±1888/±1888) vs `minimap.bounds` (±1888/±1888) that are *intentionally different* (texture is square, world is not). `roadRange: 24`, `landRange: 48` are pixel-space thresholds for terrain classification. Copying bounds values carelessly between these fields breaks road detection (roads not drivable) and minimap GPS (markers in wrong place).

**Why it happens:** Three similarly-named bounds fields with different meanings; nothing validates their relationship.

**How to avoid:**
1. Schema (Pitfall 1) documents each bounds' semantics and the derived constraint (world extent = image px × scale relationships).
2. Tool generates `landuse.webp`/`minimap.webp` *from* map.json, never hand-painted to "roughly match".
3. Verify: minimap position vs actual world position in-game (drive to a corner, compare HUD GPS dot).

**Warning signs:** Car floats on roads that don't render; GPS marker offset; terrain flat where roads should be.

**Phase to address:** Map-pipeline phase (texture generator + bounds unit test).

---

### Pitfall 6: MCP server tool explosion and large binary payloads

**What goes wrong:**
An MCP server that mirrors every CLI verb (extract, pack, validate, preview, per-format variants…) ends up with 20–40 tools; agent tool-selection degrades, context fills with schemas, and agents call the wrong tool or hallucinate arguments. Separately, tools returning GLB/KTX2/PNG data inline as base64 blow up context windows; `map.json` at metro size (nodes + roads + buildings arrays) can be tens/hundreds of KB of text if returned wholesale.

**Why it happens:** 1:1 mapping from CLI commands to MCP tools; no thought about what the *model* needs vs what a *human* needs.

**How to avoid:**
1. Keep MCP surface small (≈6–10 coarse tools: e.g. `read_map`, `write_map`, `validate_assets`, `place_landmark`, `export_preview`, `run_boot_check`); everything else stays CLI-only.
2. Return summaries + file paths, never binaries: "wrote kit piece bld_klcc (2.1 MB) → path; checksum X". Screenshots via file path reference, not inline base64.
3. For big JSON, return excerpts (first N entries + counts) with an offset/limit param.
4. Server stateless: every tool call takes explicit paths; no "current map" session state (breaks across clients).

**Warning signs:** Agents repeatedly call wrong tools; context bloat after one call; tool schemas exceed ~30% of agent budget.

**Phase to address:** MCP server phase (tool-surface review as success criterion).

---

### Pitfall 7: MCP stdio servers corrupted by stdout logging

**What goes wrong:**
Node MCP server prints a banner or `console.log` debug line → JSON-RPC stream on stdout is corrupted → client shows "server disconnected" or tools fail silently. MCP official docs (fetched 2026-11-24, modelcontextprotocol.io/docs/develop/build-server) explicitly warn: never write to stdout for STDIO servers; log to stderr only.

**Why it happens:** Node default `console.log` → stdout; convenient debug prints during CLI reuse.

**How to avoid:** All diagnostics via `console.error`/stderr or a file log; CLI (non-MCP mode) may print to stdout, so gate logging by transport mode.

**Warning signs:** Intermittent disconnects that correlate with verbose operations.

**Phase to address:** MCP server phase (lint rule / code review checklist).

---

### Pitfall 8: PWA service worker / installed-PWA cache masks mods — "the game didn't change"

**What goes wrong:**
After editing map.json/kit.glb, the game still shows the old map. The browser (especially if the live site was ever installed as a PWA — `manifest.webmanifest` exists in the capture) serves cached/registered service-worker content from the live origin or HTTP disk cache instead of the freshly-modified local files. `tools/serve.mjs` already sends `Cache-Control: no-store` (server side is safe), but the browser side isn't.

**Why it happens:** Same-origin semantics, SW persistence across sessions, HTTP cache heuristics.

**How to avoid:**
1. Always verify in a **fresh Playwright context/incognito profile** (existing `tools/verify-boot.js` flow) — never a daily-driver browser.
2. Never serve the offline copy at `threejspunk.com` or set a matching origin/hostname.
3. Add an explicit "clear site data / unregister SW" step to INSTALL.md; capture's `index.html` contains no service-worker registration visible at a grep (no `serviceWorker`/`sw.js` matches in the captured file — so the risk is browser-side PWA/cache from the *live* site, not the capture itself).
4. Verification harness should assert a mod marker (e.g., landmark count from a probe of network responses) rather than only "game booted".

**Warning signs:** Mods absent after rebuild; old bundle served; network panel shows requests not hitting local server.

**Phase to address:** Every verification phase; bake fresh-profile launch into the boot-check harness.

---

### Pitfall 9: Verification blind spot — WebGPU-only, and Playwright/CDP + user-data-dir conflicts

**What goes wrong:**
(a) The game hard-requires WebGPU (CONCERNS C9; `LINK FAILED` on non-WebGPU Chromium/Firefox) — a "verification" run on the wrong browser fails for environmental reasons and masks real mod bugs. (b) `connectOverCDP` to a browser *launched by Playwright itself* is unsupported/broken; and reusing a `--user-data-dir` while the profile is already open causes `ProcessSingleton` "profile is already in use" errors or attaches to a stale page — verification silently tests the wrong instance.

**Why it happens:** CDP attach assumes an externally-launched browser (the current `verify-boot.js` pattern: user starts Chrome with `--remote-debugging-port=9222`); mixing launch styles breaks the invariant.

**How to avoid:**
1. Keep the established pattern: dedicated launch command with its own fresh `--user-data-dir=<temp>` + `--remote-debugging-port`, then `connectOverCDP`. Never attach Playwright to a profile also used interactively.
2. Preflight check in harness: `navigator.gpu` present before interpreting failure; report "WebGPU unsupported" distinctly from "map failed to load".
3. Pin the browser build used for verification (currently Chrome 157 verified) and record it in test output.

**Warning signs:** Verification passes/fails only on one machine; profile-lock errors in logs; `LINK FAILED` in a new environment.

**Phase to address:** Verification phase 0 (harness hardening) and every map phase's end-to-end check.

---

### Pitfall 10: Hashed-asset drift and silent capture mutation

**What goes wrong:**
A tool overwrites `captures/live/maps/metro/map.json` or renames a hashed chunk "temporarily"; there is no git history (CONCERNS C4) so the pristine capture is unrecoverable except by full re-download. Also: any future live-site rebuild changes all hashed names, and bundle-derived RE knowledge silently goes stale (CONCERNS C5).

**Why it happens:** Convenient in-place edits; no checksum manifest; no VCS.

**How to avoid:**
1. Git init first; commit pristine capture (or at minimum a SHA-256 manifest of all 332 files) before any tool writes anything.
2. Tools write mods to a separate mod directory; a serve step overlays mods onto the pristine capture at request time (path-based interception, per CONCERNS C2 mitigation) — capture tree stays byte-identical.
3. Docs record minified symbol names + offsets alongside meaning so a rebuild diff re-anchors knowledge (diff-bundles.js pattern already exists).

**Warning signs:** `git status` noise inside captures/; checksum mismatches; "it worked yesterday".

**Phase to address:** Phase 0 (repo hygiene) — prerequisite to everything.

---

## Technical Debt Patterns

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Hand-editing map.json without a schema/validator | Fast first experiment | Every later map is buggy; loaders silently ignore fields | Never — schema comes first |
| Editing kit.glb in place instead of separate landmark assets | Avoids discovering landmarks loader path | Colliders/LODs desync; capture mutated | Only after round-trip tooling proves safe |
| Hex-editing / patching the minified bundle for one feature | Unblocks a wall quickly | Breaks on every rebuild; violates PROJECT.md constraint | Never (project decision) |
| One giant "do everything" MCP tool with a JSON blob arg | Fewer tools to write | Agent misuses; weak validation; poor errors | Never |
| Copying metro map.json and editing numbers for Ampang | Quick start | Three-bounds/`scale`/`image` inconsistency bugs (Pitfall 5) | Only via generator script, not by hand |
| Skipping offline decoder validation of new KTX2/GLB | Faster iteration | Full boot cycle to discover every decode bug | MVP only |

## Integration Gotchas

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| Blender glTF exporter | Trusting defaults (Z-up handled but unit scale, Non-Color, transforms forgotten) | Checklist: meters/+Y, apply transforms, sRGB vs Non-Color per map |
| Draco in Blender export | Different Draco version/settings than pinned decoder | Match compression settings; validate against captured decoder offline |
| KTX2 (toktx / Compressonator) | ETC1S/UASTC mismatch, missing mips, wrong sRGB flag | Clone settings from plaster_color/normal/orm triples; decode-test offline |
| Playwright + CDP | Launching browser via Playwright *and* attaching over CDP; reusing live profile | External launch, temp user-data-dir, fixed debug port |
| MCP stdio | `console.log` to stdout; returning binaries inline | stderr logging only; return paths + summaries |
| PWA/browser cache | Testing in a browser that visited the live site | Fresh profile/incognito; never reuse live origin |

## Performance Traps

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Too many unique landmark meshes (no instancing) | FPS collapse on WebGPU, long compile/shader-link stalls | Reuse kit pieces + `landmarks.assets` indices; budget draw calls like metro does | > a few hundred unique draws |
| Over-detailed landmark geometry (KLCC towers at Blender viewport detail) | 27k-tris level is metro's LOD0 for buildings (kit.json bld_00 tris: 27680); landmarks often get authored 10× denser | Match kit.json tri budgets per LOD tier; author `_lod1/_lod2` variants | First in-game drive |
| 4K un-compressed textures on landmarks | VRAM blowup, slow transcode, decode timeouts | KTX2 at metro texture sizes; check `texture.size: 2048` convention | Immediate |
| Oversized map.json (nodes/roads beyond world bounds) | Slow world-gen, physics hitching, minimap misalignment | Keep bounds/`scale:4` consistent; generate textures from data | At authoring time |

## Security Mistakes

| Mistake | Risk | Prevention |
|---------|------|------------|
| Publishing mods or extracted assets publicly | Legal exposure — captured bundle/assets are third-party copyrighted work (CONCERNS C1) | Private-use banner in all tooling outputs; no public repo of captures |
| MCP server exposing arbitrary filesystem write | Tool call overwrites/deletes capture files | Restrict tools to a mods directory; capture tree read-only |
| Serving offline capture beyond localhost | Public redistribution of copyrighted build | Bind serve.mjs to 127.0.0.1 |

## UX Pitfalls

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Verification screenshots without markers | Can't tell modded vs pristine build | Overlay HUD stamp (map name/hash) in verification screenshots |
| CLI errors that just say "validation failed" | Agent loops retrying blind | Errors cite field, index, expected vs actual (schema-aware messages) |
| No visual diff of map changes | Regressions unnoticed until in-game | Top-down minimap render of map.json before/after in tooling |

## "Looks Done But Isn't" Checklist

- [ ] **Map mod:** loads but landmarks all at origin → placements stride/units wrong (Pitfall 1)
- [ ] **Landmark model:** visible but no collision → `hull` in kit.json not regenerated (Pitfall 2)
- [ ] **New textures:** decode but shimmer/dark → mips or sRGB flag wrong (Pitfall 3)
- [ ] **Blender export:** "works in Blender" but 100× off in game → unit scale not 1.0 (Pitfall 4)
- [ ] **Minimap:** renders but GPS wrong → minimap.bounds vs world bounds mismatch (Pitfall 5)
- [ ] **MCP server:** works in Inspector, fails in client → stdout logging (Pitfall 7)
- [ ] **Verification pass:** game boots but old map → stale cache/PWA profile (Pitfall 8)
- [ ] **Docs:** engine doc valid today, wrong next rebuild → hashed names recorded without semantics (Pitfall 10)

## Recovery Strategies

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Corrupted/overwritten capture file | LOW (with manifest) / HIGH (without) | Restore from git or re-download; verify SHA-256 manifest |
| Wrong map.json schema guess | LOW | Re-derive from bundle loader; fix schema; regenerate |
| Broken kit.glb re-export | MEDIUM | Re-export from source .blend with node-name/LOD checklist; diff GLB JSON chunk vs pristine |
| KTX2 decode failure in-game | LOW | Re-encode matching plaster-triple settings; offline decode test |
| MCP stdout corruption | LOW | Move logging to stderr; regression-test with Inspector |
| Stale-cache false verification | LOW | Fresh profile; clear site data; rerun harness |

## Pitfall-to-Phase Mapping

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| 1. map.json schema guessing | Format RE / schema phase | Byte-identical round-trip of metro/map.json |
| 2. kit.glb coupling | Blender pipeline phase | Round-trip kit.glb; game boots unchanged |
| 3. KTX2 conventions | Asset pipeline phase | Offline decode with pinned transcoder |
| 4. Blender units/axis/colorspace | Blender pipeline phase | Unit cube at known coords visible in-game |
| 5. minimap/landuse bounds | Map generation phase | In-game GPS vs world position check |
| 6/7. MCP tool surface + stdout | MCP server phase | Inspector tool-count ≤ 10; stdio session stable |
| 8/9. Cache + WebGPU + CDP harness | Verification harness phase | Fresh-profile boot test asserts mod marker present |
| 10. Capture mutation / drift | Phase 0 repo hygiene | SHA-256 manifest diff clean after each phase |

## Sources

- Local evidence (HIGH confidence): `captures/live/maps/metro/map.json` (full key dump + landmarks/placements/buildings samples), `captures/live/models/game/city/kit.json` (palette/buildings/lods), `captures/live/assets/` (Draco/Basis decoder set), `captures/live/` tree (plaster KTX2 triple, manifest.webmanifest; `index.html` grep found no service-worker registration), `.planning/codebase/CONCERNS.md` C2/C4/C5/C6/C9, `.planning/codebase/TESTING.md` (verify-boot CDP pattern, gaps table)
- glTF 2.0 spec (fetched 2026-11-24): https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html — +Y up, meters, sRGB base-color vs linear metallic-rough/normal, extensionsRequired refusal semantics
- MCP docs (fetched 2026-11-24): https://modelcontextprotocol.io/docs/develop/build-server — stdio stdout corruption warning, transport/state guidance
- Blender glTF exporter manual: https://docs.blender.org/manual/en/latest/addons/import_export/scene_gltf2.html — URL returned 404 during research (page layout changed); conventions cross-checked against glTF spec instead (MEDIUM confidence, standard documented behavior)
- Tool-count/payload guidance for MCP (tool-explosion numbers) — general practitioner knowledge, UNVERIFIED against a specific citation; treat thresholds (≤10 tools) as heuristic
- Internal docs: REPORT.md, INSTALL.md (boot checklist, `LINK FAILED` troubleshooting)

---
*Pitfalls research for: Threejs-Punk Drive modding (map/asset/MCP/verification)*
*Researched: 2026-11-24*
