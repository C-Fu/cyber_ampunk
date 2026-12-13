---
gsd_state_version: 1.0
milestone: v2.2
milestone_name: Creation Tool UI
status: completed
last_updated: "2026-12-13T13:49:28.186Z"
last_activity: 2026-12-13
progress:
  total_phases: 5
  completed_phases: 5
  total_plans: 21
  completed_plans: 21
  percent: 100
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-12-09)

**Core value:** Driving through a recognizable, cyberpunk-styled Ampang/KLCC map in the captured game build — the map must load and be playable in the existing game without rebuilding it; map/content changes stay data-driven (exceptions are guarded, revertible overlay-entry splices only: the D-16 train animator and the v2.1 world-routing splice; the capture stays byte-pristine).
**Current focus:** Milestone v2.2 complete (2026-12-13) - ready to plan the next milestone

## Current Position

Phase: 23
Plan: Not started
Status: Milestone complete
Last activity: 2026-12-13

## Performance Metrics

**Velocity:**

- Total plans completed: 36
- Total phases completed: 13 / 13 shipped (Phases 1–13); v2.1 adds Phases 14–18
- Phase 23 P02: 6 min, 3 tasks, 1 file (`23-CERTIFICATION.md`) — decision `fix`, PROOF-03 stays open
- Phase 23 P03: ~1 h 29 min, 5 tasks (2 checkpoints), 4 code files + 3 docs — second record FAIL (`bridge-drive`), developer chose `fix` again; PROOF-03 stays open
- Phase 23 P06: 1 h 39 min, 6 tasks (2 checkpoints), 8 files (4 source + 4 docs) — fourth fix cycle produced no record (standalone run 1 FAIL); developer certified the accepted flake; PROOF-03 closed (23-04/23-05 halted without summaries, superseded inputs)

**By Milestone:**

| Milestone | Phases | Plans | Status |
|---|---|---|---|
| v1.0 | 1–6 | 21 | Complete |
| v1.1 | 7–9 | — | Complete |
| v2.0 | 10–13 | 18 (4 + 4 + 5 + 5) | Complete (shipped 2026-12-06; audit passed 30/30 on re-audit) |
| v2.1 | 14–18 | 26 | Complete (shipped 2026-12-08) |
| v2.2 | 19–22 | 0 (TBD) | Roadmap created 2026-12-09 — 19/19 requirement IDs mapped |

**v2.0 Phase Tracker:**

| Phase | Requirements | Status |
|---|---|---|
| 10 — Boot Foundation | BOOT-01/02/03/06, BRAND-01/02/03 | Complete (verified) |
| 11 — Boot Verification Contract | BOOT-04/05, VER-01/02/05 | Complete (verified 10/10) — gate `npm run verify:gate` |
| 12 — forma Adoption & Landmark Kit | TOOL-01..04, LANDMARK-01..06, VER-06 | Complete (verified 10/10) — `12-VERIFICATION.md` |
| 13 — Density Polish, Motion & Budget Verification | DENSITY-01..05, VER-03/04 | Executed (gaps_found) — `13-VERIFICATION.md`; gate 11/11 PASS |

**v2.1 Phase Tracker:**

| Phase | Requirements | Status |
|---|---|---|
| 14 — Bake Spikes, Pinned Extract & Shared Geo Module | BAKE-01..05, GEO-01..05 | Not started (roadmap created) |
| 15 — Offline MapLibre Viewer | VIEW-01..05 | Not started |
| 16 — Generator Roads, Spawn & Three-World Routing | GEN-01..04, GEN-08, ROUTE-01..03 | Not started |
| 17 — Building Fillers & Parameterization Proof | GEN-05, GEN-06, GEN-07 | Not started |
| 18 — Three-World Gate & Perf Proof | GATE-01..07 | Complete (shipped 2026-12-08) |

**v2.2 Phase Tracker:**

| Phase | Requirements | Status |
|---|---|---|
| 19 — Job Server Foundation & Creation Root | JOBS-01..04 | Not started (roadmap created) |
| 20 — Create Page & Location Input | LOC-01..03, PICK-01..04 | Not started (parallelizable with 19) |
| 21 — Handoff & Deploy | RESULT-01..04 | Not started |
| 22 — E2E Proof & Gate Integration | PROOF-01..04 | Not started |

