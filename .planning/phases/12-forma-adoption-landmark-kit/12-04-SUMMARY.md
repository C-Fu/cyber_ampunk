# Phase 12 Plan 04: Ampang Point, the three LRT Stations and Batu Caves Summary

**The five remaining landmarks are authored in forma, merged through the same single table, and proven in the running game: Ampang Point reads as a lit, four-storey mall; Cempaka, Cahaya and Pandan Indah read as one station family (a lit glass hall, a cyan platform line and pink horns under a named gantry, lettered with real text geometry); and Batu Caves reads as a lit hill town crowning the north end of the corridor. Getting there forced three decisions that are now written into the pipeline: how forma text is sized and placed, how kit materials are assigned to a landmark that is mostly one silhouette, and how the evidence camera must be framed for a sign that is 54 m wide.**

## Performance

- **Duration:** one session
- **Started:** 2026-12-04
- **Completed:** 2026-12-04
- **Tasks:** 5
- **Files created:** 9 (5 `.forma`/template sources, 3 gates, 1 generator)

## Accomplishments

- **Ampang Point (`twr_ampang_point`)** — a 4-storey mall block with a stepped setback, a glazed atrium, service towers and a lit podium, authored at HALF scale in forma (`|x| ≲ 60` is the authoring domain the primitive batcher is safe in) and placed at `scale 2` so it lands at its real 73.5 m height. Renamed from `landmark_ampang_point` to the `twr_` convention (D-12).
- **One station template, three stations** — `tools/landmarks/lrt-station.forma.tmpl` plus `tools/build-lrt-stations.js` generate `sign_lrt_cempaka`, `sign_lrt_cahaya`, `sign_lrt_pandan_indah`. Stations differ only in name, fascia code (`CPK`, `CHY`, `PNI`) and detail density: 2 636 / 2 524 / 3 518 tris. The generator cross-checks its band plan against the table's `STATION_BANDS` at generate time, so a template edit cannot silently drift from the palette.
- **The station reads as a landmark, not a slab.** Three rounds of visual review drove this:
  - a named gantry over the platform (`text3d` blade + a 22 m sign band) instead of a painted plate;
  - real kit materials instead of grey — `0 Black Painted Plaster` (plinth and stairs), `24 hull curtain wall` (the lit glass hall), `46 Blue_Neon` (platform edge, strips and awning) and `47 Pink_Neon` (fascia, blade, letters);
  - a deeper hall (depth 32.6 m, height 17.1 m) so the lit band is visible from the avenue at driving eye height.
- **Text is proven, not assumed.** `builds/text-probe.js` showed `text3d` ignores `height=` and `depth=` and that `at=` is the BASELINE centre, with a default cap height of 0.5 m. The name sign and the fascia codes use that measured behaviour; `check-lrt-text.js` enforces a ≥ 0.45 m glyph height, and `check-lrt-names.js` confirms each station carries its own name and code (measured glyph height 0.497 m).
- **`check-lrt-bands.js`** — a new gate that decodes the built GLB, reads `POSITION` + `_MATID`, and asserts every band's **top** lies inside its slice and that each band is the expected part. The top is the contract because `normalize.js` assigns by centroid but the kit palette bands by top; a part standing on another (the platform on the hall head, the fascia above the awning) has its lower vertices in the slice below and its face is hidden. All three stations PASS with `0: 572 · 24: 2 060 · 46: 852 / 836 / 996 · 47: 7 060 / 6 628 / 10 444` tris.
- **Batu Caves (`twr_batu_caves`)** — a terraced limestone ridge with a cave mouth, gold stair ribbon, Murugan figure, temple gopuram and rainbow stringers, plus a stepped hill town of lit rooms on its north face. Placed at `(-60, -830)`, `scale 2.2`, 218 m tall, `clearance 70`, `kind: 'mountain'`.
- **The bloom lesson.** The first cut put the summits in neon. In the game a 160 m-wide emissive face owns the frame's bloom and washed out into a single white cap — twice, at two different heights, and again in pink. The fix is not a smaller band (a 1 m band produced the same white mass) but a different material: the hill town uses `24 hull curtain wall` (lit rooms, toned like every facade), and neon is reserved for the small pieces where it reads. Recorded for every future landmark: **a neon band belongs on a detail, never on a silhouette.**
- **Engine/generator fixes carried by this plan:**
  - `kind: 'mountain'` is exempt from the footprint-radius and hull-overlap rules (a 200 m ridge cannot sit inside a city block), and gets one base clearing;
  - sign-kind framing is derived from the landmark's span (`max(d, spanX × 0.75, h × 2.2)`), and the presence gate requires both `inView.hit` and `inView.inView`;
  - `--close <dist|0>:<height>:<look>:<bearing>` derives the close stand from the placed world box, so a mall taller than its depth is not photographed from inside its wall.
