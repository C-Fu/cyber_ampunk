# Phase 16: Generator Roads, Spawn & Three-World Routing - Research

**Researched:** 2026-12-07
**Domain:** Guarded overlay `Rm` splice + single-sourced world allowlist + parameterized `generate-world` verb (road graph, landuse paint, spawn) from the active PBF pin, proven by CDP boot/walk/drive
**Confidence:** HIGH

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

#### Routing Spike, Splice Tooling & Build Shape
- Spike first: Plan 01 Task 1 measures the actual `Rm` string in the shipped overlay bundle that `builds/ampang` deploys — settling the PITFALLS (frozen) vs ARCHITECTURE (existing ternary) discrepancy on disk — counts the splice anchor, and records a go/no-go with numeric exit criteria in the phase file before generator design locks.
- Splice tooling: new `tools/patch-worlds.js` following the D-16 pattern exactly (`tools/patch-train-animator.js` precedent): unique anchor counted before write, `node --check` before write, `--check`/`--revert` modes, before/after hashes recorded; overlay entry only, `captures/live/` never touched.
- Title shell: third card/button on the existing shell, display **PUTRAJAYA_TEST**, internal id `putrajaya_test` in every machine-facing slot (`?map=`, directory, `map.json.name`, `data-world`), ordered METRO → AMPUNK → PUTRAJAYA_TEST, same pick/boot wiring as the existing two.
- Build shape (Shape B): the splice lives in the overlay source so every overlay deploy routes three worlds; `toolkit deploy --map putrajaya_test` produces `builds/putrajaya_test` carrying all three map trees; a `builds/ampang` redeploy differs only by the splice (its gate rows stay green, proven in-phase); pristine `builds/metro` is explicitly not promised the new world.

#### Roads Graph, Landuse Paint & Spawn
- Graph emission: centrelines split at snapped intersection nodes (tolerance locked in plan from Phase 14 geo practice); `oneway` kept as directed edges; tunnels excluded from graph AND paint with counts + spawn-connectivity check; bridges paint OVER the water carve so decks stay solid; roundabouts keep dense ring points, no island collider, spawn never on them.
- Raster + bounds: parameterised `generate-minimap.js` (opts object; Ampang extras — water polys handled as data, park/landmark aprons — opt-in) with Ampang output byte-stable (hash-checked); road paint + junction discs at 2048² using Phase 14 locked widths; `texture.bounds` SQUARE (±1200 both axes, computed from the same transform as placements — the research-proven shear trap if copied non-square from Ampang) while world bounds stay rectangular 2400×2000; minimap regenerated from the same graph.
- Spawn: deterministic geometric pick — drivable segment wholly inside bbox, length ≥60 m, straightness sampled, land-side (outside water polygons), never bridge/roundabout/tunnel, heading respects `oneway`; chosen osm_id + coordinates recorded in generation output; spawn-to-road distance ≈0 measured by the phase check. Names are never consulted (<50% correct in audit).
- In-phase proof: roads-first empty-lot world proven drivable in this phase — deploy `builds/putrajaya_test`, boot/walk/drive via the existing CDP verify harness (real spawn, drive along roads incl. a bridge deck staying solid). Full gate rows + perf ceilings are Phase 18.

#### Generator Verb, Determinism & Checks
- Generator: `toolkit` verb `generate-world --center <lat,lon> --bbox <w×h> --out <dir>` (defaults from the active pin), no Putrajaya constants in the pipeline core, no geocoder; outputs validate against existing `tools/schemas/map-schema.js` unchanged; deploy via existing `toolkit deploy` extended with the new world.
- Determinism: byte-stable world files — sorted keys/arrays, fixed 7dp rounding from the geo module, deterministic PNG encoder already in tree, no timestamps/RNG inside `map.json`/rasters (provenance in sidecar records); re-run SHA-256 asserted in-phase.
- Phase check: new `tools/check-putrajaya-world.js` — schema+bounds validation, determinism re-run hash, square-`texture.bounds` assert, spawn distance≈0 recompute, tunnel/bridge/clip counts vs census. Phase 17 extends it for fillers; Phase 18 gate rows are separate.
- Allowlist: one JS definition (planner-locked home, e.g. `toolkit/lib/worlds.js`) consumed by serve, serve-contract, deploy, verify; the static shell card is hand-added in the overlay HTML and asserted by check (card + `data-world` present) — no runtime HTML generation, no churn to title-first boot.

### OpenCode's Discretion
- Exact snap tolerance value, spawn-candidate scoring order among qualifying segments, rasteriser opts field names, worlds-module filename, check-script internal organisation — standard approaches against the locked rules above.

### Deferred Ideas (OUT OF SCOPE)
- Buildings/fillers + clearance checker + second-bbox smoke — Phase 17 (GEN-05..07).
- Three-world gate rows, parity assertion, reproducibility row, per-adapter perf — Phase 18 (GATE-01..07).
- Pristine `builds/metro` carrying putrajaya_test — permanently out (Shape B record); missions/content for the new world — future milestone.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| GEN-01 | Parameterized `generate-world --center/--bbox/--out` verb, deterministic, no Putrajaya constants in core, no geocoder | §Architecture Patterns (verb + graph module design, `--from-pin` seam); pin manifest carries origin/bboxM so core reads params from data, not literals |
| GEN-02 | Emitted `putrajaya_test` world (map.json, landuse, minimap) validates against existing map schema unchanged, byte-stable SHA-256 | §Standard Stack + §Validation Architecture (zod parse in verb + check; determinism re-run hash) |
| GEN-03 | `map.roads` graph + same centrelines painted in landuse with junction discs; bridges paint over water carve; tunnels dropped+counted with spawn-connectivity; `texture.bounds` square from same transform | §Q3 graph measurements (1470 nodes / ~1840 edges at tol ≤2 m, 29 grade-separated crossings, 0 same-layer crossings), §Q4 paint order |
| GEN-04 | Deterministic spawn on a real drivable road (length/straightness/land-side/inside-bbox, oneway heading, never bridge/roundabout), chosen way recorded, spawn-to-road ≈0 measured | §Q5 spawn algorithm run on the real pin: winner osm_id 23844459, mid [-337.84, 169.23], yaw -0.3289 |
| GEN-08 | Parameterising the rasteriser leaves Ampang output byte-stable (existing hashes + minimap/landmark checks green) | §Q4 measured Ampang hashes + default-opts re-render equality design |
| ROUTE-01 | Pick PUTRAJAYA_TEST from the same shell, boot `?map=putrajaya_test` in the one build, all machine slots read `putrajaya_test`, via guarded overlay `Rm` splice; pristine `builds/metro` not promised the world | §Q1 routing spike verdict (GO, exact NEW_RM text, node --check proven), §Q6 deploy assembly |
| ROUTE-02 | World allowlist (`metro`, `ampang`, `putrajaya_test`) single-sourced across serve, serve-contract, deploy, verify, shell | §Q2 consumer inventory (7 touchpoints + shell) and `toolkit/lib/worlds.js` design |
| ROUTE-03 | `captures/live/` byte-pristine (333/333) after splice tooling; reverting routing splice restores overlay entry byte-identically (recorded hashes) | §Q1 patch-worlds design (round-trip hash equality), §Validation Architecture |
</phase_requirements>

## Summary

**The routing spike is GO — measure it once in Plan 01 Task 1 and move on.** The shipped overlay entry that `builds/ampang` deploys (`mods/ampang/overlay/assets/index-BF0aHqAk.js`, byte-identical in `builds/ampang/assets/`, SHA-256 `7fd63c2c…977ad7`, 2,038,040 bytes) already carries the ampang/metro ternary from `tools/patch-dual-buttons.js` [VERIFIED: sha256 + string counts on disk, this research]. ARCHITECTURE's reading was right for the deployed bundle; PITFALLS' "frozen" reading came from the **orphan root copy** `mods/ampang/overlay/index-BF0aHqAk.js` (2,028,933 bytes, `const Rm="/maps/metro/"`), which is never deployed (`data-entry` pins `/assets/index-BF0aHqAk.js`; `patch-train-animator.js` header explicitly warns the orphan is never patched). The full anchor occurs **exactly once**, and the generalised three-world splice below was applied to a temp copy during research, passed `node --check`, and preserved metro/ampang/no-`location` behaviour bit-for-bit in a semantics table. Shape B is therefore mechanical, not exploratory.

**The pin's road network is clean PBF topology, which makes graph emission simpler than feared.** Measured on the active pin (`2026-12-06T150400Z__pbf`): 1,442 road features (all MultiLineString; `subclass` is null on every feature, so `*_link` handling is a no-op here), 1,197 drivable by the locked `WIDTH_TABLE` class set, 28 bridge features (17 drivable parts), 6 tunnel features (**0 drivable** — all cycleway/footway, so tunnel exclusion is vacuous for the graph but still counted), 25 closed-ring parts, and only **29 proper mid-segment crossings — every one layer-0 × layer-1 bridge grade-separations**. There are **zero same-layer interior crossings**, so intersections are endpoint coincidences (1,421 of 2,404 endpoints exactly match another way's endpoint) plus endpoint-on-segment T-touches. A prototype graph builder at snap tol 0.05–3 m gives a stable envelope: ~1,470 nodes, ~1,835–1,847 edges, largest component ~1,276 nodes (31–37 components, fragments are bbox-edge clips). The locked spawn algorithm (below) run against the real pin picks **osm_id 23844459** (primary, one-way boulevard carriageway), arc-midpoint **[-337.84, 169.23]**, yaw **-0.3289**, on an 803.4 m edge with straightness 0.9988 — with the opposite carriageway (osm 124415075, 728.9 m) as runner-up, so the winner is robust.

