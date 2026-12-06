// Landmark table — the SINGLE source of truth for every landmark the Ampang map
// registers: names in all four name spaces (GLB node, kit.json lods, map.json
// assets, minimap dot), authoring scripts, hulls, palette bands and placements.
// merge-into-kit, generate-map, generate-minimap and the checkers all read THIS.
// Rows are only ever appended (plans 12-03/12-04 add the other KL landmarks).
const fs = require('node:fs');
const path = require('node:path');

// PALETTE: the kit palette indices this table cites, snapshotted from the overlay
// kit.json at authoring time. (index 0 = Black Painted Plaster [structure], 1 = window,
// 3 = room [the kit's warm room light, kind 1], 15 = Meshpart14Mtl [cyan neon, kind 2],
// 16 = Blue_Neon.001 [dim neon], 20 = Meshpart22Mtl [magenta neon, kind 2],
// 24 = hull curtain wall [warm light, kind 4], 46 = Blue_Neon, 47 = Pink_Neon,
// 50 = (sign) [kind 0 matte: its colour comes from the albedo].)
const PALETTE = {
  0: 'Black Painted Plaster',
  1: 'window',
  3: 'room',
  15: 'Meshpart14Mtl',
  16: 'Blue_Neon.001',
  24: 'hull curtain wall',
  46: 'Blue_Neon',
  47: 'Pink_Neon',
  20: 'Meshpart22Mtl',
  50: 'sign',
  52: 'sign2',
  35: 'bag',
  51: 'Material.009',
  22: 'Meshpart26Mtl',
  // Batu Caves feature rows (LANDMARK-05 gap closure, 2026-12-05), verified against the
  // overlay kit.json palette: 43 amber-gold emissive (kind 2), 48 green neon (kind 5),
  // 49 blue sign (kind 5), 53 orange sign (kind 5), 54 purple sign (kind 5), 60 red (kind 5).
  43: 'truck lights',
  48: 'Green_Neon',
  49: 'text1',
  53: 'text3',
  54: 'text2',
  60: 'Material.013',
  // Dimmer kind-2 counterparts chosen 2026-12-05 after the kind-5 rows (60/53/48/49/54)
  // bloom-merged into one white slab in the foot frame: 26 pure red, 25 red-orange,
  // 18 dim green, 16 dim blue-teal, 17 magenta-pink (all kind 2, like the proven row 43).
  17: 'Meshpart16Mtl',
  18: 'Meshpart17Mtl',
  25: 'Meshpart8Mtl',
  26: 'Meshpart13Mtl',
};

// STATION_BANDS is the fallback only: the station template names every part's kit row with
// forma's `mat()` (the table's `faces` map), so the slices here would only place a part that
// carried no material at all.
const STATION_BANDS = [
  [0, 4.2, 0], // plinth + stairs (plaster fallback)
  [4.2, 9.5, 24], // the lit band (mullions / halo fallback)
  [9.5, 26.0, 50], // the matte band (bed, board, letters fallback)
];

// The two Petronas towers: hull / width / depth / height are reproduced verbatim from the
// captured overlay kit.json so the overlay tower list is reproducible from this table alone.
// `lods[].tris` is NOT copied from there. Everywhere in this table `tris` is what the kit node
// DRAWS — its index triplets, the captured kit.json's own meaning of the field (all 72 captured
// entries equal their node's index count / 3). merge-into-kit MEASURES it from the emitted
// kit.glb, writes that number to kit.json, and fails the merge if this table disagrees;
// check-landmarks re-measures the shipped kit and gates the budget on the measurement. The
// Phase-5 figures for the twins (420 / 120) were a declaration the GLB never matched.
const KLCC_TOWERS = [
  {
    name: 'twr_klcc_1',
    source: 'twr_klcc_1',
    model: 'klcc_towers',
    sourceNode: 'twr_klcc_1',
    width: 95,
    depth: 75,
    height: 150,
    hull: [[-47.5, 0, -37.5, 47.5, 8, 37.5], [-28.5, 0, -11, -6.5, 150, 11]],
    lods: [
      { node: 'twr_klcc_1', tris: 164 },
      { node: 'twr_klcc_1_lod1', tris: 28 },
      { node: 'twr_klcc_1_lod2', tris: 12 },
    ],
    placement: { x: -21, z: -500, yOff: 0, scale: 1.2, rotY: 0 },
    kind: 'twin',
  },
  {
    name: 'twr_klcc_2',
    source: 'twr_klcc_2',
    model: 'klcc_towers',
    sourceNode: 'twr_klcc_2',
    // Mesh is the shaft ONLY (model x 6.5..28.5, z -11..11 — measured from the
    // deployed GLB node transform; the podium slab lives in twr_klcc_1's mesh).
    // The old hull added a full podium box here: a 42 m invisible wall east of
    // the real podium (browser report 2026-12-06). Hull = shaft box only.
    width: 22,
    depth: 22,
    height: 150,
    hull: [[6.5, 0, -11, 28.5, 150, 11]],
    lods: [
      { node: 'twr_klcc_2', tris: 140 },
      { node: 'twr_klcc_2_lod1', tris: 28 },
      { node: 'twr_klcc_2_lod2', tris: 12 },
    ],
    placement: { x: 21, z: -500, yOff: 0, scale: 1.2, rotY: 0 },
    kind: 'twin',
  },
];

