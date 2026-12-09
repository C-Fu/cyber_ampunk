// Offline MapLibre viewer controller (Phase 15, plan 15-03): resolves the
// pinned extract at runtime (pin pointer, then features), splits features by
// frozen kind, and renders one inline style with no hosted basemap. Frozen
// properties (render_height, render_min_height, height_source,
// suspect_default, hide_3d, class, name) are consumed verbatim; the only
// client-side derivation is display mapping (class to metres/colour).
// Colour-honesty notes (recorded, not oversold): the measured and
// levels-derived source hues are near-isoluminant, so source categories are
// identified by legend text plus runtime counts, never by hue alone. The
// expressway/trunk road magenta sits close in hue to the ramp top stop, but
// roads and buildings differ in geometry, width and layer. Water on the
// near-black background is a subtle large-area separation (about 1.8:1),
// never a strong-contrast claim.
import { Map, setWorkerUrl, NavigationControl, AttributionControl } from './vendor/maplibre-gl.mjs';
setWorkerUrl('./vendor/maplibre-gl-worker.mjs');

const ACTIVE_URL = '/__extract/active.json';
// Resolved once the pin pointer validates; module-scope so the catch-all
// handler at the bottom can name the attempted URL (WR-04).
let FEATURES_URL = '';

// Locked opening bbox (UI-SPEC; asserted equal to the active manifest bbox
// by tools/check-viewer.js, display constant only).
const BBOX_WEST = 101.670194;
const BBOX_SOUTH = 2.925007;
const BBOX_EAST = 101.691806;
const BBOX_NORTH = 2.942993;

// Mirror of toolkit/lib/geo/widths.js WIDTH_TABLE (PROBE-mirror law: the page
// cannot import a CommonJS module, so the locked table is duplicated here and
// deep-equal asserted by the check). *_link classes resolve to the parent,
// unknown classes fall back to the minor entry.
const WIDTH_TABLE_VIEWER = {
  motorway: { width: 20, type: 'boulevard' },
  trunk: { width: 16, type: 'boulevard' },
  primary: { width: 14, type: 'avenue' },
  secondary: { width: 11, type: 'avenue' },
  tertiary: { width: 9, type: 'street' },
  minor: { width: 8, type: 'street' },
  residential: { width: 8, type: 'street' },
  unclassified: { width: 8, type: 'street' },
  service: { width: 4, type: 'street' },
};

const DRIVABLE = [
  'motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link',
  'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'minor', 'minor_link',
  'residential', 'residential_link', 'unclassified', 'unclassified_link',
  'service', 'service_link',
];

const RAMP = ['interpolate', ['linear'], ['get', 'render_height'],
  5, '#17677F', 15, '#0E8FB5', 30, '#4F46E5', 60, '#9333EA', 100, '#D946EF'];

const SOURCE_CASE = ['case',
  ['any',
    ['==', ['get', 'height_source'], 'height'],
    ['all',
      ['==', ['get', 'height_source'], 'tile'],
      ['==', ['get', 'suspect_default'], false]]], '#2EE6A8',
  ['==', ['get', 'height_source'], 'levels'], '#FBBF24',
  '#64748B'];

const WIDTH_EXPR = ['get', '_w'];

const ROAD_COLOUR = ['case',
  ['any',
    ['==', ['get', 'class'], 'motorway'], ['==', ['get', 'class'], 'motorway_link'],
    ['==', ['get', 'class'], 'trunk'], ['==', ['get', 'class'], 'trunk_link']], '#FF2D95',
  ['any',
    ['==', ['get', 'class'], 'primary'], ['==', ['get', 'class'], 'primary_link'],
    ['==', ['get', 'class'], 'secondary'], ['==', ['get', 'class'], 'secondary_link']], '#A78BFA',
  ['any',
    ['==', ['get', 'class'], 'tertiary'], ['==', ['get', 'class'], 'tertiary_link'],
    ['==', ['get', 'class'], 'minor'], ['==', ['get', 'class'], 'minor_link'],
    ['==', ['get', 'class'], 'residential'], ['==', ['get', 'class'], 'residential_link'],
    ['==', ['get', 'class'], 'unclassified'], ['==', ['get', 'class'], 'unclassified_link']], '#38BDF8',
  '#7D94A8'];