## Accumulated Context

### Key Decisions Realized

- Author new map data + assets instead of patching the bundle (data/asset-driven mods only).
- Tooling shape: MCP server as thin wrapper over CLI core; zod as single schema source.
- Serve-time router for dual-map gameplay without modifying frontend bundle code (v1.0) — **v2.0 supersedes the stateful `activeMap` global**: the router is stateless and path-only (Phase 10).
- Procedural minimap and landuse regeneration via zero-dependency PNG encoder.
- **Verification is a contract, not a probe (Phase 11):** every scenario is a named marker set (`title`, `select`, `select --direct-url`, `boot`/`walk`/`drive`, serve contract); each marker has a negative self-check that proves it can fail (`npm run verify:gate:selftest`), and one command (`npm run verify:gate`) runs the whole two-world matrix and exits non-zero on any regression.
- **Certification is the developer's, never the executor's (Phase 23, 2026-12-13):** the official gate record (FAIL: `putrajaya_test/select`, `putrajaya_test/direct-url` red; `ampang/perf` BLOCKED-ENV; bridge-drive PASS) was decided **option-b (harness fix)**. PROOF-03 stays open until a harness fix and a re-certified full-matrix run; the record is never re-run until green and nothing was weakened.
- **Second record, second fix decision (Phase 23, 2026-12-13):** after the bounded-evidence hardening (negative fixture proves a retry cannot force a pass) the two target rows were green under full-matrix load in `gate-after-fix.json`, but `putrajaya_test/bridge-drive` went red; the developer chose **fix** again. PROOF-03 stays open; no threshold, dwell band, marker or perf ceiling was weakened and the new record is never re-run until green.
- **Accepted-flake certification (Phase 23, 2026-12-13):** after the fourth fix cycle produced no record (standalone FAIL on `bridgeCrossed`), the developer accepted the bridge-drive flake in writing; `gate-after-fix.json` (`BCED4C18…0B5F`) is certified as recorded and **PROOF-03 is closed**. The record keeps its red bridge-drive row (accepted, not green); the Intel-Gen9 perf leg stays BLOCKED-ENV with its exact command; nothing was weakened.

### Locked Decisions (v2.0 — do not re-open)

- **Boot:** one-document import-once boot (static shell + `history.replaceState('?map=<w>&nointro')` + single `import()`); no literal zero-navigation runtime map swap.
- **Serve:** `toolkit serve` is a stateless static server (request-path only — no `/__map/`, no `activeMap`); the world is chosen client-side (`?map=` at bundle module-eval → the bundle requests `/maps/<world>/…`); `toolkit deploy --map` validates both route trees and records the build default (RESEARCH deviation from the literal rename in D-11(b)).
- **Content identity:** metro keeps its real captured content; `tools/generate-map.js` writes `maps/ampang/` only and never touches `maps/metro/`. Metro is verified only against a **pristine capture build** (`deploy --pristine` → `builds/metro`), never against `builds/ampang/maps/metro`.
- **Naming:** AMPUNK is display-only; internal world id stays `ampang` everywhere (`?map=ampang`, `/maps/ampang/`, data files, tests).
- **Authoring:** forma (`forma-3d`) replaces Blender; every export passes rename → `_MATID` → LOD → meshopt/quantization → `lintglb` → merge before it enters the kit.
- **Kit node contract (Phase 12):** each kit node ships exactly ONE primitive (the engine instancer reads `assets[J].geometries[0]`); forma exports one primitive per material, so a landmark is authored as one named part per kit row (`S_main`/`S_ice`/`S_warm`/`S_red`/`S_name`/`S_legend`), each `| mat("kit_row", color=…)`. `_MATID` is a VEC4 (`x` = row; `y..w` = 0). Row triangles are exact per part, with `STATION_BANDS` only as the unmatted fallback (D-10).
- **Signage:** station names are a RIGID stroke font (`tools/landmarks/glyphs.js`, generated by `builds/gen-glyphs.js` + `builds/glyph-body.js`), not `text3d`; names use sign row 15 (kind-2 cyan neon; Phase 13 gap closure moved them off row 51 kind-5, whose cores blew to near-white inside one continuous halo field at framed stands) and the legend row 46 (kind 5, `Blue_Neon`) — row 3's window shader smears letters. Diagonals are a stair of boxes, never their axis-aligned bbox.
- **Landmark identity (D-10, D-12):** every landmark is `twr_`-prefixed and resolves identically in the GLB node, `kit.json towers[].lods[].node`, `map.json landmarks.assets` and `kit.json towers[].name`, with ground contact. Map stride is 6 `[assetIdx, x, yOff, z, rotY, scale]` (D-11; rotation at +4, scale at +5 — corrected 2026-12-05, ORCH-01) — the schema comment was corrected to match `Dd`.
- **License boundary (D-13/D-14):** `forma-3d` is GPL-3.0-or-later, dev-only, always spawned, never imported; `gltf-validator` is optional and reports `skipped (not installed)`.

