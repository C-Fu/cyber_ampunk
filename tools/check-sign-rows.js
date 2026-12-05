// Sign-row gate (Phase 13, DENSITY-01): static proof over every signs[] and
// screens[] row of the committed Ampang map — mount pinning, facade rule (via
// the generator's sign-meta.json), tier hierarchy in anchored 40 m windows,
// tone-band discipline, variant adjacency, big-board spacing, and the engine's
// per-instance seed classes (ev(index + 300000), replicated from the bundle).
//
// Window definition (reconciled with the 450-520 count cap over 16.5 km of
// width>=12 road): windows are anchored at each sign ([along-20, along+20] on
// the same road, both sides combined) — the plan's cluster density model.
// Every sign-bearing anchored window must hold tier4>=3 and (tier2>=1 or
// tier3>=3); windows using the tier-3 fallback are counted and reported.
//
//   node tools/check-sign-rows.js [--deterministic]
//   node tools/check-sign-rows.js --self-check
// Exit 0 iff PASS. Last stdout line is the verdict JSON.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const process = require('node:process');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const MAP_PATH = path.join(ROOT, 'mods', 'ampang', 'overlay', 'maps', 'ampang', 'map.json');
const META_PATH = path.join(ROOT, 'mods', 'ampang', 'overlay', 'maps', 'ampang', 'sign-meta.json');
const KIT_PATH = path.join(ROOT, 'mods', 'ampang', 'overlay', 'models', 'game', 'city', 'kit.json');

// The bundle's own per-instance seed hash (deobfuscated/index.js, ev above Dd):
//   function ev(r){let e=Math.imul(r^-1640531527,2246822507);e^=e>>>13;
//   e=Math.imul(e,3266489909);e^=e>>>16;return (e>>>0)/4294967296;}
function ev(r) {
  let e = Math.imul(r ^ -1640531527, 2246822507);
  e ^= e >>> 13;
  e = Math.imul(e, 3266489909);
  e ^= e >>> 16;
  return (e >>> 0) / 4294967296;
}
const fract = (v) => v - Math.floor(v);
// Engine emissive classes for a signs row (seedOffset 300000, kit material Mj):
// lit = fract(s*13.7) > 0.06 (dead-neon gate), steady = fract(s*29.3) <= 0.9
// (else the kind>=5 strobe), not dim = fract(s*5.9)*0.6+0.55 >= 0.7.
function engineClass(index) {
  const s = ev(index + 300000);
  return {
    lit: fract(s * 13.7) > 0.06,
    steady: fract(s * 29.3) <= 0.9,
    notDim: fract(s * 5.9) * 0.6 + 0.55 >= 0.7,
  };
}
const isGoodIndex = (i) => { const c = engineClass(i); return c.lit && c.steady && c.notDim; };

// Tier/band tables (mirror of the generator's SIGN_TIERS / SIGN_BAND; sign_14 is
// in neither tier and is never emitted).
const TIER2 = new Set([8, 15]);
const TIER3 = new Set([0, 1, 2, 3, 5, 6, 10, 11, 13, 18, 19, 20, 21, 22]);
const TIER4 = new Set([4, 7, 9, 12, 16, 17]);
const BAND = new Map();
for (const i of [0, 3, 5, 10, 18, 22]) BAND.set(i, 'cyan');
for (const i of [1, 6, 8, 11, 12, 13, 15, 16, 19, 21]) BAND.set(i, 'pink');
for (const i of [4, 9]) BAND.set(i, 'amber');
for (const i of [2, 7, 17, 20]) BAND.set(i, 'green'); // sign_20 glow [0.268,1,0.229] is green; plan band list omitted it
const tierOf = (v) => (TIER2.has(v) ? 2 : TIER3.has(v) ? 3 : TIER4.has(v) ? 4 : 0);

function distToSegment(px, pz, x0, z0, x1, z1) {
  const dx = x1 - x0, dz = z1 - z0;
  const l2 = dx * dx + dz * dz;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - x0) * dx + (pz - z0) * dz) / l2));
  return { d: Math.hypot(px - (x0 + t * dx), pz - (z0 + t * dz)), along: t * Math.hypot(dx, dz) };
}

