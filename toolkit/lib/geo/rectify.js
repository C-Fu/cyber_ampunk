// Rectangle decomposition of building footprints (Phase 17, GEN-05): the pure
// geometry core behind stride-7 fillers. OBB-first with an overfill-driven
// recursive split (largest piece first, balance-guarded, iteration-guarded),
// hole exclusion at emit time, and a union coverage raster for honest
// reporting. Later (same phase) this module also hosts road-corridor
// clearance. Pure CJS, zero dependencies; the only import is the locked
// width table used by clearance. No RNG, no Date, no I/O: every output is a
// deterministic function of the inputs.
const { widthForClass } = require('./widths.js');

// Round to 1e-6 for stable emitted values (and -0 normalized to 0).
function r6(v) {
  const r = Math.round(v * 1e6) / 1e6;
  return r === 0 ? 0 : r;
}

// Ring to open vertex list: validate finiteness, drop the closing duplicate,
// and dedupe consecutive duplicates. Returns null on any non-finite vertex.
function openRing(ring) {
  if (!Array.isArray(ring)) return null;
  const pts = [];
  for (const p of ring) {
    if (!Array.isArray(p) || p.length < 2 || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) return null;
    const last = pts[pts.length - 1];
    if (last && last[0] === p[0] && last[1] === p[1]) continue;
    pts.push([p[0], p[1]]);
  }
  if (pts.length > 1) {
    const first = pts[0], last = pts[pts.length - 1];
    if (first[0] === last[0] && first[1] === last[1]) pts.pop();
  }
  return pts;
}

// Absolute shoelace area of a ring (game metres squared).
function absArea(ring) {
  if (!ring || ring.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum) / 2;
}

// Even-odd point-in-ring.
function pointInRing(pt, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], zi = ring[i][1];
    const xj = ring[j][0], zj = ring[j][1];
    const crosses = ((zi > pt[1]) !== (zj > pt[1])) &&
      (pt[0] < (xj - xi) * (pt[1] - zi) / (zj - zi) + xi);
    if (crosses) inside = !inside;
  }
  return inside;
}

// Remove collinear vertices, including the zero-width spikes Sutherland-
// Hodgman leaves when clipping a concave subject. The ring's shoelace area
// is unchanged; the convex hull stops being inflated by spike tips.
function cleanRing(ring) {
  const dedupe = (pts) => {
    const out = [];
    for (const p of pts) {
      const last = out[out.length - 1];
      if (last && last[0] === p[0] && last[1] === p[1]) continue;
      out.push(p);
    }
    if (out.length > 1) {
      const first = out[0], last = out[out.length - 1];
      if (first[0] === last[0] && first[1] === last[1]) out.pop();
    }
    return out;
  };
  let pts = dedupe(ring);
  let changed = pts.length >= 3;
  while (changed && pts.length >= 3) {
    changed = false;
    const out = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const prev = pts[(i + n - 1) % n], cur = pts[i], next = pts[(i + 1) % n];
      const cross = (cur[0] - prev[0]) * (next[1] - cur[1]) - (cur[1] - prev[1]) * (next[0] - cur[0]);
      if (Math.abs(cross) <= 1e-9) { changed = true; continue; }
      out.push(cur);
    }
    pts = dedupe(out);
  }
  return pts;
}

// Convex hull (monotone chain), CCW, collinear points removed. Infallible:
// returns 0/1/2 points for degenerate inputs (callers check length).
function convexHull(points) {
  const pts = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

// Minimum-area oriented bounding box via rotating calipers over hull edges.
// Returns {cx, cz, w, d, ux, uz, vx, vz, area} with `u` the axis carrying `w`
// and `v = (-uz, ux)` carrying `d`; null for degenerate (collinear) hulls.
function minAreaOBB(points) {
  const hull = convexHull(points);
  if (hull.length < 3) return null;
  let best = null;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length];
    let ex = b[0] - a[0], ez = b[1] - a[1];
    const len = Math.hypot(ex, ez);
    if (len < 1e-12) continue;
    ex /= len;
    ez /= len;
    const px = -ez, pz = ex;
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (const p of hull) {
      const u = p[0] * ex + p[1] * ez;
      const v = p[0] * px + p[1] * pz;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    const w = maxU - minU, d = maxV - minV;
    const area = w * d;
    if (!best || area < best.area - 1e-12) {
      const cu = (minU + maxU) / 2, cv = (minV + maxV) / 2;
      best = {
        cx: ex * cu + px * cv,
        cz: ez * cu + pz * cv,
        w, d,
        ux: ex, uz: ez,
        vx: px, vz: pz,
        area,
      };
    }
  }
  return best;
}

