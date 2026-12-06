---
phase: 14-bake-spikes-pinned-extract-shared-geo-module
plan: 05
subsystem: bake-extract
tags: [final-pin, coverage-census, fallback-banner, pbf-osmium, bake-01, bake-03, bake-04, bake-05]
requires: ["14-04"]
provides:
  - Final authoritative dated pin mods/putrajaya_test/extract/2026-12-06T101444Z__pbf (pathTaken pbf) with locked heightResolver/widthTable and active.json flipped (manifestSha256 4e70c68f189853bf41de065ab4ba0736d1c835a054f179be2e23096ad0df03bd)
  - toolkit/lib/bake-extract.js finalized renderCoverage (locked section order, Fallback-dominant skyline banner at share >0.7 with 1dp percent, validity threshold outcome word + dropped ids, water integer) exported for consumers
  - tools/check-bake-extract.js full BAKE-01..05 assertion set incl. --final-pin deferred-final-pin gating, synthetic lock/banner proof, projection recompute, exact census sums, offline token scan
  - tools/check-cli-contract.js bake-extract no-args + --redecode missing-dir contract cases
affects: [phase-15 viewer, phase-16 generator, phase-17 buildings, phase-18 gate]
tech-stack:
  added: []
  patterns: ["COVERAGE.md rendered only from manifest.counts/manifest.scan by single-object renderCoverage, asserted by substring + banner-iff against the same counts", "deferred-final-pin gating: active-pin lock assertions report deferred-final-pin without --final-pin and hard-fail with it", "final bake reuses the in-verb tile-scan switch embedding the tile scan into the PBF pin manifest"]
key-files:
  created:
    - mods/putrajaya_test/extract/2026-12-06T101444Z__pbf/manifest.json
    - mods/putrajaya_test/extract/2026-12-06T101444Z__pbf/features.geojson
    - mods/putrajaya_test/extract/2026-12-06T101444Z__pbf/COVERAGE.md
    - mods/putrajaya_test/extract/2026-12-06T101444Z__pbf/ATTRIBUTION.md
    - mods/putrajaya_test/extract/2026-12-06T101444Z__pbf/tiles.json
    - mods/putrajaya_test/extract/2026-12-06T101444Z__pbf/raw/window.geojson
  modified:
    - toolkit/lib/bake-extract.js
    - tools/check-bake-extract.js
    - tools/check-cli-contract.js
    - mods/putrajaya_test/extract/active.json
    - .planning/phases/14-bake-spikes-pinned-extract-shared-geo-module/14-artifact-scan.json
decisions:
  - "Final pin 2026-12-06T101444Z__pbf published via the recorded path (tile scan 699/4980, affectedPct 14.0361 > 1 tolerance -> whole-window PBF/osmium leg on the recorded Geofabrik scratch file); census is fallback-dominant plainly: default 464/485 = 95.7% share, COVERAGE.md carries the Fallback-dominant skyline banner"
  - "Task 3 human-verify (checkpoint:human-verify, gate blocking) APPROVED by maintainer on 2026-12-06: resume signal 'approved' recorded; census accepted as honest with no corrections (see Checkpoint Status)"
duration: "~15 min"
completed: 2026-12-06
---

# Phase 14 Plan 05: Final Authoritative Pin & Published Census Summary

Final dated pin `2026-12-06T101444Z__pbf` (`pathTaken: pbf`, `active.json` flipped, `manifestSha256 4e70c68f…`) ships the census-locked extract Phases 15–18 consume: **485 buildings, 1442 roads, droppedPct 0.41% (outcome pass), water 15504 m²** — with the fallback-dominance stated plainly as a banner (**95.7%** of buildings on the locked 5 m fallback), not buried. Tasks 1–2 are complete and committed; **Task 3 (`checkpoint:human-verify`, blocking) was APPROVED by the maintainer on 2026-12-06 (resume signal "approved") — see Checkpoint Status below.**

## Final pin headline numbers (verification transcript values)

