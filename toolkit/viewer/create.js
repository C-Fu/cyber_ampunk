// Create page controller (Phase 20, plan 20-01): boots the blank-canvas
// MapLibre pick surface served by the existing /__viewer/ mount. The style is
// first-party inline (background plus style-declared graticule/selection/
// square sources) so no basemap, tile, font or CDN request exists. One-host
// rule: Nominatim is the only external host this page may ever talk to (and
// only in a later plan); the sole URL literal here is the OSM copyright link.
// The metres mirror of toolkit/lib/geo/project.js lives in this module because
// the page cannot import a CommonJS module.
import { Map, Marker, NavigationControl, AttributionControl, ScaleControl, setWorkerUrl } from './vendor/maplibre-gl.mjs';
setWorkerUrl('./vendor/maplibre-gl-worker.mjs');

const MERCATOR_MAX_LAT = 85.05112878;
const OPENING_CENTRE = [101.6869, 3.1390];
const OPENING_ZOOM = 11;
const GRATICULE_LADDER = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20];
const GRATICULE_MIN_PX = 120;
const COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';

// Selection mirror of toolkit/lib/geo/project.js: the page cannot import the
// CommonJS module, so the metres-per-degree formula is duplicated here
// byte-for-byte and tools/check-create-ui.js extracts + evals it to assert
// numeric equality against the library at a pinned latitude.
const EARTH_R = 6371008.8;
const MIN_SIZE_M = 400;
const MAX_SIZE_M = 4000;
const DEFAULT_W_M = 800;
const DEFAULT_H_M = 800;

const MAP_MODULE_ERROR = 'The MapLibre module failed to load from /__viewer/. Re-serve the toolkit and reload.';

const mapErrorEl = document.getElementById('map-error');
const mapErrorHeadingEl = document.getElementById('map-error-heading');
const mapErrorBodyEl = document.getElementById('map-error-body');

const readoutLocationEl = document.getElementById('readout-location');
const readoutWindowEl = document.getElementById('readout-window');
const readoutTextureEl = document.getElementById('readout-texture');
const readoutNoteEl = document.getElementById('readout-note');
const latInputEl = document.getElementById('lat-input');
const lonInputEl = document.getElementById('lon-input');
const widthInputEl = document.getElementById('width-input');
const heightInputEl = document.getElementById('height-input');
const preset800El = document.getElementById('preset-800');
const preset2400El = document.getElementById('preset-2400x2000');
const clearWindowEl = document.getElementById('clear-window');

let map = null;
let mapReady = false;

// The inline watchdog in create.html covers a module that never runs; every
// deliberate error state from here clears it (WR-04 pattern).
function clearWatchdog() {
  if (window.__createWatchdog) {
    clearTimeout(window.__createWatchdog);
    window.__createWatchdog = null;
  }
}

function showMapError(heading, body) {
  clearWatchdog();
  if (mapErrorHeadingEl) mapErrorHeadingEl.textContent = heading;
  if (mapErrorBodyEl) mapErrorBodyEl.textContent = body;
  if (mapErrorEl) mapErrorEl.hidden = false;
}

function emptyFeatureCollection() {
  return { type: 'FeatureCollection', features: [] };
}

// --- Graticule (discretion locked by the UI-SPEC) -------------------------
// Spacing ladder in degrees; the chosen step is the densest one whose
// on-screen separation still clears GRATICULE_MIN_PX, so the grid gets
// finer as the camera zooms in and never clumps. When even the coarsest
// step is under the threshold (extreme zoom-out) the coarsest step wins.
function graticuleStep(pixelsPerDegree) {
  for (const step of GRATICULE_LADDER) {
    if (step * pixelsPerDegree >= GRATICULE_MIN_PX) return step;
  }
  return GRATICULE_LADDER[GRATICULE_LADDER.length - 1];
}

function graticuleDecimals(step) {
  if (step <= 0.005) return 3;
  if (step <= 0.05) return 2;
  if (step <= 0.5) return 1;
  return 0;
}

