# Feature Research — v2.0 Title-First Boot & Ampang Map v2 Polish

**Domain:** Browser (WebGPU/Three.js) open-world cyberpunk driving game — title-first boot, world selection, and landmark/density polish of a real-city reskin (Kuala Lumpur → Ampang/KLCC)
**Researched:** 2026-12-03
**Confidence:** MEDIUM–HIGH (boot-flow & UI expectations: HIGH from genre consensus; landmark facts: HIGH from multiple sources; in-mod implementation cost: MEDIUM, estimated against existing `tools/generate-map.js` + kit constraints)

> Scope: **only NEW v2.0 features.** v1.1 items (dual-world buttons, `?map=` routing, bounds snapping) are treated as already-shipped dependencies, not re-litigated. Every table-stake below is written so it can be checked in a real browser (screenshot + `toolkit verify` markers + DOM/console evidence).

---

## 0. Behavioral Categories (requirement prefixes)

| Prefix | Category | What it covers |
|---|---|---|
| **BOOT** | Title-first lifecycle | Static title with no 3D/map work → pick world → boot in place → deterministic content |
| **BRAND** | Display-only rename | Button reads `ENTER AMPUNK`; internal id stays `ampang`; nothing else renamed |
| **LANDMARK** | Four KL landmarks | KL Tower, Saloma Link, Ampang streetscape (Ampang Point + LRT signage), Batu Caves |
| **DENSITY** | Four polish areas | Neon/signage density, building density & variation, LRT detail + moving trains, street props & ambience |
| **VERIFY** | In-browser proof | Automated checks that the above are actually true in a browser, not just in `map.json` |

Real-world references (for testable specs) are collected in **§6 Place Reference Card**.

---

## Feature Landscape

### Table Stakes (Users Expect These)

If any of these are missing the feature is "not done" — not "rough."

#### BOOT — title-first lifecycle

| ID | Feature | Why Expected | Complexity | Observable / Testable in browser |
|----|---------|--------------|------------|------------------------------|
| BOOT-01 | Title renders with **zero 3D init** | A title screen that begins fetching/compiling world data before the player picks a world is the exact bug v2.0 exists to fix; players expect the menu to be instant and cheap | MEDIUM | On load of `/`, before any click: **no** `navigator.gpu.requestAdapter`, **no** `webgpu`/`WebGPUBackend` console line, **no** request to `/maps/metro/map.json` or `/maps/ampang/map.json`, **no** request to `models/game/city/kit.glb`. Screenshot shows logo + `ENTER METRO` / `ENTER AMPUNK` |
| BOOT-02 | **In-place world selection** (no `location.href`) | Genre convention: choosing a world must not flash-reload the document; reload resets every module and re-runs the title | HIGH | Click `ENTER AMPUNK`: document does **not** navigate (same `performance.getEntriesByType('navigation')[0]`; `location.href` unchanged beyond the `?map=` update via `history.replaceState`/`pushState`). No re-render of the title overlay after the click |
| BOOT-03 | **Deterministic map content** after selection | "Wrong content after reload" is the known symptom; player must always get the world they clicked | HIGH | Selecting `AMPUNK` ⇒ every `/maps/*/map.json` response has `name: "ampang"`; `toolkit verify --map-name ampang` PASS. Two consecutive runs yield identical served map name (no race) |
| BOOT-04 | Loading/feedback during boot (world is actually starting) | Even in-place, boot takes seconds (shader compile, kit stream); a frozen title looks broken | LOW–MEDIUM | After click, a visible progress/"booting" state replaces the buttons until HUD appears; buttons are not clickable twice |
| BOOT-05 | The player still reaches the driving HUD from the title with a single action | The whole point is "title → driving"; anything that adds an extra confirm step is regression | LOW | From fresh load: one click on `ENTER AMPUNK` → walk mode reachable; `drive` scenario still produces HUD speed delta |
| BOOT-06 | Keyboard affordance preserved | Existing harnesses + returning players use `Enter` | LOW | `Enter` on title launches the default/focused world (existing behavior retained) |

