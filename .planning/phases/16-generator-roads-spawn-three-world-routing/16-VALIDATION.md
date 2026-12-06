---
phase: 16
slug: generator-roads-spawn-three-world-routing
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-12-07
---

# Phase 16 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. Derived from `16-RESEARCH.md` §Validation Architecture (house Node check scripts exit 0/1/2 + `toolkit verify` CDP scenarios; no test runner).

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | House `tools/check-*.js` Node scripts (offline quick gate: new `tools/check-putrajaya-world.js`) + `toolkit verify` CDP scenarios (boot/walk/drive/select/direct-url) as the in-phase drive proof |
| **Config file** | none — `package.json` scripts (`check:capture`, `check:minimap-landmarks`, `verify:gate` existing; `check:putrajaya-world` added Wave 0) |
| **Quick run command** | `node tools/check-putrajaya-world.js` (offline, no Chrome, <30 s target) |
| **Full suite command** | `node tools/check-putrajaya-world.js && node tools/check-minimap-landmarks.js && node tools/check-capture.js && node toolkit/index.js verify builds/putrajaya_test --scenario select --direct-url && node toolkit/index.js verify builds/putrajaya_test --scenario drive --map-name putrajaya_test` |
| **Estimated runtime** | ~30 s quick (graph build + PNG sampling); CDP rows additional per scenario |

---

## Sampling Rate

- **After every task commit:** `node tools/check-putrajaya-world.js` (+ `node --check` on the spliced bundle inside the patch tool)
- **After every plan wave:** quick check + `serve-contract` + Ampang re-render hash equality
- **Before `/gsd-verify-work`:** full suite above green (CDP boot/walk/drive/select/title on putrajaya build; capture 333/333; minimap-landmark + geo checks)
- **Max feedback latency:** 30 seconds (quick gate)

---

## Per-task Verification Map

Task IDs/plan/wave assignments are locked by the planner; requirement-level map from research:

| Requirement | Test Type | Automated Command | File Exists | Status |
|-------------|-----------|-------------------|-------------|--------|
| GEN-01 verb `--center/--bbox/--out` (+`--from-pin`), no Putrajaya literals in core | integration | `node toolkit/index.js generate-world --center 2.934,101.681 --bbox 2400x2000 --out <tmp>` exit 0 + literal grep clean in core paths | ❌ Wave 0 | ⬜ pending |
| GEN-02 schema-valid + determinism re-run SHA-256 identical | unit | `node tools/check-putrajaya-world.js` (zod parse vs unchanged `map-schema.js`; re-run into tmp, hash compare) | ❌ Wave 0 | ⬜ pending |
| GEN-03 graph+paint: envelope/component, bridge solidity ≥99%, junction solidity, water non-solid, tunnel counts, square `texture.bounds` | unit (PNG decode + centreline sampling ≤2 m) | `node tools/check-putrajaya-world.js`; `--self-check` non-square-bounds mutation must FAIL | ❌ Wave 0 | ⬜ pending |
| GEN-04 spawn recompute == emitted (osm_id 23844459, pos ±5 m of [-337.84, 169.23], yaw ±0.02 of -0.3289), point-to-segment <0.5 m, heading dot >0.999, in largest component | unit | `node tools/check-putrajaya-world.js` | ❌ Wave 0 | ⬜ pending |
| GEN-08 Ampang byte-stability (hashes `81a9bb55…`/`12dd40ff…`/`819a4231…` + default re-render equality) | unit | `node tools/check-putrajaya-world.js && node tools/check-minimap-landmarks.js` | ❌ script / ✅ minimap check | ⬜ pending |
| ROUTE-01 shell pick → `?map=putrajaya_test` → one fetch `/maps/putrajaya_test/map.json` name=putrajaya_test; direct-URL boots built worlds | CDP integration + static shell assertions | `node toolkit/index.js verify builds/putrajaya_test --scenario select --map-name putrajaya_test` (+`--direct-url`); check-putrajaya-world shell section (exactly 3 cards in order, `WORLDS` literal == worlds.js, still img) | ❌ Wave 0 extensions | ⬜ pending |
| ROUTE-02 single-source allowlist (consumers import `worlds.js`; literal scan clean; document 200) | unit + integration | `node tools/check-putrajaya-world.js` (source scan) + `node toolkit/index.js serve-contract builds/putrajaya_test` | ❌ Wave 0 | ⬜ pending |
| ROUTE-03 capture pristine 333/333; splice round-trip byte-identical (tmp apply → `node --check` → revert → sha == pre-patch `7fd63c2c…`; capture bundle baseline `cf75b87b…`) | unit | `node tools/check-capture.js` + splice section of check-putrajaya-world | ❌ Wave 0 | ⬜ pending |

In-phase CDP proof (CONTEXT): `verify builds/putrajaya_test --scenario boot|walk|drive --map-name putrajaya_test` all PASS (drive = real spawn, HUD speed delta; bridge solidity via offline sampling + probe-pinned screenshot artifact). Ampang/metro regression minimum in-phase: title/select/direct-url/boot/drive rows on redeployed ampang + pristine metro + serve-contract + capture; full 11-row assembly is Phase 18.

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `toolkit/lib/worlds.js` — ROUTE-02 single source (consumers rewired same wave)
- [ ] `tools/patch-worlds.js` — ROUTE-01/03 splice tooling with `--bundle` test seam (anchor counted, `node --check`, `--check`/`--revert`, hashes)
- [ ] `toolkit/lib/generate-world.js` + verb registration — GEN-01..04 (exports `buildGraph`/`pickSpawn` for check reuse)
- [ ] `tools/generate-minimap.js` opts parameterisation (defaults legacy = Ampang byte-identical) — GEN-03/GEN-08
- [ ] `tools/check-putrajaya-world.js` (+ `--self-check` negatives: non-square bounds, wrong-name tree, spawn-off-road mutation)
- [ ] `tools/capture-putrajaya-still.js` — UI-SPEC still asset (game-camera capture post-boot → `/title/putrajaya_test-still.webp` 1280×720; solid-placeholder fallback recorded)
- [ ] Shell HTML third card (UI-SPEC values) + `tools/check-title-layout.js` extension (exactly-3-cards, zero-preload marks)
- [ ] `package.json` scripts: `check:putrajaya-world`; declare `sharp` devDep (research A3: measured present but undeclared)
- [ ] `verify.js`/`serve-contract.js` marker generalisations for the 3-card shell (required before CDP rows pass)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Third-card still image looks like the generated Putrajaya world (not placeholder) | ROUTE-01 (UI media) | Visual judgement; pixels not in Phase 16 automated tier | Executor captures still via game camera post-boot (`tools/capture-putrajaya-still.js`); maintainer eyeballs `title/putrajaya_test-still.webp` in the shell at verification. Placeholder fallback (`#0d131a` block) is recorded, never silently shipped as final |

All other phase behaviors have automated verification (offline check + CDP scenarios).

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 30s (quick gate)
- [ ] `nyquist_compliant: true` set in frontmatter (after Wave 0 lands)

**Approval:** pending
