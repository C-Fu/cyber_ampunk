// Pure drive-route helpers for the Phase 18 bridge/roundabout drive proof:
// target finders, directed routing and span/progress metrics over the
// buildGraph road graph. No fs, no browser, no clock: every function is a pure
// function of (graph, spawn, samples), so each marker can be proven able to
// fail in tools/check-drive-route.js without burning a CDP run.
//
// Graph shape (toolkit/lib/generate-world.js buildGraph):
//   nodes: [[x, z, type], ...]
//   edges: [{ points: [[x,z],...], width, type, a, b, osm_id, oneway, brunnel, closed }]
// `oneway` is ALREADY the travel direction: buildGraph reverses the points of a
// oneway=-1 way, so the stored a -> b orientation is the legal direction for
// both oneway=1 and oneway=-1; oneway=0 is two-way. routeTo never traverses
// b -> a on a one-way edge.

// ---------------------------------------------------------------- primitives --

function distToSegment(px, pz, x0, z0, x1, z1) {
  const dx = x1 - x0, dz = z1 - z0;
  const l2 = dx * dx + dz * dz;
  if (l2 === 0) return { d: Math.hypot(px - x0, pz - z0), t: 0 };
  const t = Math.max(0, Math.min(1, ((px - x0) * dx + (pz - z0) * dz) / l2));
  return { d: Math.hypot(px - (x0 + t * dx), pz - (z0 + t * dz)), t };
}

function polylineLength(points) {
  let len = 0;
  if (!Array.isArray(points)) return 0;
  for (let i = 0; i + 1 < points.length; i++) {
    len += Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
  }
  return len;
}

// Arc midpoint of a polyline (the point at half the arc length).
function arcMidpoint(points) {
  const total = polylineLength(points);
  const target = total / 2;
  let acc = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const p0 = points[i], p1 = points[i + 1];
    const segLen = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    if (segLen === 0) continue;
    if (acc + segLen >= target) {
      const f = (target - acc) / segLen;
      return [p0[0] + (p1[0] - p0[0]) * f, p0[1] + (p1[1] - p0[1]) * f];
    }
    acc += segLen;
  }
  return points.length ? [points[points.length - 1][0], points[points.length - 1][1]] : [0, 0];
}

// Project a point onto a polyline: t is the arc-length fraction 0..1.
function projectOnPolyline(point, points) {
  if (!Array.isArray(point) || !Array.isArray(points) || points.length < 2) return { t: 0, distance: Infinity };
  const total = polylineLength(points);
  let acc = 0;
  let best = { t: 0, distance: Infinity };
  for (let i = 0; i + 1 < points.length; i++) {
    const p0 = points[i], p1 = points[i + 1];
    const segLen = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const { d, t } = distToSegment(point[0], point[1], p0[0], p0[1], p1[0], p1[1]);
    if (d < best.distance) best = { t: total > 0 ? (acc + t * segLen) / total : 0, distance: d };
    acc += segLen;
  }
  return best;
}

function validSpawn(spawn) {
  return Array.isArray(spawn) && Number.isFinite(spawn[0]) && Number.isFinite(spawn[1]);
}

// ------------------------------------------------------------ target finders --

// Nearest bridge edge (brunnel === 'bridge') by arc-midpoint distance to spawn.
// Identity is data (edge index, osm id, polyline, midpoint, distance), never a
// hard-coded osm id or coordinate.
function findBridgeTarget(graph, spawn) {
  const edges = graph && Array.isArray(graph.edges) ? graph.edges : [];
  if (!edges.length) return { kind: 'bridge', target: null, reason: 'graph has no edges' };
  if (!validSpawn(spawn)) return { kind: 'bridge', target: null, reason: 'spawn is not a finite [x,z] pair' };
  let best = null;
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if (!e || e.brunnel !== 'bridge' || !Array.isArray(e.points) || e.points.length < 2) continue;
    const midpoint = arcMidpoint(e.points);
    const distanceM = Math.hypot(midpoint[0] - spawn[0], midpoint[1] - spawn[1]);
    if (!best || distanceM < best.distanceM) {
      best = { kind: 'bridge', edgeIndex: i, osm_id: e.osm_id, points: e.points, midpoint, distanceM };
    }
  }
  return best || { kind: 'bridge', target: null, reason: 'no bridge edge in graph' };
}

