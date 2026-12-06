# Phase 12 Plan 02: forma-build Verb, Optional Validator & Merge Contract Summary

**`forma-build` is now a first-class toolkit verb — strict forma eval → normalize → mandatory lintglb → optional gltf-validator, one JSON object on stdout, stage-named failures, and no bytes written into `--out` unless every stage passes — and the merge contract that accepts its output by entry name is proven by three self-checking contract scripts.**

## Performance

- **Duration:** one session
- **Started:** 2026-12-04
- **Completed:** 2026-12-04
- **Tasks:** 3
- **Files modified:** 10 (5 new)

## Accomplishments
- `toolkit/index.js forma-build <script> --out <dir> --name <twr_x> --mode lods --lod1 <script>` prints exactly one JSON object and exits 0/1. All seven value flags (`--out --name --lod1 --mode --matid --validator-bin --entries`) are in `FLAGS_WITH_VALUE`, so `--out builds/x` can never be consumed as the `<script>` positional.
- Stage discipline: `args → eval → normalize → lintglb → validator`. Eval, normalize and lintglb all complete in the OS temp dir before anything is written, and the write into `--out` is tmp + rename — a failing verb leaves `--out` byte-identical (asserted by the contract check).
- `lintglb` is mandatory on the produced GLB (naming, LOD monotonicity, ≤ 3 LODs, one material, meshopt + quantization). Proven live: a fixture whose LOD1 is heavier than its LOD0 is rejected at `stage:'lintglb'`.
- Optional conformance gate (`toolkit/lib/gltf-validator.js`): absent → `skipped (not installed)`, verb green; installed → runs in-process with `externalResourceFunction` returning empty bytes (no network/disk fetches) and reports `ok`; installed-but-crashing → `status:'error'`, verb exit 1.
- Merge contract hardened and proven: entry names resolve from `tools/landmarks/data.js`/`--entries`/`--names`, never a regex; an unnormalized `forma_mesh` source is refused with exit 1 naming the offender; `_MATID` is preserved through meshopt decode with the normalizer's band values; one shared kit material; meshopt + quantization present; two consecutive merges are byte-identical.
- Docs: README and `docs/modding-guide.md` document the verb (flags, stages, exit codes, `validator` field), the merge entry rule, and the optional-validator install line. The guide's stride table now matches the engine (`stride 5 = [idx, x, z, rotY, scale]`, `stride 6 = [idx, x, yOff, z, rotY, scale]`).

## Files Created/Modified
- `toolkit/lib/forma-build.js` — the verb: arg/name/entry validation, strict eval, normalize, lintglb, validator, atomic write, result shape
- `toolkit/lib/gltf-validator.js` — resolve/run the optional validator; exhaustive status enum
- `toolkit/index.js` — `verbs['forma-build']`, usage string, seven value flags
- `tools/check-forma-build-contract.js` — 9 cases: happy path, syntax error, forma error, lintglb rejection, bad name, unknown entry, flag-value-before-positional, missing script, `--mode lods` without `--lod1`; stdout purity on every case
- `tools/check-gltf-validator.js` — absent / missing `--validator-bin` / broken validator / installed assertions
- `tools/check-merge-contract.js` — normalize → merge into a temp mod → node/`_MATID`/material/extension/determinism assertions + unnormalized rejection
- `tools/check-cli-contract.js` — new `forma-build` usage row; PASS/FAIL line replaced by one JSON verdict object
- `package.json` — `forma:build`, `check:forma-contract`, `check:merge-contract`, `check:gltf-validator`
- `README.md`, `docs/modding-guide.md` — verb, merge rule, validator

