---
phase: 15-offline-maplibre-viewer
reviewed: 2026-12-07T00:07:02Z
depth: standard
files_reviewed: 6
files_reviewed_list:
  - toolkit/viewer/app.js
  - toolkit/viewer/index.html
  - toolkit/lib/serve.js
  - tools/check-viewer.js
  - tools/build-glyph-subset.py
  - package.json
findings:
  critical: 1
  warning: 9
  info: 7
  total: 17
status: findings
---

# Phase 15: Code Review Report

**Reviewed:** 2026-12-07T00:07:02Z
**Depth:** standard
**Files Reviewed:** 6
**Status:** findings

## Summary

Adversarial review of the Phase 15 viewer surface (runtime pin fetch, MapLibre wiring, serve mounts, gate check, glyph generator). The shipped gates pass (`node tools/check-viewer.js` and `--self-check` both PASS at review time), but several defects escape them: a proven remote crash of the dev server via a null-byte mount path, a legend-mode CSS bug that keeps both legends visible, a bare-`/​__viewer` relative-asset failure, malformed-pin and post-fetch error paths that hang on the loading card instead of the contracted error states, and traversal/scan probes in the check that do not exercise the code paths they claim. Verified-sound areas (recorded so the fixes stay targeted): the client pin regex + `..` rejection at `app.js:218`, all DOM writes via `textContent` (`app.js:128-135,255-262`; road names reach only MapLibre `text-field` at `app.js:308`), decode-once + posix-normalise + per-mount containment for ordinary traversal spellings (`serve.js:286,301-307`), and the `setPaintProperty` source-mode expression logic (`app.js:52-59,169`).

## Critical Issues

### CR-01: Null byte in a mount path crashes the server process

**File:** `toolkit/lib/serve.js:301-308`
**Issue:** After `decodeURIComponent`, a `%00` in the path becomes a literal NUL. `path.resolve` tolerates it and `fs.existsSync` returns false, so containment passes — then `fs.readFile(mountFile, ...)` throws **synchronously** (`ERR_INVALID_ARG_VALUE: ... without null bytes`) inside the request handler, with no try/catch and no `uncaughtException` handler anywhere in `toolkit/`. Proven live during review: `GET /__viewer/%00` against a loopback `serve()` killed the process with a stack rooted at `serve.js:308`. The server binds all interfaces by default (`serve.js:252-253`), so any LAN client can kill the dev server with one request. The same crash class exists on the pre-existing build-root read at `serve.js:363`, reachable via any `%00` path.
**Fix:** Reject NUL/control bytes once, immediately after decoding and before any path/fs use, covering both mount and build-root branches:

```js
p = decodeURIComponent(urlObj.pathname);
// after line 275 decode:
if (p.includes('\0')) { res.writeHead(400, { 'Content-Type': 'text/plain' }); res.end('bad path'); return; }
```

Add a regression probe to `tools/check-viewer.js` serve-fetch: raw `GET /__viewer/%00` must return 400 and a follow-up `GET /__viewer/` must still return 200 (server survived).

## Warnings

### WR-01: Both height legends always render — CSS `display:flex` overrides the `hidden` attribute

**File:** `toolkit/viewer/index.html:51`
**Issue:** `.legend { display: flex; flex-direction: column; gap: 8px; }` (line 51) sets `display` on both legend blocks, which overrides the UA `[hidden] { display: none }` rule regardless of the `hidden` attribute. `index.html:115` ships `<div id="legend-source" class="legend" hidden>`, and `app.js:159-164` swaps modes purely via `legendRampEl.hidden` / `legendSourceEl.hidden` — so the source legend is visible in ramp mode and the ramp legend stays visible in source mode. The mode toggle never visually swaps legends (UI-SPEC Interaction contract). The check's query-state lane only token-asserts `aria-pressed`, so this passes the gate.
**Fix:** Add an explicit rule that outranks `.legend`:

```css
.legend[hidden] { display: none; }
```

### WR-02: Bare `/__viewer` (no trailing slash) serves the shell but every relative asset 404s

**File:** `toolkit/lib/serve.js:298`
**Issue:** `if (p === prefix.slice(0, -1)) p += '/index.html';` serves the index document in place, without redirecting. The browser document URL stays `/__viewer`, so relative references resolve against `/`: `index.html:7` (`./vendor/maplibre-gl.css`) → `/vendor/...`, `index.html:138` (`./app.js`) → `/app.js`, `app.js:15` worker and `app.js:267` glyph template likewise. The module never loads and the static “Loading pinned extract…” overlay (`index.html:133-135`) hangs forever. The canonical `/__viewer/` route works; the bare spelling the server code explicitly handles does not.
**Fix:** Redirect the bare prefix to its slash form before serving (preserving the query string), or make the shell assets absolute under `/__viewer/`. Prefer the redirect:

