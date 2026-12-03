# Pitfalls Research

**Domain:** Adding title-first boot + in-place world selection (no reload), swapping Blender for forma as the GLB authoring tool, and densifying the existing Ampang city-kit map — inside a **captured, minified Three.js/WebGPU game** loaded through a **stateful static server**.
**Researched:** 2026-12-03
**Milestone:** v2.0 (continues from v1.1 Phase 9)
**Confidence:** HIGH (bundle behavior, serve router, verify harness and the mod overlay were read directly). forma export capabilities: MEDIUM (verified against upstream README; not yet exercised in-repo).

> All bundle claims below are cited as `index-BF0aHqAk.js` offset context and deobfuscated line refs from `docs/engine/map-city-kit.md`. The bundle is the ground truth — treat these as the contract the mod must satisfy.

---

## Pre-read: how this system is actually wired (so the pitfalls make sense)

These facts drive every pitfall below. They were confirmed by reading the code, not assumed:

| Fact | Where | Why it matters |
|---|---|---|
| Map path `Rm` is computed **once at module-eval** from `?map=` (`"ampang" ? "/maps/ampang/" : "/maps/metro/"`). | `index-BF0aHqAk.js` ~off 1285885 | You cannot change the world by mutating a variable later; `Rm` is frozen. An in-place switch either reloads with `?map=` or re-runs the whole `zX()` city builder against the same `Rm`. |
| **There is no server-side `/maps/ampang/`.** The only map directory in the capture is `/maps/metro/`. | overlay ships `maps/ampang/` only as content; capture has only `maps/metro/` | In the real game (no router), `/maps/ampang/` 404s — this is why the router exists. It also means the capture's `maps/metro/map.json` should normally be the **metro** map, not ampang. |
| `chooseWorld(w)` does `location.href` only when `w !== cur`, where `cur` is read from `?map=`. Otherwise it calls the boot continuation **in place**. | `chooseWorld` ~off 1675803 | The "no reload" goal is partly already reachable: if the chosen world equals the URL's world, no reload happens. The bug is that on a fresh `/?` the world is "metro", so picking AMPANG always reloads. |
| The city builder `zX()` is called **once** from `mJ()` (on boot). The intro `iie().run()` calls `H.run()` → `tie().onStart` — the 3D world already exists by the time buttons enable. | `mJ` / `iie` ~off 1677514 | This is the double-boot / "title re-mount" trap. The world is **loaded before** the title; "title-first" means moving this ordering, not just hiding a button. |
| `cityApi.dispose()` exists and tears down every instancer **and** `root.removeFromParent()`. | `cityApi` dispose ~off 69860+ (`A.dispose(),g.dispose(),…,a.removeFromParent()`) | A clean in-place world swap is possible **only** if you dispose the old `cityApi`, drop its colliders, and re-run `zX()`. Skipping any teardown leaks GPU + CPU state. |
| The intro is **rain-glass + gsap timeline**, letters are split into `<span>`s, and a keydown/Enter handler is registered with `capture:true` on `window`. `destroy()` removes listeners. | `tie()` / `chooseWorld` | Re-mounting the intro without `destroy()` stacks Enter handlers → one keypress fires multiple world selections. |
| Audio resume is wired to **the click/Enter on the world button**: `(x=Tu.getContext()).resume()` inside the keydown handler. | `chooseWorld` click handler | If you replace the intro's button flow, you can lose the only user-gesture that unlocks WebAudio. |
| `mods/ampang/overlay/maps/metro/map.json` has `"name": "ampang"` (byte-identical to `maps/ampang/map.json`). | overlay files | **This is the literal root cause of "wrong content after reload" in the verify harness** — see Pitfall 2. |
| `toolkit verify` derives `expectedMapName` from `dir/maps/metro/map.json`, then **clicks** the `button.intro-button[data-world]` and **requires** `enteredWorld`. | `toolkit/lib/verify.js:57-79, 174-290` | Once the title no longer auto-boots a world, this harness **cannot pass** unless it learns a new entry step. |
| `serve.js` keeps `activeMap` as a **module-level `let`**; every request with `?map=metro|ampang` mutates it. | `toolkit/lib/serve.js:40-50` | Process-global mutable state → last-writer-wins on the path rewrite, even when two browser tabs disagree. |
| forma exports **glTF 2.0 Y-up GLB with PBR + LSCM/triplanar UVs; no Draco, no KTX2, no meshopt, no `EXT_meshopt_compression`/`KHR_mesh_quantization`.** | forma README (github wrong-nebula/forma) | The game's kit merge contract + `lintglb` require meshopt + quantization extensions. forma output is the *input*, not the deliverable. |

---

## Critical Pitfalls

### Pitfall 1: Treating "title-first" as "hide the button" instead of "defer boot"

**What goes wrong:**
The team adds a CSS/HTML title overlay that covers the canvas, but the city still boots underneath it. Result: the title screen still pays the full `zX()` cost (kit.glb download, all KTX2, instancer build, `[metro]` log, shader prewarm), the WebGPU device is still created before the player picks, and memory/perf budget for the title is unchanged. Worse, because `mJ()` already ran, `cityApi` is live when the player "chooses" — and any attempt to swap it later is a live-world teardown, not a cold boot.

**Why it happens:**
The intro overlay (`tie()`/`iie`) is *part of the boot pipeline* — `iie.run()` is called at the very end of `mJ`'s continuation (`await H.run()` after `q.startLoop()`). Developers see "intro appears late (~6.7s)" and assume it's a first-paint title, so they style it rather than re-ordering the pipeline. The canvas is created early by the renderer; the title merely sits on top.

