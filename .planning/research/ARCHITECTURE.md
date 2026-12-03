# Architecture Research

**Domain:** Modding a captured, minified Three.js/WebGPU driving game (title-first boot, in-place world selection, denser map geometry)
**Researched:** 2026-12-03
**Milestone:** v2.0 — Title-First Boot & Ampang Map v2
**Confidence:** HIGH (every claim below is read from the actual patched bundle, toolkit, and generator source, with file:line evidence)

---

## The Core Architectural Problem (read this first)

The captured game has **no separate title-first boot**. The whole 3D scene is built unconditionally at module-eval, and the title screen (`tie`) is only mounted **at the very end** of the heavy boot (`iie`, the last call inside `Mce`). Combined with `?map=` being captured **once at module-eval** into a const, this creates three hard constraints that drive every v2.0 decision:

| Constraint | Evidence | Consequence for v2.0 |
|---|---|---|
| Scene boots before title | `Mce(tk).catch(...)` runs at module eval; `iie(...)` (which calls `tie`) is the last statement inside `Mce` | Title-first is impossible without a **boot guard** that defers `Mce` |
| Map choice is frozen at module load | `Rm=(…get("map")==="ampang")?"/maps/ampang/":"/maps/metro/"` (line 611); `isAmpang` IIFE at line 603 rewrites mission/race/sigil coords once | Same-page world switch requires a **page reload OR re-running module-level logic** — the bundle cannot switch maps in place |
| `chooseWorld` reloads for any non-current world | `if(w!==cur){…location.href=u.toString();return;}` (line 1483) | Default path is always `metro`; picking `ampang` **always** reloads, picking `metro` from a metro-default page is a no-op |
| Serve router mutates a **process-global** map | `let activeMap='metro'` mutated by every `?map=` / `/__map/` request (`toolkit/lib/serve.js:40,47-60`) | Concurrent/reordered requests swap worlds mid-load → the "wrong content after reload" symptom |

**Governing decision for the milestone:** keep the bundle's map selection mechanism (const-from-`?map=`) and make the **title screen a static, pre-bundle artifact** that owns the world choice *before* the bundle ever loads. That is the only approach that (a) gives true title-first, (b) needs no in-bundle runtime map swap, and (c) stays inside the "no patching bundle logic where possible" constraint.

---

## Standard Architecture (target v2.0)

### System Overview

```
┌───────────────────────────────────────────────────────────────────────┐
│  LAYER 0 — Static shell  (index.html, NO game bundle yet)              │
│  ┌─────────────────────────────────────────────────────────────────┐   │
│  │  #boot-title  (same DOM/styles as tie(): CYBER_ / AMPUNK,        │   │
│  │               ENTER METRO / ENTER AMPUNK, rain-glass CSS)        │   │
│  │  boot-guard.js  ◄── reads ?map / sessionStorage, decides boot    │   │
│  └───────────────┬─────────────────────────────────────────────────┘   │
│                  │ click "ENTER <world>"                                │
│                  ▼                                                      │
├───────────────────────────────────────────────────────────────────────┤
│  LAYER 1 — Boot guard  (new, static JS)                                │
│    • persist chosen world  → sessionStorage['ampunk.map']  (primary)   │
│                                + URL ?map=<world>          (audit)     │
│    • rewrite location with ?map=<world>  (replaceState OR navigate)    │
│    • remove #boot-title, inject <script type=module src=index-…js>     │
│    • if ?map already present on first load → skip title, boot directly │
│                  │                                                      │
│                  ▼                                                      │
├───────────────────────────────────────────────────────────────────────┤
│  LAYER 2 — Game bundle (unchanged selection logic)                     │
│    Rm / isAmpang consts read ?map= at module-eval  (lines 603, 611)    │
│    Mce() boots scene; iie()→tie() sees Xi.intro=false → skip title     │
│    zX() fetches `${Rm}map.json`, `${Rm}texture`, `${Rm}minimap`        │
│                  │                                                      │
│                  ▼                                                      │
├───────────────────────────────────────────────────────────────────────┤
│  LAYER 3 — Static serve (stateless per request)                        │
│    /maps/metro/*        → captured metro map (real metro world)        │
│    /maps/ampang/*       → Ampang map v2 (generated)                    │
│    /models/game/city/*  → kit.glb + kit.json (forma-authored v2)       │
│    NO activeMap mutation. Request path fully determines response.      │
└───────────────────────────────────────────────────────────────────────┘
```

