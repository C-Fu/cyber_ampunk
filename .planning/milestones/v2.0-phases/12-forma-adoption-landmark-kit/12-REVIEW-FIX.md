---
phase: 12-forma-adoption-landmark-kit
fixed_at: 2026-12-05T09:33:19Z
review_path: .planning/phases/12-forma-adoption-landmark-kit/12-REVIEW.md
iteration: 1
findings_in_scope: 13
fixed: 13
skipped: 0
status: all_fixed
---

# Phase 12: Code Review Fix Report

**Fixed at:** 2026-12-05 (resumed once after a provider usage-limit cutoff; landed work was kept)
**Source review:** `.planning/phases/12-forma-adoption-landmark-kit/12-REVIEW.md`
**Iteration:** 1
**Worked:** directly on `master` (no worktree, no side branch), one commit per finding.

**Summary:**
- Findings in scope: 13 — CR-01..03, WR-01..05, IN-01..04, plus ORCH-01 (added by the orchestrator mid-run)
- Fixed: 13 (IN-04's fix is the dated note in §5, as instructed)
- Skipped: 0
- **Needs a decision (not mine to make): 4 items in §4** — none of them is a red gate; they are geometry defects I found and did *not* fix, plus one metric question.

## 0. The triangle budget, stated explicitly (requested by the orchestrator)

**Under the new measured gate no landmark is over 8 000. The gate is PASS for all nine. The
budget was not raised, no per-landmark exception was added, and no geometry was re-authored:
`kit.glb` is byte-identical to the reviewed file (SHA-256 `36FDC6598CC6011B5340E9C193616BDAF0944334C526E6465E669D8050E82C26` before and after every change).**

The orchestrator's brief expected `twr_saloma_link` at 19 880. That number and the gate's
number are two different measurements of the same node, so both are listed. This is the gate's
own output (`node tools/check-landmarks.js --mod mods/ampang --all --build builds/ampang --strict-ground`, verdict `PASS`, failures 0):

| landmark | DRAWN triangles (index count / 3) — **gated** | vs 8 000 | `POSITION.count / 3` — reported, not gated | vertices never referenced by the index |
|---|---|---|---|---|
| `twr_klcc_1` | 164 / 28 / 12 | ok | 96 / 16 / 8 | 0 |
| `twr_klcc_2` | 140 / 28 / 12 | ok | 80 / 16 / 8 | 0 |
| `twr_kl_tower` | 1 702 / 560 | ok | 6 808 / 2 240 | 15 318 / 5 040 |
| `twr_saloma_link` | **4 970** / 286 | ok | **19 880** / 572 | **44 730** / 858 |
| `twr_ampang_point` | 4 376 / 104 | ok | 4 376 / 104 | 0 |
| `twr_lrt_cempaka` | 7 612 | ok | 3 806 | 0 |
| `twr_lrt_cahaya` | 6 856 | ok | 3 428 | 0 |
| `twr_lrt_pandan_indah` | **7 836** (the highest) | ok | 3 918 | 0 |
| `twr_batu_caves` | 1 150 | ok | 6 900 | 17 250 |

- **Why 4 970 and not 19 880.** Saloma's vertex buffer holds 59 640 entries, but its index
  stream cites only 14 910 of them; the other 44 730 are never fetched by any draw. `19 880` is
  `POSITION.count / 3`: it counts dead vertex data as if it were triangles. The same arithmetic
  calls Batu Caves 6 900 when it draws 1 150, and KL Tower 6 808 when it draws 1 702.
- **Why the gate counts index triplets.** Three independent sources agree on that meaning:
  (1) the captured `kit.json` — all **72** captured `lods[].tris` entries equal their node's
  index count / 3, and **0** equal `POSITION.count / 3` (measured on
  `captures/live/models/game/city/kit.{glb,json}`, read-only);
  (2) the engine itself — the instancer `Dd` (`mods/ampang/overlay/assets/index-BF0aHqAk.js`,
  byte ≈1235285, read-only) selects LODs with
  `(ue.index ? ue.index.count : ue.attributes.position.count) / 3`;
  (3) `toolkit/lib/lintglb.js` `triCount()`.
  I did not audit whether the bundle reads `lods[].tris` anywhere else.
- **What the two numbers do expose** (real costs, not fixed here — see §4): the three stations
  are drawn **twice over** (each triangle is indexed twice: 7 612 drawn for 3 806 distinct), and
  six landmark nodes carry a **4–6× bloated vertex buffer** (the unreferenced column). Neither
  is a triangle-budget breach; both are defects in `tools/landmarks/normalize.js` that need a
  geometry change to fix, which is the user's call.

## 1. Fixed issues

### CR-01: declared triangle counts drift from shipped geometry; the budget read the declaration

**Commit:** `6697564` (follow-up `3fd307f`)
**Files:** `tools/merge-into-kit.js`, `tools/check-landmarks.js`, `tools/landmarks/build.js`, `tools/landmarks/data.js`, `mods/ampang/overlay/models/game/city/kit.json`, `docs/engine/map-city-kit.md`

**Change.**
- `merge-into-kit.js` now **measures** each `lods[].tris` on the staged `kit.glb` it is about to
  publish (index triplets) and writes that number into `kit.json`. A table declaration that
  disagrees fails the merge, so nothing is published.
- `check-landmarks.js` decodes `kit.glb` **once** (`readKit`) and asserts the budget (lod0 ≤ 8 000),
  LOD ordering, and drift on the **measured** count. A node that cannot be decoded is "unmeasured"
  and fails. It also reports `vertexCorners` and `unreferencedVertices` (informational, §0).
  This also stops the gate re-reading the 13 MB kit once per LOD node (16 times per run): it
  now decodes it once, about 1 s on this machine (the old wall time was not measured).
- `tools/landmarks/data.js`: table corrected to the measured counts, with comments saying what
  they mean (including that the stations are drawn 2× their authored triangles).
- `build.js`: after the merge it re-reads the published `kit.json` of its `--mod` target and
  requires it to equal its own normalized nodes and to be inside the budget (`kitTrisStep`).
  This fixed a latent bug: both the new step and the pre-existing `kit.json-entry` check read the
  hard-wired `mods/ampang` file regardless of `--mod`, i.e. they verified the wrong kit.

**Evidence.**
- Natural negative — the merge against the *stale* table (before I corrected it): exit 1, 8
  `triangle count drift` errors (`twr_klcc_1` 420→164, `_lod1` 120→28, `twr_klcc_2` 420→140,
  `_lod1` 120→28, `twr_lrt_cempaka` 3132→7612, `twr_lrt_cahaya` 2972→6856,
  `twr_lrt_pandan_indah` 3480→7836, `twr_batu_caves` 1214→1150), **0 files left** in the overlay.
- Real regeneration: exit 0; `kit.glb` **byte-identical** (SHA-256 `36FDC659…E82C26` before and
  after); `kit.json` diff is exactly those 8 lines; a **second merge leaves both files
  byte-identical** (determinism).
- Gate: `PASS`, 9/9, measured == declared for every landmark (table in §0).
- Negative fixture, real geometry over budget — temp copy, `twr_lrt_pandan_indah`'s index stream
  padded with 300 genuine extra triangles (decoded back: 7 836 → **8 136**), `kit.json` still
  declaring 7 836:
  - HEAD gate (`bb73f44`): **PASS, exit 0** — it read the declaration.
  - fixed gate: **FAIL** — `tris: lod0 "twr_lrt_pandan_indah" draws 8136 triangles > 8000 (kit.json declares 7836)`, plus `trisDrift` and `tableDrift`.
- Declared-only fixture (`kit.json` declares 12, GLB draws 7 836): HEAD **PASS** → fixed **FAIL** `trisDrift`.
- Unmeasurable fixture (lod0 names a non-mesh node): fixed **FAIL** `tris: … could not be decoded from kit.glb — its triangle count is unmeasured` (fail closed).
- `build.js`, live, in a plain-copy sandbox (the real `landmark:build` overwrites a tracked
  `.opt.glb`, so it was not run against `mods/ampang`): (A) real table → **FAIL** exit 1, merge
  refuses the drift and publishes nothing; (B) consistent table → **PASS** exit 0 with
  `kit-tris kit=built=1132 budget=8000`; (C) budget 1 000 → **FAIL** `kit-tris OVER: 1132 > 1000`.
  `kitTrisStep` itself: 8/8 unit cases on the exported function.

### CR-02: `check-landmark-kit` was blind to a one-sided edit, and never looked at the deployed build

**Commit:** `655f99f`
**Files:** `tools/check-landmark-kit.js`, `package.json`

**Change.** The gate is now a two-way **closure** over the union of `kit.json`, `kit.glb` and every
map tree: `kit-missing` (a name in the GLB or a map that no `kit.json` list registers),
`glb-missing` (a table landmark's `lods[].node` that is not a mesh node), `map-missing` (a table
landmark kit.json carries that a map does not place). `--expect` now *adds* to the roster; every
table landmark is always deep-checked. With `--build` the same closure runs on the deployed tree
and its `kit.json` / `kit.glb` / `map.json` must be **byte-identical** to the overlay's
(`stale-build`). `npm run check:landmark-kit` now passes `--build builds/ampang`.

**Evidence** (each on a temp copy of `mods/ampang`; copies removed afterwards):

| probe | HEAD `bb73f44` | fixed |
|---|---|---|
| control | PASS | PASS |
| A rename `twr_lrt_cempaka` in `kit.json` only | **PASS** | **FAIL** `kit-missing` ×2 |
| B remove it from `kit.json` only | **PASS** | **FAIL** `kit-missing` ×3 (orphan GLB node + both maps) |
| C rename the GLB node only | **PASS** | **FAIL** `twr_ghost_station:kit-missing`, `twr_lrt_cempaka:glb-missing` |
| D add an orphan mesh node to `kit.glb` only | **PASS** | **FAIL** `twr_ghost_station:kit-missing` |
| E remove it from both maps only | FAIL, but only incidentally on `placements` | **FAIL** `twr_lrt_cempaka:map-missing` |
| deployed control (fresh-deploy build copy) | n/a — `--build` was silently ignored | PASS |
| F deployed `kit.json` + `kit.glb` lack the station | n/a | **FAIL** (closure on the build tree + `stale-build`) |
| G deployed `kit.json` stale by one number | n/a | **FAIL** `stale-build` |

- At HEAD a non-existent `--build builds/does-not-exist` still printed `PASS`.
- Real tree after the redeploy: `PASS` — 220 kit-name-form mesh nodes, 0 orphans, 9 table
  landmarks deep-checked, deployed registry files byte-identical to the overlay.

### CR-03: the landuse assertion silently skipped the three LRT stations

**Commit:** `32938f3`
**Files:** `tools/check-minimap-landmarks.js`, `assets-src/landmarks/landuse-reference.json`

**Change.** A landmark with no baseline entry is now a **hard failure** (`reference`), never a
skip. The baseline covers the **whole hull footprint** (class mix), not only the centre pixel,
and is re-recorded by a first-class `node tools/check-minimap-landmarks.js --snapshot` whose keys
come from the live map, so a rename cannot strand a key again (the old baseline came from a
git-ignored one-off, run while the stations were still `sign_lrt_*`). Its `why` no longer calls
itself a "pre-landmark snapshot": it is a regression baseline of the generator's output.

**Evidence.**
- Fixed gate against the *old* baseline: **FAIL**, 18 failures — the three stations (×2 trees)
  `no landuse baseline`, the other six `no footprint record`. The exact stranded-key case.
- After `--snapshot`: keys are `twr_lrt_*`; gate **PASS** — `ampang:9/9 dots 9/9 ground metro:9/9 dots 9/9 ground derived=true bounds=true landuse=true`.
- Reviewer's perturbation, on sandbox copies (HEAD module + HEAD baseline vs fixed): a station's
  centre pixel repainted to apron → HEAD **PASS** (assertion skipped) → fixed **FAIL** `landuse`.
- Off-centre disc inside a station footprint repainted (centre untouched): fixed **FAIL** `landuseFootprint`.
- Station renamed in both maps only (stranded key): fixed **FAIL** `reference`.

**The requested measurement — did the ground class change under the stations?** Measured against
the last genuinely pre-station landuse (`git 39c6fde`, 12-03; the stations entered in `edc505a`),
identical in both trees, footprint 55.1 × 37.2 m = 1 536 px:

- Centre pixel: road asphalt `[158,255,128]` **before and now**.
- **No road-class pixel changed.** Every change touching a road pixel is a blur-edge bleed in the
  B channel of at most 15, with R identical.
- **What did change:** 345 px (22.5 %, Cempaka) and 348 px (22.7 %, Cahaya, Pandan Indah) went
  from solid ground `[1,255,0]` to landmark apron `[1,255,20]` — **the B channel only (0 → 20);
  R and G are identical**. Around each station 47.2 % / 49.8 % / 55.9 % of the 46 / 52 m
  clearance square was repainted the same way. This is `generate-minimap.js`'s deliberate
  "landmark plazas" paint.

So the class really did change under the stations, in the pavement's tint channel only. **Not
papered over and not decided by me:** whether that is an explicitly recorded allowance is §4-D.

### WR-01: `forma-build --out` was not path-contained

**Commit:** `fb82d78` — **Files:** `toolkit/lib/forma-build.js`, `docs/modding-guide.md`
**Change.** `--out` is resolved and required to land inside the repo; checked at the `args` stage,
before anything is evaluated or written.
**Evidence.** `--out ../../escape` → exit 1, `stage: args`, `"../../escape" resolves to X:\escape`;
an absolute path on another drive → exit 1, `stage: args`; neither target was created. A `..`
path that lands *inside* the repo passes the check. `check-forma-build-contract`, `check-cli-contract`: PASS.

### WR-02: `forma-build` failed from any cwd other than the repo root

**Commit:** `796f310` — **Files:** `toolkit/lib/forma-build.js`
**Change.** The resolved `script` / `--lod1` paths are what reach `exportStrict`.
**Evidence.** From `%TEMP%`: HEAD died with an unhandled `Error: forma script not found: tools/landmarks/batu-caves.forma` although the file exists. Fixed: `--mode single` exit 0, `--mode lods --lod1` exit 0 (lod1 path), an absolute script path exit 0; a genuinely missing script now fails cleanly (`stage: args`) instead of a stack trace. `check:forma-contract`, `check:gltf-validator`, `check:cli-contract`, `check:forma`: PASS.

### WR-03: the glyph gate ignored strokes

**Commit:** `24f4a96` — **Files:** `tools/check-glyph-legibility.js`
**Change.** The gate counts blocks and strokes per glyph and asserts every stroke over the whole
painted sequence: a stroke **covered by a later shape**, or **lying inside a block painted before
it** (it adds nothing), fails. The stale "no diagonal stroke" header was replaced with what the
builder does (it steps diagonals).
**Evidence** (mutations on a *copy* of the font; the tracked font was not touched): real font
**PASS** — 36 glyphs, 42 blocks, **104 strokes**, 146 shapes, 0 failures. A stroke fully inside an
A leg block: HEAD **PASS** → fixed **FAIL** `A: stroke 0 lies inside block 2 (0.25,4.01,0.87,5.59 in 0.2,3.96,0.88,5.76)`. A short stroke covered by a later diagonal: HEAD **PASS** → fixed **FAIL** `K: stroke 3 is covered by later stroke 4`. `npm run check:lrt`: PASS.
(A first "covered" fixture of mine did not fail — two vertical bars at the same x are not
strictly nested — the gate was right to pass it; the fixture was replaced.)

### WR-04: a failed merge left a written kit behind

**Commit:** `16bf87e` — **Files:** `tools/merge-into-kit.js`
**Change.** The kit is written to a staging file, re-read **from disk**, proven there, and only
then renamed into place alongside `kit.json`; every assertion now runs before publication.
**Evidence.** Fresh overlay, two forced failures (duplicate entries; mesh-name clash): at HEAD
both exited 1 **leaving `kit.glb` + `kit.json`**; fixed: exit 1, **nothing left**, `wroteBeforeFailing: false`. `check-merge-contract`: 16/16 PASS. (The contract gate caught a bug in my own first attempt — a staging name without `.glb` made the writer emit a `.gltf` + `.bin` pair.)

### WR-05: three copies of the map-name predicate, one dead, one out of scope

**Commit:** `d5b9906` — **Files:** `toolkit/lib/verify.js`
**Change.** One exported predicate, `servedMapNameMatches(observed, expectedWorld, modName,
servedPath)`, used at both live sites; the dead closure is gone. **The `--map-name` expectation
stays hard-coded** (`metro`→"metro", `ampang`→"ampang"). The default boot's single allowance
(no `--map-name`: a body named after the build's own declared mod) now also requires the default
world's path. A `maps/null` in the failure message was corrected.

**Evidence.**
- Truth table on the exported predicate: 13/13.
- Real harness (serve + fresh-profile Chrome) on temp copies of `builds/ampang`:

| case | HEAD | fixed |
|---|---|---|
| boot `--map-name ampang` | PASS | PASS |
| boot `--map-name metro` on the Ampang build | FAIL `mapNameMatches` | **FAIL** `mapNameMatches` (serves "ampang", expected "metro") — an explicit world is never loosened |
| boot, no `--map-name` | PASS | PASS — the one documented allowance |
| boot, no `--map-name`, build declares mod `"bogus"` | — | **FAIL** — the allowance is exactly the declared mod name, nothing wider |
| select `--map-name metro` | **threw `modDeclaredName is not defined`** (the out-of-scope copy) | **FAIL** `mapNameMatches`, cleanly |
| select `--map-name ampang` | PASS | PASS |

- `check-select-gate`: all 15 assertions hold — control **PASS**; `swapped-worlds` **FAIL** with
  **exactly one** marker not true, `mapNameMatches` (`mapPathMatches` true; body "metro" at
  `maps/ampang`); the other four negatives fail on their intended markers.
- `check-title-gate`: exit 0 (control PASS; both leak negatives fail as intended).

### ORCH-01 (added finding): stride-6 order documented the wrong way round

**Commit:** `18c7012`
**Files:** `tools/schemas/map-schema.js`, `tools/capture-landmarks.js` (comment only), `docs/engine/map-city-kit.md`, `.planning/STATE.md`, Phase 12 `12-RESEARCH.md`, `12-05-SUMMARY.md` (dated correction appended), `12-VERIFICATION.md`.

**Verified from the engine, not taken on trust.** `Dd`, bundle byte 1235285 (read-only):
`m=c===6?2:-1, A=c===6?3:2, g=A+1, b=A+2`; then `VR.setFromAxisAngle(Cj,K)` with `K=t[U*c+g]`
and `hA.setScalar(V)` / `Z.height*V` with `V=t[U*c+b]`. So **stride 6 = `[assetIdx, x, yOff, z,
rotY, scale]`** — rotation at +4 (radians), scale at +5 — and stride 5 = `[assetIdx, x, z, rotY, scale]`.
**Change.** Comments and docs only; the generator was never touched (`data.js placements()` still
emits rotY at +4, scale at +5; the code diff is comment-only). **Remaining mentions of the wrong
order that I did not change:** `.planning/phases/13-…/13-UI-SPEC.md:283` ("agrees with field 5 =
scale" — forbidden directory) and the archived v1.0 research under `.planning/milestones/`
(`01-RESEARCH.md:34,37,38,44`, `06-RESEARCH.md:11`) — see §5.

### IN-01 / IN-02 / IN-03 (cheap Info items)

- **IN-01** `f8a39a3` — `tools/check-lrt-text.js`: comment corrected. Measured: the observation
  bbox is forma-native — `name_sign` spans index 2 by **5.296 m** (15.50→20.80) and index 1 by
  0.70 m — so `bbox_*[2]` *is* height and the code was right; only the GLB export is Y-up. Check: PASS.
- **IN-02** `d960293` — `tools/check-capture.js`: the `--json` verdict is emitted from one
  point, always the last stdout line, in both branches. `RESULT: unmutated`, 333/333; `--json` =
  exactly one JSON line, last; a partial temp copy → exit 1, exactly one JSON line
  (`ok:false, missing:330`); `--selftest`: PASS.
- **IN-03** `e594022` — `tools/check-lrt-bands.js`: decodes the **deployed** station node and
  requires the same rows with the same triangle counts as the persisted source. Build copy whose
  kit ships Cahaya's mesh under `twr_lrt_cempaka`: HEAD **PASS** → fixed **FAIL**
  `twr_lrt_cempaka:deployed: … does not carry the source's rows — row 51`. Control PASS.

## 2. Not verified, or verified less than fully — stated plainly

- **No in-game re-capture.** `capture-landmarks` was not re-run (not in the requested gate list).
  The shipped geometry is byte-identical, so its imagery cannot have changed, but that is an
  inference from a hash, not a new capture.
- **`build.js` was not run against `mods/ampang`.** A live `landmark:build` overwrites a tracked
  `.opt.glb`; it was exercised in a plain-copy sandbox instead (CR-01 evidence). Its `--no-merge`
  path is unchanged and untested.
- **The negative fixtures are one-off probes on temp copies**, not committed gates. Their scripts
  are outside the repo at `C:\Users\C-Fu\AppData\Local\Temp\opencode\gsd12-scratch\` (safe to delete).
- **WR-05's suggested "declared == observed" assertion was not added.** The harness serves the
  on-disk file itself, so the check cannot fail end-to-end and cannot be proven; the served-path
  condition on the allowance was added instead.
- **`check-forma-part.js` fails, before and after** (`minTris 2000` vs KL Tower's real 1 702).
  It is not wired to any npm script and was not in the review; left as found (§4-E).
- **`check-minimap-landmarks --json` prints one non-JSON line first** ("tiles written…", from the
  generator during the derivation fixture). Pre-existing; `inspect-verdict` reads the last line,
  so it is unaffected. Not in the review; not fixed.
- **Where the review's own text was inaccurate**, I followed the code rather than the review:
  `docs/engine/asset-conventions.md:23` states a captured lint ceiling of **27 680**, not 8 000
  (8 000 is the landmark target in `check-landmarks.js`; unchanged); and `build.js` at HEAD
  *already* exited 1 on a failed step — the real gap was that the merge had already published.
- **A concurrent foreground session committed to `master` throughout** (Phase 10/13 docs). I
  committed by explicit file list only; nothing of theirs was staged by me.
- **My own mistakes, all reverted with nothing committed:** a staging name without `.glb` (caught
  by the merge contract gate); two name clashes and one undefined identifier in my own edits
  (caught by syntax checks and the live sandbox before commit); one shell mistake restored
  `forma-build.js` to HEAD before I had re-applied WR-02 — the edits were simply re-applied and
  re-proven, one finding per commit.

## 3. Determinism and regeneration

- `merge-into-kit.js` re-run: `kit.glb` and `kit.json` **byte-identical** on the second run;
  `kit.glb` identical to the reviewed file (SHA-256 `36FDC659…E82C26`).
- `--snapshot` (the landuse baseline) is deterministic in content except its `recorded` date.
- No other generator was re-run; `generate-map` / `generate-minimap` were not changed.

## 4. Needs a decision (yours, not mine)

None of these is a red gate today. Each needs a geometry change or a product call, so nothing was done beyond measuring and (where a gate could see it) making the gate see it.

- **A. The triangle metric.** The gate budgets **drawn** triangles (index count / 3) — the
  captured kit's convention and the engine's own LOD count — so Saloma is 4 970 and **nothing is
  over**. If you want the budget defined on vertex-buffer size instead, Saloma (19 880) is over
  and Batu Caves (6 900) / KL Tower (6 808) are not — but that is a *memory* budget, not a
  triangle count, and under it the stations would read *lower* than they really draw. Say which
  you want; the gate already prints both (§0), and I have not changed the budget or the metric to
  make anything green.
- **B. The three stations are drawn twice over.** `normalize.js` puts two index triplets on every
  row triangle (lines ~195–196 and ~214–216 both push), so each station submits 7 612 / 6 856 /
  7 836 triangles for 3 806 / 3 428 / 3 918 distinct ones. Cheapest credible reduction: delete
  one of the two pushes, rebuild the three stations, merge, redeploy — drawn counts halve, the
  triangle set is unchanged (verified: every extra triplet is an identical duplicate), and
  `twr_lrt_pandan_indah` drops from 97.9 % of the budget to ~49 %.
- **C. Six landmark nodes carry a 4–6× bloated vertex buffer.** The pre-12-05 normalizer copied
  every material primitive's whole corner buffer: Saloma has 44 730 unreferenced vertices of
  59 640, Batu Caves 17 250 of 20 700, KL Tower 15 318 of 20 424. Cheapest credible reduction: a
  `weld()`/compact pass (it brought Saloma to 10 357 referenced vertices in a replay) — no
  re-authoring.
- **D. The station aprons repainted 22.5–22.7 % of each station footprint** (B channel only; R and
  G identical; no road pixel changed) against the pre-station landuse. The baseline now records
  the current state, as the original baseline already did for the centre pixel, with this
  measurement in its `notes`. Whether that is an explicitly recorded **allowance** is your call.

## 5. Deferred, with reasons

- **IN-04** — stale `sign_lrt_*` keys and tri counts in `12-04-SUMMARY.md`. **Dated correction
  (2026-12-05):** that summary's "2 636 / 2 524 / 3 518 tris" matches neither the reviewed
  declaration (3 132 / 2 972 / 3 480) nor the shipped geometry; the stations **draw**
  7 612 / 6 856 / 7 836 (3 806 / 3 428 / 3 918 distinct, see §4-B), and they are named
  `twr_lrt_*`, not `sign_lrt_*`. History was not rewritten.
- **Wrong stride order in files I must not touch** — `13-UI-SPEC.md:283` (Phase 13 directory) and
  the archived v1.0 milestone research. Needs their owner.
- **Permanent negative fixtures** for CR-01 / CR-02 / CR-03 in the style of
  `check-landmark-pack.js` — done as one-off proofs; worth making permanent.
- **`check-forma-part.js`'s stale `minTris`** and **the stray non-JSON line in
  `check-minimap-landmarks --json`** — out of the review's scope.
- **Batu Caves' colouring** — untouched, as instructed (its `_MATID` carries only rows 0 and 24).

## 6. Final gate run (2026-12-05, on `master` after the redeploy)

`builds/ampang` was redeployed first (`node toolkit/index.js deploy mods/ampang builds/ampang --map
ampang`, exit 0, about 1 s, manifest `deployedAt: 2026-12-05T09:32:15.586Z`): its `kit.json` had
gone stale when CR-01 regenerated the overlay's. The deployed `kit.glb` is byte-identical to the
overlay's (SHA-256 `36FDC659…E82C26`). The user's `serve` on port 8899 was not stopped or used;
while the directory was rebuilt it could have answered 404 for about a second.

The six requested gates:

| # | command | result |
|---|---|---|
| 1 | `node tools/run-verify-gate.js` | **PASS 10/10, exit 0** (115 s) — `ampang/title`, `ampang/select`, `ampang/direct-url`, `ampang/walk`, `ampang/drive`, `metro/boot`, `metro/walk`, `metro/drive`, `metro/direct-url`, `serve-contract` |
| 2 | `node tools/check-landmarks.js --mod mods/ampang --all --build builds/ampang --strict-ground` | **PASS**, 9 landmarks, 0 failures, exit 0 (table in §0) |
| 3 | `node tools/check-landmark-pack.js` | **PASS** — `good:pass(0) drop-station:pass(1) rename-tower:pass(1) strip-matid:pass(1)`, exit 0 |
| 4 | `node tools/check-minimap-landmarks.js` | **PASS** — `ampang:9/9 dots 9/9 ground metro:9/9 dots 9/9 ground derived=true bounds=true landuse=true`, exit 0 |
| 5 | `npm run check:lrt` | **exit 0** — `lrt-bands` PASS (each deployed station carries its source's rows: 7 612 / 6 856 / 7 836), `lrt-names` PASS ×3, `glyph-legibility` PASS |
| 6 | `npm run check:capture` | `checked 333 / matched 333`, **`RESULT: unmutated`**, exit 0 |

Every other gate the fixes touch, re-run in the same pass:

| gate | result |
|---|---|
| `npm run check:landmark-kit` (overlay **and** deployed build) | PASS — 220 kit-name-form mesh nodes, 0 orphans, 9 table landmarks |
| `check-merge-contract` | PASS, 16/16 |
| `check-forma-build-contract` | PASS |
| `check-gltf-validator` | PASS (`validator: skipped (not installed)` — the honest state on this machine) |
| `check-cli-contract` | PASS |
| `check-forma-install` | PASS |
| `check-requirements-12` | PASS, 11 requirements |
| `check-select-gate` | PASS, 15/15 (§1 WR-05) |
| `check-title-gate` | exit 0 |
| `check-serve-contract --self-check` | PASS |
| `check-capture --selftest` | PASS |

Nothing in this run was turned green by raising a budget, adding an exception, or re-authoring
geometry; the one red gate that appeared on the way (`check-landmark-kit --build`: `stale-build`)
was resolved by redeploying, which is what it asks for.

Housekeeping. Under `builds/` I removed everything of mine: the 29 `verify-artifacts/run-*`
screenshot folders my 29 verify calls produced and `builds/forma-build` (created by my run of the
contract gate). Left in place: the `verify-neg-*` fixture dirs (including the title gate's two),
the foreground session's `shell-ui-prefix` / `ui-fix-10`, the pre-existing `builds/rowcheck`, and
all 12-04 evidence files. Every temp copy a probe made was removed as the probe finished. One
thing worth knowing: `verify()` cannot delete its fresh Chrome profile on Windows while Chrome
still holds it, so it leaks one `tk-verify-*` folder per run — I removed my 29; **477 from earlier
sessions remain** in `%TEMP%`. The probe scripts and the raw gate outputs (34 files, 0.3 MB) are
outside the repo at `C:\Users\C-Fu\AppData\Local\Temp\opencode\gsd12-scratch\` (safe to delete).
`captures/live/`, the overlay bundle and the Phase 13 directory were never written.

---

_Fixed: 2026-12-05_
_Fixer: OpenCode (gsd-code-fixer)_
_Iteration: 1_
