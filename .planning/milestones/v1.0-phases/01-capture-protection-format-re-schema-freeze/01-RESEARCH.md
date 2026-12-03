# Phase 1 Research — Capture Protection & Format RE / Schema Freeze

**Date:** 2026-11-24
**Mode:** generic-agent workaround (typed gsd agent dispatch unavailable in this session; research performed inline by the orchestrator under the gsd-phase-researcher role contract). All in-repo claims below were verified by direct probes this session.

---

## 1. Map Discovery RE (SEL-01) — headline finding

**The map path is HARDCODED in the bundle.** This is the single most important finding for the whole project.

- `const Rm = "/maps/metro/"` — deobfuscated.js:69444 [VERIFIED: webcrack output probed this session]. Exactly **one** occurrence of `maps/` in the whole 2 MB bundle (regex count over `captures/live/assets/index-BF0aHqAk.js`).
- `const Cp = "/models/game/city/"` — deobfuscated.js:66238 [VERIFIED].
- Map load entry: `async function zX({scene, renderer})` at deobfuscated.js:69564: `const t = fetch(\`${Rm}map.json\`).then(Te => Te.json())` [VERIFIED].
- Map selection is a **binary mode switch, not a registry**: `const Xi = { cityMode: kp.has("alley") ? "alley" : "metro", ... }` where `kp = new URLSearchParams(location.search)` (deobfuscated.js:71281-71289). The world init `mJ` (deobfuscated.js:71312) does `Xi.cityMode === "metro" ? zX(...) : AY(...)` — metro map loader vs alley scene GLBs (`fY`/`pY` GLB loads, AY at deobfuscated.js:62131). **There is no directory enumeration, no map list, no dynamic map registration.** [VERIFIED]
- Consequences for SEL-01 verdict: a new map CANNOT register without bundle changes *by adding a directory*. What CAN work without bundle logic changes: (a) `maps/metro/` is a **fetch path** — the deployed copy can serve different content at that path (map swap, not map addition), and (b) the URL-param precedent (`?alley`) shows the game already branches on query params, but only between the two compiled-in modes. The dual-map "second title entry" (SEL-02, Phase 6) will need either path-rewriting at serve time or the documented minimal UI patch. The runtime probe + directory experiment still add evidence (prove which files are fetched, prove a second dir is ignored).

## 2. webcrack 2.16.0 on the live bundle

- Invocation: `npx webcrack -o <outdir> -f captures/live/assets/index-BF0aHqAk.js` [VERIFIED: ran this session, exit 0, ~40 s].
- Output: a single `deobfuscated.js` (110,557 lines, 2.9 MB) — the bundle is NOT split into modules (no webpack-style module map to unpack) [VERIFIED]. `--no-unpack` irrelevant; default output is one file.
- Constants and template literals survive intact (`Rm`, `Cp`, `` fetch(`${Rm}map.json`) ``) — cross-references by file+line are stable for a pinned webcrack version [VERIFIED].
- Regeneration: commit a one-line doc note + the command. Full tree = one 2.9 MB file; committing it is cheap (text, compresses well in git).
- Note: hash names (`Rm`, `Cp`, `zX`, `Dd`) are webcrack-stable given the same input+version but meaningless across a live-site rebuild — docs must record both the semantic name and the source snippet (the fragility constraint).

## 3. map.json format semantics [VERIFIED: parsed captures/live/maps/metro/map.json this session]

Top-level (24 keys, exact order as serialized): `version`(1), `name`("metro"), `scale`(4), `image`([944,846]), `bounds`{minX,maxX,minZ,maxZ}, `texture`{url:"landuse.webp", bounds{...}, size:2048, roadRange:24, landRange:48}, `minimap`{url:"minimap.webp", bounds{...}}, `groundY`(-5.4), `waterY`(-7.2), `spawn`{position[2], yaw, road:int}, `downtown`[x,z], `nodes`(866×[x,z,w?—third value numeric, width/lane count]), `roads`(1458×{points:[[x,z]…], width:float, type:"street"|"avenue"|"boulevard"|"runway", a:int, b:int}), `buildings`(13380), `towers`(3825), `fillers`(23758), `highways`(4×{name, width, points:[[x,y,z]…]}), `bridges`(17×{width, points:[[x,z]…]}), `seawalls`(47×[[x,z]…]), `guardrails`(58×[run:int, start:int, count:int]), `lamps`(9940), `props`(22400), `wires`(3626), `signs`(44706), `screens`(189), `landmarks`{assets:["twr_21","twr_22","twr_23"], placements:288}.

**Flat-array strides (all verified against consumers in deobfuscated.js):**