### Component Responsibilities

| Component | New / Modified | Responsibility | Evidence / anchor |
|---|---|---|---|
| **Static title shell** (`#boot-title` in `index.html` + CSS) | **NEW** | Render CYBER_AMPUNK title + two ENTER buttons with zero WebGPU/map fetch | Mirror `tie()` markup at bundle line 1474–1481 |
| **boot-guard script** | **NEW** | Own world choice, persist it, gate bundle injection; skip title when `?map` already set | New file, e.g. `mods/ampang/overlay/boot-guard.js` (or inlined in overlay `index.html`) |
| **bundle `chooseWorld` / `tie`** | **MODIFIED (minimal)** | No longer the world chooser — must not `location.href` reload; should just call its `onStart` (`r()`), or be bypassed entirely when `Xi.intro` is off | bundle line 1483 (the `if(w!==cur)…location.href` branch) |
| **`Xi.intro` flag** | **REUSED** | When guard boots directly (world already chosen) set `?nointro` so `f()` in `iie` takes the no-title path | `Xi={…intro:!kp.has("nointro")…}` line 615; `f(){Xi.intro?await h():await d()}` line 1483 |
| **serve router** (`toolkit/lib/serve.js`) | **MODIFIED** | Delete `let activeMap` + `?map=`/`/__map/` mutation; serve strictly by path | lines 40, 46–61, 65–68 |
| **verify harness** (`toolkit/lib/verify.js`) | **MODIFIED** | Expect the *static* title (no canvas yet); assert no map.json fetch before click; assert fetch after click matches chosen world with no reload | lines 46–79 (`runScenario`), 242–253 (map.json response spy) |
| **map generator** (`tools/generate-map.js`) | **MODIFIED** | Emit v2 landmarks (KL Tower, Saloma Link, Batu Caves, streetscape) + denser placements; keep bounds contract | lines 202–249 (map assembly), 460–499 (output) |
| **kit source + merge** (`tools/merge-into-kit.js`, forma assets) | **MODIFIED / EXTENDED** | New forma-authored GLBs merged as tower/prop entries; `_MATID` + shared-material contract unchanged | lines 32–91 |
| **forma toolchain** (MCP + CLI) | **NEW** (dev-only) | Author/validate GLB landmarks headlessly | Out-of-bundle; see PROJECT.md constraint on forma |

---

## Integration Points (file:line evidence)

### 1. Boot sequencing — where the title lives today

- **Heavy boot is unconditional:** `const tk=Fee(); Mce(tk).catch(...)` executes the moment the module is evaluated (bundle **line 1892**, immediately before `async function Mce`). `Fee()` builds the `#app-loader` overlay (**line 756**).
- **Title mounts last:** `iie({pipeline,renderer,loaderOverlay,beforeReveal,onSettled,revealAppUi,world})` is the final call in `Mce` (bundle **line 1892**, ~offset 7596). Inside `iie.h()`, `tie({scrim,onStart})` is created (**line 1483**).
- **`tie`'s buttons start `disabled` and enable after gsap** (`onComplete:()=>{btns.forEach(b=>b.disabled=!1)}`, line 1483) — the verify harness already depends on this (`toolkit/lib/verify.js:60-69`).

**Integration point:** the static title shell must render *before* `Mce` is even called. Because `Mce` is fired at module-eval of the bundle, the guard must control **whether the bundle script is injected at all**.

### 2. World selection — where the choice is frozen

