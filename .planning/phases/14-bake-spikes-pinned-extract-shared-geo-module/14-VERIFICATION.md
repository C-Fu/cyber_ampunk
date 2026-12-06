---
phase: 14-bake-spikes-pinned-extract-shared-geo-module
verified: 2026-12-06T12:43:10Z
status: passed
score: 5/5 must-haves verified
overrides_applied: 0
---

# Phase 14: Bake Spikes, Pinned Extract & Shared Geo Module Verification Report

**Phase Goal:** Maintainer can bake a pinned, provenance-recorded Putrajaya extract and rely on one locked geo conversion, one height resolver, and one highway-class width table for every downstream consumer
**Verified:** 2026-12-06T12:43:10Z
**Status:** passed
**Re-verification:** No — initial verification (no prior VERIFICATION.md existed)

## Goal Achievement

### Observable Truths

Roadmap Phase 14 success criteria are the contract (5 criteria); plan must-haves from 14-01..14-05 were merged under them without reducing scope.

| # | Truth | Status | Evidence |
| --- | ----- | ------ | -------- |
| 1 | Maintainer can bake the pinned 2400×2000 m Putra Mosque-core window and gets raw source bytes plus a manifest (centre lat/lon, bbox, source and TileJSON version, bake timestamp, per-tile SHA-256, feature counts) and an ODbL attribution sidecar — consuming pinned files offline is sufficient, re-bake creates a new dated pin instead of silently overwriting | ✓ VERIFIED | Active pin `2026-12-06T101444Z__pbf`: manifest `center {lat 2.934, lon 101.681}`, `bboxM {w 2400, h 2000}`, `source geofabrik-osmium-pbf`, `fetchedAt 2026-12-06T10:14:44.377Z`, `origin {lat0 2.934, lon0 101.681}`, projection R 6371008.8 / mPerDegLat 111195.08023353292 / mPerDegLon 111049.32115086148. Raw bytes `raw/window.geojson` (906541 B) sha256 recomputed `f22c96ab…` equals `pbfArtifact.sha256`; `featuresSha256 bdbf1249…` recomputed from `features.geojson` matches manifest; `active.json manifestSha256 4e70c68f…` recomputed from `manifest.json` matches. Per-tile SHA-256 is present on the MVT-leg pins (12 tiles, e.g. 090606 pin tile 14/12818/8057 sha256 `f9fbc4b9…`); on the PBF leg tiles are N/A and provenance is carried by `pbfArtifact {file, bytes, sha256}` + `featuresSha256` (identical-schema fallback per BAKE-02). 4 dated pin dirs coexist, `check-bake-extract --final-pin` `no-overwrite:true`. ATTRIBUTION.md ODbL present (see SC/req table). |
| 2 | Bake output passes stitch safeguards: fragments dissolved per `osm_id` and clipped to exact bbox only after stitching, boundary-artifact scan vs pre-recorded tolerance counts straight-cut/sliver/duplicate/truncated, exceeding tolerance switches window to PBF fallback with identical schema, path taken recorded in manifest | ✓ VERIFIED | `14-artifact-scan.json`: denominator 4980, affected 699, affectedPct 14.0361, perDetector {straightCut 17, sliver 2, duplicate 615, truncated 352}, tolerancePct 1, pathDecision pbf, recordedFromPin = active pin. Manifest `scan` embeds identical numbers (containmentRemoved stripped to artifact only, per 14-03) and `pathTaken: pbf`. `check-bake-extract --final-pin`: `dissolve-stitch:true`, `scan-detectors:true`, `pbf-fixture:true`, `artifact-scan:true`. Bake source wires dissolve→scan→clip (`toolkit/lib/bake-extract.js` scanArtifacts line 919, called pre-clip line 1080; in-verb pre-scan line 1951). |
| 3 | Maintainer can read the published coverage census — counts by road class, building count, height-source histogram (measured/levels-derived/default), validity/repair/drop counts, features clipped at bbox edge, roundabout/oneway/tunnel topology counts, water area — before any downstream claim | ✓ VERIFIED | Active `COVERAGE.md` + `manifest.counts` agree: roads 1442 (motorway 6, trunk 0, primary 67, secondary 122, tertiary 180, minor 0, service 640, residential 130, unclassified 52, path 15, construction 2, other 228; recomputed roadsByClass sum = 1442), drivable 1197, buildings 485, heights {measured 7, levels 14, default 464, tileCertain 0, tileSuspectDefault5m 0, quarantined 464, clamped 0} (sum = 485 recomputed), validity {ok 485, repaired 0, dropped 2, droppedPct 0.4107…}, clippedAtBboxEdge {buildings 42, roads 138}, roundabouts 12 (closed-ring-proxy), oneway 670, tunnels 6, bridges 28, water 4 features / 15504 m2. Banner iff verified: census `suspectShare 0.9567`, `fallbackDominant true` ⇔ COVERAGE.md line "Fallback-dominant skyline: 95.7%…" present; (464+0)/485 = 0.9567 recomputed. `coverage-from-counts:true`, `census-sums:true`, `final-pin-banner:true`. Maintainer census approval already obtained at 14-05 checkpoint (2026-12-06, recorded in 14-05-SUMMARY) — not re-listed as human_needed per instructions. |
| 4 | Automated round-trip and asymmetric-anchor checks (mosque vs lake bearing) prove the single transform (`x = +east`, `z = −north`, 1 unit = 1 m, origin and metres-per-degree recorded): lng/lat → game → lng/lat under 1 m, mirrored transform fails loudly | ✓ VERIFIED | `toolkit/lib/geo/project.js` is the sole lng/lat place (zero imports; `toGame` returns `[(lon−lon0)*m.lon, −(lat−lat0)*m.lat]`). Ran `node tools/check-geo-module.js --self-check` → exit 0 PASS, 62 assertions, `roundTripMaxErrorM: 0`, metresPerDegree {lat 111195.08023353292, lon 111049.32115086148}, `detected: ["mirrored-x","mirrored-z","junk-height"]`. Independent verifier probe: NE point → `[1110.49, −1000.76]` (x>0, z<0 ✓), SW point → `[−1110.49, 1000.76]` (x<0, z>0 ✓), round-trip error ≈ 0 m. Manifest records origin + `mPerDegLat/Lon` + R (== `EARTH_R 6371008.8` in code). |
| 5 | Every building carries one bake-resolved height with recorded `height_source` (height → levels × 3.66 → documented default locked from census, junk tags quarantined and counted, clamp range recorded), road widths from per-carriageway-way highway-class table locked by offline landuse-solidity simulation (never PPJ reserve widths), invalid footprints repaired/dropped with counts — bake fails closed above pre-recorded dropped-% threshold | ✓ VERIFIED | `toolkit/lib/geo/heights.js` exports {DEFAULT_HEIGHT_M 5, CLAMP [3,300], LEVELS_FACTOR_M 3.66} = manifest `heightResolver {defaultM 5, clamp [3,300], levelsFactorM 3.66, lockedFrom 14-height-census.json…}` = census {lockedDefaultM 5, lockedClamp [3,300], levelsFactorM 3.66}. Features spot-check: all 485 buildings have numeric `render_height` and `height_source` ∈ {default, height, levels}; sample building keys exactly match 14-LOCKS frozen schema. `toolkit/lib/geo/widths.js` WIDTH_TABLE {motorway 20 boulevard, trunk 16 boulevard, primary 14 avenue, secondary 11 avenue, tertiary 9 street, minor/residential/unclassified 8 street, service 4 street} deep-equals manifest `widthTable` (verifier JSON comparison true) and `width-sim/widths.json` lockedWidth/lockedType per class (both sim legs 100% ≥ 99%, blur on, residualGapPct 0; trunk real leg vacuous-100 disclosed in widths.json lockRule + README, synthetic governs). Validity: dropped 2/487 = 0.4107% (< 0.5 warn, < 2 fail); `validity-thresholds:true` proves fail-closed no-pin fixture >2% and warn band 0.5–2%. |