#### BRAND — display-only rename

| ID | Feature | Why Expected | Complexity | Observable / Testable |
|----|---------|--------------|------------|----------------------|
| BRAND-01 | Button label reads **`ENTER AMPUNK`** | User decision: world-facing name is AMPUNK | LOW | Title screenshots show `ENTER AMPUNK`; DOM text match |
| BRAND-02 | Internal id remains **`ampang`** | URLs, serve route `/__map/ampang`, `maps/ampang/`, data files, tests all keyed on `ampang` | LOW | After selection, `location.search` contains `map=ampang`; `maps/ampang/map.json` is what's fetched; `/__map/ampang` still works |
| BRAND-03 | No accidental global rename | Renaming past display would break routing/data | LOW | `map.json.name === "ampang"`; no request to any `/maps/ampunk/` path; router accepts only `metro`/`ampang` |
| BRAND-04 | Rename is consistent where the player sees it | A lone renamed button next to an "AMPANG" hint reads as a bug | LOW | Any visible world-name text in the title/boot flow says AMPUNK; HUD/world metadata text that the build hardcodes stays as-is (out of scope to patch) |

#### LANDMARK

| ID | Feature | Why Expected | Complexity | Observable / Testable |
|----|---------|--------------|------------|----------------------|
| LANDMARK-01 | **KL Tower** recognizable | One of KL's 3 skyline icons; together with Petronas it tells you "this is KL" | MEDIUM | Visible from spawn/downtown drive: tall slender **tapered shaft** with a **bulbous head/pod** near the top and **antenna spire**. Distinct silhouette from the two identical Petronas towers; reads on the **skyline at distance** (far LOD present) |
| LANDMARK-02 | **Saloma Link** recognizable | Iconic illuminated pedestrian bridge linking Kampung Baru→KLCC; its **LED-wrapped curved canopy** reads instantly at night | MEDIUM | Crossing over the Jalan Ampang spine: a ~**69 m main-span** curved/lantern canopy bridge with **LED colour** (animated or static emissive), **twin/sweeping white-steel form**, above the road/river line; clearly *not* skyline (it's at pedestrian height) |
| LANDMARK-03 | **Ampang streetscape** — Ampang Point + LRT station signage | The district's everyday anchor: a low-rise community mall + named elevated LRT stations | MEDIUM | A block-scale **low-rise mall** (≈4 levels, big sign) tagged **Ampang Point**; along the elevated LRT line, **station name signs** reading real names (see §6). Signage legible when driving past at normal speed |
| LANDMARK-04 | **Batu Caves** — Murugan statue + rainbow stairs | Malaysia's defining photo image; the **gold statue + 272 rainbow steps** against a limestone hill is instantly KL | HIGH | A **limestone massif** with a **seated/standing gold Murugan figure ~42.7 m** at the base and a **steep multi-colour staircase** (`272` steps conceptually; ≥8 distinct rainbow bands) climbing into a cave mouth. Recognizable silhouette from the approach road |
| LANDMARK-05 | Landmarks are **placed, not floating** | Floating/wrong-scale landmarks break the illusion and the map | LOW–MEDIUM | Each landmark has a ground/road connection (plaza, bridge abutment, forecourt), not intersecting roads, not clipping buildings; all inside bounds `[-1200,1200]×[-1200,1200]` |
| LANDMARK-06 | Landmarks appear as **kit tower entries** (modding contract) | v1 modding contract: landmarks are kit towers named in `map.json landmarks.assets`, geometry in `kit.glb` | MEDIUM | `map.json.landmarks.assets` lists the new landmark ids; each resolves to a `kit.json` towers entry and geometry in `kit.glb`; `toolkit validate` passes |

#### DENSITY — four polish areas

| ID | Feature | Why Expected | Complexity | Observable / Testable |
|----|---------|--------------|------------|----------------------|
| DENSITY-01 | **Neon & signage density** | Cyberpunk read depends on layered light; sparse signs = dead city | MEDIUM | Signing on every major frontage, **multi-layer** (blade signs at varied heights + flat/roof signs), colour-varied glow; clears the KLCC ring and lights the Jalan Ampang spine. Visual: no long dark arterial stretches |
| DENSITY-02 | **Building density & variation** | Repetition/empty blocks read as placeholder | MEDIUM–HIGH | Fewer "alleyway" gaps on key frontages than v1's 20% cull; **scale + kit-index + rotation variation** per block; no visible "twin" wall of identical buildings on the spine; downtown taller than outskirts |
| DENSITY-03 | **LRT detail + moving trains** | The elevated line is THE Ampang identity; static empty track looks unfinished | HIGH | Elevated station structures (platform + canopy + name sign) at each name; **trains visibly move** along the corridor (translation along spline at constant speed; loops/passes) during a normal observation window |
| DENSITY-04 | **Street props & ambience** (rain + props) | Ground-level life: props + weather carry the mood more than geometry | MEDIUM | Props (existing kit: trash carts, dumpster, barrels, crates, bags, trucks) populate kerbs/alley mouths; **rain** overlays the scene and reads at night; no props on active driving lanes |
| DENSITY-05 | **Budget-safe** (instancing + KTX2/GLB PBR, no new draw-call explosion) | Constraint: must run on the captured build's WebGPU budget | MEDIUM | `toolkit verify --scenario drive` still PASSes with HUD speed delta; stable frame pacing on the spine drive (no sustained stutter introduced); new repeatable objects are instanced, not per-mesh draw calls |

#### VERIFY — in-browser proof ("done = verified in browser")

| ID | Feature | Why Expected | Complexity | Observable / Testable |
|----|---------|--------------|------------|----------------------|
| VERIFY-01 | Boot-order assertions automated | "Title-first" must be proven, not asserted | MEDIUM | `toolkit verify` gains a `title`/`boot-order` check: before click → assert no map/kit fetch & no GPU adapter request; after click → assert in-place selection (no navigation entry) |
| VERIFY-02 | `--map-name ampunk` display vs `ampang` id check | Catches accidental rename | LOW | Verify reads served `map.json.name === "ampang"` while the UI button text is `AMPUNK` |
| VERIFY-03 | Landmark presence checks (screenshot + scene probe) | Landmarks must actually render, not just exist in data | MEDIUM–HIGH | From a scripted camera pose per landmark, screenshot is filed + a scene-graph/`landmarks.assets` probe confirms the asset loaded; artifacts named `landmark-kl-tower.png`, etc. |
| VERIFY-04 | Moving-train / animated-LED evidence | Proves motion, not just presence | MEDIUM | Two frames ~2 s apart at the LRT corridor differ near the train (pixel-diff or transform probe); Saloma LED shows a colour change or emissive present |
| VERIFY-05 | Determinism regression | Stops the "wrong content" bug returning | MEDIUM | Select AMPUNK twice in one session (and in a fresh profile) → both loads fetch `maps/ampang/map.json` |

---

### Differentiators (Competitive Advantage)

Where this mod goes beyond "it works" — all should still be observable in-browser.

| ID | Feature | Value Proposition | Complexity | Notes |
|----|---------|-------------------|------------|-------|
| D1 | **Cinematic title, no preload** — animated neon title card over a still/2D backdrop | Sells the world before paying for it; feels intentional vs a loading-then-menu | LOW–MEDIUM | Static poster/animated CSS or a single pre-rendered frame; must not instantiate the renderer |
| D2 | **Distinct world identity: AMPUNK vs METRO** (colour, subtitle, one-line blurb per button) | Makes the two worlds a *choice*, not two identical buttons | LOW | Cyan metro / magenta ampunk already exists; add one-line descriptors + hover state |
| D3 | **Saloma LED light cycle** (slow colour-cycling canopy at night) | The signature KL night shot; cheap, high impact | LOW | Emissive/vertex-colour animation or TSL time-based tint; verify via frame diff |
| D4 | **LRT trains with stops/lights** (headlights, dwell at stations) | Turns the line into living infrastructure | MEDIUM | Spline motion + a stop at each named station; headlight emissive |
| D5 | **Rain + neon reflections** subtle wet-road feel | Amplifies neon; classic cyberpunk differentiator | MEDIUM | Weather overlay + emissive puddle accents; existing puddle PBR set reused |
| D6 | **Landmark "hero" framing from spawn** — spawn/sight-lines arranged so Petronas + KL Tower + Batu Caves reveal on the drive | Makes the map read as KL in the first 15 s | MEDIUM | Uses existing `downtown` anchor + sightline checks; no new systems |
| D7 | **Named-station signage set** (Cempaka, Cahaya, Pandan Indah, Ampang) as reusable flat signs | Recognizable local flavour + reusable kit asset | LOW–MEDIUM | Flat signs (stride-6 placement) with real names (§6) |
| D8 | **Batu Caves as a high-contrast setpiece** (dark limestone vs gold vs rainbow, backlit cave) | The single strongest "this is Malaysia" beat | MEDIUM–HIGH | Material contrast carries it; limestone = desaturated rock, gold = high-metalness emissive-lite, stairs = 8–11 colour bands |

---

### Anti-Features (Commonly Requested, Often Problematic)

| ID | Anti-Feature | Why Requested | Why Problematic | Alternative |
|----|--------------|---------------|-----------------|-------------|
| A1 | **Preload the world behind the title** ("so it boots faster") | Feels like less waiting | Re-introduces the exact waste v2.0 removes; competes with title render; can corrupt `?map=` determination | BOOT-01: no world fetch until click; show a boot state instead (BOOT-04) |
| A2 | **`location.href` with `?map=` for selection** | Simplest way to reuse existing routing | Full reload = title flash, module re-init, the "wrong content" race | BOOT-02: `history.replaceState` + in-place boot; keep serve router for the actual `/maps/*` resolution |
| A3 | **Global search-replace `ampang`→`ampunk`** | "Just rename it" | Breaks URLs, `maps/ampang/`, `/__map/ampang`, `map.json.name`, tests, router whitelist | BRAND-02/03: display-only; internal `ampang` |
| A4 | **Full 1:1 photogrammetric KL** | "Most accurate" | Impossible within draw-call budget & captured-build constraints; kills perf | Stylized-but-recognizable silhouettes (§6) + cyberpunk dressing |
| A5 | **Scaled-to-real-metres absolute placement** (e.g. Batu Caves 13 km away verbatim) | Looks "correct on a map" | Actual Ampang↔Batu Caves is ~13 km; the map bounds are ±1.2 km — can't be literal | Compress distances; place Batu Caves at a gate/edge with a sightline, good approach road; keep *relative* ordering & recognizability |
| A6 | **Separate GLB files per landmark** | "Cleaner assets" | Modding contract: landmarks must be kit tower entries in `kit.glb`; separate files won't load via the city builder | LANDMARK-06: add to kit |
| A7 | **Per-mesh draw calls for dense props/signs/trains** | "Easier to script" | Blows the budget; WebGPU stutter | Instanced placements (existing strides) + LOD; reuse kit props; trains as instanced/1 mesh |
| A8 | **Particle-heavy rain (per-drop meshes)** | "Realistic" | Costly, and drops on a 2 MB bundle's renderer may be brittle | Screen-space/overlay rain or shader particles, low cost (DENSITY-05) |
| A9 | **New missions/races/lore for KL** | "Makes it feel finished" | Out of scope for v2.0; time sink; mission system is bundle logic | Out of scope per PROJECT.md; keep v2.0 = boot + visuals |
| A10 | **Regenerating minimap/landuse from a *different* seed** | "Cleaner" | Breaks bounds + mission/race/sigil snapping shipped in v1.1 | Regenerate from the **same generator data** (dependency §) |

---

## Feature Dependencies

```
BOOT-02 (in-place select)
   └──requires──> BOOT-01 (no 3D/map init before pick)   [can't boot in place if title already booted a world]
   └──requires──> serve router determinism (per-request map, not process-global)
                       └──fixes──> BOOT-03 (deterministic content)

BOOT-03 ──requires──> maps/ampang/map.json  ──requires──> generate-map.js output (regenerated w/ new geometry)

BRAND-01..04 ──requires──> BOOT-02 (must not reload, or label/path drift returns)

LANDMARK-01..06
   └──requires──> kit additions (kit.json + kit.glb entries)       [LANDMARK-06]
   └──requires──> generate-map.js landmark placements              [LANDMARK-05]
   └──enhances──> DENSITY-02 (downtown taller / composition)

DENSITY-03 (LRT trains + station detail)
   └──requires──> LRT corridor geometry from generate-map.js (exists in v1)
   └──requires──> LANDMARK-03 station name signs (shared geometry)

DENSITY-05 (budget) ──constrains──> LANDMARK-*, DENSITY-01..04
   └──requires──> instancing + LOD + KTX2/GLB PBR

Minimap/landuse regen
   └──requires──> final map.json geometry (so it must run AFTER LANDMARK/DENSITY placement changes)
   └──requires──> SAME generator seed/road graph (protects v1.1 bounds snapping)

VERIFY-01..05
   └──requires──> all of BOOT/BRAND/LANDMARK/DENSITY implemented (it's the proof layer, runs last-ish)
   └──enhances──> every category (gives the acceptance gate)
```

### Dependency Notes (for roadmap ordering)

- **BOOT-01 before BOOT-02/03:** you cannot "boot the chosen world in place" until boot is actually deferred; and you cannot get deterministic content until map resolution is per-request. Fix the serve router's process-global `activeMap` (currently `toolkit/lib/serve.js` module-level `let activeMap`) as part of BOOT-03 — it is the direct cause of the "wrong content after reload" symptom.
- **BRAND after BOOT:** renaming is trivial but depends on in-place selection, otherwise the label can re-derive from `?map=` on reload.
- **LANDMARK & DENSITY can share a kit-generation phase** but both must land **before** minimap/landuse regen and **before** VERIFY-03/04.
- **Minimap/landuse regen is downstream of geometry** and must reuse the same generator seed/road graph — do not fork the seed (anti-feature A10), or v1.1 bounds snapping breaks.
- **VERIFY-01/02 (boot-order + rename)** can be built alongside BOOT/BRAND (cheap, high value); **VERIFY-03/04 (landmarks, motion)** come after LANDMARK/DENSITY.
- **No conflicts** between the four polish areas beyond the shared budget (DENSITY-05) — watch combined sign + building + train instancing cost.

---

## MVP Definition

MVP here = the smallest set that makes v2.0 *true and verifiable* (not necessarily the prettiest).

### Launch With (v2.0 must-have)

- [ ] BOOT-01, BOOT-02, BOOT-03, BOOT-05, BOOT-06 — title-first + in-place + deterministic (the milestone's reason for existing)
- [ ] BRAND-01, BRAND-02, BRAND-03 — `ENTER AMPUNK`, internal `ampang`
- [ ] LANDMARK-01, -02, -03, -04, -05, -06 — all four landmarks (user chose "all four")
- [ ] DENSITY-01, -02, -03, -04, -05 — all four polish areas (user chose "all four")
- [ ] Minimap/landuse regen (dependency)
- [ ] VERIFY-01..05 — "done = verified in browser"

### Add After Validation (v2.x)

- [ ] D3 Saloma LED light *cycle* (vs static emissive) — enhance once base landmark verified
- [ ] D4 train dwell/headlights — enhance once basic motion verified
- [ ] D6 spawn sightline framing — tune after landmarks placed
- [ ] BOOT-04 boot-progress UI refinement — after core boot works

### Future Consideration (v3+)

- [ ] D5 rain + wet-road reflections — highest-risk ambience; defer past base density
- [ ] D7 full named-station signage set beyond core stations
- [ ] D8 Batu Caves micro-detail (cave interior, monkeys, statues) — cost/benefit later

---

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| BOOT-01 | HIGH | MEDIUM | P1 |
| BOOT-02 | HIGH | HIGH | P1 |
| BOOT-03 | HIGH | HIGH | P1 |
| BOOT-05 | HIGH | LOW | P1 |
| BOOT-06 | MEDIUM | LOW | P1 |
| BRAND-01/02/03 | HIGH | LOW | P1 |
| BRAND-04 | MEDIUM | LOW | P2 |
| LANDMARK-01 (KL Tower) | HIGH | MEDIUM | P1 |
| LANDMARK-02 (Saloma Link) | HIGH | MEDIUM | P1 |
| LANDMARK-03 (Ampang streetscape) | HIGH | MEDIUM | P1 |
| LANDMARK-04 (Batu Caves) | HIGH | HIGH | P1 |
| LANDMARK-05/06 | HIGH | LOW–MEDIUM | P1 |
| DENSITY-01 (neon) | HIGH | MEDIUM | P1 |
| DENSITY-02 (buildings) | HIGH | MEDIUM–HIGH | P1 |
| DENSITY-03 (LRT + trains) | HIGH | HIGH | P1 |
| DENSITY-04 (props; rain) | MEDIUM–HIGH | MEDIUM | P2 |
| DENSITY-05 (budget) | HIGH | MEDIUM | P1 |
| Minimap/landuse regen | HIGH | LOW–MEDIUM | P1 |
| VERIFY-01/02 | HIGH | MEDIUM | P1 |
| VERIFY-03/04/05 | HIGH | MEDIUM–HIGH | P1 |
| D3 Saloma LED cycle | MEDIUM | LOW | P2 |
| D4 train headlights/dwell | MEDIUM | MEDIUM | P2 |
| D6 spawn sightlines | MEDIUM | MEDIUM | P2 |
| D5 rain reflections | MEDIUM | MEDIUM | P3 |

---

## Competitor / Prior-Art Feature Analysis

| Feature | AAA open-world driving (title-first + cinematic menu) | Indie Three.js/WebGL city demos | **Our approach** |
|---|---|---|---|
| Title-first boot | Menu renders before scene load; world loads after confirm with progress | Often auto-boots scene with a "click to start" gate | Static title, **zero** renderer/map work, in-place boot after pick (BOOT-01/02) |
| World selection | Track/world select with thumbnail + description, no page reload | Single world | Two labelled worlds (METRO / AMPUNK) with in-place switch, same page (BRAND, D2) |
| Landmark reading | Hand-tuned silhouettes + LOD so icons read at distance | Geometric approximations | Stylized-but-recognizable silhouettes, real proportions called out in specs (§6), far LOD |
| Street density | Layered signage + props + lighting per district | Sparse, repeated assets | Multi-layer neon, less uniform buildings, instanced props, moving trains |
| Verification | Human QA | Manual eyeballing | Automated browser markers + screenshots (VERIFY), "done = verified in browser" |

---

## §6 Place Reference Card (testable real-world facts)

Use these to make REQUIREMENTS observable rather than vague. Distances are compressed to fit map bounds (see anti-feature A5); recognizability is preserved via silhouette + proportions.

| Landmark | Distinguishing traits (use in acceptance) | Numbers to encode in specs | Sources |
|---|---|---|---|
| **Petronas Twin Towers** (existing v1) | Two identical tapering towers + skybridge; tallest twin towers in world | 88 storeys, **451.9 m**, skybridge on **41–42 floors** at **~170 m**, ~58 m long | already in v1; Wikipedia/Grokipedia/twotowers.my |
| **KL Tower (Menara KL)** | Slender **tapered concrete shaft**, enlarged **pod/head** near top (observation + revolving restaurant), **lattice steel antenna spire**; sits on a hill (Bukit Nanas) | **421 m total**, antenna tip; **335 m** pod roof; **~300 m** observation level | mytrip.my; klia2.info; grokipedia |
| **Saloma Link (Pintasan Saloma)** | Curved **lantern/sirih-junjung** canopy wrapped in **diamond aluminium/glass panels with programmable LEDs**; white steel; highlighted after dark; connects Kampung Baru ↔ KLCC | **69 m** lit main span; **~370 m** total pedestrian route; **~4,100** diamond panels; **3 m** wide; **~7 m** clearance | Wikipedia (Saloma Link); where2go.com.my; malaysia-asia.my; loka.my |
| **Ampang Point** | **Low-rise (~4-storey) community mall** on Jalan Ampang, prominent fascia signage; anchor-tenant look | ~4 levels; ~300,000 sq ft NLA; completed 1993 | getoccupi.com; Yelp |
| **Ampang LRT Line (AG)** | Elevated rail corridor through Ampang Jaya; named stations in order | Terminus **Ampang (AG18)**; **Cahaya AG17 → Cempaka AG16 → Pandan Indah AG15 → Pandan Jaya AG14 → Maluri AG13** … to Sentul Timur AG1; 18 stations; Brand line `3 Ampang Line` | mrt.com.my; klia2.info; Wikipedia station list |
| **Batu Caves** | **Gold Murugan statue** at base of **steep rainbow staircase** into a **limestone cave**; 400-Myr limestone hill | Statue **42.7 m (140 ft)**; **272** steps; **8–11** rainbow colour bands (repainted 2018) | batucaves-guide.com; wegowithanuar.com; trip.com |

> Note: the real Ampang LRT line is **surface-level** east of Maluri, elevated through the city core; the game's corridor is stylized elevated — keep it elevated for visibility, but use **real station names & order**.

---

## Sources

**Real-world landmark facts**
- Saloma Link — Wikipedia (https://en.wikipedia.org/wiki/Saloma_Link); where2go.com.my; malaysia-asia.my; loka.my; nomadotravel.app
- KL Tower — mytrip.my; klia2.info; grokipedia.com; mrtkl.com
- Batu Caves — batucaves-guide.com (rainbow steps + Murugan statue fact pages); wegowithanuar.com; trip.com
- Ampang Point — getoccupi.com; Yelp (AMPANG POINT SHOPPING CENTRE)
- Ampang LRT Line — mrt.com.my (`lrt_ampang`); klia2.info (Pandan Indah, Cempaka); Malaysian Public Transport Wiki; Wikipedia "List of rail transit stations in the Klang Valley area"

**Genre / UX expectations (industry consensus)**
- Procreator "5 Best Practices for Game UI Design"; nastyrodent "Game Menu Navigation: AAA Menu Systems"; h-idris.me "Racing Game UI/UX Design"; r/gamedesign "Games without a start screen" — all agree: title before scene, option for settings pre-start, split load into menu/after-confirm, clean unmistakable primary actions.

**Codebase (constraints & dependencies)**
- `.planning/PROJECT.md` (v2.0 milestone, boot-order finding, constraints)
- `.planning/MILESTONES.md` (v1.1 shipped: dual buttons, `?map=` routing, bounds snapping)
- `tools/generate-map.js` (landmark placements, sign/topple builders, 20% building cull, KLCC clearing, bounds)
- `toolkit/lib/serve.js` (process-global `activeMap` — root cause for BOOT-03 determinism)
- `toolkit/lib/verify.js` (existing world-select markers, `--map-name`, markers PASS gate)
- `captures/live/models/game/city/kit.json` (21 buildings / 26 towers / 11 props / 23 signs; existing props: trash_cart, dumpster, barrel, crate, truck, etc.)
- `docs/modding-guide.md` (landmarks are kit tower entries; stride placement contract)

---
*Feature research for: v2.0 Title-First Boot & Ampang Map v2 (BOOT / BRAND / LANDMARK / DENSITY / VERIFY)*
*Researched: 2026-12-03*
