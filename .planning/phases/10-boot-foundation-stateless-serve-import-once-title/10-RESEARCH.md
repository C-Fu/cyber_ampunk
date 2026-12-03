# Phase 10 Research — Stateless Serve & Import-Once Title

**Researched:** 2026-12-03
**Scope:** Resolve CONTEXT D-11 (serve routing option a/b/c), D-05 (the "exactly one import" mechanic), D-08 (`?nointro` HUD reveal), and the bundle-hash pin question. All findings below are from the checkout at HEAD `a32abb2` (working tree).

---

## 1. How the bundle builds map URLs (decisive for D-11)

Bundle: `mods/ampang/overlay/assets/index-BF0aHqAk.js` (2,036,303 bytes). Grep counts on that file:

| Pattern | Count | Meaning |
|---|---|---|
| `"/maps/metro/"` (string literal) | 1 | default branch of the map-root constant |
| `"/maps/ampang/"` (string literal) | 1 | ampang branch of the map-root constant |
| ``/maps/${`` (template) | 0 | no dynamic/templated map root |
| `location.search` | 13 | all read at module-eval or inside handlers, none on a per-fetch path |

The single map-root constant (verbatim, byte ~2.0 MB region):

```js
const Rm=(typeof location!=="undefined"&&new URLSearchParams(location.search).get("map")==="ampang")?"/maps/ampang/":"/maps/metro/",cB=2,...
```

Every map asset is built by string-concatenating that **same constant**:

```js
async function zX({scene:r,renderer:e}){ ... const t=fetch(`${Rm}map.json`).then(...) ... new Nf().loadAsync(`${Rm}${Te.texture.url}`)
landuse:{ texture:i, url:`${Rm}${P.url}`, ... }
minimap: ore({ url:`${Rm}${p.map.minimap.url}`, ... })
```

Consequences:

1. **The bundle never requests `/maps/metro/*` when `?map=ampang` is on the *document* URL.** It requests `/maps/ampang/*` directly. The premise in the brief that "the bundle requests `/maps/metro/*` hardcoded" is true only for the `?map` **absent** case (the `=== "ampang" ? … : "/maps/metro/"` default).
2. The map root is **read exactly once at module-eval** from `location.search`. A `history.replaceState(null,'','?map=<w>&nointro')` performed *before* `import()` is therefore seen by the bundle — this validates D-05/D-06 and STATE's "Import-once edge cases" risk.
3. **No asset request carries a `?map=` query.** After the document loads with `?map=…`, the game's fetches (`map.json`, texture, landuse, minimap, kit, models) are query-less, absolute `/maps/...` or other-root URLs. Option (a) of D-11 ("substitute `/maps/<resolved>` when the `?map` query is present") therefore **cannot work for asset requests** — the query is not on them.
4. `Xi = {cityMode: kp.has("alley") ? "alley":"metro", intro: !kp.has("nointro"), ...}` — `?nointro` removes the bundle intro; selection is carried solely by `?map`.

### Why the old `activeMap` existed (and why it was broken)

`toolkit/lib/serve.js` kept a process-global `activeMap` that was mutated by (i) any request carrying `?map=` and (ii) the `/__map/<w>` control endpoint. That made the answer to "which map?" depend on *request history*, i.e. cross-tab/cross-world leakage (the "wrong content after reload" report). It is also **redundant** with finding 1: the browser already resolves the world itself via `Rm`; the server's job is only to map `/maps/<world>/` → files.

---

## 2. Chosen approach: **D-11 option (b)** — the build tree carries the routed worlds, serve is a plain static server

**Decision: `toolkit deploy` physically lays down `maps/` into the build; `toolkit serve` becomes a pure, stateless static file server.**

Rationale and mechanism:

- The deployed build must contain **one `maps/` tree per selectable world**; the title shell offers two cards in the same document, and each card navigates (no reload) to `?map=<world>`. Therefore the build must serve **both** `/maps/metro/*` and `/maps/ampang/*` from one directory. `toolkit deploy --map ampang` *renaming* `maps/ampang` → `maps/metro` (the literal reading of CONTEXT D-11(b)) would **hide the other world** and break the two-card selector — so we do **not** do a rename. We do the equivalent, stateless, non-destructive thing: **materialise a routed tree** at deploy time.
- Because the bundle composes `/maps/<world>/…` itself (§1 finding 1), a static server that reads the request path is already correct and deterministic: `GET /maps/ampang/map.json` → `<build>/maps/ampang/map.json`, always, every tab, no state. Cross-world leakage becomes structurally impossible.
- Unknown world strings never reach the disk lookup as a world: the server does **no** world parsing at all. Unknown worlds are rejected where the input exists — in the **title shell** (the loader refuses any `data-world`/`?map=` other than `metro`/`ampang` and renders an inline error). The server additionally whitelists `?map=` values **on the document request only** and answers `400 bad world` for `/?map=foo` (D-12). `/__map/` is removed → `404`.
- This keeps `toolkit serve` a **plain static server** (no redirect engine, no cookies, no per-boot pinning) — the minimal surface D-10 asks for, and exactly what Phase 11's BOOT-05 ("resolves the map from the request path only") will assert.

### What `toolkit deploy` must do

Today `deploy.js` copies `captures/live/` (which contains only `maps/metro/`) then overlays the mod (`mods/ampang/overlay/maps/{metro,ampang}`). The overlay already carries **both** worlds, so `builds/ampang` already has both trees. Phase 10 makes this a **contract, not a coincidence**:

- Add `toolkit deploy --map ampang` (CLI flag). It is **additive**: it validates that `maps/metro/` and `maps/ampang/` both exist in the produced build and records `"maps": { "metro": "maps/metro", "ampang": "maps/ampang", "default": "<map>" }` in a non-package file `<build>/mod-manifest.json` (deploy provenance). It does **not** delete `maps/<other>` — the selector needs both. `--map` is the build's *default world* intent, surfaced in the deploy JSON, not a routing override.

> **Deviation from CONTEXT D-11(b) wording, recorded deliberately:** CONTEXT suggested `--map ampang` "writes `maps/metro/` ← Ampang data". That literal rename breaks the two-card selector (both cards must resolve in one build). The stateless property that D-11 actually requires — *no process-global map state, resolved from the request path only* — is achieved instead by serving both route trees from disk and letting the bundle's `Rm` constant pick. This is flagged for the orchestrator; it is reversible (see Plan 10-01 summary) if the user insists on the literal rename.

### Rejected alternatives (for the record)

- **(a) serve-side substitution on `?map=`:** assets are query-less (§1 finding 3) → cannot resolve. Rejected.
- **A novel query-less mechanism (cookie / per-boot token):** introduces per-client server state or a second source of truth; a plain static server can never do it without mutating. Rejected.
- **`Referer`-based resolution:** browsers send `Referer: /?map=ampang` on same-origin subresource requests, which *would* work — but it is heuristic (privacy modes, `fetch` `referrerPolicy`, direct asset URLs) and would be a second, fragile truth. Rejected; the request path is the only truth.

---

## 3. The `?nointro` HUD reveal path (D-08) — static confirmation

Verbatim from the bundle (byte region after `tie`):

```js
async function d(){await u(),e.domElement.style.pointerEvents="auto",s()}
async function f(){Xi.intro?await h():await d()}
return{run:f,getRainGlassIntro:()=>a,isIntroActive:()=>l}
```

- `h()` = the intro branch: creates `tie(...)` (the world buttons with `data-world`) and only calls `s()` (reveal) **after** the player clicks ENTER.
- `d()` = the reveal-only branch (taken when `Xi.intro` is false, i.e. `?nointro`): `await u()` (opacity 1, loader finish) → `pointerEvents:"auto"` → `s()` (reveal HUD). It **never** constructs `tie` and **never** calls the `beforeReveal` story hook (`i()` → `story.playOpening`) that only the intro branch invokes.

Static conclusion: with `?nointro`, the HUD is revealed and the story opening is not triggered. **Still requires a runtime spike** (executor probe, Plan 10-03) because the `beforeReveal` wiring upstream of `iie(...)` is not fully inlined here. Fallback (D-08): if the probe shows the briefing still mounting, **accept** it post-boot (verify already dismisses `button.story-screen__go` in a loop) — do not spot-patch `tie()`.

---

## 4. The import-once mechanic (D-05) and the hashed entry name

- `overlay/index.html` currently has `<script type="module" crossorigin src="/assets/index-BF0aHqAk.js"></script>` in `<head>` → the bundle evaluates on every document load, including the title. It must be removed.
- There is **no** mod-declared hash today (`mods/ampang/mod.json` = `{name, version}`), and `captures/live/index.html` has the same hash literal. Creating a new mod config key would need `validate`/schema support → out of scope. **Decision:** the entry path is a single inline `data-entry="/assets/index-BF0aHqAk.js"` attribute on the shell's loader `<script>` (with a comment naming the pinned bundle + version marker `3.15.0`). `toolkit deploy` re-verifies that `data-entry` exists in the produced `index.html`, i.e. **deploy fails loudly if the referenced entry is missing** — this is the "don't break `toolkit deploy`" guard without a new config schema.
- The loader runs as a **classic** inline script (no `type="module"`), so `index.html` contains **no module script** before a pick (BOOT-01 is greppable: `Select-String '"type=module"'` → 0 matches pre-pick).
- On activate (click on `button.intro-button[data-world]` **or** keydown Enter/Space on the focused card, both handled once):

  1. validate `world ∈ {metro, ampang}` else inline error, return;
  2. `history.replaceState(null, '', '/?map=' + world + '&nointro')`;
  3. mark `state='loading'` (buttons disabled, `aria-busy`), keep the title in the DOM;
  4. create **one** `<script type="module">` whose textContent is `import(<JSON.stringify(entryUrl)>).catch(err => window.__ampunkBootFailed(err))` and append it to `<body>` (dynamic import inside a module script; a classic script cannot call `import()`). Guard with `if (document.getElementById('boot-module')) return;`.

  The printed `Xi` and `Rm` constants are frozen at module-eval from the now-replaced URL. The title element is never removed and no navigation occurs; the bundle appends its own DOM (`tie` never constructed because `?nointro`).
- Failure path: `window.__ampunkBootFailed` shows `#boot-error` (inline, `role="alert"`) with a `Retry` button that resets `state='idle'` and re-runs the same handler (same replaceState + one new module script); no silent blank screen (D-14).
- Why not an injected `import()` from the classic script? `import()` is a syntax error in classic scripts. Why not `eval`/`new Function`? CONTEXT D-05 excludes that mechanic; a `<script type="module">` element is the standard path and is inspectable in DevTools.

---

## 5. Test-surface facts (affect Plan 10-03/10-04)

- `toolkit/lib/verify.js` currently:
  - `page.goto('/')` → polls `button.intro-button[data-world="<mapName>"]` and `!b.disabled`, then clicks and waits for `waitForURL(/[?&]map=<w>\b/)`.
  - After the boot loop (`scenario === 'walk' | 'drive'`) it clicks `button.intro-button` again → with the new shell, the clicked card's button is gone from the document, so this **falls back to `page.keyboard.press('Enter')`** (already wrapped in try/catch). The `THROUGH THE GLASS` wait is a no-op when absent.
- **Harness defect that must be fixed for the phase gate:** `verify()` reads `expectedMapName` from `<dir>/maps/metro/map.json` when `--map-name` is omitted. In `builds/ampang`, **both** `maps/metro/map.json` and `maps/ampang/map.json` have `"name": "ampang"` (the overlay's `maps/metro` copy is Ampang data — captured metro content was already not present in `builds/ampang`). With `--map-name metro` the `mapNameMatches` marker therefore fails **today, before any Phase 10 change**. Plan 10-03 adds an explicit per-world check: `--map-name <w>` must match **both** the served path (`/maps/<w>/map.json`) and the name, and when `--map-name` is omitted the expected name is read from `maps/metro/map.json` only. The executor must then record the observed result honestly (`metro` scenario either passes or is documented as blocked by content identity — STATE open risk "Metro content identity" confirms this is a known divergence, **not** a Phase 10 regression).

---

## 6. Open risks carried into plans

- **Metro content identity** (STATE): `builds/ampang/maps/metro` is Ampang data. Gate wording for `--map-name metro` must not treat this as a shell/serve failure; Plan 10-03 documents the observed result and the Plan 10-04 final gate requires `--map-name ampang` PASS (both boot and drive) as the hard gate.
- **`?nointro` reveal** (§3) — spike required (D-08), fallback = accept briefing.
- **AudioContext** (D-09) — the card click is the user gesture; the module script is injected synchronously within the click task and evaluates `new AudioContext()`. The probe (Plan 10-03) records `AudioContext.state` after boot; if `suspended`, escalate (do not fake).
