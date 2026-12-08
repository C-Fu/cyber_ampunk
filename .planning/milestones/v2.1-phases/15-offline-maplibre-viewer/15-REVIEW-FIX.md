---
phase: 15-offline-maplibre-viewer
fixed_at: 2026-12-06T16:29:33Z
review_path: .planning/phases/15-offline-maplibre-viewer/15-REVIEW.md
iteration: 1
findings_in_scope: 17
fixed: 17
skipped: 0
status: all_fixed
---

# Phase 15: Code Review Fix Report

**Fixed at:** 2026-12-06T16:29:33Z
**Source review:** .planning/phases/15-offline-maplibre-viewer/15-REVIEW.md
**Iteration:** 1

**Summary:**
- Findings in scope: 17 (1 Critical + 9 Warning + 7 Info — every Info finding was verified trivially safe within its fix edit, so all seven were fixed rather than left)
- Fixed: 17
- Skipped: 0

All fixes were applied in an isolated worktree on a temporary branch and fast-forwarded onto `master` (a same-branch worktree checkout is rejected by git, so the fix branch was merged `--ff-only` after verification; `STATE.md`/`ROADMAP.md` untouched, frozen pin data untouched — the total diff is 5 files: `toolkit/lib/serve.js`, `toolkit/viewer/app.js`, `toolkit/viewer/index.html`, `tools/build-glyph-subset.py`, `tools/check-viewer.js`). No locked contract changed: UI-SPEC literals are unchanged except where a fix corrects behaviour to match the SPEC (WR-01 legend swap, WR-03 error copy), serve-contract markers stay green including `sourceCheck` 0/0 (no retired tokens anywhere in `serve.js`, code or comments), and no fix required changing a UI-SPEC value, a serve-contract marker, or a frozen schema — there are no conflict-left findings.

## Fixed Issues

### CR-01: Null byte in a mount path crashes the server process

**Files modified:** `toolkit/lib/serve.js`, `tools/check-viewer.js`
**Commit:** 2da8f23
**Applied fix:** Reject decoded NUL immediately after `decodeURIComponent` and before any path/fs use (400 `bad path`), covering both the mount branch and the build-root branch. Added serve-fetch probes: `GET /__viewer/%00` and `GET /%00.js` must return 400 and a follow-up `GET /__viewer/` must still return 200.
**Evidence:** Reproduced live pre-fix (process died with `ERR_INVALID_ARG_VALUE` at `serve.js:308` mount and `serve.js:363` build root). Post-fix on main: `GET /__viewer/%00 -> 400`, `GET /%00.js -> 400`, follow-up `GET /__viewer/ -> 200 survived=true`.

### WR-01: Both height legends always render — CSS `display:flex` overrides the `hidden` attribute

**Files modified:** `toolkit/viewer/index.html`, `tools/check-viewer.js`
**Commit:** e5225d5
**Applied fix:** Added `.legend[hidden] { display: none; }` outranking `.legend`'s `display:flex`, matching the UI-SPEC legend-swap contract. The check now asserts the rule and both `legendRampEl.hidden` / `legendSourceEl.hidden` flips.

### WR-02: Bare `/__viewer` (no trailing slash) serves the shell but every relative asset 404s

**Files modified:** `toolkit/lib/serve.js`, `tools/check-viewer.js`
**Commit:** 0502ef5
**Applied fix:** Bare mount prefix now responds 301 to the slash form preserving the query string (`Location: prefix + urlObj.search`, prefix already ends with `/`) instead of serving `index.html` in place. Check probe asserts 301 + exact `Location` + 200 shell at the target. (`posix.normalize` preserves the trailing slash, so the redirect target cannot loop.) `rawGet` now returns response headers for the assertion.
**Evidence:** Post-fix on main: `GET /__viewer?mode=source -> 301 Location=/__viewer/?mode=source`, follow-up `-> 200`.

### WR-03: Malformed (valid-JSON) features payload renders the empty-buildings state instead of the contracted extract error

**Files modified:** `toolkit/viewer/app.js`, `tools/check-viewer.js`
**Commit:** 8ab5b29
**Applied fix:** Envelope validated right after the features fetch and before the kind split: `!data || !Array.isArray(data.features)` shows the contracted `Extract data could not be read` card with the exact `{FEATURES_URL}` and returns; a genuine `features: []` still reaches the empty-buildings state. Removed the silent `[]` coercion. Status: fixed — requires human verification of the branch semantics in a browser (static gate + syntax verified here; pixel/branch proof is the Phase 18 smoke by locked design).

