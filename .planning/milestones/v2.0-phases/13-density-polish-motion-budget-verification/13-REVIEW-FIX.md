---
phase: 13
fixed_at: "2026-12-06T00:00:00Z"
review_path: .planning/phases/13-density-polish-motion-budget-verification/13-REVIEW.md (+ 13-UI-REVIEW.md)
iteration: 1
findings_in_scope: 20
fixed: 19
skipped: 1
status: partial
---

# Phase 13: Code Review Fix Report

**Fixed at:** 2026-12-06
**Source review:** 13-REVIEW.md (5 Critical / 10 Warning / 3 Info) + 13-UI-REVIEW.md (2 BLOCKERs)
**Iteration:** 1
**Verification ran in:** main checkout (no worktree, per spawn instruction — work directly on master)
**Adapter for final gate:** nvidia|ampere| (headless Chrome, this session)

**Summary:**
- Findings in scope: 20 (18 review findings + 2 UI BLOCKERs; UI train WARNING handled as instructed: documentation only)
- Fixed: 19 (WR-10 partially — see below)
- Skipped: 1 (IN-01 deferred with rationale)

## Fixed Issues

### CR-01: Tampered perf ceiling accepted
**Commit:** c3c8715 · **Applied fix:** `validatePerfCeilingEntry` now recomputes the expected ceiling from `captured` + `margins` (calls ceil×1.15; interval round2×1.10; margins exactly {15,10}; stutter term present iff |intervalP95−modal|≤1 valued round2(captured×2+0.5); all captured terms numeric required) and refuses any mismatch as `insufficient: … does not match its recorded derivation`. **Evidence:** loader probe — raised×10, deleted-stutter, deleted-captured, zeroed-captured, low-stutter, deleted-modal all REFUSED, clean file ACCEPTED; self-check cases tampered-raised / tampered-deleted-stutter / tampered-deleted-captured PASS (FAIL with derivation errors).

### CR-02: Ceiling-less perf PASS
**Commit:** c3c8715 · **Applied fix:** no `opts.ceiling` → `insufficient: no ceiling supplied` FAIL before boot, unless explicit `opts.recordBaseline === true`, which verdicts `MEASUREMENT` (never PASS) in `verify()`. Recorder + perf-gate measurement run updated to the explicit mode (recorder now judges repeats by MEASUREMENT verdict + empty errors + numeric perf). **Evidence:** self-check case `no-ceiling` PASS; probe run verdict MEASUREMENT with errors [] (adapter nvidia|ampere|).

### CR-03: Software-rasteriser detection gap
**Commit:** c3c8715 · **Applied fix:** `isSoftwareAdapter` tests all four fields (vendor/architecture/device/description) against swiftshader|llvmpipe|softpipe|cpu adapter|software. **Evidence:** probe — device-field and vendor-field SwiftShader now true, llvmpipe-in-description true, hardware false; self-check `software-adapter` case covers swiftshader/llvmpipe in each single field.

### CR-04: GPU key too coarse
**Commit:** c3c8715 · **Applied fix:** empty vendor/architecture is now unidentified (`gpuIdentifiedOf`); `gpuKeyOf` appends `description` when non-empty (recorded entries with empty description keep their exact legacy keys — no invented fields, no hand-edited numbers). Both ceiling entries carry `keyGranularity` legacy-keyed notes, and `docs/modding-guide.md` states the residual ambiguity (same-architecture parts share a key in this Chromium). **Evidence:** pure-function self-check case `gpu-key-granularity` — description/device variants key apart, empty vendor/arch unidentified, description-keyed run refuses plain-key entry. Committed ceiling still validates (derivation) and gate selects nvidia|ampere|.

### CR-05: Batu feature region ≈74% of frame
**Commit:** 955a2d9 (+14db0ea blue lit line) · **Applied fix:** each band row is projected separately via front-face boxes (closest 30% depth slab, ~1–2.5% of frame per strip) with per-row hue minima (250px-class, unchanged numbers); statue (row 43) asserted separately (amber ≥400). Purple row measured/published but not gated (0 magenta px in its front strip — gopuram occludes it in the foot pose; documented in checker). Blue row (16) uses a material-derived lit line (v≥0.2: emissive peaks below the shared v≥0.45 line; 455–700px vs 5px measured) — count threshold unchanged at 250. **Evidence:** real frame PASS (red 4602 / orange 2134 / green 2999 / blue 700, statueAmber 134832); new self-check mutant `batu-bands-greyed` (only band strips greyed, statue/city intact) FAILs `batu-colour-counts` as required. Note: roster-last foot frames wash bands via session bloom (measured red 0/green 0 roster vs saturated dedicated); evidence foot frame + pose are from a dedicated session, documented in 13-VERIFICATION addendum.