// Corner ring (CCW) of an OBB.
function obbPoly(obb) {
  const hw = obb.w / 2, hd = obb.d / 2;
  const { cx, cz, ux, uz, vx, vz } = obb;
  return [
    [cx - hw * ux - hd * vx, cz - hw * uz - hd * vz],
    [cx + hw * ux - hd * vx, cz + hw * uz - hd * vz],
    [cx + hw * ux + hd * vx, cz + hw * uz + hd * vz],
    [cx - hw * ux + hd * vx, cz - hw * uz + hd * vz],
  ];
}

// Sutherland-Hodgman clip of a ring against one half-plane a.p >= c (or <= c).
function clipHalfPlane(poly, ax, az, c, keepGreater) {
  if (!poly || poly.length < 1) return [];
  const out = [];
  const proj = (p) => p[0] * ax + p[1] * az;
  const inside = (v) => (keepGreater ? v >= c : v <= c);
  let prev = poly[poly.length - 1];
  let prevV = proj(prev);
  let prevIn = inside(prevV);
  for (const cur of poly) {
    const curV = proj(cur);
    const curIn = inside(curV);
    if (curIn) {
      if (!prevIn) {
        const t = (c - prevV) / (curV - prevV);
        out.push([prev[0] + t * (cur[0] - prev[0]), prev[1] + t * (cur[1] - prev[1])]);
      }
      out.push(cur);
    } else if (prevIn) {
      const t = (c - prevV) / (curV - prevV);
      out.push([prev[0] + t * (cur[0] - prev[0]), prev[1] + t * (cur[1] - prev[1])]);
    }
    prev = cur;
    prevV = curV;
    prevIn = curIn;
  }
  return out;
}

// Clip a ring by a convex CCW clip ring; returns the (possibly disconnected,
// zero-width-bridged) ring whose shoelace area is the intersection area.
function clipRingConvex(subject, clip) {
  let poly = subject;
  for (let i = 0; i < clip.length && poly.length; i++) {
    const a = clip[i], b = clip[(i + 1) % clip.length];
    const ax = -(b[1] - a[1]), az = b[0] - a[0];
    poly = clipHalfPlane(poly, ax, az, a[0] * ax + a[1] * az, true);
  }
  return poly;
}

// Rect area inside the footprint: rect (convex) intersected with the outer
// ring minus every hole. Used for the overfill ratio.
function netCovered(rectPoly, outer, holes) {
  let area = absArea(clipRingConvex(outer, rectPoly));
  for (const h of holes) area -= absArea(clipRingConvex(h, rectPoly));
  return Math.max(0, area);
}

// Union coverage of rects over (outer minus holes) on a fixed cell grid:
// a cell counts once however many rects cover it (never double-counts).
// Returns the covered fraction in [0, 1].
function unionCoverageGrid(rects, outer, holes = [], cell = 0.5) {
  if (!outer || outer.length < 3) return 0;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of outer) {
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] < minZ) minZ = p[1];
    if (p[1] > maxZ) maxZ = p[1];
  }
  if (!Number.isFinite(minX) || !Number.isFinite(maxX) || maxX <= minX || maxZ <= minZ) return 0;
  const cols = Math.max(1, Math.ceil((maxX - minX) / cell));
  const rows = Math.max(1, Math.ceil((maxZ - minZ) / cell));
  const prepared = rects.map((r) => {
    const ux = Math.cos(r.yaw), uz = -Math.sin(r.yaw);
    return { x: r.x, z: r.z, hw: r.w / 2, hd: r.d / 2, ux, uz, vx: -uz, vz: ux };
  });
  let total = 0, covered = 0;
  for (let row = 0; row < rows; row++) {
    const z = minZ + (row + 0.5) * cell;
    for (let col = 0; col < cols; col++) {
      const x = minX + (col + 0.5) * cell;
      if (!pointInRing([x, z], outer)) continue;
      let inHole = false;
      for (const h of holes) {
        if (pointInRing([x, z], h)) { inHole = true; break; }
      }
      if (inHole) continue;
      total++;
      for (const r of prepared) {
        const dx = x - r.x, dz = z - r.z;
        if (Math.abs(dx * r.ux + dz * r.uz) <= r.hw + 1e-9 &&
            Math.abs(dx * r.vx + dz * r.vz) <= r.hd + 1e-9) { covered++; break; }
      }
    }
  }
  return total ? covered / total : 0;
}