### Locked Decisions (v2.1 — do not re-open; from research `SUMMARY.md` reconciliations)

- **Bake source:** OpenFreeMap z14 MVT primary with mandatory stitch safeguards (dissolve per `osm_id`, clip only after stitching, boundary-artifact scan vs pre-recorded tolerance); Geofabrik PBF/osmium fallback emits the identical normalized schema on trigger — bake verb's fetch leg only changes. Re-bake = new dated pin, never silent overwrite.
- **One geo module:** single lng/lat→game transform (`x = +east`, `z = −north`, 1 unit = 1 m) with anchor fixtures + round-trip <1 m; one height resolver shared by viewer and generator (default/clamp locked from the Phase-14 census, `height_source` per building); highway-class width table locked by landuse-solidity simulation, never PPJ reserve widths.
- **Roads have no ribbon geometry:** `map.roads` graph + same centrelines painted into landuse with junction discs; bridge paint wins over the water carve; tunnels dropped-and-counted; `texture.bounds` square (one span drives both axes).
- **Buildings:** stride-7 fillers default (rectangle decomposition + clearance checker); merged prisms only via the recorded Phase-17 budget spike passing loader/triangle/draw-call/collider probes; bucketed instancing and per-building kit assets are not planned paths; no wholesale kit change (shared-kit singleton renumbers Ampang placements).
- **Routing (Shape B, user-selected):** one title shell, three worlds via guarded overlay `Rm` splice (`tools/patch-worlds.js`, anchor counted, `node --check`, `--check`/`--revert`); Shape A per-world builds rejected; pristine `builds/metro` not promised `putrajaya_test`; world allowlist single-sourced across serve/serve-contract/deploy/verify/shell. The Phase-16 opening spike measures the actual `Rm` string (research files disagreed) before any splice commitment.
- **Offline discipline:** viewer and generator consume only the pinned extract (no live tiles, hosted styles, keys, or CDN); viewer source is GeoJSON in v2.1; `captures/live/` byte-pristine (333/333) throughout.
- **Roadmap structure:** research's 4-phase spine adopted with the generator phase split into Phase 16 (roads/spawn/routing) and Phase 17 (buildings) — roads-first proves the boot chain before building fidelity; gate fixtures designed alongside markers in 16/17, proven in Phase 18.

### Open Risks / Flags