**One build-assembly trap needs planner attention:** `mods/ampang/overlay/maps/metro/` is currently an *Ampang clone* (byte-identical to `maps/ampang/`, `name:"ampang"`), which is how the ampang-base build's metro tree works today. `builds/putrajaya_test` must therefore source its `maps/metro/` tree from the **pristine capture**, not from the overlay, or METRO would boot Ampang content. The recommended deploy assembly (§Q6) does exactly that; `builds/metro` (pristine) is untouched.

**Primary recommendation:** Execute in this order — (1) routing spike record + `patch-worlds.js` + `worlds.js` single-sourcing + shell card (UI-SPEC clone), (2) parameterise `generate-minimap.js` behind default-legacy opts and prove Ampang hash equality, (3) `generate-world` verb (graph + paint + spawn) emitted from the active pin, (4) `deploy --map putrajaya_test` three-tree assembly + still capture, (5) `check-putrajaya-world.js` + CDP boot/walk/drive proof. No new npm dependencies.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| World routing decision (`?map=` → `/maps/<w>/`) | Game bundle (overlay splice) | Static shell (sets `?map=`) | `Rm` is evaluated once at bundle module-eval; the shell only writes the URL. Serve is stateless path-only and must stay out of routing. |
| World allowlist | Tooling (`toolkit/lib/worlds.js`) | Static shell literal (asserted equal) | Serve/deploy/verify are Node — one `require`. The shell is static HTML with no build step, so its literal is hand-written and equality-asserted by check (CONTEXT lock: no runtime HTML generation). |
| Road graph emission | Generator verb (`toolkit/lib/generate-world.js`) | Geo module (`toolkit/lib/geo/*`) | Graph math lives with the other locked geo constants; the verb is a thin CLI wrapper like `bake-extract`. |
| Landuse/minimap paint | Rasteriser (`tools/generate-minimap.js`, parameterised) | Bundle shader/heightfield (consumes) | The bundle derives both visuals and physics from the same PNG channels; the rasteriser is the only writer. |
| Spawn pick | Generator (shared `pickSpawn` export) | Phase check (recompute via same export) | Single implementation imported by both emitter and checker prevents drift; the check additionally recomputes segment distance from `map.json` alone. |
| Deploy assembly | `toolkit/lib/deploy.js` | Capture tree (read-only source) | Deploy is the only writer of `builds/*`; capture stays pristine. |
| Title still | Overlay source (`mods/ampang/overlay/title/`) | Deploy copy (overlay wholesale) | Sibling stills ship the same way; deploy already copies `title/` via overlay rest. |
| Proof (boot/walk/drive) | Toolkit verify harness (CDP, loopback) | Phase check script (offline assertions) | In-game claims need the real Chrome/WebGPU boot; paint-solidity and spawn claims are stronger offline. |

## Standard Stack

No new libraries. Everything below is already in the tree and version-pinned by use.

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Node.js (tooling runtime) | v26.13.1 on this machine [VERIFIED: `node --version`] | All generators, checks, toolkit verbs | House stack; `node --check` is the splice parse gate |
| `zod` | `^4.6.7` (package.json dependency) | `tools/schemas/map-schema.js` validation, unchanged | Existing single source for the map contract; generator and check both parse with it |
| `sharp` | 0.35.5 present in `node_modules` but **undeclared** [VERIFIED: `node_modules/sharp/package.json`; `npm ls sharp` empty] | Landuse 0.8px blur in `generate-minimap.js`; still WebP encode | Already load-bearing for Ampang byte-stability. **Planner action:** declare it (`devDependencies`, pin 0.35.5) so a fresh clone works — see Assumptions A3 |
| `playwright-core` | `^1.65.1` devDep | CDP verify scenarios + still capture | Existing harness; connectOverCDP to system Chrome, no bundled browser |

### Supporting (existing modules, reused as-is)

| Module | Purpose in this phase |
|--------|-----------------------|
| `toolkit/lib/geo/project.js` | `toGame(lon,lat,origin)` — the ONLY lng/lat→game transform (`EARTH_R=6371008.8`, `x=+east`, `z=-north`) |
| `toolkit/lib/geo/widths.js` | Locked `WIDTH_TABLE` (motorway 20/boulevard … service 4/street) + `widthForClass` (`*_link` → parent) |
| `toolkit/lib/geo/clip.js` | Already applied at bake; generator consumes clipped pin features (no re-clip needed) |
| `tools/generate-minimap.js` | Rasteriser being parameterised; PNG encoder + stroke/dot primitives reused |
| `toolkit/lib/verify.js` | boot/walk/drive/title/select scenarios, loopback serve + Chrome spawn |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Repeated-ternary `NEW_RM` (§Q1) | IIFE form reading `?map=` once | Shorter, but introduces a new scope/shape into the minified bundle and diverges from the existing repeated-parse style already present 3× in the bundle. Rejected: mechanical minimal diff wins for a guarded splice. |
| `worlds.js` require in shell | Serve-time HTML injection of the allowlist | Would make the shell literal truly single-sourced, but adds a pre-pick fetch/transform to the title-first path and breaks the static-shell contract. Rejected per CONTEXT ("no runtime HTML generation"); equality is asserted by check instead. |
| Game-camera still capture | Phase 15 viewer screenshot | Viewer shot is easier (MapLibre page) but shows the *viewer*, not the game; sibling stills are game shots. Game capture recommended (§Q6), viewer shot acceptable fallback per UI-SPEC Asset Bindings. |

**Installation:** none. (One-line `package.json` declaration for already-installed `sharp` is a planner decision, not an install step in Phase 16 execution if offline.)

## Architecture Patterns

### System Architecture Diagram

```
Player/tooling entry
  │
  ├─► Title shell (static HTML, overlay) ── click ENTER PUTRAJAYA_TEST
  │     └─► history.replaceState('/?map=putrajaya_test&nointro') ──► importOnce()
  │                                                              │
  ├─► Direct URL ?map=putrajaya_test&nointro ────────────────────┤
  │                                                              ▼
  │                                            Bundle module-eval: Rm (SPLICED)
  │                                            putrajaya_test → /maps/putrajaya_test/
  │                                            ampang         → /maps/ampang/
  │                                            else           → /maps/metro/
  │                                                              │
  │                    toolkit serve (stateless path→file; WORLDS whitelist on documents only)
  │                                                              │
  │                    builds/putrajaya_test/maps/<world>/{map.json,landuse.png,minimap.png}
  │                                                              │
  │                    Bundle loaders: map.json graph ─► OX nearest-road pose (spawn/GPS)
  │                                    landuse.png ────► rX ground shader + boe heightfield
  │                                                              │
  └─► toolkit generate-world ── reads active pin features.geojson + geo module
        ├─► graph builder (split at snapped nodes) ─► map.json {nodes[], roads[], spawn}
        ├─► pickSpawn (shared export) ──────────────► map.spawn {position, yaw, road}
        └─► generate-minimap.render(map, out, opts) ► landuse.png + minimap.png
```

### Recommended Project Structure

```
toolkit/lib/
├── worlds.js            # NEW: single-sourced WORLDS/WORLDS_SET/isWorld
├── generate-world.js    # NEW: graph + spawn + verb logic (exports buildGraph/pickSpawn for check reuse)
├── geo/                 # Phase 14 (unchanged): project/widths/heights/clip/validity
├── serve.js             # MODIFIED: import worlds; VIEWER_MOUNTS untouched
├── serve-contract.js    # MODIFIED: import worlds; present-worlds isolation loop
├── deploy.js            # MODIFIED: import worlds; deployThreeWorld (--map putrajaya_test)
├── verify.js            # MODIFIED: import worlds; generalised button/other-world markers
└── index.js             # MODIFIED: generate-world verb registration + usage strings

tools/
├── patch-worlds.js                  # NEW: guarded Rm splice (D-16 pattern)
├── check-putrajaya-world.js         # NEW: phase check (schema/determinism/spawn/counts/shell/splice)
├── capture-putrajaya-still.js       # NEW: game-shot still capture (or fold into a plan task using verify screenshots)
├── generate-minimap.js              # MODIFIED: render(map, outDir, opts) — defaults = legacy Ampang
├── check-title-layout.js            # MODIFIED: worlds import + PUTRAJAYA_TEST copy/layout assertions (UI-SPEC backstops)
└── schemas/map-schema.js            # UNCHANGED (locked)

mods/
├── ampang/overlay/
│   ├── index.html                   # MODIFIED: 3rd card + WORLDS literal + flex thirds + tagline
│   ├── assets/index-BF0aHqAk.js     # SPLICED via patch-worlds.js (overlay entry only)
│   └── title/putrajaya_test-still.webp   # NEW (1280×720)
└── putrajaya_test/
    ├── extract/                     # Phase 14 pin (unchanged)
    └── overlay/
        ├── generation-record.json   # NEW sidecar (provenance + hashes + spawn record)
        └── maps/putrajaya_test/     # NEW generated tree {map.json, landuse.png, minimap.png}
```

### Pattern 1: Guarded splice (tools/patch-worlds.js) — copy patch-train-animator.js shape exactly

**What:** Counted anchor, idempotence mark, `node --check` on a temp file before any write, `--check`/`--revert` modes, JSON verdicts, exit codes 0/1/2, optional `--bundle <path>` test seam defaulting to the overlay entry.
**When:** Always, for any bundle text change. Never edit the bundle by hand.
**Measured splice text (Q1):**

