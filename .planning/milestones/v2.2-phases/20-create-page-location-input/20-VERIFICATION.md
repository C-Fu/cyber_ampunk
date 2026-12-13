---
phase: 20-create-page-location-input
verified: 2026-12-09T18:30:13+08:00
status: passed
score: 27/27 must-haves verified
overrides_applied: 0
deferred:
  - truth: "Browser rendering, drag/resize feel and live Nominatim behaviour are proven"
    addressed_in: "Phase 22"
    evidence: "20-VALIDATION.md Manual-Only Verifications: browser-level proof is the Phase 22 recorded split; 20-CONTEXT.md <deferred> lists browser-level rendering/interaction proof. Recorded, neither failed nor claimed verified here."
  - truth: "check-create-ui runs as a gate row with negative fixtures across the whole flow"
    addressed_in: "Phase 22"
    evidence: "ROADMAP Phase 22 success criterion 1 (PROOF-01). Phase 20 delivers tools/check-create-ui.js and its --self-check; the gate row wiring is Phase 22."
---

# Phase 20: Create Page & Location Input Verification Report

**Phase Goal:** User can find and size a location on one map page - search a place, click or drag a rectangle, or type coordinates - and see the world extent in metres before anything is created.
**Verified:** 2026-12-09T18:30:13+08:00
**Status:** passed
**Re-verification:** No - initial verification

Evidence below is from the on-disk files at HEAD (working tree clean for code; only `.planning/STATE.md` modified) and from checks re-run by this verifier, not from SUMMARY claims.

## Goal Achievement

### Observable Truths