```js
if (p === prefix.slice(0, -1)) {
  const qs = urlObj.search || '';
  res.writeHead(301, { Location: prefix + '/' + qs }); res.end(); return;
}
```

Add a serve-fetch probe for `GET /__viewer` → 301 → `/__viewer/` 200.

### WR-03: Malformed (valid-JSON) features payload renders the empty-buildings state instead of the contracted extract error

**File:** `toolkit/viewer/app.js:237`
**Issue:** `const allFeatures = data && Array.isArray(data.features) ? data.features : [];` silently coerces a missing/non-array `features` (e.g. `{}`, `{"features":"x"}`, a top-level array) to an empty pin. Downstream, `app.js:358-362` then shows “No buildings in this extract / This pin contains no building polygons” — a false diagnosis for a corrupt payload. UI-SPEC locks a distinct error state for unreadable features (“Extract data could not be read … at {attemptedUrl}”, 15-UI-SPEC.md:161) with the exact attempted URL; that state is unreachable for shape-malformed JSON. The honesty caption also degenerates to “0.0% of buildings…” (`app.js:91-93,262`) over a pin that was never actually read.
**Fix:** Validate the envelope right after the features fetch, before the kind split:

```js
if (!data || !Array.isArray(data.features)) {
  showOverlay('Extract data could not be read', `The active pin's features.geojson is missing or malformed at ${FEATURES_URL}. Re-bake the pin, then reload.`);
  return;
}
```

A genuinely empty `features: []` still reaches the empty-buildings state, as contracted.

### WR-04: Post-fetch failures hang on “Loading pinned extract…” — catch-all only logs to console

**File:** `toolkit/viewer/app.js:366`
**Issue:** `main().catch((e) => { console.error(e); });` is the only handler for everything outside the two fetch try/catch blocks (which are correct at `app.js:207-232`). Concrete uncaught paths: unchecked `document.getElementById('count-…').textContent` writes at `app.js:255-261` throw if any count element drifts from `index.html`; `new Map(...)` / `addControl` at `app.js:330-346` throw outside any inner try; MapLibre style/source load failures surface as `error` events, but the file registers only `map.on('load', …)` at `app.js:350` — a style that fails to load never fires `load` and never shows an error. A failed static import of `./vendor/maplibre-gl.mjs` (`app.js:14`) is worse: the module body never runs, so even the catch-all is unreachable and the overlay in `index.html:133-135` sits at “Loading pinned extract…” forever. All of these are white-screen hangs, contrary to the contracted error states.
**Fix:** (1) In the catch-all, surface the overlay instead of only logging: `main().catch((e) => { console.error(e); showOverlay('Extract data could not be read', `… ${FEATURES_URL} …`); });` (hoist `FEATURES_URL` to module scope). (2) Register a pre-load fatal handler: `map.on('error', …)` that shows the overlay once if `load` has not fired (post-load glyph/source errors should stay console-only so labels degradation remains non-fatal per UI-SPEC). (3) Guard or assert the count-element lookups. (4) Add a tiny inline watchdog script in `index.html` (sets a timer cleared by `app.js` on successful boot) to cover module-import failure.

### WR-05: Any non-empty URL fragment suppresses the opening fit — `hadHash` is not validity-checked

**File:** `toolkit/viewer/app.js:328`
**Issue:** `const hadHash = location.hash !== '';` then `app.js:352-355` skips `fitBounds` whenever `hadHash` is true. A fragment that is not a MapLibre camera hash (`#section`, `#foo`, any app/bookmark fragment) therefore suppresses the locked opening pose (fitBounds to the bbox, padding 48), leaving the constructor defaults (bbox-centre, zoom 14 — which does not frame the 2400×2000 m bbox) because MapLibre’s own hash parser ignores invalid hashes. Secondary race: a *valid* hash set after construction but before the `load` event is applied by MapLibre’s hashchange handler, then overridden by the load-handler `fitBounds` because `hadHash` was captured as false (Pitfall 10 residual).
**Fix:** Decide on a *valid camera hash*, mirroring MapLibre’s `#zoom/lat/lng[/bearing[/pitch]]` parse (3–5 finite numeric slash-parts), and track hash changes during load:

