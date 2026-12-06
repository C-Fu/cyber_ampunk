# Phase 12: forma Adoption & Landmark Kit - Context

**Gathered:** 2026-12-03
**Status:** Ready for planning
**Discuss mode:** interactive (2 batches × 4 + 3 questions, 7 areas answered by the user)

<domain>
## Phase Boundary

The deliverable: **forma-3d becomes the repo's authoring tool** (devDependency + globally registered MCP server + a `forma-build` verb routed through the kit merge contract + optional `gltf-validator`), and **five KL landmarks** — KL Tower, Saloma Link, Ampang Point, three named LRT stations on the Ampang corridor, Batu Caves — are authored with forma, registered in `kit.json` + `map.json`, placed inside Ampang bounds, ground-connected, and verified by minimap/landuse regenerated from the same generator seed/road graph.

Out of scope: increased density/ambience, station platform/canopy/stair detail and moving trains (Phase 13), boot/contract tests (Phase 11, a hard dependency already shipped).

</domain>

<decisions>
## Implementation Decisions

### Tooling (TOOL-01..04)
- **D-01:** `forma-3d` is installed as an **npm devDependency** (pinned version, currently `0.4.2`) **and registered as a global MCP server** in the **user-level OpenCode config** (`~/.config/opencode/opencode.json`, e.g. via `opencode mcp add`) with the CLI on PATH; a check script proves headless CLI/WASM operation and the MCP handshake. The user explicitly authorized editing the global config (it affects other projects). The repo README documents the registration with a copy-paste snippet so the setup is reproducible on another machine; the config edit itself is not a repo artifact.
- **D-02:** `toolkit forma-build` evaluates a forma script in **strict mode** and validates the produced GLB (existence, `lintglb`), then hands it to the kit merge contract. Non-zero exit on any failure; stdout purity preserved. The verb follows the existing `toolkit/index.js` argv-splitting (no flag value ever treated as a positional).
- **D-03:** Phase 12 **leads with a hard round-trip spike**: one minimal forma-authored building → GLB → `merge-into-kit.js` (rename, `_MATID`, LOD emission, meshopt/quantization) → deploy → boot into Ampang → landmark visible at its declared transform. The spike is a gate: if it fails, Phase 12 **stops and reports** (no landmarks authored on a broken pipeline). All 5 landmarks are authored only after the spike passes.
- **D-04:** `gltf-validator` is **optional**: if installed, `forma-build` runs it and fails on validation errors; if absent, it reports `skipped (not installed)` and does not fail. `lintglb` remains mandatory and unchanged.

### Landmark fidelity & scope (LANDMARK-01..05)
- **D-05:** **Budget-first low-poly silhouettes**: each landmark is built from forma CSG primitives, recognizable in silhouette, with emissive neon accents, target ~2–8k triangles, LOD0 + LOD1, using vertex color or the existing city materials (no new KTX2 pipeline). The captured build's draw-call/Material conventions govern.
- **D-06:** **Three LRT stations inside Ampang bounds** — Cempaka, Cahaya, Pandan Indah — carrying their real AG-order names on emissive signage. Station platform/canopy/stair detail and moving trains are explicitly Phase 13 work.
- **D-07:** KL Tower is authored with the four landmark parts named in LANDMARK-01 (tapered shaft, pod, lattice spire, emissive crown) and registered as a **kit tower entry** (not just a prop); Saloma Link carries a diamond-panel LED canopy grid; Ampang Point is a multi-storey mall on the Jalan Ampang corridor; Batu Caves sits on the northern edge with a gold Murugan statue and rainbow-stair setpiece.

### Placement & registration (LANDMARK-06, VER-06)
- **D-08:** **Real-world-accurate placement** derived from the generator's road graph: KL Tower near KLCC (SW of the twin-tower cluster), Saloma Link spanning the river/corridor near Ampang Park, Ampang Point on Jalan Ampang east of the city core, Batu Caves at the northern map edge, LRT stations along the elevated corridor. Exact coordinates are resolved during a producer-side investigation step that reads `generate-map.js`, the existing `kit.json` tower anchors and `sigils.json`/`missions.json` world anchors. Landmarks must remain inside Ampang bounds.
- **D-09:** `kit.json`, `map.json`, minimap and landuse are **regenerated from the generator seed/road graph** — no hand-edits to those files for landmark registration. New landmarks enter the generator's data tables and the regeneration is deterministic from the same seed.
- **D-10:** **Name resolution is a hard gate**: GLB node name = `kit.json lods[].node` = `map.json landmarks.assets` = `kit.json towers[].name` (for towers), plus ground connection (`min y` at the surface) and `lintglb` clean.

