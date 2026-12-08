---
phase: 17-building-fillers-parameterization
plan: 05
subsystem: parameterization
tags: [pin-flag, second-bbox, bake-extract, dissolve-profile, osmium-pbf, containment, boot-check]

# Dependency graph
requires:
  - phase: 17-building-fillers-parameterization
    provides: "17-04 shape record (Visual PASS, Perf BLOCKED-ENV, no lock) and the drive-stop collider proof"
  - phase: 14-bake-spikes-pinned-extract-shared-geo-module
    provides: "bake-extract MVT tile path with the boundary-artifact scan, the PBF/osmium fallback decision and the conda-forge osmium recipe"
provides:
  - "generate-world --pin <extract-root|pin-dir> with insideRepo containment and unchanged default behavior"
  - "bake-extract splice dissolve at O(pairs) instead of O(F^3) restarts, with byte-exact output (MVT oracle + active-pin redecode parity)"
  - "17-SECOND-BBOX.md: the completed second-bbox record (Merdeka 800x800, pathDecision pbf, scratch pin 2026-12-07T135856Z__pbf, boot PASS)"
affects: [18, creation-tool]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Resolve and containment-check a pin source before any read; one loader accepts an active.json pointer or a pin dir"
    - "Optimise a hot loop only with byte-exact equivalence oracles: a stored MVT pin redecode hash, the active-pin redecode hash, and the recorded scan payload"
    - "The original greedy scan order is reproduced by an ordered candidate queue with lazy version invalidation (a failed pair is retried only when a member changes)"
    - "Record a blocking branch verbatim, then complete it when the prerequisite returns instead of forcing the rejected path"

key-files:
  created:
    - .planning/phases/17-building-fillers-parameterization/17-SECOND-BBOX.md
  modified:
    - toolkit/index.js
    - toolkit/lib/generate-world.js
    - toolkit/lib/bake-extract.js
    - .planning/phases/17-building-fillers-parameterization/17-SHAPE-DECISION.md
    - .planning/phases/17-building-fillers-parameterization/17-05-SUMMARY.md

key-decisions:
  - "--pin accepts two shapes: an extract root (active.json) and a pin dir (manifest.json + features.geojson); the pin-dir form records activeJsonPath: null because no pointer is involved"
  - "Containment is checked on the resolved pin root and on active.json before any pin read, and the pointer's resolved pin dir is checked too (T-17-09)"
  - "The second-bbox bake was never forced past its own scan decision: the MVT pre-scan's 7.383101% > 1% chose the PBF leg, and the PBF leg ran only after osmium was restored"
  - "The bake dissolve fix is scoped to exact-equivalence transformations: the pair queue preserves the original scan order and merge sequence, the match grid preserves the match list and order, and the arc prune can only skip pairs that cannot beat best"
  - "Perf remains BLOCKED-ENV (environment, not fillers): the shape record uses the checker-recognized PENDING-EVIDENCE value with the control-run evidence in prose; no lock, no merged-prism arm"

patterns-established:
  - "A source override is additive: default pin path, sidecar fields and map bytes stay identical when the flag is absent or points at the same source"
  - "A performance fix in a bake path ships with two independent hash oracles plus the recorded scan payload as its equivalence proof"

requirements-completed: [GEN-07]

# Metrics
duration: ~2h 10min (original bake) + ~1h 15min (profile, second bake, docs)
completed: 2026-12-07
---

# Phase 17 Plan 05: Building Fillers & Parameterization Proof Summary

**`generate-world` can be aimed at any contained pin (`--pin`), the bake dissolve splice was profiled and cut from O(F³) restarts to an ordered pair queue with byte-exact output (MVT probe 51.7 min → 59 s), and the second 800×800 m Merdeka bbox is now fully boot-proven: scratch pin `2026-12-07T135856Z__pbf`, boot verdict PASS.**

## Performance

- **Duration:** ~2 h 10 min (original bake session) + ~1 h 15 min (profile, second bake, docs)
- **Completed:** 2026-12-07
- **Tasks:** 2/2 (task 2 completed through its BLOCKED branch first, then through the restored toolchain)
- **Files modified:** 5 tracked

## Accomplishments

