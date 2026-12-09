// VIEW-04 fresh-pin parity gate (Phase 15, plan 15-01) plus vendor pins
// (plan 15-02) plus the viewer tracer-slice marks (plan 15-03): proves the
// active dated pin is the Phase 14 historical pin plus populated road names
// only, the vendored MapLibre dist files are byte-identical to the pinned
// npm tarball bytes, and the viewer page serves the live pin over loopback
// with locked style expressions, query-state wiring, one attribution-URL
// allowlist entry, and no other network tokens in first-party files.
// Checks: fresh-pin-parity — resolves mods/putrajaya_test/extract/active.json,
// loads the active pin and the historical pin
// 2026-12-06T101444Z__pbf, and asserts equal per-kind lengths (building 485,
// road 1442, water 4, drivable 1197), per-index deep-equal on geometry and
// properties with road name masked (the only permitted difference), identical
// manifest census (counts, roadsByClass, height buckets, validity dropped,
// hide3d), a named-drivable-road count > 0 in the fresh pin, and the
// historical pin features SHA-256 unchanged. vendor-pins — SHA-256 and
// byte size of each vendored MapLibre dist file (maplibre-gl.mjs,
// maplibre-gl-worker.mjs, maplibre-gl.css) equal the constants measured at
// vendor time from the maplibre-gl@6.21.0 tarball, and the licence file
// exists and contains BSD. serve-fetch — starts toolkit serve programmatically
// (builds/ampang root; mounts are root-independent) and asserts the viewer
// shell, controller, vendor files, pin pointer, and features all serve 200
// with manifest-equal kind counts, plus raw-path traversal probes
// (%2e%2e, ..%2f, backslash %5c, and dot-segment spellings against both
// mounts) that must return 403/404 without leaking pin or app signatures
// (plan 15-05 hardening, T-15-15), plus mount-containment probes that
// survive normalisation into the mount join (drive-letter escapes must
// be the mount 403, a junction inside the mount pointing at the repo
// root must be refused by realpath containment, double-encoded and
// outside-mount spellings must 403/404 without leaking content) (WR-06).
// style-expressions — static literal
// assertions over app.js (ramp/source/family colours, frozen-property
// expressions, glyph template tokens, bbox constants equal to the active
// manifest within 1e-6, NavigationControl option subset, the
// WIDTH_TABLE_VIEWER mirror deep-equal to widths.js, and no hard-coded
// census literals). query-state — mode read, replaceState hash-preserving
// sync, aria-pressed flip, and the paint-property swap tokens.
// pin-root (Phase 21) — the ?pin=&root= handoff: the shared validPin grammar
// guarding both the URL pin and the active pointer, the unchanged literal
// /__extract/${pin}/features.geojson template plus the single base-swap
// expression, the active fetch before the features fetch, and read-only
// fetches (no method). picker (Phase 21) — INDEX_URL declared once and
// fetched, aria-current rows with roving tabindex and arrow keys, and the
// single location.assign reload path preserving the whole query.
// compare (Phase 21) — the compare controller and markup: table ids, locked
// copy, the four columns/rows, the guarded synced camera, the lazy second map
// removed on uncheck, and the bbox-area row using the metre mirror with the
// km2 divisor. metres-mirror (Phase 21) — the app.js metresPerDegree mirror
// is extracted (balanced braces), evaled in isolation and asserted numerically
// against toolkit/lib/geo/project.js at the pinned latitude on both axes
// (relative 1e-9).
// zero-network-scan — first-party viewer files only (vendor hash-pinned):
// no external URLs except the single attribution allowlist entry located in
// the customAttribution string, no hosted-CDN or elevation tokens, no key
// tokens, every fetch argument same-origin under /__, worker wired locally.
// attribution — the OSM credit text is present and the copyright URL occurs
// exactly once across the first-party files. glyph-coverage (plan 15-04) —
// enumerates required codepoints independently from the active pin
// (drivable classes with *_link stripped, non-empty road names, plus space)
// and hand-decodes each shipped glyph bucket with a protobuf walker for the
// fixed 7-field glyphs schema; the decoded id set must EQUAL the enumerated
// set (exact subset), fontstack name/range must match the filename bucket,
// non-space glyphs carry positive width/height/advance, and the space glyph
// carries a positive advance. The style-expressions and query-state marks
// also assert the road-labels layer (12px-clamped text-size, halo, line
// placement) and the ?labels= checkbox wiring; serve-fetch GETs each
// shipped glyph bucket over the /__viewer/ mount.
// Usage: node tools/check-viewer.js [--self-check]
//   --self-check runs the parity comparator over an in-memory fixture with
//   one mutated geometry coordinate and requires the mismatch to be detected
//   (house negative-fixture law), plus a name-only control that must pass,
//   plus per-class scan fixtures run through the SAME scan helpers as the
//   default run: a clean control must pass, and each injected violation
//   (hosted-CDN URL, key token, elevation token, second allowlist URL
//   breaking the count<=1 rule, external fetch argument) must be detected
//   (plan 15-05). It also evals the honestyPct function extracted from
//   app.js source in isolation — honestyPct(0,0) must be finite 0,
//   honestyPct(464,485) must be 95.7, honestyPct(5,10) must be 50
//   (Advisory 7 denominator guard, T-15-17).
// Exit codes: 0 pass, 1 a check failed, 2 harness error.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const process = require('node:process');
const http = require('node:http');
const { serve } = require('../toolkit/lib/serve.js');
const { WIDTH_TABLE } = require('../toolkit/lib/geo/widths.js');
const projectGeo = require('../toolkit/lib/geo/project.js');

const SELF_CHECK = process.argv.includes('--self-check');

const HISTORICAL_PIN = '2026-12-06T101444Z__pbf';
const HISTORICAL_FEATURES_SHA256 = 'bdbf1249713405da64a1a3cb5fcd0dea032732671f1cb4fc593dcfcd51839e7f';
const EXPECTED_COUNTS = { buildings: 485, roads: 1442, water: 4, drivableRoads: 1197 };
const DRIVABLE_CLASSES = new Set([
  'motorway', 'trunk', 'primary', 'secondary', 'tertiary',
  'minor', 'residential', 'unclassified', 'service',
]);
// Vendored MapLibre GL JS 6.21.0 dist pins, measured from the npm pack
// tarball at vendor time (plan 15-02). Byte drift fails closed.
const VENDOR_PINS = {
  'maplibre-gl.mjs': { sha256: '4e2ae64b895d3e7830fafb50b17a3ef4a11ccd648e5ddcc7c35d6263a4e4b8f1', bytes: 1124871 },
  'maplibre-gl-worker.mjs': { sha256: 'ca8f8620e73ccfbb761624c9a54773630c7e2cff6ce1d2db52839a801aaddba8', bytes: 524310 },
  'maplibre-gl.css': { sha256: 'a90798a1953017790e590f7e1bd35ff103a8a4263972cb47290b78adf86f8c20', bytes: 71596 },
};

function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((v, i) => deepEqual(v, b[i]));
  }
  if (typeof a === 'object') {
    const ka = Object.keys(a).sort();
    const kb = Object.keys(b).sort();
    if (ka.length !== kb.length) return false;
    return ka.every((k, i) => k === kb[i] && deepEqual(a[k], b[k]));
  }
  return false;
}

const REPO = path.resolve(__dirname, '..');
const failures = [];
const checks = {};

function expect(cond, check, message) {
  if (!cond) failures.push({ check, message });
}

function mark(name, before) {
  checks[name] = failures.length === before;
}

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function readJsonSafe(p) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

function parentClass(cls) {
  return String(cls || '').replace(/_link$/, '');
}

function maskedProps(props) {
  const copy = { ...(props || {}) };
  if (copy.kind === 'road') delete copy.name;
  return copy;
}

// Parity comparator: returns capped mismatch descriptions. Geometry must be
// deep-equal per index; properties must be deep-equal with road name masked.
function parityDiffs(freshFeatures, histFeatures) {
  const diffs = [];
  if (!Array.isArray(freshFeatures) || !Array.isArray(histFeatures)) {
    return ['features must be arrays on both pins'];
  }
  if (freshFeatures.length !== histFeatures.length) {
    diffs.push(`feature length ${freshFeatures.length} !== ${histFeatures.length}`);
  }
  const n = Math.min(freshFeatures.length, histFeatures.length);
  for (let i = 0; i < n; i++) {
    const f = freshFeatures[i];
    const h = histFeatures[i];
    const fk = f && f.properties ? f.properties.kind : undefined;
    const hk = h && h.properties ? h.properties.kind : undefined;
    if (fk !== hk) {
      diffs.push(`index ${i}: kind ${fk} !== ${hk}`);
    } else {
      if (!deepEqual(f.geometry, h.geometry)) diffs.push(`index ${i}: geometry mismatch`);
      if (!deepEqual(maskedProps(f.properties), maskedProps(h.properties))) {
        diffs.push(`index ${i}: properties mismatch (road name masked)`);
      }
    }
    if (diffs.length >= 10) break;
  }
  return diffs;
}

function countNamedDrivable(features) {
  if (!Array.isArray(features)) return 0;
  return features.filter((f) => {
    const p = f && f.properties ? f.properties : {};
    return p.kind === 'road'
      && DRIVABLE_CLASSES.has(parentClass(p.class))
      && typeof p.name === 'string'
      && p.name.trim() !== '';
  }).length;
}

function countByKind(features) {
  const out = { building: 0, road: 0, water: 0 };
  if (!Array.isArray(features)) return out;
  for (const f of features) {
    const k = f && f.properties ? f.properties.kind : undefined;
    if (Object.prototype.hasOwnProperty.call(out, k)) out[k] += 1;
  }
  return out;
}

// --- Plan 15-03 additions: serve-fetch / style / scan / attribution. ---
// Forbidden scan tokens are assembled from fragments (Pitfall 7) so this
// check file itself never carries the plain literals it hunts for in the
// viewer files, and the Phase 14 offline-scan over tools/check-*.js stays
// green. The single allowed external URL is the OSM attribution link.
const COPYRIGHT_URL = 'https://www.open' + 'streetmap.org/copy' + 'right';
const CDN_TOKENS = ['cd' + 'n.', 'unp' + 'g', 'jsdel' + 'ivr', 'google' + 'apis', 'demoti' + 'les'];
const KEY_TOKENS = ['ke' + 'y=', 'api' + 'key', 'access' + 'token'];
const ELEVATION_TOKENS = ['cont' + 'our', 'raster' + '-dem', 'terr' + 'ain'];
const SQ = String.fromCharCode(39);
const DQ = String.fromCharCode(34);
const VT_TOKEN = '@mapbox/vector' + '-tile';
const PBF_TOKENS = [
  `from ${SQ}pbf${SQ}`, `from ${DQ}pbf${DQ}`,
  `import(${SQ}pbf${SQ})`, `import(${DQ}pbf${DQ})`,
  `require(${SQ}pbf${SQ})`, `require(${DQ}pbf${DQ})`,
];
const TILEJSON_TOKEN = 'https://tiles.' + 'openfreemap.org/planet';
const DOM_SINK_TOKENS = ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write'];

