# LAST UPDATE — Resume Notes

**Written:** 2026-12-05 · **Repo:** `X:\Donlod\cyber-ampunk` · branch `master`
**Milestone:** v2.0 "Title-First Boot & Ampang Map v2" (phases 10–13)

This file is the orchestrator's running handoff. It is rewritten whenever the state changes
materially, so the top of the file is always current.

---

## ⚠️ If you are resuming after an interruption

1. Run `git status --short` and `git log --oneline -8`. The tree should be clean apart from
   files an in-flight agent is writing (see the table below).
2. Background agents do not survive a restart. Their sessions are not resumable — re-dispatch
   from §6. Agents are told to commit each unit of work as soon as its evidence passes, so a
   cancelled run loses at most one unit.
3. Two node processes belong to the **user** — never kill them: `toolkit serve builds/ampang
   --port 8899` and the forma MCP server (`forma-mcp.mjs`).

### In flight when this was written

**Checkpoint 2026-12-06 — user resumed: "address gaps manually" incl. train motion (D-12 revisited).**
Executor dispatched to splice a minimal train animator into `mods/ampang/overlay/assets/
index-BF0aHqAk.js` (anchor after `a.add(A.root,g.root);`, runtime-discovered `twr_lrt_train`
instances, `setInstanceTransform`, 3.89 m/s, `?notrains` kill switch, committed patch script
with `--check/--revert`, hard stop-and-restore if boot/perf breaks). On proof: D-16 amendment,
VERIFICATION addendum (DENSITY-03/VER-04 met iff motion pair passes), REQUIREMENTS ticks,
then re-audit → complete → cleanup. **Do not complete/cleanup until the train proof is in.**
Previous state: audit `gaps_found` 28/30 (`c83ae17`), user twice chose Stop; this resume
supersedes it. Gate at stop: 11/11 PASS (nvidia|ampere|), capture unmutated, tree clean.

**Checkpoint 2026-12-06 — AUTONOMOUS MODE STOPPED BY USER at milestone lifecycle (audit).**
All 4 phases executed and verified (P10/P11/P12 passed; P13 gaps_found for the sole D-12 train
clause). Code review + fixes and UI reviews done for every phase. Milestone audit written:
`.planning/v2.0-MILESTONE-AUDIT.md` (`c83ae17`) — **28/30 requirements**, status `gaps_found`
forced by DENSITY-03/VER-04 train partials (accepted D-12). Integration BLOCKER
(`deploy --ampang` dead alias) fixed during audit (`240ecc7`). User chose **Stop — fix gaps
manually** over accepting gaps: **do NOT auto-resume complete/cleanup on plain continue**;
ask first. Resume manually with `/gsd-audit-milestone` to review, then
`/gsd-complete-milestone v2.0` when ready (or `/gsd-autonomous --from 13`).
Full detail: `13-REVIEW.md`, `13-REVIEW-FIX.md`, `13-UI-REVIEW.md`, `13-GAP-CLOSURE.md`,
`12-BATU-CLOSURE.md`, audit tech-debt list. Gate state at stop: 11/11 PASS (nvidia|ampere|),
capture unmutated 333/333, tree clean.