- `--pin` is a value flag in `toolkit/index.js` (the `--from-pin` pin-defaults flag stays boolean). `loadActivePin` takes an explicit source path and accepts either an extract root's `active.json` or a pin dir directly; `activeJsonPath` is the rel-posix path of the source (null for the pin-dir form).
- Containment (T-17-09): the resolved pin root and the `active.json` are checked with `insideRepo` before any pin read; the pointer's resolved pin dir is also checked, so a `..` pin name cannot escape. `--pin ..` is rejected with an "inside the repo" error.
- Default-equivalence: `--pin mods/putrajaya_test/extract` reproduces the default `map.json` byte-for-byte (sha256 `85b6924c…`), and the default sidecar pin path is unchanged (`2026-12-06T150400Z__pbf`). The pin-dir form reproduces the same hash.
- **Bake dissolve profiling and scoped fix**: stage timers (env-gated `BAKE_PROFILE=1`, stderr only) on the stored 12-tile MVT pin showed `buildingSplice` at 26.3 s of a 26.8 s dissolve. Instrumented counts: 102M pair lookups, 1.71M unique pair evaluations, average ring product 39, only 9,923 seam-split calls and 2,387 classify calls — the cost was the O(F³) restart-scan enumeration. The fix keeps the exact pair order and merge sequence via a min-heap candidate queue with lazy version invalidation, adds a grid match prefetch only above a 4096 ring-product threshold, walks seam arcs without allocating, and prunes pairs whose arc-length upper bound cannot beat best. MVT oracle CPU **25.4 s → 5.0 s**; Merdeka probe **3,099,348 ms → 59,196 ms** with an **identical scan payload**.
- **Second bbox (Merdeka 3.1478,101.6937, 800×800 m)**: the MVT pre-scan measured 810/10971 affected (7.383101% > 1%, per-detector duplicate 586, truncated 660, straightCut 20, sliver 3) so the bake took its own PBF leg. With the scratch osmium toolchain and the Geofabrik extract in place the bake succeeded (exit 0, 55,064 ms): pin `2026-12-07T135856Z__pbf`, 476 buildings / 932 roads / 9 water, validity dropped 0. A scratch world was generated with `--pin` (`map.json 63f451bb…`, differing from Putrajaya `85b6924c…`), the sidecar pin names the scratch pin, and the boot check passed (`enteredWorld putrajaya_test`, GPUs available, map fetch 200, HUD signals, audio running, no errors).
- Untouched-state proof: the real `active.json` still names `2026-12-06T150400Z__pbf` and `builds/putrajaya_test/maps/putrajaya_test/map.json` is still `85b6924c…`.

## Task Commits

Each work group was committed atomically:

1. **WG1: decisionRecord checker alignment** - `437e417` (docs)
2. **WG2: bake dissolve pair-queue optimization** - `ea1edb0` (perf)
3. **WG3: scratch osmium toolchain + PBF record** - `bb738ee` (docs)
4. **WG4: second-bbox bake → world → boot record** - this commit (docs)

Earlier commits for the original plan tasks: `190ad73` (--pin), `bb38e50` (BLOCKED record).

## Verification Results

