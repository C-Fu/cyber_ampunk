// toolkit `bake-extract` verb (BAKE-01/04/05): pinned Putrajaya extract bake —
// TileJSON fetch → MVT decode → osm_id dissolve → boundary-artifact scan → clip-after-stitch
// → validity repair/drop → height resolution → atomic dated-pin write.
// Network is confined to this verb's fetch stage (BAKE-05): toolkit/lib/geo/ and
// the check scripts contain no network calls, and --redecode recomputes the pin
// hash from stored raw bytes only. The whole pin is built in a sibling tmp
// directory, renamed into place, and active.json is flipped last; a failing
// stage writes nothing and leaves the previous active pin untouched.
// Stage order: fetch, decode, dissolve, scan, clip, validity, heights, write.
//
//   node toolkit/index.js bake-extract --center <lat,lon> --bbox <WxH metres> --out <dir>
//        [--force-pbf [--pbf-geojson <path>] [--pbf-file <path>]]
//        bake-extract --redecode <extract-root-or-pin-dir>
// PBF leg prerequisites: winget install osmium-tool.osmium, then download
// https://download.geofabrik.de/asia/malaysia-singapore-brunei-latest.osm.pbf
// Exit codes (via emitResult): 0 ok, 1 operation failure, 2 harness error.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { spawnSync } = require('node:child_process');
const { log } = require('./output.js');
const { metresPerDegree, tileRangeForBbox, tileLon, tileLat, EARTH_R } = require('./geo/project.js');
const { resolveHeight, DEFAULT_HEIGHT_M, CLAMP, LEVELS_FACTOR_M } = require('./geo/heights.js');
const { WIDTH_TABLE } = require('./geo/widths.js');
const { clipPolygonRing, clipLineString } = require('./geo/clip.js');
const { repairBuilding, classifyRing } = require('./geo/validity.js');

const REPO = path.join(__dirname, '..', '..');
const TILEJSON_URL = 'https://tiles.openfreemap.org/planet';
const UA = 'cyber-ampunk-bake-extract/0.1 (personal-use bake; tiles.openfreemap.org)';
const ZOOM = 14;
const USAGE = 'usage: bake-extract --center <lat,lon> --bbox <WxH metres> --out <dir> [--force-pbf [--pbf-geojson <path>] [--pbf-file <path>]] | bake-extract --redecode <pin-dir> (osmium prerequisite: winget install osmium-tool.osmium)';
const OSMIUM_INSTALL_HINT = 'winget install osmium-tool.osmium';
const GEOFABRIK_URL = 'https://download.geofabrik.de/asia/malaysia-singapore-brunei-latest.osm.pbf';
const THRESHOLDS = { artifactTolerancePct: 1, droppedFailPct: 2, droppedWarnPct: 0.5 };
const ATTRIBUTION = '© OpenStreetMap contributors (ODbL) — https://www.openstreetmap.org/copyright';
const ROAD_CLASSES = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service', 'residential', 'unclassified', 'path', 'track', 'rail', 'transit', 'ferry', 'pier', 'bridge', 'construction', 'other'];
const DRIVABLE = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service', 'residential', 'unclassified']);
const LAYER_RANK = { building: 0, road: 1, water: 2 };

function fail(stage, error, extra) {
  return { ok: false, verb: 'bake-extract', stage, error, ...(extra || {}) };
}

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function cloneJSON(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}

// Copy tile/fixture props into a null-prototype map by named key. Grouping is
// always by Map with numeric-string osm_id keys, never by merging arbitrary
// tag objects into a plain object (prototype-pollution discipline, T-14-06).
function copyProps(props) {
  const out = Object.create(null);
  if (props && typeof props === 'object') {
    for (const k of Object.keys(props)) out[k] = props[k];
  }
  return out;
}

function mergePropsFillMissing(propsList) {
  const out = Object.create(null);
  for (const p of propsList) {
    if (!p) continue;
    for (const k of Object.keys(p)) {
      if (!(k in out)) out[k] = p[k];
    }
  }
  return out;
}

function osmIdOf(v) {
  const n = Number(v);
  // Non-numeric ids coerce to 0 at ingest: downstream grouping and the
  // deterministic sort require a finite numeric osm_id (WR-14).
  return Number.isFinite(n) ? n : 0;
}

function round7(v) {
  const r = Math.round(v * 1e7) / 1e7;
  return r === 0 ? 0 : r;
}

function roundGeometry(geom) {
  if (!geom) return geom;
  function walkCoords(c) {
    if (!Array.isArray(c)) return c;
    if (c.length && typeof c[0] === 'number') return [round7(c[0]), round7(c[1])];
    return c.map(walkCoords);
  }
  return { type: geom.type, coordinates: walkCoords(cloneJSON(geom.coordinates)) };
}

function relPosix(absPath) {
  return path.relative(REPO, absPath).split(path.sep).join('/');
}

function insideRepo(absPath) {
  // Canonicalize with realpath where the target exists so a symlink or
  // junction planted inside the repo cannot smuggle paths outside it;
  // fall back to lexical resolution for not-yet-created outputs.
  let base = REPO;
  try { base = fs.realpathSync(REPO); } catch { /* keep lexical base */ }
  let target = path.resolve(absPath);
  try { target = fs.realpathSync(absPath); } catch { /* not yet created: lexical */ }
  const rel = path.relative(base, target);
  return !(rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel));
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function pinNameFor(fetchedAt, segment, pathTaken) {
  const d = fetchedAt instanceof Date ? fetchedAt : new Date(fetchedAt);
  const stamp = `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`;
  return `${stamp}_${segment}_${pathTaken}`;
}

function deriveBbox(center, bboxM) {
  const m = metresPerDegree(center.lat);
  return {
    west: center.lon - (bboxM.w / 2) / m.lon,
    south: center.lat - (bboxM.h / 2) / m.lat,
    east: center.lon + (bboxM.w / 2) / m.lon,
    north: center.lat + (bboxM.h / 2) / m.lat,
  };
}

// Canonical ring hash for exact-duplicate collapse: coords rounded 7dp,
// ring rotated to its lexicographically smallest vertex, both windings tried.
function canonicalRingHash(ring) {
  if (!Array.isArray(ring) || !ring.length) return '';
  let pts = ring.slice();
  const first = pts[0], last = pts[pts.length - 1];
  if (pts.length > 1 && first[0] === last[0] && first[1] === last[1]) pts = pts.slice(0, -1);
  const strs = pts.map((p) => `${round7(p[0]).toFixed(7)},${round7(p[1]).toFixed(7)}`);
  if (!strs.length) return '';
  let min = strs[0];
  for (const s of strs) if (s < min) min = s;
  const candidates = [];
  for (let i = 0; i < strs.length; i++) {
    if (strs[i] !== min) continue;
    const fwd = [];
    for (let k = 0; k < strs.length; k++) fwd.push(strs[(i + k) % strs.length]);
    candidates.push(fwd.join('|'));
    const rev = [];
    for (let k = 0; k < strs.length; k++) rev.push(strs[((i - k) % strs.length + strs.length) % strs.length]);
    candidates.push(rev.join('|'));
  }
  candidates.sort();
  return candidates[0];
}

function geometryBBox(geom) {
  let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity;
  let seen = false;
  function walk(c) {
    if (!Array.isArray(c) || !c.length) return;
    if (typeof c[0] === 'number') {
      seen = true;
      if (c[0] < minLon) minLon = c[0];
      if (c[0] > maxLon) maxLon = c[0];
      if (c[1] < minLat) minLat = c[1];
      if (c[1] > maxLat) maxLat = c[1];
      return;
    }
    for (const sub of c) walk(sub);
  }
  if (geom && geom.coordinates) walk(geom.coordinates);
  return seen ? { west: minLon, south: minLat, east: maxLon, north: maxLat } : null;
}

