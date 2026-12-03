# Project Research Summary

**Project:** Threejs-Punk Ampang — Milestone v2.0 "Title-First Boot & Ampang Map v2"
**Domain:** Modding a captured, minified Three.js/WebGPU driving game (data/asset-driven; bundle logic not patched)
**Researched:** 2026-12-03
**Confidence:** HIGH (bundle, serve router, verify harness and overlay read directly with file:line evidence; forma verified by npm registry + live CLI probe)

## Executive Summary

This milestone is a **bundle-compatibility engineering problem wearing a game-content hat**. The captured build builds its entire 3D scene unconditionally at module-eval and only mounts the intro at the *end* of that heavy boot; `?map=` is frozen into a module-level constant read exactly once. So "title-first" is not styling — it is **defership**: the world, renderer and kit must not load until the player picks. Research converges on a single approach that respects the "no bundle-logic patch" rule: a **static title shell in the overlay `index.html`** that paints with zero WebGPU/map work and, on click, hands the chosen world to the bundle through the existing `?map=` + `?nointro` contract. The orchestrator has resolved the central open question: selection is **one document load, title never re-inits** — implemented by a static title shell, `history.replaceState('?map=<world>&nointro')`, then a single dynamic `import()` of the game bundle. Literal zero-navigation runtime map swapping is out of scope because `Rm`, `isAmpang` and the mission/race/sigil remap are all module-eval consts.

Layer alongside that boot fix: **serve statelessness**, which is the root cause of the "wrong content after reload" symptom (`toolkit/lib/serve.js` keeps a process-global `activeMap`). Research also fixed the naming half of that bug: `maps/metro/map.json` is byte-identical to `maps/ampang/map.json` and carries `"name":"ampang"`, inverting the harness's name check. The orchestrator's second locked decision resolves the third leg: **metro keeps its real captured content**, and `tools/generate-map.js` must stop writing Ampang JSON into `maps/metro/` and write **only** `maps/ampang/`.

Second half of the milestone is **content**: four KL landmarks (KL Tower, Saloma Link, Ampang streetscape / Ampang Point + LRT signage, Batu Caves) plus density polish (neon, buildings, LRT + moving trains, props), authored with **forma** (`forma-3d`) instead of Blender. forma is a headless geometry source only — its GLB is *not* the deliverable; every export must pass rename → `_MATID` → LOD → meshopt/quantization → `lintglb` before `merge-into-kit.js`. The signature risk is draw-call budget blowout and landmark registration/collider errors; both are mitigated by keeping the kit definition set small, varying density via palette + placements, and making the pack-time name-resolution check mandatory. Display label is **AMPUNK**; internal id stays **`ampang`** everywhere (URLs, `maps/ampang/`, `/__map/ampang`, data, tests).

## Key Findings

### Recommended Stack

See `.planning/research/STACK.md`. Shape: forma as **MCP sibling server + repo devDependency** (not embedded in the existing zero-SDK `mcp/server.js`), reuse the existing `@gltf-transform/*` + meshopt + `lintglb` pipeline for post-processing, and add only `gltf-validator` for spec conformance. No bundler, no Blender, no runtime forma.

**Core technologies:**
- **forma-3d `^0.4.2`** (CLI + `forma-3d-mcp`) — headless polyhedral modeling; ~0.8 MB WASM, zero npm dependencies, Node ≥18, GPL-3.0 dev-only. Emits glTF 2.0 Y-up GLB with node `forma_mesh` — geometry source, *never* the shipped asset.
- **`@gltf-transform/core|extensions|functions` `^4.5.1`** (existing) — the bridge: rename + LOD + shared material + `_MATID` + meshopt in `merge-into-kit.js`.
- **`gltf-validator` `^2.0.0-dev.3.10`** (new, optional gate) — Khronos spec conformance; stale `dev` tag, use alongside `lintglb`, never instead of it.
- **Existing toolkit** — `toolkit lintglb` (project kit contract: extensions, ≤1 material, ≤3 LODs, naming), `merge-into-kit.js`, `playwright-core` verify, `serve.mjs` (dependency-free).

**Do NOT use:** a Vite/esbuild bundler for the overlay; Blender in the new pipeline; `trimesh` npm (dead); `npx` forma at serve/runtime (offline-first); editing the bundle for boot flow.

