---
phase: 20
slug: create-page-location-input
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-12-09
---

# Phase 20 — Validation Strategy

> Derived from REQUIREMENTS LOC-01..03 / PICK-01..04 and the reconciled v2.2 research (per-phase research skipped: milestone research covers this domain). House check script `tools/check-create-ui.js`; the create page itself is a static page served by toolkit serve.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | House `tools/check-create-ui.js` (`--self-check` negatives) + serve-fetch assertions |
| **Config file** | none |
| **Quick run command** | `node tools/check-create-ui.js` |
| **Full suite command** | `node tools/check-create-ui.js && node tools/check-create-ui.js --self-check && node tools/check-viewer.js && npm run check:capture` |
| **Estimated runtime** | ~20 s (static scans + loopback fetches; no browser) |

---

## Sampling Rate

- **After every task commit:** `node tools/check-create-ui.js`
- **After every plan wave:** `node tools/check-create-ui.js --self-check && node tools/check-viewer.js`
- **Before `/gsd-verify-work`:** full suite green; capture 333/333; viewer scan still scoped to its two files
- **Max feedback latency:** 60 s

---

## Per-task Verification Map

| Requirement | Test Type | Automated Command | File Exists | Status |
|-------------|-----------|-------------------|-------------|--------|
| LOC-01 search (policy, queue, cache, attribution) | static + integration | `node tools/check-create-ui.js` | ❌ Wave 0 | ⬜ pending |
| LOC-02 lat/lon mirrored pipeline | static | `node tools/check-create-ui.js` | ❌ Wave 0 | ⬜ pending |
| LOC-03 geocode() seam | static | `node tools/check-create-ui.js` | ❌ Wave 0 | ⬜ pending |
| PICK-01/04 rect drag + handles | static (interaction code assertions) | `node tools/check-create-ui.js` | ❌ Wave 0 | ⬜ pending |
| PICK-02 sizes/clamping/square consequence | unit (bbox math mirror) | `node tools/check-create-ui.js` | ❌ Wave 0 | ⬜ pending |
| PICK-03 blank surface (no basemap) | static scan | `node tools/check-create-ui.js` | ❌ Wave 0 | ⬜ pending |
| Network allowlist (exactly Nominatim + attribution) | string scan | `node tools/check-create-ui.js --self-check` (injected CDN/key/contour must be caught) | ❌ Wave 0 | ⬜ pending |
| bbox math mirror (lat/lon order, m/deg at pin latitude, max(W,H), clamp) | unit + negatives | `node tools/check-create-ui.js --self-check` | ❌ Wave 0 | ⬜ pending |
| Serve smoke (200 for page/js/vendor/glyphs) | integration | `node tools/check-create-ui.js` | ❌ Wave 0 | ⬜ pending |
| Viewer zero-network scope untouched | regression | `node tools/check-viewer.js` | ✅ existing | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `toolkit/viewer/create.html` + `create.js` (+ style)
- [ ] `tools/check-create-ui.js` with `--self-check` fixtures (CDN host, key=, contour token, swapped lat/lon, wrong m/deg, non-square span, out-of-envelope)
- [ ] `package.json` `check:create-ui` script

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Browser rendering, drag/resize feel, Nominatim live behaviour | LOC-01, PICK-01..04 | Browser-level proof is Phase 22 (recorded split) | Phase 22 gate row; Phase 20 asserts code/scan/serve |

All other phase behaviors have automated verification.

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 60s
- [ ] `nyquist_compliant: true` set in frontmatter (after Wave 0 lands)

**Approval:** pending
