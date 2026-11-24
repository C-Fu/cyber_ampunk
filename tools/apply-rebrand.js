// Automated rebrand script: applies the CYBER_AMPUNK title, ://BY C-Fu subtitle,
// through the looking glass kicker, and purges all mentions of Anderson Mancini and Sunag.
const fs = require('node:fs');
const path = require('node:path');

function rebrandBundle(filePath) {
  let code = fs.readFileSync(filePath, 'utf8');

  // Title screen kicker
  code = code.replace(
    '<p class="intro-kicker">through the glass</p>',
    '<p class="intro-kicker">through the looking glass</p>'
  );

  // Title screen brand & credit
  code = code.replace(
    '<h1 class="intro-brand" aria-label="THREEJS-PUNK">\n        <span class="intro-brand-line">THREEJS</span>\n        <span class="intro-brand-line intro-brand-line--accent">PUNK</span>\n      </h1>',
    '<h1 class="intro-brand" aria-label="CYBER_AMPUNK">\n        <span class="intro-brand-line">CYBER_</span>\n        <span class="intro-brand-line intro-brand-line--accent">AMPUNK</span>\n      </h1>'
  );
  code = code.replace(
    '<p class="intro-credit">Anderson Mancini · Sunag</p>',
    '<p class="intro-credit">://BY C-Fu</p>'
  );

  // About modal brand & credits
  code = code.replace(
    '<p class="about-brand-title">THREEJS-PUNK</p>',
    '<p class="about-brand-title">CYBER_AMPUNK</p>'
  );
  code = code.replace(
    '<small class="about-brand-subtitle">BY ANDERSON MANCINI &amp; SUNAG</small>',
    '<small class="about-brand-subtitle">://BY C-Fu</small>'
  );
  code = code.replace(
    '<p class="about-lead">\n              Threejs-Punk drops you into a rain-soaked alley',
    '<p class="about-lead">\n              Cyber_Ampunk drops you into a rain-soaked alley'
  );
  code = code.replace(
    '<button type="button" class="refresh-button-panel about-link-anderson">\n            Anderson Mancini\n          </button>',
    '<button type="button" class="refresh-button-panel about-link-cfu">\n            C-Fu\n          </button>'
  );
  code = code.replace(
    '<button type="button" class="refresh-button-panel about-link-sunag">\n            Sunag\n          </button>',
    '<button type="button" class="refresh-button-panel about-link-extra" style="display:none">\n          </button>'
  );
  // Also handle already transformed if re-running
  code = code.replace(/about-link-anderson/g, 'about-link-cfu');
  code = code.replace(/about-link-sunag/g, 'about-link-extra');

  code = code.replace(
    '<p class="about-model-credits">\n          By Anderson Mancini &amp; Sunag\n        </p>',
    '<p class="about-model-credits">\n          ://BY C-Fu\n        </p>'
  );

  // Clear external author website link
  code = code.replace(
    'https://andersonmancini.dev',
    '#'
  );

  // Garage and Achievements modals
  code = code.replace(
    '<div><p>THREEJS-PUNK</p><h2>GARAGE</h2></div>',
    '<div><p>CYBER_AMPUNK</p><h2>GARAGE</h2></div>'
  );
  code = code.replace(
    '<div><p>THREEJS-PUNK</p><h2>ACHIEVEMENTS</h2></div>',
    '<div><p>CYBER_AMPUNK</p><h2>ACHIEVEMENTS</h2></div>'
  );

  fs.writeFileSync(filePath, code, 'utf8');
  console.log(`Rebranded ${filePath}`);
}

function rebrandHtml(filePath) {
  let html = fs.readFileSync(filePath, 'utf8');

  // Title
  html = html.replace(
    /<title>.*<\/title>/,
    '<title>CYBER_AMPUNK | Cyberpunk Driving Game in WebGPU</title>'
  );

  // Meta author / creator / publisher
  html = html.replace(/content="Anderson Mancini and Sunag"/g, 'content="C-Fu"');
  html = html.replace(/content="Anderson Mancini"/g, 'content="C-Fu"');
  html = html.replace(/content="@andersonmancini"/g, 'content="@C-Fu"');
  html = html.replace(/https:\/\/andersonmancini\.dev\/?/g, '#');

  // Threejs-Punk Drive -> CYBER_AMPUNK in titles, og, twitter, schema
  html = html.replace(/Threejs-Punk Drive \| Cyberpunk driving game in WebGPU & Three\.js by Anderson Mancini and Sunag/g, 'CYBER_AMPUNK | Cyberpunk Driving Game in WebGPU');
  html = html.replace(/Threejs-Punk Drive — Cyberpunk Three\.js game: a Quadra sports car on a wet neon street at night/g, 'CYBER_AMPUNK — Cyberpunk WebGPU Driving Game');
  html = html.replace(/Threejs-Punk Drive/g, 'CYBER_AMPUNK');
  html = html.replace(/Threejs-Punk/g, 'CYBER_AMPUNK');

  // Clean remaining author mentions in descriptions
  html = html.replace(/by Anderson Mancini and Sunag\.?/gi, '');
  html = html.replace(/by Anderson Mancini, Sunag\.?/gi, '');
  html = html.replace(/Anderson Mancini, Sunag/gi, 'C-Fu');

  // Schema.org JSON-LD clean
  html = html.replace(
    /{\s*"@type":\s*"Person",\s*"name":\s*"Anderson Mancini"[\s\S]*?{\s*"@type":\s*"Person",\s*"name":\s*"Sunag"\s*}\s*\]/g,
    '{\n            "@type": "Person",\n            "name": "C-Fu"\n          }\n        ]'
  );

  // Noscript
  html = html.replace(
    /Threejs-Punk Drive — a cyberpunk driving game in WebGPU and Three\.js by Anderson Mancini and Sunag\./,
    'CYBER_AMPUNK — a cyberpunk driving game in WebGPU.'
  );

  fs.writeFileSync(filePath, html, 'utf8');
  console.log(`Rebranded ${filePath}`);
}

function rebrandManifest(filePath) {
  let json = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  json.name = 'CYBER_AMPUNK';
  json.short_name = 'CYBER_AMPUNK';
  fs.writeFileSync(filePath, JSON.stringify(json, null, 2) + '\n');
  console.log(`Rebranded ${filePath}`);
}

// Apply to captures/live
rebrandBundle('captures/live/assets/index-BF0aHqAk.js');
rebrandBundle('captures/live/index-BF0aHqAk.js');
rebrandHtml('captures/live/index.html');
rebrandManifest('captures/live/manifest.webmanifest');

// Ensure overlay mirrors the rebranded bundle, html, and manifest
const overlayDir = 'mods/ampang/overlay';
fs.mkdirSync(path.join(overlayDir, 'assets'), { recursive: true });
fs.copyFileSync('captures/live/assets/index-BF0aHqAk.js', path.join(overlayDir, 'assets', 'index-BF0aHqAk.js'));
fs.copyFileSync('captures/live/index-BF0aHqAk.js', path.join(overlayDir, 'index-BF0aHqAk.js'));
fs.copyFileSync('captures/live/index.html', path.join(overlayDir, 'index.html'));
fs.copyFileSync('captures/live/manifest.webmanifest', path.join(overlayDir, 'manifest.webmanifest'));

console.log('Rebrand applied successfully across captures/live and mods/ampang/overlay!');
