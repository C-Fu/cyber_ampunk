// Shared geo clipping (Phase 14): Sutherland-Hodgman polygon clip and
// Liang-Barsky line clip against a lon/lat rect {west, south, east, north}.
// Pure CJS, zero imports.
// WARNING: callers clip only AFTER dissolve/stitch, never per tile —
// clipping per tile then stitching reproduces straight-cut boundary
// artifacts at every tile seam. Dissolve fragments by osm_id first, clip
// the stitched geometry to the exact bbox once.

function intersectVertical(a, b, x) {
  const dx = b[0] - a[0];
  if (dx === 0) return [x, a[1]];
  const t = (x - a[0]) / dx;
  return [x, a[1] + t * (b[1] - a[1])];
}

function intersectHorizontal(a, b, y) {
  const dy = b[1] - a[1];
  if (dy === 0) return [a[0], y];
  const t = (y - a[1]) / dy;
  return [a[0] + t * (b[0] - a[0]), y];
}

// One Sutherland-Hodgman pass against a single clip edge.
function clipEdge(poly, inside, intersect) {
  if (!poly.length) return poly;
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i];
    const prev = poly[(i + poly.length - 1) % poly.length];
    const curIn = inside(cur);
    const prevIn = inside(prev);
    if (curIn) {
      if (!prevIn) out.push(intersect(prev, cur));
      out.push(cur);
    } else if (prevIn) {
      out.push(intersect(prev, cur));
    }
  }
  return out;
}

function clipPolygonRing(ring, rect) {
  if (!ring || !ring.length) return [];
  // Drop a closing duplicate (first == last) so the ring is an open vertex
  // list for Sutherland-Hodgman; the output stays an open vertex list.
  let pts = ring.slice();
  const first = pts[0], last = pts[pts.length - 1];
  if (pts.length > 1 && first[0] === last[0] && first[1] === last[1]) pts = pts.slice(0, -1);
  let poly = pts;
  poly = clipEdge(poly, (p) => p[0] >= rect.west, (a, b) => intersectVertical(a, b, rect.west));
  poly = clipEdge(poly, (p) => p[0] <= rect.east, (a, b) => intersectVertical(a, b, rect.east));
  poly = clipEdge(poly, (p) => p[1] >= rect.south, (a, b) => intersectHorizontal(a, b, rect.south));
  poly = clipEdge(poly, (p) => p[1] <= rect.north, (a, b) => intersectHorizontal(a, b, rect.north));
  return poly;
}

// Liang-Barsky clip of one segment; returns [t0pt, t1pt] or null if outside.
function clipSegment(a, b, rect) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  let t0 = 0, t1 = 1;
  const edges = [
    [-dx, a[0] - rect.west],
    [dx, rect.east - a[0]],
    [-dy, a[1] - rect.south],
    [dy, rect.north - a[1]],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return null;
    } else {
      const r = q / p;
      if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; }
      else { if (r < t0) return null; if (r < t1) t1 = r; }
    }
  }
  return [
    [a[0] + t0 * dx, a[1] + t0 * dy],
    [a[0] + t1 * dx, a[1] + t1 * dy],
  ];
}

function clipLineString(coords, rect) {
  const parts = [];
  if (!coords || coords.length < 2) return parts;
  let current = null;
  for (let i = 0; i < coords.length - 1; i++) {
    const clipped = clipSegment(coords[i], coords[i + 1], rect);
    if (!clipped) { current = null; continue; }
    const [s, e] = clipped;
    if (current && current.length) {
      const tail = current[current.length - 1];
      if (tail[0] === s[0] && tail[1] === s[1]) {
        if (!(e[0] === tail[0] && e[1] === tail[1])) current.push(e);
        continue;
      }
    }
    current = [s];
    if (!(e[0] === s[0] && e[1] === s[1])) current.push(e);
    parts.push(current);
  }
  return parts.filter((part) => part.length >= 2);
}

module.exports = { clipPolygonRing, clipLineString };