// Ring geometry from a set of edge indexes: perimeter, centroid, mean radius
// and circularity (rmin/rmax over points sampled every <= 2 m along the ring).
function ringGeometry(edgeIndexes, edges) {
  const pts = [];
  const osm = new Set();
  let perimeterM = 0;
  for (const i of edgeIndexes) {
    const e = edges[i];
    if (!e || !Array.isArray(e.points) || e.points.length < 2) continue;
    perimeterM += polylineLength(e.points);
    if (e.osm_id !== undefined && e.osm_id !== null) osm.add(e.osm_id);
    for (let k = 0; k + 1 < e.points.length; k++) {
      const p0 = e.points[k], p1 = e.points[k + 1];
      const segLen = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      const steps = Math.max(1, Math.ceil(segLen / 2));
      for (let s = 0; s < steps; s++) {
        pts.push([p0[0] + (p1[0] - p0[0]) * (s / steps), p0[1] + (p1[1] - p0[1]) * (s / steps)]);
      }
    }
    pts.push([e.points[e.points.length - 1][0], e.points[e.points.length - 1][1]]);
  }
  if (!pts.length) return { centre: [0, 0], radiusM: 0, rmin: 0, rmax: 0, circularity: 0, perimeterM, osm_ids: [...osm].sort((a, b) => a - b) };
  let cx = 0, cz = 0;
  for (const p of pts) { cx += p[0]; cz += p[1]; }
  cx /= pts.length;
  cz /= pts.length;
  let rmin = Infinity, rmax = 0, rsum = 0;
  for (const p of pts) {
    const r = Math.hypot(p[0] - cx, p[1] - cz);
    rmin = Math.min(rmin, r);
    rmax = Math.max(rmax, r);
    rsum += r;
  }
  return {
    centre: [cx, cz],
    radiusM: rsum / pts.length,
    rmin,
    rmax,
    circularity: rmax > 0 ? rmin / rmax : 0,
    perimeterM,
    osm_ids: [...osm].sort((a, b) => a - b),
  };
}

const RING_MIN_PERIMETER_M = 30;
const RING_MAX_PERIMETER_M = 160;
const RING_MIN_CIRCULARITY = 0.6;

// Nearest closed ring: candidates are (a) closed self-loop edges and (b) cycles
// formed by an edge plus an alternative path between its endpoints (BFS on the
// graph without that edge). A candidate is a ring only when its perimeter is
// 30-160 m and rmin/rmax >= 0.6; candidates are deduped by the canonical sorted
// edge-index key and the nearest centroid wins.
function findRoundaboutRing(graph, spawn) {
  const edges = graph && Array.isArray(graph.edges) ? graph.edges : [];
  const nodeCount = graph && Array.isArray(graph.nodes) ? graph.nodes.length : 0;
  if (!edges.length) return { kind: 'roundabout', target: null, reason: 'graph has no edges' };
  if (!validSpawn(spawn)) return { kind: 'roundabout', target: null, reason: 'spawn is not a finite [x,z] pair' };

  const adj = Array.from({ length: nodeCount }, () => []);
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if (!e || !Array.isArray(e.points) || e.points.length < 2) continue;
    if (e.a >= 0 && e.a < nodeCount) adj[e.a].push(i);
    if (e.b >= 0 && e.b < nodeCount && e.b !== e.a) adj[e.b].push(i);
  }

  const candidates = new Map(); // canonical key -> sorted edge indexes
  const add = (idxs) => {
    const sorted = idxs.slice().sort((x, y) => x - y);
    const key = sorted.join(',');
    if (!candidates.has(key)) candidates.set(key, sorted);
  };
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if (e && e.closed === true && e.a === e.b) add([i]);
  }
  // Alternative path between the endpoints of each edge, excluding the edge.
  const pathBetween = (from, to, excluded) => {
    if (from === to) return null;
    const prevEdge = new Array(nodeCount).fill(-1);
    const prevNode = new Array(nodeCount).fill(-1);
    const seen = new Uint8Array(nodeCount);
    const queue = [from];
    seen[from] = 1;
    for (let qi = 0; qi < queue.length; qi++) {
      const u = queue[qi];
      if (u === to) break;
      for (const ei of adj[u]) {
        if (ei === excluded) continue;
        const e2 = edges[ei];
        const v = e2.a === u ? e2.b : e2.a;
        if (v < 0 || v >= nodeCount || seen[v]) continue;
        seen[v] = 1;
        prevEdge[v] = ei;
        prevNode[v] = u;
        queue.push(v);
      }
    }
    if (!seen[to]) return null;
    const path = [];
    let cur = to;
    while (cur !== from) {
      path.push(prevEdge[cur]);
      cur = prevNode[cur];
    }
    return path;
  };
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if (!e || e.a === e.b) continue;
    const alt = pathBetween(e.a, e.b, i);
    if (alt && alt.length) add([i, ...alt]);
  }

  const rings = [];
  for (const idxs of candidates.values()) {
    const geo = ringGeometry(idxs, edges);
    if (geo.perimeterM < RING_MIN_PERIMETER_M || geo.perimeterM > RING_MAX_PERIMETER_M) continue;
    if (geo.circularity < RING_MIN_CIRCULARITY) continue;
    rings.push({
      kind: 'roundabout',
      edgeIndexes: idxs,
      osm_ids: geo.osm_ids,
      centre: geo.centre,
      radiusM: geo.radiusM,
      perimeterM: geo.perimeterM,
      circularity: geo.circularity,
      distanceM: Math.hypot(geo.centre[0] - spawn[0], geo.centre[1] - spawn[1]),
    });
  }
  if (!rings.length) {
    return { kind: 'roundabout', target: null, reason: `no ring with perimeter ${RING_MIN_PERIMETER_M}-${RING_MAX_PERIMETER_M} m and circularity >= ${RING_MIN_CIRCULARITY} among ${candidates.size} candidates` };
  }
  rings.sort((a, b) => (a.distanceM - b.distanceM) || (a.perimeterM - b.perimeterM));
  return rings[0];
}

