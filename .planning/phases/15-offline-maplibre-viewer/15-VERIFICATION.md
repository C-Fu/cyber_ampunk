---
phase: 15-offline-maplibre-viewer
verified: 2026-12-06T15:54:29Z
status: passed
score: 4/4 must-haves verified
overrides_applied: 0
re_verification: false
deferred:
  - truth: "Blocked-network browser pixel proof: glyphs actually render, height-source toggle actually repaints, labels actually draw, zero off-origin requests under network block in a real browser"
    addressed_in: "Phase 18"
    evidence: "ROADMAP Phase 18 SC3: 'plus the viewer offline/no-secrets assertions' (GATE-03); recorded split in 15-CONTEXT.md line 32 and 15-VALIDATION.md lines 24/70 — Phase 15 in-phase proof tier is string scan + serve assertions only. NOT claimed verified here."
  - truth: "Extract ≡ viewer ≡ game parity (viewer pixels vs pinned extract vs game map)"
    addressed_in: "Phase 18"
    evidence: "ROADMAP Phase 18 SC4 (GATE-06); 15-CONTEXT.md line 73 and 15-05-SUMMARY.md 'Phase 18 Split' section. Not Phase 15 scope."
---

# Phase 15: Offline MapLibre Viewer Verification Report

**Phase Goal:** Maintainer can open a standalone offline viewer over the pinned extract and judge roads, building heights, and height provenance at a glance in cyberpunk colours on plain polygons
**Verified:** 2026-12-06T15:54:29Z
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth (ROADMAP Phase 15 Success Criteria) | Status | Evidence |
|--- |------------------------------------------|--------|----------|
| 1 | Opens through existing stateless `toolkit serve` (no new server/bundler); dark local style, no basemap: class-coloured roads, fixed-height fill-extrusion buildings ramped in cyberpunk colours (pitched camera), flat water, OSM attribution, vendored version-pinned MapLibre worker wired | ✓ VERIFIED | `serve.js` mounts `/__viewer/` + `/__extract/` (lines 217-221, 297-317, per-mount lexical+realpath containment, no state); vendored files on disk `maplibre-gl.mjs` 1,124,871 B / worker 524,310 B / css 71,596 B / LICENSE 5,984 B with `VENDOR_PINS` SHA-256 literals asserted by `vendor-pins` mark; `app.js:15` `setWorkerUrl('./vendor/maplibre-gl-worker.mjs')`; style layers bg `#070510` → water `#0B3D66` → casing → surface → `bld-3d` extrusion (`app.js:274-293`), pitch 50 / bearing −20 / fitBounds padding 48 duration 0 (`app.js:330-355`); `npm run serve:contract` re-run PASS. Pixel rendering leg deferred to Phase 18 (see Deferred). |
| 2 | Zero network requests; no contour/DEM layer, hosted style URL, CDN reference, vendor host, or API-key string — proven by string scan plus blocked-network smoke | ✓ VERIFIED (in-phase tier) | String-scan + serve tier re-run: `zero-network-scan` PASS and `--self-check` PASS (CDN URL, key-token, elevation-token, second-copyright-URL, external-fetch fixtures all detected through the same helpers). Only URL in first-party viewer files is the single attribution allowlist (grep: exactly 1 `openstreetmap.org/copyright` hit, `app.js:346`). Blocked-network browser smoke leg is the recorded Phase 18 GATE-03 split (CONTEXT line 32, VALIDATION lines 24/70) — listed under Deferred, **not claimed verified**. |
| 3 | User can toggle height-source colouring (measured vs levels-derived vs default) driven by the resolver's per-building provenance | ✓ VERIFIED | `app.js:52-59` SOURCE_CASE on frozen `height_source`+`suspect_default` (`#2EE6A8`/`#FBBF24`/`#64748B`); `applyMode` (`app.js:166-177`) swaps only `setPaintProperty('bld-3d','fill-extrusion-color',…)`, flips `aria-pressed`, swaps legends, syncs `?mode=` via `replaceState` preserving hash; runtime legend counts from same bucket rule (`app.js:102-107, 248-257`); toggle button `Colour by height source` present (`index.html:107`, `aria-pressed="false"` initial). Browser repaint leg deferred to Phase 18. |
| 4 | User can read road-name labels on drivable ways, rendered offline from baked extract names (QA aid only) | ✓ VERIFIED | `road-labels` symbol layer (`app.js:300-320`): drivable-class + non-empty-`name` filter, `text-field ['get','name']`, `text-font ['system-sans']`, halo `#070510` 1.5/0.4; glyph bucket `toolkit/viewer/glyphs/system-sans/0-255.pbf` (23,509 B) exists and `glyph-coverage` protobuf-decode mark PASS; verifier independently enumerated fresh-pin name codepoints = 54 (incl. space 32) and confirmed coverage.json set equality (54=54); fresh pin has 427 named drivable roads (recomputed). Browser glyph-render leg deferred to Phase 18. |

