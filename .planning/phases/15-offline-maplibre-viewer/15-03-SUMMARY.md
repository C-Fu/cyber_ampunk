---
phase: 15-offline-maplibre-viewer
plan: 03
subsystem: offline MapLibre viewer page
tags: [maplibre-gl, fill-extrusion, viewer-shell, pin-pointer-fetch, zero-network]
requires:
  - "Plan 15-02: /__viewer/ + /__extract/ mounts, vendored MapLibre 6.21.0, vendor-pins mark"
  - "Plan 15-01: fresh pin 2026-12-06T150400Z__pbf + fresh-pin-parity mark"
provides:
  - "toolkit/viewer/index.html shell + panel with locked UI-SPEC tokens (both legends, road-family legend, honesty caption)"
  - "toolkit/viewer/app.js ESM controller: pin-pointer fetch chain, locked inline style, paint-only height-source toggle, hash+query state, honestyPct guard (VIEW-01, VIEW-02, VIEW-03, VIEW-05 slice)"
  - "check-viewer marks serve-fetch / style-expressions / query-state / zero-network-scan / attribution"
affects: [15-04, 15-05]
key-files:
  created:
    - toolkit/viewer/index.html
    - toolkit/viewer/app.js
  modified:
    - tools/check-viewer.js
decisions:
  - "Road display width rides a viewer-only _w property (class -> WIDTH_TABLE_VIEWER metres, *_link stripped, minor fallback); frozen class is never rewritten"
  - "Hash presence captured before Map construction (hadHash): hash:true writes the constructor camera before load fires, so an in-handler location.hash check would always skip fitBounds (measured in smoke)"
  - "Casing +2px lives inside each interpolate stop (zoom may only feed a top-level interpolate/step)"
  - "Attribution dark surface outranks the vendored (0,2,0) compact white pill via a bottom-right descendant selector"
requirements-completed: [VIEW-01, VIEW-03, VIEW-05, VIEW-02]
metrics:
  duration: "approx. 25 min incl. required reads (commit span 2026-12-06T15:18:42Z -> 2026-12-06T15:32:34Z, plus summary)"
  completed: "2026-12-06"
---

# Phase 15 Plan 03: Offline Viewer Shell + Controller + Marks Summary

One-liner: Tracer viewer slice live — `/__viewer/` shell and ESM controller fetch the active pin at runtime and render the locked ramp/roads/water style with a paint-only height-source toggle, proven headlessly by five new `check-viewer` marks (7/7 green).

## What Was Built

### Task 1 — `toolkit/viewer/index.html` shell (commit `74abb03`)

- Minimal head (charset/viewport/title) + relative `./vendor/maplibre-gl.css` link; `html/body/#map` full-bleed, no scroll/sidebar/header.
- Panel `position:absolute; top:16px; left:16px; width:224px; max-width:calc(100vw - 32px); padding:16px`, surface `#0F172A`, border `#1E293B`, text `#E2E8F0`, 8px internal gaps, system font stack only.
- Contents top→bottom: heading `Buildings` (16px/600), native toggle `Colour by height source` (`aria-pressed=false`, min-height 32px, `#38BDF8` 2px+2px focus ring), ramp legend (gradient bar + `5 m`/`30 m`/`60 m`/`100 m` ticks + caption `Height from the pinned extract — taller is brighter.`), source legend (hidden initially; `Measured height` / `Levels-derived` / `Default 5 m — no height tag`, each with a runtime-count span), **road-family legend** (Expressway `#FF2D95`, Arterial `#A78BFA`, Collector/local `#38BDF8`, Service `#7D94A8`, each swatch + name + runtime-count span), honesty caption (12px `#94A3B8`, literal template fragment present; runtime-filled).
- Centred overlay card (max-width 384px, padding 24px, panel surface) with `overlay-heading`/`overlay-body` regions app.js fills for the loading / error / empty states.
- Attribution CSS on `#0F172A` with `#94A3B8` 12px text (Advisory 6; selector strengthened in the smoke fix below). Zero external URLs, zero `@font-face`, no `transition`/`animation` anywhere; deferred module script `./app.js` at end of body.

### Task 2 — `toolkit/viewer/app.js` controller (commit `af9e136`, smoke fixes `f5a5f93`)

