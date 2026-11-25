# Roadmap: Threejs-Punk Ampang — Milestone v1.1

**Milestone:** v1.1 — Title World Selector & Gameplay Bounds Fixes
**Phases:** 7 – 9 (continues from v1.0 Phase 6)

## Overview

| # | Phase | Goal | Requirements |
|---|---|---|---|
| 7 | Title Screen Dual-World Selector & Routing | Split title screen Start button into `ENTER METRO` and `ENTER AMPANG` with seamless world switching | UI-01, UI-02, UI-03, UI-04 | Complete |
| 8 | Mission, Race & Sigil Bounds Fixes | Audit and road-snap all out-of-bounds mission checkpoints, race gates, and sigils for Ampang | FIX-01, FIX-02, FIX-03, FIX-04 | Complete |
| 9 | End-to-End Verification & Polish | Verify both worlds boot from title screen and all missions/tokens pass bounds & gameplay checks | VER-03, VER-04 | Complete |

---

## Phase Details

### Phase 7: Title Screen Dual-World Selector & Routing
**Goal:** Players can choose between Metro World and Ampang directly from the title screen.
**Requirements:** UI-01, UI-02, UI-03, UI-04
**Success Criteria:**
1. Title screen displays `ENTER METRO` and `ENTER AMPANG` buttons side by side.
2. Clicking either button loads the selected world (`metro` or `ampang`) with its matching `map.json`, `landuse.webp`, and `minimap.webp`.
3. Pressing `Enter` on the title screen still launches the game cleanly.

### Phase 8: Mission, Race & Sigil Bounds Fixes
**Goal:** Every mission checkpoint, race gate, and sigil token is within playable map bounds and reachable on Ampang's road network.
**Requirements:** FIX-01, FIX-02, FIX-03, FIX-04
**Success Criteria:**
1. Zero mission `start` or `route` points fall outside `[-1200, 1200] x [-1000, 1000]` when Ampang is active.
2. Zero race `start` or `route` gates fall outside Ampang bounds.
3. Zero sigil `anchor` points fall outside Ampang bounds, and relocated points snap to navigable roads.

### Phase 9: End-to-End Verification & Polish
**Goal:** Both worlds and all bounds fixes are verified end-to-end in Chrome WebGPU.
**Requirements:** VER-03, VER-04
**Success Criteria:**
1. Bounds validation script reports 0 out-of-bounds entries for both Metro and Ampang.
2. `toolkit verify` passes boot and driving checks for both `ENTER METRO` and `ENTER AMPANG`.