function checkMap(map, kit, meta) {
  const errors = [];
  const rows = [];
  const signs = map.signs || [];
  const markers = {};
  // ev pinned self-test (Saloma idx 3 at seedOffset 400000 = 0.84187 per RESEARCH §1.2).
  markers.evSelfTest = Math.abs(ev(400003) - 0.84187) <= 1e-5;
  if (!markers.evSelfTest) errors.push(`ev self-test failed: ev(400003)=${ev(400003)} expected 0.84187`);
  markers.rowsOk = signs.length % 6 === 0;
  if (!markers.rowsOk) errors.push(`signs stride: length ${signs.length} is not a multiple of 6`);
  const n = Math.floor(signs.length / 6);
  const kitSigns = kit.signs || [];
  let rowsBad = 0;
  for (let i = 0; i < n; i++) {
    const [idx, x, yOff, z, rotY, scale] = signs.slice(i * 6, i * 6 + 6);
    rows.push({ i, idx, x, yOff, z, rotY, scale });
    const s = kitSigns[idx];
    const bad = [];
    if (!Number.isInteger(idx) || idx < 0 || idx >= kitSigns.length) bad.push(`variant ${idx} out of range`);
    if (!(rotY >= 0 && rotY < Math.PI * 2)) bad.push(`rotY ${rotY} outside [0, 2pi)`);
    if (!(scale >= 0.7 && scale <= 1.3)) bad.push(`scale ${scale} outside [0.7, 1.3]`);
    if (s) {
      if (Math.abs(yOff - s.mount) > 1.5 + 1e-9) bad.push(`mount drift: yOff ${yOff} vs mount ${s.mount} (>${1.5}m)`);
      if (yOff - (s.height * scale) / 2 < 0.5 - 1e-9) bad.push(`base below ground: yOff ${yOff} height ${s.height} scale ${scale}`);
    }
    if (bad.length) { rowsBad++; if (errors.length < 60) errors.push(`row ${i} (sign_${String(idx).padStart(2, '0')}): ${bad.join('; ')}`); }
  }
  markers.rowsOk = markers.rowsOk && rowsBad === 0;

  markers.count = n >= 450 && n <= 520;
  if (!markers.count) errors.push(`sign count ${n} outside 450-520`);

  // Meta alignment (meta rows follow final index order). The facade RULE
  // itself is validated below against facades recomputed from map.json
  // buildings — never against meta's own facadeHeight (WR-04 circularity).
  markers.metaAligned = true;
  markers.facade = true;
  if (!meta || !Array.isArray(meta.rows) || meta.rows.length !== n) {
    markers.metaAligned = false;
    errors.push(`meta missing/misaligned: sign-meta.json rows ${meta && meta.rows && meta.rows.length} vs signs ${n}`);
  } else {
    for (const r of rows) {
      const m = meta.rows[r.i];
      if (!m || Math.abs(m.x - r.x) > 0.01 || Math.abs(m.z - r.z) > 0.01) {
        markers.metaAligned = false;
        if (errors.length < 80) errors.push(`meta mismatch at row ${r.i}: map (${r.x},${r.z}) vs meta (${m && m.x},${m && m.z})`);
      }
    }
  }

  // Buildings from map.json (stride 5) × kit dims (scaled half-extents).
  const kitBuildings = kit.buildings || [];
  const placed = [];
  for (let i = 0; i < (map.buildings || []).length / 5; i++) {
    const bIdx = map.buildings[i * 5];
    const bk = kitBuildings[bIdx];
    if (!bk) continue;
    const sc = map.buildings[i * 5 + 4];
    placed.push({
      x: map.buildings[i * 5 + 1], z: map.buildings[i * 5 + 2], rotY: map.buildings[i * 5 + 3],
      hw: (bk.width * sc) / 2, hd: (bk.depth * sc) / 2, h: bk.height * sc,
    });
  }
  const localOf = (b, px, pz) => {
    const dx = px - b.x, dz = pz - b.z;
    const cr = Math.cos(b.rotY), sr = Math.sin(b.rotY);
    return [dx * cr - dz * sr, dx * sr + dz * cr];
  };
  // WR-04: no sign may sit inside a building footprint (buried emission).
  markers.insideFootprint = true;
  let insideCount = 0;
  for (const r of rows) {
    for (const b of placed) {
      if (!b.hw || !b.hd) continue;
      const [lx, lz] = localOf(b, r.x, r.z);
      if (Math.abs(lx) <= b.hw && Math.abs(lz) <= b.hd) {
        insideCount++;
        markers.insideFootprint = false;
        if (errors.length < 80) errors.push(`sign row ${r.i} inside a building footprint at (${r.x},${r.z})`);
        break;
      }
    }
  }

  // Road assignment: the generator's meta road when the sign is verifiably
  // within 30m of it (junction corners make pure nearest-segment assignment a
  // coin flip: a ring sign 11.5m from a connector vs 11.7m from its own ring
  // segment), else the nearest width>=12 segment within 30m. The distance
  // sanity bound is re-verified here either way.
  const roads = (map.roads || []).map((road, ri) => ({ ri, road, width: road.width }));
  const wideRoads = roads.filter((r) => r.width >= 12);
  const segOf = (road) => {
    const pts = [];
    for (let k = 0; k < road.points.length - 1; k++) pts.push([road.points[k], road.points[k + 1]]);
    return pts;
  };
  const measureOn = (r, ri) => {
    const road = (map.roads || [])[ri];
    if (!road) return null;
    let best = null;
    for (const [[x0, z0], [x1, z1]] of segOf(road)) {
      const { d, along } = distToSegment(r.x, r.z, x0, z0, x1, z1);
      if (!best || d < best.d) best = { d, along, road: ri, side: Math.sign((x1 - x0) * (r.z - z0) - (z1 - z0) * (r.x - x0)) || 1 };
    }
    return best;
  };
  for (const r of rows) {
    let best = null;
    const m = meta && Array.isArray(meta.rows) ? meta.rows[r.i] : null;
    if (m && typeof m.road === 'number') {
      const on = measureOn(r, m.road);
      if (on && on.d <= 30) best = on;
    }
    if (!best) {
      for (const { ri } of wideRoads) {
        const cand = measureOn(r, ri);
        if (cand && (!best || cand.d < best.d)) best = cand;
      }
      if (best && best.d > 30) best = null;
    }
    r.assign = best;
  }

  // WR-04 facade rule, INDEPENDENT of sign-meta.json: for each sign the
  // facade is recomputed from map.json buildings — nearest same-side
  // building by RECTANGLE-edge distance <= 30m on the sign's assigned road
  // segment. Building-class signs (meta facadeSource 'building', or legacy
  // meta with facadeHeight != 21) must agree with the recomputed height and
  // satisfy the 0.35/top rule against it. Fallback-class signs
  // (free-standing: plaza/ring roads have no buildings by design, or the
  // real facade was too low for any variant) are checked against the 21m
  // pole nominal and COUNTED in stats — never silently self-certified.
  let fallbackSigns = 0, buildingFacadeSigns = 0, fallbackNearBuilding = 0;
  if (meta && Array.isArray(meta.rows) && meta.rows.length === n) {
    for (const r of rows) {
      const m = meta.rows[r.i];
      const s = kitSigns[r.idx];
      if (!s || !r.assign) { markers.facade = false; continue; }
      const road = (map.roads || [])[r.assign.road];
      // nearest same-side building by edge distance on the assigned segment
      let best = null;
      for (const b of placed) {
        const [x0, z0] = road.points[0];
        // side of building centre vs the SEGMENT line (any segment of the road)
        let bSide = null;
        for (let k = 0; k < road.points.length - 1; k++) {
          const [ax, az] = road.points[k], [bx2, bz2] = road.points[k + 1];
          const sd = Math.sign((bx2 - ax) * (b.z - az) - (bz2 - az) * (b.x - ax)) || 1;
          if (bSide === null) bSide = sd;
        }
        void x0; void z0;
        if (bSide !== r.assign.side) continue;
        const [lx, lz] = localOf(b, r.x, r.z);
        const dEdge = Math.hypot(Math.max(Math.abs(lx) - b.hw, 0), Math.max(Math.abs(lz) - b.hd, 0));
        if (dEdge <= 30 && (!best || dEdge < best.d)) best = { d: dEdge, h: b.h };
      }
      const isFallbackMeta = m.facadeSource ? m.facadeSource === 'fallback21' : Math.abs(m.facadeHeight - 21) < 0.01;
      const h = s.height * r.scale;
      if (!isFallbackMeta) {
        buildingFacadeSigns++;
        if (!best) {
          markers.facade = false;
          if (errors.length < 80) errors.push(`facade row ${r.i}: meta claims building facade ${m.facadeHeight}m but no same-side building within 30m (edge distance) on road ${r.assign.road}`);
          continue;
        }
        if (Math.abs(best.h - m.facadeHeight) > 0.05) {
          markers.facade = false;
          if (errors.length < 80) errors.push(`facade row ${r.i}: meta facadeHeight ${m.facadeHeight} != recomputed building height ${best.h.toFixed(2)} (edge d=${best.d.toFixed(1)}m)`);
          continue;
        }
        if (h > 0.35 * best.h + 1e-9 || r.yOff + h / 2 > best.h + 1e-9) {
          markers.facade = false;
          if (errors.length < 80) errors.push(`facade overflow row ${r.i}: height*scale ${h.toFixed(2)} vs 0.35*recomputed facade ${best.h.toFixed(2)} (top ${r.yOff + h / 2})`);
        }
      } else {
        fallbackSigns++;
        if (best) fallbackNearBuilding++;
        if (Math.abs(m.facadeHeight - 21) > 0.01) {
          markers.facade = false;
          if (errors.length < 80) errors.push(`facade row ${r.i}: fallback-class meta facadeHeight ${m.facadeHeight} != 21 pole nominal`);
          continue;
        }
        if (h > 0.35 * 21 + 1e-9 || r.yOff + h / 2 > 21 + 1e-9) {
          markers.facade = false;
          if (errors.length < 80) errors.push(`facade overflow row ${r.i}: height*scale ${h.toFixed(2)} vs 0.35*21 pole nominal (top ${r.yOff + h / 2})`);
        }
      }
    }
  } else {
    markers.facade = false;
  }

  // The KLCC ring boulevard is one continuous loop: merge its four segments
  // into a single virtual road with cumulative along-distance (windows then
  // wrap around corners instead of truncating at segment tails).
  const RING_PTS = [[-120, -620], [120, -620], [120, -380], [-120, -380]];
  const isRingPt = (x, z) => RING_PTS.some(([px, pz]) => Math.abs(px - x) < 0.01 && Math.abs(pz - z) < 0.01);
  const ringSegs = [];
  (map.roads || []).forEach((road, ri) => {
    const [a, b] = road.points;
    if (isRingPt(a[0], a[1]) && isRingPt(b[0], b[1])) {
      ringSegs.push({ ri, len: Math.hypot(b[0] - a[0], b[1] - a[1]) });
    }
  });
  let ringPerimeter = 0;
  const ringOffset = new Map();
  for (const s of ringSegs) { ringOffset.set(s.ri, ringPerimeter); ringPerimeter += s.len; }
  const alongDiff = (roadKey, a, b) => {
    const d = Math.abs(a - b);
    return roadKey === 'ring' && ringPerimeter > 0 ? Math.min(d, ringPerimeter - d) : d;
  };
  if (ringSegs.length === 4) {
    for (const r of rows) {
      if (r.assign && ringOffset.has(r.assign.road)) {
        r.assign = { ...r.assign, road: 'ring', along: r.assign.along + ringOffset.get(r.assign.road) };
      }
    }
  }
  const assigned = rows.filter((r) => r.assign);
  const byRoad = new Map();
  for (const r of assigned) {
    if (!byRoad.has(r.assign.road)) byRoad.set(r.assign.road, []);
    byRoad.get(r.assign.road).push(r);
  }

  // Anchored 40m windows: tier minimums.
  markers.windows = true;
  let fallbackWindows = 0;
  const tierMix = { tier2: 0, tier3: 0, tier4: 0, other: 0 };
  for (const r of rows) { const t = tierOf(r.idx); tierMix[t ? `tier${t}` : 'other']++; }
  for (const [ri, list] of byRoad) {
    for (const anchor of list) {
      const win = list.filter((r) => alongDiff(ri, r.assign.along, anchor.assign.along) <= 20);
      const c2 = win.filter((r) => tierOf(r.idx) === 2).length;
      const c3 = win.filter((r) => tierOf(r.idx) === 3).length;
      const c4 = win.filter((r) => tierOf(r.idx) === 4).length;
      if (c2 >= 1) { /* tier-2 anchored */ } else if (c3 >= 3) fallbackWindows++;
      if (!(c2 >= 1 || c3 >= 3) || c4 < 3) {
        markers.windows = false;
        if (errors.length < 80) errors.push(`window tier minimum failed at road ${ri} along ${anchor.assign.along.toFixed(1)} (row ${anchor.i}): tier2=${c2} tier3=${c3} tier4=${c4}`);
        break;
      }
    }
    if (!markers.windows) break;
  }

  // Tone bands: anchored 80m windows, no band >55%.
  markers.hue = true;
  for (const [ri, list] of byRoad) {
    for (const anchor of list) {
      const win = list.filter((r) => alongDiff(ri, r.assign.along, anchor.assign.along) <= 40);
      const counts = {};
      for (const r of win) { const b = BAND.get(r.idx); if (b) counts[b] = (counts[b] || 0) + 1; }
      for (const [b, c] of Object.entries(counts)) {
        if (c > Math.floor(win.length * 0.55)) {
          markers.hue = false;
          if (errors.length < 80) errors.push(`tone band ${b} ${c}/${win.length} exceeds 55% at road ${ri} along ${anchor.assign.along.toFixed(1)}`);
          break;
        }
      }
      if (!markers.hue) break;
    }
    if (!markers.hue) break;
  }

  // Adjacency: at most 2 identical variants within 24m (euclidean, all signs).
  markers.adjacency = true;
  for (let a = 0; a < rows.length && markers.adjacency; a++) {
    let same = 0;
    for (let b = a; b < rows.length; b++) {
      if (rows[b].idx !== rows[a].idx) continue;
      if (Math.hypot(rows[b].x - rows[a].x, rows[b].z - rows[a].z) <= 24) same++;
    }
    if (same > 2) {
      markers.adjacency = false;
      errors.push(`adjacency: variant sign_${String(rows[a].idx).padStart(2, '0')} appears ${same}x within 24m of row ${a}`);
    }
  }

  // Big boards: at most 1 of each Tier-2 variant per 200m per road+side.
  markers.bigBoardSpacing = true;
  for (const [ri, list] of byRoad) {
    for (const side of [-1, 1]) {
      for (const v of TIER2) {
        const hits = list.filter((r) => r.idx === v && r.assign.side === side).sort((x, y) => x.assign.along - y.assign.along);
        for (let k = 1; k < hits.length; k++) {
          if (hits[k].assign.along - hits[k - 1].assign.along < 200) {
            markers.bigBoardSpacing = false;
            errors.push(`big board spacing: sign_${String(v).padStart(2, '0')} repeats within 200m on road ${ri} side ${side}`);
          }
        }
      }
    }
  }

  // Lit indices: every Tier-2/Tier-3 row on a lit, steady, not-dim index.
  markers.litIndices = true;
  for (const r of rows) {
    if ((tierOf(r.idx) === 2 || tierOf(r.idx) === 3) && !isGoodIndex(r.i)) {
      markers.litIndices = false;
      const c = engineClass(r.i);
      if (errors.length < 80) errors.push(`dead/strobe/dim index ${r.i} carries tier-${tierOf(r.idx)} sign_${String(r.idx).padStart(2, '0')} (lit=${c.lit} steady=${c.steady} notDim=${c.notDim})`);
    }
  }

  // Screens: 12 real billboards.
  markers.screens = true;
  const screens = map.screens || [];
  if (screens.length !== 12 * 7) { markers.screens = false; errors.push(`screens count: ${screens.length / 7} rows, expected 12`); }
  for (let i = 0; i < screens.length / 7; i++) {
    const [shape, , , , rotY, width, height] = screens.slice(i * 7, i * 7 + 7);
    if (!(shape === 0 || shape === 1)) { markers.screens = false; errors.push(`screen ${i}: shape ${shape}`); }
    if (!(width >= 4 && width <= 8)) { markers.screens = false; errors.push(`screen ${i}: width ${width} outside 4-8 (sliver?)`); }
    if (!(height >= 5 && height <= 11)) { markers.screens = false; errors.push(`screen ${i}: height ${height} outside 5-11`); }
    if (!(rotY >= -Math.PI && rotY <= Math.PI)) { markers.screens = false; errors.push(`screen ${i}: rotY ${rotY} outside [-pi, pi]`); }
  }

  const ok = Object.values(markers).every((v) => v === true);
  return {
    ok, verdict: ok ? 'PASS' : 'FAIL', markers, errors,
    stats: { signs: n, tierMix, fallbackWindows, assigned: assigned.length, roadsWithSigns: byRoad.size, fallbackSigns, buildingFacadeSigns, fallbackNearBuilding, insideFootprintCount: insideCount },
  };
}

