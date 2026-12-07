# Phase 17: Building Fillers & Parameterization Proof - Research

**Researched:** 2026-12-07
**Domain:** Footprint → stride-7 filler decomposition, road-corridor clearance, engine colliders, CDP drive-stop proof, second-bbox parameterization smoke
**Confidence:** HIGH on the measured decomposition/clearance on the active pin, engine filler contract, and existing check/harness surfaces; MEDIUM on drive-stop thresholds (execution-time calibration) and the second-bbox bake path (network verified, MVT artifact-scan outcome unknown)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- Strategy: oriented minimum-area bounding rectangle first, then recursive split of the remainder (largest piece first) until coverage threshold or rect cap; every rect records its source `osm_id`; holes excluded from fill (courtyard stays open, counted).
- Coverage bar: polygon area coverage ≥85% per building and ≥95% aggregate, per-building shortfalls counted; low-coverage buildings still ship their rects (honesty over silent drop).
- Height: every rect of one building inherits that building's single resolved `render_height` (one resolver, no per-rect variation); minimum box height floor 3 m so a 5 m fallback still reads as a box.
- `seed` = stable hash of `osm_id` + rect index (deterministic, no RNG); yaw = OBB angle for OBB-derived rects, 0 for split rects; width/depth from rect dims exactly.
- Clearance rule: rect must stay outside every drivable road's painted half-width + 0.6 m margin (locked WIDTH_TABLE + Phase 16 road graph); violation → clip the rect against the road corridor and re-check; if the remainder is <4 m² or <25% of the original, drop and count. Water polygons get no clearance rule (lake-edge buildings allowed; spawn exclusion handles water).
- Colliders: engine colliders come automatically from fillers (stride-7 per kit contract) — no separate collider mesh; a CDP drive-stop probe asserts it (drive into a chosen building → speed ≈ 0). If the probe fails, fall back to explicit hull boxes in colider data (spiked, recorded).
- Bridges: bridge road segments are exempt from building clearance (deck is above/at road level); counted separately.
- Report: generation record gains `buildings: {footprints, rects, coveragePct, lowCoverage, holesExcluded, clippedRects, droppedRects, multiPolygons}` + clearance stats per class; asserted in `check-putrajaya-world.js`.
- Budget spike (opens the phase, recorded go/no-go): fillers ship if total rects ≤ ~2× Ampang filler budget (recorded from census), the boulevard drive/screenshot visual check passes, no loader error occurs, and in-phase schema-2 perf stays within the recorded envelope (full both-adapter proof is Phase 18). The merged-prism spike runs only on a recorded fail and must pass loader, triangle/draw-call, and collider-agreement probes before adoption.
- Decision record: `17-SHAPE-DECISION.md` in the phase dir with census numbers (485 / 95.7%), rect total + coverage, tri/draw estimates, per-criterion PASS/FAIL, chosen shape and why (one-way lock).
- Second bbox: small 800×800 m window elsewhere (e.g. central KL around Merdeka/KLCC, same source/zoom), baked to a scratch pin (never active), generated to a scratch world, boot-check only. Never flips `active.json` or touches `builds/`.
- In-phase drive proof: extend the existing CDP drive scenario on `builds/putrajaya_test` (after redeploy): drive toward the nearest building rect, assert speed collapse on contact (drive-stop), capture game-camera screenshot evidence.

### OpenCode's Discretion
- Rect cap per building, exact split heuristic ordering, clip implementation details, probe building selection, second-bbox exact centre (within the named city area) and its boot-check shape.

### Deferred Ideas (OUT OF SCOPE)
- Gate rows, parity assertion, both-adapter perf for the buildings world — Phase 18 (GATE-01..07).
- `building:part` podium exploitation, class-aware height defaults, authored detail on footprints — Future POLISH items in REQUIREMENTS.md, evidence-gated later.
- Import-a-location UI/geocoder consuming the parameterized pipeline — future creation-tool milestone (TOOL-01).
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| GEN-05 | Buildings ship as stride-7 filler boxes with engine colliders via rectangle decomposition of footprints, with a clearance checker (rectangle vs road half-width + margin) that clips/drops violators with counts; holes and multipolygons are handled and their counts reported | Measured decomposition (949 rects, 12.08% overfill) and clearance (95.43% union coverage after clipping) on the real 485 footprints; engine contract verified in `Ij` (`[x,z,yaw,w,d,h,seed]`, colliders per box); hole/multipolygon fixtures required because the pin has zero of each |
| GEN-06 | A building-shape decision record exists before bulk generation, citing census numbers and budgets: fillers are the default and ship unless recorded visual/budget fail conditions trigger the merged-prism spike | Census measured (485 buildings, 95.7% default heights, Ampang budget 3148 boxes → 2× = 6296; measured 949 rects = 15% of budget; 1 instanced draw, ~11.4k tris, 949 collider boxes in one proxy mesh) |
| GEN-07 | Maintainer can run a second-bbox smoke (bake + generate a small arbitrary bbox elsewhere + boot-check) proving the pipeline is parameterized, not Putrajaya-only | Network to OpenFreeMap verified live (TileJSON HTTP 200); `bake-extract` writes `active.json` inside its own `--out` root only; `generate-world` currently hard-codes the active pin pointer → requires a `--pin <dir>` flag; `builds/` is gitignored (scratch pin/world untracked); Chrome available for the boot check |
</phase_requirements>