**How to avoid:**
- Define "title-first" *behaviorally*: at title time, **no** `createRenderContext("webgpu")`, **no** fetch of `map.json`/`kit.glb`/`*.ktx2`, **no** `[metro]` console line. These must be page-load-time assertions, not screenshots.
- Because the bundle is minified and `mJ` is monolithic, the practical lever is **`?nointro` + `Xi.cityMode` gating** or a **minimal, documented, guarded patch** that splits "create renderer + run intro" from "load world". Treat that patch as a first-class deliverable with a hash pin (see Pitfall 8) — do not stitch CSS over the boot.
- Keep a static HTML title (in `index.html` `<body>`, before the module script tag) as the *guaranteed* first paint, then let JS mount the interactive layer. The capture's `index.html` currently has only a `<noscript>` — this is your safe insertion point.

**Warning signs:**
- Network panel at `/` shows `/models/game/city/kit.glb`, `plaster_*.ktx2`, `map.json` **before** any button click.
- `[metro]` appears in console before the title is interactive.
- Title screenshot renders fine but `performance.memory` / GPU memory is already high.

**Phase to address:** Phase 10 (title-first bootstrap). Re-assert in Phase 13 verify.

---

### Pitfall 2: "Wrong content after reload" mis-diagnosed as a cache bug (it's a naming + global-state bug)

**What goes wrong:**
This is the flagship symptom. After selecting a world, the page reloads/relaunches and shows the wrong map — sometimes metro content behind an ampang label, sometimes vice-versa, sometimes deterministically wrong. Teams reach for cache-busting and PWA clearing, but `serve.js` already sends `Cache-Control: no-store`. The real causes are two, compounded:

1. **Metadata lying:** `mods/ampang/overlay/maps/metro/map.json` is byte-identical to `maps/ampang/map.json` and has `"name": "ampang"`. So the capture's canonical `/maps/metro/` now *serves an ampang map under a metro path*. Verify reads `dir/maps/metro/map.json` for `expectedMapName` → gets `"ampang"`; the game fetches `/maps/metro/map.json` → also `"ampang"` → `mapNameMatches` *passes* while the **semantics are inverted**.

2. **Shared mutable `activeMap`:** `serve.js` `let activeMap='metro'` is process-global. `?map=metro` on one request and `?map=ampang` on the next (two tabs, a retry, the asset prefetcher, or the document reload racing an in-flight asset request) flip the rewrite for *subsequent* requests. The document HTML itself is never swapped (only `/maps/metro/*` paths), so a page whose `?map=metro` can load *ampang* `map.json` if `activeMap` was set to `ampang` by an earlier/parallel request. This is a textbook last-writer-wins race on a mutable global.

**Why it happens:**
The router was built to "swap world content under the hardcoded `/maps/metro/` path", so the author copied ampang content into `maps/metro/` for convenience — but left the `name` field as `"ampang"`. Combined with a process-global `activeMap`, the served *name* and the served *content* can disagree, and the harness only checks name == name.

**How to avoid:**
- **Make map identity explicit and consistent.** Capture `maps/metro/map.json` must stay `"name":"metro"`. Ampangs live only in `maps/ampang/map.json` with `"name":"ampang"`. Do not duplicate content across paths to "make it work".
- **Remove the process-global.** Derive the active world **per request** from `?map=` (or a per-session cookie/header), or make `activeMap` per-browser-session by setting a `Set-Cookie: world=…` on the document request and reading it for asset requests. Never let two tabs share one `let`.
- **Add a regression assertion** in verify: the served `map.json.name` must equal the URL's intended world *and* the path it was served from (`/maps/<world>/map.json`). Store both `observedMapName` and `observedMapPath` (verify already captures `observedMapPath` but does not assert it — make it assert).

**Warning signs:**
- `mapNameMatches` is green yet the visible map is wrong.
- Two tabs with different `?map=` show cross-contaminated geometry.
- Flip-flopping map on rapid reload.

**Phase to address:** Phase 11 (deterministic map content). The `activeMap` refactor belongs there; the naming fix can ship almost immediately (Phase 10 hygiene).

---

### Pitfall 3: Naïve in-place `zX()` re-run → double boot, leaked GPU objects, duplicate `[metro]`, stuck Overlay

**What goes wrong:**
To avoid `location.href`, the team calls the city builder again (`zX()`) and adds the new `cityApi.root` to the scene without disposing the old one. Symptoms: two cities rendered (z-fighting/overlap), doubled draw calls, bodies from the old map still in the Rapier world (car falls through or hits invisible walls), the old `[metro]` instancers still `update()`-ing every frame, and GPU memory climbing on each switch until `device.lost`.

**Why it happens:**
The boot is a one-shot monolith (`mJ`). `zX()` is not written to be idempotent. The *only* correct teardown is `cityApi.dispose()` (which calls every sub-disposer and `root.removeFromParent()`), plus removing the collider proxies (`GX` builds `city-collision-proxy`; `pJ` bundles city + bounds + car colliders). Skipping either leaves the physics world or the render tree stale. `Rm` is also module-frozen, so "load a different world" still fetches the *same* path — you get the same two problems back-to-back.

