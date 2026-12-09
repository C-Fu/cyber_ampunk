---
phase: 19-job-server-foundation-creation-root
fixed_at: 2026-12-09T06:47:58Z
review_path: .planning/phases/19-job-server-foundation-creation-root/19-REVIEW.md
iteration: 1
findings_in_scope: 11
fixed: 11
skipped: 0
status: all_fixed
---

# Phase 19: Code Review Fix Report

**Fixed at:** 2026-12-09T06:47:58Z
**Source review:** .planning/phases/19-job-server-foundation-creation-root/19-REVIEW.md
**Iteration:** 1

**Summary:**
- Findings in scope: 11 (CR-01, WR-01, WR-02, IN-01..IN-08)
- Fixed: 11
- Skipped: 0

## Fixed Issues

### CR-01: Malformed `Host` header crashes the whole serve process

**Files modified:** `toolkit/lib/serve.js`, `toolkit/lib/serve-contract.js`
**Commit:** 7c2948d
**Applied fix:** The WHATWG URL construction at the top of the request listener is wrapped in
try/catch; a rejected authority (`Host: :::`) answers `400` with a JSON refusal
(`{ ok: false, error: 'bad Host header' }`, no-store) and returns, so the process (and any running
job) survives. serve-contract gains a raw-socket probe (`rawRequest`) that sends
`Host: :::`, `Host: [::1` and `Host: foo:bar:baz`, asserts each is `400`, then issues an ordinary
request and asserts the server still answers `200` (marker `hostileHost400`). Verified live: all
three hosts → 400, next request → 200.

### WR-01: Default-port (80) serving refuses every /__jobs request

**Files modified:** `toolkit/lib/jobs.js`, `tools/check-jobs.js`
**Commit:** 364fe9b
**Applied fix:** The Host check normalises the WHATWG-elided default port on both sides
(`hostUrl.port === '' ? 80 : Number(hostUrl.port)`), and the Origin allowlist is derived from the
serving port with the port omitted when it is 80 (`:80` is accepted as the same origin). Guard rows
added: portless `Host: localhost` + `Origin: http://localhost` on port 80 → accepted; explicit
`:80` → accepted; wrong-port/foreign still 403. `--port <other>` is unchanged (exact `:port`).

### WR-02: `--host ::1` admitted but the Origin allowlist has no `[::1]` origin

**Files modified:** `toolkit/lib/jobs.js`, `tools/check-jobs.js`
**Commit:** 364fe9b
**Applied fix:** The allowlist now includes the bracketed IPv6 loopback spelling
(`http://[::1]${suffix}`) besides `127.0.0.1` and `localhost`. Guard rows added: `Host: [::1]:<port>`
+ `Origin: http://[::1]:<port>` → accepted; portless `Origin: http://[::1]` on a non-80 port → 403.

### IN-01: Pin names skip the Windows reserved-name / trailing-dot treatment

**Files modified:** `toolkit/lib/jobs.js`, `tools/check-jobs.js`
**Commit:** 115566c
**Applied fix:** One shared `pinProblem()` validator (regex + no `..` + no trailing dot + reserved
device name on the stem before the first dot) now guards both the submitted pin in
`validateSubmission` and the bake-reported pin. Hostile rows `pin reserved con` and
`pin trailing dot` added to the HTTP matrix, plus a discriminating self-check control
(`control-pin-segment`: `con`, `aux.`, `pin.` rejected by the validator itself).

### IN-02: Async spawn failures lose their error message

**Files modified:** `toolkit/lib/jobs.js`, `tools/check-jobs.js`
**Commit:** aeae34c
**Applied fix:** The child `error` handler passes the message through `finish()` into
`result.spawnError`, so `failureFromResult` reports the real cause (e.g. `spawn EACCES`) instead of
`child exited with no exit code`. New lifecycle fixture `spawnErrorSurfaced` emits an async `error`
event (no close) and asserts the job error carries `spawn EACCES`.

### IN-03: 413 response races `req.destroy()` on the shared socket

**Files modified:** `toolkit/lib/jobs.js`
**Commit:** 56944ba
**Applied fix:** The socket is destroyed only after the 413 has been flushed
(`res.once('finish', ...)`, or immediately when `res.writableFinished`), so the client reliably sees
the pinned 413 instead of a possible ECONNRESET.

### IN-04: Cancel leaves the overlay generation record behind

