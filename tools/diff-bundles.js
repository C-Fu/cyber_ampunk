// Semantic diff of old (Wayback 2026-10-15) vs new (live 2026-11-23) game bundle.
const fs = require('node:fs');
const old = fs.readFileSync('captures/wayback/assets/index-CWmbkX4C.js', 'utf8');
const nw = fs.readFileSync('captures/live/index-BF0aHqAk.js', 'utf8');

function briefs(s) {
  return [...s.matchAll(/brief:"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]).sort();
}
const bo = briefs(old), bn = briefs(nw);
console.log('brief texts old:', bo.length, 'new:', bn.length, 'identical:', JSON.stringify(bo) === JSON.stringify(bn));
if (JSON.stringify(bo) !== JSON.stringify(bn)) {
  console.log('added:', bn.filter((x) => !bo.includes(x)));
  console.log('removed:', bo.filter((x) => !bn.includes(x)));
}

function mnames(s) {
  return [...s.matchAll(/name:"([A-Z][A-Za-z' -]+)",tier/g)].map((m) => m[1]).sort();
}
console.log('mission names identical:', JSON.stringify(mnames(old)) === JSON.stringify(mnames(nw)));

// sigil entries: id + anchor
function sigils(s) {
  return [...s.matchAll(/id:"([a-z0-9-]+)",icon:"([^"]+)",name:"([^"]+)"/g)].map((m) => m[1] + ':' + m[2] + ':' + m[3]).sort();
}
const so = sigils(old), sn = sigils(nw);
console.log('sigils old:', so.length, 'new:', sn.length, 'identical:', JSON.stringify(so) === JSON.stringify(sn));

// car physics spec keys
function cars(s) {
  return [...s.matchAll(/"(tachyon|tsurugi|velora|raijin|vanta|katana|chrysalis|quadra[a-z-]*)":\{mass/g)].map((m) => m[1]).sort();
}
console.log('car specs old:', JSON.stringify(cars(old)));
console.log('car specs new:', JSON.stringify(cars(nw)));

// routes/races: count gate arrays
for (const [lbl, s] of [['old', old], ['new', nw]]) {
  const gates = (s.match(/gates:\[|checkpoints:\[/g) || []).length;
  console.log(lbl, 'gate arrays:', gates);
}

// version/build markers
for (const [lbl, s] of [['old', old], ['new', nw]]) {
  const v = s.match(/(?:version|VERSION)["']?\s*[:=]\s*["']([0-9][0-9a-z.\-]*)["']/);
  console.log(lbl, 'version marker:', v && v[1]);
}

// feature flags
for (const [lbl, s] of [['old', old], ['new', nw]]) {
  const ff = [...s.matchAll(/missions:(!0|!1|true|false)/g)].map((m) => m[1]);
  console.log(lbl, 'missions flag occurrences:', ff.join(','));
}
