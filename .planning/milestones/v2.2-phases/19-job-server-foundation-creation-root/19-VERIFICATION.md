---
phase: 19-job-server-foundation-creation-root
verified: 2026-12-09T06:01:07Z
status: passed
score: 10/10 must-haves verified
overrides_applied: 0
deferred:
  - truth: "Multi-minute real-bake stage-progress UX (watching a real osmium bake for minutes through the control plane)"
    addressed_in: "Phase 22"
    evidence: "ROADMAP.md Phase 22 SC4: 'Stage-progress evidence from a real multi-minute job is recorded as an artifact in the phase directory'; 19-VALIDATION.md manual-only row defers it to PROOF-04"
  - truth: "Osmium grandchild specifically killed by a cancel of a real bake"
    addressed_in: "Phase 22"
    evidence: "ROADMAP.md Phase 22 SC3 runs one fresh location through the full flow (pick → job → census → viewer → deploy). The shared killTree mechanism (taskkill /T /F) is already proven on a real two-level process tree in Phase 19."
---

# Phase 19: Job Server Foundation & Creation Root - Verification Report

**Phase Goal:** User can start, watch, queue and cancel multi-minute world-creation jobs through a dev-only control plane on `toolkit serve` that writes only under a creation root, so the locked Putrajaya pointer and world tree are never touched.