- Pin: `2026-12-06T101444Z__pbf` at `mods/putrajaya_test/extract/2026-12-06T101444Z__pbf/`; source `geofabrik-osmium-pbf`; fetchedAt `2026-12-06T10:14:44.377Z`; centre `2.934000, 101.681000`; bbox 2400×2000 m
- Scan (embedded tile scan, identical to the recorded artifact): denominator 4980, affected 699, **affectedPct 14.0361**, perDetector `{straightCut 17, sliver 2, duplicate 615, truncated 352}`, tolerancePct 1, **pathDecision/pathTaken `pbf`**
- Buildings **485**; heights `{measured 7, levels 14, default 464, tileCertain 0, tileSuspectDefault5m 0, quarantined 464, clamped 0}`; histogram top `[5,464]`
- **Banner: PRESENT** — `Fallback-dominant skyline: 95.7% of buildings use the tile 5 m default or locked fallback — downstream skyline claims must declare this` (share (464+0)/485 = 0.9567 > 0.7, matches `14-height-census.json` `suspectShare 0.9567`, `fallbackDominant true`)
- Roads **1442** (drivable 1197; motorway 6, trunk 0, primary 67, secondary 122, tertiary 180, minor 0, service 640, residential 130, unclassified 52, path 15, construction 2, other 228); roundabouts 12 (`closed-ring-proxy`), oneway 670, tunnels 6, bridges 28
- Validity `{ok 485, repaired 0, dropped 2, droppedPct 0.41}` (0.4107% unrounded) — below the 0.5% warn band, **threshold outcome: pass**; dropped ids `371135435, 610066995`
- Clipped at bbox edge `{buildings 42, roads 138}`; water 4 features, **15504 m2** (15504.43 in counts)
- Locks in final manifest: `heightResolver {defaultM 5, clamp [3,300], levelsFactorM 3.66}`; `widthTable` = `WIDTH_TABLE` (motorway 20, trunk 16, primary 14, secondary 11, tertiary 9, minor/residential/unclassified 8, service 4)
- `featuresSha256 bdbf1249713405da64a1a3cb5fcd0dea032732671f1cb4fc593dcfcd51839e7f` (byte-identical features to the 14-03 pin — same recorded PBF input); `pbfArtifact {file raw/window.geojson, bytes 906541, sha256 f22c96ab…}`
- Capture: `npm run check:capture` → 333/333 unmutated; `git status --porcelain -- captures/` empty on every run and commit hook

## What was built

- **Task 1 — assertion set + renderCoverage finalize** (`93fcb9e`): `renderCoverage(manifest)` now emits the locked order (provenance → scan verdict → road-class table + drivable → topology with method → buildings/heights with the `Fallback-dominant skyline:` banner at share >0.7 to 1dp followed by hide3d → validity with droppedPct 2dp, threshold outcome word `pass|warn|fail-closed-not-written`, droppedIdsSample → dissolve → clipped → water integer → ODbL footer), every number from `manifest.counts`/`manifest.scan` with no recomputation; exported from bake-extract. `check-bake-extract.js` gained: projection R/factor recompute via `geo/project.js` (within 0.01), exact census sums (roadsByClass→roads, five height buckets→buildings, validity survivors→buildings, clipped non-negative integers), synthetic-pin `heightResolver`/`widthTable` deep equality vs geo exports, synthetic banner fixtures (all-`render_height`-5 pin must render the banner, all-25 pin must not, plus source literal + `> 0.7` threshold assert), live `featuresSha256` byte recompute, expanded COVERAGE substrings (buildings, roads, water integer, pathTaken, © string), and `--final-pin` gating (without the flag the three active-pin lock checks report `deferred-final-pin`; with it they hard-fail — proven on the pre-final pin: exit 1, sole failure `final-pin-width-table`). `check-cli-contract.js` gained the bake-extract no-args case (exit 1, one JSON, `verb bake-extract`, `stage args`) and the `--redecode` missing-directory case (exit 1, stage redecode/args).
- **Task 2 — final live bake** (`7fd0841`): pre-bake inventory recorded (3 pin dirs); bake run through the in-verb switch (12 tiles fetched, segment `20261122_124456_pt`, pre-scan 14.0361% → osmium leg on the recorded scratch PBF `C:\Users\C-Fu\AppData\Local\Temp\opencode\bake14-pbf\malaysia-singapore-brunei-latest.osm.pbf`, 254374271 bytes, verified present) producing the new pin above; pin-dir count increased by exactly 1 (3→4) with all earlier manifest SHA-256s byte-identical after the bake; `active.json` flipped by the verb's atomic write; tracked-pin mode confirmed (`git check-ignore` reports not ignored, per 14-LOCKS TRACKING). `14-artifact-scan.json` scan numbers are unchanged; only `recordedFromPin` was refreshed to the final pin with the previous pin in `supersedes` (see Deviations).