**Score:** 5/5 truths verified

### Required Artifacts

| Artifact | Expected | Status | Details |
| -------- | -------- | ------ | ------- |
| `toolkit/lib/geo/project.js` | Single lng/lat→game transform, EARTH_R, slippy tiles | ✓ VERIFIED | 63 lines, zero imports; signs `x=+east, z=−north` read directly; wired into bake-extract (line 23) and exercised by check-geo-module |
| `toolkit/lib/geo/clip.js` | Polygon/line clip after stitch | ✓ VERIFIED | Exists (3586 B), imported by bake-extract line 26, used in bake tail |
| `toolkit/lib/geo/heights.js` | Single total resolver + locked constants | ✓ VERIFIED | Constants equal census + manifest (above); imported line 24, `resolveHeight` called line 777 |
| `toolkit/lib/geo/validity.js` | Ring classify + repair/drop | ✓ VERIFIED | Exists (8729 B), imported line 27; check-geo validityCases 5 pass, bake validity counts published |
| `toolkit/lib/geo/widths.js` | Locked WIDTH_TABLE + widthForClass | ✓ VERIFIED | Deep-equals manifest widthTable and widths.json; imported line 25, `widthTable: WIDTH_TABLE` line 1302 |
| `toolkit/lib/bake-extract.js` | Bake verb: fetch/decode/dissolve/scan/clip/validity/heights/write + PBF leg + --redecode | ✓ VERIFIED | ~1907 lines, substantive (not stub); exports bakeExtract/bakeFromFeatures/renderCoverage/USAGE (line 1986); scanArtifacts + runOsmiumLeg + renderCoverage all present and wired |
| `mods/putrajaya_test/extract/active.json` + active pin dir | Dated pin: manifest/features/COVERAGE/ATTRIBUTION/tiles/raw | ✓ VERIFIED | active.json → `2026-12-06T101444Z__pbf`, manifestSha256 recomputed match; all 6 tracked files present in git (`git ls-files` lists ATTRIBUTION/COVERAGE/features/manifest/raw-window/tiles.json) |
| `14-artifact-scan.json` | Recorded tile scan + prerequisites | ✓ VERIFIED | Numbers match active manifest scan; recordedFromPin = active pin; supersedes prior pin |
| `14-height-census.json` | Honest bucket census + locked constants | ✓ VERIFIED | measured 7 / levels 14 / default 464, suspectShare 0.9567, fallbackDominant true, locked 5/[3,300]/3.66 with Pitfall-5 rationale; Overpass unavailable recorded non-blocking |
| `width-sim/widths.json` + `README.md` | Sim-locked widths evidence | ✓ VERIFIED | Per-class candidates/solidPct/lockedWidth/lockRule; README carries PPJ-rejection + 99% rule + trunk vacuity note |
| `tools/check-geo-module.js` / `tools/check-bake-extract.js` | Wave-0 gates | ✓ VERIFIED | Both run PASS by verifier (below); substantive (292 / 852 lines) |