```js
// OLD (count == 1 in mods/ampang/overlay/assets/index-BF0aHqAk.js, 136 chars):
const Rm=(typeof location!=="undefined"&&new URLSearchParams(location.search).get("map")==="ampang")?"/maps/ampang/":"/maps/metro/",cB=2
// NEW (260 chars, delta +124; semantics verified for ampang/metro/foo/empty/no-location):
const Rm=(typeof location!=="undefined"&&new URLSearchParams(location.search).get("map")==="putrajaya_test")?"/maps/putrajaya_test/":(typeof location!=="undefined"&&new URLSearchParams(location.search).get("map")==="ampang")?"/maps/ampang/":"/maps/metro/",cB=2
```

MARK = `/maps/putrajaya_test/` (0 before, 1 after). Anchor must be the **full OLD string** — the substring `get("map")==="ampang"` occurs 3× in the bundle (other dual-buttons code) and is not unique.

### Pattern 2: Single-sourced allowlist (toolkit/lib/worlds.js)

```js
// toolkit/lib/worlds.js — the ONLY world list in tooling code.
const WORLDS = Object.freeze(['metro', 'ampang', 'putrajaya_test']);
const WORLDS_SET = new Set(WORLDS);
const isWorld = (w) => WORLDS_SET.has(w);
module.exports = { WORLDS, WORLDS_SET, isWorld };
```

