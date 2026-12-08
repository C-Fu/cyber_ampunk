# Phase 14 — One-Way Lock Record (14-LOCKS.md)

Recorded before any bake code runs (plan 14-01 task 1, decision checkpoint).
These contracts are consumed offline by Phases 15–18; undoing any of them
needs a migration or breaks published consumers.

TRACKING=tracked-pin

## Tracking

Only the active pin and `active.json` are tracked, never scratch pin dirs.
The active pin (raw tiles + `features.geojson` + manifest sidecars, roughly
1.2 MB on first bake) is committed deliberately; scratch/staging pin dirs are
never committed. `.gitignore` therefore must NOT contain the line
`mods/putrajaya_test/extract/`.

Rationale: `mods/` precedent already tracks generated artifacts, and a
tracked active pin lets Phases 15–18 and the Phase 18 reproducibility gate
run offline from a fresh clone. A gitignored extract would make every
downstream phase depend on local disk and force a network re-bake after any
fresh clone.

## Fixtures location

Fixtures are locked to `tools/fixtures/geo/` — a new directory created by
this phase (it did not exist before Phase 14, so the home is explicit rather
than invented mid-task). Committed synthetic fixtures live there permanently,
e.g. `tools/fixtures/geo/rings-validity.json` and
`tools/fixtures/geo/heights-junk-table.json`.

Rationale: one explicit permanent home for geo check fixtures keeps the
Wave 0 checks reproducible from a fresh clone and prevents fixtures being
scattered or silently invented inside individual check scripts.

## Frozen features.geojson schema

Property fields are frozen here (buildings, roads, water):

- building: `kind`, `osm_id`, `render_height`, `render_min_height`,
  `height_source`, `suspect_default`, `hide_3d`, `repair`
- road: `kind`, `osm_id`, `class`, `subclass`, `oneway`, `brunnel`, `layer`,
  `name`
- water: `kind`, `osm_id`, `class`, `intermittent`

Geometry: Polygon/MultiPolygon for buildings and water;
LineString/MultiLineString for roads. Sort order: `layerRank`
`{building:0, road:1, water:2}` then `osm_id` ascending. Coordinates are
rounded to 7 decimal places.

Rationale: `features.geojson` is the offline consumer contract for Phases
15–18 (viewer, generator, buildings, gate). Freezing the field set, geometry
vocabulary, sort order, and rounding now means downstream consumers parse a
stable, deterministic file instead of re-deriving bake internals.

## Dated-pin layout

The extract lives at `mods/putrajaya_test/extract/`:

- `mods/putrajaya_test/extract/active.json` — pointer to the active pin
- Dated pin dirs named `YYYY-MM-DDTHHMMSSZ_tileVersionSegment_pathTaken`
  (UTC timestamp to the second; on a same-second collision the bake verb
  appends `_2`, `_3` sequence suffixes so every bake is a distinct directory
  and never an overwrite — new dated pin plus never silent overwrite)
- Each pin dir contains: `manifest.json`, `features.geojson`, `COVERAGE.md`,
  `ATTRIBUTION.md`, `tiles.json`, `raw/`

Rationale: dated pins give provenance and reproducibility — any bake can be
replayed or audited against its own manifest and per-tile hashes, consumers
read only the pinned dir named by `active.json`, and a new bake can never
silently overwrite the pin downstream phases already consumed.

## Transform constants

`EARTH_R = 6371008.8` (mean spherical radius, locked). This is the R used by
`toolkit/lib/geo/project.js` metres-per-degree factors (at lat0 2.934:
lat 111195.0802, lon 111049.3212 m/degree). The sign law is `x = +east`,
`z = -north`.

Rationale: the transform is the published lng/lat → game-metre contract
every later phase uses; locking one R and the signs prevents a mirrored or
shifted geometry drift between bake, viewer, and generator.

## Thresholds

- `artifactTolerancePct 1` — bake switches to the PBF/osmium fallback when
  >1% of features (buildings + roads) are boundary-artifact-affected
- `droppedFailPct 2` — bake fails closed if >2% of building footprints are
  dropped as invalid
- `droppedWarnPct 0.5` — 0.5–2% dropped warns with counts in the census

Rationale: thresholds are recorded before bulk generation so the spike scan,
the bake gate, and the census all judge the same bake against the same
numbers instead of tuning tolerances after seeing results.

## Width lock rule (single lower bound)

Smallest candidate width at or above
`max(startWidth - 4 m, STACK floor for the class)`, where STACK floors are:
motorway 18, trunk 16, primary 14, secondary 11, tertiary 9, minor 8,
service 4. Acceptance requires at least 99 percent centreline samples solid
on both sim legs, with the blur leg ON. There is ONE lower bound — the STACK
floor is inside this bound; there is no separate floor acceptance.

Rationale: the width sim (plan 14-04) chooses final widths from measured
landuse solidity, not from reserve-width guesses. Bounding candidates below
by `max(startWidth - 4, floor)` and requiring the same solidity on both sim
legs (raw and blurred) keeps the locked table honest, sim-proven, and
reproducible.

## Height-bucket mapping (single mapping)

One mapping table is used verbatim by the bake counts, the plan 14-04
census, and the plan 14-05 sum assertion:

- tile path (`render_height` key present): finite `render_height` over 5 →
  `height_source tile`, `suspectDefault false`, bucket `tileCertain`; finite
  `render_height` under 5 and over 0 → `height_source tile`,
  `suspectDefault false`, bucket `tileCertain` (a sub-5 value such as
  ceil(1 level × 3.66) = 4 cannot be the upstream 5 m default); finite
  `render_height` exactly 5 → `height_source tile`, `suspectDefault true`,
  bucket `tileSuspectDefault5m`; missing/non-finite/non-numeric/non-positive
  → `height_source default`, `quarantined true`, bucket `default`
- raw path (no `render_height` key): valid `height` parse →
  `height_source height`, bucket `measured`; valid `building:levels`/`levels`
  → `height_source levels`, bucket `levels`; else `height_source default`,
  bucket `default`, quarantined when junk was seen
- `quarantined` and `clamped` are overlay counters, never buckets
- Bucket sum identity: buildings = tileCertain + tileSuspectDefault5m +
  measured + levels + default (measured/levels zero on the tile path;
  tileCertain/tileSuspectDefault5m zero on the raw path)

Rationale: `render_height == 5` is ambiguous (it is both a plausible real
height and the upstream default), so a single mapping with an honest
suspect bucket prevents the bake, the census, and the sum assertion from
each inventing a different split of the same buildings.
