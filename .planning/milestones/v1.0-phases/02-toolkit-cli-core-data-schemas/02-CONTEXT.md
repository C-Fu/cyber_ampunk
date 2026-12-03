# Phase 2: Toolkit CLI Core & Data Schemas - Context

**Gathered:** 2026-11-24
**Status:** Ready for planning
**Discuss mode:** smart discuss (interactive questions unavailable this session — autonomous fallback applied per gsd-autonomous contract; all decisions recorded with reversal paths)

<domain>
## Phase Boundary

A single Node CLI (`toolkit`) owns every modding operation with structured JSON output: extract (bundle/GLB/map-data summaries), validate (schema checks with field-level errors), pack (assemble a mod directory into a deployable overlay), deploy (install an overlay into a generated copy of captures/live/ — never mutating the pristine capture), serve (localhost server for a deployed copy), and doctor (workspace health). Plus zod-first JSON Schemas for the remaining data formats (missions, races, sigils, playlist, voice manifest) so validation covers all moddable data.

Out of scope: verification hardening (Phase 3), MCP layer (Phase 4), asset pipeline (Phase 5), map content (Phase 6).

</domain>

<decisions>
## Implementation Decisions

### CLI shape & invocation
- New `toolkit/` directory at repo root; invocation `node toolkit/index.js <verb> [args]` with npm-script wrappers (`npm run tk -- <verb>`). Existing tools/ scripts stay as-is (they are analysis artifacts; the CLI is the product surface). — Reversibility: reversible — directory rename + script edit, no external consumers yet.
- Structured output contract (CLI-08): every verb prints exactly one JSON object to stdout — `{ok: boolean, verb: string, ...payload}`; human-readable rendering only via a `--pretty` flag; exit 0 success / 1 operation failure / 2 harness error (repo convention). MCP (Phase 4) is a thin wrapper over these JSON outputs.

### Deploy strategy
- `toolkit deploy` performs a full recursive copy (`fs.cpSync`) of captures/live/ into a generated `builds/<name>/` directory, then applies the mod overlay on top (overlay paths mirror captures/live/ relative paths — CLI-03). The pristine capture is never written to; `toolkit doctor` proves it hash-identical via Phase 1's baseline manifest. Hardlink/junction optimization is deferred — revisit only if Phase 3's verify loop is too slow. — Reversibility: reversible — the copy mechanism is internal; the deployed-dir layout is the contract.

### Serve scope
- `toolkit serve` generalizes tools/serve.mjs: serve any directory (default: the latest deployed build) on a configurable port, with the same MIME map and path-safety rules. The URL contract matches the game's fetch expectations exactly (docs/engine/map-discovery-verdict.md). Per-request path rewriting (dual-map SEL-02 groundwork) is explicitly NOT in this phase — it is Phase 6 territory. — Reversibility: costly — the served URL contract is what the game and the verify harness consume; changing it later re-touches Phase 3's scenarios and Phase 6's dual-map design. Rationale: keeping serve a dumb static server now means Phase 6 decides the routing strategy with the verdict in hand, without having accidentally baked one in.

### Data schema derivation
- Strictly data-driven from captured originals (the Phase 1-proven pattern): zod schemas for missions.json, races.json, sigils.json, playlist.json, voice manifest, each validating its captured file with zero errors and emitting a JSON Schema artifact. The deobfuscated bundle is cross-checked where cheap (enum sets like mission rule keys observed in data: pace/slack/drift/time/zone/damage/crashes/minSpeed/topSpeed/noNitro/smash/chain) but bundle RE is not a gate — data is ground truth. — Reversibility: reversible — tightening schemas later cannot break validation of the captured originals.

### Decided autonomously
- [CLI shape] Q: "Where does the CLI live?" → Selected: "toolkit/ directory, node toolkit/index.js <verb>, npm run tk wrappers" — rename + script edit, no consumers yet
- [CLI shape] Q: "Output contract?" → Selected: "one JSON object per invocation, {ok, verb, ...}, exit 0/1/2, --pretty for humans" — internal shape, MCP wraps it later
- [Deploy copy] Q: "Copy strategy?" → Selected: "full fs.cpSync copy into builds/<name>/, overlay applied on top" — swap the copy function without changing the deployed layout
- [Schema derivation] Q: "Derivation depth?" → Selected: "strictly data-driven; bundle cross-check documented as practice, not gate" — additive-only tightening

### the agent's Discretion
- Internal module layout inside toolkit/ (one file per verb vs grouped)
- builds/ directory naming convention (default builds/<name>/, gitignored)
- Exact doctor report fields beyond the required ones (hashes, schema coverage, decoder presence, browser availability)

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `tools/schemas/map-schema.js`, `kit-schema.js`, `emit.js` — Phase 1 zod-first pattern to replicate for the five data formats; emit.js is the emission template
- `tools/check-capture.js` — the mutation check doctor must call (VER-03 wiring)
- `tools/serve.mjs` — MIME map + path-safety rules to generalize into `toolkit serve`
- `tools/probe-map-discovery.js` — the CDP boot pattern Phase 3 builds on; serve must keep its URL contract
- `data/capture-baseline.jsonl` — doctor's hash reference

### Established Patterns
- Exit codes 0/1/2 with async-IIFE `.catch` → HARNESS ERROR → exit 2
- `node:` prefixed imports, purpose header on line 1
- zod-first schemas with in-memory negative cases in the validation script
- JSON Schema artifacts emitted (2-space indent) and committed; regeneration via npm script

### Data shapes verified this session
- missions.json: 17 objects — id, name, icon, tier (1-3), from (pops/lux/fuse/rio/nyx), brief, text, start [x,z], route [[x,z]…], rules (subset of: pace, slack, drift, time, zone, damage, crashes, minSpeed, topSpeed, noNitro, smash, chain)
- races.json: 23 objects — icon, from, race, id, name, tier, brief, start, route, rules (subset of pace/slack)
- sigils.json: 54 objects — id, icon, name, color (#hex), lore, anchor [x,z]
- playlist.json: {station, license, tracks: [{display, title, artist, file, duration, page}]} — 15 tracks
- voice/manifest.json: {lines: {fnvHash: {dur: number, v: string}}} — 155 entries

### Integration Points
- Phase 3 verify consumes `toolkit serve` + `toolkit deploy` (fresh-profile boot scenarios)
- Phase 4 MCP wraps every verb's JSON output — the output contract must stay machine-parseable (single JSON object, no interleaved prose on stdout; logs go to stderr)

</code_context>

<specifics>
## Specific Ideas

- The deploy overlay must mirror captures/live/ paths exactly (CLI-03) — an overlay is a directory whose relative paths replace/add files in the deployed copy.
- doctor confirms the pristine capture is hash-identical after pack+deploy (success criterion 3).

</specifics>

<deferred>
## Deferred Ideas

- Per-request path rewriting in serve (dual-map switching) — Phase 6, after SEL-02 strategy is decided
- Hardlink/junction deploy optimization — revisit if Phase 3 verify loop is slow

</deferred>