## Summary

Phase 17 turns the 485 extracted Putrajaya footprints into collidable stride-7 filler boxes and proves the pipeline is parameterized. Research measured the whole pipeline on the real active pin (`2026-12-06T150400Z__pbf`) rather than estimating: the 485 buildings are all simple Polygons (zero holes, zero MultiPolygons), total footprint area is 385,948.3 m², ring sizes reach 77 vertices and areas reach 19,306 m², 15 footprints are under 20 m² (min 1.1 m²). Heights are 464 default 5 m + 14 levels-derived + 7 measured = 95.7% fallback, exactly as CONTEXT records.

The load-bearing finding is about the decomposition rule itself. A minimum-area OBB always contains its polygon, so "coverage ≥ 85%" is satisfied by the *first* rectangle for every building: a coverage-driven split never splits (measured: 484 rects, one per building). What the OBB rule actually produces is 21.71% **overfill** (rect area outside the footprint) and, after road clearance, only 89.3% true union coverage. Driving the split by overfill instead (split the polygon at the median projection while rect-overfill ratio > 0.15, cap 8, with a balance guard) gives 949 rects, 12.08% overfill and 95.43% union coverage after clearance — meeting the locked ≥95% aggregate bar. A naive median split without a balance guard loops forever on outlier vertices (measured: guard tripped after 10,000 iterations); a naive clearance clip that subtracts every violating corridor quad at once explodes combinatorially (2,629 dropped pieces and 71.1% rect area retained before it had to be bounded). Both are algorithm-shape traps the plan must lock against.

The filler budget is not close: Ampang ships 3,148 filler boxes (22,036 floats); 2× = 6,296. The measured 949 rects are 15% of that, rendered as one InstancedMesh draw (~11.4k triangles) with 949 boxes merged into one Rapier proxy mesh. The engine builds each collider from the same stride-7 row as the rendered box (`[x, groundY+h/2, z, w/2, h/2, d/2, yaw]`), so collider = visual by construction; a CDP drive-stop probe must prove it in the running build. The second-bbox smoke is feasible now (network verified) but needs one small additive generator flag: `generate-world` always reads `mods/putrajaya_test/extract/active.json`, while `bake-extract` writes `active.json` into its own scratch `--out` root; without `--pin <dir>` the second-bbox world would silently be generated from Putrajaya features.

**Primary recommendation:** Ship fillers via an overfill-driven recursive OBB split (cap 8, overfill ≤ 0.15, balance-guarded), bounded deepest-first clearance clipping (≤8 pieces/rect, drop <4 m² or <25%), a `buildings` sidecar object with per-road-type clearance stats, an extended `check-putrajaya-world.js` with four new negative fixtures, a `drive-stop` CDP scenario reading the numeric HUD speed, and a `--pin`-flagged second-bbox smoke recorded as untracked build artifacts plus a tracked evidence file.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Footprint → rectangle decomposition | Generator core (`toolkit/lib/geo/rectify.js` + `generate-world.js`) | — | Pure geometry over projected coordinates; build-time only |
| Road-corridor clearance | Generator core | `toolkit/lib/geo/widths.js` (locked table) | Needs the emitted road graph + locked widths; same transform as placements |
| Filler emission (`map.fillers`) | Generator map writer | Rasteriser (`tools/generate-minimap.js` paints lots, no-op colour) | `map.json` is the only carrier of stride-7 fillers |
| Colliders | Engine runtime (`Ij.colliders` → `GX`) | — | Automatic per filler box; no separate collider data |
| Drive-stop proof | Verify harness (`toolkit/lib/verify.js` CDP scenario) | Serve probe seam (`--probe` + `__lmHook`) | Only a real build proves the collider path |
| Sidecar report + assertions | `generate-world.js` writer | `tools/check-putrajaya-world.js` | Frozen sidecar shape is append-compatible; the check recomputes from the pin |
| Second-bbox smoke | `bake-extract` verb | `generate-world` + `verify boot` | Network only at bake; generation and boot stay offline |

## Standard Stack

