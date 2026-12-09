---
phase: 19-job-server-foundation-creation-root
plan: 03
subsystem: infra
tags: [job-server, hostile-matrix, serve-contract, self-check, negative-fixtures, regression]

# Dependency graph
requires:
  - phase: 19-job-server-foundation-creation-root
    plan: 19-01
    provides: "/__jobs control plane, jobs.js validation/guards/argv, check-jobs tracer, /__creation/ mount"
  - phase: 19-job-server-foundation-creation-root
    plan: 19-02
    provides: "queue/cancel lifecycle, ring buffers, 19-section check-jobs, real tree-kill fixtures"
provides:
  - "tools/check-jobs.js: guards unit rows, the 35-row hostile HTTP matrix with zero-side-effect and JSON/no-store/no-CORS assertions, template assertions with a source-level job-module scan, and --self-check with 5 caught mutations + a Putrajaya hash mutation"
  - "toolkit/lib/serve-contract.js: requestPost, sameMatrix, jobsOnListPredicate and the jobsOff404 / jobsOnList / jobsOnIdentity markers (with self-check paths that can go false)"
  - "package.json: check:jobs:selftest"
affects: [20-create-page, 21-deploy-census-handoff, 22-e2e-gate]

# Tech tracking
tech-stack:
  added: [] # zero new packages: Node built-ins only
  patterns:
    - "Every hostile row pins its status AND proves no side effect (GET /__jobs body + recursive mods/creation listing unchanged)"
    - "A check's own negatives: the --self-check runs the real predicate as control, then a broken variant the same fixture MUST catch"
    - "Control-plane reconciliation measured, not declared: jobs-off 404, jobs-on list, byte-identical document/asset matrix"

key-files:
  created: []
  modified: [tools/check-jobs.js, toolkit/lib/serve-contract.js, package.json]

key-decisions:
  - "The 413 rows use one fresh connection per request (agent:false): the server destroys the socket after the 413, which would otherwise fail the NEXT request with ECONNRESET"
  - "Row header overrides are canonicalised to lowercase before sending, so an override replaces the default header instead of being sent as a second differently-cased one"
  - "The exec() source scan uses a (?<![\\w.]) lookbehind: RegExp.prototype.exec calls are not the child_process exec shape"
  - "The valid POST at the end of the hostile matrix runs a pin-only metro job and is cancelled/settled, so the matrix proves 202 without leaking a world dir into later sections"
  - "Putrajaya byte-identity is now the FINAL run-mode section (snapshot before every section, compare after all), strictly stronger than the old mid-run comparison"

patterns-established:
  - "Zero-side-effect hostile matrix: each refusal row is bracketed by identical registry + filesystem snapshots"
  - "Mutation self-check: pass:true means 'the fixture caught the broken variant', with the real predicate as the simultaneous control"

requirements-completed: [JOBS-01, JOBS-02, JOBS-03, JOBS-04]

# Metrics
duration: 40min
completed: 2026-12-09
---

# Phase 19 Plan 03: Hostile Matrix, Serve-Contract Probes & Self-Check Summary

**The full hostile-negative matrix over real HTTP (403/415/413/400 with zero side effects), serve-contract control-plane reconciliation (jobs-off 404, jobs-on list, byte-identical matrix), and a check-jobs --self-check that proves each guard and fixture can fail for the right reason**

## Performance

- **Duration:** ~40 min (task commits span 13:17 → 13:51 +08:00)
- **Started:** 2026-12-09
- **Completed:** 2026-12-09
- **Tasks:** 3
- **Files modified:** 3 (`tools/check-jobs.js`, `toolkit/lib/serve-contract.js`, `package.json`)

