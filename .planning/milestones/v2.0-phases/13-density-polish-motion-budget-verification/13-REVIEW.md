---
phase: 13-density-polish-motion-budget-verification
reviewed: 2026-12-06T00:00:00Z
depth: deep
files_reviewed: 38
files_reviewed_list:
  - toolkit/lib/verify.js
  - toolkit/lib/pixels.js
  - toolkit/lib/serve.js
  - toolkit/index.js
  - toolkit/lib/forma-build.js
  - tools/check-perf-budget.js
  - tools/check-perf-gate.js
  - tools/generate-map.js
  - tools/capture-landmarks.js
  - tools/check-landmark-features.js
  - tools/check-motion-gate.js
  - tools/check-density.js
  - tools/check-sign-rows.js
  - tools/shots.js
  - tools/run-verify-gate.js
  - tools/probe-led-breath.js
  - tools/probe-sign-instancer.js
  - tools/report-traffic-density.js
  - tools/check-requirements-13.js
  - tools/check-batu-caves.js
  - tools/check-lrt-statics.js
  - tools/build-lrt-stations.js
  - tools/landmarks/data.js
  - tools/landmarks/normalize.js
  - tools/landmarks/build.js
  - tools/landmarks/glyphs.js
  - tools/landmarks/saloma.forma
  - tools/landmarks/saloma-lod1.forma
  - tools/landmarks/batu-caves.forma
  - tools/landmarks/ampang-point.forma
  - tools/landmarks/ampang-point-lod1.forma
  - tools/landmarks/lrt-train.forma
  - tools/merge-into-kit.js
  - tools/schemas/map-schema.js
  - assets-src/perf/perf-ceiling.json
  - package.json
  - docs/engine/map-city-kit.md
  - docs/modding-guide.md
findings:
  critical: 5
  warning: 10
  info: 3
  total: 18
status: findings
---

# Phase 13: Code Review Report

**Reviewed:** 2026-12-06
**Depth:** deep
**Files Reviewed:** 38
**Status:** findings

## Summary

Adversarial review of Phase 13 (13-01…13-06, gap closure, per-adapter perf
follow-up; diff base `5e74ebe`). The density generator, sign emitter, kit
contract, determinism, and capture immutability hold up well under probing
(see Verified-good). The perf gate and the VER-03/VER-04 evidence harness do
not: I found five independently provable **false-PASS** paths — a ceiling can
be raised or have terms deleted and still validate, `perf` PASSes with no
ceiling at all, software adapters can evade classification if the marker sits
in `device`/`vendor`, the GPU key collapses distinct same-architecture cards,
and the Batu Caves feature region covers ~74 % of the frame so ambient city
colour alone satisfies its thresholds. Cross-GPU comparison is therefore
**not** impossible as claimed: selection is exact by key string, but the key
itself (`vendor|architecture|device`, with `device:""` on both recorded
entries) cannot distinguish two different Ampere or Gen-9 parts.

