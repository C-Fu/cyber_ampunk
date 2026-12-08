# Phase 14 Spike Notes — Live Bake Evidence (plan 14-02)

Recorded 2026-12-06 from the first live `bake-extract` run against
OpenFreeMap planet vector tiles. These are measured numbers from the spike
pin, not research estimates; later plans (14-03 scan/fallback decision,
14-04 census/widths/heights lock, 14-05 final pin) consume them as-is.

## Live pin

- Pin: `2026-12-06T090606Z_20261122_124456_pt_mvt`
- `active.json` points at this pin; `manifest.pin` matches.
- Source: `openfreemap-tilejson`, pathTaken `mvt`, zoom 14.
- tilejsonVersion (TileJSON `version` field): `3.16.0`
- tileVersionSegment (template path segment after `/planet/`): `20261122_124456_pt`
- Tile URL template: `https://tiles.openfreemap.org/planet/20261122_124456_pt/{z}/{x}/{y}.pbf`
- fetchedAt: `2026-12-06T09:06:06.605Z`
- Features SHA-256: `c7da44e74420a2383ee44353ff0627732b1288583f39edbdede14ca205b4a1aa`

## Tile fetch evidence

- Fetched tile count: 12 (x 12818..12821 × y 8057..8059 at z14, i.e. centre
  tiles plus the locked 1-tile margin on every side).
- Per-tile bytes range: 26,830 .. 108,391 bytes (total 765,051 bytes).
  Every tile ≥ 1024 bytes; the 0-byte unversioned-URL trap did not occur
  because URLs came from the fetched TileJSON template.
- Per-tile SHA-256 values are recorded in `manifest.tiles` (64-hex each)
  and recompute from the stored `raw/14/{x}/{y}.pbf` bytes.

## Final centre

- Final centre (6dp): lat `2.934000`, lon `101.681000` — the requested
  Putra Mosque point stands unchanged; no nudge was needed.
- Evidence: nearest building/road vertex to the centre in the pinned
  `features.geojson` is 27.1 m away (road osm_id 1808938570 at
  [101.6812348, 2.9340673], measured via `toGame` from
  `toolkit/lib/geo/project.js`), well within the 250 m spike criterion.
- Bbox metres: 2400 × 2000 (bboxM `{w: 2400, h: 2000}`), origin = centre.

## Census headline (from manifest.counts)

- Buildings: 25 (tileCertain 22, tileSuspectDefault5m 3 — see below)
- Roads: 761 (drivable 695; by class e.g. service 278, tertiary 156,
  secondary 122, primary 67, path 49, motorway 6)
- Water: 10 features, waterAreaM2 672169.7
- Roundabouts (closed-ring-proxy): 8; oneway 668; tunnels 15; bridges 26
- Validity: dropped 2 of 27 pre-validity buildings (droppedPct 7.407%) —
  above the locked 2% fail threshold, but fail-closed enforcement is
  plan 14-03 scope; the tracer pin records the counts and warnings.
  Dropped osm_ids: 39347990, 84560490.
- Dissolve (tracer): duplicatesRemoved 34, stitched 0, residualSplits 52,
  polygonRoadsNormalized 58. Clipped at bbox edge: buildings 7, roads 106.
- hide3dBuildings: 8.

## Height buckets (tile path)

- tileCertain: 22
- tileSuspectDefault5m: 3
- measured: 0, levels: 0, default: 0 (zero on the tile path by the locked
  bucket mapping; tileSuspectDefault5m is the honest upper bound on the
  fallback share: 3/25 buildings).
- quarantined: 0, clamped: 0.

## transportation service histogram

Decoded (pre-dissolve) `transportation` features across all 12 fetched
tiles: 5452 total. `properties.service` values observed:

| service value | count |
|---|---:|
| parking_aisle | 243 |
| driveway | 30 |
| alley | 31 |
| siding | 2 |
| crossover | 1 |
| (absent) | 5145 |

- Parking-aisle discriminator: the exact observed value is
  `parking_aisle` (243 decoded features). Phase 16's drivable filter
  should drop `service=parking_aisle` using this exact string.

## transportation_name join probe

Decoded the `transportation_name` layer from the centre tile
`14/12819/8058` and compared feature ids with that tile's
`transportation` ids:

- transportation features / ids on the tile: 984 / 984
- transportation_name features / ids: 149 / 149
- Overlapping ids (present in both): 16
- Non-overlapping ids (name-layer only): 133
- Transportation ids with a name by id join: 16 of 984

Decision for this plan: road `name` stays `null` in the pinned extract.
An id join would fill only 16 ids and miss 133 named features, so it is
not a trivial join; any spatial name join is deferred (research Open
Question 2 / Phase 15 to decide). The probe outcome is recorded here so
14-03/14-05 do not re-litigate it.

## Offline redecode

- Command: `node toolkit/index.js bake-extract --redecode mods/putrajaya_test/extract`
- Exit code: 0, `ok: true`.
- Recomputed featuresSha256 equals `manifest.featuresSha256`
  (`c7da44e74420a2383ee44353ff0627732b1288583f39edbdede14ca205b4a1aa`)
  from stored raw bytes only, zero network use.

## Tracking

- `14-LOCKS.md` records `TRACKING=tracked-pin`: this pin and
  `active.json` stay on disk for the orchestrator commit.
  `git check-ignore mods/putrajaya_test/extract/active.json` reports no
  match (exit 1), consistent with tracked-pin.