// One row per forma-authored landmark.
//   palette: vertical bands [minY, maxY, matid] in MODEL units (metres before scale);
//   the normalizer assigns each primitive the band containing its POSITION max.y.
//   clearance: radius (world metres) kept free of procedural fillers.
//   `kind: 'sign'` stands the model beside its road instead of across it: an LRT station
//   spans its street, so it may not be given sightline/width clearings like a tower.
// A three-station street set with one shared authoring script per name.
//   `tris` is the measured DRAWN count of the merged station node — what merge-into-kit writes
//   to kit.json and fails on drift against — and it is exactly 2x the authored triangles
//   (3 806 / 3 428 / 3 918): tools/landmarks/normalize.js puts TWO index triplets on every row
//   triangle (one source-space, one sequential), so each station is drawn twice over. The
//   figures below are what the GPU is handed today; halving them means fixing that index
//   stream, not editing this table.
function station({ label, x, z, rotY = 0, clearance = 46, tris = 0 }) {
  const slug = label.toLowerCase().replace(/\s+/g, '_');
  const name = `twr_lrt_${slug}`;
  return {
    // Authored box: x -27.55..27.55, depth -18.6..18.6, 0..21.8 m (forma's box convention is
    // `box(x, depth, height)` with `at=(x, depth, height)`). A dark ribbed hall lifted over its
    // street on four lit pillars, ice-blue neon mullions down a dark glass front, a sirih-tile
    // red fascia under the slab, and a lit sign gantry whose white letters read the station name.
    //
    // The MATERIAL plan is authored per row, not banded: the template creates one named root per
    // kit row and the exporter writes each root separately (forma's GLB carries one primitive
    // per material over the whole mesh, so a merged export loses every row - see
    // tools/landmarks/forma.js). Measured rows of the built GLB (tools/check-lrt-bands.js):
    //   S_main -> 50 (sign)           the matte dark shell: plinth, hall, slab, gables, gantry;
    //                                 its albedo is [0,0,0], so it is the darkest structure
    //   S_ice  -> 16 Blue_Neon.001    dim teal neon lines: mullions, door lines, halo, crowns
    //   S_warm -> 3  room             the kit's warm room light: thresholds, service windows, pillars
    //   S_red  -> 52 sign2            the sirih fascia + the rule under the name (red, kind 0)
    //   S_name -> 15 Meshpart14Mtl    cyan kind-2 neon: the name and station code (Phase 13
    //                                 gap closure: was row 51 kind-5, whose cores blew to
    //                                 near-white inside one halo field at framed stands)
    // Every lit element is a thin line: a pale face >= ~10 m wide burns into a white slab through
    // the city's bloom pass, so the corpus is matte and only lines carry light.
    name,
    kind: 'sign',
    source: name,
    script: `tools/landmarks/${name}.forma`,
    lod1Script: null,
    part: 'lrt_station',
    width: 55.1,
    depth: 37.2,
    height: 21.8,
    // Per-part collider boxes (Phase 13): the carriageway (depth ±7, y 0..5)
    // stays open — pillars sit outside it, the hall collider starts at 6.0m,
    // platforms/stairs are beside the road. Replaces the single box that
    // walled the avenue.
    hull: [
      [-16.7, 0, -12.7, -15.3, 8.6, -11.3], [15.3, 0, -12.7, 16.7, 8.6, -11.3],
      [-16.7, 0, 11.3, -15.3, 8.6, 12.7], [15.3, 0, 11.3, 16.7, 8.6, 12.7],
      [-25, 6.0, -16, 25, 21.8, 16],
      [-20.2, 0, -10.6, -18.8, 21.3, -9.4], [18.8, 0, -10.6, 20.2, 21.3, -9.4],
      [-27.55, 0, 15.5, 27.55, 0.9, 18.5], [-27.55, 0, -18.5, 27.55, 0.9, -15.5],
    ],
    lods: [{ node: name, tris }],
    placement: { x, z, yOff: 0, scale: 1, rotY },
    palette: STATION_BANDS,
    // `rows` names the per-row ROOTS the station script exports (each `.forma` root is exported
    // separately because forma's GLB carries one primitive per material over the whole mesh -
    // see tools/landmarks/forma.js); `faces` then maps each root's neutral `kit_row` material to
    // its real palette row. The same order is the template's: main, ice, warm, red, name.
    rows: ['S_main', 'S_ice', 'S_warm', 'S_red', 'S_name', 'S_legend'],
    faces: {
      S_main: 50,
      // Phase 13 gap closure: S_ice moves 15 -> 16 (dim teal kind-2) and S_name
      // takes row 15, so the name plate is the ONLY row-15 part (the feature
      // checker derives its region from row 15 alone). Row 51 kind-5 measured
      // inverting at the framed stands: letter cores blow to near-white
      // (s<0.25, excluded from the cyan mask) inside one continuous cyan halo
      // field, so the word read as ONE component. Row 15 kind-2 keeps cores
      // saturated cyan with a local halo (the Saloma slats' measured behaviour).
      S_ice: 16,
      S_warm: 3,
      S_red: 52,
      // The name is a bright sign on the kind-2 cyan neon row 15 (see above);
      // kind 3 (Meshpart26Mtl) STILL runs the building window shader, which
      // chops the bars into window cells - the name reads as a streaky smear.
      S_name: 15,
      // The service legend is its own lit row: the captured cyan `Blue_Neon` (kind 5), so the
      // gate's one-root-one-row rule holds and the legend reads a step cooler than the name.
      S_legend: 46,
    },
    clearance,
  };
}