On the gap-closure question specifically: the **numeric thresholds did not
change** between 13-05 (`726ee84`) and HEAD (only stricter `> 0` guards were
added to the KL assertion — verified by diff). The pose/geometry fixes
(batu-foot 45 m/14 m, green band row 18 recentred/thickened 1.3 m, station
44→36 m stand, Ampang LOD1 rings carrying `terrace_strip`, KL north-elevated
pose after a measured south occlusion) are legitimate and documented. The
erosion is in **region derivation**, not numbers: Batu's region is the union
bbox of statue+bands, Saloma's feature region is a fixed frame fraction, and
the LED motion box is the bbox of every cyan/magenta pixel in the frame
(~86 % of the frame by the committed evidence's own arithmetic). Necessity
findings were not assessed (reference file not loaded in this pass).

All probes below were run read-only against HEAD and cleaned up;
`npm run check:capture` passes (333/333, `captures/live/` unmutated), and no
source file was modified by this review.

## Critical Issues

### CR-01: Tampered perf ceiling accepted — limits can be raised or terms deleted

**File:** `toolkit/lib/verify.js:483-496`
**Issue:** `validatePerfCeilingEntry` only refuses a ceiling **below**
`captured` (a stricter limit — the harmless direction). It never recomputes
the expected ceiling from `captured` + `margins`, so **raising** limits is
accepted, and the checks are skipped entirely when a `captured` term is
missing/non-numeric. The stutter term is not validated at all: it can be
deleted (removing the failing term from NVIDIA-entry runs) or set below
captured. Proven with `loadPerfCeiling` on mutated copies of the committed
file (all ACCEPTED): `ceiling.callsP95=340, intervalP95Ms=184.8,
stuttersPerSecond=7`; `delete ceiling.stuttersPerSecond`;
`delete captured` + `callsP95=9999`; `captured` zeroed + `callsP95=9999`;
`ceiling.stuttersPerSecond=0.001` vs captured `0.1`. The recorder
(`tools/check-perf-budget.js:80-90`) derives `ceil(captured×1.15)` /
`round2(captured×1.10)` / `captured×2+0.5`, but no loader ever checks that
derivation — the derivation exists only at record time.
**Fix:** In `validatePerfCeilingEntry`, require all `captured` terms numeric,
require `margins` to be exactly `{drawPct:15, framePct:10}` (or validate
against the recorded values), recompute the expected ceiling and require
equality (integer calls; `round2` for interval/stutter), and require the
stutter term's presence to match the vsync-floor rule
(`|intervalP95−modal|<=1` ⇒ present, else absent). Any mismatch →
`insufficient: ceiling … does not match its recorded derivation`.
**Prove it:** add the five mutants above as cases in
`tools/check-perf-gate.js`; each must FAIL with an `insufficient:` ceiling
error. Re-run the probe script against the patched loader.

### CR-02: `perf` scenario PASSes with no ceiling at all

**File:** `toolkit/lib/verify.js:641-652,1629-1630`
**Issue:** Ceiling validation runs only `if (opts.ceiling)`. Without it,
`ceilingPresent`/`sameGpu`/`drawCallsWithinCeiling` markers are never set,
and the verdict (`errors empty && every *present* marker === true`) PASSes
on evidence markers alone. This contradicts the scenario's own contract at
`verify.js:421-423` ("missing ceiling … never a PASS") and D-15. The 11-row
gate is currently safe only because `tools/run-verify-gate.js:34` hardcodes
the ceiling path; `tools/check-perf-gate.js:51` and the baseline recorder
(`tools/check-perf-budget.js:45`) both depend on ceiling-less PASS, so the
hole is load-bearing. Any future caller that forgets `opts.ceiling` gets a
silent PASS.
**Fix:** Fail closed by default: when no `opts.ceiling` is supplied, push
`insufficient: no ceiling supplied` and set `ceilingPresent:false` — unless
an explicit `opts.recordBaseline === true` (recorder only) is passed, in
which case record `ceilingPresent:false` in the artifact as a *measurement*,
never a gate PASS. Update `check-perf-gate.js`'s measured run to pass the
explicit flag.
**Prove it:** `verify('builds/ampang', {scenario:'perf', mapName:'ampang'})`
without ceiling must FAIL; with the committed ceiling it must PASS (NVIDIA
or Intel key as applicable).

### CR-03: Software rasteriser detection ignores `vendor` and `device`

**File:** `toolkit/lib/verify.js:427-444,587-600`
**Issue:** `isSoftwareAdapter` tests only `architecture` + `description`.
Proven: `isSoftwareAdapter({vendor:'google', architecture:'',
device:'SwiftShader Device', description:''}) === false` and
`gpuNotSoftwareMarker(…, false) === true` — i.e. a SwiftShader-class adapter
reporting through `device` (or `vendor`) PASSes the `gpuNotSoftware` marker
and its frame pacing is compared against a hardware ceiling. The self-check
in `tools/check-perf-gate.js:118` only feeds a synthetic adapter with
`swiftshader` stuffed into `architecture`, so it cannot catch this.
**Fix:** Test all four info fields:
```js
return /swiftshader|llvmpipe|softpipe|cpu adapter|software/i.test(
  `${info.vendor||''} ${info.architecture||''} ${info.device||''} ${info.description||''}`);
```
Also require `vendor` and `architecture` non-empty for `identified`
(currently any field `!== undefined` counts, including `""` — see CR-04).
**Prove it:** pure-function cases with swiftshader/llvmpipe in each single
field must all classify software; add them to `check-perf-gate.js`.

### CR-04: GPU key collapses distinct cards — cross-GPU comparison is possible

**File:** `toolkit/lib/verify.js:432-435,587-600`; `assets-src/perf/perf-ceiling.json:15,80`
**Issue:** `gpuKeyOf` is `` `${vendor}|${architecture}|${device}` `` and both
committed entries record `device:""` and `description:""` (Chrome leaves
them empty). Any two Ampere parts (RTX 3070 vs 3090) or Gen-9 Intel parts
(HD 530 vs 630) therefore share one key, select each other's ceiling, and
compare frame pacing across different hardware — exactly what D-15 forbids.
Selection *by string* is exact (`selectPerfCeiling`, `verify.js:518-526`);
the key itself is too coarse to make the "never compare across GPUs" claim
true. `identified` compounds it: empty strings satisfy
`i.vendor !== undefined`, so key `"||"` is a legal identified adapter.
**Fix:** (a) refuse empty `vendor`/`architecture` as unidentified;
(b) extend the key with `description` when present; (c) since no field
available from `adapter.info` in this Chrome build distinguishes same-
architecture parts, record that residual ambiguity explicitly in each
ceiling entry's `notes` and in `13-VERIFICATION.md` — or gate on an
additional recorded fingerprint (browser UA is already recorded but not
compared). Do not claim impossibility the key cannot deliver.
**Prove it:** `gpuKeyOf` on two synthetic differing devices with empty
`device` fields currently collides; after the fix, empty-vendor/arch
adapters fail `gpuIdentified`, and the ceiling notes state the granularity.

### CR-05: Batu Caves feature region covers ~74 % of the frame — thresholds pass on ambient city

**File:** `tools/check-landmark-features.js:147-152`
**Issue:** The region is the projected bbox of rows `[26,25,43,18,16,17]` —
row 43 is the 40 m gold statue, so the union box spans statue+bands+gopuram.
Committed gap-closure evidence (`landmark-features-gapclosure.json`):
region `x 26…1238, y 0…566` (~686k px, 74 % of 1280×720), `union=185344`,
`amber=167026` against thresholds `union>=2000, amber>=400, red>=250,
green>=250`. Remove the rainbow bands (rows 26/25/18/16/17) and keep only
the statue: the box barely shrinks and ordinary city amber/red/green pixels
inside it still clear every threshold by two orders of magnitude. The
self-check mutant desaturates the *whole frame* (city included), so it
cannot detect this. The geometry gate (`tools/check-batu-caves.js`) is
rigorous per-band; this VER-03 assertion is not.
**Fix:** Project **each band row separately** and count hue inside that
row's own projected box (intersected with the foot-frame area), requiring
per-row minima; keep the statue (row 43) assertion separate. Add a
self-check mutant that greys only the band rows' projected boxes.
**Prove it:** with bands greyed but statue/city intact, the patched checker
must FAIL `batu-colour-counts`; with the committed frame it must PASS with
per-row counts far above minima (publish them in metrics).

## Warnings

### WR-01: Saloma feature region is a fixed frame fraction; lattice count is a max over ~144 rows

**File:** `tools/check-landmark-features.js:166-178`
**Issue:** Despite the header ("geometry-derived region"), Saloma uses
`regionStats(img, 0.2, 0.35, 0.8, 0.65)` and takes the **maximum**
`rowPeaks` count over every row in `y ∈ [0.4,0.6]`. Any row with 12 luma
peaks (rain, background towers, the bridge) satisfies `bestPeaks>=12`
(evidence: 69). The fascia could be missing and the assertion still pass on
background structure inside the fixed box.
**Fix:** Derive the region from the deployed Saloma rows 15/17 via
`rowWorldBox` + `projectBox` (the pattern already used for Batu/stations),
and score lattice peaks inside that projected box, median over rows rather
than max.
**Prove it:** mutant with the fascia strip greyed (background intact) must
FAIL `saloma-led-or-lattice`.

### WR-02: LED motion box is the bbox of all cyan/magenta pixels — ~86 % of frame

**File:** `tools/capture-landmarks.js:542-553`
**Issue:** `ledBox` bounds every lit cyan/magenta pixel in the whole frame
±8 px. Committed gap-closure evidence: `changedPx=65881` at
`changedPct=8.328` ⇒ box ≈ 791k px = **86 % of the frame**. The "target"
region is thus mostly non-Saloma pixels; the non-target arm (which guards
`camera_moved`) only sees the remaining 14 % edges. The control pair
mitigates (same box), and the peak-targeted `t0` (fitted peak → trough at
+2.0 s with the measured 4.0 s period) is a legitimate phase choice with
thresholds unchanged (`ledPct` floor 5) — but the region choice still lets
any animated neon inside the box contribute to both arms. The same
whole-frame pattern duplicated in `tools/check-motion-gate.js:17-38`
(`hueLitBox`) inherits the flaw.
**Fix:** Derive `ledBox` from Saloma rows 15/17 geometry (projected via the
recorded pose) or from the live `city:landmarks:3` instance bbox already
read at `capture-landmarks.js:472-481`; keep ±8 px padding.
**Prove it:** publish box area in `motion.json`; after the fix it should be
a fascia-sized fraction (<40 %), and the control/motion percentiles should
be recomputed against it.

### WR-03: KL Tower silhouette passes with a degenerate `abovePod = 1`

**File:** `tools/check-landmark-features.js:210-239`
**Issue:** `widthAt` walks ±45 px from the axis looking for a luma gradient
≥14; when no edge is found it returns ~1. Committed evidence:
`abovePod=1` — the above-pod shaft edge was never measured, yet
`podW >= 1.3*abovePod` passes trivially. `wBase=84, wMid=27, podW=91`
look real, but one of three arms is vacuous in the passing evidence, and
the ±45 px search can lock onto neighbouring buildings from the new
north-elevated pose.
**Fix:** Require `abovePod >= 3` (and `wBase/wMid/podW` within plausible
pixel bands) as validity conditions, recorded distinctly from the ratio
assertions (`kl-tower-silhouette-invalid` vs `-taper`).
**Prove it:** the current committed frame must either measure a real
`abovePod` under the tightened search or FAIL invalid — either outcome is
more honest than a vacuous pass.

### WR-04: Sign facade rule is circular; ~92 % of signs use a fictional 21 m facade, 20 signs sit inside buildings

**File:** `tools/generate-map.js:985,1013-1021,1072-1080`; `tools/check-sign-rows.js:104-122`
**Issue:** `facadeFor` falls back to `FALLBACK_FACADE_H=21` when no building
is within 30 m on the same side; measured on the committed map, **459/474**
signs carry `facadeHeight == 21` in `sign-meta.json`, 206 have no building
≤30 m and no filler ≤25 m, and **20 signs lie inside a building footprint**
(rotated-rect test; e.g. row 40 `sign_12` at (−227,−637) inside a
35.5×10.8 m, 26.2 m building). `check-sign-rows.js` then validates the
facade rule against the meta file's own `facadeHeight` — self-certifying.
Mount clamp (`yOff ≤ facadeH − h/2`) and the 0.35× height rule are checked
against a facade that mostly does not exist; the KLCC-ring signs (≈210 at
4.5 m spacing) float around a cleared plaza with no facade at all.
**Fix:** Generator: skip a sign whose (x,z) lies inside any building/filler
footprint, and require a real facade within 30 m (or explicitly pole-mount
ring signs with a documented free-standing intent). Checker: recompute
facade height from `map.json` buildings (nearest same-side building), never
from `sign-meta.json`.
**Prove it:** after regeneration, inside-footprint count = 0 and the
checker's independent facade derivation agrees with meta on the surviving
signs; `node tools/check-sign-rows.js` PASS with `fallbackWindows` facade
count reported as 0.

### WR-05: `check-requirements-13.js` can never pass VER-03 — hardcoded `proved:false`

**File:** `tools/check-requirements-13.js:33`
**Issue:** `VER-03: {…, proved: false}` is hardcoded, so once VER-03 is
ticked in `REQUIREMENTS.md` the gate ALWAYS fails with "no PASS gate
artifact" — verified by running it on HEAD (exit 1), even though
`landmark-features-gapclosure.json` (verdict PASS) exists in evidence and
was never read by the script. Phase close-out shipped with its own
requirements gate red.
**Fix:** `proved: !!(readEv('landmark-features-gapclosure.json') || readEv('landmark-features-13.json'))?.verdict === 'PASS'` (guard the optional chaining for a null read), or read markers with all five features true.
**Prove it:** `node tools/check-requirements-13.js` exits 0 on HEAD;
mutating the evidence verdict to FAIL makes it exit 1.

### WR-06: Perf evidence edges — ratio-only resolution check, `--repeats 1` baselines, unguarded parse, hardcoded PASS row

**File:** `toolkit/lib/verify.js:900-908`; `tools/check-perf-budget.js:147,165,187-188`
**Issue:** (a) `resolutionStable` only checks `maxH/minH <= 1.02` — a stable
480p buffer passes against a ceiling recorded at 720p (the run pins
1280×720/dpr=1 in the URL, but adaptive-DPR failure or an engine cap would
go unflagged; the ceiling's `drawingBuffer {720,720}` is never compared).
(b) `--repeats` accepts 1 (median of one run, `noisePct` 0) — a one-shot
baseline can be recorded and gains authority. (c) `checkAmpang` does a bare
`JSON.parse(fs.readFileSync(CEILING))` before calling `verify`, so a
malformed ceiling throws as HARNESS ERROR (exit 2) instead of a FAIL row.
(d) The metro display row is hardcoded `verdict:'PASS'` (`:165`) even when
the selected entry is missing (nulls) — misleading in the printed table.
**Fix:** require `minH === 720` (or equality with the selected entry's
`drawingBuffer`) for `resolutionStable`; enforce `--repeats >= 3`; wrap the
parse and emit the `insufficient:` FAIL JSON; derive the metro row verdict
from entry presence.
**Prove it:** truncated ceiling file → FAIL row exit 1 (not 2);
`--repeats 1` refused; missing-adapter run shows a non-PASS metro row.

### WR-07: Actual-pose recording applied only to derived close frames, not main shots

**File:** `tools/capture-landmarks.js:1129-1138` (close) vs main-shot path
**Issue:** Gap closure added `readPose` (settled actual pose) only for the
batu-foot close frame, explicitly because "the focus return can differ from
the render camera". The main frames the KL-tower and Ampang-Point checkers
project from still use the `focusLandmark` return frame
(`capture-landmarks.json` `frame`). The run-to-run region variance that
motivated the fix therefore remains on exactly the assertions that use
projected regions from main frames (KL silhouette axis, Ampang region).
**Fix:** After the settle+shot for **every** frame (main, clean, close,
fascia, stationClose), overwrite the recorded frame with `readPose(page)`
when available, keeping the focus-return as a diagnostic field.
**Prove it:** two consecutive captures produce identical recorded poses for
main frames (within rounding) and unchanged checker verdicts.

### WR-08: Motion self-check cases pass for the wrong reasons

**File:** `tools/check-motion-gate.js:111,122,143-144,154`
**Issue:** (a) `led-control-failed` case: `pass = nd.changedPct >= ledPct`
(outer threshold 5) but the recorded `failMode` is `led_period_alias`, not
`led_control_failed` — inside `ledVerdict` the threshold is recomputed from
the noisy control (42 %), so the mode naming under test is never exercised;
committed evidence shows exactly this mismatch. (b) `camera-moved` case
injects `matrixDiff=0.5` synthetically; its own metrics admit the pixel arm
does not catch a 12 px shift (2.85 % < 4.04 % calibrated tolerance), so the
case proves only that the *simulated* arm works. (c) `same-phase` pass
expression accepts `mode === null` — a future formula change that makes
the control pair PASS as motion would still "pass" if pct < threshold.
**Fix:** Assert `mode` equality in every case (not just pct), pass the
outer `ledPct` into `ledVerdict` instead of recomputing, and add a real
camera-moved case by shifting the *recorded matrix* fixture through the
same code path capture uses, labelled as such.
**Prove it:** `node tools/check-motion-gate.js` cases show
`failMode === 'led_control_failed'` for case 4 and each case's verdict
equals its named mode.

### WR-09: Generator latent failures — adjacency repair gives up silently; district assignment can dereference undefined

**File:** `tools/generate-map.js:504-525,556-576`
**Issue:** The adjacency-repair loop makes at most 40 passes, fixing one
violation per pass, then exits **without asserting** the constraint holds
(the committed map passes `check-density`, so this is latent). District
`assignRows` destructures `plan[k]` for every row with no length guard —
if the global pools cannot fill a district (possible after density
changes), it throws a raw `TypeError` instead of a named generator error.
Repair also re-checks only road clearance for the replacement variant's
radius, not spawn/landmark clearings.
**Fix:** After the repair loop, recompute violations and `throw` naming
the count; guard `plan.length === rowList.length` with a named error;
re-check `inClearing`/spawn in the repair candidate filter.
**Prove it:** temporarily seed a map whose repair needs >40 passes (unit
fixture) and observe a named throw, not a silent emit.

### WR-10: Recorded baseline artifacts are not committed — ceiling entries are unauditable from the repo

**File:** `assets-src/perf/perf-ceiling.json:57-61,123-127`; `tools/check-perf-budget.js:43-46`
**Issue:** Both entries' `artifacts[]` point at
`builds/verify-artifacts/perf/perf-metro-*.json` (gitignored). The NVIDIA
entry was **re-recorded** for schema 2 (captured `intervalP95Ms` 16.8,
ceiling 18.48 + stutter 0.7 — different from the 13-01 recording of 33.2 /
36.52), and its numbers are internally recorder-shaped (roundings, noise
percentages), but no committed artifact lets a reviewer verify
`captured {callsP95:29, intervalP95Ms:16.8, trianglesP95:2163811,…}` or
that the three repeats agreed. The committed per-adapter evidence contains
Ampang *comparison* runs only. The Intel entry is likewise unverifiable
beyond the Ampang run at ratio 0.80–0.84.
**Fix:** Commit the metro baseline artifacts (or at minimum their sha256 +
the median derivation inputs) alongside each entry, e.g.
`assets-src/perf/baseline-<adapterKey>.json`, and reference them from
`artifacts[]`. Have `check-perf-budget --record-baseline` copy them there.
**Prove it:** a reviewer can recompute both ceilings from committed files
with `node -e` medians matching `captured`/`ceiling` exactly.

## Info

### IN-01: No `--out`/`outPath` containment — acceptable for local CLI, undocumented

**File:** `tools/capture-landmarks.js:683`; `toolkit/lib/verify.js:1648-1651`; `tools/check-landmark-features.js:115-118`
**Issue:** `--out`, `opts.outPath`, and manifest image paths are used
verbatim (any absolute/relative path on the developer's machine); the
feature checker will `decodePng` any absolute path a manifest names.
Writes from `generate-map.js` and `check-perf-budget.js` are correctly
confined to the repo/`builds/`, and probes use `os.tmpdir()` + `freePort()`
(never 8899). This is a local-dev tool invoked by the repo owner, so the
risk is a confused-deputy footgun, not a remotely reachable sink.
**Fix:** Optional hardening: resolve `--out` under the repo root and refuse
escapes; keep the behaviour for the documented `builds/…` defaults.
**Prove it:** `--out C:\Windows\…` is refused with a named error.

### IN-02: Saloma comment drift (row 20 vs actual 17) and LOD1 drops the roof strips

**File:** `tools/landmarks/saloma.forma` (crownstrip comment); `tools/landmarks/saloma-lod1.forma`
**Issue:** The forma comment says `neon_crown -> row 20`, but `data.js`
maps it to 17 and the deployed GLB carries only rows {0,15,17} — comment
only, geometry correct. LOD1 carries fascia+crown but not the `neon_cyan`
roof strips (LOD0-only, widened to 1.4 m in 13-05): at LOD1 distances the
roof cyan disappears while fascia magenta remains — a real LOD0/LOD1
appearance inconsistency, acceptable as LOD simplification but unrecorded.
**Fix:** Correct the comment to row 17; note the LOD1 roof-strip omission
in `data.js` Saloma notes or carry the strips into LOD1 like Ampang's rings.
**Prove it:** grep comment matches `materialRows`; LOD1 GLB row set matches
LOD0's lit rows.

### IN-03: Dead legacy-buildings accumulation kept for RNG-stream preservation

**File:** `tools/generate-map.js:380-417`
**Issue:** The legacy building loop still runs and pushes to
`legacyBuildings` which is immediately `void`ed — retained (documented) so
downstream `rand()` draws don't re-roll. Correct but obscure: a future
cleanup that deletes the loop silently re-rolls towers/fillers/lamps/props.
**Fix:** Replace the array accumulation with a comment-only loop (or a
`advanceLegacyStream()` helper) so the stream-preservation intent survives
without dead data.
**Prove it:** regenerated map hash unchanged after the refactor
(`98b2a4ed…`).

## Verified-good

- **Determinism:** sandbox regeneration of `map.json` is byte-identical to
  the committed file across two runs (sha256 `98b2a4edfc6a…3930`, generated
  `git status` clean); `sign-meta.json` likewise. `check-sign-rows.js`
  self-check includes a two-run hash comparison.
- **Sign emitter (data-level):** 474 signs; mount deviation max 1.44 m
  (pinning holds over all rows); scale ∈ [0.7,1.3], rotY ∈ [0,2π];
  **0 heroes (tier2/3) on bad ev-indices** (235 heroes, 320 good indices);
  0 same-variant pairs ≤24 m; worst 80 m single-band share 50 % (≤55 %);
  0 signs within the 40 m spawn clearing. Stride-6 `[idx,x,yOff,z,rotY,scale]`
  is live-proven (`sign-instancer-probe.json`: observed rotY/scale match
  authored rows, swapped control detected), so the UI-SPEC field-order
  defect is genuinely resolved — in the engine's favour, not by schema edit.
- **Capture immutability:** `npm run check:capture` → 333/333 matched,
  `RESULT: unmutated`. Nothing in the diff touches `captures/live/` or the
  bundle; generator/probe writes are confined to `mods/…`, `builds/…`, or
  `os.tmpdir()`.
- **Schema-2 ceiling migration:** the Intel entry is preserved **verbatim**
  (field-for-field against the schema-1 file at `9126499^`, nested under
  `adapters`) and the recorder upserts by GPU key preserving other adapters
  (`check-perf-budget.js:119-137`; `46dfdae` diff confirms both entries
  coexist). Per-adapter selection is exact-by-key with `insufficient:`
  naming recorded keys (`verify.js:518-526`), and the pure-function
  selection case in `check-perf-gate.js:128-144` genuinely proves own-entry
  selection + legacy acceptance.
- **Perf evidence quality (where measured):** 40 s windows, 1806–2408
  frames, travelled ≥474 m, meanSpeed ≥11.7 m/s; NVIDIA Ampang run
  `callsP95 29/34, intervalP95 16.8/18.48, stutters 0.05/0.7` — honest
  margins, not near-misses massaged to pass. `--skip-perf` yields PARTIAL
  and never a gate verdict (`run-verify-gate.js:131,139`), and
  `insufficient:` errors fail rows (`:109-115`).
- **Kit contract:** every `twr_` node in the committed `kit.glb` has
  exactly **one primitive** with scalar `_MATID` (stations VEC4); measured
  tris equal `kit.json` and equal the `data.js` table for all landmarks
  incl. Ampang LOD0/LOD1 (5440/456), Batu (1518), train (486), tree (116 <
  150 budget). LOD1 Ampang rings carry row 15 in both LODs — the
  gap-closure geometry fix is real in the shipped GLB.
- **Threshold integrity:** feature/motion numeric thresholds are unchanged
  from 13-05 to HEAD (diff-verified except KL `>0` guards); gap closure
  fixed geometry/poses/rows (Batu green 48→18 with measured white-blowout
  rationale, station `S_name` 51→15 + `S_ice` 15→16 so the checker region
  is name-only, Saloma kind-2 rows 15/17), not numbers. Train half of
  VER-04 remains honestly `train_static` FAIL with verdict FAIL per D-12 —
  no re-thresholding; Saloma LED control pair is one measured period
  (4.0 s, fit R² 0.967) apart per D-14.
- **Density gates run clean on committed data:** `check-density.js` PASS
  (886 buildings, 6178 props, 272 wires, all exclusion/cap/band markers)
  and `check-sign-rows.js` PASS (474 signs) were executed during this
  review; trees measure 0/197 inside filler rects, min spacing 6.97 m.

---

_Reviewed: 2026-12-06_
_Reviewer: OpenCode (gsd-code-reviewer)_
_Depth: deep_
