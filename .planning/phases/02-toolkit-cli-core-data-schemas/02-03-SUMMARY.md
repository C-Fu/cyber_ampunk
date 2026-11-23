# Plan 02-03 Summary: pack + deploy + serve Verbs

**Status:** COMPLETE
**Commit:** 7f454dd
**Wave:** 2

## What was built
- `toolkit/lib/deploy.js` — fs.cpSync full copy → overlay apply with path-safety (no absolute, no .., startsWith build-dir); capture read-only
- `toolkit/lib/pack.js` — mod.json + overlay manifest, path safety, schema validation of overlay data files
- `toolkit/lib/serve.js` — generalized static server (any dir, --port, latest-build default, EADDRINUSE JSON error, traversal guard)
- `mods/test-mod/` — overlay with name:'test-overlay' map marker
- builds/ gitignored

## Verification
- deploy → copiedFiles 332, appliedFiles [maps/metro/map.json]; deployed map name='test-overlay'; check-capture exit 0 (CAPTURE PRISTINE)
- pack test-mod → ok with validated:[map.json]; pack test-broken → exit 1 with both schema issues
- serve check → HTTP 200 on /maps/metro/map.json with overlay content (SERVE CHECK OK)

## Discovery during execution
- serve's --port parse initially read positional args (port landed in dir slot) — fixed by parsing raw argv before flag stripping.

## Decisions implemented
- D (autonomous): full-copy deploy into builds/<name>/; serve = generalized static server, no path rewriting (Phase 6 defers that)
