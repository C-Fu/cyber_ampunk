---
phase: 17-building-fillers-parameterization
plan: 05
subsystem: parameterization
tags: [pin-flag, second-bbox, bake-extract, blocked-osmium, containment]

# Dependency graph
requires:
  - phase: 17-building-fillers-parameterization
    provides: "17-04 shape record (Visual PASS, Perf BLOCKED-ENV, no lock) and the drive-stop collider proof"
  - phase: 14-bake-spikes-pinned-extract-shared-geo-module
    provides: "bake-extract MVT tile path with the boundary-artifact scan and the PBF/osmium fallback decision"
provides:
  - "generate-world --pin <extract-root|pin-dir> with insideRepo containment and unchanged default behavior"
  - "17-SECOND-BBOX.md: the recorded BLOCKED branch (MVT scan 7.383101% > 1% -> pbf; osmium ENOENT) with exact command, error and install hint"
affects: [18, creation-tool]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Resolve and containment-check a pin source before any read; one loader accepts an active.json pointer or a pin dir"
    - "A timeboxed smoke records its blocking branch verbatim (command + error + evidence) instead of forcing a path the bake itself rejected"
    - "Default-equivalence of a new source flag is proven by hashing the default and explicit-source worlds, not by inspection"

key-files:
  created:
    - .planning/phases/17-building-fillers-parameterization/17-SECOND-BBOX.md
  modified:
    - toolkit/index.js
    - toolkit/lib/generate-world.js

key-decisions:
  - "--pin accepts two shapes: an extract root (active.json) and a pin dir (manifest.json + features.geojson); the pin-dir form records activeJsonPath: null because no pointer is involved"
  - "Containment is checked on the resolved pin root and on active.json before any pin read, and the pointer's resolved pin dir is checked too (T-17-09)"
  - "The second-bbox bake was NOT forced past its own scan decision: affectedPct 7.383101 > tolerance 1% triggered the PBF fallback and osmium is absent, so the branch is recorded BLOCKED"
  - "The MVT bake ran ~92 min on the dense KL window before reaching the scan decision - recorded as bake evidence, not attributed to this plan's changes"

patterns-established:
  - "A source override is additive: default pin path, sidecar fields and map bytes stay identical when the flag is absent or points at the same source"

requirements-completed: []

# Metrics
duration: ~2h 10min (bake ~92 min)
completed: 2026-12-07
---

# Phase 17 Plan 05: Building Fillers & Parameterization Proof Summary

**`generate-world` can now be aimed at any contained pin (`--pin`), proven byte-identical to the default when pointed at the same source; the second 800×800 m Merdeka bake is recorded BLOCKED because its own artifact scan chose the PBF path (7.383101% > 1%) and osmium is absent.**

## Performance

