const fs = require('fs');
const s = fs.readFileSync('index.js', 'utf8');

function balanced(start) {
  const open = s[start];
  const close = open === '[' ? ']' : open === '{' ? '}' : null;
  let d = 0, inStr = null, esc = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (esc) { esc = false; continue; }
    if (inStr) { if (c === '\\') esc = true; else if (c === inStr) inStr = null; continue; }
    if (c === '"' || c === "'") { inStr = c; continue; }
    if (c === open) d++; else if (c === close) { d--; if (d === 0) return i; }
  }
  return -1;
}

function arrAt(needle, name) {
  const i = s.indexOf(needle);
  if (i < 0) return null;
  const b = s.indexOf('[', i);
  const e = balanced(b);
  return { name, text: s.slice(b, e + 1) };
}

function toJS(text) {
  // resolve bare identifiers (e.g. Nn=Math.PI/180 consts) to numeric literals where trivial
  let t = text.replace(/(?<![\w$])Nn(?![\w$])/g, 'Math.PI/180');
  return (0, eval)('(' + t + ')');
}
// races objects spread ...mn; make spread resolve by defining mn etc. before eval
globalThis.mn = { icon: 'sports_esports', from: 'rio', race: true };
globalThis.of = { pace: 46, slack: 12 };
globalThis.Ga = { pace: 52, slack: 10 };
globalThis.QN = { pace: 58, slack: 8 };

// prelude shared consts before races (mn, of, Ga, QN etc.)
const hcIdx = s.indexOf('hc=[{');
const preludeStart = s.lastIndexOf('mn={', hcIdx);
const prelude = s.slice(preludeStart, hcIdx); // "mn={...},of={...},Ga=...,QN=...,"
const preludeDefs = prelude.replace(/,$/, '');
const data = {};
try { (0, eval)('(' + preludeDefs + ')'); console.log('prelude ok'); }
catch (e) { console.log('prelude fail', e.message); }
// expose mn/of/Ga/QN via globalThis assignments instead:
const vars = {};
prelude.split('},').forEach((chunk, idx, arr) => {
  const m = chunk.match(/^([A-Za-z_$][\w$]*)=\{/) || chunk.match(/^([A-Za-z_$][\w$]*)=(\[[\s\S]*?\])$/);
  if (m) vars[m[1]] = chunk.slice(m[1].length + 1) + (idx < arr.length - 1 && chunk.endsWith('{') === false && !chunk.endsWith('}') && !chunk.endsWith(']') ? '' : '');
});
// simpler: eval each assignment onto globalThis
prelude.split(',').reduce((acc, part) => part, '');
function evalPrelude() {
  // split on top-level commas
  let d = 0, inStr = null, esc = false, start = 0;
  const parts = [];
  for (let i = 0; i < prelude.length; i++) {
    const c = prelude[i];
    if (esc) { esc = false; continue; }
    if (inStr) { if (c === '\\') esc = true; else if (c === inStr) inStr = null; continue; }
    if (c === '"' || c === "'") { inStr = c; continue; }
    if (c === '{' || c === '[') d++;
    if (c === '}' || c === ']') d--;
    if (c === ',' && d === 0) { parts.push(prelude.slice(start, i)); start = i + 1; }
  }
  parts.push(prelude.slice(start).replace(/,$/, ''));
  for (const p of parts) {
    const m = p.match(/^([A-Za-z_$][\w$]*)=([\s\S]+)$/);
    if (m) {
      let expr = m[2];
      if (expr === 'E2') globalThis[m[1]] = 'sports_esports';
      else try { globalThis[m[1]] = (0, eval)('(' + expr + ')'); } catch (e) { console.log('var fail', m[1], e.message); }
    }
  }
}
evalPrelude();
for (const [needle, name] of [['hm=[{', 'missions'], ['hc=[{', 'races'], ['ba=[{', 'sigils']]) {
  const r = arrAt(needle, name);
  if (!r) { console.log('missing', name); continue; }
  try {
    const v = toJS(r.text);
    data[name] = v;
    console.log(name, Array.isArray(v) ? v.length : 'obj');
  } catch (e) {
    console.log(name, 'parse fail', e.message);
    fs.writeFileSync(name + '-raw.txt', r.text);
  }
}

// Car specs are comma-declared consts: const Nn=Math.PI/180,Fu={...},<var>={...car...},...
const carRe = /([A-Za-z_$][\w$]*)=\{name:"[^"]+",modelPath:"\/models\/game\/[^"]+"/g;
let cm; const carEntries = []; const rawCars = [];
while ((cm = carRe.exec(s))) {
  const objStart = s.indexOf('{', cm.index);
  const objEnd = balanced(objStart);
  if (objEnd < 0) continue;
  const raw = s.slice(objStart, objEnd + 1);
  rawCars.push('/* ' + cm[1] + ' */\n' + raw + '\n');
  try { carEntries.push(toJS(raw)); } catch (e) { console.log('car eval fail (kept raw)', cm[1], e.message); }
}
data.cars = carEntries;
fs.writeFileSync('car-specs-raw.js', rawCars.join('\n'));
console.log('cars parsed', carEntries.length, 'raw', rawCars.length);

fs.writeFileSync('game-data.json', JSON.stringify(data, null, 2));
console.log('written game-data.json', fs.statSync('game-data.json').size);