const LANDMARKS = [
  {
    name: 'twr_kl_tower',
    kind: 'tower',
    source: 'twr_kl_tower',
    script: 'tools/landmarks/kl-tower.forma',
    lod1Script: 'tools/landmarks/kl-tower-lod1.forma',
    part: 'kl_tower',
    width: 46,
    depth: 46,
    height: 278,
    hull: [[-23, 0, -23, 23, 278.4, 23]],
    // `tris` is what the kit node DRAWS (index triplets). merge-into-kit MEASURES it from the
    // emitted kit.glb, writes that number to kit.json, and fails the merge if this table
    // disagrees; check-landmarks re-measures the shipped kit and gates the budget on it.
    lods: [
      { node: 'twr_kl_tower', tris: 1702 },
      { node: 'twr_kl_tower_lod1', tris: 560 },
    ],
    // Model is 278.4 m tall; the table scales it ×1.525 so the mast lands at 276 m and the
    // beacon at 421 m — KL Tower's real proportions against the 150 m twin towers.
    placement: { x: 230, z: -880, yOff: 0, scale: 1.525, rotY: 0 },
    // shaft (plaster) 0..166, pod (window) 166..178, lattice bays + mast (blue neon) 178..274,
    // crown ring + beacon (blue neon .001) 268..278.4
    palette: [
      [0, 166, 0],
      [166, 178, 1],
      [178, 267.9, 46],
      [267.9, 279, 16],
    ],
    clearance: 90,
  },
  {
    // Saloma Link: the deck crosses the canal corridor at z ≈ -230, rotated 90° so the model's
    // long X axis runs along world Z. Two approaches rest on the ground, the crown is the arch.
    // Hull rows are the forma part bboxes in MODEL units (x, y, z) — deck slab, then the full
    // canopy band (parapets, ribs, lattice, LEDs).
    name: 'twr_saloma_link',
    // `plaza`: the bridge shares the KL Tower plaza (the orbital crosses the tower's footprint
    // at a tenth of its height), so a footprint overlap with the plaza is deliberate.
    kind: 'plaza',
    source: 'twr_saloma_link',
    script: 'tools/landmarks/saloma.forma',
    lod1Script: 'tools/landmarks/saloma-lod1.forma',
    part: 'saloma',
    width: 84,
    depth: 9.65,
    height: 12.65,
    hull: [
      [-42, 0, -4.5, 42, 6.4, 4.5],
      [-42, 6.4, -7.16, 42, 12.65, 7.16],
    ],
    lods: [
      { node: 'twr_saloma_link', tris: 5212 },
      { node: 'twr_saloma_link_lod1', tris: 340 },
    ],
    // rotY is RADIANS (the engine's Dd reads placement rotY as radians). This was
    // 90 (degrees) until 13-02's live probe read the instance back at 2.035 rad
    // = 116.6 deg (90 mod 2pi): the bridge stood 26.6 deg off its intended axis.
    placement: { x: -150, z: -230, yOff: 0, scale: 1, rotY: Math.PI / 2 },
    // deck (plaster) 0..6.4, parapets/ribs/posts (plaster) 6.4..10.1, lattice slats (blue neon)
    // 10.1..12.0, crown strip (pink) 12.2..12.85 — thresholds sit in the clear gaps between the
    // bands. The pink crown is what makes the bridge legible from street level, where the plaster
    // deck and parapets read as a dark silhouette against the generated city.
    palette: [
      [0, 6.4, 0],
      [6.4, 10.1, 0],
      [10.1, 12.1, 46],
      [12.1, 13, 47],
    ],
    // Phase 13 (D-14): kind-5 rows 46/47 render CONSTANT (the white slab in
    // led-breath/before.png). Recolour the lit materials onto kind-2 rows so
    // the LED carries cyan/magenta colour plus the engine breath (instance 3
    // period 6.73s). Per-material rows beat the height bands (normalizer
    // precedence); structure stays on the bands (plaster 0).
    // LOD note (IN-02): LOD1 carries fascia (row 15) + crown (row 17) but NOT
    // the neon_cyan roof strips (LOD0-only) — at LOD1 distances the roof cyan
    // disappears while fascia magenta remains. Accepted LOD simplification,
    // recorded here so the row sets are not mistaken for drift.
    // 2026-12-06 (review-fix): lattice slats neon_blue 15 -> 16 (dim teal
    // kind-2). Row 15's bright cyan cores measured near-white 1.03% over the
    // frame-context slab box on the NVIDIA adapter (1% plan line; 0.74-0.91%
    // on the Intel adapter Dec-06) — the slats themselves were the white
    // cores. Row 16 keeps the cyan hue at a third of the emissive strength.
    materialRows: { structure: 0, neon_blue: 16, neon_cyan: 15, neon_pink: 17, neon_crown: 17 },
    // The deck spans x -192..-108 at z -230 (84 m long, 15 m wide), so the plaza that keeps the
    // generated city off it must be wider than the deck, not a point: `clearance: 55` cut the
    // footprint down to 55 m around the centre and left generated towers standing on the deck
    // (a 55 m radius cannot dissolve an 84 m bridge).
    clearance: 130,
  },
  {
    // Ampang Point: the mall that names the corridor, on the north side of the Jalan Ampang
    // spine (z 0, half-width 9). Authored at half scale (forma's |x|,|y| domain is tight),
    // scaled x2 here: the authored footprint x -33..39, z -32..32 becomes x 494..626,
    // z -14..102 — clear of the spine carriageway, the z -150 avenue and the x 430 / 670
    // cross streets. Four setback terraces to 26.4 m (52.8 m at scale), crown + sign band
    // to 31.2 m (62.4 m), plant + chillers to 32.6 m (65.2 m).
    name: 'twr_ampang_point',
    kind: 'tower',
    source: 'twr_ampang_point',
    script: 'tools/landmarks/ampang-point.forma',
    lod1Script: 'tools/landmarks/ampang-point-lod1.forma',
    part: 'ampang_point',
    width: 96,
    depth: 64,
    height: 73.5,
    hull: [[-24, 0, -22, 24, 20.5, 16]],
    lods: [
      { node: 'twr_ampang_point', tris: 5440 },
      { node: 'twr_ampang_point_lod1', tris: 456 },
    ],
    placement: { x: 560, z: 38, yOff: 0, scale: 2, rotY: 0 },
    // authored-model bands: podium glazing 2.6..5.8 → window, terrace plaster 5.8..26.7,
    // crown + sign band 26.7..31.8 → blue neon, plant/chiller caps above → pink neon.
    palette: [
      [0, 2.6, 0],
      [2.6, 5.8, 1],
      [5.8, 26.7, 0],
      [26.7, 31.8, 46],
      [31.8, 33.5, 47],
    ],
    // Phase 13 gap closure: terrace light rings (own forma part, LOD0+LOD1) ->
    // row 15 (kind-2 cyan neon). Row 51 kind-5 measured bloom-merging the four
    // rings into one lit column at the framed 220 m stand (gap luma ~100-130,
    // above the band-scan lit line); row 15's dimmer glow keeps the gaps dark.
    materialRows: { terrace_strip: 15 },
    clearance: 80,
  },
  // Three KL LRT stations on the z -150 avenue (Ampang line). Each station straddles its
  // street: the plinth clears the 14 m carriageway, the glazed concourse sits on it and the
  // name gantry overhangs the road, so "CEMPAKA" / "CAHAYA" / "PANDAN INDAH" read on approach.
  station({
    label: 'CEMPAKA',
    x: 190,
    z: -150,
    rotY: 0,
    clearance: 46,
    tris: 6792, // measured 2026-12-06 after the bar-built A glyph (UI-review blocker)
  }),
  station({
    label: 'CAHAYA',
    x: 430,
    z: -150,
    rotY: 0,
    clearance: 46,
    tris: 5880, // measured 2026-12-06 after the bar-built A glyph (UI-review blocker)
  }),
  station({
    label: 'PANDAN INDAH',
    x: 670,
    z: -150,
    rotY: 0,
    clearance: 52,
    tris: 7604, // measured 2026-12-06 after the bar-built A / corrected N glyphs (UI-review blocker)
  }),
  {
    // Batu Caves: the limestone massif that closes the north end of the corridor. Authored
    // at 1/2.2 scale (forma's |x| < 45, |y| < 60 domain) and scaled x2.2 here: the ridge
    // becomes 198 x 141 m of karst terraces 24..240 m tall, with the cave mouth, the
    // rainbow flights, the gold Murugan and the gopuram on its south approach.
    // The massif is 172 m deep across its own axis, so the placement sits at z -830 and
    // the ridge's north edge lands at z -916, inside the map's minZ -1000.
    name: 'twr_batu_caves',
    kind: 'mountain',
    source: 'twr_batu_caves',
    script: 'tools/landmarks/batu-caves.forma',
    lod1Script: null,
    part: 'batu_caves',
    width: 176,
    depth: 92,
    height: 218,
    // Authored |x| < 40, |y| < 21, z 0..99 at scale 2.2.
    hull: [[-40, 0, -21, 40, 99, 21]],
    // 1 518 is the forma observation (`twr_batu_caves`) and the node's index triplets after
    // the 2026-12-05 rainbow re-authoring (full-width bands across the cave mouth replacing
    // the paired stringer boxes; 1 150 before re-authoring, 1 008 with contiguous bands,
    // 1 518 with the final gapped bands). Vertex-buffer size is informational only.
    lods: [{ node: 'twr_batu_caves', tris: 1518 }],
    placement: { x: -60, z: -830, yOff: 0, scale: 2.2, rotY: 0 },
    // Per-part material plan (LANDMARK-05 gap closure): the normalizer assigns a face's kit
    // row from its forma material name BEFORE the height bands below, so the gold Murugan /
    // stair piers / gopuram and the rainbow bands at the foot keep their colours instead
    // of falling into the foot band (row 0 plaster). Height bands remain the fallback for
    // everything unmapped (BatuRock ridge/cave, TownLit slabs). The rainbow bands were
    // re-authored 2026-12-05 as full-width stripes across the cave mouth (the original
    // paired stringer boxes were CSG-buried inside the cave solid: zero faces for
    // StairRed/StairOrange/yellow) — measured emit after re-authoring: StairGold 350
    // (statue+gopuram+piers+yellow band), StairRed 30, StairOrange 9, StairGreen 8,
    // StairBlue 8, StairPurple 30 (see 12-BATU-CLOSURE.md addendum).
    // Row choices after the re-authored captures (2026-12-05): contiguous kind-5 bands
    // (60/53/48/49/54) bloom-merged into one white slab; kind-2 rows stopped the blaze
    // (green/blue/purple read; red/orange washed salmon). A gapped-band capture with
    // kind-5 red/orange blew those two stripes white-yellow, so red/orange return to
    // their kind-2 rows (26 pure red emissive, 25 red-orange) — with dark gaps between
    // the 1.0-tall stripes they stay countable in order even where the hues are close.
    // Final mapping: red 26, orange 25, gold/yellow 43, green 18, blue 16, purple 17.
    // Phase 13 gap closure, measured: row 48 kind-5 renders BLOWN WHITE at the
    // band face in the foot frame at both the 55 m and 85 m stands (only its wet-
    // ground reflection keeps a green hue, outside the geometry region), while
    // row 18 kind-2 read saturated green here in the Dec-05 captures. Green
    // therefore returns to row 18, with the band thickened (1.3 m, centred in
    // its pitch gap) so its face carries enough lit pixels.
    materialRows: {
      StairGold: 43,
      StairRed: 26,
      StairOrange: 25,
      StairGreen: 18,
      StairBlue: 16,
      StairPurple: 17,
    },
    // AUTHORED-model bands (fallback for unmapped materials only):
    //   0..59    rock (plaster): the terraced ridge and cave mouth (faces top at 54)
    //   59..60   a 1 m seam between the rock tops and the first lit block
    //   60..110  the hill town: the lit-room blocks standing on the terraces, tops 56..78 m
    // NOT one of the neon bands: a large emissive face owns the frame's bloom and washes out
    // to white, so the ridge carries lit rooms and the festival light is the small pieces at
    // its foot; see the note on the build's --matid in 12-04-SUMMARY.md.
    palette: [
      [0, 60, 0],
      [60, 110, 24],
    ],
    clearance: 70,
  },
];

