---
phase: 20-create-page-location-input
reviewed: 2026-12-09T19:10:11+08:00
depth: standard
files_reviewed: 7
files_reviewed_list:
  - toolkit/viewer/create.html
  - toolkit/viewer/create.js
  - toolkit/viewer/create.css
  - tools/check-create-ui.js
  - tools/build-glyph-subset.py
  - toolkit/viewer/index.html
  - package.json
findings:
  critical: 1
  warning: 10
  info: 10
  total: 21
status: issues_found
---

# Phase 20: Code Review Report

**Reviewed:** 2026-12-09T19:10:11+08:00
**Depth:** standard
**Files Reviewed:** 7 (the generated `glyphs/pick-sans/0-255.pbf` was inspected only for its embedded fontstack name, per the review brief)
**Status:** issues_found

## Summary

The security surface is clean: no untrusted string reaches a DOM HTML sink (`textContent`/`createElement` only), URL parameters are parsed into numbers and never evaluated, and exactly two external URLs exist (the Nominatim seam and the ODbL attribution), both allowlisted by `check-create-ui`. The defects are in interaction correctness and in what the check cannot see: the graticule label layer anchors its labels a full spacing outside the viewport (never visible at any zoom), the panel is inert when WebGL2 is unavailable (contradicting UC-14), an empty coordinate field coerces to `0`, keyboard rotation is still active despite the north-up lock, and zoom is not disabled during gestures. The `check-create-ui` token scan has a dead CDN token (`'unp'+'g'` = `'unpg'`) and protocol-relative/scheme evasion gaps. The previously recorded initial-state sync warning (20-VERIFICATION.md Note 1) is re-confirmed and is broader than "cosmetic": a size-only URL displays `800 × 800` while the state is `2400 × 2000`, and nothing is mirrored when the map fails to load.

The check suite passes on the current tree (`node tools/check-create-ui.js` and `--self-check` both PASS, `node --check toolkit/viewer/create.js` ok) - the findings below are exactly the class the check does not measure.

## Critical Issues

### CR-01: Graticule labels are anchored one full spacing outside the viewport and never render

**File:** `toolkit/viewer/create.js:155-158`, `:175-176`, `:192-193`
**Evidence:**
```js
  const west = bounds.getWest() - stepLon;
  const east = bounds.getEast() + stepLon;
  const south = bounds.getSouth() - stepLat;
  const north = bounds.getNorth() + stepLat;
...
      properties: { label: formatGraticuleLabel(y, stepLat, 'lat'), anchor: 'left' },
      geometry: { type: 'Point', coordinates: [west, y] },
...
      properties: { label: formatGraticuleLabel(lon, stepLon, 'lon'), anchor: 'bottom' },
      geometry: { type: 'Point', coordinates: [lon, south] },
```
**Impact:** `stepLon`/`stepLat` are chosen so `step * pixelsPerDegree >= GRATICULE_MIN_PX` (120px), i.e. the label anchor is always at least ~120px outside the viewport edge (at `minZoom: 2` the coarsest 20° step is still ~114px at 512px tiles). The label text (~45px wide, 12px tall) extends *inward* from that anchor, so it can never enter the viewport at any zoom. The graticule labels are the only orientation cue by design (the lines are recorded as decorative at ~1.95:1 contrast), so the label layer renders nothing and PICK-03's "graticule with N/S/E/W labels" is not actually delivered. `20-VERIFICATION.md` truth 2 marked this VERIFIED from code presence, not from placement math.
**Fix:** keep the extended geometry for the lines, but anchor label points at the viewport edge:
```js
const labelWest = bounds.getWest();
const labelSouth = bounds.getSouth();
// latitude label:
geometry: { type: 'Point', coordinates: [labelWest, y] }
// longitude label:
geometry: { type: 'Point', coordinates: [lon, labelSouth] }
```

## Warnings

### WR-01: Panel controls are inert when WebGL2 is unavailable (UC-14 violated)