- Static ESM import from `./vendor/maplibre-gl.mjs`, `setWorkerUrl('./vendor/maplibre-gl-worker.mjs')` immediately after. `NavigationControl` constructed with **only** the Plan-02-verified `{ showZoom: true, showCompass: true, visualizePitch: true }` at `top-right` — no compact option invented (Advisory 8). `AttributionControl({ compact:true, customAttribution: <anchor-wrapped OSM credit> })` at `bottom-right`, `attributionControl:false` + `maplibreLogo:false` on the Map. The anchor href is the **single** copyright-URL occurrence across first-party files (Advisory 5).
- WebGL2 preflight before any construction (failure → `WebGL is unavailable` card). Fetch chain: `ACTIVE_URL '/__extract/active.json'` → pin validated against `/^[\w.-]+$/` **and** no `..` substring (T-15-09) → `/__extract/<pin>/features.geojson`. Pointer failures show `No pinned extract found` with the attempted URL; features failures show `Extract data could not be read` with the features URL; `response.ok` is checked so 404s take the same cards.
- Parsed once, split by frozen `kind` (building/road/water). Roads get a viewer-only `_w` display property from `WIDTH_TABLE_VIEWER[parentClass]` (minor fallback). Counts computed at load: source buckets by the `SOURCE_CASE` rule (unknown absorbs into Default) and road families by stripped parent class. Honesty caption built from `honestyPct(defaults, total)` — exported pure function with the `total===0` guard returning 0 (Advisory 7). No census literals in the file.
- Inline style (version 8, no basemap source, glyphs template `glyphs/{fontstack}/{range}.pbf` — both tokens, symbol layer deferred to Plan 04), locked draw order: background `#070510` → water fill `#0B3D66` → road casing `#070510` → road surface → `bld-3d` fill-extrusion. Ramp: interpolate on `render_height` 5 `#17677F` / 15 `#0E8FB5` / 30 `#4F46E5` / 60 `#9333EA` / 100 `#D946EF`, height `['get', 'render_height']`, base `['get', 'render_min_height']`, opacity 0.9, filter `hide_3d != true`. Roads drivable-only (`['in', ['get','class'], ['literal', DRIVABLE]]` incl. `*_link` forms), family colours via `ROAD_COLOUR` case (motorway/trunk `#FF2D95`, primary/secondary `#A78BFA`, tertiary/minor/residential/unclassified `#38BDF8`, service+default `#7D94A8`), width interpolate zoom `12→max(1, W*0.10)`, `14→max(1.5, W*0.20)`, `17→max(2, W*0.80)` from the mirrored widths (motorway 20, trunk 16, primary 14, secondary 11, tertiary 9, minor/residential/unclassified 8, service 4).
- Camera: `hash:true`, `minZoom:11`, `maxZoom:18`, `maxPitch:70`, pitched constructor pose at the bbox centre; on load, only when no user hash was present (`hadHash` captured pre-construction, see deviation 2), `fitBounds([[101.670194, 2.925007], [101.691806, 2.942993]], {padding:48, duration:0})` then `jumpTo({pitch:50, bearing:-20})`. **Bbox constants source:** the UI-SPEC-locked rounded values above, hard-coded as display constants and asserted equal to the active manifest bbox within 1e-6 by `style-expressions`.
- Toggle: `applyMode` swaps **only** `setPaintProperty('bld-3d', 'fill-extrusion-color', SOURCE_CASE|RAMP)`, flips `aria-pressed`, swaps legend blocks, syncs `?mode=` via `history.replaceState` preserving `location.hash`; no refetch, no animation. Initial paint expression follows the `?mode=` read (invalid → ramp silently). Empty-building pins still render roads/water and show the `No buildings in this extract` card.
- Colour-honesty comments record Advisories 2–3 without overselling: source hues near-isoluminant (legend text + counts carry identification), expressway magenta vs ramp-top proximity mitigated by geometry/width/layer, water ~1.8:1 subtle large-area separation.

### Task 3 — `check-viewer` marks (commit `3902589`)