### Expected Features

See `.planning/research/FEATURES.md`. Scope is grouped as BOOT / BRAND / LANDMARK / DENSITY / VERIFY, all browser-verifiable.

**Must have (table stakes):**
- **BOOT-01/02/03** — title with zero 3D/map init; selection that is one document load with title never re-initing; deterministic content afterwards.
- **BRAND-01/02/03** — button reads `ENTER AMPUNK`; internal id stays `ampang`; no accidental global rename.
- **LANDMARK-01..06** — KL Tower (tapered shaft + pod + spire, 421 m), Saloma Link (~69 m LED canopy), Ampang streetscape (Ampang Point ~4 levels + real LRT station names in AG order), Batu Caves (gold Murugan 42.7 m + 272 rainbow steps); all placed, ground-connected, registered as kit tower entries inside bounds.
- **DENSITY-01..05** — neon/signage layering, building density via palette/placement (not unique meshes), LRT station detail + moving trains, street props/ambience, **budget-safe** (instancing + LOD; drive verify still passes).
- **Minimap/landuse regen** (dependency; same generator seed/road graph — protects v1.1 bounds snapping).
- **VERIFY-01..05** — automated boot-order, display-vs-id, landmark presence, motion, and determinism checks ("done = verified in browser").

**Should have (differentiators):**
- Cinematic static title (D1), distinct AMPUNK-vs-METRO world identity (D2), Saloma LED light cycle (D3), train headlights/dwell (D4), spawn sightline hero framing (D6), named-station signage (D7), Batu Caves high-contrast setpiece (D8).

**Defer (v2.x / v3+):**
- Rain + wet-road reflections (D5 — highest-risk ambience), full station signage set, Batu Caves micro-detail, boot-progress UI refinement.

**Anti-features to refuse:** preloading the world behind the title; `location.href` reload selection; global `ampang`→`ampunk` replace; 1:1 photogrammetry; real-metre absolute placement (compress distances); separate per-landmark GLBs; per-mesh draw calls for props/props/trains; particle-per-drop rain; new missions/lore; minimap regen from a different seed.

### Architecture Approach

See `.planning/research/ARCHITECTURE.md`. The bundle cannot switch maps at runtime — `Rm`/`isAmpang`/`Se` are module-eval consts, and `zX()` is a one-shot non-idempotent builder. The governing pattern is therefore a **four-layer boot**:

1. **Layer 0 — static shell:** `#boot-title` in overlay `index.html` (CYBER_/AMPUNK, ENTER METRO / ENTER AMPUNK), no bundle yet.
2. **Layer 1 — boot guard:** on click, write `location.search = ?map=<world>&nointro` via `history.replaceState`, remove title DOM, then a **single** `import('/assets/index-BF0aHqAk.js')` (no module-specifier query — the bundle reads `location.search`).
3. **Layer 2 — bundle (unchanged selection logic):** module-eval reads `?map=` → `Rm`; `Xi.intro=!has("nointro")` → title skipped; `zX()` fetches the chosen map.
4. **Layer 3 — serve:** strictly path-routed, no `activeMap` global.

**Major components:**
1. **Static title shell + boot guard** (`mods/ampang/overlay/index.html`) — owns world choice; the only world chooser in the title-first flow.
2. **`toolkit/lib/serve.js`** — remove `activeMap`; `/maps/<world>/*` served by path only; `/__map/` read-only/removed; allowlist `{metro,ampang}`.
3. **`tools/generate-map.js`** — writes `maps/ampang/*` **only** (locked decision); landmarks + density; regenerate minimap/landuse from same seed; never touch metro.
4. **forma authoring + `merge-into-kit.js`** — rename → `_MATID` → LOD → meshopt → `lintglb` → merge; three name spaces (GLB node = `kit.json lods[].node` = `map.json landmarks.assets` = `kit.json.towers[].name`) kept in sync via one constants source.
5. **`toolkit/lib/verify.js`** — rewritten to a static-title contract: assert no map/kit fetch + no GPU adapter before click; assert in-place selection, one map fetch, observed name **and path** match, audio running, single `[metro]` boot.

