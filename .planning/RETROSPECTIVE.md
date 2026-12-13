# Project Retrospective

*A living document updated after each milestone. Lessons feed forward into future planning.*

## Milestone: v2.0 — Title-First Boot & Ampang Map v2

**Shipped:** 2026-12-06
**Phases:** 4 | **Plans:** 18 | **Sessions:** multiple (interrupted across 2026-12-03→06; exact count not tracked)

### What Was Built
- Stateless path-only `toolkit serve` (process-global map router removed) and an import-once static title shell: zero pre-pick WebGPU/map/kit fetches, in-place world pick with exactly one bundle import and one map load, **ENTER AMPUNK** display copy over the internal `ampang` id.
- Verification contract: `title` / `select` / `direct-url` / `boot` / `walk` / `drive` / `serve` / `perf` scenarios with fail-closed probes, growing into an 11-row two-world gate (`npm run verify:gate`) over the Ampang shell build and a pristine capture-only `builds/metro`.
- forma-3d authoring pipeline replacing Blender for landmarks: `forma-3d` devDependency + global MCP, first-class `forma-build` verb (strict eval → normalize → mandatory lintglb → optional gltf-validator), merge by entry name from the single landmark table, measured-triangle gates.
- Nine `twr_` landmarks merged into the shipped city kit and proven in the running game: KLCC twins, KL Tower, Saloma Link, Ampang Point, Cempaka/Cahaya/Pandan Indah LRT stations with real stroke-font name signage, and Batu Caves.
- Seed-deterministic density, all generator data: 493 signs (mount-pinned, street-facing, lit indices), 886 buildings, 6,219 props, 272 lamp-to-lamp cables, 197 trees; minimap/landuse regenerated and gate-checked against the new geometry.
- Per-adapter perf ceilings (schema 2: `intel|gen-9|`, `nvidia|ampere|`) derived from the pristine captured build, tamper-refusing on recompute, fail-closed on unknown adapters.
- Saloma LED breath in cyan/magenta kind-2 rows — measured period 4.0 s (R² 0.98), superseding the 6.73 s research estimate.
- Moving LRT trains: after D-12 recorded motion unmet, the user authorized D-16 — a minimal guarded bundle splice (`tools/patch-train-animator.js` with `--check`/`--revert`, `?notrains` kill switch) animating all six consists at 3.89 m/s, capture byte-pristine. Audit re-check: 30/30 requirements, 11/11 gate rows, zero perf delta.

### What Worked
- Negative fixtures earned their keep immediately: each gate's broken-build cases failed for the right marker only, and the title gate exposed a pre-existing deploy bug (`deployAmpangBase` wiping the build it had just copied) that had let it PASS on an empty build.
- Measured-not-declared discipline: stride-6 sign rows proven against the live instancer, LED period fitted from frames, train motion read back from live instance matrices — research estimates that were wrong (Saloma rotY units, 6.73 s period) got corrected by measurement, not debate.
- Single sources held up under churn: one landmark table, one seed-deterministic generator (identical sha256 across runs), one shots catalogue — later phases re-derived geometry without forking the pipeline.
- Honest gap recording instead of threshold-tuning: near-white at 1.07% against a 1% line, sub-threshold LED motion, and the D-12 train clause were all written down as misses; when the user later authorized closing the train gap, the before/after measurement was already in place.
- Phase summaries as session handoff: usage-limit interruptions repeatedly killed sessions mid-plan, and the summaries carried enough state (decisions, evidence, deviations) to resume without re-derivation.

### What Was Inefficient
- **Repeated false-PASS gates, caught only by adversarial review each phase.** Executors' own gates passed broken builds in Phases 10, 11, and 13 (deduped-URL bundle counting, a dead GPU probe reading as "no WebGPU", a circular sign-facade checker). The adversarial review pattern worked — but it was the *only* layer catching these, every phase, late.
- **Usage-limit interruptions** stretched the milestone across 2026-12-03→06 with repeated context reloads; several probe runs and re-captures were redone after resumes because intermediate evidence lived in gitignored `builds/` artifacts.
- **Adapter flip re-baselining.** Headless Chrome stopped presenting the discrete NVIDIA GPU mid-Phase-13; the ceiling was re-baselined on Intel per D-15, then NVIDIA data re-recorded — and the original Intel repeat artifacts were overwritten under shared `builds/` filenames and are unrecoverable.
- **Glyph A/N mis-draw shipped in Phase 12.** The `A` was a solid block with slots and the `N` diagonal ran backwards, so every station name misread; the legibility gate counted ink presence, not letterform correctness. Caught by the Phase 13 UI review by eye, fixed in the review-fix loop.
- **Sign facade side bug.** The generator searched the wrong side of the road for facades (459/474 fictional 21 m facades, 20 signs inside buildings) while the checker certified against the generator's own meta — circular self-certification that only broke when the checker was made to recompute facades from `map.json`.

