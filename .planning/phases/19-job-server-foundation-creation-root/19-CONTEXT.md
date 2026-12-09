# Phase 19: Job Server Foundation & Creation Root - Context

**Gathered:** 2026-12-09
**Status:** Ready for planning

<domain>
## Phase Boundary

User can start, watch, queue and cancel multi-minute world-creation jobs through a dev-only control plane on `toolkit serve` that writes only under a creation root, so the locked Putrajaya pointer and world tree are never touched. Requirements: JOBS-01..04. This phase delivers the `/__jobs` control plane (`--jobs`, off by default), the creation root (`mods/creation/`), the job registry with queue/cancel (killTree), the `/__creation/` mount, and `check-jobs` with validation negatives and serve-contract probes.

Create-page UI is Phase 20; handoff/deploy is Phase 21; E2E gate rows are Phase 22. Locked inputs: serve is stateless path-only (retired `activeMap`/`/__map/` must never return); Putrajaya pin pointer + world tree hashes are gate-locked; v2.2 research reconciliations (job endpoints design, loopback guards, killTree precedent in `toolkit/lib/verify.js`).

</domain>

<decisions>
## Implementation Decisions

### Job Endpoint Contract & Validation
- Routes: `POST /__jobs` (submit), `GET /__jobs` (list: id, state, stage, elapsed), `GET /__jobs/<id>` (status + log tail), `POST /__jobs/<id>/cancel`; JSON responses, `no-store`.
- Input schema (closed; unknown keys rejected): `{ kind: "world", pin?: "<pin name>", center?: [lat,lon], bbox?: [w,h], world: "<name>" }` — exactly one of pin / (center+bbox); `world` must match the frozen allowlist regex and not be a Windows reserved name.
- One job runs a fixed pipeline: `bake-extract` (only when center/bbox is given, into the creation root) → `generate-world --pin <creation pin> --out mods/creation/overlay/maps/<world>`; per-stage fixed argv templates with only validated values substituted; no user-selectable verbs.
- Output directories are server-derived only: `mods/creation/extract/<pin>` and `mods/creation/overlay/maps/<world>`; the request body never carries a path.

### Job Lifecycle & Progress
- One running job, FIFO queue for the rest (JOBS-04); UUID ids (`crypto.randomUUID`); each job in its own out dirs; a duplicate world name while queued/running is refused.
- Stage vocabulary comes from the verbs' own vocabularies (bake: fetch/decode/dissolve/scan/clip/validity/heights/write; generate: args/pin/graph/spawn/buildings/schema/write) plus `queued`. Status payload `{id, state: queued|running|done|failed|cancelled, stage, stageStartedAt, elapsedMs, exitCode?, error?, logTail}`; logTail capped (~50 lines / 8 KB) and display-only.
- Cancel: running → `killTree(pid)` (taskkill /T /F on Windows; osmium grandchild included), state cancelled, out dirs removed, next queued job starts; queued → removed directly; done/failed → 409.
- Child stdout/stderr piped into a per-job ring buffer; stage parsing is opportunistic and tolerant of format drift (never fatal); process exit decides state, never the parser.

### Creation Root, Serve Integration & Guard Rails
- Creation root layout: `mods/creation/extract/<pin>/` (each with its own pointer file inside the creation root) and `mods/creation/overlay/maps/<world>/`; nothing outside these subtrees is written by a job.
- Preview without touching `/__extract/`: new `/__creation/` prefix mount with the same containment semantics; the viewer accepts `?pin=<creation pin>&root=creation` (keeps the RESULT-02 `?pin=`).
- Stateless-contract reconciliation: documented and gated as a dev-only control plane (`--jobs` off by default, never in path→file mapping); serve-contract gains probes proving no retired tokens return and that documents/assets are byte-identical with `--jobs` on/off.
- Guard rails: jobs run with cwd = repo root and out dirs only under the creation root; `--out` containment uses realpath and rejects `captures/`, `mods/putrajaya_test/`, and builds outside the root; `check-jobs` asserts Putrajaya `active.json` + world tree hashes unchanged after runs.

### OpenCode's Discretion
- Exact ring-buffer size, stage-marker parsing rules, queue data structures, probe names in serve-contract, check-jobs fixture layout, and how the viewer reads `root=creation` (Phase 20 consumes it).

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `toolkit/lib/serve.js` (stateless path-only server; `/__viewer/` + `/__extract/` prefix mounts with per-mount lexical+realpath containment, 403) and `toolkit/lib/serve-contract.js` (sourceCheck forbidden tokens, present-worlds probes) — the insertion point and the probe pattern.
- `toolkit/lib/verify.js` `killTree` (exported, taskkill /T /F on Windows) and `freePort`/`findBrowser`/`waitForCdp` for tests.
- `toolkit/lib/generate-world.js` (`--pin` contained override, stage-named `fail(stage)` JSON) and `toolkit/lib/bake-extract.js` (stages, pinned writes, `--out` insideRepo guards) — the verbs jobs spawn.
- `toolkit/lib/worlds.js` (frozen allowlist) and `toolkit/lib/geo/*` locked constants.
- `tools/check-*.js` house check pattern (verdict JSON, `--self-check` negatives) for `check-jobs`.

### Established Patterns
- Measured-not-declared gates with negative fixtures; every marker can fail for the right reason.
- Captures byte-pristine (333/333 hook on every commit); locked Putrajaya pin/tree hashes asserted by `check-putrajaya-world`.
- Dev-only surfaces are off by default and documented (`--probe` precedent).

### Integration Points
- `toolkit/index.js` flags (`--jobs`, `--host` already? confirm) and verb registration.
- `serve.js` route order: `/__jobs` intercepted after the mount loop, before document resolution (extensionless path); `/__creation/` added beside existing mounts.
- `package.json` scripts (`check:jobs`); `check-putrajaya-world`-style hash assertions reused in `check-jobs`.
- Phase 20 consumes `?pin=&root=creation`; Phase 21 consumes job artifacts (`mods/creation/...`) for deploy; Phase 22 turns `check-jobs` into a gate row.

</code_context>

<specifics>
## Specific Ideas

- The control plane is the only process-global state in serve; its honest framing ("dev-only control plane, never path→file mapping") goes into the code comment and the serve-contract probes, not just the docs.
- A job's out dirs are deleted on cancel but KEPT on failure (evidence for debugging) with the state `failed` and the exit code recorded.
- The world name is the deploy identity later: allowlist regex + reserved-name check happen at submit time, before any spawn.

</specifics>

<deferred>
## Deferred Ideas

- Create-page UI and Nominatim (Phase 20).
- Deploy/census/viewer handoff/compare/title link/vector overlay (Phase 21).
- Gate rows, E2E boot+drive proof, progress evidence (Phase 22).

</deferred>