// 32-bit FNV-1a hash of a string (stable filler seed; no RNG).
function fnv1a32(str) {
  let h = 0x811c9dc5;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// Footprint -> rect decomposition. Largest piece first; emit when the OBB
// overfill ratio is within maxOverfill or the cap is reached; otherwise split
// at the median projection along the longer OBB axis (fallback: shorter axis)
// requiring both children to carry >= balance of the parent area. The
// iteration guard accepts the OBB instead of looping forever. Accepted rects
// are hole-split against each hole's bbox; slabs whose OBB still overlaps a
// hole ring are dropped and counted, so no emitted rect contains hole area.
function decomposeFootprint(outerRing, holes = [], opts = {}) {
  const { cap = 8, maxOverfill = 0.15, balance = 0.15, minArea = 4, iterationGuard = 10000 } = opts;
  const result = {
    rects: [],
    skipped: 0,
    cappedPieces: 0,
    holesExcluded: 0,
    holeDropped: 0,
    holeBboxConservative: 0,
    guardTripped: 0,
    capReached: false,
    iterations: 0,
  };
  const outerRaw = openRing(outerRing);
  if (!outerRaw) {
    result.skipped = 'nonfinite';
    return result;
  }
  const outer = cleanRing(outerRaw);
  const holeRings = [];
  for (const h of holes || []) {
    const hr = openRing(h);
    if (!hr) {
      result.skipped = 'nonfinite';
      return result;
    }
    if (hr.length >= 3) holeRings.push(hr);
  }
  if (outer.length < 3) {
    result.skipped = 1;
    return result;
  }
  const holeBoxes = holeRings.map((h) => {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of h) {
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minZ) minZ = p[1];
      if (p[1] > maxZ) maxZ = p[1];
    }
    if ((maxX - minX) * (maxZ - minZ) > 1.01 * absArea(h)) result.holeBboxConservative++;
    return { minX, maxX, minZ, maxZ };
  });
  const excludedHoles = new Set();

  // Split one accepted rect OBB against every hole bbox; keep only slabs
  // whose OBB does not overlap any hole ring.
  function holeSplit(rectPoly) {
    let pieces = [rectPoly];
    for (let hi = 0; hi < holeRings.length; hi++) {
      const box = holeBoxes[hi];
      const next = [];
      for (const p of pieces) {
        const left = clipHalfPlane(p, 1, 0, box.minX, false);
        const right = clipHalfPlane(p, 1, 0, box.maxX, true);
        const midX = clipHalfPlane(clipHalfPlane(p, 1, 0, box.minX, true), 1, 0, box.maxX, false);
        const bottom = clipHalfPlane(midX, 0, 1, box.minZ, false);
        const top = clipHalfPlane(midX, 0, 1, box.maxZ, true);
        for (const raw of [left, right, bottom, top]) {
          const slab = cleanRing(raw);
          if (!slab || slab.length < 3) continue;
          if (absArea(slab) < minArea) { result.skipped++; continue; }
          const sobb = minAreaOBB(slab);
          if (!sobb) { result.skipped++; continue; }
          const sPoly = obbPoly(sobb);
          let hit = false;
          for (let hj = 0; hj < holeRings.length; hj++) {
            if (absArea(clipRingConvex(holeRings[hj], sPoly)) > 1e-6) { hit = true; break; }
          }
          if (hit) { result.holeDropped++; continue; }
          next.push(slab);
        }
      }
      pieces = next;
    }
    return pieces;
  }

  // Accept one OBB: exclude holes, then emit each surviving slab under cap.
  function emit(obb) {
    const poly = obbPoly(obb);
    for (let hi = 0; hi < holeRings.length; hi++) {
      if (absArea(clipRingConvex(holeRings[hi], poly)) > 1e-6) excludedHoles.add(hi);
    }
    const slabs = holeRings.length ? holeSplit(poly) : [poly];
    for (const slab of slabs) {
      const sobb = minAreaOBB(slab);
      if (!sobb || sobb.area < minArea) continue;
      if (result.rects.length >= cap) {
        result.capReached = true;
        result.cappedPieces++;
        continue;
      }
      result.rects.push({
        x: sobb.cx,
        z: sobb.cz,
        w: sobb.w,
        d: sobb.d,
        yaw: Math.atan2(-sobb.uz, sobb.ux),
        covered: netCovered(obbPoly(sobb), outer, holeRings),
      });
    }
  }

  const queue = [outer];
  let guard = false;
  while (queue.length) {
    if (result.rects.length >= cap) {
      result.capReached = true;
      result.cappedPieces += queue.length;
      break;
    }
    queue.sort((a, b) => absArea(b) - absArea(a));
    const piece = queue.shift();
    const pieceArea = absArea(piece);
    if (pieceArea < minArea) { result.skipped++; continue; }
    const obb = minAreaOBB(piece);
    if (!obb || obb.area < minArea) { result.skipped++; continue; }
    const covered = netCovered(obbPoly(obb), outer, holeRings);
    const ratio = obb.area > 0 ? (obb.area - covered) / obb.area : 1;
    if (!guard) {
      result.iterations++;
      if (result.iterations >= iterationGuard) {
        guard = true;
        result.guardTripped++;
      }
    }
    const slots = cap - result.rects.length - queue.length;
    if (guard || ratio <= maxOverfill || slots <= 1) {
      if (!guard && ratio > maxOverfill) result.capReached = true;
      emit(obb);
      continue;
    }
    const candidates = [];
    const tryAxis = (ax, az, longer) => {
      // Median over UNIQUE projections: duplicated vertices would otherwise
      // drag the median onto an extreme and produce a degenerate child.
      const projs = piece.map((p) => p[0] * ax + p[1] * az).sort((x, y) => x - y);
      const uniq = [];
      for (const v of projs) if (!uniq.length || Math.abs(v - uniq[uniq.length - 1]) > 1e-9) uniq.push(v);
      const mid = uniq.length % 2
        ? uniq[(uniq.length - 1) / 2]
        : uniq[uniq.length / 2 - 1];
      const p1 = cleanRing(clipHalfPlane(piece, ax, az, mid, true));
      const p2 = cleanRing(clipHalfPlane(piece, ax, az, mid, false));
      const a1 = absArea(p1), a2 = absArea(p2);
      if (a1 < minArea || a2 < minArea) return;
      if (a1 < balance * pieceArea || a2 < balance * pieceArea) return;
      const o1 = minAreaOBB(p1), o2 = minAreaOBB(p2);
      if (!o1 || !o2) return;
      candidates.push({ p1, p2, overhang: (o1.area - a1) + (o2.area - a2), longer });
    };
    tryAxis(obb.ux, obb.uz, obb.w >= obb.d);
    tryAxis(obb.vx, obb.vz, obb.w < obb.d);
    if (!candidates.length) {
      emit(obb);
      continue;
    }
    // Prefer the split whose children overhang their own area least; ties
    // prefer the longer OBB axis (the locked first choice).
    candidates.sort((a, b) => a.overhang - b.overhang || (a.longer === b.longer ? 0 : a.longer ? -1 : 1));
    queue.push(candidates[0].p1, candidates[0].p2);
  }

  result.holesExcluded = excludedHoles.size;
  // Deterministic order: sort by the 1e-6-rounded tuple (ties keep emit order).
  result.rects.sort((a, b) => r6(a.x) - r6(b.x) || r6(a.z) - r6(b.z) || r6(a.w) - r6(b.w) || r6(a.d) - r6(b.d));
  return result;
}