// Zoom may only feed a top-level interpolate, so the casing +2px lives
// inside each stop value rather than wrapping the whole expression.
function roadWidthExpr(extra) {
  const at = (floor, factor) => extra
    ? ['+', ['max', floor, ['*', factor, WIDTH_EXPR]], extra]
    : ['max', floor, ['*', factor, WIDTH_EXPR]];
  return ['interpolate', ['linear'], ['zoom'],
    12, at(1, 0.10),
    14, at(1.5, 0.20),
    17, at(2, 0.80)];
}

// Percentage of buildings on the default height: guarded so an empty pin
// reports 0.0 rather than an invalid value.
export function honestyPct(defaults, total) {
  if (total===0) return 0;
  return Math.round((defaults / total) * 100 * 10) / 10;
}

function parentClass(cls) {
  const c = typeof cls === 'string' ? cls : '';
  return c.endsWith('_link') ? c.slice(0, -'_link'.length) : c;
}

// Same rule as SOURCE_CASE, including unknown values absorbed by Default.
function sourceBucket(props) {
  const p = props || {};
  if (p.height_source === 'height' || (p.height_source === 'tile' && p.suspect_default === false)) return 'measured';
  if (p.height_source === 'levels') return 'levels';
  return 'default';
}

function roadFamily(cls) {
  const parent = parentClass(cls);
  if (parent === 'motorway' || parent === 'trunk') return 'expressway';
  if (parent === 'primary' || parent === 'secondary') return 'arterial';
  if (parent === 'tertiary' || parent === 'minor' || parent === 'residential' || parent === 'unclassified') return 'collector';
  if (parent === 'service') return 'service';
  return null;
}

const toggleEl = document.getElementById('mode-toggle');
const legendRampEl = document.getElementById('legend-ramp');
const legendSourceEl = document.getElementById('legend-source');
const honestyEl = document.getElementById('honesty-caption');
const labelsEl = document.getElementById('labels-toggle');
const overlayEl = document.getElementById('overlay');
const overlayHeadingEl = document.getElementById('overlay-heading');
const overlayBodyEl = document.getElementById('overlay-body');

// The inline watchdog in index.html covers the case where this module
// never runs (a failed static import leaves only the loading card); any
// deliberate overlay state from here clears it (WR-04).
function clearWatchdog() {
  if (window.__viewerWatchdog) {
    clearTimeout(window.__viewerWatchdog);
    window.__viewerWatchdog = null;
  }
}

function showOverlay(heading, body) {
  clearWatchdog();
  // Read-only QA signal (Phase 18, plan 18-05): any shown overlay means the
  // viewer is not ready; the blocked-network smoke reads this instead of pixels.
  window.__viewerReady = { loaded: false, error: heading };
  if (!overlayEl || !overlayHeadingEl) return;
  overlayHeadingEl.textContent = heading;
  if (body && overlayBodyEl) {
    overlayBodyEl.textContent = body;
    overlayBodyEl.hidden = false;
  } else if (overlayBodyEl) {
    overlayBodyEl.textContent = '';
    overlayBodyEl.hidden = true;
  }
  overlayEl.hidden = false;
}

function hideOverlay() {
  clearWatchdog();
  if (overlayEl) overlayEl.hidden = true;
}

function syncQuery(patch) {
  const q = new URLSearchParams(location.search);
  for (const [k, v] of Object.entries(patch)) q.set(k, v);
  history.replaceState(null, '', `${location.pathname}?${q}${location.hash}`);
}

const params = new URLSearchParams(location.search);
const startMode = params.get('mode') === 'source' ? 'source' : 'ramp';
// ?labels= read once at load: '0' hides, anything else (incl. invalid or
// absent) defaults to visible, silently.
const startLabels = params.get('labels') !== '0';
// ?pin=&root= handoff (Phase 21): the URL pin wins over the active pointer,
// and root=creation swaps only the mount prefix. Any other root value is the
// default extract root. The opening BBOX fit is the default pin's alone.
const rootParam = params.get('root') === 'creation' ? 'creation' : 'extract';
const pinParam = params.get('pin');
const defaultPin = pinParam === null && rootParam === 'extract';
let currentLabels = startLabels;
let currentMode = startMode;
let map = null;
let mapReady = false;

function syncModeDom(mode) {
  const source = mode === 'source';
  toggleEl.setAttribute('aria-pressed', String(source));
  legendRampEl.hidden = source;
  legendSourceEl.hidden = !source;
}