// Longitude normalises to [-180, 180) before formatting; latitude never does.
function formatGraticuleLabel(value, step, axis) {
  let v = value;
  if (axis === 'lon') v = ((v + 180) % 360 + 360) % 360 - 180;
  const decimals = graticuleDecimals(step);
  const suffix = axis === 'lat' ? (v >= 0 ? 'N' : 'S') : (v >= 0 ? 'E' : 'W');
  return `${Math.abs(v).toFixed(decimals)}°${suffix}`;
}

function axisPixelsPerDegree(center) {
  const origin = map.project([center.lng, center.lat]);
  const delta = 0.1;
  const latEdge = Math.min(center.lat + delta, MERCATOR_MAX_LAT);
  const latSpan = latEdge - center.lat;
  const latPoint = map.project([center.lng, latEdge]);
  const lonPoint = map.project([center.lng + delta, center.lat]);
  return {
    lat: latSpan > 1e-6 ? Math.abs(latPoint.y - origin.y) / latSpan : 0,
    lon: Math.abs(lonPoint.x - origin.x) / delta,
  };
}

// Regenerates on moveend/zoomend only (never per frame): geometry is built
// from the current bounds, extended one spacing beyond the viewport, with
// latitude lines clamped to the Web Mercator limit.
function buildGraticule() {
  if (!mapReady || !map) return;
  const source = map.getSource('graticule');
  if (!source) return;
  const bounds = map.getBounds();
  const center = map.getCenter();
  const ppd = axisPixelsPerDegree(center);
  const stepLat = graticuleStep(ppd.lat);
  const stepLon = graticuleStep(ppd.lon);
  const west = bounds.getWest() - stepLon;
  const east = bounds.getEast() + stepLon;
  const south = bounds.getSouth() - stepLat;
  const north = bounds.getNorth() + stepLat;

  const features = [];
  const seenLat = new Set();
  for (let lat = Math.ceil(south / stepLat) * stepLat; lat <= north + stepLat * 1e-9; lat += stepLat) {
    if (!Number.isFinite(lat)) break;
    const y = Math.max(-MERCATOR_MAX_LAT, Math.min(MERCATOR_MAX_LAT, lat));
    const key = y.toFixed(6);
    if (seenLat.has(key)) continue;
    seenLat.add(key);
    features.push({
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: [[west, y], [east, y]] },
    });
    features.push({
      type: 'Feature',
      properties: { label: formatGraticuleLabel(y, stepLat, 'lat'), anchor: 'left' },
      geometry: { type: 'Point', coordinates: [west, y] },
    });
  }
  const seenLon = new Set();
  for (let lon = Math.ceil(west / stepLon) * stepLon; lon <= east + stepLon * 1e-9; lon += stepLon) {
    if (!Number.isFinite(lon)) break;
    const key = lon.toFixed(6);
    if (seenLon.has(key)) continue;
    seenLon.add(key);
    features.push({
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: [[lon, south], [lon, north]] },
    });
    features.push({
      type: 'Feature',
      properties: { label: formatGraticuleLabel(lon, stepLon, 'lon'), anchor: 'bottom' },
      geometry: { type: 'Point', coordinates: [lon, south] },
    });
  }

  source.setData({ type: 'FeatureCollection', features });
}

// --- Selection model (the single derivation law) --------------------------
// Every interaction reduces to { centre, w, h }; the selection rectangle, the
// square texture preview, the readout, the inputs, the presets and the URL are
// always rebuilt from this state. Raw pointer corners only exist inside an
// active gesture and are converted back to centre + metres on commit.
let selection = { centre: null, w: DEFAULT_W_M, h: DEFAULT_H_M, sourceBbox: null };
let centreMarker = null;

function metresPerDegree(lat0) {
  const lat = EARTH_R * Math.PI / 180;
  const lon = lat * Math.cos(lat0 * Math.PI / 180);
  return { lat, lon };
}

