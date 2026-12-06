// Shared footprint validity (Phase 14, GEO-05): ring classification and
// mechanical repair/drop decisions. Pure CJS, zero imports. Policy: repair
// mechanical defects (close rings, dedupe consecutive points, winding
// normalisation, hole handling, multipolygon flattening — all counted in
// reasons); drop only unrepairable self-intersecting or degenerate
// geometry. Never invent replacement shapes.
const DEDUPE_EPS = 1e-7;

function isPoint(p) {
  return Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]);
}

// Unique vertices in order (closing duplicate removed). Invalid rings -> [].
function uniquePoints(ring) {
  if (!Array.isArray(ring) || !ring.length || !ring.every(isPoint)) return [];
  const pts = ring.slice();
  const first = pts[0], last = pts[pts.length - 1];
  if (pts.length > 1 && first[0] === last[0] && first[1] === last[1]) pts.pop();
  return pts;
}

// Shoelace sum translated to the first vertex first: with raw ~101-degree
// magnitudes the untranslated sum leaves ~1e-14 deg^2 of cancellation noise
// on exactly-collinear rings, which defeated the old signedArea === 0 test.
function signedAreaOf(pts) {
  if (!pts.length) return 0;
  const ox = pts[0][0], oy = pts[0][1];
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += (a[0] - ox) * (b[1] - oy) - (b[0] - ox) * (a[1] - oy);
  }
  return sum / 2;
}

// Degeneracy tolerance in deg^2: 1e-11 deg^2 is about 0.12 m^2 at the
// Putrajaya latitude, below any real footprint but above float noise.
const AREA_EPS_DEG2 = 1e-11;

function bumpReason(reasonCounts, key) {
  if (reasonCounts) reasonCounts[key] = (reasonCounts[key] || 0) + 1;
}

function orientation(a, b, c) {
  const v = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  if (v === 0) return 0;
  return v > 0 ? 1 : -1;
}

function onSegment(a, b, p) {
  return p[0] >= Math.min(a[0], b[0]) && p[0] <= Math.max(a[0], b[0]) &&
    p[1] >= Math.min(a[1], b[1]) && p[1] <= Math.max(a[1], b[1]);
}

function segmentsIntersect(p1, p2, p3, p4) {
  const o1 = orientation(p1, p2, p3);
  const o2 = orientation(p1, p2, p4);
  const o3 = orientation(p3, p4, p1);
  const o4 = orientation(p3, p4, p2);
  if (o1 !== o2 && o3 !== o4 && o1 !== 0 && o2 !== 0 && o3 !== 0 && o4 !== 0) return true;
  if (o1 === 0 && onSegment(p1, p2, p3)) return true;
  if (o2 === 0 && onSegment(p1, p2, p4)) return true;
  if (o3 === 0 && onSegment(p3, p4, p1)) return true;
  if (o4 === 0 && onSegment(p3, p4, p2)) return true;
  return false;
}

function bboxOverlap(a, b, c, d) {
  return Math.min(a[0], b[0]) <= Math.max(c[0], d[0]) && Math.max(a[0], b[0]) >= Math.min(c[0], d[0]) &&
    Math.min(a[1], b[1]) <= Math.max(c[1], d[1]) && Math.max(a[1], b[1]) >= Math.min(c[1], d[1]);
}

function ringSelfIntersects(pts) {
  const n = pts.length;
  if (n < 4) return false;
  const segs = [];
  for (let i = 0; i < n; i++) segs.push([pts[i], pts[(i + 1) % n]]);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      // Skip adjacent segments (shared vertex), incl. the wrap pair.
      if (j === i + 1) continue;
      if (i === 0 && j === n - 1) continue;
      const [a, b] = segs[i];
      const [c, d] = segs[j];
      if (!bboxOverlap(a, b, c, d)) continue;
      if (segmentsIntersect(a, b, c, d)) return true;
    }
  }
  return false;
}