Consolidated must-haves: ROADMAP Phase 20 success criteria 1-5 merged with the `must_haves` of 20-01-PLAN, 20-02-PLAN and 20-03-PLAN, deduplicated. No ROADMAP success criterion was dropped.

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Create page is served at `/__viewer/create.html` by the existing mount with zero serve changes; cross-linked with the viewer | ✓ VERIFIED | `toolkit/lib/serve.js:229` mounts `/__viewer/` → `toolkit/viewer`; `git log` shows serve.js untouched in Phase 20 (last change d0c89dd, Phase 19). Smoke: GET `/__viewer/create.html` → 200 (4992 bytes). `toolkit/viewer/index.html:109` has one `Create a world` link; `create.html:15` links back `./index.html` |
| 2 | Blank MapLibre surface: background-only style, locally generated graticule, scale bar, centre marker; no external request; graticule regenerates on moveend/zoomend only with ladder spacing ≥120px and N/S/E/W decimal labels | ✓ VERIFIED | `create.js:1047-1094` style = `bg` background + 3 local geojson sources; `create.js:1204-1205` only `moveend`/`zoomend` listeners; `buildGraticule` at 146-198; `graticuleStep` at 107-112; `formatGraticuleLabel` at 122-128. ScaleControl at 1118, centre marker at 1124-1128. No external URL in the style (glyphs are relative `glyphs/{fontstack}/{range}.pbf`, line 1049) |
| 3 | North-up lock: pitch 0, bearing 0, maxPitch 0, dragRotate disabled, touch rotation disabled, boxZoom and doubleClickZoom disabled, hash:false | ✓ VERIFIED | `create.js:1101-1106` (`pitch: 0, bearing: 0, maxPitch: 0, hash: false`), `1112-1115` (`dragRotate.disable()`, `touchZoomRotate.disableRotation()`, `boxZoom.disable()`, `doubleClickZoom.disable()`) |
| 4 | WebGL2 unavailability or module failure shows the error card inside the map area while the panel stays usable | ✓ VERIFIED | `create.js:1022-1032` WebGL2 gate before `new Map`; `1185-1192` pre-load error card, post-load console only; `create.html:83-86` card inside `#map-wrap`; inline watchdog `create.html:90-102`; panel is outside `#map-wrap` so it stays usable |
| 5 | Backstops: <900px map first with panel→map DOM order; graticule contrast decorative; panel scrolls inside 360px column | ✓ VERIFIED | `create.css:74-92` (`#map-wrap { order: -1; height: 60dvh; min-height: 320px }`, panel width auto), `54-64` (`#panel { width: 360px; overflow-y: auto }`); graticule lines `#334155` vs labels `#94A3B8` (`create.js:1060,1075`) |
| 6 | Draw: 4px threshold (sub-threshold click no-op), 50 m live per-axis minimum, commit-time clamp 400-4000 around drawn centre, then readout/inputs/URL update | ✓ VERIFIED | `create.js:514-519` threshold, `520-542` live draw with `MIN_DRAW_M` floors, `602-608` commit clamps via `clampSize` and calls `commitSelection()`; `407-414` commit pipeline |
| 7 | Resize: 8 handles, corners scale both axes anchored at opposite corner, edges one axis anchored at opposite edge; in-place `setData` + marker moves, no source/layer re-creation | ✓ VERIFIED | `create.js:656-666` handles created once (edges first, corners later), `567-586` anchored commit, `492-509` live resize, `264-298`/`302-322` in-place `getSource(...).setData(...)`. Grep: zero `addSource/removeSource/removeLayer/addLayer`; sources declared once in the style (`1050-1054`) |
| 8 | Click inside re-centres on the clicked point keeping size; pan disabled throughout draw/move/resize and re-enabled on release | ✓ VERIFIED | `create.js:610-616` (`!moved` → centre = pointerdown point), `544-553` move by delta; `489`, `518`, `635` disable, `598/606/614` enable |
| 9 | Presets 800×800 / 2400×2000 keep the centre with exact-match aria-pressed; custom W×H validated 400-4000 with inline errors; readout shows W×H and square span max(W,H) with non-square warning; 2400×2000 shows 2400 on both axes | ✓ VERIFIED | `create.js:668-672` presets, `347-350` aria-pressed exact match, `674-699` custom validation with exact error copy, `324-338` readout (`squareSpan(2400,2000)=2400`). See Note 1: initial load does not call the sync functions until the first commit |
| 10 | URL mirrors `?lat&lon&w&h` on commit only via replaceState (hash untouched), restores valid params on load, ignores invalid, size defaults 800×800 | ✓ VERIFIED | `create.js:354-369` syncUrl (replaceState, `location.hash` preserved), `371-379` clearUrl, `386-402` loadFromUrl (independent validation, `clampSize`, defaults). `syncUrl` has exactly one caller: `commitSelection` (`407-414`); no call from any pointermove path. See Note 1 for a size-only URL |
| 11 | bbox mirror: metresPerDegree equals `toolkit/lib/geo/project.js` at lat 2.93 (relative ≤1e-9); squareSpan is max(W,H); clampSize enforces 400-4000 | ✓ VERIFIED | `create.js:212-234` vs `toolkit/lib/geo/project.js:9-15` (identical `EARTH_R = 6371008.8` and formula). Re-ran `node tools/check-create-ui.js`: `bbox-math` true (0 relative difference; 111195.08023353292 / 111049.71822783392 m/deg) |
| 12 | Display edges clamp at ±180 (no antimeridian wrap) and ±85.05112878 while the selection keeps its centre; fixture pins it | ✓ VERIFIED | `create.js:242-250` displayBbox clamps only; `252-255` selectionBbox unchanged; fixture asserted in `check-create-ui.js:376-383` (east exactly 180, west untouched, north exactly 85.05112878, input not mutated) |
| 13 | Handles and centre marker are aria-hidden pointer affordances; keyboard sizing path is the numeric inputs | ✓ VERIFIED | `create.js:659-661` (`aria-hidden="true"` handles), `1124-1127` marker; width/height inputs + Apply size (`create.html:55-67`) are the keyboard path |
| 14 | Readout live region announces committed values only - renderReadout declared once and called once, from commitSelection | ✓ VERIFIED | `create.js:324` declaration, `410` single call inside `commitSelection`; `create.html:71` `aria-live="polite"`. Grep count of `renderReadout(` = 2 |
| 15 | All camera moves are duration 0 and the page has no CSS transitions | ✓ VERIFIED | `create.js:991, 993, 1018, 1200` - every `fitBounds`/`jumpTo` block has `duration: 0`; no `flyTo/easeTo/panTo`. `create.css` has no `transition`/`animation` declarations |
| 16 | Backstop: at the 400 m minimum overlapping 24px handle hit areas, corner handles win (later DOM) and numeric inputs remain available | ✓ VERIFIED | `create.js:657` sorts by id length so 1-char edges are added before 2-char corners; `create.css:291-296` 24px hit area via `inset: -6px` |
| 17 | Search is explicit-submit only (button or Enter) - no autocomplete, no keystroke requests | ✓ VERIFIED | Only the form submit listener exists (`create.js:1168-1173`); grep of `addEventListener` shows no `input`/`keyup`/`keydown` on the search input (the only keydown is result-row arrow navigation, line 934) |
| 18 | One in-flight request; starts ≥1100 ms apart; cache hits bypass the gate; normalized cache key (trim + collapse + lowercase) in memory + sessionStorage, no expiry within session | ✓ VERIFIED | `create.js:27` `MIN_INTERVAL_MS = 1100`, `821-845` (`lastRequestAt` gate, cache check before the wait), `717-719` normalizeQuery, `796-819` memory Map + `sessionStorage` under `create:geocode:`; `850` in-flight flag; `959-978` one runSearch |
| 19 | Request carries q, format=jsonv2, limit=8, addressdetails=0, accept-language and email; browser UA/Referer identify the app; OSM attribution with ODbL link always visible (panel fallback + map control) | ✓ VERIFIED | `create.js:723-734` URL: `q=…&format=jsonv2&limit=8&addressdetails=0&accept-language=${lang}&email=${email}`. `CONTACT_EMAIL = 'adri.mcmc@gmail.com'` (`26`) is `encodeURIComponent`-encoded, so the wire value is `email=adri.mcmc%40gmail.com` (decodes to the required address; the constant is exact). `create.html:46` panel attribution with `#odbl-link`, href assigned before map construction (`create.js:1036-1040`); map AttributionControl `1119-1122` |
| 20 | Result click/Enter sets selection centre to the result POINT, keeps W×H, fits the camera to the result bbox (padding 48, maxZoom 16, duration 0) or jumpTo, and the bbox never becomes the world extent | ✓ VERIFIED | `create.js:983-995`: `selection.centre = { lat: result.lat, lon: result.lon }`, `sourceBbox = result.bbox`, `commitSelection()`, `fitBounds(..., { padding: 48, maxZoom: 16, duration: 0 })` else `jumpTo(..., { duration: 0 })`. `w`/`h` are never assigned from the bbox; `sourceBbox` is only stored/cloned/cleared (`205, 427-432, 539, 703, 985, 1016`), and check asserts `bboxFromSelection` never references it |
| 21 | 429 shows the rate-limited line and disables Submit for a 5 s countdown; network failure shows inline error + manual Retry (never auto-retry); empty array shows empty copy | ✓ VERIFIED | `create.js:869-886` countdown (`Rate limited by Nominatim. Try again in ${remaining} s.`), `860-865` error + re-appended Retry, `1174-1179` retry is the only bypass, `951-953` empty copy. `geocode` returns without repeating (`776-792`); no retry loop anywhere |
| 22 | Raw lat/lon inputs are range-validated (-90..90 / -180..180) with inline errors and run the same selection pipeline as a result; inputs mirror the committed selection at 6 dp | ✓ VERIFIED | `create.js:999-1019` (validation, exact error copy, `commitSelection()`, `jumpTo duration 0`); `340-345` syncInputs `toFixed(6)` on every commit. An invalid typed value is deliberately kept for correction (recorded decision) and re-mirrored on the next commit |
| 23 | Exactly one geocode seam `async geocode(query)` with the normalized contract; `GEOCODE_MODE` selects direct or `/__geocode` proxy with the same client interface; proxy route not part of this phase | ✓ VERIFIED | `create.js:776` (one declaration), `23` (`GEOCODE_MODE = 'direct'; // 'direct' | 'proxy'`), `24` (`GEOCODE_PROXY_URL = '/__geocode'`), `726-727` proxy branch, `746-771` normalization on receipt. `serve.js` has no `/__geocode` route (grep: only `__viewer/`, `__creation/`, `__extract/`) |
| 24 | Nominatim is the only external host referenced by create files (exactly one occurrence); ODbL URL exactly once; no basemap/CDN/key tokens | ✓ VERIFIED | Grep `https?://` over `create.*`: exactly 2 hits - `create.js:17` copyright URL and `create.js:25` Nominatim search URL. `create.html`/`create.css` carry none. `node tools/check-create-ui.js`: `network-allowlist` true (exact counts 1/1, token scan clean) |
| 25 | Request identifies the app via `CONTACT_EMAIL = adri.mcmc@gmail.com` (user-provided) plus UA/Referer and accept-language | ✓ VERIFIED | `create.js:26` exact constant; always appended in direct mode (`731`); accept-language from `navigator.language || 'en'` (`729`). UA/Referer are browser-supplied (a page cannot spoof UA) |
| 26 | Backstop: long display_name rows wrap fully, list scrolls at 240px, at most 8 rows | ✓ VERIFIED | `create.css:160-169` (`max-height: 240px; overflow-y: auto`), `182` (`overflow-wrap: anywhere`); `create.js:30` `MAX_RESULTS = 8`, `limit=8` in the request, `770` slice |
| 27 | Backstop: browser-direct Nominatim measured CORS-friendly; `GEOCODE_MODE='proxy'` switches to `/__geocode` with the identical client contract | ✓ VERIFIED (code switch) | `create.js:23-24, 726-733` - both modes normalize on receipt in the same `geocode()`. The live CORS measurement is a recorded split to Phase 22 (not claimed verified here) |

