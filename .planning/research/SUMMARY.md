# Project Research Summary

**Project:** Threejs-Punk Ampang — Milestone v1.1
**Domain:** WebGPU Driving Game Modding (Title World Selector & Bounds Fixes)
**Researched:** 2026-11-25
**Confidence:** HIGH

## Executive Summary

Milestone v1.1 adds two key capabilities to the captured `CYBER_AMPUNK` build: (1) splitting the Title Screen `ENTER` button into `ENTER METRO` and `ENTER AMPANG` so players can choose their world directly at launch, and (2) fixing out-of-bounds mission checkpoints, race gates, and sigil tokens on the Ampang map.

Direct inspection of `captures/live/assets/index-BF0aHqAk.js` and `mods/ampang/overlay/maps/ampang/map.json` confirms that `Gf` (17 missions), `pl` (23 races), and `ko` (54 sigils) are hardcoded in the bundle for Metro's `[-1888, 1888] x [-1692, 1692]` bounds, causing 11 mission checkpoints and 16 sigils to fall outside Ampang's `[-1200, 1200] x [-1000, 1000]` bounds.

## Implications for Roadmap

1. **Phase 7: Title Screen Dual-World Selector & Routing** — Split `.intro-actions` into `ENTER METRO` and `ENTER AMPANG`, wire `?map=metro|ampang` and `serve.js` routing, and preserve `Enter` keybind compatibility.
2. **Phase 8: Mission, Race & Sigil Bounds Fixes** — Audit all `Gf`, `pl`, and `ko` coordinates against Ampang's bounds and road network, and remap/snap out-of-bounds points onto navigable Ampang roads.
3. **Phase 9: End-to-End Verification & Polish** — Verify both worlds boot from the title screen and all missions/sigils pass bounds validation via `toolkit verify`.

---
*Research completed: 2026-11-25*
*Ready for roadmap: yes*