### Patterns Established
- **Fail-closed probes:** an unsupported or unwrapped probe is a FAIL, never a skip (`gpuProbeUnsupported`, `insufficient:` adapter verdicts).
- **Measured-not-declared gates:** every quantitative claim (triangles, periods, draw calls, bearings) is read back from the deployed artifact or the live engine, with the measurement method recorded.
- **Negative fixtures:** every marker ships a fixture that must fail for exactly that marker (`--self-check` mutants, swapped-world and double-import builds).
- **Independent recomputation:** checkers re-derive facts from `map.json` / response bodies / live matrices — never consume the generator's meta file as ground truth.
- **Per-adapter perf ceilings:** schema-2 entries keyed by GPU, recomputed from captured baseline + margins, tamper-refusing; cross-adapter comparison is refused by design.
- **Patch-script splices:** bundle changes only via a tool with anchor-uniqueness assertion, parse gate before write, `--check`/`--revert`, idempotent re-apply, and a kill-switch URL flag (D-16).
- **Seed-deterministic generator as single source:** density, signs, and placements regenerate byte-identically; gates run on the deployed build, not the generator's intentions.
- **Never weaken a gate to ship:** record the gap and fix the contract instead (tree D-10b → `byName`/`extraByName` split).

### Key Lessons
1. A gate that cannot fail is worse than no gate — write the negative fixture first and watch it fail for the right reason before trusting any PASS.
2. Checkers must recompute independently; a checker fed by the generator's own output will certify the generator's bugs (facade side, fictional heights) indefinitely.
3. Ink presence is not legibility: glyph gates must assert letterform shape (apex, open counters, diagonal direction) and a human-equivalent read of rendered frames — automated counts missed a backwards `N` for a whole phase.
4. Perf evidence is per-adapter and perishable: commit repeat artifacts per adapter at record time, and never let two adapters share an artifact filename.
5. When the engine has no data path for a feature (train animation), prefer a minimal guarded tool-managed splice with user authorization over silently dropping the requirement — with `--check`/`--revert` and a kill switch so the splice can never break boot.
6. Record measured misses plainly (1.07% vs a 1% line, `train_static`) instead of tuning thresholds to pass; honest gaps are what let later gap-closure start from evidence.

### Cost Observations
- Model mix: not tracked for this milestone — no reliable per-model split exists, so none is claimed here.
- Sessions: multiple, interrupted by usage limits across 2026-12-03→06 (4 days wall-clock, 18 plans); plan durations recorded in summaries ran ~25 min to ~4 h each.
- Notable: the recurring cost driver was not authoring but verification rework — each phase's adversarial review found false-PASS paths the executors' gates had missed, adding a fix loop per phase. Front-loading negative fixtures (lesson 1) is the cheapest known remedy.

---

## Cross-Milestone Trends

### Process Evolution

| Milestone | Sessions | Phases | Key Change |
|-----------|----------|--------|------------|
| v1.0 | not recorded | 6 | Engine docs + toolkit/MCP + Blender pipeline; Ampang map v1 via data-only mods |
| v1.1 | not recorded | 3 | Dual-world title selector; bounds snapping for missions/races/sigils |
| v2.0 | multiple (2026-12-03→06, interrupted) | 4 | Title-first boot (stateless serve, import-once shell); forma pipeline; measured fail-closed gates incl. per-adapter perf ceilings |
| v2.1 | not recorded | 5 | Pinned Putrajaya extract + offline MapLibre viewer; three-world routing via guarded overlay splices; generated world with collidable fillers; 35-row gate |
| v2.2 | not recorded | 5 | Import-a-location creation tool: dev-only loopback job server, create page (Nominatim + bbox pick), handoff/deploy; PROOF-03 closed by a certified accepted bridge-drive flake |

### Cumulative Quality

| Milestone | Tests | Coverage | Zero-Dep Additions |
|-----------|-------|----------|-------------------|
| v1.0 | Playwright/CDP boot-and-drive verification (no single suite count recorded) | not measured | Zero-dependency PNG encoder; dependency-free static server |
| v1.1 | 10/10 requirements verified end-to-end (boot + bounds) | not measured | None recorded |
| v2.0 | 11-row two-world verify gate + per-feature `check-*.js` gates, each with negative fixtures (no single suite count) | not measured | None at runtime; `forma-3d` added as GPL-3.0 devDependency only (never linked into shipped code) |
| v2.1 | 35-row three-world gate + per-feature `check-*.js` gates with negative fixtures; capture 333/333 | not measured | None |
| v2.2 | 42-row default matrix (43 listed) + new create/jobs/handoff/hardening rows with negative fixtures; 22/22 requirements | not measured | None |

### Top Lessons (Verified Across Milestones)