**Rule of thumb for "no reload" (resolved):** one document load, title never re-inits. The bundle imports once with `?map=<world>&nointro` already in `location.search`. Stateless serve removes the race regardless of boot flow.

### Critical Pitfalls

See `.planning/research/PITFALLS.md` (12 pitfalls). Top risks:

1. **Title hides but still boots full 3D** (Pitfall 1) — defer *everything*: assert no `navigator.gpu.requestAdapter`, no `/maps/*/map.json`, no `kit.glb`, no `[metro]` log before click. A CSS overlay over the boot is the failure mode.
2. **"Wrong content after reload" mis-diagnosed as cache** (Pitfall 2) — it is (a) `maps/metro/map.json` carrying `"name":"ampang"` and (b) process-global `activeMap`. Fix: keep each `maps/<world>/map.json` self-consistent (`name`==directory), metro keeps captured content, serve per-request, and assert **name AND path** in verify.
3. **Naïve in-place `zX()` re-run → double boot / GPU leak / duplicate colliders** (Pitfall 3) — **avoid entirely** by not swapping at runtime; one document load via the import-once guard. If ever revisited: `cityApi.dispose()` + collider teardown + re-prewarm, else device-lost.
4. **Lost audio gesture** (Pitfall 4) — the click that selects the world must call `AudioContext.resume()` **synchronously** (before import/awaits); the later boot has no gesture.
5. **forma GLB violates the kit contract** (Pitfall 7) — Y-up/pivot-at-base, missing meshopt+quantization, multi-material/no `_MATID`, no LODs, PNG textures. Every forma export flows through rename + `_MATID` + LOD + meshopt/quantization + `lintglb` + `merge-into-kit.js` before merge — no exceptions.
6. **Draw-call blowout from unique geometry** (Pitfall 9) — keep kit *definitions* small; density = palette + placements + instancing; gate via the `[metro]` counts and drive-verify frame pacing.
7. **verify all-red after title-first** (Pitfall 11) — verify must stop asserting URL-reload and instead assert behavioral boot markers (import-once, one map fetch, HUD reveal).
8. **Minimap/landuse drift** (Pitfall 12) — all placements go through `generate-map.js`; regenerate all artifacts together; re-run bounds snapping.

## Implications for Roadmap

**Milestone v2.0 continues the global phase counter at Phase 10** (v1.1 ended at Phase 9). Recommended shape: **four phases, Phase 10 → 13**, ordered by the research gate rule *"boot fix precedes any map-content verification"* — content cannot be verified until a world pick deterministically lands in the right world with the title never re-initing.

### Phase 10: Boot Foundation — Serve Statelessness & Import-Once Title Shell
**Rationale:** Foundation with no bold visible change. Removing the `activeMap` global (and correcting `maps/metro` vs `maps/ampang` content identity) removes the race that would make every later content test flaky and is independent of UI. The static title shell + guard is the milestone's reason for existing and establishes the boot contract verify depends on. These two are coupled by the locked "one document load" decision and belong together.
**Delivers:** path-only serve router (allowlist, no global); `maps/metro` restored to real captured content and `generate-map.js` writing `maps/ampang/` only; static `#boot-title` + `ENTER AMPUNK` label; guard that `history.replaceState('?map=<w>&nointro')` then single `import()`; audio `resume()` in the click handler; minimal `Xi.intro`/`?nointro` consumption (bundle title path bypassed, no bundle-logic edit).
**Addresses:** BOOT-01, BOOT-02, BOOT-03, BRAND-01, BRAND-02, BRAND-03.
**Avoids:** Pitfall 1 (title still boots), Pitfall 2 (wrong-content naming + global), Pitfall 3 (no runtime swap at all), Pitfall 4 (audio gesture), Pitfall 5 (no intro re-mount).
**Spike inside this phase:** confirm the `&nointro` path (`iie.f()`→`d()`) fully reveals the HUD without the title's `onSettled`/story opening; decide skip (matches "dialogue deferred") vs re-trigger — must not regress the drive HUD.

