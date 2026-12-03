# Phase 11: Boot Verification Contract - Context

**Gathered:** 2026-12-03
**Status:** Ready for planning
**Discuss mode:** interactive (2 batches × 4 questions, 8 areas answered by the user)

<domain>
## Phase Boundary

The deliverable: the **title-first boot and stateless serve become an automated, regressible contract** inside `toolkit verify` — no 3D work before the pick (VER-01), exactly one map load / no title re-mount / audio running after the pick (VER-02), `toolkit serve` stateless with request-path-only resolution, `/__map/` gone, unknown worlds rejected (BOOT-05), both direct URLs boot straight past the shell (BOOT-04), and boot/walk/drive still pass on **metro and ampang** (VER-05).

Out of scope: title shell / serve implementation (Phase 10), landmarks (Phase 12), density/motion (Phase 13).

</domain>

<decisions>
## Implementation Decisions

### Test layout (VER-01, VER-02, VER-05, BOOT-04)
- **D-01:** All contract tests **extend `toolkit/lib/verify.js`** as new scenarios: `--scenario title` (pre-pick, VER-01) and `--scenario select` (post-pick, VER-02 + BOOT-04 + audio). The existing `boot`/`walk`/`drive` scenarios stay untouched in behaviour (Phase 10 already made them shell-compatible). One harness, one Chrome launch path, one verdict shape.

### Zero-3D gate (VER-01)
- **D-02:** `title` scenario asserts, at "the shell is ready" and after a 3–5 s settle window: **zero** requests matching `/maps/*/map.json`, `kit.glb`, `*.ktx2`, or `/assets/index-*.js`; **no `<canvas>`** on the page; a dispatcher probe asserts **no WebGPU adapter request** (page-init hook on `navigator.gpu.requestAdapter` that records a marker and is NOT called). Fail if any of those fire, with the observed request list in the verdict. The verdict exposes the full request log for evidence.
- **D-03:** Each of these is a named marker in the verdict (`noMapBeforePick`, `noKitBeforePick`, `noKtx2BeforePick`, `noBundleBeforePick`, `noCanvasBeforePick`, `noWebGpuBeforePick`) so a failing one is readable, not a generic FAIL.

### Selection contract (VER-02)
- **D-04:** `select` scenario asserts **all six** markers on `?map=ampang`:
  1. `mapJsonFetches === 1` and its path is exactly `/maps/ampang/map.json` (`mapPathMatches`)
  2. body `name === "ampang"` (`mapNameMatches`)
  3. **zero** `/maps/metro/map.json` fetches (`zeroMetroFetches`)
  4. the title shell element was **not re-mounted** — record the shell element's `uid`/identity before and its absence-with-single-append after (`titleNotRemounted`)
  5. `AudioContext.state === "running"` after the pick (`audioRunning`)
  6. exactly **one** bundle script request and **no second navigation** (`singleBundleRequest`, `noRenavigation`)
- **D-05:** The pre-pick shell markers (from Phase 10 UI-SPEC handoff hooks: `#title-shell[data-shell="static"][data-ready="true"]`, `#boot-status[data-state]`, both `button.intro-button[data-world]` present-and-enabled) are read in `select` and kept in the verdict.
- **D-06:** Audio proof is **state + node creation**: record every AudioContext's state after boot and after the first `F` walk/`drive` window (must be `running`), count AudioWorkletNode / AudioBufferSourceNode / OscillatorNode creations via a page-init hook on `AudioContext.prototype.createX` and `audioWorklet.addModule`, and require a non-zero engine-audio node count. A `running` state with zero nodes = FAIL for `audioNodesCreated`.

### Direct URL (BOOT-04)
- **D-07:** `select` (or a `--url` variant) asserts **both** `/?map=metro&nointro` and `/?map=ampang&nointro`: **no title shell in the DOM** (`noShellOnDirect`), exactly one bundle request, exactly one map.json fetch at that world's path, and the HUD revealed (`hudRevealed`). Both hard-gated.

### Stateless serve (BOOT-05)
- **D-08:** Add **negative server tests** (no browser) that hit `toolkit serve` directly with `node:http`: `GET /?map=foo` → 400 (`badWorldRejected`), `GET /__map/ampang` → 404 (`controlEndpointGone`), `GET /maps/foo/map.json` → 404 (`unknownMapPath404`), and `GET /?map=ampang` → 200 (`documentOk`). These live in a small `toolkit/lib/serve-contract.js` helper (or inside verify.js) invoked as a `--scenario serve` (browser-free) or a new lightweight verb; planner picks — must be runnable in CI without WebGPU.
- **D-09:** The stateless property also has a **grep-level review** assertion in the summary: `serve.js` contains no `activeMap`, no `/__map/`, no mutable module-level map variable (the plan records the grep as evidence).

### Two worlds hard-gated (VER-05 + BOOT-05)
- **D-10:** Deploy **two builds**: `builds/ampang` (overlay mod — already exists) and `builds/metro` (**pristine `captures/live` only, no overlay, untouched map content**). Verify `walk` and `drive` against each build: `--map-name ampang` for `builds/ampang`, `--map-name metro` for `builds/metro`. Both must PASS. `builds/ampang/maps/metro` can remain Ampang data; it is never used by a verify run — this is the accepted resolution of the Phase 10 metro-identity divergence.
- **D-11:** `toolkit deploy` must be able to produce the pristine metro build (e.g. `deploy captures/live builds/metro`-equivalent, or a `--pristine` flag the planner adds). No content edits to `captures/live/` — this is a copy only. Note: `builds/metro` overlay-free means the bundle intro appears again; the `walk`/`drive` harness already handles the bundle intro (`data-world` buttons) so it should still pass; the `title`/`select` contract scenarios are only run against `builds/ampang` (the shell build).