// Non-landmark kit entries (Phase 13): authored through the same forma ->
// normalize -> merge pipeline, shipped as kit towers[] entries, but NOT
// landmarks: no landmarks.assets placement, no minimap dot, no landmark gate.
// Hull is two boxes (trunk + crown above 2.9m) so the union width equals the
// model width (merge fit scale = hullWidth/modelWidth = 1) while the ground
// collider stays a trunk box.
const KIT_EXTRAS = [
  {
    name: 'twr_tree',
    source: 'twr_tree',
    script: 'tools/landmarks/tree.forma',
    lod1Script: null,
    part: 'tree',
    width: 5.2,
    depth: 5.2,
    height: 7.2,
    hull: [[-0.4, 0, -0.4, 0.4, 2.9, 0.4], [-2.6, 2.9, -2.6, 2.6, 7.2, 2.6]],
    lods: [{ node: 'twr_tree', tris: 116 }],
    palette: [[0, 100, 21]],
    materialRows: { T_tree: 21 },
  },
  {
    // Static 4-car consist at each LRT platform (D-12: no motion path exists
    // in the captured build; consists stand at platforms, motion clause unmet).
    name: 'twr_lrt_train',
    source: 'twr_lrt_train',
    script: 'tools/landmarks/lrt-train.forma',
    lod1Script: null,
    part: 'train',
    width: 56,
    depth: 2.6,
    height: 4.5,
    hull: [[-28, 0, -1.3, 28, 4.5, 1.3]],
    lods: [{ node: 'twr_lrt_train', tris: 486 }],
    palette: [[0, 100, 50]],
    materialRows: { T_shell: 50, T_window: 46, T_head: 15, T_tail: 58, T_door: 47 },
    rows: ['T_shell', 'T_window', 'T_head', 'T_tail', 'T_door'],
    faces: { T_shell: 50, T_window: 46, T_head: 15, T_tail: 58, T_door: 47 },
  },
];

