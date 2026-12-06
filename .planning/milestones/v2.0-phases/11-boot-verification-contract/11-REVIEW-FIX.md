---
phase: 11-boot-verification-contract
fixed_at: 2026-12-04T00:00:00Z
review_path: .planning/phases/11-boot-verification-contract/11-REVIEW.md
iteration: 1
findings_in_scope: 15
fixed: 15
skipped: 0
status: all_fixed
---

# Phase 11: Code Review Fix Report

**Fixed at:** 2026-12-04
**Source review:** `.planning/phases/11-boot-verification-contract/11-REVIEW.md`
**Iteration:** 1
**Base commit:** `e56a41a` (branch `master`)
**Fix branch:** `gsd-reviewfix/11-41764` (isolated worktree)

**Summary:**
- Findings in scope: 15 (1 Critical, 8 Warning, 6 Info)
- Fixed: 15
- Skipped: 0
- Post-fix gate: `node tools/run-verify-gate.js` → exit 0, 10/10 rows PASS
- `captures/live/` byte-identity confirmed unmutated after every commit (integrity hook ran on each commit)

## Fixed Issues

### CR-01: `singleBundleRequest` false PASS (deduped collector collapses same-URL re-import)

**Files modified:** `toolkit/lib/verify.js`, `tools/check-select-gate.js`
**Commit:** `adb0fe8`
**Applied fix:** `attachCollector` dedupes requests by full URL, so `singleBundleRequest: bundleHits.length === 1` PASSed when the SAME hashed-entry URL was requested twice. Added a raw (non-deduped) `bundleFetchCount` request listener in both `runSelectScenario` and `runDirectUrlProbe`, and gated `singleBundleRequest` on `bundleFetchCount === 1` (execution count, not distinct URLs). `bundleFetchCount` is now part of the probe evidence.
**Negative proof:** `check-select-gate.js` gained a `same-url-reimport` fixture (two `fetch()`es of the identical entry URL → distinct-URL list length 1, raw count 2+) and the `double-import` fixture now also fires same-URL requests. Measured: `same-url-reimport` → `singleBundleRequest:false`, `bundleFetchCount:3`, distinctUrls `["/assets/index-BF0aHqAk.js"]`. All assertions hold, exit 0.

### WR-01: GPU probe liveness not folded into the gate (dead probe → false zero)