### Key Link Verification

| From | To | Via | Status | Details |
| ---- | -- | --- | ------ | ------- |
| `toolkit/lib/bake-extract.js` | `toolkit/lib/geo/*` | require lines 23–27 (project/heights/widths/clip/validity) | ✓ WIRED | All five geo modules imported and called (resolveHeight, WIDTH_TABLE, metresPerDegree/tileRange, clip, repairBuilding/classifyRing) |
| bake-extract | pinned extract | sibling tmp pin → rename → active.json flip last | ✓ WIRED | `check-bake-extract --final-pin` no-overwrite/active-pointer/redecode-parity true; 4 pin dirs coexist |
| `widths.js` | `width-sim/widths.json` | transcribed locked values, equality asserted by check-geo-module | ✓ WIRED | Verifier deep-equal widths.js == manifest widthTable; check asserts widths.js == widths.json per class (tamper-proven in 14-04) |
| `heights.js` constants | manifest `heightResolver` | bake imports constants, census-locked header cites census+pin | ✓ WIRED | Values equal across code/manifest/census; check `final-pin-height-resolver:true`, `synthetic-locks:true` |
| `renderCoverage(manifest)` | `COVERAGE.md` | single-object rendering from counts/scan | ✓ WIRED | COVERAGE numbers match manifest counts on every spot-checked field; `coverage-from-counts:true` |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
| -------- | ------------- | ------ | ------------------ | ------ |
| Active `features.geojson` (1931 features) | buildings/roads/water properties + geometry | PBF leg raw `raw/window.geojson` (sha256 verified) via osmium, identical-schema tail | Yes — recomputed counts from features file itself: building 485 / road 1442 / water 4, exactly manifest counts; sorted by (layerRank, osm_id) verified over all 1931 | ✓ FLOWING |
| `COVERAGE.md` | census numbers | `manifest.counts`/`manifest.scan` via renderCoverage | Yes — every spot-checked number matches manifest; banner share recomputed 0.9567 | ✓ FLOWING |

