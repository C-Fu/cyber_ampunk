// Snap out-of-bounds mission waypoints, race gates, and sigils onto Ampang roads
const fs = require('fs');

const ampMap = JSON.parse(fs.readFileSync('mods/ampang/overlay/maps/ampang/map.json', 'utf8'));
const bounds = ampMap.bounds || { minX: -1200, maxX: 1200, minZ: -1000, maxZ: 1000 };
const margin = 50; // Keep at least 50 units inside map boundary

// Extract all road line segments
const segments = [];
for (const road of ampMap.roads) {
  const pts = road.points;
  for (let i = 0; i < pts.length - 1; i++) {
    segments.push({
      p0: pts[i],
      p1: pts[i + 1],
      width: road.width || 12
    });
  }
}
console.log(`Loaded ${segments.length} road segments from Ampang map.`);

// Project point (px, pz) to nearest line segment
function projectToSegment(px, pz, [x0, z0], [x1, z1]) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const lenSq = dx * dx + dz * dz;
  if (lenSq === 0) return [x0, z0];
  let t = ((px - x0) * dx + (pz - z0) * dz) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return [x0 + t * dx, z0 + t * dz];
}

function snapToRoads(x, z) {
  const isOut = x < bounds.minX + margin || x > bounds.maxX - margin ||
                z < bounds.minZ + margin || z > bounds.maxZ - margin;
  if (!isOut) return [x, z];

  let bestDistSq = Infinity;
  let bestPt = [x, z];

  for (const seg of segments) {
    const proj = projectToSegment(x, z, seg.p0, seg.p1);
    const dSq = (proj[0] - x) * (proj[0] - x) + (proj[1] - z) * (proj[1] - z);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestPt = [Math.round(proj[0] * 10) / 10, Math.round(proj[1] * 10) / 10];
    }
  }
  return bestPt;
}

// 1. Process missions
const missions = JSON.parse(fs.readFileSync('data/missions.json', 'utf8'));
let snappedMissionsCount = 0;
const missionsAmpang = missions.map(m => {
  const copy = JSON.parse(JSON.stringify(m));
  const [sx, sz] = copy.start;
  const newStart = snapToRoads(sx, sz);
  if (newStart[0] !== sx || newStart[1] !== sz) {
    snappedMissionsCount++;
    copy.start = newStart;
  }
  if (Array.isArray(copy.route)) {
    copy.route = copy.route.map(pt => {
      if (Array.isArray(pt)) {
        const snapped = snapToRoads(pt[0], pt[1]);
        if (snapped[0] !== pt[0] || snapped[1] !== pt[1]) snappedMissionsCount++;
        return snapped;
      } else if (pt && pt.at) {
        const snapped = snapToRoads(pt.at[0], pt.at[1]);
        if (snapped[0] !== pt.at[0] || snapped[1] !== pt.at[1]) snappedMissionsCount++;
        pt.at = snapped;
        return pt;
      }
      return pt;
    });
  }
  return copy;
});
console.log(`Snapped ${snappedMissionsCount} mission coordinates for Ampang.`);

// 2. Process races
const races = JSON.parse(fs.readFileSync('data/races.json', 'utf8'));
let snappedRacesCount = 0;
const racesAmpang = races.map(r => {
  const copy = JSON.parse(JSON.stringify(r));
  const [sx, sz] = copy.start;
  const newStart = snapToRoads(sx, sz);
  if (newStart[0] !== sx || newStart[1] !== sz) {
    snappedRacesCount++;
    copy.start = newStart;
  }
  if (Array.isArray(copy.route)) {
    copy.route = copy.route.map(pt => {
      if (Array.isArray(pt)) {
        const snapped = snapToRoads(pt[0], pt[1]);
        if (snapped[0] !== pt[0] || snapped[1] !== pt[1]) snappedRacesCount++;
        return snapped;
      } else if (pt && pt.at) {
        const snapped = snapToRoads(pt.at[0], pt.at[1]);
        if (snapped[0] !== pt.at[0] || snapped[1] !== pt.at[1]) snappedRacesCount++;
        pt.at = snapped;
        return pt;
      }
      return pt;
    });
  }
  return copy;
});
console.log(`Snapped ${snappedRacesCount} race gate coordinates for Ampang.`);

// 3. Process sigils
const sigils = JSON.parse(fs.readFileSync('data/sigils.json', 'utf8'));
let snappedSigilsCount = 0;
const sigilsAmpang = sigils.map(s => {
  const copy = JSON.parse(JSON.stringify(s));
  const [ax, az] = copy.anchor;
  const newAnchor = snapToRoads(ax, az);
  if (newAnchor[0] !== ax || newAnchor[1] !== az) {
    snappedSigilsCount++;
    copy.anchor = newAnchor;
  }
  return copy;
});
console.log(`Snapped ${snappedSigilsCount} sigil coordinates for Ampang.`);

fs.writeFileSync('data/missions-ampang.json', JSON.stringify(missionsAmpang, null, 2));
fs.writeFileSync('data/races-ampang.json', JSON.stringify(racesAmpang, null, 2));
fs.writeFileSync('data/sigils-ampang.json', JSON.stringify(sigilsAmpang, null, 2));
console.log('Successfully wrote Ampang datasets to data/!');