- **`?map=` const at module eval:** `const Rm=(…get("map")==="ampang")?"/maps/ampang/":"/maps/metro/"` (**line 611**). This single constant feeds `fetch(\`${Rm}map.json\`)`, `loadAsync(\`${Rm}${texture.url}\`)`, and minimap `${Rm}${minimap.url}` inside `zX` (**line 611**).
- **Data remap at module eval:** `(function(){const isAmpang=…get("map")==="ampang";if(!isAmpang)return; …Gf/pl/ko.forEach rewrite start/route/anchor})()` (**lines 602–610**). This is the deterministic content switch between metro coords and Ampang coords.
- **`chooseWorld` reload path:** `const cur=(…get("map")==="ampang")?"ampang":"metro"; if(w!==cur){u.searchParams.set("map",w);location.href=u.toString();return;}` (**line 1483**). Note `cur` defaults to `"metro"`, so on a default (no `?map`) page, **every** venue except metro triggers a reload.

**Integration point:** because `Rm`/`isAmpang` are read exactly once at import, an *in-place* switch (no reload) would require re-evaluating module-level state — impossible without re-running the whole bundle. Therefore **"in-place" = "the guard changes `?map` then (re)loads the document, but the user never sees the title re-init because the guard skips the title on load #2"**. That is the deterministic, bundle-compatible interpretation of "no `location.href` reload, no title re-init": the *game* loads once, the *title* shows once. (If a true single-document swap is later required, it demands a re-entrant city loader — a much larger change; call it out as a separate spike, out of v2.0 scope.)

### 3. Serve routing — where the global mutation corrupts worlds

- `let activeMap='metro'` (**serve.js:40**); every request with `?map=metro|ampang` reassigns it (**serve.js:47-50**); `/__map/<name>` reassigns it (**serve.js:53-61**); `/maps/metro/*` is rewritten to `/maps/<activeMap>/*` only when `activeMap!=='metro'` (**serve.js:65-68**).
- **Why it breaks:** the bundle's `Rm` already resolves to `/maps/ampang/` when `?map=ampang`, so the **only** requests to `/maps/metro/*` arrive when the chosen world is metro. The router rewrite then depends on a global that a *different* in-flight request (or a stale `?map` on a sub-resource) may have flipped. E.g. the map.json fetch and the texture fetch can straddle a selection change → map.json from ampang, landuse from metro ("wrong content"). `Cache-Control: no-store` (serve.js:76) makes this worse by forcing a re-fetch each time.

**Integration point:** make the router **stateless** — the request path is the sole truth. `/maps/ampang/*` → ampang dir; `/maps/metro/*` → metro dir. Keep `/__map/` only if it's read-only introspection, never selection.

### 4. Map geometry — where v2 content is produced

- Generator is single-seeded (`mulberry32`, **generate-map.js:20-27**), writes `maps/ampang/map.json` **and** `maps/metro/map.json` (same JSON, **lines 481-489**) plus minimap & landuse PNGs (`texture.url='landuse.png'` line 221, `minimap.url='minimap.png'` line 227).
- Landmarks are stride-6 placement arrays keyed to kit asset names: `map.landmarks.assets=['twr_klcc_1','twr_klcc_2']` (**line 461**) → must match merged kit mesh names (`merge-into-kit.js` `NAME_RE=/twr_cube|twr_klcc/`, line 22).
- `merge-into-kit.js` appends `towers` entries to a copy of the captured `kit.json` and merges GLB into a copy of `captures/live/.../kit.glb` (**lines 32-92**), enforcing shared material + `_MATID` (**lines 57-71**).

**Integration point:** v2 landmarks = new names in `map.landmarks.assets` + matching `kit.json.towers`/props entries + forma GLBs merged with the same `_MATID` contract. Minimap/landuse must be regenerated *after* geometry, from the generator, so bounds/placement stay valid.

---

## Data Flow

### Boot flow (target v2.0)

