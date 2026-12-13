# Phase 21: Handoff & Deploy - Context

**Gathered:** 2026-12-09
**Status:** Ready for planning

<domain>
## Phase Boundary

User can take a finished job from summary to playable: read the census, open the viewer on the new world, deploy it into a scratch build with one click, and get the exact launch hint. Requirements: RESULT-01..07. Delivers the create→job wiring + results panel, the `?pin=&root=` viewer handoff, the viewer map picker (`/__creation/index.json`), the compare view, the title-shell MAP VIEWER link, the deploy action into `builds/creation` (world id `putrajaya_test`), the launch hint, and the smoothed neon centerline overlay (RESULT-07). Gate rows/E2E are Phase 22.

Locked inputs: `/__jobs` API + creation root (Phase 19), create page selection model + URL state (Phase 20), deployThreeWorld + `--from-world` research reconciliation, Putrajaya pointer/tree never touched, exactly-3-card shell + zero-preload invariants, check-viewer scope untouched.

</domain>

<decisions>
## Implementation Decisions

### Create→Job Wiring & Results Panel
- A Create world button POSTs `{kind:"world", world:"putrajaya_test", pin|center+bbox}` from the current selection (fixed world name = deploy identity; pin when a creation pin is selected, else center+bbox); disabled with an inline reason when no selection exists.
- Results panel polls `GET /__jobs/<id>` every 1 s: stage, elapsed, capped log tail, Cancel button; states queued/running/done/failed/cancelled with locked copy; polling stops at terminal states.
- Census summary on done: from the job sidecar (status payload `result` or `GET /__jobs/<id>/summary`): buildings, roads, drivable, water, filler rects, height histogram with the fallback share PROMINENT, dropped/clipped counts, output hashes; a definition list, never paraphrased away.
- Failed: stage + exit code + last ~20 log lines, the job dir path (kept), and Retry re-submitting the same validated request as a NEW job (queue applies); no auto-retry.

### Viewer Handoff, Map Picker & Compare
- Viewer reads `?pin=<name>&root=creation` and `?pin=<name>` keeping the existing `/__extract/${pin}/features.geojson` template and both fetches; the results panel's Open viewer button opens `/__viewer/?pin=<creation pin>&root=creation`; the Putrajaya pointer is never written.
- Map picker: a viewer-panel list of the Putrajaya active pin plus every pin under the creation root, served by a new `GET /__creation/index.json` (names with dates/counts); choosing one reloads through the same template with `root`; default = current `?pin=`/active pin.
- Compare: a toggle with (a) counts/extents table for the selected pin vs the pinned Putrajaya extract (buildings/roads/water/bbox span + deltas) and (b) a visual view as two viewer instances side-by-side with independent cameras plus an optional synced-camera toggle.
- Title shell: one `<a href="/__viewer/">MAP VIEWER</a>` link in the footer area - no new button/card; exactly-3-card, roving focus and zero-preload invariants kept; `check-title-layout` extended to assert presence + invariants.

### Deploy, Launch Hint & Vector Overlay
- Deploy: `POST /__jobs/<id>/deploy` (or `toolkit deploy mods/ampang builds/creation --map putrajaya_test --from-world <creation world>`) assembling `builds/creation` with the generated tree as the putrajaya_test world (genTree override; metro from pristine capture, ampang from overlay), returning `{build, worlds, entry}`; the Putrajaya build and pin stay untouched.
- Launch hint after deploy: exact copyable commands `node toolkit/index.js serve builds/creation --port 8765` and `http://localhost:8765/?map=putrajaya_test`; nothing launched server-side.
- Vector overlay (RESULT-07): generation emits `map.wires` (opt-in flag or default ON for the create flow) from Chaikin-smoothed (2 iterations) drivable-road polylines at y = 0.3, sag 0.1; the gameplay graph/spawn/colliders are byte-identical (check asserts roads/spawn/fillers/sidecar identical vs no-wires run, only `map.wires` and hashes differ); viewer toggle if the engine layer is toggleable, else baked in and documented.
- Checks in-phase: wires-visual-only invariant (with/without --wires), creation index shape, deploy --from-world tree asserts (metro pristine, ampang overlay, world named putrajaya_test), title-link + check-title-layout invariants, viewer `?pin=&root=` static assertions.

### OpenCode's Discretion
- Panel markup, polling implementation details, index.json exact fields, compare table layout, synced-camera mechanics, wires density/height fine-tuning within the spike evidence, check file split.

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- Phase 19: `toolkit/lib/jobs.js`/`proc.js` (`/__jobs` API, status payload, creation root, deploy target hooks), `/__creation/` mount.
- Phase 20: `toolkit/viewer/create.js` (selection `{centre,w,h,sourceBbox}`, `bboxFromSelection`, URL state, `geocode()` seam), `create.css` tokens, `check-create-ui.js`.
- `toolkit/lib/deploy.js` `deployThreeWorld` (genTree at :347 - the `--from-world` override point), `toolkit/lib/worlds.js`, `toolkit/lib/serve.js` mounts.
- `toolkit/viewer/app.js` (pin fetch template + height ramp + height-source toggle; the `?pin=`/`root` reader and compare instances extend it), `tools/check-viewer.js`, `tools/check-putrajaya-world.js` (hash/invariant patterns), `tools/check-title-layout.js` (3-card invariants), `mods/ampang/overlay/index.html` (title shell footer).
- `builds/vec-spike` evidence + `.planning/research/VECTOR-ROADS-SPIKE.md` (wires injection recipe, measured smoothing decision).

### Established Patterns
- Measured-not-declared invariants with negative fixtures; recorded splits when browser proof is deferred.
- Hash-identity comparisons for "only X changed" claims (wires-visual-only, metro pristine).
- Never weaken a gate; the Putrajaya pointer/tree hashes are the guard.

### Integration Points
- `generate-world` gains the wires stage; `deploy.js` gains the `--from-world` override; `serve.js` gains `/__creation/index.json`; the viewer gains pin/root/picker/compare; the title shell gains the footer link; `check-*` scripts are extended; Phase 22 turns them into gate rows.

</code_context>

<specifics>
## Specific Ideas

- The census panel is the honesty surface: the fallback share is shown as prominently as the building count (the 95.7% reality from the Putrajaya pin).
- Deploy never launches anything: the hint is copyable text, keeping process control inside the `/__jobs` plane.
- The wires overlay is opt-in and provably visual-only: the check diffs the world with/without it and requires every other artifact identical.

</specifics>

<deferred>
## Deferred Ideas

- Gate rows, E2E boot+drive proof, progress evidence, browser-level proof (Phase 22).
- Any new world id or fourth world (out of scope per research).

</deferred>
