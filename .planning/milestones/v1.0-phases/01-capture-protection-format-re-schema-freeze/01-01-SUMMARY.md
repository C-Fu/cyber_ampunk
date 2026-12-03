# Plan 01-01 Summary: SHA-256 Capture Baseline + Mutation Guard

**Status:** COMPLETE
**Commit:** db7f139
**Wave:** 1

## What was built
- `tools/capture-manifest.js` — JSON-lines SHA-256 manifest generator (332 files, sorted paths)
- `tools/check-capture.js` — mutation check with `--selftest` negative mode (temp copies only)
- `tools/audit-capture.js` — full audit (regenerate to temp, compare, never overwrite baseline)
- `.githooks/pre-commit` — blocks commits on capture divergence; enabled via `git config core.hooksPath .githooks`
- `data/capture-baseline.jsonl` — committed manifest (the only git-side integrity record; captures/ is gitignored)
- `docs/capture-integrity.md` — usage + one-time hook setup
- `package.json` — repo root with npm scripts

## Verification (all exit 0)
- `node tools/check-capture.js` → 332/332 matched, RESULT: unmutated
- `node tools/check-capture.js --selftest` → SELFTEST PASS (partial copy, mutated copy, pristine copy all detected correctly)
- `node tools/audit-capture.js` → identical (332 entries)
- `sh .githooks/pre-commit` → exit 0

## Decisions implemented
- D-03: manifest covers captures/live/ only
- D-04: three guard tiers (check command / pre-commit hook / audit script)

## Notes
- Hashing all 332 files takes well under a second — hook overhead negligible.
- Pre-commit hook was exercised for real during the Phase 1 commits (blocked nothing; capture pristine throughout).
