# Phase 18 Drive Routes: Bridge, Roundabout and Collision-Stop Calibration

**Recorded:** 2026-12-08
**Build:** `builds/putrajaya_test` (three-world: ampang, metro, putrajaya_test)
**Rows:** `putrajaya_test/bridge-drive`, `putrajaya_test/roundabout-drive`, `putrajaya_test/drive-stop`
**Commands:** `node tools/run-verify-gate.js --only <row substring>` per row, or `npm run verify:putrajaya` for the whole putrajaya group.
**Artifacts (gitignored evidence):** `builds/18-drive-route/bridge.json` + `bridge.png`, `builds/18-drive-route/roundabout.json` + `roundabout.png`, `builds/18-gate/drive-stop.json` + `boulevard.png` + `stop.png`; gate row logs `builds/18-gate/rows-{bridge,roundabout,drive-stop}.json`.

Every number below is copied from those JSON artifacts. The row verdict comes from the row's markers, never from this document (T-18-07).

## Row verdicts through the gate

| row id | verdict | checked screenshots (bytes) | gate duration |
|---|---|---|---|
| `putrajaya_test/bridge-drive` | PASS | `builds/18-drive-route/bridge.png` (1554623) | 25501 ms |
| `putrajaya_test/roundabout-drive` | PASS | `builds/18-drive-route/roundabout.png` (1509004) | 140284 ms |
| `putrajaya_test/drive-stop` | PASS | `builds/18-gate/boulevard.png` (1587282), `builds/18-gate/stop.png` (1441046) | 38590 ms |

Each drive row has `requireScreenshots: true`: the gate asserts each shot is a real PNG (magic bytes) of at least 5000 bytes, not merely that a path was produced.

## Bridge drive (`putrajaya_test/bridge-drive`)

Artifact: `builds/18-drive-route/bridge.json` (verdict PASS, 12/12 markers true, `honestGap` null).

| Field | Value |
|---|---|
| Target edge index | 1788 |
| Target osm_id | 1319574819 |
| Bridge midpoint (x, z) | −353.25, 194.36 |
| Spawn → midpoint distance | 29.48 m |
| Route | fromNode 1456 → destinationNode 1456, 1 waypoint, `lengthM` 0 |
| `respectsOneway` | **true** (`directedFound` true, no undirected fallback) |
| `bridgeSpan` (30 m band) | span **0.907** (minT 0, maxT 0.907, 16 on-bridge samples) |
| `bridgeSpanClose` (8 m band) | span 0.907 (minT 0, maxT 0.907, 8 on-bridge samples) |
| Close-band fast samples (≥ 5 km/h) | 8 |
| Marker `bridgeCrossed` | **true** (close-band span ≥ 0.8 and ≥ 2 close fast samples) |
| Peak HUD speed | 71 km/h |
| Travelled / drive duration | 128.98 m / 25501 ms |
| Timebox | 180 s (not expired) |
| Screenshot | `builds/18-drive-route/bridge.png` |

The route length 0 is honest, not missing: the spawn's nearest graph node IS the bridge edge's node, so the directed route is a single waypoint and the drive itself (270.81 m travelled) crosses the deck. The crossing marker is the 8 m-band accumulation, never endpoint proximity.

## Roundabout drive (`putrajaya_test/roundabout-drive`)

Artifact: `builds/18-drive-route/roundabout.json` (verdict PASS, 12/12 markers true, `honestGap` null).

