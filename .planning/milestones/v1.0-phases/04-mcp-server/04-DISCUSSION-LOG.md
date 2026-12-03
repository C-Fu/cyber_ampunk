# Phase 4: MCP Server - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.

**Date:** 2026-11-24
**Phase:** 4-MCP Server
**Mode:** smart discuss (interactive questions unanswered — autonomous fallback)

## Decisions

| Area | Question | Selected | Classification |
|------|----------|----------|----------------|
| Implementation | SDK or hand-rolled? | Hand-rolled JSON-RPC 2.0 stdio (zero deps) | reversible — auto |
| Tool surface | 1:1 verbs or the 7 table-stakes tools? | The 7 named MCP-01 tools as thin CLI wrappers | costly — auto with note (agent-facing contract) |
| verify_boot latency | Sync or async? | Synchronous full verdict, duration documented | reversible — auto |
| Resources | What is exposed? | schemas + docs as read-only resources; get_modding_guide backed by committed guide doc | reversible — auto |

## Decided autonomously

[auto] [Implementation] — Q: "SDK or hand-rolled?" → Selected: "hand-rolled JSON-RPC stdio, zero deps" (reversible technical — transport rewrite only; tool table/spawn logic unchanged)
[auto] [verify_boot] — Q: "sync or async?" → Selected: "synchronous full verdict (~5-40s), duration documented in tool description" (reversible technical — swap to async later without renaming)
[auto] [Resources] — Q: "What do resources expose?" → Selected: "schemas + docs files as read-only resources; get_modding_guide backed by committed docs/modding-guide.md" (reversible technical — URIs are additive)

## Deferred Ideas

- Streaming verify progress — v2
- place_landmark interactive tool — v2 (TOOL-03)
