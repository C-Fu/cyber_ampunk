# Stack Research

**Domain:** Browser-based Three.js/WebGPU Cyberpunk Driving Game Modding (v1.1)
**Researched:** 2026-11-25
**Confidence:** HIGH

## Recommended Stack

### Core Technologies

| Technology | Version | Purpose | Why Recommended |
|---|---|---|---|
| Vanilla JS / DOM (ES2022) | Browser native | Title screen UI dual-button injection (`intro-actions`) and `URLSearchParams` map selection | Zero new dependencies; matches the existing Vite production bundle (`index-BF0aHqAk.js`) |
| Node.js | v24+ | `toolkit/lib/serve.js` routing & bounds-validation/remapping scripts | Matches existing `toolkit/` and `tools/` scripts |
| CSS Flexbox | Browser native | Styling `.intro-actions` for side-by-side `ENTER METRO` and `ENTER AMPANG` buttons | `.intro-actions` already uses `display:flex;justify-content:center` in `index-EZerhYt4.css` |

### What NOT to Use
- **No external UI frameworks (React/Vue)**: The bundle is a compiled Vite output; adding a framework is unnecessary overhead.
- **No runtime coordinate guessing**: Mission/race/sigil coordinates should be deterministically validated and remapped against `map.json` `bounds` and `roads` at build/patch time.

---
*Stack research for: Threejs-Punk Ampang v1.1*
*Researched: 2026-11-25*
