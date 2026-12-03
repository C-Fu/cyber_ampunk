# Phase 3 Research — Verification Harness Hardening

**Date:** 2026-11-24
**Mode:** smart-discuss autonomous research (inline, researcher role). In-repo claims verified by direct probes this session (unless noted).

## 1. Drive/walk/boot sequences [VERIFIED: read tools/verify-drive.js this session]

The proven drive sequence (verify-drive.js):
1. `waitForSelector('text=THROUGH THE GLASS', {timeout: 120000})` — title screen marker
2. `keyboard.press('Enter')` → 8s wait (intro rain-glass fade + story message)
3. `keyboard.down('w')` 3s → up (walk) — game starts on foot
4. `keyboard.press('f')` → 3s (car entry; F toggles)
5. `keyboard.down('w')` 5s → HUD text sample → 4s → HUD text sample (speed delta proves driving)
6. Screenshots at each step

Boot heuristics (verify-boot.js): canvas count > 0, body text without /Loading|BOOTING|SPINNING|LINKING|STREAMING|COMPILING/i, failure detection /LINK FAILED|Failed to load/i, 120s deadline, 2s poll.

## 2. Fresh-profile Chrome spawn [VERIFIED: spawned headless CDP Chrome this session in Phase 1]

- Spawn pattern: `chrome.exe --remote-debugging-port=<port> --user-data-dir=<fresh mktemp> --headless=new --no-first-run --no-default-browser-check about:blank`, then playwright-core `connectOverCDP('http://localhost:<port>')`. Proven working with Chrome 157 this session.
- Fresh-profile probe (VER-01): record whether the user-data-dir existed before spawn (mktemp guarantees it didn't) — cheap cache-state assertion; also `--no-first-run` avoids first-run state.
- Port allocation: use a random high port to avoid conflicts with toolkit serve / user Chrome; close browser + rm temp profile in finally.
- Browser discovery: reuse doctor's BROWSERS list (Chrome/Edge well-known paths — both found this session).

## 3. Mod-marker evidence [VERIFIED]

- Network: `page.on('response')` on /maps/metro/map.json → `response.json()` (or body()) to read `name` — proves the DEPLOYED map was served (response content, not request intent). CDP response events carry bodies via `r.json()` in playwright-core.
- Console: `page.on('console')` filtering for `[metro]` — the game logs `console.info("[metro]", {buildings, towers, ...})` at city build time (deobfuscated/index.js:69829). Presence = city constructed from the map.
- WebGPU: `page.evaluate(() => !!navigator.gpu)` after load.
- Marker set (VER-02): {mapFetch200, mapNameMatches, metroLogPresent, booted, gpuAvailable}. PASS requires ALL.

## 4. Negative-test behavior [ASSUMED — to validate during execution]

mods/test-broken's map.json is schema-invalid (buildings stride off by one, roads[0].type invalid) but still parseable JSON. Two plausible game behaviors: (a) metro builder crashes/misbehaves → pageerror/console errors → FAIL via boot or console markers; (b) game boots anyway (tolerant) → markers still catch it IF the map name check is against an expected name — but test-broken keeps name:'metro'! So the negative test needs its own deployment check: verify against the DEPLOYED map's actual content hash/name, or the negative fixture should be given a distinct name and verified with `--expect-map-name <name>` mismatch logic. Simplest robust design: `toolkit verify` takes `--map-name <expected>` (default: the deployed build's map.json name read from disk); the broken mod FAILS because its stride violation breaks the city builder (assert on [metro] log absence or pageerror presence). Validate empirically during execution; if the game tolerates the broken file, extend the negative fixture (e.g. non-JSON map.json → guaranteed fetch/parse failure).

## 5. Validation Architecture (Dimension 8)

| Deliverable | Validation | Signal |
|---|---|---|
| verify verb exists, scenario runner | run `node toolkit/index.js verify builds/test --scenario boot` → PASS verdict JSON, exit 0 | verdict JSON parse + markers all true |
| fresh profile | verdict reports freshProfile: true; temp dir cleaned | JSON field |
| mod-marker (positive) | verify on test-mod deploy → mapNameMatches 'test-overlay' true | markers.mapNameMatches |
| walk scenario | drive sequence to walk stage, screenshots exist | verdict + file existence |
| drive scenario | full sequence, HUD speed delta observed | verdict markers |
| negative test | verify on test-broken deploy → FAIL verdict citing failed marker, exit 1 | verdict.verdict === 'FAIL' + cited marker |
| screenshots | files exist under builds/verify-artifacts/<run>/ | fs check |

## 6. Pitfalls

- Headless Chrome + WebGPU: headless=new supports WebGPU (proven this session — the Phase 1 probe booted the game headless and fetched all 8 files).
- Server lifecycle: verify must compose with serve — either spawn `toolkit serve` internally (preferred: self-contained) or require a --url. Spawn internally, kill in finally.
- Timeouts: boot up to 120s; full drive scenario ~30s of waits; total verify budget ~3 min per scenario.
- Screenshot determinism: WebGPU rendering in headless can produce blank canvases — screenshots are evidence of progression, not pixel-perfect assertions (HUD text is the behavioral assertion).
- Stdout purity: the spawned serve's stdout must be captured/ignored (child stdio pipe), never forwarded to verify's stdout.

## 7. Confidence

- Sequences/spawn/markers: HIGH (direct reads + this session's Phase 1 run).
- Negative-test game behavior: MEDIUM (empirical during execution — §4).
