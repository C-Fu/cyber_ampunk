# Phase 15: Offline MapLibre Viewer - Pattern Map

**Mapped:** 2026-12-06
**Files analyzed:** 15 (11 new, 3 modified, 1 generated pin set)
**Analogs found:** 12 / 15 (3 first-of-kind, flagged below)

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `toolkit/viewer/index.html` (new) | component (static page) | request-response | `mods/ampang/overlay/index.html` (title shell) | role-match |
| `toolkit/viewer/app.js` (new) | component (page controller) | request-response + transform | title-shell inline loader (`overlay/index.html` L653-868) + `toolkit/lib/geo/widths.js` (mirror) | partial — no MapLibre precedent |
| `toolkit/viewer/vendor/maplibre-gl.mjs` (new) | vendored asset | file-I/O (static) | none — procurement per RESEARCH (`npm pack`) | no analog |
| `toolkit/viewer/vendor/maplibre-gl-worker.mjs` (new) | vendored asset | file-I/O | none | no analog |
| `toolkit/viewer/vendor/maplibre-gl.css` (new) | vendored asset | file-I/O | none | no analog |
| `toolkit/viewer/vendor/maplibre-gl-LICENSE.txt` (new) | vendored asset | file-I/O | none (BSD-3 notice from tarball) | no analog |
| `toolkit/viewer/glyphs/system-sans/0-255.pbf` (new, generated) | generated artifact | transform (build-time) | none — first glyph PBF in repo | no analog |
| `toolkit/viewer/glyphs/system-sans/coverage.json` (new, generated) | generated artifact (provenance sidecar) | transform | pin `manifest.json` shape discipline (bake verb output) | partial |
| `tools/build-glyph-subset.py` (new) | utility | transform (batch) | `tools/blender-export.py`, `tools/klcc-model.py` | role-match (Blender-only precedents) |
| `tools/check-viewer.js` (new) | test (gate) | request-response (loopback serve-fetch) + transform (scans/decode) | `tools/check-bake-extract.js` + `toolkit/lib/serve-contract.js` | exact |
| `toolkit/lib/serve.js` (modified) | middleware/service | request-response | itself (in-file containment/MIME/readFile tail) | exact (self-extension) |
| `package.json` (modified) | config | — | existing `check:*` / `serve:*` scripts (L8, L14-15, L29-30) | exact |
| `mods/putrajaya_test/extract/<fresh-pin>/` (new, generated) | data artifact | batch (bake verb) | `mods/putrajaya_test/extract/2026-12-06T101444Z__pbf/` (tracked) | exact (verb-produced) |
| `mods/putrajaya_test/extract/active.json` (modified by bake verb) | data artifact | file-I/O | itself (14-05 flip precedent) | exact |
| `.planning/phases/14-.../14-artifact-scan.json` (modified) | config/provenance | file-I/O | itself (14-05 pointer refresh) | exact |

**Collision check (verified this session):** `toolkit/viewer/` does not exist (glob: no files; `Test-Path toolkit/viewer` → False). No `tools/check-viewer.js`, no `check:viewer` script, no non-Blender `.py` tool. Nothing to collide with.

## Pattern Assignments

### `toolkit/viewer/index.html` (component, request-response)

**Analog:** `mods/ampang/overlay/index.html` — the repo's only first-party static page precedent (no `.html` exists under `toolkit/`; `tools/wayback.html` is an archived capture page, not a pattern).

**What to copy:**
- Self-contained shell shape: `<!doctype html>` + minimal `<head>` (charset/viewport/title only, L1-16), one inline `<style>` block carrying all chrome CSS (title shell L143-575), static DOM in `<body>` with hidden loading/error regions toggled by script (hint/error pattern L640-649; `hidden` attribute convention). The viewer page is much smaller: `#map` div, panel (heading/toggle/legend/caption/checkbox per UI-SPEC), centred loading/error overlay card.
- Deferred/module script at end of `<body>` (L653), never in `<head>` — viewer: `<script type="module" src="./app.js">` plus vendored CSS `<link href="./vendor/maplibre-gl.css">` (relative paths only; title shell uses absolute `/...` because build-root serves it — viewer URLs are relative under `/__viewer/` per RESEARCH Pattern 2).
- Focus-visible ring + `prefers-reduced-motion`/`forced-colors` blocks (L383-386, L557-574) as the accessibility shape; UI-SPEC locks focus ring `#38BDF8` 2px/2px-offset and zero transitions.