- WG1: `node tools/check-putrajaya-world.js` → exit 0, **14/14 sections PASS** (decisionRecord now true; the Perf row uses the checker's PENDING-EVIDENCE value and the BLOCKED-ENV control-run evidence stays in prose).
- WG2 equivalence gates: `bake-extract --redecode mods/putrajaya_test/extract` → exit 0, `featuresSha256 94b0322ab95ee84ef4a10be884aaff5a2f81558a79d14bf68bdb9a35c8683b59` (manifest parity); `node tools/check-bake-extract.js --final-pin` → **PASS** (24/24 checks); stored MVT pin oracle hash unchanged `265b5887…`.
- WG2 profile evidence (Merdeka 250×250 probe, same 9 tiles as 800×800 because dissolve is pre-clip):
  - Before (old code): wall **3,099,348 ms**; top frames `distM` 47.6%, `trySplicePair` 28.9%, `ringOpen` 17.4%.
  - After: wall **59,196 ms**; top frames heap maintenance 46% (`spliceHeapCmp` 33.3% + `spliceHeapPop` 12.6%), `distM` 9.7%, GC 6.9%.
  - Identical scan payload both runs: affectedPct 7.383101, 810/10971, perDetector 20/3/586/660, stitched 8022, residualSplits 982, duplicatesRemoved 375, containmentRemoved 291.
  - Budget check: probe ≤ 300 s (59 s measured), full second-bbox bake ≤ 600 s (55 s measured), MVT oracle ≤ 60 s (5 s measured).
- WG3: `osmium version 1.19.1` (libosmium 2.23.1); PBF 254,415,059 B sha256 `A1A44DF6…` (+40,788 B vs the 14-03 record).
- WG4: bake exit 0 (`2026-12-07T135856Z__pbf`), `deploy` ok, `generate-world --pin` ok, `verify --scenario boot --map-name putrajaya_test` → **PASS** (6,338 ms).

## Decisions Made

- Two accepted `--pin` shapes with one loader result shape; the pin-dir form has no pointer, so `activeJsonPath` is honestly null.
- Containment covers the pin root, the active.json and the pointer-resolved pin dir before the pin manifest is read.
- The bake's own `pathDecision: pbf` is authoritative: no forcing. The branch was recorded BLOCKED first and completed later when the toolchain returned.
- The dissolve fix was accepted only after three independent byte-exact oracles agreed; no tolerance was widened.
- Perf stays BLOCKED-ENV with no lock: the shape record now expresses it as PENDING-EVIDENCE (the checker's accepted status) without dropping the measured evidence.

## Deviations from Plan

### Auto-fixed / recorded issues

**1. [Rule 3 - Blocking] The plan's deploy command names a tree source as a modDir**
- **Found during:** WG4 assembly
- **Issue:** `deploy mods/putrajaya_test …` fails with `mod.json not found` because `deployThreeWorld` requires a modDir and `mods/putrajaya_test` is a tree source.
- **Fix:** used the documented form from `generate-world`'s USAGE: `node toolkit/index.js deploy mods/ampang builds/17-second-bbox/build --map putrajaya_test`.
- **Files modified:** none (command correction recorded in 17-SECOND-BBOX.md).

**2. PBF byte drift**
- **Found during:** WG3
- **Issue:** the Geofabrik extract is 254,415,059 B vs 254,374,271 B recorded in 14-03 (+40,788 B; the file is regenerated upstream).
- **Fix:** recorded the drift and proceeded; counts may move slightly and no parity tolerance was touched.

**3. decisionRecord was failing on a documented status outside the checker's accepted set**
- **Found during:** WG1
- **Issue:** `Perf: BLOCKED-ENV` is not one of PASS/FAIL/PENDING-EVIDENCE, so the checker reported a criterion row without a status.
- **Fix:** the shape record now uses `Perf: PENDING-EVIDENCE` (the checker's accepted pending value) with the full BLOCKED-ENV control-run evidence in prose and the pending-evidence lock line; the checker was not weakened.

**4. The plan's task-2 automated verify short-circuits on a successful bake**
- **Found during:** WG4 verification
- **Issue:** it probes `<pin-root>/manifest.json`, but `writePin` puts `manifest.json` inside the dated pin dir and `active.json` at the root, so on success it takes its own BLOCKED branch and prints "BLOCKED branch recorded" without checking centre/bbox/boot.
- **Fix:** ran the literal script (exit 0) AND a strengthened variant that resolves the pin from `active.json` and asserts every intended condition: centre ≤ 50 m from Merdeka (measured 0 m), bbox 800×800, sidecar pin under `17-second-bbox`, map hash differs from Putrajaya, and boot PASS → `SECOND BBOX OK`.

## Known Stubs

None. The `BAKE_PROFILE` timers are env-gated diagnostics (stderr only) with no effect on output.

## Threat Flags

None - no new surface: osmium is invoked with fixed spawnSync arg arrays on the recorded Geofabrik source, the PBF path is the existing contained `--pbf-file` path, and the bake optimization only reorders work that was already performed (no new input or output).

## Self-Check: PASSED

- Files exist: 17-SECOND-BBOX.md (completed record), 17-05-SUMMARY.md, toolkit/lib/bake-extract.js (optimized dissolve), toolkit/index.js (`--pin`), toolkit/lib/generate-world.js (`loadActivePin(activePath)`).
- Commits exist: `190ad73`, `bb38e50`, `437e417`, `ea1edb0`, `bb738ee`.
- Scratch artifacts (gitignored): `builds/17-second-bbox/pin/2026-12-07T135856Z__pbf`, `builds/17-second-bbox/build`, `builds/17-bake-profile`.

---
*Phase: 17-building-fillers-parameterization*
*Completed: 2026-12-07*
