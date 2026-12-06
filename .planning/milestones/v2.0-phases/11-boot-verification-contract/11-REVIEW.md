---
phase: 11-boot-verification-contract
reviewed: 2026-12-04T00:00:00Z
depth: deep
files_reviewed: 18
files_reviewed_list:
  - toolkit/lib/serve-contract.js
  - toolkit/lib/deploy.js
  - toolkit/lib/verify.js
  - toolkit/lib/serve.js
  - toolkit/index.js
  - mcp/server.js
  - package.json
  - tools/run-verify-gate.js
  - tools/check-gate-scripts.js
  - tools/check-mcp-verify.js
  - tools/check-serve-contract.js
  - tools/inspect-verdict.js
  - tools/check-title-gate.js
  - tools/check-select-gate.js
  - tools/check-gpu-probe-live.js
  - tools/check-title-probe-source.js
  - tools/check-verdict-emitter.js
  - tools/check-verify-exports.js
findings:
  critical: 1
  warning: 8
  info: 6
  total: 15
  necessity: 0
status: issues_found
---

# Phase 11: Code Review Report

**Reviewed:** 2026-12-04
**Depth:** deep
**Files Reviewed:** 18
**Status:** issues_found

## Summary

Reviewed the Phase 11 "Boot Verification Contract" implementation: the browser-free stateless serve contract, the pristine/shell/ampang deploy paths (including the captured-bundle splice repair), the title/select/direct-url verify scenarios, the two-world verify gate, the MCP `verify_boot` scenario extension, and the eight new negative/self-check tools.

The adversarial focus was false-PASS risk, and one such defect is real and proven: **`singleBundleRequest` counts de-duplicated URLs, so a build that imports the *same* bundle URL twice still PASSes** (`toolkit/lib/verify.js` `attachCollector` dedupes by full URL; the shipped `double-import` fixture only exercises a `?reimport` URL, masking this). Several other markers correctly fail their negative cases (audio suspended contexts, unsupported WebGPU, wrong tree name, shell-less select, reload) — those were verified live, not assumed.

Additional quality/robustness defects: the GPU zero-call marker can pass when the proxy fails to install (title does not self-assert liveness; the liveness proof is a separate opt-in script not wired into the gate), `noRenavigation` cannot detect a same-pathname re-navigation, `--map <anything-but-ampang>` is silently ignored instead of rejected, the bundle repair reports success even when the signature is absent, the `sourceCheck` comment stripper can hide code after a regex containing `//`, and `inspect-verdict` mislabels a `gate` name as a verdict. Deploy containment against `captures/live` is solid (proven for same-path, containing, outside-repo, dot-dot, and trailing-slash variants), and the bundle repair is byte-idempotent and parse-clean.

No source files were modified; all probe scripts and fixtures were removed.

## Critical Issues

### CR-01: `singleBundleRequest` passes on a double import of the same URL (false PASS)

**File:** `toolkit/lib/verify.js:218-245` (collector), `toolkit/lib/verify.js:662,686` (`bundleHits`/`singleBundleRequest`)
**Issue:** `attachCollector` stores requests in a `Map` keyed by the **full URL** (`if (requests.has(url)) return;`). `runSelectScenario` derives `bundleHits` from that de-duplicated list, and `singleBundleRequest` is `bundleHits.length === 1`. A build that imports the *identical* bundle URL twice — the canonical "import again on the pick" regression (two `<script type="module">` with the same `src`, or an unmemoized `import()` of the same specifier) — produces two real network requests to "`/assets/index-<hash>.js`" but the dedupe collapses them to one entry. Verified live: a fixture that appends two `import('<same entry>')` scripts on click returns `verdict: PASS`, `singleBundleRequest: true`, `bundleRequests: ["/assets/index-BF0aHqAk.js"]`. The shipped `check-select-gate.js` negative uses `?reimport` (a *distinct* URL), which dedupes as a second entry, so the suite never exercises the same-URL case and the claimed 10/10 is misleading for this marker.
**Fix:** Count bundle requests from the raw, non-deduplicated request event, not the deduped collector. Add a raw counter (as `mapJsonFetches` already does) and gate on it:
```js
// runSelectScenario — alongside the mapFetches raw listener
let bundleFetchCount = 0;
page.on('request', (r) => { if (isHashedEntry(new URL(r.url()).pathname)) bundleFetchCount += 1; });
// ...
markers.singleBundleRequest = bundleFetchCount === 1;
```
And extend `check-select-gate.js` with a same-URL (`?`-free) second import, so the negative proves this exact case can fail.

