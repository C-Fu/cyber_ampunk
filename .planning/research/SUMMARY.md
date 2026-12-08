# Project Research Summary

**Project:** Threejs-Punk Ampang
**Milestone:** v2.2 Creation Tool UI
**Domain:** Modding toolkit / local dev UI for a captured WebGPU game (offline OSM → game world pipeline)
**Researched:** 2026-12-09
**Confidence:** HIGH for the plan (repo facts, MapLibre API, job mechanics); MEDIUM for operational unknowns (Nominatim Referer acceptance, osmium/PBF cost, custom-size envelope)

Detailed research: [STACK.md](./STACK.md) · [FEATURES.md](./FEATURES.md) · [ARCHITECTURE.md](./ARCHITECTURE.md) · [PITFALLS.md](./PITFALLS.md)

## Executive Summary

v2.2 turns the parameterized Putrajaya pipeline into a usable creation tool: a `/__viewer/create.html` page where the user finds a place (Nominatim search, map click/drag bbox, raw lat/lon), sizes the world (800×800 / 2400×2000 presets or custom W×H), watches a validated `/__jobs` pipeline bake and generate it with stage-level progress, reads a census summary, previews the pin in the viewer, and deploys it into the game with one click. Experts build this kind of local tool as a thin extension of the existing plain `node:http` server plus static ES modules served from source — no framework, no bundler, no new npm dependency. All four research files agree: **zero new packages**; `node:http` + vendored MapLibre 6.21.0 + Nominatim + `child_process.spawn` + `crypto.randomUUID` cover the whole milestone.

The recommended shape is: a **dev-only control plane** (`serve --jobs`, off by default) whose job registry never participates in path→file mapping; a **creation root** (`mods/creation/`) that keeps every write away from the locked Putrajaya extract pointer and world tree; a **reused world id** (`putrajaya_test`) deployed into a separate build dir (`builds/creation`) via a `--from-world` override; and a **`?pin=` parameter** for viewer auto-open that leaves `active.json` untouched. The create page calls Nominatim browser-direct under strict policy compliance (explicit submit, ≥1.1 s serialized queue, cache, no autocomplete, attribution) with a recorded one-function seam to a `/__geocode` proxy if the localhost Referer is ever rejected.

The dominant risks are not UI risks: they are **mutating a locked artifact** (any new active pin or build write breaks `check:viewer`, `check:parity`, `check:putrajaya-world`), **an exec endpoint on localhost** (CSRF/DNS rebinding, argv injection, path traversal), **orphaned process trees on Windows** (osmium is a grandchild of the bake), and **a world that deploys but cannot boot**. Each has a concrete mitigation in the research, and each maps to a negative fixture in the new checks rather than to a promise.

## Key Findings

### Recommended Stack

Zero new npm dependencies. Extend the existing `toolkit/lib/serve.js` (`node:http`) with `/__jobs` routes; reuse the vendored, SHA-pinned `maplibre-gl.mjs` 6.21.0 for the pick surface; use `node:child_process.spawn` with fixed argv arrays to run the existing `toolkit/index.js` verbs; use `node:crypto.randomUUID` for job ids; hand-rolled validators (the existing `zod ^4.6.7` is available but not needed); `playwright-core ^1.65.1` (existing dev dep) only if a browser check is wanted. Nominatim is a free public service (ODbL, CORS-enabled, no key) pinned behind a single switchable endpoint constant.

**Core technologies:**
- `node:http` (existing serve.js): serves the create page and hosts the dev job endpoints — the project server already handles URL decode/normalise and the `/__viewer/` + `/__extract/` mounts
- vendored `maplibre-gl` 6.21.0: map surface, markers, rectangle GeoJSON layers, `unproject`/`fitBounds` — exports verified token-by-token in the vendored ESM
- Nominatim (`nominatim.openstreetmap.org`): place-name search only — CORS measured `access-control-allow-origin: *`; usage policy is the binding constraint
- `node:child_process` + fixed argv: runs bake / generate / deploy as child processes so the server can answer status polls while a multi-minute bake runs

**Explicitly not added:** Express/Fastify/Hono, React/Vue/Svelte/Vite/esbuild, any draw plugin, `ws`/SSE, a job-queue library, keyed geocoder SDKs, `node-fetch`/axios, Electron/Tauri, a tile basemap, or a test framework.

