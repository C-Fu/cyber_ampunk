const fs = require('node:fs');

let code = fs.readFileSync('captures/live/assets/index-BF0aHqAk.js', 'utf8');

const checks = [
  '<p class="intro-kicker">through the glass</p>',
  '<h1 class="intro-brand" aria-label="THREEJS-PUNK">',
  '<span class="intro-brand-line">THREEJS</span>',
  '<p class="intro-credit">Anderson Mancini · Sunag</p>',
  '<small class="about-brand-subtitle">BY ANDERSON MANCINI &amp; SUNAG</small>',
  'By Anderson Mancini &amp; Sunag',
  '<div><p>THREEJS-PUNK</p><h2>GARAGE</h2></div>',
  '<div><p>THREEJS-PUNK</p><h2>ACHIEVEMENTS</h2></div>'
];

for (const c of checks) {
  console.log(code.includes(c) ? 'FOUND:' : 'MISSING:', c);
}
