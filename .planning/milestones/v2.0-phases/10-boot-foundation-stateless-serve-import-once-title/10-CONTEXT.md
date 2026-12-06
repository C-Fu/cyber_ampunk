# Phase 10: Boot Foundation — Stateless Serve & Import-Once Title - Context

**Gathered:** 2026-12-03
**Status:** Ready for planning
**Discuss mode:** interactive (3 batches × 4 questions, 12 areas answered by the user)

<domain>
## Phase Boundary

The deliverable: a **static CYBER_AMPUNK title shell** rendered from `mods/ampang/overlay/index.html` before any 3D/audio/map work, where choosing a world is a single document load that imports the (already hashed) bundle **exactly once** with `?map=<world>&nointro`, and a **stateless, request-path-only** `toolkit serve` router. Ampang button reads `ENTER AMPUNK` while the internal id stays `ampang`.

Out of scope: the automated boot/selection contract tests (Phase 11 — VER-01/02/05, BOOT-04/05 observability), landmark authoring (Phase 12), density/motion (Phase 13).

</domain>

<decisions>
## Implementation Decisions

### Static title shell (BOOT-01, BRAND-01/02/03)
- **D-01:** Static title lives **in the mod overlay**: `mods/ampang/overlay/index.html` carries the entire `CYBER_AMPUNK` shell (brand, per-card tagline, two world cards, `ENTER METRO` / `ENTER AMPUNK`) with no external 3D/asset fetches. `toolkit deploy` already copies overlay files over the build — no new deploy path.
- **D-02:** **One tagline per world card**: `Metro — rain-soaked neon megacity` and `Ampang — KLCC skyline under the same rain` (wording adjustable at plan-time but must name each world's cyberpunk KL/metro framing). The brand line stays single: `CYBER_AMPUNK`.
- **D-03:** **Cyberpunk editorial style**: brand in the game's own fonts (Orbitron/Gloock woff2 already in `captures/live/fonts/`), neon rule + scanline treatment, two cards each with a **captured city still** thumbnail (raster `.webp`/`.png` from captures — no KTX2/WebGPU), keyboard: Tab/arrow focus + Enter = focused world.
- **D-04:** The Ampang card button reads exactly `ENTER AMPUNK`; the internal world id everywhere (URLs, `/maps/ampang/`, `data-world="ampang"`, tests) stays `ampang` (BRAND-02).

### Import-once boot (BOOT-02, BOOT-04-adjacent)
- **D-05:** Move the module import **out of `<head>`** into a tiny **classic inline loader** in `overlay/index.html`. Before a pick the page contains no `<script type="module" src="/assets/index-*.js">`. On ENTER, the loader calls `history.replaceState(null,'','?map=<w>&nointro')` and then starts **one** module import of the hashed entry (`import('/assets/index-<hash>.js')` via an injected `type=module` script or a classic `new Function`-free bootstrap — planner picks the exact mechanic, but it must be exactly one execution and the title must never re-mount).
- **D-06:** **Both cards always use explicit `?map=`**: ENTER METRO → `/?map=metro&nointro`, ENTER AMPUNK → `/?map=ampang&nointro`. No "default world = root" concept.
- **D-07:** **`?nointro` skips the shell entirely** (render nothing, boot straight into the URL's world). This matches BOOT-04 and keeps Phase 11 tests fast. Note: the bundle's own `?nointro` already bypasses its intro (discovered in code: `intro:!kp.has("nointro")` → `iie.run` takes the reveal-only branch, HUD is revealed and `story.playOpening` is not run). The bundle intro (`tie()`) is never shown in this flow; the static shell handles the "choose a world" UX.
- **D-08:** **HUD reveal**: rely on the bundle's `?nointro` reveal-only path (`iie.d()` → `revealAppUi()`; no bundle intro, no story briefing trigger). Phase 10 must **spike-prove** during execute that the HUD appears and the story opening does not re-trigger, and record the finding (STATE.md open risk). If the spike fails, the fallback is a post-boot accept of the story briefing; do not spot-patch `tie()` in this phase.
- **D-09:** **AudioContext unlock (BOOT-06)**: serve/build serves the **first document from the same origin as the bundle** (no cross-origin hop); the click handler is the user-gesture that owns the subsequent `import()` and bundle module-eval — the bundle's own `new AudioContext()` at module-eval lands inside an active gesture chain, so the engine audio works on the first drive. This is the **serve-level no-op** interpretation — no invented extra AudioContext, no silent-buffer hack. Phase 10 must verify with `toolkit verify --scenario drive` (or its successor) that the engine actually plays; if not, escalate rather than disguise.

### Stateless serve (BOOT-03, BOOT-05)
- **D-10:** Remove the `/__map/<w>` mutation endpoint **entirely** — unknown path → 404 (or a read-only echo of the request's resolved map if needed by tests; prefer 404 to keep the surface minimal). No `activeMap` local; every request resolves its world from the request path only.
- **D-11:** Routing rules: `/maps/metro/*` is served from `/maps/<resolved>/*` when the request carries `?map=<resolved>` (or the referrer's map) inside a single page-boot; after boot, the game always asks for `/maps/metro/*` (hardcoded), so the server resolves from `?map=` on the navigation request and, for asset requests without a query, must be map-pinned per-boot. The planner must resolve this in the contract: options (a) every asset request is served with `/maps/<resolved>` substitution when the `?map` query is present, (b) a novel query-less mechanism that is still stateless (e.g. the build tree physically stores the active map at `/maps/metro/` for the *active* deployment, e.g. `toolkit deploy --map ampang` rewrites the deployed folder instead of routing at serve time), or (c) another stateless mechanism. **No process-global variable.** The scout noted this is the actual reason the old `/__map/` existed; the user accepted "Remove `/__map/`", so the planner must not reintroduce it.
- **D-12:** Any other world string (`?map=foo`) → 400 / rejected (BOOT-05). `metro` and `ampang` remain the only accepted worlds.

### Legacy + failure
- **D-13:** `tools/serve.mjs` **delegates to toolkit serve** (thin shim that prints a deprecation notice and starts `toolkit serve <captures/live>`), or is deleted — planner picks one; there must be a single source of truth for routing.
- **D-14:** If the bundle import fails after the pick, the title shell stays mounted and shows an inline error + Retry (relink). No silent blank screen.

### Clarity note
- **D-15:** `ENTER AMPUNK` labelling; the world cards use the captured still imagery; the card layout is a designer decision left to implementation (the user accepted "Cyberpunk editorial" as a direction, not a pixel spec).

### Amendments (post-planning, user-confirmed 2026-12-03)
- **D-16 (amends D-11):** **Record-both-worlds** is the accepted interpretation. Research (`10-RESEARCH.md` §1) shows the bundle reads `?map=` once at module-eval into the constant `Rm` and requests `/maps/metro/*` or `/maps/ampang/*` directly (no `?map` on asset fetches). Therefore `toolkit serve` becomes a **plain static file server** resolving only the request path (drop `activeMap`, `/__map/` → 404, `?map=` whitelist on the document request only → 400 for others). `toolkit deploy --map <w>` is **additive**: it validates both `maps/metro/` and `maps/ampang/` exist in the build and records `maps` + `default` in `<build>/mod-manifest.json`; it does **not** rename/delete either tree (both cards must resolve in one build). Reversibility: reversible — deploy flags and a manifest file.
- **D-17 (metro identity deferral):** Phase 10's hard gate is `toolkit verify --scenario boot|drive --map-name ampang`. `--map-name metro` is expected to fail today because `builds/ampang/maps/metro/map.json` declares Ampang data; this is a **known content-identity divergence owned by Phase 11**, recorded in the Phase 10 summary, and **not** a Phase 10 regression. Do not restore metro content in Phase 10.
- **D-18 (entry pin):** the hashed bundle path lives as a single inline `data-entry="/assets/index-BF0aHqAk.js"` attribute on the shell's loader `script` (no new mod-config schema); `toolkit deploy` fails loudly if that entry file is missing from the build.

### Claude's Discretion
- Exact HTML/CSS of the shell (grid, scanlines, focus rings), the precisely chosen still images, wording polish of taglines (must still reflect each world), the exact mechanic of the "one import()" (inline classic script + injected module element vs blob-free dynamic import), the serve resolution mechanism (D-11 option), error-message copy.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Requirements & roadmap
- `.planning/REQUIREMENTS.md` §Boot, §Brand — BOOT-01/02/03/06, BRAND-01/02/03 full acceptance wording
- `.planning/ROADMAP.md` §Phase 10 — success criteria 1–5
- `.planning/STATE.md` — locked decisions, open risks (`?nointro` side effects, metro `"name":"metro"` identity, `history.replaceState` before import)

### Existing code (must be read by planner)
- `toolkit/lib/serve.js` — current router with `activeMap` + `/__map/` mutation
- `toolkit/lib/deploy.js` — overlay copy; decides "build carries the routed tree" if D-11 option (b)
- `toolkit/lib/verify.js` — the world-pick scenario (clicks `button.intro-button[data-world="<w>"]`) — Phase 11 will widen it; Phase 10 must keep it working
- `toolkit/index.js` — verb registration (extend for any new verb / no verb needed)
- `tools/serve.mjs` — legacy server (D-13)
- `mods/ampang/overlay/assets/index-BF0aHqAk.js` — current bundle patched intro (`tie()` with `data-world` buttons; `?nointro` → `iie.run` → reveal-only `d()`; `Xi = {cityMode, intro, …}` at module-eval)
- `mods/ampang/overlay/index.html` — flat captured HTML; no visible markup; module `<script>` in `<head>`
- `captures/live/fonts/` — Orbitron / Gloock woff2 for the shell typography

### Project docs
- `.planning/PROJECT.md` — core value + constraints
- `.planning/codebase/CONCERNS.md` — C2 (minified code), C5 (hashed names pinned)

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `toolkit deploy <mod> <build>` already copies `overlay/` on top of `captures/live/` — the shell lives there and needs no new deploy path.
- `toolkit verify --scenario boot|walk|drive --map-name` runs a fresh-profile Chrome and clicks `button.intro-button[data-world="<w>"]` — after Phase 10, those buttons live in the static shell as well, so verify keeps working, provided the shell renders and the loader sets `?map` before importing.
- `captured` fonts (`Orbitron`, `Gloock`, `Phosphor`) and sound (`engine.mp3`) are already on the build.
- `cyber_ampunk_banner.webp` in the overlay is a usable captured raster still.

### Established Patterns
- Python- or Node-driven minified-bundle spot-patches must be documented in the plan (the overlay file is the *only* place a bundle edit is allowed; hashed names are pinned).
- `?nointro` in the bundle already: `intro:!kp.has("nointro")` — no code change required on the intro-mount side for the shell.
- The old `activeMap` pattern is *stateful* and explicitly condemned in the roadmap. Its replacement must resolve per request.
- `serve` emits exactly one startup JSON object to stdout and never logs there.

### Integration Points
- `mods/ampang/overlay/index.html` — the new static shell + classic loader
- `mods/ampang/overlay/assets/` — optional stills/fonts links
- `toolkit/lib/serve.js` — remove `/__map/`, resolve world from request path only
- `toolkit/lib/verify.js` — the world-pick click must be compatible with the new shell
- `tools/serve.mjs` — delegate or delete
- `builds/ampang/` — redeploy target

</code_context>

<specifics>
## Specific Ideas

- The shell's brand uses `CYBER_` + `AMPUNK` in two weights exactly like the in-game intro brand, so the static title feels native rather than bolted on.
- Each card: captured still + world name + tagline + a row of micro-details (e.g. "KLCC · Neon · LRT" / "Jalan Ampang · Rain · Neon").
- Keyboard: Enter activates the focused card; a click on a card uses the same handler (so `page.locator('button.intro-button[data-world=...]').click()` from `toolkit verify` still works).
- No "LOADING WORLD" screenshots required — Phase 11 will assert the shell; Phase 10 only needs `toolkit verify --scenario boot` to pass on both worlds after the shell change.

</specifics>

<deferred>
## Deferred Ideas

- **Automated title-first & selection contract tests** — Phase 11 (VER-01/02/05, BOOT-04/05 lock-in).
- **Landmark assets** — Phase 12.
- **Density / moving trains / budget** — Phase 13.
- **Poster-grade title animation** (parallax rain on the still, letter stagger) — nice-to-have; defer unless the static shell feels flat.

</deferred>

---

*Phase: 10-Boot-Foundation*
*Context gathered: 2026-12-03*