Frozen schema spot-check (14-LOCKS) on active features:
- Building keys: `kind, osm_id, render_height, render_min_height, height_source, suspect_default, hide_3d, repair` — exact match.
- Road keys: `kind, osm_id, class, subclass, oneway, brunnel, layer, name` — exact match.
- Water keys: `kind, osm_id, class, intermittent` — exact match.

### Behavioral Spot-Checks

Verifier-run commands (recorded outputs):

| Behavior | Command | Result | Status |
| -------- | ------- | ------ | ------ |
| GEO-01/02/03/04/05 gate + mirrored negatives | `node tools/check-geo-module.js --self-check` | exit 0 PASS, 62 assertions, roundTripMaxErrorM 0, detected [mirrored-x, mirrored-z, junk-height] | ✓ PASS |
| BAKE-01..05 final-pin gate | `node tools/check-bake-extract.js --final-pin` | exit 0 PASS, all 24 checks true (incl. census-sums, redecode-parity, offline-scan, final-pin-height-resolver/width-table/banner, artifact-scan) | ✓ PASS |
| Capture byte-pristine after bake tooling | `npm run check:capture` | exit 0, `checked 333 / matched 333`, RESULT unmutated | ✓ PASS |
| CLI contract regression | `node tools/check-cli-contract.js` | exit 0 PASS, failures 0 | ✓ PASS |
| Hash recomputes (manifest/features/window) | sha256 via node crypto (verifier script) | manifestSha 4e70c68f… = active.json; featuresSha bdbf1249… = manifest; window f22c96ab… = pbfArtifact | ✓ PASS |
| Quadrant anchors | `toGame` NE/SW probe (verifier script) | NE x>0,z<0; SW x<0,z>0; round-trip err ≈0 | ✓ PASS |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
| ----------- | ----------- | ----------- | ------ | -------- |
| BAKE-01 | 14-02, 14-05 | Pinned 2400×2000 m extract, raw bytes + manifest (centre/bbox/source+TileJSON version/timestamp/per-tile SHA-256/counts), offline, new dated pin never overwrite | ✓ SATISFIED | Manifest fields above; per-tile SHA on MVT pins, pbfArtifact sha on PBF leg; 4 dated pins + no-overwrite check true |
| BAKE-02 | 14-03 | Dissolve per osm_id, clip after stitch, 4-detector scan vs 1%, >1% → PBF identical schema, pathTaken recorded | ✓ SATISFIED | Scan 14.0361% (17/2/615/352) > 1 → pathTaken pbf in manifest + artifact; dissolve-stitch/scan-detectors/pbf-fixture checks true |
| BAKE-03 | 14-03, 14-05 | Coverage census published before downstream claims | ✓ SATISFIED | COVERAGE.md + manifest.counts complete (see Truth 3); banner iff suspectShare>0.7 |
| BAKE-04 | 14-02, 14-05 | ODbL attribution sidecar, personal-use undistributed | ✓ SATISFIED | ATTRIBUTION.md "© OpenStreetMap contributors, available under the Open Database License (ODbL)" + manifest.attribution; `attribution:true` |
| BAKE-05 | 14-02, 14-05 | Viewer/generator consume only pinned files offline, no live fetch at runtime | ✓ SATISFIED | `offline-scan:true` (network confined to bake verb), `redecode-parity:true` (featuresSha256 reproduced from stored bytes, zero network). Viewer/generator themselves are Phases 15/16 scope. |
| GEO-01 | 14-01 | One shared geo module, x=+east z=−north, origin/factors recorded, round-trip <1 m | ✓ SATISFIED | project.js sole location; manifest origin/projection; roundTripMaxErrorM 0 |
| GEO-02 | 14-01 | Asymmetric anchors fail loudly on mirrored transform | ✓ SATISFIED | --self-check detected mirrored-x + mirrored-z while exiting 0; verifier NE/SW probe |
| GEO-03 | 14-01, 14-04 | One height resolver, height→levels×3.66→locked default, junk quarantined/counted, clamp recorded, height_source per building, constants census-locked single-source | ✓ SATISFIED | heights.js 5/[3,300]/3.66 == census == manifest; height_source on all 485; quarantined 464 |
| GEO-04 | 14-04 | Per-carriageway highway-class width table, never PPJ, locked by offline solidity sim | ✓ SATISFIED | widths.js == widths.json == manifest (20/16/14/11/9/8/4); sim both legs 100%≥99 blur-on; PPJ rejection recorded in width-sim/README |
| GEO-05 | 14-01, 14-03 | Invalid footprints repaired/dropped with counts; fail closed >2% dropped | ✓ SATISFIED | Active pin dropped 0.41% pass; validity-thresholds check proves >2% writes no pin, 0.5–2% warns |

