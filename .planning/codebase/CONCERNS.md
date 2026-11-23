# CONCERNS — Threejs-Punk Drive Offline Capture

**Last updated:** 2026-11-24

This workspace is a captured offline copy of "Threejs-Punk Drive" (threejspunk.com), a
cyberpunk driving game by Anderson Mancini and Sunag built on Three.js/WebGPU/Rapier. The
live build was fully captured and verified to boot offline (see REPORT.md §1.0, INSTALL.md),
but everything captured is a third-party **production bundle**: minified, unlicensed, and
hashed, with ~124 MB of binary assets across ~603 files in a workspace that is not yet a
git repository. Below are the risks, gotchas, and improvement opportunities, each with
severity and a suggested mitigation.

---

## C1. Legal / ownership of the captured bundle and assets — **HIGH**

- The entire `game-assets-live/` tree (332 files, 124 MB) and `game-assets/` (Wayback
  snapshot) are copyrighted assets of Anderson Mancini / Sunag's commercial-in-spirit
  game (REPORT.md header; INSTALL.md "What is included": "archived verbatim").
- Google Analytics was stripped from `game-assets-live/index.html` (INSTALL.md) — a
  modification of the captured page, even if benign.
- Only the *upstream* repo (`upstream-threejs-conference/`) carries a public open-source
  license; the driving-game layer (missions, races, car physics) exists **only** in the
  minified bundle (REPORT.md §2 item 4).
- Radio tracks are Pixabay-licensed (REPORT.md §1.5); voice lines and other assets have no
  stated license.
- **Mitigation:** treat this workspace as a private research/archival copy only — do not
  redistribute, publish, or deploy `game-assets-live/` or `game-assets/`; keep any
  extraction/diff work (missions.json, car-physics-specs.js) clearly labeled as
  reconstructed analysis, not derivable source. If the project ever leaves this machine,
  strip or obtain permission for the binary assets first.

## C2. Modification work happens on minified code — **HIGH (effort risk)**

- All game logic is in `game-assets-live/assets/index-BF0aHqAk.js` (2028 KB, minified) and
  the older `extracted-data/index-CWmbkX4C.bundle.js` (REPORT.md §1.2). Any gameplay change
  means editing minified code or re-injecting patched chunks into a Vite output whose
  module graph we do not control.
- Hashed chunk names (e.g. `rapier-CGfTHJBj.js`, `applyNeonLook-BCsOBN7s.js`) are
  referenced from the main bundle; renaming or rebuilding any chunk breaks references.
- **Mitigation:** confine changes to data layers that are external to the bundle where
  possible (JSON assets, `kit.json`, `map.json`, audio manifests), and use runtime
  interception (serving modified files at the same hashed paths) rather than editing the
  bundle. Keep `extracted-data/` as the readable reconstruction reference.

## C3. Duplication: two captures + duplicate bundle copy — **MEDIUM**

- `game-assets/` (Wayback 2026-10-15, bundle-only, 2.3 MB) is **superseded** by
  `game-assets-live/` (REPORT.md §1.0, folder map §3) but still present.
- The old bundle exists twice: `game-assets/assets/index-CWmbkX4C.js` and
  `extracted-data/index-CWmbkX4C.bundle.js` (REPORT.md §1.2 table).
- `rea-capture/` mixes deliverable tooling (extract-live-assets.js, diff-bundles.js,
  download-live.sh, serve.mjs) with ~30 disposable screenshots, dl*.log files, and
  superseded one-off scripts (parse.js, parse2.js, dl.sh, dl3.sh, cars.js vs carspecs.txt).
- **Mitigation:** either delete `game-assets/` (content verified identical semantically per
  REPORT.md §1.0) or mark it clearly as archival; drop the duplicate bundle copy from
  `extracted-data/`; move screenshots/logs into a `rea-capture/artifacts/` subfolder and
  delete superseded one-off scripts once their results are captured in `extracted-data/`.

## C4. Not a git repository — **MEDIUM**

- `git rev-parse` confirms no `.git` anywhere in the workspace; 603 files / ~124 MB of
  mostly binary assets (GLB, KTX2, WASM, MP3) have no history or backup.
- Any accidental edit or deletion of a hashed asset (e.g. `draco_decoder-C32yEggz.wasm`)
  is unrecoverable except by re-downloading from a site that may change or disappear
  (the Fortinet block in REPORT.md §1.1 already proved access can be cut).
- **Mitigation:** `git init` with a `.gitignore` excluding `node_modules/`; commit the
  text deliverables (`extracted-data/`, `rea-capture/*.js|.sh`, docs) in full; consider
  committing `game-assets-live/` binaries if storage allows, or at minimum record SHA-256
  checksums of all 332 captured files in a manifest so corruption/re-capture can be
  verified against the live site.