function readJson(p) { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); }

function selfCheck() {
  const map = readJson(MAP_PATH);
  const kit = readJson(KIT_PATH);
  let meta = null;
  try { meta = readJson(META_PATH); } catch { meta = null; }
  const cases = [];
  const run = (name, mutate, keyword) => {
    const copy = JSON.parse(JSON.stringify(map));
    const metaCopy = meta ? JSON.parse(JSON.stringify(meta)) : null;
    mutate(copy, metaCopy);
    const r = checkMap(copy, kit, metaCopy);
    const pass = r.verdict === 'FAIL' && r.errors.some((e) => e.includes(keyword));
    cases.push({ name, pass, verdict: r.verdict, keyword, sample: r.errors.find((e) => e.includes(keyword)) || r.errors[0] || '' });
  };
  run('swap-fields', (m) => {
    // Exchange rotY/scale on a mid-map row whose values differ enough to break scale range.
    for (let i = 0; i < m.signs.length / 6; i++) {
      if (Math.abs(m.signs[i * 6 + 4] - m.signs[i * 6 + 5]) > 0.5) {
        const a = m.signs[i * 6 + 4], b = m.signs[i * 6 + 5];
        m.signs[i * 6 + 4] = b; m.signs[i * 6 + 5] = a;
        break;
      }
    }
  }, 'scale');
  run('mount-drift', (m) => { m.signs[2] = kit.signs[m.signs[0]].mount + 4; }, 'mount');
  run('sliver-screen', (m) => { m.screens[5] = 0.5; }, 'screen');
  run('dead-hero', (m) => {
    let hero = -1, dead = -1;
    for (let i = 0; i < m.signs.length / 6; i++) {
      if (hero < 0 && TIER2.has(m.signs[i * 6]) && isGoodIndex(i)) hero = i;
      if (dead < 0 && !isGoodIndex(i) && hero >= 0) { dead = i; break; }
    }
    if (hero < 0 || dead < 0) throw new Error('no hero/dead pair to swap');
    const a = m.signs.slice(hero * 6, hero * 6 + 6), b = m.signs.slice(dead * 6, dead * 6 + 6);
    m.signs.splice(hero * 6, 6, ...b);
    m.signs.splice(dead * 6, 6, ...a);
  }, 'index');
  run('facade-fictional', (m, metaCopy) => {
    // WR-04: a building-class sign whose meta facadeHeight is inflated must
    // FAIL against the recomputed map building height (meta self-certification).
    const kitB = JSON.parse(fs.readFileSync(KIT_PATH, 'utf8'));
    void kitB;
    let target = -1;
    for (let i = 0; i < metaCopy.rows.length; i++) {
      if (metaCopy.rows[i].facadeSource === 'building') { target = i; break; }
    }
    if (target < 0) throw new Error('no building-class sign to tamper');
    metaCopy.rows[target].facadeHeight = 99;
  }, 'facade');
  run('inside-building', (m) => {
    // WR-04: move a sign into the nearest building's footprint -> must FAIL.
    const buildings = m.buildings;
    const [bx, bz] = [buildings[1], buildings[2]];
    m.signs[1] = bx; m.signs[3] = bz;
  }, 'inside a building');
  run('count-low', (m) => { m.signs = m.signs.slice(0, 344 * 6); }, 'count');
  const ok = cases.every((c) => c.pass);
  console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', cases }));
  return ok ? 0 : 1;
}