### Phase 11: Boot Verification Contract
**Rationale:** Turns the new boot into an automated, regressible contract before any content lands. Deliver alongside/near Phase 10, but sequenced here so both boot and serve changes exist to assert against. A first-class deliverable, not an afterthought (Pitfall 11).
**Delivers:** rewritten `runScenario` title-first assertions — no map/kit fetch or GPU adapter before click; after click exactly one `/maps/ampang/map.json` fetch and zero metro; observed name **and path** both match; no title re-init; audio `running`; single `[metro]` boot; `--map-name` explicit; a simultaneous dual-world fetch unit test; drive scenario still passes.
**Addresses:** VERIFY-01, VERIFY-02, VERIFY-05.
**Avoids:** Pitfall 11 (verify breaks on title-first), Pitfall 2 determinism (name+path assertion).

### Phase 12: forma Adoption & Landmark Kit (map v2 geometry)
**Rationale:** Content, now that selection is deterministic and verifiable. Landmarks are the strongest "this is KL" beats and depend on the forma→kit pipeline being proven. A forma round-trip spike leads this phase (one landmark through rename + `_MATID` + LOD + meshopt + `lintglb` + merge before scaling to all four).
**Delivers:** forma as devDependency + OpenCode MCP sibling server; a `forma-build` toolkit verb (eval strict → rename → LOD emit → `lintglb`); extended `merge-into-kit.js` `NAME_RE`/entries; four landmarks as kit towers; `generate-map.js` landmark placements + denser buildings/neon via palette + placements; regenerated minimap/landuse; tight hull colliders; pack-time name-resolution check; toolkit `validate`.
**Addresses:** LANDMARK-01..06, DENSITY-05, plus baseline DENSITY-01/02 and D7 visuals; Minimap/landuse regen.
**Avoids:** Pitfall 7 (forma vs kit contract), Pitfall 8 (registration names), Pitfall 9 (draw-call blowout), Pitfall 10 (colliders), Pitfall 12 (minimap drift, re-snap routes).
**Research flag:** **YES — needs `/gsd-research-phase`.** forma→kit rename/LOD/`_MATID` emission is the single highest-risk integration item and is only MEDIUM-confidence (upstream docs, not yet exercised in-repo).

### Phase 13: Density Polish, Motion & Budget Verification
**Rationale:** Transient/motion detail and final proof layer, after static geometry is verified. LRT trains, LED cycles, props/ambience and the final perf budget gate ride on Phase 12 geometry. Lands the LANDMARK/DENSITY motion evidence (VERIFY-03/04) and the end-to-end budget proof.
**Delivers:** LRT stations (real names, AG order) + moving trains along the corridor; Saloma LED colour cycle + train headlights/dwell (D3/D4); props/ambience (rain deferred to v2.x or acceptance-gated); landmark presence + two-frame motion screenshots (`landmark-*.png`); draw-call/frame-pacing budget comparison; drive verify with landmarks present; final determinism regression.
**Addresses:** DENSITY-01..04, VERIFY-03, VERIFY-04, differentiators D3/D4/D7/D8.
**Avoids:** Pitfall 6 (prewarm/device-loss class — only relevant if motion/animations are heavy), Pitfall 9 budget re-check, Pitfall 12 route clearance after density.
**Research flag:** partial — LRT spline motion is standard pattern; the Saloma LED (TSL/emissive time tint in the captured pipeline) may warrant a quick research/spike.

### Phase Ordering Rationale

- **Boot + serve first (Phase 10)** because content verification is meaningless until world selection is deterministic and the title never re-inits; content-first would re-verify "wrong map after reload" forever.
- **Verify second (Phase 11)** because the milestone's gate is "done = verified in browser"; designing it before content means every Phase 12/13 step can assert against a stable contract.
- **Landmarks before polish (Phase 12 → 13)** because trains/LED/props and final budget depend on the static kit + placements existing; minimap regen must follow geometry.
- **Locked decisions in force:** single-document import-once boot (no literal runtime swap); metro keeps captured content and `generate-map.js` writes `maps/ampang/` only; AMPUNK is display-only, internal id `ampang`; forma is the authoring tool and every export passes rename + `_MATID` + LOD + meshopt/quantization + `lintglb` before merge.
- **Research-vs-decision note:** ARCHITECTURE/PITFALLS initially proposed a *reload-with-`?map=`* as the bundle-compatible reading of "no reload"; the orchestrator's locked decision supersedes this with a stronger **one document load + dynamic import** implementation, which is compatible because the bundle reads `location.search` (written by `replaceState`) and imports once, and the title shell is static (paints before the bundle loads). No bundle-logic edit is required.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | forma verified via npm registry + live CLI probe (valid GLB, ~100 ms); existing toolkit stack read directly. glTF-validator is stale but authoritative — conformance only. |
| Features | MEDIUM–HIGH | Landmark facts HIGH from multiple sources; boot/UI expectations HIGH from genre consensus; in-mod cost MEDIUM (estimated against generator/kit). |
| Architecture | HIGH | Every claim read from the patched bundle, toolkit, generator with file:line evidence. |
| Pitfalls | HIGH | Bundle/serve/verify/overlay read directly; forma export capabilities MEDIUM (upstream docs, not exercised in-repo). |

