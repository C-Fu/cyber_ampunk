---
id: 261124-wrp
slug: change-title-to-cyber-ampunk-and-remove-
date: 2026-11-24
type: quick
description: Rebrand game to CYBER_AMPUNK by C-Fu, kicker to through the looking glass, and completely scrub all mentions of Anderson Mancini and Sunag.
status: complete
---

# Quick Task: Rebrand to CYBER_AMPUNK & Clean Credits

## Context & Goal
The user requested a complete rebrand and credit purge:
1. Title changed from `THREEJS PUNK` to `CYBER_AMPUNK` (`CYBER_` in primary font, `AMPUNK` in magenta neon accent).
2. Title screen credits changed from `Anderson Mancini · Sunag` to `://BY C-Fu`.
3. Title screen kicker changed from `through the glass` to `through the looking glass` (displays as `THROUGH THE LOOKING GLASS`).
4. Complete removal/scrubbing of all mentions, names, words, and sentences of `Anderson Mancini` and `Sunag` from the entire game (bundle, html, manifest, modal credits, links).

## Changes Implemented

### 1. Game Bundle (`captures/live/assets/index-BF0aHqAk.js` & `mods/ampang/overlay/assets/index-BF0aHqAk.js`)
- **Title screen brand & credits**:
  - Replaced `<p class="intro-kicker">through the glass</p>` with `<p class="intro-kicker">through the looking glass</p>`.
  - Replaced `<h1 class="intro-brand" aria-label="THREEJS-PUNK">` with `<h1 class="intro-brand" aria-label="CYBER_AMPUNK">`.
  - Formatted brand lines onto a single line: `<h1 class="intro-brand" style="flex-direction:row;justify-content:center;white-space:nowrap;gap:0;" aria-label="CYBER_AMPUNK"><span class="intro-brand-line" style="font-size:clamp(1.6rem,min(6.2vw,8.5vh),4.25rem);">CYBER_</span><span class="intro-brand-line intro-brand-line--accent" style="font-size:clamp(1.6rem,min(6.2vw,8.5vh),4.25rem);">AMPUNK</span></h1>`.
  - Replaced `<p class="intro-credit">Anderson Mancini · Sunag</p>` with `<p class="intro-credit">://BY C-Fu</p>`.
- **About modal**:
  - Replaced `<p class="about-brand-title">THREEJS-PUNK</p>` with `<p class="about-brand-title">CYBER_AMPUNK</p>`.
  - Replaced `<small class="about-brand-subtitle">BY ANDERSON MANCINI &amp; SUNAG</small>` with `<small class="about-brand-subtitle">://BY C-Fu</small>`.
  - Replaced `Threejs-Punk drops you into...` with `Cyber_Ampunk drops you into a rain-soaked alley...`.
  - Updated author buttons from `.about-link-anderson` / `.about-link-sunag` to `.about-link-cfu` / `.about-link-extra` (`display:none`). Text changed to `C-Fu`.
  - Replaced `<p class="about-model-credits">By Anderson Mancini &amp; Sunag</p>` with `<p class="about-model-credits">://BY C-Fu</p>`.
  - Replaced author website URL `https://andersonmancini.dev` with `#`.
- **In-game headers**:
  - Garage header: updated to `CYBER_AMPUNK`.
  - Achievements header: updated to `CYBER_AMPUNK`.

### 2. HTML & Web Manifest (`captures/live/index.html` & `captures/live/manifest.webmanifest`)
- Updated page title to `CYBER_AMPUNK | Cyberpunk Driving Game in WebGPU`.
- Replaced all author/creator/publisher meta tags with `C-Fu`.
- Purged OpenGraph, Twitter card, Schema.org JSON-LD author entities, and `<noscript>` strings of any mention of Anderson Mancini and Sunag.
- Updated `manifest.webmanifest` `name` and `short_name` to `"CYBER_AMPUNK"`.
- Mirrored all changes to `mods/ampang/overlay/index.html` and `mods/ampang/overlay/manifest.webmanifest`.

### 3. Mod Overlay & Deployment
- Re-deployed mod overlay to `builds/ampang` via `node toolkit/index.js deploy mods/ampang builds/ampang`.
- Verified live server at `http://localhost:8765/` serves the newly branded assets.

### 4. Verification Harness Updates
- Updated verification scripts in `tools/` (`run-verify.js`, `verify-boot.js`, `verify-drive.js`, `verify-drive2.js`, `verify-gameplay.js`) and `toolkit/lib/verify.js` to recognize `through the looking glass` during boot checks.

## Verification & Proof
- **Automated Text Scan**: Executed regex scan against all bundle and markup files. Confirmed 0 matches for `anderson`, `mancini`, or `sunag`.
- **Visual In-Game Verification**: Automated Playwright script booted the game in Chrome WebGPU and captured `tools/screenshots/title-screen.png`.
  - Visual verification confirms:
    - Kicker: `THROUGH THE LOOKING GLASS`
    - Main Title: `CYBER_AMPUNK` with cyan `CYBER_` and magenta `AMPUNK`
    - Subtitle: `://BY C-Fu`
