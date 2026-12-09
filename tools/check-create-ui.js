// House check for the create page (Phase 20, plans 20-01..20-03): proves the
// create page shell is served by the existing /__viewer/ mount with no serve
// change, its first-party files stay inside the one-host rule (Nominatim plus
// the ODbL attribution URL, nothing else, each exactly once), the pick-sans
// SDF bucket covers the graticule label set while the viewer's system-sans
// bucket keeps its exact subset, the zero-network viewer scan is still scoped
// to exactly its two files (never swept into this page's scan), the page's
// mirrored bbox math agrees numerically with toolkit/lib/geo/project.js, the
// readout copy and its commit-only live region hold, the selection layer keeps
// its style-declared sources, gesture constants and duration-0 camera moves,
// and the geocode seam resolves every network-call argument to /__ or the
// single Nominatim host with the exact request parameters and queue constants.
// Final sections: viewer-scope, network-allowlist, glyph-coverage, serve-fetch,
// bbox-math, readout, selection-tokens, geocode-seam, results-panel.
// Forbidden tokens are assembled from fragments so this file itself never
// carries the plain literals it hunts for (Pitfall 7, matching
// tools/check-viewer.js).
// Usage: node tools/check-create-ui.js [--self-check]
//   --self-check runs fixtures through the SAME scan helpers as the default
//   run: a clean control must pass, and each injected violation (hosted-CDN
//   URL, key token, elevation token, protocol-relative src, DOM sink, a
//   second Nominatim host, a second copyright URL, a second launch URL, a
//   launch URL on another port, an external fetch URL, a leading-const
//   external fetch that must resolve as a violation while the same-origin
//   proxy fetch and a same-origin helper pass, plus one mutated bbox mirror
//   per marker and a set of mutated results-panel copies - one per pinned
//   contract, each of which must be detected).
// Exit codes: 0 pass, 1 a check failed, 2 harness error.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { serve } = require('../toolkit/lib/serve.js');

const START = Date.now();
const SELF_CHECK = process.argv.includes('--self-check');

const REPO = path.resolve(__dirname, '..');
const CREATE_FILES = ['toolkit/viewer/create.html', 'toolkit/viewer/create.js', 'toolkit/viewer/create.css'];
const projectGeo = require('../toolkit/lib/geo/project.js');
const MIRROR_LAT = 2.93;
const MIRROR_LON = 101.68;