function bboxFromSelection({ lat, lon, w, h }) {
  const m = metresPerDegree(lat);
  return {
    west: lon - (w / 2) / m.lon,
    east: lon + (w / 2) / m.lon,
    south: lat - (h / 2) / m.lat,
    north: lat + (h / 2) / m.lat,
  };
}

function squareSpan(w, h) {
  return Math.max(w, h);
}

function clampSize(v) {
  return Math.min(MAX_SIZE_M, Math.max(MIN_SIZE_M, Math.round(v)));
}

// Display clamp only (UC-11/UC-12): Web Mercator cannot draw past its limits
// and there is no antimeridian wrap - edges clamp into [-180, 180] and the
// Mercator latitude limit while the selection keeps the entered centre and
// metre size unchanged. The latitude limit is repeated as a local literal so
// this function is self-contained when evaled in isolation by check-create-ui
// (which extracts only the pure functions plus the Earth and size constants).
function displayBbox(box) {
  const maxLat = 85.05112878;
  return {
    west: Math.max(-180, Math.min(180, box.west)),
    east: Math.max(-180, Math.min(180, box.east)),
    south: Math.max(-maxLat, Math.min(maxLat, box.south)),
    north: Math.max(-maxLat, Math.min(maxLat, box.north)),
  };
}

function selectionBbox() {
  if (!selection.centre) return null;
  return bboxFromSelection({ lat: selection.centre.lat, lon: selection.centre.lon, w: selection.w, h: selection.h });
}

function ringFor(box) {
  return [[box.west, box.south], [box.east, box.south], [box.east, box.north], [box.west, box.north], [box.west, box.south]];
}

// Rebuilds the rectangle + centre marker (and, after the gesture layer is
// added, the handles) from the state. Sources stay style-declared: every
// write is an in-place setData on the existing source.
function renderSelection() {
  if (centreMarker) {
    if (selection.centre) {
      centreMarker.setLngLat([selection.centre.lon, selection.centre.lat]);
      centreMarker.getElement().style.display = '';
    } else {
      centreMarker.getElement().style.display = 'none';
    }
  }
  if (clearWindowEl) clearWindowEl.disabled = !selection.centre;
  if (!map) return;
  const source = map.getSource('selection');
  if (!source) return;
  const box = selectionBbox();
  if (!box) {
    source.setData(emptyFeatureCollection());
    return;
  }
  const display = displayBbox(box);
  source.setData({
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ringFor(display)] } }],
  });
}

// Dashed max(W,H) square around the centre: the texture is always square, so
// a non-square window shows exactly what will be padded.
function renderSquarePreview() {
  if (!map) return;
  const source = map.getSource('square');
  if (!source) return;
  if (!selection.centre || selection.w === selection.h) {
    source.setData(emptyFeatureCollection());
    return;
  }
  const span = squareSpan(selection.w, selection.h);
  const m = metresPerDegree(selection.centre.lat);
  const display = displayBbox({
    west: selection.centre.lon - (span / 2) / m.lon,
    east: selection.centre.lon + (span / 2) / m.lon,
    south: selection.centre.lat - (span / 2) / m.lat,
    north: selection.centre.lat + (span / 2) / m.lat,
  });
  source.setData({
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: ringFor(display) } }],
  });
}

function renderReadout() {
  if (readoutLocationEl) {
    readoutLocationEl.textContent = selection.centre
      ? `Location: ${selection.centre.lat.toFixed(6)}, ${selection.centre.lon.toFixed(6)}`
      : 'No location selected yet. Search a place, type coordinates, or click the map.';
  }
  if (readoutWindowEl) readoutWindowEl.textContent = `Window: ${selection.w} × ${selection.h} m`;
  const span = squareSpan(selection.w, selection.h);
  if (readoutTextureEl) readoutTextureEl.textContent = `Texture bounds: ${span} × ${span} m (square)`;
  if (readoutNoteEl) {
    readoutNoteEl.textContent = selection.w === selection.h
      ? 'The texture is square and matches the window.'
      : `The texture is square: both axes use max(W, H) = ${span} m, so the ${Math.min(selection.w, selection.h)} m side is padded to ${span} m.`;
  }
}

