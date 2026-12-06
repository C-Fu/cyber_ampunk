---
phase: 15-offline-maplibre-viewer
plan: 01
subsystem: bake-extract / viewer-check harness
tags: [fresh-pin, road-names, parity, check-viewer, osmium]
requires:
  - "Phase 14 pin 2026-12-06T101444Z__pbf (historical parity reference)"
  - "WR-09 name preservation in toolkit/lib/bake-extract.js"
provides:
  - "Fresh active pin 2026-12-06T150400Z__pbf with populated road names (UC-9 glyph enumeration source)"
  - "tools/check-viewer.js harness with fresh-pin-parity check"
affects: [15-02, 15-03, 15-04, 15-05]
key-files:
  created:
    - mods/putrajaya_test/extract/2026-12-06T150400Z__pbf/features.geojson
    - mods/putrajaya_test/extract/2026-12-06T150400Z__pbf/manifest.json
    - mods/putrajaya_test/extract/2026-12-06T150400Z__pbf/COVERAGE.md
    - mods/putrajaya_test/extract/2026-12-06T150400Z__pbf/ATTRIBUTION.md
    - mods/putrajaya_test/extract/2026-12-06T150400Z__pbf/tiles.json
    - mods/putrajaya_test/extract/2026-12-06T150400Z__pbf/raw/window.geojson
    - tools/check-viewer.js
  modified:
    - mods/putrajaya_test/extract/active.json
    - .planning/phases/14-bake-spikes-pinned-extract-shared-geo-module/14-artifact-scan.json
    - package.json
decisions:
  - "Fresh pin baked via copy-into-repo PBF + in-verb tile-scan switch (no --force-pbf), so manifest.scan embeds the real tile scan; 254 MB working copy deleted before commit"
  - "Artifact-scan pointer refreshed from the new manifest (Pitfall 4/8): scan numbers are refreshed, never asserted equal across pins; feature parity is the asserted contract"
metrics:
  duration: "4 min (2026-12-06T15:03:51Z -> 2026-12-06T15:07:36Z)"
  completed: "2026-12-06"
---

# Phase 15 Plan 01: Fresh Pin + check-viewer Harness Summary

One-liner: Fresh dated pin `2026-12-06T150400Z__pbf` baked with WR-09 road names (427 named drivable roads), census-identical to the Phase 14 pin except `name`, with the house `check-viewer.js` harness proving masked per-index parity.

## What Was Built

### Task 1 — Fresh dated pin (commit `4cc5038`)

- Prerequisites verified live: osmium **1.19.1** at `C:\Users\C-Fu\AppData\Local\Temp\opencode\bake14-tools\osmium-env\Library\bin` (prepended to PATH; `osmium --version` first line `osmium version 1.19.1`); scratch PBF **existed** at `C:\Users\C-Fu\AppData\Local\Temp\opencode\bake14-pbf\malaysia-singapore-brunei-latest.osm.pbf` at exactly **254,374,271 bytes** — no re-download, no drift branch.
- Copied the PBF in-repo to `mods/putrajaya_test/extract/malaysia-singapore-brunei-latest.osm.pbf` (realpath-aware `insideRepo()` guard rejects the temp-scratch path, Pitfall 1), then baked **without `--force-pbf`** (in-verb tile-scan → PBF switch, Pitfall 3):
  `node toolkit/index.js bake-extract --center 2.934,101.681 --bbox 2400x2000 --out mods/putrajaya_test/extract --pbf-file mods/putrajaya_test/extract/malaysia-singapore-brunei-latest.osm.pbf`
  Verb output: `fetched 12 tiles (segment 20261122_124456_pt)`, pin `2026-12-06T150400Z__pbf`, `featuresSha256 94b0322ab95ee84ef4a10be884aaff5a2f81558a79d14bf68bdb9a35c8683b59`, `pathTaken pbf`, flipped `active.json` last (never hand-edited).
- Deleted the 254 MB in-repo PBF working copy immediately after the bake; `Test-Path` false and `git status --porcelain` shows no `*.pbf` working copy (T-15-04).
- Refreshed `14-artifact-scan.json`: `recordedFromPin := 2026-12-06T150400Z__pbf`, `supersedes` appends `2026-12-06T101444Z__pbf`, scan fields := new `manifest.scan`, `containmentRemoved 206` carried from the bake payload, `recordedAt 2026-12-06T15:04:00.949Z`, prerequisites unchanged (same scratch PBF/osmium actually used).
- Verify: `node tools/check-bake-extract.js --final-pin` → **PASS** (exit 0, all 24 checks true incl. `artifact-scan`, `redecode-parity`, `offline-scan`).

Fresh pin facts (measured from the new manifest/features):