## Warnings

### WR-01: `noWebGpuBeforePick` can pass when the probe never installed

**File:** `toolkit/lib/verify.js:66-102` (`gpuInitScript`), `toolkit/lib/verify.js:534` (marker)
**Issue:** `probe.supported` is set from `!!navigator.gpu` *before* the wrap is attempted. Both wrap attempts are `try/catch {}`-swallowed (instance getter, then prototype getter). If both fail, `probe.how` stays `null` and `probe.calls.requestAdapter` can never increment. The title marker is `gpuProbe.supported === true ? requestAdapterCalls === 0 : null`, so a build that requests an adapter but whose probe silently failed to wrap reports **`noWebGpuBeforePick: true`** — a false PASS. The liveness proof (`check-gpu-probe-live.js`, `npm run verify:probe`) does mitigate this, but it is a separate script and is *not* part of `verify:gate` or `verify:gate:selftest`, so the gate itself can pass with a dead probe.
**Fix:** Gate the title marker on the probe having actually installed, and fold liveness into the gate:
```js
noWebGpuBeforePick: gpuProbe.supported === true && gpuProbe.how !== null ? gpuAdapterRequests === 0 : null,
// and add a `gpuProbeLive: gpuProbe.how !== null` marker to the title error list
```

### WR-02: `noRenavigation` cannot detect a same-pathname re-navigation

**File:** `toolkit/lib/verify.js:666-673,687`
**Issue:** `sameDocumentPick(u)` returns true for *any* URL with the root origin+pathname, and `realNavigations` filters every such URL out. A genuine full-page reload of `/` (same path) is therefore filtered and `navigationsAfterDocument` stays `0`. Verified live: a fixture that calls `location.reload()` after the pick shows `navigations: ["/","...?map=ampang&nointro","...?map=ampang&nointro"]` yet `noRenavigation: true` and `navigationsAfterDocument: 0` (the reload is only caught indirectly by `mapJsonFetches`, and only because the map re-fetches). A reload that boots from cache without re-fetching the map would pass `noRenavigation` outright.
**Fix:** Distinguish the one allowed `history.replaceState` from a reload by counting `framenavigated` events whose URL differs from the immediately-preceding one only by the query string *once*, or by tracking `performance.getEntriesByType('navigation')[0].type === 'reload'`:
```js
const reloaded = await page.evaluate(() => (performance.getEntriesByType('navigation')[0] || {}).type === 'reload').catch(() => true);
markers.noRenavigation = navigationsAfterDocument <= 0 && !reloaded;
```

### WR-03: `deploy <mod> <dir> --map <non-ampang>` is silently ignored

**File:** `toolkit/index.js:89-105` (verb), `toolkit/lib/deploy.js:107-109` (validation)
**Issue:** `verbs.deploy` routes only `--map ampang` to the special path; every other value falls through to `return deploy(args.pos[0], args.pos[1])` **without the `map` option**. The `unknown --map` guard in `deploy()` (lines 107-109) is therefore dead for every value except `ampang`. Verified live: `deploy mods/ampang <dir> --map bogus` exits 0 with `ok: true` and produces the default (no-`--map`) build. The operator asked for a specific world and silently got the overlay-merge build.
**Fix:** Pass the map option through and let `deploy()` validate:
```js
if (!(args.pos[0] && args.pos[1])) return { ok: false, error: 'usage: deploy <mod-dir> <build-dir> [--map metro|ampang]' };
return deploy(args.pos[0], args.pos[1], { map: args.flags.map });
```
(the `--map ampang` special-case can then be folded into `deploy()` itself, which already routes it).

### WR-04: `deployPristine` reports success when the bundle splice was NOT repaired

