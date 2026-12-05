---
phase: 13-density-polish-motion-budget-verification
researched: 2026-12-05
confidence: MEDIUM
status: complete
sources: [captured bundle (deobfuscated/index.js + minified index-BF0aHqAk.js, both copies), captures/live/maps/metro/map.json, overlay kit.json + kit.glb (decoded), toolkit/tools source, Phase 12 evidence frames (measured), 13-CONTEXT.md, 13-UI-SPEC.md @774a684]
---

# Phase 13 — Density Polish, Motion & Budget Verification: Research

> Scope: what the planner needs to write executable plans for DENSITY-01..05 and VER-03/04.
> Confidence is **MEDIUM**: every engine fact in §1 was read this session in the bundle and
> cross-checked against the game's own data (HIGH); the *numbers* that depend on running the
> game (perf baseline, LED diff amplitude, the Batu Caves pixel count N) are **unmeasured**
> until execution (LOW) and are marked as such. Nothing below was assumed from memory.

## 0. Summary and the three things that need a human decision

**Primary recommendation:** build the perf ceiling first (13-01), then density as pure
generator data (13-02, 13-03), then station statics (13-04), then the evidence harness
(13-05). Three locked inputs collide with the captured engine and are surfaced, not worked
around:

| # | Locked input | What the engine actually does (evidence) | Consequence |
|---|---|---|---|
| A | D-06 / UI-SPEC §Motion 1: "trains are instanced cars animated along the corridor spline", 14 km/h, 90 s headway | **No stateless data path moves a new instance.** The only per-frame instance mover is the traffic fleet (count, RNG seed and model fixed in code/settings) and struck props (§1.3). No mover, spline, timetable or per-instance animation channel exists in `map.json`. | Moving trains are **not reachable from data**. 13-04 stops on this item at a `checkpoint:decision`. No bundle patch is planned. |
| B | D-09: "extra ambient traffic density — additional NPC cars … moved by the existing fleet path" | Fleet capacity is `Se.trafficCars` (28 ultra / 20 low / 12 phone / 8 lite). Nothing in `map.json` reaches it; only the road graph (lanes) does (§1.3). | The generator cannot add NPC cars. The measurable truth is recorded (13-01 measures it); D-09 as written is unimplementable from data. |
| C | UI-SPEC §Motion 2: Saloma LED = authored 5-step × 0.5 s cycle, 0.35 ↔ 1.0 | The Saloma's lit rows are **46 + 47, both `kind 5`**, which the kit shader renders **constant in time** (brightness 1.13). Its LED is bright, static and blown out today (§1.2, measured frame). The shader offers only: steady, ±12 % slow "breath" (`kind 2`), or a 10 %-of-instances frame-rate strobe. | The 5-step cycle is **not reachable from data**. The engine-native equivalent is a `kind 2` recolour (breath, period 6.73 s for this instance). Amplitude vs the VER-04 threshold is unmeasured — 13-04 recolours, 13-05 measures and stops if it cannot clear the calibrated threshold. |

Two further corrections to binding inputs are recorded because the engine wins:
the UI-SPEC's "sign field-order defect" is **withdrawn** (§2), and the UI-SPEC's pixel
thresholds (2 % non-target, 5 % LED) were written before ambient motion was measured —
existing same-camera frames already differ by 1.0–2.8 % within under a second (§1.7), so
every threshold is calibrated against a measured control pair (§5).

## 1. Engine facts (captured bundle, read this session)

Line numbers cite `deobfuscated/index.js`; byte offsets cite the minified bundle. The two
minified copies differ by one byte of position only (the overlay carries the v1.0 Ampang
data splice after the sigil list — a data-only IIFE gated on `?map=ampang`, no logic).

### 1.1 Placement decode — `Dd` (deobfuscated 66451–66516, colliders 66708–66732)

```js
const m = c === 6 ? 2 : -1;   // yOff index (stride 6 only)
const A = c === 6 ? 3 : 2;    // z index
const g = A + 1;              // rotY index  (radians)
const b = A + 2;              // scale index (uniform)
… const K = t[U*c + g]; VR.setFromAxisAngle(Cj, K);   // rotation about +Y, RADIANS
… const V = t[U*c + b]; hA.setScalar(V); Xc.compose(QR, VR, hA);
```