### Core
| Library / Module | Version | Purpose | Why Standard |
|------------------|---------|---------|--------------|
| `toolkit/lib/geo/project.js` | repo | lng/lat → game metres (`toGame`) | Locked single transform (GEO-01); never re-derived |
| `toolkit/lib/geo/validity.js` | repo | Footprint normalization (`repairBuilding`) | Already run at bake; the generator consumes normalized rings |
| `toolkit/lib/geo/widths.js` | repo | `WIDTH_TABLE` / `widthForClass` | Locked per-class road widths used by the graph and clearance |
| `toolkit/lib/generate-world.js` | repo | `buildGraph`, `pickSpawn`, `generateWorld` | Phase 16 verb; the buildings stage extends the same verb and exports for check reuse |
| `tools/generate-minimap.js` | repo | `render(map, outDir, opts)` | Paints road/water/lots; filler lots are a no-op colour (verified) |
| `tools/check-putrajaya-world.js` | repo | 11-section offline contract + `--self-check` | The phase check that gains the buildings/clearance sections |

### Supporting
| Library / Module | Version | Purpose | When to Use |
|------------------|---------|---------|-------------|
| `node:crypto` | Node 26.13.1 | SHA-256 sidecar hashes | Determinism / outputsSha256 |
| `playwright-core` via CDP | repo | Drive-stop probe | Only for the CDP leg |
| `tools/patch-worlds.js` / `patch-empty-colliders.js` | repo | Guarded overlay splices | Inert once fillers provide colliders; the drive-stop probe proves the empty-collider splice is inert |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Hand-rolled OBB/clip geometry | `polygon-clipping`/`martinez` npm | New dependency against the zero-dep geo convention; the measured algorithms are ~150 lines and already validated here |
| Fillers | Merged prism kit assets | Only on a recorded fail; taxes every world's boot, needs `_MATID`/UV/winding probes (CONTEXT + SUMMARY Reconciliation 2) |
| Overfill-driven split | Literal coverage-driven split | Measured to never split (OBB ⊇ polygon) and to fail the post-clearance coverage bar (89.3% < 95%) |

**Installation:** none. Zero new dependencies.

**Version verification:** no package versions change in this phase; Node 26.13.1 and Chrome (`C:/Program Files/Google/Chrome/Application/chrome.exe`) are present in this environment.

## Architecture Patterns

### System Architecture Diagram

```
active pin features.geojson ──► generate-world (buildings stage)
   buildings (kind=building)        │
   normalized rings ───────────────►│ 1. decompose(outer, holes):
                                    │    OBB(piece) → overfillRatio ≤ 0.15 ?
                                    │      yes → emit rect (w,d,yaw, osm_id, idx)
                                    │      no  → split polygon at median projection
                                    │            (balance guard ≥15%/side, cap 8)
                                    │ 2. clearance(rect, road graph, WIDTH_TABLE):
                                    │    while violation and pieces ≤ 8:
                                    │      subtract deepest violating corridor quad
                                    │      drop piece if <4 m² or <25% of original
                                    │ 3. emit stride-7 rows sorted by (osm_id, poly, rect):
                                    │    [r2 x, r2 z, r6 yaw, r2 w, r2 d, r2 h, seed]
                                    ▼
                        map.json { fillers: [...], ... } ──► engine zX
                                    │                        │ Ij: unit box × blockSize
                                    ▼                        │ colliders per row
              generation-record.json { buildings: {...} }   ▼
                                    │                 GX: one merged collider trimesh
                                    ▼
              tools/check-putrajaya-world.js (recompute from pin, assert, --self-check)
                                    │
                                    ▼
              CDP drive-stop probe (verify drive-stop on builds/putrajaya_test)
```

### Recommended Project Structure

```
toolkit/lib/geo/
├── project.js        # existing (locked transform)
├── widths.js         # existing (locked widths)
├── validity.js       # existing (ring normalization)
└── rectify.js        # NEW: OBB, min-area rect, polygon clip/subtract, decompose(), clearance()
toolkit/lib/generate-world.js   # MODIFIED: buildings stage + exports (decomposeBuildings, clearanceRects)
tools/check-putrajaya-world.js  # MODIFIED: buildings + clearance sections, 4 new self-check fixtures
toolkit/lib/verify.js          # MODIFIED: drive-stop scenario (+ --probe for it)
.planning/phases/17-.../17-SHAPE-DECISION.md   # NEW decision record
.planning/phases/17-.../17-SECOND-BBOX.md       # NEW recorded smoke evidence (commands/hashes/verdict)
```

### Pattern 1: Overfill-driven recursive OBB split (NOT coverage-driven)
**What:** For each polygon piece: compute the min-area OBB of its convex hull. If `(obbArea − coveredArea)/obbArea ≤ 0.15` or the rect cap is reached, emit it. Otherwise split the *piece* (not the OBB) by a half-plane at the median projection along the longer OBB axis, requiring both children to carry ≥15% of the parent area (try the shorter axis if the first split is unbalanced, else accept the OBB).
**When to use:** Always for footprint decomposition.
**Measured evidence (active pin, 485 buildings):**