## Accomplishments
- `guards`: 10 unit rows over `checkRequestGuards` covering all four header/socket classes plus content-type: valid POST ok; non-loopback `remoteAddress`, foreign Host, wrong-port Host, foreign Origin, `Origin: null`, cross-site `Sec-Fetch-Site`, POST without Origin all 403; GET without Origin ok; POST `text/plain` 415.
- `httpNegatives`: 35 hostile rows against the real jobs-on loopback server, each bracketed by an unchanged `GET /__jobs` body and an unchanged recursive `mods/creation` listing: 5×403 (Host/Origin classes), 1×415, 2×413 (17 KiB with Content-Length and chunked without), 27×400 (schema/path/arity/type). Every response asserted `application/json` + `Cache-Control: no-store` + no `Access-Control-Allow-Origin`. A valid POST still returns 202 (cancelled and settled afterwards).
- `templateAssertions`: `buildArgv` deep-equals the exact bake, pin-only generate and center/bbox generate arrays; no request key appears as a flag the template does not own; a comment-stripped source read of `toolkit/lib/jobs.js` proves `shell: false` present and no `shell: true`, no standalone `exec(`/`execSync(`, no `Object.entries(body)` forwarding.
- `serve-contract`: `requestPost` and `sameMatrix` exported; `serveContract()` now measures `jobsOff404` (POST /__jobs → 404 with jobs off), `jobsOnList` (second real server with jobs on: GET /__jobs → `{ok:true, jobs:[]}`) and `jobsOnIdentity` (5-path document/asset matrix byte-identical between the two servers). All three land in the verdict and fail it when false.
- `--self-check`: 6 controls (hostile list rejected, valid accepted, guards behave, real ring bounded, matrix comparator discriminates, hash comparator discriminates) + 5 broken variants each caught by the same fixture (validator-accepts-traversal, guard-ignores-origin, argv-forwards-body, ring-unbounded, matrix-comparator-always-true) + the final `putrajayaUntouched` mutated-hash case. Exit 0 only when every case passes.
- Run mode now ends with `putrajayaUntouched` as the FINAL section (snapshot before all sections, compare after), and the verdict prints only after it.

## Hostile matrix (35 rows, all refused with the pinned status)

| Class | Rows | Pinned status |
|---|---|---|
| Host / Origin / Sec-Fetch / missing Origin | 5 | 403 |
| `text/plain` content type | 1 | 415 |
| Body cap (17 KiB with and without Content-Length) | 2 | 413 |
| Schema/path/arity/type violations | 27 | 400 |

The 400 set: malformed JSON, top-level array, unknown key, `__proto__`, `constructor`, `kind:'deploy'`, world `../x`/`con`/`new_world`/`Metro`/`a`, pin `../x`/`a/b`/nonexistent, pin+center together, neither shape, center `[91,0]`/`[0,181]`/`['2.9','101.6']`/`[2.9]`/`[2.9,101.6,0]`, bbox `[0,800]`/`[800.5,800]`/`['800x800']`/`[4001,800]`/`[399,800]`/`[800]`.

## Serve-contract markers

`npm run serve:contract` → `"verdict":"PASS"` with `jobsOff404: true`, `jobsOnList: true`, `jobsOnIdentity: true` (and every pre-existing marker still true).
`node tools/check-serve-contract.js --self-check` → `selfCheck: PASS`; the pre-phase10 wrong server (200s every path) reports `jobsOff404=false` and `jobsOnList=false`, and the `sameMatrix-mutation` case detects a mutated body while an equal copy passes.

## Self-check verdicts (`node tools/check-jobs.js --self-check` → ok:true)