Minified proof: `…K=t[U*c+g],V=t[U*c+b]…VR.setFromAxisAngle(Cj,K),QR.set(Q,j,ue),hA.setScalar(V),Xc.compose(QR,VR,hA)…`
— `captures/live/assets/index-BF0aHqAk.js` offset **1235842** (the `setFromAxisAngle`
call), `mods/ampang/overlay/assets/index-BF0aHqAk.js` offset **1235843**; `Dd` begins
≈1235018 in the overlay copy.

| Stride | Layout the engine reads | Consumers |
|---|---|---|
| 5 | `[assetIdx, x, z, rotY, scale]` — world y = `groundY` | `city:buildings` (seedOffset 0), `city:towers` (100000), `city:props` via `RX`, `city:lamps` via `MX` (repacked) |
| 6 | `[assetIdx, x, yOff, z, rotY, scale]` — world y = `groundY + yOff` | `city:signs` (seedOffset 300000, 69634–69647), `city:landmarks` (400000, 69660–69672) |

Game's own data agrees: captured metro `signs` field 4 spans −3.14…3.14 and field 5 spans
0.55…1.20; captured `landmarks` row `twr_23 [2,-56.31,21.51,-390.49,6.28,1]` — 6.28 is 2π.

Other decoders read this session (all differ from their comments in the schema/doc):

| Collection | Actual decode | Evidence |
|---|---|---|
| `lamps` stride 4 | `[x, z, rotY, glowFlag]` → `Dd` row `[0, x, z, rotY, 1]`, `seedOf = glowFlag ? 1 : 0` | `MX` 68683–68698; metro f2 ∈ −3.142…3.142, f3 ∈ {0,1} |
| `wires` stride 7 | `[x0, y0, z0, x1, y1, z1, sag]`, y = `groundY + yOff`; glow is **index-derived** (`(m·2654435761) % 7 === 0`), not a flag | `BX` 68824–68839; metro f6 ∈ 0.51…2.1 |
| `screens` stride 7 | `[shape 0=square\|1=portrait, x, yOff, z, rotY, width, height]`; quad centre lifted by `height/2`; per-screen phase `ev(index + 500000)` | `NX` 68951–68963; metro f5 ∈ 4.27…7.61, f6 ∈ 5.55…10.81 |
| `props` stride 5 | `[idx, x, z, rotY, scale]`; a static collider box `[x, groundY + h·s/2, z, w/2, h/2, d/2, rot]`; only props named in the bundle's `CX` mass table get dynamic bodies (`eN` 95946–95952) | `RX` 68753; `CX` 68724–68752; `eN` 95924 |

### 1.2 The per-instance seed — the only per-instance lever data has

`Dd` sets `seed = ev(index + seedOffset)` per instance (`S[U] = u(U)`, 66512) and the kit
material `Mj` (66327–66431) gates every emissive on it. Minified TSL helper identities,
verified at their definitions: `mt`=fract (20694), `kt`=sin (20695), `ss`=floor (20691),
`Qs`=sin (22573), `vt`=step (20723), `ze`=mix (20738), `Oe`=smoothstep (20742), `gs`=time
(23601). With those, for a row of kind k on an instance whose seed is s:

| kind | emissive (× palette colour) | time behaviour |
|---|---|---|
| 1 room, 4 curtain wall | `N(s) · max(C) · step(0.18, s) · D(t) · cellHash` | `D = sin(t·0.7 + s·60)·0.08 + 0.92` — ±8 %, period 8.98 s; cells 3 m × 3.4 m; dark when `s ≤ 0.18` |
| 2 neon | `B(s) · (sin(t·ω + s·40)·0.12 + 0.88) · step(0.06, fract(s·13.7)) · 0.5` | **breathes ±12 %**; `ω = sin(s·3.3)·1.5 + 0.4` → period 2π/ω ∈ [3.3 s, ∞) |
| ≥ 5 sign / text | `B(s) · step(0.06, fract(s·13.7)) · W(t) · 2.2` | `W = 1` for 90 % of instances → **constant**; for 10 % (`fract(s·29.3) > 0.9`) `W` toggles 0.15 ↔ 1.0 at frame rate for 6.7 s in every 27.3 s (a strobe) |
| 0 matte | palette emissive × 1 (≈0) | none |