function syncInputs() {
  if (latInputEl) latInputEl.value = selection.centre ? selection.centre.lat.toFixed(6) : '';
  if (lonInputEl) lonInputEl.value = selection.centre ? selection.centre.lon.toFixed(6) : '';
  if (widthInputEl) widthInputEl.value = String(selection.w);
  if (heightInputEl) heightInputEl.value = String(selection.h);
}

function syncPresets() {
  if (preset800El) preset800El.setAttribute('aria-pressed', String(selection.w === 800 && selection.h === 800));
  if (preset2400El) preset2400El.setAttribute('aria-pressed', String(selection.w === 2400 && selection.h === 2000));
}

// Commit-only URL mirror: replaceState keeps history flat and the hash is
// carried through untouched (the query string is the only camera state).
function syncUrl() {
  const q = new URLSearchParams(location.search);
  if (selection.centre) {
    q.set('lat', selection.centre.lat.toFixed(6));
    q.set('lon', selection.centre.lon.toFixed(6));
    q.set('w', String(selection.w));
    q.set('h', String(selection.h));
  } else {
    q.delete('lat');
    q.delete('lon');
    q.delete('w');
    q.delete('h');
  }
  const qs = q.toString();
  history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
}

function clearUrl() {
  const q = new URLSearchParams(location.search);
  q.delete('lat');
  q.delete('lon');
  q.delete('w');
  q.delete('h');
  const qs = q.toString();
  history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
}

// Restores what the URL can prove and nothing more: each parameter is
// validated independently (lat/lon ranges, w/h integers through clampSize)
// and invalid or missing values are ignored silently - size defaults 800x800.
// Never eval/Function on the parameter text; values reach the state as
// numbers only.
function loadFromUrl() {
  const q = new URLSearchParams(location.search);
  const num = (name) => {
    const raw = q.get(name);
    if (raw === null || raw.trim() === '') return NaN;
    return Number(raw);
  };
  const lat = num('lat');
  const lon = num('lon');
  const w = num('w');
  const h = num('h');
  selection.centre = (Number.isFinite(lat) && lat >= -90 && lat <= 90 &&
    Number.isFinite(lon) && lon >= -180 && lon <= 180) ? { lat, lon } : null;
  selection.w = Number.isInteger(w) ? clampSize(w) : DEFAULT_W_M;
  selection.h = Number.isInteger(h) ? clampSize(h) : DEFAULT_H_M;
  return selection.centre;
}

// The only commit path: every interaction ends here, in this order, so the
// readout (a polite live region) announces committed values once - never per
// pointermove.
function commitSelection() {
  renderSelection();
  renderSquarePreview();
  renderReadout();
  syncInputs();
  syncPresets();
  syncUrl();
}

