# Phase 2: Toolkit CLI Core & Data Schemas - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.

**Date:** 2026-11-24
**Phase:** 2-Toolkit CLI Core & Data Schemas
**Mode:** smart discuss (interactive questions unavailable — AskUserQuestion returned empty; autonomous fallback per gsd-autonomous contract)
**Areas:** CLI shape & invocation, Deploy strategy, Serve scope, Data schema derivation

---

## CLI shape & invocation

| Option | Description | Selected |
|--------|-------------|----------|
| toolkit/ directory, node toolkit/index.js <verb> | New CLI dir with npm run tk wrappers; tools/ scripts stay as analysis artifacts | ✓ (auto) |
| Extend tools/ scripts into a unified CLI | Fold existing scripts into the CLI surface | |
| Separate package (npm workspaces) | Isolated package with its own bin | |

**Decision mode:** reversible technical — decided autonomously (rename + script edit, no consumers).

## Deploy strategy

| Option | Description | Selected |
|--------|-------------|----------|
| Full fs.cpSync copy into builds/<name>/ | Simple, correct first; overlay applied on top | ✓ (auto) |
| Hardlink farm | Fast, Windows quirks | deferred |
| Symlink overlay | Minimal disk, fragile on Windows | |

**Decision mode:** reversible technical — decided autonomously (swap the copy function; layout unchanged). Hardlinks deferred as optimization.

## Serve scope

| Option | Description | Selected |
|--------|-------------|----------|
| Generalize tools/serve.mjs (any dir, same URL contract) | Dumb static server; routing strategy left to Phase 6 | ✓ (auto, with costly note) |
| New server with per-request path rewriting | Bakes in dual-map routing now | |

**Decision mode:** hard-to-reverse (URL contract consumed by Phase 3 scenarios + Phase 6 design) — recommendation taken autonomously because no user answer was available; recorded with a costly-reversibility note in CONTEXT.md.

## Data schema derivation

| Option | Description | Selected |
|--------|-------------|----------|
| Strictly data-driven from captured originals | Phase 1 pattern; bundle cross-check as documented practice | ✓ (auto) |
| Data + bundle-consumer RE as a gate | Semantic constraints from deobfuscated code required | |

**Decision mode:** reversible technical — decided autonomously (additive tightening only).

---

## Decided autonomously

[auto] [CLI shape] — Q: "Where does the CLI live?" → Selected: "toolkit/ directory, node toolkit/index.js <verb>, npm run tk wrappers" (reversible technical — decided autonomously: rename + script edit, no consumers yet)
[auto] [CLI shape] — Q: "Output contract?" → Selected: "one JSON object per invocation, {ok, verb, ...}, exit 0/1/2, --pretty for humans" (reversible technical — decided autonomously: internal shape, MCP wraps it later)
[auto] [Deploy copy] — Q: "Copy strategy?" → Selected: "full fs.cpSync copy into builds/<name>/, overlay applied on top" (reversible technical — decided autonomously: swap the copy function without changing the deployed layout)
[auto] [Schema derivation] — Q: "Derivation depth?" → Selected: "strictly data-driven; bundle cross-check documented as practice, not gate" (reversible technical — decided autonomously: additive-only tightening)

## Deferred Ideas

- Per-request path rewriting in serve — Phase 6 (SEL-02 strategy)
- Hardlink/junction deploy optimization — if Phase 3 verify loop is slow
