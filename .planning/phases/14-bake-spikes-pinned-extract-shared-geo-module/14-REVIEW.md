---
phase: 14-bake-spikes-pinned-extract-shared-geo-module
reviewed: 2026-12-06
depth: standard
files_reviewed: 17
files_reviewed_list:
  - toolkit/lib/bake-extract.js
  - toolkit/lib/geo/project.js
  - toolkit/lib/geo/clip.js
  - toolkit/lib/geo/heights.js
  - toolkit/lib/geo/widths.js
  - toolkit/lib/geo/validity.js
  - toolkit/index.js
  - tools/check-geo-module.js
  - tools/check-bake-extract.js
  - tools/simulate-width-solidity.js
  - tools/check-cli-contract.js
  - package.json
  - tools/fixtures/geo/split-building.json
  - tools/fixtures/geo/rings-validity.json
  - tools/fixtures/geo/pbf-window.geojson
  - tools/fixtures/geo/heights-junk-table.json
  - tools/fixtures/geo/dropped-over-threshold.json
findings:
  critical: 6
  warning: 15
  info: 8
  total: 29
status: findings
---

# Phase 14: Code Review Report

**Reviewed:** 2026-12-06
**Depth:** standard
**Files Reviewed:** 17
**Status:** findings

## Summary

Adversarial per-file review of the Phase 14 bake verb, shared geo module, CLI registration, checks, width simulator, and fixtures, verified against `14-RESEARCH.md` §Security Domain, `14-CONTEXT.md`, and `14-LOCKS.md`. Six Critical defects are provable from the source (several reproduced with read-only `node -e` probes against the pure geo modules): uncaught async rejections crash the one-JSON harness, `--redecode` never re-verifies stored-byte SHA-256, CLI window parsing accepts an empty coordinate as 0 and an unbounded bbox exhausts the heap in `tileRangeForBbox`, and `validity.js` ships both zero-area collinear footprints and holes crossing their shells as valid output. Fifteen further warnings cover uncontained input paths, fetch hardening gaps, pin-write races, scan/census accounting holes, and gates that can pass while the defects they guard against are present.

Verified sound where claimed (no findings): grouping uses `Map` with null-prototype prop copies (`toolkit/lib/bake-extract.js:57-74`), `widths.js`/`roadsByClass` lookups are `hasOwnProperty`-guarded (`toolkit/lib/geo/widths.js:33`, `toolkit/lib/bake-extract.js:863`), gunzip is magic-gated with `maxOutputLength` (`toolkit/lib/bake-extract.js:1411-1419`), osmium is invoked by argument array without a shell (`toolkit/lib/bake-extract.js:1654-1660`), and no float-boundary errors were found in the 1%/2%/0.5% gates for denominators up to 200,000 (brute-force probe).

## Critical Issues

### CR-01: Network body-read failures escape as unhandled rejections — no JSON result, harness crash

**File:** `toolkit/lib/bake-extract.js:1366`, `toolkit/lib/bake-extract.js:1407`, `toolkit/index.js:168`, `toolkit/index.js:173-179`
**Issue:** Only the initial `fetch()` calls are wrapped. Body reads are not:
```js
// bake-extract.js:1366
const tjText = await res.text();
// bake-extract.js:1401-1407
try { res = await fetch(url, { headers: { 'User-Agent': UA } }); } catch (e) { ... }
if (!res.ok) return fail(...);
let buf = Buffer.from(await res.arrayBuffer());
```
A mid-body abort (the common network failure mode) rejects `fetchOne`/`fetchTileJson`, which rejects `bakeExtract`, which hits `await handler(...)` inside async `main()` (`toolkit/index.js:168`). The outer `try { main(); } catch` at `toolkit/index.js:173-179` is synchronous and cannot catch a later promise rejection, so Node crashes with a stack trace, prints no JSON object, and strands the other three fetch workers.
**Impact:** Any tile/TileJSON body failure crashes the verb instead of returning `{ok:false, stage:'fetch'}` with exit 1, violating the CLI one-JSON contract the phase's own check (`tools/check-cli-contract.js`) exists to prove.
**Fix:**
```js
let tjText;
try { tjText = await res.text(); } catch (e) { return fail('fetch', `TileJSON body read failed: ${e.message}`); }
// fetchOne: wrap the arrayBuffer() await the same way and return fail('fetch', ...)
// toolkit/index.js:
main().catch((e) => { console.error('HARNESS ERROR:', e); process.stdout.write(JSON.stringify({ ok: false, verb: process.argv[2] || null, error: String(e && e.message ? e.message : e) }) + '\n'); process.exit(2); });
```

### CR-02: Corrupt pin / PBF-ingress inputs throw uncaught through `--redecode` and the PBF leg

