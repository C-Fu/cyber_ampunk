---
phase: 01
slug: capture-protection-format-re-schema-freeze
status: passed
verified_at: 2026-11-24
score: 5/5
covered_files:
  - tools/capture-manifest.js
  - tools/check-capture.js
  - tools/audit-capture.js
  - tools/roundtrip-map.js
  - tools/validate-schemas.js
  - tools/probe-map-discovery.js
  - tools/schemas/map-schema.js
  - tools/schemas/kit-schema.js
  - tools/schemas/emit.js
  - .githooks/pre-commit
  - schemas/map.schema.json
  - schemas/kit.schema.json
  - data/capture-baseline.jsonl
  - docs/engine/map-city-kit.md
  - docs/engine/map-discovery-verdict.md
  - deobfuscated/index.js
  - experiments/map-discovery/network-log.txt
covered_digest: v4:sha256:ebbc8ef23579959dad8e2da691d3d9038f19ac7cfacaa8dcc3ddc570c06bf0e2
---

# Phase 1 Verification — Goal Achievement

**Status: PASSED — 5/5 goal criteria verified.** Every gate was re-run fresh
during verification (not trusted from execution logs). All plan must_haves
re-verified green; two inline-gate "failures" were shell-quoting artifacts,
re-checked directly and confirmed passing.

## Goal criteria vs evidence

| # | Goal criterion (ROADMAP Phase 1) | Evidence | Verified |
|---|---|---|---|
| 1 | SHA-256 baseline manifest of captures/live/ exists (committed) and a check confirms the capture is unmutated | `data/capture-baseline.jsonl` git-tracked (332 entries); `node tools/check-capture.js` → 332/332 matched, exit 0; selftest proves mutation/missing/extra detection | ✓ |
| 2 | schemas/map.json and schemas/kit.json validate the game's own captured files with zero errors | `node tools/validate-schemas.js` → map.json: OK, kit.json: OK, exit 0; 4 negative cases rejected at expected paths | ✓ |
| 3 | Round-tripping metro/map.json produces a byte-identical file | `node tools/roundtrip-map.js` → map.json IDENTICAL (987,048 bytes), kit.json IDENTICAL (59,670 bytes), negative DETECTED, exit 0 | ✓ |
| 4 | Engine doc for map/city-kit accurate against actual bundle loaders, cross-referenced with deobfuscated function names/locations | `docs/engine/map-city-kit.md` — 9 in-range `deobfuscated/index.js:LINE` citations with verbatim snippets (Rm :69444, Cp :66238, zX :69574, Dd :66451-66510, cityApi return :69836-69866, …) | ✓ |
| 5 | Written RE verdict states whether new maps can register without bundle changes, with bundle evidence | `docs/engine/map-discovery-verdict.md` — verdict: hardcoded (`Rm = "/maps/metro/"`, sole occurrence; binary cityMode switch :71281-71330). THREE evidence layers all RUN and CONFIRMED: static snippets, runtime network log (8/8 expected files, `experiments/map-discovery/network-log.txt` committed), directory experiment (`maps/ampang` fetch count 0) | ✓ |

## Requirement coverage

- DOCS-01 → 01-04 (engine doc) ✓
- DOCS-03 → 01-03 (zod schemas + emitted JSON Schemas + zero-error validation) ✓
- DOCS-05 → 01-02 + 01-04 (committed deobfuscated tree + snippet-paired line citations) ✓
- SEL-01 → 01-04 (verdict with three-layer evidence) ✓
- VER-03 → 01-01 (manifest + doctor-ready check command; Phase 2 wires it into `toolkit doctor`) ✓

All 5 REQ-IDs covered by plans (frontmatter) and by delivered artifacts.

## Gates re-run fresh

- `node tools/check-capture.js` — exit 0
- `node tools/check-capture.js --selftest` — SELFTEST PASS
- `node tools/audit-capture.js` — identical
- `node tools/validate-schemas.js` — all schema checks passed
- `node tools/roundtrip-map.js` — round-trip gate passed
- `node tools/schemas/emit.js` — both artifacts emitted and parse
- engine-doc citation range check — 9/9 in range
- verdict-doc content check — contains hardcoded conclusion + :69444 citation + CONFIRMED evidence
- network log contains metro map fetches; zero `maps/ampang` fetches
- pristine capture untouched post-experiment (check-capture exit 0)

## human_verification

None — every phase behavior has automated verification (the directory experiment
observation was collected mechanically via the CDP network log rather than
requiring a human-supervised browser session).

## Notes

- Verification notes for downstream: research initially mis-stated props/signs
  kit entries as carrying `hull`; the captured file proves they do not — schema
  corrected during execution (01-03-SUMMARY).
- The verdict's Consequences section is the planning input for Phase 6 SEL-02.