No orphaned requirements: REQUIREMENTS.md maps exactly BAKE-01..05 + GEO-01..05 to Phase 14, and all 10 appear in plan frontmatter `requirements:` fields (14-01: GEO-01/02/03/05; 14-02: BAKE-01/04/05; 14-03: BAKE-02/03/GEO-05; 14-04: GEO-03/04; 14-05: BAKE-01/03/04/05).

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| ---- | ---- | ------- | -------- | ------ |
| — none — | — | TODO/FIXME/placeholder scan over `toolkit/lib/geo/*.js`, `toolkit/lib/bake-extract.js`, `tools/check-geo-module.js`, `tools/check-bake-extract.js`, `tools/simulate-width-solidity.js` returned zero matches | — | No stubs, no empty handlers; bake-extract is a 1907-line substantive implementation, geo modules carry real logic exercised by the gates |

Scratch check: `git status --porcelain` clean at verification time; `git ls-files` shows no `.tmp`/scratch leftovers in the extract or tooling paths (sole "tmp" match repo-wide is the pre-existing `tools/landmarks/lrt-station.forma.tmpl`, unrelated). Active pin files are tracked; earlier pins retained untouched as dated-pin history.

### Human Verification Required

None. The one manual item in the phase — maintainer census approval at the 14-05 blocking checkpoint — was already obtained (approved 2026-12-06, recorded in 14-05-SUMMARY Checkpoint Status) and is not re-listed per verification instructions. All other behaviors are proven by the verifier-run gates above.

### Gaps Summary

No gaps. All 5 roadmap success criteria and all 10 requirements (BAKE-01..05, GEO-01..05) are verified against on-disk artifacts and verifier-run commands, not SUMMARY claims. Two honest limitations are recorded in evidence (not gaps): (1) on the PBF leg the manifest `tiles` array is empty and per-tile SHA-256 is substituted by `pbfArtifact.sha256` over the stored raw window bytes — the identical-schema fallback design, with real per-tile hashes present on the MVT-leg pins; (2) trunk width real-leg solidity is vacuous (0 trunk centrelines in pin) with the synthetic leg governing, disclosed in `widths.json`/`README.md`. The fallback-dominant census (95.7% default heights) is plainly bannered in COVERAGE.md as the honesty rule requires.

---

_Verified: 2026-12-06T12:43:10Z_
_Verifier: OpenCode (gsd-verifier)_