**File:** `toolkit/lib/deploy.js:314-327` (`repairCaptureSplice`), `toolkit/lib/deploy.js:366-378`
**Issue:** `repairCaptureSplice` returns `src` unchanged (no error) whenever the signature `,VT=new Map(ko.map(r=>[r.id,r]));` or the `\n})();\n` closer is not found, and `bundleRepairs` stays empty. A future capture (or a `\r\n` line-ending capture) whose bundle needs the repair but does not match the exact signature produces `ok: true` with `bundleRepairs: []` — a pristine build that cannot boot, with no signal to the operator. The code comment claims "a future capture change must fail loudly at boot, never be silently rewritten", but deploy itself succeeds silently; the failure only surfaces later in verify.
**Fix:** After the repair pass, assert that a bundle was found and (when expected) repaired, and fail the deploy loudly if the signature matches nothing yet the build still references a suspect bundle:
```js
const bundles = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir).filter((n) => /^index-[A-Za-z0-9_-]{8}\.js$/.test(n)) : [];
if (!bundles.length) return { ok: false, pristine: true, error: `no index-*.js bundle under ${assetsDir}` };
// ...after loop:
if (!bundleRepairs.length && bundles.length) return { ok: false, pristine: true, error: 'capture bundle did not match the known splice signature and was not repaired — pristine build may not boot; update repairCaptureSplice' };
```

### WR-05: `sourceCheck` comment stripper can hide code and make the state grep falsely clean

**File:** `toolkit/lib/serve-contract.js:64-84`
**Issue:** `sourceCheck` removes comments with a regex before counting `activeMap`/`/__map/`. The line-comment pattern `/(^|[^:])\/\/[^\n]*/g` also matches the `//` inside a *regular-expression literal* that is not preceded by `:`. Verified: stripping `const re = /https?:\/\//; const activeMap = 1;` yields `const re = /https?:\/\` (the rest of the line, including `activeMap`, is consumed as a "comment"). Any future `serve.js` that uses such a regex before a reintroduced `activeMap`/`/__map/` would be counted as zero occurrences — a false PASS of the "no map state" source assertion.
**Fix:** Do not rely on a regex comment stripper for a correctness assertion. Strip comments with a real tokenizer-style pass that tracks string/regex/template state, or (simpler) assert on the raw source plus an explicit allowlist of the known comment lines that mention the retired names:
```js
// count on raw src; require every match to be inside a line that starts with '//' or is inside the header block
const raw = (src.match(/\bactiveMap\b/g) || []);
const commentLines = src.split('\n').filter((l) => /^\s*(\/\/|\*)/.test(l)).join('\n');
// fail if raw count !== count-in-comment-lines
```

### WR-06: `inspect-verdict` treats a `gate` label as a verdict

**File:** `tools/inspect-verdict.js:22`
**Issue:** `pick()` computes `verdict = obj.verdict ?? obj.selfCheck ?? obj.gate ?? (obj.ok === true ? 'PASS' : null)`. `gate` is a *label* (`'title'`, `'select'`, `'phase-11'`), not a verdict. For any emitter whose output carries `gate` but not `verdict`/`selfCheck`/`ok` (e.g. `check-title-gate.js` output `{gate:'title', positives, cases, assertions}`), `verdict` becomes `'title'`. Verified: such a file reports `verdict:"title"` and exits 1 even though the gate's assertions all held. The only thing saving the gate case is the `obj.ok` fallback, which the gate scripts do not emit at top level either.
**Fix:** Remove `obj.gate` from the verdict chain; a verdict must come from `verdict`, `selfCheck`, or `ok`, never a gate name:
```js
const verdict = obj.verdict ?? (obj.selfCheck ?? null) ?? (obj.ok === true ? 'PASS' : null);
```

### WR-07: `worldPathIsolation` can be silently skipped while the gate still passes

**File:** `toolkit/lib/serve-contract.js:210-244`, `tools/run-verify-gate.js:52`
**Issue:** When `hasAmpangTree` is false or `requireBothWorlds` is false, `worldPathIsolation` is never set (`markers.worldPathIsolation` is `undefined`) and only a warning string `worldPathIsolationSkipped` is recorded. `runServeContract`'s gate filter only fails on boolean markers that are not `true`, so an `undefined` isolation marker is not a failure — the gate passes without proving statelessness. The statelessness assertion is the core of BOOT-05.
**Fix:** In the gate, require `markers.worldPathIsolation === true` (not merely "not false"), and treat `worldPathIsolationSkipped` as a failing marker unless the build genuinely has one world:
```js
const failed = Object.entries(markers).filter(([k, v]) =>
  typeof v === 'boolean' && v !== true && k !== 'worldsByteDistinct').map(([k]) => k);