// --- road-corridor clearance ------------------------------------------------

// Distance from a point to a segment.
function distancePointSegment(px, pz, x0, z0, x1, z1) {
  const dx = x1 - x0, dz = z1 - z0;
  const len2 = dx * dx + dz * dz;
  let t = len2 > 0 ? ((px - x0) * dx + (pz - z0) * dz) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x0 + t * dx), pz - (z0 + t * dz));
}

// Proper (interior) crossing of two segments.
function segmentsProperlyCross(a, b, c, d) {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const o1 = o(a, b, c), o2 = o(a, b, d), o3 = o(c, d, a), o4 = o(c, d, b);
  return ((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0));
}

// Distance between two segments.
function distanceSegmentSegment(a, b, c, d) {
  if (segmentsProperlyCross(a, b, c, d)) return 0;
  return Math.min(
    distancePointSegment(a[0], a[1], c[0], c[1], d[0], d[1]),
    distancePointSegment(b[0], b[1], c[0], c[1], d[0], d[1]),
    distancePointSegment(c[0], c[1], a[0], a[1], b[0], b[1]),
    distancePointSegment(d[0], d[1], a[0], a[1], b[0], b[1]),
  );
}

// Minimum distance between a ring (vertices and edges) and one road segment.
function ringDistanceToSegment(ring, p0, p1) {
  let min = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const d = distancePointSegment(ring[i][0], ring[i][1], p0[0], p0[1], p1[0], p1[1]);
    if (d < min) min = d;
  }
  for (let i = 0; i < ring.length; i++) {
    const d = distanceSegmentSegment(ring[i], ring[(i + 1) % ring.length], p0, p1);
    if (d < min) min = d;
  }
  return min;
}

