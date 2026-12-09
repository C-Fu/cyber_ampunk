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

// Geocoding seam (LOC-01/LOC-03): one URL builder, one request function.
// GEOCODE_MODE selects the direct Nominatim service or the same-origin proxy
// with an identical normalized contract. The email parameter is required by
// Nominatim's usage policy and is user-provided (2026-12-09).
const GEOCODE_MODE = 'direct'; // 'direct' | 'proxy'
const GEOCODE_PROXY_URL = '/__geocode';
const NOMINATIM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search';
const CONTACT_EMAIL = 'adri.mcmc@gmail.com';
const MIN_INTERVAL_MS = 1100;
const RATE_LIMIT_COOLDOWN_MS = 5000;
const GEOCODE_TIMEOUT_MS = 15000;
const CACHE_PREFIX = 'create:geocode:';
const MAX_RESULTS = 8;

// Selection mirror of toolkit/lib/geo/project.js: the page cannot import the
// CommonJS module, so the metres-per-degree formula is duplicated here
// byte-for-byte and tools/check-create-ui.js extracts + evals it to assert
// numeric equality against the library at a pinned latitude.
const EARTH_R = 6371008.8;
const MIN_SIZE_M = 400;
const MAX_SIZE_M = 4000;
const DEFAULT_W_M = 800;
const DEFAULT_H_M = 800;
const DRAG_THRESHOLD_PX = 4;
const MIN_DRAW_M = 50;
const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

const MAP_MODULE_ERROR = 'The MapLibre module failed to load from /__viewer/. Re-serve the toolkit and reload.';
const SEARCH_ERROR_TEXT = 'Search failed. Check your connection, then retry.';
const LAT_ERROR_TEXT = 'Latitude must be between -90 and 90.';
const LON_ERROR_TEXT = 'Longitude must be between -180 and 180.';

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
const widthErrorEl = document.getElementById('width-error');
const heightErrorEl = document.getElementById('height-error');
const sizeApplyEl = document.getElementById('size-apply');
const preset800El = document.getElementById('preset-800');
const preset2400El = document.getElementById('preset-2400x2000');
const clearWindowEl = document.getElementById('clear-window');
const searchStatusEl = document.getElementById('search-status');
const searchFormEl = document.getElementById('search-form');
const searchInputEl = document.getElementById('search-input');
const searchSubmitEl = document.getElementById('search-submit');
const searchErrorEl = document.getElementById('search-error');
const searchRetryEl = document.getElementById('search-retry');
const resultsEl = document.getElementById('results');
const latErrorEl = document.getElementById('lat-error');
const lonErrorEl = document.getElementById('lon-error');
const coordsApplyEl = document.getElementById('coords-apply');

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

// Pure graticule geometry (kept map-free so check-create-ui can eval it):
// lines extend one spacing beyond the viewport as documented, with latitude
// lines clamped to the Web Mercator limit. Labels are emitted only for grid
// lines that intersect the viewport and are anchored on its west/south edge,
// so the text (anchor left/bottom) always extends inward and renders inside
// the canvas at every zoom. The label layer is the only orientation cue (the
// lines are decorative), so an anchor outside the viewport would silently
// deliver nothing.
function graticuleFeatures(bounds, ppd) {
  const stepLat = graticuleStep(ppd.lat);
  const stepLon = graticuleStep(ppd.lon);
  const west = bounds.west - stepLon;
  const east = bounds.east + stepLon;
  const south = bounds.south - stepLat;
  const north = bounds.north + stepLat;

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
    if (y >= bounds.south && y <= bounds.north) {
      features.push({
        type: 'Feature',
        properties: { label: formatGraticuleLabel(y, stepLat, 'lat'), anchor: 'left' },
        geometry: { type: 'Point', coordinates: [bounds.west, y] },
      });
    }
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
    if (lon >= bounds.west && lon <= bounds.east) {
      features.push({
        type: 'Feature',
        properties: { label: formatGraticuleLabel(lon, stepLon, 'lon'), anchor: 'bottom' },
        geometry: { type: 'Point', coordinates: [lon, bounds.south] },
      });
    }
  }
  return { type: 'FeatureCollection', features };
}

// Regenerates on moveend/zoomend only (never per frame).
function buildGraticule() {
  if (!mapReady || !map) return;
  const source = map.getSource('graticule');
  if (!source) return;
  const b = map.getBounds();
  source.setData(graticuleFeatures(
    { west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() },
    axisPixelsPerDegree(map.getCenter()),
  ));
}