// Landmarks only, deliberately: pack's landmark-class test is byName() truthiness
// (check-landmarks resolveLandmarks), so KIT_EXTRAS must NOT be searchable here —
// they are kit towers, not landmarks. build.js looks extras up itself.
// Station statics contract (Phase 13): what the rendered .forma files must
// contain — canopy ribs per side, stair risers per stair, platform lip length.
const STATION_STATICS = { ribs: 7, risers: 12, lipLength: 55.1, platformLength: 55.1 };

function byName(name) {
  return LANDMARKS.find((l) => l.name === name) || KLCC_TOWERS.find((t) => t.name === name) || null;
}
function extraByName(name) {
  return KIT_EXTRAS.find((t) => t.name === name) || null;
}

// Every landmark the table is responsible for, in table order (the twins first: they are
// the captured pair the forma entries are placed against). This is the `--all` roster.
function allNames() {
  return [...KLCC_TOWERS.map((t) => t.name), ...LANDMARKS.map((l) => l.name)];
}

// kit.json-shaped entry (towers[] row) for a landmark. `tris` starts as this table's
// declaration; merge-into-kit overwrites each one with the count MEASURED on the emitted
// kit.glb before kit.json is published (and fails the merge if the two disagree).
function kitEntry(l) {
  return {
    name: l.name,
    source: l.source,
    width: l.width,
    depth: l.depth,
    height: l.height,
    hull: l.hull,
    lods: l.lods.map((x) => ({ node: x.node, tris: x.tris })),
  };
}

