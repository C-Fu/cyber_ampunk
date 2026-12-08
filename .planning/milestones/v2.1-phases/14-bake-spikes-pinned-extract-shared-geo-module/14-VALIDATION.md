---
phase: 14
slug: bake-spikes-pinned-extract-shared-geo-module
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-12-06
---

# Phase 14 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. Derived from `14-RESEARCH.md` §Validation Architecture (house `tools/check-*.js` pattern — standalone Node check scripts, exit 0/1/2 with JSON verdicts; no jest/vitest in repo).

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | House `tools/check-*.js` (Node builtins; manual asserts matching `tools/check-cli-contract.js` shape) |
| **Config file** | none — Wave 0 creates the two check scripts |
| **Quick run command** | `node tools/check-geo-module.js && node tools/check-bake-extract.js` |
| **Full suite command** | `node tools/check-geo-module.js --self-check && node tools/check-bake-extract.js && node tools/check-cli-contract.js` |
| **Estimated runtime** | ~10 seconds (checks are synthetic-fixture based and offline; live bake fetch runs once during execution, not in checks) |

---

## Sampling Rate

- **After every task commit:** Run `node tools/check-geo-module.js` (pure units, <5 s)
- **After every plan wave:** Run `node tools/check-geo-module.js --self-check && node tools/check-bake-extract.js`
- **Before `/gsd-verify-work`:** Full suite green + spike artifacts present (`14-artifact-scan.json`, `width-sim/widths.json`) + live bake pin written + `check:capture` pristine
- **Max feedback latency:** 10 seconds

---

## Per-task Verification Map

Task IDs/plan/wave assignments are locked by the planner; requirement-level map from research:

| Requirement | Test Type | Automated Command | File Exists | Status |
|-------------|-----------|-------------------|-------------|--------|
| GEO-01 round-trip <1 m | unit | `node tools/check-geo-module.js` | ❌ Wave 0 | ⬜ pending |
| GEO-02 quadrant anchors + mirrored fixtures detected | unit + negative | `node tools/check-geo-module.js --self-check` | ❌ Wave 0 | ⬜ pending |
| GEO-03 resolver junk table / suspect `render_height:5` / locked default | unit | `node tools/check-geo-module.js` | ❌ Wave 0 | ⬜ pending |
| GEO-04 `widths.js` ≡ sim-locked values, schema vocab | unit + artifact | `node tools/check-geo-module.js` + sim output assert | ❌ Wave 0 | ⬜ pending |
| GEO-05 validity fixtures (bowtie/winding/hole/multipolygon) | unit | `node tools/check-geo-module.js` | ❌ Wave 0 | ⬜ pending |
| BAKE-01 manifest fields, SHA recompute, `active.json`, no-overwrite | integration (offline `--redecode`) | `node tools/check-bake-extract.js` | ❌ Wave 0 | ⬜ pending |
| BAKE-02 dissolve/clip fixture + 4-detector scan + >1% → `pathTaken:'pbf'` | unit + fixture | `node tools/check-bake-extract.js` | ❌ Wave 0 | ⬜ pending |
| BAKE-03 census counts present + sums + COVERAGE.md rendered from counts | artifact assertion | `node tools/check-bake-extract.js` | ❌ Wave 0 | ⬜ pending |
| BAKE-04 ATTRIBUTION.md ODbL content + manifest match | artifact assertion | `node tools/check-bake-extract.js` | ❌ Wave 0 | ⬜ pending |
| BAKE-05 no fetch outside bake stage; offline `--redecode` reproduces `featuresSha256` | string scan + integration | `node tools/check-bake-extract.js` | ❌ Wave 0 | ⬜ pending |
| BAKE-02/GEO-05 fail-closed >2% dropped (no pin written); 0.5–2% warns | integration fixture | `node tools/check-bake-extract.js` | ❌ Wave 0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `tools/check-geo-module.js` — GEO-01..05 unit/anchor/resolver/validity/width-equality checks + `--self-check` mirrored/junk fixtures
- [ ] `tools/check-bake-extract.js` — BAKE-01..05 manifest/hash/census/fail-closed/offline assertions
- [ ] Tiny synthetic network-free fixtures: split-building two-tile set, bowtie/winding/hole ring set, >2%-dropped synthetic extract, junk-tag table
- [ ] `tools/simulate-width-solidity.js` + phase-dir `width-sim/` output (GEO-04 evidence deliverable)
- [ ] package.json scripts `check:geo`, `check:bake`; `check-cli-contract.js` still green with the new verb registered
- Framework install: none (Node builtins only)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Live tile fetch + decode smoke (12 tiles) succeeds and yields census-plausible counts | BAKE-01/02/03 (spike leg) | Network-dependent one-time spike; repeatable offline proof is `--redecode` | Run bake verb once against live OpenFreeMap during execution; record `14-artifact-scan.json` + census; confirm path decision (mvt vs pbf) recorded |

All other phase behaviors have automated verification via the two check scripts.

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 10s
- [ ] `nyquist_compliant: true` set in frontmatter (after Wave 0 lands)

**Approval:** pending