| Field | Value |
|---|---|
| Ring edge indexes | 1561, 1562, 1566, 1570 |
| Ring osm_ids | 1168919658, 1168919659, 1168919662, 1168919665 |
| Ring centre (x, z) | −67.09, 428.31 |
| Radius / perimeter / circularity | 10.1 m / 68.7 m / 0.628 |
| Spawn → centre distance | 374.74 m (recorded identity, never asserted) |
| Route | fromNode 1456 → destinationNode 1409, 6 waypoints, `lengthM` 330.36 m |
| `respectsOneway` | **true** (`directedFound` true, no undirected fallback) |
| Ring progress | **−1327.94 degrees** (3.69 laps, direction negative, 142 in-band samples) |
| Marker `roundaboutCircled` | **true** (\|degrees\| ≥ 300) |
| Peak HUD speed | 59 km/h |
| Travelled / drive duration | 883.89 m / 140284 ms |
| Timebox | 300 s (not expired) |
| Screenshot | `builds/18-drive-route/roundabout.png` |

## Drive-stop re-proof (`putrajaya_test/drive-stop`)

Artifact: `builds/18-gate/drive-stop.json`. The row passes `outPath: builds/18-gate/drive-stop.json` and `outDir: builds/18-gate`, so this run writes nothing into `builds/17-drive-stop/`. With no opts the scenario still defaults to `builds/17-drive-stop/probe.json` and reads `builds/17-drive-stop/probe-run1.json`.

| Field | Value |
|---|---|
| Target row index | 1126, centre −484.42, 214.35, size 3.8 × 4.72 × 5 m, hash 2815493808 |
| Spawn → centre distance | 153.37 m (inside the recorded 157 ± 15 m envelope; overlay identity agrees) |
| Approach peak | 61 km/h |
| `stopKmh` (locked median reading) | **0 km/h** (threshold 6.1 km/h = max(2, 10 % of peak)) |
| Stop window (km/h) | 0, 0, 0, 0, 0, 0, 0, 0 |
| Distance at stop / minimum distance | 14.89 m / 9.28 m |
| Final speed | 0 km/h |
| Two-run stability vs `builds/17-drive-stop/probe-run1.json` | prior `stopKmh` 0, this run 0, delta **0** ≤ locked 0.20 → PASS (`twoRunStable` true) |
| Drive duration | 24330 ms (row 38590 ms) |
| Screenshots | `builds/18-gate/boulevard.png`, `builds/18-gate/stop.png` |

All 20 markers are true, including `stopReadingLow`, `finalSpeedLow`, `sustainedStop`, `stoppedNearTarget`, `boulevardCaptured` and `twoRunStable`.

## Phase 17 evidence isolation

A SHA-256 manifest of every file in `builds/17-drive-stop/` was taken before the runs (kept at `builds/17-drive-stop.sha256.txt`, gitignored). After all three rows ran, all 13 files were hash-identical, including:

| File | SHA-256 |
|---|---|
| `probe-run1.json` | `48AFBC4E0D99958466F634BC72FE257007DE9D17078AAD341D910E3810C3EF29` |
| `probe.json` | `60471046C4BFFA89063CAC781A245E0FC89F627E64E7FC4246C64777D307CF89` |
| `boulevard.png` | `69CC11517033799F1F26D729489B092458C106DAD5DB8678ED0446A5E49D329A` |
| `stop.png` | `1FDCF7140DE36839CC834C958CB47399CCA89AF2A7DBFC078DEC000295D74438` |

## Limits (honest)

- These are night captures: fine detail is low-contrast in the screenshots, which are evidence of a rendered frame, not a visual-quality rubric (the Phase 17 rubric is in `17-DRIVE-STOP.md`).
- Timeboxes: bridge 180 s, roundabout 300 s. Both rows finished inside them; a timebox expiry would FAIL the target marker and record `honestGap`, never pass silently.
- `honestGap` is null for both drive-route rows (required for a PASS row).
- Ring degrees are run-dependent (the 18-03 recorded run was −473.42 degrees; the gate runs measured −1317.95 and −1327.94). The marker is the ≥ 300-degree floor; no ceiling was changed in this plan.
- The drive-stop peak is run-dependent too (117, then 61 km/h across the two gate chains); the locked `stopKmh` reading, final speed and settle tail passed in both, and the two-run stability delta stayed 0.