**File:** `toolkit/lib/bake-extract.js:1116`, `toolkit/lib/bake-extract.js:1698`, `toolkit/lib/bake-extract.js:1846-1848`
**Issue:** Three reachable throws escape the verb (same crash path as CR-01):
- `processIntermediates` unconditionally reads `ctx.origin.lat0` at line 1116 (`const m = metresPerDegree(ctx.origin.lat0);`), outside any try block. In `--redecode`, `ctx.origin` is the on-disk `manifest.origin` (line 1876); a manifest missing `origin` (with a valid `bbox`, so clip succeeds) throws `TypeError` instead of returning `fail('decode', ...)`.
- `obtainPbfFeatures` checks `fs.existsSync(geojsonPath)` then calls `fs.readFileSync(geojsonPath)` at line 1698 outside any try; a directory (or unreadable file) at `--pbf-geojson` throws `EISDIR` uncaught.
- `--redecode` tile loop (lines 1845-1848) does `fs.readFileSync(p)` after only an `existsSync` check; a directory named `${y}.pbf` throws uncaught.
**Impact:** The offline parity leg — the one path that must be pure, robust file IO over possibly-tampered stored data (BAKE-05) — crashes the harness on realistic corruption (trimmed/hand-edited manifest, stray directory) instead of a stage-named failure.
**Fix:** Validate manifest shape before processing (`origin.lat0/lon0` finite, `bbox` finite and ordered) and return `fail('decode', ...)`; wrap every ingress `readFileSync` in try/catch (or `statSync().isFile()` first) returning the stage-named fail, mirroring the existing manifest-read guard at lines 1836-1840.

### CR-03: `--redecode` never re-verifies per-tile / PBF-artifact SHA-256 — silent byte substitution passes parity

**File:** `toolkit/lib/bake-extract.js:1842-1852`, `toolkit/lib/bake-extract.js:1853-1867`, `toolkit/lib/bake-extract.js:1882-1888`
**Issue:** The MVT branch reads each stored tile by manifest coordinates and decodes it, but never compares `sha256Hex(buf)` or `buf.length` against `manifest.tiles[].sha256/bytes`. The PBF branch likewise never hashes `raw/window.geojson` against `manifest.pbfArtifact`. The only integrity check is `processed.featuresSha256 !== manifest.featuresSha256` (line 1882), which catches substitutions that change decoded output but not byte-level substitution that preserves decode (e.g. appended/altered ignored protobuf fields, re-encoded identical geometry).
**Impact:** Directly defeats the research threat mitigation "Silent data substitution (MITM/stale tiles) → Per-tile SHA-256 in manifest + re-decode hash parity check" (`14-RESEARCH.md` §Security Domain). A substituted raw tile that decodes identically is reported as a faithful pin.
**Fix:**
```js
const buf = fs.readFileSync(p);
if (buf.length !== t.bytes || sha256Hex(buf) !== t.sha256) {
  return fail('decode', `stored tile ${t.z}/${t.x}/${t.y} sha256 mismatch vs manifest`);
}
list.push({ z: t.z, x: t.x, y: t.y, buf });
// PBF branch: hash the window.geojson bytes and compare to manifest.pbfArtifact.sha256/bytes before parsing.
```

### CR-04: CLI window validation accepts empty coordinate as 0 and unbounded bbox — heap exhaustion in tile-range allocation

**File:** `toolkit/lib/bake-extract.js:1911-1920`, `toolkit/lib/bake-extract.js:115-123`, `toolkit/lib/geo/project.js:49-60`
**Issue:** Two gaps in `--center`/`--bbox` parsing:
- `const lat = Number(centerParts[0].trim());` (line 1913) — `Number('') === 0`, so `--center 2.934,` or `--center ,` passes the range checks at lines 1915-1916 as lon/lat 0 instead of failing stage `args`.
- `--bbox` accepts arbitrary digit counts (`/^(\d+)x(\d+)$/`, line 1917; only `> 0` checked, line 1920). `deriveBbox` (lines 115-123) then produces planet-scale coordinates (at `--center 90,0`, `metresPerDegree(90).lon ≈ 6.8e-12`, so east/west diverge to ±1.7e14 degrees), and `tileRangeForBbox` (project.js lines 57-59) `push`es every clamped tile with no count cap. Reproduced: `tileRangeForBbox({west:-180,south:-85,east:180,north:85},14,1)` exhausts the 4 GB Node heap and aborts (~17 s). The resulting tile count also far exceeds OpenFreeMap's ≤3,000-tile offline allowance cited in research.
**Impact:** A typo'd or hostile `--bbox`/`--center` crashes the machine process (OOM) or attempts a quota-blowing fetch fan-out, instead of an `args` failure. The empty-component case silently bakes (and activates, via `active.json`) an extract at 0,0.
**Fix:** Reject empty trimmed parts; cap `bboxM` magnitude and validate the derived bbox lies within lon [-180,180] / lat [-90,90]; compute the tile count arithmetically (`(xMax-xMin+1)*(yMax-yMin+1)`) and fail `args` above a cap (3,000) before allocating — both at the CLI (`bakeExtract:1939` call site must be guarded, and `tileRangeForBbox` should throw `RangeError` on absurd counts so the fixture-ingress fallback at line 261 cannot OOM either).