**File:** `toolkit/viewer/create.js:1029-1032` vs `:1161-1180`
**Evidence:**
```js
  if (!gl) {
    showMapError('WebGL is unavailable', 'Open this page in a WebGL2-capable browser with hardware acceleration enabled, then reload.');
    return;
  }
```
and, 130 lines later:
```js
  if (preset800El) preset800El.addEventListener('click', () => applyPreset(800, 800));
  if (preset2400El) preset2400El.addEventListener('click', () => applyPreset(2400, 2000));
  if (sizeApplyEl) sizeApplyEl.addEventListener('click', applyCustomSize);
  if (clearWindowEl) clearWindowEl.addEventListener('click', clearWindow);
```
**Impact:** the WebGL gate returns before every panel listener is attached, and before `loadFromUrl()` and the ODbL link wiring. In the exact failure mode UC-14 resolves ("the search/coordinate/size controls remain fully usable"), Search, Retry, Apply coordinates, presets, Apply size and Clear all do nothing. `20-VERIFICATION.md` truth 4 marked this verified because "the panel is outside `#map-wrap`", which proves visibility, not usability.
**Fix:** wire the panel and restore URL state before the gate (e.g. a `wirePanel()` called at the top of `main()`, or outside it), and keep only the map construction behind the WebGL check.

### WR-02: Empty coordinate fields coerce to `0` and silently select (0, 0)

**File:** `toolkit/viewer/create.js:1000-1003`
**Evidence:**
```js
  const lat = latInputEl ? Number(latInputEl.value) : NaN;
  const lon = lonInputEl ? Number(lonInputEl.value) : NaN;
  const latOk = Number.isFinite(lat) && lat >= -90 && lat <= 90;
  const lonOk = Number.isFinite(lon) && lon >= -180 && lon <= 180;
```
**Impact:** `Number('') === 0`, so clicking `Apply coordinates` with an empty field (the initial state of both inputs) is treated as valid and sets the centre to lat 0 / lon 0 (or a mix of 0 and the typed value), jumping the camera to the Gulf of Guinea. `loadFromUrl` guards this case (`raw.trim() === ''` → NaN, `:390`) but `applyCoords` does not.
**Fix:**
```js
const rawLat = latInputEl ? latInputEl.value.trim() : '';
const rawLon = lonInputEl ? lonInputEl.value.trim() : '';
const lat = rawLat === '' ? NaN : Number(rawLat);
const lon = rawLon === '' ? NaN : Number(rawLon);
```

### WR-03: North-up lock is incomplete - keyboard rotation still rotates the map (animated)

**File:** `toolkit/viewer/create.js:1112-1115`
**Evidence:**
```js
  map.dragRotate.disable();
  map.touchZoomRotate.disableRotation();
  map.boxZoom.disable();
  map.doubleClickZoom.disable();
```
Vendored `maplibre-gl.mjs` keyboard handler: `case 37: e.shiftKey ? n = -1 : (e.preventDefault(), i = -1);` and `this._rotationDisabled && (n = 0, r = 0); ... bearing: s + n * this._bearingStep` inside `easeTo: { duration: 300, ... }`.
**Impact:** `Shift+ArrowLeft/Right` rotates the bearing (and `Shift+ArrowUp/Down` attempts pitch, clamped by `maxPitch: 0`) whenever the canvas has focus, violating the locked "pitch 0, bearing 0 / north-up" contract. It is also an animated camera move, against the duration-0 rule.
**Fix:** `map.keyboard.disableRotation();` next to the other locks (the handler exposes exactly this method), and add it to the `selection-tokens` check.

### WR-04: Scroll/pinch zoom stays enabled during draw/move/resize gestures

**File:** `toolkit/viewer/create.js:489`, `:518`, `:635`
**Evidence:**
```js
  if (inside) map.dragPan.disable();          // beginGesture
  if (g.kind === 'draw') map.dragPan.disable(); // updateGesture threshold
  map.dragPan.disable();                      // beginResize
```
**Impact:** only dragging is locked. Wheel or pinch zoom during a gesture changes the pixel↔degree mapping while `startLngLat` stays fixed, so the rectangle's start corner no longer corresponds to where the user pressed; `touchZoomRotate` also allows a second finger to start a pinch mid-draw. The UI-SPEC states "Pan + scroll/pinch zoom enabled when not dragging".
**Fix:** lock all camera gestures for the duration of a gesture, e.g. `map.scrollZoom.disable(); map.touchZoomRotate.disable();` wherever `dragPan.disable()` is called, and re-enable in `endGesture` (the rotation-disabled flag survives `touchZoomRotate.enable()`).

### WR-05: No `pointercancel`/`touchcancel` handling and no pointer capture - cancelled pointers keep resizing/drawing