// ---------------------------------------------------------------- routing --

function nearestEndpoint(edge, point, nodes) {
  if (edge.a === edge.b) return edge.a;
  const pa = nodes[edge.a] || [0, 0];
  const pb = nodes[edge.b] || [0, 0];
  const da = Math.hypot(pa[0] - point[0], pa[1] - point[1]);
  const db = Math.hypot(pb[0] - point[0], pb[1] - point[1]);
  return da <= db ? edge.a : edge.b;
}

// Dijkstra over edges. `directed` honours oneway (a -> b only on a one-way
// edge, both directions on oneway=0 and on the undirected fallback).
function dijkstraRoute(edges, nodeCount, from, to, directed) {
  const dist = new Array(nodeCount).fill(Infinity);
  const prev = new Array(nodeCount).fill(null);
  const done = new Uint8Array(nodeCount);
  dist[from] = 0;
  for (let iter = 0; iter < nodeCount; iter++) {
    let u = -1;
    let best = Infinity;
    for (let i = 0; i < nodeCount; i++) {
      if (!done[i] && dist[i] < best) { best = dist[i]; u = i; }
    }
    if (u < 0) break;
    done[u] = 1;
    if (u === to) break;
    for (let ei = 0; ei < edges.length; ei++) {
      const e = edges[ei];
      if (!e || !Array.isArray(e.points) || e.points.length < 2 || e.a === e.b) continue;
      if (e.a !== u && e.b !== u) continue;
      const forward = e.a === u;
      if (directed && e.oneway !== 0 && !forward) continue;
      const v = forward ? e.b : e.a;
      const w = polylineLength(e.points);
      if (dist[u] + w < dist[v]) {
        dist[v] = dist[u] + w;
        prev[v] = { node: u, edgeIndex: ei, forward };
      }
    }
  }
  if (!Number.isFinite(dist[to])) return null;
  const steps = [];
  let cur = to;
  while (cur !== from) {
    const p = prev[cur];
    if (!p) return null;
    steps.push(p);
    cur = p.node;
  }
  steps.reverse();
  return { steps, lengthM: dist[to] };
}

function buildWaypoints(steps, fromNode, nodes, edges) {
  const start = nodes[fromNode] || [0, 0];
  const waypoints = [[start[0], start[1]]];
  for (const st of steps) {
    const e = edges[st.edgeIndex];
    const pts = st.forward ? e.points : e.points.slice().reverse();
    for (const p of pts) {
      const last = waypoints[waypoints.length - 1];
      if (last[0] !== p[0] || last[1] !== p[1]) waypoints.push([p[0], p[1]]);
    }
  }
  return waypoints;
}