## C5. Hashed filenames / WASM decoder pinning — **MEDIUM**

- All Vite chunks and WASM decoders use content hashes (`index-BF0aHqAk.js`,
  `basis_transcoder-VXdx5NbI.wasm`, `draco_wasm_wrapper-fZCQGLGb.js` — verified present in
  `game-assets-live/assets/`). A future rebuild of threejspunk.com will change every name;
  REPORT.md §1.0 notes chunk-name identity was the rebuild-equality check, so that check
  silently breaks on the next real content update.
- Decoders in `game-assets-live/libs/draco/` and `libs/basis/` are byte-identical
  (SHA-256) to the upstream repo copies (REPORT.md §1.0) — good, but version drift between
  bundle expectations and swapped-in decoder builds could break decoding.
- **Mitigation:** never rename or "dedupe" hashed files; document that the decoder set is
  pinned; pin the upstream commit that matched the decoders.

## C6. PWA / offline caching can serve stale assets — **MEDIUM**

- `game-assets-live/manifest.webmanifest` and PWA icons are captured (INSTALL.md). If a
  browser has ever installed/visited the live site, a registered service worker or HTTP
  cache can shadow the local server on the same-origin-like flows, serving live (or old
  cached) assets instead of the capture.
- `rea-capture/serve.mjs` deliberately sends `Cache-Control: no-store` (verified in the
  script), which protects the *local* server side; the browser-side installed-PWA/SW risk
  remains.
- **Mitigation:** test offline boot in a fresh profile / incognito (the Playwright-based
  `rea-capture/verify-boot.js` flow already does this); never host the offline copy at the
  live domain; document a "clear site data" step in INSTALL.md if stale-asset symptoms
  appear.

## C7. Network fragility (historical Fortinet proxy MITM) — **LOW (resolved) / watch**

- REPORT.md §1.1: direct HTTPS to threejspunk.com was blocked by a Fortinet web-filter
  proxy (403 pages, `ERR_CERT_AUTHORITY_INVALID` from TLS MITM); the block is now lifted
  (REPORT.md §1.0). Access could be re-blocked at any time, so re-capture is not
  guaranteed.
- Any re-download script hitting the live site through that proxy could again receive
  block-page HTML saved as `.mp3`/`.glb` — `download-live.sh` checks HTTP codes
  (`code=...`) but a 200 OK from a MITM'd page is still possible in principle.
- **Mitigation:** keep the capture complete and immutable (it is); add a checksum manifest
  and a size/magic-byte sanity check after any future re-download run.

## C8. Capture tooling is one-off, hardcoded, untested — **MEDIUM**

- `rea-capture/download-live.sh` hardcodes `BASE="https://www.threejspunk.com"` (line 6)
  and voice-line enumeration logic inline; `verify-boot.js`/`verify-gameplay.js` hardcode
  browser/CDP assumptions; `extract-live-assets.js`, `diff-bundles.js`,
  `resolve-dynamic-templates.js` are tailored to this one bundle (grep confirms hardcoded
  URLs across index.js, dl.sh, test-direct2.js, download-live.sh, verify-*.js).
- No tests anywhere; scripts write to `/tmp/voice-urls.txt` (platform-fragile on Windows —
  this is a Windows machine using Git Bash) and mix Node + bash + curl.
- **Mitigation:** if re-capture is ever needed, parameterize BASE/paths, add a smoke test
  that validates file counts and SHA-256s against a manifest, and replace `/tmp` with a
  script-local temp dir. Otherwise mark the folder as archival.

## C9. Runtime environment coupling — **LOW**

- The game hard-requires WebGPU (`WebGPUBackend`, Chrome/Edge 113+; verified Chrome 157 —
  INSTALL.md "Requirements"). Firefox and some embedded Chromium views fail with
  `LINK FAILED` (INSTALL.md step 2 note). No WebGPU = no game, on any machine this is
  copied to.
- **Mitigation:** note the requirement prominently wherever the capture is handed off;
  INSTALL.md already documents it — keep that section current.

---

## Quick wins

1. `git init` + commit text deliverables and docs; add a SHA-256 manifest of
   `game-assets-live/` (addresses C4, C5, C7).
2. Delete or clearly archive the superseded `game-assets/` Wayback capture and the
   duplicate `extracted-data/index-CWmbkX4C.bundle.js` (C3).
3. Move `rea-capture/` screenshots and `dl*.log` into an `artifacts/` subfolder; delete
   superseded one-off scripts (`parse.js`, `parse2.js`, `dl.sh`, `dl3.sh`, `cars.js`) once
   their outputs are confirmed in `extracted-data/` (C3, C8).
4. Add a short "Private archival copy — do not redistribute" banner to REPORT.md and
   INSTALL.md (C1).
5. Document the fresh-profile/incognito requirement for offline boot to dodge PWA/SW
   staleness (C6).