### WR-04: Post-fetch failures hang on "Loading pinned extract…" — catch-all only logs to console

**Files modified:** `toolkit/viewer/app.js`, `toolkit/viewer/index.html`, `tools/check-viewer.js`
**Commit:** 7f7f71c
**Applied fix:** (1) `FEATURES_URL` hoisted to module scope (empty until the pin resolves); the catch-all now surfaces the contracted extract-error overlay naming `${FEATURES_URL || ACTIVE_URL}`. (2) Pre-load `map.on('error')` handler shows the overlay once when `load` has not fired; post-load errors stay console-only so glyph/label degradation remains non-fatal. (3) Count-element and honesty writes guarded (`setCount` helper, `if (honestyEl)`), and `showOverlay`/`hideOverlay` null-guarded. (4) Inline watchdog in `index.html` (15 s `setTimeout`, `window.__viewerWatchdog`) replaces the loading card if the module never runs or never reaches an overlay state; `app.js` clears it from `showOverlay`/`hideOverlay`. The check's fetch resolver was updated to follow `let` declarations and later plain assignments (the hoisted `FEATURES_URL` pattern). Status: fixed — requires human verification of the browser event semantics (Phase 18 smoke).

### WR-05: Any non-empty URL fragment suppresses the opening fit — `hadHash` is not validity-checked

**Files modified:** `toolkit/viewer/app.js`, `tools/check-viewer.js`
**Commit:** d87763a (with IN-01, IN-02)
**Applied fix:** `isCameraHash` mirrors MapLibre's `#zoom/lat/lng[/bearing[/pitch]]` parse (3–5 finite numeric slash-parts, empty parts rejected); `hadHash` uses it, and a `hashchange` listener sets `hashMovedDuringLoad` for valid hashes arriving before `load`, so the load handler fits only when `!hadHash && !hashMovedDuringLoad`. Unit-probed locally: `''`/`#section`/`#a/b/c`/`#14//101.6` → false; `#14/2.934/101.681` and the 5-part form → true. Status: fixed — requires human verification (hash race is browser-timing semantics; Phase 18 smoke).

### WR-06: Serve-fetch traversal probes never enter the mount-containment branch they claim to prove

**Files modified:** `tools/check-viewer.js`
**Commit:** 18a8022
**Applied fix:** The six normalisation probes are kept, and new probes genuinely reach the per-mount containment branch: drive-letter escapes `/__viewer/C:/Windows/win.ini`, `/__viewer/%43%3a%5cWindows%5cwin.ini`, `/__extract/C:/Windows/win.ini` must be the mount 403 (an absolute `rel` discards the mount root in `path.resolve`); a double-encoded spelling must be the mount 404; outside-both-mounts dot-dot spellings must 403/404 without leaking `package.json` content; and a junction (Windows) / dir-symlink (elsewhere) created inside `toolkit/viewer/` pointing at the repo root must be refused 403 by the realpath clause, with the fixture link created and removed by the check.
**Evidence (mutation test):** with the containment condition temporarily replaced by `if (false)`, the new probes fail exactly as designed — drive probes return 200 leaking `win.ini`, the junction probe returns 200 leaking `package.json` (`serve-fetch` mark false, exit 1); the pre-existing six probes alone would have stayed green under the old suite's claim. Serve.js cannot be mutated in the shipped tree — the mutation was reverted immediately (`git checkout`) and is not in any commit.

### WR-07: Zero-network scan is bypassable via protocol-relative URLs, spaced/aliased fetch, and dynamic imports

**Files modified:** `tools/check-viewer.js`
**Commit:** 34aa747 (with IN-04)
**Applied fix:** `scanViewerText` now also rejects websocket schemes (`ws:`/`wss:`), protocol-relative `src=`/`href=` and quoted `//host` literals, `WebSocket(`/`XMLHttpRequest` constructors, and DOM HTML sinks (IN-04). `fetchArgViolations` now matches `fetch\s*(?:\?\.)?\s*\(`, const-aliased fetch (`const f = fetch; f(url)`, `window.fetch` assignments), and resolves dynamic `import(`, `Worker(`, `importScripts(`, and `sendBeacon(` arguments under the same-origin relative rule (protocol-relative and schemed arguments fail; first-argument-only resolution for multi-arg calls). Self-check fixtures added and passing: protocol-relative script src, `wss://` fixture, spaced external fetch (detected), spaced same-origin fetch (passes), dynamic import of `//example.invalid/x.js` (detected), external `Worker` (detected), aliased external fetch (detected). Forbidden decode/TileJSON tokens remain fragment-assembled, so check-bake's `offline-scan` stays green (Pitfall 7).

