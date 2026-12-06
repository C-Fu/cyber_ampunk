# Phase 13: Density Polish, Motion & Budget Verification - Context

**Gathered:** 2026-12-04
**Status:** Ready for planning
**Discuss mode:** interactive (2 batches × 4 + 3 questions, 7 areas answered by the user)

<domain>
## Phase Boundary

The deliverable: the Ampang district reads as a **dense cyberpunk KL streetscape** — layered instanced neon signage/billboards, building variation via palette/placement, detailed LRT stations with **moving trains**, and street props/ambience — **measured against the captured metro build** and proven by landmark + motion screenshots, with an **explicit budget ceiling that fails the phase** if exceeded. Drive verification still passes with the detail present.

Out of scope: landmark authoring (Phase 12), the rain shader (deferred by DENSITY-04), boot contract (Phase 10/11).

</domain>

<decisions>
## Implementation Decisions

### Budget ceiling (DENSITY-05, VER-03/04 support)
- **D-01:** The ceiling is **relative to the captured baseline**, not a guessed absolute. Measure `builds/metro` (pristine capture) first: draw calls and frame pacing over a fixed scripted drive window. The ceiling is derived from it, e.g. **draw calls ≤ captured + 15%**, **p95 frame time ≤ captured p95 + 10%**. Both numbers are recorded in the phase artifacts; exceeding either **fails the phase**. Percentages are set at plan time from the measured baseline (planner may adjust only with recorded justification).
- **D-02:** Measurement lives in a new **`toolkit verify --scenario perf`** scenario (CDP-driven): scripted drive, draw-call count from the renderer's info, frame pacing from WebGPU timestamp queries or `requestAnimationFrame` deltas over a fixed window (≥30 s), written as a JSON artifact. Runs on **both** `builds/ampang` and `builds/metro` so the comparison is direct.

### Density content (DENSITY-01/02/04)
- **D-03:** **Everything enters through the generator as seed-deterministic data** consumed by the existing **city-kit instancing path**: more neon signs/billboards along the corridor, richer street props (trees, furniture, cable clutter, puddles). No per-mesh additions to the bundle/overlay. No hand-patched JSON.
- **D-04:** **Building variation** = palette/material assignment + height/width/roof-type jitter + placement per generator cell, drawn from a **small pool of existing kit variants**. No new unique building geometry in this phase.
- **D-05:** **Ambience** = generator props plus audio emitter hints picked up by the existing city ambience path. **Rain shader is explicitly deferred** (DENSITY-04).