### Expected Features

**Must have (table stakes):**
- Manual place search with explicit submit, 1 rps serialized queue, cache, attribution, cooldown/empty/error states — the only policy-compliant interaction
- Disambiguated result list (`display_name`, type) and click-to-center with clamped `fitBounds`; result bbox used only for camera fit, never as world extent
- Raw lat/lon inputs as the always-available fallback
- Pick-mode drag rectangle, click-to-recenter (pixel threshold), clear, live **effective** rect preview, W×H metres + center readout, flat north-up map (pitch 0, bearing 0)
- Presets 800×800 and 2400×2000 + validated custom integer W×H, two-way binding between rect and inputs
- Validated job endpoints with closed schema, fixed argv templates, server-derived output paths, repo containment, one job at a time
- Out-of-process runner with stage progress (stage, elapsed, log tail), surviving page reload
- Census summary with a prominent, honest height-fallback share and spawn summary
- Auto-open viewer on the new pin; explicit one-click deploy to a non-gate build + launch hint
- Checks: create-page scan (one host), job validation negatives, progress evidence; one fresh-location E2E boot + drive; the existing gate stays green

**Should have (competitive):** cancel a running job via real tree-kill; per-stage durations; hover-highlight of a result's bbox; recent searches from the cache; drawn-vs-effective rectangle; warnings block from the generator report.

**Defer (v2.2.x / v3+):** resizable handles (Terra Draw select), persisted job history, runtime browser network smoke, polygon picking, fourth-world registration, shareable world links.

### Architecture Approach

Two new surfaces, both additive: (1) `toolkit/lib/jobs.js` (registry, validation, spawn, progress, cancel, cleanup; exports `createJobManager({spawn})` for test seams) plus a shared `toolkit/lib/proc.js` for `killTree`; (2) `toolkit/viewer/create.html` + `create.js` served by the existing `/__viewer/` mount with zero mount changes. The `/__jobs` branch is inserted in `serve.js` **after the mount loop and before document classification** (extensionless paths would otherwise be treated as documents and 404 through the `?map=` whitelist). Jobs spawn `process.execPath` with frozen per-stage argv; `--out` is always server-derived under `mods/creation/`.

**Major components:**
1. `toolkit/lib/jobs.js` — route handling, closed-schema validation, ring-buffer progress, cancel/cleanup, one-running-job serialization
2. `toolkit/viewer/create.js` + `create.html` — MapLibre pick map (blank style + graticule), draw-bbox, presets/custom size, Nominatim client, job POST/poll, census panel, deploy button, launch hint
3. `serve.js` mount extension — a parameterized `/__extract/` fallback to the creation root while `active.json` always resolves from the primary Putrajaya root
4. `toolkit/lib/deploy.js` + `toolkit/index.js` — `opts.genTree` override and a `--from-world` value flag (default path byte-identical)
5. `tools/check-create-ui.js`, `tools/check-jobs.js`, `tools/check-creation-e2e.js` — the milestone's checks

### Critical Pitfalls