**Score:** 4/4 truths verified (at the Phase-15 locked proof tier; pixel legs deferred-by-design to Phase 18 GATE-03, not claimed)

### Deferred Items (deferred-by-design, not gaps)

| # | Item | Addressed In | Evidence |
|---|------|-------------|----------|
| 1 | Blocked-network browser smoke + pixel proof (glyphs render, toggle repaints, zero off-origin under block) | Phase 18 (GATE-03) | 15-CONTEXT.md:32 explicit split; 15-VALIDATION.md:24,70 manual-only table; ROADMAP Phase 18 SC3. Informal headless smokes recorded in 15-03/15-04 SUMMARYs are confidence evidence only and were not relied on for this verdict. |
| 2 | Extract ≡ viewer ≡ game parity | Phase 18 (GATE-06) | ROADMAP Phase 18 SC4; 15-CONTEXT.md:73. |

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `toolkit/viewer/index.html` | Dark shell, panel, both legends + road-family legend, honesty caption, labels checkbox, attribution dark surface | ✓ VERIFIED | Full read: panel `#0F172A`/`#1E293B` (26-27), toggle `Colour by height source` aria-pressed=false (107), ramp+source legends (109-119), road-family legend with 4 swatches `#FF2D95/#A78BFA/#38BDF8/#7D94A8` + runtime counts (121-126), honesty caption (128), `Road labels` checkbox checked (130); attribution CSS `.maplibregl-ctrl-bottom-right .maplibregl-ctrl-attrib.maplibregl-compact { background:#0F172A … }` (92-99). No `transition`/`animation`/`@font-face`/external URLs (grep clean). |
| `toolkit/viewer/app.js` | ESM controller: pin-pointer fetch chain, locked inline style, paint-only toggle, hash+query state, honestyPct guard | ✓ VERIFIED | Full read (366 lines): fetch `/__extract/active.json` → pin regex `^[\w.-]+$` + `..` rejection (218) → `/__extract/<pin>/features.geojson` (222); RAMP stops `5 '#17677F', 15 '#0E8FB5', 30 '#4F46E5', 60 '#9333EA', 100 '#D946EF'` (49-50); SOURCE_CASE `#2EE6A8/#FBBF24/#64748B` (52-59); ROAD_COLOUR `#FF2D95/#A78BFA/#38BDF8/#7D94A8` (63-75); water `#0B3D66` (275), bg `#070510` (274); extrusion height/base from frozen props, no zoom interpolation (289-290), `hide_3d` filter (286); `honestyPct` `total===0` guard returns 0 (91-94); NavigationControl only `{showZoom, showCompass, visualizePitch}` (345) ⊆ vendored option set; `node --check` exit 0. |
| `toolkit/viewer/vendor/maplibre-gl.{mjs,css}`, `maplibre-gl-worker.mjs`, `maplibre-gl-LICENSE.txt` | Vendored MapLibre 6.21.0, SHA-256 pinned, worker wired | ✓ VERIFIED | Sizes on disk match `vendor-pins` constants (1,124,871 / 524,310 / 71,596 / 5,984 B); `.gitattributes` marks `toolkit/viewer/vendor/* binary` so pinned bytes survive autocrlf checkouts; `vendor-pins` mark PASS on re-run. |
| `toolkit/viewer/glyphs/system-sans/0-255.pbf` + `coverage.json` | Exact fresh-pin codepoint subset incl. space | ✓ VERIFIED | 23,509 B; coverage.json: 54 codepoints incl. 32, pin `2026-12-06T150400Z__pbf`, ranges `["0-255"]`, Segoe UI sha256 recorded. Verifier's independent enumeration from the fresh pin equals the coverage set exactly (54=54, `equal true`). `glyph-coverage` mark (independent protobuf decode) PASS. |
| `tools/check-viewer.js` | House check harness: 8 marks + `--self-check` negatives | ✓ VERIFIED | Re-run PASS (below); `--self-check` PASS incl. `honesty-pct-self-check` (eval of extracted `honestyPct`: (0,0)→0 finite); `node --check` exit 0. |
| `tools/build-glyph-subset.py` | Build-time glyph generator from active pin | ✓ VERIFIED (exists, substantive) | Present per 15-04 SUMMARY commit chain (`34cc212`, `fc6229c` rasterize fix); generated artifacts verified above. Generator not re-run (would rewrite identical inputs; coverage equality proven independently instead). |
| `mods/putrajaya_test/extract/active.json` + fresh pin `2026-12-06T150400Z__pbf/` | Pointer at fresh pin; manifest/COVERAGE/features present | ✓ VERIFIED | `active.json` → `2026-12-06T150400Z__pbf` (manifestSha256 `07729007…`); manifest counts buildings 485 / roads 1442 / water 4 / drivableRoads 1197, heights 7/14/464, bbox matches app.js constants within 1e-6; fresh `featuresSha256` recomputed `94b0322a…` equals manifest. |
| Historical pin `2026-12-06T101444Z__pbf` | Byte-untouched | ✓ VERIFIED | Recomputed SHA-256 `bdbf1249713405da64a1a3cb5fcd0dea032732671f1cb4fc593dcfcd51839e7f` equals its manifest value (verifier recompute, not SUMMARY trust). |
| `toolkit/lib/serve.js` mounts | `/__viewer/` + `/__extract/` stateless prefix mounts, builds unaffected | ✓ VERIFIED | Lines 217-221 constants, 294-317 handler branch after decode/normalise/dir-spelling and before build-root containment; per-mount containment (lexical + realpath case-folded, 403 on escape); no pin state (comment + code read `active.json` never in serve.js); `.pbf` MIME added (214). |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `index.html` | vendored CSS + `app.js` | relative `./vendor/maplibre-gl.css`, module `./app.js` | ✓ WIRED | Lines 7, 138; both served 200 by `serve-fetch` mark. |
| `app.js` | MapLibre + worker | ESM import `./vendor/maplibre-gl.mjs`; `setWorkerUrl('./vendor/maplibre-gl-worker.mjs')` | ✓ WIRED | Lines 14-15; worker is the version-pinned vendored file (hash-pinned). |
| `app.js` | pinned extract | fetch `/__extract/active.json` → `/__extract/<pin>/features.geojson` (same-origin only) | ✓ WIRED | Constants lines 17, 222; every fetch arg resolved same-origin by `zero-network-scan`; `serve-fetch` asserts features counts equal active manifest counts. |
| `serve.js` mounts | viewer/extract trees | `/__viewer/`, `/__extract/` prefix resolution with containment | ✓ WIRED | Loopback serve-fetch 200s re-run PASS; six raw-path traversal spellings 403/404 with no signature leak (inside `serve-fetch`). |
| glyph template | shipped bucket | `glyphs/{fontstack}/{range}.pbf` → `glyphs/system-sans/0-255.pbf` | ✓ WIRED (serve tier) | Both validator tokens present (`app.js:267`); bucket served over mount per `glyph-coverage`+`serve-fetch` PASS. In-browser template resolution is a Phase 18 residual (RESEARCH A2). |
| toggle / checkbox | style repaint + URL | `setPaintProperty`, `setLayoutProperty('road-labels','visibility')`, `history.replaceState` preserving hash | ✓ WIRED | `app.js:166-192`; `query-state` mark PASS. Pixel repaint deferred to Phase 18. |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
|----------|--------------|--------|-------------------|--------|
| `app.js` style sources | `byKind.building/road/water` | Fetched `<pin>/features.geojson` split by frozen `kind` (lines 236-241), parsed once | Yes — verifier recomputed fresh pin: 485 buildings / 1442 roads / 4 water; `serve-fetch` asserts served counts == manifest counts | ✓ FLOWING (serve tier) |
| legend counts + honesty caption | `sourceCounts`, `roadCounts`, `honestyPct(...)` | Same fetched arrays, same bucket rule as SOURCE_CASE (lines 247-262) | Yes — 7/14/464 → 95.7%; families 6/189/362/640 = 1197 drivable (matches UI-SPEC tables and manifest) | ✓ FLOWING |
| road widths `_w` | `WIDTH_TABLE_VIEWER[parentClass]` | Mirrored locked table (app.js 30-40) vs `toolkit/lib/geo/widths.js` WIDTH_TABLE (15-25) — byte-identical entries read side-by-side; deep-equal asserted by `style-expressions` | Yes | ✓ FLOWING |