**File:** `toolkit/viewer/create.js:636-637`, `:1149-1155`
**Evidence:**
```js
  window.addEventListener('pointermove', onResizeMove);
  window.addEventListener('pointerup', onResizeEnd);
```
(no `pointercancel`, no `setPointerCapture`), and the map only listens to `touchstart`/`touchmove`/`touchend` - no `touchcancel`.
**Impact:** on `pointercancel`/`touchcancel` (or a release outside the browser window) neither `onResizeEnd` nor `endGesture` runs. `activeGesture` stays set, `dragPan` stays disabled and every new gesture is refused; worse, a later hover fires `onResizeMove` with the same `pointerId` and keeps resizing the selection until some unrelated `mouseup`/`touchend` commits the stale gesture.
**Fix:** handle cancellation explicitly and capture the pointer:
```js
window.addEventListener('pointercancel', onResizeEnd);
map.on('touchcancel', () => endGesture());
// in beginResize, after preventDefault:
e.target.setPointerCapture?.(e.pointerId);
```
and guard `onResizeMove` on a pressed button state.

### WR-06: Selection longitude is never normalized - out-of-range centres are written to the URL and mirrored into inputs

**File:** `toolkit/viewer/create.js:544-549`, `:356-360`, `:397-398`
**Evidence:**
```js
    selection.centre = {
      lat: g.startSelection.centre.lat + (lngLat.lat - g.startLngLat.lat),
      lon: g.startSelection.centre.lon + (lngLat.lon - g.startLngLat.lon),
    };
...
    q.set('lon', selection.centre.lon.toFixed(6));
...
  selection.centre = (Number.isFinite(lat) && lat >= -90 && lat <= 90 &&
    Number.isFinite(lon) && lon >= -180 && lon <= 180) ? { lat, lon } : null;
```
**Impact:** MapLibre renders world copies by default, so panning across the antimeridian yields `lngLat.lng` outside ±180 (PITFALLS F3). A move/draw/click there stores a centre like `lon: 190`, writes `?lon=190.000000` (silently discarded on reload), mirrors `190.000000` into `#lon-input` (which `Apply coordinates` then rejects), and `pointInSelection` projects the clamped display box, so the visible rectangle in the other world copy is not recognised as the selection. UC-12 only resolved display clamps for bbox edges, not centre range.
**Fix:** normalize at commit, e.g.
```js
function wrapLon(lon) { return ((lon + 180) % 360 + 360) % 360 - 180; }
// in commitSelection before syncUrl/syncInputs:
if (selection.centre) selection.centre.lon = wrapLon(selection.centre.lon);
```
(and use it for draw corners too).

### WR-07: Initial state never syncs from state or URL (re-confirmed; broader than cosmetic)

**File:** `toolkit/viewer/create.js:1194-1203`, `:340-350` (and the recorded `20-VERIFICATION.md` Note 1)
**Evidence:**
```js
  map.on('load', () => {
    mapReady = true;
    clearWatchdog();
    buildGraticule();
    if (restoredCentre) {
      const box = selectionBbox();
      map.fitBounds([[box.west, box.south], [box.east, box.north]], { padding: 48, maxZoom: 16, duration: 0 });
      commitSelection();
    }
  });
```
`syncInputs()`/`syncPresets()` are called only from `commitSelection()`.
**Impact:** before the first commit the W/H inputs are empty and `preset-800` is `aria-pressed="false"` although the default state is 800×800. With `?w=2400&h=2000` the page displays `Window: 800 × 800 m` and an unpressed preset while the state (and the next commit) is 2400×2000 - the display contradicts the state, not just an empty field. With a full URL nothing is mirrored at all when the map never loads, because `commitSelection` is only reachable from the load handler.
**Fix:** after `loadFromUrl()` and independent of map load: `renderReadout(); syncInputs(); syncPresets();` (and keep the readout update in the load handler if needed).

### WR-08: CDN token `'unp'+'g'` is `'unpg'` and can never match `unpkg`

**File:** `tools/check-create-ui.js:45`
**Evidence:**
```js
const CDN_TOKENS = ['cd' + 'n.', 'unp' + 'g', 'jsdel' + 'ivr', 'google' + 'apis', 'demoti' + 'les'];
```
**Impact:** `'unp'+'g' === 'unpg'`, which is not a substring of `unpkg`; an unpkg CDN reference is never flagged by the token scan (only the generic `https://` rule would catch it), and the self-check exercises only `CDN_TOKENS[0]` (`cdn.`), so it still passes. Verified: `node -e "console.log('unp'+'g')"` prints `unpg`.
**Fix:** `'unp' + 'kg'`, and add a per-token fixture in `--self-check` (loop over `CDN_TOKENS`) so a dead token fails the check.

### WR-09: Static scan can be evaded by uppercase schemes and CSS `url(//host)`

