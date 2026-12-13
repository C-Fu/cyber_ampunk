---
phase: 21-handoff-deploy
verified: 2026-12-09T17:41:10Z
status: passed
score: 7/7 must-haves verified
overrides_applied: 0
deferred:
  - truth: "Browser-level rendering/interaction of the results panel, the ?pin=&root= handoff, the map picker and the compare pair"
    addressed_in: "Phase 22"
    evidence: "Phase 22 goal 'One fresh location is proven through the whole flow in-phase' and SC3 'pick → job → census → viewer shows it → deploy → the game boots and drives on builds/creation'"
  - truth: "Live Nominatim search behaviour"
    addressed_in: "Phase 22"
    evidence: "Phase 22 SC3 'One fresh location runs the full flow in-phase' (the network-dependent bake leg is Phase 22's operational unknown)"
  - truth: "Synced-camera jitter under `move` events"
    addressed_in: "Phase 22"
    evidence: "Phase 22 E2E proof; app.js documents `moveend` as the fallback if a browser shows jitter with `move`"
---

# Phase 21: Handoff & Deploy Verification Report

**Phase Goal:** User can take a finished job from summary to playable: read the census, open the viewer on the new world, deploy it into a scratch build with one click, and get the exact launch hint.
**Verified:** 2026-12-09T17:41:10Z
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