// Corridor quad (CCW) around one road segment: half-width each side.
function corridorQuad(p0, p1, half) {
  let dx = p1[0] - p0[0], dz = p1[1] - p0[1];
  const len = Math.hypot(dx, dz);
  if (len < 1e-12) return null;
  dx /= len;
  dz /= len;
  const nx = -dz, nz = dx;
  return [
    [p0[0] - nx * half, p0[1] - nz * half],
    [p1[0] - nx * half, p1[1] - nz * half],
    [p1[0] + nx * half, p1[1] + nz * half],
    [p0[0] + nx * half, p0[1] + nz * half],
  ];
}

// Corridor quad extended by `half` past both endpoints: it contains the whole
// stadium of points within `half` of the segment (rectangle + round caps), so
// subtracting it removes every violating point (end caps included).
function corridorQuadExtended(p0, p1, half) {
  let dx = p1[0] - p0[0], dz = p1[1] - p0[1];
  const len = Math.hypot(dx, dz);
  if (len < 1e-12) return null;
  dx /= len;
  dz /= len;
  return corridorQuad(
    [p0[0] - dx * half, p0[1] - dz * half],
    [p1[0] + dx * half, p1[1] + dz * half],
    half,
  );
}

// Convex polygon minus a convex CCW quad as an exact bounded piece list:
// P \ Q = union over edges i of (P left of edges 0..i-1, right of edge i).
function subtractConvex(poly, quad) {
  const out = [];
  let rest = poly;
  for (let i = 0; i < quad.length; i++) {
    const a = quad[i], b = quad[(i + 1) % quad.length];
    const ax = -(b[1] - a[1]), az = b[0] - a[0];
    const c = a[0] * ax + a[1] * az;
    const outside = clipHalfPlane(rest, ax, az, c, false);
    if (outside.length >= 3 && absArea(outside) > 1e-9) out.push(cleanRing(outside));
    rest = clipHalfPlane(rest, ax, az, c, true);
    if (rest.length < 3) break;
  }
  return out.filter((p) => p.length >= 3);
}

