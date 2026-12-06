---
phase: 14-bake-spikes-pinned-extract-shared-geo-module
fixed_at: 2026-12-06T21:31:14+08:00
review_path: .planning/phases/14-bake-spikes-pinned-extract-shared-geo-module/14-REVIEW.md
iteration: 1
findings_in_scope: 21
fixed: 21
skipped: 0
status: all_fixed
---

# Phase 14: Code Review Fix Report

**Fixed at:** 2026-12-06T21:31:14+08:00
**Source review:** .planning/phases/14-bake-spikes-pinned-extract-shared-geo-module/14-REVIEW.md
**Iteration:** 1

**Summary:**
- Findings in scope (Critical + Warning): 21
- Fixed: 21
- Skipped: 0
- Info findings: 6 fixed within the same edits, 2 left (IN-04, IN-08, documented below)

All four required gates pass after the fixes:
`node tools/check-geo-module.js --self-check` PASS (70 assertions),
`node tools/check-bake-extract.js --final-pin` PASS (all checks true, incl. redecode-parity on the frozen live pin),
`node tools/check-cli-contract.js` PASS,
`npm run check:capture` PASS (333 matched, unmutated).
`npm run check:bake` now also runs `--final-pin` and passes.

Negative probes run during fixing (spawned CLI, one JSON + stage asserted):
`--center 2.934,` → exit 1 stage args; `--bbox 999999999x999999999` and `--center 90,0` → exit 1 stage args (derived-bbox extents, before any fetch);
redecode of a scratch pin copy with `origin` deleted → exit 1 stage decode;
redecode after appending a newline byte to stored `raw/window.geojson` → exit 1 stage decode (pbfArtifact SHA mismatch);
redecode of a crafted mvt pin with a directory at the tile path → exit 1 stage decode;
width sim with trailing `--extract` and no value → exit 2.

## Fixed Issues

### CR-01: Network body-read failures escape as unhandled rejections

**Files modified:** `toolkit/lib/bake-extract.js`, `toolkit/index.js`
**Commit:** 81397a9
**Applied fix:** Body reads now stream through `readBodyCapped()` (byte counter, mid-read abort past cap, try/catch → `fail('fetch', …)`) for both TileJSON and tiles; `main().catch(...)` in `toolkit/index.js` guarantees one JSON object + exit 2 for any late verb rejection.

### CR-02: Corrupt pin / PBF-ingress inputs throw uncaught

**Files modified:** `toolkit/lib/bake-extract.js`
**Commit:** 81397a9
**Applied fix:** Redeode validates manifest `origin` (finite lat0/lon0 in range) and `bbox` (finite, ordered, in extents) before processing → `fail('decode', …)`; `processIntermediates` guards ctx origin/bbox; `--pbf-geojson` read is stat+isFile+try/catch; redecode tile reads use stat isFile + try/catch.

### CR-03: `--redecode` never re-verifies stored-byte SHA-256

**Files modified:** `toolkit/lib/bake-extract.js`
**Commit:** 81397a9
**Applied fix:** MVT leg compares each stored tile's length + `sha256Hex` against `manifest.tiles[].bytes/sha256`; PBF leg hashes `raw/window.geojson` against `manifest.pbfArtifact.bytes/sha256` before parsing. Missing hash fields fail stage decode.

### CR-04: Empty `--center` component and unbounded bbox

**Files modified:** `toolkit/lib/geo/project.js`, `toolkit/lib/bake-extract.js`
**Commit:** f4aa622, 81397a9
**Applied fix:** Empty trimmed center parts rejected at stage args; derived bbox must be finite and within lon [-180,180]/lat [-90,90]; `tileRangeForBbox` computes the count arithmetically and throws `RangeError` above a 3000-tile cap (CLI catches it as stage args before any fetch/allocation).

### CR-05: Zero-area collinear footprints pass validity