The 4 ROADMAP success criteria map onto the 7 RESULT requirements (SC1→RESULT-01, SC2→RESULT-02/06, SC3→RESULT-03, SC4→RESULT-04; RESULT-05/07 are additional phase requirements). Each truth below was checked against the codebase and by re-running the check that owns it.

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | RESULT-01: census summary of the generated world (counts, fallback share surfaced honestly, skipped coverage) | ✓ VERIFIED | `toolkit/viewer/create.js` `renderCensus` (L1209-1240): fallback row FIRST, share from payload `fallbackPct` or recomputed `Math.round(default/total*1000)/10` (no literal — grep for `95.7`/percent literals is empty), then buildings/roads/drivable/water/filler/dropped-clipped/skipped/output hashes. `create.css` L290 `#census-list dd.census-fallback { font-size: 20px; font-weight: 600; color: #FBBF24; }`. Server side: `buildCensus` in `toolkit/lib/jobs.js` exported, `result` on done status, `/summary` route. `check-handoff` `censusAndDeploy:true` + `censusArithmetic` self-check mutation caught (`fallbackPct 72.7 != 70`); `check-create-ui` `results-panel:true` + `results-panel-self-check:true` |
| 2 | RESULT-02: viewer opens on the new world via `?pin=` with the existing `/__extract/${pin}/features.geojson` template and both fetches preserved, creation-root mount fallback, Putrajaya pointer never moves | ✓ VERIFIED | `toolkit/viewer/app.js` L17 `ACTIVE_URL`, L683 `fetch(ACTIVE_URL)` (pointer read first), L704 literal template, L708 `FEATURES_URL.replace('/__extract/', '/__creation/')` only when `root=creation`, L712 features fetch. Pointer never written (no fetch with a method in that path; `check-handoff` asserts `active.json` hash identity before/after every section). `check-viewer` `pin-root:true` |
| 3 | RESULT-03: one-click deploy into `builds/creation` (world id `putrajaya_test`) + honest launch hint (exact serve command and game URL, nothing launched server-side) | ✓ VERIFIED | `create.js` L63-64 `node toolkit/index.js serve builds/creation --port 8765` / `http://localhost:8765/?map=putrajaya_test`, L1595-1596 fill the launch rows, L1622-1650 copy with clipboard + select-text fallback + 1.5 s `Copied`. `jobs.js` `deployJob` (L965-994) calls `deploy()` only — `deploy.js` has zero spawn/child_process matches and the only `spawn` in `jobs.js` is the frozen-argv job runner (L575/742). My own `check-handoff` run rebuilt `builds/creation`: `mod-manifest.json` worlds `ampang, metro, putrajaya_test`, entry `/assets/index-BF0aHqAk.js`; metro `map.json` SHA-256 `31af8139…` == `captures/live/maps/metro/map.json`; putrajaya_test `map.json` `e6cc458d…` == `mods/creation/overlay/maps/putrajaya_test/map.json`; ampang `81a9bb55…` == overlay. `check-handoff` `deployFromWorld:true` + `deployTree/metro-hash` mutation caught |
| 4 | RESULT-04: compare the new world against the pinned Putrajaya extract side by side (counts/extents + visual view) | ✓ VERIFIED | `toolkit/viewer/index.html` L245-254: `#compare-table` with sr-only caption, `scope="col"` headers Metric/Selected/Putrajaya/Δ and 4 `scope="row"` rows (Buildings/Roads/Water/Bbox area); `#map-pane-b`/#map-compare pair. `app.js` `renderCompare` (L517-565, signed deltas, not-reported on failure), reference fetched once and cached (L569-582), `setCompare` (L615-659) splits 1fr/1fr and lazily creates the second Map. `check-viewer` `compare:true` |
| 5 | RESULT-05: title shell exposes a MAP VIEWER link without regressing zero-preload, the exactly-three-card contract or roving focus | ✓ VERIFIED | `mods/ampang/overlay/index.html` L682-683: exactly one `<p class="intro-footer"><a class="intro-footer__link" href="/__viewer/">MAP VIEWER</a></p>` after the credit; `git diff 02cf04c~1 02cf04c` shows only footer CSS + that anchor (no script/img/preload/stylesheet). I re-ran `node tools/check-title-layout.js` myself: `verdict PASS`, budget `twoScripts/twoFontPreloads/threeStills/noStylesheetLink/noModuleScript` all true, `viewerLink` copy asserted, `footerLinkReachable` is a gate marker, `footerLink.inView` is evidence only (documented per viewport in 21-04-SUMMARY; the link scrolls with the stack, ENTER in-view markers keep precedence) |
| 6 | RESULT-06: viewer map picker over available pins (default = active pin) from a served index, not a hardcoded pin | ✓ VERIFIED | `toolkit/lib/serve.js` `creationIndex()` L285-305 intercepts `/__creation/index.json` (L416) before the mounts: Putrajaya active pin first, creation pins newest-first via `compareIndexPins`/`orderIndexPins` (createdAt desc, name asc, pin-grammar validated direct children). `app.js` L259 `INDEX_URL`, L264-272 captions, L274-278 `choosePin` reload path preserving the query, L296-305 aria-current from the served order, L729 `loadIndex()` alongside the map (failure never blocks it). `check-handoff` `creationIndex:true` + `indexOrder/shuffled` mutation caught (`zeta before alpha`); `check-viewer` `picker:true` + `pin-grammar-self-check:true` |
| 7 | RESULT-07: opt-in smoothed neon centerline overlay via engine `wires`, visual-only (gameplay graph/spawn/colliders byte-identical), no colliders or gate changes | ✓ VERIFIED | `toolkit/lib/generate-world.js` Chaikin-2 + `buildWires` behind `--wires` (stride 7, y 0.3, sag 0.1). I re-ran `node tools/check-handoff.js` and read the `wiresProblems` predicate (L141-207): two real generations, `wires` deleted from BOTH maps before deep-equal, plain `wires` locked to `[]`, row shape/finite/y/sag, sidecar equal beyond `outputsSha256`/`params.out`, and SHA-256 identity of `landuse.png`/`minimap.png` while `map.json` must move. My run: `wiresVisualOnly: 20339 wire rows; map fields, sidecar and rasters identical`. `--self-check`: control clean, 5 mutations caught (road-moved, wires-empty, wire-y, sidecar-count, png-hash) |

**Score:** 7/7 truths verified

### Deferred Items

Items not yet met but explicitly addressed in later milestone phases (Phase 22); not claimed verified here.

