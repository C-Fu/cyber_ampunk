// Modding guide — the get_modding_guide MCP tool payload. Compact agent-facing
// reference for modding the captured Threejs-Punk Drive build.

# Threejs-Punk Ampang Modding Guide

## Mod directory layout

A mod lives in `mods/<name>/`:

```
mods/<name>/
  mod.json              {"name": "<name>", "version": "0.1.0"}
  overlay/              files that mirror captures/live/ relative paths
    maps/metro/map.json   e.g. a modified map
    models/game/city/kit.json
```

The overlay is applied on top of a full copy of the capture at deploy time —
the pristine capture is never modified (guarded by a SHA-256 baseline).

## Schemas (7)

| Schema | Validates |
|---|---|
| `schemas/map.schema.json` | `maps/*/map.json` — placements are flat float arrays: stride 5 = [assetIdx, x, z, rotY, scale] (buildings/towers/props); stride 6 = [assetIdx, x, yOff, z, rotY, scale] (signs/landmarks); lamps 4, wires/screens/fillers 7. Stride enforcement lives in the zod source (`tools/schemas/`). |
| `schemas/kit.schema.json` | city kit: palette (61 materials), buildings/towers with hull + lods, props, signs (blade/flat) |
| `schemas/missions.schema.json` | story missions (17) — rules: pace/slack/drift/time/zone/damage/crashes/minSpeed/topSpeed/noNitro/smash/chain |
| `schemas/races.schema.json` | checkpoint races (23) |
| `schemas/sigils.schema.json` | collectible sigils (54) |
| `schemas/playlist.schema.json` | radio playlist (15 tracks) |
| `schemas/voice-manifest.schema.json` | voice line manifest (155 lines) |

## The mod loop

list → validate → pack → deploy → verify:

| Step | CLI | MCP tool |
|---|---|---|
| list | (readdir) | `list_assets` |
| validate | `node toolkit/index.js validate <file>` | `validate_data` |
| pack | `node toolkit/index.js pack <mod>` | `pack_deploy` (pack + deploy) |
| deploy | `node toolkit/index.js deploy <mod> <build> [--map metro\|ampang]` | `pack_deploy` (pack + deploy) |
| serve | `node toolkit/index.js serve <build> --port 8899 [--host 0.0.0.0]` — stateless; document requests with an unknown `?map=` return 400 | (manual) |
| verify | `node toolkit/index.js verify <build> --scenario boot\|walk\|drive\|title\|select [--map-name metro\|ampang] [--direct-url] [--settle <ms>] [--num <name>]` | `verify_boot` (optional `scenario`, default `boot`) |
| serve contract | `node toolkit/index.js serve-contract <build>` (browser-free; the same checks the gate's last row runs) | — |
| gate | `npm run verify:gate` — the whole three-world matrix (metro, Ampang, putrajaya_test) plus the offline check chain in one command (`node tools/run-verify-gate.js`) | — |

Notes on deploy:

- `deploy` also validates that the overlay's `index.html` carries a `data-entry="/assets/<bundle>.js"` attribute and that the entry exists in the build, and writes `entry` into the manifest.
- Build kinds (each carries a `kind` in `<build>/mod-manifest.json`):

  | Command | Build | Worlds it carries |
  |---|---|---|
  | `deploy <mod> <build>` | capture + overlay modules/shell; the mod's `maps/` replace the capture's wholesale when it has any | whatever the mod ships |
  | `deploy <mod> <build> --map ampang` (or `deploy --ampang <build>`) | Ampang base: capture assets, the mod's `maps/` **replaced wholesale**, shell on top, entry rewritten | `maps/ampang/` (+ `maps/metro/` only if the mod ships one) |
  | `deploy --shell <build> [--from <dir>]` | title-only build: a verbatim copy of the overlay directory (no capture, no city assets) | none |
  | `deploy --pristine [--from captures/live] <build>` | verbatim capture copy, no overlay, no `mod.json`, no `data-entry`, no second tree (`kind: "pristine-capture"`) | `maps/metro/` only |

- **`deploy --pristine` is the capture-only path.** It copies the captured site byte-for-byte and makes exactly one build-side repair: the capture's bundle contains a hand-spliced Ampang data patch whose block was injected *inside* the sigil list (`…,ko=[ … ],VT=new Map(…)`), leaving an orphan `})();` that V8 refuses — the pristine page cannot parse without it. The deploy closes that list where the patch hijacked it, runs the patch as its own IIFE, re-declares the remaining bindings, and records the repair in `mod-manifest.json` as `bundleRepairs` (`[]` when a bundle already has the intended shape). `captures/live` itself is never touched (`npm run check:capture` stays byte-pristine). `builds/metro` is exactly this build.
- A pristine build has **no title shell and no `data-entry`**: its entry path is the direct URL `/?map=<world>&nointro` (the bundle's own rewrite), never a `/` card pick. `verify` detects this from the build's `index.html` (`shellExpected:false`) and boots the direct URL; it never polls for a shell that cannot exist.

- `--map ampang` requires the overlay's `maps/ampang/map.json` to declare `name: "ampang"` — a build must never serve a world under the wrong URL. The old "both routed trees" rule is retired: every world a build ships is a world its title cards can offer, and stateless serving selects the tree from the bundle's own `/maps/<world>/` URL.
- `builds/ampang` is the Ampang base; `builds/metro` is the pristine capture (`deploy --pristine`). Both are rebuilt by the verification gate, so a PASS always refers to freshly deployed output.
- `tools/serve.mjs` is a deprecated shim that forwards to `toolkit serve` (it prints a deprecation notice to stderr).

## Authoring geometry with forma (TOOL-01)

Landmark geometry is authored in **Forma-Pipe** (`tools/landmarks/<name>.forma`) and compiled by
`forma-3d@0.4.2`, a pinned devDependency spawned as a binary — no repo module imports it
(GPL-3.0 dev-tool boundary; see README).

| Step | Command |
|---|---|
| prove the tool | `npm run check:forma` (pin + headless CLI + MCP `initialize`/`tools/list` handshake) |
| validate one part | `node tools/check-forma-part.js tools/landmarks/<name>.forma <part> <minTris> <maxTris>` |
| compile + lint | `npm run forma:build -- tools/landmarks/<name>.forma --out assets-src/landmarks --name <twr_x\|sign_y> --mode lods --lod1 tools/landmarks/<name>-lod1.forma` |
| merge into kit | `node tools/merge-into-kit.js --mod mods/ampang --src assets-src/landmarks/<name>.opt.glb` |
| prove the loop | `npm run check:forma-contract` and `npm run check:merge-contract` |

`forma-build` is a first-class toolkit verb. It prints **exactly one JSON object** on stdout
(`{ok, verb:'forma-build', name, glb, tris, matid, lintglb, validator, hull, lods}`) and exits
0 on success / 1 on any failure; runtime chatter goes to stderr. Flags:
`--out <dir>`, `--name <twr_x>`, `--lod1 <script>`, `--mode lods|single`, `--matid "<minY,maxY,matid;…>"`
(defaults to the table palette), `--validator-bin <path>`, `--entries <json>`. Every value flag is
declared in `FLAGS_WITH_VALUE`, so `--out builds/x` can never be read as the `<script>` positional.
The stages run in order — strict forma eval → normalize → lintglb → optional validator — and
nothing is written into `--out` until all of them pass (the write is tmp + rename). Failures
report `stage: args|eval|normalize|lintglb|validator`. `--out` must resolve to a directory
**inside the repository**: a `..` escape or an absolute path on another drive is refused at
the `args` stage before anything is built. The verb may be run from any working directory —
`<script>` and `--lod1` are resolved against the repository root, not the current directory.

Rules the pipeline enforces: names must be `<twr_|sign_|bld_>…` and must already exist in
`tools/landmarks/data.js` (or in the file passed to `--entries`); strict eval must leave every
part watertight with `min y = 0` (ground contact); `_MATID` per primitive from the palette-band
partition; one shared material; `EXT_meshopt_compression` + `KHR_mesh_quantization`;
lod0 ≤ 27 680 tris and lod1 ≤ lod0.

**Merge accepts forma output by NAME, never by pattern.** `merge-into-kit.js` resolves the entry
set from `tools/landmarks/data.js` (twins + landmarks) or `--entries`, and refuses any mesh whose
name is outside it — including an unnormalized forma export, whose nodes are all named
`forma_mesh`, with exit 1 naming the offender. It preserves the normalizer's `_MATID` (fills
zeros only when absent), assigns the single shared kit material, and re-opens the written GLB to
assert that every `lods[].node` exists with an index, UV and `_MATID`.

**Optional conformance gate (TOOL-04).** `gltf-validator` is not a dependency. When it is
installed (`npm i -D --save-exact gltf-validator`) or `--validator-bin` points at it,
`forma-build` runs it in-process with no external fetches; errors fail the verb. When it is
absent the result reads `validator: {status: "skipped (not installed)"}` and the verb stays
green. A validator that is installed but crashes is `status:"error"` and **does** fail the verb
— an optional tool that is broken must not pass silently.

The forma MCP server (`forma-3d-mcp`) is registered **globally** in the user-level OpenCode
config — `opencode mcp add forma -- npx -y -p forma-3d@0.4.2 forma-3d-mcp`; the repo does not
depend on that registration.

### Landmark signs: one primitive per node, one material per row

Two engine facts shape every landmark script, and both cost a boot when violated:

1. **One primitive per kit node.** The instancer culls each asset by
   `geometries[0].boundingBox` and clones one instanced draw per geometry. forma exports one
   primitive per MATERIAL, so a node with two materials produces a clone that reads a missing
   box and the loader fails (`TypeError: … reading 'boundingBox'`, then "LINK FAILED"). One
   material per exported part is the rule.
2. **Rows are parts, not height bands.** Author one named part per kit row (`S_main`, `S_ice`,
   `S_warm`, `S_red`, `S_name`, `S_legend`), each `| mat("kit_row", color=…)` with its own
   near-distinct colour. `forma-build` assigns each part its row from `tools/landmarks/data.js`
   `faces` and writes `_MATID.x`; the height bands are only a fallback.

The LRT stations are generated, not hand-authored: `node tools/build-lrt-stations.js` writes
`tools/landmarks/twr_lrt_<station>.forma` from `tools/landmarks/lrt-station.forma.tmpl` and the
stroke font in `tools/landmarks/glyphs.js`. Edit the template or the font, never the generated
`.forma`. Gates:

| Gate | Proves |
|---|---|
| `npm run check:lrt` | bands (built GLB rows), names (sign is watertight, ≥1.4 m, centred), glyph legibility (no overpainted block) |
| `npm run check:landmarks` | GLB node = `kit.json lods[].node` = `map.json landmarks.assets` = `kit.json towers[].name`, plus ground contact |
| `npm run check:landmark-pack` | pack-time name resolution, including negative cases |
| `npm run check:minimap-landmarks` | minimap + landuse regenerate from the same seed and show every landmark |
| `node tools/check-map-bounds.js builds/ampang/maps/ampang/map.json` | placements stay inside bounds |

Screenshot evidence comes from the game's own camera:
`node tools/capture-landmarks.js --build builds/ampang --expect twr_lrt_cempaka --close 120:14:1:0 --bearing 0 --aim 196:15:-150`.
`--close` needs `--aim` (the chase camera orbits a point, not the landmark), and `--bearing 0`
looks north at the sign's face. Judge the PNGs in `builds/verify-artifacts/landmarks/` — a
"PASS" only proves the landmark was in frame, not that its lettering read.

## Map system essentials

- Landmarks are **kit tower entries**, not standalone GLBs: `map.json landmarks.assets` must name towers in `kit.json`; geometry must exist in `kit.glb` (add to the kit, don't ship separate files).
- The plaster texture triple (`plaster_{color,normal,orm}.ktx2`) is hardcoded — one material system for the whole city kit.
- Placement strides are decoded positionally by the instancer; wrong lengths crash the city builder.
- See `docs/engine/map-city-kit.md` (cited to deobfuscated bundle lines) for the full system.

## Moving LRT trains (bundle animator splice, D-16)

The six `twr_lrt_train` consists move along the z=-150 corridor because of a
**guarded splice in the deployed overlay bundle**
(`mods/ampang/overlay/assets/index-BF0aHqAk.js` — the only bundle file ever
patched; `captures/live/` stays byte-pristine). This supersedes the Phase 13
D-12 "no bundle patch" decision by explicit user authorization (2026-12-06);
the full record is `.planning/phases/13-density-polish-motion-budget-verification/13-TRAIN-ANIMATOR.md`.

- **Apply / check / revert:** `node tools/patch-train-animator.js`
  (applies; asserts the anchor `a.add(A.root,g.root);` occurs exactly once and
  parse-checks with `node --check` before writing; idempotent),
  `--check` reports PATCHED/UNPATCHED, `--revert` removes the splice
  byte-for-byte. Never hand-edit the minified bundle.
- **Behaviour:** south lane (z=-169.5) +X, north lane (z=-130.5) −X at
  3.89 m/s (14 km/h), phase offset instance×300 m over an 1800 m wrap,
  headlight leading. Exposes `globalThis.__lmTrainMover` for probing.
- **Kill switch:** append `?notrains` to the map URL — consists stay at their
  placement positions (the negative-test path). `LM_TRAIN_EVERY` in the
  splice throttles the animator (frames per update) if perf ever needs it;
  never raise the perf ceiling to accommodate it.
- **Proof:** `node tools/probe-train-motion.js` (add `--notrains` for the
  static control) and `node tools/capture-landmarks.js --build builds/ampang --motion`.
- **Limitation:** colliders remain at the static placement boxes — moving
  consists have no dynamic collision.

## Map selection (SEL-01 verdict, updated for v2.0)

The bundle's map root is a **single constant read once at module-eval**: the document URL
containing `?map=ampang` yields `/maps/ampang/`, anything else yields `/maps/metro/`. There is
no directory enumeration and no runtime map swap — the choice is made from the URL before the
first map fetch, so one document loads exactly one map.

`/models/game/city/` stays a single **shared** kit path: both worlds are built from the same
`kit.glb` + `kit.json` and the same KTX2 materials.

`toolkit serve` is a **stateless** static server: the request path maps to a file, full stop.
There is no `/__map/` route and no `activeMap` global (both were removed in v2.0), so no request
can be steered to another world's tree and concurrent clients cannot leak state. The world is
chosen client-side by the title shell, which rewrites the URL with
`history.replaceState(null, '', '/?map=<world>&nointro')` and then imports the bundle once.
Documents carrying an unknown `?map=` value return `400 bad world: <value>` — for **every**
spelling of the document request (`/`, `/index.html`, `/./index.html`, `//index.html`,
`/INDEX.HTML` on a case-insensitive file system). The server resolves the request to its file
(normalise, decode once, case-fold the realpath) and classifies it as a document by extension, so a
raw-string comparison cannot be bypassed. Non-document requests (`/maps/…`, `/assets/…`) are not
subject to the whitelist. The whole spelling class is a machine-checkable gate: `node toolkit/index.js serve-contract <build>` (or `node tools/check-serve-contract.js`) drives the real server with no browser and exits non-zero if any marker fails; `node tools/check-serve-contract.js --self-check` proves each marker *can* fail by pointing it at deliberately wrong servers (the pre-Phase-10 `activeMap` server, a literal-only whitelist, a root-escaping server).

See `docs/engine/map-discovery-verdict.md` for the bundle evidence.

## What verify PASS means

A PASS verdict requires ALL markers true: the deployed map.json was fetched (HTTP 200) at the requested world's path (`/maps/<--map-name>/map.json`), exactly **one** map.json load occurred, the served response body's `name` equals the world named by `--map-name` (a fixed per-world expectation: `metro` expects `name === "metro"`, `ampang` expects `name === "ampang"` — **not** whatever that tree's own `map.json` declares, which would be a self-comparison and could never fail), the game's `[metro]` city-build log appeared, the game booted (canvas + HUD), and WebGPU is available. On a **shell build** the static title shell must additionally have handed off (`#title-shell` detached); on a pristine build the proof is the direct URL plus the map path/name, and shell-only markers (`shellReady`, `zwspMarkers`, `bundleIntroMounted`, `shellHandedOff`) are recorded but not required. drive scenarios additionally require an HUD speed delta and a **running** `AudioContext`. Anything less is a FAIL citing the failed marker.

### What each scenario proves

Every scenario is a named marker set; a marker that is not `true` fails the run, and the failure message carries the observation (requests, counts, names) that tripped it.

| Scenario | Markers |
|---|---|
| `title` (VER-01) | `noMapBeforePick`, `noKitBeforePick`, `noKtx2BeforePick`, `noBundleBeforePick`, `noCanvasBeforePick`, `noWebGpuBeforePick`, `noAudioBeforePick`, plus the shell's own `static`/`ready` state — the shell is up and **nothing** of the city has started (no map, kit, KTX2, bundle, canvas, GPU adapter, or `/audio/*` fetch). |
| `select` (VER-02) | `mapJsonFetches` (exactly one), `mapPathMatches` (`/maps/<world>/map.json`), `mapNameMatches` (served body name), `zeroMetroFetches`/`zeroAmpangFetches` (the other world is never touched), `titleNotRemounted` (the static shell is never appended by script and is gone after the handoff), `audioRunning` + `audioInstances` + `audioNodesCreated` (a running `AudioContext` with engine nodes; on ampang this is a hard gate), `singleBundleRequest` (one import, query string ignored), `noRenavigation` (the pick is `history.replaceState`, not a navigation), `hudRevealed`. |
| `select --direct-url` (BOOT-04) | One fresh page per world **the build ships**; `noShellOnDirect`, `singleBundleRequest`, `mapJsonFetches`, `mapPathMatches`, `hudRevealed`, `noRenavigation`, `gpuAdapterRequested`. On `builds/ampang` that is both worlds; on `builds/metro` it is metro only (the build has no ampang tree — a missing tree is skipped by construction, never probed into a manufactured 404). |
| `boot` / `walk` / `drive` (VER-05) | `booted`, `gpuAvailable`, `mapFetch200`, `mapNameMatches`, `mapPathMatches`, `mapJsonFetches`, `metroLogPresent`, `shellHandedOff` (shell builds); `drive` adds `hudSpeedDelta` and `audioRunning`. |
| serve contract (BOOT-05) | The 13 server markers of `toolkit serve` (unknown-world 400 across every document spelling, no `/__map/` route, no `activeMap`, path-only world isolation, traversal refusal…) — browser-free. |

Negative self-checks prove the markers **can** fail, and no marker may be weakened to make a build pass:

- `npm run verify:gate:selftest` — the serve-contract self-check (deliberately wrong servers), the title gate (a leaked map/canvas/audio request → FAIL) and the select gate (double bundle import → `singleBundleRequest` false; disabled audio nodes → `audioNodesCreated` false; a swapped world body → `mapNameMatches` false).
- Removing a build makes `verify:gate` exit 2 naming the deploy command; `--only <substring>` runs are labelled `PARTIAL` and can never stand in for the gate.

World identity is a real check in both directions: `verify builds/ampang --map-name metro` **FAILS** with `maps/metro serves "ampang" data, expected world "metro"` because the Ampang overlay's metro tree is a copy of the Ampang map (D-17), while `verify builds/metro --map-name metro` **PASSES** against the pristine capture. The run also reports `declaredMapName` (what the on-disk `maps/<world>/map.json` says) next to `expectedMapName`, so a wrong-tree build names its divergence. Omitting `--map-name` keeps the legacy check (any world may be served; the name is not asserted).

## Density and evidence (Phase 13)

The kit material gates every emissive on a per-instance seed: row index + collection
seed offset hashed by the bundle's `ev` (buildings 0, towers 100000, props 200000,
signs 300000, landmarks 400000, screens 500000). There is no per-instance material
field in any placement row — **a generator chooses an instance's brightness family,
dead/strobe class and pulse period only through the order of its rows.** The density
generators use that lever deliberately: hero signs and trains sit on lit, steady
indices; building window families are concentrated by district through row order.

Perf is gated against a ceiling recorded from the pristine captured build
(`assets-src/perf/perf-ceiling.json`; draw calls ≤ captured +15%, p95 frame
interval ≤ captured +10%). The file is **per-adapter (schema 2)**:
`{ schema: 2, adapters: { "<gpuKey>": { gpu, captured, ceiling, … } } }` — the
run compares only against the entry for its own GPU key (a legacy schema-1
single-entry file still loads), and a run adapter with no entry fails closed
as `insufficient: gpu mismatch` naming the recorded keys. The key is
`vendor|architecture|device`, extended with `description` when the adapter
reports one; at load the loader recomputes every ceiling from its recorded
`captured` + `margins` (calls ceil×1.15, frame round2×1.10, margins exactly
{15,10}, stutter term only at the vsync floor) and refuses any entry that
does not match its own derivation — raising a limit or deleting a term is a
tampered ceiling, not a re-baseline. Honest limitation (CR-04): this
Chromium reports empty `device`/`description`, so the recorded keys
(`intel|gen-9|`, `nvidia|ampere|`) are **legacy-keyed** — they cannot
distinguish two same-architecture parts (RTX 3070 vs 3090). Selection is
exact string equality and never crosses keys, but the finer claim needs a
re-record on a browser that reports device/description.
Re-baselining on a new machine is an explicit recorded action
(`npm run perf:baseline`) that upserts only that adapter's entry and preserves
the others — never delete an adapter entry or compare across GPUs (frame
pacing is machine-bound). The matrix also runs a pristine metro control: a
ceiling-only perf FAIL is reclassified `BLOCKED-ENV` (gate verdict
`PASS-WITH-BLOCKED-PERF`) only when that control also fails its own entry in
the same session, while an adapter absent from the machine (for example
`intel|gen-9|` on an NVIDIA-only host) is recorded `BLOCKED-ENV`, never
measured as PASS. `npm run verify:gate -- --skip-perf` exists for
diagnostics and can only ever report `PARTIAL`.

Evidence views are catalogued in `tools/shots.js` (one pose list for landmark and
motion captures, both through the game's own camera). Landmark shots are judged on
defining features (`check-landmark-features`), motion on control-calibrated
thresholds (`capture:motion`): the Saloma LED breath control pair sits one measured
period apart. Trains stand static at platforms (`train_static`) — the captured build
has no data path that animates a new instance, so the train half of VER-04 is
recorded unmet rather than re-thresholded.

The run also records a runtime `probe` block (not pass/fail on its own, except audio in drive):
`introMounted` (bundle intro — expected `false` under `?nointro`), `shellStillMounted`
(expected `false`), `hudSignals`/`hudToken`, `storyOpened`/`storyToken`, and every observed
`AudioContext` state. Use it to diagnose an unexpected boot.