**Score:** 27/27 truths verified

Notes on judgement calls (surfaced, not hidden):
1. **Initial-state sync:** `main()` does not call `syncInputs()`/`syncPresets()` on first load (only `commitSelection()` does, and it runs on load only when a lat/lon was restored - `create.js:1194-1203`). So before the first commit the width/height fields are empty and `preset-800` is `aria-pressed="false"` despite the 800×800 default; a hand-typed size-only URL (`?w=2400&h=2000`) restores state but not the display. Every interaction re-syncs correctly. Non-blocking (see Anti-Patterns).
2. **Live numeric readout:** during an active drag the rectangle is live (`renderSelection` per move) but `#readout-window` updates only on pointerup - exactly what the approved UI-SPEC requires ("updates on commit only (never per pointermove)", line 254) and what check-create-ui enforces (renderReadout once). PICK-01's "live rectangle and size readout" is therefore satisfied at commit granularity by contract.

### Deferred Items

Items not yet met but explicitly addressed in later milestone phases (recorded splits; neither failed nor claimed verified).

| # | Item | Addressed In | Evidence |
|---|------|-------------|----------|
| 1 | Browser rendering, drag/resize feel, live Nominatim behaviour | Phase 22 | 20-VALIDATION.md Manual-Only Verifications; 20-CONTEXT.md <deferred> |
| 2 | check-create-ui as a gate row with negative fixtures | Phase 22 | ROADMAP Phase 22 SC1 (PROOF-01) |