// The only external references the create page may ever carry - each exactly
// once across the three files: the geocode seam host, the attribution URL and
// the one fixed launch URL in the results panel.
const NOMINATIM_HOST = 'https://nominatim.' + 'openstreetmap.org/';
const COPYRIGHT_URL = 'https://www.open' + 'streetmap.org/copy' + 'right';
const LAUNCH_OPEN_URL = 'http://local' + 'host:8765/?map=putrajaya_test';
const CDN_TOKENS = ['cd' + 'n.', 'unp' + 'kg', 'jsdel' + 'ivr', 'google' + 'apis', 'demoti' + 'les'];
// Index-aligned with CDN_TOKENS: the real host each token exists to catch.
// The self-check asserts every sample contains its token, so a dead token
// (the reviewed 'unp'+'g' = 'unpg') fails even though the generic scheme
// rule would still flag the URL.
const CDN_SAMPLES = [
  'https://cdn.example.invalid/x.js',
  'https://unpkg.com/three/build/three.module.js',
  'https://cdn.jsdelivr.net/npm/x@1/x.js',
  'https://fonts.googleapis.com/css2?family=X',
  'https://demotiles.maplibre.org/style.json',
];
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
  const stripped = text.split(NOMINATIM_HOST).join('').split(COPYRIGHT_URL).join('').split(LAUNCH_OPEN_URL).join('');
  if (/https?:\/\//i.test(stripped)) violations.push('external URL outside the allowlist');
  if (/\bwss?:\/\//i.test(stripped)) violations.push('websocket URL scheme outside the allowlist');
  if (/(?:url\(\s*['"]?|(?:src|href)\s*=\s*['"]?)\/\//i.test(stripped)) {
    violations.push('protocol-relative URL in src/href attribute or CSS url()');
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

// Allowlist accounting over the three create files: the copyright URL exactly
// once, the Nominatim host exactly once, the launch URL exactly once, and
// create.html itself URL-free.
function allowlistViolations(htmlText, jsText, cssText) {
  const violations = [];
  const combined = htmlText + '\n' + jsText + '\n' + cssText;
  const copyrightCount = countOccurrences(combined, COPYRIGHT_URL);
  if (copyrightCount !== 1) {
    violations.push(`copyright URL must occur exactly once across create files (got ${copyrightCount})`);
  }
  const nominatimCount = countOccurrences(combined, NOMINATIM_HOST);
  if (nominatimCount !== 1) {
    violations.push(`Nominatim host must occur exactly once across create files (got ${nominatimCount})`);
  }
  const launchCount = countOccurrences(combined, LAUNCH_OPEN_URL);
  if (launchCount !== 1) {
    violations.push(`launch URL must occur exactly once across create files (got ${launchCount})`);
  }
  if (/https?:\/\//i.test(htmlText)) {
    violations.push('create.html must carry no external URL of its own');
  }
  return violations;
}

// --- Fetch-argument resolution (plan 20-03) -------------------------------
// Every network-call argument must resolve, through ALL of its assignments
// (collect-all; one level of indirection for `const X = Y + ...`), to either a
// same-origin /__ path or the single allowlisted Nominatim host. Zero
// candidates is a violation: an unresolved argument could hide any host.
function firstArgument(raw) {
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
}

// Leading literal prefix of an expression: the literal itself, or - for a
// template/identifier that starts with ${NAME}/NAME - every literal assigned
// to NAME. Assignment chains are followed with a visited set (cycle-safe),
// so fetch(url) can resolve url -> template -> const URL constant.
function leadingPrefixes(src, expr, seen) {
  const s = expr.trim();
  if (!s) return [];
  const quote = s[0];
  if (quote === "'" || quote === '"' || quote === '`') {
    let end = 1;
    while (end < s.length && s[end] !== quote) {
      if (s[end] === '\\') end += 1;
      end += 1;
    }
    const inner = s.slice(1, end);
    const tpl = inner.match(/^\$\{([A-Za-z_$][\w$]*)\}/);
    if (tpl) return resolveNamePrefixes(src, tpl[1], seen);
    return [inner];
  }
  // A call to a locally declared function resolves through that function's
  // return expressions (one more hop, cycle-safe): fetch(jobUrl(id)) follows
  // jobUrl's returned template to the /__jobs prefix.
  const call = s.match(/^([A-Za-z_$][\w$]*)\s*\(/);
  if (call) {
    const callPrefixes = resolveFunctionPrefixes(src, call[1], seen);
    if (callPrefixes.length > 0) return callPrefixes;
  }
  const ident = s.match(/^([A-Za-z_$][\w$]*)/);
  if (ident) return resolveNamePrefixes(src, ident[1], seen);
  return [];
}

function resolveFunctionPrefixes(src, name, seen) {
  if (seen.has(name)) return [];
  seen.add(name);
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp('function\\s+' + escaped + '\\s*\\([^)]*\\)\\s*\\{([\\s\\S]*?)\\n\\}', 'g');
  const prefixes = [];
  let m;
  while ((m = re.exec(src)) !== null) {
    for (const r of m[1].matchAll(/\breturn\s+([^;\n]+);/g)) {
      prefixes.push(...leadingPrefixes(src, r[1], seen));
    }
  }
  return prefixes;
}

function resolveNamePrefixes(src, name, seen) {
  if (seen.has(name)) return [];
  seen.add(name);
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp('(?:(?:const|let|var)\\s+)?\\b' + escaped + '\\s*=\\s*([^;\\n]+)', 'g');
  const prefixes = [];
  let m;
  while ((m = re.exec(src)) !== null) prefixes.push(...leadingPrefixes(src, m[1], seen));
  return prefixes;
}

// fetch must target /__ or the allowlisted host; module-like calls must stay
// same-origin relative. Returns violation labels plus the network-call count.
function fetchArgViolations(text) {
  const violations = [];
  let count = 0;
  const resolve = (raw) => {
    const arg = firstArgument(raw);
    return { arg, prefixes: leadingPrefixes(text, arg, new Set()) };
  };
  const checkFetch = (raw) => {
    count += 1;
    const { arg, prefixes } = resolve(raw);
    if (prefixes.length === 0) violations.push(`fetch argument ${arg} does not resolve to a URL prefix`);
    for (const prefix of prefixes) {
      if (!(prefix.startsWith('/__') || prefix.startsWith(NOMINATIM_HOST))) {
        violations.push(`fetch argument ${arg} resolves to ${prefix}, outside /__ or the Nominatim host`);
      }
    }
  };
  const checkModule = (raw, label) => {
    count += 1;
    const { arg, prefixes } = resolve(raw);
    if (prefixes.length === 0) violations.push(`${label} argument ${arg} does not resolve to a URL prefix`);
    for (const prefix of prefixes) {
      const sameOrigin = (prefix.startsWith('./') || prefix.startsWith('../') || prefix.startsWith('/'))
        && !prefix.startsWith('//') && !/^[a-z][a-z0-9+.-]*:/i.test(prefix);
      if (!sameOrigin) violations.push(`${label} argument ${arg} must be same-origin relative (got ${prefix})`);
    }
  };
  for (const m of text.matchAll(/\bfetch\s*(?:\?\.)?\s*\(([^)]*)\)/g)) checkFetch(m[1]);
  for (const m of text.matchAll(/\bimport\s*\(([^)]*)\)/g)) checkModule(m[1], 'dynamic import');
  for (const m of text.matchAll(/\bWorker\s*\(([^)]*)\)/g)) checkModule(m[1], 'Worker');
  for (const m of text.matchAll(/\bimportScripts\s*\(([^)]*)\)/g)) checkModule(m[1], 'importScripts');
  for (const m of text.matchAll(/\bsendBeacon\s*\(([^)]*)\)/g)) checkModule(m[1], 'sendBeacon');
  return { violations, count };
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

// --- bbox-math mirror (extract-and-eval, never import the page file) --------
// The create page cannot require the CJS projection module, so create.js
// carries a mirrored copy of the pure bbox functions. This check extracts the
// function SOURCE text by regex and evals that source in isolation - the page
// file itself is never imported or executed in Node (check-viewer's
// honestyPct pattern).
const BBOX_FUNCTIONS = ['metresPerDegree', 'bboxFromSelection', 'squareSpan', 'clampSize', 'displayBbox', 'wrapLon'];

function extractFunction(text, name) {
  const m = text.match(new RegExp('function\\s+' + name + '\\s*\\([^)]*\\)\\s*\\{[\\s\\S]*?\\n\\}'));
  return m ? m[0] : null;
}

function extractConst(text, name) {
  const m = text.match(new RegExp('const\\s+' + name + '\\s*=\\s*[^;]+;'));
  return m ? m[0] : null;
}

function extractBboxImpl(text) {
  const pieces = [
    extractConst(text, 'EARTH_R'),
    extractConst(text, 'MIN_SIZE_M'),
    extractConst(text, 'MAX_SIZE_M'),
  ];
  for (const name of BBOX_FUNCTIONS) pieces.push(extractFunction(text, name));
  if (pieces.some((piece) => piece === null)) return null;
  try {
    return new Function(pieces.join('\n') +
      '; return { metresPerDegree, bboxFromSelection, squareSpan, clampSize, displayBbox, wrapLon };')();
  } catch {
    return null;
  }
}

// Graticule geometry (CR-01): labels must be anchored INSIDE the viewport at
// every zoom - the label layer is the only orientation cue - while the lines
// keep their documented one-spacing extension beyond it.
const GRATICULE_FUNCTIONS = ['graticuleStep', 'graticuleDecimals', 'formatGraticuleLabel', 'graticuleFeatures'];
const GRATICULE_CONSTS = ['GRATICULE_LADDER', 'GRATICULE_MIN_PX', 'MERCATOR_MAX_LAT'];

function extractGraticuleImpl(text) {
  const pieces = GRATICULE_CONSTS.map((name) => extractConst(text, name));
  for (const name of GRATICULE_FUNCTIONS) pieces.push(extractFunction(text, name));
  if (pieces.some((piece) => piece === null)) return null;
  try {
    return new Function(pieces.join('\n') + '; return { graticuleFeatures };')();
  } catch {
    return null;
  }
}

// Bounds/zoom cases shared by the default run and --self-check: a wide
// min-zoom viewport, a city view, a street view and the coarsest-step case.
const GRATICULE_CASES = [
  { name: 'city zoom', bounds: { west: 101.6, south: 3.0, east: 101.8, north: 3.2 }, ppd: { lat: 111195, lon: 111050 } },
  { name: 'min zoom wide', bounds: { west: -179.5, south: -1, east: 179.5, north: 1 }, ppd: { lat: 10, lon: 10 } },
  { name: 'street zoom', bounds: { west: 101.686, south: 3.138, east: 101.688, north: 3.14 }, ppd: { lat: 1111950, lon: 1110500 } },
  { name: 'coarsest step', bounds: { west: 0, south: 0, east: 0.4, north: 0.3 }, ppd: { lat: 5.7, lon: 5.7 } },
];

// Labels must be contained in the viewport; lines must still extend beyond it.
function graticuleLabelFailures(impl) {
  const problems = [];
  const add = (message) => problems.push(message);
  if (!impl) {
    add('graticule implementation is not extractable from create.js');
    return problems;
  }
  for (const c of GRATICULE_CASES) {
    const fc = impl.graticuleFeatures(c.bounds, c.ppd);
    const points = fc.features.filter((f) => f.geometry.type === 'Point');
    const lines = fc.features.filter((f) => f.geometry.type === 'LineString');
    if (points.length === 0) add(`${c.name}: at least one label must be emitted`);
    if (lines.length === 0) add(`${c.name}: grid lines must be emitted`);
    for (const f of points) {
      const [x, y] = f.geometry.coordinates;
      if (!(x >= c.bounds.west - 1e-9 && x <= c.bounds.east + 1e-9
        && y >= c.bounds.south - 1e-9 && y <= c.bounds.north + 1e-9)) {
        add(`${c.name}: label ${JSON.stringify(f.properties.label)} at ${x},${y} must lie inside the viewport`);
      }
    }
    for (const f of lines) {
      const [[x0, y0], [x1, y1]] = f.geometry.coordinates;
      if (y0 === y1) {
        if (!(x0 <= c.bounds.west + 1e-9 && x1 >= c.bounds.east - 1e-9)) {
          add(`${c.name}: latitude line must extend beyond the viewport horizontally`);
        }
      } else if (!(y0 <= c.bounds.south + 1e-9 && y1 >= c.bounds.north - 1e-9)) {
        add(`${c.name}: longitude line must extend beyond the viewport vertically`);
      }
    }
  }
  return problems;
}

// --- results panel contract (Phase 21, plan 21-02) -------------------------
// The World section's inventory ids, copy, poll chain, POST shapes, UUID
// guard, computed census and region roles are pinned from the real files.
// --self-check runs this SAME predicate over mutated copies and requires
// each mutation to be caught while the control passes.
const RESULT_PANEL_IDS = [
  'world-section', 'world-heading', 'source-pin', 'source-pin-name', 'source-pin-clear',
  'create-world', 'create-reason', 'job-block', 'job-heading', 'job-state', 'job-stage',
  'poll-note', 'job-log', 'job-cancel', 'census-block', 'census-heading', 'census-list',
  'census-overlay-note', 'open-viewer', 'open-viewer-caption', 'open-viewer-unavailable',
  'job-error', 'job-error-heading', 'job-error-meta', 'job-error-message', 'job-error-log',
  'job-error-path', 'job-retry', 'deploy-block', 'deploy-heading', 'deploy-button',
  'deploy-status', 'deploy-details', 'launch-hint', 'launch-heading', 'launch-serve',
  'launch-open', 'launch-caption',
];

const RESULT_PANEL_COPY = [
  'Create world', 'Creating…', 'Pick a location first.', 'A world job is already queued or running.',
  'The job server is not running. Start it with: node toolkit/index.js serve --jobs --host 127.0.0.1',
  'Source pin: ', 'Use a new location', 'Job', 'Queued', 'Running', 'Done', 'Failed', 'Cancelled',
  'Stage: ', 'Elapsed: ', 'Updating every 1 s…', 'Reconnecting…', 'Log tail', 'No log output yet.',
  'Cancel job', 'Cancelling…', 'Census', 'Height fallback', 'Measured ', ' · Levels ', ' · Default ',
  ' of ', ' buildings', 'Buildings', 'Roads', 'Drivable roads', 'Water', 'Filler rects',
  'Dropped / clipped', 'Skipped', 'Output hashes',
  'Neon centerline overlay: included (visual only; no colliders or gameplay changes).',
  'Open viewer', 'Opens in a new tab', 'Pin not reported yet.', 'The world job failed',
  'Exit code: ', 'no exit code', 'Output kept at ', 'Retry', 'Deploy', 'Deploy to builds/creation',
  'Deploying…', 'Deployed', 'World: putrajaya_test · Build: builds/creation', 'Deploy failed: ',
  'Launch hint', 'Serve', 'Open', 'node toolkit/index.js serve builds/creation --port 8765',
  LAUNCH_OPEN_URL, 'Nothing is launched for you. Run the command above, then open the URL.',
  'Copy', 'Copied', 'Press Ctrl+C to copy',
];

function tagById(html, id) {
  const m = html.match(new RegExp('<[^>]*id="' + id + '"[^>]*>'));
  return m ? m[0] : '';
}

function worldSectionOf(html) {
  const start = html.indexOf('<section id="world-section"');
  if (start < 0) return '';
  const end = html.indexOf('</section>', start);
  return end < 0 ? html.slice(start) : html.slice(start, end + '</section>'.length);
}

function resultsPanelFailures(html, js, css) {
  const problems = [];
  const add = (message) => problems.push(message);

  for (const id of RESULT_PANEL_IDS) {
    const count = countOccurrences(html, `id="${id}"`);
    if (count !== 1) add(`create.html must carry id="${id}" exactly once (got ${count})`);
  }

  const jobStateTag = tagById(html, 'job-state');
  if (!jobStateTag.includes('role="status"') || !jobStateTag.includes('aria-live="polite"')) {
    add('#job-state must be the job-progress live region (role="status" aria-live="polite")');
  }
  if (!tagById(html, 'job-error').includes('role="alert"')) add('#job-error must carry role="alert"');
  if (!tagById(html, 'deploy-status').includes('role="status"')) add('#deploy-status must carry role="status"');

  const section = worldSectionOf(html);
  if (!section) add('create.html must contain section#world-section');
  const liveCount = countOccurrences(section, 'aria-live=');
  if (liveCount !== 1) add(`#world-section must carry exactly one aria-live (on #job-state), found ${liveCount}`);
  const statusCount = (section.match(/role="status"/g) || []).length;
  if (statusCount !== 2) add(`#world-section must carry exactly two role="status" elements (#job-state, #deploy-status), found ${statusCount}`);
  const alertCount = (section.match(/role="alert"/g) || []).length;
  if (alertCount !== 1) add(`#world-section must carry exactly one role="alert" (#job-error), found ${alertCount}`);

  const copyText = html + '\n' + js;
  for (const fragment of RESULT_PANEL_COPY) {
    if (!copyText.includes(fragment)) add(`missing copy string ${JSON.stringify(fragment)}`);
  }

  const scheduleSrc = extractFunction(js, 'schedulePoll');
  if (!scheduleSrc) add('schedulePoll must exist');
  else {
    if (!scheduleSrc.includes('setTimeout')) add('schedulePoll must use setTimeout');
    if (scheduleSrc.includes('setInterval')) add('schedulePoll must not use setInterval');
  }
  if (!/const\s+POLL_INTERVAL_MS\s*=\s*1000;/.test(js)) add('POLL_INTERVAL_MS must be 1000');
  const pollJobSrc = extractFunction(js, 'pollJob');
  if (!pollJobSrc) add('pollJob must exist');
  else {
    const terminalAt = pollJobSrc.indexOf('TERMINAL_STATES.has(');
    const scheduleAt = pollJobSrc.indexOf('schedulePoll(');
    if (terminalAt < 0) add('pollJob must stop at terminal states (TERMINAL_STATES.has)');
    else if (scheduleAt >= 0 && terminalAt > scheduleAt) add('the terminal early return must precede any schedulePoll call');
    // WR-09: a 404 (the record is gone after a restart/prune) is terminal,
    // not an infinite reconnect: the branch must settle and return.
    const notFoundAt = pollJobSrc.indexOf('res.status === 404');
    if (notFoundAt < 0) add('pollJob must treat a 404 as terminal (the job no longer exists)');
    else {
      const notFoundBranch = pollJobSrc.slice(notFoundAt, notFoundAt + 300);
      if (!notFoundBranch.includes('settleJobGone()')) add('the 404 branch must settle the job');
      if (!notFoundBranch.includes('return;')) add('the 404 branch must return without rescheduling');
    }
  }
  if (!js.includes('settleJobGone')) add('create.js must settle a vanished job (settleJobGone)');

  // WR-08: the create button derives its disabled state from the selection
  // (and the busy job), and owns the two locked reasons.
  const syncCreateSrc = extractFunction(js, 'syncCreateButton');
  if (!syncCreateSrc) add('syncCreateButton must exist (the create button state is derived)');
  else {
    if (!/selection\.centre \|\| sourcePin/.test(syncCreateSrc)) add('syncCreateButton must derive from selection.centre || sourcePin');
    if (!/createWorldEl\.disabled\s*=\s*[^;\n]*hasSelection/.test(syncCreateSrc)) add('Create world must be disabled when there is no selection');
    if (!syncCreateSrc.includes('A world job is already queued or running.')) add('syncCreateButton must own the busy reason');
    if (!syncCreateSrc.includes('Pick a location first.')) add('syncCreateButton must own the no-selection reason');
  }

  // WR-01: the failure panel must render the object error message (the
  // server's { verb, stage, message } shape) with a legacy string fallback.
  const failMessageSrc = extractFunction(js, 'jobErrorMessage');
  if (!failMessageSrc) add('jobErrorMessage must exist (the failure panel renders the verb error)');
  else {
    if (!/typeof err === 'string'/.test(failMessageSrc)) add('jobErrorMessage must keep the legacy string branch');
    if (!/err\.message/.test(failMessageSrc)) add('jobErrorMessage must read the object error message');
  }

  // WR-11: Retry is disabled for the POST's duration and the duplicate-world
  // (409) / queue-full (429) answers are handled explicitly.
  const postJobSrc = extractFunction(js, 'postJob');
  if (!postJobSrc) add('postJob must exist');
  else {
    if (!/jobRetryEl\.disabled\s*=\s*true/.test(postJobSrc)) add('postJob must disable Retry while the POST is in flight');
    if (!postJobSrc.includes('409')) add('postJob must handle 409 (duplicate world)');
    if (!postJobSrc.includes('429')) add('postJob must handle 429 (queue full)');
  }

  for (const token of ["kind: 'world'", 'world: WORLD_NAME', 'pin: sourcePin', 'center:', 'bbox:']) {
    if (!js.includes(token)) add(`missing submit body token ${token}`);
  }

  if (!js.includes('JOB_ID_RE')) add('create.js must grammar-check job ids (JOB_ID_RE)');
  // IN-04: every fetch call in the job controller (from the jobUrl helper to
  // the end of the file) must build through jobUrl() or the single JOBS_URL
  // literal - a count threshold would miss a newly added raw
  // fetch('/__jobs/' + id).
  const controllerAt = js.indexOf('function jobUrl(');
  if (controllerAt === -1) add('the job controller region (from jobUrl) must exist');
  else {
    const controllerSrc = js.slice(controllerAt);
    const fetchArgs = [];
    for (const m of controllerSrc.matchAll(/\bfetch\s*\(\s*/g)) {
      let i = m.index + m[0].length;
      let depth = 1; // the call's own paren is open
      const start = i;
      while (i < controllerSrc.length && depth > 0) {
        const c = controllerSrc[i];
        if (c === '(') depth += 1;
        else if (c === ')') depth -= 1;
        i += 1;
      }
      fetchArgs.push(controllerSrc.slice(start, i - 1).split(',')[0].trim());
    }
    if (fetchArgs.length < 3) add(`the job controller must fetch at least three times (found ${fetchArgs.length})`);
    for (const arg of fetchArgs) {
      if (!(arg.startsWith('jobUrl(') || arg === 'JOBS_URL')) {
        add(`job-controller fetch must target jobUrl() or JOBS_URL (got ${arg})`);
      }
    }
  }

  if (!js.includes('fallbackPct')) add('the fallback share must be computed (fallbackPct), never a literal');
  for (const literal of ['95.7', '464']) {
    if (js.includes(literal)) add(`census literal ${literal} must not be hardcoded in create.js`);
  }
  // IN-07: a reload restores the deploy state from the status payload.
  const renderDoneSrc = extractFunction(js, 'renderDone');
  if (!renderDoneSrc) add('renderDone must exist');
  else if (!renderDoneSrc.includes('deployState')) add('renderDone must restore the deploy state from the status payload (IN-07)');
  const fallbackRule = (css.match(/[^\n{}]*census-fallback[^{]*\{[^}]*\}/) || [''])[0];
  if (!fallbackRule) add('create.css must carry a .census-fallback rule');
  else {
    for (const decl of ['font-size: 20px', 'font-weight: 600', 'color: #FBBF24']) {
      if (!fallbackRule.includes(decl)) add(`.census-fallback rule must declare ${decl}`);
    }
  }

  const openViewerTag = tagById(html, 'open-viewer');
  if (!openViewerTag.includes('target="_blank"') || !openViewerTag.includes('rel="noopener"')) {
    add('#open-viewer must carry target="_blank" rel="noopener"');
  }

  if (!/disabled\s*=\s*[^;\n]*TERMINAL_STATES\.has\(/.test(js)) {
    add('#job-cancel must be disabled for terminal states (a TERMINAL_STATES-guarded assignment)');
  }

  return problems;
}

function relativeDiff(a, b) {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return Infinity;
  return Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-12);
}

function boxMatches(a, b, tolerance) {
  if (!a || !b) return false;
  return ['west', 'south', 'east', 'north'].every((edge) => relativeDiff(a[edge], b[edge]) <= tolerance);
}

// Every expectation is computed independently from toolkit/lib/geo/project.js
// - never from create.js - so a mirrored formula cannot agree with itself.
function bboxMathFailures(impl, sourceText) {
  const problems = [];
  const add = (message) => problems.push(message);
  if (!impl) {
    add('mirror implementation is not extractable from create.js');
    return problems;
  }
  const reference = projectGeo.metresPerDegree(MIRROR_LAT);
  const mirror = impl.metresPerDegree(MIRROR_LAT);
  if (!mirror || relativeDiff(mirror.lat, reference.lat) > 1e-9 || relativeDiff(mirror.lon, reference.lon) > 1e-9) {
    add('metresPerDegree must equal project.js at lat 2.93 on both axes (relative 1e-9)');
  }
  const m = projectGeo.metresPerDegree(MIRROR_LAT);
  const expected = {
    west: MIRROR_LON - (2400 / 2) / m.lon,
    east: MIRROR_LON + (2400 / 2) / m.lon,
    south: MIRROR_LAT - (2000 / 2) / m.lat,
    north: MIRROR_LAT + (2000 / 2) / m.lat,
  };
  const box = impl.bboxFromSelection({ lat: MIRROR_LAT, lon: MIRROR_LON, w: 2400, h: 2000 });
  if (!boxMatches(box, expected, 1e-12)) add('bboxFromSelection must match the metres-per-degree formula (1e-12 per edge)');
  const swapped = impl.bboxFromSelection({ lat: MIRROR_LON, lon: MIRROR_LAT, w: 2400, h: 2000 });
  if (boxMatches(swapped, expected, 1e-12)) add('swapped lat/lon must NOT produce the expected box (lat/lon-order marker)');
  const degreesOnly = {
    west: MIRROR_LON - 2400 / 2,
    east: MIRROR_LON + 2400 / 2,
    south: MIRROR_LAT - 2000 / 2,
    north: MIRROR_LAT + 2000 / 2,
  };
  if (boxMatches(box, degreesOnly, 1e-12)) add('bbox must not equal a degrees-only box (degrees-vs-metres marker)');
  if (impl.squareSpan(2400, 2000) !== 2400 || impl.squareSpan(700, 4000) !== 4000) {
    add('squareSpan must be max(w, h) (square-bounds marker)');
  }
  for (const [input, want] of [[399, 400], [4001, 4000], [400, 400], [4000, 4000], [0, 400], [123456, 4000]]) {
    if (impl.clampSize(input) !== want) add(`clampSize(${input}) must be ${want} (got ${impl.clampSize(input)})`);
  }
  // World-copy longitudes wrap into [-180, 180] while ±180 stays as entered.
  for (const [input, want] of [[190, -170], [-190, 170], [180, 180], [-180, -180], [0, 0], [360, 0], [-540.5, 179.5]]) {
    if (impl.wrapLon(input) !== want) add(`wrapLon(${input}) must be ${want} (got ${impl.wrapLon(input)})`);
  }
  // Antimeridian fixture (UC-12 resolution: clamp edges, no wrap) and the
  // Mercator latitude display clamp; displayBbox must never mutate its input.
  const antiBox = impl.bboxFromSelection({ lat: 0, lon: 179.99, w: 2400, h: 2400 });
  const antiDisplay = impl.displayBbox(antiBox);
  if (antiDisplay.east !== 180) add('displayBbox must clamp an east edge past 180 to exactly 180 (antimeridian fixture)');
  if (antiDisplay.west !== antiBox.west) add('displayBbox must not move a west edge that is already inside the limit');
  const polarInput = { west: 10, south: 84.9, east: 11, north: 85.5 };
  const polarDisplay = impl.displayBbox(polarInput);
  if (polarDisplay.north !== 85.05112878) add('displayBbox must clamp a north edge past the Mercator limit to exactly 85.05112878');
  if (polarInput.north !== 85.5) add('displayBbox must not mutate its input box');
  if (typeof sourceText === 'string') {
    const src = extractFunction(sourceText, 'bboxFromSelection');
    if (!src || /\bsourceBbox\b/.test(src)) add('bboxFromSelection source must not reference sourceBbox');
  }
  return problems;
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
      CDN_TOKENS.forEach((token, i) => {
        const sample = CDN_SAMPLES[i];
        expect(Boolean(sample) && sample.toLowerCase().includes(token), 'network-allowlist-self-check',
          `CDN token ${token} must match its host sample ${sample} (dead token)`);
        expect(scanCreateText(`const s = '${sample}';`).length > 0, 'network-allowlist-self-check',
          `CDN host sample ${sample} must be flagged by the scan`);
      });
      const keyFixture = `const s = 'https://tiles.example.invalid/?${KEY_TOKENS[0]}SECRET';`;
      expect(scanCreateText(keyFixture).length > 0, 'network-allowlist-self-check',
        'key-token injection fixture must be detected by the token scan');
      const elevationFixture = `const s = '${ELEVATION_TOKENS[0]}';`;
      expect(scanCreateText(elevationFixture).length > 0, 'network-allowlist-self-check',
        'elevation-token injection fixture must be detected by the token scan');
      const protoRelFixture = '<script src="//evil.example.invalid/x.js"></script>';
      expect(scanCreateText(protoRelFixture).length > 0, 'network-allowlist-self-check',
        'protocol-relative script-src fixture must be detected by the token scan');
      const upperSchemeFixture = "const s = 'HTTPS://example.invalid/x.js';";
      expect(scanCreateText(upperSchemeFixture).length > 0, 'network-allowlist-self-check',
        'uppercase-scheme fixture must be detected by scheme accounting');
      const cssUrlFixture = 'body { background: url(//evil.example.invalid/x.png); }';
      expect(scanCreateText(cssUrlFixture).length > 0, 'network-allowlist-self-check',
        'CSS url(//host) fixture must be detected as protocol-relative');
      const sinkFixture = 'el.' + DOM_SINK_TOKENS[0] + ' = value;';
      expect(scanCreateText(sinkFixture).length > 0, 'network-allowlist-self-check',
        'DOM-sink fixture must be detected by the token scan');
      const singleAllowlistFixture = `const a = '${NOMINATIM_HOST}'; const b = '${COPYRIGHT_URL}'; const c = '${LAUNCH_OPEN_URL}';`;
      expect(allowlistViolations('', singleAllowlistFixture, '').length === 0, 'network-allowlist-self-check',
        'exactly one of each allowlisted URL must pass the allowlist count');
      const secondNominatimFixture = `const a = '${NOMINATIM_HOST}'; const b = '${NOMINATIM_HOST}'; const c = '${COPYRIGHT_URL}'; const d = '${LAUNCH_OPEN_URL}';`;
      expect(allowlistViolations('', secondNominatimFixture, '').length > 0, 'network-allowlist-self-check',
        'second Nominatim host fixture must fail the exact-count rule');
      const secondCopyrightFixture = `const a = '${NOMINATIM_HOST}'; const b = '${COPYRIGHT_URL}'; const c = '${COPYRIGHT_URL}'; const d = '${LAUNCH_OPEN_URL}';`;
      expect(allowlistViolations('', secondCopyrightFixture, '').length > 0, 'network-allowlist-self-check',
        'second copyright URL fixture must fail the exact-count rule');
      const doubleLaunchFixture = `const a = '${NOMINATIM_HOST}'; const b = '${COPYRIGHT_URL}'; const c = '${LAUNCH_OPEN_URL}'; const d = '${LAUNCH_OPEN_URL}';`;
      expect(allowlistViolations('', doubleLaunchFixture, '').length > 0, 'network-allowlist-self-check',
        'a second launch URL fixture must fail the exact-count rule');
      const wrongPortLaunchFixture = `const a = '${NOMINATIM_HOST}'; const b = '${COPYRIGHT_URL}'; const c = '${LAUNCH_OPEN_URL.replace('8765', '8766')}';`;
      expect(allowlistViolations('', wrongPortLaunchFixture, '').length > 0, 'network-allowlist-self-check',
        'a launch URL on the wrong port must fail (not stripped, so it is an external URL and the exact launch count is 0)');
      expect(scanCreateText(wrongPortLaunchFixture).length > 0, 'network-allowlist-self-check',
        'a launch URL on the wrong port must be flagged as an external URL by the scan');
      const externalFetchFixture = "fetch('https://example.invalid/data.json');";
      expect(scanCreateText(externalFetchFixture).length > 0, 'network-allowlist-self-check',
        'external fetch URL fixture must be detected by scheme accounting');
      // Fetch-argument resolution: the same-origin proxy pattern passes while
      // the identical shape pointing at an external leading const is caught.
      const proxyFetchFixture = "const P = '/__geocode'; fetch(`${P}?q=x`);";
      expect(fetchArgViolations(proxyFetchFixture).violations.length === 0, 'network-allowlist-self-check',
        'same-origin proxy fetch fixture must pass fetch-argument resolution');
      const externalConstFixture = "const E = 'https://example.invalid/'; fetch(`${E}?q=x`);";
      expect(fetchArgViolations(externalConstFixture).violations.length > 0, 'network-allowlist-self-check',
        'leading-const external fetch fixture must be detected by fetch-argument resolution');
      // Function-return resolution is not a weakening: a helper returning a
      // same-origin path passes while the same shape returning an external URL
      // is caught.
      const helperOkFixture = "function okUrl() {\n  return '/__extract/active.json';\n}\nfetch(okUrl());";
      expect(fetchArgViolations(helperOkFixture).violations.length === 0, 'network-allowlist-self-check',
        'helper returning a same-origin path must pass fetch-argument resolution');
      const helperExternalFixture = "function evilUrl() {\n  return 'https://example.invalid/';\n}\nfetch(evilUrl());";
      expect(fetchArgViolations(helperExternalFixture).violations.length > 0, 'network-allowlist-self-check',
        'helper returning an external URL must be caught by fetch-argument resolution');
      mark('network-allowlist-self-check', before);

      // bbox-math-self-check: the SAME bboxMathFailures helper must detect one
      // mutation per marker while the clean extracted mirror passes.
      before = failures.length;
      let createTextForFixtures = '';
      try { createTextForFixtures = fs.readFileSync(path.join(REPO, 'toolkit/viewer/create.js'), 'utf8'); } catch { createTextForFixtures = ''; }
      const baseImpl = extractBboxImpl(createTextForFixtures);
      expect(baseImpl !== null, 'bbox-math-self-check',
        'the clean mirror must extract from create.js before fixtures can run');
      if (baseImpl !== null) {
        const cleanProblems = bboxMathFailures(baseImpl);
        expect(cleanProblems.length === 0, 'bbox-math-self-check',
          `clean control must pass (got: ${cleanProblems.join('; ')})`);
        const mutants = [
          {
            name: 'swapped-axes wrapper',
            impl: { ...baseImpl, bboxFromSelection: (s) => baseImpl.bboxFromSelection({ lat: s.lon, lon: s.lat, w: s.w, h: s.h }) },
          },
          {
            name: 'degrees-only bbox',
            impl: { ...baseImpl, bboxFromSelection: ({ lat, lon, w, h }) => ({ west: lon - w / 2, east: lon + w / 2, south: lat - h / 2, north: lat + h / 2 }) },
          },
          {
            name: 'squareSpan returning w',
            impl: { ...baseImpl, squareSpan: (w) => w },
          },
          {
            name: 'no-clamp clampSize',
            impl: { ...baseImpl, clampSize: (v) => Math.round(v) },
          },
          {
            name: 'no-wrap wrapLon',
            impl: { ...baseImpl, wrapLon: (lon) => lon },
          },
          {
            name: 'unclamped displayBbox',
            impl: { ...baseImpl, displayBbox: (b) => ({ ...b }) },
          },
          {
            name: 'metresPerDegree perturbed by 1e-8 relative',
            impl: {
              ...baseImpl,
              metresPerDegree: (lat) => { const m = baseImpl.metresPerDegree(lat); return { lat: m.lat, lon: m.lon * (1 + 1e-8) }; },
            },
          },
        ];
        for (const mutant of mutants) {
          expect(bboxMathFailures(mutant.impl).length > 0, 'bbox-math-self-check',
            `${mutant.name} fixture must be detected`);
        }
      }
      mark('bbox-math-self-check', before);

      // graticule-labels-self-check: the clean extracted geometry passes and
      // a mutant whose labels are anchored outside the viewport (the CR-01
      // bug shape) must be detected.
      before = failures.length;
      {
        const baseGraticule = extractGraticuleImpl(createTextForFixtures);
        expect(baseGraticule !== null, 'graticule-labels-self-check',
          'the clean graticule must extract from create.js before fixtures can run');
        if (baseGraticule !== null) {
          const cleanProblems = graticuleLabelFailures(baseGraticule);
          expect(cleanProblems.length === 0, 'graticule-labels-self-check',
            `clean control must pass (got: ${cleanProblems.join('; ')})`);
          const outsideMutant = {
            graticuleFeatures: (bounds, ppd) => {
              const fc = baseGraticule.graticuleFeatures(bounds, ppd);
              for (const f of fc.features) {
                if (f.geometry.type === 'Point') f.geometry.coordinates = [f.geometry.coordinates[0] - 20, f.geometry.coordinates[1] - 20];
              }
              return fc;
            },
          };
          expect(graticuleLabelFailures(outsideMutant).length > 0, 'graticule-labels-self-check',
            'labels pushed outside the viewport fixture must be detected');
        }
      }
      mark('graticule-labels-self-check', before);

      // results-panel-self-check: the SAME predicate over the real file text
      // must pass as control, and each mutation must be caught.
      before = failures.length;
      {
        const originals = { html: '', js: '', css: '' };
        try {
          originals.html = fs.readFileSync(path.join(REPO, 'toolkit/viewer/create.html'), 'utf8');
          originals.js = fs.readFileSync(path.join(REPO, 'toolkit/viewer/create.js'), 'utf8');
          originals.css = fs.readFileSync(path.join(REPO, 'toolkit/viewer/create.css'), 'utf8');
        } catch { /* empty texts fail the control below */ }
        const controlProblems = resultsPanelFailures(originals.html, originals.js, originals.css);
        expect(controlProblems.length === 0, 'results-panel-self-check',
          `control must pass (got: ${controlProblems.join('; ')})`);
        const mutations = [
          { name: 'second progress live region', file: 'html', from: '<p id="job-stage"></p>', to: '<p id="job-stage" aria-live="polite"></p>' },
          { name: 'hardcoded fallback percentage', file: 'js', from: 'Math.round((Number(heights.default) || 0) / total * 1000) / 10', to: '95.7' },
          { name: 'poll continues after done', file: 'js', from: 'if (status && TERMINAL_STATES.has(status.state)) return;', to: 'if (false) return;' },
          { name: 'poll reconnects on a vanished job', file: 'js', from: 'res.status === 404', to: 'res.status === 999' },
          { name: 'create enabled without a selection', file: 'js', from: 'createWorldEl.disabled = Boolean(busy) || !hasSelection;', to: 'createWorldEl.disabled = Boolean(busy);' },
          { name: 'launch URL with port 8766', file: 'js', from: LAUNCH_OPEN_URL, to: LAUNCH_OPEN_URL.replace('8765', '8766') },
          { name: 'jobs-off hint without the loopback host', file: 'js', from: 'node toolkit/index.js serve --jobs --host 127.0.0.1', to: 'node toolkit/index.js serve --jobs' },
          { name: 'open viewer without rel', file: 'html', from: ' target="_blank" rel="noopener"', to: ' target="_blank"' },
          { name: 'census fallback downgraded to 12px', file: 'css', from: 'font-size: 20px; font-weight: 600; color: #FBBF24;', to: 'font-size: 12px; font-weight: 600; color: #FBBF24;' },
          { name: 'failure panel drops the object error message', file: 'js', from: "if (err && typeof err.message === 'string' && err.message) return err.message;", to: "if (false) return '';" },
          { name: 'raw job fetch bypassing jobUrl', file: 'js', from: 'res = await fetch(jobUrl(currentJobId));', to: "res = await fetch('/__jobs/' + currentJobId);" },
        ];
        for (const mutation of mutations) {
          const textsCopy = { html: originals.html, js: originals.js, css: originals.css };
          textsCopy[mutation.file] = textsCopy[mutation.file].replace(mutation.from, mutation.to);
          expect(textsCopy[mutation.file] !== originals[mutation.file], 'results-panel-self-check',
            `${mutation.name} mutation must change the file text`);
          expect(resultsPanelFailures(textsCopy.html, textsCopy.js, textsCopy.css).length > 0, 'results-panel-self-check',
            `${mutation.name} mutation must be caught`);
        }
      }
      mark('results-panel-self-check', before);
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

      // bbox-math: the page's mirrored metres math must agree with
      // toolkit/lib/geo/project.js (extracted source evaled in isolation,
      // with one negative fixture per marker).
      before = failures.length;
      const createJsText = texts['toolkit/viewer/create.js'] || '';
      const bboxImpl = extractBboxImpl(createJsText);
      expect(bboxImpl !== null, 'bbox-math',
        'the five pure mirror functions plus the Earth/size constants must be extractable from create.js');
      if (bboxImpl !== null) {
        for (const problem of bboxMathFailures(bboxImpl, createJsText)) expect(false, 'bbox-math', problem);
      }
      mark('bbox-math', before);

      // graticule-labels (CR-01): the label anchors must lie inside the map
      // canvas for every bounds/zoom case (the lines may keep extending one
      // spacing beyond it) - the label layer is the only orientation cue.
      before = failures.length;
      {
        const graticuleImpl = extractGraticuleImpl(createJsText);
        expect(graticuleImpl !== null, 'graticule-labels',
          'graticule geometry must be extractable from create.js');
        if (graticuleImpl !== null) {
          for (const problem of graticuleLabelFailures(graticuleImpl)) expect(false, 'graticule-labels', problem);
        }
      }
      mark('graticule-labels', before);

      // readout: the exact copy contract and the commit-only live region.
      before = failures.length;
      const createHtmlText = texts['toolkit/viewer/create.html'] || '';
      for (const fragment of [
        'Location: ',
        'No location selected yet. Search a place, type coordinates, or click the map.',
        'Window: ',
        'Texture bounds: ',
        '(square)',
        'The texture is square and matches the window.',
        'The texture is square: both axes use max(W, H) = ',
      ]) {
        expect(createJsText.includes(fragment), 'readout',
          `create.js must carry the readout copy ${JSON.stringify(fragment)}`);
      }
      expect(/id="readout-window"[^>]*aria-live="polite"/.test(createHtmlText), 'readout',
        '#readout-window must be a polite live region in create.html');
      expect(countOccurrences(createJsText, 'renderReadout(') === 2, 'readout',
        'renderReadout must be declared once and called once (from syncPanel only)');
      mark('readout', before);

      // selection-tokens: the 20-02 constants and cursors, style-declared
      // sources (nothing is created or removed after load), commit-only URL
      // writes and duration-0 camera moves.
      before = failures.length;
      const createCssText = texts['toolkit/viewer/create.css'] || '';
      const pageText = createJsText + '\n' + createCssText;
      for (const token of ['DRAG_THRESHOLD_PX = 4', 'MIN_DRAW_M = 50', 'dragPan.disable()', 'dragPan.enable()',
        'keyboard.disableRotation()', 'scrollZoom.disable()', 'scrollZoom.enable()',
        'setPointerCapture', 'pointercancel', 'touchcancel',
        'nwse-resize', 'nesw-resize', 'ns-resize', 'ew-resize', 'crosshair', "'move'"]) {
        expect(pageText.includes(token), 'selection-tokens', `missing selection token ${token}`);
      }
      for (const h of ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']) {
        expect(pageText.includes(`handle--${h}`), 'selection-tokens', `missing handle class handle--${h}`);
      }
      expect(!/addSource\(|removeSource\(|removeLayer\(/.test(createJsText), 'selection-tokens',
        'sources and layers are style-declared once - no re-creation call may exist');
      for (const id of ['graticule', 'selection', 'square']) {
        expect(createJsText.includes(`getSource('${id}')`), 'selection-tokens',
          `map.getSource('${id}') must drive the in-place updates`);
      }
      expect(createJsText.includes('history.replaceState'), 'selection-tokens',
        'URL sync must use history.replaceState');
      expect(createJsText.includes('location.hash'), 'selection-tokens',
        'URL sync must carry location.hash through');
      expect(!/location\.hash\s*=/.test(createJsText), 'selection-tokens',
        'the hash must never be written');
      expect(!/flyTo\(|easeTo\(|panTo\(/.test(createJsText), 'selection-tokens',
        'no animated camera call may exist');
      expect(!/map\.on\(\s*'move'\s*,/.test(createJsText), 'selection-tokens',
        "no per-frame map.on('move') listener may exist");
      expect(/fitBounds\(/.test(createJsText), 'selection-tokens',
        'a restored selection must fit the camera with fitBounds');
      for (const call of createJsText.matchAll(/(?:fitBounds|jumpTo)\(/g)) {
        const rest = createJsText.slice(call.index);
        const end = rest.indexOf(');');
        const stmt = end === -1 ? rest.slice(0, 300) : rest.slice(0, end);
        expect(/duration:\s*0/.test(stmt), 'selection-tokens',
          `every fitBounds/jumpTo option block must carry duration: 0 (${stmt.slice(0, 60)})`);
      }
      mark('selection-tokens', before);

      // panel-resilience (WR-01/IN-01): the panel wiring, URL restore and
      // attribution must run before the WebGL gate so the controls stay
      // usable when the map cannot be constructed (UC-14).
      before = failures.length;
      {
        const mainAt = createJsText.indexOf('async function main()');
        expect(mainAt >= 0, 'panel-resilience', 'create.js must define main()');
        const mainBody = mainAt >= 0 ? createJsText.slice(mainAt) : '';
        const gateAt = mainBody.indexOf('if (!gl)');
        expect(gateAt > 0, 'panel-resilience', 'main() must carry the WebGL2 gate');
        for (const call of ['loadFromUrl();', 'wirePanel();', 'syncPanel();']) {
          const at = mainBody.indexOf(call);
          expect(at > 0 && gateAt > 0 && at < gateAt, 'panel-resilience',
            `${call} must run before the WebGL gate`);
        }
        const odblAt = mainBody.indexOf('odblLink.href = COPYRIGHT_URL');
        expect(odblAt > 0 && gateAt > 0 && odblAt < gateAt, 'panel-resilience',
          'the ODbL anchor must be wired before the WebGL gate');
      }
      mark('panel-resilience', before);

      // geocode-seam: one seam, one host, exact params and queue constants;
      // the proxy route stays a recorded behaviour switch (no serve change).
      before = failures.length;
      {
        expect(countOccurrences(createJsText, 'async function geocode(') === 1, 'geocode-seam',
          'exactly one async function geocode( seam must exist');
        for (const token of ['GEOCODE_MODE', "'direct'", "'proxy'", 'geocodeUrl(']) {
          expect(createJsText.includes(token), 'geocode-seam', `missing seam token ${token}`);
        }
        const combined = (texts[CREATE_FILES[0]] || '') + '\n' + (texts[CREATE_FILES[1]] || '') + '\n'
          + (texts[CREATE_FILES[2]] || '');
        expect(countOccurrences(combined, NOMINATIM_HOST) === 1, 'geocode-seam',
          'exactly one Nominatim host occurrence across the create files');
        expect(countOccurrences(combined, COPYRIGHT_URL) === 1, 'geocode-seam',
          'exactly one copyright URL occurrence across the create files');
        expect(countOccurrences(createJsText, 'NOMINATIM_SEARCH_URL') === 2, 'geocode-seam',
          'NOMINATIM_SEARCH_URL must occur exactly twice (declaration + one use in geocodeUrl)');
        const geocodeFn = extractFunction(createJsText, 'geocode');
        expect(geocodeFn !== null && geocodeFn.includes('geocodeUrl('), 'geocode-seam',
          'geocode() must call geocodeUrl()');
        for (const param of ['format=jsonv2', 'limit=8', 'addressdetails=0', 'accept-language=', 'email=', 'CONTACT_EMAIL']) {
          expect(createJsText.includes(param), 'geocode-seam', `request parameter ${param} missing`);
        }
        const interval = createJsText.match(/const\s+MIN_INTERVAL_MS\s*=\s*(\d+)/);
        expect(interval !== null && Number(interval[1]) >= 1100, 'geocode-seam',
          'MIN_INTERVAL_MS must be >= 1100');
        for (const token of ['sessionStorage', 'normalizeQuery', '429', 'AbortController']) {
          expect(createJsText.includes(token), 'geocode-seam', `missing queue/cache token ${token}`);
        }
        let serveText = '';
        try { serveText = fs.readFileSync(path.join(REPO, 'toolkit/lib/serve.js'), 'utf8'); } catch { serveText = ''; }
        expect(serveText.length > 0 && !serveText.includes('/__geocode'), 'geocode-seam',
          'toolkit/lib/serve.js must carry no /__geocode route (recorded behaviour switch)');
        const callScan = fetchArgViolations(createJsText);
        expect(callScan.count >= 1, 'geocode-seam', `expected at least one network call (got ${callScan.count})`);
        expect(callScan.violations.length === 0, 'geocode-seam',
          `fetch-argument violations: ${callScan.violations.join('; ')}`);
      }
      mark('geocode-seam', before);

      // results-panel: the World section contract (ids, copy, poll chain,
      // POST shapes, UUID guard, computed census, region roles, anchor
      // safety) pinned by one predicate the self-check can mutate.
      before = failures.length;
      {
        const panelHtml = texts['toolkit/viewer/create.html'] || '';
        const panelJs = texts['toolkit/viewer/create.js'] || '';
        const panelCss = texts['toolkit/viewer/create.css'] || '';
        for (const problem of resultsPanelFailures(panelHtml, panelJs, panelCss)) expect(false, 'results-panel', problem);
      }
      mark('results-panel', before);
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