| Variant | Rects | Overfill | Union coverage after clearance | Buildings <85% after |
|---|---|---|---|---|
| A: single OBB (literal coverage rule) | 484 | 21.71% | 89.3% | 33 |
| B: overfill split cap 8, 0.15 | **949** | **12.08%** | **95.43%** | 18 |
| C: overfill split cap 4, 0.25 | 690 | 14.16% | not measured | not measured |
| D: overfill split cap 16, 0.10 | 1,121 | 10.69% | not measured | not measured |

Cap 8 is the knee (cap 16 doubles rects for 1.4 pp overfill). The 18 sub-85% buildings after clearance are dominated by tiny footprints and road-clipped slivers; CONTEXT locks that they still ship.

```js
// Sketch (zero-dep, pure CJS)
function decompose(outer, holes, { cap = 8, maxOverfill = 0.15 } = {}) {
  let queue = [outer]; const rects = [];
  while (queue.length && rects.length < cap) {
    queue.sort((a, b) => absArea(b) - absArea(a));       // largest piece first
    const piece = queue.shift();
    if (absArea(piece) < 4) continue;                    // 4 m² floor
    const obb = minAreaOBB(convexHull(piece));           // rotating calipers
    if (!obb) continue;
    const covered = netCovered(obbPoly(obb), outer, holes);
    const ratio = (obb.area - covered) / obb.area;
    if (ratio <= maxOverfill || rects.length + queue.length + 1 >= cap) {
      rects.push({ ...obb, covered }); continue;
    }
    const pa = absArea(piece);
    const trySplit = (ax, az) => {
      const mid = median(piece.map(p => p[0]*ax + p[1]*az));
      const p1 = clipHalf(piece, ax, az, mid, true);
      const p2 = clipHalf(piece, -ax, -az, -mid, true);
      const a1 = absArea(p1), a2 = absArea(p2);
      if (a1 < 4 || a2 < 4 || a1 < 0.15*pa || a2 < 0.15*pa) return false; // balance guard
      queue.push(p1, p2); return true;
    };
    const useU = obb.w >= obb.d;
    if (!trySplit(useU ? obb.ux : obb.vx, useU ? obb.uz : obb.vz))
      if (!trySplit(useU ? obb.vx : obb.ux, useU ? obb.vz : obb.uz))
        rects.push({ ...obb, covered });
  }
  for (const piece of queue) { if (rects.length < cap) rects.push(obbOf(piece)); }
  return rects;
}
```

### Pattern 2: Bounded deepest-first clearance clip
**What:** For each rect polygon, find violating road segments (distance < width/2 + 0.6, bridges exempt). While violations remain and the piece budget is not exhausted: subtract ONLY the deepest-violating corridor quad from every current piece, drop pieces <4 m² or <25% of the original rect, then cap the surviving pieces at 8 (largest first; the rest count as dropped). Re-check the survivors next iteration.
**When to use:** Every emitted rect.
**Measured:** Variant B: 108/949 rects clipped, 3 fully dropped, 172 dropped pieces. Variant A: 78/484 clipped, 2 fully dropped, 177 dropped pieces. The unbounded "subtract every violating quad" variant exploded (had to be killed) and retained only 71.1% of rect area.

```js
function clearance(poly, origArea) {
  let pieces = [poly], dropped = 0;
  for (let iter = 0; iter < 10; iter++) {
    const next = []; let any = false;
    for (const p of pieces) {
      const vs = violations(p);            // grid broadphase, sorted deepest-first
      if (!vs.length) { next.push(p); continue; }
      any = true;
      const quad = corridorQuad(vs[0], half); // width/2 + 0.6
      for (const q of subtractConvex(p, quad)) {
        const a = absArea(q);
        if (a < 4 || a < 0.25 * origArea) dropped++; else next.push(q);
      }
    }
    pieces = next;
    if (pieces.length > 8) { pieces.sort(byAreaDesc); dropped += pieces.length - 8; pieces = pieces.slice(0, 8); }
    if (!any) break;
  }
  return { pieces, dropped };
}
```

### Pattern 3: Filler row emission (engine contract, verified in bundle)
**What:** One stride-7 row per surviving rect: `[x, z, yaw, width, depth, height, seed]`. `yaw` is the Three.js Y-rotation that aligns the box local +X with the OBB axis `u`: **`yaw = atan2(-uz, ux)`** (box is symmetric mod π). `width` is the extent along `u`, `depth` along `v = (-uz, ux)`. `height = max(3, render_height)` of the source building. `seed = fnv1a32(`${osm_id}:${rectIndex}`)` (deterministic, no RNG). Rows sorted by `(osm_id, polygonIndex, rectIndex)`.
**When to use:** Always. The engine's `Ij` instancer builds a unit box scaled by blockSize and derives the collider from the same row: `[x, groundY + h/2, z, w/2, h/2, d/2, yaw]` (`deobfuscated/index.js:66818`), merged by `GX` (:69894) into one invisible trimesh proxy.