| # | Item | Addressed In | Evidence |
|---|------|-------------|----------|
| 1 | Browser-level rendering/interaction of panel, handoff, picker, compare pair | Phase 22 | Phase 22 goal + SC3 (full flow in-phase: pick → job → census → viewer → deploy → boot/drive) |
| 2 | Live Nominatim search behaviour | Phase 22 | Phase 22 SC3 fresh-location flow (network-dependent bake leg) |
| 3 | Synced-camera jitter under `move` | Phase 22 | E2E proof; `moveend` documented as fallback in `app.js` |

### Required Artifacts

| Artifact | Expected | Status | Details |
| -------- | -------- | ------ | ------- |
| `toolkit/viewer/create.html`, `create.css`, `create.js` | Results panel: census, failure/retry, deploy, launch hint, copy | ✓ VERIFIED | `#world-section` inventory; all ids once (check-create-ui); real controller, not stubs |
| `toolkit/lib/jobs.js` | `result`/`outDir`, `/summary`, `/deploy`, `buildCensus` | ✓ VERIFIED | Exported, routed, census arithmetic mutation-proven |
| `toolkit/lib/serve.js` | `/__creation/index.json` | ✓ VERIFIED | Intercepted before mounts; ordering comparator exported and self-checked |
| `toolkit/lib/deploy.js`, `toolkit/index.js` | `--from-world` genTree override | ✓ VERIFIED | Deploy default tree unchanged (Putrajaya hash equal); CLI guard requires `--map putrajaya_test` |
| `toolkit/viewer/app.js`, `index.html` | `?pin=&root=`, picker, compare pair | ✓ VERIFIED | 12 check-viewer sections true incl. `metres-mirror` (numerically equal to `project.js` within 1e-9) |
| `mods/ampang/overlay/index.html` | One MAP VIEWER anchor | ✓ VERIFIED | After credit; no new script/img/preload |
| `toolkit/lib/generate-world.js` | `--wires` emission | ✓ VERIFIED | Validated by `mapSchema` before write |
| `tools/check-handoff.js` | Wires/deploy/census/index checks + self-check | ✓ VERIFIED | Run PASS (4 sections), self-check PASS (12 cases) |

### Key Link Verification