### CR-05: Zero-area collinear footprints pass validity and ship as repaired buildings

**File:** `toolkit/lib/geo/validity.js:80-93`
**Issue:** Degeneracy is an exact float comparison:
```js
const degenerate = (pts.length + 1 < 4) || signedArea === 0;
```
For realistic collinear points `[[101.68,2.934],[101.681,2.9345],[101.682,2.935],...]` the shoelace sum over untranslated ~101-magnitude coordinates yields `-2.84e-14`, not 0 (reproduced by probe): `classifyRing` returns `degenerate:false`, and `repairBuilding` returns `action:'repaired', reasons:['windingFixed']` with the collinear ring intact in the output geometry.
**Impact:** Invalid zero-area polygons enter the frozen `features.geojson` contract (downstream triangulation/extrusion chokes or silently drops them), inflate the census `repaired` count, and evade the >2% dropped-footprint fail-closed gate — the exact accounting GEO-05 exists to provide.
**Fix:** Translate points by the first vertex before the shoelace sum to cancel magnitude error, and replace `signedArea === 0` with an area tolerance, e.g. `Math.abs(signedArea) < 1e-11` (≈0.12 m² in degree² at this latitude: 0.36 m² ≈ 2.9e-11 deg²), so sub-quantization slivers classify degenerate.

### CR-06: Holes crossing their shell are shipped unchanged (invalid GeoJSON topology)

**File:** `toolkit/lib/geo/validity.js:196-207`
**Issue:** Hole containment is decided by the hole's first vertex only, and crossing holes are kept either way:
```js
const insideShell = pointInRing(hole.pts[0], shell.pts);
const crossing = ringsCross(hole.pts, shell.pts);
if (!insideShell && !crossing) { /* drop hole */ }
if (crossing && !insideShell) { reasons.push('holeCrossingShell'); }
keptRings.push(hole.closed);
```
Reproduced by probe: a hole starting inside the shell but crossing its edge is kept with no hole reason recorded at all; a hole starting outside is kept with only `holeCrossingShell`. `reason 'holeCrossingShell'` is also never counted in the bake census (see WR-08). Bake-side hole clipping (`toolkit/lib/bake-extract.js:677-680`, holes clipped independently of the shell) manufactures exactly this case at bbox edges.
**Impact:** The pinned extract contains polygons whose holes cross their exterior — topologically invalid GeoJSON that strict consumers (triangulators, Phase 17 extrusion) reject or mis-render, passing through the validity gate that is supposed to catch it.
**Fix:** Drop any hole that is not fully contained (check all hole vertices, or vertex + crossing): `if (crossing) { reasons.push('holesDropped'); continue; }` — a crossing hole cannot be kept as valid geometry under the "repair mechanical defects, never invent shapes" policy.

## Warnings

### WR-01: Input paths outside `--out` are uncontained; containment itself is lexical-only (no symlink resolution)

**File:** `toolkit/lib/bake-extract.js:100-103`, `toolkit/lib/bake-extract.js:1694`, `toolkit/lib/bake-extract.js:1713-1715`, `toolkit/lib/bake-extract.js:1846`, `tools/simulate-width-solidity.js:313`, `tools/simulate-width-solidity.js:321-322`
**Issue:** `--out`/`--redecode` get `insideRepo()` (lexical `path.resolve` + `path.relative` prefix check at lines 100-103 — a symlink/junction planted inside the repo pointing outside escapes it, since `realpath` is never taken). The other external-data paths get nothing: `--pbf-geojson` (line 1694) and `--pbf-file` (line 1714) are `path.resolve(REPO, ...)` only, so absolute paths anywhere on disk are read — and `--pbf-geojson` bytes are copied verbatim into the pin at `raw/window.geojson` (lines 1706-1710, written at 1323-1326), i.e. arbitrary readable local files can be baked into a tracked pin. `--redecode` tile coordinates come straight from the on-disk manifest (`String(t.x)`, `${t.y}.pbf`, line 1846) with no integer/range validation, so a tampered manifest (`t.x = "../.."` segments) reads outside the pin dir. The width sim repeats the pattern: `resolvePin` joins `active.pin` unchecked (line 313) and `--extract`/`--out` accept absolute outside-repo paths (lines 321-322).
**Impact:** Path traversal via untrusted pin/manifest data and via flags the research explicitly flagged (`--out` traversal class) — reads/writes escape the intended roots, and foreign file content can be laundered into the committed extract.
**Fix:** Apply one containment helper (canonicalize with `fs.realpathSync` where the target exists, then `path.relative` with a separator-aware `..` check) to `--pbf-geojson`, `--pbf-file`, sim `--extract`/`--out`, and `active.pin` in the sim; validate redecode tile coords as integers in `[0, 2^z)`.

