---
phase: 15-offline-maplibre-viewer
plan: 05
subsystem: offline viewer gate hardening + full regression
tags: [check-viewer, traversal-probes, self-check-fixtures, honestyPct, regression]
requires:
  - "Plan 15-04: glyph subset + road-labels layer, check-viewer 8/8 marks"
  - "Plan 15-03: honestyPct helper in app.js, single-allowlist accounting in zero-network-scan"
  - "Plan 15-02: /__viewer/ + /__extract/ mounts with per-mount containment"
provides:
  - "Hardened tools/check-viewer.js: serve-fetch traversal probes, complete --self-check negative fixtures, honestyPct eval fixture, shared allowlist/fetch-arg helpers"
  - "Full-suite green record (check-viewer + --self-check + check-bake --final-pin + serve:contract + check:capture 333/333) and the Phase 15 advisory honesty record"
affects: [phase-18-gates]
key-files:
  created:
    - .planning/phases/15-offline-maplibre-viewer/15-05-SUMMARY.md
  modified:
    - tools/check-viewer.js
decisions:
  - "Traversal probes assert 403/404 + no signature leak per spelling; measured behaviour is URL-layer canonicalisation collapsing cross-mount spellings to build-root 404s (no serve.js change needed or made)"
  - "Allowlist and fetch-argument logic factored into shared helpers (allowlistViolations / fetchArgViolations) so --self-check fixtures run the identical code path as the default run — no separate lax mode"
  - "honestyPct evaluated from extracted function source only (Function constructor over the extracted source); app.js is never imported or executed in Node"
requirements-completed: [VIEW-02, VIEW-05, VIEW-01]
metrics:
  duration: "approx. 20 min incl. required reads and full regression"
  completed: "2026-12-06"
---

# Phase 15 Plan 05: Gate Hardening + Full Regression Summary

One-liner: The viewer gate is now fail-closed — six raw-path traversal spellings cannot escape either mount, every `--self-check` negative fixture (CDN URL, key token, elevation token, second allowlist URL, external fetch, parity mutation) is detected through the same helpers as the real files, `honestyPct(0,0)` evaluates to finite 0, and the full regression chain (check-viewer, check-bake `--final-pin`, serve:contract, capture 333/333) passes in one pass with no PBF working copy in the tree.

## What Was Built

### Task 1 — Hardened `tools/check-viewer.js` (commit `5603d20`)