```
Player opens /                         Player opens /?map=ampang
        │                                       │
        ▼                                       ▼
 [static index.html]                    [bundle boots directly,
  #boot-title visible                    Xi.intro=false path,
  (no canvas, no fetch)                  title skipped]
        │ click ENTER AMPUNK
        ▼
 [boot-guard.js chooseWorld('ampang')]
        │ sessionStorage['ampunk.map']='ampang'  (cache intent)
        │ URL → ?map=ampang  (+ &nointro)
        ▼
 document reload → bundle module-eval:
   Rm = '/maps/ampang/'      (line 611)
   isAmpang IIFE remaps coords (603-610)
   Mce() boots; iie→f(): Xi.intro=false → d() (no title)
        │
        ▼
 zX() fetches /maps/ampang/map.json, landuse.png, minimap.png
   serve returns strictly by path (no activeMap)
```

### World-selection state precedence (decide explicitly — see Gaps)

The guard must read, in order (first match wins):

1. `?map=ampang|metro` in URL → explicit intent (shareable, verify-friendly). **Recommended primary source.**
2. `sessionStorage['ampunk.map']` → survives reloads in the same tab (so a defensive reload doesn't lose intent).
3. Default → show title (no map chosen yet).

> **Why this order:** URL is the only source the *verify harness and shareable links* can control; sessionStorage alone makes `verify --map-name ampang` unable to drive selection. PROJECT.md Context explicitly flags "serve router is a process-global" as the corruption cause; moving selection truth to **per-document** state (URL + sessionStorage) is the structural fix.

### Map data flow (generator → disk → serve → bundle)

```
tools/generate-map.js (seeded)
   ├─ maps/ampang/map.json  ─┐
   ├─ maps/ampang/minimap.png│  overlay
   ├─ maps/ampang/landuse.png│
   ├─ maps/metro/*   (identical JSON — metro is the *real* captured world at deploy unless overlaid)  ← SEE GAP
   └─ mod.mod.json
forma GLBs ──► merge-into-kit.js ──► models/game/city/{kit.glb,kit.json}
                                         │
toolkit deploy (captures + overlay) ─────┘
                                         │
toolkit serve (stateless path routing) ──► bundle zX(): `${Rm}map.json` + kit
```

### Key data flows

1. **World choice:** static title → guard → URL/session → bundle consts (`Rm`, `isAmpang`). One-way; the bundle never changes it at runtime.
2. **Content resolution:** request path → serve file (no global). map.json describes nodes/roads/buildings/towers/landmarks; kit.json+kit.glb resolve mesh names referenced by stride arrays in map.json.
3. **Verification:** `toolkit verify` spawns fresh Chrome + internal serve, spies `/\/maps\/(metro|ampang)\/map\.json$/` responses (`verify.js:245-252`), reads `expectedMapName` from disk map.json or `--map-name` (`verify.js:175-182`).

---

## New vs Modified (explicit)

### NEW components
- **Static title shell** in `mods/ampang/overlay/index.html` (`#boot-title` markup + own CSS; reused visual style from `intro-*` classes) — no JS bundle needed to paint.
- **`boot-guard.js`** (static, non-module or classic script before the bundle tag): chooseWorld → persist → rewrite URL → inject bundle. Must be **pure/no framework**, matches `serve.mjs` "dependency-free" convention.
- **`docs/` or `.planning/research/` note on map-choice precedence** (URL > sessionStorage > title) for future rebuilds.
- **forma authoring definitions** for v2 landmarks (KL Tower, Saloma Link, Batu Caves, LRT station, Ampang Point streetscape) — dev-only, never shipped in-game build.

### MODIFIED components
- **Bundle `chooseWorld`** (bundle line 1483): neutralize the `location.href` branch. Either the guard owns navigation (bundle `chooseWorld` unreachable because title never mounts in guard flow), or the branch is replaced with a no-reload `onStart` call. **Pick: bypass** — when the guard runs, `Xi.intro` is false so `tie` never mounts; the only world chooser is the guard. This keeps bundle edits to the absolute minimum (the title-first flow path).
- **`Xi.intro` consumption:** guard must set `&nointro` (or equivalent) so `iie`'s `f()` chooses `d()` (no title) on the boot load (`line 1483`).
- **`toolkit/lib/serve.js`:** remove `activeMap`; serve by path (lines 40, 47-68). `/__map/` becomes read-only or removed.
- **`toolkit/lib/verify.js`:** new assertions (below).
- **`tools/generate-map.js`:** landmarks + density; regenerate minimap/landuse; do **not** overwrite metro with Ampang JSON at deploy (see Gap).
- **`tools/merge-into-kit.js`:** extend `NAME_RE`/entries for new landmark meshes; keep `_MATID` contract.

---

## Verification Harness Changes (must land alongside boot fix)

The current harness assumes the title **is the bundle's** title (clicks `button.intro-button[data-world]`, waits for `?map=`, `verify.js:60-78`). Under title-first, the title is the **static** one and there is no `data-world` on bundle buttons pre-boot.

New verification assertions (each maps to a v2 requirement):

| Assertion | How | Guards requirement |
|---|---|---|
| Title renders with **no canvas** and **no map.json fetch** | After `goto('/')`, before click: `canvas count===0` AND response spy saw no `/maps/*/map.json` | "title renders before any 3D/map init" |
| Clicking ENTER AMPUNK → exactly **one** `/maps/ampang/map.json` fetch, **zero** `/maps/metro/map.json` | Response spy (`verify.js:245`) filters by path | deterministic content + no metro preload |
| No full reload on click (or exactly one reload that lands already-in-world) | Count `page.frames`/navigation events; assert title not re-shown (`/THROUGH THE GLASS/` absent after) | "no title re-init" |
| `observedMapName === 'ampang'` (from map.json body) | existing marker (`verify.js:249`) | correct world after pick |
| Serve statelessness: request `/maps/ampang/map.json` and `/maps/metro/map.json` **simultaneously** → each returns its own `name` | new direct-fetch unit test | kills the `activeMap` race |
| Button label reads **ENTER AMPUNK** but URL/data id stays `ampang` | DOM text vs `?map=ampang` | display-only rename |
| Minimap/landuse bounds match map.json bounds | generator self-check | regenerated maps valid |

---

## Suggested Build Order (dependencies)

The gate rule: **boot fix precedes any map-content verification** — you cannot verify Ampang geometry until the pick deterministically lands you in Ampang with no reload.

1. **Phase A — Serve statelessness (foundation, no visible change).**
   - Modify `toolkit/lib/serve.js` to path-only routing; add simultaneous-fetch test.
   - Why first: removing the global removes the "wrong content" race that would make every later content test flaky. Independent of UI.
   - Verify: unit test PASS.

2. **Phase B — Title-first boot guard + static title shell.**
   - New `#boot-title` + `boot-guard.js`; neutralize bundle title path via `&nointro` on boot load.
   - Why before content: establishes deterministic world selection and the boot contract the verify harness needs.
   - Verify: "title with no canvas / no fetch", "one reload, no title re-init", label rename.
   - **Risk to spike here:** confirm `&nointro` path (`iie.f()` → `d()`) fully reveals app UI without the title's `onSettled`/story opening. The story briefing (`beforeReveal:T.story.playOpening()`) is wired to the *intro* path (line 1483/1892); bypassing the title may skip the opening story message. Decide: re-trigger `T.story.playOpening()` after direct boot, or accept skipping it. (PROJECT.md: "New missions/dialogue deferred" → acceptable to skip, but verify HUD still reveals.)

3. **Phase C — Verify harness update.**
   - Rewrite `runScenario` boot section for static title; add the assertions table above.
   - Depends on A (stateless serve) + B (boot contract).

4. **Phase D — Map v2 geometry (generator + forma kit).**
   - forma GLBs for KL Tower, Saloma Link, Batu Caves, LRT station, streetscape; merge via `merge-into-kit.js` (extend `NAME_RE`/entries, keep `_MATID`).
   - Extend `generate-map.js` landmarks.assets + density; regenerate minimap/landuse; keep bounds/spawn contract.
   - Depends on C so content is verifiable.
   - Verify: existing markers + minimap bounds check + draw-call budget screenshot.

5. **Phase E — Polish (neon/signage/rain density, LRT trains).**
   - Generator density tuning + kit props; re-run D's generator & verification.
   - Depends on D.

**Why this order:** A and B are independent and unblock everything; C turns the boot into a testable contract; D/E are pure content and only meaningful once selection is deterministic. Doing content first would re-verify "wrong map after reload" forever.

---

## Where each v2.0 scope item lands

| v2.0 scope item | Component | File(s) |
|---|---|---|
| Title-first bootstrap (no WebGPU/map fetch) | Static title shell + boot guard | `mods/ampang/overlay/index.html`, `boot-guard.js` |
| In-place world selection (no reload/title re-init) | Boot guard + `Xi.intro`/`&nointro` | `boot-guard.js`, bundle `Xi` (line 615) consumed, keep bundle line 1483 out of path |
| Deterministic map content after selection | Serve stateless + URL-primary state | `toolkit/lib/serve.js`, `boot-guard.js` |
| Display-only ENTER AMPUNK (id stays `ampang`) | Static title shell label + `data-world="ampang"` | `index.html` shell |
| Forma MCP + repo tooling | Dev toolchain (out of bundle) | forma MCP config, `assets-src/` |
| KL landmarks | Generator landmarks + forma GLBs + kit merge | `tools/generate-map.js` (line 461), `tools/merge-into-kit.js`, `models/game/city/*` |
| Density/ambience polish | Generator placements + kit props | `tools/generate-map.js` |
| Minimap/landuse regeneration | Generator output | `tools/generate-map.js` (lines 481-489, 221/227) |
| In-browser verification | Verify harness | `toolkit/lib/verify.js` (lines 46-79, 242-290) |

---

## Scaling Considerations (draw-call / budget — the "scale" for this domain)

| Concern | Current | v2.0 adjustment |
|---|---|---|
| Draw calls | City kit uses instancing + LOD (`Dd({...lodDistances...})`, line 611) | New landmarks must be **separate low-count instances / LODs**, not unique high-poly meshes; follow `kit.json` `lods` entries (`merge-into-kit.js:88`) |
| Texture memory | KTX2 plaster set | New landmark textures KTX2 or GLB-PBR; avoid raw PNG |
| Boot time | Heavy scene before title | Title-first **removes** the wasted metro preload → strictly better |
| Serve cost | `no-store` re-fetch each request | Keep `no-store` for dev; statelessness removes the race, not the caching |

**First bottleneck:** draw-call budget on WebGPU when adding dense signage + landmarks. Mitigation: instanced props + LOD meshes in kit; gate density by the existing `cityLodScale`/`cityDrawDistance` knobs in `Se` config (line 599).

---

## Anti-Patterns (specific to this milestone)

### Anti-Pattern 1: "In-place" implemented by swapping the city module at runtime
**What people do:** try to re-run `zX()` with a new map after the scene is up to avoid a reload.
**Why it's wrong:** `Rm`, `isAmpang`, the mission/race/sigil data remap, and `Se` map sizing are all **module-eval consts** (lines 599-611). Re-running `zX` mid-session leaves physics colliders, mission coords, and saved progress bound to the old map → corrupt state.
**Do this instead:** keep the const-from-`?map=` model; the guard changes `?map` and reloads the *document* once; the *title* is the only thing that must not re-init (because it lives in the static shell / is skipped via `&nointro`).

### Anti-Pattern 2: Server-side global "active map"
**What people do:** `let activeMap` mutated per request (current `serve.js:40`).
**Why it's wrong:** non-deterministic under concurrency/reordering; sub-resource requests can straddle a flip → mixed worlds.
**Do this instead:** stateless path routing; selection truth is per-document (URL/sessionStorage).

### Anti-Pattern 3: Selecting world in sessionStorage only
**What people do:** guard writes only `sessionStorage`, no URL.
**Why it's wrong:** `toolkit verify --map-name ampang` cannot drive selection; shareable links break; reloads in a fresh tab lose intent.
**Do this instead:** URL `?map=` is the primary, sessionStorage is a reload-safety mirror.

### Anti-Pattern 4: Regenerating Ampang into `maps/metro/map.json`
**What people do:** keep `generate-map.js` writing Ampang JSON to the metro dir (current lines 482-488).
**Why it's wrong:** destroys the real captured metro world whenever the Ampang mod is deployed over `captures/live`; conflates the two worlds the title now distinguishes.
**Do this instead:** write Ampang to `maps/ampang/` only; let metro remain the captured `captures/live/maps/metro/` (or a separate metro overlay). Decide explicitly (see Gaps).

---

## Gaps to Address (need decisions before planning)

1. **Metro world source of truth.** Today `generate-map.js` writes identical Ampang JSON into both `maps/ampang` and `maps/metro`. With title-first offering *both* worlds, metro should be the genuine captured metro map, not an Ampang copy. Decide: does deploy keep `captures/live/maps/metro` untouched (and stop generator touching it), or is metro a deliberate re-theme? This affects the deterministic-content requirement and the verify `expectedMapName` (`verify.js:175-182` reads `maps/metro/map.json`).
2. **True single-document switch vs one-reload.** The milestone text says "no `location.href` reload". This research recommends: **one document load, title never re-inits** (the only bundle-compatible meaning). Confirm the requirement intends "no *user-visible* reload / no *title* re-init" rather than a literal zero-navigation swap. If literal zero-navigation is required, it is a separate larger spike (re-entrant loader) and conflicts with the "don't patch bundle logic" constraint — flag for out-of-scope.
3. **Story opening on direct boot.** `beforeReveal:T.story.playOpening()` is tied to the intro path (line 1483/1892). Bypassing title via `&nointro` may skip the NYX briefing. Decide skip (matches "dialogue deferred") vs re-trigger post-boot.
4. **`?nointro` semantics coupling.** Guard relies on `Xi.intro=!kp.has("nointro")` (line 615). Confirm no other code branches on `?nointro` that would alter gameplay (search needed during planning).
5. **forma → GLB naming/scale contract.** Landmark kit entries must match `map.landmarks.assets` names and stride-6 placements; forma export must produce scene-linked nodes and a compatible LOD set (mirror `merge-into-kit.js` scene linkage, lines 37-45).

---

## Sources

- `mods/ampang/overlay/assets/index-BF0aHqAk.js` — line 613 (`Xi` cityMode flags), 615 (`Xi.intro`), 599–611 (`Se` config, `isAmpang` remap IIFE, `Rm` map base), 1471–1483 (`tie`, `chooseWorld`, `iie`), 1892 (`Mce` boot, unconditional invocation, `iie` last call), 756 (`Fee` loader overlay).
- `toolkit/lib/serve.js` — lines 40, 46–68 (global `activeMap`, `?map=` and `/__map/` mutation, `/maps/metro` rewrite), 76 (`no-store`).
- `toolkit/lib/verify.js` — lines 46–79 (`runScenario` world select), 175–182 (`expectedMapName`), 242–253 (map.json response spy), 270–293 (markers/verdict).
- `tools/generate-map.js` — lines 10–27 (bounds, seed), 202–249 (map assembly), 460–499 (landmarks, output to `maps/ampang` + `maps/metro`), 221/227 (landuse/minimap urls).
- `tools/merge-into-kit.js` — lines 32–92 (GLB merge, `_MATID`, kit.json towers append).
- `toolkit/lib/deploy.js` — lines 17–56 (overlay apply over pristine capture).
- `.planning/PROJECT.md` — v2.0 target features, Constraints (Performance, no-rebuild), Context (boot-order finding line 80).
- `.planning/codebase/ARCHITECTURE.md` — §2 world/metro city kit, §3 offline-server.

---
*Architecture research for: threejs-punk Ampang v2.0 (title-first boot, in-place world select, map v2 geometry)*
*Researched: 2026-12-03*
