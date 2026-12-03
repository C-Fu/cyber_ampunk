---
phase: 01-capture-protection-format-re-schema-freeze
reviewed_at: 2026-11-24
status: clean
files_reviewed:
  - tools/audit-capture.js
  - tools/capture-manifest.js
  - tools/check-capture.js
  - tools/schemas/emit.js
  - tools/schemas/kit-schema.js
  - tools/schemas/map-schema.js
  - tools/validate-schemas.js
  - tools/roundtrip-map.js
  - tools/probe-map-discovery.js
  - tools/deobfuscate.sh
  - tools/experiment-map-discovery.sh
  - .githooks/pre-commit
---

# Phase 1 Code Review

**Status: clean** — no blocking findings, no fixes required.

## Review notes

- Exit-code discipline: all scripts return literal 0/1/2 on every path (verified
  programmatically); harness errors route through the async-IIFE `.catch` → exit 2
  per repo convention.
- Security: no eval, no child_process execution of external input; audit-capture
  shells out only to the repo's own manifest script with fixed argv. No secrets.
- Path safety: no new long-running server was committed; the one-off CDP probe
  connects to localhost only.
- Negative tests use temp-dir copies throughout — the pristine capture is never
  written to (post-run `check-capture.js` exit 0 confirms).
- Temp helper `/tmp/serve-any.mjs` (used during the probe run) is not tracked.
- One data-grounded schema correction during execution (props/signs have no hull
  in the captured kit.json) is documented in 01-03-SUMMARY.
