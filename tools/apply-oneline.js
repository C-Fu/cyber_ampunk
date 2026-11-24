const fs = require('node:fs');

const files = [
  'captures/live/assets/index-BF0aHqAk.js',
  'captures/live/index-BF0aHqAk.js',
  'mods/ampang/overlay/assets/index-BF0aHqAk.js',
  'mods/ampang/overlay/index-BF0aHqAk.js',
];

const target = `<h1 class="intro-brand" aria-label="CYBER_AMPUNK">
        <span class="intro-brand-line">CYBER_</span>
        <span class="intro-brand-line intro-brand-line--accent">AMPUNK</span>
      </h1>`;

const replacement = `<h1 class="intro-brand" style="flex-direction:row;justify-content:center;white-space:nowrap;gap:0;" aria-label="CYBER_AMPUNK"><span class="intro-brand-line" style="font-size:clamp(1.6rem,min(6.2vw,8.5vh),4.25rem);">CYBER_</span><span class="intro-brand-line intro-brand-line--accent" style="font-size:clamp(1.6rem,min(6.2vw,8.5vh),4.25rem);">AMPUNK</span></h1>`;

for (const file of files) {
  if (!fs.existsSync(file)) {
    console.warn(`File not found: ${file}`);
    continue;
  }
  let content = fs.readFileSync(file, 'utf8');
  if (content.includes(target)) {
    content = content.replace(target, replacement);
    fs.writeFileSync(file, content, 'utf8');
    console.log(`Updated: ${file}`);
  } else {
    console.error(`Target not found in: ${file}`);
  }
}