### WR-08: Glyph generator writes are non-atomic — stale buckets deleted before in-place truncation writes

**Files modified:** `tools/build-glyph-subset.py`
**Commit:** edee433 (with WR-09, IN-03, IN-06)
**Applied fix:** Each bucket payload is staged as `<name>.pbf.tmp` in the glyph dir, flushed, fsynced, and `os.replace`d into place; stale `.pbf` files are deleted only after all replacements succeed; `coverage.json` is written the same staged way and lands last. Write-phase `OSError`s clean up staged temps and fail through the script's `ERROR:` contract. Verified by running the generator post-fix: same pin/font/54 codepoints/`0-255` range and byte-identical shipped `.pbf` + `coverage.json` outputs (only the `.py` differs).

### WR-09: Font selection picks the first *existing* candidate, never falls through on missing coverage

**Files modified:** `tools/build-glyph-subset.py`
**Commit:** edee433 (with WR-08, IN-03, IN-06)
**Applied fix:** `resolve_font(codepoints)` iterates all candidates, skipping absent files, unreadable cmaps, and failed `truetype` load probes, testing full cmap coverage per candidate and returning the first that covers; failure lists per-candidate reasons. The now-redundant post-selection cmap check in `main()` was removed.

### IN-01: Toggle/labels flipped before map load are ignored by the initial style (transient wrong paint)

**Files modified:** `toolkit/viewer/app.js`, `tools/check-viewer.js`
**Commit:** d87763a (with WR-05, IN-02)
**Applied fix:** Initial style now builds from the live variables — `currentMode === 'source' ? SOURCE_CASE : RAMP` and `visibility: currentLabels ? 'visible' : 'none'` — instead of the load-time constants. Status: fixed — requires human verification (first-frame paint is browser semantics; Phase 18 smoke).

### IN-02: Viewer width lookup bypasses the fallback for inherited property names (`__proto__`, `constructor`, …)

**Files modified:** `toolkit/viewer/app.js`, `tools/check-viewer.js`
**Commit:** d87763a (with WR-05, IN-01)
**Applied fix:** Width lookup now uses the exact guard from `toolkit/lib/geo/widths.js`: own-property check on `WIDTH_TABLE_VIEWER` with fallback to the `minor` entry.

### IN-03: Whitespace-only road names pass the label filter but are excluded from glyph enumeration

**Files modified:** `tools/check-viewer.js` (48329cf), `tools/build-glyph-subset.py` (edee433)
**Commit:** 48329cf + edee433
**Applied fix:** Took the UI-SPEC-literal option: enumeration in both the generator and the check now counts every `name !== ''` drivable road name (no trim skip), so the shipped set covers every codepoint present in any drivable name, exactly as locked. Verified safe against shipped artifacts: the active pin contains zero whitespace-only drivable names (427 named drivable), so the required set and shipped glyphs are unchanged and `glyph-coverage` stays green without regenerating.

### IN-04: Gate does not forbid DOM HTML sinks or pin the exact attribution markup (current code is safe)

**Files modified:** `tools/check-viewer.js`
**Commit:** 34aa747 (with WR-07)
**Applied fix:** `scanViewerText` rejects `innerHTML`, `outerHTML`, `insertAdjacentHTML`, and `document.write` in first-party files (with a self-check sink fixture that must be detected), and the attribution mark now asserts the exact static literal `customAttribution: '<a href="…copyright">© OpenStreetMap contributors (ODbL)</a>'` verbatim. Shipped `app.js`/`index.html` contain no sink tokens and pass.

### IN-05: Glyph-coverage check does not assert bucket-range membership or empty space bitmap

**Files modified:** `tools/check-viewer.js`
**Commit:** 48329cf (with IN-03 check side)
**Applied fix:** Each bucket filename is parsed as a numeric `start-end` range and every decoded glyph id is asserted inside it; the space glyph is asserted `bitmapLength === 0 && width === 0 && height === 0 && advance > 0`. Shipped buckets pass both assertions.

### IN-06: Glyph generator trusts the pin pointer and feature shape without validation