Consumers `require('./worlds.js')` (toolkit/lib) or `require('../toolkit/lib/worlds.js')` (tools/). The static shell keeps its own literal; `check-putrajaya-world.js` parses it and asserts set-equality with this module (that's what "single-sourced" can mean for a no-build-step static page).

### Pattern 3: Graph emission (split-at-nodes, metro/Ampang format)

**What:** Parts sorted by `(osm_id, part index)`; intersection events clustered into nodes; each part split at its breakpoints; one `roads[]` entry per edge between consecutive breakpoints with `points` = nodeA + intermediate shape points + nodeB, `a`/`b` = node indices, `points[0]==nodes[a]`, `points[last]==nodes[b]` (verified invariant on all 1,458 metro roads [VERIFIED: script over captures/live/maps/metro/map.json]).
**Direction:** `points` ordered along the source part; for `oneway=1` that direction is the oneway direction (OSM convention), for `oneway=-1` reverse. Roundabout rings keep part direction (Malaysia circulates clockwise; the ring direction in OSM already encodes it — never flip).
**Node `w`:** mirror Ampang `findOrAddNode`: `width>=14 ? 2 : 1` from the first-seen incident part in deterministic part order.

### Anti-Patterns to Avoid

- **Editing the orphan root bundle** (`mods/ampang/overlay/index-BF0aHqAk.js`): it is not deployed; patching it changes nothing served and breaks the mental model. The deployed entry is `assets/index-BF0aHqAk.js` only.
- **Patching `captures/live/`:** `patch-dual-buttons.js` historically did this and the capture baseline was regenerated around it — do not extend that precedent. `patch-worlds.js` touches the overlay entry only.
- **Copying Ampang's `texture.bounds` values without the squareness reasoning:** Ampang's are ±1200/±1200 *because* its span is 2400 square; the generator must compute `span=max(W,H)` from bbox (see Pitfall 3).
- **Vertex-distance spawn checks:** `check-map-bounds.js` measures distance to road *vertices*; on an 803 m edge with 4 points that metric reads ~200 m for a spawn exactly on the centreline. Spawn distance is point-to-**segment** (bundle `OX` semantics).
- **Wholesale kit replacement / per-world kit:** unchanged from research — fillers default is Phase 17; Phase 16 ships `fillers:[]`, `buildings:[]`, and the shared kit untouched.
- **Adding `'putrajaya_test'` to one allowlist and moving on:** there are seven touchpoints (§Q2); a partial edit yields serve-400 or verify-reject, which is exactly the fail-closed signal — run serve-contract + verify after the worlds change, before generator work.

## Q1. Routing spike — measured verdict (GO)

All values measured on disk in this research session (Node scripts over the actual files):

| File | Bytes | SHA-256 (full in Sources) | `const Rm=` count | Actual `Rm` expression |
|------|-------|---------------------------|-------------------|------------------------|
| `mods/ampang/overlay/assets/index-BF0aHqAk.js` (deployed entry) | 2,038,040 | `7fd63c2c6197d266…` | 1 | `(typeof location!=="undefined"&&new URLSearchParams(location.search).get("map")==="ampang")?"/maps/ampang/":"/maps/metro/"` |
| `builds/ampang/assets/index-BF0aHqAk.js` | 2,038,040 | identical to overlay | 1 | identical (byte-equal) |
| `captures/live/assets/index-BF0aHqAk.js` | 2,036,597 | `cf75b87b217a8650…` | 1 | **same ternary** (dual-buttons patch was applied to the capture historically; `data/capture-baseline.jsonl` records this hash, so `check:capture` 333/333 passes against the *baseline*, not against a vanilla bundle) |
| `builds/metro/assets/index-BF0aHqAk.js` | 2,036,602 | `7a212d465bfe51cb…` | 1 | same ternary + `deployPristine`'s `repairCaptureSplice` (+5 bytes). Note: pristine metro build therefore also routes `?map=ampang` → `/maps/ampang/` (no such tree there → 404 if picked); metro/default unaffected |
| `mods/ampang/overlay/index-BF0aHqAk.js` (**orphan root copy, not deployed**) | 2,028,933 | `53571b9e31724b13…` (baseline) | 1 | `const Rm="/maps/metro/"` — **frozen**. This is the file PITFALLS cited. |

**Discrepancy resolved:** PITFALLS read the orphan root bundle; ARCHITECTURE read the deployed `assets/` bundle. ARCHITECTURE is correct for everything `builds/ampang` serves. Go/no-go exit criteria for Plan 01 Task 1 (record verbatim in the phase file): OLD count == 1 in overlay entry; `node --check` passes on spliced temp copy; semantics table (ampang→ampang, metro/other/empty→metro, no-location→metro, putrajaya_test→putrajaya_test) verified; capture hash unchanged. All four already hold on the temp-copy experiment in this research — Task 1 re-runs them as the recorded gate, then applies for real.

**`patch-dual-buttons.js` vs `patch-train-animator.js` (why the new tool copies the latter):**

| Aspect | patch-dual-buttons.js (origin of current ternary) | patch-train-animator.js (D-16, the pattern to copy) |
|--------|----------------------------------------------------|------------------------------------------------------|
| Anchor safety | `includes()` checks, `String.replace` first match, no counting | `count()` helper; refuses unless anchor == 1 |
| Parse check | none | `parseOk()` writes temp `.mjs`, `node --check` before write |
| Modes | apply-only, always exit 0 | `--check` / `--revert` / apply, exit 1 on refusal, 2 on harness error |
| Idempotence | re-running silently no-ops per hunk | MARK + exact SPLICE count guards; refuses half-patched states |
| Targets | `captures/live/…` **and** overlay (line 65–68) | overlay entry only (named constant) |
| Output | `console.log` prose | single JSON verdict objects; exports internals for tests |

**`patch-worlds.js` design (prescriptive):** clone train-animator structure; `BUNDLE` default `mods/ampang/overlay/assets/index-BF0aHqAk.js` with optional `--bundle <path>` test seam; `OLD_RM`/`NEW_RM` string constants above; `MARK='/maps/putrajaya_test/'`; apply = count OLD==1 && MARK==0 → replace → `node --check` → write, printing `{ok, applied:true, bundle, sha256Before, sha256After, anchor, parses:true}`; check = report `{patched, spliceCount, anchorCount, sha256}`; revert = count NEW==1 → replace NEW→OLD → `node --check` → write (byte-identical restore is then provable by hash equality in the round-trip test). Post-splice entry size = 2,038,164 bytes (2,038,040 + 124) [VERIFIED arithmetic]. Expected post-patch SHA-256 is deterministic — the executor records it from tool output; ROUTE-03's round-trip (apply → revert → hash == recorded pre-patch `7fd63c2c…`) is the proof.

## Q2. Allowlist single-sourcing — every hard-coded list today

Grep-verified inventory (toolkit + tools + shell):

| # | Location | Current form | Change |
|---|----------|--------------|--------|
| 1 | `toolkit/lib/serve.js:223` | `new Set(['metro','ampang'])` (document whitelist, line 361) | `const { WORLDS_SET } = require('./worlds.js')` |
| 2 | `toolkit/lib/deploy.js:23,105` | `WORLDS=['metro','ampang']`; error `(only metro\|ampang)` | import; error derived: `` `only ${WORLDS.join('|')}` `` |
| 3 | `toolkit/lib/verify.js:26,47` | `WORLDS`, `DIRECT_URL_WORLDS` (both `['metro','ampang']`) | import; `DIRECT_URL_WORLDS = WORLDS` (fallback only — line 1735 already passes build-present worlds) |
| 4 | `toolkit/lib/serve-contract.js:15` + literals at 314/322/330/428/444/450/463/471/485 | `WORLDS` const (declared, barely used) + inline `['metro','ampang']` loops + fixture-server regexes | import (see below for fixture scoping) |
| 5 | `toolkit/index.js:138` | usage string `[--map metro\|ampang]` | derive from worlds import |
| 6 | `tools/check-title-layout.js:40` | `WORLDS=['metro','ampang']` | `require('../toolkit/lib/worlds.js')` |
| 7 | `mods/ampang/overlay/index.html:662-663` | `WORLDS={metro:1,ampang:1}`, `WORLDS_TEXT={...}` | hand-add `putrajaya_test:1` / `'putrajaya_test'` (UI-SPEC); equality asserted by check |
| — | `toolkit/lib/serve.js:218-221` `VIEWER_MOUNTS` (`/__viewer/`, `/__extract/`) | Phase 15 mounts | **Untouched** — not world logic; keep out of worlds.js |
| — | `mcp/server.js` | checked: no world lists | no change |
| — | `tools/run-verify-gate.js` | build-keyed rows (ampang/metro), no world literals | no Phase 16 change; Phase 18 adds rows |

**`verify.js` non-obvious touchpoints beyond the const:** line 330 & 1067 `buttons.length === 2` (shell-ready snapshots — generalise to `buttons.length === WORLDS.length` *as present in that build's shell*; simplest correct form: every `button.intro-button[data-world]` enabled **and** the wanted world present **and** count >= 2… no — fail-closed per UI-SPEC Zero-Preload #5 is *exactly* the shell's card count. Use: snapshot records `buttonWorlds` array; marker `bothWorldButtonsEnabled` (name kept for gate compatibility) = all present buttons enabled && wanted ∈ present. The exactly-3 assertion lives in `check-title-layout.js` + `check-putrajaya-world.js`, where the build is known to be a 3-card shell. Line 1401 `otherWorld` binary + dynamic marker key `zeroMetroFetches/zeroAmpangFetches`: generalise to one `zeroOtherWorldFetches` marker **plus** keep emitting per-world `zero<Cap>Fetches` keys for each other world in WORLDS (gate scripts read marker names; `titleDetail` switch gains a generic fallback). Line 1780 regex `/\/maps\/(metro|ampang)\/map\.json$/` → `/\/maps\/[^/]+\/map\.json$/`. Lines 1561–1568 (`--map-name` validation, `expectedMapName`) work unchanged once WORLDS includes the new id — `servedMapNameMatches` allowance is metro-default-only and cannot loosen an explicit putrajaya_test name check. ✓

**`serve-contract.js`:** `probe()` should take `opts.worlds` = worlds whose `map.json` exists under the served dir (computed in `serveContract()` from disk, passed in; `selfCheck()` fixture creates trees for all WORLDS). Isolation steering loops over ordered pairs of *present* worlds; `worldsByteDistinct` redefined as ">1 distinct fingerprint among present trees". Document checks keep `metroDocumentOk`/`ampangDocumentOk` and add `putrajayaDocumentOk` when present. The wrong-server fixture functions (`makeActiveMapServer` etc.) **stay literal by design** — they simulate old servers; the single-source assertion in the phase check scans only the file head above the `// ---- wrong-server fixtures` marker. Also preserve the D-09 sourceCheck invariant: no `activeMap` / `/__map/` strings in `serve.js` code (comment-stripper scan) — `worlds.js` import does not affect it.

**Shell card assertion without a build step:** `check-putrajaya-world.js` reads `mods/ampang/overlay/index.html` as text: exactly 3 `article.intro-card` with `data-world` = [metro, ampang, putrajaya_test] in order; 3 matching buttons; `WORLDS`/`WORLDS_TEXT` literals parse to the worlds.js set; still `<img src="/title/putrajaya_test-still.webp">` present. Runtime (CDP) zero-preload proof is the existing `verify --scenario title` + extended `check-title-layout.js` (UI-SPEC §UI Considerations backstops: name scrollWidth ≤ card inner width at 768×1024/1280×720/1920×1080, buttons share top-y, no horizontal scroll).

## Q3. Graph emission from the active pin — measured

Method: read `mods/putrajaya_test/extract/<pin>/features.geojson` + manifest (origin lat0 2.934, lon0 101.681; bbox 2400×2000 m); projected every road vertex with `toolkit/lib/geo/project.js` `toGame`, r2-rounded; prototype builder (grid broadphase, union-find endpoint clustering, same-layer-only splitting) run read-only at tols 0.05/1/2/3 m. [All counts below VERIFIED by execution this session.]

**Input shape (frozen schema, 14-LOCKS):** roads are **all MultiLineString** (1,442 features → 1,202 drivable parts; a few features carry 2 parts). Props: `class` ∈ {service 640, tertiary 180, residential 130, secondary 122, unclassified 52, primary 67, motorway 6, path 15, footway 195, steps 15, cycleway 8, pedestrian 10, construction 2} — **no trunk/minor, no `*_link` classes, `subclass` null on all 1,442**; `oneway` ∈ {0:772, 1:670} (no -1 on this pin); `brunnel` ∈ {null:1408, bridge:28, tunnel:6}; `layer` ∈ {-1:22, 0:1389, 1:30, 2:1}. Drivable = class ∈ WIDTH_TABLE keys ⇒ 1,197 features (matches manifest `drivableRoads:1197` exactly; the 245 excluded are path/footway/steps/cycleway/pedestrian/construction).

**Funnels:** tunnels: 6 features, **0 drivable** (cycleway×1, footway×5) → graph drops 0 parts; count reported as census tunnels 6 / drivable-tunnel parts 0. (Separate question: 11 *drivable* service features have `layer:-1` with `brunnel:null` — underpasses without tunnel tags. Recommendation: exclude only `brunnel==='tunnel'` strictly (census-matching); keep layer<0 drivable ways at grade in the flat world, and record the 11-feature count in the sidecar so the decision is visible. Excluding them instead gives nodes 1464 / edges 1824 at tol 2 — planner may lock either, but must lock one and count it either way.) Bridges: 28 features, **17 drivable parts** (primary 6, secondary 4, tertiary 6, motorway 1 by class count of features; footway/cycleway bridge features are non-drivable). Closed parts: **25** (census roundabout proxy says 12 features — the proxy used stricter criteria; generator rule applies to *any* closed part: keep dense ring points, split ring at junction nodes into arcs, never spawn on them, no island collider — Phase 16 has no colliders for islands anyway).

**Intersection statistics (the tolerance justification):**
- Endpoints: 2,404 (2 per part). **1,421 exactly coincident** with a different osm_id's endpoint (distance 0 after r2 — PBF shared nodes survive 7dp rounding).
- Nearest other-osm endpoint (nonzero, <50 m): 882 endpoints; bins ≤0.1 m:2, 0.5–1 m:3, 1–2 m:10, 2–3 m:9, 3–5 m:27, 5–10 m:118, remainder are true dead-ends (nearest junction ≥10 m away). Minimum nonzero gap 0.05 m.
- Endpoint-to-other-segment distance <0.01 m: 2,051 endpoints (includes endpoint-coincidence cases); near misses 0.5–3 m: ~11 endpoints.
- **Proper interior crossings (different parts): 29 — all layer {0,1} × brunnel {null,bridge} grade separations; same-layer crossings: 0.**

**Locked tolerance: SNAP_TOL = 2.0 m** (endpoint–endpoint clustering and endpoint-on-segment T-touches, same-layer only). Justification: the sub-2 m near-miss population is ~25 events total (clip/dissolve artifacts), 2 m is below the smallest road half-width (service 4 m ⇒ half-width 2 m — welding within 2 m cannot merge parallel carriageways, whose centrelines measure ≥~8 m apart; the spawn boulevard pair sits ~30 m apart), and junction discs (radius ≥9 m, §Q4) paint over any residual ≤2 m offset. Sensitivity is flat: tol 0.05→3 m moves nodes 1470→1474 and edges 1845→1835 (<0.6%).

**Splitting algorithm (prescriptive):**
1. Filter: drivable class set; drop `brunnel==='tunnel'` (count); keep bridges flagged; flatten MultiLineString to parts; project + r2; drop consecutive duplicate points; sort parts by `(osm_id, partIdx)`.
2. Events: (a) endpoint clusters — union-find over part endpoints within SNAP_TOL (closed parts: start/end in one cluster by construction); (b) T-touches — endpoint within SNAP_TOL of another part's segment, **same `layer` only**, node at projected point; (c) proper crossings — same-layer only (0 on this pin; different-layer crossings never split — they are bridges over roads).
3. Nodes: cluster/event points, coords r2 (cluster mean for endpoint clusters; projected/intersection point for T/X), index assigned in deterministic first-seen order over sorted parts; `w` = first-seen incident width ≥14 ? 2 : 1 (Ampang rule).
4. Edges: per part, breakpoints = its nodes sorted along the part; emit consecutive-breakpoint edges with full shape points between; skip zero-length (<0.01 m); a closed ring with a single node emits one `a==b` self-loop edge carrying the whole ring (1 such edge at tol ≤2 m; schema-valid, minimap/OX iterate points fine).
5. **Directed-edge representation:** schema `roads[]` has no direction field, so direction is encoded exactly as metro/Ampang do — `points` ordered a→b along the source part, oneway parts keep digitised direction (`oneway=1`; reverse iff `oneway=-1`). The bundle's pose/spawn math reads direction from points order; painters are direction-blind. State this in the sidecar (`onewayEdges` count) so Phase 18's drive rows can assert heading.

**Resulting counts (prototype, tol 2 m):** nodes **1,473**, edges **1,839**, degree histogram {0:2, 1:323, 2:190, 3:859, 4:98, 5:1} (the 2 degree-0 nodes are a prototype coord-lookup artifact at tol 2 — production node-index registry (§Pattern 3) eliminates the class; expect degree-0 = 0 and assert it), components **34** (largest **1,276 nodes = 86.6%**; next 30/21/15/12… — bbox-edge fragments), self-loops 1, T-touches incorporated 14, same-layer crossings split 0. At tol 1 m: nodes 1,472, edges 1,847, largest 1,278, components 31. **Planner locks:** exact production counts go in the sidecar; the check asserts sidecar equality + envelope (nodes 1400–1550, edges 1750–1950, largest ≥1200) so a graph-algorithm regression fails loudly without brittle exact-count coupling to prototype quirks. Spawn must lie in the largest component (asserted).

**Format mirror (Ampang `map.json` measured):** `roads[]` entries `{points:[[x,z]…], width, type, a, b}` — Ampang's are all 2-point; metro's are 1,183/1,458 multi-point, so multi-point edges are bundle-proven. `nodes[]` = `[x,z,w]`. Width/type from `widthForClass(cls)` per edge's source class. Longest edge on this pin: 803.4 m (the spawn boulevard) — no length cap needed.

## Q4. Landuse paint, rasteriser parameterisation, Ampang byte-stability

**Current `generate-minimap.js` seams (measured, lines cited):** `render(map, outDir)` at line 90; hardcoded Ampang specifics: canal stroke minimap (102–106) + landuse (173–178, `thCanal` from 18 m), KLCC park rect keyed on `map.downtown` (109–115 minimap, 181–187 landuse), landmark aprons from `require('./landmarks/data.js').LANDMARKS` unconditionally (191–195), minimap landmark dots (147–151, already a no-op when placements empty), spawn dot (154–157), layers: base `[1,255,0]` (170), canal carve `[1,0,0]`, park `[1,255,60]`, aprons `[1,255,20]`, filler lots `[1,255,0]` (198–205), curb `[70,255,220]` width/2+5 m (209–217), edge `[132,255,128]` (221–228), asphalt `[158,255,128]` width/2−1.2 m layers (232–240), `bridges[]` asphalt pass (243–252), sharp blur 0.8 (258–260). `projectPlacement`/`landmarkDotStyle` exports must keep signatures (`check-minimap-landmarks.js` fixture calls `MM.render(movedMap, work)` with 2 args).

**Parameterisation (defaults MUST reproduce legacy Ampang byte-for-byte):**
```js
render(map, outDir, opts = {})
opts.waterPolys   // null (default → legacy canal) | [ [ [x,z],… ], … ] game-space rings
opts.park         // 'downtown' (default, legacy) | null (skip both park rects)
opts.landmarkAprons // true (default, legacy table) | false (skip apron loop; putrajaya)
opts.bridgeRoads  // [] (default) | road indices to repaint curb+edge+asphalt after Layer 3
opts.junctionDiscs// false (default) | true (discs at degree≥3 nodes)
```
New primitive `fillPolygon(px,w,h,ring,toPx,color)` (scanline even-odd) used only when `waterPolys` set. Minimap water: fill polys `[20,32,50]`; landuse: `[1,0,0]`. When `opts` is omitted/empty, **no code path changes** — same order, same constants — which is what makes byte-stability provable rather than hoped.

**Putrajaya paint order (generator passes):** base solid → water polys carve `G=0` → filler lots (none Phase 16) → curb → edge → asphalt → **bridge repaint** (17 bridge edges, curb+edge+asphalt at their widths — bridges over the water carve stay solid even where carve overlaps) → **junction discs** (curb-colour disc radius `maxIncidentWidth/2+5 m`, then asphalt disc `maxIncidentWidth/2`, at degree≥3 nodes; texel conversion via `texture.bounds` span) → `bridges[]` pass (empty). Minimap: water fill → roads by type (existing `roadColor`, thickness by width) → spawn dot. Solidity law (`boe`: solid iff `R≥131 || G≥127.5`): base/curb/edge/asphalt all G=255 or R≥131 ✓; water interior G=0/R=1 ✗ (car drops there by design).

**Bounds computation (generator, from bbox params W×H):** world `bounds = {minX:-W/2, maxX:W/2, minZ:-H/2, maxZ:H/2}` = ±1200×±1000; `texture.bounds` square: `span=max(W,H)`, `{minX:-span/2,…}` = ±1200 both axes ✓ (centred on origin = bbox centre); `image=[W/4,H/4]` = [600,500]; `scale:4`; `texture:{url:'landuse.png', size:2048, roadRange:24, landRange:48}` (Ampang/metro values; metro uses `.webp` URLs — generator always emits `.png` + PNG encoder, matching Ampang); `minimap:{url:'minimap.png', bounds: worldBounds}`; `groundY:-5.4, waterY:-7.2` (identical in metro and Ampang [VERIFIED]); `downtown:[0,0]`.

**Ampang byte-stability — measured hashes to embed as expected constants:**
| File (overlay `mods/ampang/overlay/maps/ampang/`, identical copies in `maps/metro/` and `builds/ampang/`) | SHA-256 |
|---|---|
| `map.json` | `81a9bb55b33839050e53dff3681e78d8b8aef35c452d2c05be234ec8e16d2142` |
| `landuse.png` | `12dd40fff1017f816703511c5db5ca930418a6b0f9b3d89880348e52503b0235` |
| `minimap.png` | `819a423159ab0bca78d487f043b20ae79063c66703d622adb43e737b96bdc0be` |

Guard strategy (two layers): (1) committed-file hashes above asserted by `check-putrajaya-world.js`; (2) **re-render proof**: check calls `render(ampangMap, tmp)` with *default* opts and asserts output hashes equal committed — this catches parameterisation drift even if someone regenerates Ampang files. Plus existing `check-minimap-landmarks.js` (derivation fixture exercises default render) must stay green. Water data note: pin water is only 4 small polygons (15,504 m² total; bboxes measured — the big lake shoreline is mostly outside/at the edge of this window), so the carve is minor; bridge-over-water repaint is implemented per contract regardless (17 bridge edges, 0 midpoints inside water polys [VERIFIED] — bridges here cross roads, asserted solid by the same pass).

## Q5. Spawn pick — algorithm executed on the real pin

**Bundle/engine distance definition (confirmed):** spawn-to-road distance = minimum point-to-**segment** distance from `spawn.position` to any `roads[]` polyline segment (bundle `OX` iterates `points[i]→points[i+1]`; `generate-map.js` `distToSegment`/`distanceToAnyRoad` precedent). Metro precedent: spawn `[-84.074,-518]` lies on segment `[[-84,-560],[-84.21,-440.04]]` (distance ≈0.07 m). Do **not** reuse `check-map-bounds.js`'s vertex distance (see Anti-Patterns). Yaw convention: `yaw = atan2(dx, dz)` along travel direction (Ampang: yaw π at (0,−250) faces −z toward KLCC at z=−500 ✓).

**Locked algorithm (exported as `pickSpawn` from the generator module; check imports the same function):**
```
candidates = emitted edges where:
  polyline length ≥ 60 m
  straightness = chord/length ≥ 0.98
  every point inside world bounds
  midpoint (arc-length) and all points outside every water polygon
  source part not closed (not a roundabout ring), brunnel ≠ bridge, brunnel ≠ tunnel
  both endpoint nodes in the largest component
  dist(midpoint, centre) ≤ 600 m
rank: max by (length × straightness), tie-break distCentre asc, osm_id asc, edge index asc
spawn.position = arc-length midpoint (r2); spawn.yaw = atan2(dir) at containing sub-segment (round 6dp);
spawn.road = edge index; direction a→b (oneway direction preserved by points order)
```
300 edges qualified under the looser research filter (straightness ≥0.95, no centre cap); the locked filters are a subset — winner below satisfies all of them.

**Winner (prototype graph, tol 2 m — production must reproduce osm/coords within tolerance):**
- **osm_id 23844459**, class primary (width 14, type avenue), oneway=1, layer 0, brunnel null
- Edge points: `[[-174.58,-197.6],[-230.01,-83.26],[-329.22,143.96],[-467.61,549.39]]`, nodes a→b as listed
- Length **803.40 m**, straightness **0.9988**, distCentre **377.86 m**
- **spawn.position [-337.84, 169.23]** (arc-midpoint on segment 3), segment direction [-138.39, 405.43], **yaw -0.3289 rad**
- Runner-up: opposite carriageway osm 124415075, length 728.91 m, straightness 0.9992, midpoint [-367.10, 205.54], yaw 2.811 — same boulevard, opposite one-way direction (a good negative control: heading respects oneway by construction on both).
- Spawn-to-road distance by construction ≈0 (midpoint on centreline; r2 rounding ≤0.01 m; check asserts <0.5 m point-to-segment to `roads[spawn.road]`).

Check fixture values: osm_id == 23844459 (exact), position within 5 m of [-337.84, 169.23], yaw within 0.02 rad of -0.3289. (Tolerances absorb production node-registry ordering differences; osm_id is the hard lock.) Names never consulted ✓ (name props are mostly null on this pin anyway).

## Q6. Deploy + still

**Current shapes (measured):** `deployAmpangBase` = capture copy → wholesale replace `maps/` from overlay (today: `ampang` + `metro`-clone trees) → overlay rest skipping `maps/`; manifest `{kind:'ampang-base', buildDefaultMap:'ampang', worlds:[…from disk…]}` (`builds/ampang/mod-manifest.json` worlds = `["ampang","metro"]`). `deployPristine` = capture-only + splice repair (`builds/metro`, untouched this phase). **Overlay `maps/metro/` is an Ampang clone** (`name:"ampang"`, byte-identical map.json) — the trap §Summary flags.

**Recommended `deploy --map putrajaya_test` (`deployThreeWorld` in deploy.js, modDir = `mods/ampang`):**
1. Capture copy → `builds/putrajaya_test` (its `maps/metro/` = pristine capture metro tree, `name:"metro"` — **kept**, never overwritten by overlay clone).
2. Overlay `mods/ampang/overlay` with `skipTop:['maps']`, `noClean:true` (shell with 3 cards, spliced bundle, kit, `title/` incl. new still).
3. Copy `mods/ampang/overlay/maps/ampang` → `maps/ampang` (assert `name==='ampang'`).
4. Copy `mods/putrajaya_test/overlay/maps/putrajaya_test` → `maps/putrajaya_test` (assert `name==='putrajaya_test'`).
5. Manifest `{mod:'ampang', kind:'three-world', buildDefaultMap:'metro', worlds:['ampang','metro','putrajaya_test'], entry}`; entry check via existing `checkEntry`.
Acceptance: each tree's `map.json.name` == its directory name (metro tree name `metro` proves capture sourcing). CLI: `node toolkit/index.js deploy mods/ampang builds/putrajaya_test --map putrajaya_test` (index.js already forwards `--map` unconditionally; deploy validates against worlds.js). `mods/putrajaya_test` is a tree source, **not** a standalone modDir (it has no `mod.json`/shell — generic deploy from it would wholesale-replace maps with one tree; document the canonical command in the verb usage + sidecar).

*Known consequence (record in plan):* a redeployed `builds/ampang` routes `?map=putrajaya_test` (spliced Rm + shell card) but has no putrajaya tree → pick there ends in the shell's LINK FAILED path with all cards intact. Per CONTEXT Shape B ("builds/ampang redeploy differs only by the splice"), Phase 16 gate rows for world 3 target `builds/putrajaya_test` only. Alternative (copy the generated tree into `mods/ampang/overlay/maps/` as well) duplicates ~landuse+map.json bytes into the ampang overlay and contradicts the CONTEXT integration point; not recommended.

**Still (UI-SPEC locked path `/title/putrajaya_test-still.webp`, 1280×720):** Recommended executable path — **game-camera capture after first boot**: dedicated `tools/capture-putrajaya-still.js` reusing verify primitives (loopback `toolkit serve` on `builds/putrajaya_test`, system Chrome via `findBrowser`/`freePort`/`waitForCdp`), goto `/?map=putrajaya_test&nointro`, wait HUD, dismiss story (`.story-screen__go` click / Enter, as in `runPerfScenario`), settle ~3 s at spawn (in-car or on-foot view of the boulevard), `page.screenshot` PNG → sharp `resize(1280,720).webp({quality:80})` → `mods/ampang/overlay/title/putrajaya_test-still.webp`. Sequence: deploy #1 (still missing — shell renders bg fallback, harmless) → boot proof → capture still → redeploy → assert. Assert: file exists in overlay source **and** in both built builds (`builds/putrajaya_test/title/`, `builds/ampang/title/` post-redeploy) + served 200 (check script `fs.exists` on build trees; HTTP proof via serve-contract-style GET in the phase gate). Fallback if capture fails (e.g. no WebGPU): generate a solid `#0d131a` 1280×720 webp via sharp raw buffer — UI-SPEC's defined fallback rendering, but record it as fallback in the phase file, never silently. Viewer-screenshot still is the second fallback (Phase 15 viewer page shot) — acceptable per UI-SPEC Asset Bindings but shows the viewer, not the game.

## Q7. In-phase CDP proof — reusable vs extended

**Reusable as-is once `WORLDS` includes `putrajaya_test`:** `verify <dir> --scenario boot|walk|drive --map-name putrajaya_test` (bootWorld = requested world; shell builds click `button[data-world]`; `--map-name` identity hard-checks served body name — no allowance can loosen it); `select --direct-url` mode (worlds = build-present trees ∩ WORLDS at line 1735, so the putrajaya build automatically proves all three deep links, the ampang build still proves its two); `title` scenario zero-preload markers (generic request classification). Serve inside verify is loopback-only (free port on localhost + CDP `http://localhost:<port>`) ✓; still capture uses the same pattern.

**Must be extended (small, surgical):** `bothWorldButtonsEnabled` length checks (verify.js:330, 1067 → present-worlds form, §Q2); select-scenario other-world markers + map regex (§Q2); `check-title-layout.js` (worlds import, PUTRAJAYA_TEST copy strings, exactly-3 + long-name backstops per UI-SPEC); serve-contract present-worlds loop (§Q2).

**Spawn override:** none exists and none is needed — the bundle spawns from `map.spawn`; adding a teleport would invalidate the real-spawn proof. Open empirical point (flagged, not blocking): whether putrajaya boots on-foot (metro precedent: F enters car) or in-car (ampang precedent) is determined by bundle story/spawn-back logic and only the first CDP run will show it; the drive scenario already handles both entry paths (displacement probe + F prompt in perf; boot/walk/drive runner shares the story-dismissal flow). **Bridge-deck proof in-phase:** the scripted keyboard drive cannot reliably steer to a named bridge, so prove deck solidity (a) offline — `boe` sampling asserting ≥99% solid texels along every bridge-edge centreline in the committed landuse (in `check-putrajaya-world.js`), and (b) visually — probe-pinned camera over a bridge segment via the existing `--probe` serve seam (capture-landmarks pattern) as a screenshot artefact. The scripted bridge *drive* row is Phase 18 GATE-01. This satisfies CONTEXT's "incl. a bridge deck staying solid" with a stronger (physics-level) measurement than a steer-by-keyboard drive.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| lng/lat → game metres | New projection math in generator | `toolkit/lib/geo/project.js` `toGame` | Single locked transform; a second copy is the mirror-bug factory (Phase 14 GEO-01/02) |
| Road widths/types | Per-class table in generator | `toolkit/lib/geo/widths.js` `widthForClass` | Sim-locked table; `tools/check-geo-module.js` asserts equality with width-sim evidence |
| PNG encode/decode | New encoder | `generate-minimap.js` `encodePNG` + existing `readPng` pattern from check-minimap-landmarks (or sharp raw decode) | Byte-stability is proven against this exact encoder+sharp blur chain |
| Map validation | Hand-rolled field checks | `tools/schemas/map-schema.js` zod schema (unchanged) | The bundle's positional stride contract; schema is the single source |
| Bundle splice | sed/manual edit of minified bundle | `tools/patch-worlds.js` (this phase, D-16 pattern) | Anchor counting + parse check + revert are the only safe way into a 2 MB minified file |
| World list | Per-file literals | `toolkit/lib/worlds.js` | Seven touchpoints (§Q2); literals already diverged once (serve-contract const unused) |
| Boot/drive proof | New Playwright harness | `toolkit verify` scenarios + serve-contract | Measured-not-declared gates with negative fixtures already exist; reuse beats re-derivation |
| Spawn distance | Vertex distance (check-map-bounds) | Point-to-segment distance (generate-map `distToSegment` form) | Bundle OX semantics; vertex metric fails true spawns on long edges |

**Key insight:** every hard part of this phase (transform, widths, paint recipe, splice safety, boot proof) already has a locked, measured implementation in the repo. The phase is assembly + parameterisation, not invention — the research value is in the seams (deploy tree sourcing, shell literal assertion, spawn-on-segment definition) where naive assembly silently breaks identity.

## Runtime State Inventory

| Category | Items Found | Action Required |
|----------|-------------|-----------------|
| Stored data | `builds/ampang/` + `builds/metro/` on disk (generated deploys); overlay bundle carries dual-buttons + train splices | Redeploy `builds/ampang` after splice+shell (differs only by splice); new `builds/putrajaya_test` deploy. No database state. |
| Live service config | None — serve is stateless path-only (no persisted map state; retired `activeMap` must not reappear) | None |
| OS-registered state | None found (no tasks/services embed world names) | None |
| Secrets/env vars | None — no keys, no env-based world selection (viewer/bake offline) | None |
| Build artifacts | `builds/*/assets/index-BF0aHqAk.js` copies stale until redeploy; `node_modules/sharp` present but undeclared in package.json | Redeploy both overlay builds; planner decision to declare sharp 0.35.5 |

## Common Pitfalls

### Pitfall 1: Splicing the orphan bundle or the wrong anchor substring
**What goes wrong:** Patch applied to `mods/ampang/overlay/index-BF0aHqAk.js` (root) serves nothing; or anchor `get("map")==="ampang"` (3 occurrences) splices the wrong site.
**Why it happens:** Two same-named bundles exist; PITFALLS cited the orphan. **How to avoid:** full OLD_RM anchor + count==1 + patch only `assets/` entry (train-animator header names this trap). **Warning signs:** builds/ampang hash unchanged after "successful" patch; `--check` spliceCount 0.

### Pitfall 2: Overlay metro-clone shipping as the putrajaya build's metro tree
**What goes wrong:** `builds/putrajaya_test/maps/metro/map.json` declares `name:"ampang"` (copied from overlay clone) — METRO pick boots Ampang under a metro URL, the exact D-17 wrong-content class.
**Why it happens:** `deployAmpangBase` wholesale-copies overlay `maps/`; overlay `maps/metro` is an Ampang clone by design for that build. **How to avoid:** three-world assembly sources metro from capture (§Q6); check asserts name==directory for all three trees. **Warning signs:** manifest worlds correct but metro tree name ≠ metro.

### Pitfall 3: Non-square `texture.bounds` (the named shear trap)
**What goes wrong:** Setting texture bounds to world bounds (±1200×±1000) shears the heightfield: bundle uses one `span` for both axes in shader UV and heightfield scale, so painted roads and physics ground diverge away from centre.
**Why it happens:** Ampang's texture bounds happen to be square (±1200) while world bounds are not — copying *either* pair without computing `span=max(W,H)` breaks on a different bbox. **How to avoid:** compute span from bbox in one place; check asserts squareness + centre, with a non-square negative fixture (`--self-check` mutation). **Warning signs:** roads visually offset from drivable ground increasing with distance from origin; minimap dots drift.

### Pitfall 4: Vertex-distance spawn check rejecting a true spawn
**What goes wrong:** Reusing `check-map-bounds.js` spawn metric (distance to road vertices, >50 fail) fails the 803 m spawn edge (nearest vertex ~200 m from midpoint).
**Why it happens:** Ampang edges are ≤150 m 2-point segments, so vertex≈segment distance there. **How to avoid:** point-to-segment distance to `roads[spawn.road]` (assert <0.5 m) — the bundle's own semantics. **Warning signs:** check reports spawn "hundreds of units from nearest road" while the car spawns on the road in CDP.

### Pitfall 5: Parameterisation quietly repainting Ampang
**What goes wrong:** Refactoring `render()` (e.g. making aprons opt-out by default, reordering layers, touching canal constants) changes Ampang landuse bytes; minimap/landmark gates go red or — worse — someone re-snapshots baselines to green.
**Why it happens:** The Ampang path is the *default* path; any refactor touches it. **How to avoid:** opts defaults = legacy exactly; dual guard = committed hashes (12dd40ff…/819a4231…) + default-render re-render hash equality (§Q4). Never re-record Ampang baselines in this phase. **Warning signs:** `check-minimap-landmarks` footprint drift; landuse hash moves without a map.json change.

### Pitfall 6: Grade-separated crossings becoming junctions
**What goes wrong:** Splitting at all 29 bridge-over-road crossings welds decks to the roads beneath — graph turns exist where the car would "turn through" a crossing at different heights.
**Why it happens:** Naive segment-intersection splitting ignores `layer`. **How to avoid:** split proper crossings **same-layer only** (measured: 0 same-layer, 29 grade-separated on this pin). **Warning signs:** degree-4 nodes at bridge crossings; edges whose source parts have different layers meeting at a node.

### Pitfall 7: Partial allowlist edit → silent 400s in one consumer
**What goes wrong:** Shell card added, serve updated, but verify/deploy still reject `putrajaya_test` — or vice versa. Each consumer fails differently (400 at serve, verify error, deploy `unknown --map`), inviting per-consumer patches that diverge again.
**Why it happens:** Seven touchpoints, two of them (`serve-contract` literals, `check-title-layout`) easy to miss. **How to avoid:** worlds.js + grep assertion in phase check (§Q2 inventory as the checklist). **Warning signs:** `bad world: putrajaya_test` in serve responses; `--map-name` rejected.

## Code Examples

### Splice (verified in research temp copy: node --check exit 0, semantics table correct)

```js
// tools/patch-worlds.js core (D-16 pattern)
const BUNDLE = 'mods/ampang/overlay/assets/index-BF0aHqAk.js';
const OLD_RM = 'const Rm=(typeof location!=="undefined"&&new URLSearchParams(location.search).get("map")==="ampang")?"/maps/ampang/":"/maps/metro/",cB=2';
const NEW_RM = 'const Rm=(typeof location!=="undefined"&&new URLSearchParams(location.search).get("map")==="putrajaya_test")?"/maps/putrajaya_test/":(typeof location!=="undefined"&&new URLSearchParams(location.search).get("map")==="ampang")?"/maps/ampang/":"/maps/metro/",cB=2';
const MARK = '/maps/putrajaya_test/';
function count(haystack, needle) { let n = 0, i = 0; while ((i = haystack.indexOf(needle, i)) >= 0) { n++; i += needle.length; } return n; }
// apply: if count(OLD_RM)!==1 || count(MARK)!==0 refuse; next = content.replace(OLD_RM, NEW_RM);
// if (!parseOk(next)) refuse; write; print {sha256Before, sha256After}
// revert: replace(NEW_RM, OLD_RM) under the same guards.
```

### Spawn segment distance (bundle semantics)

```js
function distToSegment(px, pz, x0, z0, x1, z1) {
  const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - x0) * dx + (pz - z0) * dz) / l2));
  return Math.hypot(px - (x0 + t * dx), pz - (z0 + t * dz));
}
// spawn distance = min over roads[spawn.road].points segments (≈0 by construction)
```

### Rasteriser opts call (putrajaya)

```js
const { render } = require('../tools/generate-minimap.js');
await render(map, outDir, {
  waterPolys,            // game-space rings from pin water features
  park: null,
  landmarkAprons: false,
  bridgeRoads,           // indices of the 17 bridge edges
  junctionDiscs: true,
});
// Ampang legacy: await render(map, outDir);  // byte-identical contract
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Frozen `Rm="/maps/metro/"` (vanilla capture) | Overlay ternary via dual-buttons splice | v1.1 dual-world era | Two worlds in one build became possible; third world is a generalisation, not a new mechanism |
| Per-file world literals (×7) | `toolkit/lib/worlds.js` single source | This phase | Adding world 4 becomes a one-line + shell-card change |
| Hand-authored Ampang grid generator | Pin-driven graph emission (projection + locked widths) | This phase (Phase 17+ generalises) | The create-a-world pipeline's first parameterized instance |
| `landuse.webp` (metro capture) | `landuse.png` + deterministic encoder (Ampang/mod worlds) | v1 Ampang | Mod worlds ship PNG; generator must match Ampang, not metro, encoding |

**Deprecated/outdated:**
- `tools/patch-dual-buttons.js` as a pattern: superseded by the D-16 guarded-splice pattern; do not run it (it patches the capture). It remains only as the historical origin of the current ternary.
- Orphan `mods/ampang/overlay/index-BF0aHqAk.js`: not deployed, not patched, ignore except as a cautionary duplicate.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Production graph (node-index registry, tol 2 m) reproduces prototype counts within the §Q3 envelope and spawn osm 23844459 within 5 m / 0.02 rad. Prototype used coordinate-lookup marking (2 spurious degree-0 nodes at tol 2); production algorithm specified in §Pattern 3/§Q3 avoids that artifact class. | Q3/Q5 | Check fixture tolerances (5 m) absorb small diffs; if production splits the 803 m edge at an extra junction, osm_id still wins (same way, shorter edges — midpoint shifts along the same carriageway; assert position within 50 m along-road fallback if executor observes a split). Planner should have the executor record actuals in the sidecar and update fixture constants from production output, not from this research. |
| A2 | Layer<0 drivable service roads (11 features, brunnel null) stay in the graph at grade; only `brunnel==='tunnel'` is excluded. | Q3 | If planner/executor locks the stricter reading, counts shift (nodes 1464/edges 1824 at tol 2 prototype) and sidecar must say so. Either is defensible; waffling is not — lock in plan. |
| A3 | `sharp` 0.35.5 on disk is the version that produced committed Ampang PNGs and will remain the blur encoder. It is undeclared in package.json (pre-existing debt). | Q4/Env | Fresh-clone `npm install` without sharp breaks `generate-minimap.js` (already true today). Mitigation: declare devDep; byte-stability proof runs in this environment regardless. |
| A4 | Putrajaya drive scenario enters car via existing metro/ampang paths (on-foot F or in-car). No spawn override exists in verify. | Q7 | First CDP run reveals spawn mode; if neither path triggers (new story state), drive proof may need a small harness extension — timebox it in the plan task, do not teleport. |
| A5 | Sibling stills are game screenshots (1280×720 WebP, 49 KB/45 KB [VERIFIED via sharp metadata]); a game-camera still matches their class. | Q6 | If they were viewer shots, game shot is still UI-SPEC-compliant ("Phase 16 generated-world screenshot once it exists"). Low risk either way. |

## Open Questions

1. **Production spawn edge identity after node-registry implementation**
   - What we know: prototype winner osm 23844459 / mid [-337.84, 169.23] / yaw -0.3289 with a 74 m-equivalent margin over the opposite carriageway.
   - What's unclear: exact production edge index and ±few-metre midpoint after proper cluster-mean node coords.
   - Recommendation: plan task asserts osm_id exactly + position/yaw within tolerances (§Q5); executor records production actuals in sidecar; if osm differs, stop and re-record with evidence (that would mean the graph algorithm diverged from spec, not that the fixture is wrong).

2. **Ampang-build third-card behaviour (404 → LINK FAILED) acceptance**
   - What we know: CONTEXT Shape B implies ampang build differs only by splice; it will not carry the putrajaya tree under the recommended assembly.
   - What's unclear: whether any Phase 16/18 row picks PUTRAJAYA_TEST from `builds/ampang`.
   - Recommendation: gate rows for world 3 target `builds/putrajaya_test` only (record in plan); if the planner prefers a working third card in both builds, the alternative is copying the generated tree into the ampang overlay — decide explicitly, don't drift.

3. **Drive-scenario spawn mode (on-foot vs in-car)**
   - What we know: metro = on-foot, ampang = in-car (perf script measured comment).
   - What's unclear: putrajaya mode until first CDP boot.
   - Recommendation: plan's drive task includes a recon step (screenshot + HUD token) before asserting; both paths already handled by harness.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | All tooling | ✓ | v26.13.1 | — |
| Chrome (system) | CDP verify + still capture (`findBrowser` well-known paths) | ✓ (`C:/Program Files/Google/Chrome/Application/chrome.exe`) | — | Edge paths in BROWSERS list |
| `playwright-core` | verify harness | ✓ (devDep ^1.65.1, node_modules present) | — | — |
| `sharp` | Landuse blur + still WebP | ✓ on disk, ✗ undeclared | 0.35.5 | Declare in devDependencies (A3); still capture can fall back to PNG→webp via Chrome screenshot encoding=`jpeg`? No — keep sharp, it's present |
| `zod` | Schema validation | ✓ (^4.6.7 dependency) | — | — |
| Active pin files | Generator input | ✓ (`mods/putrajaya_test/extract/active.json` → `2026-12-06T150400Z__pbf`, features+manifest present) | — | Re-bake = new dated pin (Phase 14 verb) |

**Missing dependencies with no fallback:** none.
**Missing dependencies with fallback:** sharp declaration (present-but-undeclared; declare it).

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Node scripts with exit-code contract (0 pass / 1 fail / 2 harness) + `toolkit verify` CDP scenarios — house pattern, no test runner |
| Config file | none — `package.json` scripts (`check:capture`, `check:minimap-landmarks`, `verify:gate`, …) |
| Quick run command | `node tools/check-putrajaya-world.js` (offline, no Chrome) |
| Full suite command | `node tools/check-putrajaya-world.js && node tools/check-minimap-landmarks.js && node tools/check-capture.js && node toolkit/index.js verify builds/putrajaya_test --scenario select --direct-url && node toolkit/index.js verify builds/putrajaya_test --scenario drive --map-name putrajaya_test` |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|--------------|
| GEN-01 | Verb runs `--center/--bbox/--out` (+`--from-pin`) from active pin, no Putrajaya literals in core | unit/integration | `node toolkit/index.js generate-world --center 2.934,101.681 --bbox 2400x2000 --out <tmp>` exit 0 + grep: no `putrajaya`/`2.934` literals in `toolkit/lib/generate-world.js` core paths (defaults may name the pin path only) | ❌ Wave 0 |
| GEN-02 | Output validates vs unchanged `map-schema.js`; re-run SHA-256 identical | unit | `node tools/check-putrajaya-world.js` (zod parse + determinism re-run into tmp, hash compare map.json/landuse.png/minimap.png) | ❌ Wave 0 |
| GEN-03 | Graph+paint: nodes/edges envelope, largest-component, bridge solidity ≥99%, junction-node solidity, water interior non-solid, tunnel counts (6 features / 0 drivable parts), square texture.bounds | unit | `node tools/check-putrajaya-world.js` (PNG decode + centreline sampling ≤2 m steps; negative fixture: non-square bounds mutation must FAIL under `--self-check`) | ❌ Wave 0 |
| GEN-04 | Spawn: recomputed `pickSpawn` == emitted (osm 23844459, pos ±5 m of [-337.84,169.23], yaw ±0.02 of -0.3289); point-to-segment distance to `roads[spawn.road]` <0.5 m; heading dot(dir, edge dir)>0.999; spawn in largest component | unit | `node tools/check-putrajaya-world.js` | ❌ Wave 0 |
| GEN-08 | Ampang byte-stability: committed hashes (81a9bb55…/12dd40ff…/819a4231…) + default-render re-render equality + existing minimap-landmark gate | unit | `node tools/check-putrajaya-world.js && node tools/check-minimap-landmarks.js` | ❌ Wave 0 (script); minimap check exists ✓ |
| ROUTE-01 | Shell picks PUTRAJAYA_TEST → `?map=putrajaya_test` → one map fetch `/maps/putrajaya_test/map.json` name=putrajaya_test; direct-URL boots all built worlds | integration (CDP) | `node toolkit/index.js verify builds/putrajaya_test --scenario select --map-name putrajaya_test` + `--direct-url` variant; `node tools/check-putrajaya-world.js` static shell section (exactly 3 cards/buttons in order, WORLDS literal == worlds.js, still img) | ❌ Wave 0 (extensions) |
| ROUTE-02 | Single-source allowlist: consumers import worlds.js; literal-scan clean; `?map=putrajaya_test` document 200 on serve | unit + integration | `node tools/check-putrajaya-world.js` (source scan per §Q2) + `node toolkit/index.js serve-contract builds/putrajaya_test` | ❌ Wave 0 |
| ROUTE-03 | Capture pristine; splice round-trip byte-identical | unit | `node tools/check-capture.js` (333/333) + splice section of check-putrajaya-world (tmp copy: apply → node --check → revert → sha256 == pre-patch record `7fd63c2c…`; capture bundle sha == baseline `cf75b87b…`) | ❌ Wave 0 |

In-phase CDP proof (CONTEXT): `verify builds/putrajaya_test --scenario boot|walk|drive --map-name putrajaya_test` all PASS (drive = real spawn, HUD speed delta; bridge solidity via offline sampling + probe-pinned screenshot artefact per §Q7). Ampang/metro regression: existing gate rows against redeployed `builds/ampang` + pristine `builds/metro` stay green (full 11-row assembly is Phase 18; Phase 16 runs at minimum title/select/direct-url/boot/drive rows + serve-contract + check:capture).

### Sampling Rate
- **Per task commit:** `node --check` on spliced bundle (inside patch tool) + `node tools/check-putrajaya-world.js` (<30 s target: graph build over 1,202 parts with grid broadphase + PNG sampling; no Chrome)
- **Per wave merge:** quick check + `serve-contract` + Ampang re-render hash equality
- **Phase gate:** full suite above (CDP boot/walk/drive/select/title on putrajaya build; 333/333 capture; existing minimap-landmark + geo checks)

### Wave 0 Gaps
- [ ] `toolkit/lib/worlds.js` — ROUTE-02 single source (consumers rewired in same wave)
- [ ] `tools/patch-worlds.js` — ROUTE-01/03 splice tooling (with `--bundle` test seam)
- [ ] `toolkit/lib/generate-world.js` + verb registration in `toolkit/index.js` — GEN-01..04 (exports `buildGraph`/`pickSpawn` for check reuse)
- [ ] `tools/generate-minimap.js` opts parameterisation — GEN-03/GEN-08 (defaults legacy)
- [ ] `tools/check-putrajaya-world.js` (+ `--self-check` negative fixtures: non-square bounds, wrong-name tree, spawn-off-road mutation) — all REQ rows offline
- [ ] `tools/capture-putrajaya-still.js` — UI-SPEC still asset (§Q6 sequence)
- [ ] Shell HTML edit + flex-thirds + copy (UI-SPEC) and `tools/check-title-layout.js` extension — ROUTE-01/UI backstops
- [ ] `package.json` scripts: `check:putrajaya-world` (and declare `sharp` devDep — A3)
- [ ] `verify.js`/`serve-contract.js` marker generalisations (§Q2) — required before CDP rows can pass on a 3-card shell

## Security Domain

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no | No auth surface: loopback-only tooling, no accounts |
| V3 Session Management | no | Stateless serve by design; retired `activeMap` global must not reappear (serve-contract D-09 sourceCheck) |
| V4 Access Control | yes (local) | Serve containment (realpath root checks, traversal refusal — existing); deploy refuses onto capture (`deployPristine` guard) and overlay paths escaping build dir (existing WR-06) |
| V5 Input Validation | yes | `?map=` whitelist via worlds.js (serve), `--map`/`--map-name` validation (deploy/verify), zod schema on generated/parsed map.json, splice anchor counting (never splice on guess) |
| V6 Cryptography | yes (integrity) | SHA-256 hashes for splice round-trip, determinism, capture baseline — integrity only, no secrets |

### Known Threat Patterns for Node tooling + static server

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Path traversal via crafted URL (`/../`, backslash, %2e%2e) reaching files outside build root | Tampering/Info disclosure | Existing serve.js decode→normalize→realpath containment (CR-01 suite in serve-contract); new worlds must not weaken document classification |
| World confusion (wrong tree served under right URL) | Tampering | Name==path==URL assertions with hard-coded expected names (verify `--map-name`, check-putrajaya tree section); negative fixtures |
| Prototype pollution via pin feature props | Tampering | Bake already copies props into null-prototype maps (T-14-06 pattern in bake-extract); generator reads named fields only, never merges props objects |
| Malicious/malformed pin data reaching JSON.parse / graph builder | DoS/Tampering | Fail-closed size/shape checks in verb (schema parse before write; counts envelope in check); no `eval` anywhere (bundle splice is data, executed by browser only after node --check) |
| Capture mutation by tooling | Tampering | Overlay-entry-only splice constant; deploy capture guards; 333/333 baseline check in phase gate |

## Sources

### Primary (HIGH confidence)
- This research's executed probes (2026-12-07): sha256 + string counts over `builds/ampang/assets/`, `mods/ampang/overlay/assets/`, `captures/live/assets/`, `builds/metro/assets/`, orphan root bundle; splice temp-copy apply + `node --check` + semantics table; pin census/endpoint/crossing measurements; prototype graph builder at tol 0.05/1/2/3 m (nodes/edges/components/degrees); spawn scoring over prototype graph (300 qualifying edges, winner + runner-up); Ampang/metro map.json shape audits (roads a/b invariant over 1,458 metro roads); Ampang raster hashes; sharp metadata on stills (1280×720).
- `16-CONTEXT.md` (locked decisions), `16-UI-SPEC.md` (approved shell contract), `.planning/REQUIREMENTS.md` (GEN/ROUTE), `.planning/ROADMAP.md` Phase 16, `.planning/research/SUMMARY.md` Reconciliation 3, `ARCHITECTURE.md` (Rm/texture/spawn sections), `PITFALLS.md` Pitfalls 1/7/14.
- Code read directly: `tools/patch-train-animator.js`, `tools/patch-dual-buttons.js`, `toolkit/lib/{deploy,serve,serve-contract,verify,index,bake-extract}.js`, `toolkit/lib/geo/{project,widths,clip}.js`, `tools/{generate-map,generate-minimap,check-minimap-landmarks,check-map-bounds,check-title-layout}.js`, `tools/schemas/map-schema.js`, `mods/ampang/overlay/index.html`, active pin `manifest.json` + `COVERAGE.md` + `features.geojson`, Phase 14 `14-LOCKS.md`.

### Secondary (MEDIUM confidence)
- Prior phase research (`SUMMARY.md` confidence assessment: HIGH on existing contracts) for bundle loader semantics (`OX` segment iteration, `boe` solidity rule, square-span trap) — re-verified where load-bearing (metro roads invariant, Ampang texture values).

### Tertiary (LOW confidence)
- None relied upon. Production-graph exact counts/spawn index are flagged as A1 with tolerances rather than asserted from the prototype.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - no new dependencies; versions measured on disk (sharp declaration gap flagged)
- Architecture: HIGH - splice measured end-to-end on temp copy; deploy/serve/verify touchpoints grep-verified; graph algorithm prototyped on real pin data
- Pitfalls: HIGH - each pitfall tied to a measured artifact (orphan bundle, metro clone, vertex-distance metric, 29 grade-separated crossings)

**Research date:** 2026-12-07
**Valid until:** 2026-12-21 (stable codebase contracts; revisit if bundle/pin changes)
