---
id: 261124-wrp
slug: change-title-to-cyber-ampunk-and-remove-
date: 2026-11-24
type: quick
description: Change title to CYBER_AMPUNK, subtitle to ://BY C-Fu, kicker to through the looking glass, and remove all mentions of Anderson Mancini and Sunag
status: in_progress
---

# Quick Task: Rebrand to CYBER_AMPUNK & Clean Credits

## User Request
- Change the title from `THREEJS PUNK` to `CYBER_AMPUNK`
- Title screen subtitle: change `ANDERSON MANCINI . SUNAG` to `://BY C-Fu`
- Kicker: `THROUGH THE GLASS` -> `THROUGH THE LOOKING GLASS`
- Remove all mentions, words, sentences of `ANDERSON MANCINI` and `SUNAG` from the game

## Planned Changes
1. **Game Bundle (`assets/index-BF0aHqAk.js`)**:
   - Title screen:
     - `through the glass` -> `through the looking glass`
     - `<h1 class="intro-brand" aria-label="THREEJS-PUNK">` -> `<h1 class="intro-brand" aria-label="CYBER_AMPUNK">`
     - `<span class="intro-brand-line">THREEJS</span>` -> `<span class="intro-brand-line">CYBER_</span>`
     - `<span class="intro-brand-line intro-brand-line--accent">PUNK</span>` -> `<span class="intro-brand-line intro-brand-line--accent">AMPUNK</span>`
     - `<p class="intro-credit">Anderson Mancini · Sunag</p>` -> `<p class="intro-credit">://BY C-Fu</p>`
   - About modal:
     - `<p class="about-brand-title">THREEJS-PUNK</p>` -> `<p class="about-brand-title">CYBER_AMPUNK</p>`
     - `<small class="about-brand-subtitle">BY ANDERSON MANCINI &amp; SUNAG</small>` -> `<small class="about-brand-subtitle">://BY C-Fu</small>`
     - `Threejs-Punk drops you into...` -> `Cyber_Ampunk drops you into...`
     - `<button ... class="refresh-button-panel about-link-anderson">Anderson Mancini</button>` -> `C-Fu`
     - `<button ... class="refresh-button-panel about-link-sunag">Sunag</button>` -> hidden
     - `<p class="about-model-credits">By Anderson Mancini &amp; Sunag</p>` -> `<p class="about-model-credits">://BY C-Fu</p>`
   - Garage & Achievements modals:
     - Header brand `THREEJS-PUNK` -> `CYBER_AMPUNK`
2. **HTML & Metadata (`index.html` & `manifest.webmanifest`)**:
   - Title: `CYBER_AMPUNK | Cyberpunk Driving Game in WebGPU`
   - Manifest name and short_name: `CYBER_AMPUNK`
   - Remove/replace all author meta tags, Twitter card, OpenGraph, JSON-LD schema, and noscript text referencing Anderson Mancini and Sunag.
3. **Overlay & Build Deployment**:
   - Place updated files in `mods/ampang/overlay/` and deploy to `builds/ampang/`.
4. **Verification & Harness**:
   - Update verification scripts in `tools/` and `toolkit/` to recognize `THROUGH THE LOOKING GLASS`.
   - Boot game, capture title screen screenshot, verify in-game visual rendering.
