# Phase 18: Three-World Gate & Perf Proof - Context

**Gathered:** 2026-12-07
**Status:** Ready for planning

<domain>
## Phase Boundary

Maintainer can trust `putrajaya_test` because the fail-closed gate proves title/boot/walk/drive identity, reproducibility, cross-consumer parity, and perf on both adapters — with metro and Ampang rows still green and no ceiling weakened. Requirements: GATE-01..07. This phase extends the existing measured gate (v2.0 house law) rather than inventing a new one, and discharges the Phase 15 recorded split (blocked-network browser smoke) and the Phase 17 perf deferral.

Current evidence base: run-verify-gate.js 11-row gate; check-putrajaya-world 14 sections + 8/8 self-check; check-viewer 8 marks; splice round-trip proven; drive-stop calibrated; perf on this machine BLOCKED-ENV (metro control fails its own 18.48 ms ceiling at ratio 2.86; no Intel adapter present).

</domain>

<decisions>
## Implementation Decisions

### Gate Row Inventory & Assembly
- Extend `tools/run-verify-gate.js` with a putrajaya group (title, select, direct-url, boot, walk, drive) alongside existing ampang/metro rows, plus the offline check chain (`check-putrajaya-world`, `check-viewer`, `check-bake-extract --final-pin`) as gate rows; one `npm run verify:gate` runs all.
- Bridge + roundabout proof: scripted drives from the proven spawn along the road graph to the nearest bridge edge crossing (paint-over-water solidity already offline-asserted) and around the nearest roundabout ring, with HUD speed + displacement markers; if unreachable from spawn within the timebox, record the nearest reachable target and the gap honestly.
- Building-collision gate row reuses the calibrated `drive-stop` scenario (honest sustained-stop markers now in place), targeting the nearest filler.
- Runtime budget: full gate ~30–45 min recorded; per-row/wave filtering stays available for iteration.

### Negative Fixtures & Fail-Closed Proofs
- Mirrored-transform fixture: the existing `check-geo-module --self-check` mirrored-x/mirrored-z detection is wired as a named gate row (no reimplementation).
- "Putrajaya data under the metro tree": scratch serve root with the putrajaya map.json copied to `maps/metro/`, served under `?map=metro` → the name==path==URL assertion must FAIL; added as check-putrajaya-world negative + a gate row expecting the failure verdict.
- Empty-buildings mutation (`fillers: []`) must fail the buildings section (count vs sidecar) in `--self-check` (verify coverage; add if missing).
- Viewer offline/no-secrets: `check-viewer` as a gate row PLUS the blocked-network browser smoke (GATE-03 discharge of the Phase 15 split): open the viewer in CDP with non-loopback requests blocked and assert zero blocked requests while layers render.

### Reproducibility, Parity & Perf
- "Re-bake reproduces identical SHA-256" offline-honest: `--redecode` from the pin's stored raw bytes reproduces `featuresSha256` byte-exactly (no network), and a fresh `generate-world` run reproduces the three output hashes; gate row runs both. No live re-bake required (Geofabrik drift makes it non-reproducible).
- Parity (extract ≡ viewer ≡ game): one gate row recomputes from the single active pin — feature/kind counts and bbox extents equal between the extract file, the viewer's fetched data (same files via `/__extract/`), and the generated map (road edge count vs `map.roads`/sidecar graph; spawn + a spot building present in both).
- Perf reality recorded honestly: only `nvidia|ampere|` present; the Intel leg is BLOCKED-ENV on this machine (schema-2 exact-key selection), and the NVIDIA leg currently fails its recorded ceiling even for pristine metro (machine state). Gate keeps tamper-refusing recompute, fails closed when a ceiling is missing/mismatched, records BLOCKED-ENV with evidence, and **never re-records or weakens a ceiling to pass**.
- SC5 closure: the gate proves the mechanism (both adapter entries loaded, exact-key selection, tamper fixture fails recompute, present-adapter runs measured PASS/FAIL/BLOCKED-ENV with evidence); the both-adapter numeric PASS is recorded as an environment-blocked verification item in the milestone audit with the command to run on an Intel machine. SC5 is NOT declared fully met.

### OpenCode's Discretion
- Exact row ids/markers, scripted drive route parameters, timebox values, check section ordering, blocked-network harness details.

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `tools/run-verify-gate.js` (11-row gate) + `toolkit/lib/verify.js` scenarios (title/select/direct-url/boot/walk/drive/drive-stop/perf) + `toolkit/lib/serve-contract.js` (3-world contract).
- `tools/check-putrajaya-world.js` (14 sections, EXPECTED_OUTPUTS re-locked to the filler map `59a9eecd…` after the per-rect fix; --self-check 8 mutations), `tools/check-viewer.js` (8 marks + self-check), `tools/check-bake-extract.js --final-pin` (24 checks), `tools/check-capture.js` (333/333).
- `tools/patch-worlds.js` + `tools/patch-empty-colliders.js` (round-trip hashes recorded in 16/17 summaries), `assets-src/perf/perf-ceiling.json` (schema-2 entries).
- Viewer mounts `/__viewer/` + `/__extract/` in `toolkit/lib/serve.js` (blocked-network smoke target).

### Established Patterns
- Measured-not-declared, fail-closed gates with a negative fixture per marker; the v2.0 gate is the shape to extend.
- Never weaken a ceiling to pass; BLOCKED-ENV is recorded, not converted to PASS or FAIL-by-machine-noise.
- Reproducibility via SHA-256 comparisons, offline legs preferred over network legs.

### Integration Points
- `package.json` verify:gate script and row registry; gate consumes final builds from `builds/putrajaya_test`, `builds/ampang`, `builds/metro` (deploy if stale inside the gate task).
- Milestone audit (`gsd-audit-milestone`) consumes this phase's gate evidence + the BLOCKED-ENV perf record.

</code_context>

<specifics>
## Specific Ideas

- Research skipped for this phase (justified): ROADMAP's research flag marks Phase 18 as standard patterns; gate design derives from on-disk research of Phases 15–17 (viewer smoke split in 15-VALIDATION, gate row shape in 16/17 VALIDATION, perf semantics in 17-DRIVE-STOP).
- The blocked-network smoke must be a real browser run (CDP request interception) proving the viewer renders with zero off-origin requests, not a static scan restated.
- The metro-tree negative fixture is the sharpest fail-closed proof: a served map whose name disagrees with the URL world must FAIL the binding row, never silently pass.

</specifics>

<deferred>
## Deferred Ideas

- Intel-adapter numeric perf PASS (no Intel GPU on this machine) — recorded environment-blocked item for the milestone audit with the exact command.
- Re-recording NVIDIA perf ceiling (only on a quiet machine / different hardware, never to pass a gate).
- Any further building fidelity (podium parts, class-aware heights) and junction clustering polish (POLISH-01/02) if post-gate evidence calls for them.

</deferred>