**Overall confidence:** HIGH.

### Gaps to Address

- **forma name/LOD/`_MATID` emission** — needs an in-repo round-trip spike (Phase 12 lead). Plan for a small toolkit verb or `merge-into-kit.js` extension; failure here blocks all landmarks.
- **`?nointro` side effects** — search the bundle during planning for anything else branching on `?nointro` that could change gameplay; confirm HUD reveals and decide story-opening skip vs re-trigger.
- **Landmark hull colliders from forma geometry** — `merge-into-kit.js` does not derive hulls; use forma `section`/`clearance`/bbox to author tight per-part hulls clear of road centerlines.
- **Metro captured content identity** — Phase 10 must repair/confirm `maps/metro/map.json` has `"name":"metro"` (locked decision: keep captured content), and verify `expectedMapName` reads from the right directory.
- **Import-once edge cases** — confirm `history.replaceState` before `import()` is fully seen by the bundle's `URLSearchParams(location.search)` at module-eval (STACK.md flags this as verify-needed); confirm a fresh `/?map=ampang` load skips the title.
- **Density budget ceiling** — set an explicit draw-call/frame-time ceiling in Phase 13 that fails the phase if exceeded; rain stays deferred unless it fits.

## Sources

### Primary (HIGH confidence)
- `captures/live/assets/index-BF0aHqAk.js` (and overlay variant) — `Rm`/`isAmpang` module-eval consts, `Xi.intro`/`?nointro`, `tie`/`chooseWorld`, audio `resume()` in handler, `Mce`/`iie` boot order, `cityApi.dispose()`, shader prewarm, `[metro]` log, `device.lost`.
- `toolkit/lib/serve.js` — module-level `activeMap`, `?map=`/`__map` mutation, path rewrite, `no-store`.
- `toolkit/lib/verify.js` — reload-based `runScenario`, `expectedMapName`, map.json response spy, markers.
- `tools/generate-map.js` — seeded generator, dual-dir output, landmarks/minimap/landuse.
- `tools/merge-into-kit.js` — merge, `NAME_RE`, `_MATID`, meshopt+quantize+dedup, scene linkage.
- `toolkit/lib/lintglb.js` — `REQUIRED_EXTENSIONS`, `MAX_MATERIALS=1`, `MAX_LODS=3`, naming.
- `mods/ampang/overlay/index.html` (single body module script) + `maps/{metro,ampang}/map.json` (`name:"ampang"` root cause).
- npm registry (`forma-3d@0.4.2`, `gltf-validator@2.0.0-dev.3.10`) + live forma CLI probe; forma repo (`github.com/wrong-nebula/forma`).
- `.planning/PROJECT.md`, `.planning/ROADMAP.md` (v1.1 Phase 9 baseline), `.planning/STATE.md`.

### Secondary (MEDIUM confidence)
- Real-world landmark facts: Saloma Link (Wikipedia), KL Tower (mytrip.my/klia2.info), Batu Caves (batucaves-guide.com), Ampang Point (getoccupi.com), Ampang LRT line (mrt.com.my / klia2.info).
- Genre UX consensus on title-first menus (multiple game-UI/game-design writeups).

### Tertiary (LOW confidence)
- forma `decimate`/`subsurf` output suiting the kit LOD contract specifically — upstream docs only; validate via Phase 12 spike.

---
*Research completed: 2026-12-03*
*Ready for roadmap: yes*