- `serve-fetch`: programmatic `serve()` (free loopback port, `builds/ampang` root with a scratch fixture-root fallback — mounts are root-independent), closed in `finally` (closeAllConnections + timeout-raced close). Asserts `/__viewer/` 200 (map marker + panel copy), `app.js` + three vendor files 200, `/__extract/active.json` 200 `{pin}` equal to the on-disk pointer, features 200 parsing with per-kind counts equal to the **active manifest** counts (never hard-coded). Glyph payloads deliberately not asserted (Plan 04).
- `style-expressions`: every locked literal (ramp stops/colours, source/family colours, `#0B3D66`, `#070510`, `['get', …]` expressions, `hide_3d`, both glyph tokens, `hash:true`, `setPaintProperty`, pin regex + `..` rejection, `total===0` guard), bbox constants vs manifest within 1e-6, `WIDTH_TABLE_VIEWER` extracted and deep-equalled against `widths.js` `WIDTH_TABLE` (full `{width, type}` entries), `NavigationControl` options exactly the verified subset, and no `95.7`/`464` census literals in app.js.
- `query-state`: `params.get('mode')`, `history.replaceState` + `location.hash` preservation, `setAttribute('aria-pressed'`, paint-swap tokens, initial `aria-pressed="false"` in HTML.
- `zero-network-scan`: first-party files only (vendor hash-pinned); all forbidden tokens fragment-assembled (Pitfall 7 — hosted-CDN hosts, key tokens, elevation tokens, decode-package and hosted-tile-index tokens, any non-allowlisted URL scheme). Copyright-URL count ≤ 1 and located inside the `customAttribution` span; zero in index.html; every `fetch(` argument resolved through its constant to a `/__`-prefixed same-origin URL (template pin URL must start `/__extract/${`); local worker path and both glyph tokens present.
- `attribution`: `© OpenStreetMap contributors` present, copyright URL exactly once across both files, `customAttribution` configured.
- `--self-check` extended with scan fixtures (clean string passes, dirty injected string flagged) alongside the preserved Plan-01 parity mutation fixture.

## Advisory Dispositions

- **Advisory 1 (road-family legend):** shipped — all four families with swatches, names, and runtime counts in the panel, so the accessibility statement is true in the UI.
- **Advisories 2–3 (colour honesty):** recorded in app.js comments (near-isoluminant source hues; `#FF2D95`/`#D946EF` proximity; water ~1.8:1). No colourblind-safety or strong-contrast claims anywhere.
- **Advisory 5 (single URL):** exactly one copyright-URL occurrence across index.html + app.js, inside the `customAttribution` anchor; asserted by both scan marks.
- **Advisory 6 (dark attribution surface):** CSS-specified `#0F172A` background; selector strengthened after smoke measured the vendored compact pill winning the cascade (computed `rgb(15, 23, 42)` after the fix).
- **Advisory 7 (honestyPct guard):** `total===0` returns 0; caption uses `.toFixed(1)`.
- **Advisory 8 (NavigationControl):** only `showZoom`/`showCompass`/`visualizePitch`; check asserts the exact subset.

## Verification

Plan acceptance (all run before their task commits; repeated after the smoke fix):

- Task 1 automated marker check → `index.html markers OK` (exit 0). The plan's inline `node -e` quoting does not survive PowerShell, so the identical assertion ran from a temp script outside the repo.
- Task 2 `node --check toolkit/viewer/app.js` → exit 0. A temp audit additionally simulated the count logic against the live pin: kinds 485/1442/4, source buckets 7/14/464 → caption 95.7%, road families 6/189/362/640 (sum 1197 drivable) — matching the UI-SPEC tables.
- Task 3 `node tools/check-viewer.js` → **PASS**, all seven marks true (`fresh-pin-parity`, `vendor-pins`, `serve-fetch`, `style-expressions`, `query-state`, `zero-network-scan`, `attribution`); `--self-check` PASS (`fresh-pin-parity-self-check`, `zero-network-scan-self-check`).
- Regression gates: `node tools/check-bake-extract.js --final-pin` → PASS (incl. `offline-scan`); `npm run serve:contract` → PASS (verdict PASS, sourceCheck 0/0).

