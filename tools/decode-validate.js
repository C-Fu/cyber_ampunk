// Offline decode validation: prove the game's pinned Basis transcoder
// (captures/live/libs/basis/) accepts a KTX2 file before any browser attempt.
// Usage: node tools/decode-validate.js <file.ktx2> [more.ktx2 ...]
// Exit codes: 0 = all transcode, 1 = failure, 2 = harness error.
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');

const LIB = path.resolve(__dirname, '..', 'captures', 'live', 'libs', 'basis');
let basisModule = null;

async function getModule() {
  if (basisModule) return basisModule;
  const BASIS = require(path.join(LIB, 'basis_transcoder.js'));
  basisModule = await BASIS({ locateFile: (f) => path.join(LIB, f) });
  if (typeof basisModule.initializeBasis === 'function') basisModule.initializeBasis();
  return basisModule;
}

async function validate(file) {
  const module = await getModule();
  // KTX2File takes the file bytes in its constructor (the game's own usage:
  // new t.KTX2File(new Uint8Array(buffer)), deobfuscated/index.js).
  const bytes = new Uint8Array(fs.readFileSync(file));
  const basisFile = new module.KTX2File(bytes);
  const levels = basisFile.getLevels();
  const width = basisFile.getWidth();
  const height = basisFile.getHeight();
  if (!basisFile.isValid()) {
    return { file, ok: false, error: 'invalid KTX2 file (isValid false)' };
  }
  if (!basisFile.startTranscoding()) {
    return { file, ok: false, error: 'startTranscoding failed' };
  }
  // Transcode level 0 to RGBA32 (transferable proof the decoder accepts it).
  const dstSize = width * height * 4;
  const dst = new Uint8Array(dstSize);
  const transcoded = basisFile.transcodeImage(dst, 0, 0, 0, 1, 0 /* RGBA32 */, 0, -1);
  return {
    file,
    ok: !!transcoded,
    levels,
    width,
    height,
    error: transcoded ? null : 'transcodeImage returned false',
  };
}

(async () => {
  const files = process.argv.slice(2);
  if (!files.length) {
    console.error('usage: node tools/decode-validate.js <file.ktx2> [...]');
    process.exit(2);
  }
  let allOk = true;
  for (const f of files) {
    try {
      const r = await validate(f);
      console.log(`${path.basename(f)}: ${r.ok ? `TRANSCODES OK (${r.width}x${r.height}, ${r.levels} levels)` : 'FAIL — ' + r.error}`);
      if (!r.ok) allOk = false;
    } catch (e) {
      console.log(`${path.basename(f)}: FAIL — ${String(e && e.message || e).slice(0, 120)}`);
      allOk = false;
    }
  }
  console.log(allOk ? 'RESULT: decode validation passed' : 'RESULT: DECODE VALIDATION FAILED');
  process.exit(allOk ? 0 : 1);
})().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