function shoelaceDeg2(ring) {
  if (!ring || !ring.length) return 0;
  let pts = ring.slice();
  const first = pts[0], last = pts[pts.length - 1];
  if (pts.length > 1 && first[0] === last[0] && first[1] === last[1]) pts = pts.slice(0, -1);
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

function truthyFlag(v) {
  return v === true || v === 1 || v === '1' || v === 'true' || v === 'yes';
}

// ---------------------------------------------------------------------------
// Intermediates: {layer:'building'|'transportation'|'water', osm_id, props, geometry}
// ---------------------------------------------------------------------------

function intermediatesFromNormalized(features) {
  const out = [];
  for (const feat of features || []) {
    const props = (feat && feat.properties) || {};
    let layer = null;
    if (props.kind === 'building') layer = 'building';
    else if (props.kind === 'road') layer = 'transportation';
    else if (props.kind === 'water') layer = 'water';
    else throw new Error(`bakeFromFeatures: feature with unknown kind "${props.kind}" (osm_id ${props.osm_id})`);
    out.push({
      layer,
      osm_id: osmIdOf(props.osm_id !== undefined && props.osm_id !== null ? props.osm_id : (props.id !== undefined ? props.id : 0)),
      props: copyProps(props),
      geometry: cloneJSON(feat.geometry),
      _tile: null,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Dissolve (14-03 full stitch safeguards): group by (layer, osm_id), then
// buildings: exact ring dedupe (canonical hash, both windings) → containment
// dedupe → seam splice of fragment pairs sharing at least 2 vertices within
// 1.5 m on a common tile-edge line (tileLon(x)/tileLat(y) for tiles in the
// fetch range; the shared-edge line through the matched vertices is the
// fallback candidate when tile provenance is absent, e.g. fixture ingress).
// Residue stays one MultiPolygon feature per osm_id counted residualSplits.
// Roads: chain parts end-to-end within 1.5 m counting stitched per join;
// unchainable residue stays MultiLineString counted residualSplits. Splice
// failures surface only here and in scan evidence, never as validity drops.
// Water groups by osm_id like roads/buildings: all polygon components for
// one id merge into a single feature (canonical-ring dedupe), so a lake
// split across tiles ships as one feature, not seam-cut fragments.
// Grouping uses Map with numeric-string
// osm_id keys and null-prototype prop copies (T-14-09); splice pairs are
// prefiltered by shared-vertex proximity within 1.5 m (T-14-10).
// ---------------------------------------------------------------------------

const SEAM_TOLERANCE_M = 1.5;

function polygonComponentsOf(geom) {
  if (!geom) return [];
  if (geom.type === 'Polygon') return [geom.coordinates];
  if (geom.type === 'MultiPolygon') return geom.coordinates;
  return [];
}

function ringOpen(ring) {
  if (!Array.isArray(ring) || !ring.length) return [];
  const pts = ring.slice();
  const first = pts[0], last = pts[pts.length - 1];
  if (pts.length > 1 && first[0] === last[0] && first[1] === last[1]) pts.pop();
  return pts;
}

function ringClosed(openPts) {
  if (!openPts.length) return [];
  return openPts.concat([[openPts[0][0], openPts[0][1]]]);
}

function distM(a, b, m) {
  const dx = (a[0] - b[0]) * m.lon;
  const dy = (a[1] - b[1]) * m.lat;
  return Math.sqrt(dx * dx + dy * dy);
}

// Tile-edge seam lines for the fetch range: tileLon(x) and tileLon(x+1) for
// every fetched tile x, likewise tileLat(y)/tileLat(y+1). Falls back to the
// bbox tile range when no fetch tiles were supplied (fixture ingress).
function seamTileLines(fetchTiles, bbox) {
  const tiles = Array.isArray(fetchTiles) && fetchTiles.length
    ? fetchTiles
    : (bbox ? tileRangeForBbox(bbox, ZOOM, 1) : []);
  const xs = new Set();
  const ys = new Set();
  for (const t of tiles) {
    xs.add(t.x); xs.add(t.x + 1);
    ys.add(t.y); ys.add(t.y + 1);
  }
  return {
    lonLines: Array.from(xs).sort((a, b) => a - b).map((x) => tileLon(x, ZOOM)),
    latLines: Array.from(ys).sort((a, b) => a - b).map((y) => tileLat(y, ZOOM)),
  };
}

function distToSeamLineM(pt, line, m) {
  if (line.kind === 'lon') return Math.abs(pt[0] - line.value) * m.lon;
  if (line.kind === 'lat') return Math.abs(pt[1] - line.value) * m.lat;
  // Shared-edge fallback line through segment a-b, measured in metres.
  const ax = line.a[0] * m.lon, ay = line.a[1] * m.lat;
  const px = pt[0] * m.lon, py = pt[1] * m.lat;
  const bx = line.b[0] * m.lon, by = line.b[1] * m.lat;
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (!len2) return Math.sqrt((px - ax) * (px - ax) + (py - ay) * (py - ay));
  let t = ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx, cy = ay + t * dy;
  return Math.sqrt((px - cx) * (px - cx) + (py - cy) * (py - cy));
}

function pointInRingOrOn(pt, openPts, m) {
  const n = openPts.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    const a = openPts[i];
    const b = openPts[(i + 1) % n];
    const abx = (b[0] - a[0]) * m.lon, aby = (b[1] - a[1]) * m.lat;
    const apx = (pt[0] - a[0]) * m.lon, apy = (pt[1] - a[1]) * m.lat;
    const cross = abx * apy - aby * apx;
    const len = Math.sqrt(abx * abx + aby * aby);
    if (len > 0 && Math.abs(cross) / len <= 0.01) {
      const dot = apx * abx + apy * aby;
      if (dot >= -0.01 && dot <= len * len + 0.01) return true;
    }
  }
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = openPts[i][0], yi = openPts[i][1];
    const xj = openPts[j][0], yj = openPts[j][1];
    const crosses = ((yi > pt[1]) !== (yj > pt[1])) &&
      (pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi);
    if (crosses) inside = !inside;
  }
  return inside;
}

function ringContainsRing(outerOpen, innerOpen, m) {
  if (!outerOpen.length || !innerOpen.length) return false;
  for (const pt of innerOpen) {
    if (!pointInRingOrOn(pt, outerOpen, m)) return false;
  }
  return true;
}

function bboxOfPoints(pts) {
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  let seen = false;
  for (const p of pts) {
    if (!Array.isArray(p) || p.length < 2) continue;
    seen = true;
    if (p[0] < west) west = p[0];
    if (p[0] > east) east = p[0];
    if (p[1] < south) south = p[1];
    if (p[1] > north) north = p[1];
  }
  return seen ? { west, south, east, north } : null;
}

function bboxesOverlapPositive(a, b) {
  if (!a || !b) return false;
  const w = Math.min(a.east, b.east) - Math.max(a.west, b.west);
  const h = Math.min(a.north, b.north) - Math.max(a.south, b.south);
  return w > 1e-9 && h > 1e-9;
}

// Seam length of one arc from -> to (inclusive) when every vertex is within the
// seam tolerance of the line, else null. Same predicate as walking the arc and
// checking each vertex, without materialising the index array.
function arcSeamCount(openPts, from, to, forward, line, m) {
  const n = openPts.length;
  let cur = from;
  let count = 1;
  if (distToSeamLineM(openPts[cur], line, m) > SEAM_TOLERANCE_M) return null;
  while (cur !== to) {
    cur = forward ? (cur + 1) % n : ((cur - 1) % n + n) % n;
    if (distToSeamLineM(openPts[cur], line, m) > SEAM_TOLERANCE_M) return null;
    count++;
  }
  return count;
}

// Split one ring at two matched vertices into the seam chain (every vertex
// within 1.5 m of the candidate line) and the non-seam arc from->to.
function splitRingAtSeam(openPts, i1, i2, line, m) {
  const n = openPts.length;
  const fwdCount = arcSeamCount(openPts, i1, i2, true, line, m);
  const bwdCount = arcSeamCount(openPts, i1, i2, false, line, m);
  if ((fwdCount === null) === (bwdCount === null)) return null;
  const seamFwd = fwdCount !== null;
  // Non-seam arc points, exactly the arcIndices-style index walk mapped to points.
  const other = [];
  let cur = i1;
  const forward = !seamFwd;
  other.push(openPts[cur]);
  while (cur !== i2) {
    cur = forward ? (cur + 1) % n : ((cur - 1) % n + n) % n;
    other.push(openPts[cur]);
  }
  return { other, seamCount: seamFwd ? fwdCount : bwdCount };
}

// Vertex matches within the seam tolerance: identical pairs and order to the
// former double loop (i ascending, then j ascending), with ringB vertices
// bucketed on a tolerance-sized grid so only nearby vertices are distance-tested
// (grid only pays off above GRID_MIN_PRODUCT; below it the plain loop is exact
// and cheaper).
const GRID_MIN_PRODUCT = 4096;
function seamMatches(ringA, ringB, m, stats) {
  if (stats) stats.matchProducts += ringA.length * ringB.length;
  const matches = [];
  if (ringA.length * ringB.length <= GRID_MIN_PRODUCT) {
    for (let i = 0; i < ringA.length; i++) {
      for (let j = 0; j < ringB.length; j++) {
        if (distM(ringA[i], ringB[j], m) <= SEAM_TOLERANCE_M) matches.push([i, j]);
      }
    }
    return matches;
  }
  const cell = SEAM_TOLERANCE_M;
  const grid = new Map();
  for (let j = 0; j < ringB.length; j++) {
    const k = `${Math.floor((ringB[j][0] * m.lon) / cell)},${Math.floor((ringB[j][1] * m.lat) / cell)}`;
    let bucket = grid.get(k);
    if (!bucket) grid.set(k, bucket = []);
    bucket.push(j);
  }
  for (let i = 0; i < ringA.length; i++) {
    const cx = Math.floor((ringA[i][0] * m.lon) / cell);
    const cy = Math.floor((ringA[i][1] * m.lat) / cell);
    const near = [];
    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      for (let gy = cy - 1; gy <= cy + 1; gy++) {
        const bucket = grid.get(`${gx},${gy}`);
        if (bucket) for (const j of bucket) near.push(j);
      }
    }
    near.sort((a, b) => a - b);
    for (const j of near) {
      if (distM(ringA[i], ringB[j], m) <= SEAM_TOLERANCE_M) matches.push([i, j]);
    }
  }
  return matches;
}

// Attempt one seam splice between two polygons. Returns the merged polygon
// [shell, ...holes] or null when no qualifying shared seam exists.
function trySplicePair(polyA, polyB, lines, m, stats) {
  if (stats) stats.spliceCalls++;
  const ringA = ringOpen(polyA[0]);
  const ringB = ringOpen(polyB[0]);
  if (ringA.length < 3 || ringB.length < 3) return null;
  const matches = seamMatches(ringA, ringB, m, stats);
  if (stats) stats.matchesTotal += matches.length;
  if (matches.length < 2) return null;
  const nA = ringA.length;
  const nB = ringB.length;
  let best = null;
  for (let c1 = 0; c1 < matches.length; c1++) {
    for (let c2 = c1 + 1; c2 < matches.length; c2++) {
      const [i1, j1] = matches[c1];
      const [i2, j2] = matches[c2];
      if (i1 === i2 || j1 === j2) continue;
      // Upper bound: splitRingAtSeam can only return one of the two arcs, so a
      // pair's score never exceeds the longer arc of each ring. Ties never
      // replace best (strict > below), so an upper bound <= best.score is exact.
      if (best) {
        const upper = Math.max(((i2 - i1 + nA) % nA) + 1, ((i1 - i2 + nA) % nA) + 1) +
          Math.max(((j2 - j1 + nB) % nB) + 1, ((j1 - j2 + nB) % nB) + 1);
        if (upper <= best.score) continue;
      }
      const pt1 = [(ringA[i1][0] + ringB[j1][0]) / 2, (ringA[i1][1] + ringB[j1][1]) / 2];
      const pt2 = [(ringA[i2][0] + ringB[j2][0]) / 2, (ringA[i2][1] + ringB[j2][1]) / 2];
      const candidates = [];
      for (const value of lines.lonLines) {
        if (Math.abs(pt1[0] - value) * m.lon <= SEAM_TOLERANCE_M &&
            Math.abs(pt2[0] - value) * m.lon <= SEAM_TOLERANCE_M) {
          candidates.push({ kind: 'lon', value });
        }
      }
      for (const value of lines.latLines) {
        if (Math.abs(pt1[1] - value) * m.lat <= SEAM_TOLERANCE_M &&
            Math.abs(pt2[1] - value) * m.lat <= SEAM_TOLERANCE_M) {
          candidates.push({ kind: 'lat', value });
        }
      }
      candidates.push({ kind: 'segment', a: pt1, b: pt2 });
      for (const line of candidates) {
        if (stats) stats.splitCalls++;
        const splitA = splitRingAtSeam(ringA, i1, i2, line, m);
        if (!splitA || splitA.other.length < 3) continue;
        if (stats) stats.splitCalls++;
        const splitB = splitRingAtSeam(ringB, j1, j2, line, m);
        if (!splitB || splitB.other.length < 3) continue;
        const open = splitA.other.slice().reverse().concat(splitB.other.slice(1, -1));
        const deduped = [];
        for (const pt of open) {
          const tail = deduped[deduped.length - 1];
          if (tail && tail[0] === pt[0] && tail[1] === pt[1]) continue;
          deduped.push([pt[0], pt[1]]);
        }
        if (deduped.length < 3) continue;
        const merged = [ringClosed(deduped)];
        for (let h = 1; h < polyA.length; h++) merged.push(cloneJSON(polyA[h]));
        for (let h = 1; h < polyB.length; h++) merged.push(cloneJSON(polyB[h]));
        // Stage attribution: a splice that would self-intersect is a splice
        // failure (residual split), never a later validity drop.
        if (stats) stats.classifyCalls++;
        const cls = classifyRing(merged[0]);
        if (cls.selfIntersects || cls.degenerate) continue;
        // Prefer the maximal seam (extreme matched vertices along the cut),
        // not the first adjacent matched pair along a long tile cut.
        const score = splitA.seamCount + splitB.seamCount;
        if (!best || score > best.score) best = { merged, score };
      }
    }
  }
  return best ? best.merged : null;
}

// Chain road parts end-to-end when endpoints coincide within 1.5 m. Returns
// the chains plus the join count (stitched). Unchainable parts stay separate.
function chainRoadParts(parts, m) {
  const chains = parts.map((p) => cloneJSON(p));
  let joins = 0;
  let merged = true;
  while (merged) {
    merged = false;
    outer:
    for (let i = 0; i < chains.length; i++) {
      for (let j = i + 1; j < chains.length; j++) {
        const a = chains[i];
        const b = chains[j];
        if (!a.length || !b.length) continue;
        const aStart = a[0], aEnd = a[a.length - 1];
        const bStart = b[0], bEnd = b[b.length - 1];
        let joined = null;
        if (distM(aEnd, bStart, m) <= SEAM_TOLERANCE_M) {
          joined = a.concat(b.slice(1));
        } else if (distM(aEnd, bEnd, m) <= SEAM_TOLERANCE_M) {
          joined = a.concat(b.slice().reverse().slice(1));
        } else if (distM(aStart, bStart, m) <= SEAM_TOLERANCE_M) {
          joined = a.slice().reverse().concat(b.slice(1));
        } else if (distM(aStart, bEnd, m) <= SEAM_TOLERANCE_M) {
          joined = b.concat(a.slice(1));
        }
        if (joined) {
          chains.splice(j, 1);
          chains[i] = joined;
          joins++;
          merged = true;
          break outer;
        }
      }
    }
  }
  return { chains, joins };
}

function groupTileInfo(group) {
  const perTile = new Map();
  const keys = new Set();
  for (const part of group.parts) {
    const t = part._tile;
    if (!t || !Number.isFinite(t.x) || !Number.isFinite(t.y)) continue;
    const key = `${t.x},${t.y}`;
    keys.add(key);
    perTile.set(key, (perTile.get(key) || 0) + 1);
  }
  let sameTileTwice = false;
  for (const n of perTile.values()) if (n >= 2) sameTileTwice = true;
  return { sameTileTwice, tileKeys: Array.from(keys) };
}

// Min-heap over [idA, verA, idB, verB] entries ordered by (idA, idB): the
// splice queue's scan order. Versions make stale entries detectable on pop.
function spliceHeapCmp(a, b) {
  return (a[0] - b[0]) || (a[2] - b[2]);
}

function spliceHeapPush(heap, e) {
  heap.push(e);
  let i = heap.length - 1;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (spliceHeapCmp(heap[p], heap[i]) <= 0) break;
    const tmp = heap[p]; heap[p] = heap[i]; heap[i] = tmp;
    i = p;
  }
}

function spliceHeapPop(heap) {
  const top = heap[0];
  const last = heap.pop();
  if (heap.length) {
    heap[0] = last;
    let i = 0;
    for (;;) {
      const l = i * 2 + 1;
      const r = l + 1;
      let s = i;
      if (l < heap.length && spliceHeapCmp(heap[l], heap[s]) < 0) s = l;
      if (r < heap.length && spliceHeapCmp(heap[r], heap[s]) < 0) s = r;
      if (s === i) break;
      const tmp = heap[s]; heap[s] = heap[i]; heap[i] = tmp;
      i = s;
    }
  }
  return top;
}

// Optional stage timing for profiling (BAKE_PROFILE=1). stderr only, so the
// stdout JSON contract is untouched; disabled by default and never read by
// the bake logic itself.
function stageProfiler(enabled) {
  if (!enabled) return null;
  const t = Object.create(null);
  return {
    add(k, ms) { t[k] = (t[k] || 0) + ms; },
    report() { process.stderr.write(`bake-profile ${JSON.stringify(t)}\n`); },
  };
}

function dissolveFragments(intermediates, opts) {
  const o = opts || {};
  const prof = stageProfiler(process.env.BAKE_PROFILE === '1');
  let t0 = prof ? performance.now() : 0;
  const originLat = o.origin && Number.isFinite(o.origin.lat0)
    ? o.origin.lat0
    : (o.bbox ? (o.bbox.south + o.bbox.north) / 2 : 2.934);
  const m = metresPerDegree(originLat);
  const lines = seamTileLines(o.fetchTiles, o.bbox);
  const groups = new Map();
  for (const item of intermediates) {
    const key = `${item.layer}:${String(item.osm_id)}`;
    if (!groups.has(key)) groups.set(key, { layer: item.layer, osm_id: item.osm_id, parts: [] });
    groups.get(key).parts.push(item);
  }
  let duplicatesRemoved = 0;
  let containmentRemoved = 0;
  let stitched = 0;
  let residualSplits = 0;
  let polygonRoadsNormalized = 0;
  // Pre-validity disappearances (WR-06): groups with no surviving geometry
  // are counted here so the dropped-footprint gate cannot be evaded by
  // losing footprints before the validity stage.
  let vanishedBuildings = 0;
  let vanishedRoads = 0;
  let vanishedWater = 0;
  const vanishedBuildingIds = [];
  const items = [];
  for (const group of groups.values()) {
    const props = mergePropsFillMissing(group.parts.map((p) => p.props));
    const tileInfo = groupTileInfo(group);
    if (group.layer === 'building') {
      // Step 1: exact ring dedupe by canonical hash (both windings).
      if (prof) t0 = performance.now();
      const seenRings = new Set();
      let polygons = [];
      for (const part of group.parts) {
        for (const poly of polygonComponentsOf(part.geometry)) {
          if (!Array.isArray(poly) || !poly.length) continue;
          const hash = canonicalRingHash(poly[0]);
          if (seenRings.has(hash)) {
            duplicatesRemoved++;
            continue;
          }
          seenRings.add(hash);
          polygons.push(cloneJSON(poly));
        }
      }
      if (prof) prof.add('buildingDedupe', performance.now() - t0);
      // Step 2: containment dedupe — drop any ring whose every vertex lies
      // inside-or-on another ring of the same osm_id.
      if (prof) t0 = performance.now();
      const kept = [];
      for (let idx = 0; idx < polygons.length; idx++) {
        const innerOpen = ringOpen(polygons[idx][0]);
        let contained = false;
        for (let other = 0; other < polygons.length; other++) {
          if (other === idx) continue;
          if (ringContainsRing(ringOpen(polygons[other][0]), innerOpen, m)) {
            contained = true;
            break;
          }
        }
        if (contained) {
          containmentRemoved++;
          duplicatesRemoved++;
        } else {
          kept.push(polygons[idx]);
        }
      }
      polygons = kept;
      if (prof) prof.add('buildingContainment', performance.now() - t0);
      if (!polygons.length) {
        vanishedBuildings++;
        if (vanishedBuildingIds.length < 100) vanishedBuildingIds.push(group.osm_id);
        continue;
      }
      // Step 3: seam splice fragment pairs sharing at least 2 vertices
      // within 1.5 m on a common tile-edge line, excising the cut edges.
      if (prof) t0 = performance.now();
      // Candidate-pair queue: the original loop restarts the i<j scan after
      // every merge and merges the FIRST spliceable pair. All pairs before that
      // one were tried and failed; a failed pair can only change when one of its
      // polygons changes. So the same merge sequence is produced by keeping the
      // not-yet-failed pairs in (idA, idB) order and re-queuing only pairs that
      // involve the polygon just merged. Ids are per group and ascending with
      // array order (removals preserve it), so (idA, idB) is the scan order.
      const spliceStats = prof ? { pairPops: 0, stalePops: 0, spliceCalls: 0, matchProducts: 0, matchesTotal: 0, splitCalls: 0, classifyCalls: 0 } : null;
      const alive = new Map();
      const polyById = new Map();
      for (let k = 0; k < polygons.length; k++) { alive.set(k, 0); polyById.set(k, polygons[k]); }
      const queue = [];
      const initialIds = [...alive.keys()];
      for (let a = 0; a < initialIds.length; a++) {
        for (let b = a + 1; b < initialIds.length; b++) spliceHeapPush(queue, [initialIds[a], 0, initialIds[b], 0]);
      }
      while (queue.length) {
        const [ia, va, ib, vb] = spliceHeapPop(queue);
        if (spliceStats) spliceStats.pairPops++;
        if (alive.get(ia) !== va || alive.get(ib) !== vb) {
          if (spliceStats) spliceStats.stalePops++;
          continue;
        }
        const res = trySplicePair(polyById.get(ia), polyById.get(ib), lines, m, spliceStats);
        if (!res) continue;
        const nextVer = va + 1;
        polyById.set(ia, res);
        polyById.delete(ib);
        alive.set(ia, nextVer);
        alive.delete(ib);
        stitched++;
        for (const [otherId, otherVer] of alive) {
          if (otherId === ia) continue;
          if (otherId < ia) spliceHeapPush(queue, [otherId, otherVer, ia, nextVer]);
          else spliceHeapPush(queue, [ia, nextVer, otherId, otherVer]);
        }
      }
      polygons = [...alive.keys()].sort((a, b) => a - b).map((id) => polyById.get(id));
      if (spliceStats) for (const [k, v] of Object.entries(spliceStats)) prof.add(`splice.${k}`, v);
      if (prof) prof.add('buildingSplice', performance.now() - t0);
      if (polygons.length > 1) residualSplits++;
      // Duplicate evidence for the scan is recomputed on the RESIDUAL
      // polygons after splice (WR-05): fragments the splice healed into
      // one polygon no longer count as duplicates.
      let duplicateFlag = false;
      if (polygons.length > 1) {
        duplicateFlag = tileInfo.sameTileTwice;
        if (!duplicateFlag) {
          const boxes = polygons.map((p) => bboxOfPoints(ringOpen(p[0])));
          outerBox:
          for (let i = 0; i < boxes.length; i++) {
            for (let j = i + 1; j < boxes.length; j++) {
              if (bboxesOverlapPositive(boxes[i], boxes[j])) {
                duplicateFlag = true;
                break outerBox;
              }
            }
          }
        }
      }
      const geometry = polygons.length === 1
        ? { type: 'Polygon', coordinates: polygons[0] }
        : { type: 'MultiPolygon', coordinates: polygons };
      items.push({
        layer: 'building', kind: 'building', osm_id: group.osm_id, props, geometry,
        _duplicateFlag: duplicateFlag, _sourceTiles: tileInfo.tileKeys,
      });
    } else if (group.layer === 'water') {
      // Water dissolve (WR-10): merge every polygon component for this
      // osm_id into one feature, with the same canonical-ring exact
      // dedupe as buildings, instead of shipping tile fragments.
      if (prof) t0 = performance.now();
      const seenRings = new Set();
      const polygons = [];
      for (const part of group.parts) {
        for (const poly of polygonComponentsOf(part.geometry)) {
          if (!Array.isArray(poly) || !poly.length) continue;
          const hash = canonicalRingHash(poly[0]);
          if (seenRings.has(hash)) {
            duplicatesRemoved++;
            continue;
          }
          seenRings.add(hash);
          polygons.push(cloneJSON(poly));
        }
      }
      if (!polygons.length) {
        vanishedWater++;
        continue;
      }
      if (prof) prof.add('waterDedupe', performance.now() - t0);
      // Preserve the MultiPolygon wrapper when any source part was a
      // MultiPolygon, even if dedupe leaves one component: wrapper type
      // is part of the byte-exact output.
      const sawMultiPolygon = group.parts.some((part) => part.geometry && part.geometry.type === 'MultiPolygon');
      const geometry = polygons.length === 1 && !sawMultiPolygon
        ? { type: 'Polygon', coordinates: polygons[0] }
        : { type: 'MultiPolygon', coordinates: polygons };
      items.push({ layer: 'water', kind: 'water', osm_id: group.osm_id, props, geometry });
    } else {
      // transportation → road: collect every line part, then chain parts
      // end-to-end within 1.5 m; polygon roads normalized via exterior ring.
      const parts = [];
      for (const part of group.parts) {
        const g = part.geometry;
        if (!g) continue;
        if (g.type === 'LineString') {
          parts.push(cloneJSON(g.coordinates));
        } else if (g.type === 'MultiLineString') {
          for (const line of g.coordinates) parts.push(cloneJSON(line));
        } else if (g.type === 'Polygon') {
          if (Array.isArray(g.coordinates) && g.coordinates.length) {
            parts.push(cloneJSON(g.coordinates[0]));
            polygonRoadsNormalized++;
          }
        } else if (g.type === 'MultiPolygon') {
          for (const poly of g.coordinates) {
            if (Array.isArray(poly) && poly.length) {
              parts.push(cloneJSON(poly[0]));
              polygonRoadsNormalized++;
            }
          }
        }
      }
      if (!parts.length) {
        vanishedRoads++;
        continue;
      }
      if (prof) t0 = performance.now();
      const chained = chainRoadParts(parts, m);
      if (prof) prof.add('roadChain', performance.now() - t0);
      // Duplicate evidence recomputed on the residual chains after
      // chaining (WR-05): a bent multi-part road that chained into one
      // line is healed geometry, not a duplicate.
      let duplicateFlag = false;
      if (chained.chains.length > 1) {
        duplicateFlag = tileInfo.sameTileTwice;
        if (!duplicateFlag) {
          const boxes = chained.chains.map((p) => bboxOfPoints(p));
          outerRoadBox:
          for (let i = 0; i < boxes.length; i++) {
            for (let j = i + 1; j < boxes.length; j++) {
              if (bboxesOverlapPositive(boxes[i], boxes[j])) {
                duplicateFlag = true;
                break outerRoadBox;
              }
            }
          }
        }
      }
      stitched += chained.joins;
      const endpointGap = chained.chains.length > 1;
      if (endpointGap) residualSplits++;
      const geometry = chained.chains.length === 1
        ? { type: 'LineString', coordinates: chained.chains[0] }
        : { type: 'MultiLineString', coordinates: chained.chains };
      items.push({
        layer: 'transportation', kind: 'road', osm_id: group.osm_id, props, geometry,
        _duplicateFlag: duplicateFlag, _sourceTiles: tileInfo.tileKeys, _endpointGap: endpointGap,
      });
    }
  }
  if (prof) prof.report();
  return {
    items,
    counts: { duplicatesRemoved, stitched, residualSplits, polygonRoadsNormalized, vanishedBuildings, vanishedRoads, vanishedWater },
    containmentRemoved,
    vanishedBuildingIds,
  };
}

// ---------------------------------------------------------------------------
// Clip (after dissolve, to the exact bbox rect only)
// ---------------------------------------------------------------------------

function closeClippedRing(openPts) {
  if (!openPts || openPts.length < 3) return null;
  const pts = openPts.map((p) => [p[0], p[1]]);
  const first = pts[0], last = pts[pts.length - 1];
  if (first[0] === last[0] && first[1] === last[1]) return pts;
  pts.push([first[0], first[1]]);
  return pts;
}

function clipPolygonCoords(poly, rect, stats) {
  if (!Array.isArray(poly) || !poly.length) return null;
  const shell = closeClippedRing(clipPolygonRing(poly[0], rect));
  if (!shell) return null;
  const out = [shell];
  for (let h = 1; h < poly.length; h++) {
    const hole = closeClippedRing(clipPolygonRing(poly[h], rect));
    if (hole) out.push(hole);
    else if (stats) stats.clippedHolesDropped++;
  }
  return out;
}

function clipGeometry(geom, kind, rect, stats) {
  if (!geom) return null;
  if (geom.type === 'Polygon') {
    const c = clipPolygonCoords(geom.coordinates, rect, stats);
    return c ? { type: 'Polygon', coordinates: c } : null;
  }
  if (geom.type === 'MultiPolygon') {
    const comps = [];
    for (const poly of geom.coordinates) {
      const c = clipPolygonCoords(poly, rect, stats);
      if (c) comps.push(c);
    }
    return comps.length ? { type: 'MultiPolygon', coordinates: comps } : null;
  }
  if (geom.type === 'LineString') {
    const parts = clipLineString(geom.coordinates, rect);
    if (!parts.length) return null;
    return kind === 'road'
      ? { type: 'MultiLineString', coordinates: parts }
      : { type: 'LineString', coordinates: parts[0] };
  }
  if (geom.type === 'MultiLineString') {
    const parts = [];
    for (const line of geom.coordinates) {
      for (const p of clipLineString(line, rect)) parts.push(p);
    }
    return parts.length ? { type: 'MultiLineString', coordinates: parts } : null;
  }
  return null;
}

function clipStage(items, rect) {
  const out = [];
  const clippedAtBboxEdge = { buildings: 0, roads: 0 };
  // Whole features that clip away to nothing (WR-06) are counted by kind
  // so they enter the validity denominator/numerator instead of vanishing.
  const stats = { clippedHolesDropped: 0 };
  let clippedAwayBuildings = 0;
  let clippedAwayRoads = 0;
  const clippedAwayBuildingIds = [];
  for (const item of items) {
    const bb = geometryBBox(item.geometry);
    if (bb) {
      const intersects = bb.east >= rect.west && bb.west <= rect.east && bb.north >= rect.south && bb.south <= rect.north;
      const straddles = bb.west < rect.west || bb.east > rect.east || bb.south < rect.south || bb.north > rect.north;
      if (intersects && straddles) {
        if (item.kind === 'building') clippedAtBboxEdge.buildings++;
        else if (item.kind === 'road') clippedAtBboxEdge.roads++;
      }
    }
    const clipped = clipGeometry(item.geometry, item.kind, rect, stats);
    if (!clipped) {
      if (item.kind === 'building') {
        clippedAwayBuildings++;
        if (clippedAwayBuildingIds.length < 100) clippedAwayBuildingIds.push(item.osm_id);
      } else if (item.kind === 'road') {
        clippedAwayRoads++;
      }
      continue;
    }
    out.push({ ...item, geometry: clipped });
  }
  return {
    items: out,
    clippedAtBboxEdge,
    clippedAwayBuildings,
    clippedAwayRoads,
    clippedAwayBuildingIds,
    clippedHolesDropped: stats.clippedHolesDropped,
  };
}

// ---------------------------------------------------------------------------
// Validity + heights/finalize + census
// ---------------------------------------------------------------------------

function validityStage(items, opts) {
  const o = opts || {};
  // Buildings that vanished before this stage (empty dissolve groups,
  // clip-away at the bbox edge) count in BOTH numerator and denominator
  // of droppedPct (WR-06), so the fail-closed gate cannot be evaded by
  // losing invalid footprints upstream.
  const preValidityDroppedBuildings = Number.isFinite(o.preValidityDroppedBuildings) ? o.preValidityDroppedBuildings : 0;
  const counts = {
    ok: 0, repaired: 0, windingFixed: 0, dedupedPoints: 0, holesDropped: 0,
    ringClosed: 0, holeCrossingShell: 0, multipolygonFeatures: 0,
    dropped: 0, preValidityDroppedBuildings, clippedHolesDropped: o.clippedHolesDropped || 0,
    droppedPct: 0, droppedIdsSample: [],
  };
  for (const id of o.preValidityDroppedIds || []) {
    if (counts.droppedIdsSample.length < 100) counts.droppedIdsSample.push(id);
  }
  let preValidity = 0;
  const out = [];
  for (const item of items) {
    if (item.kind !== 'building') {
      out.push(item);
      continue;
    }
    preValidity++;
    const res = repairBuilding({ type: 'Feature', properties: item.props, geometry: item.geometry });
    if (res.action === 'dropped') {
      counts.dropped++;
      if (counts.droppedIdsSample.length < 100) counts.droppedIdsSample.push(item.osm_id);
      continue;
    }
    if (res.action === 'ok') counts.ok++;
    else counts.repaired++;
    const reasons = res.reasons || [];
    // Every reason repairBuilding emits is tallied (WR-08), using the
    // per-occurrence counts so dedupedPoints/holesDropped mean what
    // their names claim.
    const rc = res.reasonCounts || null;
    counts.windingFixed += rc ? (rc.windingFixed || 0) : (reasons.includes('windingFixed') ? 1 : 0);
    counts.dedupedPoints += rc ? (rc.pointsDeduped || 0) : (reasons.includes('pointsDeduped') ? 1 : 0);
    counts.holesDropped += rc ? (rc.holesDropped || 0) : (reasons.includes('holesDropped') ? 1 : 0);
    counts.ringClosed += rc ? (rc.ringClosed || 0) : (reasons.includes('ringClosed') ? 1 : 0);
    counts.holeCrossingShell += rc ? (rc.holeCrossingShell || 0) : (reasons.includes('holeCrossingShell') ? 1 : 0);
    if (reasons.includes('multipolygons')) counts.multipolygonFeatures++;
    out.push({ ...item, geometry: res.feature.geometry, repairAction: res.action, repairReasons: reasons });
  }
  const denominator = preValidity + preValidityDroppedBuildings;
  counts.droppedPct = denominator > 0 ? ((counts.dropped + preValidityDroppedBuildings) / denominator) * 100 : 0;
  return { items: out, validity: counts };
}

function finalizeFeatures(items, ctx) {
  const heights = { measured: 0, levels: 0, default: 0, tileCertain: 0, tileSuspectDefault5m: 0, quarantined: 0, clamped: 0, histogramTop: [] };
  const tally = new Map();
  let hide3dBuildings = 0;
  const features = [];
  for (const item of items) {
    const geometry = roundGeometry(item.geometry);
    if (!geometry) continue;
    if (item.kind === 'building') {
      const resolved = resolveHeight(item.props);
      heights[resolved.bucket]++;
      if (resolved.quarantined) heights.quarantined++;
      if (resolved.clamped) heights.clamped++;
      tally.set(resolved.render_height, (tally.get(resolved.render_height) || 0) + 1);
      const hide3d = truthyFlag(item.props.hide_3d);
      if (hide3d) hide3dBuildings++;
      const reasons = item.repairReasons || [];
      const repair = reasons.length ? reasons.join('+') : 'ok';
      features.push({
        type: 'Feature',
        properties: {
          kind: 'building',
          osm_id: item.osm_id,
          render_height: resolved.render_height,
          render_min_height: resolved.render_min_height,
          height_source: resolved.height_source,
          suspect_default: resolved.suspectDefault,
          hide_3d: hide3d,
          repair,
        },
        geometry,
      });
    } else if (item.kind === 'road') {
      const p = item.props;
      const cls = typeof p.class === 'string' && p.class ? p.class : 'other';
      let layerVal = 0;
      if (Number.isFinite(p.layer)) layerVal = p.layer;
      else if (p.layer !== null && p.layer !== undefined && Number.isFinite(Number(p.layer))) layerVal = Number(p.layer);
      features.push({
        type: 'Feature',
        properties: {
          kind: 'road',
          osm_id: item.osm_id,
          class: cls,
          subclass: p.subclass === null || p.subclass === undefined ? null : String(p.subclass),
          oneway: truthyFlag(p.oneway) ? 1 : 0,
          brunnel: p.brunnel === null || p.brunnel === undefined ? null : String(p.brunnel),
          layer: layerVal,
          // Road names from the PBF leg are preserved (WR-09); the tile
          // path carries no name prop and still yields null. --redecode
          // passes preserveRoadNames:false for pins baked before this
          // fix (their frozen names are all null) so stored pins still
          // reproduce byte-exactly.
          name: ctx && ctx.preserveRoadNames === false
            ? null
            : (p.name === null || p.name === undefined ? null : String(p.name)),
        },
        geometry,
      });
    } else {
      const p = item.props;
      features.push({
        type: 'Feature',
        properties: {
          kind: 'water',
          osm_id: item.osm_id,
          class: p.class === null || p.class === undefined ? null : String(p.class),
          intermittent: truthyFlag(p.intermittent) ? 1 : 0,
        },
        geometry,
      });
    }
  }
  heights.histogramTop = Array.from(tally.entries())
    .sort((a, b) => (b[1] - a[1]) || (a[0] - b[0]))
    .slice(0, 10)
    .map(([v, c]) => [v, c]);
  features.sort((a, b) => {
    const dr = LAYER_RANK[a.properties.kind] - LAYER_RANK[b.properties.kind];
    if (dr !== 0) return dr;
    const na = Number(a.properties.osm_id);
    const nb = Number(b.properties.osm_id);
    // Guarded: a NaN difference is !== 0 and would corrupt the sort.
    const dn = Number.isFinite(na) && Number.isFinite(nb) ? na - nb : 0;
    if (dn !== 0) return dn;
    const ga = JSON.stringify(a.geometry);
    const gb = JSON.stringify(b.geometry);
    return ga < gb ? -1 : (ga > gb ? 1 : 0);
  });
  return { features, heights, hide3dBuildings };
}

function buildCensus(features, fin, validity, dissolveCounts, clippedAtBboxEdge, m) {
  const roadsByClass = {};
  for (const c of ROAD_CLASSES) roadsByClass[c] = 0;
  let buildings = 0, roads = 0, water = 0, drivableRoads = 0, oneway = 0, tunnels = 0, bridges = 0;
  let roundaboutCount = 0;
  let waterAreaM2 = 0;
  const mPerDeg2 = m.lon * m.lat;
  for (const f of features) {
    const p = f.properties;
    if (p.kind === 'building') {
      buildings++;
    } else if (p.kind === 'road') {
      roads++;
      if (Object.prototype.hasOwnProperty.call(roadsByClass, p.class)) roadsByClass[p.class]++;
      else roadsByClass.other++;
      const drivable = DRIVABLE.has(p.class);
      if (drivable) drivableRoads++;
      if (p.oneway === 1) oneway++;
      if (p.brunnel === 'tunnel') tunnels++;
      if (p.brunnel === 'bridge') bridges++;
      if (drivable) {
        const parts = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
        for (const part of parts) {
          if (!Array.isArray(part) || part.length < 8) continue;
          const first = part[0], last = part[part.length - 1];
          const closed = Math.abs(first[0] - last[0]) <= 1e-7 && Math.abs(first[1] - last[1]) <= 1e-7;
          if (!closed) continue;
          const area = Math.abs(shoelaceDeg2(part)) * mPerDeg2;
          if (area > 500) { roundaboutCount++; break; }
        }
      }
    } else if (p.kind === 'water') {
      water++;
      const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : (f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : []);
      for (const poly of polys) {
        if (!Array.isArray(poly) || !poly.length) continue;
        let a = Math.abs(shoelaceDeg2(poly[0])) * mPerDeg2;
        for (let h = 1; h < poly.length; h++) a -= Math.abs(shoelaceDeg2(poly[h])) * mPerDeg2;
        if (a > 0) waterAreaM2 += a;
      }
    }
  }
  return {
    buildings,
    roads,
    water,
    roadsByClass,
    drivableRoads,
    roundabouts: { count: roundaboutCount, method: 'closed-ring-proxy' },
    oneway,
    tunnels,
    bridges,
    heights: fin.heights,
    validity,
    dissolve: dissolveCounts,
    clippedAtBboxEdge,
    waterAreaM2: Math.round(waterAreaM2 * 100) / 100,
    hide3dBuildings: fin.hide3dBuildings,
  };
}

// ---------------------------------------------------------------------------
// Boundary-artifact scan (14-03, BAKE-02): runs on dissolved pre-clip
// features against the pre-recorded 1 percent tolerance with four detectors.
// Denominator is dissolved buildings+roads; a feature counts once in
// affected even when several detectors fire. pathDecision is pbf when
// affectedPct exceeds tolerancePct 1, else mvt (whole-window switch).
// ---------------------------------------------------------------------------

function scanArtifacts(dissolvedFeatures, fetchTiles, ctx) {
  const c = ctx || {};
  const originLat = c.origin && Number.isFinite(c.origin.lat0)
    ? c.origin.lat0
    : (c.bbox ? (c.bbox.south + c.bbox.north) / 2 : 2.934);
  const m = metresPerDegree(originLat);
  const lines = seamTileLines(fetchTiles, c.bbox);
  const bbox = c.bbox || null;
  const nearSameLon = (p, q) => lines.lonLines.some(
    (v) => Math.abs(p[0] - v) * m.lon <= SEAM_TOLERANCE_M && Math.abs(q[0] - v) * m.lon <= SEAM_TOLERANCE_M);
  const nearSameLat = (p, q) => lines.latLines.some(
    (v) => Math.abs(p[1] - v) * m.lat <= SEAM_TOLERANCE_M && Math.abs(q[1] - v) * m.lat <= SEAM_TOLERANCE_M);
  const onBboxEdgeLon = (pt) => !!bbox &&
    (Math.abs(pt[0] - bbox.west) * m.lon <= SEAM_TOLERANCE_M ||
     Math.abs(pt[0] - bbox.east) * m.lon <= SEAM_TOLERANCE_M);
  const onBboxEdgeLat = (pt) => !!bbox &&
    (Math.abs(pt[1] - bbox.south) * m.lat <= SEAM_TOLERANCE_M ||
     Math.abs(pt[1] - bbox.north) * m.lat <= SEAM_TOLERANCE_M);
  const perDetector = { straightCut: 0, sliver: 0, duplicate: 0, truncated: 0 };
  let denominator = 0;
  let affected = 0;
  for (const item of dissolvedFeatures || []) {
    if (item.kind !== 'building' && item.kind !== 'road') continue;
    denominator++;
    let straightCut = false;
    let sliver = false;
    let duplicate = !!item._duplicateFlag;
    let truncated = false;
    const polys = item.kind === 'building' ? polygonComponentsOf(item.geometry) : [];
    if (item.kind === 'building') {
      for (const poly of polys) {
        if (straightCut && sliver) break;
        for (const ring of poly) {
          if (!straightCut && Array.isArray(ring)) {
            for (let i = 0; i + 1 < ring.length; i++) {
              const p = ring[i], q = ring[i + 1];
              if (!Array.isArray(p) || !Array.isArray(q)) continue;
              if (distM(p, q, m) >= 10 && (nearSameLon(p, q) || nearSameLat(p, q))) {
                straightCut = true;
                break;
              }
            }
          }
        }
        if (!sliver && Array.isArray(poly) && poly.length) {
          const shell = poly[0];
          let areaM2 = Math.abs(shoelaceDeg2(shell)) * m.lon * m.lat;
          for (let h = 1; h < poly.length; h++) {
            areaM2 -= Math.abs(shoelaceDeg2(poly[h])) * m.lon * m.lat;
          }
          if (areaM2 < 0) areaM2 = 0;
          let perimeterM = 0;
          let maxEdgeM = 0;
          for (let i = 0; i + 1 < shell.length; i++) {
            const d = distM(shell[i], shell[i + 1], m);
            perimeterM += d;
            if (d > maxEdgeM) maxEdgeM = d;
          }
          if ((areaM2 < 2 && maxEdgeM > 10) ||
              (areaM2 > 0 && (perimeterM * perimeterM) / (4 * Math.PI * areaM2) > 25) ||
              (areaM2 === 0 && perimeterM > 0)) {
            sliver = true;
          }
        }
      }
      for (const poly of polys) {
        if (truncated) break;
        if (!Array.isArray(poly) || !poly.length) continue;
        const shell = poly[0];
        if (!Array.isArray(shell) || shell.length < 4) { truncated = true; break; }
        const first = shell[0], last = shell[shell.length - 1];
        if (!last || first[0] !== last[0] || first[1] !== last[1]) { truncated = true; break; }
        if (Math.abs(shoelaceDeg2(shell)) * m.lon * m.lat < 0.36) { truncated = true; break; }
      }
    } else {
      const parts = item.geometry && item.geometry.type === 'LineString'
        ? [item.geometry.coordinates]
        : (item.geometry && item.geometry.type === 'MultiLineString' ? item.geometry.coordinates : []);
      for (const part of parts) {
        if (!Array.isArray(part) || part.length < 2) { truncated = true; continue; }
        if (!straightCut) {
          const head = part[0], headNext = part[1];
          const tail = part[part.length - 1], tailPrev = part[part.length - 2];
          if ((nearSameLon(head, headNext) && !onBboxEdgeLon(head)) ||
              (nearSameLat(head, headNext) && !onBboxEdgeLat(head)) ||
              (nearSameLon(tail, tailPrev) && !onBboxEdgeLon(tail)) ||
              (nearSameLat(tail, tailPrev) && !onBboxEdgeLat(tail))) {
            straightCut = true;
          }
        }
      }
      if (item._endpointGap) truncated = true;
      if (!truncated && parts.length > 1) {
        let minGap = Infinity;
        for (let i = 0; i < parts.length; i++) {
          for (let j = i + 1; j < parts.length; j++) {
            const a = parts[i], b = parts[j];
            if (!a.length || !b.length) continue;
            const ends = [
              distM(a[a.length - 1], b[0], m), distM(a[a.length - 1], b[b.length - 1], m),
              distM(a[0], b[0], m), distM(a[0], b[b.length - 1], m),
            ];
            for (const d of ends) if (d < minGap) minGap = d;
          }
        }
        if (minGap > SEAM_TOLERANCE_M) truncated = true;
      }
    }
    if (straightCut) perDetector.straightCut++;
    if (sliver) perDetector.sliver++;
    if (duplicate) perDetector.duplicate++;
    if (truncated) perDetector.truncated++;
    if (straightCut || sliver || duplicate || truncated) affected++;
  }
  const rawPct = denominator > 0 ? (affected / denominator) * 100 : 0;
  const dissolveCounts = c.dissolveCounts || {};
  return {
    denominator,
    affected,
    // 6dp so the stored percentage reproduces the raw-value threshold
    // decision when auditors recompute it from the manifest (IN-07).
    affectedPct: Math.round(rawPct * 1000000) / 1000000,
    perDetector,
    stitched: dissolveCounts.stitched || 0,
    residualSplits: dissolveCounts.residualSplits || 0,
    duplicatesRemoved: dissolveCounts.duplicatesRemoved || 0,
    containmentRemoved: c.containmentRemoved || 0,
    pathDecision: rawPct > THRESHOLDS.artifactTolerancePct ? 'pbf' : 'mvt',
    tolerancePct: THRESHOLDS.artifactTolerancePct,
  };
}

// Manifest form of the scan object: containmentRemoved is recorded only in
// the phase artifact (14-artifact-scan.json), never in manifest.scan.
function manifestScanOf(scanFull) {
  return {
    denominator: scanFull.denominator,
    affected: scanFull.affected,
    affectedPct: scanFull.affectedPct,
    perDetector: {
      straightCut: scanFull.perDetector.straightCut,
      sliver: scanFull.perDetector.sliver,
      duplicate: scanFull.perDetector.duplicate,
      truncated: scanFull.perDetector.truncated,
    },
    stitched: scanFull.stitched,
    residualSplits: scanFull.residualSplits,
    duplicatesRemoved: scanFull.duplicatesRemoved,
    pathDecision: scanFull.pathDecision,
    tolerancePct: scanFull.tolerancePct,
    ...(scanFull.why ? { why: scanFull.why } : {}),
  };
}

// Shared tail from dissolve through census/serialization. Used by the fetch
// leg, the fixture/PBF leg (bakeFromFeatures), and --redecode, so all three
// produce byte-identical features.geojson for identical inputs.
function processIntermediates(intermediates, ctx) {
  // Guard ctx shape before any origin/bbox math (CR-02): corrupt
  // redecode manifests must fail stage-named, never throw.
  if (!ctx || !ctx.origin || !Number.isFinite(ctx.origin.lat0) || !Number.isFinite(ctx.origin.lon0)) {
    return fail('decode', 'missing or invalid origin (origin.lat0/lon0 must be finite numbers)');
  }
  if (!ctx.bbox || !Number.isFinite(ctx.bbox.west) || !Number.isFinite(ctx.bbox.south) ||
      !Number.isFinite(ctx.bbox.east) || !Number.isFinite(ctx.bbox.north)) {
    return fail('decode', 'missing or invalid bbox (bbox west/south/east/north must be finite numbers)');
  }
  let dissolved;
  try {
    dissolved = dissolveFragments(intermediates, { fetchTiles: ctx.fetchTiles || [], bbox: ctx.bbox, origin: ctx.origin });
  } catch (e) {
    return fail('dissolve', String(e && e.message ? e.message : e));
  }
  let scan;
  if (ctx.scanOverride) {
    scan = ctx.scanOverride;
  } else if (ctx.forcedPbf) {
    // Forced-PBF leg (WR-04): no tile scan was run, so embed an explicit
    // pbf decision record instead of re-scanning osmium features against
    // invented synthetic tile lines, which could contradict pathTaken.
    const denominator = dissolved.items.filter((it) => it.kind === 'building' || it.kind === 'road').length;
    scan = {
      denominator,
      affected: 0,
      affectedPct: 0,
      perDetector: { straightCut: 0, sliver: 0, duplicate: 0, truncated: 0 },
      stitched: dissolved.counts.stitched || 0,
      residualSplits: dissolved.counts.residualSplits || 0,
      duplicatesRemoved: dissolved.counts.duplicatesRemoved || 0,
      containmentRemoved: dissolved.containmentRemoved || 0,
      pathDecision: 'pbf',
      tolerancePct: THRESHOLDS.artifactTolerancePct,
      why: 'forced-pbf',
    };
  } else {
    try {
      scan = scanArtifacts(dissolved.items, ctx.fetchTiles || [], {
        bbox: ctx.bbox,
        origin: ctx.origin,
        dissolveCounts: dissolved.counts,
        containmentRemoved: dissolved.containmentRemoved || 0,
      });
    } catch (e) {
      return fail('scan', String(e && e.message ? e.message : e));
    }
  }
  const manifestScan = manifestScanOf(scan);
  let clipped;
  try {
    clipped = clipStage(dissolved.items, ctx.bbox);
  } catch (e) {
    return fail('clip', String(e && e.message ? e.message : e));
  }
  let validityRes;
  try {
    validityRes = validityStage(clipped.items, {
      preValidityDroppedBuildings:
        (dissolved.counts.vanishedBuildings || 0) + (clipped.clippedAwayBuildings || 0),
      clippedHolesDropped: clipped.clippedHolesDropped || 0,
      preValidityDroppedIds: [
        ...(dissolved.vanishedBuildingIds || []),
        ...(clipped.clippedAwayBuildingIds || []),
      ],
    });
  } catch (e) {
    return fail('validity', String(e && e.message ? e.message : e));
  }
  // Fail-closed validity thresholds (GEO-05): droppedPct over 2 fails stage
  // validity before any pin tmp directory is created and writes nothing.
  // --redecode parity passes enforceValidityThresholds:false so a stored pin
  // can be hash-checked without re-judging its bake gate.
  if (ctx.enforceValidityThresholds !== false &&
      validityRes.validity.droppedPct > THRESHOLDS.droppedFailPct) {
    return fail('validity', `droppedPct ${validityRes.validity.droppedPct.toFixed(3)} exceeds droppedFailPct ${THRESHOLDS.droppedFailPct} — bake fails closed, no pin written`, {
      scan,
      droppedPct: validityRes.validity.droppedPct,
    });
  }
  let fin;
  try {
    fin = finalizeFeatures(validityRes.items, ctx);
  } catch (e) {
    return fail('heights', String(e && e.message ? e.message : e));
  }
  const m = metresPerDegree(ctx.origin.lat0);
  const counts = buildCensus(fin.features, fin, validityRes.validity, dissolved.counts, clipped.clippedAtBboxEdge, m);
  const collection = { type: 'FeatureCollection', features: fin.features };
  const featuresText = JSON.stringify(collection) + '\n';
  const featuresSha256 = sha256Hex(Buffer.from(featuresText, 'utf8'));
  const warnings = [];
  if (scan.denominator === 0) {
    warnings.push('empty window: scan denominator is 0 (no buildings or roads in the bake window) — pin records zero buildings/roads');
  }
  if (counts.validity.droppedPct >= THRESHOLDS.droppedWarnPct &&
      counts.validity.droppedPct <= THRESHOLDS.droppedFailPct) {
    warnings.push(`droppedPct ${counts.validity.droppedPct.toFixed(3)} within warn band [droppedWarnPct ${THRESHOLDS.droppedWarnPct}, droppedFailPct ${THRESHOLDS.droppedFailPct}] threshold — pin written with warnings (dropped ${counts.validity.dropped})`);
  }
  return { ok: true, featuresText, featuresSha256, counts, scan, manifestScan, warnings };
}

// ---------------------------------------------------------------------------
// Sidecar rendering (from the single counts object, so md/json cannot drift)
// ---------------------------------------------------------------------------

function renderAttribution(manifest) {
  const bakedDate = String(manifest.fetchedAt).slice(0, 10);
  const lines = [
    `# Attribution — Putrajaya Extract ${manifest.pin}`,
    '',
    '© OpenStreetMap contributors, available under the Open Database License (ODbL):',
    'https://www.openstreetmap.org/copyright',
    '',
  ];
  if (manifest.pathTaken === 'mvt') {
    lines.push(`Source: OpenFreeMap planet vector tiles (OpenMapTiles schema), TileJSON version ${manifest.tilejsonVersion} (segment ${manifest.tileVersionSegment}), baked ${bakedDate}.`);
  } else {
    lines.push(`Source: ${manifest.source} (raw artifact raw/window.geojson), baked ${bakedDate}.`);
  }
  lines.push('This extract is personal-use and undistributed, per project constraints.');
  lines.push('');
  return lines.join('\n');
}

function renderCoverage(manifest) {
  const c = manifest.counts;
  const lines = [];
  lines.push(`# Putrajaya Extract Coverage — ${manifest.pin}`);
  lines.push('');
  lines.push(`- Pin: ${manifest.pin}`);
  lines.push(`- Source: ${manifest.source} (pathTaken: ${manifest.pathTaken})`);
  lines.push(`- TileJSON version: ${manifest.tilejsonVersion} (segment: ${manifest.tileVersionSegment})`);
  lines.push(`- Fetched at: ${manifest.fetchedAt}`);
  lines.push(`- Centre: ${manifest.center.lat.toFixed(6)}, ${manifest.center.lon.toFixed(6)}`);
  lines.push(`- Bbox (lon/lat): west ${manifest.bbox.west}, south ${manifest.bbox.south}, east ${manifest.bbox.east}, north ${manifest.bbox.north}`);
  lines.push(`- Bbox (metres): ${manifest.bboxM.w} x ${manifest.bboxM.h}`);
  lines.push(`- Origin: lat0 ${manifest.origin.lat0}, lon0 ${manifest.origin.lon0}`);
  lines.push('');
  lines.push('## Boundary-artifact scan');
  lines.push('');
  lines.push(`- pathDecision: ${manifest.scan.pathDecision} (tolerancePct: ${manifest.scan.tolerancePct})`);
  lines.push(`- denominator: ${manifest.scan.denominator}, affected: ${manifest.scan.affected} (${manifest.scan.affectedPct}%)`);
  lines.push(`- perDetector: straightCut ${manifest.scan.perDetector.straightCut}, sliver ${manifest.scan.perDetector.sliver}, duplicate ${manifest.scan.perDetector.duplicate}, truncated ${manifest.scan.perDetector.truncated}`);
  lines.push(`- stitched: ${manifest.scan.stitched}, residualSplits: ${manifest.scan.residualSplits}, duplicatesRemoved: ${manifest.scan.duplicatesRemoved}`);
  lines.push('');
  lines.push('## Roads');
  lines.push('');
  lines.push('| class | count |');
  lines.push('|---|---:|');
  for (const cls of ROAD_CLASSES) lines.push(`| ${cls} | ${c.roadsByClass[cls]} |`);
  lines.push('');
  lines.push(`- Roads total: ${c.roads}`);
  lines.push(`- Drivable roads: ${c.drivableRoads}`);
  lines.push('');
  lines.push('## Topology proxies');
  lines.push('');
  lines.push(`- Roundabouts: ${c.roundabouts.count} (method: ${c.roundabouts.method})`);
  lines.push(`- Oneway: ${c.oneway}`);
  lines.push(`- Tunnels: ${c.tunnels}`);
  lines.push(`- Bridges: ${c.bridges}`);
  lines.push('');
  lines.push('## Buildings and heights');
  lines.push('');
  lines.push(`- Buildings: ${c.buildings}`);
  lines.push(`- Heights measured: ${c.heights.measured}, levels: ${c.heights.levels}, default: ${c.heights.default}`);
  lines.push(`- Heights tileCertain: ${c.heights.tileCertain}, tileSuspectDefault5m: ${c.heights.tileSuspectDefault5m}`);
  lines.push(`- Heights quarantined: ${c.heights.quarantined}, clamped: ${c.heights.clamped}`);
  if (c.buildings > 0) {
    const fallbackShare = (c.heights.default + c.heights.tileSuspectDefault5m) / c.buildings;
    if (fallbackShare > 0.7) {
      lines.push(`- Fallback-dominant skyline: ${(fallbackShare * 100).toFixed(1)}% of buildings use the tile 5 m default or locked fallback — downstream skyline claims must declare this`);
    }
  }
  lines.push(`- Hide-3D buildings: ${c.hide3dBuildings}`);
  lines.push('- Height histogram (top render_height values):');
  for (const [v, n] of c.heights.histogramTop) lines.push(`  - ${v} m: ${n}`);
  lines.push('');
  lines.push('## Validity');
  lines.push('');
  lines.push(`- ok: ${c.validity.ok}, repaired: ${c.validity.repaired}, windingFixed: ${c.validity.windingFixed}, dedupedPoints: ${c.validity.dedupedPoints}, holesDropped: ${c.validity.holesDropped}, multipolygonFeatures: ${c.validity.multipolygonFeatures}, ringClosed: ${c.validity.ringClosed || 0}, holeCrossingShell: ${c.validity.holeCrossingShell || 0}, preValidityDroppedBuildings: ${c.validity.preValidityDroppedBuildings || 0}, clippedHolesDropped: ${c.validity.clippedHolesDropped || 0}`);
  lines.push(`- Dropped: ${c.validity.dropped} (${c.validity.droppedPct.toFixed(2)}%) — thresholds: warn band ${manifest.thresholds.droppedWarnPct}% to ${manifest.thresholds.droppedFailPct}%, bake fails closed above droppedFailPct ${manifest.thresholds.droppedFailPct}% with no pin written`);
  const thresholdOutcome = c.validity.droppedPct > manifest.thresholds.droppedFailPct
    ? 'fail-closed-not-written'
    : (c.validity.droppedPct >= manifest.thresholds.droppedWarnPct ? 'warn' : 'pass');
  lines.push(`- Validity threshold outcome for droppedPct ${c.validity.droppedPct.toFixed(2)}%: ${thresholdOutcome}`);
  lines.push(`- Dropped ids sample: ${c.validity.droppedIdsSample && c.validity.droppedIdsSample.length ? c.validity.droppedIdsSample.join(', ') : 'none'}`);
  if (c.validity.droppedPct >= manifest.thresholds.droppedWarnPct && c.validity.droppedPct <= manifest.thresholds.droppedFailPct) {
    lines.push(`- Validity threshold banner: droppedPct ${c.validity.droppedPct.toFixed(2)}% is inside the warn band up to the droppedFailPct threshold — pin written with warnings`);
  }
  lines.push(`- Dissolve: duplicatesRemoved ${c.dissolve.duplicatesRemoved}, stitched ${c.dissolve.stitched}, residualSplits ${c.dissolve.residualSplits}, polygonRoadsNormalized ${c.dissolve.polygonRoadsNormalized}`);
  lines.push('');
  lines.push('## Clipped at bbox edge');
  lines.push('');
  lines.push(`- Buildings: ${c.clippedAtBboxEdge.buildings}`);
  lines.push(`- Roads: ${c.clippedAtBboxEdge.roads}`);
  lines.push('');
  lines.push('## Water');
  lines.push('');
  lines.push(`- Water features: ${c.water}`);
  lines.push(`- Water area: ${Math.round(c.waterAreaM2)} m2`);
  lines.push('');
  lines.push('## Attribution');
  lines.push('');
  lines.push(manifest.attribution);
  lines.push('');
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Write stage: sibling tmp pin dir → rename → active.json last. Never
// overwrites an existing pin.
// ---------------------------------------------------------------------------

function writePin(processed, ctx) {
  const outDir = ctx.outDir;
  fs.mkdirSync(outDir, { recursive: true });
  let pin;
  let basePin = null;
  if (ctx.pin) {
    pin = ctx.pin;
    // Explicit pin names are API-supplied: refuse anything that could
    // escape outDir (separators, dot segments) before joining paths.
    if (typeof pin !== 'string' || !/^[\w.-]+$/.test(pin) || pin === '.' || pin === '..' || pin.includes('..')) {
      return fail('write', `pin "${pin}" is not a safe pin name (expected a plain [A-Za-z0-9_.-] name without separators or "..")`);
    }
    if (fs.existsSync(path.join(outDir, pin))) {
      return fail('write', `pin "${pin}" already exists in ${relPosix(outDir)} — refusing to overwrite (new bakes create a new dated pin)`);
    }
  } else {
    const base = pinNameFor(ctx.fetchedAt, ctx.tileVersionSegment, ctx.pathTaken);
    basePin = base;
    pin = base;
    let n = 2;
    while (fs.existsSync(path.join(outDir, pin))) {
      pin = `${base}_${n}`;
      n++;
    }
  }
  let pinDir = path.join(outDir, pin);
  const tmpDir = fs.mkdtempSync(path.join(outDir, `${pin}.tmp-`));
  let manifestText = null;
  let renamedPinDir = null;
  let activeTmp = null;
  try {
    const fetchedAtIso = ctx.fetchedAt instanceof Date ? ctx.fetchedAt.toISOString() : String(ctx.fetchedAt);
    const m = metresPerDegree(ctx.origin.lat0);
    let pbfArtifact = ctx.pbfArtifact || null;
    if (ctx.pathTaken === 'pbf' && !pbfArtifact && ctx.windowBytes) {
      pbfArtifact = {
        file: 'raw/window.geojson',
        bytes: ctx.windowBytes.length,
        sha256: sha256Hex(ctx.windowBytes),
      };
    }
    // Builds (or rebuilds, after a rename-collision retry) the manifest
    // family for a pin name inside tmpDir.
    const writeManifestFamily = (pinName) => {
    const manifest = {
      pin: pinName,
      source: ctx.source,
      pathTaken: ctx.pathTaken,
      tilejsonUrl: ctx.tilejsonUrl,
      tilejsonVersion: ctx.tilejsonVersion,
      tileVersionSegment: ctx.tileVersionSegment,
      tileUrlTemplate: ctx.tileUrlTemplate,
      fetchedAt: fetchedAtIso,
      center: { lat: ctx.center.lat, lon: ctx.center.lon },
      bbox: { west: ctx.bbox.west, south: ctx.bbox.south, east: ctx.bbox.east, north: ctx.bbox.north },
      bboxM: { w: ctx.bboxM.w, h: ctx.bboxM.h },
      zoom: ZOOM,
      origin: { lat0: ctx.origin.lat0, lon0: ctx.origin.lon0 },
      projection: {
        model: 'equirectangular-sphere',
        R: EARTH_R,
        mPerDegLat: m.lat,
        mPerDegLon: m.lon,
        quantizationMPerUnit: ((360 / Math.pow(2, ZOOM)) * m.lon) / 4096,
      },
      tiles: ctx.tiles || [],
      pbfArtifact,
      heightResolver: {
        defaultM: DEFAULT_HEIGHT_M,
        clamp: CLAMP,
        levelsFactorM: LEVELS_FACTOR_M,
        lockedFrom: 'toolkit/lib/geo/heights.js census-locked constants',
        quarantined: processed.counts.heights.quarantined,
      },
      widthTable: WIDTH_TABLE,
      thresholds: { artifactTolerancePct: THRESHOLDS.artifactTolerancePct, droppedFailPct: THRESHOLDS.droppedFailPct, droppedWarnPct: THRESHOLDS.droppedWarnPct },
      scan: processed.manifestScan || manifestScanOf(processed.scan),
      counts: processed.counts,
      attribution: ATTRIBUTION,
      featuresSha256: processed.featuresSha256,
      software: { node: process.version, verb: 'bake-extract' },
    };
    manifestText = JSON.stringify(manifest, null, 2) + '\n';
    fs.writeFileSync(path.join(tmpDir, 'manifest.json'), manifestText, 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'features.geojson'), processed.featuresText, 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'COVERAGE.md'), renderCoverage(manifest), 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'ATTRIBUTION.md'), renderAttribution(manifest), 'utf8');
    return manifest;
    };
    const manifest = writeManifestFamily(pin);
    const tilesText = ctx.tilesJsonText || (JSON.stringify({ tiles: [], tileUrlTemplate: manifest.tileUrlTemplate }, null, 2) + '\n');
    fs.writeFileSync(path.join(tmpDir, 'tiles.json'), tilesText, 'utf8');
    if (ctx.pathTaken === 'mvt' && ctx.rawTileBytes) {
      for (const t of ctx.rawTileBytes) {
        const dir = path.join(tmpDir, 'raw', '14', String(t.x));
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, `${t.y}.pbf`), t.buf);
      }
    } else if (ctx.pathTaken === 'pbf' && ctx.windowBytes) {
      const dir = path.join(tmpDir, 'raw');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'window.geojson'), ctx.windowBytes);
    }
    if (ctx.pin && fs.existsSync(pinDir)) {
      return fail('write', `pin "${pin}" already exists — refusing to overwrite`);
    }
    // Rename into place with collision retry (auto pins): if a concurrent
    // bake claimed the name between the existsSync pick and the rename,
    // re-pick the next _n suffix and rebuild the manifest family under
    // the new name instead of failing or overwriting.
    let renameAttempts = 0;
    for (;;) {
      try {
        fs.renameSync(tmpDir, pinDir);
        renamedPinDir = pinDir;
        break;
      } catch (renameErr) {
        const collision = renameErr && (renameErr.code === 'EEXIST' || renameErr.code === 'ENOTEMPTY' || renameErr.code === 'EPERM');
        if (ctx.pin || !collision || !fs.existsSync(pinDir) || renameAttempts >= 100) throw renameErr;
        renameAttempts++;
        let n = 2;
        let candidate = `${basePin}_${n}`;
        while (fs.existsSync(path.join(outDir, candidate))) {
          n++;
          candidate = `${basePin}_${n}`;
        }
        pin = candidate;
        pinDir = path.join(outDir, pin);
        writeManifestFamily(pin);
      }
    }
    const manifestSha256 = sha256Hex(Buffer.from(manifestText, 'utf8'));
    // Unpredictable exclusive tmp name: a pre-planted symlink at a guessed
    // path cannot redirect the active.json write.
    activeTmp = path.join(outDir, `.active.json.tmp-${process.pid}-${crypto.randomBytes(6).toString('hex')}`);
    fs.writeFileSync(activeTmp, JSON.stringify({ pin, manifestSha256 }, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' });
    fs.renameSync(activeTmp, path.join(outDir, 'active.json'));
    activeTmp = null;
    return {
      ok: true,
      verb: 'bake-extract',
      pin,
      manifest: relPosix(path.join(pinDir, 'manifest.json')),
      featuresSha256: processed.featuresSha256,
      counts: processed.counts,
      scan: processed.scan,
      pathTaken: ctx.pathTaken,
      warnings: processed.warnings,
    };
  } catch (e) {
    // A failure after the rename (e.g. the active.json flip) must not
    // leave an orphan pin behind: remove the pin dir this call created.
    if (renamedPinDir && fs.existsSync(renamedPinDir)) {
      try { fs.rmSync(renamedPinDir, { recursive: true, force: true }); } catch { /* best effort */ }
    }
    if (activeTmp && fs.existsSync(activeTmp)) {
      try { fs.rmSync(activeTmp, { force: true }); } catch { /* best effort */ }
    }
    return fail('write', String(e && e.message ? e.message : e));
  } finally {
    if (fs.existsSync(tmpDir)) fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// Fetch stage (network confined here) and decode stage.
// ---------------------------------------------------------------------------

const FETCH_TIMEOUT_MS = 60000;
const TILEJSON_BODY_CAP = 5 * 1024 * 1024;
const TILE_BODY_CAP = 10485760;

function fetchOpts() {
  return { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) };
}

// A redirect may take the request off-host or downgrade to plaintext;
// the final URL must still be https on the one allowed host.
function validateFetchUrl(res, what) {
  if (!res || !res.url) return null;
  let u;
  try {
    u = new URL(res.url);
  } catch (e) {
    return fail('fetch', `${what} redirected to an invalid URL: ${res.url}`);
  }
  if (u.protocol !== 'https:' || u.hostname !== 'tiles.openfreemap.org') {
    return fail('fetch', `${what} redirected to disallowed URL ${res.url} (must be https://tiles.openfreemap.org)`);
  }
  return null;
}

// Stream the body with a byte counter so an oversized response aborts
// mid-read instead of being buffered whole; body-read failures (the
// common mid-body network abort) become stage-fetch failures, never
// unhandled rejections (CR-01).
async function readBodyCapped(res, capBytes, what) {
  const lenHeader = res.headers && typeof res.headers.get === 'function' ? res.headers.get('content-length') : null;
  const declared = lenHeader === null ? NaN : Number(lenHeader);
  if (Number.isFinite(declared) && declared > capBytes) {
    return fail('fetch', `${what} Content-Length ${declared} exceeds the ${capBytes}-byte cap`);
  }
  try {
    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      const chunks = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.length;
        if (total > capBytes) {
          try { await reader.cancel(); } catch { /* already aborted */ }
          return fail('fetch', `${what} body exceeds the ${capBytes}-byte cap (aborted mid-read)`);
        }
        chunks.push(Buffer.from(value));
      }
      return Buffer.concat(chunks);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > capBytes) return fail('fetch', `${what} body length ${buf.length} exceeds the ${capBytes}-byte cap`);
    return buf;
  } catch (e) {
    return fail('fetch', `${what} body read failed: ${e.message}`);
  }
}

