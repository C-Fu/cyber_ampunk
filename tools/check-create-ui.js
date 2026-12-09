// House check for the create page (Phase 20, plan 20-01): proves the create
// page shell is served by the existing /__viewer/ mount with no serve change,
// its first-party files stay inside the one-host rule (Nominatim plus the ODbL
// attribution URL, nothing else), the pick-sans SDF bucket covers the
// graticule label set while the viewer's system-sans bucket keeps its exact
// subset, and the zero-network viewer scan is still scoped to exactly its two
// files (never swept into this page's scan). Forbidden tokens are assembled
// from fragments so this file itself never carries the plain literals it
// hunts for (Pitfall 7, matching tools/check-viewer.js).
// Usage: node tools/check-create-ui.js [--self-check]
//   --self-check runs fixtures through the SAME scan helpers as the default
//   run: a clean control must pass, and each injected violation (hosted-CDN
//   URL, key token, elevation token, protocol-relative src, DOM sink, a
//   second Nominatim host, a second copyright URL, an external fetch URL)
//   must be detected.
// Exit codes: 0 pass, 1 a check failed, 2 harness error.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { serve } = require('../toolkit/lib/serve.js');

const START = Date.now();
const SELF_CHECK = process.argv.includes('--self-check');

const REPO = path.resolve(__dirname, '..');
const CREATE_FILES = ['toolkit/viewer/create.html', 'toolkit/viewer/create.js', 'toolkit/viewer/create.css'];

// The only two external references the create page may ever carry. This plan
// expects zero Nominatim occurrences (search lands in 20-03); 20-03 tightens
// the count to exactly one.
const NOMINATIM_HOST = 'https://nominatim.' + 'openstreetmap.org/';
const COPYRIGHT_URL = 'https://www.open' + 'streetmap.org/copy' + 'right';
const CDN_TOKENS = ['cd' + 'n.', 'unp' + 'g', 'jsdel' + 'ivr', 'google' + 'apis', 'demoti' + 'les'];
const KEY_TOKENS = ['ke' + 'y=', 'api' + 'key', 'access' + 'token'];
const ELEVATION_TOKENS = ['cont' + 'our', 'raster' + '-dem', 'terr' + 'ain'];
const DOM_SINK_TOKENS = ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write'];

// Codepoints the graticule labels need: space, '.', digits, E/N/S/W, degree.
const GRATICULE_REQUIRED = [32, 46, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 69, 78, 83, 87, 176];

const failures = [];
const checks = {};

function expect(cond, check, message) {
  if (!cond) failures.push({ check, message });
}

function mark(name, before) {
  checks[name] = failures.length === before;
}

function countOccurrences(text, needle) {
  if (!needle) return 0;
  return text.split(needle).length - 1;
}