// Shrink an OBB inside its own frame until it lies outside the convex quad,
// losing as little area as possible. Outside a convex quad means outside at
// least one edge, so it suffices to pick the cheapest edge to clear, moving
// only the side that attains the violation along the cheaper axis. Any
// sub-rect of the cleared region stays cleared. Returns null if too small.
function shrinkRectOutside(obb, quad, minArea) {
  const cx = obb.cx, cz = obb.cz;
  const ux = obb.ux, uz = obb.uz, vx = obb.vx, vz = obb.vz;
  const amin0 = -obb.w / 2, amax0 = obb.w / 2;
  const bmin0 = -obb.d / 2, bmax0 = obb.d / 2;
  const candidates = [];
  for (let i = 0; i < quad.length; i++) {
    const a = quad[i], b = quad[(i + 1) % quad.length];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const nx = dz, nz = -dx; // outward (right) normal of a CCW edge
    const need = nx * (a[0] - cx) + nz * (a[1] - cz);
    const A = nx * ux + nz * uz;
    const B = nx * vx + nz * vz;
    const minVal = (A > 0 ? A * amin0 : A * amax0) + (B > 0 ? B * bmin0 : B * bmax0);
    if (minVal >= need - 1e-9) return obb; // already outside this edge
    const deficit = need - minVal;
    if (Math.abs(A) > 1e-12) {
      const delta = deficit / Math.abs(A);
      if (delta < (amax0 - amin0) - 1e-9) {
        candidates.push({ cost: delta * (bmax0 - bmin0), axis: 'a', sign: A > 0 ? 1 : -1, delta });
      }
    }
    if (Math.abs(B) > 1e-12) {
      const delta = deficit / Math.abs(B);
      if (delta < (bmax0 - bmin0) - 1e-9) {
        candidates.push({ cost: delta * (amax0 - amin0), axis: 'b', sign: B > 0 ? 1 : -1, delta });
      }
    }
  }
  if (!candidates.length) return null;
  candidates.sort((p, q) => p.cost - q.cost);
  let amin = amin0, amax = amax0, bmin = bmin0, bmax = bmax0;
  const pick = candidates[0];
  if (pick.axis === 'a') {
    if (pick.sign > 0) amin += pick.delta; else amax -= pick.delta;
  } else if (pick.sign > 0) bmin += pick.delta; else bmax -= pick.delta;
  const w = amax - amin, d = bmax - bmin;
  if (w * d < minArea || w < 1e-9 || d < 1e-9) return null;
  const ma = (amin + amax) / 2, mb = (bmin + bmax) / 2;
  return {
    cx: cx + ma * ux + mb * vx,
    cz: cz + ma * uz + mb * vz,
    w, d, ux, uz, vx, vz, area: w * d,
  };
}

