// Parameterized world generator core: snapped roads graph + deterministic
// spawn pick from pinned GeoJSON features. Named-field reads only for
// feature properties (osm_id/class/oneway/brunnel/layer/kind) and geometry
// (type/coordinates) — feature objects are never spread or merged, so
// externally sourced tags cannot pollute prototypes. No timestamps, no RNG,
// no network, no eval: projection is the shared geo transform only, output
// rounding is r2 for game-space coordinates.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { toGame } = require('./geo/project.js');
const { WIDTH_TABLE, widthForClass } = require('./geo/widths.js');
const { repairBuilding } = require('./geo/validity.js');
const { resolveHeight } = require('./geo/heights.js');
const { decomposeFootprint, clearancePieces, unionCoverageGrid, fnv1a32 } = require('./geo/rectify.js');

const SNAP_TOL = 2.0;
// Neon centerline overlay (RESULT-07): engine wire rows are stride 7
// [x0, y0, z0, x1, y1, z1, sag], y is a yOff over the ground and glow is
// row-index derived, so the layer is purely visual (no colliders). The
// smoothing count is the measured spike decision (VECTOR-ROADS-SPIKE.md).
const CHAIKIN_ITERATIONS = 2;
const WIRE_Y_OFF = 0.3;
const WIRE_SAG = 0.1;
const REPO = path.join(__dirname, '..', '..');
const ACTIVE_JSON_REL = 'mods/putrajaya_test/extract/active.json';
// Coverage-raster work budget for one buildBuildings run (cells x ring
// vertices): the active pin spends ~4.8e7, and a crafted pin must not turn the
// per-building coverage report into an unbounded computation (T-17-01). Skips
// are counted in buildings.coverageSkipped, never silent.
const COVERAGE_WORK_BUDGET = 500000000;

function r2(v) {
  const r = Math.round(v * 100) / 100;
  return r === 0 ? 0 : r;
}
function r6(v) {
  const r = Math.round(v * 1e6) / 1e6;
  return r === 0 ? 0 : r;
}
function relPosix(absPath) {
  return path.relative(REPO, absPath).split(path.sep).join('/');
}
function isDrivableClass(cls) {
  let key = typeof cls === 'string' ? cls : '';
  if (key.endsWith('_link')) key = key.slice(0, -'_link'.length);
  return Object.prototype.hasOwnProperty.call(WIDTH_TABLE, key);
}
function numOr(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

// Default pin provenance (the single pin-path literal in this file): the
// active pointer names the pin whose manifest carries the origin. Used when
// buildGraph is called without an explicit origin, and by the verb wiring.
// The argument is an extract root's active.json path or a pin dir itself
// (manifest.json + features.geojson), so generate-world --pin can aim the
// generator at an arbitrary contained pin while the default call keeps the
// exact active-pointer behavior and sidecar path.
function loadActivePin(activePath = path.join(REPO, ACTIVE_JSON_REL)) {
  const sourceAbs = path.resolve(activePath);
  if (fs.existsSync(path.join(sourceAbs, 'manifest.json'))) {
    // Pin dir given directly: no active.json pointer is involved.
    const manifest = JSON.parse(fs.readFileSync(path.join(sourceAbs, 'manifest.json'), 'utf8'));
    return {
      activeJsonPath: null,
      pinDir: relPosix(sourceAbs),
      pinDirAbs: sourceAbs,
      manifest,
    };
  }
  const active = JSON.parse(fs.readFileSync(sourceAbs, 'utf8'));
  const pinName = active && typeof active.pin === 'string' ? active.pin : '';
  if (!pinName) throw new Error('active pin pointer has no pin name');
  const pinDirAbs = path.join(path.dirname(sourceAbs), pinName);
  // A pointer must never smuggle a pin dir outside the repo (T-17-09).
  if (!insideRepo(pinDirAbs)) throw new Error(`active pin pointer escapes the repo: ${pinName}`);
  const manifest = JSON.parse(fs.readFileSync(path.join(pinDirAbs, 'manifest.json'), 'utf8'));
  return {
    activeJsonPath: relPosix(sourceAbs),
    pinDir: relPosix(pinDirAbs),
    pinDirAbs,
    manifest,
  };
}
function originOfManifest(manifest) {
  const o = manifest && manifest.origin ? manifest.origin : {};
  const lat0 = Number(o.lat0);
  const lon0 = Number(o.lon0);
  if (!Number.isFinite(lat0) || !Number.isFinite(lon0)) {
    throw new Error('pin manifest origin {lat0, lon0} missing or non-finite');
  }
  return { lat0, lon0 };
}

// Union-find over endpoint indices / graph nodes.
function makeDSU(n) {
  const parent = new Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  function find(a) {
    let r = a;
    while (parent[r] !== r) r = parent[r];
    while (parent[a] !== r) { const nxt = parent[a]; parent[a] = r; a = nxt; }
    return r;
  }
  function union(a, b) {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  }
  return { find, union, parent };
}

function distToSegment(px, pz, x0, z0, x1, z1) {
  const dx = x1 - x0, dz = z1 - z0;
  const l2 = dx * dx + dz * dz;
  if (l2 === 0) return { d: Math.hypot(px - x0, pz - z0), t: 0 };
  const t = Math.max(0, Math.min(1, ((px - x0) * dx + (pz - z0) * dz) / l2));
  return { d: Math.hypot(px - (x0 + t * dx), pz - (z0 + t * dz)), t };
}

function polylineLength(points) {
  let len = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    len += Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
  }
  return len;
}

// Chaikin corner-cutting on a 2D [x, z] polyline: each iteration replaces
// every segment with its 1/4 and 3/4 points. A closed polyline (first ===
// last) drops the duplicate before smoothing and is re-closed after; an open
// polyline keeps both endpoints fixed. Returns fresh arrays - the input is
// never mutated. Fewer than 3 points or no iterations: a copy, unchanged.
function chaikin(points, iterations) {
  if (!Array.isArray(points)) return [];
  let pts = points.map((p) => [p[0], p[1]]);
  if (pts.length < 3 || !(iterations > 0)) return pts;
  const closed = pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1];
  if (closed) pts = pts.slice(0, -1);
  for (let it = 0; it < iterations; it++) {
    const out = [];
    if (!closed) out.push([pts[0][0], pts[0][1]]);
    const segments = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < segments; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      out.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]]);
      out.push([0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
    }
    if (!closed) out.push([pts[pts.length - 1][0], pts[pts.length - 1][1]]);
    pts = out;
  }
  if (closed) pts.push([pts[0][0], pts[0][1]]);
  return pts;
}

// Drivable-road polylines -> engine wire rows. Each edge is Chaikin-smoothed
// (CHAIKIN_ITERATIONS) on a 2D copy, then every consecutive pair becomes one
// stride-7 row [x0, WIRE_Y_OFF, z0, x1, WIRE_Y_OFF, z1, WIRE_SAG] with r2
// coordinates. Rows are skipped when a rounded segment collapses or a
// coordinate is non-finite (T-21-01: bounded by the already-capped graph).
// Emission order follows the input edge order (deterministic).
function buildWires(edges) {
  const rows = [];
  if (!Array.isArray(edges)) return rows;
  for (const e of edges) {
    if (!e || !Array.isArray(e.points) || e.points.length < 2) continue;
    const pts = chaikin(e.points, CHAIKIN_ITERATIONS);
    for (let i = 0; i + 1 < pts.length; i++) {
      const x0 = r2(pts[i][0]);
      const z0 = r2(pts[i][1]);
      const x1 = r2(pts[i + 1][0]);
      const z1 = r2(pts[i + 1][1]);
      if (![x0, z0, x1, z1].every(Number.isFinite)) continue;
      if (x0 === x1 && z0 === z1) continue;
      rows.push(x0, WIRE_Y_OFF, z0, x1, WIRE_Y_OFF, z1, WIRE_SAG);
    }
  }
  return rows;
}