**What differs:** No webfonts/`@font-face` (title shell loads Orbitron/Gloock L146-159 — viewer is system-stack only, VIEW-02), no canonical/OG/meta sprawl (L18-133 — drop all), no `data-entry` dynamic import (L653-778 — viewer imports ESM statically). `index.html` must contain exactly one `https://` occurrence total: the OSM attribution link target (UI-SPEC copy table) — and even that lives in `app.js`'s `customAttribution` string, so the scan budget is: index.html zero external URLs.

---

### `toolkit/viewer/app.js` (component/page-controller, request-response + transform)

**Analog (partial):** title-shell inline loader, `mods/ampang/overlay/index.html` L653-868; width mirror from `toolkit/lib/geo/widths.js`. **No MapLibre code exists anywhere in the repo** — the style object/expressions come from RESEARCH Pattern 3 + UI-SPEC (locked hex/stops), not from an analog.

**What to copy:**
- URL-state read once at load via `new URLSearchParams(location.search)` with silent fallback (title shell L810-824), `history.replaceState(null, '', ...)` sync preserving the hash (L790; RESEARCH `syncQuery` sketch) — viewer adds `?mode=`/`?labels=` per UI-SPEC §Interaction.
- Single-announcer/`showError` shape (L670-702): one error surface, heading + body, focus moved to the recovery affordance. Viewer error copy and `{attemptedUrl}` slot are UI-SPEC-locked verbatim.
- **Duplicated-constant mirror** for `WIDTH_TABLE`: copy the per-class metres from `toolkit/lib/geo/widths.js` L15-25 and the `*_link`→parent + minor-fallback rule from `widthForClass` L35-42, changed only in form (browser ESM literal, no import — the page cannot `require`). This is the `serve.js` PROBE precedent (`toolkit/lib/serve.js` L16-19: "duplicated rather than required… `tools/check-probe.js` asserts the two agree") — `check-viewer.js` must deep-equal the mirrored table against `require('../toolkit/lib/geo/widths.js').WIDTH_TABLE` (RESEARCH `style-expressions` check).
- ESM import shape: static relative imports only (`import { Map, setWorkerUrl, ... } from './vendor/maplibre-gl.mjs'`); `setWorkerUrl('./vendor/maplibre-gl-worker.mjs')` immediately after. No repo browser-ESM precedent exists (toolkit is CJS; `tools/serve.mjs` is Node ESM) — this file is first-of-kind in that respect, keep it one file, no bundler (VIEW-05).

**What differs / must not copy:** Title shell is a classic (non-module) IIFE with `'use strict'` — viewer is a native ES module (top-level `await` fetch chain per RESEARCH Pattern 3 is acceptable in modules). Never re-derive frozen properties: consume `render_height`/`render_min_height`/`height_source`/`suspect_default`/`hide_3d`/`class`/`name` verbatim (14-LOCKS); the only client derivation is display mapping (class→metres/colour, kind split). Pin name is untrusted: validate `/^[\w.-]+$/` + no `..` before it enters a fetch URL (RESEARCH Pattern 3).

---

### `toolkit/viewer/vendor/*` (4 vendored files, static)

**Analog:** none for procurement. House precedent for *pinned vendored bytes* is the captured build's `captures/live/libs/{draco,basis}/` decoders + hashed chunks — version-pinned files whose identity is proven by SHA-256 (AGENTS.md §SHA-256 byte-identity convention).

**What to copy (procurement discipline, RESEARCH §Standard Stack):** `npm pack maplibre-gl@6.21.0` into scratch, copy `dist/maplibre-gl.mjs`, `dist/maplibre-gl-worker.mjs`, `dist/maplibre-gl.css` + `LICENSE.txt` → `maplibre-gl-LICENSE.txt`. No `package.json` dependency added (pack-copy avoids an install-time-only dep). Record **SHA-256 + byte size of each file** into `tools/check-viewer.js` constants at vendor time (measured `dist.unpackedSize` for the whole tarball is 30,340,171 B — the three dist files are a subset; record actuals, do not estimate).

