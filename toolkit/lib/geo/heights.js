// Shared height resolver (Phase 14, GEO-03): the single resolver every
// building height flows through. Total function — junk tags are quarantined
// and counted, never thrown and never silently coerced. Pure CJS, zero
// imports. DEFAULT_HEIGHT_M / CLAMP / LEVELS_FACTOR_M below are the ONLY
// default/clamp literals anywhere in the new geo code. Census-locked by
// plan 14-04: .planning/phases/14-bake-spikes-pinned-extract-shared-geo-module/14-height-census.json
// recorded from pin 2026-12-06T095124Z__pbf on 2026-12-06 — the constants
// below equal that census's lockedDefaultM / lockedClamp / levelsFactorM.
//
// One bucket mapping is used verbatim by the bake counts, the 14-04 census,
// and the 14-05 sum assertion:
//   tile path (render_height key present):
//     finite render_height > 5          -> tileCertain        (source tile)
//     finite render_height < 5 and > 0  -> tileCertain        (source tile;
//       a sub-5 value such as ceil(1 level x 3.66) = 4 cannot be the
//       upstream 5 m default, so it is certainly tagged)
//     finite render_height == 5         -> tileSuspectDefault5m (source tile,
//       suspectDefault true — 5 is also the upstream default, ambiguous)
//     missing/non-finite/non-numeric/
//       non-positive                      -> default            (source default,
//       quarantined true)
//   raw path (no render_height key):
//     valid height parse                -> measured  (source height)
//     valid building:levels/levels      -> levels    (source levels)
//     else                              -> default   (source default)
//   quarantined and clamped are overlay counters, never buckets.
//   Bucket sum identity: tileCertain + tileSuspectDefault5m + measured +
//   levels + default = buildings (measured/levels are zero on the tile
//   path; tileCertain/tileSuspectDefault5m are zero on the raw path).

const LEVELS_FACTOR_M = 3.66;
const DEFAULT_HEIGHT_M = 5;
// Frozen so no importer can rewrite the locked clamp for every consumer.
const CLAMP = Object.freeze([3, 300]);

function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

// Strict positive-number parse for raw height text: trims, strips a trailing
// "m" suffix ("18 m" -> 18). Ranges ("10-15") and non-numeric text are junk.
function parseHeightValue(v) {
  if (isFiniteNumber(v)) return v > 0 ? v : null;
  if (typeof v === 'string') {
    let s = v.trim();
    if (/m$/i.test(s)) s = s.replace(/m$/i, '').trim();
    if (!/^[+]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) return null;
    const n = Number(s);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  return null;
}

// Positive-integer parse for levels (number 4, or string "4"). "yes" and
// 1.5 are junk.
function parseLevelsValue(v) {
  if (typeof v === 'number') return Number.isInteger(v) && v > 0 ? v : null;
  if (typeof v === 'string') {
    const s = v.trim();
    if (!/^\d+$/.test(s)) return null;
    const n = Number(s);
    return Number.isInteger(n) && n > 0 ? n : null;
  }
  return null;
}

function resolveMinHeight(props) {
  const v = props ? props.render_min_height : undefined;
  return isFiniteNumber(v) && v >= 0 ? v : 0;
}

function clampHeight(h) {
  if (h < CLAMP[0]) return { value: CLAMP[0], clamped: true };
  if (h > CLAMP[1]) return { value: CLAMP[1], clamped: true };
  return { value: h, clamped: false };
}

function resolveHeight(props) {
  const p = props && typeof props === 'object' ? props : {};
  const renderMin = resolveMinHeight(p);
  let renderHeight;
  let heightSource;
  let bucket;
  let quarantined = false;
  let suspectDefault = false;

  if ('render_height' in p) {
    // Tile path: read render_height by named key only, never merged.
    const v = p.render_height;
    if (isFiniteNumber(v) && v > 0) {
      renderHeight = v;
      heightSource = 'tile';
      if (v === DEFAULT_HEIGHT_M) {
        bucket = 'tileSuspectDefault5m';
        suspectDefault = true;
      } else {
        bucket = 'tileCertain';
      }
    } else {
      renderHeight = DEFAULT_HEIGHT_M;
      heightSource = 'default';
      bucket = 'default';
      quarantined = true;
    }
  } else {
    // Raw path: height -> building:levels/levels -> default.
    let rawHeight = null;
    if ('height' in p) {
      rawHeight = parseHeightValue(p.height);
      if (rawHeight === null) quarantined = true;
    }
    if (rawHeight !== null) {
      renderHeight = rawHeight;
      heightSource = 'height';
      bucket = 'measured';
    } else {
      const levelsKey = 'building:levels' in p ? 'building:levels' : ('levels' in p ? 'levels' : null);
      const levels = levelsKey ? parseLevelsValue(p[levelsKey]) : null;
      if (levels !== null) {
        renderHeight = levels * LEVELS_FACTOR_M;
        heightSource = 'levels';
        bucket = 'levels';
      } else {
        renderHeight = DEFAULT_HEIGHT_M;
        heightSource = 'default';
        bucket = 'default';
        quarantined = true;
      }
    }
  }

  const clampedResult = clampHeight(renderHeight);
  // render_min_height is clamped into [0, render_height]: a corrupt min
  // above the resolved height (or non-finite/negative junk) quarantines
  // instead of shipping an inverted extrusion range.
  let renderMinHeight = renderMin;
  if ('render_min_height' in p) {
    const rawMin = p.render_min_height;
    if (!isFiniteNumber(rawMin) || rawMin < 0) {
      renderMinHeight = 0;
      quarantined = true;
    } else if (rawMin > clampedResult.value) {
      renderMinHeight = clampedResult.value;
      quarantined = true;
    }
  }
  return {
    render_height: clampedResult.value,
    render_min_height: renderMinHeight,
    height_source: heightSource,
    bucket,
    quarantined,
    suspectDefault,
    clamped: clampedResult.clamped,
  };
}

module.exports = { resolveHeight, DEFAULT_HEIGHT_M, CLAMP, LEVELS_FACTOR_M };