function classifyRing(ring) {
  const pts = uniquePoints(ring);
  if (!pts.length) {
    return { signedArea: 0, windingOk: false, selfIntersects: false, degenerate: true, collinear: false };
  }
  const signedArea = signedAreaOf(pts);
  const degenerate = (pts.length + 1 < 4) || Math.abs(signedArea) < AREA_EPS_DEG2;
  // All vertices on one line through the first two distinct points. A
  // collinear ring also trips the segment-overlap test via its closing
  // edge, so callers need this to report degenerate rather than
  // self-intersecting (a bowtie has zero net area too, but is not
  // collinear and must stay self-intersecting).
  let collinear = false;
  if (pts.length >= 3) {
    const p0 = pts[0];
    const p1 = pts.find((p) => p[0] !== p0[0] || p[1] !== p0[1]);
    if (p1) {
      const dx = p1[0] - p0[0], dy = p1[1] - p0[1];
      collinear = pts.every((p) => Math.abs(dx * (p[1] - p0[1]) - dy * (p[0] - p0[0])) <= 1e-12);
    }
  }
  return {
    signedArea,
    windingOk: signedArea > 0,
    selfIntersects: ringSelfIntersects(pts),
    degenerate,
    collinear,
  };
}

function pointInRing(pt, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], yi = pts[i][1];
    const xj = pts[j][0], yj = pts[j][1];
    const crosses = ((yi > pt[1]) !== (yj > pt[1])) &&
      (pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi);
    if (crosses) inside = !inside;
  }
  return inside;
}

function ringsCross(aPts, bPts) {
  const na = aPts.length, nb = bPts.length;
  for (let i = 0; i < na; i++) {
    for (let j = 0; j < nb; j++) {
      if (segmentsIntersect(aPts[i], aPts[(i + 1) % na], bPts[j], bPts[(j + 1) % nb])) return true;
    }
  }
  return false;
}

// Normalise one ring: dedupe consecutive points within 1e-7 degrees, close
// it, then classify. wantsPositive: exterior true, hole false.
function normalizeRing(ring, wantsPositive, reasons, reasonCounts) {
  if (!Array.isArray(ring) || !ring.every(isPoint)) {
    return { pts: [], classification: classifyRing(ring), closed: false };
  }
  const wasClosedInput = ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1];
  let pts = uniquePoints(ring);
  // Remove consecutive duplicates within tolerance (cyclically too).
  const deduped = [];
  for (const p of pts) {
    const tail = deduped[deduped.length - 1];
    if (tail && Math.abs(p[0] - tail[0]) <= DEDUPE_EPS && Math.abs(p[1] - tail[1]) <= DEDUPE_EPS) {
      if (!reasons.includes('pointsDeduped')) reasons.push('pointsDeduped');
      bumpReason(reasonCounts, 'pointsDeduped');
      continue;
    }
    deduped.push([p[0], p[1]]);
  }
  if (deduped.length > 1) {
    const first = deduped[0], last = deduped[deduped.length - 1];
    if (Math.abs(first[0] - last[0]) <= DEDUPE_EPS && Math.abs(first[1] - last[1]) <= DEDUPE_EPS) {
      if (!reasons.includes('pointsDeduped')) reasons.push('pointsDeduped');
      bumpReason(reasonCounts, 'pointsDeduped');
      deduped.pop();
    }
  }
  pts = deduped;
  if (pts.length && !wasClosedInput) {
    if (!reasons.includes('ringClosed')) reasons.push('ringClosed');
    bumpReason(reasonCounts, 'ringClosed');
  }
  const classification = classifyRing(pts);
  const area = classification.signedArea;
  const wrongWinding = wantsPositive ? area <= 0 : area >= 0;
  if (pts.length && wrongWinding && area !== 0) {
    pts.reverse();
    if (!reasons.includes('windingFixed')) reasons.push('windingFixed');
    bumpReason(reasonCounts, 'windingFixed');
  }
  const closed = pts.length ? pts.concat([[pts[0][0], pts[0][1]]]) : [];
  return { pts, classification, closed };
}