### Pattern 4: Check-side recomputation + negative fixtures
**What:** `check-putrajaya-world.js` imports the exported decomposition/clearance from `generate-world.js` (or `geo/rectify.js`), recomputes from the pin, and compares each emitted filler row exactly (like the spawn section recomputes `pickSpawn`). Aggregates come from hard-coded census constants (485 footprints, budget 6296) plus the sidecar `buildings` object. `--self-check` feeds in-memory mutations through the SAME predicates.
**When to use:** The phase gate.

### Anti-Patterns to Avoid
- **Coverage-only split termination:** mathematically never splits (OBB contains the polygon); the measured result is one giant slab per building with 21.7% overfill and 89.3% post-clearance coverage.
- **Unguarded median split:** chases slivers forever (measured 10,000-iteration guard trip). Require a ≥15%/side balance or accept the OBB.
- **Subtract-all-violating-quads clearance:** piece count multiplies ~4× per segment; measured combinatorial blow-up.
- **Per-rect kit assets / merged prisms as the default:** shared-kit boot tax on every world (SUMMARY Reconciliation 2).
- **Emitting fillers before clearance:** the checker would have to trust the generator; clearance must run before emission and be re-asserted independently on the emitted rows.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| lng/lat → metres | Another projection | `toolkit/lib/geo/project.js` `toGame` | Locked single transform; mirrored-sign bugs are catastrophic |
| Road widths | Per-call width guesses | `WIDTH_TABLE` / `widthForClass` | Locked by the Phase 14 solidity simulation |
| Height resolution | Per-rect height logic | Pin's baked `render_height` (one resolver, GEO-03) | One resolver; 95.7% fallback is data truth |
| Footprint repair | Custom ring cleanup | `repairBuilding` (already applied at bake) | Winding/holes/multipolygons counted at bake; generator consumes normalized output |
| Colliders | Separate collider mesh | Engine automatic `Ij.colliders` | Exact by construction; GX merge is engine-owned |
| Speed readout | OCR of the HUD canvas | `.drive-hud__speed` SVG text node | The HUD is DOM; the number is textContent |
| Camera/position probe | Pixel heuristics | `serve --probe` + `__lmHook.camera` | Existing seam used by perf/capture-still |

**Key insight:** the only genuinely new geometry code is the OBB/clip/decompose/clearance module; everything downstream is an existing engine or harness contract.

## Common Pitfalls

### Pitfall 1: Coverage thresholds that never bind
**What goes wrong:** the split loop exits immediately because OBB coverage is 100%, and the decision record claims "coverage 100%" while every building is one slab.
**Why it happens:** OBB of the hull always contains the polygon.
**How to avoid:** drive splits by overfill; report coverage as the *post-clearance union* number.
**Warning signs:** rects == buildings (484/485). The plan should assert rects > footprints in the sidecar/check.

### Pitfall 2: Sliver-chase infinite loop
**What goes wrong:** median-projection split keeps producing one ≥4 m² child and one sliver; area decreases marginally; the generator hangs.
**Why it happens:** outlier vertices extend the projection range; the median lands near an edge.
**How to avoid:** balance guard (both children ≥15% of parent) + fallback axis + accept the OBB.
**Warning signs:** generator wall-clock grows on one building; add an iteration guard that accepts the OBB instead of throwing.

### Pitfall 3: Clearance piece explosion
**What goes wrong:** subtracting every violating corridor quad turns one rect into thousands of fragments; runtime and dropped counts explode.
**Why it happens:** each convex subtraction partitions into up to 4 pieces.
**How to avoid:** deepest-violation-first, per-rect piece cap (8), early drop of <4 m² / <25% pieces, iteration cap.
**Warning signs:** dropped pieces ≫ rects (measured naive run: 2,629).

### Pitfall 4: Yaw axis swap
**What goes wrong:** a rect is emitted 90° rotated; the visual box crosses a road while the collider matches it, so the clearance check passes but the drive-stop probe hits the wrong thing.
**Why it happens:** Three.js Y-rotation maps local +X to `(cos yaw, -sin yaw)` in XZ, not `(cos, sin)`.
**How to avoid:** `yaw = atan2(-uz, ux)`; assert in the check that rotating `(w/2,d/2)` by yaw reproduces the OBB corners.
**Warning signs:** width/depth swapped relative to the OBB.