| Case | Expected | Observed | Pass |
|---|---|---|---|
| control-hostile-rejected | no hostile body reaches a job | all rejected | true |
| control-valid-accepted | valid pin-only body accepted and resolvable | accepted | true |
| control-guards | every guard row behaves as pinned | all rows behave | true |
| control-ring-bounded | real ring within 50 lines / 8 KiB | bounded | true |
| control-matrix-comparator | equal passes, mutated fails | discriminates | true |
| control-hash-comparator | identical null, mutated named | discriminates | true |
| validator-accepts-traversal | broken accepts, real rejects | both true | true |
| guard-ignores-origin | broken passes, real refuses | both true | true |
| argv-forwards-body | broken violates template, real matches | both true | true |
| ring-unbounded | broken ring exceeds 50 lines | 200 lines | true |
| matrix-comparator-always-true | broken misses, real catches | both true | true |
| putrajayaUntouched | mutated hash named, identical null | `map.json (sha256 bbbb… → dddd…)` | true |

## Final regressions

- `node tools/check-jobs.js` → ok:true, exit 0, 22/22 sections, `putrajayaUntouched` last (10 files byte-identical).
- `node tools/check-jobs.js --self-check` / `npm run check:jobs:selftest` → exit 0, 12/12 cases.
- `npm run serve:contract` → PASS with the three jobs markers true.
- `npm run check:bake` → PASS (offline-scan and artifact-scan included: the new files carry no banned tokens).
- `npm run check:viewer` → PASS (scan set unchanged: app.js + index.html).
- `node tools/check-putrajaya-world.js` → PASS (allowlistScan and gen01Literals among all 14 marks).
- `npm run check:capture` → 333/333 matched, RESULT: unmutated.

## task Commits

Each task was committed atomically:

1. **task 1: hostile matrix, guard units, template assertions** - `eef7966` (feat)
2. **task 2: serve-contract control-plane probes** - `907bf2c` (feat)
3. **task 3: --self-check mutations, Putrajaya-last, npm scripts** - `794d449` (feat)

## Files Created/Modified
- `tools/check-jobs.js` - shared hostile fixtures, `guards`/`httpNegatives`/`templateAssertions` sections, `--self-check` machinery (broken guard, unbounded ring, ring control, 5 mutations + Putrajaya hash case), Putrajaya section moved to the runner's final step.
- `toolkit/lib/serve-contract.js` - `requestPost`, `sameMatrix`, `jobsOnListPredicate`, jobs parameter on `startServer`, the three jobs markers in `serveContract`, self-check cases, exports.
- `package.json` - `check:jobs:selftest` (keeping `check:jobs`).

## Decisions Made
- One fresh connection per check-jobs HTTP request (`agent:false`): after the server's 413 `req.destroy()` a keep-alive socket reuse surfaced as ECONNRESET on the next row.
- Row header overrides are lowercase-canonicalised so they replace defaults rather than being sent as a second header with different casing.
- The source scan for `exec(` uses a lookbehind to exclude `RegExp.prototype.exec` call sites (`.exec(rest)`).
- The valid-POST control at the end of the matrix uses a pin-only `metro` job, cancelled and settled so later sections see no leftover world dir or duplicate-world conflict.
- `putrajayaUntouched` moved from inside `jobSections` to the runner's final step so its byte-identity covers the entire run.

## Deviations from Plan

None - plan executed exactly as written. (Three defects in my own first draft of the matrix - header case collision, keep-alive socket reuse, an `exec(` false positive - were fixed before the task-1 commit; they never reached a commit.)

## Issues Encountered
None. (The pre-existing unstaged modification to `tools/capture-putrajaya-still.js` was left untouched and uncommitted.)

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Phase 22 can promote `check-jobs` to a gate row: `check:jobs` runs offline in ~30 s and `check:jobs:selftest` proves the check can fail.
- The control-plane reconciliation is now measured in serve-contract, so the dev-only framing is documented in code, not only in prose.
- Phase 20 can build the create page on a contract whose every refusal class has a pinned HTTP status.

## Self-Check: PASSED
Files present: `tools/check-jobs.js`, `toolkit/lib/serve-contract.js`, `package.json`, this SUMMARY. Commits present in git log: `eef7966`, `907bf2c`, `794d449`.

---
*Phase: 19-job-server-foundation-creation-root*
*Completed: 2026-12-09*
