// Validate the five captured data-format originals against their zod schemas,
// plus negative in-memory cases proving field-level rejection (DOCS-04).
// Exit codes: 0 = all pass + all negatives reject, 1 = failure, 2 = harness error.
const fs = require('node:fs');
const process = require('node:process');
const { missionsSchema } = require('./schemas/missions-schema.js');
const { racesSchema } = require('./schemas/races-schema.js');
const { sigilsSchema } = require('./schemas/sigils-schema.js');
const { playlistSchema } = require('./schemas/playlist-schema.js');
const { voiceManifestSchema } = require('./schemas/voice-manifest-schema.js');

const FILES = [
  { path: 'data/missions.json', label: 'missions.json', schema: missionsSchema },
  { path: 'data/races.json', label: 'races.json', schema: racesSchema },
  { path: 'data/sigils.json', label: 'sigils.json', schema: sigilsSchema },
  { path: 'captures/live/audio/radio/playlist.json', label: 'playlist.json', schema: playlistSchema },
  { path: 'captures/live/audio/voice/manifest.json', label: 'voice manifest', schema: voiceManifestSchema },
];

function negative(name, schema, data, expectPath) {
  const r = schema.safeParse(data);
  if (r.success) {
    console.log(`NEGATIVE FAIL: ${name} was ACCEPTED`);
    return false;
  }
  const paths = r.error.issues.map((i) => i.path.join('.'));
  const hit = paths.some((p) => p === expectPath || p.startsWith(expectPath + '.') || p.startsWith(expectPath));
  console.log(`negative ${name}: rejected at [${paths.join(', ')}]`);
  return hit;
}

(async () => {
  let ok = true;

  for (const f of FILES) {
    const data = JSON.parse(fs.readFileSync(f.path, 'utf8'));
    const r = f.schema.safeParse(data);
    if (r.success) console.log(`${f.label}: OK`);
    else {
      console.log(`${f.label}: ISSUES`);
      for (const i of r.error.issues.slice(0, 5)) console.log(`  ${i.path.join('.') || '(root)'}: ${i.message}`);
      ok = false;
    }
  }

  // In-memory negatives (originals untouched)
  const missions = JSON.parse(fs.readFileSync('data/missions.json', 'utf8'));
  const m1 = JSON.parse(JSON.stringify(missions)); m1[0].from = 'bogus';
  ok = negative('mission from enum', missionsSchema, m1, '0.from') && ok;

  const playlist = JSON.parse(fs.readFileSync('captures/live/audio/radio/playlist.json', 'utf8'));
  const p1 = JSON.parse(JSON.stringify(playlist)); p1.tracks[0].duration = 'x';
  ok = negative('playlist track duration type', playlistSchema, p1, 'tracks.0.duration') && ok;

  const vm = JSON.parse(fs.readFileSync('captures/live/audio/voice/manifest.json', 'utf8'));
  const v1 = JSON.parse(JSON.stringify(vm));
  const firstKey = Object.keys(v1.lines)[0];
  v1.lines[firstKey].dur = 'slow';
  ok = negative('voice line dur type', voiceManifestSchema, v1, `lines.${firstKey}.dur`) && ok;

  const sigils = JSON.parse(fs.readFileSync('data/sigils.json', 'utf8'));
  const s1 = JSON.parse(JSON.stringify(sigils)); s1[0].anchor = [1, 2, 3];
  ok = negative('sigil anchor arity', sigilsSchema, s1, '0.anchor') && ok;

  console.log(ok ? 'RESULT: all data-schema checks passed' : 'RESULT: DATA-SCHEMA CHECKS FAILED');
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