### WR-02: Fetch hardening gaps — http template passes, redirects unvalidated, body buffered before size cap, no timeout

**File:** `toolkit/lib/bake-extract.js:1361`, `toolkit/lib/bake-extract.js:1366`, `toolkit/lib/bake-extract.js:1377-1385`, `toolkit/lib/bake-extract.js:1402`, `toolkit/lib/bake-extract.js:1407-1410`
**Issue:** The TileJSON template check validates only `tplUrl.hostname === 'tiles.openfreemap.org'` (line 1383) — an `http://` (plaintext, MITM-substitutable) template passes. Both fetches use default redirect handling with no `res.url` revalidation, so a redirect to an internal/plaintext target bypasses the hostname check entirely. Tile size caps are enforced only after `await res.arrayBuffer()` has buffered the entire body (line 1407 before the length check at 1408), and TileJSON `res.text()` (line 1366) is unbounded. No `AbortSignal.timeout` is set on either fetch.
**Impact:** The SSRF/decompression-bomb mitigations in the research security domain are partially illusory: a hostile or compromised endpoint can downgrade to http, redirect off-host, stream an unbounded body into memory, or hang the bake indefinitely.
**Fix:** Require `tplUrl.protocol === 'https:'`; pass `redirect: 'error'` (or validate `new URL(res.url)` protocol+host after each fetch); pre-check `Content-Length` and stream with a byte counter that aborts past 10 MB; add `signal: AbortSignal.timeout(...)` to both fetches.

### WR-03: Pin write — unsanitized explicit pin name, same-second race, orphan pin on active-flip failure

**File:** `toolkit/lib/bake-extract.js:1245-1260`, `toolkit/lib/bake-extract.js:1328-1335`, `toolkit/lib/bake-extract.js:1347-1351`
**Issue:** (a) `ctx.pin` is joined verbatim (`path.join(outDir, pin)`, lines 1247/1259) with no basename validation — `bakeFromFeatures` is exported, and a pin like `../evil` (win32 join confirmed to escape) writes the pin outside `outDir`. (b) Auto-pin collision handling is `existsSync` polling (lines 1254-1257, rechecked 1328) with no reservation: two concurrent same-second bakes pick the same pin, and the loser's `renameSync` (line 1331) fails with a generic write error instead of taking the `_2` suffix the LOCKS.md layout promises. (c) The pin is renamed into place (line 1331) *before* `active.json` is written (lines 1333-1335); if the active flip fails, the catch (line 1347) removes only the tmp dir — the orphan pin remains on disk with the bake reported failed, contradicting "nothing written unless all stages pass." The active tmp name is also predictable (`.active.json.tmp-${process.pid}`, line 1333), followable by a pre-planted symlink.
**Impact:** Traversal via API-supplied pin names, failed concurrent bakes that should succeed under suffixed names, and failed bakes that leave unrecorded pin directories in the tracked extract root.
**Fix:** Validate `pin` against `/^[\w.-]+$/` with no separators/`..`; claim the pin name atomically (exclusive `mkdir` reservation or rename-retry loop that re-picks `_n` on `EEXIST`); on active-flip failure, remove the just-renamed pin dir before returning fail; create the active tmp with `fs.mkdtempSync`/`openSync(..., {flag:'wx'})`.

### WR-04: Forced-PBF pins embed a scan that can contradict `pathTaken`

**File:** `toolkit/lib/bake-extract.js:1080`, `toolkit/lib/bake-extract.js:1739`, `toolkit/lib/bake-extract.js:1931-1934`, `toolkit/lib/bake-extract.js:1275`, `toolkit/lib/bake-extract.js:1304`
**Issue:** `--force-pbf` passes `scanOverride: null` (line 1934 → line 1739), so `processIntermediates` recomputes `scanArtifacts` on the PBF features using fallback synthetic tile lines (`seamTileLines` with `fetchTiles: []` falls back to `tileRangeForBbox(bbox, ZOOM, 1)`, lines 258-261). The resulting `manifest.scan.pathDecision` is whatever those synthetic lines produce (commonly `'mvt'`) while `manifest.pathTaken` is `'pbf'` — and `check-bake-extract.js` asserts `pathTaken === pathDecision` only for the recorded artifact vs the auto-switched live pin, never for forced pins.
**Impact:** Forced-PBF (and fixture-ingress) pins carry self-contradictory provenance: `COVERAGE.md` prints `pathDecision: mvt` beside `pathTaken: pbf`, undermining the manifest as the offline contract Phases 15-18 trust.
**Fix:** When `pathTaken === 'pbf'` and no override is supplied, embed an explicit scan record with `pathDecision: 'pbf'` and a `why: 'forced-pbf'` (or zeroed detectors), instead of re-scanning osmium features against invented tile lines.