### Required Artifacts

| Artifact | Expected | Status | Details |
| -------- | -------- | ------ | ------- |
| `toolkit/viewer/create.html` | full UI-SPEC inventory shell | ✓ VERIFIED | 105 lines; every UI-SPEC id present (search-form/input/submit/status/error/retry, results, lat/lon + errors, presets, width/height + errors, readout 4 lines with polite live region, clear, map region + sr-only instructions, hint, error card); no external URL |
| `toolkit/viewer/create.css` | tokens, layout contract, handles, map overlays | ✓ VERIFIED | 331 lines; 4 sizes / 2 weights, 32px rhythm + coarse 44px, 360px panel, handle hit areas + cursors, no motion |
| `toolkit/viewer/create.js` | map boot + selection model + gestures + geocode seam | ✓ VERIFIED | 1211 lines; `node --check` ok; one geocode seam; style-declared sources; commit-only readout/URL |
| `toolkit/viewer/glyphs/pick-sans/0-255.pbf` + `coverage.json` | SDF labels for the graticule | ✓ VERIFIED | Exists (23986 bytes / 775 bytes); serves 200; coverage includes U+002E and U+00B0; decoded ids pass in check-create-ui |
| `tools/check-create-ui.js` | house check + self-check | ✓ VERIFIED | 768 lines; run and self-check both PASS (re-run by this verifier) |
| `package.json` | `check:create-ui` script | ✓ VERIFIED | `"check:create-ui": "node tools/check-create-ui.js"` |
| `toolkit/viewer/index.html` | one viewer cross-link | ✓ VERIFIED | Line 109 `Create a world` → `./create.html` |