// Every name merge may accept: twins + landmarks.
function entryNames() {
  return KLCC_TOWERS.map((t) => t.name).concat(LANDMARKS.map((l) => l.name));
}

// Stride-6 landmark placement rows in asset order: [assetIdx, x, yOff, z, rotY, scale].
// The engine's placement reader (bundle `Dd`) puts rotation at +4 and scale at +5 for
// stride 6 — the captured `signs` rows confirm it (`[idx, x, y, z, rotY, scale]`).
function placements() {
  const rows = [];
  const all = KLCC_TOWERS.concat(LANDMARKS);
  all.forEach((e, i) => {
    const p = e.placement;
    rows.push(i, p.x, p.yOff, p.z, p.rotY, p.scale);
  });
  return rows;
}

// Every entry's persisted model-unit GLB (assets-src). Landmarks live under `landmarks/`;
// the KLCC twins share ONE GLB under `klcc/`.
function sourceFiles() {
  const files = LANDMARKS.map((l) => path.posix.join('assets-src', 'landmarks', `${l.source}.opt.glb`))
    .concat(KIT_EXTRAS.map((l) => path.posix.join('assets-src', 'landmarks', `${l.source}.opt.glb`)));
  const twins = [...new Set(KLCC_TOWERS.map((t) => t.model))]
    .map((s) => path.posix.join('assets-src', 'klcc', `${s}.opt.glb`))
    .filter((f) => fs.existsSync(f));
  return twins.concat(files);
}

