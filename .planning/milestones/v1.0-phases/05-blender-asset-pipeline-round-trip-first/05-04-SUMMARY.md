# Plan 05-04 Summary: Round-Trip Gates A + B

**Status:** COMPLETE
**Gates:** BOTH PASS
**Wave:** 3

## Gate A — unit cube in-game (ASSET-04)
- mods/cube-gate: merged kit.glb (twr_cube + lods as new tower entry), kit.json (25 towers), map.json (4 landmark assets incl. twr_cube, placed ~60m north of spawn)
- verify boot: **PASS** — all markers true (booted, gpu, mapFetch200, mapNameMatches, metroLogPresent)
- verify drive: **PASS** — HUD speed delta observed; screenshots: boot/walk/drive.png under builds/verify-artifacts/
- The [metro] city-build log confirms the cube tower entry was constructed by the game.

## Gate B — kit round-trip boot (ASSET-05)
- mods/kit-gate: overlay with the re-compressed captured kit (decompress→re-compress via tools/compress-glb.js)
- verify boot: **PASS** — all markers true; game boots identically on the round-tripped kit
- Structural proof (05-03): 237→237 nodes, 235→235 meshes preserved

## Capture integrity
check-capture: 332/332 unmutated after both gates.

## Critical game-kit integration knowledge (for Phase 6)
Three sequential root causes were found and fixed — every merged kit asset needs ALL of:
1. **Scene linkage** — nodes must be children of the kit's scene (the game's vj traverses the scene and maps geometry by mesh name; unlinked nodes yield undefined geometries → "reading 'boundingBox'" crash).
2. **Material index** — every primitive must reference the kit's shared material (index 0); the game's material system groups geometry through it.
3. **_MATID vertex attribute** — every primitive carries a SCALAR attribute naming the palette material per vertex (zeros = palette 0); the game's Ej geometry processor reads it unconditionally (missing → "reading 'getComponent'" crash).
Also: the game's kit uses the 2-buffer GLB layout (fallback + meshopt buffer) — that is the stock kit's own convention and loads fine; multi-buffer is NOT a problem.

## Pipeline (proven end-to-end)
Blender headless export → compress-glb (meshopt+quantize) → merge-into-kit (scene+material+_MATID) → validate + lintglb → deploy → verify (boot/drive).
