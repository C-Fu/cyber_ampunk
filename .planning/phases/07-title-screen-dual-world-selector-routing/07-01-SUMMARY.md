# Phase 7: Title Screen Dual-World Selector & Routing — Summary

**Phase:** 07-title-screen-dual-world-selector-routing
**Status:** Completed ✅
**Date:** 2026-11-25

## Accomplishments
1. **Title Screen Dual Buttons**:
   - Replaced single `ENTER` button with side-by-side cyberpunk neon buttons:
     - `ENTER METRO` (Cyan neon glow, matching `CYBER_`)
     - `ENTER AMPANG` (Magenta neon glow, matching `AMPUNK`)
   - Maintained `.intro-button` base class for GSAP stagger animations and hover/focus transitions.
2. **Query-Driven Map Loader**:
   - Updated `Rm` map root constant in bundle `index-BF0aHqAk.js` to inspect `new URLSearchParams(location.search).get("map")`.
   - Clicking the current world enters immediately; clicking the other world sets `?map=<world>` and reloads cleanly.
3. **Keyboard 'Enter' Navigation**:
   - Kept `Enter` keyboard listener launching the active/default world.
4. **Server Routing**:
   - Updated `toolkit/lib/serve.js` to inspect `?map=` query parameters and route map requests accordingly.
5. **Deployment**:
   - Deployed bundle and CSS updates across `captures/live/`, `mods/ampang/overlay/`, and `builds/ampang/`.
