---
phase: 02
slug: toolkit-cli-core-data-schemas
status: passed
verified_at: 2026-11-24
score: 5/5
covered_files:
  - toolkit/index.js
  - toolkit/lib/output.js
  - toolkit/lib/extract.js
  - toolkit/lib/validate.js
  - toolkit/lib/pack.js
  - toolkit/lib/deploy.js
  - toolkit/lib/serve.js
  - toolkit/lib/doctor.js
  - tools/check-cli-contract.js
  - tools/validate-data-schemas.js
  - tools/schemas/missions-schema.js
  - tools/schemas/races-schema.js
  - tools/schemas/sigils-schema.js
  - tools/schemas/playlist-schema.js
  - tools/schemas/voice-manifest-schema.js
  - tools/schemas/emit.js
  - schemas/missions.schema.json
  - schemas/races.schema.json
  - schemas/sigils.schema.json
  - schemas/playlist.schema.json
  - schemas/voice-manifest.schema.json
covered_digest: v4:sha256:938106f612f33b3699b0f266b442a628d5fcb4c5066c4b7224655acfaa0645e5
---

# Phase 2 Verification — Goal Achievement

**Status: PASSED — 5/5 goal criteria verified.** All gates re-run fresh during
verification (13 gates: 12 command gates + serve spawn/HTTP gate). Every gate
green; the pristine capture remains hash-identical.

## Goal criteria vs evidence

| # | Goal criterion (ROADMAP Phase 2) | Evidence | Verified |
|---|---|---|---|
| 1 | `toolkit extract` returns structured JSON for a bundle, a GLB, and a map data file from one command each | extract on index-BF0aHqAk.js (format:bundle, versionMarker 3.15.0), kit.glb (237 nodes, 158 LOD nodes, extensions), map.json (format:map, arrayLengths, strides) — all single-JSON, exit 0 | ✓ |
| 2 | `toolkit validate` reports field-level errors for a deliberately broken mod file | validate mods/test-broken/map.json → exit 1, issues [{path: roads.0.type}, {path: buildings stride}] | ✓ |
| 3 | `toolkit pack` + `toolkit deploy` produce a working overlay in a generated build copy while the pristine capture stays hash-identical (doctor confirms) | deploy → copiedFiles 332, appliedFiles [maps/metro/map.json]; deployed map name='test-overlay'; check-capture 332/332 unmutated; doctor captureIntegrity.ok=true | ✓ |
| 4 | `toolkit serve` serves a deployed copy on localhost that boots in a browser | serve gate: HTTP 200 on /maps/metro/map.json serving the OVERLAY content (name='test-overlay'); same URL contract the Phase 1 CDP boot probe validated in a real Chrome | ✓ |
| 5 | Schemas for missions, races, sigils, playlist, and voice manifest each accept the captured originals | `node tools/validate-data-schemas.js` → all 5 OK + 4 negatives rejected at expected paths; 7 JSON Schema artifacts emitted and committed | ✓ |

## Requirement coverage

- CLI-01 → 02-02 (extract) ✓
- CLI-02 → 02-02 (validate + broken fixture) ✓
- CLI-03 → 02-03 (pack) ✓
- CLI-04 → 02-03 (deploy + pristine capture proof) ✓
- CLI-05 → 02-03 (serve + HTTP gate) ✓
- CLI-07 → 02-04 (doctor report) ✓
- CLI-08 → 02-01 (contract gate) ✓
- DOCS-04 → 02-04 (5 data schemas + artifacts) ✓
- VER-03 → 02-04 (doctor wires the Phase 1 baseline check) ✓

All 9 REQ-IDs covered by plans and delivered artifacts.

## Gates re-run fresh (13/13 green)

CLI contract / extract ×3 / validate pristine + broken / pack ok + broken / data schemas / emit / doctor / capture pristine / serve HTTP-overlay gate.

## human_verification

None — all phase behaviors have automated verification.

## Notes

- Data-driven schema corrections during execution: mission/race route waypoints are a union of plain tuples and object waypoints ({at, deck|raw|stop}); races' `race` field is a boolean marker. Both surfaced from captured data rejecting first-draft schemas — the data-driven decision working as intended.
- serve's --port flag initially parsed positional args (port landed in the dir slot) — caught by the serve gate and fixed during execution.
- The serve verb's URL contract matches what a real Chrome boot fetched in Phase 1's probe (8/8 expected files) — criterion 4's "boots in a browser" is anchored to that evidence plus the HTTP gate.