## Decisions Made
- **`--name` form is `^(bld|twr|sign)_[a-z0-9]+(_[a-z0-9]+)*$`** (underscore-separated segments). The plan text wrote `^(bld|twr|sign)_[a-z0-9]+$`, which rejects the table's own entries (`twr_kl_tower`); the table-driven form is the contract the plan's own happy path requires.
- **A bad name is reported at `stage:'lintglb'` with `issues[]`**, not `args`, so a "naming failure" reads the same as any other lint rejection.
- **`--validator-bin` may name a loader module** (`.js/.cjs/.mjs` → `require`) or an executable (spawned with the GLB path). This lets the check inject a deliberately broken validator without installing anything.
- **Derived tris are not persisted.** `build.js` does not write tiles back to `data.js`, so `merge-into-kit` — which reads `lods[].tris` for `kit.json` — is not re-run by this plan and the 12-01 kit/entry remain byte-identical.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Name regex rejected the table's own entries**
- **Found during:** Task 1 (first happy-path run failed with `stage:'lintglb'`)
- **Issue:** The plan's `^(bld|twr|sign)_[a-z0-9]+$` cannot match `twr_kl_tower` (underscore), so the verification command could never pass.
- **Fix:** `^(bld|twr|sign)_[a-z0-9]+(_[a-z0-9]+)*$`.
- **Files modified:** `toolkit/lib/forma-build.js`
- **Verification:** happy path exits 0 with `tris.lod0 = 3734`; `--name twr_BadName` still exits 1 at `stage:'lintglb'`.
- **Committed in:** 60f82f4

**2. [Rule 1 - Bug] Contract case plumbing consumed its own checks**
- **Found during:** Task 1 (every case reported `pass:false` while its own check had succeeded)
- **Issue:** The case harness evaluated `p.obj.ok` on a null object and then shadowed its own `pass`, so checks ran and were discarded.
- **Fix:** Explicit `verdict = typeof obj.ok === 'boolean'` gate; `pass` updated from the check's return.
- **Files modified:** `tools/check-forma-build-contract.js`
- **Verification:** 9/9 cases PASS, `stdoutPure: true`.
- **Committed in:** 60f82f4

**3. [Rule 1 - Bug] CLI contract printed a prose line, not a verdict object**
- **Found during:** Task 1 (`inspect-verdict --run "node tools/check-cli-contract.js"` → `unparseable stdout`)
- **Issue:** `check-cli-contract.js` ended with `CLI CONTRACT PASS`; the plan's own verify step wraps it in `inspect-verdict`, which requires a JSON verdict.
- **Fix:** Emit `{ok, verdict, failures}` (the existing PASS/FAIL exit code is unchanged, and no script greps the prose).
- **Files modified:** `tools/check-cli-contract.js`
- **Verification:** `inspect-verdict --run` → `verdict:"PASS"`, exit 0.
- **Committed in:** 60f82f4

**4. [Rule 1 - Bug] Merge fixture names were not in the default entry set**
- **Found during:** Task 3 (temp-mod merge refused `twr_merge_fixture`)
- **Issue:** `--entries` supplies the *metadata*; the accepted *name set* still came from the table, so a fixture entry could never merge.
- **Fix:** The contract passes the existing `--names` flag (same name→LOD expansion as the table path) alongside `--entries`. No regex allow-list is introduced; `merge-into-kit.js` itself needed no change.
- **Files modified:** `tools/check-merge-contract.js`
- **Verification:** merge exits 0, both nodes present, `_MATID` decodes to `{0,46}`; unnormalized `forma_mesh` still refused.
- **Committed in:** 60f82f4

---

**Total deviations:** 4 auto-fixed (all bugs)
**Impact on plan:** None to scope. Two of the four were plan-text defects that would have made the plan's own verification commands impossible to pass.

## Issues Encountered
- The validator's "present" path cannot be exercised without installing the optional package. It was verified for real with a temporary `npm install --no-save gltf-validator` (verb reported `status:'ok', errors:0, infos:2, tool:'gltf-validator 2.0.0-dev.3.10'`), then uninstalled; `package.json` was not modified, so on a clean checkout the honest state is `skipped (not installed)`.
- Windows PowerShell here renders redirected Node stdout as UTF-16 with BOM, so verdict files must be read back by Node, not parsed with `require()` in a shell one-liner.

## User Setup Required
Optional (D-04): `npm i -D --save-exact gltf-validator` to exercise the populated validator path. The phase passes without it.

## Next Phase Readiness
- Ready for plans 12-03/12-04: each remaining landmark is one `forma-build` call plus one merge call, with `check-forma-contract` / `check-merge-contract` as the standing gates.
- `data.js` rows for the new landmarks must be added first (the verb refuses names outside the table).

---
*Phase: 12-forma-adoption-landmark-kit*
*Completed: 2026-12-04*

## Self-Check: PASSED
