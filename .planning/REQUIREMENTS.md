# Requirements: Threejs-Punk Ampang — Milestone v1.1

**Milestone:** v1.1 — Title World Selector & Gameplay Bounds Fixes
**Defined:** 2026-11-25
**Core Value:** Driving through a recognizable, cyberpunk-styled Ampang/KLCC map in the unmodified/cleanly-overlaid game build, with seamless world selection and playable missions/tokens.

## v1.1 Requirements

### Title Screen & World Routing
- [ ] **UI-01**: Title screen `.intro-actions` renders two side-by-side buttons (`ENTER METRO` and `ENTER AMPANG`) styled consistently with `.intro-button`.
- [ ] **UI-02**: Clicking `ENTER METRO` or `ENTER AMPANG` launches the corresponding world (`?map=metro` / `?map=ampang` and/or `/__map/<name>`).
- [ ] **UI-03**: Pressing `Enter` on the title screen launches the active/default world so existing keyboard navigation and automated harnesses remain compatible.
- [ ] **UI-04**: `toolkit/lib/serve.js` serves both `/maps/metro/*` and `/maps/ampang/*` cleanly without requiring manual `/__map/` pre-calls.

### Mission, Race & Sigil Bounds Fixes
- [ ] **FIX-01**: All 17 missions (`Gf`) have `start` and `route` coordinates within Ampang map bounds (`[-1200, 1200] x [-1000, 1000]`) when Ampang is active.
- [ ] **FIX-02**: All 23 races (`pl`) have `start` and `route` gate coordinates within Ampang map bounds when Ampang is active.
- [ ] **FIX-03**: All 54 sigils (`ko`) have `anchor` coordinates within Ampang map bounds when Ampang is active.
- [ ] **FIX-04**: Out-of-bounds coordinates are snapped to navigable Ampang road segments (`map.json` `roads`) rather than naive bounding-box edges.

### Verification & Polish
- [ ] **VER-03**: Automated bounds-check script verifies 0 out-of-bounds mission checkpoints, race gates, and sigils on both Metro and Ampang.
- [ ] **VER-04**: `toolkit verify` confirms both `ENTER METRO` and `ENTER AMPANG` boot cleanly in Chrome WebGPU without console/page errors.

## Traceability

| Requirement | Phase | Status |
|---|---|---|
| UI-01, UI-02, UI-03, UI-04 | Phase 7 | Complete |
| FIX-01, FIX-02, FIX-03, FIX-04 | Phase 8 | Complete |
| VER-03, VER-04 | Phase 9 | Complete |

---
*Requirements defined: 2026-11-25*