### Key Link Verification

| From | To | Via | Status | Details |
| ---- | -- | --- | ------ | ------- |
| `create.js` | `vendor/maplibre-gl.mjs` | static import + `setWorkerUrl` | WIRED | `create.js:9-10`; vendored mjs/worker/css all serve 200 |
| `create.js` | `glyphs/pick-sans/0-255.pbf` | style `glyphs` template + `text-font: ['pick-sans']` | WIRED | `create.js:1049, 1070`; bucket serves 200 |
| `check-create-ui.js` | `create.html` | `serve()` on free loopback port + raw GET | WIRED | Re-ran: `serve-fetch` true; separate smoke on port 8799 returned 200 for create.html, create.js, create.css, maplibre-gl.mjs, maplibre-gl-worker.mjs, pick-sans pbf, system-sans pbf |
| `create.js` | `toolkit/lib/geo/project.js` | mirrored metresPerDegree, evaled by the check | WIRED | Identical formula/constant; check reports 0 relative difference at lat 2.93 |
| `create.js` | `#readout-window` | `commitSelection → renderReadout` | WIRED | Single call site (`create.js:410`) |
| `create.js` | `history.replaceState` | `syncUrl` on commit, hash preserved | WIRED | `create.js:368`; only caller is `commitSelection` |
| `create.js` | `https://nominatim.openstreetmap.org/search` | `geocode() → geocodeUrl() → fetch(url)` | WIRED | `create.js:731, 776-780`; fetch-argument resolution passes (one network call, prefix allowlisted) |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
| -------- | ------------- | ------ | ------------------ | ------ |
| `#readout-window` / `#readout-texture` / `#readout-note` | `selection.w/h` | gestures, presets, inputs → `commitSelection` → `renderReadout` | Yes (user-driven state) | ✓ FLOWING |
| `#results` rows | normalized Nominatim results | `fetch → normalizeResults → appendResultRow` (textContent) | Yes in code path (live response deferred to Phase 22) | ✓ FLOWING |
| style source `selection` | `selection.centre/w/h` | `bboxFromSelection → ringFor → setData` | Yes | ✓ FLOWING |
| style source `square` | `squareSpan(w,h)` | `renderSquarePreview → setData` (only when W≠H) | Yes | ✓ FLOWING |
| style source `graticule` | map bounds | `buildGraticule` on moveend/zoomend | Yes | ✓ FLOWING |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
| -------- | ------- | ------ | ------ |
| Create-page check | `node tools/check-create-ui.js` | `{"ok":true,"verdict":"PASS","checks":{"viewer-scope":true,"network-allowlist":true,"glyph-coverage":true,"serve-fetch":true,"bbox-math":true,"readout":true,"selection-tokens":true,"geocode-seam":true},"failures":[]}` | ✓ PASS |
| Scan negatives | `node tools/check-create-ui.js --self-check` | `{"ok":true,"verdict":"PASS","checks":{"network-allowlist-self-check":true,"bbox-math-self-check":true}}` | ✓ PASS |
| Viewer regression | `node tools/check-viewer.js` | PASS, all 8 marks (fresh-pin-parity, vendor-pins, serve-fetch, style-expressions, query-state, zero-network-scan, glyph-coverage, attribution) | ✓ PASS |
| Capture pristine | `node tools/check-capture.js` | `checked 333 / matched 333` → `RESULT: unmutated` | ✓ PASS |
| Serve smoke | `node toolkit/index.js serve builds/ampang --port 8799` then GET | 200: create.html 4992 B; create.js 44793 B; create.css 8516 B; maplibre-gl.mjs 1124871 B; maplibre-gl-worker.mjs 524310 B; pick-sans pbf 23986 B; system-sans pbf 23509 B | ✓ PASS |
| Syntax | `node --check toolkit/viewer/create.js` | ok | ✓ PASS |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
| ----------- | ----------- | ----------- | ------ | -------- |
| LOC-01 | 20-03 | Search: explicit submit, ≤1 rps serialized, cached, identifies app, OSM attribution, result point + camera-only bbox | ✓ SATISFIED | Truths 17-21, 24-25 |
| LOC-02 | 20-03 | Raw lat/lon range-validated, same pipeline | ✓ SATISFIED | Truth 22 |
| LOC-03 | 20-03 | One-function seam to a `/__geocode` proxy, same interface | ✓ SATISFIED | Truth 23 |
| PICK-01 | 20-02 | Drag rectangle north-up pitch-0, pan disabled, live rectangle + metre readout | ✓ SATISFIED | Truths 6, 8; readout at commit per UI-SPEC (Note 2) |
| PICK-02 | 20-02 | Presets / custom 400-4000, square consequence shown | ✓ SATISFIED | Truths 9, 11 |
| PICK-03 | 20-01 | Blank surface: graticule, scale bar, centre marker, no external tile host | ✓ SATISFIED | Truths 1, 2, 24 |
| PICK-04 | 20-02 | Resize with handles without redrawing | ✓ SATISFIED | Truth 7 |