### WR-05: Duplicate-artifact detector fires on fragments that splice/chain successfully (false PBF triggers)

**File:** `toolkit/lib/bake-extract.js:555-569`, `toolkit/lib/bake-extract.js:572-588`, `toolkit/lib/bake-extract.js:623-635`
**Issue:** `_duplicateFlag` is computed from pre-splice polygon bboxes (buildings, lines 558-568) and pre-chain part bboxes (roads, lines 624-634), i.e. *before* the seam splice (step 3, line 572+) and road chaining (line 636) that resolve those fragments. Any successfully spliced building whose fragment bboxes overlap with positive area (routine for diagonal seams) or any bent multi-part road keeps `duplicateFlag: true` forever, and `scanArtifacts` counts it affected (line 945).
**Impact:** The >1% artifact gate can trip on geometry the stitcher already healed, forcing the expensive 254 MB osmium leg (or a spurious `fetch` failure when osmium is absent) for a clean window — the research detector was specified for *residual* duplicates after dedupe ("residual buffer dup", `14-RESEARCH.md` §Stitch Safeguards).
**Fix:** Recompute the duplicate flag after splice/chaining on the residual polygons/parts (post-step-3), so only unhealed overlaps count.

### WR-06: Buildings/holes vanishing at dissolve/clip are never counted — the >2% fail-closed gate can be evaded

**File:** `toolkit/lib/bake-extract.js:554`, `toolkit/lib/bake-extract.js:622`, `toolkit/lib/bake-extract.js:672-682`, `toolkit/lib/bake-extract.js:728-729`, `toolkit/lib/bake-extract.js:741-764`
**Issue:** Silent disappearance points precede the validity stage whose `preValidity` denominator defines `droppedPct`: dissolve groups with no surviving polygons `continue` (line 554) and roads with no parts `continue` (line 622) with no counter; `clipPolygonCoords` drops holes that clip to <3 points without recording `holesDropped` (lines 677-680); `clipStage` drops items whose clipped geometry is null (lines 728-729) — a degenerate footprint at the bbox edge vanishes here and never reaches `repairBuilding`. `validityStage` then computes `droppedPct` over post-clip survivors only (lines 748, 764), while `14-LOCKS.md` defines the denominator as building footprints pre-validity.
**Impact:** A bake whose invalid footprints concentrate at the bbox edge (or in empty dissolve groups) reports a low `droppedPct` and writes the pin instead of failing closed; the census under-reports drops accordingly.
**Fix:** Count every pre-validity disappearance (dissolve-empty buildings, clip-null buildings, clip-dropped holes) in a `dropped`-adjacent counter included in both numerator and denominator of `droppedPct`, or move the denominator to the pre-clip dissolved building count.

### WR-07: `render_min_height` is unbounded and can exceed `render_height`

**File:** `toolkit/lib/geo/heights.js:66-75`, `toolkit/lib/geo/heights.js:132-141`
**Issue:** `resolveMinHeight` accepts any finite value ≥ 0 with no clamp and no relation to the resolved height; `clampHeight` is applied only to `render_height`. Probe: `resolveHeight({render_height:10, render_min_height:999})` → `{render_height:10, render_min_height:999, clamped:false}`; `render_min_height:1e9` passes through verbatim.
**Impact:** Corrupt tile/fixture props emit inverted building extrusions (min above max) into the frozen schema; downstream Phase 17 extrusion inherits nonsense heights uncaught, with no quarantine/clamped accounting.
**Fix:** Clamp `render_min_height` into `[0, render_height]` after height resolution, setting `quarantined` (or a dedicated counter) when the raw value was non-finite, negative, or above the resolved height.

### WR-08: Validity census undercounts repair reasons; counters are per-feature but named per-point/hole

