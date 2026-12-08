---
phase: 15-offline-maplibre-viewer
plan: 02
subsystem: serve mounts / vendored MapLibre
tags: [serve-prefix-mounts, maplibre-gl, vendor-pins, sha256, offline-viewer]
requires:
  - "Plan 15-01 fresh pin 2026-12-06T150400Z__pbf + check-viewer harness (fresh-pin-parity)"
  - "RESEARCH Pattern 2 serve prefix mounts (UC-8 resolution)"
provides:
  - "/__viewer/ and /__extract/ stateless prefix mounts in toolkit/lib/serve.js (VIEW-05)"
  - "Vendored MapLibre GL JS 6.21.0 dist files + BSD licence under toolkit/viewer/vendor/, SHA-256 pinned"
affects: [15-03, 15-04, 15-05]
key-files:
  created:
    - toolkit/viewer/vendor/maplibre-gl.mjs
    - toolkit/viewer/vendor/maplibre-gl-worker.mjs
    - toolkit/viewer/vendor/maplibre-gl.css
    - toolkit/viewer/vendor/maplibre-gl-LICENSE.txt
    - .gitattributes
  modified:
    - toolkit/lib/serve.js
    - tools/check-viewer.js
decisions:
  - "Mount branch sits after decode-once + posix-normalise + dir-spelling append and before build-root containment/document whitelist; per-mount lexical + realpath (case-folded) containment mirrors withinRoot; no server-side pin state"
  - "Vendored bytes marked binary in .gitattributes so autocrlf checkouts cannot CRLF-convert pinned files (Rule 2 deviation, below)"
metrics:
  duration: "6 min (2026-12-06T15:09:35Z -> 2026-12-06T15:15:10Z)"
  completed: "2026-12-06"
---

# Phase 15 Plan 02: Serve Mounts + Vendored MapLibre Summary

One-liner: Stateless `/__viewer/` + `/__extract/` prefix mounts added to `toolkit serve` with per-mount containment, and MapLibre GL JS 6.21.0 dist files + BSD licence vendored and SHA-256-pinned in `check-viewer` (`vendor-pins`).

## What Was Built

### Task 1 — `/__viewer/` + `/__extract/` prefix mounts (commit `78f5a4e`)

- Insertion point exactly per RESEARCH Pattern 2 / Pitfall 6: inside `serve()`'s request handler **after** the existing decode-once + backslash + `path.posix.normalize` + dir-spelling `index.html` append, and **before** the `isDoc`/`?map=` whitelist block and build-root containment — so viewer `?mode=`/`?labels=` params never hit the game document whitelist and build-root documents keep byte-identical behaviour.
- Constants (module scope, beside the MIME table): `REPO_ROOT = path.join(__dirname, '..', '..')` and `VIEWER_MOUNTS = [['/__viewer/', …/toolkit/viewer], ['/__extract/', …/mods/putrajaya_test/extract]]`. Per request: bare `/__viewer` (or `/__extract`) maps to its `index.html`; prefix match only; `rel` resolved under the mount root; containment is the identical pair as `withinRoot` (lexical `path.resolve` check PLUS `fs.realpathSync.native` check when the file exists, case-folded via `toLowerCase`) against the mount root — escape returns 403 with empty body. Serving reuses the existing tail semantics (`404 ' + p` text body, MIME lookup, `Cache-Control: no-store`).
- Explicit `'.pbf': 'application/octet-stream'` MIME entry added (glyph files; harmless for builds).
- Untouched as required: startup JSON object, non-enumerable `server` handoff, probe composition, `WORLDS`, `isDocumentPath`, `module.exports` (`serve, latestBuild, isDocumentPath`). Zero occurrences of the retired identifier/control-route tokens anywhere in the new code or comments (`sourceCheck` raw counts 0/0).
- No server-side pin resolution, caching, or mutable state — `active.json` is read by the client (Plan 03).

### Task 2 — Vendored MapLibre 6.21.0 + `vendor-pins` (commits `a5ebe19`, `b583486`)

- Procurement by pack-copy (no `package.json` dependency): `npm pack maplibre-gl@6.21.0` into scratch, tarball `package.json` version verified **6.21.0** before copying (tarball `maplibre-gl-6.21.0.tgz`, 6,549,033 B, unpacked 30.3 MB; npm notice shasum `2f43dae027673973c42996eefb75a1250e37f335`). Copied verbatim:
  - `package/dist/maplibre-gl.mjs` → `toolkit/viewer/vendor/maplibre-gl.mjs`
  - `package/dist/maplibre-gl-worker.mjs` → `toolkit/viewer/vendor/maplibre-gl-worker.mjs`
  - `package/dist/maplibre-gl.css` → `toolkit/viewer/vendor/maplibre-gl.css`
  - `package/LICENSE.txt` → `toolkit/viewer/vendor/maplibre-gl-LICENSE.txt` (BSD-3 notice retained verbatim; first line `Copyright (c) 2023, MapLibre contributors`)