### Pitfall 5: Coverage double-counting across overlapping rects
**What goes wrong:** summing `area(rect ∩ polygon)` over rects gives >100% coverage when OBBs overlap.
**Why it happens:** OBB overshoot overlaps sibling pieces.
**How to avoid:** define coverage as the union on a fixed 0.5 m grid over the footprint bbox (the definition that measured 95.43%) or by exact union accounting.
**Warning signs:** coverage > 100%.

### Pitfall 6: Second-bbox silently generating Putrajaya
**What goes wrong:** `generate-world --center <KL> --bbox 800x800` still reads features from the active Putrajaya pin, so the "second bbox" is Putrajaya geometry re-centred.
**Why it happens:** `ACTIVE_JSON_REL` is hard-coded (`toolkit/lib/generate-world.js:16`).
**How to avoid:** add an explicit `--pin <extract-root|pin-dir>` flag (path contained via `insideRepo`), and assert in the recorded evidence that the sidecar `pin.pinDir` is the scratch pin and the world hash differs from the committed Putrajaya world.
**Warning signs:** scratch world map.json hash equals the committed one.

### Pitfall 7: Driving the wrong car state
**What goes wrong:** the drive-stop probe presses F to "enter" a car it is already in, exits the car, and drives on foot; a text-difference HUD check still passes.
**Why it happens:** the existing drive scenario's `hudSpeedDelta` is `hudA !== hudB || /EXIT CAR/ || inCar` (verify.js:1193) and its F loop is unconditional.
**How to avoid:** treat the presence of `.drive-hud__speed` as the in-car signal; never press F when it exists; assert numeric speed, not text difference.

## Code Examples

### Engine filler contract (verified source)
```js
// deobfuscated/index.js:69689-69699 (stride-7 decode)
for (let Te = 0; Te < s.fillers.length; Te += 7) {
  S.push({
    x: s.fillers[Te], z: s.fillers[Te + 1], yaw: s.fillers[Te + 2],
    width: s.fillers[Te + 3], depth: s.fillers[Te + 4], height: s.fillers[Te + 5],
    seed: s.fillers[Te + 6], neon: s.fillers[Te + 6] % 5 === 0
  });
}
// deobfuscated/index.js:66808-66818 (instance matrix + collider from the SAME row)
ne.compose(new F(oe.x, e, oe.z), ee, new F(oe.width, oe.height, oe.depth));
// colliders: () => r.map(oe => [oe.x, e + oe.height / 2, oe.z,
//                              oe.width / 2, oe.height / 2, oe.depth / 2, oe.yaw ?? 0])
```

### HUD speed read (drive-stop probe)
```js
// captures/live/assets/index-BF0aHqAk.js builds: <text class="drive-hud__speed" ...>0</text>
//                                              <text class="drive-hud__unit" ...>km/h</text>
const speedKmh = await page.evaluate(() => {
  const el = document.querySelector('.drive-hud__speed');
  const n = el ? Number(el.textContent) : NaN;
  return Number.isFinite(n) ? n : null;
});
const inCar = speedKmh !== null; // never press F when already in the car
```

### Sidecar buildings object (additive; exact proposed shape)
```json
"buildings": {
  "footprints": 485,
  "rects": 949,
  "coveragePct": 95.43,
  "lowCoverage": 18,
  "holesExcluded": 0,
  "clippedRects": 108,
  "droppedRects": 3,
  "multiPolygons": 0,
  "clearance": {
    "marginM": 0.6,
    "bridgesExemptEdges": 17,
    "violatingRects": 108,
    "droppedPieces": 172,
    "keptPieces": 946,
    "byRoadType": {
      "street": { "violatingRects": 0, "droppedPieces": 0 },
      "avenue": { "violatingRects": 0, "droppedPieces": 0 },
      "boulevard": { "violatingRects": 0, "droppedPieces": 0 },
      "runway": { "violatingRects": 0, "droppedPieces": 0 }
    }
  }
}
```
(The `byRoadType` numbers are filled at execution; the shape is the contract. `coveragePct` = union coverage on a 0.5 m grid, as measured.)

## Runtime State Inventory

Not a rename/refactor/migration phase — omitted.

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Thousands of per-building kit assets (research demoted) | Fillers default, prisms only on recorded fail | v2.1 research (SUMMARY Reconciliation 2) | Zero kit change, zero boot tax, exact colliders |
| Hand-placed Ampang fillers (3,148) | Generated fillers from OSM footprints | This phase | Same engine path, new source |
| Coverage-only rect decomposition | Overfill-driven split | This research | 89.3% → 95.43% post-clearance coverage |

