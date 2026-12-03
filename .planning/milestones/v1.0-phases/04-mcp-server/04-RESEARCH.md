# Phase 4 Research — MCP Server

**Date:** 2026-11-24
**Mode:** smart-discuss autonomous research (inline, researcher role).

## 1. MCP protocol surface needed [VERIFIED: MCP spec knowledge + this session's constraints]

Hand-rolled server implements newline-delimited JSON-RPC 2.0 over stdio:
- `initialize` request → respond {protocolVersion: "2024-11-05" (or echo client's), capabilities: {tools: {}, resources: {}}, serverInfo: {name, version}}
- `notifications/initialized` notification → no response
- `tools/list` → {tools: [{name, description, inputSchema (JSON Schema)}]}
- `tools/call` {name, arguments} → {content: [{type: "text", text: JSON.stringify(result)}], isError: result.ok === false}
- `resources/list` → {resources: [{uri, name, mimeType}]}
- `resources/read` {uri} → {contents: [{uri, mimeType, text}]}
- JSON-RPC errors: unknown method → {error: {code: -32601}}
- stdout carries ONLY protocol messages; ALL diagnostics to stderr (MCP-04).
- Line-buffered reading: accumulate stdin chunks, split on \n, JSON.parse each.

## 2. CLI wrapping pattern [VERIFIED: the toolkit exists this session]

- `spawn(process.execPath, ['toolkit/index.js', ...verbArgs])` with cwd = repo root; capture stdout (the single JSON object), parse, relay as the tool result text; exit code 0/1 maps to isError false/true; exit 2 → isError true with the harness error.
- Timeouts: 120s default, 240s for verify_boot (boot verify measured 4-40s).
- No logic duplication (MCP-02): tools translate MCP arguments → CLI argv; that's all.

## 3. The 7 tools (MCP-01) [from REQUIREMENTS + CLI surface]

| Tool | CLI backing | Notes |
|---|---|---|
| list_assets | none — direct fs walk of captures/live/ + mods/ + schemas/ | returns [{path, bytes, kind}] — no CLI verb needed for a listing (this is argv plumbing + readdir, not business logic) |
| get_asset_info | extract <file> | relays the extract summary |
| validate_data | validate <file> | relays issues |
| pack_deploy | pack <mod> then deploy <mod> <build> | chains two CLI calls; fails fast on pack failure |
| verify_boot | verify <build> --scenario boot | ~5-40s; full verdict relayed |
| read_extracted_data | none — reads data/*.json | direct file read, size-guarded |
| get_modding_guide | none — reads docs/modding-guide.md | the guide doc is a Phase 4 deliverable |

Tool count: 7 (≤15, MCP-04).

## 4. Resources [VERIFIED: files exist]

- schemas/*.schema.json (7 files) — mimeType application/schema+json
- docs/engine/*.md (2), docs/capture-integrity.md, docs/deobfuscation.md, docs/modding-guide.md — text/markdown
- URI scheme: `file://schemas/map.schema.json` style relative URIs; resources/read resolves against the repo root with a path-safety guard (no .., no absolute).

## 5. Inspector/walkthrough testing [VERIFIED: approach]

- No MCP Inspector binary in this environment; equivalent validation = a scripted stdio client (Node script) that does the full handshake + the MCP-05 loop: list_assets → validate (test-mod) → pack_deploy → verify_boot (on the deployed build) → read resources. The script asserts every response is valid JSON-RPC, tools return the CLI JSON, and stdout of the SERVER contains only protocol lines (parse each line; any non-JSON line = failure — the MCP-04 stdout-corruption check).
- Server must also handle malformed JSON lines gracefully (JSON-RPC parse error response, no crash).

## 6. Validation Architecture (Dimension 8)

| Deliverable | Validation | Signal |
|---|---|---|
| server boots over stdio | handshake: initialize → initialized → tools/list | 7 tools listed |
| tools/call relays CLI JSON | validate_data on map.json → ok:true | response text parses with ok:true |
| full mod loop (MCP-05) | scripted client walks list→validate→pack→deploy→verify | verify_boot verdict PASS (test-mod overlay) |
| resources | resources/list + resources/read of a schema | content matches file |
| stdout purity | every server stdout line parses as JSON-RPC | 0 non-JSON lines |
| tool count | ≤15 | 7 |
| negative | validate_data on broken mod | isError:true, issues relayed |

## 7. Pitfalls

- Windows stdin/stdout binary/buffer quirks: set stdin to utf8, process line-by-line, never log to stdout (a single console.log corrupts the stream).
- Spawning CLI with cwd: the toolkit resolves paths relative to CWD (captures/live etc.) — spawn with cwd = repo root regardless of where the server was started from.
- Long verify_boot: the JSON-RPC request just waits (240s timeout) — fine for an agent loop; document in description.
- zod inputSchema for tools: keep them coarse (a few string params) — this is not the place for schema enforcement (MCP-02).

## 8. Confidence

- Protocol surface: HIGH (spec-stable subset; fallback = observe client behavior).
- CLI wrapping: HIGH (the toolkit is built and proven this session).
- Inspector-equivalent test: HIGH (scripted client is deterministic).