// --- Selection model (the single derivation law) --------------------------
// Every interaction reduces to { centre, w, h }; the selection rectangle, the
// square texture preview, the readout, the inputs, the presets and the URL are
// always rebuilt from this state. Raw pointer corners only exist inside an
// active gesture and are converted back to centre + metres on commit.
let selection = { centre: null, w: DEFAULT_W_M, h: DEFAULT_H_M, sourceBbox: null };
let centreMarker = null;
// MapLibre's Map class shadows the global Map in this module scope, so the
// handle registry is a plain null-prototype object keyed by handle id.
const handleMarkers = Object.create(null);
let activeGesture = null;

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

// Longitude normalisation for the state: MapLibre renders world copies, so a
// pointer past the antimeridian yields lng outside [-180, 180]. ±180 is kept
// as entered; everything else wraps into the canonical range so the URL, the
// inputs and the selection always describe one location.
function wrapLon(lon) {
  if (lon >= -180 && lon <= 180) return lon;
  return ((lon + 180) % 360 + 360) % 360 - 180;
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
  const box = selectionBbox();
  const display = box ? displayBbox(box) : null;
  if (centreMarker) {
    if (selection.centre) {
      centreMarker.setLngLat([selection.centre.lon, selection.centre.lat]);
      centreMarker.getElement().style.display = '';
    } else {
      centreMarker.getElement().style.display = 'none';
    }
  }
  for (const id of HANDLES) {
    const marker = handleMarkers[id];
    if (!marker) continue;
    const pos = handlePosition(id, display);
    if (!pos) {
      marker.getElement().style.display = 'none';
      continue;
    }
    marker.setLngLat(pos);
    marker.getElement().style.display = '';
  }
  if (clearWindowEl) clearWindowEl.disabled = !selection.centre;
  if (!map) return;
  const source = map.getSource('selection');
  if (!source) return;
  if (!display) {
    source.setData(emptyFeatureCollection());
    return;
  }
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

// Panel mirrors derived from the state: readout copy, lat/lon and W/H inputs,
// preset pressed state. Shared by commitSelection and the initial paint so the
// display always matches the state (a size-only URL included) before any map
// exists (WR-07).
function syncPanel() {
  renderReadout();
  syncInputs();
  syncPresets();
}

// The only commit path: every interaction ends here, in this order, so the
// readout (a polite live region) announces committed values once - never per
// pointermove.
function commitSelection() {
  // World-copy lng values are canonicalised once, here, so every mirror
  // (rectangle, readout, inputs, URL) sees the same in-range location.
  if (selection.centre) selection.centre.lon = wrapLon(selection.centre.lon);
  renderSelection();
  renderSquarePreview();
  syncPanel();
  syncUrl();
}

// --- Pointer gestures (draw, move, resize) --------------------------------
// One active gesture at a time. Raw corners exist only inside a gesture; the
// live rectangle is always rebuilt from the state and every update is an
// in-place setData on the style-declared sources, so no source or layer is
// ever created or removed after load.

function cloneSelection() {
  return {
    centre: selection.centre ? { lat: selection.centre.lat, lon: selection.centre.lon } : null,
    w: selection.w,
    h: selection.h,
    sourceBbox: selection.sourceBbox ? {
      west: selection.sourceBbox.west,
      south: selection.sourceBbox.south,
      east: selection.sourceBbox.east,
      north: selection.sourceBbox.north,
    } : null,
  };
}

// A gesture owns the camera until it ends: wheel or pinch zoom would change
// the pixel-per-degree mapping under the fixed start corner, so every camera
// gesture is locked, not just panning. touchZoomRotate.enable() keeps the
// rotation-disabled flag set by the north-up lock.
function lockCamera() {
  if (!map) return;
  map.dragPan.disable();
  map.scrollZoom.disable();
  map.touchZoomRotate.disable();
}

function unlockCamera() {
  if (!map) return;
  map.dragPan.enable();
  map.scrollZoom.enable();
  map.touchZoomRotate.enable();
}

function handlePosition(id, box) {
  if (!box) return null;
  const lon = id.includes('w') ? box.west : id.includes('e') ? box.east : (box.west + box.east) / 2;
  const lat = id.includes('n') ? box.north : id.includes('s') ? box.south : (box.south + box.north) / 2;
  return [lon, lat];
}

function pointInSelection(point) {
  if (!map || !selection.centre) return false;
  const box = displayBbox(selectionBbox());
  const nw = map.project([box.west, box.north]);
  const se = map.project([box.east, box.south]);
  return point.x >= nw.x && point.x <= se.x && point.y >= nw.y && point.y <= se.y;
}

function eventPoint(e) {
  const touchList = e && (e.touches && e.touches.length
    ? e.touches
    : (e.changedTouches && e.changedTouches.length ? e.changedTouches : null));
  if (touchList) return { x: touchList[0].clientX, y: touchList[0].clientY };
  return { x: e.clientX, y: e.clientY };
}

function containerPoint(e) {
  if (e && e.point) return { x: e.point.x, y: e.point.y };
  const p = eventPoint(e);
  const rect = map.getCanvas().getBoundingClientRect();
  return { x: p.x - rect.left, y: p.y - rect.top };
}

function lngLatOf(e) {
  if (e && e.lngLat && typeof e.lngLat.lat === 'number' && typeof e.lngLat.lng === 'number') {
    return { lat: e.lngLat.lat, lon: e.lngLat.lng };
  }
  const p = containerPoint(e);
  const ll = map.unproject([p.x, p.y]);
  return { lat: ll.lat, lon: ll.lng };
}

function beginGesture(point, lngLat) {
  if (!mapReady || activeGesture) return;
  const inside = pointInSelection(point);
  activeGesture = {
    kind: inside ? 'move' : 'draw',
    handle: null,
    startPoint: point,
    startLngLat: lngLat,
    startSelection: cloneSelection(),
    moved: false,
    pointerId: null,
  };
  // Move disables the camera immediately; draw only once the 4px threshold
  // is crossed, so a plain map drag still pans.
  if (inside) lockCamera();
}

function resizeFrom(g, lngLat) {
  const start = g.startSelection;
  if (!start.centre) return null;
  const m = metresPerDegree(start.centre.lat);
  const box = bboxFromSelection({ lat: start.centre.lat, lon: start.centre.lon, w: start.w, h: start.h });
  const dLon = lngLat.lon - g.startLngLat.lon;
  const dLat = lngLat.lat - g.startLngLat.lat;
  const hd = g.handle || '';
  const west = hd.includes('w') ? box.west + dLon : box.west;
  const east = hd.includes('e') ? box.east + dLon : box.east;
  const south = hd.includes('s') ? box.south + dLat : box.south;
  const north = hd.includes('n') ? box.north + dLat : box.north;
  return {
    centre: { lat: (south + north) / 2, lon: (west + east) / 2 },
    w: Math.abs(east - west) * m.lon,
    h: Math.abs(north - south) * m.lat,
  };
}

function updateGesture(point, lngLat) {
  const g = activeGesture;
  if (!g) return;
  if (g.kind !== 'resize' && !g.moved) {
    const dist = Math.hypot(point.x - g.startPoint.x, point.y - g.startPoint.y);
    if (dist <= DRAG_THRESHOLD_PX) return;
    g.moved = true;
    if (g.kind === 'draw') lockCamera();
  }
  if (g.kind === 'draw') {
    const m = metresPerDegree((g.startLngLat.lat + lngLat.lat) / 2);
    // Unwrap the moving corner relative to the start so a drag across the
    // antimeridian measures the short way instead of a ~360 degree span.
    let curLon = lngLat.lon;
    if (curLon - g.startLngLat.lon > 180) curLon -= 360;
    else if (curLon - g.startLngLat.lon < -180) curLon += 360;
    let west = Math.min(g.startLngLat.lon, curLon);
    let east = Math.max(g.startLngLat.lon, curLon);
    let south = Math.min(g.startLngLat.lat, lngLat.lat);
    let north = Math.max(g.startLngLat.lat, lngLat.lat);
    const minLonSpan = MIN_DRAW_M / m.lon;
    const minLatSpan = MIN_DRAW_M / m.lat;
    if (east - west < minLonSpan) {
      if (curLon >= g.startLngLat.lon) east = west + minLonSpan;
      else west = east - minLonSpan;
    }
    if (north - south < minLatSpan) {
      if (lngLat.lat >= g.startLngLat.lat) north = south + minLatSpan;
      else south = north - minLatSpan;
    }
    selection.centre = { lat: (south + north) / 2, lon: (west + east) / 2 };
    selection.w = (east - west) * m.lon;
    selection.h = (north - south) * m.lat;
    selection.sourceBbox = null;
    renderSelection();
    renderSquarePreview();
    return;
  }
  if (g.kind === 'move') {
    if (!g.startSelection.centre) return;
    selection.centre = {
      lat: g.startSelection.centre.lat + (lngLat.lat - g.startLngLat.lat),
      lon: g.startSelection.centre.lon + (lngLat.lon - g.startLngLat.lon),
    };
    renderSelection();
    renderSquarePreview();
    return;
  }
  if (g.kind === 'resize') {
    const next = resizeFrom(g, lngLat);
    if (!next) return;
    selection.centre = next.centre;
    selection.w = next.w;
    selection.h = next.h;
    renderSelection();
    renderSquarePreview();
  }
}

// Commit keeps the anchored edge fixed: the opposite corner (or edge) stays
// where the gesture started while the dragged side snaps to the clamped size.
function commitResize(g) {
  const start = g.startSelection;
  if (!start.centre) return;
  const m = metresPerDegree(start.centre.lat);
  const box = bboxFromSelection({ lat: start.centre.lat, lon: start.centre.lon, w: start.w, h: start.h });
  const hd = g.handle || '';
  const w = clampSize(selection.w);
  const h = clampSize(selection.h);
  let west = box.west;
  let east = box.east;
  let south = box.south;
  let north = box.north;
  if (hd.includes('w')) west = east - w / m.lon;
  else if (hd.includes('e')) east = west + w / m.lon;
  if (hd.includes('n')) north = south + h / m.lat;
  else if (hd.includes('s')) south = north - h / m.lat;
  selection.centre = { lat: (south + north) / 2, lon: (west + east) / 2 };
  selection.w = w;
  selection.h = h;
}

function endGesture() {
  const g = activeGesture;
  if (!g) return;
  activeGesture = null;
  if (g.kind === 'resize') {
    window.removeEventListener('pointermove', onResizeMove);
    window.removeEventListener('pointerup', onResizeEnd);
    window.removeEventListener('pointercancel', onResizeEnd);
    commitResize(g);
    selection.w = clampSize(selection.w);
    selection.h = clampSize(selection.h);
    unlockCamera();
    commitSelection();
    return;
  }
  if (g.kind === 'draw') {
    if (!g.moved) return; // a sub-threshold click on empty canvas does nothing
    selection.w = clampSize(selection.w);
    selection.h = clampSize(selection.h);
    unlockCamera();
    commitSelection();
    return;
  }
  if (g.kind === 'move') {
    if (!g.moved && g.startSelection.centre) {
      selection.centre = { lat: g.startLngLat.lat, lon: g.startLngLat.lon };
    }
    unlockCamera();
    commitSelection();
  }
}

function beginResize(handle, e) {
  if (!mapReady || !selection.centre || activeGesture) return;
  if (e.button !== 0) return; // touch contact reports button 0
  e.preventDefault();
  e.stopPropagation();
  const point = { x: e.clientX, y: e.clientY };
  const rect = map.getCanvas().getBoundingClientRect();
  const ll = map.unproject([point.x - rect.left, point.y - rect.top]);
  activeGesture = {
    kind: 'resize',
    handle,
    startPoint: point,
    startLngLat: { lat: ll.lat, lon: ll.lng },
    startSelection: cloneSelection(),
    moved: false,
    pointerId: e.pointerId,
  };
  lockCamera();
  // Capture the pointer so a release outside the window still reaches us,
  // and end on cancellation exactly like on release: a cancelled pointer must
  // never leave the gesture active (pan stays locked, later hovers keep
  // resizing).
  try { e.target.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
  window.addEventListener('pointermove', onResizeMove);
  window.addEventListener('pointerup', onResizeEnd);
  window.addEventListener('pointercancel', onResizeEnd);
}

function onResizeMove(e) {
  const g = activeGesture;
  if (!g || g.kind !== 'resize' || e.pointerId !== g.pointerId) return;
  if (typeof e.buttons === 'number' && e.buttons === 0) { onResizeEnd(e); return; }
  const rect = map.getCanvas().getBoundingClientRect();
  const ll = map.unproject([e.clientX - rect.left, e.clientY - rect.top]);
  updateGesture({ x: e.clientX, y: e.clientY }, { lat: ll.lat, lon: ll.lng });
}

function onResizeEnd(e) {
  const g = activeGesture;
  if (!g || g.kind !== 'resize' || e.pointerId !== g.pointerId) return;
  endGesture();
}

// The eight handles are created exactly once; edges first so corners are
// later in the DOM and win overlapping hit areas at small windows (UC-7).
function createHandles() {
  const order = [...HANDLES].sort((a, b) => a.length - b.length);
  for (const id of order) {
    const el = document.createElement('span');
    el.className = `handle handle--${id}`;
    el.setAttribute('aria-hidden', 'true');
    el.addEventListener('pointerdown', (e) => beginResize(id, e));
    handleMarkers[id] = new Marker({ element: el }).setLngLat(OPENING_CENTRE).addTo(map);
    el.style.display = 'none';
  }
}

function applyPreset(w, h) {
  selection.w = w;
  selection.h = h;
  commitSelection();
}

function applyCustomSize() {
  const w = widthInputEl ? Number(widthInputEl.value) : NaN;
  const h = heightInputEl ? Number(heightInputEl.value) : NaN;
  const wOk = Number.isInteger(w) && w >= MIN_SIZE_M && w <= MAX_SIZE_M;
  const hOk = Number.isInteger(h) && h >= MIN_SIZE_M && h <= MAX_SIZE_M;
  if (widthErrorEl) {
    widthErrorEl.hidden = wOk;
    if (!wOk) widthErrorEl.textContent = 'Width must be 400-4000 m.';
  }
  if (heightErrorEl) {
    heightErrorEl.hidden = hOk;
    if (!hOk) heightErrorEl.textContent = 'Height must be 400-4000 m.';
  }
  if (widthInputEl) {
    widthInputEl.setAttribute('aria-invalid', String(!wOk));
    if (!wOk) widthInputEl.setAttribute('aria-describedby', 'width-error');
  }
  if (heightInputEl) {
    heightInputEl.setAttribute('aria-invalid', String(!hOk));
    if (!hOk) heightInputEl.setAttribute('aria-describedby', 'height-error');
  }
  if (!wOk || !hOk) return; // previous size kept
  selection.w = w;
  selection.h = h;
  commitSelection();
}

function clearWindow() {
  selection.centre = null;
  selection.sourceBbox = null;
  selection.w = DEFAULT_W_M;
  selection.h = DEFAULT_H_M;
  clearUrl();
  commitSelection();
}

// --- Search: one geocode seam, serialized queue, normalized cache ---------
// Nothing here runs on keystrokes: only an explicit submit reaches the queue.
// Request starts stay at least MIN_INTERVAL_MS apart (the 1 request/second
// policy) and the cache - keyed by the normalized query, in memory plus
// sessionStorage - bypasses that gate. No failure is ever retried
// automatically; a manual retry is the only path back.

function normalizeQuery(q) {
  return q.trim().replace(/\s+/g, ' ').toLowerCase();
}

// The only place a request URL is built: proxy mode is same-origin; direct
// mode carries exactly the documented parameters, never the selection.
function geocodeUrl(query) {
  const q = encodeURIComponent(query);
  let url;
  if (GEOCODE_MODE === 'proxy') {
    url = `${GEOCODE_PROXY_URL}?q=${q}`;
  } else {
    const lang = encodeURIComponent(navigator.language || 'en');
    const email = encodeURIComponent(CONTACT_EMAIL);
    url = `${NOMINATIM_SEARCH_URL}?q=${q}&format=jsonv2&limit=8&addressdetails=0&accept-language=${lang}&email=${email}`;
  }
  return url;
}

// Untrusted text from the geocoding response: C0 controls stripped, length
// capped, always rendered later through textContent (never a DOM HTML sink).
function safeText(value, maxLength) {
  const text = value === null || value === undefined ? '' : String(value);
  return text.replace(/[\u0000-\u001F]/g, '').slice(0, maxLength);
}

// jsonv2: lat/lon are strings (the canonical centre) and boundingbox is
// [south, north, west, east]. Entries with non-finite or out-of-range values
// or an inverted bbox are skipped; the list never exceeds limit=8.
function normalizeResults(json) {
  if (!Array.isArray(json)) return [];
  const results = [];
  for (const entry of json) {
    if (!entry || typeof entry !== 'object') continue;
    const lat = Number(entry.lat);
    const lon = Number(entry.lon);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) continue;
    if (!Number.isFinite(lon) || lon < -180 || lon > 180) continue;
    const box = entry.boundingbox;
    if (!Array.isArray(box) || box.length !== 4) continue;
    const edges = box.map(Number);
    if (!edges.every((v) => Number.isFinite(v))) continue;
    const bbox = { west: edges[2], south: edges[0], east: edges[3], north: edges[1] };
    if (!(bbox.west < bbox.east) || !(bbox.south < bbox.north)) continue;
    results.push({
      displayName: safeText(entry.display_name, 200),
      type: safeText(entry.type, 64),
      klass: safeText(entry.class, 64),
      bbox,
      lat,
      lon,
    });
  }
  return results.slice(0, MAX_RESULTS);
}

// THE seam (LOC-03): both modes normalize on receipt to the same contract.
// A 429 is a rate limit, every other failure is a network failure; this
// function never repeats a request.
async function geocode(query) {
  const url = geocodeUrl(query);
  // A stalled connection must not leave the search UI in flight forever:
  // abort after the timeout and map it to the network failure kind (manual
  // retry is the only path back, as for any other network failure).
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GEOCODE_TIMEOUT_MS);
  let res;
  try {
    res = await fetch(url, { signal: controller.signal });
  } catch {
    return { ok: false, kind: 'network', status: 0 };
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 429) return { ok: false, kind: 'rate-limit', status: 429 };
  if (!res.ok) return { ok: false, kind: 'network', status: res.status };
  try {
    const json = await res.json();
    return { ok: true, results: normalizeResults(json) };
  } catch {
    return { ok: false, kind: 'network', status: res.status };
  }
}

