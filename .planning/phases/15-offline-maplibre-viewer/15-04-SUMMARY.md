---
phase: 15-offline-maplibre-viewer
plan: 04
subsystem: offline glyph subset + road labels
tags: [glyph-pbf, tiny-sdf, maplibre-gl, road-labels, protobuf]
requires:
  - "Plan 15-01: fresh pin 2026-12-06T150400Z__pbf (names populated) via active.json"
  - "Plan 15-03: viewer shell/controller, glyphs template glyphs/{fontstack}/{range}.pbf, query-state handling"
provides:
  - "tools/build-glyph-subset.py build-time generator (tiny-sdf 24/3/8/0.25, hand-encoded glyphs.proto, fail-closed)"
  - "toolkit/viewer/glyphs/system-sans/0-255.pbf + coverage.json — exact fresh-pin codepoint subset"
  - "road-labels symbol layer + Road labels checkbox with 12px-clamped text sizes (VIEW-04, VIEW-01 slice)"
  - "check-viewer glyph-coverage mark (independent hand-rolled protobuf decode) + label/style/query/serve lanes"
affects: [15-05]
key-files:
  created:
    - tools/build-glyph-subset.py
    - toolkit/viewer/glyphs/system-sans/0-255.pbf
    - toolkit/viewer/glyphs/system-sans/coverage.json
  modified:
    - toolkit/viewer/app.js
    - toolkit/viewer/index.html
    - tools/check-viewer.js
decisions:
  - "Advisory 4 disposition: CLAMP text-size at the 12px Label token (12->12, 14->12, 16->14); the UI-SPEC 10px-at-z12 stop is superseded and no sub-12px stop exists anywhere in app.js"
  - "Generator deletes stale *.pbf buckets not in the current enumeration, so the shipped set always equals the active-pin set after a re-run"
  - "Initial layer visibility is baked from the ?labels= read (startLabels) so first paint is correct; the load handler reapplies currentLabels to cover a toggle made before mapReady"
  - "Glyph enumeration source is the active pin only (UC-9): drivable classes with *_link stripped + non-empty name, plus space; coverage.json is provenance, never proof"
requirements-completed: [VIEW-04, VIEW-01]
metrics:
  duration: "approx. 35 min incl. required reads and headless smoke"
  completed: "2026-12-06"
---

# Phase 15 Plan 04: Glyph Subset + Road Labels Summary

One-liner: Fresh-pin road names baked into an exact 54-codepoint SDF glyph subset (single `0-255.pbf`, 23,509 bytes) rendered by a 12px-clamped `road-labels` symbol layer, proven by an independent hand-rolled protobuf decode in `check-viewer` (8/8 PASS).

## What Was Built

### Task 1 — `tools/build-glyph-subset.py` generator (commit `34cc212`, bugfix `fc6229c`)

