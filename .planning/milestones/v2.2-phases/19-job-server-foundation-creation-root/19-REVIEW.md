---
phase: 19-job-server-foundation-creation-root
reviewed: 2026-12-09T06:23:00Z
depth: standard
files_reviewed: 8
files_reviewed_list:
  - toolkit/lib/jobs.js
  - toolkit/lib/proc.js
  - toolkit/lib/serve.js
  - toolkit/lib/serve-contract.js
  - toolkit/lib/verify.js
  - toolkit/index.js
  - tools/check-jobs.js
  - package.json
findings:
  critical: 1
  warning: 2
  info: 8
  total: 11
status: issues_found
---

# Phase 19: Code Review Report

**Reviewed:** 2026-12-09T06:23:00Z
**Depth:** standard
**Files Reviewed:** 8
**Status:** issues_found

## Summary

The Phase 19 control plane is, on the whole, well built: the request body never reaches argv or a path
(raw values are re-serialized from typed fields), every spawn is a frozen template with `shell:false`
and `cwd` at the repo root, containment is realpath-based, the guards cover Host/Origin/Sec-Fetch/JSON,
the registry enforces single-active + FIFO + duplicate/cap refusals, cancel settles only on the child
close event, log buffers are ring-bounded per job and history-bounded across jobs, and the manager
holds no timers. `killTree` remains exported from `verify.js` (line 3332) after moving to `proc.js`.

The findings below are mostly hardening gaps and edge-case robustness, plus one verified crash in a
reviewed file that predates this phase but is reachable before the new `/__jobs` guards ever run. No
request value was found reaching argv or a filesystem path without validation; no containment escape
was found; no cancel/queue invariant violation was found.

Findings were verified against the source and, where stated, by execution in this workspace
(Windows, Node v24.19.0).

## Critical Issues

### CR-01: Malformed `Host` header crashes the whole serve process (pre-existing, but the new /__jobs guards can never run)