**Files modified:** `toolkit/lib/geo/validity.js`, `tools/fixtures/geo/rings-validity.json`
**Commit:** f4aa622
**Applied fix:** Shoelace sum translated to the first vertex; degeneracy is `Math.abs(signedArea) < 1e-11` deg² instead of `=== 0`; collinear rings classify degenerate (new `collinear` flag keeps bowties self-intersecting). Reproduced pre-fix with a 5-point collinear ring (area −2.84e-14, degenerate:false); new fixture case `collinearRing` drops as degenerate.

### CR-06: Holes crossing their shell shipped unchanged

**Files modified:** `toolkit/lib/geo/validity.js`, `tools/fixtures/geo/rings-validity.json`
**Commit:** f4aa622
**Applied fix:** Any hole crossing its shell is now dropped (reasons `holeCrossingShell` + `holesDropped`, both counted) instead of kept; fully-outside holes already dropped. New fixture case `holeCrossingShell` asserts repaired output with 1 ring.

### WR-01: Uncontained input paths, lexical-only containment

**Files modified:** `toolkit/lib/bake-extract.js`, `tools/simulate-width-solidity.js`
**Commit:** 81397a9, f54a415
**Applied fix:** `insideRepo()` canonicalizes via `fs.realpathSync` where the target exists (segment-aware `..` check) in both files; `--pbf-geojson`/`--pbf-file` and sim `--extract`/`--out` must be inside the repo; redecode tile coords validated as integers in `[0, 2^z)`; sim `active.pin` and toolkit `active.pin` must resolve inside their extract root.

### WR-02: Fetch hardening gaps

**Files modified:** `toolkit/lib/bake-extract.js`
**Commit:** 81397a9
**Applied fix:** TileJSON template must be `https:` on `tiles.openfreemap.org`; final redirected URL revalidated (https + host) after each fetch; `Content-Length` pre-check plus streamed byte-counter caps (TileJSON 5 MB, tiles 10 MB); `AbortSignal.timeout(60000)` on both fetches.

### WR-03: Pin-write name validation, race, orphan pin

**Files modified:** `toolkit/lib/bake-extract.js`
**Commit:** 81397a9
**Applied fix:** Explicit pin names validated against `/^[\w.-]+$/` (no separators/`..`); auto-pin rename retries with the next `_n` suffix on EEXIST/ENOTEMPTY/EPERM, rebuilding the manifest family under the new name; a failure after rename (e.g. active flip) removes the just-created pin dir; active tmp uses a random suffix with `flag:'wx'` instead of a predictable pid-only name.

### WR-04: Forced-PBF pins embed a contradictory scan

**Files modified:** `toolkit/lib/bake-extract.js`, `tools/check-bake-extract.js`
**Commit:** ffd4b6e, 81397a9, f54a415
**Applied fix:** CLI `--force-pbf` pins embed an explicit scan record (`pathDecision: 'pbf'`, `why: 'forced-pbf'`, zeroed detectors, real dissolved denominator) instead of re-scanning against synthetic tile lines; check-bake asserts both fields on the forced fixture pin. Note: direct `bakeFromFeatures` fixture ingress (pathTaken pbf, no forced flag) still re-scans by design — the scan-detectors check builds its evidence that way.

### WR-05: Duplicate detector fires on healed fragments

**Files modified:** `toolkit/lib/bake-extract.js`
**Commit:** ffd4b6e
**Applied fix:** Duplicate flags recomputed after seam splice (buildings) and after road chaining, on residual polygons/chains only; healed single-geometry groups no longer flag.

### WR-06: Vanishing buildings/holes evade the >2% gate

**Files modified:** `toolkit/lib/bake-extract.js`
**Commit:** ffd4b6e
**Applied fix:** Empty dissolve groups, clip-away buildings/roads, and clip-dropped holes are counted (`vanishedBuildings/Roads/Water`, `clippedAwayBuildings/Roads`, `clippedHolesDropped`, sampled ids). `preValidityDroppedBuildings` enters both numerator and denominator of `droppedPct`. Thresholds unchanged (1 / 2 / 0.5); the denominator is now the pre-clip dissolved building count, per the finding and the LOCKS "pre-validity" wording — flagged here explicitly.

### WR-07: `render_min_height` unbounded / above height