All 7 requirements mapped to Phase 20 are claimed by a plan; no orphaned requirement. PROOF-01..04 belong to Phase 22 (ROADMAP mapping note); the check script delivered here is supporting evidence, not a Phase 20 requirement.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| ---- | ---- | ------- | -------- | ------ |
| `create.js` | 1194-1203 (vs 340-350) | No `syncInputs()`/`syncPresets()` at startup: W/H inputs empty and preset-800 unpressed until the first commit; size-only URL restores state but not display | ⚠️ Warning | Cosmetic initial state; all interactions re-sync. Non-blocking; quick follow-up (call both once after `loadFromUrl`) |
| `create.js` | 312-317 | `renderSquarePreview` re-expresses the edge formula inline instead of `bboxFromSelection({..., w: span, h: span})` | ℹ️ Info | Mathematically equivalent; the window extent still has exactly one derivation (`bboxFromSelection`) |
| `create.js` | 107-112 | `graticuleStep` returns the densest step clearing 120px, not the literal "largest" worded in the UI-SPEC/plan | ℹ️ Info | Documented Rule 1 deviation (20-01-SUMMARY): largest-first would always return 20° once zoomed in; the implemented behavior is the only zoom-responsive reading. Verified in code |
| `create.js` | 511-563 | No numeric readout during an active drag; `#readout-window` updates on pointerup only | ℹ️ Info | Explicit UI-SPEC requirement (commit-only polite live region) and enforced by check-create-ui |
| `create.js` | 687-694, 1012-1013 | `aria-describedby` is set when invalid but not removed when the field becomes valid | ℹ️ Info | A11y polish; `aria-invalid` itself is updated correctly |

No 🛑 blocker anti-pattern. No `TODO/FIXME/placeholder`, no empty return stubs, no hardcoded empty data feeding the render, no `innerHTML`/`eval`/`new Function` DOM sink in the authored files (`create.html` watchdog and all `create.js` writes use `textContent`; the only HTML string is the static attribution anchor handed to MapLibre's AttributionControl). `system-sans/0-255.pbf` is unchanged (git: last touched in Phase 15 commit a356e21; no diff from HEAD; SHA-256 35D2DDCA…588E) and `check-viewer`'s glyph-coverage still governs it, while `check-viewer.js` references no create file.

### Human Verification Required

None in this phase. Browser-level rendering/interaction proof and live Nominatim behaviour are the recorded Phase 22 split (see Deferred Items), so nothing is escalated to a human here and nothing is claimed verified.

### Gaps Summary

No blocking gaps. The phase goal is achieved in the codebase: the one create page hosts a blank north-up pick surface, the selection state `{centre, w, h}` is the single derivation with `bboxFromSelection`, sizes are clamped 400-4000 with the square `max(W,H)` consequence always visible, search/coordinates/result selection all run through the commit pipeline, and exactly one external host (Nominatim) plus the ODbL attribution URL are referenced. The only finding is the ⚠️ initial-state sync Warning (Note 1), which does not prevent the goal and can be fixed independently.

---

_Verified: 2026-12-09T18:30:13+08:00_
_Verifier: OpenCode (gsd-verifier)_