**Files modified:** `tools/build-glyph-subset.py`
**Commit:** edee433 (with WR-08, WR-09, IN-03)
**Applied fix:** Pin names must match the client rule (`^[\w.-]+$` via `re.fullmatch`, no `..`, no `/` or `\`) and the resolved features path must stay under the extract root (`os.path.commonpath` on realpaths, `ValueError` treated as escape). Feature enumeration fails through the `ERROR:` contract on non-dict features/properties (null properties are treated as an empty object).

### IN-07: `/__extract/` mount exposes the whole extract tree on the default all-interfaces bind

**Files modified:** `toolkit/lib/serve.js`, `tools/check-viewer.js`
**Commit:** 1eac1e7
**Applied fix:** The extract mount now serves only the two contracted shapes on the normalised relative path — `active.json` and `^[^/]+/features\.geojson$` — everything else in the extract tree 404s (stats, manifests, `COVERAGE.md`, `raw/` intermediates, bake working copies). Repo-wide search confirmed the only consumers are `app.js` (the two shapes) and `check-viewer.js`. The check asserts a real on-disk file (`<pin>/manifest.json`) 404s without leaking content. The viewer mount is unchanged.

## Skipped Issues

None — all 17 in-scope findings were fixed. No finding required changing a locked contract; the two places where behaviour changed to match the SPEC instead of the shipped code are WR-01 (legend visibility) and WR-03 (error state), both pinned by UI-SPEC copy/contract.

## Verification

All commands run on the merged `master` tree (authoritative; worktree runs matched except known gitignored-artifact/CRLF-checkout noise on byte-hash lanes — see Notes):

- `node tools/check-viewer.js` → **PASS** — `{"ok":true,"verdict":"PASS","checks":{"fresh-pin-parity":true,"vendor-pins":true,"serve-fetch":true,"style-expressions":true,"query-state":true,"zero-network-scan":true,"glyph-coverage":true,"attribution":true}}`
- `node tools/check-viewer.js --self-check` → **PASS** — `fresh-pin-parity-self-check`, `zero-network-scan-self-check` (incl. the new WR-07/IN-04 fixtures), `honesty-pct-self-check` all true.
- `node tools/check-bake-extract.js --final-pin` → **PASS** — all 24 marks true, including `offline-scan` (fragment-assembled tokens intact), `artifact-scan`, `features-sha256`, `tile-sha256-recompute`, `active-pointer`, `redecode-parity`.
- `npm run serve:contract` → **PASS** — verdict PASS, `ok:true`, all markers true except the pre-existing `worldsByteDistinct:false` warning (metro/ampang map files byte-identical in this build; verdict stays PASS with `errors:[]`); `sourceCheck` is **0/0** (`activeMapOccurrences:0`, `controlRouteOccurrences:0`, raw counts also 0) across existing plus new probes (45 requests).
- `npm run check:capture` → **PASS** — `checked 333 / matched 333`, `RESULT: unmutated`.
- Targeted probes (loopback `serve()` on main): CR-01 `%00` mount + build-root → 400/400 with follow-up 200 (server survives); WR-02 bare mount → 301 `Location=/__viewer/?mode=source` → 200; WR-06 drive-letter → 403 no leak; IN-07 manifest shape → 404 no leak.
- Syntax tier per fix: `node --check` clean for `serve.js`/`check-viewer.js`, `node --check` on a `.mjs` copy clean for `app.js`, `ast.parse` clean for `build-glyph-subset.py`, plus a full generator rerun producing byte-identical glyph artifacts.
- `15-REVIEW.md` unmodified (still the only untracked review file); `STATE.md`/`ROADMAP.md` untouched; no `--no-verify` used (commits went through `gsd-sdk query commit` on staged files).

## Notes

- **CR-01/WR-02 reproduction:** both were live-reproduced pre-fix against the shipped server (process kill at `serve.js:308` and `:363`; bare mount 200 in-place with no redirect) before any edit.
- **WR-06 mutation evidence is not committed:** the containment-disable mutation was applied only in the scratch worktree to prove the new probes bite, then reverted with `git checkout` before committing; shipped `serve.js` containment is intact (serve-contract `traversalRefused` green).
- **Worktree environment noise (not code):** the fresh worktree lacked gitignored `builds/`, `node_modules/`, `captures/` (junctioned in for gate runs, removed before worktree deletion) and its `autocrlf` checkout converted stored pin JSON line endings, which initially reddened only byte-hash lanes (`fresh-pin-parity` historical SHA in check-viewer, `tile-sha256-recompute`/`active-pointer` in check-bake — files this fix never touches). On the merged main tree both gates pass with the original LF pin bytes; no pin file is in the fix diff.
- **Logic findings** (WR-03, WR-04, WR-05, IN-01) are marked "requires human verification" above: syntax/static gates prove structure and tokens, but the browser event/camera semantics are only provable in a real browser, which the locked Phase 15 split defers to the Phase 18 GATE-03 smoke.

---

_Fixed: 2026-12-06T16:29:33Z_
_Fixer: OpenCode (gsd-code-fixer)_
_Iteration: 1_