async function main() {
  // WebGL2 gate: never construct a Map when WebGL2 is unavailable.
  let gl = null;
  try {
    gl = document.createElement('canvas').getContext('webgl2');
  } catch {
    gl = null;
  }
  if (!gl) {
    showMapError('WebGL is unavailable', 'Open this page in a WebGL2-capable browser with hardware acceleration enabled, then reload.');
    return;
  }

  // Attribution must work even when the map fails to construct, so the
  // ODbL anchor is wired before any Map work.
  const odblLink = document.getElementById('odbl-link');
  if (odblLink) {
    odblLink.href = COPYRIGHT_URL;
    odblLink.rel = 'noopener noreferrer';
  }

  // URL state is restored before the map exists; a valid lat+lon pair is
  // applied to the camera after load (fitBounds below) instead of the
  // opening camera.
  const restoredCentre = loadFromUrl();

  const style = {
    version: 8,
    glyphs: 'glyphs/{fontstack}/{range}.pbf',
    sources: {
      graticule: { type: 'geojson', data: emptyFeatureCollection() },
      selection: { type: 'geojson', data: emptyFeatureCollection() },
      square: { type: 'geojson', data: emptyFeatureCollection() },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#070510' } },
      {
        id: 'graticule-lines', type: 'line', source: 'graticule',
        filter: ['==', ['geometry-type'], 'LineString'],
        paint: { 'line-color': '#334155', 'line-width': 1 },
      },
      {
        // Graticule label layout: text-field ['get', 'label'],
        // text-font: ['pick-sans'], text-size 12, and a data-driven
        // text-anchor ['get', 'anchor'] (supported by this build).
        id: 'graticule-labels', type: 'symbol', source: 'graticule',
        filter: ['==', ['geometry-type'], 'Point'],
        layout: {
          'text-field': ['get', 'label'],
          'text-font': ['pick-sans'],
          'text-size': 12,
          'text-anchor': ['get', 'anchor'],
        },
        paint: {
          'text-color': '#94A3B8',
          'text-halo-color': '#070510',
          'text-halo-width': 1.5,
          'text-halo-blur': 0.4,
        },
      },
      {
        id: 'square-preview', type: 'line', source: 'square',
        paint: { 'line-color': '#94A3B8', 'line-width': 1, 'line-dasharray': [4, 4] },
      },
      {
        id: 'selection-fill', type: 'fill', source: 'selection',
        paint: { 'fill-color': '#34f5e9', 'fill-opacity': 0.08 },
      },
      {
        id: 'selection-outline', type: 'line', source: 'selection',
        paint: { 'line-color': '#34f5e9', 'line-width': 2 },
      },
    ],
  };

  map = new Map({
    container: 'map',
    style,
    center: OPENING_CENTRE,
    zoom: OPENING_ZOOM,
    pitch: 0,
    bearing: 0,
    maxPitch: 0,
    minZoom: 2,
    maxZoom: 18,
    hash: false,
    attributionControl: false,
    maplibreLogo: false,
  });
  // North-up lock: rotation and pitch are disabled, and plain drag is the
  // future draw gesture so box/double-click zoom must not compete with it.
  map.dragRotate.disable();
  map.touchZoomRotate.disableRotation();
  map.boxZoom.disable();
  map.doubleClickZoom.disable();

  map.addControl(new NavigationControl({ showZoom: true, showCompass: false, visualizePitch: false }), 'top-right');
  map.addControl(new ScaleControl({ maxWidth: 100, unit: 'metric' }), 'bottom-left');
  map.addControl(new AttributionControl({
    compact: true,
    customAttribution: 'Search by Nominatim · © OpenStreetMap contributors (<a href="' + COPYRIGHT_URL + '">ODbL</a>)',
  }), 'bottom-right');

  const markerEl = document.createElement('div');
  markerEl.className = 'centre-marker';
  markerEl.setAttribute('aria-hidden', 'true');
  markerEl.style.display = 'none';
  centreMarker = new Marker({ element: markerEl }).setLngLat(OPENING_CENTRE).addTo(map);

  // A style/source failure before load would leave a blank surface forever:
  // show the card once. Post-load errors stay console-only so glyph or label
  // degradation is never fatal (viewer WR-04 pattern).
  let fatalShown = false;
  map.on('error', (e) => {
    console.error(e);
    if (!mapReady && !fatalShown) {
      fatalShown = true;
      showMapError('The pick map could not be loaded', MAP_MODULE_ERROR);
    }
  });

  map.on('load', () => {
    mapReady = true;
    clearWatchdog();
    buildGraticule();
    if (restoredCentre) {
      const box = selectionBbox();
      map.fitBounds([[box.west, box.south], [box.east, box.north]], { padding: 48, maxZoom: 16, duration: 0 });
      commitSelection();
    }
  });
  map.on('moveend', buildGraticule);
  map.on('zoomend', buildGraticule);
}

main().catch((e) => {
  console.error(e);
  showMapError('The pick map could not be loaded', MAP_MODULE_ERROR);
});