**Verified:** 2026-12-09T06:01:07Z
**Status:** passed
**Re-verification:** No - initial verification (no previous VERIFICATION.md existed)

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | With `--jobs` off (default), `POST`/`GET /__jobs` return 404 and every existing document/asset response is unchanged | ✓ VERIFIED | My probe: `serve builds/ampang --host 127.0.0.1` then `POST /__jobs` → **404**, `GET /__jobs` → **404**, `GET /` → **200** (34011 bytes). Startup JSON had **no `jobs` key**. `npm run serve:contract` → `jobsOff404:true`, `jobsOnIdentity:true` (byte-identical 45-request matrix between jobs-off and jobs-on servers). check-jobs `jobsOff` section passed. |
| 2 | With `--jobs` on loopback, a world job is submitted and polled with stage name, elapsed, stageStartedAt and a display-only log tail until done | ✓ VERIFIED | check-jobs `happyPath`: "25 samples polled, terminal done/done, map.json name putrajaya_test, 24 running samples". `statusOf()` in `toolkit/lib/jobs.js` emits `stage/stageStartedAt/elapsedMs/logTail` (and `exitCode` on terminal); the log ring is explicitly display-only and never decides state (state comes from exit code + verb JSON, `runChild`/`runJob`). |
| 3 | A second submission queues FIFO behind the running job, each in its own output directory, with duplicate-world and queue-cap refusals | ✓ VERIFIED | check-jobs `queueSerialization`: "second job queued while the first ran, then ran; out dirs mods/creation/overlay/maps/metro, mods/creation/overlay/maps/ampang"; `duplicateWorld`: 409; `queueCap`: 1 running + 4 queued, next → 429. Code: `submit()`/`kick()` single `activeJobId`, `MAX_QUEUE = 4`. |
| 4 | Cancelling a running job kills the whole process tree (real grandchild included), removes the job output, restores the pointer and advances the queue | ✓ VERIFIED | check-jobs `cancelTreeKill`: "grandchild 46692 alive before, absent after; newpin removed, qpin kept, pointer byte-identical". I read the fixture (`tools/check-jobs.js` lines 858-930): it spawns a **real** fixture child which spawns a **real** grandchild node process and writes its pid; `pidAlive()` polls `tasklist /FI "PID eq <pid>" /NH` (line 720) - not a mock. `cancelPinOnly`, `cancelQueued`, `cancelTerminal` also passed. |
| 5 | `--jobs` with a non-loopback (or absent) `--host` refuses to start | ✓ VERIFIED | My probes: `serve --jobs --host 0.0.0.0 --port 8799` → `{"verb":"serve","ok":false,"error":"--jobs requires a loopback --host ...","got":"0.0.0.0"}` exit 1; without `--host` → refused naming `(all interfaces)`. check-jobs `bindRefusal` passed. Code: `toolkit/lib/serve.js` lines 272-277, fail-closed before `server.listen`. |
| 6 | Hostile submissions are refused with pinned statuses and start no job: traversal, world outside allowlist (incl. Windows reserved), argv injection, foreign Origin/Host, wrong content type, oversized body | ✓ VERIFIED | check-jobs `httpNegatives`: "35 hostile rows pinned (403/415/413/400), no job id and no directory created, every response JSON + no-store without CORS; valid POST still 202" - each row bracketed by unchanged `GET /__jobs` body and recursive `mods/creation` listing. `guards`: 10 unit rows. `templateAssertions`: argv deep-equals frozen templates, no request key leaks as a flag, source has `shell:false`, no `exec`, no `Object.entries(body)`. Code: closed own-key schema `validateSubmission`, `WORLD_RE` + `RESERVED_WINDOWS_NAMES` + `WORLDS_SET`, frozen `buildArgv`. |
| 7 | After any job run, every write is under the creation root and Putrajaya `active.json` + world tree are byte-identical | ✓ VERIFIED | check-jobs `putrajayaUntouched` (final section, snapshot before all sections): "10 files (active.json, map.json/landuse.png/minimap.png, active pin tree) byte-identical" via per-file sha256 (`snapshotPutrajaya`, line 389). Independently: `mods/putrajaya_test` is git-tracked (57 files) and `git status --short mods/` is empty after all my runs; I recomputed `active.json` sha256 = `F7E1CF7496E5D19207769A6EF332F1887F96EA4A6B3AF784E8A0B38CA9ABE301` (pin `2026-12-06T150400Z__pbf`). `node tools/check-putrajaya-world.js` → PASS, all **14/14** checks true. Containment: `resolveSubmission` + pre-write re-check in `runJob` reject dirs outside `mods/creation`. |
| 8 | A failed job keeps its output dirs with stage and exit code recorded | ✓ VERIFIED | check-jobs `failedKeepsDirs`: "failed with stage generate:graph and exitCode 1; world dir kept". Code: failure path sets `job.state='failed'`, `job.error`, keeps dirs (only cancel removes them). |
| 9 | Closing the server kills a running child and the process can exit | ✓ VERIFIED | check-jobs `shutdownKills`: "child 58652 alive before shutdown, gone after; shutdown idempotent". Wiring: `toolkit/lib/serve.js` lines 434-444 (`process.on('exit')` + `server.once('close')` → `jobs.shutdown()`, listener removed on close, only when `--jobs`). |
| 10 | The checks can fail for the right reason: `check-jobs --self-check` mutations and serve-contract markers are discriminators, not always-true | ✓ VERIFIED | `node tools/check-jobs.js --self-check` → **12/12** cases pass (5 broken variants + controls + mutated Putrajaya hash case, e.g. `map.json (sha256 bbbb… → dddd…)`). `npm run serve:contract:selftest` → `selfCheck: PASS`; the deliberately broken pre-phase-10 server reports `jobsOff404` and `jobsOnList` **false** (expected false), proving those markers can flip. |

**Score:** 10/10 truths verified

### Deferred Items

Items not yet met but explicitly addressed in later milestone phases.

