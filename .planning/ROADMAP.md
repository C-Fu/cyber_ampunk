# Roadmap: Threejs-Punk Ampang — Engine Docs, Modding Tooling & Localized Map

## Milestones

- ✅ **v1.0 MVP** — Phases 1–6 (shipped; archive: [milestones/v1.0-ROADMAP.md](milestones/v1.0-ROADMAP.md))
- ✅ **v1.1 Dual-World Routing** — Phases 7–9 (shipped; dual-world serve + Ampang map v1)
- ✅ **v2.0 Title-First Boot & Ampang Map v2** — Phases 10–13 (shipped 2026-12-06; archive: [milestones/v2.0-ROADMAP.md](milestones/v2.0-ROADMAP.md), requirements: [milestones/v2.0-REQUIREMENTS.md](milestones/v2.0-REQUIREMENTS.md), audit: [milestones/v2.0-MILESTONE-AUDIT.md](milestones/v2.0-MILESTONE-AUDIT.md))
- ✅ **v2.1 Putrajaya Test World** — Phases 14–18 (shipped 2026-12-08; pinned Putrajaya extract, offline viewer, three-world routing, collidable fillers, 35-row gate; archive: [milestones/v2.1-ROADMAP.md](milestones/v2.1-ROADMAP.md), requirements: [milestones/v2.1-REQUIREMENTS.md](milestones/v2.1-REQUIREMENTS.md), audit: [milestones/v2.1-MILESTONE-AUDIT.md](milestones/v2.1-MILESTONE-AUDIT.md))

## Phases

Full phase detail lives in the per-milestone archives above. Phase directories are kept under `.planning/phases/` until the next cleanup.

## Next

- **GATE-05 Intel leg** (blocked-env): run `node toolkit/index.js verify builds/putrajaya_test --scenario perf --map-name putrajaya_test --ceiling assets-src/perf/perf-ceiling.json` on an Intel-Gen9 machine. Never re-record or weaken a ceiling to pass.
- Carried v2.0/v2.1 candidates: moving train colliders, MCP/CLI parity, station vertex compaction, Intel perf repeat artifacts, Nyquist `VALIDATION.md` reconciliation, gate registry self-check rows, still.source metadata re-record.
- Start the next milestone with `/gsd-new-milestone` (questioning → research → requirements → roadmap).