// Route from a graph node to the nearest endpoint of a target edge. Directed
// first (oneway respected); the undirected search is used ONLY when no directed
// path exists and that fallback is recorded (respectsOneway=false + reason),
// never silently claimed as directed.
//
// opts.destNode pins the destination endpoint (a bridge's legal entry is the
// upstream end of its one-way direction, not whichever end happens to be
// nearest to the spawn). An unknown pin falls back to the nearest endpoint.
function routeTo(graph, fromNode, toEdgeIndex, opts = {}) {
  const edges = graph && Array.isArray(graph.edges) ? graph.edges : [];
  const nodes = graph && Array.isArray(graph.nodes) ? graph.nodes : [];
  const target = edges[toEdgeIndex];
  if (!target) {
    return { waypoints: [], lengthM: 0, respectsOneway: false, directedFound: false, fallbackReason: `unknown target edge index ${toEdgeIndex}`, destinationNode: null };
  }
  const start = nodes[fromNode];
  if (!start) {
    return { waypoints: [], lengthM: 0, respectsOneway: false, directedFound: false, fallbackReason: `unknown start node ${fromNode}`, destinationNode: null };
  }
  const pinned = opts.destNode !== undefined && opts.destNode !== null && (opts.destNode === target.a || opts.destNode === target.b);
  const dest = pinned ? opts.destNode : nearestEndpoint(target, start, nodes);
  const destinationChoice = pinned ? 'pinned' : 'nearest';
  if (dest === fromNode) {
    const p = [start[0], start[1]];
    return { waypoints: [p], lengthM: 0, respectsOneway: true, directedFound: true, fallbackReason: null, destinationNode: dest, destinationChoice };
  }
  const directed = dijkstraRoute(edges, nodes.length, fromNode, dest, true);
  if (directed) {
    return {
      waypoints: buildWaypoints(directed.steps, fromNode, nodes, edges),
      lengthM: directed.lengthM,
      respectsOneway: true,
      directedFound: true,
      fallbackReason: null,
      destinationNode: dest,
      destinationChoice,
    };
  }
  const undirected = dijkstraRoute(edges, nodes.length, fromNode, dest, false);
  if (!undirected) {
    return { waypoints: [], lengthM: 0, respectsOneway: false, directedFound: false, fallbackReason: `no path (directed or undirected) from node ${fromNode} to edge ${toEdgeIndex} (destination node ${dest})`, destinationNode: dest, destinationChoice };
  }
  return {
    waypoints: buildWaypoints(undirected.steps, fromNode, nodes, edges),
    lengthM: undirected.lengthM,
    respectsOneway: false,
    directedFound: false,
    fallbackReason: `no directed path to node ${dest}; undirected fallback traversed one-way edges against their travel direction`,
    destinationNode: dest,
    destinationChoice,
  };
}

// Ordered loop points for a ring, starting at `startNode` and walking unused
// ring edges by adjacency until the ring closes. Deterministic for a canonical
// (sorted) edge-index list. Used by the drive follower to circle the ring.
function ringLoopPoints(graph, edgeIndexes, startNode) {
  const edges = graph && Array.isArray(graph.edges) ? graph.edges : [];
  const used = new Set();
  const points = [];
  let node = startNode;
  for (let guard = 0; guard <= edgeIndexes.length; guard++) {
    let chose = -1;
    for (const i of edgeIndexes) {
      if (used.has(i)) continue;
      const e = edges[i];
      if (e && (e.a === node || e.b === node)) { chose = i; break; }
    }
    if (chose < 0) break;
    const e = edges[chose];
    used.add(chose);
    const pts = e.a === node ? e.points : e.points.slice().reverse();
    for (const p of pts) {
      const last = points[points.length - 1];
      if (!last || last[0] !== p[0] || last[1] !== p[1]) points.push([p[0], p[1]]);
    }
    node = e.a === node ? e.b : e.a;
  }
  if (points.length) {
    const first = points[0], last = points[points.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) points.push([first[0], first[1]]);
  }
  return { points, edgeCount: used.size, complete: used.size === edgeIndexes.length };
}

// ---------------------------------------------------------------- metrics --

// Arc-fraction span covered by samples near a polyline. `samples` are [x,z]
// positions (the caller passes probe sample positions); a sample counts when it
// is within nearM of the polyline, and its projection t is the arc fraction.
//
// WR-06: a span is a TRAVERSAL proof, not two end touches. Only a contiguous
// in-band run with monotone t contributes: a run breaks when a sample leaves
// the band, when a step exceeds BRIDGE_MAX_T_GAP (a teleport between the ends),
// or when t reverses direction beyond BRIDGE_T_REVERSAL_EPS (going back and
// forth is not crossing). `span` is the widest such run; the global min/max are
// kept as descriptive evidence.
const BRIDGE_MAX_T_GAP = 0.2;
const BRIDGE_T_REVERSAL_EPS = 0.02;
function bridgeSpan(samples, points, nearM = 30) {
  const ts = [];
  const runs = [];
  let current = [];
  let direction = 0;
  const closeRun = () => {
    if (current.length) runs.push(current);
    current = [];
    direction = 0;
  };
  const pushT = (t) => {
    if (!current.length) { current.push(t); return; }
    const d = t - current[current.length - 1];
    const sign = d > BRIDGE_T_REVERSAL_EPS ? 1 : d < -BRIDGE_T_REVERSAL_EPS ? -1 : 0;
    if (Math.abs(d) > BRIDGE_MAX_T_GAP || (sign !== 0 && direction !== 0 && sign !== direction)) {
      closeRun();
      current.push(t);
      return;
    }
    current.push(t);
    if (sign !== 0) direction = sign;
  };
  for (const s of samples) {
    const p = Array.isArray(s) ? s : (s && Array.isArray(s.pos) ? s.pos : null);
    if (!p) { closeRun(); continue; }
    const pr = projectOnPolyline(p, points);
    if (pr.distance > nearM) { closeRun(); continue; }
    ts.push(pr.t);
    pushT(pr.t);
  }
  closeRun();
  if (!ts.length) return { minT: null, maxT: null, span: 0, bestRun: null, runs: 0, onBridgeSamples: 0 };
  let best = null;
  for (const run of runs) {
    const minT = Math.min(...run);
    const maxT = Math.max(...run);
    // firstT/lastT are the run's ORDERED ends (minT/maxT are unordered): they
    // are what tells a forward traversal from a backward one.
    if (!best || maxT - minT > best.span) best = { minT, maxT, span: maxT - minT, samples: run.length, firstT: run[0], lastT: run[run.length - 1] };
  }
  return {
    minT: Math.min(...ts),
    maxT: Math.max(...ts),
    span: best ? best.span : 0,
    bestRun: best,
    runs: runs.length,
    onBridgeSamples: ts.length,
  };
}