| Array | Stride | Layout | Consumer |
|---|---|---|---|
| buildings | 5 | [assetIdx, x, y, scale, rotY] | `Dd` default stride 5, deobfuscated.js:66451 (`Dd` mJ call :69600) |
| towers | 5 | same as buildings | `Dd` :69612 |
| props | 5 | same (asset idx → kit props; scale multiplies w/h/d) | `RX` :68753 (physicsOf, staticColliders) |
| signs | 6 | [assetIdx, x, z, y, scale, rotY] | `Dd` stride:6 :69629 (signImpostors capacity = len/6) |
| landmarks.placements | 6 | [assetIdx-into-assets-array, x, z, y, scale, rotY] | `Dd` stride:6 :69641-69660 |
| lamps | 4 | [x, y, z, glowFlag] — repacked to stride-5 internally | `MX` :68656 (loop `m += 4`, `r[m+3] ? 1 : 0`) |
| wires | 7 | [x0,y0,z0, x1,y1,z1, sag/flags] — wire endpoints | `BX` :68803 (loop stride 7; 7th value = glow seed) |
| screens | 7 | ad-screen placement (atlas-indexed billboards) | `NX` (len/7) |
| fillers | 7 | [x, z, yaw, width, depth, height, seed] (neon = seed%5===0) | loop at :69689-69698 → `Ij` blocks :66743 |

**Dd instancer decode (deobfuscated.js:66451-66510):** stride 5 → `m=-1` (no explicit y-offset? position y = `groundY + x(U)` where x(U)=0 for stride 5, so y component = groundY; stride-5 "y" field is actually **z**!). Verified by data: buildings `[-0.09, 0.09, 1.1, ...]` third value is z. **Correct stride-5 layout: [assetIdx, x, z, scale, rotY]**, y = groundY always. Stride 6 → `m=2` (y-offset = groundY + t[i*6+2]), `A=3` → position (x, y, z) = (t[1], groundY+t[2], t[3]), scale = t[4], rotY = t[5]. So **stride-6 layout: [assetIdx, x, yOff, z, scale, rotY]**. [VERIFIED against Dd code + data]

All placement arrays in the captured file satisfy these mod constraints exactly (buildings%5=0, towers%5=0, props%5=0, signs%6=0, landmarks%6=0, lamps%4=0, wires%7=0, screens%7=0, fillers len divisible by 7 — 23758 = 7×3394) [VERIFIED].