async function fetchTileJson() {
  let res;
  try {
    res = await fetch(TILEJSON_URL, fetchOpts());
  } catch (e) {
    return fail('fetch', `TileJSON request failed: ${e.message}`);
  }
  if (!res.ok) return fail('fetch', `TileJSON HTTP ${res.status} from ${TILEJSON_URL}`);
  const urlFail = validateFetchUrl(res, 'TileJSON');
  if (urlFail) return urlFail;
  const tjBuf = await readBodyCapped(res, TILEJSON_BODY_CAP, 'TileJSON');
  if (!Buffer.isBuffer(tjBuf)) return tjBuf;
  const tjText = tjBuf.toString('utf8');
  let tj;
  try {
    tj = JSON.parse(tjText);
  } catch (e) {
    return fail('fetch', `TileJSON is not valid JSON: ${e.message}`);
  }
  const template = tj && Array.isArray(tj.tiles) ? tj.tiles[0] : null;
  if (!template || !['{z}', '{x}', '{y}'].every((t) => template.includes(t))) {
    return fail('fetch', 'TileJSON tiles[0] template missing {z}/{x}/{y} tokens');
  }
  let tplUrl;
  try {
    tplUrl = new URL(template);
  } catch (e) {
    return fail('fetch', `TileJSON template is not a valid URL: ${template}`);
  }
  if (tplUrl.protocol !== 'https:' || tplUrl.hostname !== 'tiles.openfreemap.org') {
    return fail('fetch', `TileJSON template must be https on tiles.openfreemap.org (got ${template})`);
  }
  const parts = tplUrl.pathname.split('/');
  const planetIdx = parts.indexOf('planet');
  const segment = planetIdx >= 0 ? parts[planetIdx + 1] : null;
  if (!segment || !/^[\w.-]+$/.test(segment)) return fail('fetch', `TileJSON template has no valid version segment after /planet/: ${template}`);
  // Remote strings flow into manifest/sidecars: coerce the version to a
  // short single-line string so it cannot inject Markdown structure.
  let tilejsonVersion = null;
  if (tj.version !== undefined && tj.version !== null) {
    tilejsonVersion = String(tj.version).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 64);
    if (!tilejsonVersion) tilejsonVersion = null;
  }
  return { ok: true, tj, tjText, template, segment, tilejsonVersion };
}

