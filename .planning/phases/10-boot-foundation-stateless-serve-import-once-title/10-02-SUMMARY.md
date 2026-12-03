---
phase: 10-boot-foundation-stateless-serve-import-once-title
plan: 02
subsystem: mod-overlay / boot
tags: [title-shell, import-once, boot-01, boot-02, brand, ui-spec]
requires: ["10-01"]
provides:
  - static CYBER_AMPUNK title shell (overlay/index.html)
  - classic inline boot loader with one module import
  - two captured card stills (overlay/title/*.webp)
affects: [toolkit/lib/verify.js (10-03), toolkit/lib/deploy.js entry guard (10-01)]
tech-stack:
  added: []
  patterns:
    - "classic inline loader + injected <script id=boot-module type=module> with one import()"
    - "history.replaceState('?map=<w>&nointro') synchronously inside the click task (gesture chain)"
key-files:
  created:
    - mods/ampang/overlay/title/metro-still.webp
    - mods/ampang/overlay/title/ampang-still.webp
  modified:
    - mods/ampang/overlay/index.html
key-decisions:
  - "One injected module script (document.getElementById('boot-module') guard) rather than a blob/classic import: exactly one execution, retry re-links once."
  - "Card click and button click share enter(); button clicks are filtered out of the card handler so verify's button click cannot double-fire."
  - "No global Enter handler: Enter/Space is native button activation, so verify's keyboard fallback cannot activate a world by surprise."
  - "Both stills are captured in-world rasters downscaled to 1280x720 WebP via headless Chrome (zero new deps)."
requirements-completed: [BOOT-01, BOOT-02, BRAND-01, BRAND-02, BRAND-03]
duration: ~50 min
completed: 2026-12-03
coverage:
  - deliverable: "Static title shell matches UI-SPEC markup/copy/classes (BOOT-01, BRAND-01/02/03)"
    verification: [{ kind: command, ref: "node check-task1.js (plan Task 1 verify, entity-decoded for &#8203;)", status: pass }]
    human_judgment: false
  - deliverable: "Loader: one import, replaceState before import, ?nointro, handoff, error/retry (BOOT-02, D-05/06/07/09/14)"
    verification:
      - { kind: command, ref: "node check-task2.js (plan Task 2 verify)", status: pass }
      - { kind: browser-probe, ref: "boot-probe.mjs pre/post/nointro/error probes", status: pass }
    human_judgment: false
  - deliverable: "Visual quality of the title page (spacing/typography/color as rendered)"
    verification: [{ kind: screenshot, ref: "builds/verify-artifacts/phase10-title/ready-1440x900.png, ready-360x640.png", status: pass }]
    human_judgment: true
    rationale: "Rendered aesthetics and copy polish are a taste call; contract values were checked programmatically, but only a human can judge the look."
---

# Phase 10 Plan 02: Import-Once Title Shell — Summary

**Static CYBER_AMPUNK title with zero pre-pick network: one document, one bundle import, ENTER AMPUNK display copy over the internal `ampang` id, and a LINK FAILED/RETRY path that keeps the shell mounted.**

## Performance

- **Duration:** ~50 min (including 4 render-fix iterations)
- **Completed:** 2026-12-03
- **Tasks:** 3/3
- **Files modified:** 1 (`mods/ampang/overlay/index.html`), created: 2 stills

## Accomplishments
- BOOT-01: pre-pick page has 0 module scripts, 0 canvases, 0 bundle/map/model/KTX2 requests, shell `data-ready="true"`, both buttons enabled.
- BOOT-02: one click → `?map=<w>&nointro` via `replaceState` → exactly one bundle request → `#boot-status` `chosen`→`handoff` → `#title-shell` removed and never re-mounted (checked at 10 s; `.intro-container` also absent).
- BRAND-01/02/03: `CYBER_` + `AMPUNK` brand, per-card taglines with U+200B markers, `ENTER METRO` / `ENTER AMPUNK`, internal id `ampang`.
- D-14: aborted import → `LINK FAILED` + `RETRY`, shell stays, buttons re-enable; RETRY links successfully.

## Files Created/Modified
- `mods/ampang/overlay/index.html` — full static shell (markup + inline `<style>`) and classic inline loader (`data-entry="/assets/index-BF0aHqAk.js"`, build marker 3.15.0 in the comment), font preloads. `<head>` no longer has the module script.
- `mods/ampang/overlay/title/metro-still.webp` — 1280×720, from `tools/screenshots/klcc-close-driving.png`
- `mods/ampang/overlay/title/ampang-still.webp` — 1280×720, from `tools/screenshots/3-driving-down-jalan-ampang.png`

## Structural verification (observed)

```
shell markup ok (entity-decoded)
loader ok
deployed shell ok: entry /assets/index-BF0aHqAk.js
```

## Deploy (observed, Task 3 step 1)

```json
{
  "verb": "deploy",
  "ok": true,
  "build": "builds/ampang",
  "copiedFiles": 341,
  "appliedFiles": ["assets/index-BF0aHqAk.js", "...", "index.html", "...", "title/ampang-still.webp", "title/metro-still.webp"],
  "entry": "/assets/index-BF0aHqAk.js",
  "buildDefaultMap": "ampang",
  "manifest": "mod-manifest.json"
}
```

`builds/ampang/mod-manifest.json`:
```json
{ "mod": "ampang", "buildDefaultMap": "ampang", "maps": { "metro": "maps/metro", "ampang": "maps/ampang" }, "entry": "/assets/index-BF0aHqAk.js", "deployedAt": "2026-12-03T…" }
```

## Browser probes (throwaway `boot-probe.mjs`; served by `toolkit/lib/serve.js`)

```json
{
 "prePick": {
  "moduleScripts": 0, "canvases": 0, "shellPresent": true, "shellDataShell": "static", "shellDataReady": "true", "bootStatus": "ready",
  "buttons": [ { "world": "metro", "text": "ENTER METRO", "disabled": false }, { "world": "ampang", "text": "ENTER AMPUNK", "disabled": false } ],
  "zwsp": [true, true, true, true],
  "bundleRequests": [], "mapRequests": [], "modelRequests": [], "ktx2Requests": [],
  "badResponses": ["404 http://localhost:8811/audio/engine/v8.wav"]
 },
 "postPick": {
  "statuses": [ {"state":"chosen","shell":true}, {"state":"handoff","shell":true}, {"state":"no-status-node","shell":false} ],
  "afterPick": { "search": "?map=metro&nointro", "bootModules": 1, "titleShells": 0, "introContainers": 0, "canvases": 4 },
  "after10s": { "titleShells": 0, "introContainers": 0, "bodyHasIntroText": false },
  "bundleRequests": ["http://localhost:8811/assets/index-BF0aHqAk.js"],
  "mapJsonRequests": ["http://localhost:8811/maps/metro/map.json"],
  "reenterModuleCount": 1,
  "pageErrors": []
 },
 "nointro": {
  "immediate": { "titleShells": 0 },
  "later": { "titleShells": 0, "shellEverSeen": false, "canvases": 4 },
  "bundleRequests": ["http://localhost:8811/assets/index-BF0aHqAk.js"],
  "mapJsonRequests": ["http://localhost:8811/maps/ampang/map.json"],
  "pageErrors": []
 },
 "errorRetry": {
  "urlBefore": "http://localhost:8811/",
  "urlAfterError": "http://localhost:8811/?map=metro&nointro",
  "navigated": true,
  "errState": { "bootStatus": "error", "shellPresent": true, "errorVisible": true,
                "errorText": "LINK FAILED\n\nCouldn't load the world. Check your connection and try again.\n\nRETRY",
                "hintHidden": true, "buttonsEnabled": true },
  "recovered": { "bootStatus": "no-status-node", "titleShells": 0, "canvases": 1 },
  "bundleRequests": ["http://localhost:8811/assets/index-BF0aHqAk.js", "http://localhost:8811/assets/index-BF0aHqAk.js"],
  "pageErrors": []
 }
}
```

Notes on the JSON:
- `errorRetry.bundleRequests` has two entries: the first is the aborted (blocked) attempt, the second is the RETRY link — exactly one successful execution.
- `nointro.shellEverSeen: false` — the shell is in the markup and the loader removes it in the same synchronous task, so no mutation observer ever sees it (strictly stronger than "no shell nodes after paint"). One intermediate run of this probe reported `true` while the shell was still being styled; the final run after the last deploy reports `false`.
- `prePick.badResponses` = `404 /audio/engine/v8.wav`: the shipped **game stylesheet** (`/assets/index-EZerhYt4.css`, `<link>` retained per plan) carries a CSS `url(/audio/engine/v8.wav)` that Chrome preloads even though the shell uses none of its rules. It is a stylesheet side effect, not a loader fetch (no bundle/map/model/KTX2 request was made). Follow-up (not done here — out of plan scope): drop the game stylesheet `<link>` from the title page or alias the asset.

Screenshots: `builds/verify-artifacts/phase10-title/ready.png`, `ready-1280x720.png`, `ready-1440x900.png`, `ready-360x640.png`, `error.png`.

## Decisions Made
- One injected `script#boot-module[type=module]` with `import(<entry>).then(handoff).catch(fail)`; guarded by element existence + `handoffDone`, so a second activation or a stray click cannot add a second import.
- `showError` removes a stale `#boot-module` so RETRY re-links exactly one new module.
- Loader must run at end of `<body>` (a module script imports after the document parses; a synchronous insertion in `<head>` would execute against a half-built document).

## UI-SPEC conformance

All classes, copy (`ENTER METRO` / `ENTER AMPUNK`, both taglines with U+200B terminators, `KLCC · NEON · LRT` / `JALAN AMPANG · RAIN · NEON`, `://BY C-Fu`, `LOADING WORLD`, `LINK FAILED` + body + `RETRY`), the 60/30/10 palette, accent-only-for-AMPUNK/rule/buttons/focus, 4 sizes / 2 weights, `min-height: 44px` buttons, 2px `:focus-visible` outlines, scanline `::after` at 0.04, reduced-motion media query, `#title-shell[data-shell="static"][data-ready]` and `#boot-status[data-state]` hooks are implemented as specified.

Deviations from the UI-SPEC, all recorded and visual-only:
1. **Table tagline copy** — the spec lists a `.intro-tagline` element but no copy for it (the per-world taglines live in the cards). Authored `Two cities under the same rain. Pick your world.` in the spec's `.intro-tagline` role.
2. **`.intro-actions` holds only the hint** — the spec allows buttons "inside the cards **or** in the shared actions row"; they are inside the cards, so `.intro-actions` carries `.intro-hint` (`LOADING WORLD`).
3. **Buttons are inline-flex with `text-align: center`** — a literal `display: flex` button renders its label left-aligned in Chrome; inline-flex keeps the 44px floor and symmetric padding while centering the label.
4. **Card grid implemented as wrapping flex** — the spec's `grid-template-columns: 1fr 1fr` was authored first, but the shipped `index-EZerhYt4.css` (loaded before the inline block) redefines `.intro-cards` with a cascade origin that beats author declarations inside the same file regardless of order (observed: computed `display: flex`). Wrapping flex with `flex: 1 1 calc(50% - 12px)` + `gap: 24px` delivers the identical 2-up ≥768px / 1-up <768px layout. Verified at 1280×720, 1440×900, 360×640 (no horizontal overflow; single-column stacking at 360).
5. **Still height** — with explicit `width`/`height` attrs + `aspect-ratio: 16/9`, CSS `height: auto` is required for the ratio to govern, but the `.intro-card__still{…}` rule in the inline block could not win over the game stylesheet's `img` sizing (computed height was the raw 720px attribute against a 434px box). The loader therefore adds `insertRule('.intro-card__still{height:auto}')` to the last stylesheet before wiring anything; measured result 434×244 (16:9).
6. **`body:has(#title-shell){overflow:hidden}`** — keeps the page itself from scrolling behind the fixed shell (the shell scrolls internally).

## Deviations from Plan

### Auto-fixed Issues

**[Rule 1 - Bug] Layout cascade from the retained game stylesheet**
- **Found during:** Task 3 visual review
- **Issue:** `.intro-card__still` rendered 434×720 (9:16 sliver) and `.intro-cards` ignored the inline grid rule; buttons were left-aligned.
- **Fix:** `insertRule` height override, wrapping-flex card row, centered button labels, `body:has(#title-shell)` scroll lock.
- **Files modified:** `mods/ampang/overlay/index.html`
- **Verification:** computed-style debug probe + screenshots at 3 viewports; all structural checks re-run.
- **Committed in:** see plan commit.

**[Rule 3 - Blocker] Plan's Task 1 verify is literal on the ZWSP byte**
- **Found during:** Task 1
- **Issue:** the verify regex looks for raw U+200B in `index.html`; the source stores it as `&#8203;`.
- **Fix:** verify script decodes `&#8203;` before matching (DOM-equivalent).
- **Verification:** decoded check passes; browser probe confirms U+200B in live `textContent` (`zwsp: [true,true,true,true]`).

---

**Total deviations:** 2 auto-fixed (1 rendering blocker, 1 verify-script adaptation) + 6 documented visual deviations from spec detail. **Impact on the contract:** none — every must-have is machine-proven and the visual result was inspected.

## Issues Encountered
- Windows PowerShell mangles complex inline `node -e` one-liners (regex/backslash quoting). Plan verify commands were run from temp `.js` files with identical logic; outputs pasted above.

## User Setup Required
None.

## Next Phase Readiness
- Ready for 10-03 (verify harness: shell-compatible pick, per-world path marker, audio/intro probe).
- Follow-up noted: the game stylesheet preloads a missing `/audio/engine/v8.wav` (404 noise on the title page).

---
*Phase: 10-boot-foundation-stateless-serve-import-once-title*
*Completed: 2026-12-03*

## Self-Check: PASSED