**How to avoid:**
- Implement a single, well-ordered **`swapWorld(world)`** that mirrors the boot order in reverse:
  1. `oldCityApi.dispose()` → 2. remove old collider proxies (`city-collision-proxy`, bounds collider, car collider) from Rapier → 3. `oldCityApi.root.removeFromParent()` (dispose already does this; verify the parent) → 4. reset spawn/player to the new `map.spawn` → 5. `zX()` fresh → 6. re-bind instancers into `q.startLoop()` world reference (the loop closed over `a` = world; confirm it reads the live reference) → 7. re-run shader warmup (see Pitfall 6).
- Because `Rm` is frozen and there is no `/maps/ampang/` on the real site, decide **explicitly** between: (a) **reload-with-`?map=`** as the supported path (simplest, matches existing bundle logic — and is *not* a bug if the title doesn't re-run), or (b) a **guarded patch** that makes `Rm` a live getter and re-runs the builder. Do **not** half-do (b) — a partial in-place swap is the worst outcome.
- Persist the chosen world (localStorage or URL) so a reload lands on the same world deterministically (defeats Pitfall 2's reload mismatch).

**Warning signs:**
- `[metro]` logs appear more than once per page session.
- Draw-call count (Overlay/Renderer info) roughly doubles after a switch.
- Two `city-collision-proxy` meshes exist.
- `device.lost` after a few switches.

**Phase to address:** Phase 11 (no-reload switching + teardown). Discussed/decided in Phase 10's boot-order design.

---

### Pitfall 4: Losing the user-gesture that unlocks audio (silent world on first "drive")

**What goes wrong:**
The player picks AMPUNK, the world boots "in place", but there is **no sound** — engine, radio, ambience all silent — until they click somewhere random. Autoplay policy blocks WebAudio because the `resume()` was never called on a real gesture, or was called *after* an `await` that lost the gesture context.

**Why it happens:**
Chrome/Safari require `AudioContext.resume()` to run synchronously inside a user gesture. The bundle gets this right today: the world-button keydown handler does `(x=Tu.getContext()).resume()` *inline* before `A()`. Any refactor that adds `await`, defers the resume to a `.then`, or moves the resume into the async boot continuation breaks the gesture chain. Also: if you split title and boot, the click that *chose* the world is the gesture that must resume audio — a later async "boot now" has no gesture.

**How to avoid:**
- Perform `audioContext.resume()` **synchronously in the button click/keydown handler**, before any `await`, exactly like the bundle. Capture the `AudioContext` handle and call `.resume()` directly in the handler stack.
- After resume, assert `audioContext.state === "running"` and surface a warning (not silence) if still `"suspended"`.
- Keep the Enter/Space keyboard path too — keyboard is also a valid gesture but must be handled in the keydown, not on `keyup` after await.

**Warning signs:**
- First-entry browser tab shows muted icon; audio context state `suspended`.
- Sound returns only after clicking empty canvas.

**Phase to address:** Phase 11 (in-place selection UX). Add an audio-state marker to Phase 13 verify.

---

### Pitfall 5: Re-mounting the intro (or forwarding Enter) without tearing down listeners → multi-fire world selection

**What goes wrong:**
After an in-place switch the team wants the title back, or re-shows the intro on a "change world" affordance. They create a second `tie()`/intro without calling the old one's `destroy()`. Now there are two `window` `keydown` listeners (`capture:true`) and two sets of `.intro-button` click listeners. One Enter/Space fires `chooseWorld` twice; `h` (the "already chosen" guard) is per-instance so both instances proceed → double boot, or a reload racing an in-place boot.

**Why it happens:**
The intro is a self-contained closure with its own `destroy()` (kills gsap timeline `d`, `f`; removes keydown + click listeners; removes DOM). Developers building a custom title recreate the DOM but forget the teardown contract. Also `window.addEventListener("keydown", g, !0)` uses capture on `window`, so listeners survive DOM removal unless explicitly removed.

**How to avoid:**
- Keep a single reference to the intro instance; before creating a new one, call `intro.destroy()`; never create two.
- If you build a *custom* title (likely, since the bundle's title is patched anyway), replicate the contract: one `chooseWorld` guard flag, one set of listeners, `destroy()` for every animation and listener.
- Disable buttons immediately on click (`b.disabled = true; pointerEvents="none"`) like the bundle does, so a double-click can't double-fire even before teardown.

**Warning signs:**
- `[metro]` logs twice; two `ENTER pressed` console infos per click.
- Selecting a world sometimes reloads and sometimes doesn't.

**Phase to address:** Phase 11 (intro re-mount), verified Phase 13.

---

### Pitfall 6: Shader/pipeline "COMPILING SHADERS" stall or device loss after an in-place world swap

**What goes wrong:**
In-place swap works once, then the second switch stalls on "COMPILING SHADERS" or throws device-lost. The new world's instanced meshes and the neon post pipeline were not warmed, or the old pipelines/textures weren't released, so the GPU allocates a second full set.

**Why it happens:**
Boot runs `Yle({...})` → sets "COMPILING SHADERS", calls `Ag(renderer, …)` to prewarm, and only then `q.startLoop()`. A hand-rolled swap that just calls `zX()` skips this prewarm (new geometries have uncached pipelines → first frames hitch or async-compile stalls), and treats the title screen as free (it isn't, if you created a renderer). WebGPU also holds pipeline/ texture caches that grow if old `cityApi` is not disposed.

**How to avoid:**
- Reuse the same prewarm step on every swap (call the `Yle`-equivalent / re-run `warmup()` on new `cityApi` and `post`), and show the existing "COMPILING SHADERS" status so the pause is expected.
- Ensure `dispose()` runs before allocating the new world (Pitfall 3) so GPU memory is genuinely freed.
- Because WebGPU is a hard requirement, also handle `device.lost`: the pipeline logger already logs `--- device lost (reason)`; a swap after device loss must fail gracefully to a reload, not hang.

**Warning signs:**
- Second switch takes 2× the first; frame time spikes.
- `device.lost` in console after N switches.
- GPU memory monotonically rising across switches.

**Phase to address:** Phase 11; performance re-check Phase 12 (density) and Phase 13.

---

### Pitfall 7: forma GLB doesn't satisfy the kit merge contract (Y-up/units, missing extensions, multi-material, no LOD)

**What goes wrong:**
Landmarks authored with forma are exported and dropped in, then either the game silently shows nothing (node name didn't match / geometry not merged) or `lintglb`/`merge-into-kit` reject them, or it loads but textures are wrong/black. Common causes stack:

- **Axis/units mismatch:** The game kit is authored in the captured kit's convention (the `hull`/`width`/`height` values and stride placement assume specific world units and a specific up axis). forma exports **glTF 2.0 Y-up**, which is correct for glTF, but the captured kit may have been authored with a different pivot/orientation or be **centered vs base-at-origin**. If forma's pivot is at the mesh center, the landmark will sink half-underground or float.
- **Missing compression extensions:** The captured kit uses `EXT_meshopt_compression` + `KHR_mesh_quantization` (lintglb `REQUIRED_EXTENSIONS`), and `merge-into-kit` runs `weld/quantize/dedup` + meshopt. forma does **not** emit these, so a raw forma GLB fails lintglb's `extensionsUsed` rule and, if merged without the pipeline, may not decode.
- **Multiple materials / PBR vs palette:** The kit uses a **single shared palette material** + `_MATID` attribute (61 palette entries). forma exports PBR materials (likely >1, with its own textures). `merge-into-kit` sets primitives to the *first* kit material and only fills `_MATID` for names matching `NAME_RE=/twr_cube|twr_klcc/` — a new landmark named e.g. `twr_kl_tower` will get **no `_MATID`** and render with whatever default/ palette slot 0 is → wrong colors.
- **No LODs:** lintglb caps LODs at 3 and requires non-increasing tri counts; forma's `decimate()` can produce lod1/lod2, but you must name nodes `_lod1`/`_lod2` and author them explicitly. forma doesn't do this automatically.
- **Textures:** kit textures are KTX2 `plaster_{color,normal,orm}` triple hardcoded. forma PBR maps are PNG. They are not picked up by `v_()` (KTX2-only) and there is no PNG fallback for the city kit. New surfaces must be expressed through the **palette + plaster UVs**, not new PBR maps.

**Why it happens:**
forma optimizes for fast agent-authored geometry, not for a specific game's merge contract. Its README explicitly lists GLB/PBR/UV export; nothing about meshopt, KTX2, `_MATID`, or the palette system. Teams assume "it exports GLB, therefore it drops in".

**How to avoid:**
- Treat forma as an **authoring front-end only**: `forma → .glb (geometry)` then run the **existing Phase 5 pipeline** (`merge-into-kit.js` + compress + quantize + meshopt) to produce the final kit-bound GLB. Never ship the raw forma GLB.
- **Normalize axes/units/pivot** in a deterministic step (e.g. a forma pipe `align` / numeric transform) so the exported landmark's origin sits at its base on the ground plane and its dimensions match `kit.json width/depth/height`. Validate with `forma`'s `section`/`clearance` queries against the intended footprint.
- **Fix the `NAME_RE`**: extend it (or parameterize) so new landmark names (`twr_kl_tower`, `twr_saloma`, `twr_batu_caves`, etc.) get the shared kit material + `_MATID`. Also confirm palette slot selection via `_MATID` value per primitive.
- **Author LODs explicitly** and label `_lod1/_lod2`; run `toolkit lintglb` as a gate.
- **No new PNG textures in the kit** — express detail via palette color/emissive + the plaster triple. If you must add a texture, you must also add a KTX2 converter step (forma won't do it).

**Warning signs:**
- `toolkit lintglb` reports "missing required extension", "materials exceed", or tri-count warnings.
- Landmark half-buried / floating / wrong scale.
- Landmark renders black or flat-gray (material fell back to palette slot 0).
- `node name violates` in lint output.

**Phase to address:** Phase 12 (forma + landmark authoring), with a Phase 10 spike to validate one forma→merge→lint round-trip before scaling to four landmarks.

---

### Pitfall 8: Adding to the kit with the wrong name/registration → invisible landmark or crash

**What goes wrong:**
A new landmark's geometry is in `kit.glb` but it doesn't appear, or the city builder throws. Causes: `map.json landmarks.assets` names an entry that isn't in `kit.json.towers`; `kit.json` entry's `lods[].node` names don't match the actual GLB node names; the GLB node wasn't linked into scene's default scene (the `merge-into-kit` "scene linkage" step uses the **leaf mesh name**, but the `vj` loader walks up to a non-scene parent and keys by that — a mismatch means `o.get(c.node)` returns `undefined` → instancer builds zero instances). Standalone landmark GLB files are **not** loadable — landmarks must be kit towers.

**Why it happens:**
`env.build` (`vj`) keys geometries by mesh name (or nearest non-scene ancestor name) and `kit.json` `lods[].node` must match. `merge-into-kit` links src scene children by name and only assigns material/`_MATID` for names matching `NAME_RE`. Three name spaces must align: GLB node names = `kit.json` `lods[].node` = `map.json` `landmarks.assets` (which === `kit.json.towers[].name`).

**How to avoid:**
- After every merge, **run a consistency check**: for each new tower entry, assert `kit.json.towers[i].name` exists and every `lods[].node` resolves to a GLB node, and that `map.json.landmarks.assets` ⊆ `kit.json.towers[].name`.
- Use `toolkit validate` (map/kit schema) + `lintglb` + a new "resolvable" check as a pack-time gate.
- Keep one source of truth for landmark names (a constants file) used by the forma pipe, kit-json generator, and map generator.

**Warning signs:**
- `[metro]` log shows `landmarks: {count: 0}` or fewer than expected.
- ZERO-instance instanced meshes.
- Silent 404s from a guessed standalone GLB path.

**Phase to address:** Phase 12 (register + validate), Phase 13 (verify count).

---

### Pitfall 9: Kit authoring that silently bypasses instancing → draw-call explosion / WebGPU budget blowout

**What goes wrong:**
New props/buildings are added as standalone meshes or unique geometries, or the kit gains many new tower *definitions* with no LODs. Each collection is meant to be **one InstancedMesh per geometry per LOD** (`Dd`). If landmarks are added as separate scene objects, or if the density polish adds hundreds of unique building variants, draw calls scale linearly and the frame budget (60fps WebGPU) collapses — especially with rain/post.

**Why it happens:**
The engine's performance relies on the kit being a *small set of shared geometries*, each instanced across many placements with LODs. forma makes it *easy* to author a unique, detailed mesh per building — tempting for the "building density & variation" goal. Variation must come from the **palette/`_MATID` + placement**, not from unique geometry.

**How to avoid:**
- Respect the contract: number of `kit.json` tower/building **definitions** must stay small; density comes from more **placements** in `map.json` referencing existing geometries, with palette variation.
- Every new piece gets 3 LODs (or reuse across LOD pairs) and is instanced via kit.json; never add standalone GLB scenes.
- Track draw calls from the `[metro]` log (buildings/towers/signs counts) and from WebGPU's per-frame stats before/after density work; set a budget ceiling and fail the phase if exceeded.
- Use `EXT_meshopt_compression` (the pipeline does) — forma's raw output is larger and may cause first-load hitches.

**Warning signs:**
- Draw calls climb with each new "variant" instead of staying flat.
- Frame time increases after density polish.
- `[metro]` counts grow in *tower definitions* not *placements*.

**Phase to address:** Phase 12 (density/kit), Phase 13 (perf budget check). Density and authoring should share one budget gate.

---

### Pitfall 10: Landmarks with no collider / wrong collider → car drives through KL Tower, or gets stuck on invisible walls

**What goes wrong:**
A landmark visually appears but the car passes through it, or the car stops on nothing. Cause: towers' `hull` boxes are the Rapier collider volumes, and `collectColliders()` includes `landmarks`. A new landmark added to `kit.json` without correct `hull` entries gets no (or wrong) colliders. Conversely, a too-large hull creates invisible walls across the road.

**Why it happens:**
Collision is data-driven from `kit.json` `hull` (per-entry array of `[minX,minY,minZ,maxX,maxY,maxZ]` boxes). forma geometry and hull must be authored together; the merge pipeline does not derive hull from geometry. If the landmark is multi-part (Twin Towers two towers, Batu Caves stairs), you need multiple hull boxes; one big box around KLCC would block roads.

**How to avoid:**
- Author `hull` boxes from the forma footprint — use forma's `clearance`/`section` (or `bounding box` per part) to generate tight per-part hulls and write them into the tower entry.
- Keep hulls **clear of road centerlines** (the placement generator already has `minClearanceToAllRoads`; reuse it to validate clearance for hand-authored landmark positions).
- Add a Phase 12/13 test: spawn/drive verification must not report a crash into, or block by, a landmark.

**Warning signs:**
- Driveable through KL Tower.
- Car clips/stops at a landmark edge far from geometry.
- `proxies`/collider count missing the new landmark.

**Phase to address:** Phase 12 (authoring + placement), Phase 13 (drive verify).

---

### Pitfall 11: `toolkit verify` breaks because the title no longer auto-boots a world (and asserts reload semantics)

**What goes wrong:**
Phase 13 runs `toolkit verify` and everything fails: `enteredWorld` is null, `mapFetch200` never goes true, `observedMapName` is null → verdict FAIL. Not because the game is broken, but because the harness **clicks a `button.intro-button[data-world]` and requires the resulting URL to contain `?map=`, then expects a document reload**. With title-first + in-place switching, clicking may no longer reload, the button label became "ENTER AMPUNK" (selector may still match if `data-world` is preserved, but the *world id* vs *label* distinction matters), and no `?map=` URL change may occur. The harness's exact `location.href` reload detection (`page.waitForURL(/[?&]map=…/)`) will never satisfy.

**Why it happens:**
verify.js was written against the **reload-based** flow: `runScenario` clicks the world button, waits for `map=` in URL (reload), then boots. Title-first + in-place is a **different contract**: the world may boot without any URL change, the title may already be present, and `expectedMapName` is still read from `dir/maps/metro/map.json` (polluted by Pitfall 2).

**How to avoid:**
- **Redefine `verify` markers to be behavioral, not reload-based:**
  - Replace "waitForURL(?map=) and domcontentloaded" with "wait for the world to be *entered*" (e.g. `[metro]` log + visible HUD + `cityApi` ready marker).
  - Add an explicit **`--entry` mode**: `auto` (legacy reload flow) vs `in-place` (click world, boot without navigation) so old behavior stays testable.
  - Make `mapNameMatches` assert **both** `observedMapName === expected` **and** `observedMapPath === /maps/<expected>/map.json` (defeats Pitfall 2's name/content inversion).
  - Add a **title-first assertion**: at t=initial paint, `navigator.gpu` may be present but **no** `map.json` request has fired and **no** `[metro]` log exists yet; then after click, both appear. Two-phase markers.
- Decouple `expectedMapName` source from `maps/metro/map.json`; pass `--map-name ampang` explicitly (the verify already supports `opts.mapName` — use it), or read the chosen world's directory.
- Add an **audio marker** (context `running` after entry) and a **no-double-boot marker** (`[metro]` count === 1 per session).

**Warning signs:**
- verify FAIL while manual play works.
- `enteredWorld: null` in the verdict.
- `observedMapPath` is `/maps/metro/map.json` while `expected` is `ampang`.

**Phase to address:** Phase 13 (verification update) — but design verify changes in Phase 10 so every intermediate phase can still verify. Treat verify as a first-class deliverable, not an afterthought.

---

### Pitfall 12: Minimap/landuse drift from new geometry → dead minimap, out-of-bounds spawn, blocked race/sigil routes

**What goes wrong:**
New landmarks and denser buildings are added, but `landuse.png`/`minimap.png` are stale. The minimap shows roads where walls are, the landuse plane (used for ground/ minimap texture bounds and road/land ranges) no longer matches, or new geometry intrudes into spawn or mission/race/sigil routes (Phase 8 snapped them to road centerlines). Worse: the landuse texture `bounds` (`-1200..1200`) and `map.json.bounds` must stay consistent; expanding the map without regenerating landuse shifts everything.

**Why it happens:**
`generate-map.js` (seeded `mulberry32`) is the single source of truth for placements, minimap, and landuse. Hand-placing landmarks with forma outside the generator, or changing density parameters, desyncs the regenerated texture from `map.json`. The minimap can also accidentally point to `minimap.webp` while the overlay ships `minimap.png` — verify the URL/ext match (`map.json` `minimap.url`).

**How to avoid:**
- **All placements go through `generate-map.js`** (including landmark anchors and any hand-tuned positions as seed/coordinate inputs), so `map.json`, `minimap`, and `landuse` regenerate together and deterministically.
- Keep `map.json.bounds` and `map.texture.bounds` identical; if you densify, regenerate both PNGs. Confirm `minimap.url` and `texture.url` extensions match the shipped files (`.png` vs `.webp`).
- Re-run Phase 8's bounds-snap validation for missions/races/sigils after density changes; assert no new building hull intersects a route segment or spawn.
- Keep the RNG seed fixed so regeneration is reproducible (verify determinism with a hash of `map.json`).

**Warning signs:**
- Minimap roads and world roads disagree.
- Car spawns inside a new building.
- A race gate is now inside a tower's hull.
- `map.json` hash changes between two runs with the same inputs.

**Phase to address:** Phase 12 (regenerate + re-snap), Phase 13 (bounds verify).

---

## Technical Debt Patterns

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|---|---|---|---|
| Keep the reload-based `location.href` flow, only relabel buttons | Zero bundle risk; title-first achieved via `index.html` shell | World still "reloads" (but no title re-init if boot is restructured); doesn't meet "in-place" goal | Acceptable **only** if the team explicitly downgrades the requirement. Decide in Phase 10. |
| Reuse the process-global `activeMap` and add a "set once" flag | 30-min fix | Two tabs / retries still race; intermittent, un-debuggable "wrong content" | Never for multi-world; refactor to per-request/session. |
| Drop forma GLBs straight into `kit.glb` without the merge pipeline | Fast visible result | Missing extensions/materials/LODs; decode failures; black landmarks | Never. Always run merge+compress. |
| Add unique tower geometry per densified building | Looks varied quickly | Draw-call explosion breaks WebGPU budget | Only for ≤ a handful of true landmarks; everything else = palette variation. |
| Skip `cityApi.dispose()` on swap ("just reload instead") | Avoids teardown bugs | If you *do* in-place, leaks & double-boot; if you reload, you must also not re-run title | Acceptable if `swapWorld` is defined as a reload that preserves chosen world. |
| Hand-place landmarks in `map.json` outside the generator | Precise landmark placement | Minimap/landuse drift; non-reproducible; route collisions | Only as generator input, never as a post-edit of generated `map.json`. |

---

## Integration Gotchas

| Integration | Common Mistake | Correct Approach |
|---|---|---|
| **serve.js ↔ game** | Letting `?map=` on *asset* requests mutate a shared `activeMap` | Set the world on the document request (cookie) or derive per-request; never share mutable state across connections. |
| **serve.js ↔ capture** | Putting ampang content into `maps/metro/` with `name:"ampang"` | Keep each `maps/<world>/map.json` self-consistent (`name` == directory). Router maps `/maps/metro/`→`/maps/<world>/` per request only. |
| **verify.js ↔ game** | Assuming click → reload → `?map=` URL | Support both `auto` (reload) and `in-place` entry modes; assert boot markers, not URL shape. |
| **forma → merge-into-kit** | Assuming forma GLB is the final kit asset | forma = geometry source; merge pipeline adds meshopt/quantization/palette/`_MATID`/scene linkage. |
| **forma → textures** | Adding PNG PBR maps to the city kit | Kit has only KTX2 plaster triple; encode surface identity in palette + `_MATID`, not new maps. |
| **map.json ↔ kit.json ↔ kit.glb** | Three separate name spaces drift | One constants source; pack-time check that every `landmarks.assets`/`lods[].node` resolves. |
| **generate-map ↔ minimap/landuse** | Regenerating map.json but not textures | Single generator emits all three deterministically; assert extension/url match. |
| **intro ↔ audio** | Resuming AudioContext after `await` | `resume()` synchronously in the click/keydown handler. |
| **cityApi ↔ physics** | Swapping world without removing colliders | Remove `city-collision-proxy` + bounds/car colliders; re-add from new `cityApi.collectColliders()`. |

---

## Performance Traps

| Trap | Symptoms | Prevention | When It Breaks |
|---|---|---|---|
| Title still boots full 3D | First paint slow (~6.7s), high GPU memory before play | Defer `zX()` + renderer creation until after world click | Immediately — defeats the whole goal |
| Double `[metro]` instancers after swap | 2× draw calls, overlapping geometry | `dispose()` old `cityApi` before building new | First swap |
| Unique geometry per densified building | Draw calls scale with variant count | Instance shared geometries; vary via palette | A few dozen unique meshes, worse with rain/post |
| Uncompressed forma GLBs | Larger downloads, first-load hitch | Run meshopt+quantize pipeline | Larger landmarks / many pieces |
| No LODs on landmarks | Far-away landmarks cost full tris | 3 LODs, `_lod1/_lod2` | ≥4 landmarks + density |
| GPU memory leak across switches | `device.lost` after N switches | Dispose + prewarm; track GPU memory | After repeated switching |
| Unbounded density → occlusion/instancer update cost | Frame time climbs, occlusion threshold thrash | Respect `cityDrawDistance`/`cityLodScale`; budget check | Denser map than budget |

---

## Security Mistakes

| Mistake | Risk | Prevention |
|---|---|---|
| Router `p` rewrite path traversal | `?map=../../` or crafted `?map` could escape root | Keep `f.startsWith(root)` check; restrict `activeMap` to an allowlist `{metro, ampang}` (current code allows any `?map` value to set `activeMap`, only routing on exact `metro|ampang` — tighten validation). |
| Serve `activeMap` accepting arbitrary target on `/__map/<target>` | Process-global set by anyone who can hit the endpoint | For personal-use local server this is fine, but refuse anything but known world ids. |
| Deploy overlay path escape | Overlay copy could write outside build | Already guarded (`resolved.startsWith(buildDir + sep)`) — keep. |
| Legal: redistributing forma or captured assets | Copyright/GPL violation | forma is GPL-3.0 dev-only; never ship forma code/assets in the build; keep mods personal-use (PROJECT constraint). |

---

## UX Pitfalls

| Pitfall | User Impact | Better Approach |
|---|---|---|
| "ENTER AMPUNK" but internal id `ampang` leaks into UI | Label inconsistency, confusion | Display-only rename; keep `data-world="ampang"` and `?map=ampang` internal. |
| Title button enabled only after gsap intro completes | ~7s before player can act | Title-first should let the player act sooner; keep the guard but shorten/eliminate the world preload. |
| Silent reload on world pick | Flash/reset, lost context | In-place switch (or reload that preserves chosen world without re-running intro). |
| Silent world (audio gesture lost) | Thinks game is broken | Resume audio in the click handler; surface state. |
| Minimap shows stale/wrong layout | Lost, can't navigate | Regenerate minimap/landuse with map. |
| Car falls through landmark / invisible wall | Frustration | Correct `hull` colliders + clearance validation. |

---

## "Looks Done But Isn't" Checklist

- [ ] **Title-first:** No `kit.glb`/`map.json`/`plaster_*.ktx2` request and no `[metro]` log before the world is chosen — verified via network/console markers, not a screenshot.
- [ ] **In-place select:** One `[metro]` log per session; no `device.lost`; draw-call count stable across a switch.
- [ ] **Deterministic content:** Served `map.json.name` **and** `map.json` path both match the chosen world; two tabs with different worlds don't cross-contaminate.
- [ ] **Audio:** `AudioContext.state === "running"` immediately after world entry (no extra click needed).
- [ ] **Intro teardown:** Only one set of intro listeners; Enter fires `chooseWorld` exactly once.
- [ ] **forma output:** `lintglb` passes (extensions present, ≤1 material, ≤3 LODs, names ok); pivot at base; dimensions match `kit.json`.
- [ ] **Registration:** Every `landmarks.assets` resolves to a `kit.json.towers[].name` whose `lods[].node` exist in the GLB.
- [ ] **Colliders:** New landmarks have tight `hull` boxes clear of roads; car neither passes through nor snags.
- [ ] **Budget:** `[metro]` counts and draw calls stay within the pre-v2 budget; new pieces are instanced with LODs.
- [ ] **Map artifacts:** Minimap/landuse regenerated; extensions/urls match; `map.json` hash reproducible from seed.
- [ ] **Spawn & routes:** Spawn not inside geometry; missions/races/sigils still clear after density.
- [ ] **verify:** Updated harness passes in `in-place` mode and still passes in legacy `auto` mode.

---

## Recovery Strategies

| Pitfall | Recovery Cost | Recovery Steps |
|---|---|---|
| Title still boots 3D | MEDIUM | Move `mJ`'s world-load behind the world-pick handler (or `?nointro` gate); keep static HTML title. |
| Wrong content after reload | LOW–MEDIUM | Fix `maps/metro/map.json` name; refactor `activeMap` to per-request/session; re-run verify with path assertion. |
| Double boot / leaks | HIGH | Introduce `swapWorld` with full dispose+collider teardown; if too risky, fall back to reload-with-`?map=` (no title re-init). |
| Audio silent | LOW | Move `resume()` into the click handler; re-test in fresh profile. |
| Multi-fire intro | LOW | Call `intro.destroy()` before re-mount; keep single guard flag. |
| forma GLB rejected | MEDIUM | Run merge+compress pipeline; normalize pivot/units; extend `NAME_RE`; author LODs. |
| Landmark invisible | MEDIUM | Fix name resolution (`lods[].node` ↔ GLB ↔ `landmarks.assets`); re-merge. |
| Draw-call blowout | MEDIUM–HIGH | Revert unique geometry; instance + palette variation; re-budget. |
| verify all-red | LOW (if designed) | Add `in-place` entry mode + two-phase markers + explicit `--map-name`; stop asserting URL reload. |

---

## Pitfall-to-Phase Mapping

Phases continue from v1.1's Phase 9. Suggested: **Phase 10 = title-first boot design**, **Phase 11 = in-place world switch + determinism**, **Phase 12 = forma + Ampang v2 kit/landmarks/density**, **Phase 13 = verification & performance budget**.

| Pitfall | Prevention Phase | Verification |
|---|---|---|
| 1. Title hides, still boots | Phase 10 | No map/kit/ktx2 request + no `[metro]` log before click |
| 2. Wrong content after reload / activeMap race | Phase 11 (naming fix can start Phase 10) | name+path assertions; two-tab test; per-request world |
| 3. Double boot / leaks / collider dup | Phase 11 | `[metro]` count == 1; draw calls stable; no device.lost |
| 4. Audio gesture lost | Phase 11 | AudioContext `running` after entry |
| 5. Intro multi-mount multi-fire | Phase 11 | One listener set; single `chooseWorld` fire |
| 6. Shader stall / device loss on swap | Phase 11 (+12,13 perf) | prewarm on every swap; no lost device |
| 7. forma GLB vs kit contract | Phase 12 (Phase 10 spike) | `lintglb` + merge pipeline + pivot/unit check |
| 8. Unregistered landmark names | Phase 12 (+13) | resolvable-name check; `landmarks.count` > 0 |
| 9. Draw-call explosion / no LOD | Phase 12 (+13 budget) | draw-call budget; instanced + LODs |
| 10. Missing/wrong landmark colliders | Phase 12 (+13 drive) | no pass-through, no snag; hull clearance |
| 11. verify breaks on title-first | Phase 13 (design in 10) | `in-place` mode + two-phase markers + `--map-name` |
| 12. Minimap/landuse drift, stale bounds | Phase 12 (+13) | regenerated artifacts; reproducible hash; route clearance |

---

## Sources

- Bundle behavior read directly from `captures/live/assets/index-BF0aHqAk.js`: `const Rm=(…get("map")==="ampang")?"/maps/ampang/":"/maps/metro/"`; `chooseWorld` (`location.href` only when `w!==cur`, audio `resume()` inline in handler, `destroy()` contract); `Xi.cityMode`/`?nointro` flags; `cityApi.dispose()` incl. `root.removeFromParent()`; `Yle` shader prewarm + "COMPILING SHADERS"; `[metro]` log; `device.lost` logger.
- `docs/engine/map-city-kit.md` — placement strides, kit.json shapes, landmarks-are-towers, LOD/instancing, `collectColliders()`, plaster KTX2 triple, `vj` loader.
- `toolkit/lib/serve.js` — module-level `let activeMap`, `?map=` mutation, `/__map/` control, path rewrite, no-store.
- `toolkit/lib/verify.js` — reload-based `runScenario` (`waitForURL(?map=)`), `expectedMapName` from `maps/metro/map.json`, markers, `enteredWorld` requirement.
- `toolkit/lib/lintglb.js` — `REQUIRED_EXTENSIONS` (meshopt + quantization), `MAX_MATERIALS=1`, `MAX_LODS=3`, naming regex, LOD0 tri cap.
- `tools/merge-into-kit.js` — merge/scene-linkage, `NAME_RE=/twr_cube|twr_klcc/`, `_MATID` fill, meshopt+quantize+dedup.
- `mods/ampang/overlay/maps/{metro,ampang}/map.json` — both `name:"ampang"` (byte-identical) — root cause of verify name/content inversion.
- `mods/ampang/overlay/` + `captures/live/index.html` — PWA shell, module script, only `<noscript>` in body (safe title insertion point).
- `toolkit/lib/deploy.js`, `toolkit/lib/doctor.js` — overlay apply (path guard), capture integrity/browser checks.
- forma README (github wrong-nebula/forma, `forma-3d@0.4.2`): glTF 2.0 **Y-up** GLB with **PBR + LSCM/triplanar UVs**; importers `.glb/.obj/.stl`; `decimate`; **no** Draco/KTX2/meshopt/`_MATID`/palette. MEDIUM confidence (upstream docs, not yet exercised in-repo).

---
*Pitfalls research for: v2.0 title-first boot, in-place world selection, forma landmark authoring, Ampang map v2*
*Researched: 2026-12-03*
