# Phase 15: Offline MapLibre Viewer - Research

**Researched:** 2026-12-06
**Domain:** Vendored zero-network MapLibre GL JS viewer over the pinned Putrajaya GeoJSON extract, served by the existing stateless `toolkit serve`, preceded by one fresh dated pin bake (road names populated post-WR-09)
**Confidence:** HIGH on serve routing, bake invocation, MapLibre v6.21.0 API/glyph format, and host tooling availability (all verified in-repo / via npm tarball / live host probes this session); MEDIUM on glyph SDF visual fidelity (parameters replicated from tiny-sdf + glyphs.proto, but pixel proof is the Phase 18 browser smoke by locked design)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

#### Viewer Surface, Data & Names
- Viewer location: **inside the toolkit tree** at `toolkit/viewer/` (user override in discuss — replaces the `mods/putrajaya_test/viewer/` default), opened through the existing stateless `toolkit serve`; serve routing extended only if needed, no new server process, no bundler (VIEW-05).
- Road names: bake **one fresh dated pin** with the fixed bake code as the phase's early task (same recorded PBF prerequisites from 14-03; osmium present, scratch PBF path recorded in `14-artifact-scan.json`) and flip `active.json`. Census counts expected identical to the Phase 14 pin except populated `name` fields; parity asserted by check. The Phase 14 pin remains historical/untouched.
- MapLibre procurement: vendor pinned dist files (`maplibre-gl.mjs` + CSS + worker, v6.21.0) into the viewer tree with licence notice; `setWorkerUrl()` to the vendored worker. Zero CDN, works from a fresh clone.
- Opening camera: pitched oblique overview (~50° pitch, slight bearing) framing the full 2400×2000 m bbox; drag-pan/rotate/pitch + zoom, compact navigation control, no sidebars — a QA surface, not a product UI.

#### Style & Colour Encoding
- Buildings: height-ramped cyan→magenta `fill-extrusion` colour on resolved `render_height` (fixed heights — `fill-extrusion-height` from the frozen property, no zoom interpolation), ramp stops anchored to the actual data distribution (5 m fallback mass dim cyan; measured tall buildings climb to magenta). Base from `render_min_height` per the frozen schema.
- Height-source toggle: ramp is the opening view; a labelled toggle switches extrusions to source colours (measured / levels-derived / default) driven by per-building `height_source`, with a small legend.
- Roads: drivable classes only (paths/tracks omitted from this QA surface); line width from the locked `WIDTH_TABLE` with a visibility floor for minor/service, colour by highway-class family (expressway hot magenta → local streets dim cyan-grey) in the cyberpunk palette.
- Backdrop/water/labels: near-black navy background (no basemap source of any kind), flat deep-blue water; road-name symbol labels on drivable ways from the fresh pin, glyphs vendored locally as a subset covering characters present in extract names (zero network; generation method recorded in plan/SUMMARY).

#### Verification, Data Contract & State
- Data path: viewer reads the pin pointer at runtime (`active.json` → active pin `features.geojson`, split client-side by `kind` building/road/water) — flipping the active pin updates the viewer with no rebuild and no snapshot copy. Serve-path mapping between `toolkit/viewer/` and `mods/putrajaya_test/extract/` is solved in plan against `serve.js` stateless routing without introducing process-global state.
- Zero-network proof (VIEW-02): phase-owned automated check — string scan of viewer files (no external `http(s)` hosts, CDN, `key=`, `contour`/`raster-dem`/`terrain` tokens) plus local-serve asset-fetch assertions (every request relative/same-origin). The full blocked-network browser smoke is recorded into the Phase 18 gate row (GATE-03) — an explicit split, not a silent drop.
- Fresh-pin timing: first task of the phase (before viewer data wiring), reusing recorded prerequisites; re-download of the Geofabrik PBF tasked only if the recorded scratch file is gone.
- State persistence: MapLibre `hash: true` camera state plus toggle/labels read from URL query params on load (shareable QA links); no server-side state.

### OpenCode's Discretion
- Exact ramp stop values (anchored to the measured distribution in the fresh pin), class-family colour hex values within the cyberpunk palette, glyph-subset generation mechanics, check script shape (house `tools/check-*.js` pattern), serve URL shape for the viewer.

### Deferred Ideas (OUT OF SCOPE)
- Blocked-network browser smoke and extract≡viewer≡game parity — Phase 18 gate rows (recorded split in VIEW-02), not Phase 15 scope.
- PMTiles/MVT viewer source formats, minimap rendering in viewer, measurement tools, layer-switcher panels — future creation-tool polish; the Phase 15 surface stays a single-purpose QA viewer.
- Game-side rendering of any of this (roads paint, fillers) — Phases 16–17.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| VIEW-01 | Standalone offline viewer (vendored pinned MapLibre + worker): dark local style, no basemap/hosted style, class-coloured roads, `fill-extrusion` buildings ramped by height, flat water, OSM attribution, pitched camera | §Standard Stack, §Architecture Patterns (style object + expressions), UI-SPEC hex/stops consumed verbatim; vendor via `npm pack maplibre-gl@6.21.0` [VERIFIED: npm registry] |
| VIEW-02 | No contour/DEM, hosted style, CDN, vendor host, or API-key string; zero network requests — string scan + blocked-network smoke | §Validation Architecture (scan rules incl. single attribution-URL allowlist, serve-fetch assertions, `--self-check` negative fixtures); browser smoke honestly deferred to Phase 18 GATE-03 per CONTEXT |
| VIEW-03 | Toggle height-source colouring (measured / levels-derived / default) from per-building provenance | `setPaintProperty` colour-expression swap only; source `case` keys off frozen `height_source`+`suspect_default` (UI-SPEC UC-3); runtime legend counts |
| VIEW-04 | Road-name labels on drivable ways, offline from baked names (QA aid only) | §Glyph-Subset Path: Python fontTools/Pillow generator replicating tiny-sdf parameters; anticipated set is ASCII-only, one 256-bucket (re-enumerate from fresh pin per UC-9) |
| VIEW-05 | Served by existing stateless `toolkit serve`, no new server process or bundler | §Serve Routing: two immutable static prefixes `/__viewer/` + `/__extract/` in `toolkit/lib/serve.js`; build-root serving untouched |
</phase_requirements>

## Project Constraints (from AGENTS.md)

- **Tech stack**: Node.js tooling (matches existing scripts); MCP server in Node; Blender (GLB/KTX2 export) for asset authoring; game build stays as captured (no rebuild). [VERIFIED: AGENTS.md]
- **Compatibility**: All map/data mods must load in the captured build unchanged — formats must match exactly what the bundle's loaders expect (validated via verification scripts + boot test). [VERIFIED: AGENTS.md]
- **Legal/ownership**: Game assets and bundle are third-party copyrighted work; mods are for personal use; no public redistribution. [VERIFIED: AGENTS.md]
- **Fragility**: Hashed filenames and WASM decoders are version-pinned; a future live-site rebuild invalidates bundle-derived knowledge — docs must record bundle offsets/names alongside semantic meaning. [VERIFIED: AGENTS.md]
- **Performance**: New map must keep the game's draw-call/budget conventions (city-kit instancing, KTX2 textures) or it won't run smoothly on WebGPU. (Viewer-side analogue: one parsed GeoJSON, no per-frame refetch — UI-SPEC data contract.) [VERIFIED: AGENTS.md]
- **GSD workflow enforcement**: file changes go through GSD entry points (`$gsd-fast`/`$gsd-quick`/`$gsd-debug`/`$gsd-execute-phase`), not direct edits outside a workflow. [VERIFIED: AGENTS.md]
- House tooling conventions the planner must preserve: `node:`-prefixed core imports; purpose-header comment on line 1; exit codes 0/1/2 (pass/fail/harness); self-contained check scripts with JSON verdicts and `--self-check` negative fixtures (`tools/check-serve-contract.js` precedent); duplicated-constant-with-check pattern (`serve.js` PROBE mirror asserted by `tools/check-probe.js`). [VERIFIED: codebase grep + AGENTS.md conventions]

## Summary

Phase 15 is small in surface but has four sharp edges, all now measured rather than assumed. **(1) The fresh-pin bake cannot be run with the recorded 14-03 command as-is**: the post-review `insideRepo()` guard in `toolkit/lib/bake-extract.js` now rejects `--pbf-file` paths outside the repo, and osmium is not on `PATH` in a fresh shell (it lives in the micromamba env at `C:\Users\C-Fu\AppData\Local\Temp\opencode\bake14-tools\osmium-env\Library\bin\osmium.exe`, verified 1.19.1). The scratch PBF itself still exists at its recorded path with the recorded byte size (254,374,271) [VERIFIED: live host probe]. The executable recipe is: prepend that bin dir to PATH, **copy** the PBF into the repo at the verb's default location (`mods/putrajaya_test/extract/malaysia-singapore-brunei-latest.osm.pbf`), run the verb **without `--force-pbf`** so the in-verb tile scan → PBF switch embeds the scan exactly as the Phase 14 final pin did, delete the copy, then refresh `14-artifact-scan.json.recordedFromPin` (the 14-05 precedent — without this, `check-bake-extract --final-pin` fails `artifact-scan` on the stale pointer). Expected parity vs `2026-12-06T101444Z__pbf` is exact: same 485/1442/4 counts, byte-identical geometry and properties per feature index, with road `name` the **only** differing field (null → populated) [VERIFIED: `bake-extract.js` WR-09 name-preservation code + old pin census]. **(2) Serve routing**: `toolkit/lib/serve.js` today maps URL path → file under one build root (default `latestBuild()`) with realpath containment — there is no way for `toolkit/viewer/` or `mods/.../extract/` to be reached. The smallest stateless extension is two immutable prefix mounts (`/__viewer/` → `toolkit/viewer/`, `/__extract/` → `mods/putrajaya_test/extract/`) evaluated per-request after path normalisation and before build-root containment, reusing the existing MIME/readFile tail. The pin pointer stays client-resolved at runtime (`/__extract/active.json` → `/__extract/<pin>/features.geojson`), so the server itself remains pure path→file with no mutable state and the builds/ contract (metro/ampang rows, Phase 18 dependency) is untouched. **(3) MapLibre v6.21.0** is verified current on npm (`latest`, modified 2026-12-04) [VERIFIED: npm registry]; its style validator requires **both** `{fontstack}` and `{range}` tokens in the glyphs template (verified in the shipped dist), so the template is `glyphs/{fontstack}/{range}.pbf`, not the literal `glyphs/system-sans/{range}.pbf` shape sketched in UI-SPEC — same intent, validator-legal form. **(4) Glyphs are the riskiest item and are solvable on this host**: Python 3.13.15 with fontTools 4.67.0, Pillow 13.0.0 and numpy 2.5.4 are present [VERIFIED: live probe], Segoe UI (`C:\Windows\Fonts\segoeui.ttf`) is available and matches the UI-SPEC system stack, and the anticipated name character set (from the old pin's raw osmium window, same PBF file) is 54 codepoints, **all ASCII (32–125), a single 0–255 bucket** [VERIFIED: live probe of `raw/window.geojson` — anticipation only; the contract enumeration is from the fresh pin per UC-9]. A small Python generator replicating tiny-sdf's verified parameters (24px, buffer 3 — matching `glyphs.proto`'s "border of 3 pixels" — radius 8, cutoff 0.25) and hand-encoding the 7-field protobuf schema produces the subset PBF with no new dependencies; `@mapbox/glyph-pbf` no longer exists on npm (404, verified).