**Files modified:** `toolkit/lib/geo/heights.js`, `tools/fixtures/geo/heights-junk-table.json`
**Commit:** f4aa622
**Applied fix:** `render_min_height` clamped into `[0, render_height]` after height clamping; non-finite/negative/above-height raw values set `quarantined`. Three new junk-table rows (above, negative, within).

### WR-08: Validity census undercounts reasons

**Files modified:** `toolkit/lib/geo/validity.js`, `toolkit/lib/bake-extract.js`
**Commit:** f4aa622, ffd4b6e
**Applied fix:** `repairBuilding` returns `reasonCounts` (per-occurrence: deduped points, dropped/crossing holes, ringClosed, windingFixed); `validityStage` tallies every emitted reason including new `ringClosed`/`holeCrossingShell` census fields, so `dedupedPoints`/`holesDropped` are true occurrence counts. COVERAGE.md validity line renders the new fields.

### WR-09: PBF-leg road `name` discarded

**Files modified:** `toolkit/lib/bake-extract.js`
**Commit:** ffd4b6e
**Applied fix:** `finalizeFeatures` preserves `name` (`String(p.name)` when present, else null). **Flagged:** the frozen live pin was baked with names discarded (433 roads), so byte-exact redecode would break if names were simply kept. Redeode therefore detects the pin era from the stored (hash-gated) `features.geojson` — all-null road names → reproduce with null names; any named road → preserve. The frozen pin is untouched and still verifies (`redecode-parity` PASS); future pins will carry real road names. No frozen-schema change (the `name` field already existed). Adopting names into a frozen pin would require a fresh dated pin in a later phase — not done here.

### WR-10: Water bypasses osm_id dissolve

**Files modified:** `toolkit/lib/bake-extract.js`
**Commit:** ffd4b6e
**Applied fix:** Water groups by `osm_id` like roads/buildings: all polygon components merge into one feature with canonical-ring dedupe, counted in dissolve. The MultiPolygon wrapper is preserved when any source part was a MultiPolygon (single-component MultiPolygons keep their wrapper — required for live-pin byte parity, verified by redecode-parity).

### WR-11: Exported WIDTH_TABLE / CLAMP mutable

**Files modified:** `toolkit/lib/geo/widths.js`, `toolkit/lib/geo/heights.js`
**Commit:** f4aa622
**Applied fix:** Each WIDTH_TABLE entry and the table are `Object.freeze`d; `CLAMP` is `Object.freeze([3, 300])`.

### WR-12: Osmium child processes unbounded

**Files modified:** `toolkit/lib/bake-extract.js`
**Commit:** 81397a9
**Applied fix:** All osmium spawnSync calls pass `timeout: 600000` and `maxBuffer: 64 MB` (probe: 30 s / 1 MB); ETIMEDOUT/ENOBUFS map to stage-fetch failures naming the subcommand.

### WR-13: Gates pass while defects are present

**Files modified:** `tools/check-geo-module.js`, `tools/check-bake-extract.js`, `package.json`
**Commit:** f54a415
**Applied fix:** check-geo asserts exact clipped line/polygon coordinates (1e-9 tolerance) plus the tile-cap RangeError; check-bake offline scan uses a broadened regex (`fetch\s*\(`, `https?\.get`, `XMLHttpRequest`, `WebSocket`) assembled from fragments and now includes `tools/simulate-width-solidity.js`; `check:bake` runs with `--final-pin`.

### WR-14: Non-numeric osm_id breaks sort comparator

**Files modified:** `toolkit/lib/bake-extract.js`
**Commit:** ffd4b6e
**Applied fix:** `osmIdOf` coerces non-finite ids to `0` at ingest; the finalize comparator guards non-finite differences to 0 and falls through to the geometry tiebreak (no NaN comparator results).

### WR-15: Sim residual gap ignores synthetic leg; silent origin default

