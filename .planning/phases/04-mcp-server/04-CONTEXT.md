# Phase 4: MCP Server - Context

**Gathered:** 2026-11-24
**Status:** Ready for planning
**Discuss mode:** smart discuss (interactive questions unanswered this session — autonomous fallback; decisions recorded with reversal paths)

<domain>
## Phase Boundary

A thin, stateless stdio MCP server exposing the mod loop (list → validate → pack → deploy → verify) as ≤15 coarse tools over the CLI core, plus read-only resources for schemas and engine docs. Tools contain no logic duplicated from the CLI — they spawn `node toolkit/index.js <verb>` and relay its JSON output. No logic moves into the MCP layer.

Out of scope: new CLI verbs, map/asset content (Phases 5/6), serve-tunneling through MCP.

</domain>

<decisions>
## Implementation Decisions

### Implementation approach
- Hand-rolled JSON-RPC 2.0 stdio server (zero new dependencies, ~200 lines): newline-delimited JSON-RPC over stdin/stdout with the MCP handshake (initialize → initialized), tools/list, tools/call, resources/list, resources/read. All logging to stderr (MCP-04: no stdout corruption — stdout carries ONLY protocol messages). — Reversibility: reversible — the tool table and spawn logic are data; swapping to @modelcontextprotocol/sdk later is a transport rewrite, not a logic rewrite. Rationale: the repo's zero-dependency tools/ culture (serve.mjs precedent), the protocol surface needed here is small, and MCP-02's "no duplicated logic" is structurally enforced by spawning the CLI rather than inlining.

### Tool surface
- The 7 table-stakes tools from REQUIREMENTS (MCP-01) as thin CLI wrappers: list_assets (walk captures/live + mods/ → JSON), get_asset_info (toolkit extract), validate_data (toolkit validate), pack_deploy (pack + deploy chained), verify_boot (toolkit verify --scenario boot), read_extracted_data (read data/ JSONs), get_modding_guide (docs listing + guide). 7 tools total — well under the 15 cap. — Reversibility: costly — the tool names/shapes are the agent-facing contract; changing them re-touches any agent config that references them.

### verify_boot latency
- verify_boot runs the full boot verify synchronously (~5-40s) and returns the complete verdict JSON. Agents in the mod loop need the verdict, not a job handle; the CLI already bounds it with timeouts. Document the expected duration in the tool description. — Reversibility: reversible — swap to async job semantics later without changing the tool name.

### Resource surface
- resources/list: schemas/*.schema.json + docs/engine/*.md + docs/*.md (capture-integrity, deobfuscation); resources/read serves file contents. get_modding_guide is a TOOL returning a curated guide document (mod-directory layout, the 7 schemas, the verify loop, the SEL-01 verdict's consequences) backed by a committed docs/modding-guide.md. — Reversibility: reversible — resource URIs are additive.

### Decided autonomously
- [Implementation] Q: "SDK or hand-rolled?" → Selected: "hand-rolled JSON-RPC stdio, zero deps" — transport rewrite only if swapped; tool table/spawn logic unchanged
- [verify_boot] Q: "sync or async?" → Selected: "synchronous full verdict (~5-40s), duration documented in tool description" — swap to async later without renaming
- [Resources] Q: "What do resources expose?" → Selected: "schemas + docs files as read-only resources; get_modding_guide backed by committed docs/modding-guide.md" — URIs are additive

### the agent's Discretion
- JSON-RPC framing details (newline-delimited), spawn timeout values, resource URI scheme (file: vs custom)

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `toolkit/index.js` + lib/* — every verb already returns the {ok, verb, ...} JSON envelope; MCP tools spawn it and relay
- `tools/schemas/*` + `schemas/*.schema.json` — resource content
- `docs/engine/*.md`, `docs/capture-integrity.md`, `docs/deobfuscation.md` — resource + guide content
- `mods/test-mod`, `mods/test-broken` — the mod-loop walkthrough fixtures

### Established Patterns
- stdout purity discipline (exactly one JSON object) — maps directly onto MCP's stdout-only-protocol requirement
- Exit-code discipline 0/1/2 for spawn result mapping
- tools/ CommonJS conventions

### Integration Points
- MCP-05 walkthrough: an agent completes list → validate → pack → deploy → verify through tools alone (the plan's test does this via a scripted client)
- MCP Inspector review (criterion 3): the server must work over stdio with clean stdout

</code_context>

<specifics>
## Specific Ideas

- MCP-02 hard rule: tools spawn the CLI; any logic that grows beyond argv plumbing + output relay is a CLI-verb refactor, not MCP code.
- MCP-04: tool count stays ≤15 (this phase: 7); stderr-only logging; stdout carries only JSON-RPC.

</specifics>

<deferred>
## Deferred Ideas

- Streaming verify progress notifications — v2 (MCP tools here return final verdicts)
- place_landmark interactive tool — v2 (TOOL-03)

</deferred>