**Primary recommendation:** Bake first via the copy-into-repo in-verb-switch invocation (§Fresh-Pin Bake), refresh the artifact pointer, then add the two serve prefixes, vendor MapLibre by `npm pack` copy, generate glyphs after enumerating the fresh pin's name codepoints, and prove everything with one house-style `tools/check-viewer.js` (scan + serve-fetch + parity + glyph-decode + static expression assertions, `--self-check` negative fixtures) — leaving only pixel-level label/toggle proof to the Phase 18 browser smoke, as locked.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Static file delivery (page, vendor dist, glyphs, pin JSON) | API / Backend (`toolkit/lib/serve.js`) | — | The existing stateless server is the only HTTP tier; viewer rides it via two path prefixes (VIEW-05 locked) |
| Pin-pointer resolution (`active.json` → pin dir) | Browser / Client (`app.js` fetch chain) | Database / Storage (extract tree on disk) | CONTEXT locks runtime pointer reads with no rebuild/snapshot; server stays pure path→file, pin name is URL data, not server state |
| GeoJSON parsing + `kind` split | Browser / Client (MapLibre worker via inline style sources) | — | ~1.2 MB pinned file parsed once at load; split into building/road/water sources client-side per CONTEXT |
| Height ramp / source-colour encoding | Browser / Client (MapLibre paint expressions) | — | Frozen `render_height`/`height_source` consumed verbatim; toggle is a paint-property swap, never a refetch or re-resolution |
| Road widths/colours, labels | Browser / Client (line/symbol layers) | — | `WIDTH_TABLE` values are locked constants mirrored in `app.js` (serve.js PROBE-duplication precedent); glyph bitmaps are vendored static files |
| Fresh-pin production | API / Backend tooling (`bake-extract` verb + osmium) | Database / Storage (dated pin dirs, `active.json`) | Network confined to the bake verb (BAKE-05); with the PBF copy + in-verb switch the only network use is the tile pre-scan fetch |

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `maplibre-gl` | **6.21.0** (verified: npm `latest`, `time.modified 2026-12-04`) [VERIFIED: npm registry] | Viewer renderer: `fill-extrusion`, line/symbol layers, controls | Locked by CONTEXT/UI-SPEC; STACK.md fallback is `5.24.1` (`latest-5`) only if a v6 API surprise blocks the spike — none found this session (all needed APIs verified in the 6.21.0 `.d.ts`, §MapLibre API Verification) |
| MapLibre dist files | `dist/maplibre-gl.mjs`, `dist/maplibre-gl-worker.mjs`, `dist/maplibre-gl.css`, `LICENSE.txt` | Vendored runtime (no bundler, no `node_modules` resolution at serve time) | Tarball listing verified via `npm pack` [VERIFIED: npm registry]; `maplibre-gl-shared.mjs` is a dependency of the main/worker bundles — the three named files are the complete unbundled set per STACK.md, and the worker must be wired via `setWorkerUrl()` [CITED: .planning/research/STACK.md] |
| Python `fontTools` | 4.67.0 (present on host) [VERIFIED: live probe] | Font cmap/metrics inspection for glyph generation | Build-time only; generated `.pbf` files are committed artifacts, so fresh clones need no Python |
| Python `Pillow` | 13.0.0 (present; FreeType backend verified `freetype2: True`, raqm absent — irrelevant for single glyphs) [VERIFIED: live probe] | Rasterize glyphs at 24px for SDF computation | Build-time only, same as above |
| Python `numpy` | 2.5.4 (present) [VERIFIED: live probe] | Brute-force signed-distance computation over ~40×40 bitmaps (scipy absent, unnecessary at this scale) [VERIFIED: live probe] | Build-time only |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `tiny-sdf` (reference only, **not** a dependency) | 1.0.2 [VERIFIED: npm registry] | Source of the canonical SDF parameters/mapping the Python generator replicates: fontSize 24, buffer 3, radius 8, cutoff 0.25, value `255 − 255·(d/8 + 0.25)` [VERIFIED: tarball source read] | Never import it — it requires a DOM canvas (`document.createElement('canvas')`) and cannot run headless in Node here; replicate its math in Python (§Glyph-Subset Path) |
| `osmium` CLI | 1.19.1 at `...\bake14-tools\osmium-env\Library\bin\osmium.exe` [VERIFIED: live probe] | PBF → window GeoJSON leg inside `bake-extract` | Fresh-pin bake only; must be prepended to PATH in the bake shell (not on PATH by default) |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Vendored dist copy via `npm pack` | Add `maplibre-gl` as a devDependency and copy from `node_modules` at vendor time | Equivalent bytes; pack-copy avoids a `package.json` dependency whose only purpose is one-time file copying, and keeps the runtime independent of `npm install` (fresh-clone viewer). Record SHA-256 of the three vendored files in the check either way |
| Python glyph generator | Browser-side `tiny-sdf` + canvas in a headless Chrome | Works but needs a browser harness to render fonts; Pillow/FreeType is already on the host and scriptable. Canvas route also reintroduces a browser dependency into a build-time step |
| Python glyph generator | Vendored prebuilt OpenMapTiles glyph ranges (e.g. downloaded `0-255.pbf`) | Rejected: UI-SPEC locks the subset to exactly the codepoints present in active-pin names (+space) from the system-stack face; prebuilt buckets are a broader charset in a different font under the wrong stack name |
| Python glyph generator | HTML-overlay labels projected per frame (option c) | Viable fallback only: contradicts the locked symbol-layer contract (§Interaction: line placement, `allow-overlap:false`, layer visibility toggle) and hand-rolls declutter/rotation. Keep as recorded contingency if the SDF spike fails visually at Phase 18 |
| In-verb-switch bake (no `--force-pbf`) | `--force-pbf` bake | `--force-pbf` writes a synthetic forced scan record (`affectedPct 0`, `why: forced-pbf`) instead of the embedded tile scan, breaking `manifest.scan` parity with `14-artifact-scan.json` and forcing larger artifact surgery (§Pitfall 3). The in-verb switch is the 14-05-proven path |

**Installation (author-time only, nothing is added to `package.json`):**
```powershell
# Vendor MapLibre: npm pack into scratch, copy the three dist files + licence
npm pack maplibre-gl@6.21.0 --pack-destination $env:TEMP\ml-vendor
# copy package/dist/maplibre-gl.mjs, maplibre-gl-worker.mjs, maplibre-gl.css -> toolkit/viewer/vendor/
# copy package/LICENSE.txt -> toolkit/viewer/vendor/maplibre-gl-LICENSE.txt
# Record SHA-256 of each copied file in tools/check-viewer.js constants (measured at vendor time)
```
**Version verification:** `npm view maplibre-gl version` → `6.21.0`, `dist-tags.latest = 6.21.0`, `latest-5 = 5.24.1`, modified 2026-12-04 [VERIFIED: npm registry, this session].

## Architecture Patterns

### System Architecture Diagram

```text
FRESH-PIN BAKE (phase task 1, network confined to this verb)
  Geofabrik PBF (temp scratch, 254374271 B)
        │  copy (insideRepo guard forces an in-repo path)
        ▼
  mods/putrajaya_test/extract/malaysia-singapore-brunei-latest.osm.pbf
        │  node toolkit/index.js bake-extract --center 2.934,101.681
        │    --bbox 2400x2000 --out mods/putrajaya_test/extract
        │    --pbf-file mods/putrajaya_test/extract/malaysia-singapore-brunei-latest.osm.pbf
        │  (tiles fetched → pre-scan >1% → in-verb PBF/osmium switch)
        ▼
  NEW dated pin dir (features.geojson with names, manifest, COVERAGE)
        │  verb flips active.json last (atomic rename)
        ▼
  14-artifact-scan.json recordedFromPin refresh (+supersedes append) ──► check-bake --final-pin scans parity

RUNTIME VIEWER (zero network)
  Browser ──GET /__viewer/──► serve.js prefix ──► toolkit/viewer/index.html
     │                              │  ./app.js, ./vendor/maplibre-gl.mjs (+worker via setWorkerUrl)
     │                              │  glyphs/{fontstack}/{range}.pbf  (worker requests)
     └──GET /__extract/active.json─► serve.js prefix ──► mods/.../extract/active.json {pin}
     └──GET /__extract/<pin>/features.geojson ──► pinned features
            │  app.js: validate pin name → fetch → split by kind → counts/legend
            ▼
     MapLibre Map (inline style, no basemap source): bg → water → road casing → road surface
            → fill-extrusion buildings → road-name symbol labels
            toggle = setPaintProperty colour swap; labels = setLayoutProperty visibility
            hash:true writes #zoom/lat/lng/bearing/pitch; ?mode=/?labels= via replaceState

GAME BUILDS (unchanged)
  Browser ──GET / ?map=metro|ampang, /maps/<world>/...──► serve.js build root (latestBuild/builds/<dir>)
            (prefix branches never match these paths; document whitelist untouched)
```

### Recommended Project Structure

