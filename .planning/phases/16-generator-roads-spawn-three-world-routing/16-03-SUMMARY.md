# Plan 16-03 SUMMARY — generate-world verb (graph, paint, spawn, real emit)

**Plan:** 16-03 — Generator Roads, Spawn & Three-World Routing (Phase 16)
**Tasks:** 3/3 complete
**Executor note:** Session was interrupted by a usage limit after tasks 1–2; the orchestrator verified disk state and completed task 3's remaining steps inline (task-3 emit had already run; probe re-run green, stale probe dir cleaned, commit + SUMMARY written). All plan commands/assertions executed as written or with documented PowerShell-safe equivalents.

## Commits

- `a71f0fd` feat(16-03): add roads graph + deterministic spawn core with SNAP_TOL 2.0 (task 1)
- `1b306ab` feat(16-03): wire generate-world verb with square bounds and frozen sidecar (task 2)
- `e21c95f` feat(16-03): emit real putrajaya_test tree into tracked overlay source (task 3)

## Verify results per task

- **Task 1 (graph + spawn core, TDD RED→GREEN):** `buildGraph`/`pickSpawn` exported; probe asserts envelope + spawn lock. Actuals on the active pin `2026-12-06T150400Z__pbf`: graph **nodes 1500, edges 1920** (envelope 1400–1550 / 1750–1950 ✓), largest component **1325** ≥1200 ✓, degree0 **0**, selfLoops 1, oneway edges 986; counts: roadFeatures 1442, drivable 1197, tunnels 6 features / 0 drivable parts dropped, bridges 28 features / 17 bridge edges, clippedRoadFeatures **138** (verbatim pin census), layerNegKeptFeatures **11**, closedParts 25, sameLayerCrossingsSplit **0**, gradeSeparatedCrossingsNotSplit **29** (never split ✓). Spawn: **osm_id 23844459** (hard lock), position **[-337.84, 169.23]** (±5 m ✓), yaw **-0.32894** (±0.02 of -0.3289 ✓), road edge 55, length 803.4 m, straightness 0.998766, land-side/centre-cap filters applied; point-to-segment distance to spawn road <0.5 m (bundle OX semantics).
- **Task 2 (verb wiring, RED→GREEN):** probe legs all green via PowerShell-safe spawnSync: leg 1 `--from-pin --out builds/16-gen-probe/...` ok:true; leg 2 explicit `--center 2.934,101.681 --bbox 2400x2000` ok:true (features always pin-sourced); leg 3 `--out ../outside-probe` **refused exit 1 at stage args, nothing written**. `--from-pin` is boolean: NOT in FLAGS_WITH_VALUE (precedent --force-pbf; parser ground truth toolkit/index.js:30-36 re-read). Require path `../../tools/generate-minimap.js` resolves. mapSchema.parse before write; sibling-tmp atomic emit; nothing written on failure. Square `texture.bounds` ±1200×±1200 with world bounds ±1200×±1000. Sidecar frozen field set present incl. `counts.clippedRoadFeatures=138`, `still.file='title/putrajaya_test-still.webp'` pinned at emit, `still.source=null` at emit. No timestamps/RNG in map.json/rasters/sidecar. USAGE is a single backtick template literal containing the canonical deploy command + tree-source statement (USAGE docs block exempt from core-literal rule; 16-05 strip rule presupposes exactly this form).
- **Task 3 (real emit):** canonical `node toolkit/index.js generate-world --from-pin --out mods/putrajaya_test/overlay/maps/putrajaya_test` → tracked tree `{map.json, landuse.png, minimap.png}` + `mods/putrajaya_test/overlay/generation-record.json`. Probe exit 0: name `putrajaya_test`, texture.bounds square span 2400, spawn osm 23844459, **on-disk SHA-256 == sidecar outputsSha256** for all three outputs; buildings/fillers empty (Phase 16 empty-lot contract).

## Output hashes (verbatim, from sidecar outputsSha256, re-verified on disk)

- `map.json` — `2cc27ea6ca1456cce467dfb81d5a642a8f5884d11e9e33049a7d3ef2975feaae`
- `landuse.png` — `d2cf2f9f1352d938477fbf0d8542e2cddee993b0506e9ffd737b278ac8f4a693`
- `minimap.png` — `62e54a2731d89765bd1fa3104e44b699e5753113bc664073eac0cee3371750ca`

## Notes

- Stale probe dir `builds/16-gen-probe` from the interrupted session deleted (re-created and cleaned by the task-2 probe legs as designed); `../outside-probe` never existed (leg 3 refused correctly).
- Graph counts sit inside the research envelopes (nodes 1500 in [1400,1550]; edges 1920 in [1750,1950]; largest 1325 ≥1200); no split-edge escape clause needed — osm 23844459 spawn lock held exactly, no deviation recorded.
- Determinism re-run hash compare is the 16-05 check's contract (GEN-02); this phase's probe proves sidecar-hash == disk-hash.
- STATE.md/ROADMAP.md untouched (orchestrator-owned). captures/live untouched (capture hook 333/333 on every commit).