async function fetchTileBytes(template, coordsList) {
  const tilesMeta = new Array(coordsList.length);
  const rawTileBytes = new Array(coordsList.length);
  let nextIdx = 0;
  let firstErr = null;
  async function fetchOne(t) {
    const url = template.replaceAll('{z}', String(ZOOM)).replaceAll('{x}', String(t.x)).replaceAll('{y}', String(t.y));
    let res;
    try {
      res = await fetch(url, fetchOpts());
    } catch (e) {
      return fail('fetch', `tile ${ZOOM}/${t.x}/${t.y} request failed: ${e.message}`);
    }
    if (!res.ok) return fail('fetch', `tile ${ZOOM}/${t.x}/${t.y} HTTP ${res.status} (${url})`);
    const tileUrlFail = validateFetchUrl(res, `tile ${ZOOM}/${t.x}/${t.y}`);
    if (tileUrlFail) return tileUrlFail;
    const readBuf = await readBodyCapped(res, TILE_BODY_CAP, `tile ${ZOOM}/${t.x}/${t.y}`);
    if (!Buffer.isBuffer(readBuf)) return readBuf;
    let buf = readBuf;
    if (buf.length < 1024 || buf.length > 10485760) {
      return fail('fetch', `tile ${ZOOM}/${t.x}/${t.y} byte length ${buf.length} outside [1024, 10485760] (${url})`);
    }
    if (buf[0] === 0x1f && buf[1] === 0x8b) {
      try {
        buf = zlib.gunzipSync(buf, { maxOutputLength: 52428800 });
      } catch (e) {
        return fail('fetch', `tile ${ZOOM}/${t.x}/${t.y} gunzip failed: ${e.message}`);
      }
      if (buf.length < 1024 || buf.length > 10485760) {
        return fail('fetch', `tile ${ZOOM}/${t.x}/${t.y} post-gunzip byte length ${buf.length} outside [1024, 10485760]`);
      }
    }
    return { meta: { z: ZOOM, x: t.x, y: t.y, url, bytes: buf.length, sha256: sha256Hex(buf) }, buf };
  }
  async function worker() {
    while (!firstErr) {
      const my = nextIdx++;
      if (my >= coordsList.length) return;
      const r = await fetchOne(coordsList[my]);
      if (r.ok === false) {
        firstErr = r;
        return;
      }
      tilesMeta[my] = r.meta;
      rawTileBytes[my] = { z: ZOOM, x: coordsList[my].x, y: coordsList[my].y, buf: r.buf };
    }
  }
  const workers = [];
  for (let i = 0; i < Math.min(4, coordsList.length); i++) workers.push(worker());
  await Promise.all(workers);
  if (firstErr) return firstErr;
  return { ok: true, tilesMeta, rawTileBytes };
}