## Verification (commands actually run)

- Task 1: `node tools/check-bake-extract.js` exit 0 PASS (24 checks; the three `--final-pin` locks report `deferred-final-pin`); `node tools/check-cli-contract.js` exit 0 PASS; `node tools/check-geo-module.js --self-check` exit 0 PASS (62 assertions). Gate probe: `node tools/check-bake-extract.js --final-pin` on the pre-final pin exit 1 with the sole failure `final-pin-width-table` (expected — old pin `widthTable {}`).
- Task 2: bake exit 0 (pin above, warnings `[]`); `node tools/check-bake-extract.js --final-pin` initially failed only `artifact-scan` (stale `recordedFromPin`), then PASS all checks after the pointer refresh; `node tools/check-geo-module.js --self-check` PASS; `node tools/check-cli-contract.js` PASS; `npm run check:capture` 333/333 unmutated; pre-commit capture hook 333/333 on both commits.
- Task 3 step 1 (executor-run): `node tools/check-bake-extract.js --final-pin` exit 0 PASS, all 24 checks true including `final-pin-height-resolver`, `final-pin-width-table`, `final-pin-banner`, `artifact-scan`, `offline-scan`, `redecode-parity`. Maintainer steps 2–4 completed by the maintainer approval recorded below.

Requirements addressed: BAKE-01 (final dated pin, complete manifest, per-artifact SHA-256, no-overwrite, active pointer), BAKE-03 (published census in COVERAGE.md + manifest.counts with all buckets, topology methods, validity counts, clipped-at-edge, water area, fallback banner), BAKE-04 (ODbL sidecar + manifest.attribution asserted on the final pin), BAKE-05 (offline consumption: token scan + `--redecode` parity from stored bytes, network confined to the bake verb).

## Checkpoint Status — Task 3 APPROVED (maintainer, 2026-12-06)

Task 3 is `checkpoint:human-verify` with `gate="blocking"`. The executor completed Tasks 1–2 and step 1 of the how-to-verify list, then stopped at the checkpoint. The maintainer completed steps 2–4 and approved the census.

- **Maintainer approval recorded:** resume signal **"approved"**, date **2026-12-06**. The published census is accepted as honest with no corrections.
- Verification transcript values accepted by the maintainer: pin `2026-12-06T101444Z__pbf`, pathTaken `pbf`, affectedPct 14.0361, buildings 485, roads 1442, droppedPct 0.41% (outcome pass), **banner present** — Fallback-dominant skyline at 95.7% share (464/485, suspectShare 0.9567 in `14-height-census.json`, over the 0.7 threshold) — and ATTRIBUTION.md present with © OpenStreetMap contributors + ODbL URL.
- How-to-verify step 1 (executor-run): `node tools/check-bake-extract.js --final-pin` → exit 0, verdict PASS on the final pin.
- Steps 2–4 (maintainer-confirmed): `mods/putrajaya_test/extract/active.json` → pin `2026-12-06T101444Z__pbf` → its `COVERAGE.md` (centre 2.934,101.681; 2400×2000 m; pathTaken pbf matches the scan verdict line); road-class counts, building count, height buckets incl. `tileSuspectDefault5m`, droppedPct 0.41% with outcome pass, clipped counts 42/138, roundabout method `closed-ring-proxy`, water 15504 m2 confirmed present; banner present at 95.7% (consistent with `14-height-census.json` suspectShare 0.9567); `ATTRIBUTION.md` shows © OpenStreetMap contributors with the ODbL URL.
- Resume signal (verbatim from plan): Type "approved" or describe census corrections needed — maintainer signal received: **approved** (2026-12-06)

## Commits

- `93fcb9e` feat(14-05): finalize COVERAGE census rendering and BAKE assertion set
- `7fd0841` feat(14-05): final live bake as new dated pbf pin

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Census-sum validity identity cannot include dropped in the buildings total**
- **Found during:** task 1 (against the active 14-03 pin)
- **Issue:** the plan wording "validity ok+repaired+dropped equals buildings" is arithmetically impossible when footprints drop: final pin survivors ok 485 + repaired 0 = buildings 485, while ok+repaired+dropped = 487 counts the 2 pre-validity drops. A literal assertion fails every real pin with drops.
- **Fix:** `census-sums` asserts the correct identity — ok+repaired equals surviving `counts.buildings` (equivalently ok+repaired+dropped equals buildings+dropped) — with the failure message stating dropped footprints are pre-validity exclusions.
- **Files modified:** tools/check-bake-extract.js
- **Commit:** `93fcb9e`