| # | Item | Addressed In | Evidence |
|---|------|-------------|----------|
| 1 | Real multi-minute bake progress UX | Phase 22 | ROADMAP Phase 22 SC4 (stage-progress evidence artifact); VALIDATION manual-only row → PROOF-04 |
| 2 | Osmium grandchild specifically killed during a real bake cancel | Phase 22 | ROADMAP Phase 22 SC3 (full fresh-location flow); the tree-kill mechanism is proven on a real grandchild now |

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `toolkit/lib/jobs.js` (901 lines) | Contract layer + runtime | ✓ VERIFIED | Constants, closed schema, containment, frozen argv, guards, single `sendJson`, log ring, queue/kick/cancel/reconcile/shutdown. Only `res.writeHead`/`res.end` in the file are inside `sendJson`. No `Access-Control-*` header anywhere. |
| `toolkit/lib/proc.js` | Shared killTree | ✓ VERIFIED | `taskkill /PID <pid> /T /F` on win32, SIGKILL elsewhere; 19 lines, real implementation. |
| `toolkit/lib/serve.js` | `/__jobs` branch, `/__creation/` mount, `--jobs` flag + loopback refusal, shutdown wiring, startup key | ✓ VERIFIED | Branch at lines 371-374 after mounts, before document resolution; mount line 233; refusal 272-277; shutdown 434-444; `startup.jobs` only when on (455). |
| `toolkit/index.js` | `--jobs` pass-through | ✓ VERIFIED | `--jobs` is a bare boolean (not in `FLAGS_WITH_VALUE`); `serve(..., args.flags.jobs)` at line 156. |
| `toolkit/lib/serve-contract.js` | jobs probes + markers | ✓ VERIFIED | `jobsOff404`/`jobsOnList`/`jobsOnIdentity` all true in the run; markers provably falsifiable in selftest. |
| `tools/check-jobs.js` (1344 lines) | Automated proof | ✓ VERIFIED | 22 sections, all pass, exit 0, 14 s; `--self-check` 12/12. |
| `package.json` | scripts | ✓ VERIFIED | `check:jobs`, `check:jobs:selftest`, `serve:contract`, `serve:contract:selftest`. |
| `.gitignore` | `mods/creation/` | ✓ VERIFIED | Line 6. |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `toolkit/lib/serve.js` | `toolkit/lib/jobs.js` | `jobs.handle(req,res,p,urlObj)` after mounts, before document resolution | ✓ WIRED | serve.js 371-374; manager is null unless `--jobs` and never reaches the static mapping |
| `toolkit/lib/jobs.js` | `toolkit/index.js` (child) | `spawn(process.execPath, [toolkitEntry, ...argv], {cwd: repoRoot, shell:false})` | ✓ WIRED | jobs.js 591-605; templateAssertions source-scans `shell:false`, no `exec` |
| `toolkit/lib/jobs.js` | `mods/creation` | Every `--pin`/`--out` from `CREATION_REL`/`EXTRACT_REL`/`worldMapRel`, never the body | ✓ WIRED | `resolveSubmission` checks `containedUnder(creationRoot, dir)`; `runJob` re-checks before any mkdir |
| `POST /__jobs/<id>/cancel` | `toolkit/lib/proc.js` `killTree` | `taskkill /PID /T /F`; state settles only in child close | ✓ WIRED | jobs.js 781-799, 701-709; cancelTreeKill fixture proved the grandchild dies |
| `server close` / `process exit` | `jobs.shutdown()` | serve.js close handler + exit listener | ✓ WIRED (code) | serve.js 434-444; `shutdownKills` exercises the manager directly, not the process-exit wiring end-to-end |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
|----------|--------------|--------|-------------------|--------|
| `/__jobs` status | `stage`, `elapsedMs`, `logTail` | Real child process stderr/stdout + timestamps | Yes - happyPath observed 24 running samples with stage `generate` from a real `generate-world` child | ✓ FLOWING |
| `/__creation/` mount | `active.json`, `<pin>/features.geojson` | `mods/creation/extract` on disk | Yes - creationMount served the seeded pointer and features with no-store, 404 elsewhere | ✓ FLOWING |
| job census stage | `map.json` | Real `generate-world` output | Yes - terminal `done` requires `map.json` with `name === world` | ✓ FLOWING |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Jobs gate check | `node tools/check-jobs.js` | `ok:true`, exit 0, **22/22** sections pass, 14.0 s (brief said 23 sections - actual is 22, all green) | ✓ PASS |
| Self-check discriminates | `node tools/check-jobs.js --self-check` | exit 0, **12/12** cases pass | ✓ PASS |
| Serve contract + jobs markers | `npm run serve:contract` | `verdict: PASS`, `jobsOff404:true`, `jobsOnList:true`, `jobsOnIdentity:true`, `sourceCheck.activeMapOccurrences:0`, `controlRouteOccurrences:0`, 45 requests | ✓ PASS |
| Contract self-check | `npm run serve:contract:selftest` | `selfCheck: PASS`; broken server flips `jobsOff404`/`jobsOnList` false | ✓ PASS |
| Putrajaya world check | `node tools/check-putrajaya-world.js` | `verdict: PASS`, **14/14** checks true | ✓ PASS |
| Capture pristine | `node tools/check-capture.js` | `checked 333 / matched 333`, `RESULT: unmutated` | ✓ PASS |
| Non-loopback refusal | `node toolkit/index.js serve --jobs --host 0.0.0.0 --port 8799` | `ok:false`, "--jobs requires a loopback --host", exit 1 | ✓ PASS |
| No-host refusal | `node toolkit/index.js serve --jobs --port 8799` | `ok:false`, got "(all interfaces)", exit 1 | ✓ PASS |
| Jobs off over HTTP | serve `builds/ampang` on 127.0.0.1:8798, then POST/GET `/__jobs`, GET `/` | POST 404, GET 404, `/` 200; no `jobs` key in startup JSON | ✓ PASS |
| Jobs on over HTTP | serve `--jobs --host 127.0.0.1` on 8797 | `GET /__jobs` → 200 `{"ok":true,"jobs":[]}`; startup JSON has `"jobs":{"enabled":true,"route":"/__jobs"}` | ✓ PASS |