1. **Mutating the Putrajaya pointers for convenience** (bake into the gated extract, flip `active.json`, deploy into `builds/putrajaya_test`) — `check:viewer`, `check:parity` and `check:putrajaya-world` fail immediately and stay red after a crash. Avoid: creation root + `?pin=` + separate build dir; assert Putrajaya hashes byte-identical before/after the E2E.
2. **Request values reaching argv or paths** (shell strings, forwarded flags, client-supplied `out`) — flag injection, traversal, clobbering shipped worlds. Avoid: frozen argv templates, typed re-serialization, server-derived paths, realpath containment under the creation root, protected-set denylist.
3. **Treating localhost as a security boundary** (no Host/Origin checks) — CSRF and DNS rebinding can execute bakes and deploys. Avoid: loopback-only bind (fail closed), Host allowlist, Origin check, JSON content-type, remoteAddress loopback, no CORS headers on `/__jobs`.
4. **Orphaned child/grandchild processes** (server exit or cancel) — `child.kill()` leaves `osmium` alive holding locks on Windows. Avoid: `killTree` from the shared `proc.js` on close/SIGINT/SIGTERM/cancel; settle `cancelled` only after the child's `close`; assert `tasklist` clean in the check.
5. **Fake progress** (regexing stderr prose or partial stdout, percent bars from elapsed time) — a wording change freezes the UI; a bar that lies destroys trust. Avoid: stage boundaries from child lifecycle, stdout parsed only on `close` with `ok` required, stderr as display-only ring buffer.
6. **Check-scan interactions** (create.js swept into `check-viewer`'s zero-network scope; forbidden literals in new `toolkit/lib` / `check-*` files; `activeMap`/`/__map/` in serve.js) — keep the viewer scan set exactly `app.js` + `index.html`, assemble forbidden tokens from fragments, and run `check:bake` / `serve:contract` early.

## Reconciled Decisions (Cross-Research Disagreements)

The four research files disagreed in seven places. These are the decisions for v2.2:

1. **Nominatim access: browser-direct** (STACK/ARCHITECTURE/FEATURES) **over a `/__geocode` proxy.** The create page fetches `nominatim.openstreetmap.org` directly (CORS measured 2026-12-09), policy-compliant: explicit submit only (Enter/button, never keystroke), serialized ≥1.1 s queue with one in-flight request, memory + sessionStorage cache of normalized queries, no autocomplete, `email` parameter where possible, visible "© OpenStreetMap contributors (ODbL)" attribution. Keep the endpoint behind **one function** with a recorded seam to a server proxy if the localhost Referer is rejected in practice. The create-page check allows exactly `nominatim.openstreetmap.org` plus the ODbL attribution URL (`openstreetmap.org/copyright`), scanning every fetch argument the way `check-viewer` does.
2. **Extract/preview root: ARCHITECTURE Option A** (mount fallback to a creation extract root) **over Option B** (writing the new pin into the existing `/__extract/` root). The Putrajaya active pointer and hard-locked gate hashes must never move; `/__extract/` becomes an ordered root list (primary Putrajaya first, creation second, per-root containment) with `active.json` always resolving from the primary root. Option B is rejected because it accumulates preview pins in the shipped extract and needs a new `--no-activate` flag or a copy step.
3. **Deploy target & world id: reuse `putrajaya_test` in a separate build dir** (`builds/creation`) via a `--from-world` override of `deployThreeWorld`'s hard-coded genTree (`deploy.js:347`). Registering a fourth world is **out of scope** and recorded: it needs another guarded `Rm` routing splice, a title-shell card, `worlds.js`, the serve whitelist and check updates. `builds/putrajaya_test`, the active pin and `WORLDS` stay untouched; the title still says PUTRAJAYA_TEST (accepted limitation). Launch hint: `node toolkit/index.js serve builds/creation --host 127.0.0.1 --port 8766` → `http://127.0.0.1:8766/?map=putrajaya_test&nointro`.
4. **Auto-open viewer: `?pin=` parameter on `app.js`** over flipping `active.json`. Flipping the pointer breaks `check:viewer` (fresh-pin parity, historical counts), `check:parity` and `check:bake --final-pin`. The `?pin=` patch is check-compatible if it reuses the existing pin regex and `..` rejection, keeps the `/__extract/${pin}/features.geojson` template, and keeps both fetches (count ≥ 2); add a `?pin=../x` negative fixture and re-run (never weaken) `check:viewer`.
5. **Job registry: a dev-only control plane, not a violation of the stateless contract.** Reconcile honestly: the v2.0 contract forbids request-history-dependent *world selection*, not all memory. `--jobs` is off by default (like `--probe`), loopback-only, and the registry is never consulted by the static path→file branch. Prove it with serve-contract probes: with jobs off, `POST /__jobs` → 404 and the document/asset matrix is byte-identical; with jobs on, the existing responses are unchanged. **Record the caveat** in `serve.js`'s header and the PROJECT.md decision log rather than claiming "still stateless".
6. **Cancel: included.** `killTree` already exists in `verify.js` (taskkill /T /F on Windows, SIGKILL elsewhere) and `osmium` is a grandchild of the bake on Windows, so orphaned processes are a recorded critical pitfall. Move `killTree` into `toolkit/lib/proc.js`, keep verify's export, mark the job `cancelling` immediately and `cancelled` only after `close`, and assert no `osmium` remains.
7. **Custom size bounds: 400–4000 m per side**, with the square-texture-bounds consequence noted: `generate-world` uses `span = max(W,H)` for the landuse/minimap texture domain, so texture cost scales with `max(W,H)²`, not area. Only 800×800 and 2400×2000 are measured; add an aspect-ratio/span guard and show both rectangles in the preview. The generator's own `spawn`/`graph`/`clip` failures remain the fail-closed backstop.

Minor unresolved detail: the world-name regex differs across sources (`{1,31}` vs `{2,31}`); since v2.2 only uses `putrajaya_test` with `WORLDS_SET` membership, finalize the exact grammar (plus reserved Windows device names) in the phase.

## Implications for Roadmap

Suggested phase structure (4 phases; the milestone's own bullets, ordered by dependency):

### Phase 1: Job server foundation + creation root
**Rationale:** The riskiest security surface and the thing everything else posts to; independent of the UI and provable offline. Mirrors ARCHITECTURE §14 step 1.
**Delivers:** `--jobs` flag with loopback fail-closed; `toolkit/lib/jobs.js` (closed-schema validation, frozen argv, spawn, stage progress, log-tail ring, cancel, cleanup); `toolkit/lib/proc.js`; `mods/creation/` layout; the parameterized `/__extract/` mount fallback; serve-contract probes; `tools/check-jobs.js` with injected `spawn` + real-HTTP negatives + a generate-only happy path.
**Addresses:** job endpoints, progress, cancellation, serialization features.
**Avoids:** A1–A5, B1–B2, C1–C4, D1–D3, I3, J1–J2.

### Phase 2: Create page + location input
**Rationale:** Developable against the existing Putrajaya pin before any job exists; the MapLibre APIs are already verified in the vendored build. Can run in parallel with Phase 1.
**Delivers:** `create.html`/`create.js`; blank MapLibre style + graticule + scale; pick-mode drag, click-recenter, clear; presets + custom W×H (400–4000); lat/lon inputs; metres↔degrees mirror deep-equal to `toolkit/lib/geo/project.js`; Nominatim search (explicit submit, ≥1.1 s queue, cache, attribution, error states); `tools/check-create-ui.js` with a one-host allowlist + negative fixtures and an assertion that the viewer scan set is still two files.
**Addresses:** location input, bbox preview, presets/custom size.
**Avoids:** E1–E2, F1–F6, I1.

### Phase 3: Handoff & deploy
**Rationale:** Needs a generated world; wires the pieces together and is where the locked-artifact risk concentrates.
**Delivers:** create → `/__jobs` → poll wiring; stage UI + log tail + reload reattach; census panel with honest fallback share; `?pin=` viewer auto-open (+ `check:viewer` re-run and traversal negative); `deploy --from-world` into `builds/creation` + launch hint; `check-putrajaya-world`/`check:parity` green afterwards.
**Addresses:** census summary, auto-open, one-click deploy.
**Avoids:** G1–G4, H1–H3, C3.

### Phase 4: E2E proof + gate integration
**Rationale:** The milestone's acceptance criterion; must be last and is the only network-dependent step.
**Delivers:** one fresh location through bake → generate → census → deploy → boot + drive (`verify --scenario boot` / `drive --map-name putrajaya_test` on the scratch build); Putrajaya `active.json`/world hashes byte-identical; `check:viewer`, `check:putrajaya-world`, `check:parity` re-run; `check/create-ui` and `check/jobs` added as gate rows with `expectJson`; evidence JSON + screenshots.
**Addresses:** E2E acceptance, progress + e2e evidence, gate integration.
**Avoids:** I4, J3, and proves G3/H3 in practice.

### Phase Ordering Rationale

- Job endpoints first: the security surface and the contract (stages, validation, cancel) that the UI consumes; ARCHITECTURE and PITFALLS both rank it P2/P1-foundation.
- Create page second: no dependency on jobs, can proceed in parallel, and its map/maths pieces are the most independently testable.
- Handoff third: deploy and auto-open both require a generated world and both touch locked artifacts, so they are reviewed together.
- E2E last: it exercises everything and is the only phase requiring the network (bake's osmium/PBF leg); keeping it in-phase preserves the offline gate.

### Research Flags

Phases likely needing deeper research during planning:
- **Phase 4:** operational unknowns only — whether `osmium` is installed/resolvable (`.cmd` shim vs `.exe`) and the PBF download cost for a fresh location. A short spike during planning is warranted if the first bake is slow; cache the PBF under `mods/creation/cache/`.
- **Phase 2:** the blank-canvas UX (no basemap) is a design question, not a research gap; sketch in discuss-phase if the graticule + scale + search jump feels insufficient.

Phases with standard patterns (skip research-phase):
- **Phase 1:** the serve integration point, validation rules and job mechanics are fully specified in ARCHITECTURE/PITFALLS with file:line citations.
- **Phase 3:** deploy override and `?pin=` patch shapes are already specified; the only proof needed is running the existing checks.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | Repo facts verified; MapLibre API verified in the vendored source; Nominatim operational behaviour MEDIUM (Referer acceptance unverified) |
| Features | MEDIUM-HIGH | Nominatim policy and API HIGH; MapLibre primitives HIGH; world-size bounds MEDIUM (design recommendation, only two presets measured) |
| Architecture | HIGH | Every repo claim cited file:line; browser-Nominatim behaviour MEDIUM |
| Pitfalls | HIGH | Repo-specific and platform mechanics HIGH; Nominatim ops MEDIUM |

**Overall confidence:** HIGH for the plan and phase structure; MEDIUM for operational unknowns.

### Gaps to Address

- **Nominatim localhost Referer acceptance:** unverified in practice; handle it with the recorded one-function seam to a `/__geocode` proxy. Test on the first real search.
- **Size envelope:** 400–4000 m is a recommendation, not a measured game limit; show the square texture domain and keep the generator's stage failures as the backstop.
- **osmium/PBF cost per location:** unmeasured; preflight `osmium --version`, cache the PBF, and measure during the E2E.
- **Blank-canvas usability:** accepted with graticule + scale + search; revisit only if the E2E user flow proves it unworkable.
- **Windows cancel of the osmium grandchild:** `killTree` is proven in the verify harness but not yet with osmium as grandchild; assert via `tasklist` in `check-jobs`.
- **Stage granularity inside verbs:** `bake-extract` and `generate-world` log almost nothing; progress is grouped at verb boundaries (or fixed stage plans) unless explicit stage events are added. Decide in the phase, not in the UI.

## Sources

### Primary (HIGH confidence)
- Repo read 2026-12-09: `toolkit/lib/serve.js`, `serve-contract.js`, `worlds.js`, `deploy.js`, `generate-world.js`, `bake-extract.js`, `verify.js`, `output.js`, `toolkit/index.js`, `toolkit/viewer/app.js`, `toolkit/viewer/index.html`, `toolkit/lib/geo/project.js`, `tools/check-viewer.js`, `check-bake-extract.js`, `check-putrajaya-world.js`, `check-parity.js`, `run-verify-gate.js`, `package.json`
- `toolkit/viewer/vendor/maplibre-gl.mjs` (6.21.0) — exports and handler properties verified
- Nominatim Usage Policy: <https://operations.osmfoundation.org/policies/nominatim/> (1 req/s, Referer/UA, attribution/ODbL, proxy+cache, no autocomplete, switchable service)
- Nominatim Search API docs: <https://nominatim.org/release-docs/latest/api/Search/> (`boundingbox` order, `viewbox` lon/lat order, parameters)
- MapLibre GL JS examples: Geocode with Nominatim; Select features with boxZoomEnd callback; Draw geometries with terra-draw
- MDN Forbidden request header (User-Agent/Chromium 571722)
- `.planning/PROJECT.md` v2.2 milestone scope; `.planning/milestones/v2.1-phases/15-offline-maplibre-viewer/15-REVIEW*.md` (house precedent for serve findings)

### Secondary (MEDIUM confidence)
- Nominatim CORS `Access-Control-Allow-Origin: *` (measured 2026-12-09 in STACK research; third-party sources agree; not stated in the policy)
- Terra Draw modes guide; Blosm documentation; NN/g "Designing for Long Waits and Interruptions"; UX Tigers "Progress Indicators Ease the Wait"
- Fiber "Localhost Is Not a Boundary" + HackTricks CORS-bypass notes (grounds the Host/Origin/JSON checks)

### Tertiary (LOW confidence)
- OSM operations issue #1369: 429 responses historically lacked the CORS header (browser may see an opaque network error) — handle gracefully, needs validation in practice

---
*Research completed: 2026-12-09*
*Ready for roadmap: yes*
