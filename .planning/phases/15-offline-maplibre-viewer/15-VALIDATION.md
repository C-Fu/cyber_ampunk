---
phase: 15
slug: offline-maplibre-viewer
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-12-06
---

# Phase 15 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. Derived from `15-RESEARCH.md` §Validation Architecture (house `tools/check-*.js` pattern; no jest/vitest/pytest in repo — do not introduce one).

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | House `tools/check-*.js` Node scripts (exit 0/1/2, single JSON verdict, `--self-check` negative fixtures); glyph PBFs decoded by a hand-rolled protobuf reader inside the check (no decode-package imports) |
| **Config file** | none — new npm script `check:viewer` added by the phase |
| **Quick run command** | `node tools/check-viewer.js` |
| **Full suite command** | `node tools/check-viewer.js && node tools/check-bake-extract.js --final-pin && npm run serve:contract && npm run check:capture` |
| **Estimated runtime** | ~15 seconds (loopback serve-fetch + static scans; no browser in this phase — pixel proof is Phase 18 GATE-03 by locked design) |

---

## Sampling Rate

- **After every task commit:** Run `node tools/check-viewer.js` (once it exists; before that, the task's own `<automated>` verify)
- **After every plan wave:** Run `node tools/check-viewer.js && node tools/check-bake-extract.js --final-pin && npm run serve:contract`
- **Before `/gsd-verify-work`:** Full suite green; fresh pin live + `--final-pin` PASS; capture 333/333
- **Max feedback latency:** 30 seconds

---

## Per-task Verification Map

Task IDs/plan/wave assignments are locked by the planner; requirement-level map from research:

| Requirement | Test Type | Automated Command | File Exists | Status |
|-------------|-----------|-------------------|-------------|--------|
| VIEW-01 page+vendor+glyphs+pin served, locked hex/expressions, attribution | serve-fetch + static assertions | `node tools/check-viewer.js` (`vendor-pins`, `serve-fetch`, `style-expressions`, `attribution`) | ❌ Wave 0 | ⬜ pending |
| VIEW-02 zero external refs; same-origin fetches; vendor SHA-pinned | string scan + serve-fetch + `--self-check` negatives (CDN/`key=`/contour injections must fail) | `node tools/check-viewer.js --self-check` + default run | ❌ Wave 0 | ⬜ pending |
| VIEW-03 ramp + source expressions, toggle wiring, `?mode=` sync, runtime legend counts | static assertions (pixel swap = Phase 18 GATE-03, recorded split) | `node tools/check-viewer.js` (`style-expressions`, `query-state`) | ❌ Wave 0 | ⬜ pending |
| VIEW-04 glyph PBF id set **equals** fresh-pin name codepoints + space | protobuf decode of shipped glyphs | `node tools/check-viewer.js` (`glyph-coverage`) | ❌ Wave 0 | ⬜ pending |
| VIEW-05 `/__viewer/` + `/__extract/` via existing `toolkit serve`, builds unaffected | serve-fetch + traversal probes + existing contract suite | `node tools/check-viewer.js` (`serve-fetch`) + `npm run serve:contract` | ❌ Wave 0 (serve branches) / ✅ contract | ⬜ pending |
| Bake prerequisite: fresh-pin parity vs `2026-12-06T101444Z__pbf` (counts identical, geometry/props equal except road `name`, old pin hash unchanged) | feature-tuple diff + existing suite | `node tools/check-viewer.js` (`fresh-pin-parity`) + `node tools/check-bake-extract.js --final-pin` | ❌ Wave 0 (parity check) / ✅ existing suite | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `toolkit/viewer/index.html` + `app.js` — VIEW-01..05 static surface (inline dark style, ramp/source expressions, toggle wiring, hash+query state)
- [ ] `toolkit/viewer/vendor/{maplibre-gl.mjs,maplibre-gl-worker.mjs,maplibre-gl.css,maplibre-gl-LICENSE.txt}` — vendored from `npm pack maplibre-gl@6.21.0`; SHA-256s recorded into the check
- [ ] `toolkit/lib/serve.js` prefix mounts `/__viewer/` + `/__extract/` with per-mount containment — VIEW-05 (UC-8 resolution)
- [ ] Fresh dated pin (names populated) + `active.json` flip + `14-artifact-scan.json` pointer refresh — bake prerequisite + VIEW-04 enumeration source (UC-9)
- [ ] `tools/build-glyph-subset.py` + generated `toolkit/viewer/glyphs/system-sans/*.pbf` (+ coverage record) — VIEW-04
- [ ] `tools/check-viewer.js` (+ `--self-check` fixtures) and `check:viewer` package.json script
- Framework install: none (Node builtins; Python host libs fontTools/Pillow/numpy verified present)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Glyphs actually render, toggle actually repaints, zero off-origin requests under network block | VIEW-02/03/04 (pixel leg) | Browser proof harness owned by Phase 18 gate (GATE-03) by locked recorded split | Phase 18 blocked-network browser smoke; Phase 15 static/serve assertions are the in-phase proof and must not claim pixel behaviour |

All other phase behaviors have automated verification via `tools/check-viewer.js`.

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 30s
- [ ] `nyquist_compliant: true` set in frontmatter (after Wave 0 lands)

**Approval:** pending