Note: `node toolkit/index.js serve --jobs --host 0.0.0.0 --port 0` refuses for the *port* check first (`invalid port: 0`); the loopback refusal is proven with a valid port above.

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|-------------|--------|----------|
| JOBS-01 | 19-01, 19-03 | Dev-only `/__jobs` control plane, off by default, loopback + Host + Origin + JSON + 16 KiB cap, closed schema, fixed argv `shell:false`, server-derived dirs | ✓ SATISFIED | Truths 1, 5, 6; guards/httpNegatives/templateAssertions; code inspected |
| JOBS-02 | 19-01, 19-02, 19-03 | Stage-level progress with elapsed and display-only log tail, consumed by polling | ✓ SATISFIED | Truth 2; happyPath samples; `statusOf` payload |
| JOBS-03 | 19-02, 19-03 | Cancel a running job, whole process tree dies, output dir cleaned | ✓ SATISFIED | Truth 4; real grandchild tree-kill fixture; `settleCancelled` removes world dir + scratch |
| JOBS-04 | 19-02, 19-03 | Jobs queue, run in order, own output dirs, no concurrent shared-state writes | ✓ SATISFIED | Truth 3; queueSerialization, queueCap, duplicateWorld; single `activeJobId` |

No ORPHANED requirements: REQUIREMENTS.md maps JOBS-01..04 to Phase 19 and all are claimed by plans.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| - | - | None | - | 0 TODO/FIXME/placeholder matches across jobs.js, proc.js, serve.js, serve-contract.js, check-jobs.js; the 3 `return []`/`return {}` hits in jobs.js are legitimate empty-state fallbacks (`realpathDeepest`, `snapshotExtract`, `sweepStaleScratch`) |

Observations (not gaps):
- `toolkit/lib/serve-contract.js` contains `activeMap`/`/__map/` strings by design: they are the forbidden-token scan patterns and the deliberately broken pre-phase-10 fixture server that proves the markers can go false. The live server 404s `/__map/*` (proven in the 45-request matrix) and `serve.js` has 0 occurrences.
- `tools/capture-putrajaya-still.js` has a pre-existing unstaged modification from before this phase; it is untouched by Phase 19 commits and left as-is.

### Human Verification Required

None for this phase. The one manual-only behavior (watching a real multi-minute bake) is deferred to Phase 22 PROOF-04 by the roadmap and VALIDATION.md.

### Gaps Summary

No gaps found. All 5 roadmap success criteria and the additional plan-level must-haves are verified against the codebase and by re-running the checks myself: 22/22 check-jobs sections, 12/12 self-check cases, serve-contract PASS with all three jobs markers, Putrajaya 14/14 and capture 333/333 unmutated. The Putrajaya pointer and world tree are byte-identical (git-clean tracked tree; `active.json` sha256 recomputed).

---

_Verified: 2026-12-09T06:01:07Z_
_Verifier: OpenCode (gsd-verifier)_