- The 5.24.1 fallback was not needed — no v6 surprise (no `maplibre-gl-shared` import in either production bundle; the shipped shared file is 0 B).
- Measured constants embedded in `tools/check-viewer.js` as `VENDOR_PINS` and asserted by the new `vendor-pins` mark (same `expect`/`mark` discipline as `fresh-pin-parity`, which is retained):

  | File | Bytes | SHA-256 (prefix … full value in check) |
  |---|---|---|
  | `maplibre-gl.mjs` | 1,124,871 | `4e2ae64b895d3e78…` |
  | `maplibre-gl-worker.mjs` | 524,310 | `ca8f8620e73ccfbb…` |
  | `maplibre-gl.css` | 71,596 | `a90798a195301779…` |
  | `maplibre-gl-LICENSE.txt` | 5,984 | contains `BSD` (asserted; hash `ee5fc05a0677eaf6…`) |

  Constants are literals in the check (never recomputed from the tarball at runtime), so any byte drift in a vendored file fails the check closed. Copied bytes were cross-checked against the unpacked tarball files (`Get-FileHash` match).
- `git check-ignore` confirms all four files are trackable (not ignored); `git status` listed them as new untracked files before commit. `git diff package.json` is empty — no dependency added.

### Advisory 8 disposition — NavigationControl options verified against vendored 6.21.0 types

Read from the tarball's `dist/maplibre-gl.d.ts` (and corroborated in `src/ui/control/navigation_control.ts`). `NavigationControlOptions` supports exactly four optional booleans:

- `showCompass?: boolean`
- `showZoom?: boolean`
- `visualizePitch?: boolean`
- `visualizeRoll?: boolean` (present in 6.21.0; UI-SPEC does not call for it)

There is **no** compact option on `NavigationControl` — compactness comes from the vendored CSS (29×29px buttons per UI-SPEC spacing exception), never an invented option. Plan 03 passes only `showZoom: true`, `showCompass: true`, `visualizePitch: true` per the UI-SPEC layout contract.

## Verification (all run before their task commits)

- **Task 1:** `npm run serve:contract` → **PASS** (exit 0; all pre-existing markers green — `documentOk`, `badWorldRejected/Named`, `documentSpellingsOk`, `nonDocumentMisreadsNotShell`, `controlEndpointGone`, `unknownMapPath404`, `whitelistGovernsDocumentsOnly`, `traversalRefused`, `ampangDocumentOk`, `metroDocumentOk`, `worldPathIsolation`, `serveHasNoMapState`; sourceCheck raw counts 0/0). Loopback probes: `GET /__extract/active.json` → 200 JSON (pin `2026-12-06T150400Z__pbf`); `/__viewer/` and `/__viewer` → 404 `index.html` (page not yet built, correct); traversal spellings (`/__viewer/%2e%2e/extract/active.json`, `/__viewer/../extract/active.json`) collapse to 404 with no content leak; `?map=foo` on an extract URL does not 400 (mounts bypass the document whitelist).
- **Task 2:** `node tools/check-viewer.js` → **PASS** `{"fresh-pin-parity":true,"vendor-pins":true}` (exit 0); `--self-check` still PASS. `npm run serve:contract` re-run → **PASS**. Loopback: `GET /__viewer/vendor/maplibre-gl.css` → 200 `text/css`; `.mjs`/`-worker.mjs` → 200 `text/javascript`; licence → 200 `text/plain`. Extra regression: `node tools/check-bake-extract.js --final-pin` → PASS (Pitfall 7 offline-scan unaffected by the new vendor-pins block).
- Pre-commit capture hook ran on all three commits: 333/333 matched, unmutated (no `--no-verify` used).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing critical functionality] `.gitattributes` binary guard for vendored bytes**
- **Found during:** task 2 (post-commit `git ls-files --eol` check)
- **Issue:** This machine has `core.autocrlf=true` and the repo had no `.gitattributes`. A fresh Windows clone would CRLF-convert the LF vendored `.mjs`/licence files on checkout, silently changing their bytes and breaking the SHA-256 pins on which the fresh-clone offline truth depends.
- **Fix:** Added `.gitattributes` with `toolkit/viewer/vendor/* binary` (scoped to the vendor dir only), so pinned bytes are byte-identical on any checkout. `git ls-files --eol` now shows `attr/-text` for all four vendored files; `check-viewer` re-run PASS.
- **Files modified:** `.gitattributes` (new)
- **Commit:** `b583486`

Auto-fixed issues beyond the above: None — otherwise the plan executed as written. Authentication gates: None. Known stubs: None (stub scan over `serve.js`/`check-viewer.js` clean; the mounts serve real files, with `/__viewer/` 404-ing only until Plan 03 lands the page). Threat flags: None new (mounts and vendored bytes are the in-plan threat surface T-15-05/06/07/SC).

## Commits

- `78f5a4e` feat(15-02): add viewer and extract prefix mounts to serve
- `a5ebe19` feat(15-02): vendor MapLibre GL JS 6.21.0 with SHA-256 pins
- `b583486` fix(15-02): pin vendored MapLibre bytes against CRLF conversion

## Self-Check: PASSED

All claimed files exist on disk (SUMMARY, `toolkit/lib/serve.js`, the four vendored files, `tools/check-viewer.js`, `.gitattributes`) and all three task commits (`78f5a4e`, `a5ebe19`, `b583486`) are present in `git log`.