- **Phase 12 research flag — RESOLVED:** forma→kit rename/`_MATID`/LOD emission proved out in `12-01`/`12-03`. The sharp edge was the one-primitive-per-node rule (five primitives → `TypeError: … reading 'boundingBox'` → "LINK FAILED"), now locked as the kit node contract above.
- **`?nointro` side effects — CLOSED (Phase 10 spike, 10-03-SUMMARY):** boot probe observed `introMounted:false` (bundle `tie()` intro never mounts), `shellStillMounted:false` (static shell removed after handoff), `hudSignals:true` (`km/h` present), `storyOpened:false` (no `INCOMING MESSAGE` / `LET'S RIDE` — the reveal-only branch does not re-trigger the briefing). HUD fully revealed; no story-skip fallback needed.
- **Audio on first boot — CLOSED (D-09, Phase 10 spike):** `AudioContext` states `["running"]` with one engine instance at boot and after drive (`audioRunning:true` marker satisfied); the click → `replaceState` → `import()` gesture chain works. Residual: audibility is a human listen, not a machine fact. Phase 11 adds a machine side: `audioNodesCreated` (engine worklet + buffer sources actually constructed).
- **Metro content identity — CLOSED (Phase 11, D-17 resolution):** `builds/metro` is a **pristine capture build** (`deploy --pristine --from captures/live`), and metro is verified against it with `--map-name metro` (path `/maps/metro/map.json`, body `name:"metro"`, walk + drive PASS). `builds/ampang/maps/metro` keeps Ampang data and is never the metro target — `verify builds/ampang --map-name metro` correctly FAILs and names the divergence. The pristine capture bundle carries one broken hand-splice of the Ampang patch (`})();` injected inside the sigil list); `deploy --pristine` repairs exactly that splice at build time (recorded in `mod-manifest.json.bundleRepairs`) and leaves `captures/live` byte-pristine.
- **Import-once edge cases — CLOSED:** `history.replaceState('?map=<w>&nointro')` runs synchronously in the click task before the injected module import; `pickUrl` is `?map=<w>&nointro` and exactly one bundle request + one `map.json` fetch were observed in every run. The `select` gate proves it can fail (a second, cache-busted bundle import turns `singleBundleRequest` false).
- **Density budget ceiling:** Phase 13 must set an explicit draw-call/frame-time ceiling that fails the phase if exceeded.
- **v2.1 bake fidelity (Phase 14 spike IS the research):** exact-bbox feature counts/heights do not exist yet (live counts were blocked during research); MVT boundary-artifact rate is unknown until the real fetch — the scan sets the tolerance and the PBF fallback trigger before bulk generation. If >~70% of heights hit the resolver fallback, the fallback-dominant skyline must be declared honestly, not buried.
- **v2.1 routing discrepancy (Phase 16 opening spike):** research files disagreed on the shipped overlay `Rm` string (frozen `const Rm="/maps/metro/"` vs existing ampang/metro ternary from `patch-dual-buttons.js`); measure on disk + confirm serve-400 behaviour for `?map=putrajaya_test` before locking generator design. Anchor drift on any future bundle rebuild is guarded by `--check`.
- **v2.1 building-shape uncertainty (Phase 17 opening spike):** rectangle-decomposition coverage, rect-on-road clearance violations, and chase-cam visual gate decide fillers-vs-prism; thresholds recorded from measured numbers, not pre-set. Filler counts must also fit both schema-2 perf ceilings (Phase 18 re-proves, never weakens).
- **v2.1 MapLibre vendoring:** pinned dist files + licence notice; `setWorkerUrl()` wiring verified in Phase 15 (v5.24.1 documented fallback if a v6 API surprise appears).

## Session Continuity

### Phase 23 execution (2026-12-13)

23-01 executed. Baseline recorded and committed first (`3e13182`): pointer `f7e1cf74…abe301`, capture 333/333, ceiling `c40afac`, `BRIDGE_MIN_SPAN` 0.8, 8 m band ×2. Then ONE official full-matrix run (idle machine confirmed; exit 1, wall 1,096,080 ms) into `builds/verify-artifacts/phase23/gate.json` (sha256 `3C6B514E…7669`), evidence doc `23-GATE-EVIDENCE.md` committed (`b8bdcf1`). Verdict **FAIL**: gating failures `putrajaya_test/select` [`audioRunning`, `audioNodesCreated`, `screenshotsOk`] and `putrajaya_test/direct-url` [`screenshotsOk`]; `putrajaya_test/bridge-drive` **PASS** this run; `ampang/perf` BLOCKED-ENV (machine state — control row also failed; Intel-Gen9 command carried). Protected baselines re-checked unchanged. **Never re-run.** PROOF-03 stays open: 23-02 makes the developer's certification decision (certify as recorded / harness fix / one documented re-run).

