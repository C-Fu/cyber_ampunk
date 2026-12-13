# Requirements: Threejs-Punk Ampang

**Defined:** 2026-12-09
**Milestone:** v2.2 Creation Tool UI
**Core Value:** Driving through a recognizable, cyberpunk-styled Ampang/KLCC map in the captured game build — the map must load and be playable in the existing game without rebuilding it; map/content changes stay data-driven (exceptions are guarded, revertible overlay-entry splices only; the capture stays byte-pristine).

## v2.2 Requirements

Requirements for this milestone (user-scoped 2026-12-09 from the reconciled research in `.planning/research/SUMMARY.md`). Each maps to exactly one roadmap phase.

### Location Input

- [ ] **LOC-01**: User can search a place name on the create page and see results listed; search is explicit-submit only (no autocomplete), serialized at ≤1 request/second, cached, identifies the app (browser UA/Referer + email param), shows OSM attribution, and clicking a result centres the pick map on its POINT (the result bbox only fits the camera, never becomes the world extent)
- [ ] **LOC-02**: User can enter raw lat/lon manually (range-validated, same pipeline as a search result)
- [ ] **LOC-03**: A one-function seam exists to switch geocoding to a server-side `/__geocode` proxy (recorded behaviour switch, same client interface) if browser-direct Nominatim is rejected in practice

### Bbox Pick & Size

- [ ] **PICK-01**: User can drag a rectangle on the pick map (north-up, pitch 0, dragPan disabled during drag) with a live rectangle and size readout in metres
- [ ] **PICK-02**: User can choose preset window sizes (800×800, 2400×2000) or a custom W×H validated in the 400–4000 m envelope, with the preview showing the square `texture.bounds` consequence for non-square windows
- [ ] **PICK-03**: The pick surface works without a basemap: graticule, scale bar and centre marker on a blank canvas (no external tile host beyond the allowed Nominatim/attribution set)
- [ ] **PICK-04**: User can resize the drawn rectangle with handles (bbox adjust without redrawing)

### Jobs

- [ ] **JOBS-01**: Dev-only `/__jobs` control plane on `toolkit serve` (off by default via `--jobs`): loopback + Host + Origin + JSON content-type checks, 16 KiB body cap, closed input schema; per-stage fixed argv templates with `shell:false`, server-derived output directories under a creation root (never echoed from the request body)
- [ ] **JOBS-02**: One job exposes stage-level progress (validate → bake → generate → census) with elapsed time and a display-only log tail, consumed by polling; a second submission queues rather than racing (see JOBS-04)
- [ ] **JOBS-03**: User can cancel a running job and the whole process tree dies (shared `killTree`; osmium is a Windows grandchild) with its output directory cleaned
- [ ] **JOBS-04**: Jobs queue: submissions run in order, each in its own output directory, with no concurrent writes to shared state

### Results

- [ ] **RESULT-01**: After a job completes, the UI shows a census summary of the generated world (building/road counts, height-fallback share surfaced honestly, skipped coverage)
- [ ] **RESULT-02**: User can auto-open the viewer on the new world via `?pin=` (existing `/__extract/${` template and both fetches preserved), backed by a creation-root mount fallback so the Putrajaya pointer never moves
- [ ] **RESULT-03**: User can deploy the generated world with one click (genTree override into `builds/creation` reusing world id `putrajaya_test`) and receives an honest launch hint (serve command shown; no server-side process launching)
- [ ] **RESULT-04**: User can compare the new world against the pinned Putrajaya extract side by side (counts/extents and a visual view)
- [ ] **RESULT-05**: The title shell exposes a MAP VIEWER link that opens the viewer, without regressing title-first zero-preload, the exactly-three-card contract, or the roving-focus/Enter behaviour
- [ ] **RESULT-06**: The viewer lets the user pick which map to view from the available pins (default = active pin), driven by a served index rather than a hardcoded single pin
- [ ] **RESULT-07**: The generated world can draw a smooth neon centerline overlay along drivable roads using engine `wires`: polylines are Chaikin-smoothed for the visual layer only (the gameplay graph, spawn and colliders stay byte-identical), the overlay is opt-in per world and adds no colliders or gate changes (evidence: `.planning/research/VECTOR-ROADS-SPIKE.md`)

### Checks & Proof