| Field | Value |
|---|---|
| Pin | `2026-12-06T150400Z__pbf` |
| Counts | buildings 485, roads 1442, water 4, drivableRoads 1197 |
| Heights | measured 7 / levels 14 / default 464 |
| `validity.dropped` | 2 (0.4107%) |
| `hide3dBuildings` | 0 |
| `manifest.scan.why` | absent (not `forced-pbf` — in-verb switch ran) |
| `manifest.scan.affectedPct` | 7.590361 (affected 378 / denominator 4980) |
| **Named drivable roads** | **427** (e.g. `Jalan P2 E`, `Jalan P8 H`, `Lebuh Perdana Barat`) |
| Historical pin `featuresSha256` | `bdbf1249713405da64a1a3cb5fcd0dea032732671f1cb4fc593dcfcd51839e7f` (unchanged, recomputed) |

### Task 2 — `tools/check-viewer.js` harness + `check:viewer` (commit `83b8cde`)

- House-shape harness (purpose header enumerating checks by name + Usage + exit codes 0/1/2; `REPO`/`failures`/`checks`; `expect`/`mark`/`sha256Hex`/`readJsonSafe`; repo-local `.tmp-viewer-check-` mkdtemp scratch cleaned in `finally`; single-line JSON verdict `{ok, verdict, failures, checks}`; `HARNESS ERROR:` → exit 2) implementing **only** `fresh-pin-parity` (no later-plan check names stubbed or claimed).
- `fresh-pin-parity` resolves the pin via `active.json`, asserts the dated-pin pattern and freshness, equal per-kind lengths, per-index deep-equal on geometry + properties with road `name` masked (the only permitted difference), identical census (`counts`, `roadsByClass`, measured/levels/default heights, `validity.dropped`, `hide3dBuildings`), named-drivable count > 0, and the historical `featuresSha256` unchanged (file recompute + manifest record).
- `--self-check` runs the comparator over an in-memory fixture with one mutated geometry coordinate and requires detection, plus a name-only control that must pass masked parity (TDD-style behavior per plan: Test 1 default PASS, Test 2 mutation detected — no separate test file, per the plan's `files_modified`).
- Pitfall 7 honored: no vector-tile package name, decode-package import forms, or fixed TileJSON URL appear plainly in the file (verified by token probe + the bake `offline-scan` staying green with the new file present).
- `package.json`: exactly one added line `"check:viewer": "node tools/check-viewer.js"` among the `check:*` block; no dependency changes; `--self-check` not baked into the default script.
- Verify: `node tools/check-viewer.js` → PASS `{"fresh-pin-parity":true}`; `node tools/check-viewer.js --self-check` → PASS `{"fresh-pin-parity-self-check":true}`; `node tools/check-bake-extract.js --final-pin` still PASS after the new file exists.

## Parity Outcome

**PASS — fresh pin = historical pin + road names.** `check-viewer` `fresh-pin-parity` green against `2026-12-06T150400Z__pbf`: counts 485/1442/4, drivable 1197, identical `roadsByClass` and height buckets (7/14/464), identical validity/wipe fields; per-index geometry and properties deep-equal with road `name` masked; 427 named drivable roads populated (historical pin: all null). Historical pin byte-untouched (SHA-256 recomputed above). This pin is now the enumerable UC-9 source for glyph generation (Plan 04).

## Deviations from Plan

### Recorded drift (Pitfall 8, not a plan deviation)

**Tile-scan numbers moved; features did not.** The fresh bake's embedded `manifest.scan` differs from the Phase 14 recording: `affected 699 -> 378`, `affectedPct 14.0361 -> 7.590361`, `perDetector.duplicate 615 -> 288`, `duplicatesRemoved 240 -> 244` (same tile segment `20261122_124456_pt`, same PBF bytes, same denominator 4980, `stitched/residualSplits/containmentRemoved` unchanged). Per RESEARCH Pitfall 8, scan numbers are refreshed from the new manifest (done in `14-artifact-scan.json`, with the drift noted in its `why`) and parity is asserted on features/counts only — which holds exactly. `manifest.scan.why` is absent rather than `forced-pbf`, confirming the in-verb switch path.

Auto-fixed issues: None — plan executed as written.

Authentication gates: None. Known stubs: None (no TODO/FIXME/placeholder in created files). Threat flags: None new (PBF copy deleted before commit; only explicit paths staged).

## Verification (all run, all exit 0)

- `node tools/check-bake-extract.js --final-pin` — PASS (24/24 checks) after task 1 and again after task 2.
- `node tools/check-viewer.js` — PASS, `fresh-pin-parity: true`.
- `node tools/check-viewer.js --self-check` — PASS, mutated fixture detected.
- Pre-commit capture hook ran on both task commits: 333/333 matched, unmutated (no `--no-verify` used).

## Commits

- `4cc5038` feat(15-01): bake fresh dated pin with populated road names
- `83b8cde` feat(15-01): add check-viewer harness with fresh-pin-parity

## Self-Check: PASSED

All claimed files exist on disk (SUMMARY, fresh pin `features.geojson`/`manifest.json`, `tools/check-viewer.js`) and both task commits (`4cc5038`, `83b8cde`) are present in `git log`.