```js
const isCameraHash = (h) => { const p = h.replace(/^#/, '').split('/'); return p.length >= 3 && p.length <= 5 && p.every((x) => x !== '' && Number.isFinite(+x)); };
const hadHash = isCameraHash(location.hash);
let hashMovedDuringLoad = false;
window.addEventListener('hashchange', () => { if (isCameraHash(location.hash)) hashMovedDuringLoad = true; });
// in load handler: if (!hadHash && !hashMovedDuringLoad) { fitBounds… }
```

### WR-06: Serve-fetch traversal probes never enter the mount-containment branch they claim to prove

**File:** `tools/check-viewer.js:688-695`
**Issue:** Replaying the server pipeline (URL parse → decode → backslash conversion → posix-normalise) over the six probes shows none of them exercises the per-mount containment at `serve.js:306-307`: `/__viewer/%2e%2e/extract/active.json` and `/__viewer/..%2fextract%2factive.json` normalise to `/extract/active.json` (singular — build root, no mount match); `/__extract/../viewer/app.js` and `/__extract/%2e%2e/viewer/app.js` normalise to `/viewer/app.js`; `/__viewer%5c..%5cextract%5cactive.json` normalises to `/extract/active.json`; `/__viewer/glyphs/system-sans/../../active.json` normalises to `/__viewer/active.json` (inside the mount, plain 404). Every probe passes on routing-to-build-root 404s alone — deleting the containment check at `serve.js:307` would keep this lane green, contradicting the T-15-15 claim in the check header (`tools/check-viewer.js:22-25`). The mount code itself appears sound for these spellings; the *proof* is hollow.
**Fix:** Add probes that actually reach the mount branch and would fail if containment were removed, e.g. drive-letter escape `/__viewer/C:/Windows/win.ini` (must be the mount 403), outside-both-mounts targets `/__viewer/../../package.json` and `/__extract/../../../toolkit/lib/serve.js` (must 404 without leaking repo content), and a double-encoded spelling (`%252e%252e%252f…`, must 404). Ideally also a symlink-inside-mount realpath case (fixture symlink under `toolkit/viewer/` pointing at `package.json`, created and removed by the check) to prove the `mountFileReal` branch at `serve.js:305-307`.

### WR-07: Zero-network scan is bypassable via protocol-relative URLs, spaced/aliased fetch, and dynamic imports

**File:** `tools/check-viewer.js:212-232`
**Issue:** `scanViewerText` only strips the copyright URL and then tests `/https?:\/\//` (line 230) plus host fragments (`cdn.`, `unpkg`, …). A protocol-relative reference such as `<script src="//evil.example/x.js">`, `import('//evil.example/x.js')`, or `new Worker('//evil.example/w.js')` contains neither an `http(s)://` literal nor a listed host fragment and passes. `wss://` endpoints likewise pass. `fetchArgViolations` (line 284) matches only the exact `fetch(` spelling, so `fetch (url)`, `window.fetch` aliases invoked as `f(url)`, optional-chaining calls, and all dynamic `import()` / Worker / `sendBeacon` egress escape resolution. Current shipped files are clean (two same-origin fetches, verified), but the VIEW-02 gate would pass a regression that adds off-origin egress.
**Fix:** Harden both helpers and their self-check fixtures: match `fetch\s*\(`, resolve `import(`, `Worker(`, and `importScripts(` arguments with the same same-origin rule, forbid protocol-relative `//host` in `src=`/`href=`/import contexts, and reject non-allowlisted schemes (`wss:`, `ws:`) in scanned text. Add negative fixtures: protocol-relative script src, spaced fetch to an external URL, dynamic import of an external URL — each must be detected.

### WR-08: Glyph generator writes are non-atomic — stale buckets deleted before in-place truncation writes

**File:** `tools/build-glyph-subset.py:231-249`
**Issue:** The write phase first deletes stale buckets (`for stale in os.listdir(GLYPH_DIR): … os.remove(…)`, lines 234-236), then writes each new bucket in place with `open(..., 'wb')` (lines 237-239), then writes `coverage.json` in place (lines 247-249). All payloads are computed in memory first (lines 211-226), so render/font failures are safe — but a crash, power loss, or disk-full during the write loop leaves a truncated `.pbf` being served as-is, already-deleted stale buckets missing, mixed old/new generations, and a stale `coverage.json` describing the previous pin/font/codepoints. `check-viewer` would likely catch a corrupt/missing bucket afterwards, but the generator alone leaves the committed glyph tree inconsistent.
**Fix:** Stage writes as temp files in the same directory, `os.replace` each into place, delete stale buckets only after all replacements succeed, and write `coverage.json` via temp + `os.replace` last:

