# Architecture Research

**Domain:** Title Screen World Selection & Map-Scoped Datasets (v1.1)
**Researched:** 2026-11-25
**Confidence:** HIGH

## System Overview

1. **Title Screen (`intro-actions` in `index-BF0aHqAk.js`)**:
   - Currently renders `<button type="button" class="intro-button" disabled>ENTER</button>`.
   - Note: `zX({scene, renderer})` loads `${Rm}map.json` (`Rm = "/maps/metro/"`) during initial boot *before* the title screen fades out.
   - To switch worlds from the title screen:
     - Option A: Support `?map=ampang` / `?map=metro` in `index-BF0aHqAk.js` so `Rm = kp.get("map") === "ampang" ? "/maps/ampang/" : "/maps/metro/"`. Clicking `ENTER AMPANG` (when on Metro) navigates/reloads with `?map=ampang&nointro=1` (or calls `/__map/ampang` + reloads), while clicking the currently loaded world's button proceeds immediately with `A()`.
     - `serve.js` should also serve `/maps/ampang/*` directly (currently it only routes `/maps/metro/*` when `activeMap !== 'metro'`).

2. **Mission, Race & Sigil Datasets (`Gf`, `pl`, `ko` in `index-BF0aHqAk.js`)**:
   - Hardcoded arrays in `index-BF0aHqAk.js`: `Gf` (17 missions), `pl` (23 races), `ko` (54 sigils).
   - When `Rm` is `/maps/ampang/` (or `?map=ampang`), `Gf`, `pl`, and `ko` need coordinates clamped/remapped to Ampang's playable road network (`x: [-450, 910], z: [-750, 700]` within `bounds: [-1200, 1200] x [-1000, 1000]`).

---
*Architecture research for: Threejs-Punk Ampang v1.1*
*Researched: 2026-11-25*