// Token rules plus external-URL accounting, shared by the default run and
// --self-check fixtures. The two allowlisted URLs are stripped first; any
// remaining scheme, protocol-relative reference or network constructor is a
// violation.
function scanCreateText(text) {
  const violations = [];
  const lower = text.toLowerCase();
  for (const tok of CDN_TOKENS) {
    if (lower.includes(tok)) violations.push(`hosted-CDN token (${tok})`);
  }
  for (const tok of KEY_TOKENS) {
    if (lower.includes(tok)) violations.push(`key token (${tok})`);
  }
  for (const tok of ELEVATION_TOKENS) {
    if (lower.includes(tok)) violations.push(`elevation token (${tok})`);
  }
  const stripped = text.split(NOMINATIM_HOST).join('').split(COPYRIGHT_URL).join('');
  if (/https?:\/\//.test(stripped)) violations.push('external URL outside the allowlist');
  if (/\bwss?:\/\//i.test(stripped)) violations.push('websocket URL scheme outside the allowlist');
  if (/(?:src|href)\s*=\s*['"]\/\//i.test(stripped) || /(?:src|href)\s*=\s*\/\//i.test(stripped)) {
    violations.push('protocol-relative URL in src/href attribute');
  }
  if (/['"`]\/\//.test(stripped)) violations.push('protocol-relative URL literal');
  if (/\bWebSocket\s*\(/.test(text) || /\bXMLHttpRequest\b/.test(text)) {
    violations.push('socket/XHR network constructor');
  }
  for (const tok of DOM_SINK_TOKENS) {
    if (text.includes(tok)) violations.push(`DOM HTML sink token (${tok})`);
  }
  return violations;
}

// Allowlist accounting over the three create files: the copyright URL at most
// once, the Nominatim host at most once, and create.html itself URL-free.
function allowlistViolations(htmlText, jsText, cssText) {
  const violations = [];
  const combined = htmlText + '\n' + jsText + '\n' + cssText;
  const copyrightCount = countOccurrences(combined, COPYRIGHT_URL);
  if (copyrightCount > 1) {
    violations.push(`copyright URL must occur at most once across create files (got ${copyrightCount})`);
  }
  const nominatimCount = countOccurrences(combined, NOMINATIM_HOST);
  if (nominatimCount > 1) {
    violations.push(`Nominatim host must occur at most once across create files (got ${nominatimCount})`);
  }
  if (/https?:\/\//.test(htmlText)) {
    violations.push('create.html must carry no external URL of its own');
  }
  return violations;
}

function readVarint(buf, pos) {
  let result = 0;
  let shift = 0;
  let p = pos;
  for (;;) {
    if (p >= buf.length) throw new Error('varint runs past end of buffer');
    const byte = buf[p];
    p += 1;
    result += (byte & 0x7f) * (2 ** shift);
    if ((byte & 0x80) === 0) return { value: result, next: p };
    shift += 7;
    if (shift > 63) throw new Error('varint too long');
  }
}

// Hand-rolled glyphs.proto walker: top-level field 1 stack, stack field 3
// glyph, glyph field 1 id. Truncated buffers throw instead of decoding.
function decodeGlyphIds(buf) {
  const ids = new Set();
  let p = 0;
  while (p < buf.length) {
    const tagRead = readVarint(buf, p);
    p = tagRead.next;
    const field = Math.floor(tagRead.value / 8);
    const wire = tagRead.value % 8;
    if (wire === 0) {
      const v = readVarint(buf, p);
      p = v.next;
    } else if (wire === 2) {
      const lenRead = readVarint(buf, p);
      p = lenRead.next;
      if (p + lenRead.value > buf.length) throw new Error('length-delimited field runs past message end');
      const payload = buf.subarray(p, p + lenRead.value);
      p += lenRead.value;
      if (field !== 1) continue;
      let sp = 0;
      while (sp < payload.length) {
        const sTag = readVarint(payload, sp);
        sp = sTag.next;
        const sField = Math.floor(sTag.value / 8);
        const sWire = sTag.value % 8;
        if (sWire === 0) {
          const sv = readVarint(payload, sp);
          sp = sv.next;
        } else if (sWire === 2) {
          const sLen = readVarint(payload, sp);
          sp = sLen.next;
          if (sp + sLen.value > payload.length) throw new Error('stack field runs past message end');
          const sVal = payload.subarray(sp, sp + sLen.value);
          sp += sLen.value;
          if (sField !== 3) continue;
          let gp = 0;
          while (gp < sVal.length) {
            const gTag = readVarint(sVal, gp);
            gp = gTag.next;
            const gField = Math.floor(gTag.value / 8);
            const gWire = gTag.value % 8;
            if (gWire === 0) {
              const gv = readVarint(sVal, gp);
              gp = gv.next;
              if (gField === 1) ids.add(gv.value);
            } else if (gWire === 2) {
              const gLen = readVarint(sVal, gp);
              gp = gLen.next;
              if (gp + gLen.value > sVal.length) throw new Error('glyph field runs past message end');
              gp += gLen.value;
            } else {
              throw new Error(`unsupported glyph wire type ${gWire}`);
            }
          }
        } else {
          throw new Error(`unsupported stack wire type ${sWire}`);
        }
      }
    } else {
      throw new Error(`unsupported wire type ${wire} at field ${field}`);
    }
  }
  return ids;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = http.createServer();
    srv.listen(0, '127.0.0.1', () => { const p = srv.address().port; srv.close(() => resolve(p)); });
    srv.on('error', reject);
  });
}

// One GET with a raw request path (no client-side canonicalisation).
function rawGet(port, rawPath) {
  return new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port, path: rawPath, method: 'GET' }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { if (body.length < 8 * 1024 * 1024) body += d; });
      res.on('end', () => resolve({ status: res.statusCode, body, headers: res.headers }));
    });
    req.on('error', (e) => resolve({ status: 0, body: '', error: String(e && e.message ? e.message : e) }));
    req.end();
  });
}