function deterministic() {
  const runGen = () => {
    const out = execFileSync(process.execPath, [path.join(ROOT, 'tools', 'generate-map.js')], { cwd: ROOT, encoding: 'utf8' });
    const lines = out.split(/\r?\n/).filter(Boolean);
    const last = JSON.parse(lines[lines.length - 1]);
    return last.sha256;
  };
  const h1 = runGen();
  const h2 = runGen();
  const fileHash = crypto.createHash('sha256').update(fs.readFileSync(MAP_PATH)).digest('hex');
  const ok = h1 === h2 && h1 === fileHash;
  console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', markers: { deterministic: ok }, errors: ok ? [] : [`sha256 drift: run1=${h1} run2=${h2} file=${fileHash}`], sha256: h1 }));
  return ok ? 0 : 1;
}

function main() {
  if (process.argv.includes('--self-check')) { process.exitCode = selfCheck(); return; }
  if (process.argv.includes('--deterministic')) { process.exitCode = deterministic(); return; }
  const map = readJson(MAP_PATH);
  const kit = readJson(KIT_PATH);
  let meta = null;
  try { meta = readJson(META_PATH); } catch { meta = null; }
  const r = checkMap(map, kit, meta);
  console.log(JSON.stringify({ ok: r.ok, verdict: r.verdict, markers: r.markers, errors: r.errors.slice(0, 20), stats: r.stats }));
  process.exitCode = r.ok ? 0 : 1;
}

try { main(); } catch (e) { console.error('HARNESS ERROR:', e); process.exit(2); }