### WR-01: Saloma fixed-fraction region + max peaks
**Commit:** 955a2d9, 14db0ea · **Applied fix:** LED colour + lattice scored in the rows-16/17 geometry-projected fascia region; lattice peaks are the MEDIAN over region rows (was max over a fixed box). Near-white slab check keeps its original frame-context box and 1% line (documented in checker). Slats moved row 15→16 (dim teal material fix, not a threshold change): fixed-box near-white 0.796%. **Evidence:** cyan 7.67% / magenta 16.74% / median peaks 62 on real frame; new mutant `saloma-lattice-greyed` FAILs.

### WR-02: LED box ≈86% of frame
**Commit:** de62c33 · **Applied fix:** `ledBox` derived from deployed Saloma rows 16/17 projected from the pin pose (hue-bbox only as labelled fallback); box source + areaPct recorded in motion.json; motion-gate self-check prefers the recorded box. **Evidence:** motion capture — box 10.854% of frame, source `geometry-rows16-17`; LED motion 19.633% vs 5% floor (control 1.635%), camera diff 0; static control pair still fails train_static. Motion self-check PASS with exact modes.

### WR-03: KL abovePod=1 vacuous pass
**Commit:** 955a2d9 · **Applied fix:** strongest-edge silhouette widths, medians over height bands (base/mid/above-pod), validity gate (≥3px median + ≥4 measured rows per band) as distinct `kl-tower-silhouette-invalid` vs `-taper`. **Evidence:** real frame measures wBase 66 (7/16 rows), wMid 35 (9/11), podW 77 @0.64, abovePod 18 (17/17) — PASS taper; flat-box mutant FAILs invalid.

### WR-04: Circular sign-facade checker (+ generator emissions)
**Commit:** 68fc994 · **Applied fix:** root cause found in generator — `facadeFor` compared building side against the slot-side parameter whose cross-product sign is negated, searching the wrong side of the road (459/474 fictional 21m facades). Fixed to same-side rectangle-edge association (≤30m), inside-footprint emission skip, free-standing fallback retry for too-low real facades, slot target 488→532 to hold the plan's 450–520 band after skips, and a ring-window tier-3 repair pass. Checker now recomputes facades from map.json buildings (edge distance, same-side), verifies building-class heights against recomputation, counts fallback-class signs explicitly in stats, and gates inside-footprint = 0. **Evidence:** regenerated set 493 signs (215 building-facade / 278 fallback counted / 0 inside); check-sign-rows PASS + self-check 7/7 incl. new facade-fictional and inside-building cases; check-density PASS; sign-instancer probe PASS (swapped-row detection intact). New map sha256 recorded in evidence/gate runs.

### WR-05: check-requirements-13 hardcoded proved:false
**Commit:** 1b23eda · **Applied fix:** VER-03 proved from landmark-features evidence artifacts (verdict PASS + all markers true, gap-closure preferred). VER-04 remains partial-explained (train unmet, D-12). **Evidence:** gate PASS on HEAD; removing the gapclosure artifact → exit 1 (restored → PASS).

### WR-06: Perf evidence edges
**Commit:** c3c8715 · **Applied fix:** resolutionStable requires absolute buffer height == selected entry's recorded drawingBuffer (720 default); `--repeats <3` refused for recording; ceiling JSON parse in checkAmpang guarded → FAIL row exit 1; metro display row verdict derived from entry presence. **Evidence:** `--repeats 1` refused (exit 1, insufficient:); perf self-check truncated/missing-ceiling cases FAIL as rows not harness errors.

### WR-07: Actual-pose recording only on close frames
**Commit:** de62c33 · **Applied fix:** actual settled pose (`readPose`) recorded for main shots (focus return kept as `focusFrame` diagnostic), Saloma fascia (`fascia.frame`), and station-close frames (full pose, not position+assumed target). **Evidence:** fresh roster capture PASS with actual poses distinct from focus returns (e.g. KL after [230,200,-1300] vs focus [230,194.6,-1300]); features PASS on projected regions from those poses.