// Session cache with no expiry: memory first, sessionStorage second (storage
// may be unavailable in private contexts - the memory map still holds).
const memoryCache = new Map();

function readCache(key) {
  if (memoryCache.has(key)) return memoryCache.get(key);
  try {
    const raw = sessionStorage.getItem(CACHE_PREFIX + key);
    if (raw === null) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    memoryCache.set(key, parsed);
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(key, results) {
  memoryCache.set(key, results);
  try {
    sessionStorage.setItem(CACHE_PREFIX + key, JSON.stringify(results));
  } catch {
    // storage unavailable: the memory cache still deduplicates this session
  }
}

let lastRequestAt = 0;

function setSearchStatus(text) {
  if (searchStatusEl) searchStatusEl.textContent = text;
}

// Serialized queue: cache hits return immediately; a fresh request waits out
// the remaining part of the 1100 ms window before its start timestamp is
// taken. bypassCache is the manual-retry path only.
async function fetchSerialized(query, bypassCache) {
  const key = normalizeQuery(query);
  if (!bypassCache) {
    const cached = readCache(key);
    if (cached !== null) return { ok: true, results: cached };
  }
  const waitMs = Math.max(0, lastRequestAt + MIN_INTERVAL_MS - Date.now());
  if (waitMs > 0) {
    setSearchStatus('Waiting for the 1 request/second limit…');
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
  lastRequestAt = Date.now();
  const outcome = await geocode(query);
  if (outcome.ok) writeCache(key, outcome.results);
  return outcome;
}

// --- Search UI: explicit submit, states, result rows ----------------------
// The form submit (button or Enter in the input) is the only trigger; no
// keystroke listener exists. One request in flight at a time.
let inFlight = false;
let cooldownTimer = null;

function hideSearchError() {
  if (searchErrorEl) searchErrorEl.hidden = true;
}

// Rebuilt from the copy constant so the retry button survives (it is
// re-appended, never re-created).
function showSearchError() {
  if (!searchErrorEl) return;
  searchErrorEl.textContent = SEARCH_ERROR_TEXT + ' ';
  if (searchRetryEl) searchErrorEl.appendChild(searchRetryEl);
  searchErrorEl.hidden = false;
}

// 429: visible 1 s countdown for the cooldown window; Submit stays disabled
// until it ends and nothing is re-requested automatically.
function startRateLimitCooldown() {
  if (cooldownTimer) clearInterval(cooldownTimer);
  let remaining = Math.ceil(RATE_LIMIT_COOLDOWN_MS / 1000);
  const render = () => {
    if (remaining > 0) {
      setSearchStatus(`Rate limited by Nominatim. Try again in ${remaining} s.`);
      if (searchSubmitEl) searchSubmitEl.disabled = true;
      remaining -= 1;
      return;
    }
    clearInterval(cooldownTimer);
    cooldownTimer = null;
    if (searchSubmitEl) searchSubmitEl.disabled = false;
    setSearchStatus('');
  };
  render();
  cooldownTimer = setInterval(render, 1000);
}

function clearResults() {
  if (!resultsEl) return;
  while (resultsEl.firstChild) resultsEl.removeChild(resultsEl.firstChild);
}

function resultRows() {
  if (!resultsEl) return [];
  return Array.from(resultsEl.querySelectorAll('button.result'));
}

function markChosenResult(rowEl) {
  for (const row of resultRows()) {
    const chosen = row === rowEl;
    row.setAttribute('aria-current', chosen ? 'true' : 'false');
    row.classList.toggle('result--chosen', chosen);
  }
}

// Roving tabindex: rows are native buttons; arrows move focus without
// wrapping past the ends, Enter/Space activate natively.
function onResultKeydown(event, index) {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  const rows = resultRows();
  const next = index + (event.key === 'ArrowDown' ? 1 : -1);
  if (next < 0 || next >= rows.length) return;
  event.preventDefault();
  rows.forEach((row, i) => { row.tabIndex = i === next ? 0 : -1; });
  rows[next].focus();
}

function appendResultRow(result, index) {
  if (!resultsEl) return;
  const item = document.createElement('li');
  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'result';
  row.tabIndex = index === 0 ? 0 : -1;
  const name = document.createElement('span');
  name.className = 'result-name';
  name.textContent = result.displayName;
  const caption = document.createElement('span');
  caption.className = 'result-caption';
  caption.textContent = `${result.type} · ${result.klass}`;
  row.appendChild(name);
  row.appendChild(caption);
  row.addEventListener('click', () => selectResult(result, row));
  row.addEventListener('keydown', (event) => onResultKeydown(event, index));
  item.appendChild(row);
  resultsEl.appendChild(item);
}

function handleOutcome(outcome) {
  if (!outcome.ok) {
    if (outcome.kind === 'rate-limit') {
      startRateLimitCooldown();
    } else {
      setSearchStatus('');
      showSearchError(); // the previous list is kept
    }
    return;
  }
  const results = outcome.results;
  clearResults();
  if (results.length === 0) {
    setSearchStatus('No places found. Try a more specific name or a nearby landmark.');
    return;
  }
  setSearchStatus(results.length === 1 ? '1 result' : `${results.length} results`);
  results.forEach((result, index) => appendResultRow(result, index));
}

// bypassCache is the manual-retry path only: as a call argument it can never
// leak into a later unrelated search (a Retry during the cooldown is dropped
// with the early return).
async function runSearch(bypassCache = false) {
  if (inFlight || cooldownTimer) return;
  const raw = searchInputEl ? searchInputEl.value : '';
  if (!normalizeQuery(raw)) return; // no request for an empty query
  inFlight = true;
  if (searchSubmitEl) {
    searchSubmitEl.disabled = true;
    searchSubmitEl.textContent = 'Searching…';
  }
  hideSearchError();
  const outcome = await fetchSerialized(raw, bypassCache);
  inFlight = false;
  if (searchSubmitEl) {
    searchSubmitEl.disabled = false;
    searchSubmitEl.textContent = 'Search';
  }
  handleOutcome(outcome);
}

// Result click (or Enter/Space on the focused row): the selection centre
// becomes the result POINT and the W x H window is kept. The bbox is only
// ever a camera target - the world extent is never derived from it.
function selectResult(result, rowEl) {
  selection.centre = { lat: result.lat, lon: result.lon };
  selection.sourceBbox = result.bbox;
  commitSelection();
  markChosenResult(rowEl);
  if (!map) return;
  const box = result.bbox;
  if (box && [box.west, box.south, box.east, box.north].every((v) => Number.isFinite(v))) {
    map.fitBounds([[box.west, box.south], [box.east, box.north]], { padding: 48, maxZoom: 16, duration: 0 });
  } else {
    map.jumpTo({ center: [result.lon, result.lat], duration: 0 });
  }
}

// Raw lat/lon entry runs the same commit pipeline as a result click; the
// inputs are mirrored from the committed selection at 6 dp (syncInputs).
function applyCoords() {
  // Number('') is 0: reject empty/whitespace fields explicitly instead of
  // silently selecting (0, 0) (the initial state of both inputs).
  const rawLat = latInputEl ? latInputEl.value.trim() : '';
  const rawLon = lonInputEl ? lonInputEl.value.trim() : '';
  const lat = rawLat === '' ? NaN : Number(rawLat);
  const lon = rawLon === '' ? NaN : Number(rawLon);
  const latOk = Number.isFinite(lat) && lat >= -90 && lat <= 90;
  const lonOk = Number.isFinite(lon) && lon >= -180 && lon <= 180;
  if (latErrorEl) {
    latErrorEl.hidden = latOk;
    if (!latOk) latErrorEl.textContent = LAT_ERROR_TEXT;
  }
  if (lonErrorEl) {
    lonErrorEl.hidden = lonOk;
    if (!lonOk) lonErrorEl.textContent = LON_ERROR_TEXT;
  }
  if (latInputEl) latInputEl.setAttribute('aria-invalid', String(!latOk));
  if (lonInputEl) lonInputEl.setAttribute('aria-invalid', String(!lonOk));
  if (!latOk || !lonOk) return; // previous selection kept
  selection.centre = { lat, lon };
  selection.sourceBbox = null;
  commitSelection();
  if (map) map.jumpTo({ center: [lon, lat], duration: 0 });
}

// Panel wiring is map-independent: listeners, the URL restore and the ODbL
// attribution must run even when WebGL2 is unavailable or the Map fails to
// construct, so every control stays usable in the error-card state (UC-14).
function wirePanel() {
  if (preset800El) preset800El.addEventListener('click', () => applyPreset(800, 800));
  if (preset2400El) preset2400El.addEventListener('click', () => applyPreset(2400, 2000));
  if (sizeApplyEl) sizeApplyEl.addEventListener('click', applyCustomSize);
  if (clearWindowEl) clearWindowEl.addEventListener('click', clearWindow);
  // Search wiring: the form submit is the single trigger (button + Enter);
  // Retry is the only bypass of the cache, and it is manual.
  if (searchFormEl) {
    searchFormEl.addEventListener('submit', (event) => {
      event.preventDefault();
      runSearch();
    });
  }
  if (searchRetryEl) {
    searchRetryEl.addEventListener('click', () => runSearch(true));
  }
  if (coordsApplyEl) coordsApplyEl.addEventListener('click', applyCoords);
}

async function main() {
  // Attribution must work even when the map fails to construct (IN-01).
  const odblLink = document.getElementById('odbl-link');
  if (odblLink) {
    odblLink.href = COPYRIGHT_URL;
    odblLink.rel = 'noopener noreferrer';
  }

  // URL state is restored before the map exists; a valid lat+lon pair is
  // applied to the camera after load (fitBounds below) instead of the
  // opening camera.
  const restoredCentre = loadFromUrl();
  wirePanel();
  // First paint mirrors the restored state before any map work (WR-07).
  syncPanel();

  // WebGL2 gate: never construct a Map when WebGL2 is unavailable. The panel
  // is already wired above, so search/coordinate/size controls stay usable.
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
  map.keyboard.disableRotation();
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

  createHandles();

  // Pointer gestures: mouse and touch funnel into the same begin/update/end
  // functions; button 0 only, first touch point only. Pan is disabled for
  // the duration of a gesture and re-enabled on release.
  map.getCanvas().style.cursor = 'crosshair';
  map.on('mousedown', (e) => {
    if (e.originalEvent && typeof e.originalEvent.button === 'number' && e.originalEvent.button !== 0) return;
    beginGesture(containerPoint(e), lngLatOf(e));
  });
  map.on('mousemove', (e) => {
    const point = containerPoint(e);
    if (activeGesture) {
      updateGesture(point, lngLatOf(e));
      return;
    }
    map.getCanvas().style.cursor = pointInSelection(point) ? 'move' : 'crosshair';
  });
  map.on('mouseup', () => endGesture());
  map.on('touchstart', (e) => beginGesture(containerPoint(e), lngLatOf(e)));
  map.on('touchmove', (e) => {
    if (!activeGesture) return;
    if (typeof e.preventDefault === 'function') e.preventDefault();
    updateGesture(containerPoint(e), lngLatOf(e));
  });
  map.on('touchend', () => endGesture());
  map.on('touchcancel', () => endGesture());
  // A release outside the canvas must still end the gesture.
  window.addEventListener('mouseup', () => {
    if (activeGesture && activeGesture.kind !== 'resize') endGesture();
  });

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
    // A slow-but-successful load must clear the watchdog card (IN-06).
    if (mapErrorEl) mapErrorEl.hidden = true;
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