// ESM-only decode deps are reached by dynamic import inside this async
// function only (CJS toolkit otherwise unchanged). Never at module top level.
async function decodeTileBuffers(list) {
  let VectorTile;
  let PbfReader;
  try {
    const vtMod = await import('@mapbox/vector-tile');
    const pbfMod = await import('pbf');
    VectorTile = vtMod.VectorTile;
    PbfReader = pbfMod.PbfReader;
  } catch (e) {
    return fail('decode', `failed to load MVT decoder packages: ${e.message}`);
  }
  const intermediates = [];
  for (const t of list) {
    let tile;
    try {
      tile = new VectorTile(new PbfReader(t.buf));
    } catch (e) {
      return fail('decode', `tile ${ZOOM}/${t.x}/${t.y} decode failed: ${e.message}`);
    }
    for (const layerName of ['building', 'transportation', 'water']) {
      const layer = tile.layers ? tile.layers[layerName] : null;
      if (!layer) continue;
      for (let i = 0; i < layer.length; i++) {
        let feat;
        let gj;
        try {
          feat = layer.feature(i);
          gj = feat.toGeoJSON(t.x, t.y, ZOOM);
        } catch (e) {
          return fail('decode', `tile ${ZOOM}/${t.x}/${t.y} layer ${layerName} feature ${i} failed: ${e.message}`);
        }
        if (!gj || !gj.geometry) continue;
        const rawId = feat.id !== undefined && feat.id !== null ? feat.id : (gj.properties && gj.properties.id !== undefined ? gj.properties.id : 0);
        intermediates.push({
          layer: layerName,
          osm_id: osmIdOf(rawId),
          props: copyProps(gj.properties || {}),
          geometry: cloneJSON(gj.geometry),
          _tile: { x: t.x, y: t.y },
        });
      }
    }
  }
  return intermediates;
}