function repairBuilding(feature) {
  const reasons = [];
  // Occurrence counts alongside the deduped reason tags, so callers can
  // tally per-point/per-hole counts instead of per-feature presence.
  const reasonCounts = {};
  const isFeature = feature && feature.type === 'Feature';
  const geometry = isFeature ? feature.geometry : feature;
  const properties = isFeature ? (feature.properties || {}) : {};
  if (!geometry || (geometry.type !== 'Polygon' && geometry.type !== 'MultiPolygon') || !Array.isArray(geometry.coordinates)) {
    return { action: 'dropped', reasons: ['degenerate'], reasonCounts, feature: null };
  }
  const inputPolygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  if (geometry.type === 'MultiPolygon' && inputPolygons.length > 1 && !reasons.includes('multipolygons')) {
    reasons.push('multipolygons');
  }

  const repairedPolygons = [];
  for (const polygon of inputPolygons) {
    if (!Array.isArray(polygon) || !polygon.length) {
      if (!reasons.includes('degenerate')) reasons.push('degenerate');
      continue;
    }
    const shell = normalizeRing(polygon[0], true, reasons, reasonCounts);
    // A collinear ring trivially "self-overlaps" its closing segment;
    // the honest drop reason there is degenerate. A bowtie (zero net
    // area through lobe cancellation, but not collinear) stays
    // self-intersecting.
    if (shell.classification.selfIntersects && !shell.classification.collinear) {
      if (!reasons.includes('selfIntersecting')) reasons.push('selfIntersecting');
      return { action: 'dropped', reasons, reasonCounts, feature: null };
    }
    if (shell.classification.degenerate || shell.pts.length < 3) {
      if (!reasons.includes('degenerate')) reasons.push('degenerate');
      return { action: 'dropped', reasons, reasonCounts, feature: null };
    }
    if (shell.classification.selfIntersects) {
      if (!reasons.includes('selfIntersecting')) reasons.push('selfIntersecting');
      return { action: 'dropped', reasons, reasonCounts, feature: null };
    }
    const keptRings = [shell.closed];
    for (let h = 1; h < polygon.length; h++) {
      const hole = normalizeRing(polygon[h], false, reasons, reasonCounts);
      if (hole.classification.selfIntersects && !hole.classification.collinear) {
        if (!reasons.includes('selfIntersecting')) reasons.push('selfIntersecting');
        return { action: 'dropped', reasons, reasonCounts, feature: null };
      }
      if (hole.classification.degenerate || hole.pts.length < 3) {
        if (!reasons.includes('holesDropped')) reasons.push('holesDropped');
        bumpReason(reasonCounts, 'holesDropped');
        continue;
      }
      if (hole.classification.selfIntersects) {
        if (!reasons.includes('selfIntersecting')) reasons.push('selfIntersecting');
        return { action: 'dropped', reasons, reasonCounts, feature: null };
      }
      const insideShell = pointInRing(hole.pts[0], shell.pts);
      const crossing = ringsCross(hole.pts, shell.pts);
      if (crossing) {
        // A hole crossing its shell is topologically invalid and cannot be
        // kept as valid geometry under the never-invent-shapes policy:
        // drop it, counted both as a crossing and as a dropped hole.
        if (!reasons.includes('holeCrossingShell')) reasons.push('holeCrossingShell');
        if (!reasons.includes('holesDropped')) reasons.push('holesDropped');
        bumpReason(reasonCounts, 'holeCrossingShell');
        bumpReason(reasonCounts, 'holesDropped');
        continue;
      }
      if (!insideShell) {
        if (!reasons.includes('holesDropped')) reasons.push('holesDropped');
        bumpReason(reasonCounts, 'holesDropped');
        continue;
      }
      keptRings.push(hole.closed);
    }
    repairedPolygons.push(keptRings);
  }

  if (!repairedPolygons.length) {
    if (!reasons.includes('degenerate')) reasons.push('degenerate');
    return { action: 'dropped', reasons, reasonCounts, feature: null };
  }

  const fixReasons = reasons.filter((r) => r !== 'multipolygons');
  const action = fixReasons.length ? 'repaired' : 'ok';
  const outGeometry = repairedPolygons.length === 1
    ? { type: 'Polygon', coordinates: repairedPolygons[0] }
    : { type: 'MultiPolygon', coordinates: repairedPolygons };
  return {
    action,
    reasons,
    reasonCounts,
    feature: {
      type: 'Feature',
      properties,
      geometry: outGeometry,
    },
  };
}

module.exports = { classifyRing, repairBuilding };