```text
toolkit/
├── viewer/                      # NEW — static QA surface (VIEW-05)
│   ├── index.html               # full-bleed #map, panel, overlay card; ./vendor/maplibre-gl.css
│   ├── app.js                   # ESM: fetch chain, style object, toggle/labels wiring
│   ├── vendor/
│   │   ├── maplibre-gl.mjs      # vendored 6.21.0 dist (sha256-pinned in check)
│   │   ├── maplibre-gl-worker.mjs
│   │   ├── maplibre-gl.css
│   │   └── maplibre-gl-LICENSE.txt
│   └── glyphs/
│       └── system-sans/
│           ├── 0-255.pbf        # generated subset (buckets per fresh-pin enumeration)
│           └── coverage.json    # generator sidecar: font, codepoints, ranges (provenance, not runtime input)
├── lib/
│   ├── serve.js                 # EDIT: two prefix mounts (see §Serve Routing)
│   └── bake-extract.js          # unchanged this phase
└── index.js                     # unchanged (no new serve flags needed)
tools/
├── check-viewer.js              # NEW — phase gate (house pattern, --self-check)
└── build-glyph-subset.py        # NEW — build-time glyph generator (provenance tool)
mods/putrajaya_test/extract/
├── active.json                  # flipped by bake verb to the fresh pin
├── 2026-12-06T101444Z__pbf/     # historical, byte-untouched (parity reference)
└── <fresh pin>/                 # NEW dated pin from task 1
```

### Pattern 1: Fresh-pin bake via copy-into-repo + in-verb switch (no `--force-pbf`)

**What:** Reuse the recorded PBF bytes and prerequisites, but satisfy the post-review containment guard and preserve the embedded tile scan.
**When to use:** Phase task 1, before any viewer wiring (CONTEXT locks this ordering).
**Example:**
```powershell
# 0. Prerequisites (verified present this session; re-verify in-task)
$env:PATH = 'C:\Users\C-Fu\AppData\Local\Temp\opencode\bake14-tools\osmium-env\Library\bin;' + $env:PATH
osmium --version   # expect: osmium version 1.19.1
# scratch PBF must exist at 254374271 bytes:
#   C:\Users\C-Fu\AppData\Local\Temp\opencode\bake14-pbf\malaysia-singapore-brunei-latest.osm.pbf
# If gone: curl -O https://download.geofabrik.de/asia/malaysia-singapore-brunei-latest.osm.pbf
#          into the extract root instead, and record the drift risk (see Pitfall 8).

# 1. Copy into the repo (the verb's --pbf-file guard is insideRepo(), realpath-aware;
#    a junction/symlink to temp would resolve outside and fail — a real copy is required)
Copy-Item '<scratch>\malaysia-singapore-brunei-latest.osm.pbf' `
  'mods\putrajaya_test\extract\malaysia-singapore-brunei-latest.osm.pbf'

# 2. Bake through the in-verb switch (NO --force-pbf): tiles fetched, pre-scan
#    decides pbf, osmium leg runs on the copy, tile scan embedded in manifest.scan
node toolkit/index.js bake-extract --center 2.934,101.681 --bbox 2400x2000 `
  --out mods/putrajaya_test/extract `
  --pbf-file mods/putrajaya_test/extract/malaysia-singapore-brunei-latest.osm.pbf

# 3. Remove the 254 MB working copy (untracked; .gitignore has no *.pbf entry —
#    it must not survive into a commit)
Remove-Item 'mods\putrajaya_test\extract\malaysia-singapore-brunei-latest.osm.pbf'