**Headless smoke (confidence only, not acceptance):** Chrome via `playwright-core` from a temp script outside the repo, served over loopback. Observed: overlay hid after load; runtime caption read `95.7% …` with counts (7)/(14)/(464) and road families (6)/(189)/(362)/(640); toggle flipped `aria-pressed` to `true`, swapped legends, and set `?mode=source` preserving the hash; fitted opening hash zoom 14.75 at the bbox centre with pitch 50/bearing −20; attribution computed background `rgb(15, 23, 42)`; zero external requests and no failed viewer-asset requests (one 404 resource console line, no viewer asset). The smoke caught the three bugs below. Pixel-level proof remains the Phase 18 GATE-03 split by locked design — not claimed here.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Road-casing width expression rejected by style validation**
- **Found during:** final headless smoke (after task 3)
- **Issue:** `['+', roadWidthExpr(), 2]` put a `zoom` expression inside a non-top-level `interpolate`, throwing `layers[2].paint.line-width: "zoom" expression may only be used as input to a top-level "step" or "interpolate" expression` and aborting style load (overlay stuck on loading).
- **Fix:** `roadWidthExpr(extra)` folds the +2px into each stop value (`['+', ['max', …], 2]`), keeping `zoom` feeding only the top-level interpolate; surface passes 0.
- **Files modified:** `toolkit/viewer/app.js`
- **Commit:** `f5a5f93`

**2. [Rule 1 - Bug] Opening fitBounds skipped because hash:true pre-writes the URL**
- **Found during:** final headless smoke (after task 3)
- **Issue:** With `hash:true`, MapLibre writes the constructor camera into `location.hash` before the load event, so the prescribed in-handler `if (!location.hash)` was always false and the locked fitted opening pose never applied (hash stayed at constructor `#14/…`).
- **Fix:** Capture `hadHash = location.hash !== ''` **before** constructing the Map; the load handler fits bounds only when `!hadHash` (user-hash-wins intent preserved; header comment records why).
- **Files modified:** `toolkit/viewer/app.js`
- **Commit:** `f5a5f93`

**3. [Rule 1 - Bug] Attribution pill rendered on the vendored white compact background**
- **Found during:** final headless smoke (after task 3)
- **Issue:** Vendored `.maplibregl-ctrl-attrib.maplibregl-compact` sets `background-color:#fff` at specificity (0,2,0), beating the plan-1 rule (0,1,0); computed background measured `rgb(255, 255, 255)`, violating Advisory 6's dark surface.
- **Fix:** Outrank with `.maplibregl-ctrl-bottom-right .maplibregl-ctrl-attrib.maplibregl-compact { background: #0F172A; background-color: #0F172A; … }` (and matching link-colour selector). Post-fix computed background `rgb(15, 23, 42)`.
- **Files modified:** `toolkit/viewer/index.html`
- **Commit:** `f5a5f93`

---

**Total deviations:** 3 auto-fixed (Rule 1 ×3, all smoke-found; no commit used `--no-verify`, the capture hook passed unmutated on every commit).
**Impact on plan:** All three are correctness fixes inside the planned files and contracts; no scope added. Authentication gates: none. Known stubs: none (stub scan over the three files clean; initial `(0)` counts and loading heading are wired placeholders replaced at runtime). Threat flags: none new (mounts and vendor consumption are the in-plan T-15-08…11/SC surface).

## Issues Encountered

- The check's first `WIDTH_TABLE_VIEWER` extraction run matched nothing: the regex required the type string to touch the closing brace (`'street'}`) while app.js writes `'street' }`. One-character regex fix in `check-viewer.js` before the task-3 commit; the mirror itself was correct (deep-equal now passes).
- PowerShell mangles the plan's inline `node -e "…"` verify quoting; the same assertions ran from temp scripts outside the repo (exit codes observed directly).

## Next Phase Readiness

- Plan 04 can add the `road-labels` symbol layer (glyphs template already carries both tokens; app.js is currently text-font-free by design) and the `Road labels` checkbox after the honesty caption, mirroring `?labels=` state.
- Plan 05 hardening inherits: scan self-check fixtures (already seeded here), pixel/blocked-network proof stays Phase 18 GATE-03.

## Commits

- `74abb03` feat(15-03): create viewer shell and panel with locked tokens
- `af9e136` feat(15-03): add viewer controller with locked style and toggle
- `3902589` feat(15-03): extend check-viewer with serve, style, scan, attribution marks
- `f5a5f93` fix(15-03): correct casing width, opening fitBounds, attribution cascade

## Self-Check: PASSED

All claimed files exist on disk (`toolkit/viewer/index.html`, `toolkit/viewer/app.js`, `tools/check-viewer.js`, this SUMMARY) and all four commits (`74abb03`, `af9e136`, `3902589`, `f5a5f93`) are present in `git log`.