function applyMode(mode) {
  currentMode = mode;
  if (map && mapReady) {
    map.setPaintProperty('bld-3d', 'fill-extrusion-color', mode === 'source' ? SOURCE_CASE : RAMP);
  }
  syncModeDom(mode);
  syncQuery({ mode });
}

toggleEl.addEventListener('click', () => {
  applyMode(currentMode === 'source' ? 'ramp' : 'source');
});

labelsEl.checked = startLabels;

function applyLabels(on) {
  currentLabels = on;
  if (map && mapReady) {
    map.setLayoutProperty('road-labels', 'visibility', on ? 'visible' : 'none');
  }
  labelsEl.checked = on;
  syncQuery({ labels: on ? '1' : '0' });
}

labelsEl.addEventListener('change', () => {
  applyLabels(labelsEl.checked);
});

// --- Phase 21: pin handoff and the map picker --------------------------------
// The pin grammar is shared by the active pointer and the ?pin= URL value
// (T-21-09): word chars, dot and dash only, and never a dot-dot segment.
function validPin(p) {
  return typeof p === 'string' && /^[\w.-]+$/.test(p) && !p.includes('..');
}

// Union bbox of every coordinate in the loaded features, for opening the
// camera on a pin whose extent is not the locked Putrajaya display bbox.
// Non-finite values are skipped; no usable coordinate yields null.
function featuresBounds(features) {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  const walk = (coords) => {
    if (!Array.isArray(coords)) return;
    if (typeof coords[0] === 'number') {
      const x = coords[0];
      const y = coords[1];
      if (Number.isFinite(x) && Number.isFinite(y)) {
        if (x < west) west = x;
        if (x > east) east = x;
        if (y < south) south = y;
        if (y > north) north = y;
      }
      return;
    }
    for (const c of coords) walk(c);
  };
  for (const f of features || []) {
    if (f && f.geometry) walk(f.geometry.coordinates);
  }
  return Number.isFinite(west) ? [[west, south], [east, north]] : null;
}

// The picker reads the served index (the Putrajaya active pin first, then the
// creation pins newest-first) and switches maps by reloading this same page
// with ?pin= - root=creation only for creation pins. The Putrajaya pointer is
// never written: a reload only ever reads it.
const INDEX_URL = '/__creation/index.json';
const pinListEl = document.getElementById('pin-list');
const pinErrorEl = document.getElementById('pin-error');
const pinRetryEl = document.getElementById('pin-retry');

function pinCaption(entry) {
  const root = entry && entry.root === 'creation' ? 'Creation' : 'Putrajaya';
  const createdAt = entry && typeof entry.createdAt === 'string' ? entry.createdAt : '';
  const date = createdAt.length >= 10 ? createdAt.slice(0, 10) : 'not reported';
  const buildings = entry && entry.counts && Number.isFinite(entry.counts.buildings)
    ? String(entry.counts.buildings)
    : 'not reported';
  return `${root} · ${date} · ${buildings} buildings`;
}

function choosePin(entry) {
  const q = new URLSearchParams(location.search);
  q.set('pin', entry.name);
  if (entry.root === 'creation') q.set('root', 'creation');
  else q.delete('root');
  location.assign(`${location.pathname}?${q}${location.hash}`);
}

function setRoving(rows) {
  if (!rows.length) return;
  let active = rows.findIndex((r) => r.getAttribute('aria-current') === 'true');
  if (active === -1) active = 0;
  rows.forEach((r, i) => { r.tabIndex = i === active ? 0 : -1; });
}

function renderIndex(index) {
  if (!pinListEl) return;
  pinListEl.textContent = '';
  const pins = index && Array.isArray(index.pins) ? index.pins : [];
  const activePin = index && index.active && typeof index.active.pin === 'string' ? index.active.pin : null;
  // Default selected: ?pin= when present, else the Putrajaya active pin.
  const wantedName = pinParam !== null ? pinParam : activePin;
  const wantedRoot = pinParam !== null ? rootParam : 'putrajaya';
  const rows = [];
  for (const entry of pins) {
    if (!entry || typeof entry.name !== 'string') continue;
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pin-row';
    btn.setAttribute('aria-current',
      entry.name === wantedName && (entry.root === 'creation') === (wantedRoot === 'creation') ? 'true' : 'false');
    const nameSpan = document.createElement('span');
    nameSpan.className = 'pin-name';
    nameSpan.textContent = entry.name;
    const caption = document.createElement('span');
    caption.className = 'pin-caption';
    caption.textContent = pinCaption(entry);
    btn.append(nameSpan, caption);
    btn.addEventListener('click', () => choosePin(entry));
    li.appendChild(btn);
    pinListEl.appendChild(li);
    rows.push(btn);
  }
  if (!rows.length) {
    const li = document.createElement('li');
    li.className = 'pin-empty';
    li.textContent = 'No maps available. Bake an extract first.';
    pinListEl.appendChild(li);
  }
  setRoving(rows);
}