- Build-time-only plain-Python generator (first non-Blender Python tool in the repo): purpose header + `Usage: python tools/build-glyph-subset.py`, constants `SIZE, BUFFER, RADIUS, CUTOFF = 24, 3, 8, 0.25` (tiny-sdf parameters verbatim).
- Resolves the active pin from `mods/putrajaya_test/extract/active.json`, loads `<pin>/features.geojson`, and enumerates codepoints from roads whose class stripped of `*_link` is drivable with a non-empty `name`, ∪ {U+0020} (UC-9, active pin only — never the raw window, Pitfall 9). Path resolution is relative to the script location, so re-runs follow `active.json` flips automatically (the recorded re-run contract).
- Font resolution chain: `segoeui.ttf` → `arial.ttf` → `Roboto-Regular.ttf` → `LiberationSans-Regular.ttf` → `DejaVuSans.ttf` under `C:\Windows\Fonts\`; fails closed (stderr `ERROR:` + `sys.exit(1)`) if none exists or any required codepoint is missing from the fontTools cmap. Imports are stdlib + PIL + numpy + fontTools only; no pip/subprocess installs; bare `main()` call at module bottom per the Python precedent.
- Per char: Pillow `truetype(font, 24)`, `getmetrics()` ascent, `textbbox` (anchor la) metrics — `width = bboxW + 6`, `height = bboxH + 6`, `left = bboxLeft − 3`, `top = ascent − bboxTop + 3`, `advance = round(getlength)`; space/ink-less glyphs get zero-size bitmaps with advance only. SDF is brute-force numpy over ink/background edge pixels with byte `clamp(round(255 − 255 * (d / RADIUS + CUTOFF)), 0, 255)`.
- Hand-encoded `glyphs.proto` (varint tags, length-delimited submessages, zigzag for sint32 `left`/`top`): `glyph{id=1, bitmap=2, width=3, height=4, left=5, top=6, advance=7}`, one `fontstack{name='system-sans', range='<start>-<end>'}` per 256-bucket, stale buckets removed before writing, plus `coverage.json` `{font:{path,sha256}, pin, codepoints, ranges}`.

### Task 2 — Generated artifacts from the fresh pin (commit `a356e21`)

- **Actual enumeration (fresh pin, not the A1 anticipation): 54 codepoints, ASCII-only (32–125), single bucket `0-255`.** 427 named drivable roads in the pin contribute the set. Codepoints: 32, 45, 47–57, 65–72, 74, 75–78, 80, 82–84, 87, 97, 98, 100–103, 105–107, 109–112, 114–117, 119, 121–123, 125.
- **Chosen font:** Segoe UI — `C:\Windows\Fonts\segoeui.ttf`, SHA-256 `704eada12961a27fd271f7d3b09e2066520e758390c1776744eff430fee30f6e` (recorded in `coverage.json`). **Interpreter/libs that ran:** CPython 3.13.15, Pillow 13.0.0, numpy 2.5.4, fontTools 4.67.0.
- **Bucket file written:** `toolkit/viewer/glyphs/system-sans/0-255.pbf` (23,509 bytes, non-empty, trackable) plus `coverage.json` (pin `2026-12-06T150400Z__pbf`, sorted codepoints incl. 32, ranges `["0-255"]`). No other stray files; no hand-edited PBF bytes.

### Task 3 — Labels layer + checkbox + `glyph-coverage` check (commit `efd70a3`)

- `index.html`: `Road labels` checkbox row (`#labels-toggle`, native checkbox, checked by default, ≥24px row, `#38BDF8` focus ring) placed after the honesty caption, before the overlay card.
- `app.js`: `road-labels` symbol layer appended last in draw order (background → water → casing → surface → buildings → labels): source `roads`, `minzoom 13`, `maxzoom 18`, filter `all(in class drivable-literal, name != null, name != '')`, layout `symbol-placement: line`, `text-font: ['system-sans']` (template `glyphs/{fontstack}/{range}.pbf` — both validator tokens, Pitfall 5), `text-field: ['get', 'name']`, `text-allow-overlap: false`, `text-ignore-placement: false`; paint `text-color #E2E8F0`, halo `#070510` width 1.5 blur 0.4. **Advisory 4 clamp (deviation recorded): `text-size` stops are 12→12, 14→12, 16→14 — the UI-SPEC 10px-at-z12 stop is superseded by this clamp so no zoom renders below the 12px Label token; asserted literally by the check (no `12, 10` anywhere in app.js).**
- `applyLabels(on)`: `setLayoutProperty('road-labels', 'visibility', …)` + `checkbox.checked` + `syncQuery({labels})` via `replaceState` preserving the hash; `?labels=` read once at load (`'0'` hides, anything else defaults visible silently) and baked into the layer's initial visibility so first paint is correct; checkbox `change` listener toggles instantly (no animation, no refetch).
- `check-viewer.js` `glyph-coverage` mark: independently enumerates required codepoints from the active pin (same rule, implemented in the check, not imported), hand-decodes each shipped bucket with a varint/length-delimited protobuf walker (zigzag decode for `left`/`top`; no decode-package import, fragment discipline retained), and asserts fontstack name `system-sans`, range string equals the filename bucket, **decoded id set EQUALS the enumerated set** (missing/extra named in failures), every non-space glyph positive width/height/advance with `bitmapLength == width*height`, and the space glyph present with advance > 0. `style-expressions` gained the label literals (layer id, minzoom/maxzoom, text-font/field, halo 1.5/0.4, clamped stops, absence of any `12, 10` stop); `query-state` gained the `?labels=` / visibility / checkbox-wiring lanes plus panel-order and checked-by-default assertions; `serve-fetch` now GETs each shipped bucket over the `/__viewer/` mount expecting 200.

