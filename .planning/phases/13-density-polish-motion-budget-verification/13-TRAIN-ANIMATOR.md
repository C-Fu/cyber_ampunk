# 13-TRAIN-ANIMATOR — Moving LRT trains (D-16 bundle splice)

**Date:** 2026-12-06 · **Decision:** D-16 (user-authorized supersession of D-12's
no-bundle-patch rule) · **Bundle touched:** `mods/ampang/overlay/assets/index-BF0aHqAk.js`
only (the deployed entry). `captures/live/` untouched (`RESULT: unmutated`, 333/333);
the orphan root copy `mods/ampang/overlay/index-BF0aHqAk.js` left alone (noted, not patched).

## Why a splice

13-RESEARCH §1.3 proved no stateless data path animates a new instance: the only
`setInstanceTransform` caller in the captured build is knockable-prop physics.
The user explicitly authorized revisiting D-12 on 2026-12-06 ("train motion means
revisiting the D-12 no-bundle-patch constraint"), so the smallest possible logic
splice drives the existing towers layer instead.

## Spike (before the splice)

- Baseline through the `--probe` seam (pre-patch `builds/ampang`):
  `capture-landmarks --motion` → `train_static`, centroidDx **5.9px**,
  changedPx 24,874 (rain), consist at `[190, -5.4, -130.5]`.
- `setInstanceTransform` / layer `g` is **not reachable** from a probe:
  `zX`'s return includes `towers:g` but `__lmHook` exposes only
  camera/scene/renderer; the layer handle is closure-only. Per plan, went
  straight to the splice with the same before/after measurement as proof.

## The splice

- **Anchor:** `a.add(A.root,g.root);` (byte 1288587 pre-patch, occurs exactly
  once) inside `zX`, where `g` = `city:towers` layer, `n` = kit, `s` = map,
  `l` = groundY. Module temps verified in scope: `hA` (`new F`, Vector3),
  `VR` (`new ps`, Quaternion), `Cj` (`new F(0,1,0)`).
- **Semantics:** finds `twr_lrt_train` in `n.towers` by name (runtime
  discovery — generator shuffles rows onto lit/steady indices), collects the
  6 stride-5 placements, exposes `globalThis.__lmTrainMover`
  `{items, layer:g, enabled, every, speed, groundY}`. rAF loop calls
  `g.setInstanceTransform(u, vec, quat, scale)` at `LM_TRAIN_EVERY` (1 =
  every frame): south lane (z=-169.5 < -150) travels +X, north lane
  (z=-130.5) −X, speed **3.89 m/s (14 km/h)**, phase = instance index × 300,
  x wrapped into [-900, 900], y = groundY, constant z lanes. Headlight leads:
  `T_head` sits at local +X (`tools/landmarks/lrt-train.forma`), so dir=+1
  keeps `rotY=base`, dir=−1 adds π.
- **Guards:** whole block in try/catch (a bundle change can never break boot);
  `?notrains` skips the loop (`enabled:false`, kill switch); missing asset =
  no-op (metro unaffected); `globalThis` flag registers once.
- **Tooling:** `tools/patch-train-animator.js` — anchor-uniqueness assertion,
  `node --check` parse gate before any write, idempotent apply,
  `--check` reports PATCHED/UNPATCHED, `--revert` removes the exact splice
  text. Revert proven: restored sha256 `82fd87141dd52d45…` (pre-patch bytes),
  re-apply byte-identical to committed HEAD blob `428f4f6a…`.

## Motion proof (after)

- **Probe** (`tools/probe-train-motion.js`, PASS): read-back over a settled
  3.229 s interval — all 6 items `dx = ±12.42 m` vs expected `±12.56 m`
  (3.89 m/s × 3.229 s), constant z, rotY 0 (dir +1) / π (dir −1); live
  `city:towers:34:lod0` matrices agree exactly (e.g. item x 222.06 vs matrix
  222.062). With `?notrains`: **dx = 0** on all 6, `enabled:false`.
- **Real gate** (`capture-landmarks --motion`): **PASS** — train pair
  centroidDx **42px** (≥40), changedPx 31,845 (3.455%), delta 2.001 s, consist
  at `[323.33, -5.4, -130.5]`; LED pair 20.13% vs 5% floor (control 2.48%),
  camera diff 0. (Margin on centroid is thin: 42 vs 40 — static baseline was
  5.9px; recorded, not re-thresholded.)

## Perf impact

Full rate (`LM_TRAIN_EVERY=1`), nvidia|ampere| ceiling 34 calls / 18.48 ms:
callsP95 **29/34**, intervalP95 **16.8 ms** (vsync floor, identical to the
pre-patch recording), stutters 0.05/s. No throttle needed; ceiling not raised.
The Intel ceiling entry (25 / 68.75 ms) was not re-measured this session (the
presenting adapter was NVIDIA) — the animator's cost is draw-call-neutral and
the interval stayed at the vsync floor.

## Limitations (known, recorded)

- **Colliders stay static:** `g.colliders()` is computed from placements at
  build (`D=ZY([...g.colliders()...])`), so moving consists have no dynamic
  colliders — player collision uses the static placement boxes at the three
  stations. A consist visually passing through a player standing on the
  track bed is possible; accepted as tech debt under D-16.
- Consist identity at evidence distance still reads as a lit band with pink
  door ticks (pre-existing Phase-12/13 finding); motion, not restyling, was
  this unit's scope.
- Headway is the phase formula (index×300 over an 1800 m wrap), not the
  originally specified 90 s timetable; trains are visible along the corridor
  at all times instead of bunched at stations.

## Gates run (2026-12-06, fresh deploy first)

| Check | Result |
|---|---|
| `probe-train-motion` (+`--notrains`) | PASS / PASS (0 movement) |
| `capture-landmarks --motion` | PASS (train centroid 42px, LED PASS) |
| `verify --scenario title/select/drive --map-name ampang` | PASS ×3 |
| `run-verify-gate.js` | **11/11 PASS** (perf row included) |
| `npm run check:capture` | `RESULT: unmutated` (333/333) |
| `check-lrt-statics` / `check-batu-caves` / `check-landmarks --all --strict-ground` | PASS / PASS / PASS (9/9) |

Deviation recorded: `tools/capture-landmarks.js` train read is now
mover-aware (pins on the animator's nearest consist; legacy ±3 m box kept for
static/`?notrains`). Thresholds (changedPx ≥250, centroid ≥40px) unchanged.
