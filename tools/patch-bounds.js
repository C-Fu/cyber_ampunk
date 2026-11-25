const fs = require('fs');

const mAmpang = JSON.parse(fs.readFileSync('data/missions-ampang.json', 'utf8'));
const rAmpang = JSON.parse(fs.readFileSync('data/races-ampang.json', 'utf8'));
const sAmpang = JSON.parse(fs.readFileSync('data/sigils-ampang.json', 'utf8'));

// Build coordinate override maps by id
const missionOverrides = {};
mAmpang.forEach(m => {
  missionOverrides[m.id] = { start: m.start, route: m.route };
});

const raceOverrides = {};
rAmpang.forEach(r => {
  raceOverrides[r.id] = { start: r.start, route: r.route };
});

const sigilOverrides = {};
sAmpang.forEach(s => {
  sigilOverrides[s.id] = { anchor: s.anchor };
});

function patchFile(filePath) {
  let content = fs.readFileSync(filePath, 'utf8');

  // Inject coordinate remapper function once before missions/races/sigils are combined
  // Find 'bb=[...Gf,...pl]'
  const target = 'bb=[...Gf,...pl]';
  if (!content.includes(target)) {
    console.error('Target bb=[...Gf,...pl] not found in', filePath);
    return;
  }

  // Create compact lookup injection
  const injection = `
(function(){
  const isAmpang = (typeof location !== "undefined" && new URLSearchParams(location.search).get("map") === "ampang");
  if (!isAmpang) return;
  const MO = ${JSON.stringify(missionOverrides)};
  const RO = ${JSON.stringify(raceOverrides)};
  const SO = ${JSON.stringify(sigilOverrides)};
  Gf.forEach(m => { if (MO[m.id]) { m.start = MO[m.id].start; m.route = MO[m.id].route; } });
  pl.forEach(r => { if (RO[r.id]) { r.start = RO[r.id].start; r.route = RO[r.id].route; } });
  ko.forEach(s => { if (SO[s.id]) { s.anchor = SO[s.id].anchor; } });
})();
`;

  // Place immediately after ko is defined and before bb is populated
  // Find 'VT=new Map(ko.map(r=>[r.id,r]))'
  const postKo = 'VT=new Map(ko.map(r=>[r.id,r]))';
  if (content.includes(postKo)) {
    content = content.replace(postKo, postKo + ';' + injection);
    console.log('Successfully injected Ampang coordinate remapper into', filePath);
    fs.writeFileSync(filePath, content);
  } else {
    console.error('postKo marker not found in', filePath);
  }
}

patchFile('captures/live/assets/index-BF0aHqAk.js');
patchFile('mods/ampang/overlay/assets/index-BF0aHqAk.js');
console.log('Bundle coordinate patches applied!');
