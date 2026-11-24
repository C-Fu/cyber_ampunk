# Feature Research

**Domain:** Title Screen World Selection & Mission/Token Bounds Fixes (v1.1)
**Researched:** 2026-11-25
**Confidence:** HIGH

## Feature Landscape

### Table Stakes (Users Expect These)

| Feature | Why Expected | Complexity | Notes |
|---|---|---|---|
| Dual-world Start buttons on Title Screen | User explicitly requested splitting Start between Metro World and Ampang | MEDIUM | Replace single `ENTER` button in `.intro-actions` with `ENTER METRO` and `ENTER AMPANG` |
| Seamless world loading for chosen map | Clicking `ENTER AMPANG` must load Ampang; `ENTER METRO` must load Metro | MEDIUM | Coordinate with `serve.js` (`/__map/<name>`) or `?map=<name>` URL param |
| All mission checkpoints inside map bounds | Missions with out-of-bounds checkpoints are uncompletable | MEDIUM | 11 checkpoints across 7 missions fall outside Ampang's `[-1200, 1200] x [-1000, 1000]` bounds |
| All sigil tokens inside map bounds | Out-of-bounds sigils cannot be collected | MEDIUM | 16 of 54 sigils fall outside Ampang's bounds |

### Differentiators (Competitive Advantage)

| Feature | Value Proposition | Complexity | Notes |
|---|---|---|---|
| Road-snapped mission/sigil remapping for Ampang | Ensures checkpoints and tokens sit on navigable roads/walkways rather than inside buildings or water | HIGH | Uses `map.json` `roads` graph (`OX(s.roads)`) |
| Keyboard shortcut support on Title Screen | Pressing `Enter` launches the default/focused world without breaking existing `verify-drive.js` harnesses | LOW | Keep `Enter` keydown handler working for default selection |

### Anti-Features (Commonly Requested, Often Problematic)

| Feature | Why Requested | Why Problematic | Alternative |
|---|---|---|---|
| Full source rebuild from upstream | Cleaner code | Upstream lacks the driving/mission layer | Patch `mods/ampang/overlay/` cleanly and deploy via `toolkit deploy` |

---
*Feature research for: Threejs-Punk Ampang v1.1*
*Researched: 2026-11-25*