**File:** `toolkit/lib/serve.js:297`
**Evidence:**
```js
const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
```
**Issue:** This is the first statement of the request handler, before any Phase 19 code. Any raw client
can send a Host header the WHATWG URL parser rejects (e.g. `Host: :::`), which throws
`TypeError [ERR_INVALID_URL]` synchronously inside the request listener. Nothing catches it, so the
process exits. Verified by sending `GET / HTTP/1.1` with `Host: :::` over a raw socket to a real
`serve()` instance: the process died with the stack `at new URL ... at Server.<anonymous>
(toolkit/lib/serve.js:297:20)`. With jobs off (the default, all-interface bind) this is a remote
unauthenticated DoS of the dev server; with `--jobs` on it also tears down a running job via the exit
handler. The line is unchanged by Phase 19 (confirmed in `git show 6002197 -- toolkit/lib/serve.js`),
but it is in a reviewed file and defeats the phase's security surface: `checkRequestGuards` never sees
the request.
**Fix:**
```js
let urlObj;
try { urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`); }
catch { res.writeHead(400, { 'Content-Type': 'text/plain' }); res.end('bad host'); return; }
```

## Warnings

### WR-01: Default-port (80) serving refuses every /__jobs request

**File:** `toolkit/lib/jobs.js:298` and `toolkit/lib/jobs.js:303-305`
**Evidence:**
```js
if (!LOOPBACK_HOSTS.has(hostname) || Number(hostUrl.port) !== Number(port)) {
...
const allowed = [`http://127.0.0.1:${port}`, `http://localhost:${port}`];
if (typeof origin !== 'string' || !allowed.includes(origin)) {
```
**Issue:** On the default HTTP port browsers omit the port from `Host` and `Origin`.
`new URL('http://localhost').port === ''` and `Number('') === 0`, so with `--port 80` the Host check
returns 403 for `Host: localhost`; even if that were fixed, `Origin: http://localhost` is not in the
allowlist. Port 80 passes serve's own validation (`port > 0 && port < 65536`), so `--jobs --port 80`
is accepted at startup and then refuses every request. Verified the URL parsing behaviour by
execution.
**Fix:** Normalize the default port on both sides and derive the origin allowlist from the actual port:
```js
const hostPort = hostUrl.port === '' ? 80 : Number(hostUrl.port);
if (!LOOPBACK_HOSTS.has(hostname) || hostPort !== Number(port)) { ... }
const suffix = Number(port) === 80 ? '' : `:${port}`;
const allowed = [`http://127.0.0.1${suffix}`, `http://localhost${suffix}`];
```

### WR-02: `--host ::1` is admitted by serve but the Origin allowlist has no `[::1]` origin

**File:** `toolkit/lib/jobs.js:303-305` (with `toolkit/lib/serve.js:275` and `jobs.js:283`)
**Evidence:**
```js
// serve.js
if (jobsOn && !['127.0.0.1', 'localhost', '::1'].includes(host)) {
// jobs.js
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);
...
const allowed = [`http://127.0.0.1:${port}`, `http://localhost:${port}`];
```
**Issue:** Host parsing accepts `[::1]` (brackets stripped at line 297; verified
`new URL('http://[::1]:8766').hostname === '[::1]'`), and serve explicitly permits `--host ::1`, but a
page served at `http://[::1]:8766` sends `Origin: http://[::1]:8766`, which is never in `allowed`.
Every `POST /__jobs` (submit and cancel) is therefore 403 on one of the three supported loopback
binds.
**Fix:** Add the IPv6 spelling to the allowlist (with the WR-01 portless form when port 80):
```js
const allowed = [
  `http://127.0.0.1${suffix}`, `http://localhost${suffix}`, `http://[::1]${suffix}`,
];
```

## Info

### IN-01: Pin names skip the Windows reserved-name / trailing-dot treatment that world names get

**File:** `toolkit/lib/jobs.js:79`, `toolkit/lib/jobs.js:157` (contrast `jobs.js:139`)
**Evidence:**
```js
const PIN_RE = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,79}$/;
...
if (typeof pin !== 'string' || !PIN_RE.test(pin) || pin.includes('..')) {
```
**Issue:** `PIN_RE.test('con') === true`, `PIN_RE.test('aux.') === true` and `PIN_RE.test('pin.') ===
true` (verified by execution); NTFS strips the trailing dot, so `pin.` aliases `pin`. World names are
checked against `RESERVED_WINDOWS_NAMES` (line 139) but pins are not, even though they are joined into
paths (`path.join(extractRoot, value.pin)`) and passed as `--pin` values. Not exploitable today (a
pin submission requires the directory to already exist with `manifest.json` + `features.geojson`),
but it is an inconsistent validation surface on a request-controlled path segment.
**Fix:** Reuse one segment validator: reject `RESERVED_WINDOWS_NAMES.has(pin.toLowerCase())` and a
trailing `.` (and apply the same to the bake-reported pin at line 666).

### IN-02: Async spawn failures lose their error message

**File:** `toolkit/lib/jobs.js:631` (consumer: `jobs.js:577-586`)
**Evidence:**
```js
child.once('error', () => finish(null, null));
```
**Issue:** `spawn()` reports ENOENT/EACCES/EMFILE asynchronously via the `error` event; the handler
discards the error, so `result.spawnError` stays undefined and `failureFromResult` reports
`child exited with no exit code` instead of the real cause. (The synchronous-throw path at 602-604
does record `spawnError`; only the event path is lossy.)
**Fix:** `child.once('error', (e) => finish(null, null, String(e && e.message ? e.message : e)));` and
pass the third argument into `spawnError` in the resolved result.

### IN-03: 413 response races `req.destroy()` on the shared socket

**File:** `toolkit/lib/jobs.js:838-841`
**Evidence:**
```js
sendJson(res, 413, { ok: false, error: `body exceeds ${MAX_BODY_BYTES} bytes` });
req.destroy();
```
**Issue:** `IncomingMessage.destroy()` destroys the socket shared by the request and response. The 413
body has just been queued on that socket; if it has not yet been handed to the kernel, destroy can
discard it and the client sees ECONNRESET instead of the pinned 413 (observed passing today because a
small payload is normally written synchronously; the check's `agent:false` hides the consequence for
the next request).
**Fix:** Destroy only after the response is flushed:
```js
sendJson(res, 413, { ... });
res.once('finish', () => req.destroy());
```

### IN-04: Cancel leaves the overlay generation record behind

**File:** `toolkit/lib/jobs.js:514-523` (used by `settleCancelled`, 529-538)
**Evidence:**
```js
function removeWorldArtifacts(job) {
  ...
  rmrf(job.dirs.worldDir);
  ...
  if (name.startsWith(`.${base}.tmp-`) || name.startsWith(`${base}.old-`)) rmrf(path.join(parent, name));
```
**Issue:** `generate-world` also writes `mods/creation/overlay/generation-record.json` (the maps
parent), as serve.js's own header notes (serve.js:18-21). Cancelling a generate removes the world and
its scratch siblings but not that sidecar, so after a cancel the creation root advertises a completed
generation for a world that no longer exists. The startup sweep cannot clean it (no `.tmp-`/`.old-` in
the name); only the next generation overwrites it.
**Fix:** Snapshot the sidecar bytes at job start alongside `snapshotExtract`, and restore/remove it in
`settleCancelled` the same way the extract pointer is reconciled.

### IN-05: A failed listen on a --jobs server leaks the process `exit` listener and manager

**File:** `toolkit/lib/serve.js:431-444`
**Evidence:**
```js
server.once('error', (e) => { resolve({ ok: false, dir: root, port, error: ... }); });
if (jobsOn) {
  const onExit = () => jobs.shutdown();
  process.on('exit', onExit);
  server.once('close', () => { jobs.shutdown(); process.removeListener('exit', onExit); });
}
```
**Issue:** On `EADDRINUSE` the promise resolves from the `error` handler, but the server never emits
`close`, so the `exit` listener (and the job manager) are retained for the life of the process. A
long-lived process that retries `serve --jobs` accumulates listeners (MaxListenersExceededWarning
after 11) and every stale manager runs `shutdown()` at process exit.
**Fix:** Remove the listener in the error branch (or register a cleanup that runs on both `close` and
`error`):
```js
server.once('error', (e) => { if (jobsOn) process.removeListener('exit', onExit); resolve({ ... }); });
```
(declare `onExit` before the error handler).

### IN-06: Serve-contract sweeps the real `mods/creation` even when it runs against a fixture root

**File:** `toolkit/lib/serve-contract.js:460` (effect: `toolkit/lib/jobs.js:460`)
**Evidence:**
```js
// serve-contract.js
const jobsSrv = await startServer(root, '127.0.0.1', true);
// serve.js → createJobManager({ repoRoot: REPO_ROOT }) → sweepStaleScratch(creationRoot, startedAtMs)
```
**Issue:** The jobs-on server is started only to prove `GET /__jobs` and mapping identity, but its
manager is constructed against the real repo and immediately deletes stale `.tmp-`/`.old-` entries
under the real `mods/creation`. A contract check (including `--self-check`, which serves a tempdir
fixture) therefore mutates the user's workspace - and can race a concurrent `check-jobs`, which moves
that tree aside for its run.
**Fix:** Let serve-contract disable the sweep for its throwaway manager (e.g.
`createJobManager({ repoRoot, sweep: false })` plumbed through serve as a test-only option), or
document the side effect explicitly in the check's header.

### IN-07: `check-jobs` can permanently strand the user's `mods/creation` on a hard kill

**File:** `tools/check-jobs.js:426-453`
**Evidence:**
```js
backup = `${CREATION}.check-backup-${process.pid}`;
...
fs.renameSync(CREATION, backup);
...
} finally {
  fs.rmSync(CREATION, { recursive: true, force: true });
  if (backup && fs.existsSync(backup)) fs.renameSync(backup, CREATION);
}
```
**Issue:** The `finally` restore covers exceptions but not a hard kill (Ctrl+C, harness crash, machine
reboot). The user's creation root is then left as `mods/creation.check-backup-<old-pid>`; the next run
uses a new pid, sees no `mods/creation`, and never restores the old backup - it lingers under `mods/`
indefinitely (the startup sweep only walks the creation root).
**Fix:** At startup, restore any `mods/creation.check-backup-*` when `mods/creation` is absent (or
write a marker file and refuse to run until it is resolved).

### IN-08: `putrajayaUntouched` snapshots less than the tree it claims to protect

**File:** `tools/check-jobs.js:389-409`
**Evidence:**
```js
add(path.join(PUTRAJAYA_EXTRACT, 'active.json'));
for (const f of LOCKED_WORLD_FILES) add(path.join(PUTRAJAYA_WORLD, f));
...
walk(pinDir);
```
**Issue:** Only `active.json`, the three world outputs and the **active** pin tree are hashed. A stray
new sibling pin directory under `mods/putrajaya_test/extract`, a changed overlay sidecar, or any other
file under `mods/putrajaya_test` would not be detected, yet the section reports "Putrajaya untouched".
The verification's independent `git status` check covered this, but the in-check assertion (the one
that will become the gate row) is narrower than its name.
**Fix:** Walk the whole `mods/putrajaya_test` tree (skipping nothing), or assert `git status --porcelain
mods/putrajaya_test` is empty inside the check.

---

_Reviewed: 2026-12-09T06:23:00Z_
_Reviewer: OpenCode (gsd-code-reviewer)_
_Depth: standard_