| From | To | Via | Status | Details |
| ---- | --- | --- | ------ | ------- |
| create page | `/__jobs` submit | `fetch(JOBS_URL, {method:'POST'})` | ✓ WIRED | Fixed `WORLD_NAME='putrajaya_test'`; pin branch or center+bbox |
| results panel | job status | `fetch(jobUrl(currentJobId))` (L1392/1422) | ✓ WIRED | `JOB_ID_RE` UUID guard in `jobUrl` (L1165-1166) precedes every interpolation; all 5 job fetches (poll ×2, summary, cancel, deploy) go through it |
| results panel | `/summary`, `/deploy`, `/cancel` | `jobUrl(id) + suffix` | ✓ WIRED | Same guard; deploy body is `{}` |
| viewer | extract pointer | `fetch(ACTIVE_URL)` first | ✓ WIRED | Read-only; hash unchanged before/after |
| viewer | features | `FEATURES_URL` (literal template, one base swap) | ✓ WIRED | Both fetches preserved in order |
| picker | served index | `fetch(INDEX_URL)` separate from features | ✓ WIRED | Failure shows `#pin-error` + Retry, never blocks the map |
| compare | reference extract | `/__extract/${putrajayaPin}/features.geojson` cached once | ✓ WIRED | Failure → `not reported` + alert, never stale numbers |
| sync toggle | both maps | `on('move')` handlers behind `if (syncing) return` + `try/finally` | ✓ WIRED | Default OFF (checkbox unchecked/disabled until compare), unsubscribed on uncheck |
| deploy route | world dir | server record `job.dirs.worldDir` + constant `builds/creation` | ✓ WIRED | Request body never reaches a path or argv |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
| -------- | ------------- | ------ | ------------------ | ------ |
| `renderCensus` | `census` | `buildCensus` ← pin manifest + generation sidecar + emitted map.json (via status `result`/`/summary`) | Yes | ✓ FLOWING |
| `renderCompare` | `sel`/`ref` counts, bbox area | loaded features + cached reference features fetch | Yes | ✓ FLOWING |
| `renderIndex` | picker rows | `/__creation/index.json` ← creation root readdir + Putrajaya pointer/manifest | Yes | ✓ FLOWING |
| `map.wires` | wire rows | Chaikin-2 of the drivable-road graph edges | Yes (20,339 rows on the active pin) | ✓ FLOWING |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
| -------- | ------- | ------ | ------ |
| Handoff (wires/deploy/census/index) | `node tools/check-handoff.js` | PASS `{wiresVisualOnly, deployFromWorld, censusAndDeploy, creationIndex}` 24.7 s | ✓ PASS |
| Handoff mutations | `node tools/check-handoff.js --self-check` | PASS 12 cases (control clean; every mutation caught) | ✓ PASS |
| Create page | `node tools/check-create-ui.js` | PASS 11/11 sections incl. `results-panel` | ✓ PASS |
| Create page mutations | `node tools/check-create-ui.js --self-check` | PASS 4/4 (incl. `results-panel-self-check`) | ✓ PASS |
| Viewer | `node tools/check-viewer.js` | PASS 12 sections (incl. `pin-root`, `picker`, `compare`, `metres-mirror`) | ✓ PASS |
| Viewer mutations | `node tools/check-viewer.js --self-check` | PASS 5/5 (incl. `pin-grammar-self-check`, `metres-mirror-self-check`) | ✓ PASS |
| Putrajaya world | `node tools/check-putrajaya-world.js` | PASS 14/14 (hashes, determinism, spawn, counts, allowlist, splice round-trip…) | ✓ PASS |
| Capture pristine | `node tools/check-capture.js` | `checked 333 / matched 333` — `RESULT: unmutated` | ✓ PASS |
| Title shell layout / 3-card invariants | `node tools/check-title-layout.js` | PASS, budget `twoScripts/twoFontPreloads/threeStills/noStylesheetLink` | ✓ PASS |
| Putrajaya pointer unchanged | SHA-256 recompute `mods/putrajaya_test/extract/active.json` | `f7e1cf7496e5d19207769a6ef332f1887f96ea4a6b3af784e8a0b38ca9abe301` (pin `2026-12-06T150400Z__pbf`) — matches 21-05's recorded value | ✓ PASS |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
| ----------- | ---------- | ----------- | ------ | -------- |
| RESULT-01 | 21-02, 21-03 | Census summary | ✓ SATISFIED | Truth 1 |
| RESULT-02 | 21-02, 21-04 | `?pin=` handoff, template preserved, pointer immobile | ✓ SATISFIED | Truth 2 |
| RESULT-03 | 21-02, 21-03 | One-click deploy + launch hint, nothing launched | ✓ SATISFIED | Truth 3 |
| RESULT-04 | 21-05 | Side-by-side compare | ✓ SATISFIED | Truth 4 |
| RESULT-05 | 21-04 | Title MAP VIEWER link, invariants kept | ✓ SATISFIED | Truth 5 |
| RESULT-06 | 21-03, 21-04 | Viewer map picker from served index | ✓ SATISFIED | Truth 6 |
| RESULT-07 | 21-01 | Smoothed wires overlay, visual-only | ✓ SATISFIED | Truth 7 |

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| ---- | ---- | ------- | -------- | ------ |
| — | — | No TODO/FIXME/placeholder or stub returns in the delivered paths; `not reported` strings are the honest-null convention, not placeholders | ℹ️ Info | None |

### Human Verification Required

None outstanding for Phase 21. The remaining browser-level proofs are recorded as deferred splits owned by Phase 22 (see Deferred Items above), not claimed verified here.

### Gaps Summary

No gaps. All 7 RESULT must-haves are verified in the codebase and by re-running the owning checks myself (handoff run+self-check, create-ui run+self-check, viewer run+self-check, putrajaya-world, capture 333/333, title-layout). The only unverified ground is explicitly deferred to Phase 22: browser-level rendering/interaction, live Nominatim, and synced-camera jitter.

---

_Verified: 2026-12-09T17:41:10Z_
_Verifier: OpenCode (gsd-verifier)_
