# Phase 5: Blender / Asset Pipeline - Discussion Log

> **Audit trail only.**

**Date:** 2026-11-24
**Phase:** 5-Blender / Asset Pipeline (Round-Trip First)
**Mode:** smart discuss (interactive unanswered — autonomous fallback)

## Key discovery during scoping (data over prose)
REQUIREMENTS ASSET-03 says "Draco + KTX2 matching plaster triple" — but the captured kit.glb is meshopt-compressed (EXT_meshopt_compression + KHR_mesh_quantization; only car rigs are Draco). The plaster textures are ETC1S (BasisLZ) KTX2, verified by header parse (vkFormat 0, supercompressionScheme 1, 1024×1024, 11 levels). Decision: new kit-bound landmark geometry follows the kit's actual convention (meshopt); the requirements wording gets a preci