# 4. Refresh the phase artifact pointer (14-05 precedent), then gate:
#    recordedFromPin := <new pin>; supersedes += ["2026-12-06T101444Z__pbf"];
#    scan numbers := new manifest.scan (containmentRemoved: carry from bake payload scan)
node tools/check-bake-extract.js --final-pin
```
**Why not `--force-pbf`:** it bypasses the tile pre-scan (`scanOverride: null` → forced record with `why: 'forced-pbf'`, zeroed detectors) [VERIFIED: `bake-extract.js` `processIntermediates` forcedPbf branch], which breaks the `artifact-scan` check's `affectedPct`/`pathDecision` equality against `14-artifact-scan.json`. The 14-05 summary records exactly this deviation and its fix. [CITED: 14-05-SUMMARY.md]
**Fallback if osmium/PBF are unavailable in the execution environment:** `--force-pbf --pbf-geojson mods/putrajaya_test/extract/2026-12-06T101444Z__pbf/raw/window.geojson` (inside-repo ingress, names preserved by `mapOsmiumFeatures`) produces identical features/counts without osmium or network — but the manifest scan record becomes forced-pbf and provenance says "from stored export". Documented fallback only; CONTEXT locks the PBF prerequisites path.

**Expected parity (asserted by check, §Validation Architecture):** identical to `2026-12-06T101444Z__pbf` — buildings 485, roads 1442, water 4, drivable 1197, identical `roadsByClass`, heights (measured 7 / levels 14 / default 464), validity dropped 2 (0.4107%), hide3d 0 [VERIFIED: active pin manifest]. Feature-by-feature: same order (frozen sort), same geometry bytes, same properties except road `name` (null → string-or-null). `featuresSha256` necessarily differs. Era-aware redecode: `redecodePin` detects the era from stored features (any non-null road name → preserve) [VERIFIED: `bake-extract.js` WR-09 block], so the fresh pin redecode-parities under its own semantics and the old pin still parities under nulls — `check-bake-extract` `redecode-parity` stays green on both eras, and `--final-pin` lock assertions (heightResolver/widthTable/banner-iff at 95.7% fallback share) pass against the fresh pin because current bake code writes the locked constants. [VERIFIED: tools/check-bake-extract.js final-pin section]

### Pattern 2: Serve prefix mounts (the UC-8 resolution)

**What:** Two immutable, path-only mounts in `toolkit/lib/serve.js`, evaluated per request. No pin resolution, caching, or mutable state on the server — the client resolves `active.json`.
**When to use:** The only serve change this phase. `toolkit/index.js` needs no flag changes (the `serve` verb already takes an optional dir + `--port/--host/--probe`).
**Current state (verified by reading `serve.js`):** static root is the deployed build dir (`dirArg || latestBuild()` → newest `builds/<dir>`); handler decodes once, backslash→`/`, `posix.normalize`, appends `index.html` for directory spellings, then document-whitelist (`?map=` ∈ {metro, ampang}) for build-root documents only, then realpath containment under the build root, then `fs.readFile` with a MIME table (`.pbf` absent → `application/octet-stream` fallback, acceptable for glyphs; optionally add an explicit `.pbf` entry).

**Exact route shapes (canonical URL space):**
```
GET /__viewer/                                  → toolkit/viewer/index.html
GET /__viewer/app.js                            → toolkit/viewer/app.js
GET /__viewer/vendor/maplibre-gl.mjs            → toolkit/viewer/vendor/maplibre-gl.mjs
GET /__viewer/vendor/maplibre-gl-worker.mjs     → toolkit/viewer/vendor/maplibre-gl-worker.mjs
GET /__viewer/vendor/maplibre-gl.css            → toolkit/viewer/vendor/maplibre-gl.css
GET /__viewer/glyphs/system-sans/0-255.pbf      → toolkit/viewer/glyphs/system-sans/0-255.pbf
GET /__extract/active.json                      → mods/putrajaya_test/extract/active.json
GET /__extract/<pin>/features.geojson           → mods/putrajaya_test/extract/<pin>/features.geojson
```
**Example (insert after the existing normalisation + directory-spelling append, before the build-root document/containment logic):**
```js
// Viewer mounts (Phase 15, VIEW-05): two immutable static prefixes resolved
// per-request from __dirname. No pin state is kept here — the viewer page
// reads the pointer itself (active.json → <pin>/features.geojson), so flipping
// the active pin needs no server restart and no rebuild.
const REPO_ROOT = path.join(__dirname, '..', '..');
const VIEWER_MOUNTS = [
  ['/__viewer/', path.join(REPO_ROOT, 'toolkit', 'viewer')],
  ['/__extract/', path.join(REPO_ROOT, 'mods', 'putrajaya_test', 'extract')],
];
// inside the request handler, after `p` is normalised and dir-spelling appended:
for (const [prefix, mountRoot] of VIEWER_MOUNTS) {
  if (p === prefix.slice(0, -1)) p += '/index.html';       // /__viewer → its index
  if (!p.startsWith(prefix)) continue;
  const rel = p.slice(prefix.length);
  const f = path.resolve(mountRoot, rel);
  // per-mount containment: lexical + realpath (mirrors withinRoot below)
  let mReal = mountRoot; try { mReal = fs.realpathSync.native(mountRoot); } catch {}
  let fReal = f; try { fReal = fs.realpathSync.native(f); } catch {}
  const inMount = (x) => x === mReal || x.toLowerCase().startsWith(mReal.toLowerCase() + path.sep);
  if (!inMount(path.resolve(f)) || (fs.existsSync(f) && !inMount(fReal))) { res.writeHead(403); res.end(); return; }
  fs.readFile(f, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('404 ' + p); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
  return;
}
```
**Why this placement is safe (verified against `serve-contract.js`):**
- Path is already decode-once + posix-normalised, so `/__viewer/../extract/...` collapses to `/extract/...` (no prefix match → build root → 404) and `%2e%2e` spellings are decoded before normalisation. Backslashes are converted. The per-mount realpath check is defence in depth for symlink/junction escapes, mirroring the existing `withinRoot` logic.
- The `?map=` document whitelist must **not** govern viewer documents (viewer query params are `mode`/`labels`; the whitelist exists for the game title shell). Branching before the `isDoc` block achieves this; build-root documents keep the existing behaviour bit-for-bit.
- `serve-contract.js` `sourceCheck()` greps serve.js code (comment-stripped) for the retired global identifier and the retired control-route string and requires zero — the new code must not reintroduce either token (including in comments that survive stripping caution: keep the words out entirely). Prefixes `/__viewer/` and `/__extract/` do not collide with the probes for `/__map/...` 404 behaviour. [VERIFIED: toolkit/lib/serve-contract.js]
- Probe mode (`/__lm-probe.js`, composed entry) is untouched: prefix branch matches only the two new prefixes.
- Startup JSON: **do not change** — the startup object is byte-compared by consumers (non-enumerable `server` precedent in the same function). The viewer URL is deterministic: `<origin>/__viewer/`.
- Alternative rejected: serving the repo root (`serve .`) — exposes the whole tree, breaks the root-document semantics for game builds, and forces a different invocation per surface. The pin pointer is resolved by the client, so two narrow mounts are strictly smaller than one repo-wide mount.

### Pattern 3: Viewer data flow + inline style (client-side kind split)

**What:** Page code fetches the pointer chain itself (giving exact `{attemptedUrl}` error copy and runtime legend counts), splits by frozen `kind`, and builds an inline MapLibre style object with **no basemap source**.
**When to use:** `toolkit/viewer/app.js` structure; the style/expressions below are the locked UI-SPEC contract.

```js
import { Map, setWorkerUrl, NavigationControl, AttributionControl } from './vendor/maplibre-gl.mjs';
setWorkerUrl('./vendor/maplibre-gl-worker.mjs');

const ACTIVE_URL = '/__extract/active.json';
let active;
try { active = await (await fetch(ACTIVE_URL)).json(); }
catch { showError('No pinned extract found',
  `The viewer could not load the pin pointer at ${ACTIVE_URL}. Run the bake verb to create a pin, then reload.`); }
// Pin name is untrusted URL data: validate before it enters a fetch URL.
if (!active || !/^[\w.-]+$/.test(active.pin || '') || (active.pin || '').includes('..')) { /* same error state */ }
const FEATURES_URL = `/__extract/${active.pin}/features.geojson`;
let fc;
try { fc = await (await fetch(FEATURES_URL)).json(); }
catch { showError('Extract data could not be read',
  `The active pin's features.geojson is missing or malformed at ${FEATURES_URL}. Re-bake the pin, then reload.`); }

// Split once by frozen kind (CONTEXT). Derived DISPLAY props only — never re-derived heights/classes:
const byKind = { building: [], road: [], water: [] };
for (const f of fc.features) byKind[f.properties.kind]?.features?.push(f); // (build FeatureCollections)
// roads: f.properties._w = WIDTH_TABLE_VIEWER[parentClass(f.properties.class)].width  (strip *_link, fallback minor)
// counts for legend/honesty caption computed here from the fetched features (never hard-coded)

const RAMP = ['interpolate', ['linear'], ['get', 'render_height'],
  5, '#17677F', 15, '#0E8FB5', 30, '#4F46E5', 60, '#9333EA', 100, '#D946EF'];
const SOURCE_CASE = ['case',
  ['any', ['==', ['get', 'height_source'], 'height'],
          ['all', ['==', ['get', 'height_source'], 'tile'], ['==', ['get', 'suspect_default'], false]]], '#2EE6A8',
  ['==', ['get', 'height_source'], 'levels'], '#FBBF24',
  '#64748B'];
const WIDTH_EXPR = ['case', /* class → WIDTH_TABLE metres, *_link stripped to parent (see UI-SPEC §Color) */];
const ROAD_COLOUR = ['case', /* family: motorway|trunk #FF2D95 · primary|secondary #A78BFA ·
                             tertiary|minor|residential|unclassified #38BDF8 · service #7D94A8 · default #7D94A8 */];
const roadWidth = (zoomStops) => ['interpolate', ['linear'], ['zoom'],
  12, ['max', 1, ['*', 0.10, WIDTH_EXPR]], 14, ['max', 1.5, ['*', 0.20, WIDTH_EXPR]], 17, ['max', 2, ['*', 0.80, WIDTH_EXPR]]];

const style = {
  version: 8,
  glyphs: 'glyphs/{fontstack}/{range}.pbf',   // BOTH tokens required by the v6 validator (verified in dist)
  sources: {
    buildings: { type: 'geojson', data: { type: 'FeatureCollection', features: byKind.building } },
    roads:     { type: 'geojson', data: { type: 'FeatureCollection', features: byKind.road } },
    water:     { type: 'geojson', data: { type: 'FeatureCollection', features: byKind.water } },
  },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': '#070510' } },
    { id: 'water', type: 'fill', source: 'water', paint: { 'fill-color': '#0B3D66' } },
    { id: 'road-casing', type: 'line', source: 'roads',
      filter: ['in', ['get', 'class'], ['literal', DRIVABLE]],
      paint: { 'line-color': '#070510', 'line-width': ['+', roadWidth(), 2] } },
    { id: 'road-surface', type: 'line', source: 'roads',
      filter: ['in', ['get', 'class'], ['literal', DRIVABLE]],
      paint: { 'line-color': ROAD_COLOUR, 'line-width': roadWidth() } },
    { id: 'bld-3d', type: 'fill-extrusion', source: 'buildings',
      filter: ['!=', ['get', 'hide_3d'], true],
      paint: { 'fill-extrusion-color': RAMP, 'fill-extrusion-height': ['get', 'render_height'],
               'fill-extrusion-base': ['get', 'render_min_height'], 'fill-extrusion-opacity': 0.9 } },
    { id: 'road-labels', type: 'symbol', source: 'roads', minzoom: 13, maxzoom: 18,
      filter: ['all', ['in', ['get', 'class'], ['literal', DRIVABLE]],
                      ['!=', ['get', 'name'], null], ['!=', ['get', 'name'], '']],
      layout: { 'symbol-placement': 'line', 'text-font': ['system-sans'],
                'text-field': ['get', 'name'],
                'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10, 14, 12, 16, 14],
                'text-allow-overlap': false, 'text-ignore-placement': false },
      paint: { 'text-color': '#E2E8F0', 'text-halo-color': '#070510',
               'text-halo-width': 1.5, 'text-halo-blur': 0.4 } },
  ],
};
```
Notes for the planner (all verified or UI-SPEC-locked):
- `hide_3d` filter: frozen property is boolean; `['!=', ['get','hide_3d'], true]` keeps `false`/missing. UI-SPEC locks "filter `hide_3d: true` out".
- Toggle: `map.setPaintProperty('bld-3d', 'fill-extrusion-color', SOURCE_CASE | RAMP)` + legend DOM swap + `history.replaceState` preserving `location.hash`. No refetch (data parsed once). Labels: `map.setLayoutProperty('road-labels', 'visibility', 'none'|'visible')` + checkbox + `?labels=` sync.
- Camera: construct `Map` with `hash: true`, `minZoom: 11`, `maxZoom: 18`, `maxPitch: 70`, paved defaults (bbox centre, zoom ~14, pitch 50, bearing −20). After load: **only if `location.hash` is empty**, `map.fitBounds([[west,south],[east,north]], { padding: 48, duration: 0 })` then `map.jumpTo({ pitch: 50, bearing: -20 })` (jumpTo preserves centre/zoom when omitted — deterministic regardless of `fitBounds` pitch-option support, see Assumption A4). Opening bbox constants come from the UI-SPEC/manifest: west 101.670194, south 2.925007, east 101.691806, north 2.942993 (read from the fetched pin's manifest? The viewer fetches only `features.geojson` per contract — hard-code the locked bbox in `app.js` from UI-SPEC; it is a display constant, and the check asserts it equals the active manifest bbox). Prefer deriving from fetched feature coordinates? No — UI-SPEC locks the manifest bbox numbers; assert-equal in check is the honest binding.
- WebGL gate: preflight `document.createElement('canvas').getContext('webgl2')`; if null → UI-SPEC WebGL error card, never construct the Map.
- Attribution: `new AttributionControl({ compact: true, customAttribution: '© OpenStreetMap contributors (ODbL)' })` added at `bottom-right`, plus `maplibreLogo: false` in Map options (option verified in `.d.ts`) and `attributionControl: false` in the constructor options to avoid the default control doubling. The copyright URL appears once, in the anchor-wrapped attribution string — that single occurrence is the string-scan allowlist (§Validation Architecture). [ASSUMED A3: exact HTML rendering of customAttribution; Phase 18 smoke confirms visually.]
- Empty-buildings state: if `byKind.building.length === 0` show the UI-SPEC empty card (roads/water still render — construct the map anyway, then overlay the card).
- URL state on load: parse `mode` ∈ {ramp, source} (default ramp), `labels` ∈ {0,1} (default 1) once, before first paint of the affected layer; invalid values fall back silently.

### Pattern 4: Glyph-subset generation (Python, build-time only)

**What:** One generator script (`tools/build-glyph-subset.py`) reads the **active pin** (post-bake), enumerates codepoints from drivable road `name`s (+ space), rasterizes each char from a system font at 24px, computes a tiny-sdf-compatible signed distance field, encodes the `glyphs.proto` message by hand, and writes one `.pbf` per 256-bucket plus a `coverage.json` sidecar.
**When to use:** After the fresh-pin bake, before/with the viewer wiring task. Re-run whenever `active.json` flips to a pin with new name codepoints (UI-SPEC §Glyph subset constraint).

**Verified format facts:**
- Schema (`glyphs.proto`, maplibre-native): `glyphs{ repeated fontstack stacks=1 }`, `fontstack{ name=1, range=2, repeated glyph glyphs=3 }`, `glyph{ id=1 uint32, bitmap=2 bytes (SDF, "border of 3 pixels"), width=3, height=4, left=5 sint32, top=6, advance=7 }` [CITED: https://raw.githubusercontent.com/maplibre/maplibre-native/main/misc/proto/glyphs.proto]. `sint32` ⇒ zigzag varints.
- MapLibre loads ranges as `${start}-${end}` in 256-codepoint buckets (`n = t*256`, replace `{range}` with `` `${n}-${n+255}` ``, and `{fontstack}` with the comma-joined `text-font` stack) [VERIFIED: maplibre-gl.mjs dist source]. Style validation **fails** unless the glyphs template contains both `{fontstack}` and `{range}` tokens [VERIFIED: dist validator]. So with `text-font: ['system-sans']`, template `glyphs/{fontstack}/{range}.pbf` fetches `glyphs/system-sans/0-255.pbf` relative to the page (`/__viewer/...`) ✓ same-origin.
- SDF parameters (tiny-sdf 1.0.2 defaults, tarball-verified): fontSize 24, buffer 3, radius 8, cutoff 0.25; byte value `clamp(round(255 − 255·(signedDistPx/8 + 0.25)), 0, 255)` where signedDist is +outside ink / −inside. Edge pixels land at ≈191 — replicate exactly; MapLibre's shader/gamma assumes this ecosystem convention.
- `@mapbox/glyph-pbf` returns npm 404 [VERIFIED: npm registry] — there is no maintained JS generator to vendor; the Python route is the executable path, not a preference.

**Generator recipe (prescriptive):**
1. Resolve font: try `C:\Windows\Fonts\segoeui.ttf` (Segoe UI — the UI-SPEC stack's Windows face; cmap verified to include space + ASCII via fontTools [VERIFIED: live probe]), then `arial.ttf`, `Roboto-Regular.ttf` (present in `C:\Windows\Fonts` [VERIFIED: live probe]), `LiberationSans-Regular.ttf`, `DejaVuSans.ttf`. Record chosen font path + its SHA-256 in `coverage.json`. Fail closed if any required codepoint is missing from the font cmap.
2. Enumerate: active pin `features.geojson` → roads with `class` ∈ drivable set and non-empty `name` → codepoints ∪ {0x20}. (Anticipation from the *old pin's raw window*, same PBF: 54 codepoints, all ASCII 32–125, bucket `0-255` only [VERIFIED: live probe]. The fresh pin enumeration replaces this — UC-9.)
3. Rasterize per char with `PIL.ImageFont.truetype(font, 24)` on a padded canvas; metrics via `font.getmetrics()` (ascent/descent) + `draw.textbbox((0,0), ch, font=font)` (anchor `la`) + `font.getlength(ch)` for advance:
   - `width = bboxRight − bboxLeft + 6`, `height = bboxBottom − bboxTop + 6` (3px border per proto)
   - `left = bboxLeft − 3`, `top = ascent − bboxTop + 3`, `advance = round(getlength)` — all in 24px glyph units (MapLibre layout scales by textSize/24 [VERIFIED: dist `w/24` glyph-offset code])
   - Space (and any ink-less glyph): `width=height=0`, empty bitmap, `left=top=0`, advance from `getlength` — MapLibre requires the space glyph to exist for word spacing.
4. SDF: binary ink mask (alpha > 127); signed distance = distance-to-ink (outside) or −distance-to-background (inside), brute force with numpy over mask edge pixels (canvas ≤ ~64×64, glyphs ≤ ~few hundred worst case — trivial). Map with the tiny-sdf formula above.
5. Encode protobuf by hand: varint tags, length-delimited submessages, zigzag for `left`/`top`. One `fontstack{name:"system-sans", range:"<start>-<end>", glyphs:[…sorted by id…]}` per bucket; file `glyphs/system-sans/<start>-<end>.pbf`.
6. Write `coverage.json`: `{font: {path, sha256}, pin, codepoints: [...], ranges: ["0-255"]}` — provenance for SUMMARY; the check independently decodes the `.pbf` files (sidecar is never trusted as proof).

**Fallback ladder (recorded, not silently available):** (a) if generated labels render wrong at Phase 18 smoke (bearing/thickness), adjust generation parameters (still subset, same check) — fix loop is regeneration, cheap; (b) HTML-overlay labels (option c) only with an explicit UI-SPEC deviation record; (c) degrading VIEW-04 to a limitation is **not** recommended — it fails Phase 15 success criterion 4 and would need a requirements amendment, not a plan note.

### Anti-Patterns to Avoid
- **`--force-pbf` for the fresh pin:** loses the embedded tile scan and breaks `artifact-scan` parity (see Pattern 1). Use the in-verb switch.
- **Pointing `--pbf-file` at the temp-scratch path:** fails `insideRepo()` (realpath-aware) — copy the file into the repo instead. A symlink/junction does **not** evade this (realpath resolves outside).
- **Serving the repo root or adding a second server:** breaks stateless build serving and VIEW-05. Two prefixes or nothing.
- **Resolving the pin server-side / caching `active.json` in serve.js:** introduces exactly the process-global class of state the stateless contract killed. Client-side fetch chain only.
- **Template `glyphs/system-sans/{range}.pbf`:** missing `{fontstack}` → v6 style validation error, labels silently absent. Use `glyphs/{fontstack}/{range}.pbf`.
- **Hard-coding legend counts/percentages or the bbox from the old pin:** UI-SPEC locks runtime computation; the fresh pin must not invalidate copy. (Bbox display constant is asserted equal to the active manifest in the check.)
- **Re-deriving heights/widths in the viewer from raw tags:** frozen `render_height`/`height_source`/`class` are consumed verbatim; the only client-side derivation is the display mapping (class→metres/colour) locked in UI-SPEC.
- **Scanning/allowlisting by prose:** the VIEW-02 scan needs runnable negative fixtures (house law), not a README claim.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Map rendering, extrusion, label placement/collision | Custom WebGL/canvas renderer | Vendored MapLibre GL JS 6.21.0 | Line placement, overlap resolution, SDF atlas, pitch/rotate all solved; the phase is data wiring, not engine work |
| Protobuf runtime for glyph encoding | A generic protobuf framework or new npm/python dependency | Hand-encode the 7-field `glyphs.proto` schema (~40 lines varint/zigzag) | `google.protobuf` and `protobufjs` are absent on this host [VERIFIED: live probe]; the schema is fixed and tiny, and the check independently decodes it — a framework buys nothing |
| Signed-distance transform | scipy `distance_transform_edt` (absent) or a CDN/hosted font service | numpy brute-force over edge pixels at 24px | Bitmaps are ≤64×64 and glyphs number in the dozens; brute force is milliseconds and dependency-free |
| GeoJSON → tiles / PMTiles conversion | tippecanoe/planetiler/pmtiles toolchain | Single GeoJSON source objects split by `kind` | ~1.2 MB pinned file; STACK.md records PMTiles as future-only (TOOL-02). No tile protocol plugin needed |
| HTTP server for the viewer | A new express/vite dev server | Existing stateless `toolkit serve` + two prefixes | VIEW-05 locked; one server serves game builds and viewer together |
| Font rasterization | Hand-parsed TTF outlines | Pillow/FreeType (present) + fontTools cmap | Hinting/AA handled by FreeType; hand-rolled outline rasterization is a project, not a task |

**Key insight:** Everything deceptively complex here (SDF glyphs, style validation, stateless routing) already has a verified local answer — the failures come from using the *recorded* Phase 14 invocation/path/template shapes without re-checking them against current code and the current dist. Verify-then-write is the whole game in this phase.

## Runtime State Inventory

> Phase 15 flips the active pin (a data-state migration) — categories answered explicitly.

| Category | Items Found | Action Required |
|----------|-------------|------------------|
| Stored data | `mods/putrajaya_test/extract/active.json` pin pointer (currently `2026-12-06T101444Z__pbf`); dated pin dirs; `.planning/.../14-artifact-scan.json` `recordedFromPin`+`supersedes` pointing at the old pin | Code-driven flip by the bake verb (never hand-edit `active.json` — 14-05 precedent); refresh artifact pointer after bake; old pins byte-untouched |
| Live service config | None — `toolkit serve` holds no map/pin state by design (verified: path-only routing, no globals besides immutable constants) | None; viewer reads the pointer per page load |
| OS-registered state | None found (no scheduled tasks/services embed the pin; osmium is invoked from PATH, not registered) | None; bake shell prepends osmium `Library\bin` to PATH for the session only |
| Secrets/env vars | None — viewer contains no keys by contract (VIEW-02 scan); bake verb needs network only for the tile pre-scan in Pattern 1 | None |
| Build artifacts | Working copy `mods/putrajaya_test/extract/malaysia-singapore-brunei-latest.osm.pbf` (254 MB) created during bake; vendored MapLibre dist files (new, committed) | Delete the PBF copy after the bake (before commit — `.gitignore` has no `*.pbf` rule [VERIFIED: live probe]); commit vendor files + glyphs as tracked artifacts |

## Common Pitfalls

### Pitfall 1: Recorded `--pbf-file` scratch path now fails containment
**What goes wrong:** The 14-03/14-05 invocation `--pbf-file C:\Users\C-Fu\...\Temp\...\malaysia-...osm.pbf` fails stage `fetch` with "`--pbf-file` must be inside the repo". **Why it happens:** the post-review wave added realpath-aware `insideRepo()` guards to `--pbf-file`/`--pbf-geojson` (14-REVIEW-FIX) after those bakes ran. **How to avoid:** copy the PBF to `mods/putrajaya_test/extract/malaysia-singapore-brunei-latest.osm.pbf` and pass that path (or omit `--pbf-file` — same default). Symlinks/junctions don't work (realpath). **Warning signs:** bake exits 1 at stage fetch before any osmium output; no pin dir created.

### Pitfall 2: osmium absent from PATH in a fresh shell
**What goes wrong:** Bake fails stage `fetch` ("osmium is not available … install hint: winget install osmium-tool.osmium") even though osmium 1.19.1 exists on the machine. **Why it happens:** Phase 14 installed it via micromamba into a temp env and PATH-prepended it for that session only [VERIFIED: live probe — `osmium` not found by default; exe present at `bake14-tools\osmium-env\Library\bin\osmium.exe`]. **How to avoid:** prepend that full bin path to PATH in the bake shell and verify `osmium --version` first (Pattern 1 step 0). Do not attempt the winget/choco installs — both were measured dead ends in 14-03. **Warning signs:** `Get-Command osmium` empty.

### Pitfall 3: `--force-pbf` silently breaks the artifact-scan gate
**What goes wrong:** Bake succeeds, features correct, but `check-bake-extract --final-pin` fails `artifact-scan` (and `manifest.scan` no longer matches the recorded tile scan). **Why it happens:** forced-PBF writes a synthetic scan record (`why: 'forced-pbf'`, affected 0) [VERIFIED: `bake-extract.js`]. **How to avoid:** bake without `--force-pbf` (in-verb switch embeds the real tile scan, as in 14-05). **Warning signs:** new manifest `scan.why == 'forced-pbf'` or `scan.affectedPct == 0`.

### Pitfall 4: Stale `recordedFromPin` fails `--final-pin` after a good bake
**What goes wrong:** `artifact-scan` check fails with "must equal the active pin" immediately after the flip. **Why it happens:** `14-artifact-scan.json.recordedFromPin` still names the old pin; the check hard-asserts equality with `active.json`. **How to avoid:** after every bake that flips the pointer, refresh `recordedFromPin`, append the old pin to `supersedes`, and refresh scan numbers from the new `manifest.scan` (14-05 did exactly this; its summary records the initial failure). **Warning signs:** check-bake exit 1 with only `artifact-scan` failing.

### Pitfall 5: Glyph template missing the `{fontstack}` token
**What goes wrong:** No labels render; console shows a style validation error ("glyphs url must include a {fontstack} token"). **Why it happens:** UI-SPEC sketches `glyphs/system-sans/{range}.pbf`; v6.21.0's validator requires both tokens [VERIFIED: dist source]. **How to avoid:** template `glyphs/{fontstack}/{range}.pbf` with `text-font: ['system-sans']` → fetches `glyphs/system-sans/0-255.pbf`. **Warning signs:** validation errors in console; glyph range requests 404 or never fire.

### Pitfall 6: Serve prefix inserted in the wrong place (or with state)
**What goes wrong:** Viewer 403s (branch after containment), or `/` starts serving the viewer (prefix shadows build root), or `?map=foo` breaks viewer URLs (whitelist applied), or serve-contract's source check fails. **Why it happens:** handler order is normalize → dir-spelling → document whitelist → containment → readFile. **How to avoid:** branch after normalisation/dir-spelling and before document/containment logic; keep the retired global/control-route tokens out of serve.js entirely; no startup-JSON changes (Pattern 2). **Warning signs:** `serve:contract` markers flip; traversal probes leak; game title 400s.

### Pitfall 7: New check script trips check-bake's offline-scan
**What goes wrong:** `check-bake-extract` `offline-scan` fails on the new `tools/check-viewer.js` (it scans all `tools/check-*.js` + `toolkit/lib/**` for the vector-tile package name, `pbf` import tokens, and the fixed TileJSON URL). **Why it happens:** writing those literals plainly in the viewer check (even in an allowlist/blocklist) matches its substring tests. **How to avoid:** assemble forbidden tokens from fragments exactly as `check-bake-extract.js` lines 844–862 do (`'fet'+'ch\\s*\\('` style); never write the decode-package import forms. The glyph decoder must be a hand-rolled protobuf reader, not an imported `pbf` package. **Warning signs:** `offline-scan` failures naming `check-viewer.js`.

### Pitfall 8: TileJSON drift makes scan numbers (not features) move
**What goes wrong:** Fresh pin's `manifest.scan` differs from the recorded 14.0361% even though features are identical. **Why it happens:** the in-verb pre-scan fetches the *current* OpenFreeMap planet TileJSON segment; if it rolled since 2026-12-06, scan denominators/detectors differ. Features come from the PBF leg (same bytes) and are unaffected. **How to avoid:** refresh artifact scan fields from the new manifest (Pitfall 4) and assert parity on features/counts, never on scan numbers. If the scratch PBF had to be re-downloaded (newer Geofabrik extract), feature counts *can* drift — then parity becomes a recorded diff (old vs new osm_id sets), not identity; flag it in SUMMARY rather than forcing green. **Warning signs:** `tileVersionSegment` ≠ `20261122_124456_pt` in the new manifest.

### Pitfall 9: Enumerating glyphs from the old pin (or from raw window) instead of the fresh pin
**What goes wrong:** Shipped glyph set misses a codepoint introduced by dissolve/clip differences, or carries dead codepoints — both violate the exact-coverage lock. **Why it happens:** UC-9: the contract set is defined over the *active* pin's post-bake names; raw-window anticipation (428 named drivable ways pre-dissolve) is indicative only. **How to avoid:** generator input is always `<active pin>/features.geojson`; check asserts decoded glyph ids **equal** the enumerated set + space. **Warning signs:** check `glyph-coverage` id-set mismatch.

### Pitfall 10: Camera hash fight at opening
**What goes wrong:** Shareable `#zoom/lat/lng/...` links open at the fitted overview instead of the hashed pose (or vice-versa jitter). **Why it happens:** calling `fitBounds` unconditionally after Map construction overrides the hash-applied camera. **How to avoid:** apply fit+bearing/pitch only when `location.hash` is empty (Pattern 3). **Warning signs:** loading `/?...#14/2.93/101.68` lands on the overview.

## Code Examples

### Fresh-pin bake (PowerShell, full task-1 recipe)
See Pattern 1 above — copy PBF in-repo → in-verb-switch bake → delete copy → refresh artifact → `node tools/check-bake-extract.js --final-pin` → `node tools/check-geo-module.js --self-check` → `npm run check:capture`.

### Serve prefix branch
See Pattern 2 above (verbatim-insertable after the dir-spelling append in `serve()`'s handler).

### Viewer bootstrap + toggle wiring
```js
// after sources/layers are in the style and the map is constructed:
const params = new URLSearchParams(location.search);
const startMode = params.get('mode') === 'source' ? 'source' : 'ramp';
const startLabels = params.get('labels') !== '0';
function applyMode(mode) {
  map.setPaintProperty('bld-3d', 'fill-extrusion-color', mode === 'source' ? SOURCE_CASE : RAMP);
  toggleBtn.setAttribute('aria-pressed', String(mode === 'source'));
  legendRamp.hidden = mode === 'source'; legendSource.hidden = mode !== 'source';
  syncQuery({ mode });
}
function applyLabels(on) {
  map.setLayoutProperty('road-labels', 'visibility', on ? 'visible' : 'none');
  labelsBox.checked = on;
  syncQuery({ labels: on ? '1' : '0' });
}
function syncQuery(patch) {
  const q = new URLSearchParams(location.search);
  for (const [k, v] of Object.entries(patch)) q.set(k, v);
  history.replaceState(null, '', `${location.pathname}?${q}${location.hash}`);
}
```
(Initial paint: pass `startMode` colour into the style object directly so first frame is correct; `applyMode(startMode)` after load is also fine — no animation either way per UI-SPEC.)

### Glyph generator core (Python sketch — full script is a phase task)
```python
# tools/build-glyph-subset.py — build-time only; outputs toolkit/viewer/glyphs/system-sans/*.pbf + coverage.json
import json, struct
from PIL import Image, ImageDraw, ImageFont
import numpy as np

SIZE, BUFFER, RADIUS, CUTOFF = 24, 3, 8, 0.25   # tiny-sdf defaults (tarball-verified); buffer matches glyphs.proto

def sdf_bitmap(mask: np.ndarray) -> bytes:
    # signed distance: + outside ink, - inside (brute force vs edge pixels; mask is tiny)
    ink = np.argwhere(mask); bg = np.argwhere(~mask)
    def dist_to(points):
        # min euclidean distance from every pixel to `points`
        h, w = mask.shape
        yy, xx = np.mgrid[0:h, 0:w]
        d2 = np.full((h, w), 1e18)
        for (py, px) in points[::1]:  # edge pixels only in practice
            d2 = np.minimum(d2, (yy - py) ** 2 + (xx - px) ** 2)
        return np.sqrt(d2)
    d = np.where(mask, -dist_to(bg), dist_to(ink))
    vals = np.clip(np.round(255 - 255 * (d / RADIUS + CUTOFF)), 0, 255).astype(np.uint8)
    return vals.tobytes()

def varint(n):  # unsigned
    out = bytearray()
    while True:
        b = n & 0x7F; n >>= 7
        if n: out.append(b | 0x80)
        else: out.append(b); return bytes(out)
def tag(field, wire): return varint((field << 3) | wire)
def zigzag(n): return (n << 1) ^ (n >> 31)
def len_field(field, payload): return tag(field, 2) + varint(len(payload)) + payload
def u32_field(field, v): return tag(field, 0) + varint(v)
def s32_field(field, v): return tag(field, 0) + varint(zigzag(v))

def encode_glyph(cp, bitmap, w, h, left, top, advance):
    return (u32_field(1, cp) + len_field(2, bitmap) + u32_field(3, w) + u32_field(4, h)
            + s32_field(5, left) + s32_field(6, top) + u32_field(7, advance))
def encode_pbf(name, rng, glyphs):
    stack = len_field(1, name.encode()) + len_field(2, rng.encode())
    for g in glyphs: stack += len_field(3, g)
    return len_field(1, stack)
```
Metrics per char (Pillow, anchor `la` at origin): `ascent, _ = font.getmetrics()`; `bbox = draw.textbbox((0, 0), ch, font=font)`; crop ink with 3px context → mask; `left = bbox[0]-3`, `top = ascent-bbox[1]+3`, `width = bbox[2]-bbox[0]+6`, `height = bbox[3]-bbox[1]+6`, `advance = round(font.getlength(ch))`. Space: zero-size bitmap, advance only.

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Recorded 14-03 bake command with temp-scratch `--pbf-file` | In-repo copy + explicit `--pbf-file mods/...` (containment guard) | Post-14-03 review fix (`insideRepo` realpath) | Old command fails stage fetch; recipe in Pattern 1 is the current contract |
| `@mapbox/glyph-pbf` JS glyph generation | Hand generator (Python/Pillow) replicating tiny-sdf params | npm package removed (404 verified this session) | No maintained JS generator exists to vendor; Python route is required, not stylistic |
| MapLibre GL JS v5-era glyph template lore ("`{fontstack}/{range}` optional") | v6.21.0 validator hard-requires both tokens | v6 style-spec validation (verified in dist) | `glyphs/system-sans/{range}.pbf` shape from UI-SPEC sketch is invalid; use token form |
| Phase 14 pin as viewer data (names null) | Fresh dated pin with WR-09 name preservation; era-aware redecode | WR-09 fix (era detected from stored features) | Old pin stays historical/reproducible; fresh pin redecode-parities with names; `check-bake --final-pin` must pass on the new pin |

**Deprecated/outdated:**
- `winget install osmium-tool.osmium` / `choco install osmium` — measured unavailable in 14-03; the micromamba env in temp scratch is the working prerequisite [CITED: 14-03-SUMMARY.md].
- Serving the viewer from `mods/putrajaya_test/viewer/` — superseded by the discuss-phase user override to `toolkit/viewer/` [CITED: 15-CONTEXT.md].
- Literal UI-SPEC glyph-template sketch `glyphs/system-sans/{range}.pbf` — superseded by the validator-legal `glyphs/{fontstack}/{range}.pbf` (same fetched URL for `text-font: ['system-sans']`).

## MapLibre API Verification (v6.21.0, from npm tarball `.d.ts` + dist)

All [VERIFIED: npm registry tarball `maplibre-gl-6.21.0.tgz`, this session]:
- `setWorkerUrl(value: string)` exported; worker file `dist/maplibre-gl-worker.mjs` present.
- `Map` options include `hash?: boolean | string`, `maxPitch`, `minZoom`/`maxZoom` (standard), `attributionControl?: false | AttributionControlOptions`, `maplibreLogo`.
- `NavigationControl` with `visualizePitch` option; `AttributionControl({compact})`.
- `setPaintProperty(layerId, name, value)`, `setLayoutProperty` (standard), `fitBounds(bounds, options)` with padding/duration options.
- Glyph loading: `_loadGlyphRange` replaces `{fontstack}` then `{range}` with `` `${n}-${r}` `` for 256-buckets; validator error strings require both tokens.
- Glyph layout scale references 24 units/em (dist `w/24` in glyph offset code) — generator renders at 24px.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Fresh-pin name codepoints = ASCII-only single bucket `0-255` (anticipated from old pin raw window: 54 cps, 32–125, 0 non-ASCII) [ASSUMED for the fresh pin until enumerated] | Glyph path / UC-9 | Low: generator handles any bucket count (one file per 256-range present) and fails closed on missing font coverage; check asserts exact coverage either way. If names gain non-ASCII (diacritics), extra buckets are generated automatically |
| A2 | Relative glyphs template `glyphs/{fontstack}/{range}.pbf` resolves against the page URL under `/__viewer/` [ASSUMED — dist validator only checks tokens; style-spec text says templates are absolute URLs, but relative glyph templates are standard MapLibre local usage] | Pattern 3/4 | Medium: if v6 refuses/forbids relative resolution in some path, labels 404. Mitigation: template could be built as `new URL('glyphs/{fontstack}/{range}.pbf', location.href)` string at runtime (still same-origin, still passes token validation). Phase 18 smoke is the pixel proof; serve-fetch check asserts the `.pbf` URL returns 200 |
| A3 | `AttributionControl.customAttribution` HTML/text rendering shows the OSM string (optionally anchor-wrapped) at bottom-right without duplication [ASSUMED] | Pattern 3 | Low: worst case attribution text wraps poorly on small viewports (UI-SPEC already accepts 2-line wrap <480px). Phase 18 screenshot confirms |
| A4 | `fitBounds` accepts pitch/bearing options directly [ASSUMED — not isolated in `.d.ts` probe] | Pattern 3 | Low: prescribed sequence uses `fitBounds` (padding/duration) + `jumpTo({pitch, bearing})`, which is correct regardless |
| A5 | OpenFreeMap planet TileJSON segment unchanged since 2026-12-06 (`20261122_124456_pt`), so `manifest.scan` reproduces 14.0361% [ASSUMED] | Pattern 1 / Pitfall 8 | Low: scan numbers refresh from new manifest per Pitfall 4; features unaffected (PBF-sourced). Only artifact fields change |
| A6 | `['in', ['get','class'], ['literal', [...]]]` filter form is valid in v6.21 expressions [ASSUMED — standard MapLibre expression, not isolated in probe] | Pattern 3 | Low: fallback is an `any`/`==` chain (mirrors SOURCE_CASE form); Phase 18 smoke would catch a validation error immediately |

## Open Questions

1. **UC-8 (serve URL shape) — resolved by this research, pending planner adoption:** two-prefix design (Pattern 2) with exact route shapes above. No upstream artifact contradicts it; `serve-contract` suite is the regression net.
2. **UC-9 (glyph codepoint set) — enumerable only after task 1:** generator + coverage check consume the fresh pin; anticipation (A1) says one ASCII bucket. Planner should sequence: bake → parity check → glyph generation → viewer wiring.
3. **Attribution markup:** plain text vs anchor-wrapped copyright URL in `customAttribution` (A3). UI-SPEC copy shows the URL as the link target; planner picks anchor form and the check allowlists exactly that one URL occurrence. Either satisfies VIEW-01/02.
4. **If the scratch PBF is gone at execution time:** re-download path (Geofabrik URL in `bake-extract.js` header) + drift handling per Pitfall 8. CONTEXT tasks re-download only in that case; the recorded-download branch must record new bytes and treat parity as a diff report.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | toolkit, checks, serve | ✓ | v26.13.1 [VERIFIED: live probe] | — |
| Geofabrik scratch PBF | Fresh-pin bake (Pattern 1) | ✓ | 254,374,271 bytes at recorded path [VERIFIED: live probe] | Re-download from `https://download.geofabrik.de/asia/malaysia-singapore-brunei-latest.osm.pbf` (drift risk, Pitfall 8) |
| `osmium` CLI | PBF leg of bake | ✓ (not on PATH) | 1.19.1 at `bake14-tools\osmium-env\Library\bin\osmium.exe` [VERIFIED: live probe] | Prepend bin to PATH (prescribed); winget/choco measured dead (14-03) |
| Python | Glyph generator | ✓ | 3.13.15 [VERIFIED: live probe] | — |
| `fontTools` / `Pillow` / `numpy` | Glyph generator | ✓ | 4.67.0 / 13.0.0 / 2.5.4 [VERIFIED: live probe]; scipy/protobuf absent (not needed) | `pip install` (network available) — avoid unless generator grows |
| System font (Segoe UI) | Glyph rasterization | ✓ | `C:\Windows\Fonts\segoeui.ttf` cmap-verified [VERIFIED: live probe]; also arial/Roboto/LiberationSans present | Font resolution chain in Pattern 4 |
| `maplibre-gl` npm package | Vendoring | ✓ (registry) | 6.21.0 `latest`, modified 2026-12-04 [VERIFIED: npm registry] | `5.24.1` (`latest-5`) per STACK.md contingency — not needed on current evidence |
| Network (author-time) | Tile pre-scan in bake; `npm pack` vendoring | ✓ | — | Vendored files + pin are committed, so runtime/fresh-clone needs none. `--pbf-geojson` fallback bake removes even the tile fetch |
| Chrome/WebGPU browser | Phase 18 smoke only | n/a this phase | — | Phase 15 checks are browser-free by design (locked split) |

**Missing dependencies with no fallback:** none.
**Missing dependencies with fallback:** osmium off-PATH (PATH prepend); scipy/protobuf absent (brute-force + hand-encode prescribed).

## Validation Architecture

> `workflow.nyquist_validation: true` in `.planning/config.json` [VERIFIED: live read] — section required and present. Test framework is the house pattern: dependency-free Node CJS scripts in `tools/check-*.js` (purpose header, exit 0 pass / 1 fail / 2 harness, single JSON verdict, `--self-check` negative fixtures). There is no jest/vitest/pytest config in this repo [VERIFIED: package.json scripts] — do not introduce one.

### Test Framework

| Property | Value |
|----------|-------|
| Framework | House `tools/check-*.js` Node scripts (no runner); phase gate = new `tools/check-viewer.js` |
| Config file | none — scripts are self-contained; new npm script `check:viewer` to be added by planner (package.json `check:*` convention) |
| Quick run command | `node tools/check-viewer.js` |
| Full suite command | `node tools/check-viewer.js && node tools/check-bake-extract.js --final-pin && npm run serve:contract && npm run check:capture` |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| VIEW-01 | Page + vendor + glyphs + pin served; inline style has ramp/source/road/water/bg layers with locked hex; attribution present | serve-fetch + static string/expression assertions | `node tools/check-viewer.js` (checks: `vendor-pins`, `serve-fetch`, `style-expressions`, `attribution`) | ❌ Wave 0 |
| VIEW-02 | No external host/CDN/`key=`/contour/DEM token in first-party viewer files; every fetched URL same-origin relative; vendor bytes sha256-pinned | string scan + serve-fetch + `--self-check` negative fixtures (injected CDN URL, `key=`, contour token must fail) | `node tools/check-viewer.js --self-check` (negative cases) + default run (positive) | ❌ Wave 0 |
| VIEW-03 | Both colour expressions exist with locked stops/colours; `setPaintProperty` swap wiring + `aria-pressed` + `?mode=` sync tokens present; legend counts derive from fetched features at runtime (no hard-coded counts in app.js) | static assertions (headless honesty: actual pixel swap is Phase 18 browser smoke, GATE-03) | `node tools/check-viewer.js` (`style-expressions`, `query-state`) | ❌ Wave 0 |
| VIEW-04 | Every codepoint in active-pin drivable road names (+space) present in shipped glyph PBFs; id set **equals** required set (exact subset); buckets match filenames | glyph PBF decode (hand-rolled protobuf reader in check) + pin enumeration | `node tools/check-viewer.js` (`glyph-coverage`) | ❌ Wave 0 |
| VIEW-05 | `/__viewer/...` and `/__extract/...` served by `toolkit serve` with no new process/bundler; game builds unaffected | serve-fetch assertions + existing contract suite | `node tools/check-viewer.js` (`serve-fetch`, traversal probes) + `npm run serve:contract` (unchanged suite must stay PASS) | ❌ Wave 0 (serve branches) / ✅ existing contract |
| (bake prerequisite) | Fresh pin parity vs `2026-12-06T101444Z__pbf`: counts identical, per-index geometry/props identical except road `name`; redecode era parity; `--final-pin` locks | feature-tuple diff + existing check-bake suite | `node tools/check-viewer.js` (`fresh-pin-parity`) + `node tools/check-bake-extract.js --final-pin` | ❌ Wave 0 (parity check) / ✅ existing suite |

### Check Script Design (`tools/check-viewer.js`, prescriptive)

- Header comment (purpose + VIEW ids), exit 0/1/2, JSON `{ok, verdict, checks, failures}` like `check-bake-extract.js`; scratch via `fs.mkdtempSync` under repo, cleaned in `finally`.
- **`vendor-pins`:** SHA-256 of `toolkit/viewer/vendor/maplibre-gl.mjs`, `...-worker.mjs`, `maplibre-gl.css` equals recorded constants (measured at vendoring); licence file exists and contains `BSD`. (Constants live in the check — tampering with vendored bytes fails closed.)
- **`zero-network-scan`:** scan first-party files only (`toolkit/viewer/index.html`, `toolkit/viewer/app.js`) — vendor dist excluded (pinned by hash instead). Forbidden: `http://`/`https://` **except** the single allowlist entry `https://www.openstreetmap.org/copyright` (assert total occurrences across scanned files ≤ 1, and only inside the attribution string); CDN host tokens (`cdn.`, `unpkg`, `jsdelivr`, `googleapis`, `demotiles`); `key=` / `apiKey` / `accessToken` / `tilejson` URL token; contour tokens `contour`, `raster-dem`, `terrain` (case-insensitive); decode-package tokens assembled from fragments (Pitfall 7). Positive assertions: every `fetch(` argument starts with `/__` (template-literal pin URL starts `` `/__extract/${``); `setWorkerUrl('./vendor/maplibre-gl-worker.mjs')` present; glyphs template contains both tokens. `--self-check` mode: run the same scan functions over in-memory fixture strings with injected violations and require detection (house negative-fixture law).
- **`serve-fetch`:** start `serve()` programmatically (free port, `serve-contract.js` `freePort` pattern) rooted at `builds/ampang` (exists [VERIFIED: live probe]; fall back to a temp fixture root if absent — mounts are root-independent). Assert: `GET /__viewer/` 200 + `<div id="map">`/panel markers; `app.js`, vendor mjs/css/worker 200 with expected content-type classes; `GET /__extract/active.json` 200 `{pin}`; `GET /__extract/<pin>/features.geojson` 200, parses, kind counts == active manifest `counts`; glyph `.pbf` URL from the enumerated buckets 200. Traversal probes (`/__viewer/%2e%2e/extract/active.json`, `/__extract/../viewer/...` spellings, backslash form) must return 403/404 without leaking content. Close server in `finally` (`closeAllConnections` pattern from serve-contract).
- **`fresh-pin-parity`:** load old pin `2026-12-06T101444Z__pbf/features.geojson` and active pin features; assert equal lengths (485/1442/4 per kind), and per-index deep-equal on geometry + properties with road `name` masked; assert active manifest counts equal old counts; assert named-drivable-road count > 0 in the fresh pin (names actually populated — the point of the bake); assert old pin `featuresSha256` unchanged (historical pin untouched).
- **`glyph-coverage`:** enumerate required codepoints from the active pin; decode each `toolkit/viewer/glyphs/system-sans/*.pbf` with a minimal protobuf reader (varint/length-delimited walker for the known schema — no imports of decode packages, Pitfall 7); assert fontstack name `system-sans`, range string equals filename bucket, decoded id set == required set, every non-space glyph has width/height/advance > 0, space glyph present with advance > 0.
- **`style-expressions`:** assert locked literals in `app.js`: ramp stops (`5 '#17677F'` … `100 '#D946EF'`), source colours (`#2EE6A8`, `#FBBF24`, `#64748B`), family colours (`#FF2D95`, `#A78BFA`, `#38BDF8`, `#7D94A8`), water `#0B3D66`, bg `#070510`, `['get','render_height']`, `['get','render_min_height']`, `hide_3d` filter, `hash: true` (or `hash:true`), glyphs template with both tokens, `text-font` `system-sans`, label minzoom 13 token, `setPaintProperty` + `fill-extrusion-color` tokens, bbox constants equal to active manifest bbox values. Extract the mirrored width table from `app.js` and deep-equal it against `require('../toolkit/lib/geo/widths.js').WIDTH_TABLE` (PROBE-mirror precedent).
- **`query-state`:** assert `mode`/`labels` param reads + `replaceState` + `location.hash` preservation tokens. (Behavioural proof of swap/visibility is Phase 18 — stated in SUMMARY, not faked here.)
- **`attribution`:** `© OpenStreetMap contributors` present; copyright URL occurrence count == 1 across first-party files (allowlist accounting).

### Sampling Rate
- **Per task commit:** `node tools/check-viewer.js` (quick; serve-fetch on loopback, no browser)
- **Per wave merge:** `node tools/check-viewer.js && node tools/check-bake-extract.js --final-pin && npm run serve:contract`
- **Phase gate:** full suite green before `/gsd-verify-work`; Phase 18 inherits the blocked-network browser smoke (glyphs actually render, toggle actually repaints, zero off-origin requests under network block) as GATE-03 — recorded split, not a gap in this phase's check.

### Wave 0 Gaps
- [ ] `toolkit/viewer/index.html` + `app.js` — covers VIEW-01..05 (static surface)
- [ ] `toolkit/viewer/vendor/{maplibre-gl.mjs,maplibre-gl-worker.mjs,maplibre-gl.css,maplibre-gl-LICENSE.txt}` — vendored via `npm pack maplibre-gl@6.21.0`; record SHA-256s into the check
- [ ] `toolkit/lib/serve.js` prefix mounts (`/__viewer/`, `/__extract/`) — covers VIEW-05
- [ ] Fresh dated pin + `active.json` flip + `14-artifact-scan.json` pointer refresh — covers bake prerequisite + VIEW-04 enumeration source
- [ ] `tools/build-glyph-subset.py` + generated `toolkit/viewer/glyphs/system-sans/*.pbf` (+`coverage.json`) — covers VIEW-04
- [ ] `tools/check-viewer.js` (+ `--self-check` fixtures) and `check:viewer` package.json script — covers VIEW-01..05 assertions above
- [ ] No framework install needed (house Node scripts; Python libs already present)

## Security Domain

> `security_enforcement: true`, ASVS level 1, block on high [VERIFIED: .planning/config.json]. This phase adds a static-file surface to a local dev server and fetches a pin name from disk into a browser URL — small but real surfaces.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no | Localhost dev tooling; no auth surface added or changed |
| V3 Session Management | no | Stateless server (unchanged contract); viewer state is URL-only |
| V4 Access Control | **yes** | Per-mount realpath containment in serve.js (Pattern 2) — the only new file-read paths; traversal probes in check |
| V5 Input Validation | **yes** | Pin-name regex (`^[\w.-]+$`, no `..`) before it enters a fetch URL (client) + server containment (defence in depth); bake `--pbf-file` already insideRepo-guarded upstream |
| V6 Cryptography | no (hashing only) | SHA-256 via `node:crypto` for vendor/parity integrity — integrity, not secrecy; no hand-rolled crypto |
| V14 Configuration | **yes** | Zero secrets/keys in viewer (VIEW-02 scan); vendored bytes pinned by SHA-256 in check |

### Known Threat Patterns for (static Node server + browser map client)

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Path traversal via `/__viewer/../` or encoded spellings escapes the mount root | Tampering / Information disclosure | Decode-once + posix-normalise before prefix match (existing handler) **and** per-mount lexical + realpath containment → 403; traversal probes asserted in `serve-fetch` |
| Malicious `active.json` pin name (`../../etc`) injected into fetch URL | Tampering | Client-side pin regex + `..` rejection before URL construction; server containment as backstop (403/404, never serves outside extract root) |
| Vendored MapLibre bytes swapped/substituted (supply chain) | Tampering | SHA-256 constants in `tools/check-viewer.js` measured from the `npm pack` tarball at vendor time; licence file retained |
| Accidental network egress (hosted style/glyphs/CDN) violating offline contract | Information disclosure (implicit) | Zero-network string scan with single attribution-URL allowlist + same-origin fetch assertions; Phase 18 blocked-network smoke as browser proof |
| 254 MB PBF working copy committed or left in extract root | Repudiation / hygiene (bloat, accidental distribution) | Bake task deletes the copy before commit; check `git status` clean except new pin + active.json (§Runtime State Inventory) |

## Sources

### Primary (HIGH confidence)
- Repo code read this session: `toolkit/lib/serve.js` (routing/containment/MIME/startup contract), `toolkit/lib/serve-contract.js` (sourceCheck tokens, traversal/document probes), `toolkit/lib/bake-extract.js` (WR-09 name preservation, era-aware redecode, forced-PBF scan record, `insideRepo` guards, osmium leg arg arrays), `toolkit/lib/geo/widths.js` + `heights.js` (locked tables), `toolkit/index.js` (verb/flag registry), `tools/check-bake-extract.js` (offline-scan scope, `--final-pin` gates, artifact-scan pointer assertion), active pin manifest + `14-LOCKS.md` + `14-03/14-05-SUMMARY.md` + `14-artifact-scan.json`.
- npm registry (live): `maplibre-gl@6.21.0` version/dist-tags/modified; tarball `dist/` listing + `.d.ts` API surface + dist validator/glyph-range-loading source; `tiny-sdf@1.0.2` tarball source (SDF defaults/formula); `@mapbox/glyph-pbf` → 404.
- Live host probes: scratch PBF exists (254,374,271 B); osmium 1.19.1 at micromamba env path; Python 3.13.15 + fontTools/Pillow/numpy present, scipy/protobuf absent; `segoeui.ttf` cmap readable; old-pin raw window name enumeration (428 named drivable raw ways, 54 ASCII codepoints, bucket 0–255); old pin features census (0 named roads, classes, hide_3d 0); `builds/ampang|metro` present; `toolkit/viewer` absent; `.planning/config.json` nyquist/security flags.

### Secondary (MEDIUM confidence)
- MapLibre Style Spec glyphs page (relative-vs-absolute URL wording — see A2) [CITED: https://maplibre.org/maplibre-style-spec/glyphs/]
- `.planning/research/STACK.md` + `FEATURES.md` (viewer pattern, vendoring shape, labels-as-QA-sugar) — re-verified where load-bearing (versions/dist files) this session.

### Tertiary (LOW confidence)
- None relied upon. Browser-pixel behaviour (glyph legibility, toggle repaint, attribution rendering) is explicitly **not** claimed — it is the Phase 18 GATE-03 smoke by locked design.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — versions tarball/registry-verified; host tooling probed live.
- Architecture: HIGH — serve/bake paths read in current code; traps are measured, with 14-05 precedent for the artifact refresh.
- Glyphs: MEDIUM — format/parameters verified (proto + tiny-sdf + dist), host feasibility probed; visual fidelity unproven until Phase 18 (locked split). Codepoint anticipation is ASCII-only but re-enumeration is contracted.

**Research date:** 2026-12-06
**Valid until:** 2026-12-27 (30 days — vendored-version and PBF-scratch facts should be re-probed if execution slips; glyph/MapLibre facts are stable for the pinned version)