**Checkpoint 2026-12-05 (evening) — previous three agents all completed; two new ones in flight.**
- *Phase 12 review fixer:* done — all 3 blockers / 5 warnings / 4 info fixed, `12-REVIEW-FIX.md`
  committed (`10c14c0`), gate 10/10, capture unmutated. **No landmark exceeds the 8,000 drawn-tri
  budget** (metric = index triplets; Saloma's 19,880 was `POSITION.count/3`, i.e. dead vertices).
  Open (user's call, nothing red): vertex-buffer compaction for 6 bloated nodes; stations drawn
  twice over (duplicate index push in `normalize.js`); station aprons repainted 22.5–22.7% of
  footprint vs the pre-station landuse baseline (B channel only, 0 road pixels).
- *Phase 13 planner:* done — `13-RESEARCH.md` + `13-01`…`13-05` plans committed. Waves:
  1 = 01 ∥ 02, 2 = 03, 3 = 04, 4 = 05. **Trains cannot move from data** (verified in bundle).
- *Shell UI fixer:* done — M1–M3 + duplicate announcement fixed and measured (`fb89531`,
  `a4c2704`, `271797f`); title/select/direct-url scenarios PASS. UI checker re-verified the
  amendments A1–A4 **APPROVED** (2 doc FLAGs; the 88/192px spacing exceptions are now recorded
  in `10-UI-SPEC.md`, `5e74ebe`).
- *Phase 13 decisions recorded (D-12…D-15, `5e74ebe`):* static trains (motion clause + VER-04
  train half unmet), NPC/audio deferred (no data path), Saloma LED = engine-native kind-2 breath,
  perf default-in as row 11 (`--skip-perf` → PARTIAL).

**In flight now:** Phase 13 execution (`gsd-executor`, all 5 plans waves 1→4, commit-per-plan).
Batu Caves LANDMARK-05 is **CLOSED** (round-2 re-authored rainbow rows 26/25/43/18/16/17 @1,518
tris; `check-batu-caves` PASS; `12-VERIFICATION.md` passed) — Phase 13 preconditions satisfied.
UI-checker re-verification of the Phase 10 amendments: **APPROVED**.

**Next after Batu:** execute Phase 13 waves 1→4, then code review + fix, UI review, milestone
lifecycle (audit → complete → cleanup). Phase 13 plan 13-04/13-05 preconditions require the Batu
recolour to have landed first.

| Work | Agent | Writes | Done when |
|---|---|---|---|
| Phase 12 code-review fixes (3 blockers, 5 warnings, 4 info, + ORCH-01) | `gsd-code-fixer` | `tools/`, `toolkit/`, `kit.json`/`kit.glb`, `12-VERIFICATION.md`, `12-REVIEW-FIX.md` | `12-REVIEW-FIX.md` exists and reports post-fix gate 10/10 |
| Phase 13 plans | planner (general) | `.planning/phases/13-*/13-RESEARCH.md`, `13-NN-PLAN.md` | 4–5 `13-*-PLAN.md` committed |
| Phase 10 title-shell UI fixes (3 majors from the retroactive UI review) | general | `mods/ampang/overlay/index.html`, `tools/check-title-layout.js` (new), `10-UI-SPEC.md` (token amendment), `10-UI-REVIEW-FIX.md` | `10-UI-REVIEW-FIX.md` exists; `title` + `select` scenarios PASS on an isolated build |
| ~~Phase 10 UI review~~ | `gsd-ui-auditor` | `10-UI-REVIEW.md` | ✅ done — 16/24, advisory (`04c5dce`) |

After the shell fixes return: have the UI checker re-verify the amended Display token in
`10-UI-SPEC.md`, and optionally re-score with `gsd-ui-auditor`.

---

## 1. Where things stand

| Phase | Status |
|---|---|
| **10** Boot Foundation | ✅ Complete, verified, code-reviewed + fixed. Retroactive UI review scored 16/24 (advisory): **3 majors being fixed** — failed import shows nothing in the viewport (violates D-14), ENTER buttons below the fold at 1280×720 / 1366×768, brand clipped at ≤360 px |
| **11** Boot Verification Contract | ✅ Complete, verified, code-reviewed + fixed (blocker: import counted by distinct URL) |
| **12** forma Adoption & Landmark Kit | 🟡 Executed + verified `passed`, **but code review found 3 blockers (fixing) and I found a real requirement gap** (LANDMARK-05, §2.2) |
| **13** Density Polish, Motion & Budget | 📝 Context + UI-SPEC approved; **planning in flight**, not executed |

Banner: `Phase 12/4 [██████░░] 75%` — P = phases with `disk_status: complete` ÷ 4, from
`gsd-sdk query roadmap.analyze` (3 of 4; ignore its `progress_percent: 100`).

---

## 2. Open items, in order

### 2.1 Phase 12 review fixes (in flight)
Blockers: CR-01 `kit.json` declares wrong tri counts and the budget gate reads the *declared*
number · CR-02 `check-landmark-kit` blind to a one-sided rename · CR-03 landuse assertion
silently disabled for the 3 LRT stations (`sign_lrt_*` keys left in
`assets-src/landmarks/landuse-reference.json`). Added ORCH-01: `map-schema.js` documents the
stride-6 field order backwards (§3).

**Decision waiting on the fixer's report — Saloma Link is 19,880 tris**, 2.5× the phase's
"~2–8k" target (most of it in the plaster deck/lattice below 3.7 m; measured from the deployed
`kit.glb`). The fixer was told not to raise the budget and not to re-author — it reports the
cheapest credible reduction and I route it.

### 2.2 LANDMARK-05 gap — Batu Caves has no gold statue and no rainbow stairs
**Evidence** (decoded `mods/ampang/overlay/models/game/city/kit.glb`): `twr_batu_caves` carries
only `_MATID` **0** (Black Painted Plaster, zero emissive) and **24**. `tools/landmarks/data.js`
colours it by height band (`[0,60]→0`, `[60,110]→24`), and the Murugan statue, stair ribbon,
gopuram and six rainbow stringers all sit below 60 — so the forma script's gold / red / orange /
green / blue / purple materials are discarded. Seen in every evidence frame:
`builds/verify-artifacts/landmarks/landmark-twr_batu_caves{,-clean,-close}.png` (grey stepped
mass; the close shot is generic street buildings).

`12-VERIFICATION.md` therefore **overclaims LANDMARK-05** ("in frame" ≠ features rendered).
To do, **after** the fixer finishes (same files):
1. Correct `12-VERIFICATION.md` → `status: gaps_found` for LANDMARK-05, with this evidence.
2. Gap closure: plan `12-06-PLAN.md` (requirement LANDMARK-05 only) → execute. Fix = per-part
   palette rows via a **material → palette-row map** in the normalizer (height bands stay as the
   fallback). Existing rows only: gold = 43 (amber emissive), red = 60, green = 48, cyan/blue =
   46, purple = 54, orange = 53 or 25. **No new material, no new triangles.** Add a gate that
   FAILS when the foot pieces are plaster (negative = the current build) and a foot-level capture
   pose on the south approach.
3. Also check the other landmarks' identity, not just presence: Saloma's close shot is blown-out
   white (no LED colour); Ampang Point is a dark box with a lit fascia.

### 2.3 Phase 13 (planning in flight)
Then: execute → verify → code review + fix → **UI review** (UI-SPEC exists and the toggle
defaults ON) → milestone lifecycle: audit → complete → cleanup.

### 2.4 Lifecycle watch-outs
- `roadmap.analyze` reports `roadmap_complete: false` for every phase. It is driven by a
  `- [x]` checkbox in `ROADMAP.md`, which this roadmap does not use; `disk_status` is the truth.
  If `gsd-complete-milestone` refuses, that is why.
- `LAST_UPDATE.md` itself should be deleted or archived at milestone cleanup.

---

## 3. Binding constraints

- **Stride 6 = `[assetIdx, x, yOff, z, rotY, scale]`** — rotation at +4, scale at +5. Engine
  proof: reader `Dd` in `mods/ampang/overlay/assets/index-BF0aHqAk.js` byte ≈1235018
  (`A=c===6?3:2, g=A+1, b=A+2`; `t[U*c+g]` → `setFromAxisAngle`, `t[U*c+b]` → scale). Both
  `city:signs` and `city:landmarks` use it. `data.js` is right; the old `map-schema.js` comment
  and an earlier D-11 wording had the last two swapped. The "sign field-order defect" in the
  UI-SPEC came from that wrong comment — not a real defect.
- All landmark assets are `twr_`-prefixed (12-CONTEXT D-12).
- forma is GPL-3.0-or-later, accepted as a dev tool only (D-13). `gltf-validator` is optional —
  absent means `skipped (not installed)`, never a silent pass (D-14).
- `captures/live/` is read-only — `npm run check:capture` must print `RESULT: unmutated`.
- Never edit `mods/ampang/overlay/assets/index-BF0aHqAk.js`.
- `kit.json`, `map.json`, minimap and landuse come from the seed — no hand-patched JSON.
- Every check ends in an exit code that follows its verdict (`tools/inspect-verdict.js`), never
  a PowerShell expression.
- Gates read **measured** values, not declared ones; a missing reference key is a hard failure;
  a probe that could not install is a failure, not a pass.
- Every phase so far has shipped gates that passed without evidence (Phases 10, 11, 12). Assume
  the same of any new gate until a negative fixture proves otherwise.

---

## 4. Phase 13 — locked user decisions

- Budget ceiling **relative to the measured captured baseline** (≈ draw calls +15 %, p95 frame
  time +10 %), measured by a new `toolkit verify --scenario perf`, GPU-matched, fail-closed with
  `insufficient`; ordered degradation ladder with a hard floor; exceeding the ceiling fails the phase.
- All density enters as **seed-deterministic generator data through the city-kit instancing
  path** — nothing per-mesh. Buildings vary by palette/placement from a small existing pool.
- Station detail = forma statics merged into the 3 stations + **instanced trains** on the
  corridor spline (4 cars, 14 km/h, 90 s headway), deterministic timetable.
- VER-04 = **two-frame pixel diff** (train centroid moves; Saloma LED changes).
- **The captured build already renders ambient rain** (visible in the Phase 12 frames) — so
  non-target diff < 2 % is a *tolerance*, thresholds must be calibrated against measured ambient
  motion, and VER-04 needs a **same-phase control pair** (`t`, `t + 2.5 s`) that falls below the
  LED threshold. DENSITY-04 defers this phase's rain *shader work* only.
- VER-03 must assert each landmark's **defining features**, not presence (§2.2).
- Extra ambient traffic instances are in scope. **No tree asset exists** in the capture —
  follow D-10a (gated low-poly canopy) → else D-10b (no trees, documented gap); never a substitute.

---

## 5. Verify the state

```powershell
cd X:\Donlod\cyber-ampunk
git status --short
npm run check:capture            # expect: RESULT: unmutated
node tools/run-verify-gate.js    # expect: exit 0, 10/10 PASS
node tools/check-landmarks.js --all --strict-ground   # expect: 9/9
```

Redeploy if `builds/` is stale:

```powershell
node toolkit/index.js deploy mods/ampang builds/ampang --map ampang
node toolkit/index.js deploy --pristine --from captures/live builds/metro
```

---

## 6. Re-dispatch prompts

**Phase 12 fixer** — fix `12-REVIEW.md` (3 blockers, 5 warnings, 4 info) + ORCH-01, working
directly on `master`, one commit per fix, evidence after each. Leave Batu Caves' colouring
alone. Stop and report any landmark whose measured tris exceed 8,000 rather than re-authoring.

**Batu Caves gap closure** (after the fixer) — write `12-06-PLAN.md` covering LANDMARK-05 only,
then execute: material → palette-row map in the normalizer; gate that fails on plaster foot
pieces; foot-level evidence pose; regenerate from the seed; `check:capture` unmutated; gate 10/10.
Set `12-VERIFICATION.md` to `gaps_found` first and back to `passed` only once the gold statue and
rainbow stairs are visible in the evidence frame.

**Phase 13** — plan from `13-CONTEXT.md` + `13-UI-SPEC.md` (approved, rain-corrected), then
execute. See §4.

---

## 7. Environment notes

- `gsd-sdk`, `node`, `npm`, `git` on PATH. Windows + PowerShell. Node v26.
- `gsd-sdk query config-get <key>` **exits 1** for a missing key, so the workflows' `|| echo
  "true"` makes `workflow.ui_review` ON by default. It is not in `.planning/config.json`.
- gltf-transform v4 import names: `EXTMeshoptCompression` + `KHRMeshQuantization` from
  `@gltf-transform/extensions`, `MeshoptDecoder` from `meshoptimizer`. Register all three to
  read `kit.glb`. A here-string piped to `node --input-type=module -` resolves bare specifiers
  from the repo root.
- `run-verify-gate.js` sets `process.exitCode` and drains instead of `process.exit(0)` (Node 26
  on Windows aborts with `0xC0000409` otherwise). The gate takes about 2 minutes.
- forma MCP is registered in the user-level OpenCode config
  (`C:\Users\C-Fu\.config\opencode\opencode.json`), outside the repo.
- `builds/metro` is the pristine capture: it has no title shell and boots only via the direct
  URL `/?map=metro&nointro`.