**Files modified:** `toolkit/lib/jobs.js`, `tools/check-jobs.js`
**Commit:** 56944ba
**Applied fix:** The `overlay/generation-record.json` bytes are snapshotted at job start next to the
extract snapshot and reconciled in `settleCancelled` (restored byte-identically, or removed when it
did not exist before). New fixture `cancelGenerationRecord` covers both cases: pre-existing bytes
restored after a cancelled generation, and no sidecar left when there was none.

### IN-05: A failed listen on a --jobs server leaks the process `exit` listener and manager

**Files modified:** `toolkit/lib/serve.js`, `tools/check-jobs.js`
**Commit:** f65880e
**Applied fix:** The `exit` listener is now removed in the listen-error branch as well (only while
the server is not listening); the close handler keeps its cleanup. New section
`listenFailureCleanup`: a second `--jobs` serve on a busy port is refused and
`process.listenerCount('exit')` is unchanged.

### IN-06: Serve-contract sweeps the real `mods/creation` even against a fixture root

**Files modified:** `toolkit/lib/jobs.js`, `toolkit/lib/serve.js`, `toolkit/lib/serve-contract.js`
**Commit:** d0c89dd
**Applied fix:** `createJobManager({ sweep })` (default true) gates the startup sweep, and
`serve()` gained an optional trailing `opts` argument (`{ sweep }`) plumbed from serve-contract's
throwaway jobs-on server (`{ sweep: false }`), so the contract check never mutates the real
creation root. Backwards compatible: the CLI and every other caller pass the same five arguments.

### IN-07: `check-jobs` can permanently strand `mods/creation` on a hard kill

**Files modified:** `tools/check-jobs.js`
**Commit:** b43b918
**Applied fix:** Before taking its backup, `jobSections` restores the newest stranded
`mods/creation.check-backup-*` when `mods/creation` is absent (older backups are left in place
rather than silently deleted).

### IN-08: `putrajayaUntouched` snapshots less than the tree it claims to protect

**Files modified:** `tools/check-jobs.js`
**Commit:** b43b918
**Applied fix:** `snapshotPutrajaya` now hashes the whole `mods/putrajaya_test` tree (57 files),
so a stray pin directory, an overlay sidecar or any other file change is caught. The now-unused
`PUTRAJAYA_WORLD` / `LOCKED_WORLD_FILES` constants and the narrowed detail string were removed.

## Verification

All checks run against the merged result (`master` = b43b918) in the main working tree:

| Check | Result |
|---|---|
| `node tools/check-jobs.js` | PASS — 26 sections, `failures: []` (includes new `listenFailureCleanup`, `spawnErrorSurfaced`, `cancelGenerationRecord`, whole-tree `putrajayaUntouched`) |
| `node tools/check-jobs.js --self-check` | PASS — 13 cases, `failures: []` (includes new `control-pin-segment`) |
| `npm run serve:contract` | PASS — verdict PASS, `hostileHost400: true`, `jobsOnList: true`, `jobsOnIdentity: true` |
| `npm run serve:contract:selftest` | PASS — `selfCheck: PASS` |
| `node tools/check-putrajaya-world.js` | PASS — all 14 checks true |
| `node tools/check-capture.js` | PASS — 333/333 matched, `RESULT: unmutated` |
| Targeted probe: raw `Host: :::`, `[::1`, `foo:bar:baz` | 400 each, next request 200 |
| Targeted probe: guard rows port 80 / `[::1]` | accepted; wrong-port Host and foreign Origin still 403 |

No check-backup or scratch debris is left behind; `mods/creation` was restored by the check's
`finally`.

## Notes

- No contract conflicts: routes, schemas and lifecycle semantics from 19-CONTEXT.md are unchanged.
  The only API additions are optional (`serve(..., opts)` and `createJobManager({ sweep })`),
  defaulting to today's behaviour.
- Isolation: fixes were applied and committed on a temporary branch in a dedicated worktree, then
  fast-forwarded into `master` and the worktree/branch removed. `check-putrajaya-world` fails only
  inside that worktree because a fresh checkout applies CRLF (`core.autocrlf=true`) while the
  splice hash constants are computed over the main tree's LF bytes; it passes in the main tree
  before and after the merge.
- `gsd-sdk query commit "<msg>" <paths>` ignored the explicit paths and committed the untracked
  19-REVIEW.md instead; that commit was reset and every fix was committed with plain
  `git commit -- <explicit paths>` (no `--no-verify`; the pre-commit capture hook ran on all 8
  commits and passed).

---

_Fixed: 2026-12-09T06:47:58Z_
_Fixer: OpenCode (gsd-code-fixer)_
_Iteration: 1_
