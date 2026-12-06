---
phase: 16-generator-roads-spawn-three-world-routing
plan: 02
subsystem: generator-rasteriser
tags: [gen-08, gen-03, minimap, landuse, byte-stability, sharp]
requires: []
provides:
  - "render(map, outDir, opts) in tools/generate-minimap.js with legacy-identical defaults"
  - "tools/check-putrajaya-world.js Ampang byte-stability scaffold (16-05 extends)"
affects: [16-03, 16-05]
key-files:
  created: [tools/check-putrajaya-world.js]
  modified: [tools/generate-minimap.js, package.json]
---

# Phase 16 Plan 02: Rasteriser Parameterisation & Ampang Byte-Stability Summary

**Landuse/minimap rasteriser parameterised behind a named-field opts object (water carve, bridge repaint, junction discs) with byte-identical legacy Ampang defaults, contracted by a runnable hash check; sharp 0.35.5 declared exact.**

## Tasks & Commits

| Task | Commit | Files |
|---|---|---|
| 1. Parameterise generate-minimap render() behind legacy-identical opts | `661da3b` | `tools/generate-minimap.js` |
| 2. Ampang byte-stability scaffold check + sharp declaration | `7eea676` | `tools/check-putrajaya-world.js`, `package.json` |

## What was built

- `render(map, outDir, opts = {})` in `tools/generate-minimap.js`; exports unchanged, sorted exactly `[KIND_STYLE, landmarkDotStyle, projectPlacement, render]`. CLI `main()` 2-arg call and the `check-minimap-landmarks.js` 2-arg `{ render, projectPlacement, landmarkDotStyle }` usage preserved.
- Locked opts (named-field reads only, no spread/merge): `waterPolys` (default `null` → legacy hardcoded canal stroke/carve; array of `[x,z]` rings → minimap fill `[20,32,50]` + landuse carve `[1,0,0]` via new internal scanline even-odd `fillPolygon`, only on this branch); `park` (default `'downtown'` → legacy KLCC rects; `null` skips both); `landmarkAprons` (default `true`; `false` skips apron loop only); `bridgeRoads` (default `[]`; after asphalt, before `bridges[]`, repaints curb `[70,255,220]` w/2+5, edge `[132,255,128]` w/2, asphalt `[158,255,128]` w/2−1.2 per listed `roads[]` index — decks paint over the water carve); `junctionDiscs` (default `false`; degree≥3 nodes from named `roads[].a/b/width` + `map.nodes` get curb then asphalt discs).
- Fail-closed: non-array `waterPolys`, non-`[finite,finite]` ring points, and out-of-range/non-integer `bridgeRoads` indices throw `TypeError` before any canvas work. Probe evidence: non-finite point → `TypeError: opts.waterPolys points must be [finite, finite] pairs`; `'x'` → array TypeError; index 99999 → range TypeError.
- `tools/check-putrajaya-world.js` (house shape: header + check list + Usage + exit 0/1/2 + single trailing JSON verdict): `ampangHashes` (hard-coded constants `81a9bb55b33839050e53dff3681e78d8b8aef35c452d2c05be234ec8e16d2142` map.json, `12dd40fff1017f816703511c5db5ca930418a6b0f9b3d89880348e52503b0235` landuse, `819a423159ab0bca78d487f043b20ae79063c66703d622adb43e737b96bdc0be` minimap) + `ampangRerender` (omitted-opts render into OS tmp, hash-compare, cleanup). No other sections (16-05), no `--snapshot` anywhere.
- `package.json`: `"sharp": "0.35.5"` exact devDependency (A3 lock; no install needed) + `check:putrajaya-world` script.

## Verification (hash equality evidence)

- Pre-edit hashes recorded from disk: map `81a9bb55…`, landuse `12dd40ff…`, minimap `819a4231…` (match plan constants).
- Post-parameterisation default re-render hashes: landuse `12dd40fff1017f816703511c5db5ca930418a6b0f9b3d89880348e52503b0235`, minimap `819a423159ab0bca78d487f043b20ae79063c66703d622adb43e737b96bdc0be` — byte-identical to committed files.
- `node tools/check-putrajaya-world.js` → exit 0 `{"ok":true,"verdict":"PASS","checks":{"ampangHashes":true,"ampangRerender":true}}`.
- `node --check` clean on both files; `npm ls sharp` → `` `-- sharp@0.35.5 `` direct; Putrajaya-opts probe render (`park:null, landmarkAprons:false, bridgeRoads:[0], junctionDiscs:true, waterPolys` square) completes and differs from default as expected.
- `git diff` shows zero changes under `mods/ampang/overlay/maps/`; `assets-src/landmarks/landuse-reference.json` untouched; `--snapshot` never run. Capture hook on both commits: 333/333 unmutated.

## Deviations from Plan

### Pre-existing failure (not caused by this plan; not fixed — baseline re-record forbidden)

**`node tools/check-minimap-landmarks.js` exits 1** with `landuseFootprint` failures (`twr_klcc_2`, `twr_ampang_point`, both trees), while `derived=true`, `bounds=true`, dots 9/9.

- **Evidence it is not this plan's parameterisation:** with the pre-edit `generate-minimap.js` temporarily restored (`git checkout`), the check produced the identical FAIL verdict. The failing section reads the *committed* PNGs against `assets-src/landmarks/landuse-reference.json` class-mix baseline (check lines 270, 300–307), independent of `render()`; the render-driven derivation fixture passes (`derived=true`). The decisive byte-stability proof above (default re-render hash-equal to committed PNGs) shows the parameterised default path did not move a byte.
- **Action taken:** none on baselines — `--snapshot` is forbidden this phase (RESEARCH Pitfall 5), and the REF file is outside this plan's files. Recorded here as a deferred item for the orchestrator/phase owner: the committed-vs-baseline class-mix drift predates 16-02 and needs its own adjudication (baseline legitimately stale vs committed PNG drift) outside the byte-stability lock.
- Task acceptance "`check-minimap-landmarks` exits 0" is therefore unmet on master both before and after this plan; all other acceptance criteria (exports, `--check`, byte-identical re-render, scaffold PASS, sharp direct) are met.

## Known Stubs

None. The scaffold contains only the two fully-implemented Ampang sections named in the plan; remaining sections are 16-05's scope, not pass-stubs.

## Self-Check: PASSED

Files `tools/generate-minimap.js`, `tools/check-putrajaya-world.js`, `package.json` present and committed (`661da3b`, `7eea676` per `git log`); scaffold exit 0 with both checks true.