- **`run-verify-gate.js` now ends in a real exit code.** All ten rows were PASS but the process exited 1: on Node 26/Windows a bare `process.exit(0)` after the CDP sockets close aborts with `0xC0000409`. The gate now sets `process.exitCode` and lets the loop drain (with an unref'd 2 s guard). Exit 0, 10/10 PASS.

## Evidence

| Landmark | In view | Draw | Shot |
|---|---|---|---|
| `twr_ampang_point` | true | `city:landmarks:4:lod1` | `builds/verify-artifacts/landmarks/landmark-twr_ampang_point{,-clean,-close}.png` |
| `twr_saloma_link` | true | `city:landmarks:3:lod1` | `landmark-twr_saloma_link{,-clean,-close}.png` |
| `sign_lrt_cempaka` | true | `city:landmarks:5:lod0` | `landmark-sign_lrt_cempaka{,-clean,-close}.png` |
| `sign_lrt_cahaya` | true | `city:landmarks:6:lod0` | `landmark-sign_lrt_cahaya{,-clean,-close}.png` |
| `sign_lrt_pandan_indah` | true | `city:landmarks:7:lod0` | `landmark-sign_lrt_pandan_indah{,-clean,-close}.png` |
| `twr_batu_caves` | true | `city:landmarks:8:lod0` | `landmark-twr_batu_caves{,-clean,-close}.png` |

`capture-landmarks --close 60:4:12:1.57` → `verdict PASS`. Recon frames kept alongside: `builds/recon-station14.png` (the station from the avenue, lit hall + cyan platform line + pink horns), `builds/recon-batu14.png` (the lit hill town from the {60,40,-520} approach).

## Verification

| Command | Result |
|---|---|
| `node tools/check-landmarks.js --build builds/ampang --expect <all 9>` | PASS |
| `node tools/check-lrt-bands.js` | PASS ×3 |
| `node tools/check-lrt-names.js` | PASS ×3 (glyph height 0.497 m) |
| `node tools/check-lrt-text.js` | PASS |
| `node builds/lm-chain.js` | merge → generate-map → minimap, exit 0 (deterministic, `--twice` earlier) |
| `node toolkit/index.js deploy mods/ampang builds/ampang --map ampang` / `pack mods/ampang` | ok |
| `node tools/capture-landmarks.js --close 60:4:12:1.57` | PASS, 6/6 in view |
| `node tools/run-verify-gate.js` | 10/10 PASS, **exit 0** |
| `node tools/check-map-bounds.js mods/ampang/overlay/maps/ampang/map.json` | exit 0 |
| `npm run check:capture` | `unmutated` (333/333) |

## Deviations

- **Ampang Point authored at half scale.** forma's primitive batcher flattens inputs for `| add()` chains of 4+ stages; authoring the mall at full size (≈ 280 m) put it outside the safe domain. The table's `scale 2` restores the real height, and the hull rows are recorded in *model* units as for every other row.
- **Stations keep the `sign_lrt_*` prefix** (D-12): they are signage landmarks, not towers.
- **Batu Caves dropped the neon summit in favour of lit rooms** — see the bloom lesson above. The palette is therefore `[0..60 → 0 plaster, 60..110 → 24 hull curtain wall]`.
- **Two debug readers were written and then replaced** (`lm-bandpeek.js`, `lm-topfaces.js` hand-parse the GLB; `lm-inspect.js` on gltf-transform is the one that gets interleaved/quantized layouts right and was what proved the bloom was a material response, not a mis-banded triangle).

## Commits

- `feat(12-04): Ampang Point, the three LRT stations and Batu Caves in forma`
