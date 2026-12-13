# Roadmap: Threejs-Punk Ampang — Engine Docs, Modding Tooling & Localized Map

## Milestones

- ✅ **v1.0 MVP** — Phases 1–6 (shipped; archive: [milestones/v1.0-ROADMAP.md](milestones/v1.0-ROADMAP.md))
- ✅ **v1.1 Dual-World Routing** — Phases 7–9 (shipped; dual-world serve + Ampang map v1)
- ✅ **v2.0 Title-First Boot & Ampang Map v2** — Phases 10–13 (shipped 2026-12-06; archive: [milestones/v2.0-ROADMAP.md](milestones/v2.0-ROADMAP.md), requirements: [milestones/v2.0-REQUIREMENTS.md](milestones/v2.0-REQUIREMENTS.md), audit: [milestones/v2.0-MILESTONE-AUDIT.md](milestones/v2.0-MILESTONE-AUDIT.md))
- ✅ **v2.1 Putrajaya Test World** — Phases 14–18 (shipped 2026-12-08; pinned Putrajaya extract, offline viewer, three-world routing, collidable fillers, 35-row gate; archive: [milestones/v2.1-ROADMAP.md](milestones/v2.1-ROADMAP.md), requirements: [milestones/v2.1-REQUIREMENTS.md](milestones/v2.1-REQUIREMENTS.md), audit: [milestones/v2.1-MILESTONE-AUDIT.md](milestones/v2.1-MILESTONE-AUDIT.md))
- 🚧 **v2.2 Creation Tool UI** — Phases 19–23 (active; numbering continues from v2.1's Phase 18 — no reset; Phase 23 added 2026-12-13 by the milestone audit to close PROOF-03)

## Phases

**Phase Numbering:**
- Work items increment sequentially from the last completed phase number (Phase 18)
- Decimal phases (19.1, 19.2…) are reserved for urgent insertions via `/gsd-insert-phase`

- [x] **Phase 19: Job Server Foundation & Creation Root** - Dev-only validated `/__jobs` control plane on `toolkit serve`, with stage progress, queueing, cancel (whole-tree kill) and a creation root that never touches the Putrajaya artifacts (completed 2026-12-09)
- [x] **Phase 20: Create Page & Location Input** - `create.html`/`create.js`: Nominatim search, click/drag bbox with resize handles, raw lat/lon, presets + custom W×H with a live metre preview on a blank graticule canvas (completed 2026-12-09)
- [x] **Phase 21: Handoff & Deploy** - Census summary, `?pin=` viewer auto-open backed by a creation-root mount fallback, one-click deploy to `builds/creation` with launch hint, a side-by-side compare against the Putrajaya extract, a title-shell MAP VIEWER link, a viewer map picker over available pins, and an opt-in smoothed neon centerline overlay (engine wires, visual-only) (completed 2026-12-09)
- [ ] **Phase 22: E2E Proof & Gate Integration** - `check-create-ui` + `check-jobs` as gate rows with negative fixtures, one fresh-location end-to-end boot + drive proof, and multi-minute stage-progress evidence
- [x] **Phase 23: Certify Gate Row & Close PROOF-03** - Full gate matrix certified green on an idle machine (or the recorded bridge-drive flake explicitly accepted with sign-off), closing PROOF-03 and the milestone audit's broken flow (added 2026-12-13) (23-02 executed 2026-12-13: developer decision **option-b - harness fix**; 23-03 executed 2026-12-13: second record FAIL on bridge-drive → developer chose **fix** again; 23-06 executed 2026-12-13: fourth fix cycle produced no record → developer **certified the accepted flake**; PROOF-03 closed)

## Phase Details

### Structure rationale (v2.2)

Research (`SUMMARY.md`) suggested four phases (job foundation, create page, handoff/deploy, E2E). This roadmap **adopts that spine unchanged** — four phases at standard granularity, because the milestone's work clusters into exactly four delivery boundaries and padding beyond them would be arbitrary:

- **Security surface first:** the job control plane is the only new exec surface and everything else posts to it; it is provable offline with an injected `spawn` and real-HTTP negatives.
- **UI second, parallelizable:** the create page develops against the existing Putrajaya pin before any job exists. Its file set (`toolkit/viewer/create.*`) is disjoint from the job files (`toolkit/lib/jobs.js`, `proc.js`, `serve.js`), so **Phases 19 and 20 may run in parallel**; Phase 21 is the first phase that needs both.
- **Handoff third:** deploy and auto-open both need a generated world and both touch locked artifacts, so they are reviewed together.
- **E2E last:** it exercises everything and is the only network-dependent step (the bake's osmium/PBF leg); keeping it in-phase preserves the offline gate.

**Requirement mapping notes:** PROOF-01..04 are owned by Phase 22 even though the check scripts are written alongside their subjects (Phases 19–20) — they count as requirements only once they are measured gate rows proven against the whole flow. PICK-04 (resize handles, a research "should have") is a v2.2 requirement and stays in Phase 20. REQUIREMENTS.md enumerates 19 requirement IDs (LOC ×3, PICK ×4, JOBS ×4, RESULT ×4, PROOF ×4); all 19 are mapped here.

**Locked constraints honoured (do not re-open):** the Putrajaya pin pointer and hard-locked gate hashes stay untouched (`mods/creation/` root, `?pin=` instead of flipping `active.json`, deploy into `builds/creation` reusing world id `putrajaya_test`); no fourth world id / no new `Rm` splice; jobs are off by default (`--jobs`, loopback-only); the three-world allowlist and title shell are unchanged; `captures/live/` stays byte-pristine.

### Phase 19: Job Server Foundation & Creation Root
**Goal**: User can start, watch, queue and cancel multi-minute world-creation jobs through a dev-only control plane on `toolkit serve` that writes only under a creation root, so the locked Putrajaya pointer and world tree are never touched.
**Depends on**: Nothing (first phase of v2.2; parallelizable with Phase 20)
**Requirements**: JOBS-01, JOBS-02, JOBS-03, JOBS-04
**Success Criteria** (what must be TRUE):
  1. User can run `toolkit serve --jobs --host 127.0.0.1`, submit a world-creation job, and poll stage-level progress (stage name, elapsed time, display-only log tail) while it runs; a second submission queues behind the running job instead of racing it, each in its own output directory.
  2. User can cancel a running job and the whole process tree dies (osmium grandchild included) with the job's output directory cleaned up.
  3. With `--jobs` off (the default), `POST /__jobs` returns 404 and every existing document/asset response is unchanged; with `--jobs` on but a non-loopback bind, the server refuses to start.
  4. Hostile submissions are refused with no job started: out-path traversal, world names outside the frozen allowlist (incl. Windows reserved names), argv-injection values, foreign Origin/Host, wrong content type, oversized body.
  5. After any job run, every write is under the creation root (`mods/creation/`) and the Putrajaya `active.json` pointer and world tree are byte-identical.
**Plans**: TBD

### Phase 20: Create Page & Location Input
**Goal**: User can find and size a location on one map page — search a place, click or drag a rectangle, or type coordinates — and see the world extent in metres before anything is created.
**Depends on**: Nothing (parallelizable with Phase 19; the create→job wiring lands in Phase 21)
**Requirements**: LOC-01, LOC-02, LOC-03, PICK-01, PICK-02, PICK-03, PICK-04
**Success Criteria** (what must be TRUE):
  1. User can search a place name on the create page (explicit submit only, serialized at ≤1 request/second, cached, identifying the app, OSM attribution shown) and see a disambiguated result list; clicking a result centres the pick map on its point (the result bbox only fits the camera, never becomes the world extent).
  2. User can type raw lat/lon (range-validated) and get the same selection pipeline as a search result; the geocoder sits behind one function seam that can switch to a server-side `/__geocode` proxy without changing the client interface.
  3. User can drag a rectangle on the north-up, pitch-0 pick map (pan disabled during drag) with a live rectangle and size readout in metres, and resize it with handles without redrawing.
  4. User can choose preset window sizes (800×800, 2400×2000) or a custom W×H validated in the 400–4000 m envelope, with the preview showing the square `texture.bounds` consequence for non-square windows.
  5. The pick surface works without a basemap (graticule, scale bar, centre marker on a blank canvas) and makes no request to any external host beyond the allowed Nominatim/attribution set.
**Plans**: TBD
**UI hint**: yes

### Phase 21: Handoff & Deploy
**Goal**: User can take a finished job from summary to playable: read the census, open the viewer on the new world, deploy it into a scratch build with one click, and get the exact launch hint.
**Depends on**: Phases 19 and 20
**Requirements**: RESULT-01, RESULT-02, RESULT-03, RESULT-04, RESULT-05, RESULT-06, RESULT-07
**Success Criteria** (what must be TRUE):
  1. After a job completes, the UI shows a census summary of the generated world (building/road counts, height-fallback share surfaced honestly, skipped coverage).
  2. User can open the viewer on the new world via `?pin=` (existing `/__extract/${pin}/features.geojson` template and both fetches preserved), backed by a creation-root mount fallback, and the Putrajaya pointer never moves.
  3. User can deploy the generated world with one click into `builds/creation` (world id `putrajaya_test`) and receives an honest launch hint (the exact serve command and game URL shown; nothing is launched server-side).
  4. User can compare the new world against the pinned Putrajaya extract side by side (counts/extents and a visual view).
**Plans**: TBD
**UI hint**: yes

### Phase 22: E2E Proof & Gate Integration
**Goal**: One fresh location is proven through the whole flow in-phase, and the milestone's new checks are real gate rows that fail for the right reason.
**Depends on**: Phases 19, 20 and 21
**Requirements**: PROOF-01, PROOF-02, PROOF-03, PROOF-04
**Success Criteria** (what must be TRUE):
  1. `check-create-ui` passes as a gate row: the create page references exactly `nominatim.openstreetmap.org` plus the ODbL attribution URL (no basemap/CDN/key tokens), and its bbox-math mirror self-check catches a lat/lon swap, a degrees-vs-metres error and a missing square-bounds consequence.
  2. `check-jobs` passes as a gate row: validation negatives (out-path traversal, world-name regex incl. Windows reserved names, argv injection, wrong Origin/Host, oversized body), the serve-contract probes, and a cancel that kills the process tree.
  3. One fresh location runs the full flow in-phase — pick → job → census → viewer shows it → deploy → the game boots and drives on `builds/creation` — while the Putrajaya pin pointer and hard-locked gate hashes are unchanged and every existing gate row stays green.
  4. Stage-progress evidence from a real job run is recorded as a multi-stage timeline artifact in the phase directory (RE-SCOPED 2026-12-10 with sign-off: 'multi-minute' is unmeetable after the pipeline optimizations - 69 s and 12 s measured; the timeline with stage transitions, elapsed ms and poll interval is the evidence).
**Plans**: TBD

### Phase 23: Certify Gate Row & Close PROOF-03
**Goal**: The full gate matrix is certified green (or the recorded bridge-drive flake is explicitly accepted with developer sign-off), so PROOF-03's "existing rows stay green" clause is closed and the v2.2 milestone audit's only gap is resolved.
**Depends on**: Phase 22
**Requirements**: PROOF-03
**Gap Closure**: Closes gaps from the v2.2 milestone audit (`.planning/v2.2-MILESTONE-AUDIT.md`): PROOF-03 unsatisfied; broken flow "Full gate matrix stays green" at `putrajaya_test/bridge-drive → bridgeCrossed`.
**Success Criteria** (what must be TRUE):
  1. A full-matrix gate record is produced on an idle machine (`builds/verify-artifacts/phase23/gate.json`) and either every gating row is green, or the bridge-drive flake is accepted in writing with the developer's sign-off and the record is re-certified (never re-run until green).
  2. No threshold, dwell band, marker or perf ceiling was weakened (`BRIDGE_MIN_SPAN` 0.8, 8 m dwell band, ceiling untouched since Phase 13).
  3. The Putrajaya pin pointer hash (`f7e1cf74…abe301`) and the capture (333/333) are unchanged, and the Intel-Gen9 perf leg remains recorded as BLOCKED-ENV with its exact command (never re-baselined).
  4. The PROOF-03 evidence trail (22-GATE-EVIDENCE.md / this phase's evidence) reflects the certified record or the accepted-flake decision.
**Plans**: 6 plans (3 gap-closure)
- [x] 23-01-PLAN.md — baseline integrity + the one official full-matrix run + evidence record (PROOF-03)
- [x] 23-02-PLAN.md — certification decision with sign-off + PROOF-03 closure (PROOF-03)
- [x] 23-03-PLAN.md — harness hardening + second record + re-certification decision (PROOF-03)
- [ ] 23-04-PLAN.md — bridge entry hardening (halted without a summary; superseded input)
- [ ] 23-05-PLAN.md — approach speed + deck-axis pursuit (halted without a summary; superseded input)
- [x] 23-06-PLAN.md — lateral-convergence aim + fourth-cycle certification (PROOF-03 closed 2026-12-13)

## Progress

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 19. Job Server Foundation & Creation Root | 3/3 | Complete   | 2026-12-09 |
| 20. Create Page & Location Input | 3/3 | Complete   | 2026-12-09 |
| 21. Handoff & Deploy | 5/5 | Complete   | 2026-12-09 |
| 22. E2E Proof & Gate Integration | 4/4 | Complete (verified gaps_found) | 2026-12-10 |
| 23. Certify Gate Row & Close PROOF-03 | 4/6 | Complete (certified 2026-12-13: bridge-drive flake accepted in writing; PROOF-03 closed; 23-04/23-05 superseded) | 2026-12-13 |

## Next

- **PROOF-03 closed (2026-12-13):** the fourth fix cycle (23-06) produced no record (standalone run 1 FAIL on `bridgeCrossed`); the developer accepted the flake in writing and certified `gate-after-fix.json` (`BCED4C18…0B5F`) as recorded. See `23-CERTIFICATION.md` and the Phase 23 addendum in `22-GATE-EVIDENCE.md`. The record's bridge-drive row stays red (accepted, not green); the Intel-Gen9 perf leg remains BLOCKED-ENV.
- Nyquist reconciliation for Phases 19–22 via `/gsd-validate-phase <N>` (VALIDATION.md files exist; none is nyquist_compliant yet).
- **GATE-05 Intel leg** (blocked-env): run `node toolkit/index.js verify builds/putrajaya_test --scenario perf --map-name putrajaya_test --ceiling assets-src/perf/perf-ceiling.json` on an Intel-Gen9 machine. Never re-record or weaken a ceiling to pass.
- Carried v2.0/v2.1 candidates (not scoped into v2.2): moving train colliders, MCP/CLI parity, station vertex compaction, Intel perf repeat artifacts, Nyquist `VALIDATION.md` reconciliation, gate registry self-check rows, still.source metadata re-record, drive-stop judgement-call sign-offs.