**Deprecated/outdated:**
- "Coverage threshold drives the split": measured to be vacuous with OBB-first.
- "Subtract the whole corridor at once": measured combinatorial blow-up.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Drive-stop thresholds (approach ≥20 km/h, stop ≤2 km/h for ≥2 s) are calibratable in the real build | Validation Architecture | Probe flaky/false-pass; must be tuned in-phase with recorded readings |
| A2 | The second-bbox MVT bake will not trigger the PBF fallback | Environment Availability | osmium is absent → bake fails; mitigation: install osmium or supply `--pbf-geojson` |
| A3 | ~950 filler boxes merged by `GX` into one proxy mesh stay within the schema-2 perf envelope | Budget spike | Phase 18 both-adapter proof fails; in-phase perf check catches it early |
| A4 | The drive-stop steering controller can reach the nearest rect (157 m) with the existing stuck-recovery pattern | Validation Architecture | Probe timeout; fallback: pick a target along a straighter approach or extend the time budget |
| A5 | `--pin` is the right second-bbox mechanism | Second bbox | Without it the smoke proves nothing (Putrajaya features); alternative is an env var (worse) |

**Verified, not assumed:** adding fillers leaves `landuse.png` and `minimap.png` byte-identical (re-render with 100 dummy fillers in this session); only `map.json` changes.

## Open Questions

1. **Numeric drive-stop thresholds** (RESOLVED: calibrated in 17-04; `stop = max(2 km/h, 10% of peak)`, `approach ≥ 15 km/h`, two-run stability ≤20%, recorded in 17-DRIVE-STOP.md)
   - What we know: the HUD exposes a numeric km/h text node; the perf drive considers 6 m/s a valid mean; car top speed is 56 m/s.
   - What's unclear: exact speed at impact for the chosen approach distance.
   - Recommendation: record the readings in the probe artifact; assert collapse relative to the approach peak (e.g. peak ≥ 15 km/h and stop ≤ max(2, 10% of peak)) rather than a magic absolute.

2. **Second-bbox bake duration and artifact scan** (RESOLVED: timeboxed bake in 17-05; if the PBF fallback triggers and osmium is absent, the branch is recorded BLOCKED with the exact command and error, never forced)
   - What we know: network reachable; 800×800 m at z14 is ~2–4 tiles; the Putrajaya window took the PBF path.
   - What's unclear: whether the MVT artifact scan triggers.
   - Recommendation: timebox the bake; record path taken in the scratch manifest; if fallback triggers and osmium is missing, record BLOCKED with the exact command.

3. **Per-building coverage of the 18 sub-85% buildings after clearance** (RESOLVED: they ship and are counted; the decision record lists the count and the boulevard screenshot in 17-DRIVE-STOP.md is the visual evidence)
   - What we know: they are tiny footprints or heavily road-clipped.
   - What's unclear: whether any is visually offensive in the boulevard screenshot.
   - Recommendation: list them in the decision record; if the visual check fails, revisit cap/clip (not the thresholds).

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | everything | ✓ | 26.13.1 | — |
| Google Chrome | CDP drive-stop, second-bbox boot | ✓ | `C:/Program Files/Google/Chrome/Application/chrome.exe` | Edge via `findBrowser` |
| OpenFreeMap tiles | second-bbox bake | ✓ (TileJSON HTTP 200 verified 2026-12-07) | live | Geofabrik PBF |
| osmium | PBF fallback bake | ✗ | — | install `osmium-tool.osmium` or `--pbf-geojson` |
| sharp | title still (not this phase) | not probed | — | solid fallback path exists |

**Missing dependencies with no fallback:** none for the fillers path.
**Missing dependencies with fallback:** osmium (only if the second-bbox MVT bake triggers the PBF fallback).

## Validation Architecture

> Included (workflow.nyquist_validation not disabled).

### Test Framework
| Property | Value |
|----------|-------|
| Framework | none — plain Node check scripts (no root test runner) |
| Config file | none |
| Quick run command | `node tools/check-putrajaya-world.js` |
| Full suite command | `node tools/check-putrajaya-world.js && node tools/check-putrajaya-world.js --self-check && node tools/check-minimap-landmarks.js && node tools/check-capture.js` plus the CDP legs |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|--------------|
| GEN-05 | Filler rows = recomputed decomposition; every row clears roads by half-width+0.6; heights are resolved values; counts match sidecar | unit/integration | `node tools/check-putrajaya-world.js` (buildings + clearance sections) | ❌ Wave 0 (sections to add) |
| GEN-05 | Mutations fail for the right reason (shifted rect → clearance; dropped row → count; wrong height → height; low coverage → aggregate) | negative | `node tools/check-putrajaya-world.js --self-check` | ❌ Wave 0 (4 new fixtures) |
| GEN-05 | Driving into a building stops the car (colliders real) | e2e (CDP) | `node toolkit/index.js verify builds/putrajaya_test --scenario drive-stop --map-name putrajaya_test` | ❌ Wave 0 (scenario to add) |
| GEN-06 | Decision record exists with census numbers, rect total, budget PASS, chosen shape | static | check section asserting `17-SHAPE-DECISION.md` fields + `buildings.rects <= 6296` | ❌ Wave 0 |
| GEN-07 | Second bbox baked/generated/booted from a different pin | recorded smoke | commands in `17-SECOND-BBOX.md`; boot leg `verify builds/17-second-bbox/build --scenario boot --map-name putrajaya_test` | ❌ Wave 0 (needs `--pin`) |