where `B(s) = fract(s·5.9)·0.6 + 0.55 ∈ [0.55, 1.15)`; `step(0.06, fract(s·13.7))` is the
"dead neon" gate (≈6 % of instances are off).

Computed with the bundle's own `ev` for the nine landmarks (`landmarks` offset 400000):

| idx | landmark | seed | neon on | brightness | kind-5 strobe | kind-2 period | windows on |
|---|---|---|---|---|---|---|---|
| 0 | twr_klcc_1 | 0.99687 | yes | 1.079 | no | 35.10 s | yes |
| 1 | twr_klcc_2 | 0.35067 | yes | 0.591 | no | 3.54 s | yes |
| 2 | twr_kl_tower | 0.32164 | yes | 1.089 | no | 3.67 s | yes |
| 3 | **twr_saloma_link** | 0.84187 | yes | **1.130** | no | **6.73 s** | yes |
| 4 | twr_ampang_point | 0.77349 | yes | 0.888 | no | 5.10 s | yes |
| 5 | twr_lrt_cempaka | 0.69428 | yes | 0.608 | no | 4.11 s | yes |
| 6 | twr_lrt_cahaya | 0.06014 | yes | 0.763 | no | 9.03 s | **no** (`s ≤ 0.18`) |
| 7 | twr_lrt_pandan_indah | 0.78555 | yes | 0.931 | no | 5.31 s | yes |
| 8 | twr_batu_caves | 0.49387 | yes | 1.098 | no | 3.31 s | yes |

