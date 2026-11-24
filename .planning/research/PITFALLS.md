# Pitfalls Research

**Domain:** Bundle UI Patching, Dual-Map Routing & Bounds Clamping (v1.1)
**Researched:** 2026-11-25
**Confidence:** HIGH

## Critical Pitfalls

### Pitfall 1: World Already Loaded Before Title Button Click
**What goes wrong:** `zX()` fetches `/maps/metro/map.json` during boot *before* the user clicks the title button. Simply changing `Rm` on button click does nothing because the 3D city is already built.
**How to avoid:** Either trigger a fast reload with `?map=ampang&nointro=1` when switching to the non-preloaded world, or call `fetch('/__map/ampang')` + reload.
**Phase to address:** Phase 7 (Title Screen World Selector).

### Pitfall 2: Naive Bounding-Box Clamping Places Checkpoints in Buildings/Water
**What goes wrong:** Clamping `[x, z]` to `[-1200, 1200] x [-1000, 1000]` without checking Ampang's `roads` array can place mission checkpoints or sigils inside buildings or off-road.
**How to avoid:** Snap out-of-bounds coordinates to the nearest road segment in `mods/ampang/overlay/maps/ampang/map.json` (`roads` extents: `x: [-450, 910], z: [-750, 700]`).
**Phase to address:** Phase 8 (Mission, Race & Sigil Bounds Fixes).

### Pitfall 3: Breaking Existing `verify-boot.js` / `verify-drive.js` Harnesses
**What goes wrong:** Existing verification scripts press `Enter` on the title screen or look for `.intro-button`.
**How to avoid:** Keep `.intro-button` class on both buttons and preserve `Enter` keydown triggering the primary/active world button.
**Phase to address:** Phase 7 & Phase 9.

---
*Pitfalls research for: Threejs-Punk Ampang v1.1*
*Researched: 2026-11-25*
