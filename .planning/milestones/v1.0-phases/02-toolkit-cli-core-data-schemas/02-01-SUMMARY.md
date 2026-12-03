# Plan 02-01 Summary: CLI Skeleton + JSON Output Contract

**Status:** COMPLETE
**Commit:** 32c8ef5
**Wave:** 1

## What was built
- `toolkit/index.js` — verb dispatcher (version/extract/validate/pack/deploy/serve/doctor registry), async main, harness-error guard
- `toolkit/lib/output.js` — emitResult single-JSON-object contract + stderr-only log helper
- `tools/check-cli-contract.js` — purity gate (one JSON value, ok/verb envelope, exit codes, --pretty indent)
- npm script `tk`

## Verification
- `node tools/check-cli-contract.js` → CLI CONTRACT PASS (version ok/exit 0, --pretty indents, unknown verb ok:false/exit 1)

## Decisions implemented
- D (autonomous): toolkit/ dir + node invocation; {ok, verb, ...} envelope; exit 0/1/2

## Notes
- Long-running verbs (serve) print the startup JSON object then return null to skip emitResult — stdout purity holds.