## Verification

Plan acceptance (all run before their task commits; repeated clean after):

- Task 1: `python -m py_compile tools/build-glyph-subset.py` → exit 0.
- Task 2: `python tools/build-glyph-subset.py` → exit 0 (`pin: 2026-12-06T150400Z__pbf`, 54 codepoints, ranges `0-255`); `0-255.pbf` 23,509 bytes > 0; `coverage.json` sha256 is 64-hex, pin equals `active.json`, codepoints sorted incl. 32.
- Task 3: `node tools/check-viewer.js` → **PASS**, 8/8 marks true incl. `glyph-coverage`; `node tools/check-viewer.js --self-check` → PASS.
- Regression: `node tools/check-bake-extract.js --final-pin` → **PASS** (all 24 marks incl. `offline-scan`, confirming the fragment discipline in the extended check).

**Headless smoke (confidence only, not acceptance):** Chrome via `playwright-core` from a temp script outside the repo over loopback. Observed: glyph request `GET /__viewer/glyphs/system-sans/0-255.pbf` → 200 on load with labels visible; labels rendered along roads in the screenshot (line placement, halo legible at overview zoom); unchecking set `?labels=0` preserving the hash; a fresh load with `?labels=0` started unchecked and issued no glyph request; zero page errors / validation errors (one favicon-style 404 resource line, as in 15-03). Pixel-level proof remains the Phase 18 GATE-03 split by locked design — not claimed here.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Glyphs rasterized empty — `draw.text` never called**
- **Found during:** task 2 (generated PBF was 887 bytes — implausibly small for 53 inked SDF bitmaps; inspection showed every glyph ink-less)
- **Issue:** `render_glyph` measured `textbbox` but never drew the character, so every bitmap was empty and the space-glyph zero-size path fired for all codepoints.
- **Fix:** Added `draw.text((pad, pad), ch, font=font, fill=255)` before measuring; regenerated (PBF now 23,509 bytes, per-glyph bitmaps e.g. `A` 506 bytes at 22×23).
- **Files modified:** `tools/build-glyph-subset.py`, regenerated `toolkit/viewer/glyphs/system-sans/0-255.pbf`
- **Commit:** `fc6229c`

---

**Total deviations:** 1 auto-fixed (Rule 1); plus the recorded Advisory 4 clamp superseding the UI-SPEC 10px stop (a plan-locked decision, not an execution deviation). No commit used `--no-verify` (the capture hook passed unmutated on every commit). Authentication gates: none. Known stubs: none (stub scan over the generator clean; the `(0)` legend counts and loading heading are the pre-existing runtime-wired placeholders from 15-03). Threat flags: none new (glyph generation/fetch are the in-plan T-15-12…14/SC surface).

## Issues Encountered

- The empty-bitmap defect above was caught only by inspecting the generated size/metrics — `py_compile` and the generator's own exit path were green throughout, which is why task 2's acceptance includes treating size as evidence before shipping bytes.

## Next Phase Readiness

- Plan 15-05 hardening inherits: glyph pixels are proven to fetch/decode/render at serve + smoke tier; blocked-network pixel proof stays Phase 18 GATE-03.
- Re-run contract: whenever `active.json` flips to a pin introducing new name codepoints, re-run `python tools/build-glyph-subset.py` and commit the regenerated buckets + `coverage.json` — `glyph-coverage` fails closed on drift either way.

## Commits

- `34cc212` feat(15-04): add glyph subset generator from active pin
- `fc6229c` fix(15-04): actually rasterize glyphs before measuring bbox
- `a356e21` feat(15-04): generate glyph subset from fresh pin road names
- `efd70a3` feat(15-04): wire road-labels layer, checkbox, glyph-coverage check

## Self-Check: PASSED

All claimed files exist on disk (`tools/build-glyph-subset.py`, `toolkit/viewer/glyphs/system-sans/0-255.pbf`, `toolkit/viewer/glyphs/system-sans/coverage.json`, `toolkit/viewer/app.js`, `toolkit/viewer/index.html`, `tools/check-viewer.js`, this SUMMARY) and all four task commits (`34cc212`, `fc6229c`, `a356e21`, `efd70a3`) are present in `git log`.