async function loadIndex() {
  if (!pinListEl) return;
  if (pinErrorEl) pinErrorEl.hidden = true;
  try {
    const res = await fetch(INDEX_URL);
    if (!res.ok) throw new Error(`index HTTP ${res.status}`);
    renderIndex(await res.json());
  } catch {
    pinListEl.textContent = '';
    if (pinErrorEl) pinErrorEl.hidden = false;
  }
}

// Roving tabindex over the picker rows: one row tabbable, ArrowUp/ArrowDown
// move focus without wrapping; Enter/Space activate the button natively.
if (pinListEl) {
  pinListEl.addEventListener('keydown', (ev) => {
    if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
    const rows = [...pinListEl.querySelectorAll('button.pin-row')];
    const idx = rows.indexOf(document.activeElement);
    if (idx === -1) return;
    ev.preventDefault();
    const next = ev.key === 'ArrowDown' ? idx + 1 : idx - 1;
    if (next < 0 || next >= rows.length) return;
    rows[idx].tabIndex = -1;
    rows[next].tabIndex = 0;
    rows[next].focus();
  });
}
if (pinRetryEl) pinRetryEl.addEventListener('click', () => { loadIndex(); });

async function main() {
  // WebGL2 gate: never construct a Map when WebGL2 is unavailable.
  let gl = null;
  try {
    gl = document.createElement('canvas').getContext('webgl2');
  } catch {
    gl = null;
  }
  if (!gl) {
    showOverlay('WebGL is unavailable', 'Open this viewer in a WebGL2-capable browser with hardware acceleration enabled, then reload.');
    return;
  }

  let active;
  try {
    const activeRes = await fetch(ACTIVE_URL);
    if (!activeRes.ok) throw new Error(`pin pointer HTTP ${activeRes.status}`);
    active = await activeRes.json();
  } catch {
    showOverlay('No pinned extract found', `The viewer could not load the pin pointer at ${ACTIVE_URL}. Run the bake verb to create a pin, then reload.`);
    return;
  }

  const activePin = active && typeof active.pin === 'string' ? active.pin : '';
  // Pin source: the URL pin when present, else the active pointer. Both pass
  // the same grammar; the pointer is only ever read (T-21-09).
  const pin = pinParam !== null ? pinParam : activePin;
  if (pinParam !== null && !validPin(pinParam)) {
    showOverlay('No pinned extract found', `The pin name in the URL is not valid: ${pinParam}.`);
    return;
  }
  if (!validPin(activePin)) {
    showOverlay('No pinned extract found', `The viewer could not load the pin pointer at ${ACTIVE_URL}. Run the bake verb to create a pin, then reload.`);
    return;
  }
  FEATURES_URL = `/__extract/${pin}/features.geojson`;
  // root=creation swaps only the mount prefix; the /${pin}/features.geojson
  // suffix is identical by construction and the pointer fetch above stays
  // first (the pointer is read, never written).
  if (rootParam === 'creation') FEATURES_URL = FEATURES_URL.replace('/__extract/', '/__creation/');

  let data;
  try {
    const featuresRes = await fetch(FEATURES_URL);
    if (!featuresRes.ok) throw new Error(`features HTTP ${featuresRes.status}`);
    data = await featuresRes.json();
  } catch {
    showOverlay('Extract data could not be read', `The active pin's features.geojson is missing or malformed at ${FEATURES_URL}. Re-bake the pin, then reload.`);
    return;
  }

  // A valid-JSON but shape-malformed payload (missing or non-array
  // features) is an unreadable extract, not an empty pin (WR-03).
  if (!data || !Array.isArray(data.features)) {
    showOverlay('Extract data could not be read', `The active pin's features.geojson is missing or malformed at ${FEATURES_URL}. Re-bake the pin, then reload.`);
    return;
  }

  // The picker loads alongside the map and never blocks it: a failed index
  // only shows #pin-error and the viewer keeps working on the current pin.
  loadIndex();

  // Split once by frozen kind; tag each road with its display width metres
  // (class stays verbatim, _w is a viewer-only display property).
  const byKind = { building: [], road: [], water: [] };
  const allFeatures = data.features;
  for (const f of allFeatures) {
    const kind = f && f.properties ? f.properties.kind : undefined;
    if (Object.prototype.hasOwnProperty.call(byKind, kind)) byKind[kind].push(f);
  }
  for (const f of byKind.road) {
    const parentKey = parentClass(f.properties.class);
    const entry = Object.prototype.hasOwnProperty.call(WIDTH_TABLE_VIEWER, parentKey)
      ? WIDTH_TABLE_VIEWER[parentKey]
      : WIDTH_TABLE_VIEWER.minor;
    f.properties._w = entry.width;
  }

  // Runtime legend counts and the honesty caption, from the fetched features.
  const sourceCounts = { measured: 0, levels: 0, default: 0 };
  for (const f of byKind.building) sourceCounts[sourceBucket(f.properties)] += 1;
  const roadCounts = { expressway: 0, arterial: 0, collector: 0, service: 0 };
  for (const f of byKind.road) {
    const family = roadFamily(f.properties.class);
    if (family) roadCounts[family] += 1;
  }
  const setCount = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  };
  setCount('count-measured', `(${sourceCounts.measured})`);
  setCount('count-levels', `(${sourceCounts.levels})`);
  setCount('count-default', `(${sourceCounts.default})`);
  setCount('count-road-expressway', `(${roadCounts.expressway})`);
  setCount('count-road-arterial', `(${roadCounts.arterial})`);
  setCount('count-road-collector', `(${roadCounts.collector})`);
  setCount('count-road-service', `(${roadCounts.service})`);
  if (honestyEl) {
    honestyEl.textContent = `${honestyPct(sourceCounts.default, byKind.building.length).toFixed(1)}% of buildings in this pin use the 5 m default — the skyline is mostly assumed, not measured.`;
  }

  const roadFilter = ['in', ['get', 'class'], ['literal', DRIVABLE]];
  const style = {
    version: 8,
    glyphs: 'glyphs/{fontstack}/{range}.pbf',
    sources: {
      buildings: { type: 'geojson', data: { type: 'FeatureCollection', features: byKind.building } },
      roads: { type: 'geojson', data: { type: 'FeatureCollection', features: byKind.road } },
      water: { type: 'geojson', data: { type: 'FeatureCollection', features: byKind.water } },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#070510' } },
      { id: 'water', type: 'fill', source: 'water', paint: { 'fill-color': '#0B3D66' } },
      {
        id: 'road-casing', type: 'line', source: 'roads', filter: roadFilter,
        paint: { 'line-color': '#070510', 'line-width': roadWidthExpr(2) },
      },
      {
        id: 'road-surface', type: 'line', source: 'roads', filter: roadFilter,
        paint: { 'line-color': ROAD_COLOUR, 'line-width': roadWidthExpr(0) },
      },
      {
        id: 'bld-3d', type: 'fill-extrusion', source: 'buildings',
        filter: ['!=', ['get', 'hide_3d'], true],
        paint: {
          'fill-extrusion-color': currentMode === 'source' ? SOURCE_CASE : RAMP,
          'fill-extrusion-height': ['get', 'render_height'],
          'fill-extrusion-base': ['get', 'render_min_height'],
          'fill-extrusion-opacity': 0.9,
        },
      },
      {
        // Road-name labels (QA aid only; offline glyph subset, plan 15-04).
        // Text-size floor is clamped at 12px at every zoom: the 12px Label
        // token is the minimum, so the lowest stop repeats 12px rather than
        // shrinking below it (Advisory 4 disposition, supersedes the UI-SPEC
        // 10px-at-z12 stop).
        id: 'road-labels', type: 'symbol', source: 'roads', minzoom: 13, maxzoom: 18,
        filter: ['all',
          ['in', ['get', 'class'], ['literal', DRIVABLE]],
          ['!=', ['get', 'name'], null],
          ['!=', ['get', 'name'], '']],
        layout: {
          'symbol-placement': 'line',
          'text-font': ['system-sans'],
          'text-field': ['get', 'name'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 12, 12, 14, 12, 16, 14],
          'text-allow-overlap': false,
          'text-ignore-placement': false,
          visibility: currentLabels ? 'visible' : 'none',
        },
        paint: {
          'text-color': '#E2E8F0',
          'text-halo-color': '#070510',
          'text-halo-width': 1.5,
          'text-halo-blur': 0.4,
        },
      },
    ],
  };

  // Capture valid-camera-hash presence before construction: with hash:true
  // the library writes the constructor camera into the URL before the load
  // event fires, so checking location.hash inside the load handler would
  // always skip the fitted opening pose (measured in the headless smoke).
  // Only a MapLibre-shaped #zoom/lat/lng[/bearing[/pitch]] fragment counts;
  // any other fragment (a bookmark, an anchor) must not suppress the fit.
  // A valid hash applied during load is tracked so the load handler does
  // not override it either (WR-05).
  const isCameraHash = (h) => {
    const parts = String(h || '').replace(/^#/, '').split('/');
    return parts.length >= 3 && parts.length <= 5
      && parts.every((x) => x !== '' && Number.isFinite(+x));
  };
  const hadHash = isCameraHash(location.hash);
  let hashMovedDuringLoad = false;
  window.addEventListener('hashchange', () => {
    if (isCameraHash(location.hash)) hashMovedDuringLoad = true;
  });

  map = new Map({
    container: 'map',
    style,
    hash:true,
    center: [(BBOX_WEST + BBOX_EAST) / 2, (BBOX_SOUTH + BBOX_NORTH) / 2],
    zoom: 14,
    pitch: 50,
    bearing: -20,
    minZoom: 11,
    maxZoom: 18,
    maxPitch: 70,
    cooperativeGestures: false,
    attributionControl: false,
    maplibreLogo: false,
  });
  map.addControl(new NavigationControl({ showZoom: true, showCompass: true, visualizePitch: true }), 'top-right');
  map.addControl(new AttributionControl({ compact:true, customAttribution: '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors (ODbL)</a>' }), 'bottom-right');

  syncModeDom(currentMode);

  // A style/source failure before the load event would otherwise leave the
  // loading card spinning forever. Post-load errors stay console-only so
  // label/glyph degradation remains non-fatal per UI-SPEC (WR-04).
  let fatalShown = false;
  map.on('error', (e) => {
    console.error(e);
    if (!mapReady && !fatalShown) {
      fatalShown = true;
      showOverlay('Extract data could not be read', `The active pin's features.geojson is missing or malformed at ${FEATURES_URL}. Re-bake the pin, then reload.`);
    }
  });

  map.on('load', () => {
    mapReady = true;
    if (!hadHash && !hashMovedDuringLoad) {
      if (defaultPin) {
        map.fitBounds([[BBOX_WEST, BBOX_SOUTH], [BBOX_EAST, BBOX_NORTH]], { padding: 48, duration: 0 });
      } else {
        // A non-default pin opens on its own extent; the locked BBOX_*
        // constants describe only the Putrajaya display pin.
        const bounds = featuresBounds(allFeatures);
        if (bounds) map.fitBounds(bounds, { padding: 48, duration: 0 });
      }
      map.jumpTo({ pitch: 50, bearing: -20 });
    }
    applyMode(currentMode);
    map.setLayoutProperty('road-labels', 'visibility', currentLabels ? 'visible' : 'none');
    if (byKind.building.length === 0) {
      showOverlay('No buildings in this extract', 'This pin contains no building polygons. Roads and water still render — bake a pin that includes buildings, then reload.');
    } else {
      hideOverlay();
      // Read-only QA signal (Phase 18, plan 18-05): the blocked-network smoke
      // waits for this instead of guessing from pixels. Counts are the exact
      // per-kind feature lengths; layers are the style layer ids that exist
      // (the plan's list named the `roads` SOURCE, which has no layer id).
      window.__viewerReady = {
        loaded: true,
        pin,
        counts: { buildings: byKind.building.length, roads: byKind.road.length, water: byKind.water.length },
        layers: ['water', 'road-surface', 'bld-3d', 'road-labels'].filter((id) => !!map.getLayer(id)),
      };
    }
  });
}

main().catch((e) => {
  console.error(e);
  showOverlay('Extract data could not be read', `The active pin's features.geojson is missing or malformed at ${FEATURES_URL || ACTIVE_URL}. Re-bake the pin, then reload.`);
});