### Station detail & motion (DENSITY-03)
- **D-06:** Platform, canopy and stairs are **forma-authored static pieces** merged into each of the three stations (instanced across stations, reusing Phase 12's forma → normalizer → merge pipeline). **Trains are instanced cars animated along the elevated corridor spline** with a deterministic timetable.
- **D-07:** **VER-04 proof is automated**: two frames from the same fixed camera at t and t+~2 s, **pixel-diffed** — the train must move more than a threshold number of pixels along the corridor and the Saloma LED must show a frame difference. Images kept as artifacts in `builds/verify-artifacts/`. A diff below threshold = FAIL.
- **D-08:** **VER-03 proof**: a per-landmark in-world screenshot (each of the five landmarks, plus the three stations) captured by the same harness, committed as artifacts, with a manifest naming each landmark.

### Claude's Discretion
- Exact ceiling percentages within "derived from measurement", sign/billboard density counts, prop density per cell, train count/speed/headway, camera poses for the fixed shots, pixel-diff thresholds, whether perf runs headless or headed (must be consistent between the two builds), and the instancing batch strategy.

### Amendments (post-discuss, user-confirmed 2026-12-04)
- **D-09 (seeded traffic):** the district also gets **extra ambient traffic density** — additional NPC cars/instances drawn from the generator seed and moved by the existing fleet/NPC path. Instances only, no new vehicle geometry. This is additive to DENSITY-01/02/04 and rides the same generator-data path (D-03), so it counts against the same budget ceiling (D-01).
- **D-10 (trees — verified absent):** the user asked for **willow-oak** street trees. **Verified in-repo this session: the capture has no tree asset of any name** — `captures/live/` has no file matching `*tree*`, `kit.json` has no `willow|oak` entry (its props are `trash_cart`, `dumpster`, `barrel`, `bag`, `crate`, …), and the bundle's 58 `tree` hits are substrings of unrelated words (`sprite`, `street`, `Cookies`) with no tree model reference. Therefore:
  - D-10a: **do not invent or import a tree mesh.** Record `insufficient asset` and author the tree as a **generator-authored instanced prop** only if the planner can prove it meets the budget ceiling (D-01) with a low-poly canopy — that is the explicit fallback, flagged as new geometry.
  - D-10b: if even that is not viable, ship the tree slot with **no trees** plus a documented gap in `13-VERIFICATION.md`, and surface it to the user. Do not substitute an unrelated captured prop and call it a tree.
- **D-11 (font rendering):** any new in-world text (station names beyond Phase 12's boards, signage) must render through the game's **existing font/text pipeline** — recorded as a constraint, not a new system. Phase 12's `text3d` boards are the precedent. If a needed glyph/atlas is absent, record it and fail closed rather than shipping unreadable placeholders.

### Amendments (post-planning decisions, user-confirmed 2026-12-05)
- **D-12 (trains — accept static; amends D-06/D-07):** Research proved there is **no stateless data path that animates a new instance** in the captured build (`Dd.setInstanceTransform` is called only by knockable-prop physics; the traffic fleet count/seed/model are code/settings; no spline/timetable/animation channel exists in `map.json`). Accepted: **static 4-car consists standing at each platform; no bundle patch.** DENSITY-03's motion clause and VER-04's train half are recorded **unmet/partial** (`train_static`), never re-thresholded. This supersedes the UI-SPEC's moving-train contract.
- **D-13 (NPC traffic & audio — record and defer; amends D-09/D-05):** extra NPC cars (count is `Se.trafficCars`, a quality setting) and audio-emitter hints (no such `map.json` field; `ambientCount` is the smoke system) have **no data path**. Record measured traffic density in both builds, emit nothing for audio, and defer both to the backlog. Do not invent instances or fields.
- **D-14 (Saloma LED — engine-native breath; amends D-07/UI-SPEC motion contract):** the authored 2.5 s five-step cycle is not reachable from data (rows 46/47 are constant `kind 5`). Accepted: recolour the canopy to `kind 2` rows so it carries visible cyan/magenta colour plus the engine's own breath (period ≈6.73 s for this instance, ±12%). The VER-04 control pair sits **one measured period apart**; the 2.5 s pair is informational only. If the breath cannot be measured above the calibrated ambient control, stop and report — do not shrink thresholds.
- **D-15 (perf gate — default-in; clarifies D-01/D-02):** the two-world gate is **11 rows** including `ampang/perf` against the committed ceiling; a different GPU / missing ceiling / short window is `insufficient:` and **fails the row** (never PASS). `--skip-perf` is a diagnostics-only opt-out: verdict `PARTIAL`, never a gate result. Re-baselining on a new GPU is an explicit, recorded action — never delete the row.
- **D-16 (trains — bundle animator; supersedes D-12, user-authorized 2026-12-06):** the user explicitly authorized revisiting D-12's no-bundle-patch constraint ("train motion means revisiting the D-12 no-bundle-patch constraint"). D-12's static-consist acceptance is replaced by a minimal guarded splice in the deployed overlay bundle (`mods/ampang/overlay/assets/index-BF0aHqAk.js` only, after the unique `a.add(A.root,g.root);` anchor) that animates the 6 `twr_lrt_train` instances via the towers layer's `setInstanceTransform` at 14 km/h; `?notrains` is the kill switch and `tools/patch-train-animator.js --revert` restores the bundle byte-for-byte. **Known limitation:** colliders remain at the static placement positions (no dynamic colliders for moving consists — player collision uses the placement boxes). Detail: `13-TRAIN-ANIMATOR.md`.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Requirements & roadmap
- `.planning/REQUIREMENTS.md` §Density (DENSITY-01..05), §Verification (VER-03, VER-04)
- `.planning/ROADMAP.md` §Phase 13 — success criteria 1–4, "UI hint: yes"
- `.planning/STATE.md`

### Upstream phases
- `.planning/phases/12-forma-adoption-landmark-kit/` — 12-CONTEXT.md (D-11 stride 6, D-12 `twr_` names), 12-RESEARCH.md, summaries + 12-VERIFICATION.md (the forma pipeline + landmark registrations this phase builds on)
- `.planning/phases/11-boot-verification-contract/11-VERIFICATION.md` + `11-REVIEW-FIX.md` — the verify harness and gate patterns to extend (`run-verify-gate.js`, `inspect-verdict.js`)
- `.planning/phases/10-boot-foundation-stateless-serve-import-once-title/10-RESEARCH.md`

### Code
- `tools/generate-map.js`, `tools/generate-minimap.js` — generator tables, seed, road graph, kit/map emission
- `.planning/codebase/ARCHITECTURE.md` — city-kit instancing conventions
- `toolkit/lib/verify.js`, `tools/run-verify-gate.js`, `tools/inspect-verdict.js` — harness to extend with `perf`
- `toolkit/lib/deploy.js` — build/deploy for both worlds
- The captured bundle's draw-call/material conventions (grep the bundle for renderer info usage) — the baseline reference

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- City kit already instantiates from generator data (`kit.glb` + `kit.json`), so dense signage/props ride the same path.
- Phase 12's forma → normalizer → merge pipeline can author station statics.
- `run-verify-gate.js` + `inspect-verdict.js` give the exit-code-follows-verdict pattern for the new perf gate.

### Established Patterns
- Generator output committed deterministically from the seed.
- Verify verdicts are JSON artifacts; screenshots under `builds/verify-artifacts/`.
- `captures/live/` is read-only and byte-checked.

### Integration Points
- Generator data tables, city-kit instancing, LRT corridor spline, verify harness, gate matrix, docs.

</code_context>

<specifics>
## Specific Ideas

- The perf scenario should print a compact comparison table (`build/captured/ratio/verdict`) so a regression is readable at a glance.
- Fixed camera shots for VER-03/VER-04 should be catalogued in a small `tools/shots.js` list so landmarks and motion use the same poses every run.
- The ceiling artifact should record the browser/GPU it was measured on — frame pacing is machine-dependent, and the gate must refuse to compare across different GPUs (fail closed with `insufficient`).

</specifics>

<deferred>
## Deferred Ideas

- Rain shader — explicitly deferred by DENSITY-04.
- New unique building variants — not this phase.
- Continuous CI wiring — milestone close.

</deferred>

---

*Phase: 13-density-polish-motion-budget-verification*
*Context gathered: 2026-12-04*