// ----------------------------------------------------------- deck dwell proof --

// The ordered deck frame of a traversal polyline: start (t=0), end (t=1), unit
// direction start -> end, length and compass bearing. Pure: the caller decides
// which end to stage at and which way to dwell.
function deckFrame(points) {
  if (!Array.isArray(points) || points.length < 2) return null;
  const start = points[0];
  const end = points[points.length - 1];
  const dx = end[0] - start[0], dz = end[1] - start[1];
  const lengthM = Math.hypot(dx, dz);
  if (!(lengthM > 0)) return null;
  return {
    start: [start[0], start[1]],
    end: [end[0], end[1]],
    dir: [dx / lengthM, dz / lengthM],
    lengthM,
    bearingDeg: (Math.atan2(dx, dz) * 180) / Math.PI,
  };
}

// The point at arc-length fraction t (0..1) along a polyline.
function pointAtFraction(points, t) {
  if (!Array.isArray(points) || points.length < 2) return points && points.length ? [points[0][0], points[0][1]] : [0, 0];
  const total = polylineLength(points);
  if (!(total > 0)) return [points[0][0], points[0][1]];
  const target = Math.max(0, Math.min(1, t)) * total;
  let acc = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const p0 = points[i], p1 = points[i + 1];
    const segLen = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    if (segLen === 0) continue;
    if (acc + segLen >= target) {
      const f = (target - acc) / segLen;
      return [p0[0] + (p1[0] - p0[0]) * f, p0[1] + (p1[1] - p0[1]) * f];
    }
    acc += segLen;
  }
  const last = points[points.length - 1];
  return [last[0], last[1]];
}

// Span proof over ONLY the samples recorded during the controlled deck dwell
// (each sample carries `dwell: true`; anything else is ignored). This is the
// same contiguous monotone in-band run contract as bridgeSpan - the dwell
// window only says WHEN the proof run must have happened: a crossing that
// wanders on and off the deck before/after the controlled run no longer counts.
// `direction` is the ordered travel of the best run ('increasing' when the run
// moves in the polyline's own entry -> exit orientation).
const DWELL_MIN_IN_BAND_SAMPLES = 4;
function dwellSpan(samples, points, nearM = 8, opts = {}) {
  const dwellFlag = opts.dwellFlag || 'dwell';
  const window = [];
  for (const s of samples || []) {
    if (!s || typeof s !== 'object' || s[dwellFlag] !== true) continue;
    if (Array.isArray(s.pos)) window.push(s.pos);
  }
  const span = bridgeSpan(window, points, nearM);
  const run = span.bestRun;
  const direction = run ? (run.lastT > run.firstT ? 'increasing' : run.lastT < run.firstT ? 'decreasing' : 'flat') : null;
  return { ...span, direction, windowSamples: window.length };
}

// The bridgeCrossed marker: the SAME 0.8 close-band span threshold and the
// SAME >= 2 close fast samples as Phase 18, but the span must come from the
// dwell window and the proven run must travel entry -> exit (increasing t).
// A backward run (1 -> 0) or a non-dwell crossing can never satisfy it.
const BRIDGE_MIN_SPAN = 0.8;
function dwellCrossed(dwell, closeFastSamples) {
  return !!dwell
    && dwell.span >= BRIDGE_MIN_SPAN
    && dwell.direction === 'increasing'
    && dwell.onBridgeSamples >= DWELL_MIN_IN_BAND_SAMPLES
    && Number(closeFastSamples) >= 2;
}

