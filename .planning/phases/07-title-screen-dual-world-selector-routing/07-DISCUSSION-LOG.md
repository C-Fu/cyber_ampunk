# Phase 7: Title Screen Dual-World Selector & Routing — Discussion Log

**Date:** 2026-11-25
**Phase:** 07-title-screen-dual-world-selector-routing
**Mode:** Interactive Autonomous

## Decisions Reached

1. **World Switching Execution:**
   - **Decision:** Fast page reload with query parameter (`?map=ampang` or `?map=metro`).
   - **Rationale:** The Three.js WebGPU backend and Rapier WASM physics engine pre-initialize assets and memory buffers during page boot. A clean reload with query parameters ensures WebGPU pipeline state, Rapier collision worlds, and city kit assets are cleanly mounted with 0 memory leaks or state desync.

2. **Button Layout & Styling:**
   - **Decision:** Side-by-side pill buttons in `.intro-actions` styled with cyberpunk neon accents.
   - **Style Details:**
     - Left: `ENTER METRO` (cyan neon accent border/glow, matching `CYBER_`)
     - Right: `ENTER AMPANG` (magenta neon accent border/glow, matching `AMPUNK`)
     - Preserves `.intro-button` base class for transitions and typography.

3. **Keyboard 'Enter' Navigation:**
   - **Decision:** Pressing `Enter` launches the currently active / loaded world.
   - **Rationale:** Guarantees backward compatibility with existing CDP automation harnesses (`verify-drive.js`, `toolkit verify`) and keyboard-only players.

4. **Server Routing Integration:**
   - `toolkit/lib/serve.js` serves `/maps/ampang/*` when requested and respects `?map=` URL parameter / activeMap state.