// Rect polygon -> surviving rects after road-corridor clearance. Deepest
// violation first; each iteration subtracts ONLY the deepest corridor quad
// per piece, drops pieces under minArea or under minFrac of the original,
// re-checks each converted OBB against the corridor it was clipped from, and
// caps survivors at pieceCap (largest first). Bridges are exempt and counted.
function clearancePieces(poly, roads, opts = {}) {
  // minFrac is retained in the result shape for sidecar compatibility but the
  // fraction drop rule was removed 2026-12-07 by user decision (it discarded
  // real building area); only minArea drops remain.
  const { margin = 0.6, pieceCap = 8, minArea = 4, iterations = 10 } = opts;
  const result = {
    pieces: [],
    dropped: 0,
    droppedByCause: { area: 0, fraction: 0, cap: 0, recheck: 0, iteration: 0 },
    byRoadType: {},
    bridgesExemptEdges: 0,
    violatingRects: 0,
  };
  const input = openRing(poly);
  if (!input) return result;
  const ring = cleanRing(input);
  if (ring.length < 3) return result;
  const origArea = absArea(ring);

  const roadList = [];
  for (const edge of roads || []) {
    if (!edge || !Array.isArray(edge.points)) continue;
    const pts = [];
    for (const p of edge.points) {
      if (!Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) { pts.length = 0; break; }
      const last = pts[pts.length - 1];
      if (last && last[0] === p[0] && last[1] === p[1]) continue;
      pts.push([p[0], p[1]]);
    }
    if (pts.length < 2) continue;
    // Locked width table is the ONLY fallback; never re-derive widths.
    const width = Number.isFinite(edge.width) && edge.width > 0 ? edge.width : widthForClass(edge.type).width;
    const type = typeof edge.type === 'string' && edge.type ? edge.type : 'unknown';
    if (edge.brunnel === 'bridge') {
      let near = false;
      for (let i = 0; i + 1 < pts.length && !near; i++) {
        if (ringDistanceToSegment(ring, pts[i], pts[i + 1]) <= width / 2 + margin + 1e-9) near = true;
      }
      if (near) result.bridgesExemptEdges++;
      continue;
    }
    roadList.push({ points: pts, half: width / 2, type });
  }

  const bumpType = (type) => {
    if (!result.byRoadType[type]) result.byRoadType[type] = { violatingRects: 0, droppedPieces: 0 };
    return result.byRoadType[type];
  };

  // Violations of one ring, deepest first (ties keep road/segment order).
  const violationsOf = (r) => {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of r) {
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minZ) minZ = p[1];
      if (p[1] > maxZ) maxZ = p[1];
    }
    const out = [];
    for (const road of roadList) {
      const pad = road.half + margin + 1e-9;
      for (let i = 0; i + 1 < road.points.length; i++) {
        const p0 = road.points[i], p1 = road.points[i + 1];
        // Exact prefilter: bbox distance lower-bounds true distance.
        if (Math.min(p0[0], p1[0]) - pad > maxX || Math.max(p0[0], p1[0]) + pad < minX ||
            Math.min(p0[1], p1[1]) - pad > maxZ || Math.max(p0[1], p1[1]) + pad < minZ) continue;
        const depth = road.half + margin - ringDistanceToSegment(r, p0, p1);
        if (depth > 1e-6) out.push({ road, p0, p1, depth });
      }
    }
    out.sort((a, b) => b.depth - a.depth);
    return out;
  };

  const initial = violationsOf(ring);
  if (initial.length) {
    result.violatingRects = 1;
    bumpType(initial[0].road.type).violatingRects++;
  }

  let pieces = [ring];
  for (let iter = 0; iter < iterations; iter++) {
    const next = [];
    let any = false;
    for (const piece of pieces) {
      const viols = violationsOf(piece);
      if (!viols.length) { next.push(piece); continue; }
      any = true;
      const v = viols[0];
      const type = v.road.type;
      const quad = corridorQuadExtended(v.p0, v.p1, v.road.half + margin);
      const subs = quad ? subtractConvex(piece, quad) : [];
      if (!subs.length) {
        result.dropped++;
        result.droppedByCause.area++;
        bumpType(type).droppedPieces++;
        continue;
      }
      for (const sub of subs) {
        const a = absArea(sub);
        if (a < minArea) { result.dropped++; result.droppedByCause.area++; bumpType(type).droppedPieces++; continue; }
        next.push(sub);
      }
    }
    pieces = next;
    if (pieces.length > pieceCap) {
      const scored = pieces.map((p) => {
        const vs = violationsOf(p);
        return { p, type: vs.length ? vs[0].road.type : null, area: absArea(p) };
      });
      scored.sort((a, b) => b.area - a.area);
      for (let i = pieceCap; i < scored.length; i++) {
        result.dropped++;
        result.droppedByCause.cap++;
        if (scored[i].type) bumpType(scored[i].type).droppedPieces++;
      }
      pieces = scored.slice(0, pieceCap).map((s) => s.p);
    }
    if (!any) break;
  }

  for (const piece of pieces) {
    const vs = violationsOf(piece);
    if (vs.length) {
      // Still violating after the iteration cap: dropped, never returned.
      result.dropped++;
      result.droppedByCause.iteration++;
      bumpType(vs[0].road.type).droppedPieces++;
      continue;
    }
    // Final OBB conversion, re-checked: the OBB can overhang the corridor
    // even when the clipped polygon does not. Shrink it outside the corridor
    // (guaranteed termination) or drop it. One corridor is cleared per
    // attempt and a corner can sit in several corridors at once, so the loop
    // is bounded but not a fixed small try count -- a fixed 4-try cap could
    // emit a still-violating OBB (found by 17-03's independent checker: one
    // emitted row sat 0.52 m inside a service-road corridor).
    let obb = minAreaOBB(piece);
    if (!obb) continue;
    let resizeGuard = 64;
    while (obb && resizeGuard-- > 0) {
      const ovs = violationsOf(obbPoly(obb));
      if (!ovs.length) break;
      const ov = ovs[0];
      const quad = corridorQuadExtended(ov.p0, ov.p1, ov.road.half + margin);
      obb = quad ? shrinkRectOutside(obb, quad, minArea) : null;
    }
    if (obb && violationsOf(obbPoly(obb)).length) obb = null;
    if (!obb) {
      result.dropped++;
      result.droppedByCause.recheck++;
      continue;
    }
    result.pieces.push({
      x: obb.cx,
      z: obb.cz,
      w: obb.w,
      d: obb.d,
      yaw: Math.atan2(-obb.uz, obb.ux),
    });
  }
  result.pieces.sort((a, b) => r6(a.x) - r6(b.x) || r6(a.z) - r6(b.z) || r6(a.w) - r6(b.w) || r6(a.d) - r6(b.d));
  const sortedTypes = {};
  for (const key of Object.keys(result.byRoadType).sort()) sortedTypes[key] = result.byRoadType[key];
  result.byRoadType = sortedTypes;
  return result;
}

module.exports = { decomposeFootprint, clearancePieces, unionCoverageGrid, fnv1a32 };

