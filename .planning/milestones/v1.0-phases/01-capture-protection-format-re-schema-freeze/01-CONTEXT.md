# Phase 1: Capture Protection & Format RE / Schema Freeze - Context

**Gathered:** 2026-11-24
**Status:** Ready for planning

<domain>
## Phase Boundary

Protect the capture (SHA-256 baseline manifest + mutation guard covering command, pre-commit hook, and audit), reverse-engineer map.json/kit.json via webcrack (full deobfuscated tree committed), freeze JSON Schemas (zod-first, emitted JSON Schema committed), prove byte-identical round-trip of `metro/map.json`, and deliver the map-discovery RE verdict (static bundle reading + runtime CDP network probe + directory experiment) plus the map/city-kit engine doc.

Out of scope: CLI verb structure (Phase 2), verify harness hardening (Phase 3), any real Ampang map content (Phase 6).

</domain>

<decisions>
## Implementation Decisions

### Schema authoring source
- **D-01:** zod-first — zod schemas in the toolkit source are the single source of truth; JSON Schema files (`schemas/map.json`, `schemas/kit.json`) are generated artifacts, committed for docs/MCP resources. Matches the PROJECT.md Key Decision "zod as single schema source". Phase 1 must therefore include a minimal zod→JSON Schema emission step (zod v4's `z.toJSONSchema()`); hand-massage emitted files only where zod output is lossy, and record any such gaps. — **Reversibility:** costly — Phase 2 CLI validate and Phase 4 MCP resources both consume the emitted schemas; switching the source of truth later re-touches every consumer.

### Deobfuscation artifacts in git
- **D-02:** The FULL webcrack deobfuscated tree is committed to git (not just referenced slices). Engine-doc cross-references (DOCS-05) cite file:line paths that are reproducible from the committed tree without a regeneration step. Rationale accepted by user: maximum reproducibility; repo is personal-use, same legal category as the already-tracked bundle copy in `data/`. Keep the full tree regenerable (documented webcrack version + command) so a future rebuild can refresh it. webcrack 2.16.0 is available locally. — **Reversibility:** reversible — removing the tree later only breaks doc references that cite its paths.

### Mutation guard scope & trigger
- **D-03:** The SHA-256 baseline manifest covers `captures/live/` ONLY (the 124 MB modding baseline). `captures/wayback/` and `upstream-threejs-conference/` are excluded (comparison artifact / re-fetchable clone).
- **D-04:** The mutation guard runs at three levels: (1) a standalone check command, (2) a git pre-commit hook that blocks commits when `captures/live/` hashes diverge from the manifest, and (3) a scheduled/manual full audit script. The Phase 1 deliverable builds all three; Phase 2 wires the check into `toolkit doctor`. Note: `captures/` is gitignored, so the committed manifest is the only git-side record of capture integrity. Pre-commit hook hashing 124 MB costs seconds per commit — accepted. — **Reversibility:** reversible — hooks and commands are independent scripts.

### Map-discovery RE depth
- **D-05:** The SEL-01 verdict is built from three evidence layers: (1) static analysis of the deobfuscated bundle (cityApi / fetch template call sites), (2) a runtime CDP network-watch boot proving which map files the game actually fetches, and (3) a sandboxed directory experiment — add a second `maps/<name>/` directory in a THROWAWAY deployed copy (never the pristine capture) and observe whether the game lists/loads it. The experiment must run against a generated copy (Phase 2's deploy concept, implemented here as a one-off script if needed), not against `captures/live/`. — **Reversibility:** reversible — all evidence gathering; only the verdict document persists.

### the agent's Discretion
- Exact webcrack invocation flags/output directory layout (e.g. `deobfuscated/` at repo root) — agent's choice, but it must be documented and stable enough for doc cross-references.
- Zod schema module layout (one file per format vs grouped) — agent's choice; Phase 2 will reorganize if needed.
- The audit script's cadence (manual invocation documented vs scheduled task) — default to a documented manual script.
- Whether the byte-identical round-trip gate lives as a tools/ script or inside the emerging toolkit — Phase 2 formalizes the toolkit; Phase 1 only needs the proof.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project planning
- `.planning/REQUIREMENTS.md` — v1 requirements DOCS-01/03/05, SEL-01 mapped to this phase
- `.planning/ROADMAP.md` §Phase 1 — goal, success criteria, 4 plan seeds
- `.planning/PROJECT.md` — constraints (compatibility, fragility, legal), Key Decisions table
- `.planning/research/SUMMARY.md` + `FEATURES.md` + `PITFALLS.md` — milestone research the roadmap was built from
- `.planning/codebase/ARCHITECTURE.md` — bundle chunk layout, game subsystems, cityApi (kind "metro") observations
- `.planning/codebase/STACK.md` — decoders, asset formats, version pins
- `.planning/codebase/CONVENTIONS.md` — tools/ script conventions (exit codes, harness patterns) this phase's scripts must follow

### Captured data (RE subjects)
- `captures/live/maps/metro/map.json` (~987 KB, minified) — map format: version, name, scale, image, bounds, texture, minimap, groundY, waterY, spawn, downtown, nodes (866 × [x,z,w]), roads, buildings, towers, fillers, highways, bridges, seawalls, guardrails, lamps, props, wires, signs, screens, landmarks{assets[3], placements 288}
- `captures/live/models/game/city/kit.json` (~60 KB, 1-space indented) — kit format: version, palette (61 materials), buildings (21), towers (24), props (11, with lods), signs (23)
- `captures/live/assets/index-BF0aHqAk.js` — live bundle, webcrack input (see asset manifest for exact name)
- `data/index-CWmbkX4C.bundle.js` — Wayback bundle copy (provenance comparison)

### Existing tooling (reusable patterns)
- `tools/serve.mjs` — dependency-free static server for CDP boot experiments
- `tools/verify-boot.js` — Playwright/CDP boot verification pattern (top-level async IIFE, exit codes, event capture) to extend for the network probe
- `tools/extract-live-assets.js`, `tools/resolve-dynamic-templates.js` — bundle regex-scanning precedents

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `tools/verify-boot.js` — CDP boot harness (connectOverCDP against a running Chrome, console/page/request error capture, polling-with-deadline). The network-watch probe for D-05 layer 2 extends this pattern.
- `tools/serve.mjs` — serves the capture for offline boots; also serves any throwaway deployed copy for the directory experiment.
- `tools/parse.js` balanced-bracket scanner — proven technique for slicing structures out of the minified bundle when webcrack output needs targeted confirmation.
- `data/asset-manifest.txt` + full live capture in `captures/live/` — complete file inventory for the SHA-256 manifest.

### Established Patterns
- tools/ scripts are self-contained, `node:`-prefixed core imports, purpose header on line 1, exit codes encode outcome (0 success / 1 failure / 2 harness error), top-level async IIFE with `.catch` HARNESS ERROR pattern. New Phase 1 scripts (manifest check, round-trip gate, network probe) follow this.
- SHA-256 byte-identity is the established proof convention (used for WASM decoder verification).
- Git identity: repo-local `user.name "C-Fu"` / `adri.mcmcm@gmail.com` already configured.

### Integration Points
- `.gitignore` currently excludes `captures/` — the baseline manifest (committed) becomes the integrity record; the pre-commit hook is the enforcement point.
- Phase 2 consumes: emitted schemas/ (zod source), the manifest check command, the deobfuscated tree for further RE.
- webcrack 2.16.0 is installed and available via npx.

</code_context>

<specifics>
## Specific Ideas

- The directory experiment for map discovery must never touch the pristine capture — throwaway copy only (this is the deploy-before-Phase-2 seed).
- Engine doc cross-references must cite deobfuscated file:line so knowledge survives rebuilds (fragility constraint).
- zod's JSON Schema emission edge cases (unions, transforms) are expected; hand-massaging is allowed but gaps must be recorded.

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope.

</deferred>

---

*Phase: 1-Capture Protection & Format RE / Schema Freeze*
*Context gathered: 2026-11-24*