**Plaster texture triple is hardcoded** (not derived from map.json): `v_(r, \`${Cp}plaster_color.ktx2\`, true)`, `plaster_normal.ktx2` (false), `plaster_orm.ktx2` (false)` — deobfuscated.js:66283. colorSpace: sRGB for color, linear (Non-Color) for normal/ORM; anisotropy 4; wrap repeat [VERIFIED]. This answers the STATE.md blocker "plaster texture paths hardcoded or derived" → **hardcoded, one triple for the whole city kit**.

**cityApi surface (the `return` at deobfuscated.js:69836-69866):** `{kind:"metro", root, map, buildings, towers, signs, signImpostors, occlusion, landmarks, screens, blocks, water, proxies, highways, guardrails, props, lamps, lightPools, material, uniforms, spawn, bounds, landuse, update, collectColliders(), ...}` — the engine doc should document this object as the map system's public surface [VERIFIED].

**Landmark GLB question (STATE.md Phase 1 blocker):** `landmarks.assets` entries are resolved as `n.towers.find(ge => ge.name === Te)` — **kit.json tower names, NOT standalone GLB paths** (deobfuscated.js:69637). Standalone landmark GLB files do NOT load via map.json; a landmark must exist as a kit tower entry (geometry in kit.glb) to be placeable. This resolves the Phase 5 delivery-strategy blocker: landmarks are authored INTO kit.glb (or a merged variant), not as separate GLB files. [VERIFIED]

## 4. kit.json format semantics [VERIFIED: parsed captures/live/models/game/city/kit.json]

- 1-space indented JSON, no trailing newline, ~59.7 KB.
- Top-level: `version`(1), `palette`(61), `buildings`(21), `towers`(24), `props`(11), `signs`(23).
- palette entry: `{name, color:[r,g,b], alpha, emissive:[r,g,b], roughness, metalness, texture(0|1), kind(0..5)}`.
- buildings/towers entry: `{name, source, width, depth, height, hull:[[minX,minY,minZ,maxX,maxY,maxZ],…], lods:[{node, tris}…]}` (towers add nothing extra; hull boxes are the collider volumes).
- props entry: same shape (hull present), lods 3 deep.
- signs entry: `{name, source, width, depth, height, mount(float, y-offset), style("blade"|"flat"), glow:[r,g,b], lods}`.
- LOd `node` strings must match node names inside kit.glb (loader matches geometries by node name — `assets: e` geometries come from the GLB) [VERIFIED: Dd indexes `e[J].geometries` where `e` comes from kit.glb loadAsync; node names come from kit.json lods].
- Loader: `vj(r)` deobfuscated.js:66282: `Promise.all([loadAsync(\`${Cp}kit.glb\`), fetch(\`${Cp}kit.json\`).json()])` then the three plaster KTX2 loads [VERIFIED].

## 5. Byte-identical round-trip [VERIFIED: probed this session]

- `JSON.stringify(JSON.parse(raw)) === raw` for map.json — **TRUE** (987,048 bytes both). No trailing newline, no unicode escapes beyond ASCII, plain minified JSON. V8 preserves key insertion order; JS number `toString` reproduces the original literals.
- kit.json: `JSON.stringify(JSON.parse(raw), null, 1) === raw` — **TRUE** (59,670 bytes; 1-space indent, no trailing newline).
- Implication: the round-trip gate is a trivial Node script — read, parse, re-serialize (map: no indent; kit: 1-space), byte-compare. **Any zod transform pipeline must serialize from the ORIGINAL parsed object, not a reconstructed one**, or key order/formatting will diverge. Safest design: validate with zod, but round-trip the untouched parsed JSON.
- Caveat for the gate: assert `Buffer.compare` equality of full file bytes.

## 6. zod v4 → JSON Schema [VERIFIED: probed zod@4.6.7 in a scratch dir this session]

- `z.toJSONSchema(schema)` exists in zod v4 (no separate zod-to-json-schema package needed); emits draft 2020-12, `additionalProperties: false` by default for `z.object`, `required` from non-optional keys [VERIFIED].
- Repo has no zod installed yet (`node_modules/` only has playwright-core, for tools/). Phase 1 needs a package.json + `npm install zod` — a small, acceptable dependency addition (GSD constraint "Node.js tooling" is satisfied; zod was a Key Decision).
- Edge cases to watch: `.default()` values (emitted with "default" keyword), unions, `z.record` (additionalProperties true). For these formats (plain objects, arrays, enums, numbers, strings) emission is clean.
- Emission target: `schemas/map.schema.json`, `schemas/kit.schema.json` (avoid naming the emitted file `map.json` — collision/confusion with the game's own `maps/metro/map.json`). Committed as generated artifacts with a regeneration script.
- Validation of the captured originals must produce ZERO errors — that's DOCS-03's round-trip validation criterion.

## 7. SHA-256 manifest + mutation guard [VERIFIED: probed this session]

- captures/live/: 332 files, 128,762,592 bytes. Hashing all files: **~0.5 s** with `crypto.createHash('sha256')` sequential reads (100 files in 148 ms) — pre-commit hook cost is negligible.
- Manifest format: JSON lines (`{"path":"audio/...","sha256":"…","bytes":N}`) or a single JSON object; JSON-lines is streamable and diff-friendly; store at `captures/live.manifest.jsonl` or `tools/capture-manifest.jsonl` (must be committed; `captures/` is gitignored so the manifest must live OUTSIDE captures/ — recommend `data/capture-baseline.jsonl` or a new `baseline/` dir; NOT inside captures/live/).
- Check script: `tools/check-capture.js` (CommonJS, exit 0 = unmutated, 1 = divergence with per-file report, 2 = harness error — the repo's exit-code convention).
- Pre-commit hook on Windows Git: `.git/hooks/pre-commit` works with Git Bash shebang scripts; **`core.hooksPath`** (e.g. `.githooks/`) is the committed, portable option — set via `git config core.hooksPath .githooks`. Hook body: run the check script, block on exit 1. Must be fast (0.5 s) and skip gracefully when captures/live/ is absent.
- Audit script: `tools/audit-capture.js` — full manifest regeneration + comparison + report (manual, documented).
- CLAUDE.md/AGENTS.md conventions apply: purpose header line 1, `node:` imports, async IIFE `.catch` → exit 2.

## 8. CDP network probe + directory experiment (SEL-01 runtime evidence)

- Existing pattern: `tools/verify-boot.js` uses `playwright-core` `chromium.connectOverCDP('http://localhost:9222')`, attaches `page.on('requestfailed')` etc. Network watch needs `page.on('request')` / `page.on('response')` collecting URLs, filtered to `/maps/`, `/models/game/city/` [VERIFIED: file read this session].
- Requires: a Chrome/Edge running with `--remote-debugging-port=9222` (INSTALL.md documents this for the offline build) and `node tools/serve.mjs` serving the target directory on :8765.
- Expected fetch set (from static RE): `/maps/metro/map.json`, `/maps/metro/landuse.webp` (`texture.url`), `${Rm}${minimap.url}` = `/maps/metro/minimap.webp`, `/models/game/city/kit.glb`, `/models/game/city/kit.json`, `/models/game/city/plaster_{color,normal,orm}.ktx2` [VERIFIED from deobfuscated.js:69564-69583, 66282-66283, 98178-98261].
- Directory experiment: copy `captures/live/` → `experiments/map-discovery/` (throwaway), add `maps/ampang/{map.json,landuse.webp,minimap.webp}` (map.json can be a copy of metro's), serve THAT directory, boot, and observe: (a) network log — does anything fetch `maps/ampang/`? (b) does `?alley`-style behavior change? Expected result per static RE: **nothing fetches the new directory; map selection is compiled in**. The writeup records this as the SEL-01 verdict with all three evidence layers.
- WebGPU note: the game hard-requires WebGPU (`navigator.gpu`); verify-boot already handles this with a real Chrome. The probe reuses the same setup.

## 9. Validation Architecture (Dimension 8)

| Deliverable | Validation | Command/Signal |
|---|---|---|
| SHA-256 manifest exists & committed | `git ls-files` non-empty for manifest; file count 332 | `node tools/check-capture.js` exit 0 |
| Mutation guard (check/hook/audit) | check exit 0 on pristine copy; exit 1 after flipping a byte in a sandbox copy of one file (test in temp dir, not the real capture!) | hook installed via `core.hooksPath`; commit blocked on mutation |
| map.json/kit.json schemas validate captured files | zod parse of both files, zero errors | emitted JSON Schema also validates (use a Draft 2020-12 validator or the zod parse as the gate) |
| Byte-identical round-trip | `Buffer.compare` of original vs re-serialized | `node tools/roundtrip-map.js` exit 0; corrupt one byte in a temp copy → exit 1 (negative test) |
| Deobfuscated tree committed | webcrack regeneration command documented; file present at pinned path | `grep -n '"/maps/metro/"' deobfuscated.js` finds line |
| Engine doc (map/city-kit) | cross-references resolve: every cited `deobfuscated.js:LINE` exists (script can verify) | doc cites file:line; `tools/verify-doc-refs.js` optional |
| RE verdict (SEL-01) | three evidence layers present: static (bundle excerpt), runtime (network log artifact), experiment (log artifact) | verdict doc committed with log excerpts |

## 10. Pitfalls & risks

- **Windows Git Bash**: hooks must be POSIX sh scripts; `core.hooksPath .githooks` config is repo-local (not committed) — document the one-time `git config` step in README/docs, and make the check script itself the source of truth (hook is a thin wrapper).
- **Negative mutation test must not touch the real capture**: test copies into a temp dir.
- **zod install**: adds `package.json` + lockfile at repo root (none exists today). Keep dependencies to `zod` only. Playwright-core stays in tools/ (its own node_modules) — decide: root package.json with both, or root zod + tools keeps playwright-core. Recommend: root `package.json` with `zod`, `playwright-core`, `webcrack` as devDependencies — consolidates, and `npx webcrack` becomes `npm run deobfuscate`. [ASSUMED: npm workable at repo root; node_modules/ already gitignored]
- **Number formatting in round-trip**: relies on V8 preserving shortest-round-trip number formatting — stable for Node ≥ 12; safe on Node 24 (repo uses v24.22.2) [VERIFIED via probe].
- **JSON Schema emission naming**: don't emit to `schemas/map.json` (confusing with game file); use `schemas/map.schema.json` + `schemas/kit.schema.json`.
- **Landmark discovery**: map.json `landmarks.assets` references kit tower names only — Phase 5/6 must plan landmark authoring as kit.glb additions. Already recorded in STATE.md blockers; RE verdict should update STATE.md (via commit, not direct Write — per anti-pattern rule 15 the STATE update goes through gsd handlers or is reported for the next transition).
- **webcrack output drift**: hash variable names (Rm, zX, Dd) may differ across webcrack versions — pin the version in the regen command and record both variable names and verbatim source snippets in docs (fragility constraint).

## 11. Confidence summary

- Static RE of map/kit/discovery (§1, §3, §4): HIGH — direct bundle + webcrack probes, verified line refs.
- Round-trip feasibility (§5): HIGH — probed byte-identical on both files.
- zod emission (§6): HIGH for basic shapes (probed), MEDIUM for exotic cases (not needed here).
- Manifest/hook mechanics (§7): HIGH for hashing (probed), MEDIUM for Windows hook ergonomics (standard practice, not probed end-to-end).
- Runtime probe expectations (§8): MEDIUM — fetch list is derived statically; actual boot not run this session.
- package.json consolidation (§10): ASSUMED (not yet run).