**File:** `toolkit/lib/verify.js`
**Commit:** `74fe1fa`
**Applied fix:** `runTitleScenario` reported `noWebGpuBeforePick:true` whenever `navigator.gpu` existed, even if both wrap attempts (instance + prototype getter) had thrown and `probe.how` stayed null. Gated the zero marker on `gpuProbe.supported === true && gpuProbe.how !== null`, added an explicit `gpuProbeLive` title marker (now gated by `runPageProbe`'s `value !== true` rule, folding liveness into the `ampang/title` gate row), and updated `titleDetail` for both markers.
**Proof:** Forced `navigator.gpu` non-configurable on instance+prototype → `{supported:true, how:null}`; the markers now compute `null`/`false` instead of `true`. Healthy title scenario → `gpuProbeLive:true` (`how:"instance"`), 9/9 markers; title gate PASS.

### WR-02: `noRenavigation` missed same-pathname reloads

**Files modified:** `toolkit/lib/verify.js`, `tools/check-select-gate.js`
**Commit:** `e96a5e6`
**Applied fix:** `sameDocumentPick` filtered out EVERY root-pathname navigation, so a genuine `location.reload()` of `/` left `navigationsAfterDocument` at 0 and passed `noRenavigation`. Read `performance.getEntriesByType('navigation')[0].type` and fail `noRenavigation` when the live document reports `'reload'` (fail closed on a read error).
**Proof:** New `reload` fixture reloads a beat after the pick → `noRenavigation:false`, `documentReloaded:true` while `navigationsAfterDocument:0` (the exact gap the URL filter missed). Control PASS; gate 10/10 PASS.

### WR-03: `--map` unknown value silently ignored

**Files modified:** `toolkit/index.js`, `toolkit/lib/deploy.js`
**Commit:** `d9b7dbe`
**Applied fix:** `verbs.deploy` routed only `--map ampang` and dropped every other value, so `deploy mods/ampang <dir> --map bogus` exited 0 with the default build. Pass `--map` through unconditionally and validate it FIRST in `deploy()` (a bad flag is invalid regardless of filesystem state).
**Proof:** `--map bogus` → `{ok:false, error:'unknown --map: bogus (only metro|ampang)'}`, exit 1, no build dir created; `--map ampang` and `--map metro` still `ok:true`.

### WR-04: bundle-repair "success" with absent/ drifted signature

**File:** `toolkit/lib/deploy.js`
**Commit:** `2df3125`
**Applied fix:** `deployPristine` returned `ok:true` with `bundleRepairs:[]` whenever the exact splice signature did not match, so a future/CRLF capture needing the repair produced an unbootable build with no signal. After the repair pass: fail if no `index-*.js` bundle exists; fail if the on-disk bundle is still repairable; fail if the broken footprint (`,VT=new Map(` followed by a `\n})();\n` closer) survives.
**Proof:** healthy capture → `ok:true` + `bundleRepairs` populated; no-bundle capture → error exit 1; drifted-signature broken bundle → error exit 1; deploying from an already-repaired source → `ok:true`, `bundleRepairs:[]` (correctly idempotent).

### WR-05: `sourceCheck` regex comment stripper hid code after `//` in a regex literal

**File:** `toolkit/lib/serve-contract.js`
**Commit:** `fb400a9`
**Applied fix:** Replaced the naive `/(^|[^:])\/\/[^\n]*/g` stripper with a state-machine `stripComments()` that tracks single/double-quote strings, template literals, regex literals (with character classes and `prevSig`-based regex-vs-division), block comments and line comments. Only real comments are removed. Added five stripper unit cases to `selfCheck()`.
**Proof:** `const re = /https?:\/\//; const activeMap = 1;` → stripped keeps `activeMap` (old stripper deleted it); line/block comments removed; string and `/__map/` regexes preserved; selfCheck PASS; real serve-contract PASS (`serveHasNoMapState:true`).

### WR-06: `inspect-verdict` treated a `gate` label as the verdict

**File:** `tools/inspect-verdict.js`
**Commit:** `0dbc508`
**Applied fix:** Removed `obj.gate` from the verdict chain (a gate name is a label, not a verdict). Added `failedAssertions` to `summarize` and let `isPass` accept the gate scripts' own shape — a present `assertions[]` table whose rows all hold (with no failing cases) is a PASS.
**Proof:** `{gate:'title', assertions all holds}` → `verdict:null`, exit 0; one failing assertion → exit 1; real verify FAIL unchanged; `check-title-gate.js` via `inspect-verdict --run` exits 0.

### WR-07: `worldPathIsolation` skipped while the gate passed

**Files modified:** `toolkit/lib/serve-contract.js`, `tools/run-verify-gate.js`
**Commit:** `78b1237`
**Applied fix:** When `hasAmpangTree`/`requireBothWorlds` was false, `worldPathIsolation` stayed `undefined` and only a descriptive warning was recorded, so the gate (which only fails boolean markers `!== true`) passed without proving statelessness. `probe()` now sets `worldPathIsolation = null` explicitly on skip and pushes an `insufficient:` error for a two-world gate lacking the ampang tree; `runServeContract` requires `worldPathIsolation === true` and treats any `insufficient:` error as blocking.
**Proof:** two-world `builds/ampang` → `worldPathIsolation:true` PASS; a single-world build → verdict FAIL with `insufficient: worldPathIsolation could not be proven`. Gate serve-contract row PASS.

### WR-08: `audioRunning` did not prove liveness (running-but-silent passed)

**File:** `toolkit/lib/verify.js`
**Commit:** `1c783ab`
**Applied fix:** `audioRunning` only checked the settle-instant `'running'` state and did not correlate with engine-node creation. Added `runningSeen` per AudioContext (set on `statechange` and on `resume`), read per-instance `audioRecords`, and required: ≥1 context, every context `runningSeen && state==='running'`, AND `engineNodes > 0`. Tightened the `audioRunning` detail string.
**Proof:** healthy select → `audioRunning:true` (1 running ctx, worklet 1, bufferSource 7, oscillator 4); `silent-audio` negative now fails `audioRunning` with states `["running"]`, `runningSeen [true]`, nodes all 0 — the exact running-but-silent gap. Gate 10/10 PASS.

### IN-01: `snapshotHolds` undeclared variable in a catch block

**File:** `toolkit/lib/verify.js`
**Commit:** `4dff79a`
**Applied fix:** Removed the `snapshotHolds = null;` implicit-global assignment (dead code); the catch now simply leaves `snap.probeAppends` unset.

### IN-02: Dead ternary in `shellHandedOff` marker

**File:** `toolkit/lib/verify.js`
**Commit:** `4dff79a`
**Applied fix:** Both arms were identical; collapsed to `shellHandedOff: result.shellHandedOff === true`.

### IN-03: Unused `fixtureMap` helper and duplicate `os` require

**File:** `toolkit/lib/serve-contract.js`
**Commit:** `4dff79a`
**Applied fix:** Removed the unused `fixtureMap` helper and the shadowing `const os = require('node:os')` inside `selfCheck` (module-scope `os` is used).

### IN-04: `NON_DOCUMENT_MISREADS` comment did not match the array

**File:** `toolkit/lib/serve-contract.js`
**Commit:** `4dff79a`
**Applied fix:** Rewrote the `DOCUMENT_SPELLINGS` comment to name the actual `NON_DOCUMENT_MISREADS` entries and documented that list inline.

### IN-05: `deploy()` wrote a hard-coded `buildDefaultMap: 'metro'`

**File:** `toolkit/lib/deploy.js`
**Commit:** `ddddfc0`
**Applied fix:** Derived the default: prefer `metro` when shipped, else `--map` when it names a shipped world, else the first shipped world (null only if no maps). `deployAmpangBase` still pins `ampang`.
**Proof:** a build that ships only `ampang` (with `--map ampang`) now reports `buildDefaultMap:"ampang"` (was `"metro"`); default/`--map metro` still reports `metro`.

### IN-06: `verify --scenario serve` re-labelled the verb as `serve-contract`

**File:** `toolkit/index.js`
**Commit:** `ddddfc0`
**Applied fix:** Spread the result and overwrite `verb` back to `verify` on that path; the standalone `serve-contract` verb is unchanged.
**Proof:** `verify builds/ampang --scenario serve` → `verb:"verify"`; `serve-contract builds/ampang` → `verb:"serve-contract"`; both `verdict:"PASS"`.

## Skipped Issues

None — all 15 in-scope findings were fixed and independently proven.

## Notes

- **Logic fixes flagged (verified structurally + by negative fixture):** CR-01, WR-01, WR-02, WR-06, WR-07, WR-08 are marker-logic changes; each is backed by a concrete negative fixture or forced-state probe proving the previously-false-PASS now fails. They remain worth a human sanity read of the marker expressions.
- **Reviewer's premise on CR-01/ WR-02 fixtures:** empirically, two concurrent same-URL `import()` of one specifier are folded to a single network fetch by the browser module map; a deterministic second request to the *same* URL requires two `fetch()`es (or a `?reimport` distinct URL). The fixtures use `fetch()` for the same-URL case, which is exactly the "two requests to one bundle URL" the raw counter must count.
- All commits were made in an isolated git worktree; `captures/live/` and `.planning/phases/12-*` were not touched.

---

_Fixed: 2026-12-04_
_Fixer: gsd-code-fixer_
_Iteration: 1_
