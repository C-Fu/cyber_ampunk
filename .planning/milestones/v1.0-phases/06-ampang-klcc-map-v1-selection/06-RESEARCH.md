# Phase 6 Research — Ampang/KLCC Map v1 & Map Selection

**Date:** 2026-11-24
**Mode:** post-interactive research (inline, researcher role). All claims verified this session unless noted.

## 1. Map generator design [VERIFIED: map.json semantics frozen in Phase 1]

tools/generate-map.js emits an Ampang map.json using the exact captured semantics:
- Header: version 1, name 'ampang', scale 4, image [w,h], three bounds objects (root, texture, minimap — mutually consistent: same minX/maxX/minZ/maxZ ± texture's own), groundY -5.4, waterY -7.2 (match metro so the kit's ground/water conventions hold), spawn near the Jalan Ampang strip, downtown at KLCC.
- nodes: [x, z, w] triples; roads: {points, width (8/12/15.3/20...), type street|avenue|boulevard, a, b} — a/b are node indices (the road graph: OX(s.roads) spatial index; a/b connect nodes).
- Strides: buildings/towers/props 5 ([kitIdx, x, z, scale, rotY]), signs 6 ([kitIdx, x, yOff, z, scale, rotY]), landmarks {assets:[kit tower names], placements 6}, lamps 4, wires 7, screens 7, fillers 7.
- Bounds sizing: metro is 3776×3384 world units (scale 4). Ampang can be smaller (e.g. ~2400×2000) — bounds must cover all placements + roads + margin.
- Validation: schema + a bounds-consistency check (every placement inside bounds; texture/minimap bounds match root).

## 2. KLCC Twin Towers authoring [VERIFIED pipeline in Phase 5]

Blender script (tools/blender-export.py pattern, parameterized or a dedicated tools/klcc-model.py):
- Two tapered towers: 8-sided cylinders scaled and offset, stepped setbacks every ~10 floors (Boolean-free: stacked slightly-smaller segments), ~88m-equivalent height at game scale (metro towers run 30-120 units — KLCC should be the tallest: ~150 units for landmark dominance).
- Skybridge: a box connecting the towers at ~40% height.
- Podium: a wider flat box at the base.
- LODs: lod1 = merged/tapered-only version, lod2 = two-box silhouette. tris: lod0 ~2,000, lod1 ~700, lod2 ~120 (within kit budgets: lod0 max 27,680).
- Merge: tools/merge-into-kit.js pattern (scene linkage + material 0 + _MATID zeros) as tower entries twr_klcc_1/twr_klcc_2 + hull colliders.
- Placement: landmarks.assets + placements, centerpiece at the map's downtown coordinates, scale ~1.5-2.

## 3. LRT line + Jalan Ampang [kit data only]

