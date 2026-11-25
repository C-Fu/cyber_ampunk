// Validate that all coordinates in Ampang datasets are strictly inside bounds
const fs = require('fs');

const ampMap = JSON.parse(fs.readFileSync('mods/ampang/overlay/maps/ampang/map.json', 'utf8'));
const bounds = ampMap.bounds || { minX: -1200, maxX: 1200, minZ: -1000, maxZ: 1000 };

const m = JSON.parse(fs.readFileSync('data/missions-ampang.json', 'utf8'));
const r = JSON.parse(fs.readFileSync('data/races-ampang.json', 'utf8'));
const s = JSON.parse(fs.readFileSync('data/sigils-ampang.json', 'utf8'));

let outCount = 0;
function check(label, x, z) {
  if (x < bounds.minX || x > bounds.maxX || z < bounds.minZ || z > bounds.maxZ) {
    console.error(`OUT OF BOUNDS: ${label} at [${x}, ${z}] (bounds: ${JSON.stringify(bounds)})`);
    outCount++;
  }
}

m.forEach(item => {
  check(`Mission ${item.id} start`, item.start[0], item.start[1]);
  if (Array.isArray(item.route)) {
    item.route.forEach((pt, i) => {
      const coord = Array.isArray(pt) ? pt : (pt && pt.at ? pt.at : null);
      if (coord) check(`Mission ${item.id} route[${i}]`, coord[0], coord[1]);
    });
  }
});

r.forEach(item => {
  check(`Race ${item.id} start`, item.start[0], item.start[1]);
  if (Array.isArray(item.route)) {
    item.route.forEach((pt, i) => {
      const coord = Array.isArray(pt) ? pt : (pt && pt.at ? pt.at : null);
      if (coord) check(`Race ${item.id} route[${i}]`, coord[0], coord[1]);
    });
  }
});

s.forEach(item => {
  check(`Sigil ${item.id}`, item.anchor[0], item.anchor[1]);
});

console.log(`TOTAL OUT-OF-BOUNDS IN AMPANG DATASETS: ${outCount}`);
if (outCount > 0) {
  process.exit(1);
} else {
  console.log('SUCCESS: 100% of Ampang missions, races, and sigils are inside bounds!');
}