### Claude's Discretion
- New scenario names if `title`/`select` collide with anything; exact marker keys; whether negative serve tests are a scenario or a separate verb; the settle-window duration (must be bounded and recorded); how the "not re-mounted" identity check records the shell element (MutationObserver count vs element `uid` property).

### Amendments (post-planning, user-confirmed 2026-12-03)
- **D-12 (pre-pick audio gate):** VER-01 gains a **7th zero-3D marker**: **no `/audio/*.mp3|wav` (and no `/audio/engine/*`) request before the pick**. This must be gated, not merely fixed — the `v8.wav` preload 404 found in Phase 10 review gets a test that would have caught it. Evidence in the verdict (`audioRequests: []` pre-pick).
- **D-13 (audio-node gating):** `audioNodesCreated > 0` is **hard-gated on `builds/ampang` only**; on pristine `builds/metro` it is recorded as **informational** (phase 13 may promote it once measured). Do not broaden the marker silently; a zero count on ampang = FAIL.
- **D-14 (MCP check home):** MCP `verify` compatibility lives in a **new `tools/check-mcp-verify.js`** that asserts an actual `verify` tool call returns a well-formed verdict; `tools/check-mcp-tools.js` remains an inventory check.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Requirements & roadmap
- `.planning/REQUIREMENTS.md` §Boot (BOOT-04/05) and §Verification (VER-01/02/05)
- `.planning/ROADMAP.md` §Phase 11 — success criteria 1–5
- `.planning/STATE.md` — locked decisions + open risks; Phase 10 summary/verification once available

### Phase 10 outputs (dependencies)
- `.planning/phases/10-boot-foundation-stateless-serve-import-once-title/10-CONTEXT.md` — D-16 (record-both-worlds serve), D-17 (metro identity deferred to Phase 11), D-18 (entry pin)
- `.planning/phases/10-boot-foundation-stateless-serve-import-once-title/10-UI-SPEC.md` — handoff assertion hooks (`#title-shell[data-shell][data-ready]`, `#boot-status[data-state]`, ZWSP markers, error copy)
- `.planning/phases/10-boot-foundation-stateless-serve-import-once-title/10-RESEARCH.md` — bundle map-URL evidence
- `.planning/phases/10-boot-foundation-stateless-serve-import-once-title/10-VERIFICATION.md` + `10-NN-SUMMARY.md` (generated during Phase 10 execute; read before planning if present)

### Code
- `toolkit/lib/verify.js` — harness to extend (launch, runScenario, marker verdict)
- `toolkit/lib/serve.js` — Phase 10 stateless server; negative tests target it
- `toolkit/lib/deploy.js` — must support a pristine metro build
- `toolkit/lib/doctor.js` — browser discovery list
- `mcp/server.js` — `verify` MCP tool wraps the same verdict (check it doesn't need updating)
- `mods/ampang/overlay/index.html` — the shell + loader (contract targets)
- `captures/live/` — pristine capture (READ-ONLY)

### Project docs
- `.planning/codebase/TESTING.md` — existing test conventions
- `.planning/codebase/CONCERNS.md` — C5 (hashed names), C6 (PWA cache)

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `verify.js` already spawns a fresh-profile Chrome and serves the build through `toolkit serve`; the new scenarios ride the same functions.
- The verdict marker pattern (`allMarkers` → errors) is the natural place for the six selection markers + six zero-3D markers.
- `serve-contract` negative tests need only `node:http` — no browser, no WebGPU (CI-friendly).
- `builds/metro` is produced by the same `deploy` path with an empty overlay; no new machinery except a CLI affordance.

### Established Patterns
- Exit codes 0/1/2 (success / operation failure / harness error); stdout purity (one JSON object).
- Screenshots as evidence under `builds/verify-artifacts/<run-id>/` (gitignored).
- Marker-based PASS: never report PASS on a missing marker.

### Integration Points
- `toolkit/index.js` verb dispatch (new scenario or verb)
- `mcp/server.js` verify tool (markers are additive; keep backwards compatible)
- `.planning/phases/11-*/11-VERIFICATION.md` evidence
- `builds/metro` (new pristine build) and `builds/ampang` redeploy

</code_context>

<specifics>
## Specific Ideas

- The zero-3D verdict should print the observed request list (e.g. `requests: ['/', '/index.html', '/title/still-metro.webp', ...]`) so a failing title test tells you exactly what leaked.
- The "one bundle request" check should match `/assets/index-[A-Za-z0-9_-]{8}\.js$` (the hashed entry), not any `/assets/`.
- Audio node probe: hook before any page script runs (`page.addInitScript`) so the bundle's AudioContext creation is counted.
- `builds/metro` verify should assert the bundle intro's `data-world` buttons appear (the real metro experience) — that keeps the walk/drive flow honest.

</specifics>

<deferred>
## Deferred Ideas

- Continuous CI wiring of these scenarios — deferred to milestone close; the scripts are runnable manually.
- Frame-pacing/draw-call budget measurement — Phase 13.
- Restoring metro content inside `builds/ampang/maps/metro` — not needed; `builds/metro` is the metro target.

</deferred>

---

*Phase: 11-Boot-Verification-Contract*
*Context gathered: 2026-12-03*