**File:** `toolkit/lib/bake-extract.js:757-761`, `toolkit/lib/geo/validity.js:143-145`, `toolkit/lib/geo/validity.js:202-206`, `toolkit/lib/geo/validity.js:217-218`
**Issue:** `validity.js` header promises repair defects are "all counted in reasons" (lines 4-6), but `validityStage` only tallies four reasons (`windingFixed`, `pointsDeduped`, `holesDropped`, `multipolygons`, lines 758-761). `ringClosed` (validity.js line 144) and `holeCrossingShell` (line 205) are produced and then silently dropped from the census. Additionally `dedupedPoints` and `holesDropped` increment once per *feature* bearing the reason, not per point/hole removed, so the census fields do not mean what their names claim in `COVERAGE.md`.
**Impact:** The machine/human census (single source for downstream gates per BAKE-03) silently omits two repair classes and mislabels two counts — exactly the drift the "one counts object" design was meant to prevent.
**Fix:** Count every reason `repairBuilding` emits in `validityStage` (add `ringClosed`/`holeCrossingShell` fields), and either return occurrence counts from `repairBuilding` or rename the census fields to `featuresWithDedupedPoints` etc.

### WR-09: PBF-leg road `name` is mapped then unconditionally discarded

**File:** `toolkit/lib/bake-extract.js:1599`, `toolkit/lib/bake-extract.js:816`
**Issue:** The osmium mapping deliberately populates `name: tags.name ? String(tags.name) : null` (line 1599), `mergePropsFillMissing` preserves it through dissolve, but `finalizeFeatures` hardcodes `name: null` for every road (line 816).
**Impact:** Real street names available on the PBF leg are lost in the frozen extract without any record that they were dropped, forcing Phase 15's name join to re-derive what the bake already had.
**Fix:** `name: p.name === null || p.name === undefined ? null : String(p.name)` in `finalizeFeatures` (tile path still yields `null`, preserving current tile-pin behavior).

### WR-10: Water features bypass osm_id dissolve — tile fragments ship as duplicate features

**File:** `toolkit/lib/bake-extract.js:498-503`, `toolkit/lib/bake-extract.js:649-651`
**Issue:** Water intermediates are diverted before grouping (`waterItems.push(item); continue;`, lines 500-503) and re-emitted one-per-intermediate (lines 649-651). A lake split across two z14 tiles therefore appears as two (or more) `features.geojson` entries with the same `osm_id`, each retaining its tile-edge straight cut, instead of one dissolved feature. Buildings/roads get dedupe/splice; water gets neither.
**Impact:** Duplicate `osm_id` water features with seam cuts in the pinned extract; census `waterAreaM2` double-counts wherever MVT buffer fragments overlap, and downstream consumers keying by `osm_id` see ambiguous duplicates.
**Fix:** Group water by `osm_id` like roads: merge all polygon components per id into one `MultiPolygon` (with canonical-ring dedupe as for buildings), counted in `dissolve` census.

### WR-11: Exported `WIDTH_TABLE` and `CLAMP` are shared mutable objects — any importer can rewrite the locks

**File:** `toolkit/lib/geo/widths.js:15-25`, `toolkit/lib/geo/heights.js:31-33`, `toolkit/lib/geo/heights.js:71-75`
**Issue:** `WIDTH_TABLE` is a plain object literal and `CLAMP` a plain array, both exported by reference. `clampHeight` reads the live `CLAMP[0]/[1]` on every call, and `writePin` embeds the live `WIDTH_TABLE` reference in the manifest (line 1302). A single downstream consumer doing `WIDTH_TABLE.minor.width = 99` or `CLAMP[1] = 5` silently corrupts the resolver/table for every other consumer in the process — the "single locked table" guarantee (GEO-04) rests on nothing.
**Impact:** Cross-module state mutation with no error; manifests and heights change behavior based on import order and unrelated code.
**Fix:** `Object.freeze` each table entry and the table itself, and freeze `CLAMP` (`Object.freeze([3, 300])`), relying on the existing copy-returning `widthForClass`.

### WR-12: Osmium child processes have no timeout or output-buffer ceiling

**File:** `toolkit/lib/bake-extract.js:1623`, `toolkit/lib/bake-extract.js:1654-1662`
**Issue:** All four `spawnSync('osmium', ...)` calls (probe, extract, tags-filter, export) pass only `encoding: 'utf8'` — no `timeout`, no `maxBuffer`. A hung osmium (or one chewing a corrupt 254 MB PBF) blocks the bake forever; >1 MB of stderr (osmium progress output on large extracts) trips Node's default `maxBuffer` and surfaces as a misleading spawn failure.
**Impact:** The fallback leg — invoked precisely when the primary path has already failed — can hang the verb indefinitely or fail spuriously on large inputs.
**Fix:** Pass `{ encoding: 'utf8', timeout: 600000, maxBuffer: 64 * 1024 * 1024 }` (tune to the documented 254 MB one-off) and map `ETIMEDOUT`/`ENOBUFS` errors to a stage-`fetch` fail naming the osmium subcommand.

### WR-13: The gates themselves pass while guarding defects are present (weak clip assert, bypassable offline scan, deferred final-pin)

