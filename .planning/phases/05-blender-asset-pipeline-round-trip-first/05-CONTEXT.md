# Phase 5: Blender / Asset Pipeline (Round-Trip First) - Context

**Gathered:** 2026-11-24
**Status:** Ready for planning
**Discuss mode:** smart discuss (interactive questions unanswered — autonomous fallback)

<domain>
## Phase Boundary

An authored-Blender-model → compressed-GLB → in-game pipeline proven by round-trip gates BEFORE any real landmark authoring: GLB inspection tooling, a captured convention profile (naming/LODs/hulls/tri budgets), a Blender export convention script, the compression stage (matching the captured kit's actual conventions), offline decode validation with the game's pinned transcoders, the two round-trip gates (unit cube in-game; kit.glb round-trip boot), and convention validators that reject violating assets.

Out of scope: real Ampang landmark models (Phase 6), map generation (Phase 6).

</domain>

<decisions>
## Implementation Decisions

### Compression convention (discrepancy resolved from data)
- REQUIREMENTS ASSET-03 says "Draco + KTX2 matching plaster triple", but the captured kit.glb is **meshopt-compressed** (EXT_meshopt_compression + KHR_mesh_quantization, generator glTF-Transform 4.5.0) — only car rigs use Draco. New landmark geometry destined for kit.glb follows the **kit's actual convention: meshopt compression** (glTF-Transform default pipeline: quantization + meshopt, matching the kit's generator). Draco remains documented as the car-rig convention (relevant for Phase 6 DOCS-02, not this pipeline). KTX2 textures: ETC1S (BasisLZ supercompression, verified: vkFormat 0, scheme 1, 1024×1024, 11 mip levels) with sRGB color / linear normal+ORM — as the plaster triple proves. — Reversibility: costly — the compression settings are baked into every authored asset this pipeline emits; re-encoding the pipeline later re-touches all outputs. Data wins over the requirements prose; REQUIREMENTS.md ASSET-03 wording gets a precision note at milestone completion rather than a mid-phase edit.

### toktx tool source
- `ktx2tools` npm package (v1.1.0, wraps KTX-Tools 4.4.0 binaries) as the toktx command source — installable, no manual system install. Legitimacy: [ASSUMED] until install-time verification (registry metadata sparse: no repository URL surfaced via npm view; the plan gates on a working ETC1S encode + decode validation with the game's pinned basis_transcoder, which is a functional proof). Fallback if unusable: gltf-transform's own KTX2 support via its `ktxfix`/texture pipeline or a documented manual KTX-Tools install. — Reversibility: reversible — a tool swap changes the encode command, not the pipeline contract.

### Unit-cube delivery route (gate A)
- The unit cube is authored in Blender, exported, compressed through the pipeline, and **added to a copy of kit.glb + kit.json as a new tower entry** (e.g. `twr_cube`), then placed via a map.json overlay landmarks entry. This matches the SEL-01/Phase-1 finding (landmarks are kit towers; map.json cannot reference standalone GLBs) and exercises the exact Phase 6 landmark delivery path. — Reversibility: reversible — the mod overlay is throwaway.

### Validator placement
- Convention validators ship as toolkit verbs (`node toolkit/index.js lint <glb>` style: `toolkit lintglb`) + the same checks callable from tools/ scripts. They check: node-name conventions (bld_*/twr_*/lod suffix pattern), LOD structure (≤3, descending tri counts), hull presence for buildings/towers, tri budgets, texture-format expectations for new KTX2s. — Reversibility: reversible — additive verbs.

### Decided autonomously
- [Compression] Q: "meshopt or Draco for new kit-bound landmarks?" → Selected: "meshopt — match the captured kit's actual convention; Draco documented as the rig convention" — outputs re-encode if changed, but the kit's own format is the compatibility constraint
- [Unit cube] Q: "in-place kit entry or standalone overlay GLB?" → Selected: "new tower entry in copied kit.glb/kit.json + map overlay placement" — the overlay is throwaway; standalone GLBs are provably not loadable
- [Validators] Q: "tools/ scripts or toolkit verbs?" → Selected: "toolkit lintglb verb (thin, JSON output)" — additive verb; MCP can wrap later
- [toktx] Q: "ktx2tools npm or manual install?" → Selected: "ktx2tools (functional-proof gated)" — swap the encode command if it fails

### the agent's Discretion
- Blender scripting details (headless --python export script shape), tri-budget thresholds from captured kit stats, exact lint error wording

</decisions>

<code_context>
## Existing Code Insights

### Environment (verified this session)
- **Blender 5.2.3 LTS** at C:/Program Files/Blender Foundation/Blender 5.2/blender.exe — headless scripting via `blender --background --python script.py`
- **@gltf-transform/cli 4.5.1** (npm) — matches the kit's generator version exactly (glTF-Transform v4.5.0 wrote kit.glb)
- **ktx2tools 1.1.0** (npm, wraps KTX-Tools 4.4.0) — the toktx source, functionally gated
- Game's pinned decoders: captures/live/libs/basis/basis_transcoder.wasm + libs/draco (for offline decode validation)

### Captured conventions (verified)
- kit.glb: meshopt + quantization, 237 nodes (158 LOD-suffixed), 235 meshes, 1 material, 9.4 MB
- plaster triple: ETC1S KTX2 (BasisLZ), 1024×1024, 11 mips, sRGB color vs linear normal/ORM, anisotropy 4, repeat wrap
- kit.json: palette materials; buildings/towers have hull; props/signs don't; LOD node names map into kit.glb

### Reusable assets
- `toolkit/lib/extract.js` — GLB JSON-chunk parsing (the lint verb extends this)
- `tools/schemas/kit-schema.js` — kit.json validation for modified kits
- `toolkit deploy/verify` — the round-trip gate harness (deploy a kit-mod overlay, boot, assert)
- Phase 3's game-automation knowledge (03-01-SUMMARY)

### Integration points
- Phase 6 consumes the whole pipeline for KLCC towers: Blender authoring → this pipeline → kit entry + map placement
- MCP get_asset_info/lint wrapping (later)

</code_context>

<specifics>
## Specific Ideas

- Round-trip gate B (kit.glb): decompress the captured kit, round-trip through the pipeline (re-quantize + meshopt), repack, deploy as overlay, boot-verify — the game boots identically (markers true).
- Offline decode validation: run the game's pinned basis_transcoder.wasm against newly encoded KTX2s (Node WASM instantiation) before in-game attempts.

</specifics>

<deferred>
## Deferred Ideas

- Blender → KTX2 direct texture authoring at scale — Phase 6 uses the pipeline for the towers' materials via the plaster triple pattern; new palettes deferred to v2 if unneeded

</deferred>