23-02 executed (2026-12-13): the developer answered **option-b ("Authorize a harness fix")** at the blocking checkpoint. `23-CERTIFICATION.md` records the decision, date, verbatim answer, the gate sha256 `3C6B514E…7669`, the FAIL summary, bridge-drive PASS, the BLOCKED-ENV row and the no-weakening line, plus `## Next action` (failing rows `putrajaya_test/select` + `putrajaya_test/direct-url`; start from `22-04B-NOTE.md` + `22-GATE-EVIDENCE.md` §10). `REQUIREMENTS.md` and `22-GATE-EVIDENCE.md` were deliberately NOT touched; PROOF-03 stays `[ ]`. Integrity re-check unchanged (pointer/capture/ceiling); committed `e06fb57`. No matrix run in this plan.

23-03 executed (2026-12-13): harness hardening for the two red rows. `toolkit/lib/evidence-policy.js` (pure retry policy over the gate's own frame predicate and the exact audio conjunction) is wired into `verify.js` as `captureEvidenceFrame` / `pollAudioEvidence` (bounds recorded in the probe; exhaustion never sets a marker); `tools/check-verify-hardening.js --self-check` proves 11 cases including always-blank and never-created audio still FAIL, and the additive `check/verify-hardening` row PASSed. The developer confirmed idle at the blocking checkpoint. Two standalone diagnostics PASSed (select 22,570 ms / 293,209 B; direct-url 16,671 ms / 293,578 B), then ONE full-matrix run into `gate-after-fix.json` (sha256 `BCED4C18…0B5F`, 43 rows, 895,472 ms, exit 1): select + direct-url PASS, `putrajaya_test/bridge-drive` FAIL [`bridgeCrossed`], `ampang/perf` BLOCKED-ENV. `gate.json` stays byte-unchanged (`3C6B514E…7669`). At the re-certification checkpoint the developer chose **fix** ("Authorize another harness fix"); `23-CERTIFICATION.md` has the append-only section bound to the prior one by sha256 `619715da…8476`. PROOF-03 stays open; REQUIREMENTS.md and 22-GATE-EVIDENCE.md untouched. Commits `e797548`, `d13ac29`, `985b91d`.

23-04 / 23-05 / 23-06 (2026-12-13): three further fix cycles on the bridge-drive row, all aimed at the APPROACH (never at a threshold). 23-04 hardened the entry gate (settled-entry streak + divergence cap) and 23-05 slowed the approach and pursued the deck axis; both halted at a standalone failure WITHOUT summaries (their commits `abe4c9f`/`406b095`/`6f79943` and `e1c1a83`/`30a436a` are inputs, not completed predecessors). 23-06 extended the offline replay (the feasible-start sweep shows 0.55 m of earlier lateral convergence makes a start at 40905 feasible with projected span 0.8705), added the pure `bridgeRouteAimFraction` (0.08 while more than half the 8 m band off axis, else 0.2) wired into the route-phase target, and proved it with mutants (span-invariance + the unchanged whole-file no-restart proof). Its standalone run 1 FAILed [`bridgeCrossed`] (205,718 ms, span 0, align 7/12, last lateral 8.64 m) so no run 2/3 and no matrix run followed. At the blocking fallback checkpoint the developer chose **certify** ("Accept the flake"): `23-CERTIFICATION.md` has the append-only section bound to `gate-after-fix.json` (`BCED4C18…0B5F`) and the prior state (`5200cf7b…8361`); `22-GATE-EVIDENCE.md` carries the Phase 23 addendum and `REQUIREMENTS.md` marks PROOF-03 complete. Commits `ef33e5c`, `1739c95`, `6ab5373`.

### Milestone v2.2 start (2026-12-09)

Roadmap created for v2.2 "Creation Tool UI": Phases 19–22 (numbering continues from v2.1's Phase 18, no reset), 19/19 enumerated requirement IDs mapped exactly once (19: JOBS ×4; 20: LOC ×3 + PICK ×4; 21: RESULT ×4; 22: PROOF ×4). Research's four-phase spine adopted unchanged; Phases 19–20 are parallelizable (disjoint file sets). Locked: Putrajaya pin pointer and gate hashes untouched (creation root, `?pin=`, `builds/creation` reusing world id `putrajaya_test`), jobs off by default (`--jobs`, loopback-only), no fourth world id. Next: `/gsd-plan-phase 19`.

### Milestone v2.1 start (2026-12-06)

Roadmap created for v2.1 "Putrajaya Test World": Phases 14–18 (numbering continues from v2.0's Phase 13, no reset), 33/33 requirements mapped exactly once (14: BAKE+GEO ×10, 15: VIEW ×5, 16: GEN roads/spawn/rasteriser + ROUTE ×8, 17: GEN buildings ×3, 18: GATE ×7). Research's 4-phase spine adopted with the generator phase split into roads/routing (16) and buildings (17); locked reconciliations recorded in `.planning/ROADMAP.md` and above. Next: `/gsd-plan-phase 14`.

### Last Session Summary

Executed and verified Phase 12 (5 plans): `forma-3d@0.4.2` as an exact devDependency with a global MCP registration and a contract fixture, the `forma-build` toolkit verb (strict eval → normalize → `lintglb` → optional `gltf-validator`, one JSON object, nothing written unless every stage passes), the merge contract (rename + `_MATID` + LOD + meshopt accepted by `merge-into-kit` by entry name), the nine `twr_` landmarks (KLCC twins, KL Tower, Saloma Link, Ampang Point, three LRT stations, Batu Caves) registered in `kit.json`/`map.json`, and LRT station signage drawn with a generated rigid stroke font (CEMPAKA / CAHAYA / PANDAN INDAH + CPK/CHY/PIN codes and cyan service legends), judged legible from the game's own camera. Gates: `node tools/run-verify-gate.js` 10/10 PASS (ampang + pristine metro), `npm run check:landmarks` 9/9 with ground contact, `check:landmark-pack`, `check:minimap-landmarks` (9/9 dots, derived bounds/landuse), `check:map-bounds`, `npm run check:lrt`, `npm run check:requirements-12`, and `check:capture` unmutated (333/333).

**Phase 13 gap closure (2026-12-06, units 13-06):** all fixable VER-03 feature misses and the VER-04 LED-motion half now PASS — KL north-elevated pose + edge silhouette, Batu green on kind-2 row 18 (row 48 blew white), Saloma low stand + peak-targeted motion pair (8.33%), Ampang cornice rings incl. LOD1 on row 15 (bands 4), station names on row 15 with gap-5 thin strokes (9/9/11 letters). Capture gained settle + actual-pose recording (TSL tearing / region mismatch). Remaining honest fails: train motion `train_static` (D-12 accepted-unmet) and the perf row `insufficient:` (adapter flipped back to NVIDIA vs the Intel-recorded ceiling; not re-baselined) — final gate 10/11, capture unmutated. See `13-GAP-CLOSURE.md` + addendum in `13-VERIFICATION.md`. **Per-adapter perf follow-up (same day):** ceiling is now schema 2 per-adapter (intel\|gen-9\| + nvidia\|ampere\| entries, loader selects by run GPU key, recorder upserts) — perf self-check 8/8, final gate **11/11 PASS on NVIDIA**; sole remaining unmet row is the D-12 train clause.

### Next Steps

1. `/gsd-plan-phase 19` — Job Server Foundation & Creation Root (v2.2 first phase). The `/__jobs` insertion point, validation rules and job mechanics are fully specified in `.planning/research/ARCHITECTURE.md` §3–4 and `PITFALLS.md` (P2); no research-phase needed. Phase 20 (create page) can run in parallel.
2. `/gsd-plan-phase 20` afterwards (or in parallel) — Create Page & Location Input; the blank-canvas UX is a discuss-phase design question.

## Deferred Items

| Milestone close | Item | Disposition |
|---|---|---|
| v2.2 | Phase 22 verification gap (22-VERIFICATION.md gaps_found) - its only gap PROOF-03 was reassigned to Phase 23 and closed there by the certified accepted bridge-drive flake | acknowledged 2026-12-13 |
| v2.2 | Phase 18 verification gap (18-VERIFICATION.md human_needed, archived v2.1) | acknowledged 2026-12-13 (carried) |
| v2.2 | Phase 17 deferred item: check-putrajaya-world decisionRecord vs the BLOCKED-ENV addendum (archived v2.1) | acknowledged 2026-12-13 (carried) |