**File:** `tools/check-create-ui.js:86-91`
**Evidence:**
```js
  if (/https?:\/\//.test(stripped)) violations.push('external URL outside the allowlist');
  ...
  if (/(?:src|href)\s*=\s*['"]\/\//i.test(stripped) || /(?:src|href)\s*=\s*\/\//i.test(stripped)) {
    violations.push('protocol-relative URL in src/href attribute');
  }
  if (/['"`]\/\//.test(stripped)) violations.push('protocol-relative URL literal');
```
**Impact:** the scheme test is case-sensitive, so `HTTPS://evil.example/` evades it (and `allowlistViolations`' counts and the create.html rule are equally case-sensitive); a CSS `url(//evil.example/x)` is neither a `src`/`href` attribute nor preceded by a quote, so it evades the protocol-relative checks. The self-check only covers the quoted `src` form.
**Fix:** use `/https?:\/\//i` on `stripped`, and add a protocol-relative check that covers unquoted/`url()` forms, e.g. `/(?:url\(\s*['"]?|(?:src|href)\s*=\s*['"]?)\/\//i`; add `url(//host)` and `HTTPS://` fixtures to `--self-check`.

### WR-10: No timeout/abort on the Nominatim fetch - a stalled request leaves the search UI stuck

**File:** `toolkit/viewer/create.js:776-783`, `:959-977`
**Evidence:**
```js
async function geocode(query) {
  const url = geocodeUrl(query);
  let res;
  try {
    res = await fetch(url);
  } catch {
    return { ok: false, kind: 'network', status: 0 };
  }
```
and `runSearch` sets `inFlight = true` / disables the submit before `await fetchSerialized(...)` and only resets them afterwards.
**Impact:** a connection that stalls without an error event leaves `inFlight` true forever: the button stays `Searching…`/disabled and no later search can run until reload. There is no timeout, abort or cancel path (the failure taxonomy covers errors and 429 only).
**Fix:** wrap the request with an `AbortController` and a timeout, mapping `AbortError` to the network failure kind:
```js
const controller = new AbortController();
const timer = setTimeout(() => controller.abort(), 15000);
try { res = await fetch(url, { signal: controller.signal }); }
catch { return { ok: false, kind: 'network', status: 0 }; }
finally { clearTimeout(timer); }
```

## Info

### IN-01: ODbL attribution anchor is wired only after the WebGL gate

**File:** `toolkit/viewer/create.js:1034-1040`
**Evidence:** the comment says "Attribution must work even when the map fails to construct", but the code
```js
  const odblLink = document.getElementById('odbl-link');
  if (odblLink) {
    odblLink.href = COPYRIGHT_URL;
    odblLink.rel = 'noopener noreferrer';
  }
```
runs after the `if (!gl) { ... return; }` gate at `:1029-1032`.
**Impact:** in the WebGL-unavailable case the `ODbL` clause is plain text, not a link (and not focusable) - exactly the failure path it was meant to cover.
**Fix:** move the anchor wiring before the gate (or into an always-run init).

### IN-02: `displayBbox` assertions have no mutant in `--self-check`

**File:** `tools/check-create-ui.js:376-383`, `:484-508`
**Evidence:** `bboxMathFailures` asserts the antimeridian and polar clamps (`antiDisplay.east !== 180`, `polarDisplay.north !== 85.05112878`, input not mutated), but the mutant list only covers `bboxFromSelection`, `squareSpan`, `clampSize` and `metresPerDegree`.
**Impact:** deleting the `displayBbox` assertions would not fail `--self-check` (house law: every marker needs one negative fixture).
**Fix:** add `{ name: 'unclamped displayBbox', impl: { ...baseImpl, displayBbox: (b) => ({ ...b }) } }` and expect it to be detected.

### IN-03: `sourceBbox` is stored but never read, and goes stale after move/resize/preset

**File:** `toolkit/viewer/create.js:985`, `:205`, `:539`, `:703`, `:1016`
**Evidence:** `selection.sourceBbox = result.bbox;` on result click; the only other touch is `cloneSelection` (`:427-432`). Draw (`:539`), coordinates (`:1016`) and clear (`:703`) reset it, but move commit, resize commit, presets and custom size do not.
**Impact:** after any of those edits the field no longer describes the selection; Phase 21 consuming it (the `pin|center+bbox` handoff) would submit a stale bbox. In this phase it is dead state.
**Fix:** clear `sourceBbox` in every mutation that changes the extent (or remove it until a consumer exists).

### IN-04: Results without a valid bbox are dropped, making the `jumpTo` fallback dead