// ---------------------------------------------------------------------------
// PBF/osmium fallback leg (14-03, BAKE-02): whole-window switch emitting the
// identical frozen schema through the shared bakeFromFeatures tail. Osmium
// is invoked with a fixed argument list via spawnSync (no shell strings);
// exported GeoJSON bytes are hashed into pbfArtifact.sha256 (T-14-11).
// Mapping table (osmium tags -> normalized properties):
//   highway *_link -> parent class (motorway_link -> motorway, trunk_link ->
//     trunk, primary_link -> primary, ...; class keeps the normalized parent)
//   oneway yes/true/1 -> 1 else 0; tunnel yes/true/1 -> brunnel tunnel;
//   bridge yes/true/1 -> brunnel bridge; layer -> int (default 0)
//   building:* -> building with raw height / building:levels / levels tags
//     preserved verbatim for the resolveHeight raw path (height_source
//     height|levels|default, junk quarantined by the resolver)
//   natural=water -> water with class "water", intermittent from the tag
// Real osmium GeoJSON export notes (measured live): ids arrive only with
// `-a id,type` (@id/@type properties); closed ways arrive as closed
// LineStrings and are also emitted as MultiPolygon duplicates of the same
// object, so mapping converts closed rings to Polygons and dedupes by
// (kind, @type, osm_id) preferring the polygon representation; Points skip.
// Prerequisites: winget install osmium-tool.osmium, then download
// https://download.geofabrik.de/asia/malaysia-singapore-brunei-latest.osm.pbf
// ---------------------------------------------------------------------------

function osmiumTagTruthy(v) {
  if (v === true || v === 1 || v === '1') return true;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    return s === 'yes' || s === 'true' || s === '1';
  }
  return false;
}

function osmiumIdOf(feat, props, tags) {
  const candidates = [
    feat ? feat.id : undefined,
    props ? props.id : undefined,
    props ? props['@id'] : undefined,
    tags ? tags['@id'] : undefined,
    props ? props.osm_id : undefined,
  ];
  for (const cand of candidates) {
    if (typeof cand === 'number' && Number.isFinite(cand)) return cand;
    if (typeof cand === 'string' && cand.trim()) {
      const match = /(\d+)\s*$/.exec(cand.trim());
      if (match) return Number(match[1]);
    }
  }
  return 0;
}

function osmiumPolygonGeometry(geom) {
  if (!geom) return null;
  if (geom.type === 'Polygon' || geom.type === 'MultiPolygon') return cloneJSON(geom);
  if (geom.type === 'LineString' && Array.isArray(geom.coordinates) && geom.coordinates.length >= 4) {
    const coords = geom.coordinates;
    const first = coords[0], last = coords[coords.length - 1];
    if (first[0] === last[0] && first[1] === last[1]) {
      return { type: 'Polygon', coordinates: [cloneJSON(coords)] };
    }
  }
  return null;
}