- Jalan Ampang: main road spine (boulevard width 15-20) running the map's long axis with a gentle curve (3-5 control points, polyline).
- Grid: 2-4 side streets (street width 8-12) crossing perpendicularly + a parallel avenue.
- LRT: elevated line = repeated kit prop/guardrail placements along the spine offset ~15 units (guardrails array: [run, start, count] — metro's guardrails index into roads: run=road index, start/count = node range; verify semantics from deobfuscated _X at execution) + a station platform via fillers (7-stride boxes).
- Density hotspots: signs concentrated along the spine (300-600 sign placements near Jalan Ampang + KLCC) + screens (7-stride) at KLCC.

## 4. Minimap/landuse regeneration [needs encode step]

- tools/generate-minimap.js: renders the map's roads (stroke by width/type), water (if any), blocks (fill from road graph), downtown marker to a 2048×2048 canvas → PNG. PNG → WebP conversion: no sharp installed; ktx2tools' toktx cannot do webp. Options: (a) ship .png minimap/landuse URLs — map.json's texture.url/minimap.url are data-driven (the game fetches `${Rm}${url}`), so .png URLs should work if three's webp loader handles png (it does — TextureLoader accepts png/jpeg); verify via boot. (b) install sharp for webp. Start with (a) — data-driven URLs, zero deps.
- landuse.webp's role: surface texture with roadRange/landRange blend params; a simple procedural fill (dark asphalt roads, blocky land-use colors) suffices for v1.

## 5. Serve-time map router [VERIFIED: SEL-01 verdict — the path is hardcoded]

- Extend toolkit/lib/serve.js: when a request for /maps/metro/<file> arrives, check the 'map' cookie or URL query of the REFERER... simplest robust: a query on the page URL (?map=ampang) is lost on asset requests. Better: cookie set by an injected... no — data-only: the router reads a config (maps/current selection from a tiny state file or env var) OR: two query-driven paths.
- ACTUAL design (data-only, no HTML changes): the router serves /maps/metro/ from a selected maps directory; the selection is switched by a control endpoint (GET /__map/ampang sets it, GET /__map/metro resets) with the page then reloaded. "Switching works without re-deploying" (SEL-03) = hit the control endpoint + reload. This stays 100% data/serve-layer.
- Verify dual-map: boot ?default (metro), switch control endpoint → reload → verify mapNameMatches 'ampang'; switch back → metro again.

## 6. DOCS-02 engine docs [pattern proven in Phase 1]

Four docs, each citing deobfuscated/index.js lines + verbatim snippets (docs/engine/):
- vehicle-rig-loading.md: loadVehicleRig chunk (assets/loadVehicleRig-Bg1NjwK0.js as a separate chunk — cite its deobfuscated form? It's a lazy chunk; deobfuscate it too via webcrack for citations), 8 rigs, Draco+meshopt mix.
- physics.md: Rapier custom suspension (car-physics specs from data/car-physics-specs.js + the bundle's vehicle controller: mass/COM/inertia/per-axle suspension; the Dd colliders → GX physics mesh assembly).
- missions-data.md: missions/races/sigils loading + rule budgets (so.missions feature flag, missions.json fetch path).
- audio-voice.md: AudioWorklets (engineSampler/engineSynth), radio playlist, voice FNV-1a manifest.

## 7. Validation Architecture (Dimension 8)

| Deliverable | Validation | Signal |
|---|---|---|
| Map generator | schema validate + bounds-consistency script + round-trip byte-check on generated file | validate exit 0 |
| Ampang map | deploy + verify boot/drive PASS (mapNameMatches 'ampang') | verdict PASS |
| KLCC | kit merge → lint/validate → visible in drive screenshots + [metro] log towers count | verdict + evidence |
| Minimap/landuse | files exist at map.json URLs; game fetches them (network probe pattern) | fetch 200 + boot |
| Map selection | control endpoint switch → reload → mapNameMatches flips metro↔ampang | verify both |
| Performance parity | instance counts within metro envelope (script compares arrays) | counts check |
| DOCS-02 | 4 docs with in-range line citations | citation check |
| Capture pristine | check-capture after all | exit 0 |

## 8. Pitfalls

- Generated map.json MUST round-trip the schema exactly (strides, enums); a bad road a/b breaks OX's spatial index.
- The game's [metro] console log is actually map-agnostic (it logs counts for whatever map loaded) — use it as the city-built marker.
- Spawn/downtown coordinates must sit on/near the road graph or the intro/walk scenario misbehaves.
- KLCC hull colliders must cover the footprint or the car drives through towers.
- Keep instance counts ≤ metro envelope for MAP-08.
- The router must default to metro when no selection exists (back-compat with every existing test).

## 9. Confidence

- Map format/generator: HIGH (frozen schemas + strides proven).
- KLCC pipeline: HIGH (Phase 5 gates passed with the exact merge path).
- Minimap as PNG URLs: MEDIUM (data-driven URL should work; fallback = sharp).
- Router: HIGH (static server extension).
- DOCS-02: HIGH (pattern proven; loadVehicleRig chunk needs its own webcrack pass).