### Behavioral Spot-Checks (all re-run by verifier, 2026-12-06)

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Viewer gate (8 marks) | `node tools/check-viewer.js` | `{"ok":true,"verdict":"PASS",…}` all 8 checks true, exit 0 | ✓ PASS |
| Negative fixtures fail closed | `node tools/check-viewer.js --self-check` | PASS: `fresh-pin-parity-self-check`, `zero-network-scan-self-check`, `honesty-pct-self-check` all true, exit 0 | ✓ PASS |
| Fresh-pin bake suite | `node tools/check-bake-extract.js --final-pin` | PASS 24/24 checks true (incl. `offline-scan`, `artifact-scan`, `redecode-parity`), exit 0 | ✓ PASS |
| Serve contract unchanged | `npm run serve:contract` | verdict PASS, `sourceCheck` raw counts 0/0 (`activeMapOccurrences:0, controlRouteOccurrences:0`), exit 0. Note: `worldsByteDistinct:false` marker carries the by-design warning (path-only resolution; content identity is `verify --map-name`'s job) — pre-existing, not a Phase 15 regression. | ✓ PASS |
| Capture pristine | `npm run check:capture` | `checked 333 / matched 333 — RESULT: unmutated`, exit 0 | ✓ PASS |
| Fresh-pin parity (independent) | verifier node enumeration of both pins | Both 485/1442/4, drivable 1197; fresh named-drivable 427 vs historical 0; historical hash recomputed unchanged | ✓ PASS |
| Glyph coverage equality (independent) | verifier enumeration vs coverage.json | enum 54 == coverage 54, `equal true`, space included | ✓ PASS |
| No 254 MB PBF working copy | `git status --porcelain` (clean) + recursive `*.pbf` size scan | All `*.pbf` are small tile-pin tiles (≤108,391 B) or the 23,509 B glyph bucket; no large working copy anywhere | ✓ PASS |

### Requirements Coverage

| Requirement | Source Plan(s) | Description | Status | Evidence |
|-------------|---------------|-------------|--------|----------|
| VIEW-01 | 15-02, 15-03, 15-04, 15-05 | Standalone offline viewer: dark local style, class roads, ramped extrusion buildings, flat water, attribution, pitched camera, vendored worker | ✓ SATISFIED (in-phase tier) | Artifacts table above; all literals read directly from `app.js`/`index.html`; `serve-fetch`+`style-expressions`+`attribution` PASS. Pixel leg → Phase 18. |
| VIEW-02 | 15-03, 15-05 | No contour/DEM/hosted/CDN/vendor-host/API-key; zero network requests (string scan + blocked-network smoke) | ✓ SATISFIED (scan/serve tier) | `zero-network-scan` + `--self-check` negatives PASS; single attribution URL count=1 (grep-verified). Blocked-network browser leg recorded to Phase 18 GATE-03 (CONTEXT:32) — deferred, not claimed. |
| VIEW-03 | 15-03 | Toggle height-source colouring from resolver provenance | ✓ SATISFIED (wiring tier) | SOURCE_CASE + applyMode + runtime counts read in code; `query-state` PASS. Pixel repaint → Phase 18. |
| VIEW-04 | 15-01, 15-04 | Road-name labels on drivable ways from baked names, offline | ✓ SATISFIED (data/serve tier) | 427 named drivable (recomputed); glyph set equality independently proven; `glyph-coverage` PASS. Pixel render → Phase 18. |
| VIEW-05 | 15-02, 15-03, 15-05 | Served by existing stateless `toolkit serve`, no new process/bundler | ✓ SATISFIED | Mounts read in `serve.js:217-221,294-317`; `serve:contract` PASS sourceCheck 0/0 (no retired global state resurrected); no package.json dependency/bundler added (vendor is pack-copy, `.gitattributes` pinned). |

No orphaned requirements: REQUIREMENTS.md maps VIEW-01..05 to Phase 15 and every one is claimed by ≥1 plan's `requirements:` frontmatter (union = VIEW-01..05).

### UI-SPEC Literal Spot-Checks (verifier-read, not SUMMARY-trusted)

- Ramp stops `5 '#17677F' … 100 '#D946EF'` with intermediates `#0E8FB5/#4F46E5/#9333EA`: `app.js:49-50` ✓; gradient bar in CSS mirrors them (`index.html:57`) ✓
- Source colours `#2EE6A8/#FBBF24/#64748B`: `app.js:57-59`, swatches `index.html:65-67` ✓
- Road families `#FF2D95/#A78BFA/#38BDF8/#7D94A8`: `app.js:66,69,74,75`, swatches `index.html:61-64` ✓
- Water `#0B3D66` (`app.js:275`), background `#070510` (`app.js:274`, `index.html:13`) ✓
- Attribution dark surface `#0F172A` CSS: `index.html:92-99` ✓
- Road-family legend present: `index.html:121-126` with runtime count spans ✓
- Toggle label `Colour by height source`: `index.html:107` ✓
- `honestyPct` denominator guard `if (total===0) return 0`: `app.js:91-94` ✓ (plus eval fixture in `--self-check`)
- NavigationControl options ⊆ `{showZoom, showCompass, visualizePitch, visualizeRoll}`: constructed with exactly the first three (`app.js:345`) ✓
- Label text-size floor ≥12px: stops `12→12, 14→12, 16→14` (`app.js:309`); no 10/11px text-size or font-size anywhere — the sole `10px` grep hit is an explanatory comment (`app.js:299`) recording the Advisory-4 clamp that supersedes the UI-SPEC draft's 10px-at-z12 stop (recorded in 15-04/15-05 SUMMARYs, asserted by `style-expressions`). Not a gap. ✓
- WIDTH_TABLE mirror equals `toolkit/lib/geo/widths.js` WIDTH_TABLE: read both tables; all 9 entries identical (motorway 20 boulevard … service 4 street) ✓

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| — | — | TODO/FIXME/placeholder/not-implemented scan over `app.js` + `index.html` | ℹ️ Info | No matches. Initial `(0)` legend counts and `…%` caption are runtime-wired placeholders overwritten from fetched data before map load (`app.js:255-262`) — not stubs. |
| — | — | Stub handlers / empty implementations | ℹ️ Info | None found; toggle, labels, fetch chain, and overlay states all fully wired (read in full). |

### Human Verification Required

None for Phase 15 closure. The browser-pixel items (glyph rendering, toggle repaint, blocked-network zero-requests under a real browser) are **deferred-by-design to Phase 18 GATE-03** under the locked CONTEXT/VALIDATION split — they are recorded above as deferred items, explicitly not verified and not claimed. Informal headless smokes in 15-03/15-04 SUMMARYs were treated as confidence evidence only; this verdict rests solely on the repeatable checks re-run above.

### Gaps Summary

No gaps. All 4 ROADMAP success criteria are verified at the locked Phase-15 proof tier (static literals + serve-fetch + fail-closed self-checks + independent pin/glyph recomputation), all 5 VIEW requirements are satisfied or satisfied-at-in-phase-tier with their pixel legs recorded to Phase 18, regression gates (bake 24/24, serve-contract, capture 333/333) are green, and no anti-pattern blockers were found.

---

_Verified: 2026-12-06T15:54:29Z_
_Verifier: OpenCode (gsd-verifier)_