**File:** `tools/check-geo-module.js:145-148`, `tools/check-bake-extract.js:836-874`, `tools/check-bake-extract.js:750-787`, `package.json:15`
**Issue:** Three reliability holes, each hiding a defect class above:
- Clip sanity (check-geo lines 145-148) asserts only that a crossing segment returns ≥1 part with ≥2 points — a `clipLineString` that returned the input segment unclipped (`[101.67,...],[101.70,...]`) would pass. No clipped coordinates are ever asserted.
- The offline scan (check-bake lines 836-874) greps the exact token `'fet' + 'ch('` — `fetch (` with a space, `https.get(`, or `globalThis.fetch` all bypass it — and scans only `toolkit/lib/geo`, `check-geo-module.js`, and itself for network tokens; `tools/simulate-width-solidity.js` is unscanned entirely.
- `check:bake` in package.json (line 15) runs without `--final-pin`, so the active pin's heightResolver/widthTable/banner lock assertions permanently report `'deferred-final-pin'` and can never fail the default gate (lines 750-787), even though a final pin exists.
**Impact:** CI stays green while clipping, offline-purity, and lock-drift regressions ship — the Wave 0 checks overstate the assurance Phases 15-18 are told to rely on.
**Fix:** Assert exact clipped coordinates for a known crossing segment/polygon; broaden the scan (regex over `fetch\s*\(|https?\.get|XMLHttpRequest|WebSocket`, include the sim script); add `--final-pin` to the `check:bake` script now that the final pin is recorded.

### WR-14: Non-numeric `osm_id` makes the feature sort comparator return NaN — order becomes implementation-defined

**File:** `toolkit/lib/bake-extract.js:76-79`, `toolkit/lib/bake-extract.js:838-846`
**Issue:** `osmIdOf` returns the raw value when `Number(v)` is non-finite (`Number.isFinite(n) ? n : v`, lines 76-79), so fixture/PBF ingress can carry string ids into `finalizeFeatures`. There, `const dn = Number(a.properties.osm_id) - Number(b.properties.osm_id); if (dn !== 0) return dn;` (lines 841-842) returns `NaN` for such pairs — `NaN !== 0` is true — and the geometry tiebreak below is never reached. Reproduced: sorting `['abc', 5, 3]` with this comparator leaves `'abc'` first (treated as equal to everything), an inconsistent comparator whose output permutation depends on initial order and engine sort internals.
**Impact:** Violates the LOCKED deterministic ordering (`layerRank`, then `osm_id` ascending, 7dp) that byte-parity `--redecode` and downstream consumers assume; identical inputs in different arrival orders can produce different `features.geojson` bytes.
**Fix:** Coerce at ingest: `osmIdOf` should return `Number.isFinite(n) ? n : 0` (counting fallbacks if desired), and/or make the comparator fall back to string comparison when either side is non-finite.

### WR-15: Width-sim residual gap ignores the synthetic leg; missing manifest origin silently defaults to Putrajaya

**File:** `tools/simulate-width-solidity.js:325`, `tools/simulate-width-solidity.js:419-427`
**Issue:** On cap-fallback the sim records `residualGapPct = round2(100 - real[def.archCap])` (line 425), but the fallback triggers when *either* leg misses 99%. If `real[cap] === 100` and `synthetic[cap] === 90`, the recorded `residualGapPct` is `0` while the lockRule text claims a residual gap was measured. Separately, `const origin = manifest.origin || { lat0: 2.934, lon0: 101.681 }` (line 325) silently substitutes the Putrajaya origin for a pin whose manifest lacks `origin`, projecting its geometry from the wrong origin instead of failing.
**Impact:** `widths.json` — the evidence `check-geo-module.js` asserts `widths.js` against — can certify a cap lock with a false-zero residual gap, and can lock widths from a mis-projected pin without any signal in the output.
**Fix:** `residualGapPct = round2(100 - Math.min(synth[cap], real[cap]))`; throw when `manifest.origin` is absent rather than defaulting.

## Info

### IN-01: Dead/tautological code in the new files

**File:** `tools/check-geo-module.js:42-46`, `toolkit/lib/bake-extract.js:701-703`, `toolkit/lib/geo/heights.js:123-127`
**Issue:** `arg()` is defined and immediately `void`ed (check-geo lines 42-46); `clipGeometry` returns `parts[0].length ? parts[0] : parts[0]` (bake line 703); the raw-path default sets `quarantined = true` twice (heights lines 123 and 127).
**Fix:** Delete the dead helper and tautology; drop the redundant assignment.

### IN-02: Remote TileJSON strings flow unsanitized into manifest pin names and Markdown sidecars; `lockedFrom` is hardcoded