**What differs:** Unlike the gitignored capture, these files are **committed** (fresh-clone offline use is the point). The check pins their hashes — any byte drift fails closed.

---

### `toolkit/viewer/glyphs/system-sans/*.pbf` + `coverage.json` (generated artifacts)

**Analog:** none. First PBF glyph files in the repo (existing tracked `.pbf` files are Phase 14 raw tile dumps under pin `raw/14/...`, a different thing).

**Conventions to invent minimally (per RESEARCH Pattern 4):** filename is the bucket range (`0-255.pbf` anticipated; one file per 256-bucket present in the fresh-pin enumeration + space). `coverage.json` sidecar: `{font: {path, sha256}, pin, codepoints: [...], ranges: [...]}` — provenance record only; `check-viewer.js` independently decodes the PBFs and never trusts the sidecar. Fontstack name inside the PBF is `system-sans` (matches `text-font: ['system-sans']` and the `glyphs/{fontstack}/{range}.pbf` template — note the template MUST contain both tokens, RESEARCH Pitfall 5).

---

### `tools/build-glyph-subset.py` (utility, transform/batch)

**Analog (role-match):** `tools/blender-export.py` and `tools/klcc-model.py` — the only Python in the repo (verified: exactly these two `*.py` files). Both are Blender-run scripts; `build-glyph-subset.py` is the **first plain-Python tool** and its generator mechanics are first-of-kind (RESEARCH Pattern 4 sketch is the spec).

**What to copy:**
- Header comment block: purpose + usage on the first lines (`blender-export.py` L1-3; `klcc-model.py` L1-3) → `# tools/build-glyph-subset.py — build-time only; ...` + `Usage: python tools/build-glyph-subset.py` (RESEARCH sketch L487).
- Fail-closed argument/error shape: `print("ERROR: --out required", file=sys.stderr); sys.exit(1)` (`blender-export.py` L40-42, `klcc-model.py` L80-82). Exit 1 on missing font coverage / missing codepoint is the Python analogue of the house fail-closed law.
- Module-level constants block style (cf. `klcc-model.py` L22-35): `SIZE, BUFFER, RADIUS, CUTOFF = 24, 3, 8, 0.25` at top.
- `os.makedirs(..., exist_ok=True)` before writing outputs (L63 / L129).
- `main()` + bare `main()` call at module bottom (L75 / L142 — precedents have no `if __name__ == "__main__"` guard; copying the bare call is acceptable, a guard is a harmless improvement to flag in SUMMARY).

**What differs:** Precedents parse args after Blender's `--` separator (`sys.argv.index("--")`, L9-19) — drop that; use plain `sys.argv` parsing (or `argparse`). Precedent imports are Blender-only; new script imports stdlib (`json`, `struct`, `sys`, `os`, `hashlib`) + host-present `PIL`/`numpy`/`fontTools` only — **no new dependencies, no pip install in the committed path** (RESEARCH: generated PBFs are committed, fresh clones need no Python).

---

### `tools/check-viewer.js` (test/gate, request-response + transform) — primary analog

**Analog:** `tools/check-bake-extract.js` (exact shape) + `toolkit/lib/serve-contract.js` (serve-fetch + `--self-check` machinery) + `tools/check-serve-contract.js` (flag dispatch). `tools/check-cli-contract.js` is the spawnSync-verb-case precedent if any CLI verb needs probing — prefer the programmatic `serve()` pattern below; spawn only if RESEARCH's serve-fetch design demands the real CLI.

**Imports pattern** (`check-bake-extract.js` L21-29) — `node:`-prefixed CJS only:
```js
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const process = require('node:process');
const { spawnSync } = require('node:child_process');   // check-bake L25 / check-cli-contract L3
```

**Header pattern** (L1-20): multi-line purpose comment enumerating every check by name, `Usage:` line, `Exit codes: 0 pass, 1 a check failed, 2 harness error.` — copy verbatim in structure.