// ------------------------------------------------------- dwell alignment gate --
// A dwell may only start from an ALIGNED approach. Measured (22-GATE-EVIDENCE
// section 10): the one post-fix full-matrix bridge run began its dwell 10.2 m
// off the deck centreline at heading 105 deg (46 deg off the deck direction),
// drifted to 17.8 m, and its close-band proof run only began at t 0.53 (span
// 0.47). The 8 m band is the proof band itself, so the start lateral tolerance
// is the band half-width; the heading tolerance is 40 deg because the three
// proven standalone runs show approach crab angles up to 34.9 deg (a 25 deg
// gate would have rejected all three). BOTH must hold. A rejected attempt is
// retried by the route follower (it keeps advancing the ordered deck
// waypoints); the attempt count is capped so a stuck approach ends with an
// honest gap instead of looping.
const DWELL_ALIGN = {
  maxT: 0.15, // at the deck start (the same window as the original t floor)
  maxLateralM: 8, // = the 8 m proof band half-width
  maxHeadingDeg: 40, // rejects the measured 46 deg misaligned start; above the 34.9 deg measured crab
  maxAttempts: 12, // an offline replay of the recorded run-2 approach needed 8 rejections; + 50% headroom
};

// The dwell ENTRY gate (23-04 diagnosis, builds/18-drive-route/bridge.json): the
// alignment gate alone accepted a start at the EDGE of both tolerances - lateral
// 4.51 of 8 m, heading 34.6 of 40 deg - while the car was 12.09 m BEHIND the deck
// start (the clamped projection reports t 0 there, so "at the deck start" was
// never actually tested). One decision per ~540 ms sample then could not correct
// a 35 deg crab at 46 km/h: the recorded laterals swung 4.51 -> 8.08 -> 10.26 ->
// 11.15 m over the first 9 m of deck, and the first in-band sample was at
// t 0.2664, capping the span at 0.7336 no matter how clean the rest was. This gate
// only STRENGTHENS the entry: the dwell starts only on a settled approach - a
// trailing in-band streak that is not diverging - and at/after the deck start.
// 0.35 m/m is about sin 20.5 deg: a converging approach has a NEGATIVE trend
// and always passes it, while the measured swing-out diverged at 1.29 m/m
// ((8.08 - 0.32) / 6 m).
const DWELL_ENTRY = {
  minInBandStreak: 3, // two laterals cannot show a trend; three give one signed step pair
  maxLateralTrendPerM: 0.35, // m of |lateral| per m travelled; ~sin 20.5 deg, below the measured 1.29
};

// Perpendicular (lateral) offset of a point from the deck centreline through
// deck.start along deck.dir. Unlike projectOnPolyline().distance this does not
// conflate "before the deck start" with "off the centreline": a car 5 m short
// of the entry but on the line is 0 m lateral, not 5 m.
function lateralOffsetM(point, deck) {
  if (!Array.isArray(point) || !deck || !Array.isArray(deck.start) || !Array.isArray(deck.dir)) return Infinity;
  const vx = point[0] - deck.start[0];
  const vz = point[1] - deck.start[1];
  return Math.abs(vx * deck.dir[1] - vz * deck.dir[0]);
}

// Is the approach SETTLED? `recent` is oldest -> newest, each { pos: [x, z],
// lateralM }; `alongTrackM` is the car's along-track distance from the deck
// start (positive = past it). Hold requires ALL of: at least minInBandStreak
// trailing samples each inside the 8 m proof band; a non-zero travelled path;
// a |lateral| trend per metre at most maxLateralTrendPerM (the divergence cap,
// distance-normalized so a slow crab and a fast one are judged the same); and
// alongTrackM >= 0. Pure: no span, no speed, no state.
function dwellEntryHold(recent, opts = {}) {
  const cfg = { ...DWELL_ENTRY, ...opts };
  const alongTrackM = opts && Number.isFinite(opts.alongTrackM) ? opts.alongTrackM : null;
  const list = (Array.isArray(recent) ? recent : []).filter((r) => r && Array.isArray(r.pos) && Number.isFinite(r.lateralM));
  let streak = 0;
  for (let i = list.length - 1; i >= 0; i--) {
    if (Math.abs(list[i].lateralM) <= DWELL_ALIGN.maxLateralM) streak++;
    else break;
  }
  // The trend window is the newest minInBandStreak samples (the same window the
  // streak gate wants): its first -> last |lateral| delta over its path length.
  const window = list.slice(-Math.max(1, cfg.minInBandStreak));
  let pathM = 0;
  for (let i = 1; i < window.length; i++) pathM += Math.hypot(window[i].pos[0] - window[i - 1].pos[0], window[i].pos[1] - window[i - 1].pos[1]);
  const firstM = window.length ? Math.abs(window[0].lateralM) : null;
  const lastM = window.length ? Math.abs(window[window.length - 1].lateralM) : null;
  const trendM = firstM === null || lastM === null ? null : lastM - firstM;
  const trendPerM = trendM === null || !(pathM > 0) ? null : trendM / pathM;
  let reason = null;
  if (alongTrackM === null || alongTrackM < 0) reason = `entry behind the deck start: along-track ${alongTrackM === null ? 'unknown' : alongTrackM.toFixed(2)} m < 0`;
  else if (streak < cfg.minInBandStreak) reason = `entry streak ${streak} < ${cfg.minInBandStreak} in-band samples (band ${DWELL_ALIGN.maxLateralM} m)`;
  else if (!(pathM > 0)) reason = `entry path ${pathM} m - no travelled distance in the streak`;
  else if (trendPerM > cfg.maxLateralTrendPerM) reason = `entry diverging: lateral trend ${trendPerM.toFixed(2)} m/m > ${cfg.maxLateralTrendPerM} m/m over ${pathM.toFixed(2)} m`;
  return {
    hold: reason === null,
    streak,
    firstM,
    lastM,
    trendM,
    trendPerM,
    pathM,
    alongTrackM,
    reason,
  };
}