```python
for filename, payload in outputs.items():
    tmp = os.path.join(GLYPH_DIR, filename + '.tmp')
    with open(tmp, 'wb') as fh:
        fh.write(payload); fh.flush(); os.fsync(fh.fileno())
    os.replace(tmp, os.path.join(GLYPH_DIR, filename))
# only now remove stale .pbf files not in outputs; coverage.json via tmp+replace
```

### WR-09: Font selection picks the first *existing* candidate, never falls through on missing coverage

**File:** `tools/build-glyph-subset.py:67-72`
**Issue:** `resolve_font()` returns the first candidate for which `os.path.isfile` is true (lines 67-72). Coverage is only tested afterwards (`tools/build-glyph-subset.py:199-209`), and if that font lacks a required codepoint the generator fails closed without ever trying the remaining candidates in `FONT_CANDIDATES` (lines 32-38) — e.g. a host whose first-present font lacks a diacritic present in pin names fails even though a later candidate covers it. It also silently selects different faces per host (recorded in `coverage.json`, but bitmaps/dimensions then differ while the check asserts only id sets).
**Fix:** Iterate candidates, test cmap coverage (plus a `truetype` load probe) per candidate, and select the first that covers the full required set; fail only when no candidate covers, listing per-candidate reasons:

```python
def resolve_font(codepoints):
    tried = []
    for candidate in FONT_CANDIDATES:
        if not os.path.isfile(candidate):
            continue
        cmap = TTFont(candidate).getBestCmap()
        missing = [cp for cp in codepoints if cp not in cmap]
        if not missing:
            return candidate
        tried.append(f'{candidate}: missing {len(missing)} codepoints')
    fail('no candidate font covers the required codepoints (' + '; '.join(tried) + ')')
```

## Info

### IN-01: Toggle/labels flipped before map load are ignored by the initial style (transient wrong paint)

**File:** `toolkit/viewer/app.js:288`
**Issue:** The style is built from the URL-derived constants — `'fill-extrusion-color': startMode === 'source' ? SOURCE_CASE : RAMP` (line 288) and `visibility: startLabels ? 'visible' : 'none'` (line 312) — while `applyMode`/`applyLabels` before `mapReady` correctly update only `currentMode`/`currentLabels`, the legend DOM, and the query string (lines 166-188). Clicking the toggle or checkbox during the fetch therefore shows correct legend/query state over a map that paints the old mode until the load handler reapplies state (lines 350-357). Final state is correct; the interim frames can contradict the legend.
**Fix:** Build the initial style from the live variables (`currentMode`, `currentLabels`) instead of the load-time constants.

### IN-02: Viewer width lookup bypasses the fallback for inherited property names (`__proto__`, `constructor`, …)

**File:** `toolkit/viewer/app.js:243`
**Issue:** `WIDTH_TABLE_VIEWER[parentClass(f.properties.class)] || WIDTH_TABLE_VIEWER.minor` has no own-property guard, unlike the source of truth it mirrors (`toolkit/lib/geo/widths.js:38-40` uses `hasOwnProperty`). A class of `__proto__`/`constructor`/`toString` resolves through the prototype chain to a truthy non-entry, so `_w` becomes `undefined` instead of the minor width 8. Visible impact today is nil — such classes are not in `DRIVABLE` (`app.js:42-47`) and are filtered from paint — but the mirror is semantically divergent from `widthForClass` and breaks if the filter or data changes.
**Fix:** Guard the lookup exactly as `widths.js` does:

```js
const parent = parentClass(f.properties.class);
const entry = Object.prototype.hasOwnProperty.call(WIDTH_TABLE_VIEWER, parent) ? WIDTH_TABLE_VIEWER[parent] : WIDTH_TABLE_VIEWER.minor;
```

### IN-03: Whitespace-only road names pass the label filter but are excluded from glyph enumeration

**File:** `toolkit/viewer/app.js:301-304`
**Issue:** The label filter excludes only `name === null` and `name === ''`, so a whitespace-only name (e.g. `" \t"`) becomes a label. Both enumerations skip trim-empty names (`tools/build-glyph-subset.py:59-63`, `tools/check-viewer.js:338` — `name.strip() == ''` / `p.name.trim() === ''`), so codepoints other than space in such names are never generated; the invisible label still participates in collision (`'text-allow-overlap': false`, line 310) and can suppress neighbouring real labels while requesting a missing glyph. This also drifts from UI-SPEC’s literal exact-subset wording (“every codepoint present in any drivable road name”, 15-UI-SPEC.md:188).
**Fix:** Pick one definition and apply it in all three places: either enumerate codepoints of every `name !== ''` (no trim skip) in generator + check, or drop/trim whitespace-only names from the roads fed to the label layer in `app.js`. The former keeps the exact-subset lock literal.