**Core scaffold patterns to copy:**
- Verdict accumulators + helpers: `REPO = path.resolve(__dirname, '..')`, `failures[]`, `checks{}`, `expect(cond, check, message)`, `mark(name, before)`, `sha256Hex()`, `readJsonSafe/readTextSafe` (L49-79).
- Flag gating: `const FINAL_PIN = process.argv.includes('--final-pin')` (L31) → viewer equivalent `--self-check` dispatch like `tools/check-serve-contract.js` L72-83 (`.catch(e => { console.error('HARNESS ERROR:', e); process.exit(2); })`).
- Repo-local scratch: `fs.mkdtempSync(path.join(REPO, '.tmp-bake-check-'))` (L123) cleaned in `finally` via `fs.rmSync(scratchRoot, { recursive: true, force: true })` (L884-886). (Contrast: `serve-contract.js` self-check uses `os.tmpdir()` L482 — RESEARCH prescribes repo-local; follow the bake precedent.)
- Verdict tail (L887-895): single-line `console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', failures, checks }))`, `return ok ? 0 : 1`, and `main().then(code => process.exitCode = code, e => { console.error('HARNESS ERROR:', e); process.exitCode = 2; })`.
- **`--self-check` negative-fixture shape** (`serve-contract.js` L481-549): run the same scan/probe functions over deliberately-wrong fixtures (in-memory strings with injected CDN/`key=`/contour tokens per RESEARCH) and require each violation marker to go FALSE — house measured-not-declared law. Fixtures are strings, not files: no scratch needed for the scan cases.
- **Programmatic server pattern** (`serve-contract.js` L17-60): `freePort()` (bind 0, close, reuse), `serve(dir, String(port), '127.0.0.1')`, read the non-enumerable `started.server` (serve.js L353-356), close via `closeAllConnections()` + timeout-raced `close()` (L51-59). Raw-path `http.request` helper (L28-39) — no client canonicalisation, so traversal spellings reach the server verbatim.
- **Fragment-assembled forbidden tokens — CRITICAL** (`check-bake-extract.js` L844, L854-862): `new RegExp('fet' + 'ch\\s*\\(|...')`, `'@mapbox/vector' + '-tile'`, `String.fromCharCode(39)` quotes. `check-bake-extract --final-pin`'s `offline-scan` (L867-882) scans **every** `tools/check-*.js` + `toolkit/lib/**` for the vector-tile package name, `pbf` import tokens, and the fixed TileJSON URL — writing those literals plainly in `check-viewer.js` (even in a blocklist) fails the existing gate (RESEARCH Pitfall 7). The glyph decoder must be a hand-rolled protobuf walker; **never import the `pbf` package** (it sits in `package.json` devDependencies L64 for the bake verb only).

**What differs:** Check names are RESEARCH-prescribed (`vendor-pins`, `zero-network-scan`, `serve-fetch`, `fresh-pin-parity`, `glyph-coverage`, `style-expressions`, `query-state`, `attribution`) — each a `mark()` block. `serve-fetch` roots the real server at `builds/ampang` (exists) so mount behaviour is proven root-independently; traversal probes mirror `serve-contract.js` L269-275 spellings adapted to the two prefixes.

---

### `toolkit/lib/serve.js` (modified — middleware, request-response) — self-analog

**Analog:** itself. Changed only by *inserting* the two prefix branches; every copied line below already exists in this file.

**Normalisation to reuse as-is** (L264-285): decode-once with 400 on malformed encoding, backslash→`/`, `path.posix.normalize`, leading-slash guarantee, directory-spelling `index.html` append. The prefix branch goes **after** L285 and **before** the document/containment block (L287+) so viewer query params (`mode`/`labels`) never hit the `?map=` whitelist (L306-313) and build-root documents keep byte-identical behaviour.

**Containment to mirror per mount** (L293-299, L318) — lexical **and** realpath, case-folded (Windows):
```js
const withinRoot = (p2) => p2 === rootNorm || p2.toLowerCase().startsWith(rootNorm.toLowerCase() + path.sep);
if (!withinRoot(f) || (fs.existsSync(f) && !withinRoot(fReal))) { res.writeHead(403); res.end(); return; }
```
Apply the identical pair against each mount root (`toolkit/viewer`, `mods/putrajaya_test/extract`), resolved from `__dirname` (RESEARCH Pattern 2 gives the insertable code).