1. **Verify in the real captured build, not on files alone** — v1's Playwright boot/drive harness and v2.0's in-browser gates (response-body map identity, live matrix read-back) both caught defects that static checks passed.
2. **Data-driven mods keep the captured build compatible** — v1's map pipeline and v2.0's kit/generator work loaded unchanged; the single D-16 splice is the guarded, revertible exception that proves the rule.
3. **The generator is the single source of truth; regenerate and gate the artifacts** — v1's procedural minimap/landuse and v2.0's seed-deterministic density both stay faithful only because checkers re-derive facts from the generated `map.json`.
4. **A flaky row is a contract decision, not an endless fix loop** — v2.2's bridge-drive row passed standalone repeatedly but failed non-deterministically under full-matrix load; four fix cycles moved the binding condition without producing a green record. Bounded retries must re-evaluate the same predicate (with negative fixtures proving exhaustion still fails), and the remaining choice is an explicit, written accept-or-stop decision, never a re-run until green.

## Milestone: v2.1 - Putrajaya Test World

**Shipped:** 2026-12-08
**Phases:** 5 | **Plans:** 26

### What Was Built
- Pinned Putrajaya extract (measured MVT->PBF switch), shared geo module with locked height/width tables.
- Offline vendored MapLibre viewer, exact glyph subset, blocked-network smoke.
- Three-world routing via two guarded overlay splices, single-sourced allowlist, third title card.
- Parameterized generate-world (roads graph + landuse paint + spawn), collidable fillers with clearance, second-bbox boot proof.
- 35-row three-world gate with negative fixtures, parity, reproducibility, tamper-refusing perf mechanism.

### What Worked
- Measured-not-declared gates kept catching real defects (stale EXPECTED_OUTPUTS, vacuous probes, fail-open classification).
- Independent checkers (code review, plan checker) each caught multiple blockers before execution.
- Control runs prevented false attribution (metro failing its own ceiling exposed machine state, not filler cost).

### What Was Inefficient
- Long-running executors were interrupted by usage limits; orchestrator had to resume inline several times.
- Several verify commands were written for bash and needed PowerShell-safe rewrites.
- Perf ceilings are machine-bound: the recorded baseline was not reproducible the same day, leaving GATE-05's Intel leg unprovable here.

### Patterns Established
- Guarded overlay splices with counted anchors + revert hashes as the standard bundle-touch pattern.
- Offline-honest reproducibility (redecode + regenerate hash identity) instead of network re-bakes.
- BLOCKED-ENV as an explicit recorded verdict, never converted to PASS or FAIL.

### Key Lessons
- Never let a subset exit code or a check mark pass vacuously; fixtures must bite.
- Re-lock artifact constants in the same commit that changes the artifact.
- A performance verdict needs a same-session control run before any attribution.

### Cost Observations
- Model mix: single orchestrator model; many subagents (researcher/planner/checker/executor/verifier/reviewer/fixer).
- Sessions: 1 long session with inline resumes.
- Notable: inline completion after subagent interruptions kept the milestone moving without re-running finished work.

## Milestone: v2.2 - Creation Tool UI

**Shipped:** 2026-12-13
**Phases:** 5 | **Plans:** 21

### What Was Built
- A dev-only, loopback-only /__jobs control plane on 	oolkit serve: validated fixed-argv world jobs writing under the creation root, FIFO queue, stage progress, tree-kill cancel.
- The create page: Nominatim search (rate-limited, one external host), blank graticule pick surface with draw/move/8-handle resize, lat/lon entry, presets/custom sizes with a live metre preview.
- Handoff and deploy: census summary, viewer on the new pin, one-click deploy to uilds/creation with the exact launch hint, compare against the Putrajaya extract, visual-only wires overlay.
- Proof: one fresh Merdeka location through the whole flow (12/12 markers) and seven new gate rows with row negatives; PROOF-03 certified over an accepted bridge-drive flake.

### What Worked
- Offline replay before browser time: proved the recorded approach could not pass any honest entry rule before spending a matrix run.
- Immutable, sha256-bound records: every certification claim is re-derivable from an artifact.
- Negative fixtures for each hardening: the retry loop is proven unable to force a pass (always-blank frame, never-created audio node).
- Explicit decision checkpoints: certification was always the developer call, never defaulted.

### What Was Inefficient
- Four bridge-drive fix cycles without a green record; the binding condition moved each time (window, settle, band).
- Static self-checks missed a wiring bug (pproachState is not defined) that only the first browser run exposed.
- Each full matrix is ~15-18 minutes of machine time.

### Patterns Established
- A pure evidence-retry policy shared by the harness and its negative fixture.
- One official record per cycle, never overwritten; the row table is generated programmatically.
- Certified accepted flake: a red gating row may be accepted in writing under ROADMAP SC1, never converted to green.

### Key Lessons
- A row that passes standalone but flakes in-matrix is a probabilistic controller under load; decide accept-or-fix explicitly instead of iterating indefinitely.
- Harden around the same predicate (bounded waits), never around a weaker one.

### Cost Observations
- Model mix: not recorded
- Sessions: not recorded
- Notable: the write-and-sign certification path was far cheaper than the fix path (four cycles, multiple full matrices).