if (markers.worldPathIsolation !== true) failed.push('worldPathIsolation');
```

### WR-08: `audioRunning` proof depends entirely on wall-clock settle, not on state transitions

**File:** `toolkit/lib/verify.js:575-618`
**Issue:** `runSelectScenario` reads `audioInstances`/`audioRunning` only *after* `waitForHud` plus a fixed `settleMs` (default 3000). `audioRunning` requires every context to be `'running'` at that instant; a context that is briefly `running` and then suspended, or that resumes only for a moment, reads once. More importantly, `audioInstances.length >= 1` is the only evidence audio even started; a build that never creates a context but whose map/HUD markers all pass would be caught, but a build that creates a context and immediately suspends it reads `'suspended'` and fails `audioRunning` — the opposite (a *running* context that never produces sound) passes. Verified that a suspended context correctly FAILs, so the marker is not vacuous, but the definition of "audio running" is the AudioContext state, not audible output; there is no `audioNodesCreated` co-requirement tied to the running check beyond the separate marker.
**Fix:** Tighten the contract so `audioRunning` also requires the node counter to be non-zero *and* record `statechange` transitions (the init script already listens for `statechange`), asserting `'running'` was reached at least once rather than observed open-ended.

## Info

### IN-01: `snapshotHolds` is an undeclared variable in a catch block

**File:** `toolkit/lib/verify.js:313`
**Issue:** `catch { snapshotHolds = null; }` assigns a variable that is never declared (`snapshotHolds` vs the intended `snap.probeAppends`). In non-strict mode this silently creates an implicit global; it is dead code.
**Fix:** Delete the assignment (the `catch` should simply leave `snap.probeAppends` unset) or remove the `try/catch` wrapper.

### IN-02: Dead ternary in `shellHandedOff` marker (both branches identical)

**File:** `toolkit/lib/verify.js:1006`
**Issue:** `shellExpected ? result.shellHandedOff === true : result.shellHandedOff === true` — both arms are the same expression, so the conditional is a no-op. It implies a distinction (shell-less builds might not hand off) that the code does not actually make.
**Fix:** `shellHandedOff: result.shellHandedOff === true,` (or, if a shell-less build's handoff should be computed differently, make the arms genuinely differ and document why).

### IN-03: Unused `fixtureMap` helper and duplicate `os` require

**File:** `toolkit/lib/serve-contract.js:10,105,388`
**Issue:** `fixtureMap` (line 105) is declared and never used. `const os = require('node:os')` appears both at module scope (line 10) and inside `selfCheck` (line 388), shadowing the module import.
**Fix:** Remove `fixtureMap` and use the module-scope `os` inside `selfCheck`.

### IN-04: `NON_DOCUMENT_MISREADS` does not match its explanatory comment

**File:** `toolkit/lib/serve-contract.js:87-100`
**Issue:** The comment says the last two non-document spellings are `/index.html/index.html` and `/index/index.html`, but the array actually holds `/maps/metro/../index.html` and `/maps/metro/..\index.html`. The comment describes a different (also valid) pair and will mislead a future maintainer.
**Fix:** Update the comment to name the actual entries, or include the `/index.html/index.html`/`/index/index.html` spellings the comment promises.

### IN-05: `deploy()` writes a hard-coded `buildDefaultMap: 'metro'` regardless of shipped worlds

**File:** `toolkit/lib/deploy.js:157-164`
**Issue:** When a mod ships only `overlay/maps/ampang`, `deploy()` replaces `maps/` wholesale with the mod worlds but still writes `buildDefaultMap: 'metro'` into `mod-manifest.json` — a manifest claiming a default world the build does not contain.
**Fix:** Derive the default from the worlds actually present, e.g. `buildDefaultMap: maps.includes('metro') ? 'metro' : (maps[0] || null)`, or reject a no-`--map` deploy whose worlds do not include the capture default.

### IN-06: `verify --scenario serve` re-labels the verb as `serve-contract` in stdout

**File:** `toolkit/index.js:72`, `toolkit/lib/output.js:2-7` (via `main` spreading `{ verb, ...result }`)
**Issue:** `serveContract()` returns its own `verb: 'serve-contract'`; `main` builds `{ verb, ...result }`, so `toolkit verify <dir> --scenario serve` emits `"verb":"serve-contract"` rather than `"verb":"verify"`. Harmless for exit codes but surprising to a consumer keying on the invoked verb.
**Fix:** Strip or overwrite `result.verb` for the `verify --scenario serve` path, or emit `{ ...result, verb }` so the outer verb wins.

---

_Reviewed: 2026-12-04_
_Reviewer: gsd-code-reviewer (adversarial)_
_Depth: deep_