**2. [Rule 1 - Bug] Bare `--force-pbf` would lose the embedded tile scan the acceptance criteria require**
- **Found during:** task 2 planning against the verb source
- **Issue:** the plan says "run the same verb with `--force-pbf` added", but `--force-pbf` bypasses the tile pre-scan (`scanOverride: null`), so `manifest.scan` would be regenerated from the clean PBF leg — breaking the acceptance criteria `manifest.scan.affectedPct equals the artifact affectedPct` (14.0361) and pathDecision equality, and the `artifact-scan` check. The plan's later sentence governs: pass `--pbf-file` with the recorded scratch path "so the in-verb switch completes".
- **Fix:** final bake ran the verb with `--pbf-file <recorded scratch>` and no `--force-pbf`: tiles fetched, pre-scan decided pbf in-verb, osmium leg completed on the recorded file, tile scan embedded. Result: affectedPct 14.0361 and pathDecision pbf identical to the recorded artifact; census counts identical to the 14-03 pin.
- **Files modified:** none in repo for the invocation choice (recorded here and in the artifact)
- **Commit:** `7fd0841` (pin)

**3. [Rule 1 - Bug] Artifact `recordedFromPin` must name the active pin even when scan numbers are identical**
- **Found during:** task 2 first `--final-pin` run (sole failure `artifact-scan`)
- **Issue:** the plan says leave `14-artifact-scan.json` untouched when numbers are identical, but the locked `artifact-scan` check hard-requires `recordedFromPin === active.pin`; the new final pin name differs while every scan number re-measured identical (699/4980, 14.0361%).
- **Fix:** refreshed only the pointer — `recordedFromPin` → `2026-12-06T101444Z__pbf`, previous pin appended to a new `supersedes` array; all numeric fields, prerequisites, and `why` untouched. `--final-pin` then PASSes.
- **Files modified:** .planning/phases/14-bake-spikes-pinned-extract-shared-geo-module/14-artifact-scan.json
- **Commit:** `7fd0841`

**4. [Rule 3 - Blocking] Osmium not on PATH in the fresh executor shell**
- **Found during:** task 2 prerequisites
- **Issue:** `osmium --version` failed (not recognized); the 14-03 micromamba env is not on the default PATH.
- **Fix:** located the recorded env binary at `C:\Users\C-Fu\AppData\Local\Temp\opencode\bake14-tools\osmium-env\Library\bin\osmium.exe` (version 1.19.1, matching the artifact prerequisites) and PATH-prepended it for the bake shell only. No repo change; the verb's recorded install hint is unchanged.
- **Files modified:** none in repo (shell PATH only)
- **Commit:** `7fd0841` (prerequisite for the pin)

## Known Stubs

None. TODO/FIXME/placeholder scan over `toolkit/lib/bake-extract.js`, `tools/check-bake-extract.js`, `tools/check-cli-contract.js`: no matches. (Honest census limitation, not a stub: 95.7% of buildings carry the locked 5 m fallback height on this pin — declared by the COVERAGE banner and inherited by downstream skyline claims.)

## Threat Flags

None — no surface beyond the plan threat model: T-14-15 mitigated by pin-exists refusal + exactly-one-new-pin inventory + active.json manifestSha256 match (all asserted); T-14-16 by single-object `renderCoverage` plus substring/banner-iff assertions against `manifest.counts`; T-14-17 by the offline token scan plus `--redecode` parity re-run green on the final pin; T-14-18 by ODbL assertions on sidecar and manifest.

## Self-Check: PASSED

Verified on disk before committing this summary: final pin `manifest.json`, `features.geojson`, `COVERAGE.md`, `ATTRIBUTION.md`, `tiles.json`, `raw/window.geojson`, plus `active.json`, `toolkit/lib/bake-extract.js`, `tools/check-bake-extract.js`, `tools/check-cli-contract.js` present; commits `93fcb9e` and `7fd0841` verified in `git log`; earlier pin manifest hashes unchanged (090606 `BB9F454E…`, 092842 `5C450BA1…`, 095124 `2BC88E4A…`); no unintended deletions; working tree clean except this SUMMARY (committed with it). STATE.md/ROADMAP.md untouched (orchestrator-owned). Task 3 human-verify APPROVED by the maintainer on 2026-12-06 (resume signal "approved") — plan complete.