function buildGraph(features, originOpt) {
  let featureList = features;
  if (featureList && !Array.isArray(featureList) && Array.isArray(featureList.features)) {
    featureList = featureList.features;
  }
  if (!Array.isArray(featureList)) throw new TypeError('buildGraph: features must be an array');
  let origin = originOpt;
  if (!origin || !Number.isFinite(Number(origin.lat0)) || !Number.isFinite(Number(origin.lon0))) {
    origin = originOfManifest(loadActivePin().manifest);
  }
  origin = { lat0: Number(origin.lat0), lon0: Number(origin.lon0) };

  let roadFeatures = 0;
  let drivableFeatures = 0;
  let tunnelFeaturesDropped = 0;
  let tunnelDrivablePartsDropped = 0;
  let bridgeFeatures = 0;
  let layerNegKeptFeatures = 0;
  let closedParts = 0;

  const parts = [];
  for (const feature of featureList) {
    if (!feature || typeof feature !== 'object') continue;
    const geom = feature.geometry;
    if (!geom || typeof geom !== 'object') continue;
    const props = feature.properties && typeof feature.properties === 'object' ? feature.properties : {};
    const kind = props.kind;
    if (kind !== undefined && kind !== null && kind !== 'road') continue;
    if (geom.type !== 'LineString' && geom.type !== 'MultiLineString') continue;
    roadFeatures++;

    const cls = typeof props.class === 'string' ? props.class : '';
    const drivable = isDrivableClass(cls);
    if (drivable) drivableFeatures++;
    const brunnelRaw = props.brunnel;
    const brunnel = brunnelRaw === 'bridge' || brunnelRaw === 'tunnel' ? brunnelRaw : null;
    const layer = numOr(props.layer, 0);
    const onewayRaw = numOr(props.oneway, 0);
    const oneway = onewayRaw < 0 ? -1 : onewayRaw > 0 ? 1 : 0;
    const osmId = numOr(props.osm_id, 0);

    let partCoords = [];
    if (geom.type === 'LineString') partCoords = [geom.coordinates];
    else if (Array.isArray(geom.coordinates)) partCoords = geom.coordinates;

    if (brunnel === 'tunnel') {
      // A2 LOCK: tunnel exclusion is by brunnel==='tunnel' ONLY. Drivable
      // layer<0 ways with brunnel null are kept at grade (see below).
      tunnelFeaturesDropped++;
      if (drivable) tunnelDrivablePartsDropped += partCoords.length;
      continue;
    }
    if (brunnel === 'bridge') bridgeFeatures++;
    if (!drivable) continue;
    if (layer < 0 && brunnel === null) layerNegKeptFeatures++;

    const wt = widthForClass(cls);
    for (let partIdx = 0; partIdx < partCoords.length; partIdx++) {
      const coords = partCoords[partIdx];
      if (!Array.isArray(coords)) continue;
      const pts = [];
      for (const c of coords) {
        if (!Array.isArray(c) || c.length < 2 || !Number.isFinite(Number(c[0])) || !Number.isFinite(Number(c[1]))) continue;
        const g = toGame(Number(c[0]), Number(c[1]), origin);
        const p = [r2(g[0]), r2(g[1])];
        if (!pts.length || pts[pts.length - 1][0] !== p[0] || pts[pts.length - 1][1] !== p[1]) pts.push(p);
      }
      if (pts.length < 2) continue;
      const closed = pts.length > 2 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1];
      if (closed) closedParts++;
      // oneway=-1 digitised backwards is reversed to travel direction;
      // closed rings are never flipped.
      const points = (oneway === -1 && !closed) ? pts.slice().reverse() : pts;
      parts.push({
        osm_id: osmId, partIdx, points, closed,
        width: wt.width, type: wt.type, oneway, brunnel, layer,
      });
    }
  }
  parts.sort((a, b) => (a.osm_id - b.osm_id) || (a.partIdx - b.partIdx));

  // Vertex clusters: union-find over ALL part vertices within SNAP_TOL
  // (grid broadphase). A cluster becomes a node event when it spans >=2
  // parts or contains a part endpoint; singleton interior vertices stay
  // shape points. This welds through-roads at junctions where the junction
  // sits at an interior vertex of the through part (endpoint clusters alone
  // would leave those parts unsplit and disconnected).
  const vertexInstances = [];
  const partVertexOffset = [];
  for (let pi = 0; pi < parts.length; pi++) {
    partVertexOffset.push(vertexInstances.length);
    const pts = parts[pi].points;
    for (let vi = 0; vi < pts.length; vi++) {
      vertexInstances.push({ part: pi, vi, x: pts[vi][0], z: pts[vi][1], isEndpoint: vi === 0 || vi === pts.length - 1 });
    }
  }
  const vertexCount = vertexInstances.length;
  const vDSU = makeDSU(vertexCount);
  const vCoord = (idx) => [vertexInstances[idx].x, vertexInstances[idx].z];
  {
    const cell = SNAP_TOL;
    const grid = new Map();
    for (let i = 0; i < vertexCount; i++) {
      const p = vCoord(i);
      const key = `${Math.floor(p[0] / cell)},${Math.floor(p[1] / cell)}`;
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(i);
    }
    const tol2 = SNAP_TOL * SNAP_TOL;
    for (let i = 0; i < vertexCount; i++) {
      const p = vCoord(i);
      const cx = Math.floor(p[0] / cell), cz = Math.floor(p[1] / cell);
      for (let gx = cx - 1; gx <= cx + 1; gx++) {
        for (let gz = cz - 1; gz <= cz + 1; gz++) {
          const bucket = grid.get(`${gx},${gz}`);
          if (!bucket) continue;
          for (const j of bucket) {
            if (j <= i) continue;
            const q = vCoord(j);
            const dx = q[0] - p[0], dz = q[1] - p[1];
            if (dx * dx + dz * dz <= tol2) vDSU.union(i, j);
          }
        }
      }
    }
  }

  const events = []; // {coord:[x,z], kind}
  const vertexEvent = new Array(vertexCount).fill(-1); // instance -> event id or -1
  {
    const clusters = new Map();
    for (let i = 0; i < vertexCount; i++) {
      const root = vDSU.find(i);
      if (!clusters.has(root)) clusters.set(root, []);
      clusters.get(root).push(i);
    }
    for (const members of clusters.values()) {
      const distinctParts = new Set();
      let hasEndpoint = false;
      for (const m of members) {
        distinctParts.add(vertexInstances[m].part);
        if (vertexInstances[m].isEndpoint) hasEndpoint = true;
      }
      if (!(distinctParts.size >= 2 || hasEndpoint)) continue;
      let sx = 0, sz = 0;
      for (const m of members) { sx += vertexInstances[m].x; sz += vertexInstances[m].z; }
      const id = events.length;
      events.push({ coord: [r2(sx / members.length), r2(sz / members.length)], kind: 'vertex' });
      for (const m of members) vertexEvent[m] = id;
    }
  }
  function instanceEvent(pi, vi) {
    return vertexEvent[partVertexOffset[pi] + vi];
  }

  // Segment grid (broadphase for T-touches and proper crossings).
  const segments = [];
  for (let pi = 0; pi < parts.length; pi++) {
    const pts = parts[pi].points;
    for (let si = 0; si + 1 < pts.length; si++) {
      segments.push({ part: pi, seg: si, x0: pts[si][0], z0: pts[si][1], x1: pts[si + 1][0], z1: pts[si + 1][1] });
    }
  }
  const CELL = 20;
  const segGrid = new Map();
  const cellKey = (x, z) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
  function gridAdd(idx, seg, pad) {
    const x0 = Math.min(seg.x0, seg.x1) - pad, x1 = Math.max(seg.x0, seg.x1) + pad;
    const z0 = Math.min(seg.z0, seg.z1) - pad, z1 = Math.max(seg.z0, seg.z1) + pad;
    for (let gx = Math.floor(x0 / CELL); gx <= Math.floor(x1 / CELL); gx++) {
      for (let gz = Math.floor(z0 / CELL); gz <= Math.floor(z1 / CELL); gz++) {
        const key = `${gx},${gz}`;
        if (!segGrid.has(key)) segGrid.set(key, []);
        segGrid.get(key).push(idx);
      }
    }
  }
  for (let i = 0; i < segments.length; i++) gridAdd(i, segments[i], SNAP_TOL);

  const breakpoints = parts.map((part, pi) => {
    const list = [];
    const lastSeg = part.points.length - 2;
    for (let vi = 0; vi < part.points.length; vi++) {
      const ev = instanceEvent(pi, vi);
      if (ev < 0) continue;
      if (vi === 0) list.push({ event: ev, seg: 0, t: 0 });
      else if (vi === part.points.length - 1) list.push({ event: ev, seg: lastSeg, t: 1 });
      else list.push({ event: ev, seg: vi, t: 0 });
    }
    return list;
  });

  let sameLayerCrossingsSplit = 0;
  let gradeSeparatedCrossingsNotSplit = 0;
  let tTouchesSplit = 0;

  // Proper segment crossings (different parts): split same-layer only.
  {
    const pairKeys = new Set();
    const pairs = [];
    for (const bucket of segGrid.values()) {
      for (let a = 0; a < bucket.length; a++) {
        for (let b = a + 1; b < bucket.length; b++) {
          let i = bucket[a], j = bucket[b];
          if (i === j) continue;
          if (i > j) { const t = i; i = j; j = t; }
          const key = `${i}_${j}`;
          if (pairKeys.has(key)) continue;
          pairKeys.add(key);
          pairs.push([i, j]);
        }
      }
    }
    pairs.sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
    const EPS = 1e-9;
    for (const [i, j] of pairs) {
      const A = segments[i], B = segments[j];
      if (A.part === B.part) continue;
      // Expanded bbox rejection (grid already padded, keep cheap guard).
      if (Math.max(A.x0, A.x1) < Math.min(B.x0, B.x1) || Math.max(B.x0, B.x1) < Math.min(A.x0, A.x1) ||
          Math.max(A.z0, A.z1) < Math.min(B.z0, B.z1) || Math.max(B.z0, B.z1) < Math.min(A.z0, A.z1)) continue;
      const rx = A.x1 - A.x0, rz = A.z1 - A.z0;
      const sx = B.x1 - B.x0, sz = B.z1 - B.z0;
      const denom = rx * sz - rz * sx;
      if (Math.abs(denom) < 1e-12) continue;
      const qpx = B.x0 - A.x0, qpz = B.z0 - A.z0;
      const t = (qpx * sz - qpz * sx) / denom;
      const u = (qpx * rz - qpz * rx) / denom;
      if (!(t > EPS && t < 1 - EPS && u > EPS && u < 1 - EPS)) continue;
      const partA = parts[A.part], partB = parts[B.part];
      if (partA.layer !== partB.layer) {
        gradeSeparatedCrossingsNotSplit++;
        continue;
      }
      const ix = A.x0 + t * rx, iz = A.z0 + t * rz;
      const eventId = events.length;
      events.push({ coord: [r2(ix), r2(iz)], kind: 'crossing' });
      breakpoints[A.part].push({ event: eventId, seg: A.seg, t });
      breakpoints[B.part].push({ event: eventId, seg: B.seg, t: u });
      sameLayerCrossingsSplit++;
    }
  }

  // Vertex-on-segment T-touches, same-layer only, strict segment interior:
  // a vertex event (or a singleton interior vertex lying on another part)
  // becomes a breakpoint on the touched part. Touches at segment vertices
  // are already welded by the vertex clusters above.
  {
    const seenT = new Set();
    for (let inst = 0; inst < vertexInstances.length; inst++) {
      const vtx = vertexInstances[inst];
      const part = parts[vtx.part];
      const bucket = segGrid.get(cellKey(vtx.x, vtx.z)) || [];
      for (const si of bucket) {
        const seg = segments[si];
        if (seg.part === vtx.part) continue;
        const segPart = parts[seg.part];
        if (segPart.layer !== part.layer) continue;
        const { d, t } = distToSegment(vtx.x, vtx.z, seg.x0, seg.z0, seg.x1, seg.z1);
        if (d > SNAP_TOL) continue;
        if (!(t > 1e-9 && t < 1 - 1e-9)) continue;
        let eventId = vertexEvent[inst];
        if (eventId >= 0) {
          const key = `${seg.part}|${seg.seg}|${eventId}|${Math.round(t * 1e7)}`;
          if (seenT.has(key)) continue;
          seenT.add(key);
          breakpoints[seg.part].push({ event: eventId, seg: seg.seg, t });
          tTouchesSplit++;
        } else {
          // Singleton interior vertex on another part: mint a shared event
          // at the projected point, splitting both parts there.
          const key = `${inst}|${seg.part}|${seg.seg}`;
          if (seenT.has(key)) continue;
          seenT.add(key);
          eventId = events.length;
          events.push({
            coord: [r2(seg.x0 + (seg.x1 - seg.x0) * t), r2(seg.z0 + (seg.z1 - seg.z0) * t)],
            kind: 'vertex-on-segment',
          });
          vertexEvent[inst] = eventId;
          breakpoints[seg.part].push({ event: eventId, seg: seg.seg, t });
          const lastSegIdx = part.points.length - 2;
          if (vtx.vi === 0) breakpoints[vtx.part].push({ event: eventId, seg: 0, t: 0 });
          else if (vtx.vi === part.points.length - 1) breakpoints[vtx.part].push({ event: eventId, seg: lastSegIdx, t: 1 });
          else breakpoints[vtx.part].push({ event: eventId, seg: vtx.vi, t: 0 });
          tTouchesSplit++;
        }
      }
    }
  }

  // Node assignment (deterministic first-seen over sorted parts) + edges.
  const nodes = [];
  const nodeIndexOfEvent = new Array(events.length).fill(-1);
  const edges = [];

  function sortedBreakpoints(pi) {
    const list = breakpoints[pi].slice();
    list.sort((a, b) => (a.seg - b.seg) || (a.t - b.t));
    const out = [];
    const seen = new Set();
    for (const bp of list) {
      const key = `${bp.event}|${bp.seg}|${bp.t}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(bp);
    }
    return out;
  }
  function assignNode(eventId, width) {
    if (nodeIndexOfEvent[eventId] >= 0) return nodeIndexOfEvent[eventId];
    const c = events[eventId].coord;
    const idx = nodes.length;
    nodes.push([c[0], c[1], width >= 14 ? 2 : 1]);
    nodeIndexOfEvent[eventId] = idx;
    return idx;
  }
  function pointsBetween(part, bpA, bpB, aIdx, bIdx) {
    const pts = [[nodes[aIdx][0], nodes[aIdx][1]]];
    if (bpA.seg !== bpB.seg) {
      for (let v = bpA.seg + 1; v <= bpB.seg; v++) {
        pts.push([part.points[v][0], part.points[v][1]]);
      }
    }
    pts.push([nodes[bIdx][0], nodes[bIdx][1]]);
    const out = [];
    for (const p of pts) {
      if (!out.length || out[out.length - 1][0] !== p[0] || out[out.length - 1][1] !== p[1]) out.push(p);
    }
    return out;
  }

  for (let pi = 0; pi < parts.length; pi++) {
    const part = parts[pi];
    const bps = sortedBreakpoints(pi);
    for (const bp of bps) assignNode(bp.event, part.width);
    for (let k = 0; k + 1 < bps.length; k++) {
      const bpA = bps[k], bpB = bps[k + 1];
      const a = nodeIndexOfEvent[bpA.event];
      const b = nodeIndexOfEvent[bpB.event];
      // Same-event consecutive breakpoints (cluster spread along one part)
      // emit no edge, except a single-node closed ring whose one a==b edge
      // carries the whole ring.
      if (a === b && !(part.closed && bps.length === 2)) continue;
      const points = pointsBetween(part, bpA, bpB, a, b);
      if (points.length < 2) continue;
      if (polylineLength(points) < 0.01) continue;
      edges.push({
        points, width: part.width, type: part.type, a, b,
        osm_id: part.osm_id, oneway: part.oneway, brunnel: part.brunnel, closed: part.closed,
      });
    }
  }

  // Graph statistics over emitted nodes/edges.
  const degree = new Array(nodes.length).fill(0);
  const compDSU = makeDSU(nodes.length);
  let selfLoops = 0;
  let onewayEdges = 0;
  let bridgeEdges = 0;
  for (const e of edges) {
    degree[e.a]++;
    degree[e.b]++;
    if (e.a === e.b) selfLoops++;
    else compDSU.union(e.a, e.b);
    if (e.oneway !== 0) onewayEdges++;
    if (e.brunnel === 'bridge') bridgeEdges++;
  }
  const compSizes = new Map();
  for (let i = 0; i < nodes.length; i++) {
    const root = compDSU.find(i);
    compSizes.set(root, (compSizes.get(root) || 0) + 1);
  }
  let largestComponentNodes = 0;
  for (const size of compSizes.values()) if (size > largestComponentNodes) largestComponentNodes = size;
  let degree0Nodes = 0;
  for (const d of degree) if (d === 0) degree0Nodes++;

  const stats = {
    nodes: nodes.length,
    edges: edges.length,
    components: compSizes.size,
    largestComponentNodes,
    degree0Nodes,
    selfLoops,
    onewayEdges,
    roadFeatures,
    drivableFeatures,
    tunnelFeaturesDropped,
    tunnelDrivablePartsDropped,
    bridgeFeatures,
    bridgeEdges,
    layerNegKeptFeatures,
    closedParts,
    sameLayerCrossingsSplit,
    gradeSeparatedCrossingsNotSplit,
    tTouchesSplit,
  };
  return { nodes, edges, stats };
}

function pointInRing(x, z, ring) {
  if (!Array.isArray(ring) || ring.length < 3) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], zi = ring[i][1];
    const xj = ring[j][0], zj = ring[j][1];
    if (!Number.isFinite(xi) || !Number.isFinite(zi) || !Number.isFinite(xj) || !Number.isFinite(zj)) continue;
    const bd = distToSegment(x, z, xi, zi, xj, zj);
    if (bd.d < 1e-9) return true;
    if ((zi > z) !== (zj > z)) {
      const xAt = (xj - xi) * (z - zi) / (zj - zi) + xi;
      if (x < xAt) inside = !inside;
    }
  }
  return inside;
}
function inAnyWater(x, z, waterPolys) {
  for (const ring of waterPolys) if (pointInRing(x, z, ring)) return true;
  return false;
}

function largestComponentSet(graphNodes, graphEdges) {
  const dsu = makeDSU(graphNodes.length);
  for (const e of graphEdges) {
    if (Number.isInteger(e.a) && Number.isInteger(e.b) && e.a !== e.b &&
        e.a >= 0 && e.b >= 0 && e.a < graphNodes.length && e.b < graphNodes.length) dsu.union(e.a, e.b);
  }
  const sizes = new Map();
  for (let i = 0; i < graphNodes.length; i++) {
    const r = dsu.find(i);
    sizes.set(r, (sizes.get(r) || 0) + 1);
  }
  let bestRoot = -1, bestSize = -1;
  for (let i = 0; i < graphNodes.length; i++) {
    const r = dsu.find(i);
    const size = sizes.get(r);
    if (size > bestSize) { bestSize = size; bestRoot = r; }
  }
  const set = new Set();
  if (bestRoot >= 0) for (let i = 0; i < graphNodes.length; i++) if (dsu.find(i) === bestRoot) set.add(i);
  return set;
}

function pickSpawn(graph, world) {
  if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) return null;
  const w = world && typeof world === 'object' ? world : {};
  const bounds = w.bounds && typeof w.bounds === 'object' ? w.bounds : null;
  const waterPolys = Array.isArray(w.waterPolys) ? w.waterPolys : [];
  const centre = Array.isArray(w.centre) && w.centre.length >= 2 && Number.isFinite(Number(w.centre[0])) && Number.isFinite(Number(w.centre[1]))
    ? [Number(w.centre[0]), Number(w.centre[1])] : [0, 0];
  const largest = largestComponentSet(graph.nodes, graph.edges);

  let best = null;
  for (let idx = 0; idx < graph.edges.length; idx++) {
    const e = graph.edges[idx];
    if (!e || !Array.isArray(e.points) || e.points.length < 2) continue;
    if (e.closed) continue;
    if (e.brunnel === 'bridge' || e.brunnel === 'tunnel') continue;
    if (!largest.has(e.a) || !largest.has(e.b)) continue;
    const length = polylineLength(e.points);
    if (!(length >= 60)) continue;
    const first = e.points[0], last = e.points[e.points.length - 1];
    const chord = Math.hypot(last[0] - first[0], last[1] - first[1]);
    const straightness = chord / length;
    if (!(straightness >= 0.98)) continue;
    if (bounds && Number.isFinite(bounds.minX) && Number.isFinite(bounds.maxX) && Number.isFinite(bounds.minZ) && Number.isFinite(bounds.maxZ)) {
      let out = false;
      for (const p of e.points) {
        if (p[0] < bounds.minX || p[0] > bounds.maxX || p[1] < bounds.minZ || p[1] > bounds.maxZ) { out = true; break; }
      }
      if (out) continue;
    }
    // Arc-length midpoint + containing sub-segment direction.
    const target = length / 2;
    let acc = 0, mid = null, segDir = null;
    for (let i = 0; i + 1 < e.points.length; i++) {
      const p0 = e.points[i], p1 = e.points[i + 1];
      const segLen = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      if (segLen === 0) continue;
      if (acc + segLen >= target) {
        const t = segLen === 0 ? 0 : (target - acc) / segLen;
        mid = [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t];
        segDir = [p1[0] - p0[0], p1[1] - p0[1]];
        break;
      }
      acc += segLen;
    }
    if (!mid) continue;
    const distCentreM = Math.hypot(mid[0] - centre[0], mid[1] - centre[1]);
    if (!(distCentreM <= 600)) continue;
    let wet = inAnyWater(mid[0], mid[1], waterPolys);
    if (!wet) {
      for (const p of e.points) if (inAnyWater(p[0], p[1], waterPolys)) { wet = true; break; }
    }
    if (wet) continue;
    const yaw = r6(Math.atan2(segDir[0], segDir[1]));
    const cand = {
      osm_id: Number.isFinite(Number(e.osm_id)) ? Number(e.osm_id) : null,
      position: [r2(mid[0]), r2(mid[1])],
      yaw,
      road: idx,
      lengthM: r2(length),
      straightness: r6(straightness),
      distCentreM: r2(distCentreM),
      _score: length * straightness,
    };
    if (!best) { best = cand; continue; }
    let better = false;
    if (cand._score > best._score) better = true;
    else if (cand._score === best._score) {
      if (cand.distCentreM < best.distCentreM) better = true;
      else if (cand.distCentreM === best.distCentreM) {
        const co = cand.osm_id === null ? Infinity : cand.osm_id;
        const bo = best.osm_id === null ? Infinity : best.osm_id;
        if (co < bo) better = true;
        else if (co === bo && cand.road < best.road) better = true;
      }
    }
    if (better) best = cand;
  }
  if (!best) return null;
  const { _score, ...spawn } = best;
  return spawn;
}

// ---- buildings stage (Phase 17): footprints -> stride-7 fillers ----

// Absolute shoelace area of an open ring (game metres squared).
function ringArea(ring) {
  if (!Array.isArray(ring) || ring.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum) / 2;
}

// Project one pin ring (lon/lat) to game metres with the locked shared
// transform, dropping the closing duplicate. Non-finite vertices reject the
// whole ring (never a partially projected footprint). No rounding here:
// rounding is a writer concern, applied only at emission.
function projectRing(ring, origin) {
  if (!Array.isArray(ring)) return [];
  const pts = [];
  for (const c of ring) {
    if (!Array.isArray(c) || c.length < 2 || !Number.isFinite(Number(c[0])) || !Number.isFinite(Number(c[1]))) return [];
    const g = toGame(Number(c[0]), Number(c[1]), origin);
    const p = [g[0], g[1]];
    const last = pts[pts.length - 1];
    if (last && last[0] === p[0] && last[1] === p[1]) continue;
    pts.push(p);
  }
  if (pts.length > 1) {
    const first = pts[0], last = pts[pts.length - 1];
    if (first[0] === last[0] && first[1] === last[1]) pts.pop();
  }
  return pts;
}

// Corner ring (CCW) of an emitted OBB rect: yaw is the Three.js Y-rotation
// that maps box local +X to the OBB u axis, so u = (cos yaw, -sin yaw).
function rectRing(r) {
  const ux = Math.cos(r.yaw), uz = -Math.sin(r.yaw);
  const vx = -uz, vz = ux;
  const hw = r.w / 2, hd = r.d / 2;
  return [
    [r.x - hw * ux - hd * vx, r.z - hw * uz - hd * vz],
    [r.x + hw * ux - hd * vx, r.z + hw * uz - hd * vz],
    [r.x + hw * ux + hd * vx, r.z + hw * uz + hd * vz],
    [r.x - hw * ux + hd * vx, r.z - hw * uz + hd * vz],
  ];
}

// Footprints -> stride-7 filler rows plus the additive report object.
// Every feature property is read by name only (kind/osm_id; height tags go
// through the shared resolver) - feature objects are never spread, so
// externally sourced tags cannot pollute prototypes. One height per building
// (the single resolver, floored at 3 m), one seed per decomposed rect
// (fnv1a32 of `${osm_id}:${rectIndex}`; the rect index is global per building
// across polygon parts). The per-building decomposition cap is threaded
// across polygon parts (largest part first), so one building never produces
// more than `cap` decomposed rects; clearance may then split a rect into
// pieces (each carries its source rect's seed). Rows are emitted sorted by
// (osm_id, polygonIndex, rectIndex).
function buildBuildings(features, graph, origin, opts = {}) {
  let featureList = features;
  if (featureList && !Array.isArray(featureList) && Array.isArray(featureList.features)) {
    featureList = featureList.features;
  }
  if (!Array.isArray(featureList)) throw new TypeError('buildBuildings: features must be an array');
  if (!graph || !Array.isArray(graph.edges)) throw new TypeError('buildBuildings: graph.edges must be an array');
  const o = opts && typeof opts === 'object' ? opts : {};
  const cap = Number.isInteger(o.cap) && o.cap > 0 ? o.cap : 8;
  const margin = Number.isFinite(o.margin) ? o.margin : 0.6;
  const cell = Number.isFinite(o.cell) && o.cell > 0 ? o.cell : 0.5;

  const buildings = {
    footprints: 0,
    rects: 0,
    coveragePct: 0,
    overfillPct: 0,
    lowCoverage: 0,
    holesExcluded: 0,
    clippedRects: 0,
    droppedRects: 0,
    multiPolygons: 0,
    capDroppedParts: 0,
    guardTripped: 0,
    // Overfill rule accounting (17-01 must-have): a rect over 0.15 is excused
    // only when its decompose call reached the per-building cap.
    overfillViolations: 0,
    overfillExcused: 0,
    // Adversarial-input caps (T-17-01), recorded never silent.
    hullCapped: 0,
    overfillDropped: 0,
    coverageSkipped: 0,
    clearance: {
      marginM: margin,
      // Distinct bridge edges near any rect (union of clearancePieces'
      // exempt edge ids), never a per-rect sum (WR-03).
      bridgesExemptEdges: 0,
      violatingRects: 0,
      // area+fraction+cap === droppedPieces by construction: 'area' is the
      // sum of every non-cap, non-fraction discard (clip-time area drops,
      // post-shrink recheck drops and iteration-exhausted drops), 'fraction'
      // is the retired <25% rule held at 0 for shape compatibility, 'cap' is
      // the piece-cap drops.
      droppedPieces: 0,
      droppedByCause: { area: 0, fraction: 0, cap: 0 },
      keptPieces: 0,
      byRoadType: {},
    },
  };
  const roadTypes = new Set();
  for (const e of graph.edges) if (e && typeof e.type === 'string') roadTypes.add(e.type);
  for (const t of Array.from(roadTypes).sort()) buildings.clearance.byRoadType[t] = { violatingRects: 0, droppedPieces: 0 };

  const rowEntries = [];
  let footprintAreaTotal = 0;
  let coveredAreaTotal = 0;
  let rectAreaTotal = 0;
  let rectCoveredTotal = 0;
  let guardTripped = 0;
  // Distinct bridge edges near any rect (WR-03: the plan counts once per edge,
  // never once per rect).
  const bridgeExemptEdgeIds = new Set();
  // Shared coverage-raster work budget: a whole run is bounded, not just one
  // call (T-17-01). The active pin spends ~4.8e7 of it.
  const coverageStats = { remaining: COVERAGE_WORK_BUDGET, capped: 0 };

  for (const feature of featureList) {
    if (!feature || typeof feature !== 'object') continue;
    const props = feature.properties && typeof feature.properties === 'object' ? feature.properties : {};
    if (props.kind !== 'building') continue;
    buildings.footprints++;
    const osmId = numOr(props.osm_id, 0);
    const repaired = repairBuilding(feature);
    if (!repaired || !repaired.feature) continue;
    const geom = repaired.feature.geometry;
    if (!geom || !Array.isArray(geom.coordinates)) continue;
    const rawParts = geom.type === 'MultiPolygon' ? geom.coordinates : [geom.coordinates];
    if (geom.type === 'MultiPolygon') buildings.multiPolygons++;
    // One resolved height per building; the 3 m box floor keeps the 5 m
    // fallback readable as a box (clamp already floors at 3).
    const height = Math.max(3, resolveHeight(props).render_height);

    const parts = [];
    for (let pi = 0; pi < rawParts.length; pi++) {
      const polygon = rawParts[pi];
      if (!Array.isArray(polygon) || !polygon.length) continue;
      const outer = projectRing(polygon[0], origin);
      if (outer.length < 3) continue;
      const holes = [];
      for (let hi = 1; hi < polygon.length; hi++) {
        const hole = projectRing(polygon[hi], origin);
        if (hole.length >= 3) holes.push(hole);
      }
      buildings.holesExcluded += holes.length;
      let area = ringArea(outer);
      for (const h of holes) area -= ringArea(h);
      parts.push({ polygonIndex: pi, outer, holes, area: Math.max(0, area), pieces: [] });
    }
    parts.sort((a, b) => b.area - a.area);

    // Decompose with the per-building cap threaded across parts.
    let remaining = cap;
    let rectIndex = 0;
    const rects = [];
    for (const part of parts) {
      if (remaining <= 0) { buildings.capDroppedParts++; continue; }
      const dec = decomposeFootprint(part.outer, part.holes, { cap: remaining });
      guardTripped += dec.guardTripped;
      buildings.hullCapped += dec.hullCapped;
      buildings.overfillDropped += dec.overfillDropped;
      for (const r of dec.rects) {
        const rectArea = r.w * r.d;
        const rectCovered = Number.isFinite(r.covered) ? r.covered : 0;
        rectAreaTotal += rectArea;
        rectCoveredTotal += rectCovered;
        // Per-rect overfill rule (17-01 must-have): over 0.15 is excused only
        // by the per-building cap, and a violation is counted, never hidden
        // behind the area-weighted aggregate.
        const overfill = rectArea > 0 ? (rectArea - rectCovered) / rectArea : 1;
        if (overfill > 0.15) {
          if (dec.capReached) buildings.overfillExcused++;
          else buildings.overfillViolations++;
        }
        rects.push({ part, rectIndex: rectIndex++, x: r.x, z: r.z, w: r.w, d: r.d, yaw: r.yaw });
      }
      remaining -= dec.rects.length;
    }

    // Clearance per decomposed rect against the road graph (bridges exempt
    // inside the shared checker), then stride-7 emission.
    for (const r of rects) {
      const cl = clearancePieces(rectRing(r), graph.edges, { margin });
      if (cl.violatingRects > 0) buildings.clippedRects++;
      buildings.clearance.violatingRects += cl.violatingRects;
      if (cl.pieces.length === 0) buildings.droppedRects++;
      buildings.clearance.droppedPieces += cl.dropped;
      buildings.clearance.droppedByCause.area += cl.droppedByCause.area + cl.droppedByCause.recheck + cl.droppedByCause.iteration;
      buildings.clearance.droppedByCause.fraction += cl.droppedByCause.fraction;
      buildings.clearance.droppedByCause.cap += cl.droppedByCause.cap;
      for (const id of cl.bridgesExemptEdgeIds) bridgeExemptEdgeIds.add(id);
      buildings.clearance.keptPieces += cl.pieces.length;
      for (const type of Object.keys(cl.byRoadType)) {
        const stat = cl.byRoadType[type];
        if (!buildings.clearance.byRoadType[type]) buildings.clearance.byRoadType[type] = { violatingRects: 0, droppedPieces: 0 };
        buildings.clearance.byRoadType[type].violatingRects += stat.violatingRects;
        buildings.clearance.byRoadType[type].droppedPieces += stat.droppedPieces;
      }
      for (const p of cl.pieces) {
        // Every emitted float is finite-checked before rounding (T-17-05).
        if (!Number.isFinite(p.x) || !Number.isFinite(p.z) || !Number.isFinite(p.w) ||
            !Number.isFinite(p.d) || !Number.isFinite(p.yaw)) continue;
        r.part.pieces.push(p);
        rowEntries.push({
          osm_id: osmId,
          polygonIndex: r.part.polygonIndex,
          rectIndex: r.rectIndex,
          row: [r2(p.x), r2(p.z), r6(p.yaw), r2(p.w), r2(p.d), r2(height), fnv1a32(`${osmId}:${r.rectIndex}`)],
        });
      }
    }

    // Post-clearance union coverage on a 0.5 m grid per polygon part; the
    // aggregate is area-weighted (a union per footprint bbox, never a sum of
    // per-rect intersections, so overlapping pieces cannot double-count).
    let buildingArea = 0;
    let buildingCovered = 0;
    for (const part of parts) {
      buildingArea += part.area;
      if (part.area > 0) buildingCovered += unionCoverageGrid(part.pieces, part.outer, part.holes, cell, coverageStats) * part.area;
    }
    footprintAreaTotal += buildingArea;
    coveredAreaTotal += buildingCovered;
    if (buildingArea > 0 && (buildingCovered / buildingArea) * 100 < 85) buildings.lowCoverage++;
  }

  rowEntries.sort((a, b) => (a.osm_id - b.osm_id) || (a.polygonIndex - b.polygonIndex) || (a.rectIndex - b.rectIndex));
  const rows = [];
  for (const entry of rowEntries) for (const v of entry.row) rows.push(v);

  buildings.rects = rowEntries.length;
  buildings.coveragePct = footprintAreaTotal > 0 ? Math.round(10000 * coveredAreaTotal / footprintAreaTotal) / 100 : 0;
  buildings.overfillPct = rectAreaTotal > 0 ? Math.round(10000 * (rectAreaTotal - rectCoveredTotal) / rectAreaTotal) / 100 : 0;
  buildings.guardTripped = guardTripped;
  buildings.coverageSkipped = coverageStats.capped;
  buildings.clearance.bridgesExemptEdges = bridgeExemptEdgeIds.size;
  return { rows, buildings, guardTripped };
}

// ---- generate-world verb ----

const USAGE = `usage: generate-world --from-pin --out <dir> | generate-world --center <lat,lon> --bbox <WxH> --out <dir>
Features and water always come from the active pin; --from-pin takes origin and bbox defaults from the pin manifest, while explicit --center/--bbox override them (both required without --from-pin).
Canonical deploy: node toolkit/index.js deploy mods/ampang builds/putrajaya_test --map putrajaya_test
mods/putrajaya_test is a tree source, not a standalone modDir.
Exit codes (via emitResult): 0 ok, 1 operation failure, 2 harness error.`;

function fail(stage, error, extra) {
  return { ok: false, verb: 'generate-world', stage, error, ...(extra || {}) };
}
function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}
function insideRepo(absPath) {
  let base = REPO;
  try { base = fs.realpathSync(REPO); } catch { /* keep lexical base */ }
  let target = path.resolve(absPath);
  try { target = fs.realpathSync(absPath); } catch { /* not yet created: lexical */ }
  const rel = path.relative(base, target);
  return !(rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel));
}
function waterPolysFromFeatures(features, origin) {
  const polys = [];
  for (const feature of features) {
    if (!feature || typeof feature !== 'object') continue;
    const props = feature.properties && typeof feature.properties === 'object' ? feature.properties : {};
    if (props.kind !== 'water') continue;
    const geom = feature.geometry;
    if (!geom || typeof geom !== 'object' || !Array.isArray(geom.coordinates)) continue;
    let rings = [];
    if (geom.type === 'Polygon') rings = [geom.coordinates[0]];
    else if (geom.type === 'MultiPolygon') {
      for (const poly of geom.coordinates) if (Array.isArray(poly)) rings.push(poly[0]);
    }
    for (const ring of rings) {
      if (!Array.isArray(ring)) continue;
      const pts = [];
      for (const c of ring) {
        if (!Array.isArray(c) || c.length < 2 || !Number.isFinite(Number(c[0])) || !Number.isFinite(Number(c[1]))) continue;
        const g = toGame(Number(c[0]), Number(c[1]), origin);
        pts.push([r2(g[0]), r2(g[1])]);
      }
      if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
      if (pts.length >= 3) polys.push(pts);
    }
  }
  return polys;
}

async function generateWorld(flags, pos) {
  void pos;
  const f = flags && typeof flags === 'object' ? flags : {};
  const fromPin = f['from-pin'] === true;

  const outRaw = typeof f.out === 'string' && f.out ? f.out : null;
  if (!outRaw) return fail('args', 'generate-world requires --out <dir>');

  let center = null;
  if (f.center !== undefined) {
    if (typeof f.center !== 'string') return fail('args', '--center requires a <lat,lon> value');
    const parts = f.center.split(',');
    const lat = parts.length === 2 ? Number(parts[0].trim()) : NaN;
    const lon = parts.length === 2 ? Number(parts[1].trim()) : NaN;
    if (parts.length !== 2 || !Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      return fail('args', `invalid --center: ${f.center} (expected <lat,lon>)`);
    }
    center = { lat, lon };
  }
  let bboxW = null;
  let bboxH = null;
  if (f.bbox !== undefined) {
    const m = typeof f.bbox === 'string' ? /^(\d+)x(\d+)$/.exec(f.bbox) : null;
    if (!m) return fail('args', `invalid --bbox: ${f.bbox} (expected <WxH> metres)`);
    bboxW = Number(m[1]);
    bboxH = Number(m[2]);
    if (!(bboxW > 0) || !(bboxH > 0)) return fail('args', `invalid --bbox: ${f.bbox} (expected positive <WxH> metres)`);
  }
  if (!fromPin && (!center || bboxW === null)) {
    return fail('args', 'generate-world without --from-pin requires --center <lat,lon> and --bbox <WxH>');
  }

  const outAbs = path.resolve(outRaw);
  const name = path.basename(outAbs);
  if (!name || name === '.' || name === '..' || outAbs === path.resolve(REPO) || !insideRepo(outAbs)) {
    return fail('args', `--out must resolve inside the repo: ${outRaw}`);
  }
  const parentAbs = path.dirname(outAbs);
  const sidecarAbs = path.basename(parentAbs) === 'maps'
    ? path.join(path.dirname(parentAbs), 'generation-record.json')
    : path.join(parentAbs, 'generation-record.json');
  if (!insideRepo(sidecarAbs)) {
    return fail('args', `--out sidecar path must resolve inside the repo: ${outRaw}`);
  }

  // Feature source is the active pin by default, or an explicit contained
  // --pin source (extract root with active.json, or a pin dir with
  // manifest.json + features.geojson) resolved and containment-checked
  // before any pin read (T-17-09). --from-pin only switches origin/bbox
  // defaults to the pin manifest.
  let pinSource = null;
  if (f.pin !== undefined) {
    const pinRootAbs = path.resolve(String(f.pin));
    if (!insideRepo(pinRootAbs)) return fail('args', `--pin must resolve inside the repo: ${f.pin}`);
    if (fs.existsSync(path.join(pinRootAbs, 'active.json'))) {
      pinSource = path.join(pinRootAbs, 'active.json');
      if (!insideRepo(pinSource)) return fail('args', `--pin active.json must resolve inside the repo: ${f.pin}`);
    } else if (fs.existsSync(path.join(pinRootAbs, 'manifest.json')) && fs.existsSync(path.join(pinRootAbs, 'features.geojson'))) {
      pinSource = pinRootAbs;
    } else {
      return fail('args', '--pin must point at an extract root with active.json or a pin dir with manifest.json + features.geojson');
    }
  }
  let pin;
  let features;
  let clippedRoadFeatures;
  try {
    pin = pinSource ? loadActivePin(pinSource) : loadActivePin();
    const fc = JSON.parse(fs.readFileSync(path.join(pin.pinDirAbs, 'features.geojson'), 'utf8'));
    features = fc && typeof fc === 'object' && Array.isArray(fc.features) ? fc.features : fc;
    if (!Array.isArray(features) || features.length === 0 || features.length > 1000000) {
      return fail('pin', 'pin features.geojson shape sanity failed: features must be a non-empty array');
    }
    const census = pin.manifest && pin.manifest.counts ? pin.manifest.counts : null;
    const clipped = census && census.clippedAtBboxEdge ? Number(census.clippedAtBboxEdge.roads) : NaN;
    if (!Number.isFinite(clipped)) {
      return fail('pin', 'pin manifest census counts.clippedAtBboxEdge.roads missing');
    }
    clippedRoadFeatures = clipped;
    const mc = pin.manifest.center && typeof pin.manifest.center === 'object' ? pin.manifest.center : {};
    const mb = pin.manifest.bboxM && typeof pin.manifest.bboxM === 'object' ? pin.manifest.bboxM : {};
    const bb = pin.manifest.bbox && typeof pin.manifest.bbox === 'object' ? pin.manifest.bbox : {};
    if (!Number.isFinite(Number(mc.lat)) || !Number.isFinite(Number(mc.lon)) ||
        !Number.isFinite(Number(mb.w)) || !Number.isFinite(Number(mb.h)) ||
        !Number.isFinite(Number(bb.west)) || !Number.isFinite(Number(bb.south)) ||
        !Number.isFinite(Number(bb.east)) || !Number.isFinite(Number(bb.north))) {
      return fail('pin', 'pin manifest center/bboxM/bbox missing or non-finite');
    }
  } catch (e) {
    return fail('pin', String(e && e.message ? e.message : e));
  }
  const manifest = pin.manifest;
  const effectiveCenter = center || { lat: Number(manifest.center.lat), lon: Number(manifest.center.lon) };
  const effectiveW = bboxW !== null ? bboxW : Number(manifest.bboxM.w);
  const effectiveH = bboxH !== null ? bboxH : Number(manifest.bboxM.h);
  if (!(effectiveW > 0) || !(effectiveH > 0)) return fail('pin', 'effective bbox dimensions must be positive');
  let origin;
  try {
    origin = center ? { lat0: center.lat, lon0: center.lon } : originOfManifest(manifest);
  } catch (e) {
    return fail('pin', String(e && e.message ? e.message : e));
  }

  let graph;
  try {
    graph = buildGraph(features, origin);
  } catch (e) {
    return fail('graph', String(e && e.message ? e.message : e));
  }
  const stats = graph.stats;
  if (!(stats.roadFeatures >= 1) || !(stats.drivableFeatures >= 1) || !(stats.nodes > 0) || !(stats.edges > 0)) {
    return fail('graph', `graph shape sanity failed: ${JSON.stringify({ roadFeatures: stats.roadFeatures, drivableFeatures: stats.drivableFeatures, nodes: stats.nodes, edges: stats.edges })}`);
  }

  const W = effectiveW;
  const H = effectiveH;
  const span = Math.max(W, H);
  const worldBounds = { minX: -W / 2, maxX: W / 2, minZ: -H / 2, maxZ: H / 2 };
  const textureBounds = { minX: -span / 2, maxX: span / 2, minZ: -span / 2, maxZ: span / 2 };
  const waterPolys = waterPolysFromFeatures(features, origin);
  const picked = pickSpawn(graph, { bounds: worldBounds, waterPolys, centre: [0, 0] });
  if (!picked) return fail('spawn', 'spawn pick returned no candidate');

  const map = {
    version: 1,
    name,
    scale: 4,
    image: [W / 4, H / 4],
    bounds: worldBounds,
    texture: {
      url: 'landuse.png',
      bounds: textureBounds,
      size: 2048,
      roadRange: 24,
      landRange: 48,
    },
    minimap: { url: 'minimap.png', bounds: { minX: worldBounds.minX, maxX: worldBounds.maxX, minZ: worldBounds.minZ, maxZ: worldBounds.maxZ } },
    groundY: -5.4,
    waterY: -7.2,
    spawn: { position: picked.position, yaw: picked.yaw, road: picked.road },
    downtown: [0, 0],
    nodes: graph.nodes,
    roads: graph.edges.map((e) => ({ points: e.points, width: e.width, type: e.type, a: e.a, b: e.b })),
    buildings: [],
    towers: [],
    fillers: [],
    highways: [],
    bridges: [],
    seawalls: [],
    guardrails: [],
    lamps: [],
    props: [],
    wires: [],
    signs: [],
    screens: [],
    landmarks: { assets: [], placements: [] },
  };

  // Visual-only overlay (RESULT-07): opt-in --wires fills the engine wire
  // layer from the same drivable edges the roads[] array carries. Placed
  // before mapSchema.parse so the emitted rows are validated by the schema.
  if (f.wires === true) map.wires = buildWires(graph.edges);

  let mapSchema;
  // Buildings stage: stride-7 fillers from the pin's building footprints
  // (map.buildings, the stride-5 kit path, is deliberately left empty).
  let buildingsStage;
  try {
    buildingsStage = buildBuildings(features, graph, origin);
  } catch (e) {
    return fail('buildings', String(e && e.message ? e.message : e));
  }
  map.fillers = buildingsStage.rows;
  try {
    mapSchema = require('../../tools/schemas/map-schema.js').mapSchema;
    mapSchema.parse(map);
  } catch (e) {
    return fail('schema', String(e && e.message ? e.message : e));
  }

  let splice;
  try {
    const pw = require('../../tools/patch-worlds.js');
    const entryAbs = path.join(REPO, pw.BUNDLE);
    const bytes = fs.readFileSync(entryAbs);
    const text = bytes.toString('utf8');
    splice = {
      entry: pw.BUNDLE,
      patched: text.includes(pw.MARK),
      sha256: sha256Hex(bytes),
    };
  } catch (e) {
    return fail('pin', `splice entry read failed: ${String(e && e.message ? e.message : e)}`);
  }

  const bridgeRoads = [];
  for (let i = 0; i < graph.edges.length; i++) {
    if (graph.edges[i].brunnel === 'bridge') bridgeRoads.push(i);
  }

  const tmpAbs = path.join(parentAbs, `.${name}.tmp-${process.pid}`);
  const sidecarTmpAbs = `${sidecarAbs}.tmp-${process.pid}`;
  let backupAbs = null;
  try {
    fs.mkdirSync(parentAbs, { recursive: true });
    fs.rmSync(tmpAbs, { recursive: true, force: true });
    fs.mkdirSync(tmpAbs, { recursive: true });
    fs.writeFileSync(path.join(tmpAbs, 'map.json'), JSON.stringify(map, null, 2) + '\n', 'utf8');
    const render = require('../../tools/generate-minimap.js').render;
    const origLog = console.log;
    try {
      console.log = () => {};
      await render(map, tmpAbs, {
        waterPolys,
        park: null,
        landmarkAprons: false,
        bridgeRoads,
        junctionDiscs: true,
        // Road-edge quality: rasterise 2x, downsample by class priority. The
        // default (1) is byte-stable for Ampang; only this creation world opts in.
        supersample: 2,
      });
    } finally {
      console.log = origLog;
    }
    const outputsSha256 = {
      'map.json': sha256Hex(fs.readFileSync(path.join(tmpAbs, 'map.json'))),
      'landuse.png': sha256Hex(fs.readFileSync(path.join(tmpAbs, 'landuse.png'))),
      'minimap.png': sha256Hex(fs.readFileSync(path.join(tmpAbs, 'minimap.png'))),
    };
    const sidecar = {
      pin: {
        activeJsonPath: pin.activeJsonPath,
        pinDir: pin.pinDir,
        source: typeof manifest.source === 'string' ? manifest.source : null,
        centre: { lat: Number(manifest.center.lat), lon: Number(manifest.center.lon) },
        bbox: {
          west: Number(manifest.bbox.west),
          south: Number(manifest.bbox.south),
          east: Number(manifest.bbox.east),
          north: Number(manifest.bbox.north),
        },
        bboxM: { w: Number(manifest.bboxM.w), h: Number(manifest.bboxM.h) },
        origin: { lat0: originOfManifest(manifest).lat0, lon0: originOfManifest(manifest).lon0 },
      },
      params: {
        center: { lat: effectiveCenter.lat, lon: effectiveCenter.lon },
        bboxW: effectiveW,
        bboxH: effectiveH,
        out: relPosix(outAbs),
        name,
      },
      counts: {
        roadFeatures: stats.roadFeatures,
        drivableFeatures: stats.drivableFeatures,
        tunnelFeaturesDropped: stats.tunnelFeaturesDropped,
        tunnelDrivablePartsDropped: stats.tunnelDrivablePartsDropped,
        bridgeFeatures: stats.bridgeFeatures,
        bridgeEdges: stats.bridgeEdges,
        clippedRoadFeatures,
        layerNegKeptFeatures: stats.layerNegKeptFeatures,
        closedParts: stats.closedParts,
        sameLayerCrossingsSplit: stats.sameLayerCrossingsSplit,
        gradeSeparatedCrossingsNotSplit: stats.gradeSeparatedCrossingsNotSplit,
      },
      graph: {
        nodes: stats.nodes,
        edges: stats.edges,
        components: stats.components,
        largestComponentNodes: stats.largestComponentNodes,
        degree0Nodes: stats.degree0Nodes,
        selfLoops: stats.selfLoops,
        onewayEdges: stats.onewayEdges,
      },
      spawn: {
        osm_id: picked.osm_id,
        position: picked.position,
        yaw: picked.yaw,
        road: picked.road,
        lengthM: picked.lengthM,
        straightness: picked.straightness,
        distCentreM: picked.distCentreM,
      },
      // Additive Phase 17 report (existing keys above keep their names and
      // order; the stride-7 filler emission lives in outputsSha256['map.json']).
      buildings: buildingsStage.buildings,
      outputsSha256,
      splice,
      still: { file: 'title/putrajaya_test-still.webp', source: null },
    };
    fs.mkdirSync(path.dirname(sidecarAbs), { recursive: true });
    fs.writeFileSync(sidecarTmpAbs, JSON.stringify(sidecar, null, 2) + '\n', 'utf8');

    if (fs.existsSync(outAbs)) {
      backupAbs = `${outAbs}.old-${process.pid}`;
      fs.rmSync(backupAbs, { recursive: true, force: true });
      fs.renameSync(outAbs, backupAbs);
    }
    try {
      fs.renameSync(tmpAbs, outAbs);
    } catch (e) {
      if (backupAbs && fs.existsSync(backupAbs) && !fs.existsSync(outAbs)) {
        try { fs.renameSync(backupAbs, outAbs); backupAbs = null; } catch { /* keep backup path in error */ }
      }
      throw e;
    }
    fs.renameSync(sidecarTmpAbs, sidecarAbs);
    if (backupAbs) {
      fs.rmSync(backupAbs, { recursive: true, force: true });
      backupAbs = null;
    }
    return {
      ok: true,
      verb: 'generate-world',
      out: relPosix(outAbs),
      name,
      sidecar: relPosix(sidecarAbs),
      counts: sidecar.counts,
      graph: sidecar.graph,
      spawn: sidecar.spawn,
      outputsSha256,
    };
  } catch (e) {
    return fail('write', String(e && e.message ? e.message : e));
  } finally {
    try { fs.rmSync(tmpAbs, { recursive: true, force: true }); } catch { /* best effort */ }
    try { if (fs.existsSync(sidecarTmpAbs)) fs.unlinkSync(sidecarTmpAbs); } catch { /* best effort */ }
    if (backupAbs && fs.existsSync(backupAbs) && !fs.existsSync(outAbs)) {
      try { fs.renameSync(backupAbs, outAbs); } catch { /* best effort */ }
    }
  }
}

module.exports = { SNAP_TOL, buildGraph, pickSpawn, buildBuildings, generateWorld, USAGE };
