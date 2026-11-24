const fs = require('node:fs');

let code = fs.readFileSync('captures/live/assets/index-BF0aHqAk.js', 'utf8');

const regex = /(?:anderson\s*mancini|mancini|sunag)/gi;
let match;
while ((match = regex.exec(code)) !== null) {
  const start = Math.max(0, match.index - 50);
  const end = Math.min(code.length, match.index + 50);
  console.log(`At ${match.index}:`, JSON.stringify(code.slice(start, end)));
}
