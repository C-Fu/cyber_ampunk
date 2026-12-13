# Phase 22: E2E Proof & Gate Integration - Context

**Gathered:** 2026-12-10
**Status:** Ready for planning

<domain>
## Phase Boundary

One fresh location is proven through the whole flow in-phase, and the milestone's new checks are real gate rows that fail for the right reason. Requirements: PROOF-01..04. This phase wires the Phase 19-21 checks into `run-verify-gate.js` as rows with gate-level negative fixtures, adds one CDP browser-smoke row for the creation surfaces, builds and runs the full E2E (pick -> job -> census -> viewer -> deploy -> boot + drive on builds/creation) for one fresh location, records multi-minute stage-progress evidence, signs `22-VALIDATION.md`, and writes `22-GATE-EVIDENCE.md`. It is the final phase before the milestone lifecycle (audit -> complete -> cleanup).

Locked inputs: all checks exist and pass (check-create-ui, check-jobs, check-handoff, check-viewer, check-putrajaya-world, serve-contract); the 35-row gate; Putrajaya pin pointer/tree hashes; recorded blocked-env items (Intel perf leg, machine-bound perf reproducibility).

</domain>

<decisions>
## Implementation Decisions

### Gate Row Integration
- New rows in `run-verify-gate.js`: `check/create-ui` (+self-check), `check/jobs` (+self-check), `check/handoff` (+self-check); the existing viewer row covers the check-viewer extension; serve-contract keeps the control-plane probes. Each row: cmd + expectJson + timeout; non-zero on regression.
- Right-reason proof: a negative fixture per new row in the gate's own self-check (create page with a CDN host -> check-create-ui fails; job endpoint accepting traversal -> check-jobs fails; wires not visual-only -> check-handoff fails), asserting the row's expectJson goes false and names the right marker.
- One new CDP row `creation/browser-smoke`: serve builds/creation, open the create page and viewer with request interception; assert zero non-loopback requests on the create page except the blocked Nominatim host, the viewer renders with compare on/off, and the map pane has a non-zero MEASURED height (the CR-01 class). Full E2E interaction stays in the E2E row.
- Regression: the full 35-row gate stays green (ampang/metro/putrajaya) plus capture 333/333; pre-existing env-blocked rows are recorded, never re-tuned.

### End-to-End Proof
- Fresh location: 800x800 m at Merdeka 3.1478,101.6937 (the Phase 17-proven spot; the post-fix bake runs ~1 min).
- Driven through real UI surfaces in one CDP script: create page -> typed lat/lon (deterministic; no live Nominatim dependency) -> 800x800 -> Create -> poll to done -> census read -> Open viewer (?pin&root) renders the new pin -> Deploy -> boot builds/creation with ?map=putrajaya_test and drive (existing drive markers: HUD, displacement, spawn on a road).
- Evidence: machine-readable `22-E2E.json` in the phase dir (job id + stages timeline, census values, viewer assertion results, deploy tree hashes, boot/drive markers; screenshots gitignored) plus a concise markdown record; Putrajaya active.json + world tree hashes before/after.
- Home: `tools/check-creation-e2e.js` (CDP, reusable) run once in-phase and wired as an OPT-IN gate row (`--e2e` / `verify:gate:e2e`) because it needs a long bake + browser + downloads.

### Progress Evidence, Sign-Off & Close-Out
- Multi-minute progress evidence: run one real job (the E2E Merdeka bake qualifies; use the full Putrajaya window bake if a longer run is wanted) while a poller samples GET /__jobs/<id> every 2 s; record `22-PROGRESS.json` (stage-transition timeline with elapsed ms) + a rendered excerpt.
- VALIDATION sign-off: every GATE row status replaced from the gate artifact (green or BLOCKED-ENV with the exact reason), `nyquist_compliant: true` only for truly green rows, legend updated, overall verdict recorded.
- Unprovable-here items recorded honestly for the audit: Intel perf leg (no hardware), synced-camera jitter feel, live Nominatim behaviour, any env-blocked perf row - with the exact commands to run elsewhere; the E2E and gate rows must not depend on them.
- Final deliverable: `22-GATE-EVIDENCE.md` with the full gate verdict, row table (id, verdict, duration), E2E and progress artifact references, Putrajaya hash evidence, the blocked-env list, and SC-by-SC status (all met except the recorded blocked items).

### OpenCode's Discretion
- Exact row ordering in the gate, browser-smoke assertion names, poller sampling details, markdown formatting of the evidence docs, whether the E2E bakes via the job API or direct verbs (the API is preferred: it proves the product path).

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `tools/run-verify-gate.js` (row registry, rowId filter, gatingFailures, --only), `toolkit/lib/verify.js` (CDP scenarios, freePort, findBrowser, waitForCdp, drive markers), `toolkit/lib/serve-contract.js`.
- All checks: `tools/check-{create-ui,jobs,handoff,viewer,putrajaya-world}.js` (+ --self-check), `tools/check-capture.js`.
- `/__jobs`, `/__creation/`, create page + viewer + deploy (Phases 19-21), `tools/capture-putrajaya-still.js` camera-seam recipe for screenshots.

### Established Patterns
- Measured-not-declared gates: every marker fails for the right reason on a fixture; BLOCKED-ENV recorded, never converted to PASS.
- Hash-identity evidence for "nothing else changed" claims (Putrajaya pointer/tree, deploy trees).
- Recorded splits must be discharged or explicitly carried with the exact command.

### Integration Points
- `run-verify-gate.js` rows + `package.json` scripts; `22-VALIDATION.md` sign-off; `22-GATE-EVIDENCE.md` feeds the milestone audit; the E2E artifact feeds the audit's evidence.

</code_context>

<specifics>
## Specific Ideas

- The browser-smoke row exists because a static check missed a 0-px map pane (Phase 21 CR-01): at least one measured browser assertion must guard the creation surfaces in the gate.
- The E2E must drive the GAME, not just the tooling: boot + drive markers on builds/creation are the proof that the created world is playable.
- The progress artifact is a timeline, not a screenshot: stage transitions with elapsed ms are machine-checkable.

</specifics>

<deferred>
## Deferred Ideas

- Intel-adapter numeric perf PASS (no hardware) - recorded blocked-env item for the audit.
- Synced-camera jitter feel, live Nominatim behaviour - recorded with the Phase 22 browser-smoke coverage and the exact manual commands.

</deferred>
