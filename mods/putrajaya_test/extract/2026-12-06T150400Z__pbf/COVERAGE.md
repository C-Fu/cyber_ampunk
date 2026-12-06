# Putrajaya Extract Coverage — 2026-12-06T150400Z__pbf

- Pin: 2026-12-06T150400Z__pbf
- Source: geofabrik-osmium-pbf (pathTaken: pbf)
- TileJSON version:  (segment: )
- Fetched at: 2026-12-06T15:04:00.949Z
- Centre: 2.934000, 101.681000
- Bbox (lon/lat): west 101.67019399067402, south 2.9250067963627546, east 101.69180600932597, north 2.9429932036372457
- Bbox (metres): 2400 x 2000
- Origin: lat0 2.934, lon0 101.681

## Boundary-artifact scan

- pathDecision: pbf (tolerancePct: 1)
- denominator: 4980, affected: 378 (7.590361%)
- perDetector: straightCut 17, sliver 2, duplicate 288, truncated 352
- stitched: 1012, residualSplits: 398, duplicatesRemoved: 244

## Roads

| class | count |
|---|---:|
| motorway | 6 |
| trunk | 0 |
| primary | 67 |
| secondary | 122 |
| tertiary | 180 |
| minor | 0 |
| service | 640 |
| residential | 130 |
| unclassified | 52 |
| path | 15 |
| track | 0 |
| rail | 0 |
| transit | 0 |
| ferry | 0 |
| pier | 0 |
| bridge | 0 |
| construction | 2 |
| other | 228 |

- Roads total: 1442
- Drivable roads: 1197

## Topology proxies

- Roundabouts: 12 (method: closed-ring-proxy)
- Oneway: 670
- Tunnels: 6
- Bridges: 28

## Buildings and heights

- Buildings: 485
- Heights measured: 7, levels: 14, default: 464
- Heights tileCertain: 0, tileSuspectDefault5m: 0
- Heights quarantined: 464, clamped: 0
- Fallback-dominant skyline: 95.7% of buildings use the tile 5 m default or locked fallback — downstream skyline claims must declare this
- Hide-3D buildings: 0
- Height histogram (top render_height values):
  - 5 m: 464
  - 29 m: 4
  - 76.86 m: 4
  - 7.32 m: 3
  - 10.98 m: 3
  - 43.92 m: 2
  - 18.3 m: 1
  - 20 m: 1
  - 36.6 m: 1
  - 84 m: 1

## Validity

- ok: 485, repaired: 0, windingFixed: 0, dedupedPoints: 0, holesDropped: 0, multipolygonFeatures: 0, ringClosed: 0, holeCrossingShell: 0, preValidityDroppedBuildings: 0, clippedHolesDropped: 0
- Dropped: 2 (0.41%) — thresholds: warn band 0.5% to 2%, bake fails closed above droppedFailPct 2% with no pin written
- Validity threshold outcome for droppedPct 0.41%: pass
- Dropped ids sample: 371135435, 610066995
- Dissolve: duplicatesRemoved 0, stitched 0, residualSplits 0, polygonRoadsNormalized 38

## Clipped at bbox edge

- Buildings: 42
- Roads: 138

## Water

- Water features: 4
- Water area: 15504 m2

## Attribution

© OpenStreetMap contributors (ODbL) — https://www.openstreetmap.org/copyright
