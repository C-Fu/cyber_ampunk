# Phase 1: Capture Protection & Format RE / Schema Freeze - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-11-24
**Phase:** 1-Capture Protection & Format RE / Schema Freeze
**Areas discussed:** Schema authoring source, Deobfuscation artifacts in git, Mutation guard scope & trigger, Map-discovery RE depth

---

## Schema authoring source

| Option | Description | Selected |
|--------|-------------|----------|
| zod-first (Recommended) | zod schemas in toolkit source are the single source of truth; JSON Schema files are generated artifacts committed for docs/MCP. | ✓ |
| JSON Schema-first | Hand-written schemas/*.json are the frozen contract; Phase 2 wraps them for validation. | |
| Hybrid per format | zod-first for flat-array/geometry formats (map.json), JSON Schema-first for simple object shapes (kit.json palette, missions, races). | |

**User's choice:** zod-first (Recommended)
**Notes:** Matches the existing PROJECT.md Key Decision "zod as single schema source". Phase 1 includes a minimal zod→JSON Schema emission step; hand-massaging of lossy zod output is allowed with recorded gaps.

---

## Deobfuscation artifacts in git

| Option | Description | Selected |
|--------|-------------|----------|
| Relevant slices only (Recommended) | Commit only the specific deobfuscated loader modules the engine doc references; rest regenerable. | |
| Full tree committed | Commit the entire webcrack output. Maximum reproducibility; large repo; derived third-party code (personal-use repo). | ✓ |
| Tree gitignored | Gitignore all deobfuscated output; docs cite paths that exist locally after regeneration. | |

**User's choice:** Full tree committed
**Notes:** User prioritized maximum reproducibility of DOCS-05 cross-references. Repo is personal-use; same legal category as the already-tracked bundle copy in `data/`. The tree must stay regenerable (documented webcrack version + command).

---

## Mutation guard scope & trigger

| Option | Description | Selected |
|--------|-------------|----------|
| live/ only (Recommended) | Manifest covers captures/live/ only — the modding baseline. | ✓ |
| live/ + wayback/ | Also cover the 2.3 MB comparison build. | |
| Everything captured | Also include upstream-threejs-conference/ (72 MB, re-fetchable). | |

**User's choice:** live/ only (Recommended)

| Option | Description | Selected |
|--------|-------------|----------|
| Check command only | A check command now, wired into `toolkit doctor` in Phase 2. | |
| Command + pre-commit hook (Recommended) | Check command + git pre-commit hook blocking commits on hash divergence (seconds per commit). | |
| Command + hook + audit | Check command + pre-commit hook + scheduled/manual full audit script. | ✓ |

**User's choice:** Command + hook + audit
**Notes:** User went one step beyond the recommendation, adding the full audit script. Important discovery during discussion: `captures/` is gitignored, so the committed manifest is the only git-side integrity record — reinforcing the guard's value.

---

## Map-discovery RE depth

| Option | Description | Selected |
|--------|-------------|----------|
| Static + runtime probe (Recommended) | Deobfuscated-bundle code-path analysis plus one CDP network-watch boot run proving which map files the game fetches. | |
| Static bundle reading only | Code-path analysis through the deobfuscated bundle only. | |
| Probe + directory experiment | Static + runtime probe + a sandbox experiment (second maps/<name>/ directory, observe listing). | ✓ |

**User's choice:** Probe + directory experiment
**Notes:** Most conclusive evidence for SEL-01. Constraint raised and agreed: the directory experiment must run against a throwaway deployed copy, never the pristine capture. If no deploy tooling exists yet, a one-off script implements the copy (seed of Phase 2's deploy verb).

---

## the agent's Discretion

- webcrack invocation flags and output directory layout (documented + stable for cross-references)
- zod schema module layout (per-format files vs grouped)
- Audit script cadence (default: documented manual script)
- Whether the round-trip gate lives in tools/ or the emerging toolkit

## Deferred Ideas

None — discussion stayed within phase scope.