function mapOsmiumFeatures(features) {
  const mapped = [];
  const seen = new Map();
  function offer(kind, typeKey, osmId, geometry, propsBuilder, priority) {
    const key = `${kind}:${typeKey}:${String(osmId)}`;
    const prev = seen.get(key);
    if (prev) {
      if (priority <= prev.priority) return;
      mapped[prev.index] = null;
    }
    seen.set(key, { index: mapped.length, priority });
    mapped.push({ type: 'Feature', properties: propsBuilder(), geometry: cloneJSON(geometry) });
  }
  for (const feat of features || []) {
    if (!feat || !feat.geometry || !feat.geometry.coordinates) continue;
    const geomType = feat.geometry.type;
    if (geomType === 'Point' || geomType === 'MultiPoint') continue;
    const propsRaw = feat.properties && typeof feat.properties === 'object' ? feat.properties : {};
    const tags = propsRaw.tags && typeof propsRaw.tags === 'object' ? propsRaw.tags : propsRaw;
    const osm_id = osmiumIdOf(feat, propsRaw, tags);
    const typeKey = String(propsRaw['@type'] || tags['@type'] || '');
    if ('building' in tags && tags.building !== undefined && tags.building !== null && tags.building !== false) {
      const polyGeom = osmiumPolygonGeometry(feat.geometry);
      if (!polyGeom) continue;
      const fromLine = geomType === 'LineString';
      offer('building', typeKey, osm_id, polyGeom, () => {
        const mp = { kind: 'building', osm_id };
        for (const key of ['height', 'building:levels', 'levels', 'render_min_height', 'hide_3d']) {
          if (key in tags) mp[key] = tags[key];
        }
        return mp;
      }, fromLine ? 1 : 2);
    } else if ('highway' in tags && tags.highway) {
      const rawClass = String(tags.highway);
      const cls = rawClass.endsWith('_link') ? rawClass.slice(0, -'_link'.length) : rawClass;
      const layerN = Number.parseInt(tags.layer, 10);
      const isPoly = geomType === 'Polygon' || geomType === 'MultiPolygon';
      offer('road', typeKey, osm_id, feat.geometry, () => ({
        kind: 'road',
        osm_id,
        class: cls,
        subclass: tags.subclass === undefined || tags.subclass === null ? null : String(tags.subclass),
        oneway: osmiumTagTruthy(tags.oneway) ? 1 : 0,
        brunnel: osmiumTagTruthy(tags.tunnel) ? 'tunnel' : (osmiumTagTruthy(tags.bridge) ? 'bridge' : null),
        layer: Number.isFinite(layerN) ? layerN : 0,
        name: tags.name ? String(tags.name) : null,
      }), isPoly ? 2 : 1);
    } else if (tags.natural === 'water') {
      const polyGeom = osmiumPolygonGeometry(feat.geometry);
      if (!polyGeom) continue;
      offer('water', typeKey, osm_id, polyGeom, () => ({
        kind: 'water',
        osm_id,
        class: 'water',
        intermittent: osmiumTagTruthy(tags.intermittent) ? 1 : 0,
      }), geomType === 'LineString' ? 1 : 2);
    }
  }
  return mapped.filter((f) => f !== null);
}

function scanFailPrefix(scan) {
  return scan
    ? `boundary-artifact scan affectedPct ${scan.affectedPct} exceeds tolerancePct ${scan.tolerancePct} (pathDecision pbf); `
    : '';
}

const OSMIUM_TIMEOUT_MS = 600000;
const OSMIUM_MAX_BUFFER = 64 * 1024 * 1024;

function osmiumOpts() {
  return { encoding: 'utf8', timeout: OSMIUM_TIMEOUT_MS, maxBuffer: OSMIUM_MAX_BUFFER };
}

function osmiumResultFail(res, subcommand, scan) {
  const extra = scan ? { scan } : null;
  if (res.error) {
    const detail = res.error.code === 'ETIMEDOUT'
      ? `timed out after ${OSMIUM_TIMEOUT_MS} ms`
      : (res.error.code === 'ENOBUFS' ? `output exceeded the ${OSMIUM_MAX_BUFFER}-byte buffer cap` : res.error.message);
    return fail('fetch', `${scanFailPrefix(scan)}osmium ${subcommand} failed: ${detail} (install hint: ${OSMIUM_INSTALL_HINT})`, extra);
  }
  if (res.status !== 0) {
    return fail('fetch', `${scanFailPrefix(scan)}osmium ${subcommand} exited ${res.status}: ${String(res.stderr || '').trim().slice(0, 500)}`, extra);
  }
  return null;
}

function osmiumProbe() {
  try {
    const r = spawnSync('osmium', ['--version'], { encoding: 'utf8', timeout: 30000, maxBuffer: 1024 * 1024 });
    if (r.error) return { ok: false, error: String(r.error.message || r.error) };
    if (r.status !== 0) {
      return { ok: false, error: `osmium --version exited ${r.status}: ${String(r.stderr || '').trim()}` };
    }
    const version = String(r.stdout || '').trim().split(/\r?\n/)[0].trim();
    return { ok: true, version };
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
}

function runOsmiumLeg(opts) {
  const scan = opts && opts.scan ? opts.scan : null;
  const extra = scan ? { scan } : null;
  const probe = osmiumProbe();
  if (!probe.ok) {
    return fail('fetch', `${scanFailPrefix(scan)}osmium is not available (${probe.error}) — install with: ${OSMIUM_INSTALL_HINT} (documented fallbacks: Chocolatey osmium and the official Windows binary), then re-run`, extra);
  }
  const pbfFile = opts ? opts.pbfFile : null;
  if (!pbfFile || !fs.existsSync(pbfFile)) {
    return fail('fetch', `${scanFailPrefix(scan)}Geofabrik PBF not found at ${pbfFile || '(no --pbf-file given)'} — download ${GEOFABRIK_URL} with curl -O (osmium prerequisite: ${OSMIUM_INSTALL_HINT})`, extra);
  }
  let scratch = null;
  try {
    fs.mkdirSync(opts.outDir, { recursive: true });
    scratch = fs.mkdtempSync(path.join(opts.outDir, '.osmium-'));
    const extractedPath = path.join(scratch, 'window.osm.pbf');
    const filteredPath = path.join(scratch, 'window-filtered.osm.pbf');
    const exportedPath = path.join(scratch, 'window.geojson');
    const bboxStr = `${opts.bbox.west},${opts.bbox.south},${opts.bbox.east},${opts.bbox.north}`;
    const extractRes = spawnSync('osmium', ['extract', '-b', bboxStr, pbfFile, '-o', extractedPath], osmiumOpts());
    const extractFail = osmiumResultFail(extractRes, 'extract', scan);
    if (extractFail) return extractFail;
    const filterRes = spawnSync('osmium', ['tags-filter', extractedPath, 'w/highway', 'w/building', 'w/natural=water', '-o', filteredPath], osmiumOpts());
    const filterFail = osmiumResultFail(filterRes, 'tags-filter', scan);
    if (filterFail) return filterFail;
    const exportRes = spawnSync('osmium', ['export', filteredPath, '--output-format=geojson', '-a', 'id,type', '-o', exportedPath], osmiumOpts());
    const exportFail = osmiumResultFail(exportRes, 'export', scan);
    if (exportFail) return exportFail;
    const bytes = fs.readFileSync(exportedPath);
    let parsed;
    try {
      parsed = JSON.parse(bytes.toString('utf8'));
    } catch (e) {
      return fail('fetch', `${scanFailPrefix(scan)}osmium export GeoJSON is not valid JSON: ${e.message}`, extra);
    }
    const exportedFeatures = Array.isArray(parsed) ? parsed : (parsed.features || []);
    return {
      ok: true,
      osmiumVersion: probe.version,
      features: mapOsmiumFeatures(exportedFeatures),
      windowBytes: bytes,
      pbfArtifact: { file: 'raw/window.geojson', bytes: bytes.length, sha256: sha256Hex(bytes) },
    };
  } catch (e) {
    return fail('fetch', `${scanFailPrefix(scan)}osmium leg failed: ${String(e && e.message ? e.message : e)}`, extra);
  } finally {
    if (scratch && fs.existsSync(scratch)) fs.rmSync(scratch, { recursive: true, force: true });
  }
}

// Obtain mapped window features for the PBF leg: (a) --pbf-geojson fixture
// ingress reading that file verbatim, or (b) the osmium shell-out on the
// Geofabrik PBF (default path malaysia-singapore-brunei-latest.osm.pbf in
// the out scratch when --pbf-file is not given).
function obtainPbfFeatures(opts) {
  const scan = opts && opts.scan ? opts.scan : null;
  const extra = scan ? { scan } : null;
  const flags = (opts && opts.flags) || {};
  if (flags['pbf-geojson'] !== undefined && flags['pbf-geojson'] !== true) {
    const geojsonPath = path.resolve(REPO, String(flags['pbf-geojson']));
    if (!insideRepo(geojsonPath)) {
      return fail('fetch', `${scanFailPrefix(scan)}--pbf-geojson must be inside the repo: "${flags['pbf-geojson']}" resolves outside it`, extra);
    }
    if (!fs.existsSync(geojsonPath)) {
      return fail('fetch', `${scanFailPrefix(scan)}--pbf-geojson file not found: ${relPosix(geojsonPath)}`, extra);
    }
    let bytes;
    try {
      if (!fs.statSync(geojsonPath).isFile()) {
        return fail('fetch', `${scanFailPrefix(scan)}--pbf-geojson is not a regular file: ${relPosix(geojsonPath)}`, extra);
      }
      bytes = fs.readFileSync(geojsonPath);
    } catch (e) {
      return fail('fetch', `${scanFailPrefix(scan)}--pbf-geojson cannot be read: ${relPosix(geojsonPath)} (${e.message})`, extra);
    }
    let parsed;
    try {
      parsed = JSON.parse(bytes.toString('utf8'));
    } catch (e) {
      return fail('fetch', `${scanFailPrefix(scan)}--pbf-geojson file is not valid JSON: ${relPosix(geojsonPath)} (${e.message})`, extra);
    }
    const ingressFeatures = Array.isArray(parsed) ? parsed : (parsed.features || []);
    return {
      ok: true,
      features: mapOsmiumFeatures(ingressFeatures),
      windowBytes: bytes,
      pbfArtifact: { file: 'raw/window.geojson', bytes: bytes.length, sha256: sha256Hex(bytes) },
    };
  }
  const pbfFile = flags['pbf-file'] !== undefined && flags['pbf-file'] !== true
    ? path.resolve(REPO, String(flags['pbf-file']))
    : path.join(opts.outDir, 'malaysia-singapore-brunei-latest.osm.pbf');
  if (flags['pbf-file'] !== undefined && flags['pbf-file'] !== true && !insideRepo(pbfFile)) {
    return fail('fetch', `${scanFailPrefix(scan)}--pbf-file must be inside the repo: "${flags['pbf-file']}" resolves outside it`, extra);
  }
  return runOsmiumLeg({ bbox: opts.bbox, pbfFile, outDir: opts.outDir, scan });
}

// Shared PBF tail invocation: mapped osmium/ingress features through the
// identical dissolve/scan-record/clip/validity/heights/write stages.
async function runPbfBake(leg, ctx) {
  return bakeFromFeatures(leg.features, {
    outDir: ctx.outDir,
    pin: null,
    fetchedAt: ctx.fetchedAt,
    tileVersionSegment: '',
    tilejsonVersion: '',
    tileUrlTemplate: '',
    tilejsonUrl: '',
    source: 'geofabrik-osmium-pbf',
    pathTaken: 'pbf',
    center: ctx.center,
    bbox: ctx.bbox,
    bboxM: ctx.bboxM,
    origin: ctx.origin,
    tiles: [],
    pbfArtifact: leg.pbfArtifact || null,
    windowBytes: leg.windowBytes || null,
    scanOverride: ctx.scanOverride || null,
    forcedPbf: ctx.forcedPbf === true,
    fetchTiles: [],
  });
}

// ---------------------------------------------------------------------------
// bakeFromFeatures: shared dissolve-through-write tail on normalized GeoJSON
// (the fixture/PBF leg; 14-03 reuses it for the osmium path).
// ---------------------------------------------------------------------------

async function bakeFromFeatures(features, opts) {
  const o = opts || {};
  if (!o.outDir) return fail('args', `bakeFromFeatures requires opts.outDir (${USAGE})`);
  const outDir = path.resolve(REPO, o.outDir);
  if (!insideRepo(outDir)) return fail('args', `--out must be inside the repo: "${o.outDir}" resolves to ${outDir}`);
  if (!o.center || !Number.isFinite(o.center.lat) || !Number.isFinite(o.center.lon)) {
    return fail('args', 'bakeFromFeatures requires opts.center {lat, lon}');
  }
  const bboxM = o.bboxM || { w: 2400, h: 2000 };
  const origin = o.origin || { lat0: o.center.lat, lon0: o.center.lon };
  const bbox = o.bbox || deriveBbox(o.center, bboxM);
  const windowBytes = o.windowBytes
    ? Buffer.from(o.windowBytes)
    : Buffer.from(JSON.stringify({ type: 'FeatureCollection', features: features || [] }) + '\n', 'utf8');
  let intermediates;
  try {
    intermediates = intermediatesFromNormalized(features || []);
  } catch (e) {
    return fail('dissolve', String(e && e.message ? e.message : e));
  }
  const processed = processIntermediates(intermediates, {
    bbox, origin, pathTaken: o.pathTaken || 'pbf',
    fetchTiles: o.fetchTiles || [], scanOverride: o.scanOverride || null,
    forcedPbf: o.forcedPbf === true,
    preserveRoadNames: o.preserveRoadNames !== false,
  });
  if (processed.ok === false) return processed;
  // Tile-path simulation with no PBF input supplied: an over-tolerance scan
  // fails stage fetch carrying the full scan object, so the path decision is
  // recordable from the failed attempt. The fixture/PBF ingress itself
  // (pathTaken pbf) is the supplied-input leg and never fails here.
  if ((o.pathTaken || 'pbf') !== 'pbf' && !o.pbfInput && processed.scan.pathDecision === 'pbf') {
    return fail('fetch', `boundary-artifact scan affectedPct ${processed.scan.affectedPct} exceeds tolerancePct ${processed.scan.tolerancePct} (pathDecision pbf) — whole window switches to the Geofabrik PBF/osmium leg; install hint: winget install osmium-tool.osmium`, { scan: processed.scan });
  }
  return writePin(processed, {
    outDir,
    pin: o.pin || null,
    fetchedAt: o.fetchedAt || new Date().toISOString(),
    tileVersionSegment: o.tileVersionSegment !== undefined ? o.tileVersionSegment : '',
    tilejsonVersion: o.tilejsonVersion !== undefined ? o.tilejsonVersion : '',
    tileUrlTemplate: o.tileUrlTemplate || '',
    tilejsonUrl: o.tilejsonUrl !== undefined ? o.tilejsonUrl : '',
    source: o.source || 'geofabrik-osmium-pbf',
    pathTaken: o.pathTaken || 'pbf',
    center: o.center,
    bbox,
    bboxM,
    origin,
    tiles: o.tiles || [],
    pbfArtifact: o.pbfArtifact || null,
    rawTileBytes: o.rawTileBytes || null,
    windowBytes,
    tilesJsonText: o.tilesJsonText || null,
  });
}

// ---------------------------------------------------------------------------
// --redecode offline leg
// ---------------------------------------------------------------------------

async function redecodePin(flags) {
  const rawTarget = flags.redecode;
  if (typeof rawTarget !== 'string' || !rawTarget) return fail('args', `--redecode requires a pin directory or extract root (${USAGE})`);
  const targetAbs = path.resolve(REPO, rawTarget);
  if (!insideRepo(targetAbs)) return fail('args', `--redecode target must be inside the repo: "${rawTarget}" resolves to ${targetAbs}`);
  if (flags.out) {
    const outAbs = path.resolve(REPO, flags.out);
    if (!insideRepo(outAbs)) return fail('args', `--out must be inside the repo: "${flags.out}" resolves to ${outAbs}`);
  }
  let pinDirAbs = null;
  if (fs.existsSync(path.join(targetAbs, 'manifest.json'))) {
    pinDirAbs = targetAbs;
  } else if (fs.existsSync(path.join(targetAbs, 'active.json'))) {
    let active;
    try {
      active = JSON.parse(fs.readFileSync(path.join(targetAbs, 'active.json'), 'utf8'));
    } catch (e) {
      return fail('args', `redecode target active.json is not valid JSON: ${e.message}`);
    }
    if (!active || typeof active.pin !== 'string' || !active.pin) return fail('args', 'redecode target active.json has no pin field');
    pinDirAbs = path.resolve(targetAbs, active.pin);
    const relPin = path.relative(targetAbs, pinDirAbs);
    if (relPin === '..' || relPin.startsWith('..' + path.sep) || path.isAbsolute(relPin)) {
      return fail('args', `redecode active.json pin "${active.pin}" escapes the extract root`);
    }
  } else {
    return fail('args', `redecode target "${rawTarget}" has neither manifest.json (pin dir) nor active.json (extract root)`);
  }
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(path.join(pinDirAbs, 'manifest.json'), 'utf8'));
  } catch (e) {
    return fail('decode', `cannot read pin manifest.json: ${e.message}`);
  }
  // Validate manifest shape before any downstream math reads origin/bbox
  // (a trimmed/hand-edited manifest must fail stage decode, not throw).
  if (!manifest || typeof manifest !== 'object') return fail('decode', 'pin manifest.json is not an object');
  const mOrigin = manifest.origin;
  if (!mOrigin || !Number.isFinite(mOrigin.lat0) || !Number.isFinite(mOrigin.lon0) ||
      mOrigin.lat0 < -90 || mOrigin.lat0 > 90 || mOrigin.lon0 < -180 || mOrigin.lon0 > 180) {
    return fail('decode', 'manifest.origin missing or invalid (lat0/lon0 must be finite and in range)');
  }
  const mBbox = manifest.bbox;
  if (!mBbox || !Number.isFinite(mBbox.west) || !Number.isFinite(mBbox.south) ||
      !Number.isFinite(mBbox.east) || !Number.isFinite(mBbox.north) ||
      !(mBbox.west < mBbox.east) || !(mBbox.south < mBbox.north) ||
      mBbox.west < -180 || mBbox.east > 180 || mBbox.south < -90 || mBbox.north > 90) {
    return fail('decode', 'manifest.bbox missing or invalid (finite, ordered, within lon/lat extents)');
  }
  let intermediates;
  if (manifest.pathTaken === 'mvt') {
    if (!Array.isArray(manifest.tiles)) return fail('decode', 'manifest.tiles missing on mvt pin');
    const list = [];
    for (const t of manifest.tiles) {
      // Tile coordinates come from on-disk manifest data: they must be
      // plain integers in range before they ever touch a path (WR-01).
      const tz = t && t.z !== undefined ? t.z : ZOOM;
      if (!t || !Number.isInteger(tz) || tz < 0 || tz > 22 ||
          !Number.isInteger(t.x) || !Number.isInteger(t.y) ||
          t.x < 0 || t.y < 0 || t.x >= Math.pow(2, tz) || t.y >= Math.pow(2, tz)) {
        return fail('decode', `manifest tile coordinates invalid: ${JSON.stringify(t)} (expected integer z/x/y in range)`);
      }
      const p = path.join(pinDirAbs, 'raw', '14', String(t.x), `${t.y}.pbf`);
      if (!fs.existsSync(p)) return fail('decode', `stored raw tile missing for ${tz}/${t.x}/${t.y}: ${relPosix(p)}`);
      let buf;
      try {
        if (!fs.statSync(p).isFile()) return fail('decode', `stored raw tile is not a regular file for ${tz}/${t.x}/${t.y}: ${relPosix(p)}`);
        buf = fs.readFileSync(p);
      } catch (e) {
        if (e && e.ok === false) return e;
        return fail('decode', `stored raw tile unreadable for ${tz}/${t.x}/${t.y}: ${e.message}`);
      }
      // Re-verify stored bytes against the manifest (CR-03): a byte-level
      // substitution that still decodes identically must not pass parity.
      if (typeof t.sha256 !== 'string' || !Number.isFinite(t.bytes)) {
        return fail('decode', `manifest tile ${tz}/${t.x}/${t.y} lacks sha256/bytes for stored-byte verification`);
      }
      if (buf.length !== t.bytes || sha256Hex(buf) !== t.sha256) {
        return fail('decode', `stored tile ${tz}/${t.x}/${t.y} sha256/bytes mismatch vs manifest`);
      }
      list.push({ z: tz, x: t.x, y: t.y, buf });
    }
    const decoded = await decodeTileBuffers(list);
    if (!Array.isArray(decoded)) return decoded;
    intermediates = decoded;
  } else if (manifest.pathTaken === 'pbf') {
    const p = path.join(pinDirAbs, 'raw', 'window.geojson');
    if (!fs.existsSync(p)) return fail('decode', `stored raw/window.geojson missing: ${relPosix(p)}`);
    let windowBuf;
    try {
      if (!fs.statSync(p).isFile()) return fail('decode', `stored raw/window.geojson is not a regular file: ${relPosix(p)}`);
      windowBuf = fs.readFileSync(p);
    } catch (e) {
      if (e && e.ok === false) return e;
      return fail('decode', `stored raw/window.geojson unreadable: ${e.message}`);
    }
    // Re-verify the stored window bytes against pbfArtifact (CR-03)
    // before parsing them.
    const pa = manifest.pbfArtifact;
    if (!pa || typeof pa.sha256 !== 'string' || !Number.isFinite(pa.bytes)) {
      return fail('decode', 'manifest.pbfArtifact missing sha256/bytes on pbf pin — cannot verify stored window bytes');
    }
    if (windowBuf.length !== pa.bytes || sha256Hex(windowBuf) !== pa.sha256) {
      return fail('decode', 'stored raw/window.geojson sha256/bytes mismatch vs manifest pbfArtifact');
    }
    let parsed;
    try {
      parsed = JSON.parse(windowBuf.toString('utf8'));
    } catch (e) {
      return fail('decode', `raw/window.geojson is not valid JSON: ${e.message}`);
    }
    try {
      const storedFeatures = parsed.features || [];
      const looksNormalized = storedFeatures.every(
        (ft) => ft && ft.properties && typeof ft.properties === 'object' && 'kind' in ft.properties);
      const normalizedFeatures = looksNormalized ? storedFeatures : mapOsmiumFeatures(storedFeatures);
      intermediates = intermediatesFromNormalized(normalizedFeatures);
    } catch (e) {
      return fail('decode', String(e && e.message ? e.message : e));
    }
  } else {
    return fail('decode', `unsupported manifest.pathTaken "${manifest.pathTaken}"`);
  }
  // Road-name era detection (WR-09): pins baked before name preservation
  // froze every road name as null although their raw window carries
  // names. Redeode reproduces a stored pin under its own bake semantics;
  // the era is read from the stored features and the final
  // featuresSha256 comparison (plus per-tile/raw SHA checks above)
  // still gates integrity, so a tampered features file cannot force a
  // pass.
  let preserveRoadNames = false;
  try {
    const stored = JSON.parse(fs.readFileSync(path.join(pinDirAbs, 'features.geojson'), 'utf8'));
    const storedFeatures = Array.isArray(stored.features) ? stored.features : [];
    preserveRoadNames = storedFeatures.some((f) => f && f.properties && f.properties.kind === 'road' &&
      f.properties.name !== null && f.properties.name !== undefined);
  } catch (e) {
    return fail('decode', `stored features.geojson unreadable: ${e.message}`);
  }
  const processed = processIntermediates(intermediates, {
    bbox: manifest.bbox,
    origin: manifest.origin,
    pathTaken: manifest.pathTaken,
    fetchTiles: manifest.pathTaken === 'mvt' && Array.isArray(manifest.tiles) ? manifest.tiles : [],
    enforceValidityThresholds: false,
    preserveRoadNames,
  });
  if (processed.ok === false) return processed;
  if (processed.featuresSha256 !== manifest.featuresSha256) {
    return fail('decode', `redecode featuresSha256 mismatch: recomputed ${processed.featuresSha256} != manifest ${manifest.featuresSha256}`, {
      pin: manifest.pin,
      recomputedFeaturesSha256: processed.featuresSha256,
      expectedFeaturesSha256: manifest.featuresSha256,
    });
  }
  return {
    ok: true,
    verb: 'bake-extract',
    pin: manifest.pin,
    manifest: relPosix(path.join(pinDirAbs, 'manifest.json')),
    featuresSha256: processed.featuresSha256,
    counts: processed.counts,
    warnings: processed.warnings,
  };
}

