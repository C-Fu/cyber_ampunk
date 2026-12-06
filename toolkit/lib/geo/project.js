// Shared geo projection (Phase 14, GEO-01/GEO-02): the ONLY place lng/lat
// math lives. Converts lon/lat degrees to game metres with the locked
// signs x = +east, z = -north (house axis law; BOUNDS convention in
// tools/generate-map.js), plus slippy-map tile math. Pure CJS, zero imports,
// no fs/network, no globals — every function takes an explicit origin so the
// bake verb records origin/factors in the manifest. No rounding here:
// rounding is a writer concern (7dp in features.geojson, r2() for game
// outputs in later phases), never applied inside toGame/fromGame.
const EARTH_R = 6371008.8;

function metresPerDegree(lat0) {
  const lat = EARTH_R * Math.PI / 180;
  const lon = lat * Math.cos(lat0 * Math.PI / 180);
  return { lat, lon };
}

function toGame(lon, lat, origin) {
  const m = metresPerDegree(origin.lat0);
  return [ (lon - origin.lon0) * m.lon, -(lat - origin.lat0) * m.lat ];
}

function fromGame(x, z, origin) {
  const m = metresPerDegree(origin.lat0);
  return [ origin.lon0 + x / m.lon, origin.lat0 - z / m.lat ];
}

function lon2tileX(lon, z) {
  const n = Math.pow(2, z);
  return Math.floor((lon + 180) / 360 * n);
}

function lat2tileY(lat, z) {
  const n = Math.pow(2, z);
  const rad = lat * Math.PI / 180;
  return Math.floor((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2 * n);
}

function tileLon(x, z) {
  const n = Math.pow(2, z);
  return x / n * 360 - 180;
}

function tileLat(y, z) {
  const n = Math.pow(2, z);
  const rad = Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n)));
  return rad * 180 / Math.PI;
}

// Hard cap on tile-range allocation: a planet-scale bbox at z14 would
// otherwise push hundreds of millions of entries and exhaust the heap
// before any caller-side validation could run. Callers that accept user
// input must still fail at their own args stage; this is the backstop.
const MAX_TILE_RANGE = 3000;

function tileRangeForBbox(bboxLonLat, z, marginTiles = 1) {
  if (!bboxLonLat || !Number.isFinite(bboxLonLat.west) || !Number.isFinite(bboxLonLat.south) ||
      !Number.isFinite(bboxLonLat.east) || !Number.isFinite(bboxLonLat.north)) {
    throw new RangeError('tileRangeForBbox: bbox coordinates must be finite numbers');
  }
  const n = Math.pow(2, z);
  const clampT = (v) => Math.max(0, Math.min(n - 1, v));
  const xMin = clampT(lon2tileX(bboxLonLat.west, z) - marginTiles);
  const xMax = clampT(lon2tileX(bboxLonLat.east, z) + marginTiles);
  const yMin = clampT(lat2tileY(bboxLonLat.north, z) - marginTiles);
  const yMax = clampT(lat2tileY(bboxLonLat.south, z) + marginTiles);
  const nx = Math.max(0, xMax - xMin + 1);
  const ny = Math.max(0, yMax - yMin + 1);
  if (nx * ny > MAX_TILE_RANGE) {
    throw new RangeError(`tileRangeForBbox: ${nx * ny} tiles exceeds the ${MAX_TILE_RANGE}-tile cap for this bbox at zoom ${z}`);
  }
  const tiles = [];
  for (let x = xMin; x <= xMax; x++) {
    for (let y = yMin; y <= yMax; y++) tiles.push({ x, y });
  }
  return tiles;
}

module.exports = { toGame, fromGame, metresPerDegree, tileRangeForBbox, lon2tileX, lat2tileY, tileLon, tileLat, EARTH_R, MAX_TILE_RANGE };