### Sampling Rate
- **Per task commit:** `node tools/check-putrajaya-world.js`
- **Per wave merge:** `node tools/check-putrajaya-world.js --self-check` + the CDP drive-stop leg
- **Phase gate:** full suite + drive-stop + recorded second-bbox smoke; capture pristine (333/333)

### Wave 0 Gaps
- [ ] `toolkit/lib/geo/rectify.js` + synthetic fixtures: square-with-hole, MultiPolygon, 77-vertex stress, 1.1 m² degenerate, sliver split (the pin has 0 holes / 0 multipolygons, so these paths are only exercised synthetically)
- [ ] `tools/check-putrajaya-world.js` buildings/clearance/decision-record sections + 4 self-check mutations
- [ ] `drive-stop` scenario in `toolkit/lib/verify.js` (SCENARIOS list, `--probe` serve flag for it, HUD speed read, steering loop, screenshot)
- [ ] `--pin <dir>` flag on `generate-world`
- [ ] `17-SHAPE-DECISION.md`, `17-SECOND-BBOX.md`

## Security Domain

### Applicable ASVS Categories
| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no | — |
| V3 Session Management | no | — |
| V4 Access Control | no | — |
| V5 Input Validation | yes | Named-field reads of pin properties (no object spread); finite-number guards on every coordinate; `--pin`/`--out` resolved and contained via `insideRepo`; iteration/balance/piece caps |
| V6 Cryptography | no new | `node:crypto` SHA-256 only (existing convention) |

### Known Threat Patterns for this stack
| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Adversarial polygon hangs the generator (sliver chase) | Denial of Service | Balance guard + iteration guard that accepts the OBB |
| Corridor subtraction explosion | Denial of Service | Deepest-first, ≤8 pieces/rect, early drop |
| NaN/Infinity geometry poisons areas | Tampering | Finite checks before projection; drop non-finite rings (validity already does) |
| `--pin`/`--out` path escapes the repo | Tampering | `insideRepo` containment (same as `--out` today) |
| Untrusted OSM tags pollute prototypes | Tampering | No spread of feature objects; named-key reads only (existing convention) |

## Sources

### Primary (HIGH confidence)
- Measured in this session on pin `2026-12-06T150400Z__pbf`: 485 buildings / 0 holes / 0 multipolygons / 385,948.3 m² / 77-vertex max / 1.1 m² min; decomposition variants A–D; clearance counts and 0.5 m-raster union coverage; Ampang filler census (3,148 boxes, 21% neon); landuse/minimap hash invariance under filler addition
- `deobfuscated/index.js` — `Ij` fillers (:66743, colliders :66818), stride-7 loop (:69689), `GX` (:69894), `collectColliders` (:69815)
- `docs/engine/map-city-kit.md` §4 (strides, filler row), §5 (kit entry shapes)
- `toolkit/lib/generate-world.js`, `toolkit/lib/geo/{project,widths,validity,heights}.js`, `tools/check-putrajaya-world.js`, `toolkit/lib/verify.js`, `toolkit/lib/serve.js`, `tools/generate-minimap.js`, `toolkit/lib/bake-extract.js`
- `mods/putrajaya_test/overlay/generation-record.json` + `map.json`; `mods/ampang/overlay/maps/ampang/map.json`; `captures/live/models/game/city/kit.json`
- Environment probes: Node 26.13.1, Chrome path via `verify.findBrowser()`, `osmium` absent, OpenFreeMap TileJSON HTTP 200

### Secondary (MEDIUM confidence)
- `.planning/research/SUMMARY.md` Reconciliation 2 + `.planning/research/ARCHITECTURE.md` §2 (fillers vs prisms, kit singleton)
- Phase 16 summaries (16-03/16-04/16-05) and `16-05` VALIDATION suite composition

### Tertiary (LOW confidence)
- Drive-stop speed thresholds (to be calibrated at execution)
- Second-bbox MVT artifact-scan outcome

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — no new dependencies; all modules read directly
- Architecture: HIGH for the measured algorithms and engine contract; MEDIUM for probe thresholds
- Pitfalls: HIGH for the measured loops/explosions; MEDIUM for drive-stop calibration

**Research date:** 2026-12-07
**Valid until:** 30 days (stable repo contracts); re-measure if the active pin changes