**File:** `toolkit/viewer/create.js:755-760`, `:990-994`
**Evidence:**
```js
    const box = entry.boundingbox;
    if (!Array.isArray(box) || box.length !== 4) continue;
...
  if (box && [box.west, box.south, box.east, box.north].every((v) => Number.isFinite(v))) {
    map.fitBounds(...);
  } else {
    map.jumpTo({ center: [result.lon, result.lat], duration: 0 });
  }
```
**Impact:** `normalizeResults` guarantees a finite, ordered bbox for every row, so the documented "invalid/missing bbox → jumpTo(point)" path is unreachable; a place with a missing or inverted bbox silently disappears from the list instead of being shown.
**Fix:** keep the entry with `bbox: null` (validate edges at selection time) and let the fallback run.

### IN-05: Handle resize starts on any mouse button

**File:** `toolkit/viewer/create.js:619-623`
**Evidence:** `if (!mapReady || !selection.centre || activeGesture) return; e.preventDefault(); e.stopPropagation();` - no button filter, unlike `map.on('mousedown')` at `:1137` (`button !== 0`).
**Impact:** right/middle click on a handle begins a resize gesture and opens the context menu mid-gesture.
**Fix:** `if (e.button !== 0) return;` (touch contact reports button 0).

### IN-06: Watchdog card is never hidden if the map loads after 15 s

**File:** `toolkit/viewer/create.js:84-89`, `:1194-1196`; `toolkit/viewer/create.html:94-101`
**Evidence:** `clearWatchdog()` only does `clearTimeout`/nulls the id; the inline watchdog has already set `card.hidden = false`.
**Impact:** a slow-but-successful load leaves the error card covering a working map permanently.
**Fix:** on load, `if (mapErrorEl) mapErrorEl.hidden = true;` (or have `clearWatchdog` hide the card when the map is ready).

### IN-07: Fontstack provenance is unrecorded and unasserted

**File:** `tools/build-glyph-subset.py:310-315`; `tools/check-create-ui.js:571-579`
**Evidence:** `coverage` records `font`, `pin`, `codepoints`, `ranges` - not the fontstack; the check decodes glyph ids only. The artifact's internal stack name is `pick-sans` (verified in `0-255.pbf`) and the style asks `['pick-sans']` (`create.js:1070`), but nothing ties them, and `--fontstack pick-sans` alone still writes to the default `--out` (`glyphs/system-sans`).
**Impact:** a `--fontstack`/`--out` mismatch produces a bucket MapLibre cannot match by name - labels silently vanish - and every check still passes.
**Fix:** record `fontstack` in `coverage.json`, assert it equals the style's `text-font` name in `check-create-ui`, and default `--out` to `glyphs/<fontstack>` when `--out` is not given.

### IN-08: Cached sessionStorage entries are not shape-validated

**File:** `toolkit/viewer/create.js:798-810`, `:918-937`
**Evidence:** `const parsed = JSON.parse(raw); if (!Array.isArray(parsed)) return null; memoryCache.set(key, parsed);` then `name.textContent = result.displayName;` per entry.
**Impact:** a stale or malformed cache (older schema, another script on the origin) can contain `null`/objects and throw inside `handleOutcome` (unhandled rejection) or render `[object Object]` rows.
**Fix:** run each cached entry through the same guards as `normalizeResults` on read, or version the cache key (`create:geocode:v2:`) and drop unknown versions.

### IN-09: Pending size is not persisted when no location exists

**File:** `toolkit/viewer/create.js:354-366`, `:668-672`, `:386-400`
**Evidence:** `syncUrl` deletes `w`/`h` in the `else` branch when `selection.centre` is null; `applyPreset` sets `w`/`h` without a centre; `loadFromUrl` restores a size-only URL.
**Impact:** clicking a preset before choosing a location changes the visible state but the URL loses it, so a reload or share reverts to 800×800 - asymmetric with the supported size-only restore.
**Fix:** always write `w`/`h`, and write/delete `lat`/`lon` based on the centre; or document the asymmetry as intended.

### IN-10: `bypassCacheOnce` can leak into the next unrelated search

**File:** `toolkit/viewer/create.js:1174-1179`, `:959-971`
**Evidence:** the Retry handler sets `bypassCacheOnce = true` before `runSearch()`, which can return early (`if (inFlight || cooldownTimer) return;` or an empty query) without consuming the flag (consumed at `:969-970`).
**Impact:** a Retry click during the 429 cooldown (or with an empty input) makes the next unrelated search skip the cache once.
**Fix:** set the flag inside `runSearch` after the guards pass, or reset it on early return.

---

_Reviewed: 2026-12-09T19:10:11+08:00_
_Reviewer: OpenCode (gsd-code-reviewer)_
_Depth: standard_
