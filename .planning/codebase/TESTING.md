# TESTING — cyber-ampunk (Threejs-Punk Drive capture workspace)

**Last updated:** 2026-11-24

There is no automated test suite, no test runner configuration, and no CI anywhere
in this workspace. The artifacts are a captured production game build plus
reverse-engineering tooling, so "testing" here means black-box verification of the
offline game against a real browser, content-identity checks between captured
builds, and file-completeness accounting. Everything below is grounded in files
actually inspected in `rea-capture/` and the root `REPORT.md` / `INSTALL.md`.

## 1. Verification that IS performed

### 1.1 Browser boot verification (Playwright over CDP)

`rea-capture/verify-boot.js` is the primary automated check:

- Connects `playwright-core` to an already-running Chrome at
  `http://localhost:9222` (`connectOverCDP`); the game is served by
  `rea-capture/serve.mjs` from `game-assets-live/` on port 8765.
- Captures console output, page errors, and failed network requests via
  `page.on('console' | 'pageerror' | 'requestfailed')`.
- Polls up to 120 s for outcome: failure regex `/LINK FAILED|Failed to load/i` on
  body text, or success heuristic (canvas present + loader text
  `Loading|BOOTING|SPINNING|LINKING|STREAMING|COMPILING` gone + non-empty body).
- Prints a structured summary (`=== OUTCOME`, `=== CANVAS COUNT`,
  `=== FAILED REQUESTS`, `=== PAGE ERRORS`, error-console count) and saves a
  screenshot to `rea-capture/offline-boot-verify.png`.
- Exit codes: 0 booted, 1 failed/timeout, 2 harness error.

Result recorded in REPORT.md banner: full game boots offline with **zero network
access** in Chrome 157.

### 1.2 Gameplay flow verification (manual/scripted drive checks)

`rea-capture/verify-drive.js` (and variants `verify-drive2.js`, `verify-gameplay.js`):

1. Wait for title text `THROUGH THE GLASS` (120 s timeout).
2. Press ENTER → story briefing (8 s settle, screenshot).
3. Hold `w` to walk (3 s, screenshot).
4. Press `f` to enter the parked car (screenshot).
5. Hold `w` to drive; snapshot HUD body text twice 4 s apart and assert
   `hudA !== hudB` (game loop alive / speed changing).
6. Screenshot driving HUD; report console/page error count.

The canonical checklist documented in INSTALL.md ("Verified working on
2026-11-24"): **title → NYX story briefing → walk mode → car entry (F) → driving
with live HUD, minimap, GPS, sigil markers, synth engine audio, radio.** Screenshots
of every stage exist in `rea-capture/` (`step1-title.png`, `drive-1..4-*.png`,
`d2-1..4-*.png`, `ride*.png`, `h3-driving.png`, `offline-boot-verify.png`, etc.)
— screenshot-per-step is the standing evidence convention.

### 1.3 Content identity between builds (`rea-capture/diff-bundles.js`)

Semantic old-vs-new comparison of the Wayback bundle
(`game-assets/assets/index-CWmbkX4C.js`) and the live bundle
(`game-assets-live/index-BF0aHqAk.js`) via match-all regexes over minified source:

| Check | Method |
|---|---|
| Mission brief texts (40) | `brief:"..."` regex, sorted-array JSON equality |
| Mission names | `name:"...",tier` regex equality |
| Sigils (54) | `id + icon + name` tuples equality |
| Car spec keys (8) | `"{carId}":{mass` regex per build |
| Route/gate arrays | count of `gates:[|checkpoints:[` occurrences |
| Version marker | `version[:=]"x.y.z"` regex (3.15.0 in both) |
| Missions feature flag | `missions:(!0|!1|true|false)` occurrence count |

Conclusion (REPORT.md §1.0): the live build is a rebuild, not a content update —
all extracted data remains valid. Additionally, WASM decoders were verified
**byte-identical (SHA-256)** to the upstream GitHub repo copies.

### 1.4 Capture completeness accounting

- File/size accounting: final capture **332 files, 124 MB, complete**; live
  download pass had **zero failed or empty files** (REPORT.md §1.0). Download
  logs are retained (`rea-capture/dl.log`, `dl2.log`, `dl3.log`, `dl4.log`).
- Runtime proof of completeness: zero failed network requests during the offline
  boot verification (verify-boot.js `=== FAILED REQUESTS: none`), and
  INSTALL.md documents expected non-errors (e.g. the `audio/build-engine-...`
  404 that is actually a comment inside a worklet chunk).

## 2. How to run verification today

```bash
# 1. serve the captured build (workspace root)
node rea-capture/serve.mjs                # http://localhost:8765

# 2. launch a WebGPU-capable desktop Chrome with remote debugging
#    chrome --remote-debugging-port=9222

# 3. boot check (exit 0 = booted)
node rea-capture/verify-boot.js           # screenshot → rea-capture/offline-boot-verify.png

# 4. gameplay flow (manual step screenshots)
node rea-capture/verify-drive.js

# 5. bundle content identity
node rea-capture/diff-bundles.js
```

Requirements: WebGPU-capable Chromium (Chrome/Edge 113+; verified on Chrome 157),
game served over HTTP (not `file://`). Known failure mode: embedded webviews fail
shader link (`LINK FAILED`) — INSTALL.md troubleshooting table.

## 3. Gaps

| Gap | Detail |
|---|---|
| No unit tests | No test framework, no `package.json` in `rea-capture/`, no test scripts anywhere |
| No CI | No GitHub Actions/config; all verification was run ad hoc on this machine |
| Weak assertions in drive checks | `verify-drive.js` asserts only that HUD text changed; no numeric speed/position validation, no assertion failures — outcome is printed for human review |
| Heuristic boot success | verify-boot.js success is inferred from loader-text absence + canvas count, not game-state API |
| No asset integrity tests | No automated hash manifest of `game-assets-live/`; SHA-256 checks were done once for WASM decoders, not codified |
| Environment-specific | WebGPU + CDP assumptions make checks machine/browser dependent; no matrix testing |
| Extracted-data correctness | `extracted-data/*.json` correctness rests on regex extraction + `raw-data-arrays.js` provenance slices, not round-trip validation against game behavior |

## 4. Pointers

- REPORT.md (root) — capture narrative, verification results, folder map
- INSTALL.md (root) — boot checklist, troubleshooting, verification artifact list
- `rea-capture/verify-boot.js`, `verify-drive.js`, `verify-drive2.js`,
  `verify-gameplay.js` — browser verification harnesses
- `rea-capture/diff-bundles.js` — bundle content comparison
- `rea-capture/serve.mjs` — dependency-free static server for `game-assets-live/`
