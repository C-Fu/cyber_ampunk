# Phase 7: Title Screen Dual-World Selector & Routing — Context

**Phase:** 07-title-screen-dual-world-selector-routing
**Milestone:** v1.1
**Requirements:** UI-01, UI-02, UI-03, UI-04

## Goal
Enable players to choose directly between Metro World and Ampang from the Title Screen with seamless URL-based routing, maintaining full compatibility with WebGPU rendering and automated test harnesses.

## User Decisions
- **Switch Mechanism:** If clicking the current world, enter immediately. If clicking the other world, set `?map=<world>` and reload cleanly into that world.
- **Visuals:** Side-by-side pill buttons in `.intro-actions` with cyberpunk neon glows (Cyan for Metro, Magenta for Ampang).
- **Keyboard:** `Enter` key activates the currently loaded world.
- **Server:** `toolkit/lib/serve.js` routes map asset requests based on active world without requiring separate server instances.

## Architecture & Integration Points
1. `captures/live/assets/index-BF0aHqAk.js` & `mods/ampang/overlay/assets/index-BF0aHqAk.js`:
   - Inspect URL search param `map` (defaulting to `metro`).
   - Render `ENTER METRO` and `ENTER AMPANG` buttons inside `.intro-actions`.
   - Update `Rm` (`/maps/<world>/`) or dynamically fetch based on active map.
2. `captures/live/assets/index-EZerhYt4.css`:
   - Enhance `.intro-actions` with flex gap and wrap styling for dual pill buttons.
   - Add `.intro-button--metro` and `.intro-button--ampang` neon accents.
3. `toolkit/lib/serve.js`:
   - Allow query parameter or direct path resolution for `/maps/ampang/*` and `/maps/metro/*`.
