# Phase 16 Routing Spike — Recorded Go/No-Go (Plan 16-01 Task 1)

**Measured:** 2026-12-07, read-only Node probe (indexOf-loop counting) over the on-disk files; no tracked source modified by this task. Temp spliced copy written beside `builds/` scratch, `node --check` run, then deleted.

## Measured table

| File | Bytes | SHA-256 | Full OLD_RM anchor count | `/maps/putrajaya_test/` count | `get("map")==="ampang"` substring | `const Rm=` expression |
|------|-------|---------|--------------------------|-------------------------------|-----------------------------------|------------------------|
| `mods/ampang/overlay/assets/index-BF0aHqAk.js` (deployed entry — the only splice target) | 2038040 | `7fd63c2c6197d266ef933eed9ee019473568b3cded4e280fe20a846865977ad7` | 1 | 0 | 3 | `(typeof location!=="undefined"&&new URLSearchParams(location.search).get("map")==="ampang")?"/maps/ampang/":"/maps/metro/"` |
| `builds/ampang/assets/index-BF0aHqAk.js` (deployed copy) | 2038040 | `7fd63c2c6197d266ef933eed9ee019473568b3cded4e280fe20a846865977ad7` (identical to overlay entry) | 1 | 0 | 3 | identical |
| `mods/ampang/overlay/index-BF0aHqAk.js` (orphan root copy — **never patched, never deployed**; `data-entry` pins `/assets/index-BF0aHqAk.js`) | 2028933 | `53571b9e31724b1350b3adedbd0a06689d54d77513e027482bab3aace80ecb8e` | 0 | 0 | 0 | frozen `const Rm="/maps/metro/"` (count 1) |
| `captures/live/assets/index-BF0aHqAk.js` (capture entry, baseline-recorded) | 2036597 | `cf75b87b217a86505b03c3bc0b7e7e014f2ddef54dcee76a751cf2a18eae9a15` | 1 | 0 | 3 | same ampang/metro ternary |
| `builds/metro/assets/index-BF0aHqAk.js` | 2036602 | `7a212d465bfe51cb5a503e4b6eb5656b2fd822803f9f5def45a1506cb3ee2554` | 1 | 0 | 3 | same ternary (+ `repairCaptureSplice`, +5 bytes) |

Full OLD_RM anchor (136 chars, counted — never the 3× substring `get("map")==="ampang"`):

```
const Rm=(typeof location!=="undefined"&&new URLSearchParams(location.search).get("map")==="ampang")?"/maps/ampang/":"/maps/metro/",cB=2
```

NEW_RM candidate (260 chars, +124 bytes; spliced temp = 2038164 bytes):

```
const Rm=(typeof location!=="undefined"&&new URLSearchParams(location.search).get("map")==="putrajaya_test")?"/maps/putrajaya_test/":(typeof location!=="undefined"&&new URLSearchParams(location.search).get("map")==="ampang")?"/maps/ampang/":"/maps/metro/",cB=2
```

## Temp-copy proof

- Spliced temp copy (OLD_RM → NEW_RM in a scratch copy beside `builds/`): `node --check` **passes** (exit 0). Spliced size 2038164 bytes (= 2038040 + 124). Temp deleted after the check.
- Semantics verified by evaluating only the extracted NEW_RM initializer expression against stub `location` objects (bundle file itself never eval'd):

| # | `?map=` / location stub | Result | Expected |
|---|-------------------------|--------|----------|
| 1 | `ampang` | `/maps/ampang/` | `/maps/ampang/` ✓ |
| 2 | `metro` | `/maps/metro/` | `/maps/metro/` ✓ |
| 3 | `foo` (other) | `/maps/metro/` | `/maps/metro/` ✓ |
| 4 | `` (empty) | `/maps/metro/` | `/maps/metro/` ✓ |
| 5 | no `location` (undefined) | `/maps/metro/` | `/maps/metro/` ✓ |
| 6 | `putrajaya_test` | `/maps/putrajaya_test/` | `/maps/putrajaya_test/` ✓ |

(Additional probe row, absent param → `/maps/metro/`, also correct.)

## Capture baseline

`node tools/check-capture.js` run for this task — see SUMMARY for the printed verdict (expected 333/333 pristine; capture entry SHA `cf75b87b217a86505b03c3bc0b7e7e014f2ddef54dcee76a751cf2a18eae9a15` matches the baseline recorded in RESEARCH Q1).

## Verdict: GO

Anchor count == 1 in the deployed overlay entry, spliced temp passes `node --check`, and all 6 semantics rows are correct. Generator locks and the guarded splice (Task 2) may proceed on this foundation. The orphan root copy (frozen `const Rm="/maps/metro/"`, 2028933 bytes) is explicitly never the patch target.