// The dwell-start decision. Pure: the caller passes the measured state and the
// attempt count; the returned `start` is the ONLY thing that may begin a dwell.
// `reject` means the car was at the deck start but misaligned (the caller keeps
// approaching and passes the incremented `attempts` back in); `exhausted` means
// the retry cap is spent and the caller must end with an honest gap.
// `input.entry = { alongTrackM, recent }` additionally requires the settled
// approach (dwellEntryHold): an ENTRY rejection is not an alignment attempt -
// it returns reject false and burns no attempt (the car is simply not there
// yet, and the approach governor slows it down).
function dwellAlignDecision(input, opts = {}) {
  const cfg = { ...DWELL_ALIGN, ...opts };
  const t = input && Number.isFinite(input.t) ? input.t : null;
  const lateralM = input && Number.isFinite(input.lateralM) ? Math.abs(input.lateralM) : Infinity;
  const headingErrorDeg = input && Number.isFinite(input.headingErrorDeg) ? Math.abs(input.headingErrorDeg) : Infinity;
  const attempts = input && Number.isFinite(input.attempts) ? input.attempts : 0;
  if (t === null || t < 0 || t > cfg.maxT) {
    return { start: false, reject: false, exhausted: false, attempts, t, lateralM, headingErrorDeg, reason: `outside the deck-start window (t ${t === null ? 'unknown' : t})` };
  }
  if (lateralM <= cfg.maxLateralM && headingErrorDeg <= cfg.maxHeadingDeg) {
    if (input && input.entry) {
      const entry = dwellEntryHold(input.entry.recent, { alongTrackM: input.entry.alongTrackM });
      if (!entry.hold) {
        return { start: false, reject: false, exhausted: false, attempts, t, lateralM, headingErrorDeg, entry, reason: entry.reason };
      }
      return { start: true, reject: false, exhausted: false, attempts, t, lateralM, headingErrorDeg, entry, reason: null };
    }
    return { start: true, reject: false, exhausted: false, attempts, t, lateralM, headingErrorDeg, reason: null };
  }
  const nextAttempts = attempts + 1;
  const exhausted = nextAttempts >= cfg.maxAttempts;
  return {
    start: false,
    reject: true,
    exhausted,
    attempts: nextAttempts,
    t,
    lateralM,
    headingErrorDeg,
    reason: `dwell alignment rejected: lateral ${lateralM.toFixed(1)} m (max ${cfg.maxLateralM}) / heading ${headingErrorDeg.toFixed(1)} deg (max ${cfg.maxHeadingDeg}) - attempt ${nextAttempts}/${cfg.maxAttempts}${exhausted ? ' EXHAUSTED' : ''}`,
  };
}

// The approach speed governor for the bridge route phase. A settled entry
// (hold true, within 4 m lateral, within 20 deg heading) keeps 20/10 km/h;
// anything less settled slows the approach to 15/10 so the heading converges
// BEFORE the car covers the first deck window. The recorded approach (23-05
// diagnosis, builds/18-drive-route/bridge.json) ran 22-26 km/h across the
// deck-start window at lateral 8.8-9.0 m with heading error -12 to -31 deg and
// 2-5 m per sample; the replay shows a 3-streak must fit inside 9.33 m, and at
// 15 km/h samples are ~2 m apart, so the streak spans ~4 m instead of the
// recorded ~8-11 m. 10 km/h is the floor - the stuck-recovery path needs the
// car moving.
function dwellApproachGovernor(input = {}) {
  const hold = !!(input && input.hold === true);
  const lateralM = input && Number.isFinite(input.lateralM) ? Math.abs(input.lateralM) : Infinity;
  const headingErrorDeg = input && Number.isFinite(input.headingErrorDeg) ? Math.abs(input.headingErrorDeg) : Infinity;
  const settled = hold && lateralM <= 4 && headingErrorDeg <= 20;
  return settled ? { releaseKmh: 20, resumeKmh: 10 } : { releaseKmh: 15, resumeKmh: 10 };
}