**Responses/MIME:** reuse the `fs.readFile` tail (L331-338) — `404 ' + p` text body on error, `MIME[path.extname(f)] || 'application/octet-stream'` (table L205-214; `.pbf` absent → octet-stream fallback is acceptable for glyphs, or add an explicit `.pbf` entry — planner's call, RESEARCH Pattern 2), `'Cache-Control': 'no-store'`.

**Must not touch:** startup JSON object (L348-352) — byte-compared by consumers; the non-enumerable `server` handoff (L356) is the precedent for adding capability without changing the enumerable shape. Probe composition (L319-330) untouched.

**Retired-token trap:** `serve-contract.js` `sourceCheck()` (L145-163, marker L341-345) strips comments and requires **zero** `activeMap` identifiers and zero `/__map/` route strings in serve.js code. New code must introduce neither token in code (keep them out of comments too, per RESEARCH Pitfall 6, the safe reading). The new `/__viewer/` + `/__extract/` prefixes do not collide with the `/__map/` 404 probes (L253-258).

---

### `package.json` (modified — config)

**Analog:** existing scripts (L8 `check:capture`, L14-15 `check:geo`/`check:bake`, L29-30 `serve:contract[/:selftest]`).

**Copy:** `"check:viewer": "node tools/check-viewer.js"` inserted among the `check:*` block. Naming law: `check:<kebab>` → `node tools/check-<kebab>.js`, flags appended in the script value (`check:bake` carries `--final-pin`, L15) — do **not** bake `--self-check` into the default script (it is a separate invocation, cf. `serve:contract:selftest` L30 as the naming precedent if the planner wants it scripted).

**What differs:** Nothing else in `package.json` changes — no new dependency for MapLibre (vendored by pack-copy), no Python dependency mechanism exists (host libs only).

---

### Fresh pin + `active.json` flip + `14-artifact-scan.json` refresh (generated data)

**Analog:** `mods/putrajaya_test/extract/2026-12-06T101444Z__pbf/` (tracked pin: `features.geojson`, `manifest.json`, `COVERAGE.md`, `ATTRIBUTION.md`, `raw/window.geojson`, …) produced by the unchanged `bake-extract` verb; base invocation already scripted as `bake:putrajaya` (`package.json` L21).

**What to copy:** RESEARCH Pattern 1 exactly — osmium bin prepended to PATH, PBF **copied in-repo** to the verb's default location (the recorded temp-scratch `--pbf-file` now fails the realpath-aware `insideRepo()` guard), bake **without `--force-pbf`** (in-verb tile-scan→PBF switch embeds the real scan, 14-05 precedent), then refresh `14-artifact-scan.json` (`recordedFromPin` := new pin, `supersedes += [old pin]`, scan numbers from new `manifest.scan`) — without the refresh `check-bake-extract --final-pin` fails `artifact-scan` (RESEARCH Pitfall 4). Never hand-edit `active.json`; the verb flips it last, atomically (14-05 precedent).

---

## Shared Patterns

### Header + exit/verdict discipline (all new `tools/check-*.js`, `tools/*.py`)
**Source:** `tools/check-bake-extract.js` L1-31, L887-895; `tools/check-serve-contract.js` L1-14, L72-83; Python: `tools/blender-export.py` L1-3, L40-42.
**Apply to:** `tools/check-viewer.js`, `tools/build-glyph-subset.py`.
Purpose comment first, `Usage:` + exit codes stated up front; exit 0/1/2 (pass/fail/harness); single JSON verdict `{ok, verdict, failures, checks}`; `HARNESS ERROR:` → exit 2. Python: `print("ERROR: ...", file=sys.stderr); sys.exit(1)` fail-closed.

### Static-string assertions over minified/first-party text
**Source:** `toolkit/lib/serve-contract.js` `sourceCheck()` L145-163; `check-bake-extract.js` offline-scan L837-883.
**Apply to:** `check-viewer.js` (`zero-network-scan`, `style-expressions`, `query-state`, `attribution`).
Scan first-party files as text; assemble forbidden tokens from fragments so the checker doesn't trip its own (or the bake gate's) scan; allowlist = exactly one `https://www.openstreetmap.org/copyright` occurrence.

