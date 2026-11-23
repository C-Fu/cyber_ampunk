const fs = require('fs');
const s = fs.readFileSync('index.js', 'utf8');
function balanced(start) {
  const open = s[start];
  const close = open === '[' ? ']' : open === '{' ? '}' : null;
  let d = 0, ins = null, esc = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (esc) { esc = false; continue; }
    if (ins) { if (c === '\\') esc = true; else if (c === ins) ins = null; continue; }
    if (c === '"' || c === "'") { ins = c; continue; }
    if (c === open) d++; else if (c === close) { d--; if (d === 0) return i; }
  }
  return -1;
}
let out = '';
// base spec Fu
{
  const o = s.indexOf('{name:"Quadra Turbo-R"');
  const e = balanced(o);
  out += '/* BASE Fu = Quadra Turbo-R (all other cars patch this via mh(Fu, {...}) overrides) */\n' + s.slice(o, e + 1) + '\n\n';
}
// override patches: mh(Fu,{name:"X",...})
const re = /mh\(Fu,\{/g; let m;
while ((m = re.exec(s))) {
  const o = s.indexOf('{', m.index);
  const e = balanced(o);
  out += '/* override via mh(Fu,{...}) @' + m.index + ' */\n' + s.slice(o, e + 1) + '\n\n';
}
fs.writeFileSync('carspecs.txt', out);
console.log('overrides:', out.match(/\/\* override/g)?.length ?? 0);
