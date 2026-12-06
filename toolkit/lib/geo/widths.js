// Shared highway-class width table (Phase 14, GEO-04): the single locked
// per-class width/type table every downstream consumer imports. Values are
// transcribed from the recorded solidity simulation evidence at
// .planning/phases/14-bake-spikes-pinned-extract-shared-geo-module/width-sim/widths.json
// (recordedAt 2026-12-06T10:02:43.355Z from pin 2026-12-06T095124Z__pbf);
// tools/check-geo-module.js asserts WIDTH_TABLE equals that file per class.
// Semantics are per carriageway way: each OSM way receives its class width
// (dual carriageways are separate ways; *_link ways judge by parent class).
// PPJ reserve widths (32/22/16 m) are never used. Type strings come only
// from the schema roadType vocabulary (see tools/schemas/map-schema.js);
// this pure module hardcodes the strings and imports nothing. Pure CJS.
// WIDTH_TABLE values below are the sim-locked widths: smallest candidate at
// or above max(startWidth - 4 m, STACK floor) reaching at least 99 percent
// centreline solidity on both sim legs (blur on), never above the ARCH cap.
const WIDTH_TABLE = {
  motorway: { width: 20, type: 'boulevard' },
  trunk: { width: 16, type: 'boulevard' },
  primary: { width: 14, type: 'avenue' },
  secondary: { width: 11, type: 'avenue' },
  tertiary: { width: 9, type: 'street' },
  minor: { width: 8, type: 'street' },
  residential: { width: 8, type: 'street' },
  unclassified: { width: 8, type: 'street' },
  service: { width: 4, type: 'street' },
};
// Frozen entry-by-entry and as a table: the locked table must not be
// rewritable by any importer in the same process (widthForClass already
// returns fresh copies).
for (const entry of Object.values(WIDTH_TABLE)) Object.freeze(entry);
Object.freeze(WIDTH_TABLE);

// Per-carriageway-way lookup: *_link suffixes resolve to the parent class
// before lookup; unknown classes fall back to the minor entry (the caller
// counts unknowns). Returns a fresh {width, type} copy.
function widthForClass(cls) {
  let key = typeof cls === 'string' ? cls : '';
  if (key.endsWith('_link')) key = key.slice(0, -'_link'.length);
  const entry = Object.prototype.hasOwnProperty.call(WIDTH_TABLE, key)
    ? WIDTH_TABLE[key]
    : WIDTH_TABLE.minor;
  return { width: entry.width, type: entry.type };
}

module.exports = { WIDTH_TABLE, widthForClass };