async function closeServer(server) {
  if (!server) return;
  await new Promise((r) => {
    try { if (typeof server.closeAllConnections === 'function') server.closeAllConnections(); } catch { /* already closed */ }
    server.close(() => r());
    setTimeout(r, 2000).unref?.();
  });
}

async function main() {
  let scratchRoot = null;
  try {
    scratchRoot = fs.mkdtempSync(path.join(REPO, '.tmp-create-check-'));

    if (SELF_CHECK) {
      // Fixtures run through the SAME helpers: one clean control that must
      // pass plus one injected violation per scan class that must be caught.
      let before = failures.length;
      const cleanFixture = "const u = '/__extract/active.json';\n";
      const cleanViolations = scanCreateText(cleanFixture);
      expect(cleanViolations.length === 0, 'network-allowlist-self-check',
        `clean scan fixture must pass (got: ${cleanViolations.join('; ')})`);
      const cdnFixture = `const s = 'https://${CDN_TOKENS[0]}example.invalid/x.js';`;
      expect(scanCreateText(cdnFixture).length > 0, 'network-allowlist-self-check',
        'CDN-URL injection fixture must be detected by the token scan');
      const keyFixture = `const s = 'https://tiles.example.invalid/?${KEY_TOKENS[0]}SECRET';`;
      expect(scanCreateText(keyFixture).length > 0, 'network-allowlist-self-check',
        'key-token injection fixture must be detected by the token scan');
      const elevationFixture = `const s = '${ELEVATION_TOKENS[0]}';`;
      expect(scanCreateText(elevationFixture).length > 0, 'network-allowlist-self-check',
        'elevation-token injection fixture must be detected by the token scan');
      const protoRelFixture = '<script src="//evil.example.invalid/x.js"></script>';
      expect(scanCreateText(protoRelFixture).length > 0, 'network-allowlist-self-check',
        'protocol-relative script-src fixture must be detected by the token scan');
      const sinkFixture = 'el.' + DOM_SINK_TOKENS[0] + ' = value;';
      expect(scanCreateText(sinkFixture).length > 0, 'network-allowlist-self-check',
        'DOM-sink fixture must be detected by the token scan');
      const singleCopyrightFixture = `const a = '${COPYRIGHT_URL}';`;
      expect(allowlistViolations('', singleCopyrightFixture, '').length === 0, 'network-allowlist-self-check',
        'a single copyright URL must pass the allowlist count');
      const singleNominatimFixture = `const a = '${NOMINATIM_HOST}';`;
      expect(allowlistViolations('', singleNominatimFixture, '').length === 0, 'network-allowlist-self-check',
        'a single Nominatim host must pass the allowlist count');
      const secondNominatimFixture = `const a = '${NOMINATIM_HOST}'; const b = '${NOMINATIM_HOST}';`;
      expect(allowlistViolations('', secondNominatimFixture, '').length > 0, 'network-allowlist-self-check',
        'second Nominatim host fixture must fail the count rule');
      const secondCopyrightFixture = `const a = '${COPYRIGHT_URL}'; const b = '${COPYRIGHT_URL}';`;
      expect(allowlistViolations('', secondCopyrightFixture, '').length > 0, 'network-allowlist-self-check',
        'second copyright URL fixture must fail the count rule');
      const externalFetchFixture = "fetch('https://example.invalid/data.json');";
      expect(scanCreateText(externalFetchFixture).length > 0, 'network-allowlist-self-check',
        'external fetch URL fixture must be detected by scheme accounting');
      mark('network-allowlist-self-check', before);
    } else {
      // viewer-scope: check-viewer must still read exactly its two files and
      // never the create page (PITFALLS P-note: no sweep into the viewer scan).
      let before = failures.length;
      let viewerSrc = null;
      try { viewerSrc = fs.readFileSync(path.join(REPO, 'tools', 'check-viewer.js'), 'utf8'); } catch { viewerSrc = null; }
      expect(viewerSrc !== null, 'viewer-scope', 'tools/check-viewer.js must exist');
      if (viewerSrc !== null) {
        expect(viewerSrc.includes("'app.js'") && viewerSrc.includes("'index.html'"), 'viewer-scope',
          'check-viewer must still read toolkit/viewer/app.js and index.html');
        for (const forbidden of ['create.html', 'create.js', 'create.css']) {
          expect(!viewerSrc.includes(forbidden), 'viewer-scope',
            `check-viewer must not reference ${forbidden}`);
        }
      }
      mark('viewer-scope', before);

      // network-allowlist: every create file scanned for forbidden tokens,
      // then the cross-file URL accounting.
      before = failures.length;
      const texts = {};
      for (const rel of CREATE_FILES) {
        try { texts[rel] = fs.readFileSync(path.join(REPO, rel), 'utf8'); } catch { texts[rel] = null; }
      }
      for (const rel of CREATE_FILES) {
        expect(texts[rel] !== null, 'network-allowlist', `${rel} must exist`);
        if (texts[rel] !== null) {
          const violations = scanCreateText(texts[rel]);
          expect(violations.length === 0, 'network-allowlist',
            `${rel} scan violations: ${violations.join('; ')}`);
        }
      }
      const allowProblems = allowlistViolations(
        texts[CREATE_FILES[0]] || '', texts[CREATE_FILES[1]] || '', texts[CREATE_FILES[2]] || '');
      expect(allowProblems.length === 0, 'network-allowlist',
        `allowlist violations: ${allowProblems.join('; ')}`);
      mark('network-allowlist', before);

      // glyph-coverage: the pick-sans bucket must cover the graticule label
      // set (the '.' and degree glyphs are why it exists), and the viewer's
      // system-sans bucket must NOT gain them (exact-subset contract).
      before = failures.length;
      let pickCoverage = null;
      let sysCoverage = null;
      try {
        pickCoverage = JSON.parse(fs.readFileSync(path.join(REPO, 'toolkit/viewer/glyphs/pick-sans/coverage.json'), 'utf8'));
      } catch { pickCoverage = null; }
      try {
        sysCoverage = JSON.parse(fs.readFileSync(path.join(REPO, 'toolkit/viewer/glyphs/system-sans/coverage.json'), 'utf8'));
      } catch { sysCoverage = null; }
      expect(pickCoverage !== null && Array.isArray(pickCoverage.codepoints), 'glyph-coverage',
        'pick-sans coverage.json must carry a codepoints array');
      for (const cp of GRATICULE_REQUIRED) {
        expect(pickCoverage !== null && Array.isArray(pickCoverage.codepoints) && pickCoverage.codepoints.includes(cp),
          'glyph-coverage', `pick-sans coverage must include codepoint ${cp}`);
      }
      let pickIds = new Set();
      try {
        pickIds = decodeGlyphIds(fs.readFileSync(path.join(REPO, 'toolkit/viewer/glyphs/pick-sans/0-255.pbf')));
      } catch (e) {
        expect(false, 'glyph-coverage', `pick-sans bucket must decode (${e && e.message ? e.message : e})`);
      }
      for (const cp of GRATICULE_REQUIRED) {
        expect(pickIds.has(cp), 'glyph-coverage', `pick-sans bucket must contain glyph id ${cp}`);
      }
      expect(sysCoverage !== null && Array.isArray(sysCoverage.codepoints), 'glyph-coverage',
        'system-sans coverage.json must carry a codepoints array');
      for (const cp of [46, 176]) {
        expect(sysCoverage !== null && Array.isArray(sysCoverage.codepoints) && !sysCoverage.codepoints.includes(cp),
          'glyph-coverage', `system-sans must not contain codepoint ${cp} (viewer exact-subset contract)`);
      }
      mark('glyph-coverage', before);

      // serve-fetch: the page, its controller, styles, vendored MapLibre
      // modules and both glyph buckets must all 200 over /__viewer/.
      before = failures.length;
      let serverToClose = null;
      try {
        const ampangRoot = path.join(REPO, 'builds', 'ampang');
        let serveRoot = ampangRoot;
        if (!fs.existsSync(ampangRoot)) {
          serveRoot = path.join(scratchRoot, 'fixture-root');
          fs.mkdirSync(serveRoot, { recursive: true });
          fs.writeFileSync(path.join(serveRoot, 'index.html'), '<div id="map"></div>\n');
        }
        const port = await freePort();
        const started = await serve(serveRoot, String(port), '127.0.0.1');
        expect(started && started.ok === true, 'serve-fetch',
          `serve() must start (error: ${started && started.error})`);
        serverToClose = started ? started.server : null;
        if (started && started.ok) {
          const page = await rawGet(port, '/__viewer/create.html');
          expect(page.status === 200, 'serve-fetch',
            `GET /__viewer/create.html must be 200 (got ${page.status})`);
          expect(page.body.includes('<title>Create a world</title>'), 'serve-fetch',
            'create.html must carry its title');
          expect(page.body.includes('id="map"'), 'serve-fetch',
            'create.html must carry the map container');
          const assets = [
            '/__viewer/create.js',
            '/__viewer/create.css',
            '/__viewer/vendor/maplibre-gl.mjs',
            '/__viewer/vendor/maplibre-gl-worker.mjs',
            '/__viewer/vendor/maplibre-gl.css',
            '/__viewer/glyphs/system-sans/0-255.pbf',
            '/__viewer/glyphs/pick-sans/0-255.pbf',
          ];
          for (const asset of assets) {
            const res = await rawGet(port, asset);
            expect(res.status === 200, 'serve-fetch', `GET ${asset} must be 200 (got ${res.status})`);
          }
          const home = await rawGet(port, '/__viewer/');
          expect(home.status === 200, 'serve-fetch', `GET /__viewer/ must still be 200 (got ${home.status})`);
        }
      } catch (e) {
        expect(false, 'serve-fetch', `serve-fetch raised: ${e && e.message ? e.message : e}`);
      } finally {
        await closeServer(serverToClose);
      }
      mark('serve-fetch', before);
    }
  } finally {
    if (scratchRoot) fs.rmSync(scratchRoot, { recursive: true, force: true });
  }
  const ok = failures.length === 0;
  console.log(JSON.stringify({
    ok,
    verdict: ok ? 'PASS' : 'FAIL',
    mode: SELF_CHECK ? 'self-check' : 'run',
    checks,
    failures,
    durationMs: Date.now() - START,
  }));
  return ok ? 0 : 1;
}

main().then(
  (code) => { process.exitCode = code; },
  (e) => { console.error('HARNESS ERROR:', e); process.exitCode = 2; }
);