function assets() {
  return KLCC_TOWERS.map((t) => t.name).concat(LANDMARKS.map((l) => l.name));
}

// Re-read tris from a forma observation and persist them into this table is NOT done
// automatically (the table is source); this helper only reports drift for the checkers.
function observedTris(observation, part) {
  const p = observation && observation.parts ? observation.parts[part] : null;
  return p ? p.tris : null;
}

const OVERLAY_KIT = path.join('mods', 'ampang', 'overlay', 'models', 'game', 'city', 'kit.json');

// Minified names in the captured entry that a capture-time probe may rely on. These are
// bundle-derived and version-pinned (see docs/engine/map-city-kit.md): they map to three's
// `Camera` class and `Scene` class as emitted by the 3.15.0 build. A live-site rebuild will
// change them; `tools/check-probe.js` re-derives + verifies them so the failure is loud.
const PROBE = {
  camera: 'Zk',
  scene: 'xg',
  module: '/__lm-probe.js',
};

module.exports = {
  LANDMARKS,
  KLCC_TOWERS,
  KIT_EXTRAS,
  PALETTE,
  STATION_BANDS,
  STATION_STATICS,
  OVERLAY_KIT,
  PROBE,
  byName,
  allNames,
  kitEntry,
  entryNames,
  extraByName,
  placements,
  assets,
  sourceFiles,
  observedTris,
};
