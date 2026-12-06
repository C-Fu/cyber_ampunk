# Phase 11 Research — Boot Verification Contract

**Researched:** 2026-12-03
**Scope:** Stack evidence for the four planning questions the CONTEXT leaves to the planner —
(1) how to make `--scenario title` prove "no WebGPU activity" (init-script feasibility),
(2) how many WebGPU adapters a game boot requests (so the marker has a real threshold),
(3) what "pristine metro" really means for `captures/live` (it has **no title shell**),
(4) how the negative self-checks should be built without owning a second harness.
All findings are from reads of the current post-Phase-10 tree (HEAD `4fd11b5`) plus static
bundle greps; no execution was done for this plan run.

---

## 1. Zero-WebGPU probe: `page.addInitScript` hook is feasible (HIGH)

`toolkit/lib/verify.js` L294-319 already installs an `addInitScript` wrapper on
`AudioContext`/`webkitAudioContext` and it demonstrably runs before the bundle (Phase 10
observed `audioStates:["running"]` from the bundle's module-eval context). The same mechanism
applies to `navigator.gpu`:

- `navigator.gpu` is an accessor on `Navigator.prototype`. A page-init script replaces it with
  an own-property getter that returns a **Proxy** over the real `GPU` object; the Proxy's `get`
  trap records `Date.now()` into `window.__gpuProbe.calls` when the key is `requestAdapter` and
  returns a bound wrapper that records the call and then forwards to the real adapter request.
  This is observation only: it never rejects, never spoofs, never changes the value the bundle
  sees. If `navigator.gpu` is absent the script records `{supported:false}` and the probe is
  empty (headless Chrome without WebGPU → the title run would then prove nothing about GPU and
  must say so; see §4).
- Failure mode to design against: `navigator.gpu` may be a non-configurable own property on the
  `Navigator` instance in some Chromium builds. The init script must therefore wrap the
  **instance** (`Object.defineProperty(navigator, 'gpu', {...})`) and fall back to the prototype
  descriptor, and record which path it used (`__gpuProbe.how`). A probe that could not install
  is a **probe error**, not a pass.
- `requestAdapter` is async and the bundle would call it before creating a device; there is no
  need to wrap `requestDevice` (adapter request is the required marker per D-02).

Conclusion: install the probe unconditionally on every scenario; the `title` verdict reads it,
existing scenarios ignore it (additive, backwards compatible).

## 2. WebGPU / GPU-probe thresholds

- BOOT-01 requirement text names "no WebGPU adapter request"; CONTEXT D-02 names "no WebGPU
  adapter request". The marker is therefore **`gpuAdapterRequests === 0`**, not "no `navigator.gpu`
  read" (the shell may legitimately feature-detect). Record the count, not a boolean, so a leak
  is readable (`gpuAdapterRequests: 1`).
- During a `select` run the bundle **will** request an adapter — the probe therefore also gives
  the positive side of the evidence: `select` should record `gpuAdapterRequests >= 1`, which
  proves the hook itself fires (a hook that never fires must not be read as "zero leaks"). This
  is the hook's own **liveness check** and is the mechanism that keeps the zero-3D gate honest
  (see Plan 11-01 Task "probe self-check").

## 3. `captures/live` has no title shell — pristine metro must be served as a direct URL

Verified this session:

| Fact | Evidence |
|---|---|
| `captures/live/index.html` contains `<script type="module" crossorigin src="/assets/index-BF0aHqAk.js">` at L134 — **no** `#title-shell`, **no** `data-entry`, **no** `data-world` buttons | grep of `captures/live/index.html` |
| `builds/ampang/index.html` has `data-entry="/assets/index-BF0aHqAk.js"`, `#title-shell`, 7 `data-world` occurrences | same grep |
| `captures/live/maps/` contains **only** `metro/`; `captures/live/maps/metro/map.json` has `"name":"metro"` | dir listing + JSON read |
| `builds/ampang/maps/metro/map.json` has `"name":"ampang"` (D-17) | JSON read |
| `toolkit/lib/deploy.js` L71-73 hard-requires `<mod>/mod.json`; L84 rejects a build missing `maps/metro/map.json` **or** `maps/ampang/map.json` | read |

Consequences for D-10 / D-11:

1. **`toolkit deploy <capture> builds/metro` cannot work today, and must not.** Deploy is the
   *mod* path: it requires `mod.json`, requires both routed trees, and validates the
   `data-entry` boot contract. Relaxing any of those to accept `captures/live` would blur
   "mod path" vs "capture path" — exactly what D-11 says to keep clear.
2. **The pristine build is a different operation**: copy `captures/live/` verbatim (no `mod.json`,
   no `data-entry` index rewrite, no routed-tree requirement, no `maps/ampang/`), and only
   *report* what the copy contains. It must be reachable from the CLI so it is reproducible — a
   `deploy --pristine --from captures/live builds/metro` flag on the existing verb, with an
   explicit `pristine: true` + `source: captures/live` in the JSON and a
   `"kind":"pristine-capture"` marker in `mod-manifest.json` so no later tool can mistake it for a
   mod build.
3. **The pristine build's boot path is the direct URL.** With no shell in `captures/live`, a
   walk/drive run against `builds/metro` must navigate `/?map=metro&nointro` directly. The current
   `runScenario` polls for the shell for 90 s, then has no button to click, then relies on the
   boot heuristics and the legacy `button.intro-button` / `Enter` fallback (L135-146) — it happens
   to work with the bundle's own intro but it is not a stated contract, it costs a fixed wait, and
   `shellHandedOff` can never be true on a shell-less page. Making the shell gate **conditional on
   the build carrying a shell** removes the ambiguity; the `walk`/`drive` markers themselves stay
   unchanged.

## 4. The bundle's own intro on the pristine build

`captures/live` loads the bundle as a module in `<head>` → module-eval reads
`new URLSearchParams(location.search)`: `?map=metro&nointro` yields `/maps/metro/` and
`Xi.intro = false` (10-RESEARCH §1/§3), so the bundle's reveal-only branch runs and `tie()`
(the bundle intro with `data-world` buttons) is **not** constructed. The legacy
`button.intro-button` retry loop in `runScenario` therefore stays as a fallback but is expected
to be a no-op. The direct-URL proof (`noShellOnDirect`) is trivially true for a build without a
shell; on `builds/metro` its **real** teeth are `mapPathMatches === /maps/metro/map.json` +
`mapNameMatches === "metro"` + `mapJsonFetches === 1` + `hudRevealed`.

## 5. Zero-3D request classification (title scenario)

The title run must log **every** request and classify it. Exact patterns from CONTEXT D-02 and
`SPECIFICS`:

| Marker | Pattern (URL path, after origin strip) |
|---|---|
| `noMapBeforePick` | `/^\/maps\/[^/]+\/map\.json$/` (any world — a leak is a leak) |
| `noKitBeforePick` | `/\/kit\.(glb|json)$/`, or `endsWith('/kit.glb')` |
| `noKtx2BeforePick` | `\.ktx2$/` |
| `noBundleBeforePick` | `/^\/assets\/index-[A-Za-z0-9_-]{8}\.js$/` (**hashed entry only**, per CONTEXT) plus the pinned `data-entry` path read from the build's own `index.html` when present |
| `noCanvasBeforePick` | `document.querySelectorAll('canvas').length === 0` at ready **and** after the settle window |
| `noWebGpuBeforePick` | `__gpuProbe.calls#requestAdapter.length === 0` |

The settle window is `--settle <ms>` with default 4000 (CONTEXT says 3–5 s); the verdict records
`settleMs` so the bound is visible. Requests are collected from `page.on('request')` **and**
`page.on('response')` (a request that 404s still leaked intent and still counts), de-duplicated
by URL.

Known noise that must not fail the gate (and is exactly why the list is printed): fonts (`/fonts/*.woff2`),
the shell stills (`/title/*.webp`), the captured stylesheet (`/assets/index-EZerhYt4.css`), favicon.
Phase 10 verification recorded that the retained stylesheet preloads a missing `/audio/engine/v8.wav`
→ a **404 request before the pick**. That request matches none of the six patterns; the verdict should
still list it, and the plan records the decision that audio-file probes are out of scope for VER-01
(the requirement names map/kit/KTX2/bundle/GPU, not audio).

## 6. Audio node probe (D-06) — feasible, with one measurable choice

`AudioWorkletNode` construction must be observed on `window.AudioWorkletNode` (a global
constructor). `audioWorklet.addModule` is a method on each `AudioWorklet` instance reachable via
`AudioContext.prototype.audioWorklet`'s getter — wrap the getter to return a proxied
`AudioWorklet` whose `addModule` is counted. Buffer/Oscillator sources are `AudioContext.prototype.create*`
methods (called on the instance), so wrap the prototype methods. All are **observation only**;
counts are accumulated in `window.__audioProbe.items[]` with a `kind` tag.

The honest marker is `audioNodesCreated = engineNodes > 0`, where `engineNodes` is
`workletNodes + bufferSourceNodes` (the captured engine path uses AudioWorklets, per STACK.md; a
plain `OscillatorNode` is not engine audio). The verdict should report all three counts plus
`addModuleCount` so a future engine change to oscillators is diagnosable without weakening the
marker — if the counts disagree, Plans record the observed numbers and the marker set is
revisited in a plan-checker revision, never silently broadened at execution time.

`audioRunning` stays the existing `AudioContext.state === "running"` read. D-06 requires both
*after the boot window*; the `select` scenario does not drive, so its audio read happens after
the HUD is revealed (the `F` window from D-06 is only available in `drive`, where the existing
`audioRunningAfterDrive` marker already covers it).

## 7. "Title not re-mounted" without faking it (D-04.4)

`#title-shell` is removed 200 ms after handoff (`overlay/index.html` L647-650). Two independent
checks, both from page-init instrumentation:

- `titleShellAppends` — a `MutationObserver` on `document.documentElement` started at init counts
  `addedNodes` whose `id === 'title-shell'`, and records `"remove"` records for the same id. A
  re-mount is `adds >= 2`; a clean run is `adds === 1`.
- `shellWasPresentAtPick` — `shellReady` (Phase 10's ready poll) must have been `true` before the
  click; combined with `titleShellAppends === 1` this proves the one append is the static shell,
  not a late bundle-side title.
- `singleBundleRequest` — count of requests matching the hashed-entry pattern, must be `1`.
- `noRenavigation` — count of `page.on('framenavigated')` events for the main frame after
  `goto`, must be `0` (the pick uses `replaceState`, which is not a navigation). `replaceState`
  does not fire `framenavigated`; the check is specifically designed to catch a reload.

## 8. Negative self-checks (Phase 3 pattern)

Phase 3's negative-experiment pattern (`03-VERIFICATION.md`, `03-RESEARCH.md` §4) was "deploy an
intentionally broken fixture, run the real gate, require FAIL + the cited marker". Phase 11 keeps
the gate the **only** PASS authority and creates negatives by mutating a throwaway copy:

| Negative | Mechanism | Must fail with |
|---|---|---|
| Leak before pick | copy `builds/ampang` → `builds/verify-neg-leak`; insert `<link rel="preload" as="fetch" href="/maps/ampang/map.json">` into the shell `<head>` | `noMapBeforePick` |
| Second bundle import | same copy; make the click handler call `importOnce()` twice (drop the `boot-module` guard in that copy) | `singleBundleRequest` or `titleShellAppends` |
| Silent audio | same copy; override `AudioContext` in an inline script so `create*` throw / worklet `addModule` rejects (state stays `running`, zero nodes) | `audioNodesCreated` |
| Metro leak on select | copy `builds/ampang`; in that copy make `?map=ampang` load `/maps/metro/map.json` as the document world is never used — simplest honest version: swap the two `maps/*` directories in the copy and verify `--scenario select` on `?map=ampang` | `mapPathMatches` / `mapNameMatches` |
| Serve statelessness | start `toolkit serve` on `builds/ampang` and `GET /__map/ampang` | `controlEndpointGone` (expects 404) |

The negatives live in `tools/check-verify-negatives.js` (Node, `playwright-core` already a
devDependency) and are run **manually as a gate task**, not from CI (CONTEXT: CI deferred). The
copy lives under the gitignored `builds/` so no tracked artifact is mutated and the README never
claims `captures/live` is writable.

## 9. Serve-contract tests cannot use `verify()` — and must not

`serve.js` returns `{ok, serving, dir, port, ...}` and keeps the server alive; `verify()` spawns it
as a child and reads its stdout. The negative server tests only need an HTTP client, so they get a
**new helper** `toolkit/lib/serve-contract.js` that (a) picks a free port, (b) `await serve(dir, port)`,
(c) drives requests with `node:http`, (d) closes the server (expose `server.close` or re-implement
with `server.closeAllConnections()`), (e) returns a marker verdict in the same shape as
`verify()`. `toolkit/index.js` grows a browser-free verb **`serve-contract <dir>`**; `verify
<dir> --scenario serve` can also delegate to it so users who think in scenarios are served — the
planner picks the verb (CONTEXT D-08 allows either), and the plan adds **both** entry points as a
one-line delegation so there is one implementation.

The grep-level review (D-09) is part of the same verdict: `serve.js` must not contain
`activeMap`, `/__map/` (outside the comment that says it is gone), or a module-level mutable map
variable. The honest implementation is a **narrow** grep: count occurrences of `activeMap` and
`/__map/` and require 0 in code lines (comments allowed only where they explicitly say "removed"),
plus a structural probe that two interleaved clients on one server each get their own path (the
Phase 10 concurrency probe, reduced to 2×3 requests, runs in the same browser-free verb).

## 9b. Verify commands are commands, not PowerShell expressions

The executor runs a plan's `<automated>` text through a harness shell whose parsing is not the
user's interactive PowerShell. Two consequences learned while qualifying this phase's own
`<fails_when>` statements:

1. A PowerShell expression is not the same as a command with a defined exit code.
   `(Get-Content x | ConvertFrom-Json).verdict` exits 0 whether the verdict is PASS or FAIL. Every
   `<automated>` must end in a **Node process that exits non-zero on a FAIL verdict** (the CLI
   verbs, the `tools/check-*.js` harnesses, or `tools/inspect-verdict.js`). Piping `--pretty`
   output to a file and printing a summary is evidence on top of an exit code, not the gate.
2. Prefer **one command per `<automated>`** unless a pipeline is genuinely needed for the verdict.
   Newlines inside command substitution are unreliable in this shell; a single pipeline
   (produce → tee to `builds/verify-artifacts/` → print) is tested and safe.

This is why Plan 11-01 creates `tools/inspect-verdict.js`: it is an argument-only file reader the
plan-checker's path probe can resolve statically, and it replaces inline `node -e` snippets that
embed `require('./...')` paths.

## 10. What must remain untouched

- `walk` / `drive` marker semantics (Phase 10's clean-deploy gate passed on them; changing them
  would invalidate `10-VERIFICATION.md`).
- `verify` stdout shape: one JSON object; new markers are **additive keys**.
- The MCP `verify_boot` tool wraps `--scenario boot`; the plan proves it still works via
  `tools/check-mcp-tools.js` (or a direct stdio handshake) and does not change its contract.

## 11. Confidence

| Item | Confidence | Basis |
|---|---|---|
| `addInitScript` wraps `navigator.gpu` before bundle eval | HIGH | same mechanism already proven for `AudioContext` in Phase 10 |
| Pristine build has no shell → direct URL boot path | HIGH | `captures/live/index.html` read |
| `deploy` must grow a `--pristine` path | HIGH | `deploy.js` requires `mod.json` and both trees |
| Worklet/buffer node counts > 0 during a drive | MEDIUM | captured engine is AudioWorklet-based (STACK.md); the exact node timing must be observed — the `drive` plan records the numbers and marks FAIL only if zero |
| Negative leak insert fails the title gate | HIGH | the request filter is a plain path regex; `preload` fires a request |
| Negative audio fails | MEDIUM | depends on the stubbed AudioContext not breaking bundle boot before the node probe reads — the negative also requires `mapPathMatches` to stay true so the failure is attributable to audio only |