### WR-08: Motion self-check wrong fail modes
**Commit:** de62c33 · **Applied fix:** outer ledPct passed into ledVerdict (no recomputation from synthetic noisy control); every case asserts exact failMode (same-phase must be led_period_alias, no null acceptance; led-control-failed must name led_control_failed). **Evidence:** gate PASS 6/6 with failMode led_control_failed in case 4 (was led_period_alias).

### WR-09: Generator latent failures
**Commit:** 1b23eda · **Applied fix:** adjacency repair recomputes violations after 40 passes and throws naming the count; district assignRows throws a named underfill error instead of dereferencing undefined; repair candidates re-check inClearing/spawn (position-only, no-op for valid rows). **Evidence:** regenerated map sha256 unchanged by the guards at that commit (98b2a4ed…); later WR-04 regeneration superseded the hash.

### WR-10: Unauditable baselines (PARTIAL)
**Commit:** c3c8715 (recorder copies), c40afac (artifacts) · **Applied fix:** recorder now copies repeat artifacts to `assets-src/evidence/phase-13/baseline-<key>-repeat*.json` and references them from `artifacts[]`; the three NVIDIA repeats matching the committed ceiling (29 / 16.8ms / modal 16.7) are committed and referenced. **Deferred half:** the Intel entry's repeat artifacts were overwritten by the NVIDIA re-record under the same `builds/` filenames and are not recoverable from the repo (annotated in the ceiling file); re-recording Intel requires the Intel adapter to present again. A reviewer can recompute the NVIDIA ceiling from committed files (medians match captured exactly).

### IN-02: Saloma comment drift + LOD1 note
**Commit:** c40afac · **Applied fix:** crown comment corrected to row 17; LOD1 roof-strip omission documented in data.js Saloma notes.

### IN-03: Dead legacy-buildings accumulation
**Commit:** c40afac · **Applied fix:** accumulation removed, RNG draws preserved with warning comment. **Evidence:** regenerated map sha256 identical before/after (81a9bb55… at that point).

### UI BLOCKER: Station glyphs A and N
**Commit:** b004f4f · **Applied fix:** A rebuilt from bars only (stepped vertical-bar legs + apex + crossbar — no block/cut ladder; true diagonal legs stair-stepped by the builder measured 9032/9260/11336 tris, breaching the 8000-tri LOD0 budget, hence stepped segments at 6792/5880/7604 measured), N diagonal corrected to top-left→bottom-right with stray top bar removed. Edited both tracked `tools/landmarks/glyphs.js` and the generator `builds/gen-glyphs.js` (gitignored under builds/ — synced on disk so regeneration cannot revert; the tracked table is the committed source). No third copy exists (grep-verified). Legibility regressions added to check-glyph-legibility (A no-block/apex/feet/crossbar; N diagonal direction + no top bar). Stations regenerated via build-lrt-stations + forma-build, tris re-measured into data.js, merged, redeployed. **Evidence:** check:lrt PASS, check-lrt-text PASS ×3, check-batu-caves PASS; frames re-captured and READ: CEMPAKA / CAHAYA / PANDAN INDAH spell correctly with separated glyphs.

### UI BLOCKER 2: Manifest verdict overstates default frames
**Commit:** de62c33 · **Applied fix:** `13-landmarks.json` verdict renamed PASS→IN_VIEW with `ok`, `note`, and `featureVerdict` pointer; capture verdicts carry `verdictNote`. Grep-verified the only consumer (check-landmark-features) reads shots, not verdict — nothing breaks. Evidence copy in assets-src regenerated.

### UI WARNING: Train identity (documentation action, per instruction not to restyle)
**Applied fix:** 13-VERIFICATION review-fix addendum states plainly that the static consist is machine-proven (`train_static`) but does not read as a train to a human at evidence distance. No geometry change (D-12 accepted static).

## Skipped Issues

### IN-01: No --out/outPath containment
**File:** `tools/capture-landmarks.js:683` (now shifted), `toolkit/lib/verify.js` outPath, `tools/check-landmark-features.js` loadImg
**Reason:** Deferred — local-dev CLI invoked by the repo owner (review's own severity assessment: confused-deputy footgun, not a remotely reachable sink). Containment would also break legitimate absolute tmp paths used by self-check mutants (os.tmpdir() PNGs). Revisit if these tools are ever exposed beyond the owner's machine.
**Original issue:** `--out`, `opts.outPath`, and manifest image paths are used verbatim (any absolute/relative path on the developer's machine).

---

_Fixed: 2026-12-06_
_Fixer: OpenCode (gsd-code-fixer)_
_Iteration: 1_