### IN-04: Gate does not forbid DOM HTML sinks or pin the exact attribution markup (current code is safe)

**File:** `tools/check-viewer.js:212-232`
**Issue:** Verified current state is safe — `app.js` has no `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`document.write` (all writes are `textContent`, `app.js:128-135,255-262`), and the only HTML string handed to MapLibre is the static OSM anchor at `app.js:346`. But the check’s scan lane (token lists at `tools/check-viewer.js:191-203,212-232`) and attribution lane (lines 914-922: presence + count + `customAttribution` substring) contain no negative assertion on DOM sinks, and do not assert the exact static attribution literal. A future `overlayBodyEl.innerHTML = <pin-derived string>` or a concatenated `customAttribution` would pass the gate and turn pin/road data into an XSS sink. (Road names never enter the DOM today; they render only as canvas `text-field`, `app.js:308`.)
**Fix:** Add fail-closed assertions to the zero-network/style lane: first-party files must not contain `innerHTML`, `outerHTML`, `insertAdjacentHTML`, or `document.write`, and must contain the exact static `customAttribution: '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors (ODbL)</a>'` literal; add a self-check fixture proving a sink string is detected.

### IN-05: Glyph-coverage check does not assert bucket-range membership or empty space bitmap

**File:** `tools/check-viewer.js:892-910`
**Issue:** Non-space glyphs are asserted for positive width/height/advance and `bitmapLength === width*height` (lines 893-896), and space only for `advance > 0` (line 909). Nothing asserts a glyph id lies inside its filename bucket range, so an id such as 300 placed in `0-255.pbf` could satisfy the exact-set equality (lines 901-908) while MapLibre actually requests `256-511.pbf` for U+012C and drops the label. Likewise a space glyph with garbage bitmap/dimensions passes, diverging from the generator’s zero-size space (`tools/build-glyph-subset.py:115-117`).
**Fix:** Parse `bucketName` into start/end and assert `start <= glyph.id <= end` per glyph; for id `0x20` assert `bitmapLength === 0 && width === 0 && height === 0 && advance > 0`.

### IN-06: Glyph generator trusts the pin pointer and feature shape without validation

**File:** `tools/build-glyph-subset.py:184-187`
**Issue:** `pin` is taken as any non-empty string from `active.json` and joined directly (`features_path = os.path.join(EXTRACT_ROOT, pin, 'features.geojson')`); a pin of `../…` or an absolute path reads a `features.geojson` outside the extract root. Enumeration also assumes dict-shaped features/properties (`feature.get(...)`, `props.get(...)` at lines 53-55), so a non-dict element raises a raw `AttributeError` traceback instead of the script’s `ERROR:` contract. Impact is low (local build tool; `active.json` is repo-trusted, failures occur before any writes), but it is the one pin consumer that omits the validation the client (`app.js:218`) and server containment both apply.
**Fix:** Reject pins failing the client rule (`^[\w.-]+$`, no `..`, no separators) and assert the resolved features path stays under `EXTRACT_ROOT`; guard `isinstance(feature, dict)` / `isinstance(props, dict)` with `fail(...)` messages.

### IN-07: `/__extract/` mount exposes the whole extract tree on the default all-interfaces bind

**File:** `toolkit/lib/serve.js:218-221`
**Issue:** The extract mount root is the entire `mods/putrajaya_test/extract` directory, and the branch at `serve.js:297-317` serves any contained file, while `serve()` defaults to binding all interfaces (`serve.js:252-253`). The viewer needs only `active.json` and `<pin>/features.geojson`, yet the mount also serves pin manifests, `COVERAGE.md`, `raw/` intermediates, historical pins, and — during a bake — the 254 MB PBF working copy if present. Content is OSM-derived and read-only (low sensitivity), so this is exposure hygiene rather than a vulnerability.
**Fix:** Restrict the extract mount server-side to the two contracted shapes (stateless path-shape allowlist, no pin state): `active.json` or `^[^/]+/features\.geojson$` on the normalised relative path; alternatively document/gate the loopback bind. Keep the viewer mount as-is.

---

_Reviewed: 2026-12-07T00:07:02Z_
_Reviewer: OpenCode (gsd-code-reviewer)_
_Depth: standard_