**Files modified:** `tools/simulate-width-solidity.js`
**Commit:** f54a415
**Applied fix:** `residualGapPct = round2(100 - Math.min(synth[cap], real[cap]))` with matching lockRule text; missing/invalid `manifest.origin` now throws instead of defaulting to Putrajaya. Current recorded locks are unaffected (every class locked below cap with residual gap 0 in the existing `widths.json`; the sim was not re-run, so its evidence files are unchanged).

## Info findings

### IN-01: Dead/tautological code

**Commit:** f4aa622, ffd4b6e, f54a415 — fixed (dead `arg()` removed, clip tautology removed, duplicate quarantine assignment removed).

### IN-02: Unsanitized TileJSON strings; hardcoded lockedFrom

**Commit:** 81397a9 — fixed (version coerced to a short single-line string, segment validated by `/^[\w.-]+$/`, `lockedFrom` now names the heights module constants).

### IN-03: Empty-window bakes activate an empty pin

**Commit:** ffd4b6e — fixed as a recorded warning (`scan.denominator === 0` adds an explicit empty-window warning to the bake payload). Empty windows still write a pin; failing them would change bake semantics beyond the finding's evidence.

### IN-05: Caret-ranged decoder deps, no lockfile

**Commit:** f54a415 — partially fixed (`@mapbox/vector-tile` pinned to exact `3.0.0`, `pbf` to exact `5.2.1`, matching the installed and probe-verified versions). A committed lockfile is still absent (workspace has none by design); exact pins remove the drift for the two decode-critical deps.

### IN-06: Sim flag parsing silently defaults

**Commit:** f54a415 — fixed (`--extract`/`--out` without a following value exits 2; verified by probe).

### IN-07: Scan percentage rounding vs decision

**Commit:** ffd4b6e — fixed (`affectedPct` stored at 6dp so the displayed value reproduces the raw threshold decision).

## Skipped Issues (Info, out of Critical+Warning scope)

### IN-04: Scratch-dir sweep and fsync on write

**File:** `toolkit/lib/bake-extract.js`
**Reason:** Not trivially safe within the same edits: a startup sweep of `*.tmp-*` dirs could delete a concurrent bake's in-flight scratch, and fsync ordering for pin files/directory was not added. Left for a deliberate durability pass.
**Original issue:** Crash mid-write leaves scratch dirs; renames are not fsynced.

### IN-08: Checks hard-depend on phase-dir evidence paths

**File:** `tools/check-geo-module.js:201`, `tools/check-bake-extract.js:793`
**Reason:** Mirroring `widths.json` / `14-artifact-scan.json` to a permanent home is a documentation/housekeeping change, not a code fix within these edits; the hard-failure behaviour is otherwise intentional (never a skip). Left for milestone archival housekeeping.
**Original issue:** Geo/bake checks hard-depend on phase-directory evidence paths that milestone cleanup may move.

## Contract notes (explicit flags, no silent re-locks)

- Thresholds unchanged: artifact >1%, dropped fail >2%, warn band 0.5–2% (`14-LOCKS.md` values intact). Only the droppedPct denominator definition was extended to pre-clip dissolved buildings (WR-06).
- Frozen `features.geojson` schema unchanged: same property fields, geometry vocabulary, sort order, 7dp rounding. Manifest `counts`/`scan` gained additive fields only (`ringClosed`, `holeCrossingShell`, `preValidityDroppedBuildings`, `clippedHolesDropped`, dissolve `vanished*`, forced-PBF scan `why`).
- Dated-pin no-overwrite, tmp+rename atomicity, nothing-written-unless-all-stages-pass, stage-named one-JSON failures, and offline `--redecode` parity on the frozen live pin all preserved and gate-verified.
- Pins under `mods/putrajaya_test/extract/` were not modified. WR-09 implies that a future re-bake (later phase, new dated pin) would freeze real road names; the current frozen pin remains valid and reproducible as-is.
- Process note: the isolated-worktree step could not be used (`git worktree add` refuses the already-checked-out `master` branch in this environment); fixes were applied in-tree in atomic per-group commits.

---

_Fixed: 2026-12-06T21:31:14+08:00_
_Fixer: OpenCode (gsd-code-fixer)_
_Iteration: 1_