// ---------------------------------------------------------------------------
// Verb entry
// ---------------------------------------------------------------------------

async function bakeExtract(flags, pos) {
  const f = flags || {};
  if (f.redecode !== undefined && f.redecode !== true) return redecodePin(f);
  if (f.redecode === true) return fail('args', USAGE);
  if (!f.center || !f.bbox || !f.out) {
    return fail('args', USAGE);
  }
  const centerParts = String(f.center).split(',');
  if (centerParts.length !== 2) return fail('args', `invalid --center "${f.center}" (expected <lat,lon>)`);
  // Number('') === 0 would silently accept "--center 2.934," as lon 0.
  if (!centerParts[0].trim() || !centerParts[1].trim()) {
    return fail('args', `invalid --center "${f.center}" (lat and lon components must be non-empty)`);
  }
  const lat = Number(centerParts[0].trim());
  const lon = Number(centerParts[1].trim());
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) return fail('args', `invalid --center latitude "${centerParts[0]}" (must be in [-90,90])`);
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) return fail('args', `invalid --center longitude "${centerParts[1]}" (must be in [-180,180])`);
  const bboxMatch = /^(\d+)x(\d+)$/.exec(String(f.bbox).trim());
  if (!bboxMatch) return fail('args', `invalid --bbox "${f.bbox}" (expected positive metre integers <WxH>)`);
  const bboxM = { w: Number(bboxMatch[1]), h: Number(bboxMatch[2]) };
  if (!(bboxM.w > 0) || !(bboxM.h > 0) || !Number.isFinite(bboxM.w) || !Number.isFinite(bboxM.h)) {
    return fail('args', `invalid --bbox "${f.bbox}" (width and height must be positive finite numbers)`);
  }
  const outDir = path.resolve(REPO, f.out);
  if (!insideRepo(outDir)) {
    return fail('args', `--out must be inside the repo: "${f.out}" resolves to ${outDir}`);
  }
  const center = { lat, lon };
  const origin = { lat0: lat, lon0: lon };
  const bbox = deriveBbox(center, bboxM);
  // The derived bbox must stay inside lon/lat extents (a near-pole centre
  // with a large window diverges to absurd coordinates), and the tile
  // count is capped before any allocation or network call (CR-04).
  if (!Number.isFinite(bbox.west) || !Number.isFinite(bbox.south) || !Number.isFinite(bbox.east) || !Number.isFinite(bbox.north) ||
      bbox.west < -180 || bbox.east > 180 || bbox.south < -90 || bbox.north > 90) {
    return fail('args', `invalid --bbox "${f.bbox}" at --center "${f.center}": derived bbox (${bbox.west},${bbox.south},${bbox.east},${bbox.north}) is outside lon [-180,180] / lat [-90,90]`);
  }
  let coordsList;
  try {
    coordsList = tileRangeForBbox(bbox, ZOOM, 1);
  } catch (e) {
    return fail('args', `invalid --bbox "${f.bbox}" at --center "${f.center}": ${e.message}`);
  }
  const fetchedAt = new Date();

  if (f['force-pbf'] === true) {
    const leg = obtainPbfFeatures({ flags: f, bbox, outDir, scan: null });
    if (leg.ok === false) return leg;
    return runPbfBake(leg, { outDir, center, bbox, bboxM, origin, fetchedAt, scanOverride: null, forcedPbf: true });
  }

  const tjRes = await fetchTileJson();
  if (tjRes.ok === false) return tjRes;
  const tileRes = await fetchTileBytes(tjRes.template, coordsList);
  if (tileRes.ok === false) return tileRes;
  log(`bake-extract: fetched ${tileRes.tilesMeta.length} tiles (segment ${tjRes.segment})`);
  const intermediates = await decodeTileBuffers(tileRes.rawTileBytes);
  if (!Array.isArray(intermediates)) return intermediates;
  // In-verb switch: scan the dissolved tile features first; when the scan
  // pathDecision is pbf, continue within the SAME bakeExtract invocation
  // into the osmium leg and write the pbf pin embedding the tile scan.
  let preScan = null;
  try {
    const preDissolved = dissolveFragments(intermediates, { fetchTiles: coordsList, bbox, origin });
    preScan = scanArtifacts(preDissolved.items, coordsList, {
      bbox, origin, dissolveCounts: preDissolved.counts, containmentRemoved: preDissolved.containmentRemoved || 0,
    });
  } catch (e) {
    return fail('dissolve', String(e && e.message ? e.message : e));
  }
  if (preScan.pathDecision === 'pbf') {
    const leg = obtainPbfFeatures({ flags: f, bbox, outDir, scan: preScan });
    if (leg.ok === false) return leg;
    return runPbfBake(leg, { outDir, center, bbox, bboxM, origin, fetchedAt, scanOverride: preScan });
  }
  const processed = processIntermediates(intermediates, { bbox, origin, pathTaken: 'mvt', fetchTiles: coordsList });
  if (processed.ok === false) return processed;
  return writePin(processed, {
    outDir,
    pin: null,
    fetchedAt,
    tileVersionSegment: tjRes.segment,
    tilejsonVersion: tjRes.tilejsonVersion,
    tileUrlTemplate: tjRes.template,
    tilejsonUrl: TILEJSON_URL,
    source: 'openfreemap-tilejson',
    pathTaken: 'mvt',
    center,
    bbox,
    bboxM,
    origin,
    tiles: tileRes.tilesMeta,
    pbfArtifact: null,
    rawTileBytes: tileRes.rawTileBytes,
    windowBytes: null,
    tilesJsonText: tjRes.tjText.endsWith('\n') ? tjRes.tjText : tjRes.tjText + '\n',
  });
}

module.exports = { bakeExtract, bakeFromFeatures, renderCoverage, USAGE };