- **Duration:** ~2 h 10 min (second-bbox bake ~92 min)
- **Started:** 2026-12-07 ~15:40 +08
- **Completed:** 2026-12-07 ~17:45 +08
- **Tasks:** 2/2 (task 2 completed via the plan's own BLOCKED branch)
- **Files modified:** 3 (toolkit/index.js, toolkit/lib/generate-world.js, 17-SECOND-BBOX.md)

## Accomplishments

- `--pin` is a value flag in `toolkit/index.js` (the `--from-pin` pin-defaults flag stays boolean). `loadActivePin` now takes an explicit source path and accepts either an extract root's `active.json` or a pin dir directly; `activeJsonPath` is the rel-posix path of the source (null for the pin-dir form).
- Containment (T-17-09): the resolved pin root and the `active.json` are checked with `insideRepo` before any pin read; the pointer's resolved pin dir is also checked, so a `..` pin name cannot escape. `--pin ..` is rejected with an "inside the repo" error.
- Default-equivalence: `--pin mods/putrajaya_test/extract` reproduces the default `map.json` byte-for-byte (sha256 `85b6924c…`), and the default sidecar pin path is unchanged (`2026-12-06T150400Z__pbf`). The pin-dir form reproduces the same hash.
- Second bbox: baked Merdeka `3.1478,101.6937`, 800×800 m. The MVT artifact scan measured 810/10971 affected (7.383101% > 1% tolerance, per-detector duplicate 586, truncated 660, straightCut 20, sliver 3), so the bake chose `pathDecision: pbf`; the PBF leg then failed because `osmium` is absent (spawnSync ENOENT). Per the plan, the branch is recorded BLOCKED in `17-SECOND-BBOX.md` with the exact command, error and install hint - never forced.
- Untouched-state proof recorded: the real `active.json` still names `2026-12-06T150400Z__pbf` (sha256 `f7e1cf74…`) and `builds/putrajaya_test/maps/putrajaya_test/map.json` is still `85b6924c…` (15:06:39, before this run).

## Task Commits

Each task was committed atomically:

1. **task 1: --pin flag with containment and default-equivalence** - `190ad73` (feat)
2. **task 2: second-bbox bake -> generate -> boot-check (BLOCKED branch recorded)** - `bb38e50` (docs)

**Plan metadata:** this SUMMARY commit (docs)

## Files Created/Modified

- `toolkit/index.js` - `--pin` registered in `FLAGS_WITH_VALUE` with the boolean pin-defaults note kept.
- `toolkit/lib/generate-world.js` - `loadActivePin(activePath)` accepts an active.json path or a pin dir; pointer pin-dir containment; `--pin` resolution (extract root / pin dir) with `insideRepo` before any read.
- `.planning/phases/17-building-fillers-parameterization/17-SECOND-BBOX.md` - centre/bbox, exact command, verbatim bake error + scan object, pathDecision, osmium install hint, scratch-pin and boot fields marked not written/na, untouched-state hashes, ~92 min duration.

## Verification Results

- Task 1 automated verify -> `PIN FLAG OK` (identical map hash default vs explicit, `--pin ..` rejected with an "inside the repo" error, default sidecar pin unchanged). Pin-dir form additionally reproduced the same hash with `activeJsonPath: null`.
- Task 2 automated verify -> `BLOCKED branch recorded` (real active pin still `2026-12-06T150400Z__pbf`, doc carries the BLOCKED record).
- `node tools/check-putrajaya-world.js` -> `FAIL` on the single pre-existing `decisionRecord` criterion row (the 17-SHAPE-DECISION.md "Perf: BLOCKED-ENV" addendum from commit `3d5d19a` has no PASS/FAIL/PENDING-EVIDENCE token). All 13 other sections pass, including `gen01Literals`, `determinism`, `buildings` and `clearance`. Not caused by this plan; logged in `deferred-items.md`.

## Decisions Made

- Two accepted `--pin` shapes with one loader result shape; the pin-dir form has no pointer, so `activeJsonPath` is honestly null.
- Containment covers the pin root, the active.json and the pointer-resolved pin dir before the pin manifest is read.
- The bake's own `pathDecision: pbf` is authoritative: no forcing, no second bbox, no osmium hunt (a prior phase's micromamba env is out of scope unless tasked).

## Deviations from Plan

None - the plan executed as written, including its documented BLOCKED branch for the second-bbox bake.

### Blocking Outcome (not a deviation)

`17-SECOND-BBOX.md` records **BLOCKED**: the MVT artifact scan exceeds tolerance (7.383101% > 1%) and the PBF fallback needs `osmium` (`winget install osmium-tool.osmium`). GEN-07's boot proof therefore stays open; the `--pin` mechanism it depends on is done and proven default-equivalent.

---

**Total deviations:** 0
**Impact on plan:** GEN-07 is precisely blocked with a documented command instead of boot-proven.

## Issues Encountered

- The second-bbox MVT bake took ~92 min on the dense central-KL window (9 tiles) before reaching its scan decision - far above a smoke-test budget. It never hung (CPU-bound throughout) but indicates expensive dissolve/scan stages on dense multipart data; not attributable to this plan's changes.
- `check-putrajaya-world.js` `decisionRecord` section fails on the orchestrator's post-17-04 BLOCKED-ENV addendum format (pre-existing at `3d5d19a`, recorded in `deferred-items.md`).

## User Setup Required

To close GEN-07: `winget install osmium-tool.osmium`, download `https://download.geofabrik.de/asia/malaysia-singapore-brunei-latest.osm.pbf`, then re-run the recorded bake command in `17-SECOND-BBOX.md`.

## Next Phase Readiness

- `--pin` is reusable by the future creation tool (TOOL-01) and by Phase 18 if it needs an alternate source.
- GEN-07 stays open until osmium is available; the MVT bake cost (~92 min) is worth knowing before any future creation-tool bbox bake.
- The Perf item from 17-04 remains BLOCKED-ENV (no lock) per the shape record.

## Self-Check: PASSED

- Files exist: toolkit/index.js (`--pin`), toolkit/lib/generate-world.js (`loadActivePin(activePath)`), .planning/phases/17-building-fillers-parameterization/17-SECOND-BBOX.md
- Commits exist: 190ad73, bb38e50

---
*Phase: 17-building-fillers-parameterization*
*Completed: 2026-12-07*
