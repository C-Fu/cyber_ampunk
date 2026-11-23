// Extract every statically-referenced asset path and dynamic path template
// from the live bundle, to build the current full asset list.
const fs = require('node:fs');
const path = require('node:path');

const bundlePath = process.argv[2];
const s = fs.readFileSync(bundlePath, 'utf8');

const statics = new Set();

// plain string literals
for (const p of [
  /\/audio\/[a-zA-Z0-9_/.-]+/g,
  /\/models\/[a-zA-Z0-9_/.-]+/g,
  /\/textures\/[a-zA-Z0-9_/.-]+/g,
  /\/hdri\/[a-zA-Z0-9_/.-]+/g,
  /\/[a-zA-Z0-9_-]+\.(?:mp3|wav|webp|png|jpg|json|hdr|glb|svg|gltf|bin|ktx2)/g,
]) {
  (s.match(p) || []).forEach((x) => statics.add(x));
}

// Vite hashed chunks referenced as bare names (./name-HASH.ext) and via assets/
for (const p of [
  /['"]\.?\/?(?:assets\/)?([a-zA-Z0-9_]+-[A-Za-z0-9_-]{8})\.(wasm|js)['"]/g,
]) {
  let m;
  while ((m = p.exec(s))) statics.add(`/assets/${m[1]}.${m[2]}`);
}

// hash-suffixed decoder/worklet names (they resolve under /assets/)
for (const p of [
  /(?:basis_transcoder|draco_decoder|draco_wasm_wrapper)-[A-Za-z0-9_-]{8}/g,
  /worklet-[A-Za-z0-9_]{8}/g,
]) {
  (s.match(p) || []).forEach((x) => {
    // only add when it appears near a file extension in source
    const ext = /\.(wasm|js)/.test(x) ? '' : '';
    statics.add(`/assets/${x}${ext ? '' : ''}`);
  });
}

// dynamic templates — these enumerate from data arrays; capture the template and
// the identifier list feeding them so the downloader can enumerate later
const templates = new Set();
for (const p of [
  /\/textures\/story\/\$\{[^}]+\}[^'"`]*/g,
  /\/models\/game\/sigils\/\$\{[^}]+\}[^'"`]*/g,
  /\/audio\/voice[^'"`]*/g,
  /\/audio\/ui\/[^'"`]*/g,
  /\/models\/game\/city\/[^'"`]*/g,
  /\/textures\/screens\/[^'"`]*/g,
]) {
  (s.match(p) || []).forEach((x) => templates.add(x));
}

// remove directory-only entries (ending with /)
const out = [...statics].filter((x) => !/\/$/.test(x)).sort();
console.log('STATIC PATHS (' + out.length + '):');
console.log(out.join('\n'));
console.log('\nDYNAMIC TEMPLATES:');
console.log([...templates].sort().join('\n'));