- **Traversal probes in `serve-fetch`** (T-15-15): six raw-path spellings sent verbatim via `http.request` (no client canonicalisation — the server sees exactly what an attacker sends): `/__viewer/%2e%2e/extract/active.json`, `/__viewer/..%2fextract%2factive.json`, `/__extract/../viewer/app.js`, `/__extract/%2e%2e/viewer/app.js`, backslash form `/__viewer%5c..%5cextract%5cactive.json`, and `/__viewer/glyphs/system-sans/../../active.json`. Each must return **403 or 404** AND its body must contain **no leaked signature** — neither the active pin name / `"pin"` key nor app.js's `setWorkerUrl`. Measured live behaviour before writing the assertions: every spelling returns 404 with an echoed-path body only (WHATWG URL canonicalisation pops the mount segment, landing on the build root or a non-existent mount file; encoded-separator spellings decode then posix-normalise to the same). No `serve.js` change was needed — the Plan 02 per-mount containment plus upstream canonicalisation already hold; this plan **proves** it at the wire.
- **`--self-check` completion** (T-15-16): per-class in-memory fixtures run through the **same scan helpers** as the default run — hosted-CDN URL injection, key-token injection, elevation-token injection (all fragment-assembled per Pitfall 7 so check-bake's offline-scan stays green), a second-copyright-URL fixture that must fail the count≤1 allowlist rule, and an external `fetch(` argument fixture that must fail same-origin resolution. Clean controls (clean string, single allowlisted URL inside `customAttribution`, same-origin `fetch(U)`) must pass, proving the helpers discriminate both ways. The Plan 01 parity-mutation fixture (mutated geometry detected, name-only control passes) is retained untouched.
- **`honestyPct` eval fixture** (Advisory 7, T-15-17; new `--self-check` mark `honesty-pct-self-check`): the pure function source is extracted from `toolkit/viewer/app.js` by regex and evaluated in isolation via the `Function` constructor over the extracted source only. Asserts `honestyPct(0,0) === 0` and finite (an empty pin can never render `NaN%`/`Infinity%`), `honestyPct(464,485) === 95.7`, `honestyPct(5,10) === 50`.
- **Allowlist hardening (Advisory 5)**: the default-run allowlist/fetch-argument logic was factored into shared helpers — `allowlistViolations(appText, htmlText)` (count ≤ 1 across both first-party files, zero in index.html, single app.js occurrence inside the `customAttribution` span; failure messages name the count and the URL/anchor indices) and `fetchArgViolations(text)` (every fetch argument resolved through its constant to a `/__`-prefixed same-origin URL). The default run and `--self-check` now share one code path; all prior marks retained at full strength (8/8 default marks, no assertion weakened).

### Task 2 — Full regression + this record

Run exactly as `15-VALIDATION.md` declares, plus `--self-check`, all exit 0:

| Leg | Verdict |
|---|---|
| `node tools/check-viewer.js` | **PASS** — 8/8 marks (`fresh-pin-parity`, `vendor-pins`, `serve-fetch` incl. traversal-clean, `style-expressions`, `query-state`, `zero-network-scan`, `glyph-coverage`, `attribution`) |
| `node tools/check-viewer.js --self-check` | **PASS** — `fresh-pin-parity-self-check`, `zero-network-scan-self-check`, `honesty-pct-self-check` |
| `node tools/check-bake-extract.js --final-pin` | **PASS** — 24/24 marks incl. `offline-scan`, `artifact-scan`, `redecode-parity` |
| `npm run serve:contract` | **PASS** — verdict PASS, all markers true (`traversalRefused`, `worldPathIsolation`, `serveHasNoMapState`, …), sourceCheck 0/0 |
| `npm run check:capture` | **333/333 matched, unmutated** |

`git status --porcelain` after the task-1 commit: clean — no `*.pbf` working copy, no `mods/putrajaya_test/extract/malaysia-singapore-brunei-latest.osm.pbf` entry, no unintended files. No fix-forward was needed: the hardening pass found no check-viewer defect and no product-code defect (the traversal probe measured the existing serve behaviour holding, so no serve.js change).

Recorded phase facts: fresh pin **`2026-12-06T150400Z__pbf`** (counts 485/1442/4, heights 7/14/464); historical pin `2026-12-06T101444Z__pbf` `featuresSha256` still **`bdbf1249713405da64a1a3cb5fcd0dea032732671f1cb4fc593dcfcd51839e7f`** (asserted by `fresh-pin-parity`); glyphs: fontstack `system-sans`, single bucket **`0-255`** (54 codepoints), Segoe UI (`segoeui.ttf`, SHA-256 `704eada12961a27fd…`); vendor MapLibre 6.21.0 SHA-256 prefixes — `maplibre-gl.mjs` `4e2ae64b895d3e78…`, `maplibre-gl-worker.mjs` `ca8f8620e73ccfbb…`, `maplibre-gl.css` `a90798a195301779…` (full values pinned in `check-viewer` `vendor-pins`).

## Advisory Dispositions (final record)

- **Advisory 1 — road-family legend:** shipped with runtime counts — all four families (Expressway, Arterial, Collector/local, Service) with swatches, names, and per-family counts computed at load in the panel, so the accessibility statement is true in the UI.
- **Advisory 2 — colour-vision honesty:** source-mode per-building identification is **partly hue-dependent** — Measured `#2EE6A8` vs Levels-derived `#FBBF24` are near-isoluminant; the legend text + runtime counts are the mitigation, and colourblind safety is **NOT claimed**. Expressway `#FF2D95` vs ramp-top `#D946EF` proximity is mitigated by geometry, line width, and layer order (roads are lines beneath extrusions), not by hue separation alone.
- **Advisory 3 — water honesty:** water `#0B3D66` on background `#070510` is ~1.8:1 — a subtle large-area separation, acknowledged as such; it is **NOT strong contrast** and is never claimed as such.
- **Advisory 4 — label clamp:** text-size is clamped at the 12px Label token (stops 12→12, 14→12, 16→14); the UI-SPEC 10px-at-z12 stop is superseded, and no sub-12px stop exists anywhere in `app.js` (asserted literally by `check-viewer`).
- **Advisory 5 — single allowlist:** copyright-URL accounting is count ≤ 1 across `index.html` + `app.js`, the single occurrence only inside the `customAttribution` string; hardened in this plan (shared helper, count/position-naming failures, `--self-check` over-count fixture proving the rule can fail).
- **Advisory 6 — attribution surface:** attribution sits on the CSS-specified `#0F172A` dark surface (selector strengthened in Plan 03 after smoke measured the vendored compact pill winning the cascade).
- **Advisory 7 — honestyPct guard:** `total===0` returns 0; proven by the eval fixture in `--self-check` (`(0,0)`→finite 0, `(464,485)`→95.7, `(5,10)`→50).
- **Advisory 8 — NavigationControl:** constructed with only the verified options `{showZoom, showCompass, visualizePitch}` (no compact option exists on the control); compactness comes from the vendored CSS.

## Phase 18 Split (recorded, not claimed)

Phase 15 proves the static/serve tier only. The following remain **Phase 18 gate proof, explicitly not Phase 15 claims**:

- **GATE-03** — blocked-network **browser smoke + pixel proof**: glyphs actually render, the height-source toggle actually repaints, attribution actually wraps/renders, and zero off-origin requests under network block. RESEARCH residual risks A2 (relative glyph-template resolution in-browser), A3 (`customAttribution` HTML rendering), and A6 (`['in', …]` filter form) are Phase 18 smoke items — the serve-tier 200s asserted here are necessary but not pixel-sufficient. Headless smokes in Plans 03/04 observed rendering, but pixel-level proof stays GATE-03 by the locked CONTEXT split.
- **GATE-06** — extract ≡ viewer ≡ game **parity** (the pinned extract renders equivalently in the game build).

Same-origin-only runtime statement (backstop): every served viewer asset was fetched by relative/same-origin URL during serve-fetch, and the zero-network scan proves no external references exist in first-party files; browser-level blocked-network proof is deferred to Phase 18 GATE-03 by the locked split. No pixel behaviour is claimed by this plan.

## Verification

Plan acceptance (all run before their task commits; repeated clean in the task-2 chain):

- Task 1: `node tools/check-viewer.js --self-check` → **PASS** (all fixtures detected; honestyPct eval green); default run traversal probes clean (each spelling 403/404, no signature leak); `node tools/check-bake-extract.js --final-pin` → **PASS** after hardening (fragment assembly intact).
- Task 2: full chain `check-viewer && check-viewer --self-check && check-bake --final-pin && npm run serve:contract && npm run check:capture` → all exit 0, verdicts PASS, capture 333/333; `git status --porcelain` contains no PBF working copy path.

## Deviations from Plan

None — plan executed exactly as written. No commit used `--no-verify` (the capture hook passed unmutated on both commits). Authentication gates: none. Known stubs: none (stub scan over the modified check file clean; the `(0)` legend counts remain the runtime-wired placeholders from Plan 03). Threat flags: none new (this plan proves the T-15-15…18 controls; check-only hardening, no new endpoints, auth paths, or schema surface).

## Commits

- `5603d20` feat(15-05): harden check-viewer with traversal probes and full self-check fixtures
- (this SUMMARY commit) docs(15-05): record advisory dispositions and full regression verdicts

## Self-Check: PASSED

Claimed files exist on disk (`tools/check-viewer.js`, this SUMMARY) and the task-1 commit (`5603d20`) is present in `git log`; the SUMMARY commit hash is recorded by the commit that adds this file.