- [ ] **PROOF-01**: `check-create-ui` scans the create page allowing exactly `nominatim.openstreetmap.org` and the ODbL attribution URL (no basemap/CDN/key tokens), and a bbox-math mirror self-check covers lat/lon order, degrees-vs-metres and the square-bounds consequence
- [ ] **PROOF-02**: `check-jobs` proves validation negatives (out-path traversal, world-name regex incl. Windows reserved names, argv-injection attempts, wrong Origin/Host, oversized body), the control-plane serve-contract probes, and that cancel kills the tree
- [x] **PROOF-03**: One fresh-location end-to-end proof runs in-phase: pick → job → census → viewer shows it → deploy → game boots and drives on `builds/creation`; the Putrajaya pin pointer and gate hashes are unchanged and existing rows stay green
- [ ] **PROOF-04**: Stage-progress evidence is recorded from a real job run as a multi-stage progress timeline artifact in the phase dir (RE-SCOPED 2026-12-10 with user sign-off: the original 'multi-minute' threshold is unmeetable - the optimized pipeline completes the Merdeka job in 69 s and the full Putrajaya window in 12 s via the osmium path; the artifact records stage transitions with elapsed ms, poll interval and the measured durations)

## Future Requirements

Deferred. Tracked but outside this roadmap.

### Carried

- **CARRY-01**: GATE-05 Intel perf leg (needs Intel-Gen9 hardware; exact command in ROADMAP.md)
- **CARRY-02**: Gate registry self-check rows for spawn-road/parity/reproducibility
- **CARRY-03**: `still.source` metadata re-record
- **CARRY-04**: Nyquist `VALIDATION.md` reconciliation (validate-phase)
- **CARRY-05**: Moving train colliders; MCP/CLI parity; station vertex compaction; Intel perf repeat artifacts
- **CARRY-06**: Drive-stop judgement-call sign-offs (absolute tolerance at 0 prior; fail-closed prior)

## Out of Scope

| Feature | Reason |
|---------|--------|
| Fourth world id registration / another `Rm` splice | Frozen three-world allowlist; creation reuses `putrajaya_test` in `builds/creation` (recorded in research) |
| Live basemap tiles on the pick map | One-host rule (Nominatim + attribution only); blank canvas with graticule is the design |
| Autocomplete geocoding / search-as-you-type | Nominatim policy explicitly forbids autocomplete |
| Desktop app wrapper (Electron/Tauri) | User chose the viewer-tree web page |
| Accounts, uploads, remote sharing of generated worlds | Personal-use, local-first project; ODbL/game-asset constraints |
| Free-form polygon picking (non-rectangular windows) | The world contract is a rectangular bbox with square texture bounds |
| Game-side UI for the creation tool | Tool runs in the browser against the local toolkit; the game only receives deployed worlds |
| New map fidelity work (podium parts, junction clustering), Intel perf leg, Nyquist reconciliation | Carried candidates, not scoped into v2.2 |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| JOBS-01 | Phase 19 | Pending |
| JOBS-02 | Phase 19 | Pending |
| JOBS-03 | Phase 19 | Pending |
| JOBS-04 | Phase 19 | Pending |
| LOC-01 | Phase 20 | Pending |
| LOC-02 | Phase 20 | Pending |
| LOC-03 | Phase 20 | Pending |
| PICK-01 | Phase 20 | Pending |
| PICK-02 | Phase 20 | Pending |
| PICK-03 | Phase 20 | Pending |
| PICK-04 | Phase 20 | Pending |
| RESULT-01 | Phase 21 | Pending |
| RESULT-02 | Phase 21 | Pending |
| RESULT-03 | Phase 21 | Pending |
| RESULT-04 | Phase 21 | Pending |
| RESULT-05 | Phase 21 | Pending |
| RESULT-06 | Phase 21 | Pending |
| RESULT-07 | Phase 21 | Pending |
| PROOF-01 | Phase 22 | Pending |
| PROOF-02 | Phase 22 | Pending |
| PROOF-03 | Phase 23 | Complete (re-certified: see 23-CERTIFICATION.md) |
| PROOF-04 | Phase 22 | Pending |

**Coverage:**
- v2.2 requirements: 22 enumerated IDs - LOC x3, PICK x4, JOBS x4, RESULT x7, PROOF x4 (RESULT-05/06 added 2026-12-09; RESULT-07 vector-road overlay adopted 2026-12-09)
- Mapped to phases: 22
- Unmapped: 0 ✓
- PROOF-03 reassigned to Phase 23 (2026-12-13 milestone audit: `existing rows stay green` not certified; Phase 22 proved the E2E, pointer immutability and deploy identity)

---
*Requirements defined: 2026-12-09*
*Last updated: 2026-12-13 after the v2.2 milestone audit (PROOF-03 gap closure phase 23 created)*
