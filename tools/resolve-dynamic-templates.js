// Resolve dynamic asset templates by finding the identifier arrays that feed them.
const fs = require('node:fs');
const s = fs.readFileSync(process.argv[2], 'utf8');

function show(label, re, context = 200) {
  let m;
  const seen = new Set();
  while ((m = re.exec(s))) {
    const i = m.index;
    const snippet = s.slice(Math.max(0, i - context), i + 120).replace(/\n/g, ' ');
    seen.add(snippet);
  }
  console.log('=== ' + label + ' (' + seen.size + ' sites)');
  for (const x of [...seen].slice(0, 4)) console.log(x + '\n---');
}

// sigil svg template: /models/game/sigils/${r}.svg — find what r iterates over
show('sigil svg', /\/models\/game\/sigils\/\$\{/g, 400);
// story textures
show('story webp', /\/textures\/story\/\$\{/g, 400);
// audio ui
show('audio ui', /\/audio\/ui\//g, 300);
// audio voice
show('audio voice', /\/audio\/voice/g, 400);
// city models
show('city models', /\/models\/game\/city\//g, 400);
// screens textures
show('screens', /\/textures\/screens\//g, 300);