### Duplicated constant + equality check (mirror law)
**Source:** `toolkit/lib/serve.js` L16-19 (PROBE mirror, asserted by `tools/check-probe.js`); `check-bake-extract.js` L770 (`deepEqual(liveManifest.widthTable, WIDTH_TABLE)`); locked tables in `toolkit/lib/geo/widths.js` L15-42, `heights.js` L31-34.
**Apply to:** `toolkit/viewer/app.js` (WIDTH_TABLE mirror) ↔ `tools/check-viewer.js` (deep-equal against `widths.js`); bbox display constants in `app.js` ↔ active manifest bbox asserted in check (RESEARCH Pattern 3).

### Containment (lexical + realpath, case-folded)
**Source:** `toolkit/lib/serve.js` L293-299, L318.
**Apply to:** both new serve mounts. Never prefix-string-match a raw URL without the realpath second check — symlink/junction escape is the threat (RESEARCH §Security V4).

### Scratch handling
**Source:** `check-bake-extract.js` L123, L884-886 (repo-local `.tmp-*` mkdtemp, `finally` rmSync).
**Apply to:** `check-viewer.js` fixture staging if any files are needed (RESEARCH prescribes in-memory strings for `--self-check` scan fixtures — prefer that; scratch only if a serve fixture root is required, then `builds/ampang` rooting avoids scratch entirely).

### Programmatic server start
**Source:** `toolkit/lib/serve-contract.js` L17-60; `serve.js` L353-356 (non-enumerable `server`).
**Apply to:** `check-viewer.js` `serve-fetch`. Free port via bind-0 probe, `serve()` called directly (no child process), closed in `finally`.

## No Analog Found

| File | Role | Data Flow | Reason |
|------|------|-----------|--------|
| `toolkit/viewer/vendor/maplibre-gl*.mjs/css` | vendored asset | static | First vendored JS runtime in the toolkit tree; procurement + SHA-pinning per RESEARCH §Standard Stack |
| `toolkit/viewer/glyphs/system-sans/*.pbf` | generated artifact | transform | First glyph PBFs in repo; format/generator per RESEARCH Pattern 4 (`glyphs.proto` + tiny-sdf params) |
| `toolkit/viewer/app.js` (MapLibre core) | component | request-response | No MapLibre/GL code anywhere in repo; style/expressions are RESEARCH Pattern 3 + UI-SPEC locked values, UI wiring copies the title shell |

## Git-Tracking Implications (verified against `.gitignore` + `git ls-files`)

- **`.gitignore` today is 5 lines**: `node_modules/`, `captures/`, `upstream-threejs-conference/`, `experiments/`, `builds/`. There is **no `*.pbf` rule**.
- **254 MB working PBF copy** (`mods/putrajaya_test/extract/malaysia-singapore-brunei-latest.osm.pbf`, created by the bake task): NOT ignored — shows as a large untracked file and risks accidental commit/distribution. Locked handling (RESEARCH Pattern 1 step 3): **delete after the bake, before any commit**, and confirm with `git status`. (Optional hardening the planner may add: a narrow ignore for that exact filename — do NOT add a blanket `*.pbf` rule without checking, since pin `raw/*.pbf` tile files are tracked and new pins should stay trackable; tracked files are unaffected by gitignore either way.)
- **Vendored MapLibre dist files**: NOT ignored → tracked on commit (intended: fresh-clone offline). Sizes recorded at vendor time into the check (whole-tarball unpacked size 30,340,171 B; the three dist files + licence are a subset — measure actuals; expect low single-digit MB for the `.mjs` pair, tens of KB CSS).
- **Glyph PBFs**: tracked, small (anticipated single 0-255 bucket over ~54 codepoints).
- **Fresh pin dir + `active.json`**: tracked, per Phase 14 precedent — prior pins (incl. `2026-12-06T101444Z__pbf` features/manifest/raw) are in `git ls-files` today. Old pins stay byte-untouched.

## Metadata

**Analog search scope:** `toolkit/lib/` (serve.js, serve-contract.js, geo/), `tools/` (check-bake-extract.js, check-cli-contract.js, check-serve-contract.js, blender-export.py, klcc-model.py), `mods/ampang/overlay/index.html`, `package.json`, `.gitignore`
**Files scanned:** ~12 read/grepped in full or targeted ranges; repo-wide globs for `*.html`/`*.py`/`toolkit/viewer/**`
**Pattern extraction date:** 2026-12-06