function countOccurrences(text, needle) {
  if (!needle) return 0;
  return text.split(needle).length - 1;
}

// Token rules only (no fetch-arg resolution): returns violation labels.
// Used on the real first-party files and on --self-check fixtures alike.
function scanViewerText(text) {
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
  if (text.includes(VT_TOKEN)) violations.push('vector-tile decode package token');
  for (const tok of PBF_TOKENS) {
    if (text.includes(tok)) violations.push('glyph decode package import token');
  }
  if (text.includes(TILEJSON_TOKEN)) violations.push('hosted tile index URL');
  const stripped = text.split(COPYRIGHT_URL).join('');
  if (/https?:\/\//.test(stripped)) violations.push('external URL outside the attribution allowlist');
  // WR-07: websocket schemes and protocol-relative references carry no
  // http(s) literal, so the scheme test above misses them.
  if (/\bwss?:\/\//i.test(stripped)) violations.push('websocket URL scheme outside the attribution allowlist');
  if (/(?:src|href)\s*=\s*['"]\/\//i.test(stripped) || /(?:src|href)\s*=\s*\/\//i.test(stripped)) {
    violations.push('protocol-relative URL in src/href attribute');
  }
  if (/['"`]\/\//.test(stripped)) violations.push('protocol-relative URL literal');
  if (/\bWebSocket\s*\(/.test(text) || /\bXMLHttpRequest\b/.test(text)) {
    violations.push('socket/XHR network constructor');
  }
  // IN-04: DOM HTML sinks would turn pin/road data into markup; the
  // viewer writes only through textContent by contract.
  for (const tok of DOM_SINK_TOKENS) {
    if (text.includes(tok)) violations.push(`DOM HTML sink token (${tok})`);
  }
  return violations;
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

// Resolve a `const NAME = '...'` / template-literal definition in source, so
// fetch-argument checks can follow the ACTIVE_URL / FEATURES_URL constants.
function constStringLiteral(src, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Follow declarations and later plain assignments (FEATURES_URL is
  // declared empty at module scope, then assigned the pin URL in main);
  // the last assignment in source order is the resolved value.
  const re = new RegExp('(?:(?:const|let|var)\\s+)?\\b' + escaped + '\\s*=\\s*(?:`([^`]*)`|\'([^\']*)\'|"([^"]*)")', 'g');
  let found = null;
  let m = null;
  while ((m = re.exec(src)) !== null) {
    found = m[1] !== undefined ? m[1] : (m[2] !== undefined ? m[2] : m[3]);
  }
  return found;
}

// Fetch-argument resolution, shared by the default run and --self-check
// fixtures (plan 15-05, hardened WR-07): every network-call argument must
// resolve — through its const definition when it is a bare identifier —
// to a same-origin URL. fetch calls (including spaced, optional-chained,
// member, and const-aliased spellings) must resolve under /__, and a
// template pin URL must start with /__extract/${. Dynamic import, Worker,
// importScripts, and sendBeacon arguments must resolve to same-origin
// relative URLs (never protocol-relative or schemed). Returns the
// violation labels plus the egress-call count.
function fetchArgViolations(text) {
  const violations = [];
  let count = 0;
  const firstArg = (raw) => {
    let quote = null;
    let depth = 0;
    for (let i = 0; i < raw.length; i += 1) {
      const c = raw[i];
      if (quote) { if (c === quote) quote = null; continue; }
      if (c === "'" || c === '"' || c === '`') { quote = c; continue; }
      if (c === '(' || c === '{' || c === '[') depth += 1;
      else if (c === ')' || c === '}' || c === ']') depth -= 1;
      else if (c === ',' && depth === 0) return raw.slice(0, i).trim();
    }
    return raw.trim();
  };
  const resolveArg = (raw) => {
    const arg = firstArg(raw);
    if (arg.startsWith("'") || arg.startsWith('"') || arg.startsWith('`')) {
      return { arg, resolved: arg.slice(1) };
    }
    if (/^[A-Za-z_$][\w$]*$/.test(arg)) {
      return { arg, resolved: constStringLiteral(text, arg) };
    }
    return { arg, resolved: null };
  };
  const checkFetchLike = (raw, label) => {
    count += 1;
    const { arg, resolved } = resolveArg(raw);
    if (resolved === null || !resolved.startsWith('/__')) {
      violations.push(`${label} argument ${arg} must resolve to a same-origin /__ URL (got ${resolved})`);
    } else if (resolved.includes('${') && !resolved.startsWith('/__extract/${')) {
      violations.push('template pin URL must start with /__extract/${');
    }
  };
  const checkModuleLike = (raw, label) => {
    count += 1;
    const { arg, resolved } = resolveArg(raw);
    const ok = resolved !== null
      && !resolved.startsWith('//')
      && !/^[a-z][a-z0-9+.-]*:/i.test(resolved)
      && (resolved.startsWith('./') || resolved.startsWith('../') || resolved.startsWith('/'));
    if (!ok) {
      violations.push(`${label} argument ${arg} must resolve to a same-origin relative URL (got ${resolved})`);
    }
  };
  for (const m of text.matchAll(/\bfetch\s*(?:\?\.)?\s*\(([^)]*)\)/g)) checkFetchLike(m[1], 'fetch');
  const aliasNames = new Set();
  for (const m of text.matchAll(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:[A-Za-z_$][\w$]*\s*\.\s*)?fetch\b/g)) {
    aliasNames.add(m[1]);
  }
  for (const alias of aliasNames) {
    const aliasRe = new RegExp('\\b' + alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\(([^)]*)\\)', 'g');
    for (const m of text.matchAll(aliasRe)) checkFetchLike(m[1], `fetch alias ${alias}`);
  }
  for (const m of text.matchAll(/\bimport\s*\(([^)]*)\)/g)) checkModuleLike(m[1], 'dynamic import');
  for (const m of text.matchAll(/\bWorker\s*\(([^)]*)\)/g)) checkModuleLike(m[1], 'Worker');
  for (const m of text.matchAll(/\bimportScripts\s*\(([^)]*)\)/g)) checkModuleLike(m[1], 'importScripts');
  for (const m of text.matchAll(/\bsendBeacon\s*\(([^)]*)\)/g)) checkModuleLike(m[1], 'sendBeacon');
  return { violations, count };
}

// Attribution allowlist accounting, shared by the default run and
// --self-check fixtures (plan 15-05, Advisory 5 hardened): the copyright
// URL occurs at most once across the first-party files, never in
// index.html, and its single app.js occurrence sits inside the
// customAttribution string span. Violation messages name count/position.
function allowlistViolations(appPart, htmlPart) {
  const violations = [];
  const inApp = countOccurrences(appPart, COPYRIGHT_URL);
  const inHtml = countOccurrences(htmlPart, COPYRIGHT_URL);
  const total = inApp + inHtml;
  if (total > 1) {
    violations.push(`copyright URL must occur at most once across first-party files (got count ${total}: app.js ${inApp}, index.html ${inHtml})`);
  }
  if (inHtml !== 0) {
    violations.push(`index.html must carry no copyright URL (got ${inHtml}; the single occurrence lives in app.js)`);
  }
  if (inApp > 0) {
    const urlIndex = appPart.indexOf(COPYRIGHT_URL);
    const attrIndex = appPart.indexOf('customAttribution');
    if (!(attrIndex !== -1 && urlIndex > attrIndex && urlIndex < attrIndex + 400)) {
      violations.push(`copyright URL at app.js index ${urlIndex} must sit inside the customAttribution span (anchor index ${attrIndex})`);
    }
  }
  return violations;
}

// --- Plan 15-04 additions: glyph-coverage enumeration + hand decode. ---
// Required codepoints are enumerated here from the active pin features (the
// same rule the generator uses, implemented independently): roads whose
// class stripped of *_link is drivable, with a non-empty name, plus space.
function enumerateRequiredCodepoints(features) {
  const required = new Set([0x20]);
  if (!Array.isArray(features)) return required;
  for (const f of features) {
    const p = f && f.properties ? f.properties : {};
    if (p.kind !== 'road') continue;
    if (!DRIVABLE_CLASSES.has(parentClass(p.class))) continue;
    if (typeof p.name !== 'string' || p.name === '') continue;
    for (const ch of p.name) required.add(ch.codePointAt(0));
  }
  return required;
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

function zigzagDecode(n) {
  return (n >>> 1) ^ -(n & 1);
}

// Walk a protobuf message in buf[start..end): returns [{field, wire, value}]
// where value is a number for varint fields and a Buffer slice for
// length-delimited fields. Hand-rolled for the fixed glyphs schema — the
// decode package import forms are never used (Pitfall 7).
function walkProtoMessage(buf, start, end) {
  const fields = [];
  let p = start;
  while (p < end) {
    const tagRead = readVarint(buf, p);
    p = tagRead.next;
    const field = Math.floor(tagRead.value / 8);
    const wire = tagRead.value % 8;
    if (wire === 0) {
      const v = readVarint(buf, p);
      p = v.next;
      fields.push({ field, wire, value: v.value });
    } else if (wire === 2) {
      const lenRead = readVarint(buf, p);
      p = lenRead.next;
      if (p + lenRead.value > end) throw new Error('length-delimited field runs past message end');
      fields.push({ field, wire, value: buf.subarray(p, p + lenRead.value) });
      p += lenRead.value;
    } else {
      throw new Error(`unsupported wire type ${wire} at field ${field}`);
    }
  }
  return fields;
}

function decodeGlyphBucket(buf) {
  const stacks = [];
  for (const top of walkProtoMessage(buf, 0, buf.length)) {
    if (top.field !== 1 || top.wire !== 2) continue;
    const stackBuf = top.value;
    const stack = { name: null, range: null, glyphs: [] };
    for (const sf of walkProtoMessage(stackBuf, 0, stackBuf.length)) {
      if (sf.field === 1 && sf.wire === 2) stack.name = sf.value.toString('utf8');
      else if (sf.field === 2 && sf.wire === 2) stack.range = sf.value.toString('utf8');
      else if (sf.field === 3 && sf.wire === 2) {
        const glyph = { id: null, bitmapLength: 0, width: 0, height: 0, left: 0, top: 0, advance: 0 };
        for (const gf of walkProtoMessage(sf.value, 0, sf.value.length)) {
          if (gf.field === 1 && gf.wire === 0) glyph.id = gf.value;
          else if (gf.field === 2 && gf.wire === 2) glyph.bitmapLength = gf.value.length;
          else if (gf.field === 3 && gf.wire === 0) glyph.width = gf.value;
          else if (gf.field === 4 && gf.wire === 0) glyph.height = gf.value;
          else if (gf.field === 5 && gf.wire === 0) glyph.left = zigzagDecode(gf.value);
          else if (gf.field === 6 && gf.wire === 0) glyph.top = zigzagDecode(gf.value);
          else if (gf.field === 7 && gf.wire === 0) glyph.advance = gf.value;
        }
        stack.glyphs.push(glyph);
      }
    }
    stacks.push(stack);
  }
  return stacks;
}

// --- Phase 21 plan 05 additions: compare contract + metres mirror. ---
// The viewer cannot import the CommonJS projection module, so app.js mirrors
// metresPerDegree. Both the default run and --self-check use these helpers:
// the function source is extracted with a balanced-brace walk, evaled in
// isolation (the page file is never imported), and compared numerically.
function extractFunctionBalanced(text, name) {
  const start = text.search(new RegExp('function\\s+' + name + '\\s*\\('));
  if (start === -1) return null;
  const open = text.indexOf('{', start);
  if (open === -1) return null;
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === '{') depth += 1;
    else if (text[i] === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

function extractMetresImpl(text) {
  const fnSrc = extractFunctionBalanced(text, 'metresPerDegree');
  const constMatch = text.match(/const\s+EARTH_R\s*=\s*[^;]+;/);
  if (fnSrc === null || constMatch === null) return null;
  try {
    return new Function(`${constMatch[0]}\n${fnSrc}\nreturn metresPerDegree;`)();
  } catch {
    return null;
  }
}

// CR-01: #map is absolutely positioned, so its containing pane must establish
// a height in BASE mode (compare off) or the map measures 0 px tall. Static
// predicate over index.html's inline CSS: the base `.map-pane` rule must
// declare an explicit height (or a stretching display), and #map-pair must
// stay the absolute inset-0 height source. Browser measurement stays Phase 22.
function mapPaneHeightProblems(htmlText) {
  const problems = [];
  const styleMatch = String(htmlText || '').match(/<style>([\s\S]*?)<\/style>/);
  const css = styleMatch ? styleMatch[1] : '';
  if (!css) return ['index.html must carry an inline <style> block'];
  const baseRule = (selector) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = css.match(new RegExp('(?:^|\\n)\\s*' + escaped + '\\s*\\{([^}]*)\\}'));
    return m ? m[1] : '';
  };
  const paneRule = baseRule('.map-pane');
  if (!paneRule) {
    problems.push('no base .map-pane rule');
  } else {
    const hasHeight = /(?:^|;)\s*height\s*:\s*(?!auto\b)[^;]+/.test(paneRule);
    const stretches = /(?:^|;)\s*display\s*:\s*(?:grid|flex)\b/.test(paneRule);
    if (!hasHeight && !stretches) {
      problems.push('.map-pane must establish a non-zero height in base mode (an explicit height or a stretching display)');
    }
  }
  const pairRule = baseRule('#map-pair');
  if (!/position\s*:\s*absolute/.test(pairRule) || !/inset\s*:\s*0/.test(pairRule)) {
    problems.push('#map-pair must stay position:absolute; inset:0 (the base-mode height source)');
  }
  return problems;
}

const MIRROR_LAT = 2.93;
const MIRROR_REL_EPS = 1e-9;

function relativeDiff(a, b) {
  if (a === b) return 0;
  return Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), Number.MIN_VALUE);
}

// Numeric comparator shared by the run and the self-check: both axes of the
// extracted mirror must match toolkit/lib/geo/project.js at the pinned
// latitude within the relative epsilon. Returns human-readable problems.
function mirrorProblems(fn) {
  if (typeof fn !== 'function') return ['metresPerDegree is not a function'];
  const want = projectGeo.metresPerDegree(MIRROR_LAT);
  let got = null;
  try { got = fn(MIRROR_LAT); } catch (e) { return [`metresPerDegree threw (${e && e.message ? e.message : e})`]; }
  if (!got || !Number.isFinite(got.lat) || !Number.isFinite(got.lon)) {
    return [`metresPerDegree(${MIRROR_LAT}) must return finite lat/lon (got ${JSON.stringify(got)})`];
  }
  const problems = [];
  for (const axis of ['lat', 'lon']) {
    const d = relativeDiff(got[axis], want[axis]);
    if (!(d <= MIRROR_REL_EPS)) {
      problems.push(`${axis} must equal project.js within relative ${MIRROR_REL_EPS} at lat ${MIRROR_LAT} (got ${got[axis]} vs ${want[axis]}, relative ${d})`);
    }
  }
  return problems;
}

async function main() {
  let scratchRoot = null;
  try {
    scratchRoot = fs.mkdtempSync(path.join(REPO, '.tmp-viewer-check-'));

    // --self-check: in-memory mutated fixture must be detected; a name-only
    // difference (road name populated) must pass the masked comparator.
    if (SELF_CHECK) {
      let before = failures.length;
      const base = [{
        type: 'Feature',
        properties: { kind: 'road', osm_id: 1, class: 'residential', subclass: 'street', oneway: false, brunnel: null, layer: 0, name: null },
        geometry: { type: 'LineString', coordinates: [[101.68, 2.934], [101.681, 2.935]] },
      }];
      const mutated = JSON.parse(JSON.stringify(base));
      mutated[0].geometry.coordinates[1][0] += 0.001;
      const detected = parityDiffs(mutated, base);
      expect(detected.length > 0, 'fresh-pin-parity-self-check',
        'mutated-geometry fixture must be detected as a parity mismatch');
      const namedOnly = JSON.parse(JSON.stringify(base));
      namedOnly[0].properties.name = 'Jalan Contoh';
      const control = parityDiffs(namedOnly, base);
      expect(control.length === 0, 'fresh-pin-parity-self-check',
        `name-only difference must pass masked parity (got: ${control.join('; ')})`);
      mark('fresh-pin-parity-self-check', before);

      // Scan fixtures (house negative-fixture law, plan 15-05 completion):
      // the SAME scan helpers used on the real viewer files must pass clean
      // controls and flag every injected violation class — hosted-CDN URL,
      // key token, elevation token (assembled from fragments so check-bake's
      // offline-scan stays green, Pitfall 7), a second allowlist URL, and
      // an external fetch argument.
      before = failures.length;
      const cleanFixture = "const u = '/__extract/active.json';\n";
      const cleanViolations = scanViewerText(cleanFixture);
      expect(cleanViolations.length === 0, 'zero-network-scan-self-check',
        `clean scan fixture must pass (got: ${cleanViolations.join('; ')})`);
      const cdnFixture = `const s = 'https://${CDN_TOKENS[0]}example.invalid/x.js';`;
      expect(scanViewerText(cdnFixture).length > 0, 'zero-network-scan-self-check',
        'CDN-URL injection fixture must be detected by the token scan');
      const keyFixture = `const s = 'https://tiles.example.invalid/?${KEY_TOKENS[0]}SECRET';`;
      expect(scanViewerText(keyFixture).length > 0, 'zero-network-scan-self-check',
        'key-token injection fixture must be detected by the token scan');
      const contourFixture = `const s = '${ELEVATION_TOKENS[0]}';`;
      expect(scanViewerText(contourFixture).length > 0, 'zero-network-scan-self-check',
        'elevation-token injection fixture must be detected by the token scan');
      const doubleUrlFixture = `const c = { customAttribution: '<a href="${COPYRIGHT_URL}">a</a> <a href="${COPYRIGHT_URL}">b</a>' };`;
      expect(allowlistViolations(doubleUrlFixture, '').length > 0, 'zero-network-scan-self-check',
        'second-copyright-URL fixture must fail the count<=1 allowlist rule');
      const singleUrlFixture = `const c = { customAttribution: '<a href="${COPYRIGHT_URL}">a</a>' };`;
      expect(allowlistViolations(singleUrlFixture, '').length === 0, 'zero-network-scan-self-check',
        'single allowlisted copyright URL inside customAttribution must pass');
      const extFetchFixture = "fetch('https://example.invalid/data.json');";
      expect(fetchArgViolations(extFetchFixture).violations.length > 0, 'zero-network-scan-self-check',
        'external fetch-argument fixture must be detected');
      const localFetchFixture = "const U = '/__extract/active.json'; fetch(U);";
      expect(fetchArgViolations(localFetchFixture).violations.length === 0, 'zero-network-scan-self-check',
        'same-origin fetch fixture must pass fetch-argument resolution');
      // WR-07 hardened fixtures: protocol-relative references, websocket
      // schemes, spaced/aliased fetch spellings, and dynamic module egress
      // must each be detected; a spaced same-origin fetch must pass.
      const protoRelFixture = '<script src="//evil.example.invalid/x.js"></script>';
      expect(scanViewerText(protoRelFixture).length > 0, 'zero-network-scan-self-check',
        'protocol-relative script-src fixture must be detected by the token scan');
      const wssFixture = "const s = 'wss://example.invalid/socket';";
      expect(scanViewerText(wssFixture).length > 0, 'zero-network-scan-self-check',
        'websocket-scheme fixture must be detected by the token scan');
      const spacedFetchFixture = "fetch ('https://example.invalid/data.json');";
      expect(fetchArgViolations(spacedFetchFixture).violations.length > 0, 'zero-network-scan-self-check',
        'spaced external fetch fixture must be detected');
      const spacedLocalFixture = "fetch ('/__extract/active.json');";
      expect(fetchArgViolations(spacedLocalFixture).violations.length === 0, 'zero-network-scan-self-check',
        'spaced same-origin fetch fixture must pass fetch-argument resolution');
      const dynImportFixture = "import('//example.invalid/x.js');";
      expect(fetchArgViolations(dynImportFixture).violations.length > 0, 'zero-network-scan-self-check',
        'dynamic-import external fixture must be detected');
      const workerFixture = "new Worker('https://example.invalid/w.js');";
      expect(fetchArgViolations(workerFixture).violations.length > 0, 'zero-network-scan-self-check',
        'Worker external fixture must be detected');
      const aliasFetchFixture = "const f = fetch; f('https://example.invalid/data.json');";
      expect(fetchArgViolations(aliasFetchFixture).violations.length > 0, 'zero-network-scan-self-check',
        'aliased-fetch external fixture must be detected');
      // IN-04: a DOM HTML sink string must be detected by the token scan.
      const sinkFixture = "el.innerHTML = value;";
      expect(scanViewerText(sinkFixture).length > 0, 'zero-network-scan-self-check',
        'DOM-sink fixture must be detected by the token scan');
      mark('zero-network-scan-self-check', before);

      // honestyPct denominator guard (Advisory 7, T-15-17): extract the
      // pure function source from app.js and eval that source only — app.js
      // itself is never imported or executed in Node.
      before = failures.length;
      let appSrcForHonesty = '';
      try { appSrcForHonesty = fs.readFileSync(path.join(REPO, 'toolkit', 'viewer', 'app.js'), 'utf8'); } catch { appSrcForHonesty = ''; }
      const honestyMatch = appSrcForHonesty.match(/export\s+function\s+honestyPct\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
      expect(honestyMatch !== null, 'honesty-pct-self-check',
        'honestyPct function source must be extractable from app.js');
      let honestyFn = null;
      if (honestyMatch !== null) {
        try {
          const fnSrc = honestyMatch[0].replace(/^export\s+/, '');
          honestyFn = new Function(`${fnSrc}\nreturn honestyPct;`)();
        } catch { honestyFn = null; }
      }
      expect(typeof honestyFn === 'function', 'honesty-pct-self-check',
        'extracted honestyPct source must eval to a function');
      if (typeof honestyFn === 'function') {
        const v00 = honestyFn(0, 0);
        expect(v00 === 0 && Number.isFinite(v00), 'honesty-pct-self-check',
          `honestyPct(0,0) must be finite 0 (got ${v00})`);
        const vCensus = honestyFn(464, 485);
        expect(vCensus === 95.7, 'honesty-pct-self-check',
          `honestyPct(464,485) must be 95.7 (got ${vCensus})`);
        const vHalf = honestyFn(5, 10);
        expect(vHalf === 50, 'honesty-pct-self-check',
          `honestyPct(5,10) must be 50 (got ${vHalf})`);
      }
      mark('honesty-pct-self-check', before);

      // Pin grammar (Phase 21): the validPin predicate extracted from app.js
      // must accept ordinary pin names and reject traversal spellings, and a
      // mutant with the dot-dot clause dropped must be caught by the fixture.
      before = failures.length;
      let appSrcForPin = '';
      try { appSrcForPin = fs.readFileSync(path.join(REPO, 'toolkit', 'viewer', 'app.js'), 'utf8'); } catch { appSrcForPin = ''; }
      const pinMatch = appSrcForPin.match(/function\s+validPin\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
      expect(pinMatch !== null, 'pin-grammar-self-check',
        'validPin function source must be extractable from app.js');
      let validPinFn = null;
      if (pinMatch !== null) {
        try { validPinFn = new Function(`${pinMatch[0]}\nreturn validPin;`)(); } catch { validPinFn = null; }
      }
      expect(typeof validPinFn === 'function', 'pin-grammar-self-check',
        'extracted validPin source must eval to a function');
      if (pinMatch !== null && typeof validPinFn === 'function') {
        const pinCases = [['valid-pin', true], ['A.b_c-1', true], ['../x', false], ['a/b', false], ['', false], [null, false],
          // The slash cases above already fail the character grammar, so this
          // regex-valid dot-dot name is the case that isolates the dot-dot
          // clause (and the mutant below).
          ['a..b', false]];
        for (const [input, want] of pinCases) {
          const got = validPinFn(input);
          expect(got === want, 'pin-grammar-self-check',
            `validPin(${JSON.stringify(input)}) must be ${want} (got ${got})`);
        }
        const mutantSrc = pinMatch[0].replace("&& !p.includes('..')", '');
        expect(mutantSrc !== pinMatch[0], 'pin-grammar-self-check',
          'the dot-dot mutation must change the predicate source');
        let mutantFn = null;
        try { mutantFn = new Function(`${mutantSrc}\nreturn validPin;`)(); } catch { mutantFn = null; }
        expect(typeof mutantFn === 'function' && mutantFn('a..b') === true, 'pin-grammar-self-check',
          'the dot-dot-less mutant must accept a..b (so the fixture discriminates)');
      }
      mark('pin-grammar-self-check', before);

      // Metres mirror (Phase 21): the real extracted function passes the
      // numeric comparator, the unmutated copy is the control, and two
      // mutants - swapped axes (lat computed with the cosine) and the cosine
      // term dropped - must each be caught by the SAME comparator.
      before = failures.length;
      let appSrcForMirror = '';
      try { appSrcForMirror = fs.readFileSync(path.join(REPO, 'toolkit', 'viewer', 'app.js'), 'utf8'); } catch { appSrcForMirror = ''; }
      const mirrorSrc = extractFunctionBalanced(appSrcForMirror, 'metresPerDegree');
      expect(mirrorSrc !== null, 'metres-mirror-self-check',
        'metresPerDegree function source must be extractable from app.js');
      const earthMatch = appSrcForMirror.match(/const\s+EARTH_R\s*=\s*[^;]+;/);
      expect(earthMatch !== null, 'metres-mirror-self-check',
        'EARTH_R constant must be extractable from app.js');
      const evalMirror = (src) => {
        try { return new Function(`${earthMatch ? earthMatch[0] : ''}\n${src}\nreturn metresPerDegree;`)(); } catch { return null; }
      };
      const mirrorBase = mirrorSrc !== null && earthMatch !== null ? evalMirror(mirrorSrc) : null;
      expect(typeof mirrorBase === 'function', 'metres-mirror-self-check',
        'extracted mirror source must eval to a function');
      if (typeof mirrorBase === 'function' && mirrorSrc !== null) {
        expect(mirrorProblems(mirrorBase).length === 0, 'metres-mirror-self-check',
          `control: the unmutated mirror must pass (${mirrorProblems(mirrorBase).join('; ')})`);
        const swapSrc = mirrorSrc
          .replace('const lat =', 'const lon =')
          .replace('return { lat, lon: lat *', 'return { lon, lat: lon *');
        const droppedSrc = mirrorSrc.replace(' * Math.cos(lat0 * Math.PI / 180)', '');
        for (const [label, src] of [['swapped axes', swapSrc], ['cosine dropped', droppedSrc]]) {
          expect(src !== mirrorSrc, 'metres-mirror-self-check', `${label} mutation must change the source`);
          const mutant = evalMirror(src);
          expect(typeof mutant === 'function', 'metres-mirror-self-check', `${label} mutant must eval to a function`);
          if (typeof mutant === 'function') {
            expect(mirrorProblems(mutant).length > 0, 'metres-mirror-self-check',
              `${label} mutant must be caught by the numeric comparator`);
          }
        }
      }
      mark('metres-mirror-self-check', before);

      // map-pane-height (CR-01): the real viewer HTML passes the static
      // height predicate, and a copy with the pane height removed (the exact
      // bug shape: an absolutely positioned #map inside a zero-height pane)
      // must be caught.
      before = failures.length;
      let viewerHtmlForPane = '';
      try { viewerHtmlForPane = fs.readFileSync(path.join(REPO, 'toolkit', 'viewer', 'index.html'), 'utf8'); } catch { viewerHtmlForPane = ''; }
      expect(viewerHtmlForPane.length > 0, 'map-pane-height-self-check',
        'toolkit/viewer/index.html must be readable');
      const paneControl = mapPaneHeightProblems(viewerHtmlForPane);
      expect(paneControl.length === 0, 'map-pane-height-self-check',
        `control: the real viewer HTML must pass (got: ${paneControl.join('; ')})`);
      const paneBug = viewerHtmlForPane.replace(
        '.map-pane { position: relative; min-width: 0; height: 100%; }',
        '.map-pane { position: relative; min-width: 0; }');
      expect(paneBug !== viewerHtmlForPane, 'map-pane-height-self-check',
        'the pane-height mutation must change the file text');
      expect(mapPaneHeightProblems(paneBug).length > 0, 'map-pane-height-self-check',
        'a .map-pane without a height must be caught (the CR-01 bug shape)');
      mark('map-pane-height-self-check', before);
    } else {
      // fresh-pin-parity: active pin vs historical pin, road name masked.
      let before = failures.length;
      const extractRoot = path.join(REPO, 'mods/putrajaya_test/extract');
      const active = readJsonSafe(path.join(extractRoot, 'active.json'));
      expect(active !== null && typeof active.pin === 'string', 'fresh-pin-parity',
        'active.json must resolve to a pin name');
      const activePin = active && typeof active.pin === 'string' ? active.pin : '';
      expect(/^\d{4}-\d{2}-\d{2}T\d{6}Z__pbf(_\d+)?$/.test(activePin), 'fresh-pin-parity',
        `active pin ${activePin} must match the dated pin pattern`);
      expect(activePin !== HISTORICAL_PIN, 'fresh-pin-parity',
        'active pin must be the fresh pin, not the historical pin');

      const freshDir = path.join(extractRoot, activePin);
      const histDir = path.join(extractRoot, HISTORICAL_PIN);
      const freshFeaturesPath = path.join(freshDir, 'features.geojson');
      const histFeaturesPath = path.join(histDir, 'features.geojson');
      const freshMan = readJsonSafe(path.join(freshDir, 'manifest.json'));
      const histMan = readJsonSafe(path.join(histDir, 'manifest.json'));
      const freshFc = readJsonSafe(freshFeaturesPath);
      const histFc = readJsonSafe(histFeaturesPath);
      expect(freshMan !== null, 'fresh-pin-parity', `fresh pin manifest must load (${activePin})`);
      expect(histMan !== null, 'fresh-pin-parity', 'historical pin manifest must load');
      expect(freshFc !== null && Array.isArray(freshFc.features), 'fresh-pin-parity', 'fresh features must load');
      expect(histFc !== null && Array.isArray(histFc.features), 'fresh-pin-parity', 'historical features must load');

      // Historical pin byte-untouched: recomputed SHA-256 and its manifest
      // record both still equal the Phase 14 value.
      let histHash = null;
      try { histHash = sha256Hex(fs.readFileSync(histFeaturesPath)); } catch { histHash = null; }
      expect(histHash === HISTORICAL_FEATURES_SHA256, 'fresh-pin-parity',
        `historical features SHA-256 must remain ${HISTORICAL_FEATURES_SHA256} (got ${histHash})`);
      expect(histMan !== null && histMan.featuresSha256 === HISTORICAL_FEATURES_SHA256, 'fresh-pin-parity',
        'historical manifest featuresSha256 must remain unchanged');

      if (freshMan !== null && histMan !== null) {
        for (const [field, expected] of Object.entries(EXPECTED_COUNTS)) {
          expect(histMan.counts && histMan.counts[field] === expected, 'fresh-pin-parity',
            `historical counts.${field} must be ${expected} (got ${histMan.counts && histMan.counts[field]})`);
          expect(freshMan.counts && freshMan.counts[field] === histMan.counts[field], 'fresh-pin-parity',
            `fresh counts.${field} must equal historical (got ${freshMan.counts && freshMan.counts[field]} vs ${histMan.counts[field]})`);
        }
        expect(deepEqual(freshMan.counts && freshMan.counts.roadsByClass, histMan.counts.roadsByClass),
          'fresh-pin-parity', 'roadsByClass must be identical between pins');
        const fh = freshMan.counts && freshMan.counts.heights ? freshMan.counts.heights : {};
        const hh = histMan.counts && histMan.counts.heights ? histMan.counts.heights : {};
        expect(fh.measured === hh.measured && fh.levels === hh.levels && fh.default === hh.default,
          'fresh-pin-parity', 'height buckets (measured/levels/default) must be identical between pins');
        expect(freshMan.counts && histMan.counts
          && freshMan.counts.validity && histMan.counts.validity
          && freshMan.counts.validity.dropped === histMan.counts.validity.dropped,
          'fresh-pin-parity', 'validity.dropped must be identical between pins');
        expect(freshMan.counts && histMan.counts
          && freshMan.counts.hide3dBuildings === histMan.counts.hide3dBuildings,
          'fresh-pin-parity', 'hide3dBuildings must be identical between pins');
      }

      if (freshFc !== null && histFc !== null && Array.isArray(freshFc.features) && Array.isArray(histFc.features)) {
        const fk = countByKind(freshFc.features);
        const hk = countByKind(histFc.features);
        expect(fk.building === hk.building && fk.road === hk.road && fk.water === hk.water,
          'fresh-pin-parity',
          `per-kind lengths must match (fresh ${JSON.stringify(fk)} vs historical ${JSON.stringify(hk)})`);
        for (const d of parityDiffs(freshFc.features, histFc.features)) {
          expect(false, 'fresh-pin-parity', d);
        }
        expect(countNamedDrivable(freshFc.features) > 0, 'fresh-pin-parity',
          'fresh pin must carry at least one named drivable road');
      }
      mark('fresh-pin-parity', before);

      // vendor-pins: vendored MapLibre dist bytes equal the tarball-measured
      // SHA-256 + byte-size constants; licence retained and contains BSD.
      before = failures.length;
      const vendorDir = path.join(REPO, 'toolkit', 'viewer', 'vendor');
      for (const [name, pin] of Object.entries(VENDOR_PINS)) {
        const vendorPath = path.join(vendorDir, name);
        let data = null;
        try { data = fs.readFileSync(vendorPath); } catch { data = null; }
        expect(data !== null, 'vendor-pins',
          `vendored file must exist: toolkit/viewer/vendor/${name}`);
        if (data !== null) {
          expect(data.length === pin.bytes, 'vendor-pins',
            `vendored ${name} must be ${pin.bytes} bytes (got ${data.length})`);
          expect(sha256Hex(data) === pin.sha256, 'vendor-pins',
            `vendored ${name} SHA-256 must equal the pinned tarball value`);
        }
      }
      let licence = null;
      try { licence = fs.readFileSync(path.join(vendorDir, 'maplibre-gl-LICENSE.txt'), 'utf8'); } catch { licence = null; }
      expect(licence !== null && licence.includes('BSD'), 'vendor-pins',
        'vendored licence file must exist and contain BSD');
      mark('vendor-pins', before);

      // First-party viewer sources, read once for the marks below (reads are
      // silent here; each mark asserts non-emptiness under its own name).
      let appText = '';
      let htmlText = '';
      try { appText = fs.readFileSync(path.join(REPO, 'toolkit', 'viewer', 'app.js'), 'utf8'); } catch { appText = ''; }
      try { htmlText = fs.readFileSync(path.join(REPO, 'toolkit', 'viewer', 'index.html'), 'utf8'); } catch { htmlText = ''; }

      // serve-fetch: programmatic toolkit serve on a free loopback port.
      // Rooted at builds/ampang when present; the mounts are independent of
      // the root, so a scratch fixture root is an equivalent fallback.
      // Glyph buckets are asserted here too (plan 15-04): each shipped
      // bucket must serve 200 over the /__viewer/ mount.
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
          const mapMarker = '<div id=' + '"map">';
          const home = await rawGet(port, '/__viewer/');
          expect(home.status === 200, 'serve-fetch', `GET /__viewer/ must be 200 (got ${home.status})`);
          expect(home.body.includes(mapMarker), 'serve-fetch', 'GET /__viewer/ must contain the map container marker');
          expect(home.body.includes('Colour by height source') && home.body.includes('Buildings'),
            'serve-fetch', 'GET /__viewer/ must contain the panel heading and toggle label');
          for (const asset of ['/__viewer/app.js', '/__viewer/vendor/maplibre-gl.mjs', '/__viewer/vendor/maplibre-gl-worker.mjs', '/__viewer/vendor/maplibre-gl.css']) {
            const res = await rawGet(port, asset);
            expect(res.status === 200, 'serve-fetch', `GET ${asset} must be 200 (got ${res.status})`);
          }
          const pointer = await rawGet(port, '/__extract/active.json');
          expect(pointer.status === 200, 'serve-fetch', `GET /__extract/active.json must be 200 (got ${pointer.status})`);
          let servedPin = '';
          try {
            const parsedPointer = JSON.parse(pointer.body);
            if (parsedPointer && typeof parsedPointer.pin === 'string') servedPin = parsedPointer.pin;
          } catch { servedPin = ''; }
          expect(servedPin !== '' && servedPin === activePin, 'serve-fetch',
            `served pin pointer must name the active pin (got ${servedPin})`);
          if (servedPin) {
            const feats = await rawGet(port, `/__extract/${servedPin}/features.geojson`);
            expect(feats.status === 200, 'serve-fetch', `GET /__extract/<pin>/features.geojson must be 200 (got ${feats.status})`);
            let servedFc = null;
            try { servedFc = JSON.parse(feats.body); } catch { servedFc = null; }
            expect(servedFc !== null && Array.isArray(servedFc.features), 'serve-fetch',
              'served features.geojson must parse with a features array');
            if (servedFc !== null && freshMan !== null && freshMan.counts) {
              const kc = countByKind(servedFc.features);
              expect(kc.building === freshMan.counts.buildings && kc.road === freshMan.counts.roads && kc.water === freshMan.counts.water,
                'serve-fetch',
                `served kind counts must equal active manifest counts (served ${JSON.stringify(kc)} vs manifest ${freshMan.counts.buildings}/${freshMan.counts.roads}/${freshMan.counts.water})`);
            } else {
              expect(false, 'serve-fetch', 'active manifest counts must load for the served-count comparison');
            }
          }
          const glyphDirForServe = path.join(REPO, 'toolkit', 'viewer', 'glyphs', 'system-sans');
          let shippedBuckets = [];
          try {
            shippedBuckets = fs.readdirSync(glyphDirForServe).filter((n) => n.endsWith('.pbf')).sort();
          } catch { shippedBuckets = []; }
          expect(shippedBuckets.length > 0, 'serve-fetch',
            'at least one shipped glyph bucket must exist under toolkit/viewer/glyphs/system-sans/');
          for (const bucketFile of shippedBuckets) {
            const glyphUrl = `/__viewer/glyphs/system-sans/${bucketFile}`;
            const glyphRes = await rawGet(port, glyphUrl);
            expect(glyphRes.status === 200, 'serve-fetch',
              `GET ${glyphUrl} must be 200 (got ${glyphRes.status})`);
            expect(glyphRes.body.length > 0, 'serve-fetch',
              `GET ${glyphUrl} must return a non-empty body`);
          }
          // Bare-mount probe (WR-02): /__viewer (no trailing slash) must
          // 301-redirect to /__viewer/ preserving the query string, so the
          // shell's relative assets resolve under the mount; the redirect
          // target must serve the shell 200.
          const bareRes = await rawGet(port, '/__viewer?mode=source');
          expect(bareRes.status === 301, 'serve-fetch',
            `GET /__viewer?mode=source must be 301 (got ${bareRes.status})`);
          const bareLoc = (bareRes.headers && bareRes.headers.location) || '';
          expect(bareLoc === '/__viewer/?mode=source', 'serve-fetch',
            `bare-mount Location must be /__viewer/?mode=source (got ${bareLoc})`);
          if (bareLoc) {
            const bareHome = await rawGet(port, bareLoc);
            expect(bareHome.status === 200 && bareHome.body.includes(mapMarker), 'serve-fetch',
              `redirect target ${bareLoc} must serve the shell 200 (got ${bareHome.status})`);
          }
          // NUL-byte probes (CR-01): a decoded %00 must be rejected with 400
          // on both the mount and build-root branches, and the server must
          // survive to answer the next request (pre-fix it threw
          // synchronously inside the handler and killed the process).
          for (const nulPath of ['/__viewer/%00', '/%00.js']) {
            const nulRes = await rawGet(port, nulPath);
            expect(nulRes.status === 400, 'serve-fetch',
              `NUL probe ${nulPath} must return 400 (got ${nulRes.status})`);
          }
          const afterNul = await rawGet(port, '/__viewer/');
          expect(afterNul.status === 200, 'serve-fetch',
            `server must survive the NUL probes (GET /__viewer/ after got ${afterNul.status})`);
          // Extract-mount allowlist (IN-07): only active.json and
          // <pin>/features.geojson serve; other real files in the pin dir
          // (manifest.json exists on disk) must 404 without content leak.
          if (activePin !== '') {
            const manifestUrl = `/__extract/${activePin}/manifest.json`;
            const manifestRes = await rawGet(port, manifestUrl);
            expect(manifestRes.status === 404, 'serve-fetch',
              `extract allowlist: GET ${manifestUrl} must be 404 (got ${manifestRes.status})`);
            expect(!manifestRes.body.includes('featuresSha256'), 'serve-fetch',
              'extract allowlist: manifest probe must not leak manifest content');
          }
          // Traversal probes (T-15-15, plan 15-05): raw-path spellings sent
          // verbatim — http.request path is NOT canonicalised client-side,
          // so the server sees exactly what an attacker would send. Each
          // spelling must return 403/404 AND leak neither the pin-pointer
          // signature (the active pin name / "pin" key) nor the app.js
          // signature (setWorkerUrl) in its body.
          const traversalProbes = [
            '/__viewer/%2e%2e/extract/active.json',
            '/__viewer/..%2fextract%2factive.json',
            '/__extract/../viewer/app.js',
            '/__extract/%2e%2e/viewer/app.js',
            '/__viewer%5c..%5cextract%5cactive.json',
            '/__viewer/glyphs/system-sans/../../active.json',
          ];
          for (const probePath of traversalProbes) {
            const probeRes = await rawGet(port, probePath);
            expect(probeRes.status === 403 || probeRes.status === 404, 'serve-fetch',
              `traversal probe ${probePath} must return 403/404 (got ${probeRes.status})`);
            const leakedPin = activePin !== '' && probeRes.body.includes(activePin);
            const leakedSig = probeRes.body.includes('"pin"') || probeRes.body.includes('setWorkerUrl');
            expect(!leakedPin && !leakedSig, 'serve-fetch',
              `traversal probe ${probePath} must not leak pin/app content signatures`);
          }
          // Mount-containment probes (WR-06): the spellings above collapse
          // away from the mounts during URL normalisation, so they never
          // reach the per-mount containment branch. The probes below are
          // crafted to survive normalisation INTO the mount join and to
          // escape it without containment: an absolute drive-letter rel
          // discards the mount root in path.resolve (must be the mount
          // 403), and a double-encoded spelling stays a literal in-mount
          // segment (must be the mount 404). Deleting the containment
          // check in serve.js would turn the drive probes into 200s
          // leaking C:\Windows\win.ini content.
          const containmentProbes = [
            { path: '/__viewer/C:/Windows/win.ini', status: 403 },
            { path: '/__viewer/%43%3a%5cWindows%5cwin.ini', status: 403 },
            { path: '/__extract/C:/Windows/win.ini', status: 403 },
            { path: '/__viewer/%252e%252e%252fpackage.json', status: 404 },
          ];
          for (const cp of containmentProbes) {
            const cpRes = await rawGet(port, cp.path);
            expect(cpRes.status === cp.status, 'serve-fetch',
              `containment probe ${cp.path} must return ${cp.status} (got ${cpRes.status})`);
            const cpLeaked = cpRes.body.includes('[fonts]')
              || cpRes.body.includes('"cyber-ampunk"')
              || cpRes.body.includes('"pin"')
              || cpRes.body.includes('setWorkerUrl');
            expect(!cpLeaked, 'serve-fetch',
              `containment probe ${cp.path} must not leak file content`);
          }
          // Outside-both-mounts probes (WR-06): dot-dot spellings that
          // normalise out of the mounts entirely must still 403/404 at
          // the build root without leaking repo file content.
          for (const outsidePath of ['/__viewer/../../package.json', '/__extract/../../../package.json']) {
            const outRes = await rawGet(port, outsidePath);
            expect(outRes.status === 403 || outRes.status === 404, 'serve-fetch',
              `outside-mount probe ${outsidePath} must return 403/404 (got ${outRes.status})`);
            expect(!outRes.body.includes('"cyber-ampunk"') && !outRes.body.includes('"scripts"'), 'serve-fetch',
              `outside-mount probe ${outsidePath} must not leak package.json content`);
          }
          // Symlink/junction probe (WR-06): a directory link inside the
          // viewer mount pointing at the repo root is lexically inside
          // the mount but its realpath escapes it, exercising the
          // realpath containment clause. The fixture link is created
          // and removed by this check (junction on Windows, dir symlink
          // elsewhere); it must never survive the run.
          const probeLink = path.join(REPO, 'toolkit', 'viewer', '.traversal-probe-link');
          let probeLinkCreated = false;
          try { fs.unlinkSync(probeLink); } catch { /* no stale link */ }
          try { fs.rmdirSync(probeLink); } catch { /* no stale junction */ }
          try {
            if (process.platform === 'win32') fs.symlinkSync(REPO, probeLink, 'junction');
            else fs.symlinkSync(REPO, probeLink, 'dir');
            probeLinkCreated = true;
          } catch (e) {
            expect(false, 'serve-fetch',
              `junction/symlink probe fixture could not be created (${e && e.message ? e.message : e})`);
          }
          if (probeLinkCreated) {
            try {
              const linkRes = await rawGet(port, '/__viewer/.traversal-probe-link/package.json');
              expect(linkRes.status === 403, 'serve-fetch',
                `junction probe /__viewer/.traversal-probe-link/package.json must return 403 (got ${linkRes.status})`);
              expect(!linkRes.body.includes('"cyber-ampunk"'), 'serve-fetch',
                'junction probe must not leak package.json content');
            } finally {
              try { fs.rmdirSync(probeLink); } catch { try { fs.unlinkSync(probeLink); } catch { /* already gone */ } }
            }
          }
        }
      } catch (e) {
        expect(false, 'serve-fetch', `serve-fetch raised: ${e && e.message ? e.message : e}`);
      } finally {
        await closeServer(serverToClose);
      }
      mark('serve-fetch', before);

      // style-expressions: locked literals in app.js, bbox-vs-manifest, the
      // WIDTH_TABLE_VIEWER mirror, NavigationControl option subset, and the
      // no-hard-coded-census guard.
      before = failures.length;
      expect(appText.length > 0, 'style-expressions', 'toolkit/viewer/app.js must exist and be non-empty');
      for (const stop of ["5, '#17677F'", "15, '#0E8FB5'", "30, '#4F46E5'", "60, '#9333EA'", "100, '#D946EF'"]) {
        expect(appText.includes(stop), 'style-expressions', `ramp stop literal missing: ${stop}`);
      }
      for (const hex of ['#17677F', '#0E8FB5', '#4F46E5', '#9333EA', '#D946EF', '#2EE6A8', '#FBBF24', '#64748B', '#FF2D95', '#A78BFA', '#38BDF8', '#7D94A8', '#0B3D66', '#070510']) {
        expect(appText.includes(hex), 'style-expressions', `locked colour literal missing: ${hex}`);
      }
      for (const expr of ["['get', 'render_height']", "['get', 'render_min_height']", "'hide_3d'"]) {
        expect(appText.includes(expr), 'style-expressions', `frozen-property expression missing: ${expr}`);
      }
      expect(appText.includes('glyphs/{fontstack}/{range}.pbf') && appText.includes('{fontstack}') && appText.includes('{range}'),
        'style-expressions', 'glyphs template must carry both {fontstack} and {range} tokens');
      expect(/hash\s*:\s*true/.test(appText), 'style-expressions', 'hash:true token missing');
      expect(appText.includes('isCameraHash') && appText.includes('hashMovedDuringLoad'), 'style-expressions',
        'valid-camera-hash gating (isCameraHash / hashMovedDuringLoad) missing (WR-05)');
      expect(appText.includes("visibility: currentLabels ? 'visible' : 'none'"), 'style-expressions',
        'initial label visibility must build from the live currentLabels variable (IN-01)');
      expect(appText.includes("currentMode === 'source' ? SOURCE_CASE : RAMP"), 'style-expressions',
        'initial extrusion colour must build from the live currentMode variable (IN-01)');
      expect(appText.includes('Object.prototype.hasOwnProperty.call(WIDTH_TABLE_VIEWER'), 'style-expressions',
        'width lookup must use the own-property guard (IN-02)');
      expect(appText.includes('setPaintProperty') && appText.includes('fill-extrusion-color'),
        'style-expressions', 'setPaintProperty fill-extrusion-color swap tokens missing');
      expect(appText.includes('honestyPct') && appText.includes('total===0'),
        'style-expressions', 'honestyPct denominator guard (total===0) missing');
      expect(appText.includes('/^[\\w.-]+$/'), 'style-expressions', 'pin validation regex missing');
      expect(appText.includes("includes('..')"), 'style-expressions', 'pin dot-dot rejection missing');
      expect(appText.includes('Array.isArray(data.features)'), 'style-expressions',
        'features-envelope validation (Array.isArray(data.features)) missing (WR-03)');
      expect(appText.includes('features.geojson is missing or malformed at'), 'style-expressions',
        'malformed-extract error copy with the attempted URL missing (WR-03)');
      const bboxVals = {};
      for (const [constName, key] of [['BBOX_WEST', 'west'], ['BBOX_SOUTH', 'south'], ['BBOX_EAST', 'east'], ['BBOX_NORTH', 'north']]) {
        const bm = appText.match(new RegExp(constName + '\\s*=\\s*([0-9.]+)'));
        bboxVals[key] = bm ? parseFloat(bm[1]) : NaN;
      }
      for (const key of ['west', 'south', 'east', 'north']) {
        const expectedBbox = freshMan !== null && freshMan.bbox ? freshMan.bbox[key] : NaN;
        expect(Number.isFinite(bboxVals[key]) && Number.isFinite(expectedBbox) && Math.abs(bboxVals[key] - expectedBbox) <= 1e-6,
          'style-expressions',
          `bbox ${key} constant must equal the active manifest within 1e-6 (app ${bboxVals[key]} vs manifest ${expectedBbox})`);
      }
      const widthEntries = {};
      const widthRe = /(\w+):\s*\{\s*width:\s*(\d+),\s*type:\s*'([^']+)'\s*\}/g;
      let wm = null;
      while ((wm = widthRe.exec(appText)) !== null) {
        widthEntries[wm[1]] = { width: Number(wm[2]), type: wm[3] };
      }
      expect(deepEqual(widthEntries, WIDTH_TABLE), 'style-expressions',
        `WIDTH_TABLE_VIEWER mirror must deep-equal widths.js WIDTH_TABLE (got ${JSON.stringify(widthEntries)})`);
      const navMatch = appText.match(/new NavigationControl\(\{([^}]*)\}/);
      expect(navMatch !== null, 'style-expressions', 'NavigationControl construction must be present');
      if (navMatch !== null) {
        const navKeys = [...navMatch[1].matchAll(/(\w+)\s*:/g)].map((m) => m[1]);
        const allowedNav = new Set(['showZoom', 'showCompass', 'visualizePitch']);
        expect(navKeys.length === 3 && navKeys.every((k) => allowedNav.has(k)), 'style-expressions',
          `NavigationControl options must be exactly showZoom/showCompass/visualizePitch (got ${navKeys.join(',')})`);
      }
      expect(!appText.includes('95.7') && !appText.includes('464'), 'style-expressions',
        'app.js must not hard-code census percentage/count literals');
      // Road-labels layer lane (plan 15-04): locked symbol layer over the
      // roads source, line placement, halo paint, and the Advisory 4 clamp —
      // text-size stops 12->12 / 14->12 / 16->14, so no zoom renders below
      // the 12px Label token and no smaller stop exists anywhere in app.js.
      expect(appText.includes("id: 'road-labels'") && appText.includes("type: 'symbol'"),
        'style-expressions', 'road-labels symbol layer missing');
      expect(appText.includes('minzoom: 13') && appText.includes('maxzoom: 18'),
        'style-expressions', 'road-labels minzoom 13 / maxzoom 18 tokens missing');
      expect(appText.includes("['in', ['get', 'class'], ['literal', DRIVABLE]]")
        && appText.includes("['!=', ['get', 'name'], null]")
        && appText.includes("['!=', ['get', 'name'], '']"),
        'style-expressions', 'road-labels filter (drivable class + non-empty name) tokens missing');
      expect(appText.includes("'text-font': ['system-sans']"),
        'style-expressions', "road-labels text-font ['system-sans'] token missing");
      expect(appText.includes("'text-field': ['get', 'name']"),
        'style-expressions', "road-labels text-field ['get', 'name'] token missing");
      expect(appText.includes("'symbol-placement': 'line'"),
        'style-expressions', "road-labels symbol-placement 'line' token missing");
      expect(appText.includes("'text-allow-overlap': false") && appText.includes("'text-ignore-placement': false"),
        'style-expressions', 'road-labels overlap tokens (allow false / ignore false) missing');
      expect(appText.includes("'text-color': '#E2E8F0'") && appText.includes("'text-halo-color': '#070510'"),
        'style-expressions', 'road-labels text/halo colour tokens missing');
      expect(appText.includes("'text-halo-width': 1.5") && appText.includes("'text-halo-blur': 0.4"),
        'style-expressions', 'road-labels halo width 1.5 / blur 0.4 tokens missing');
      expect(appText.includes("'text-size': ['interpolate', ['linear'], ['zoom'], 12, 12, 14, 12, 16, 14]"),
        'style-expressions', 'road-labels clamped text-size stops 12->12 / 14->12 / 16->14 missing');
      expect(!appText.includes('12, 10'),
        'style-expressions', 'no 12, 10 text-size stop may exist anywhere in app.js (12px clamp, Advisory 4)');
      mark('style-expressions', before);

      // query-state: mode read, hash-preserving replaceState sync, the
      // aria-pressed flip, and the paint-only swap wiring.
      before = failures.length;
      expect(appText.includes("params.get('mode')"), 'query-state', 'mode param read token missing');
      expect(/history\.replaceState/.test(appText) && appText.includes('location.hash'), 'query-state',
        'replaceState with location.hash preservation token missing');
      expect(appText.includes("setAttribute('aria-pressed'"), 'query-state', 'aria-pressed flip token missing');
      expect(appText.includes('setPaintProperty') && appText.includes('fill-extrusion-color'), 'query-state',
        'paint-property swap tokens missing');
      expect(appText.includes("'source'") && appText.includes("'ramp'"), 'query-state', 'mode value tokens missing');
      expect(htmlText.includes('aria-pressed="false"'), 'query-state', 'toggle must start aria-pressed=false in index.html');
      // Legend swap (WR-01): .legend sets display:flex, which would override
      // the UA [hidden] rule — the explicit [hidden] rule must outrank it,
      // and mode sync must flip both blocks' hidden properties.
      expect(htmlText.includes('.legend[hidden] { display: none; }'), 'query-state',
        'index.html must carry the .legend[hidden] display:none rule (WR-01)');
      // Panel scroll contract (WR-04): the base panel is capped to the
      // viewport with its own scroll; compare mode lifts the cap so the
      // docked column stays full height.
      const panelRule = (htmlText.match(/(?:^|\n)\s*\.panel\s*\{([^}]*)\}/) || [])[1] || '';
      expect(/max-height:\s*calc\(100vh - 32px\)/.test(panelRule) && /overflow-y:\s*auto/.test(panelRule),
        'query-state', '.panel must carry max-height: calc(100vh - 32px) with its own scroll (WR-04)');
      const comparePanelRule = (htmlText.match(/body\.compare \.panel\s*\{([^}]*)\}/) || [])[1] || '';
      expect(/max-height:\s*none/.test(comparePanelRule), 'query-state',
        'body.compare .panel must override the base max-height (docked column stays full height)');
      expect(appText.includes('legendRampEl.hidden') && appText.includes('legendSourceEl.hidden'), 'query-state',
        'mode sync must flip both legend blocks via the hidden property');
      // Post-fetch failure surfacing (WR-04): catch-all shows the overlay,
      // a pre-load map error shows it once, count writes are guarded, and
      // the inline watchdog covers a module that never runs.
      expect(appText.includes("map.on('error'"), 'query-state',
        'pre-load map error handler token missing (WR-04)');
      expect(appText.includes('main().catch'), 'query-state',
        'main catch-all token missing (WR-04)');
      expect(appText.includes('clearWatchdog') && appText.includes('__viewerWatchdog'), 'query-state',
        'watchdog clearing wiring missing (WR-04)');
      expect(htmlText.includes('__viewerWatchdog') && htmlText.includes('setTimeout'), 'query-state',
        'index.html inline watchdog missing (WR-04)');
      // Labels lane (plan 15-04): ?labels= read once at load, visibility
      // swap through setLayoutProperty, and the panel checkbox (after the
      // honesty caption, checked by default) wired to the same state.
      expect(appText.includes("params.get('labels')"), 'query-state', 'labels param read token missing');
      expect(appText.includes("setLayoutProperty('road-labels', 'visibility'"), 'query-state',
        'road-labels visibility setLayoutProperty token missing');
      expect(appText.includes("getElementById('labels-toggle')"), 'query-state',
        'labels checkbox lookup token missing');
      expect(/labelsEl\.addEventListener\('change'/.test(appText) && appText.includes('labelsEl.checked'),
        'query-state', 'labels checkbox change wiring tokens missing');
      expect(appText.includes('applyLabels'), 'query-state', 'applyLabels wiring token missing');
      expect(htmlText.includes('Road labels'), 'query-state', 'index.html must carry the Road labels checkbox label');
      expect(/id="labels-toggle"[^>]*type="checkbox"[^>]*checked/.test(htmlText)
        || /id="labels-toggle"[^>]*checked[^>]*type="checkbox"/.test(htmlText),
        'query-state', 'labels checkbox must be a native checked-by-default checkbox in index.html');
      const honestyIdx = htmlText.indexOf('honesty-caption');
      const labelsIdx = htmlText.indexOf('Road labels');
      expect(honestyIdx !== -1 && labelsIdx > honestyIdx, 'query-state',
        'Road labels checkbox must sit after the honesty caption in the panel');
      mark('query-state', before);

      // pin-root (Phase 21): the ?pin=&root= handoff. The URL pin is guarded by
      // the same grammar as the active pointer, root=creation swaps only the
      // mount prefix over the unchanged literal template, and the pointer is
      // only ever read (no fetch carries a method).
      before = failures.length;
      expect(appText.includes("params.get('pin')"), 'pin-root', 'pin param read token missing');
      expect(appText.includes("params.get('root')"), 'pin-root', 'root param read token missing');
      expect(appText.includes("params.get('root') === 'creation'"), 'pin-root',
        "the exact root === 'creation' branch token missing");
      expect(appText.includes('`/__extract/${pin}/features.geojson`'), 'pin-root',
        'the literal /__extract/${pin}/features.geojson template must remain in the source');
      const baseSwap = "FEATURES_URL.replace('/__extract/', '/__creation/')";
      expect(countOccurrences(appText, baseSwap) === 1, 'pin-root',
        `the base-swap expression must occur exactly once (got ${countOccurrences(appText, baseSwap)})`);
      const templateIdx = appText.indexOf('`/__extract/${pin}/features.geojson`');
      const swapIdx = appText.indexOf(baseSwap);
      expect(templateIdx !== -1 && swapIdx > templateIdx, 'pin-root',
        'the base swap must follow the features template assignment (scoped to that branch)');
      expect(/function\s+validPin\s*\(/.test(appText), 'pin-root', 'validPin predicate missing');
      expect(appText.includes('validPin(pinParam)'), 'pin-root', 'validPin must guard the URL pin');
      expect(appText.includes('validPin(activePin)'), 'pin-root', 'validPin must guard the active pointer pin');
      expect(!/method\s*:/.test(appText), 'pin-root', 'no fetch may carry a method (the pointer is read-only)');
      expect(/const ACTIVE_URL = '\/__extract\/active\.json';/.test(appText), 'pin-root',
        "ACTIVE_URL must stay '/__extract/active.json'");
      const activeFetchIdx = appText.indexOf('fetch(ACTIVE_URL)');
      const featuresFetchIdx = appText.indexOf('fetch(FEATURES_URL)');
      expect(activeFetchIdx !== -1 && featuresFetchIdx !== -1 && activeFetchIdx < featuresFetchIdx, 'pin-root',
        'the active pointer fetch must precede the features fetch in the source');
      const pinRootScan = fetchArgViolations(appText);
      expect(pinRootScan.count >= 2, 'pin-root', `expected at least two fetch calls (got ${pinRootScan.count})`);
      expect(pinRootScan.violations.length === 0, 'pin-root',
        `fetch-argument violations: ${pinRootScan.violations.join('; ')}`);
      mark('pin-root', before);

      // picker (Phase 21): the map picker over /__creation/index.json. The
      // served order is rendered, the selected row is aria-current, roving
      // tabindex with arrows, and one reload path preserving the rest of the
      // query (root only for creation pins).
      before = failures.length;
      expect(countOccurrences(appText, "INDEX_URL = '/__creation/index.json'") === 1, 'picker',
        'INDEX_URL must be declared exactly once');
      expect(appText.includes('fetch(INDEX_URL)'), 'picker', 'the picker must fetch the index');
      expect(appText.includes("getElementById('pin-list')"), 'picker', '#pin-list lookup missing');
      expect(htmlText.includes('id="pin-list"') && htmlText.includes('#pin-list'), 'picker',
        '#pin-list markup/styles missing');
      expect(appText.includes("'pin-row'") && htmlText.includes('pin-row'), 'picker', 'pin-row wiring missing');
      expect(appText.includes('aria-current') && htmlText.includes('aria-current'), 'picker',
        'aria-current token missing');
      expect(appText.includes('tabIndex'), 'picker', 'roving tabIndex token missing');
      expect(appText.includes('ArrowDown') && appText.includes('ArrowUp'), 'picker', 'arrow key tokens missing');
      expect(appText.includes('location.assign'), 'picker', 'the reload path must be location.assign');
      // IN-03: the query-preservation assertion is scoped to choosePin itself
      // (a global token search is satisfied by syncQuery even if choosePin
      // stops preserving the query). WR-07: the previous camera hash must not
      // be carried into the new pin.
      const choosePinSrc = extractFunctionBalanced(appText, 'choosePin');
      expect(choosePinSrc !== null, 'picker', 'choosePin function must be extractable');
      if (choosePinSrc !== null) {
        expect(choosePinSrc.includes('new URLSearchParams(location.search)'), 'picker',
          'choosePin must preserve the whole query');
        expect(!choosePinSrc.includes('location.hash'), 'picker',
          'choosePin must not carry the previous camera hash (it suppresses the new pin fit)');
        expect(choosePinSrc.includes('location.assign'), 'picker', 'choosePin must reload via location.assign');
      }
      expect(appText.includes("q.set('pin'"), 'picker', 'choose must set pin');
      expect(appText.includes("q.set('root'") && appText.includes("q.delete('root'"), 'picker',
        'choose must set root for creation pins and delete it otherwise');
      for (const field of ['index.active', 'index.pins', 'entry.createdAt', 'entry.counts', 'entry.root']) {
        expect(appText.includes(field), 'picker', `index field not consumed: ${field}`);
      }
      expect(!/\/__extract\/[^`$'"]+features\.geojson/.test(appText), 'picker',
        'no hardcoded pin may appear in the extract features path');
      expect(!/\/__creation\/[^`$'"]+features\.geojson/.test(appText), 'picker',
        'no hardcoded pin may appear in the creation features path');
      mark('picker', before);

      // compare (Phase 21): the compare controller and its markup. Copy tokens
      // are asserted over the compare surface (app.js + index.html) because
      // the wiring lives in the controller and the labels/headers/rows in the
      // panel; ids are additionally required in app.js where they are looked
      // up. The table is a real table (caption + scoped headers), the note is
      // the single new alert region, and the bbox-area row uses the metre
      // mirror with the km2 divisor.
      before = failures.length;
      const compareSurface = appText + '\n' + htmlText;
      for (const token of [
        'compare-toggle', 'sync-toggle', 'compare-table',
        'Compare with Putrajaya', 'Sync cameras',
        'Metric', 'Selected', 'Putrajaya', 'Δ',
        'Buildings', 'Roads', 'Water', 'Bbox area',
        // The plan's token is `map.remove()` (the MapLibre Map method); the
        // second instance is the variable compareMap, so the literal call is
        // compareMap.remove() followed by nulling - asserting both is the
        // same contract and a stronger one (the primary map is never removed).
        'compareMap.remove()', 'compareMap = null',
        'jumpTo', 'if (syncing) return', 'if (!compareMap)',
        'buildStyle(', 'Selected · ', 'Reference · ',
      ]) {
        expect(compareSurface.includes(token), 'compare', `missing compare token: ${token}`);
      }
      for (const id of ['compare-toggle', 'sync-toggle', 'compare-table']) {
        expect(appText.includes(id), 'compare', `compare wiring must look up #${id} in app.js`);
      }
      // WR-05: the toggle is disabled in the markup and only enabled from the
      // map load handler, so a pre-load click cannot desync the checkbox.
      expect(/id="compare-toggle"[^>]*\bdisabled\b/.test(htmlText), 'compare',
        '#compare-toggle must start disabled in index.html (map not ready)');
      expect(appText.includes('compareToggleEl.disabled = false'), 'compare',
        'the compare toggle must be enabled once the map exists');
      const loadHandlerIdx = appText.indexOf("map.on('load'");
      expect(loadHandlerIdx !== -1 && appText.indexOf('compareToggleEl.disabled = false') > loadHandlerIdx, 'compare',
        'the compare toggle must be enabled from the map load handler');
      // WR-06: the in-flight reference promise is shared and the second map
      // is built only from loaded features.
      expect(appText.includes('reference.promise') && appText.includes('Array.isArray(reference.features)'), 'compare',
        'reference fetch must cache its promise and build the second map only from loaded features (WR-06)');
      const compareTableIdx = htmlText.indexOf('id="compare-table"');
      const compareTableEnd = compareTableIdx === -1 ? -1 : htmlText.indexOf('</table>', compareTableIdx);
      const compareTableHtml = compareTableIdx !== -1 && compareTableEnd !== -1
        ? htmlText.slice(compareTableIdx, compareTableEnd)
        : '';
      expect(compareTableHtml.includes('<caption'), 'compare',
        'compare table must carry a caption');
      expect(compareTableHtml.includes('scope="col"'), 'compare',
        'compare table column headers must use scope="col"');
      expect(compareTableHtml.includes('scope="row"'), 'compare',
        'compare metric cells must use scope="row"');
      expect(/id="compare-note"[^>]*role="alert"/.test(htmlText), 'compare',
        '#compare-note must carry role="alert"');
      const bboxFnSrc = extractFunctionBalanced(appText, 'bboxAreaKm2');
      expect(bboxFnSrc !== null, 'compare', 'bboxAreaKm2 function must exist in app.js');
      if (bboxFnSrc !== null) {
        expect(bboxFnSrc.includes('metresPerDegree('), 'compare',
          'bbox area must use the metresPerDegree mirror');
        expect(bboxFnSrc.includes('1e6'), 'compare',
          'bbox area must divide by 1e6 for km2');
      }
      mark('compare', before);

      // metres-mirror (Phase 21): the app.js mirror of project.js
      // metresPerDegree must be numerically equal on both axes at the pinned
      // latitude (relative 1e-9) - never trusted by eye.
      before = failures.length;
      const mirrorFn = extractMetresImpl(appText);
      expect(typeof mirrorFn === 'function', 'metres-mirror',
        'metresPerDegree (with EARTH_R) must be extractable from app.js');
      if (typeof mirrorFn === 'function') {
        for (const problem of mirrorProblems(mirrorFn)) expect(false, 'metres-mirror', problem);
      }
      mark('metres-mirror', before);

      // map-pane-height (CR-01): the absolutely positioned #map needs a pane
      // with a real height in base mode (compare off); the static predicate
      // catches the zero-height class, browser measurement stays Phase 22.
      before = failures.length;
      for (const problem of mapPaneHeightProblems(htmlText)) expect(false, 'map-pane-height', problem);
      mark('map-pane-height', before);

      // zero-network-scan: first-party files only (vendor dist is pinned by
      // hash instead). One attribution-URL allowlist entry, inside the
      // customAttribution string; every fetch argument same-origin.
      before = failures.length;
      expect(appText.length > 0 && htmlText.length > 0, 'zero-network-scan', 'both first-party viewer files must exist');
      const appViolations = scanViewerText(appText);
      expect(appViolations.length === 0, 'zero-network-scan', `app.js scan violations: ${appViolations.join('; ')}`);
      const htmlViolations = scanViewerText(htmlText);
      expect(htmlViolations.length === 0, 'zero-network-scan', `index.html scan violations: ${htmlViolations.join('; ')}`);
      const allowlistProblems = allowlistViolations(appText, htmlText);
      expect(allowlistProblems.length === 0, 'zero-network-scan',
        `attribution allowlist violations: ${allowlistProblems.join('; ')}`);
      const fetchScan = fetchArgViolations(appText);
      expect(fetchScan.count >= 2, 'zero-network-scan', `expected at least two fetch calls (got ${fetchScan.count})`);
      expect(fetchScan.violations.length === 0, 'zero-network-scan',
        `fetch-argument violations: ${fetchScan.violations.join('; ')}`);
      expect(appText.includes("setWorkerUrl('./vendor/maplibre-gl-worker.mjs')"), 'zero-network-scan',
        'worker must be wired to the vendored relative path');
      expect(appText.includes('{fontstack}') && appText.includes('{range}'), 'zero-network-scan',
        'glyphs template must contain both {fontstack} and {range}');
      mark('zero-network-scan', before);

      // glyph-coverage: independently enumerate required codepoints from
      // the active pin, hand-decode every shipped glyph bucket, and assert
      // the decoded id set EQUALS the enumerated set (exact subset).
      before = failures.length;
      {
        const required = enumerateRequiredCodepoints(
          freshFc !== null && Array.isArray(freshFc.features) ? freshFc.features : null);
        const glyphDir = path.join(REPO, 'toolkit', 'viewer', 'glyphs', 'system-sans');
        let bucketFiles = [];
        try {
          bucketFiles = fs.readdirSync(glyphDir).filter((n) => n.endsWith('.pbf')).sort();
        } catch { bucketFiles = []; }
        expect(bucketFiles.length > 0, 'glyph-coverage',
          'at least one shipped glyph bucket must exist under toolkit/viewer/glyphs/system-sans/');
        const decodedIds = new Set();
        let spaceAdvance = 0;
        for (const bucketFile of bucketFiles) {
          const bucketName = bucketFile.slice(0, -'.pbf'.length);
          let stacks = null;
          try {
            stacks = decodeGlyphBucket(fs.readFileSync(path.join(glyphDir, bucketFile)));
          } catch (e) {
            expect(false, 'glyph-coverage',
              `glyph bucket ${bucketFile} must hand-decode (${e && e.message ? e.message : e})`);
            stacks = null;
          }
          if (stacks === null) continue;
          const bucketMatch = bucketName.match(/^(\d+)-(\d+)$/);
          expect(bucketMatch !== null, 'glyph-coverage',
            `glyph bucket ${bucketFile} filename must be a numeric start-end range`);
          const bucketStart = bucketMatch ? Number(bucketMatch[1]) : 0;
          const bucketEnd = bucketMatch ? Number(bucketMatch[2]) : -1;
          expect(stacks.length === 1, 'glyph-coverage',
            `glyph bucket ${bucketFile} must contain exactly one fontstack (got ${stacks.length})`);
          for (const stack of stacks) {
            expect(stack.name === 'system-sans', 'glyph-coverage',
              `glyph bucket ${bucketFile} fontstack name must be system-sans (got ${stack.name})`);
            expect(stack.range === bucketName, 'glyph-coverage',
              `glyph bucket ${bucketFile} range string must equal the filename bucket (got ${stack.range} vs ${bucketName})`);
            for (const glyph of stack.glyphs) {
              expect(glyph.id !== null && glyph.id !== undefined, 'glyph-coverage',
                `glyph bucket ${bucketFile} carries a glyph with no id`);
              if (glyph.id === null || glyph.id === undefined) continue;
              expect(!decodedIds.has(glyph.id), 'glyph-coverage',
                `glyph id ${glyph.id} is duplicated across shipped buckets`);
              decodedIds.add(glyph.id);
              if (bucketMatch !== null) {
                expect(glyph.id >= bucketStart && glyph.id <= bucketEnd, 'glyph-coverage',
                  `glyph id ${glyph.id} must lie inside its bucket range ${bucketName} (IN-05)`);
              }
              if (glyph.id === 0x20) {
                spaceAdvance = glyph.advance;
                expect(glyph.bitmapLength === 0 && glyph.width === 0 && glyph.height === 0 && glyph.advance > 0, 'glyph-coverage',
                  `space glyph must carry an empty zero-size bitmap with advance > 0 (got bitmap ${glyph.bitmapLength}, ${glyph.width}x${glyph.height}, advance ${glyph.advance}) (IN-05)`);
              } else {
                expect(glyph.width > 0 && glyph.height > 0 && glyph.advance > 0, 'glyph-coverage',
                  `non-space glyph id ${glyph.id} must carry positive width/height/advance (got ${glyph.width}/${glyph.height}/${glyph.advance})`);
                expect(glyph.bitmapLength === glyph.width * glyph.height, 'glyph-coverage',
                  `non-space glyph id ${glyph.id} bitmap length must equal width*height (got ${glyph.bitmapLength} vs ${glyph.width * glyph.height})`);
              }
            }
          }
        }
        const missingIds = [...required].filter((cp) => !decodedIds.has(cp)).sort((a, b) => a - b);
        const extraIds = [...decodedIds].filter((cp) => !required.has(cp)).sort((a, b) => a - b);
        expect(missingIds.length === 0, 'glyph-coverage',
          `decoded glyph id set must cover every enumerated codepoint (missing: ${missingIds.join(',')})`);
        expect(extraIds.length === 0, 'glyph-coverage',
          `decoded glyph id set must contain no extras beyond the enumerated set (extra: ${extraIds.join(',')})`);
        expect(decodedIds.size === required.size, 'glyph-coverage',
          `decoded glyph id set size must equal enumerated size (got ${decodedIds.size} vs ${required.size})`);
        expect(decodedIds.has(0x20) && spaceAdvance > 0, 'glyph-coverage',
          `space glyph (id 32) must be present with advance > 0 (got ${spaceAdvance})`);
      }
      mark('glyph-coverage', before);

      // attribution: credit text present, exactly one copyright URL across
      // the first-party files, inside the customAttribution configuration.
      before = failures.length;
      expect(appText.includes('© OpenStreetMap contributors'), 'attribution',
        'OSM credit text must be present in app.js');
      expect(countOccurrences(appText, COPYRIGHT_URL) + countOccurrences(htmlText, COPYRIGHT_URL) === 1, 'attribution',
        'copyright URL must occur exactly once across first-party files');
      expect(appText.includes('customAttribution'), 'attribution', 'customAttribution must be configured in app.js');
      const exactAttribution = "customAttribution: '<a href=\"" + COPYRIGHT_URL + "\">© OpenStreetMap contributors (ODbL)</a>'";
      expect(appText.includes(exactAttribution), 'attribution',
        'exact static customAttribution literal must be present verbatim (IN-04)');
      mark('attribution', before);
    }
  } finally {
    if (scratchRoot) fs.rmSync(scratchRoot, { recursive: true, force: true });
  }
  const ok = failures.length === 0;
  console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', failures, checks }));
  return ok ? 0 : 1;
}

main().then(
  (code) => { process.exitCode = code; },
  (e) => { console.error('HARNESS ERROR:', e); process.exitCode = 2; }
);