// The near-bridge route pair (within 60 m of the deck entry). It was 35/15, so
// the car arrived at the deck points at 35-40 km/h (recorded 35 km/h at the
// first deck sample) and burned five lateral rejections before the deck-start
// window closed. It now matches the unsettled approach, so the slow-down
// starts ~60 m out, not ~15 m.
const BRIDGE_NEAR_GOVERNOR = { releaseKmh: 20, resumeKmh: 10 };

// The route-phase aim fraction on the bridge approach (23-06 diagnosis). While
// the car is more than HALF the proof band off the deck axis it aims only 0.08
// of the deck ahead instead of the usual 0.2 pursuit: a far aim is almost
// axis-parallel while the car is wide, so it barely corrects laterally. The
// run-2 probe (builds/18-drive-route/bridge.json) enters at 6.41 m lateral and
// swings out to 8.90 m at along -2.3 m, where the 0.2 lookahead commanded only
// -26.2 deg while the 0.08 aim commands -45.8 to -53.0 deg. The entry needed
// 0.55 m of earlier convergence: at 40905 the trailing laterals were 8.54 /
// 8.10 / 7.60 m, and with 0.55 m tightened a start at t 0.1295 is feasible
// with a projected span of 0.8705. The threshold is HALF the proof band
// (DWELL_ALIGN.maxLateralM / 2) so the aim does not relax while the car is
// more than the governor's settled 4 m off the line. Pure function of (t,
// lateral): no span, speed or state; it never aims past the 0.2 pursuit and
// never behind the car (lead > 0).
function bridgeRouteAimFraction(input = {}) {
  const t = input && Number.isFinite(input.t) ? Math.max(0, Math.min(1, input.t)) : 0;
  const lateralM = input && Number.isFinite(input.lateralM) ? Math.abs(input.lateralM) : Infinity;
  const lead = lateralM > DWELL_ALIGN.maxLateralM / 2 ? 0.08 : 0.2;
  return Math.min(1, t + lead);
}

// Accumulated signed angle around a centre while samples stay in the band
// [0.3r, 2.5r]; consecutive in-band samples are unwrapped to (-180, 180].
//
// WR-07: circling is proven per CONTIGUOUS in-band run, never by a total that
// three separate pass-bys can add up to. `maxRunDegrees` is the largest
// |running sum| reached inside one run (a run ends when a sample leaves the
// band); the marker gates on it. `degrees` stays as the total, descriptive.
function ringProgress(samples, centre, radiusM) {
  const lo = 0.3 * radiusM;
  const hi = 2.5 * radiusM;
  let degrees = 0;
  let samplesInBand = 0;
  let prev = null;
  let runDegrees = 0;
  let maxRunDegrees = 0;
  for (const s of samples) {
    const p = Array.isArray(s) ? s : (s && Array.isArray(s.pos) ? s.pos : null);
    if (!p) { prev = null; runDegrees = 0; continue; }
    const dx = p[0] - centre[0], dz = p[1] - centre[1];
    const r = Math.hypot(dx, dz);
    if (r < lo || r > hi) { prev = null; runDegrees = 0; continue; }
    samplesInBand += 1;
    const ang = (Math.atan2(dz, dx) * 180) / Math.PI;
    if (prev !== null) {
      let d = ang - prev;
      while (d > 180) d -= 360;
      while (d <= -180) d += 360;
      degrees += d;
      runDegrees += d;
      if (Math.abs(runDegrees) > maxRunDegrees) maxRunDegrees = Math.abs(runDegrees);
    }
    prev = ang;
  }
  return {
    degrees,
    laps: Math.abs(degrees) / 360,
    maxRunDegrees,
    maxRunLaps: Math.abs(maxRunDegrees) / 360,
    direction: degrees > 0 ? 'positive' : degrees < 0 ? 'negative' : null,
    samplesInBand,
  };
}

module.exports = {
  polylineLength,
  projectOnPolyline,
  findBridgeTarget,
  findRoundaboutRing,
  routeTo,
  bridgeSpan,
  deckFrame,
  pointAtFraction,
  dwellSpan,
  dwellCrossed,
  BRIDGE_MIN_SPAN,
  DWELL_MIN_IN_BAND_SAMPLES,
  DWELL_ALIGN,
  DWELL_ENTRY,
  lateralOffsetM,
  dwellAlignDecision,
  dwellEntryHold,
  dwellApproachGovernor,
  bridgeRouteAimFraction,
  BRIDGE_NEAR_GOVERNOR,
  ringProgress,
  ringLoopPoints,
};