**File:** `toolkit/lib/bake-extract.js:1386-1390`, `toolkit/lib/bake-extract.js:1143`, `toolkit/lib/bake-extract.js:1159`, `toolkit/lib/bake-extract.js:1299`
**Issue:** `tilejsonVersion` is accepted as any JSON type and interpolated raw into `ATTRIBUTION.md`/`COVERAGE.md` (a hostile version string containing newlines injects arbitrary Markdown headings); the version-segment extraction only checks non-empty (a template of `/planet/{z}/{x}/{y}` yields segment `'{z}'` and still passes). `heightResolver.lockedFrom` at line 1299 hardcodes one census pin string for every future bake, so it will lie about provenance the moment the constants change.
**Fix:** Coerce/validate `tj.version` to a short string, validate the segment against a date-segment pattern, strip newlines from interpolated sidecar fields, and derive `lockedFrom` from the heights module (or drop the field).

### IN-03: Empty-window bakes succeed and activate an empty pin

**File:** `toolkit/lib/bake-extract.js:764`, `toolkit/lib/bake-extract.js:1033-1044`
**Issue:** With `denominator === 0` the scan reports `affectedPct 0 / pathDecision 'mvt'`, and with `preValidity === 0`, `droppedPct` is 0 — so a window of pure water/empty tiles (each ≥1024 bytes, passing the short-tile guard) writes and activates a pin with zero buildings and roads.
**Fix:** If empty windows are not a legitimate use, fail stage `decode`/`scan` when denominator is 0; if they are, record the emptiness explicitly in `COVERAGE.md`/stdout warnings.

### IN-04: Crash during write leaves scratch dirs; renames are not fsynced

**File:** `toolkit/lib/bake-extract.js:1260`, `toolkit/lib/bake-extract.js:1331-1335`, `toolkit/lib/bake-extract.js:1349-1351`
**Issue:** Cleanup in `finally` only runs on orderly return; a kill/power loss mid-write leaves `${pin}.tmp-*` dirs and `.active.json.tmp-<pid>` files in the tracked extract root forever (no startup sweep), and neither files nor the renamed directory are `fsync`ed before `active.json` flips to point at them.
**Fix:** Sweep stale `.tmp-` scratch on bake start; `fsync` pin files (and ideally the directory) before the rename/active flip if durability matters for the committed pin.

### IN-05: New devDependencies are caret-ranged with no lockfile — decoder versions are not reproducible

**File:** `package.json:57`, `package.json:64`
**Issue:** `@mapbox/vector-tile: ^3.0.0` and `pbf: ^5.2.1` are declared with caret ranges and the workspace has no root `package-lock.json` (per AGENTS.md stack notes), so a fresh install may resolve different decoder builds than the ones the pin's `featuresSha256` parity was proven against.
**Fix:** Commit a lockfile, or pin exact versions for the two decode-critical deps (the research already records the verified versions).

### IN-06: Width-sim flag parsing silently defaults when a flag value is missing

**File:** `tools/simulate-width-solidity.js:501-508`
**Issue:** `parseFlags` requires `argv[i+1]` truthiness but never errors: a trailing `--extract` with no value silently falls back to the live extract dir, so evidence can be recorded against a different pin than the operator intended (the output does name `recordedFromPin`, which is the only tell).
**Fix:** Exit 2 with a usage error when `--extract`/`--out` lacks a following value, matching the toolkit's `splitArgs` discipline.

### IN-07: Manifest scan percentage is rounded for display while the decision uses the raw value

**File:** `toolkit/lib/bake-extract.js:1033-1044`
**Issue:** `pathDecision` compares raw `affectedPct` (`rawPct > 1`, line 1044) but the manifest stores `Math.round(rawPct * 10000) / 10000` (line 1038). A raw 1.00004% can therefore display as `1` beside `pathDecision: 'pbf'` in `manifest.json`/`COVERAGE.md`, reading as a threshold violation by auditors replaying the numbers.
**Fix:** Store enough precision (or store both raw counts prominently — denominator/affected are already stored, so note the recompute in COVERAGE) so the displayed percentage reproduces the decision.

### IN-08: Geo/bake checks hard-depend on phase-directory evidence paths

**File:** `tools/check-geo-module.js:201`, `tools/check-bake-extract.js:793`
**Issue:** `check-geo-module.js` hard-fails forever if `.planning/phases/14-.../width-sim/widths.json` is moved by later milestone archival/cleanup, and `check-bake-extract.js` similarly hard-requires `14-artifact-scan.json` in the phase dir. The house gates thus have an expiry date tied to planning-directory housekeeping unrelated to code health.
**Fix:** Mirror the two evidence files to a permanent home (e.g. `tools/fixtures/geo/` or the extract pin dir) and point the checks there, or have the checks read them from the active pin manifest/config when present.

---

_Reviewed: 2026-12-06_
_Reviewer: OpenCode (gsd-code-reviewer)_
_Depth: standard_