Rows each landmark actually carries in the deployed `kit.glb` (`_MATID` vertex histogram,
decoded with `@gltf-transform` + meshopt): `twr_saloma_link` = **0, 46, 47**;
`twr_kl_tower` = 0, 1, 16, 46; `twr_ampang_point` = 0, 1, 46; stations = 3, 15, 46, 50, 51,
52; `twr_batu_caves` = **0, 24 only** (confirms the user's finding: no gold, no rainbow).

Consequences for Phase 13:
- **The Saloma LED does not animate.** Rows 46/47 are kind 5 → steady at 1.13 → the
  blown-out white bar in `landmark-twr_saloma_link-close.png`. A VER-04 LED diff today is
  rain-only.
- **No per-instance material field exists** in any placement row. "Palette band per
  building" (UI-SPEC §In-World 4) is not assignable from the generator. What the generator
  *does* control is each instance's **row index**, hence its seed, hence its window colour
  family (`R = sin(s·7.31)`: warm / cool / pink), its window on/off, neon brightness, the
  dead-neon and strobe classes, and the kind-2 period. Index-order assignment is the one
  legitimate per-instance "palette" lever, and it is pure deterministic generator data.
- The twins' neon differs (1.079 vs 0.591) and CAHAYA's warm rows are dark — index-hash
  effects worth recording, not Phase 13 work.
- The strobe class is photosensitive-epilepsy relevant: the generator must place hero
  signs (large blades, billboards) on **lit, non-strobe indices**.

### 1.3 What can move an instance — exhaustive

| Mover | Evidence | Reachable from `map.json`? |
|---|---|---|
| Traffic fleet `foe` (97455–) | `maxCars: Se.trafficCars`; RNG seed literal `1234567`; model `/models/game/npc_car.glb` (needs `lod0_*`/`lod1_*` nodes + textured first material) or a procedural fallback; kinematic bodies; spawns 110–230 m around the **player**, `life` 25 s; density multiplier only via `setMissionActive` | **No** for count/geometry. Lanes come from `roads`/`nodes`/`highways` only. |
| Knockable props `eN` (95924–) | the **only** caller of `Dd.setInstanceTransform` (96100, 96118) — struck props with a `CX` mass | No (physics) |
| Lamps `MX.setLit` | `setSeed` only (68711–68713) | No |
| Shader time | ad screens: 9 s per atlas frame + 0.7 s wipe (`WF` 62211–62237, `period = 9`); kit neon ±12 %; windows ±8 %; rain (`lensRain: true`, `collisionRainCount: 2750`, `rainSplashes: true`, 61730–61737); water; ambient **smoke/steam** emitters (`jX` 70362–, count `Se.ambientCount` 40/20/10 — a setting, not audio) | Only through seed/row choice |

There is no train, mover, spline, patrol or animation channel anywhere in the bundle
(grep `train|mover|spline|patrol|catmull` → nothing relevant). The probe hook
(`toolkit serve --probe`, `window.__lmHook`) is test instrumentation and is never shipped.

**D-05's audio half has no data path either.** `map.json` carries no audio field; the
"existing city ambience" is three global loops (`/light-rain.mp3`, `/night-ambience.mp3`,
`/thunderstorm.mp3`, 81626) and `ambientCount` belongs to the smoke system. "Generator
props" is reachable; "audio emitter hints" is not.

### 1.4 An existing generator defect the research found (ad screens)

`tools/generate-map.js:520–523` writes `screens.push(1, x, y, z, rand(), rand(),
floor(rand()*10))` — but fields 5/6 are **width/height in metres** (§1.1). Ampang's "12 ad
screens" are 0.16–0.85 m wide, 0–9 m tall slivers (one has height 0). The captured
convention is 4.3–7.6 m × 5.6–10.8 m. Ad screens are an existing **animated**, coloured,
two-draw billboard pipeline — the cheapest real billboards available to DENSITY-01.

### 1.5 A unit mismatch to confirm with the live probe (Saloma `rotY`)

`tools/landmarks/data.js:199` stores `rotY: 90` for Saloma (the comment and the generator
at `generate-map.js:331` treat it as **degrees**); `Dd` reads **radians**. If the engine is
authoritative, the bridge stands at `90 mod 2π = 2.035 rad = 116.6°`, not 90°. This has not
been observed live; 13-02's probe reads the Saloma instance matrix back and records the
answer. It matters for the Saloma fascia pose in `tools/shots.js` (perpendicular to the
deck must use the true rotation).

### 1.6 Measuring the build

- three in this build exposes `renderer.info.render = {calls, frameCalls, drawCalls,
  triangles, …}`; `render.calls++` fires once per rendered object, `render.drawCalls++`
  in the backend per draw. Draw-call term gates on `render.calls`.
- The game loop is `renderer.setAnimationLoop` (109163) → one `requestAnimationFrame` per
  frame; frame timestamps are shared by all callbacks in a frame, so a page-init rAF wrapper
  yields exact frame intervals.
- `__app.perf` is **not** a global (only named in a help string, 109305); the only bundle
  global is `window.__THREE__` (17899). The renderer is reachable through the existing
  probe seam: `window.__lmHook.renderer` (`tools/capture-landmarks.js:316`, `toolkit/lib/serve.js:75`).
- Adaptive DPR is on by default on desktop and would mask frame-time regressions; the
  run must pin `?quality=ultra&dpr=1` and fail closed if the drawing-buffer size changes.

### 1.7 Ambient motion is a measured fact (per the corrected UI-SPEC @774a684)

Rain is plainly visible in the Phase 12 frames
`builds/verify-artifacts/landmarks/landmark-twr_saloma_link.png`,
`landmark-twr_batu_caves.png`, `landmark-twr_lrt_cempaka.png`, and is always on in the
bundle (§1.3). **Measured proxy** (existing HUD vs `-clean` frames, same pinned camera,
≈0.5–1.0 s apart — *not* 2.0 s; metric = share of pixels whose luma changed ≥ 16/255;
frames are 1264×625):

| Camera | whole frame | central crop (x 15–85 %, y 12–62 %) | central, ≥ 8/255 |
|---|---|---|---|
| Saloma Link | **2.127 %** | **2.797 %** | 6.431 % |
| LRT Cempaka | 1.658 % | 2.556 % | 5.686 % |
| Ampang Point | 1.794 % | 1.978 % | 4.901 % |
| Batu Caves | 1.013 % | 0.797 % | 1.870 % |
| KL Tower | 0.209 % | 0.044 % | 0.658 % |

Caveats: uncontrolled interval, HUD visibility differs between the two frames, the minimap
canvas survives in `-clean` (bottom-left) and is excluded by the central crop. The 2.0 s
figure is **unmeasured — to be measured by plan 13-05** (control pair). Implication: the
UI-SPEC's 2 % whole-frame tolerance is already at/below the ambient level at the Saloma
camera; `camera_moved` must rest on the camera pose read-back, and every pixel threshold
must be stated with its margin over a measured control.

### 1.8 Colour baselines measured on the real frames (for the VER-03 feature assertions)

HSV classifier, "lit" = saturation ≥ 0.35 and value ≥ 0.45; blue (hue 200–250°) is the
night sky/fog tint and is **not** evidence.

| Frame | amber | red | green | cyan | magenta | near-white (s < 0.10, v > 0.85) |
|---|---|---|---|---|---|---|
| `landmark-twr_batu_caves-close.png` (whole) | 446 | 378 | 197 | 15 047 (city) | 8 241 (city) | 0.04 % |
| `landmark-twr_batu_caves-clean.png` (whole) | 846 | 3 539 | 1 704 | 3 044 (city) | 3 990 (city) | 0.03 % |
| `landmark-twr_saloma_link-close.png` (central crop) | 146 | 21 | 46 | **214 (0.08 %)** | 1 694 (0.61 %) | **4.10 %**, mean luma 82.7 |
| `landmark-twr_saloma_link-clean.png` (central crop) | 146 | 733 | 229 | 1 769 (0.64 %) | 3 188 (1.15 %) | 0.30 % |
| `landmark-twr_lrt_cempaka-clean.png` (central) | 260 | 281 | 265 | 8 486 (3.06 %) | 1 597 | 0.09 % |

So today's Batu Caves frames carry **zero** coloured pixels attributable to the landmark
(every coloured pixel is surrounding city light), and today's Saloma close shot has 0.08 %
cyan and 4.1 % near-white in its centre — both are the negative baselines the VER-03
assertions must FAIL on. The positive-side counts cannot exist before the concurrent Batu
Caves recolour lands; the plans fix thresholds above the measured noise and require the
executor to record the measured positive values.

## 2. The "sign field-order defect" is withdrawn

`13-UI-SPEC.md` §In-World 3 called the sign rows "swapped". They are not: the generator
writes `[idx, x, yOff, z, rotY, scale]` (`generate-map.js:485`) and `Dd` reads exactly that
(§1.1; the UI-SPEC's own measurement "0.00–6.28 / 0.70–1.30" is an angle and a scale). The
claim came from a wrong comment. As of HEAD the concurrent work (commit `18c7012`) has
already corrected the order in `tools/schemas/map-schema.js:58–63`, `docs/engine/map-city-kit.md`
§4 (strides 5 and 6), `12-RESEARCH.md`, `12-VERIFICATION.md` and STATE.md; the only record
still carrying it is the UI-SPEC's own defect note. Still mis-documented at HEAD and owned by
plan 13-02: the `lamps` row (`[x, z, rotY, glowFlag]`, not `[x, y, z, glowFlag]`), the `wires`
row (7th value is the sag in metres; glow is index-derived), and `screens` (undocumented —
`[shape, x, yOff, z, rotY, width, height]`). No migration is planned. What is kept, as a
regression guard: one live-instancer probe (a sign with `rotY = 0.7`, `scale = 1.3`, read
back from `city:signs`), and a static check over every emitted row with a swapped-field
negative fixture. If the live probe contradicts §1.1, the engine wins — stop and report.

## 3. Harness conventions to extend (read this session)

- `toolkit/lib/verify.js`: `verify(dir, opts)`; a scenario is a set of markers and PASSes
  only when every marker is `=== true` (`runPageProbe`, 1217–1245); boot/walk/drive live in
  `runScenario`; the drive flow presses `f`, holds `w`.
- `toolkit/index.js`: one JSON object on stdout; value-taking flags must be listed in
  `FLAGS_WITH_VALUE` (15–18) or a flag value leaks into positionals (WR-01/T-12-01);
  `VERIFY_USAGE` (74) enumerates scenarios.
- `tools/run-verify-gate.js`: 10 rows, `process.exitCode` + a 2 s unref'd guard instead of
  `process.exit(0)` (Node 26/Windows 0xC0000409); `--only` is diagnostics only.
- `tools/inspect-verdict.js --run "<cmd>" --save <file>`: exit code follows the verdict
  (0 PASS / 1 FAIL / 2 harness); it shells through the platform shell, so a gated command
  is one command in PowerShell with no expression gating.
- `tools/capture-landmarks.js`: boots via `serve --probe`, navigates `/?map=<w>&nointro#lm-probe`,
  pins the game's own camera in a rAF callback (`focusLandmark`, `H.pin`), hides the HUD for
  `-clean`, writes `capture-landmarks.json` next to the PNGs; a landmark that is not
  instanced in frame is a FAIL (592–595). This is the only evidence system; Phase 13
  extends it.
- **`builds/` is gitignored** (0 tracked files under `builds/`), so "committed artifacts"
  cannot mean git today. Measurements stay in `builds/verify-artifacts/`; the ceiling and
  any other gate input are recorded in a **tracked** file (`assets-src/perf/`, following
  the `assets-src/landmarks/landuse-reference.json` precedent).
- No PNG decoder is a declared dependency (`sharp` is transitive only). A zero-dependency
  PNG reader exists inline in `tools/check-minimap-landmarks.js`; a new shared
  `toolkit/lib/pixels.js` is the right home and does not touch the fixer's file.
- Kit naming (`toolkit/lib/lintglb.js:8, 42–45`): `^(bld|twr|sign)_[a-z0-9]+(_lod[12])?$`,
  or a free-form prop name `^[a-z][a-z0-9_]*$`; lod0 ≤ 27 680 tris per node.
- Landmark build: `node tools/landmarks/build.js --name <landmark>` (forma → normalize →
  merge → kit.json) and `npm run landmark:build`.

## 4. Density levers — what exists and what does not

| Want (UI-SPEC) | Reachable from data? | Mechanism |
|---|---|---|
| More signs, per-variant mount, tiers, hue/adjacency discipline | Yes | `signs[]` rows; `yOff` pinned to `kit.json signs[].mount ± 1.5`; row order → seed → lit/strobe class |
| Billboards | Yes | fix `screens[]` to real metre sizes (§1.4); `sign_15`/`sign_08` as Tier 2 |
| Building palette band per building | **No** (no material field) | substitute: row order → seed → window colour family / on-off; variant, scale, yaw |
| Height/width/roof jitter | Yes (variant + scale) | cap downtown scale at 1.25 per UI-SPEC |
| Street props, cables | Yes | `props[]` stride 5; `wires[]` `[x0,y0,z0,x1,y1,z1,sag]` between lamp posts (lamps at `road.width/2 + 2.2`, 7.5 m tall) |
| Tree | Only as new geometry | forma canopy < 150 tris, one primitive, a dark kind-0 row (e.g. 11); declare `width/depth` as the trunk so its static collider is a trunk box; budget-gated (D-10a) |
| Extra NPC cars | **No** | fleet count is a setting; record the measured density (13-01) |
| Audio emitter hints (D-05) | **No** | no audio field in `map.json`; ambience is a global loop (§1.3) |
| Moving trains | **No** | decision (§0.A) |
| Authored 5-step LED cycle | **No** | kind-2 breath (decision §0.C) |
| Rain / wet shader | deferred (DENSITY-04) | none |

Every collection shares one `rand()` stream in `generate-map.js`, so editing one section
re-rolls every later one. The plans give each section its own seed so later plans do not
re-roll earlier ones; minimap/landuse are regenerated and the fixer's post-fix checks apply.

## 5. Planning against the concurrent Phase 12 fix (read, not written, this session)

Post-fix semantics assumed by every plan: **measured** triangle counts gate the budget and
are cross-checked GLB ↔ kit in both directions; a missing `landuse-reference.json` key is a
hard failure. 13-02/13-03/13-04 regenerate the map and the kit, so they re-run
`check:landmarks`, `check:landmark-pack` and `check:minimap-landmarks` as written by the
fixer and never edit those checkers. The Batu Caves recolour (rows 43/60/48/46/54, no new
triangles) is the fixer's; with index 8 the statue's kind-5 rows will be lit and steady
(no strobe — computed, §1.2).

## 6. Standard Stack and Don't Hand-Roll

| Need | Use | Why |
|---|---|---|
| Browser automation | `playwright-core` over CDP, as `verify()` and `capture-landmarks.js` already do | proven on this build; no new dependency |
| Verdict gating | `tools/inspect-verdict.js --run` | exit code follows the verdict |
| Pixel math | new zero-dependency `toolkit/lib/pixels.js` (PNG inflate, luma, HSV, diff) | `sharp` is transitive, not declared |
| Geometry | forma → `tools/landmarks/build.js` → merge | the Phase 12 pipeline |
| Statistics | a tiny shared percentile helper (nearest-rank) in the perf code | no library needed |

**Package Legitimacy Audit:** no package installs in this phase. Removed/SUS: none.

## 7. Validation Architecture

| Property | Value |
|---|---|
| Framework | the repo's own JSON-verdict scripts (`{ok, verdict, markers}` + `inspect-verdict`) |
| Config file | none |
| Quick run command | `node tools/inspect-verdict.js --run "node tools/check-sign-rows.js"` |
| Full suite command | `node tools/run-verify-gate.js` (10 rows → 11 with `perf`) |

| Req | Behaviour | Test type | Automated command | Exists? |
|---|---|---|---|---|
| DENSITY-05 | draw calls / p95 within ceiling; GPU-matched; fails closed | e2e | `node tools/inspect-verdict.js --run "node toolkit/index.js verify builds/ampang --scenario perf --map-name ampang --ceiling assets-src/perf/perf-ceiling.json"` | ❌ 13-01 |
| DENSITY-01 | rows decode as authored; mount pinned; tiers/hue/adjacency; lit-index | unit + e2e | `node tools/inspect-verdict.js --run "node tools/check-sign-rows.js"`; `node tools/inspect-verdict.js --run "node tools/probe-sign-instancer.js"` | ❌ 13-02 |
| DENSITY-02, DENSITY-04 | band weights, prop bands, exclusion zones, deterministic | unit | `node tools/inspect-verdict.js --run "node tools/check-density.js"` | ❌ 13-03 |
| DENSITY-03 | station statics in the kit; trains per decision | unit + e2e | `node tools/inspect-verdict.js --run "npm run check:landmarks"` | partially (fixer's checker) |
| VER-03 | defining features visible per landmark | e2e + image | `node tools/inspect-verdict.js --run "node tools/capture-landmarks.js --build builds/ampang --shots all"` | partially (capture exists) |
| VER-04 | LED + train two-frame proof with control and named FAILs | e2e + image | `node tools/inspect-verdict.js --run "node tools/capture-landmarks.js --build builds/ampang --motion"` | ❌ 13-05 |

Sampling: per task → its own `inspect-verdict --run` line; per wave → `node tools/run-verify-gate.js --only <row>`;
phase gate → the full two-world gate plus every negative self-check script.
Wave 0 gaps: none blocking — 13-01 creates the first new checker.

## 8. Common Pitfalls

1. **Trust a comment over the engine.** The schema, the engine doc and two Phase 12 records
   all state a reversed stride order. Always read `Dd` (or probe the live instancer).
2. **Treat `sin` as `fract`.** The minified TSL names are not what they look like; the first
   pass of this research mis-mapped `mt`/`kt` and produced a false "landmarks are dark"
   table. Verify helper identities at their definitions before deriving shader behaviour.
3. **Expect a static scene.** Rain alone changes 1–3 % of pixels per second at ground level.
4. **Compare perf across GPUs or with adaptive DPR on.** Refuse with `insufficient`.
5. **Re-roll the map accidentally.** One shared `rand()` stream; pin per-section seeds.
6. **Re-blocking a fixer file.** `tools/check-landmarks.js`, `check-landmark-pack.js`,
   `check-minimap-landmarks.js`, `tools/landmarks/*` (during planning),
   `toolkit/lib/forma-build.js`, the merge, `toolkit/lib/verify.js` dead-helper removal and
   kit tri counts are being changed concurrently. Re-read them at execution time.
7. **Port 8899 is the user's server.** The harness only uses `freePort()`; never kill a
   node process the run did not start.
8. **Count slivers as billboards.** Ampang's screens are 0.16–0.85 m wide today.
9. **Whole-frame colour counts.** City light dominates: assert inside a projected feature
   region with the city behind the camera.

## 9. Security Domain (ASVS L1)

| Threat pattern | STRIDE | Mitigation |
|---|---|---|
| A hand-edited ceiling/manifest JSON passes the gate | Tampering | schema-validate `perf-ceiling.json`, `motion.json`, `13-landmarks.json`; GPU key must match |
| Leaked Chrome/serve processes after a failed run | DoS | existing `finally` teardown; deadline timers unref'd |
| Runaway long runs | DoS | bounded windows (`--seconds`), boot deadline 240 s |
| New npm packages | Tampering (supply chain) | none |

## 10. Assumptions Log

| # | Claim | Risk if wrong |
|---|---|---|
| A1 | Headless Chrome on this machine uses a hardware WebGPU adapter | the perf gate would report `insufficient` until run `--headed` |
| A2 | A scripted "straight then orbit" drive stays valid (≥ 150 m, ≥ 6 m/s) on both builds | the drive script is adjusted and recorded; validity markers catch it |
| A3 | kind-2 breath at instance 3 produces a LED diff above the calibrated threshold | VER-04 LED cannot pass from data → stop and report |
| A4 | The Saloma `rotY` unit mismatch (§1.5) is real | none — the probe records the fact either way |
| A5 | The fixer's landmark recolour lands before 13-04 executes | 13-04 has an explicit precondition |

## 11. Open Questions (decisions for the user)

1. **Trains (blocks DENSITY-03 motion + VER-04 train half).** No data path animates them.
   Options are in 13-04's checkpoint: static 4-car consists at the stations; ordinary NPC
   traffic on an elevated `highways[]` entry (cars, not trains); or approving a bundle-logic
   change, which this plan set does **not** plan and which would need a replan.
2. **D-09 extra NPC traffic** is not reachable from data. Accept the measured density
   comparison as the record, or drop D-09?
   2b. **D-05's "audio emitter hints"** have no data path (§1.3). Accept "props only", or is
   there an audio mechanism outside `map.json` you want used?
3. **Saloma LED**: accept the engine-native ±12 % breath (6.73 s period, control pair one
   period apart) in place of the authored 2.5 s five-step cycle?
4. **VER-03 thresholds**: N and the chroma rule are set above measured noise; confirm after
   the recolour lands.
5. **The two-world gate becomes machine-bound** once it carries the perf row (a different
   GPU → `insufficient`). Keep it in the default gate, or opt-in via `--with-perf`?
6. **Evidence PNGs are not git-tracked** (`builds/` ignored), as in Phase 12. Accept, or
   un-ignore `builds/verify-artifacts/landmarks`?
7. **UI-SPEC numbers superseded by measurement/engine**: 2 % non-target tolerance, 5 % LED,
   2.5 s control interval, "palette band per building", "elevated two-rail corridor already
   exists" (no rail exists in `map.json`; only the z −150 avenue with the three stations).

## Sources

Primary: `deobfuscated/index.js` (lines cited), `captures/live/assets/index-BF0aHqAk.js`
(offsets cited), `mods/ampang/overlay/assets/index-BF0aHqAk.js`,
`captures/live/maps/metro/map.json`, `mods/ampang/overlay/maps/ampang/map.json`,
`mods/ampang/overlay/models/game/city/{kit.json,kit.glb}`, `toolkit/lib/{verify,index,serve,lintglb}.js`,
`tools/{generate-map,capture-landmarks,run-verify-gate,inspect-verdict}.js`,
`tools/landmarks/{data.js,saloma.forma,batu-caves.forma,build.js}`, Phase 12 evidence
frames (measured with a one-off `sharp` script in `%TEMP%`; nothing written to the repo).
Secondary: `13-UI-SPEC.md` @774a684, `12-VERIFICATION.md`, `11-REVIEW-FIX.md`.

---
*Phase: 13-density-polish-motion-budget-verification — Research completed 2026-12-05 — Ready for planning: yes (with §11 decisions surfaced)*