### Amendments (post-planning, user-confirmed 2026-12-04)
- **D-11 (landmark stride):** the **engine is authoritative**: landmark stride is **6** (`[assetIdx, x, yOff, z, rotY, scale]` — rotation at +4, scale at +5), as used by the captured bundle, `generate-map.js` and `generate-minimap.js`. Plan 12-05 corrects `map-schema.js`'s documented/validated stride 5 to 6 so the schema agrees with the engine — do not change the generator to stride 5.
  - *Correction 2026-12-05 (orchestrator):* this line originally transcribed the tuple as `[…, scale, rotY]`, swapping the last two fields. The decision is unchanged; the order was wrong. Engine proof — the placement reader `Dd` in `mods/ampang/overlay/assets/index-BF0aHqAk.js` (byte ~1235018): `A=c===6?3:2, g=A+1, b=A+2`, then `K=t[U*c+g]` feeds `setFromAxisAngle` and `V=t[U*c+b]` multiplies `width`/`depth` (scale). `tools/landmarks/data.js` `placements()` already emits `[i, x, yOff, z, rotY, scale]`. Any doc or schema comment that says "scale at 4, rotY at 5" is wrong and must be fixed — including `map-schema.js`.
- **D-12 (asset naming):** **all landmark assets use the `twr_` prefix** — `twr_kl_tower`, `twr_saloma_link`, `twr_ampang_point`, `twr_lrt_cempaka`, `twr_lrt_cahaya`, `twr_lrt_pandan_indah`, `twr_batu_caves` — matching the existing `twr_klcc`/`twr_cube` convention. No `sign_` names.
- **D-13 (forma licensing):** forma-3d is **GPL-3.0-or-later** and is accepted **as a dev tool only** (devDependency + spawned CLI; never linked into shipped game output). Record the license in the README/dev docs. No authoring-route change needed.
- **D-14 (gltf-validator):** remains **optional** (D-04); not added to devDependencies. If it is absent the gate must report `skipped (not installed)` — not a silent pass.

### Claude's Discretion
- The exact forma script format/style for each landmark, CSG composition, polygon budget within 2–8k, LOD1 reduction ratio, material names/`_MATID` mapping, emitter data in generator tables, minimap/landuse regeneration flags, code-checker MCP server entry shape, and the spike's first selection (which landmark is the proof).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Requirements & roadmap
- `.planning/REQUIREMENTS.md` §Landmarks (LANDMARK-01..06), §Tooling (TOOL-01..04), §Verification (VER-06)
- `.planning/ROADMAP.md` §Phase 12 — goal, success criteria 1–4, research flag
- `.planning/STATE.md` — locked decisions, current position, risks

### Tooling & pipeline code
- `toolkit/index.js` — verb registry; `forma-build` lands here
- `tools/merge-into-kit.js` (or the actual merge contract path — planner confirms) — rename/`_MATID`/LOD/quantization contract
- `toolkit/lib/lintglb.js` (or wherever `lintglb` lives) — mandatory validation gate
- `tools/generate-map.js` / generator scripts — seed, road graph, kit/map emission, minimap/landuse render
- `mods/ampang/overlay/maps/ampang/kit.json` and `map.json` — current registration tables and tower anchors
- `.planning/codebase/ARCHITECTURE.md`, `.planning/codebase/CONVENTIONS.md`, `.planning/codebase/STACK.md`
- `.planning/phases/11-boot-verification-contract/11-CONTEXT.md` + `11-VERIFICATION.md` — boot gate the phase depends on

### forma
- forma-3d homepage: https://github.com/wrong-nebula/forma — CLI usage, script/DSL format, MCP server, GLB export options (planner must read the current README; package version `0.4.2`)

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `generate-map.js` + its data tables are the single source of kit/map/minimap/landuse; landmarks enter as data, not as patched JSON.
- `merge-into-kit.js` already implements the rename/`_MATID`/LOD/quantization contract for other assets; forma output must satisfy it.
- `lintglb` exists and is mandatory; `gltf-validator` is additive.
- `@gltf-transform/*` + `meshoptimizer` + `ktx2tools` are already devDependencies.

### Established Patterns
- Tool scripts: purpose header, `node:` core imports, exit codes 0/1/2, stdout purity.
- Generated artifacts committed deterministically from the seed.
- Bundle/overlay is never rewritten by Phase 12; landmarks are assets + data only.

### Integration Points
- `package.json` (devDependency), user-level MCP config, `toolkit/index.js`, generator tables, `mods/ampang/overlay/models/game/…` (GLB output), `builds/ampang` deploy, `toolkit verify --scenario drive --map-name ampang`.

</code_context>

<specifics>
## Specific Ideas

- The spike should be the smallest landmark that exercises tower registration + LOD + materials — KL Tower's tapered shaft is a good CSG primitive test.
- Add a `tools/check-landmarks.js` that asserts the 4-way name resolution, ground contact and bounds for every new landmark, so VER-06 and LANDMARK-06 have a repeatable gate.
- Minimap/landuse regeneration should be committed and diff-reviewed for the new silhouettes.

</specifics>

<deferred>
## Deferred Ideas

- Station canopy/platform/stair detail and moving trains — Phase 13 (DENSITY-03).
- Higher-detail hero meshes and bespoke PBR materials — not this phase.
- Continuous CI wiring — milestone close.

</deferred>

---

*Phase: 12-forma-adoption-landmark-kit*
*Context gathered: 2026-12-03*
