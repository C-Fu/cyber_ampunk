---
phase: 10-boot-foundation-stateless-serve-import-once-title
title: "Phase 10 — UI Review"
reviewed: 2026-12-05
baseline: "10-UI-SPEC.md (status: approved), then 6-pillar standards on their own merits"
status: advisory
advisory: true
blocking: false
note: "Retroactive review — should have run right after Phase 10 executed; advisory, not blocking."
audited_file: "mods/ampang/overlay/index.html"
audited_commit: "5e2625e (master); builds/ampang/index.html was byte-identical at audit time"
screenshots: "captured — 28 evidence frames, headless Chrome via Playwright 1.65.1, read-only server on 127.0.0.1:8877"
interaction_captures: "captured — focus, hover, chosen/loading, error, retry→handoff, ?nointro, reduced-motion, forced-colors, no-JS"
scores:
  copywriting: 3
  visuals: 2
  color: 3
  typography: 3
  spacing: 3
  experience_design: 2
overall: 16
out_of: 24
findings:
  critical: 0
  major: 3
  minor: 17
  needs_human_review: 1
priority_fixes:
  - "Move the status row (LOADING WORLD / LINK FAILED) above the cards and focus RETRY on error"
  - "Keep both ENTER buttons above the fold at 1280x720 and 1366x768"
  - "Stop the brand clipping at <=360px (lower the clamp floor; needs a UI-SPEC amendment)"
registry_audit: "skipped — no components.json; UI-SPEC lists no registries"
---

# Phase 10 — UI Review

**Audited:** 2026-12-05
**Baseline:** `10-UI-SPEC.md` (approved) first, then the 6 pillars on their own merits
**Screenshots:** captured (headless Chrome, real input driven through Playwright/CDP)
**Interaction captures:** captured (10 states)

> **Status: advisory.** This review is retroactive and non-blocking. The mainstream path —
> Ready → pick → handoff — works and was verified against the **real bundle**. No critical
> findings. The three majors are all "the right element is in the wrong place on screen".

---

## Pillar Scores

| Pillar | Score | Key Finding |
|--------|-------|-------------|
| 1. Copywriting | 3/4 | All 13 contract strings are byte-exact; the error copy assumes a network cause and the `?nointro` failure path has no copy at all |
| 2. Visuals | 2/4 | Strong focal point and a clean 1080p composition, but **both ENTER buttons sit below the fold at 1280×720 / 1366×768** and the **brand is clipped at 320px** |
| 3. Color | 3/4 | Palette is exact (declared tokens + white on headings only); the chosen-card border is an undeclared 6th accent use and vanishes in forced colors |
| 4. Typography | 3/4 | Exactly 4 sizes / 2 weights / 2 families with real variable bold; the `2rem` clamp floor overflows below 395px |
| 5. Spacing | 3/4 | Every value is on the 4-grid; card-grid top margin is 32px where the scale assigns 48px, plus an undeclared error-state padding override |
| 6. Experience Design | 2/4 | Keyboard model, import-once and handoff are solid, but **the loading hint and error box render below the fold** — a failed import looks like nothing happened |

**Overall: 16/24**

---

## Top 3 Priority Fixes

1. **Status feedback is below the fold (`index.html:559-567`)** — at 1280×720 the `LINK FAILED` box lands at y=861–1020 in a 720px viewport and at 375×812 at y=1140; nothing scrolls or moves focus, so a failed import leaves the screen pixel-identical to Ready — *Move `.intro-actions` and `.intro-error` to directly after `.intro-tagline` (before `.intro-cards`), and in `showError()` call `errBox.scrollIntoView({block:'nearest'})` then `retry.focus()`. Verify's selectors are unaffected.*
2. **Primary CTAs hidden on common laptops (`index.html:182, 214, 276-282, 305-315`)** — both ENTER buttons render at y=740–784 in every two-column width: fully off-screen at 1280×720, sliced at 1366×768; on phones the Ampang button is always below the fold; there is no scroll cue — *Add a short-viewport compaction (`@media (min-width:768px) and (max-height:820px)`: shell padding-block 32px, stack gap 24px, `margin-top:0` on the cards, still `max-height:176px`), or move the buttons into the shared `.intro-actions` row, which the spec already permits.*
3. **Brand clips at ≤360px (`index.html:231`)** — the `clamp(2rem, …)` floor makes `CYBER_AMPUNK` 347px wide: −13.6px margins and 14px of horizontal overflow at 320px, 6px margins at 360px — *Lower the floor to `1.6rem` (as the game's own `tie()` does) and let the two spans stack (`display:inline-block`). The Display token is pinned by UI-SPEC, so this needs a spec amendment.*

---

## Method & Limitations

- **Setup.** A throwaway read-only server (outside the repo, port 8877 only, deleted afterwards) resolved each request overlay → `builds/ampang` → `captures/live`, mirroring `toolkit deploy` without writing to either tree. The shell was the audited file, unmodified.
- **Evidence.** Computed-style and rect measurements on **15 viewports** (1920×1080 … 320×568, plus 200 % / 400 % zoom equivalents), each with a viewport screenshot. States were driven with real keyboard/mouse input; the bundle request was stalled or aborted via request routing to freeze loading and error states.
- **Real boot.** The real bundle was booted twice (with WebGPU, and with `navigator.gpu` removed) while a page-side sampler logged DOM events every 100 ms.
- **Not assessed.** The in-game phase after handoff (headless boot stalls in the bundle's own loader — outside the shell). Screen-reader speech is **inferred from DOM mutations**, not tested with a real AT. Forced colors is CDP emulation, not a real Windows HC theme. Classic scrollbars cannot be judged here (see m18).

---

## UI-SPEC Conformance (contract first)

| Contract item | Verified | Verdict |
|---|---|---|
| Typography: exactly 4 sizes, 2 weights | Computed text nodes: `12px/700`, `16px/400`, `28px/700`, `68px/700` + Gloock `16px/400` → 4 sizes, weights {400, 700}, families {Orbitron, Gloock} | ✅ met |
| Line heights 1.1 / 1.2 / 1.5 / 1.4 | 74.8/68, 33.6/28, 24/16, 16.8/12 | ✅ met |
| Real Orbitron 700 | `orbitron-latin.woff2` has `fvar`/`avar`/`HVAR`; canvas ink at 700 is +53 % over 400; `CSS.getPlatformFontsForNode` reports `Orbitron [web]` / `Gloock [web]` | ✅ met |
| Fallback stacks | Gloock → Georgia proven; Orbitron → system-ui declared (a locally installed Orbitron intercepted on this machine) | ✅ met |
| Label letter-spacing 0.18em, uppercase | 2.16px at 12px; markup + `text-transform` | ✅ met |
| Display / Heading letter-spacing | 0.08em is set on brand and card names; the contract lists letter-spacing for the Label role only | ⚠ m17 |
| Color 60/30/10 | `#05070a` shell + page, `#0d131a` cards with `rgba(52,245,233,.18)` border, accent on 4 elements | ✅ met |
| Accent reserved list | `AMPUNK`, rule, 2 buttons (+ hover fill, focus ring) — **plus** the chosen-card border | ⚠ m13 |
| Destructive / amber scoping | `#ff4f5e` only in `.intro-error*` + RETRY; `#ffd60a` only on `.intro-hint` | ✅ met |
| Off-palette colors | Pure `#fff` on brand `CYBER_` and both card names | ⚠ m13 |
| Contrast | Computed (WCAG formula) from the implemented colors and opacities: accent 14.8:1, neutral 12.3:1, amber 14.3:1, error 6.3:1, kicker 6.7:1, meta 7.3:1, credit 5.1:1 — all AA (spec's quoted figures are off but conservative) | ✅ met |
| Copy strings (13) | Byte-exact in DOM **and** source (`45 4e 54 45 52 20 …` for both labels); ZWSP in all names + taglines | ✅ met |
| Shell fixed / inset 0 / z 100 / overflow-y auto | Confirmed; page itself never scrolls | ✅ met |
| Layout order | kicker → brand → rule → tagline → cards → actions → credit; buttons live inside the cards and `.intro-actions` holds only the hint (both allowed by the "either way" clause) | ✅ met |
| 2-col ≥768, 1-col below | Flex with `calc(50% - 12px)` basis; visually equivalent to the spec's grid | ✅ met |
| Scanline 0.04, pointer-events none | `repeating-linear-gradient`, 1px white every 3px, `::after`, `pointer-events:none` | ✅ met |
| Stills | Exactly 2 `<img>`, 1280×720 natural, 16:9 box, `object-fit:cover`, `alt=""`, eager | ✅ met |
| Focus visibility | Button outline `#34f5e9 2px / offset 2px`; card inset ring via `:focus-within`; zero `outline:none` rules | ✅ met |
| Keyboard | Tab → Metro; ArrowRight/Left rove with wrap-around and never activate; Enter/Space native; Escape no-op; second activation is a no-op (1 module, 1 request) | ✅ met |
| Reduced motion | Transitions 0s, handoff instant — but the static scanline is deleted | ⚠ m8 |
| `aria-live` announcements | WR-04's core defect is **fixed** (text-driven `#boot-status`) — a duplicate region remains | ⚠ m4 |
| Error state | Heading/body/RETRY shown, hint hidden, buttons re-enabled, `data-state="error"` — **but rendered off-screen on most viewports** | ⚠ M1 |
| No module script before pick; replaceState then one import | `/#boot-module` appended once; URL `/?map=<w>&nointro` precedes the import | ✅ met |
| Handoff fade ~200 ms then remove | Opacity 1 → .59 → .13 → removed at 229 ms | ✅ met |
| `?nointro` → zero shell nodes | True after load — but the shell **is** in the markup and is removed by script (spec says "loader returns before building the shell") | ⚠ m7 |
| Staggered reveal cleared on ready | Not implemented; shell is fully visible at first paint (FCP 64 ms) | ➖ beneficial deviation |
| Spacing: card grid top margin 2xl (48px) | 32px | ⚠ m12 |
| Pre-pick budget | 6 requests (document, 2 fonts, 2 stills, favicon), all 200; no bundle, map, canvas or audio before the pick | ✅ met |

---

## Detailed Findings

Severity: **critical** = breaks the task on a mainstream path · **major** = contract breach or notable gap with user-visible effect · **minor** = polish / drift.

### Pillar 1: Copywriting (3/4)

All 13 contract strings match byte-for-byte (`index.html:514-568`). Labels are specific, the error has heading + body + action, there are no generic labels and no empty state is needed.

- **m14 · minor — error copy assumes a network cause; `?nointro` failure has no copy.** `index.html:565` says "Check your connection" for *any* rejected import (a corrupt or missing hashed bundle gets the same advice). On the `?nointro` path (`:677-691`, `:672-675`) nothing is rendered at all. The `<noscript>` text (`:506`) has a double space and no terminal punctuation. *Fix:* make the body cause-neutral ("Couldn't start the world. Retry, or reload the page.") and give the deep-link path the same block.
- **Observation (no score impact, spec-mandated):** each card repeats its own name ("METRO" then "Metro — …"); "LINK FAILED" is engine jargon kept deliberately to align with the bundle loader.

### Pillar 2: Visuals (2/4)

What works: an unambiguous focal point (68px brand, white + teal with a glow), hierarchy by size/weight, the neon rule, faint scanlines, and full-width outlined CTAs inside each card. At 1920×1080 the composition is clean and on-brief.

- **M2 · major — both ENTER buttons below the fold on common laptops.** `index.html:182` (64px padding) + `:214` (32px stack gap ×4) + `:280` (32px card margin) + `:305-315` (16:9 stills) put the buttons at **y=740–784** in every two-column width. Measured: not in view at **1280×720** and at all 200 % zoom equivalents; sliced at **1366×768** (28 of 44px visible); 16px to spare at 1280×800. On phones (390/375/360) the Ampang button is always below the fold. The spec's backstop ("reachable without scroll trap") passes literally, and the clickable card mitigates it — but a CTA you cannot see is not a CTA, and nothing signals scrollability. *Fix:* see Top 3 #2.*
- **M3 · major — brand clipped at 320px.** `index.html:231` — `clamp(2rem, min(7vw, 9vh), 4.25rem)`. At the 32px floor `CYBER_AMPUNK` is 347.3px wide and cannot break, so margins are **−13.6px at 320** (14px horizontal overflow, both end letters cut), 6.4px at 360, 21.4px at 390. This is also a WCAG 1.4.10 Reflow failure at 400 % zoom (1280 → 320 CSS px). *Fix:* see Top 3 #3.*
- **m10 · minor — stills carry baked-in HUD chrome.** Both `title/*.webp` frames include the minimap, speed bar and a "DRAG TO LOOK AROUND" tutorial prompt, which reads as an instruction on the title screen. The Ampang still shows a car in a lot — no KLCC skyline, despite its tagline. *Fix:* recapture with the HUD hidden, framed on the tagline's subject.
- **m11 · minor — top-anchored composition on tall displays.** `index.html:185` `align-items: flex-start`: 191px dead space below the stack at 1080p, 551px at 1440p. *Fix:* `justify-content: safe center` on the cross axis, or `margin-block: auto` on the stack.

### Pillar 3: Color (3/4)

Measured accent usage at Ready: `AMPUNK` span, the rule, two button borders + labels — exactly the reserved list. Destructive and amber are correctly scoped. No hardcoded colors outside the palette except white.

- **m13 · minor — undeclared uses.** (a) Pure `#ffffff` on the brand's `CYBER_` (`:235`, `:239`) and both card names (`:327`) is not in the Color table. (b) `.intro-card--chosen { border-color: #34f5e9 }` (`:302-304`) is a sixth accent use the spec names as a class but never colours. (c) Opacity-derived neutrals — kicker .7, meta .75, credit .6 (`:225`, `:350`, `:461`) — fall below the spec's "≥ 9:1" figure (credit is 5.1:1) while still passing AA. *Fix:* add a "Heading" white row and a "Selected" accent row to the spec; or drop white in favour of `#c8d3e0` at full opacity.
- **m5 · minor (a11y) — chosen state is color-only and disappears in forced colors.** Under `forced-colors: active` the chosen card's border computes to `rgb(255,255,255)`, identical to every other card; the only remaining cue is the disabled button's system green. The neon rule goes black-on-black (decorative). Focus stays clearly visible (white inset ring + cyan outline). *Fix:* add a non-colour cue — `@media (forced-colors: active) { .intro-card--chosen { border-width: 2px; } }`, or a text tag.

### Pillar 4: Typography (3/4)

The token contract is met exactly and the bold is real. Gloock gives the taglines genuine editorial contrast against Orbitron.

- **M3 (root cause) · major** — the Display clamp floor; see Pillar 2.
- **m17 · minor — undeclared letter-spacing.** `:234` and `:326` add `0.08em` to the brand and card names; the Typography table declares letter-spacing for the Label role only. Harmless, but it widens the brand by ~31px and contributes to M3. *Fix:* record it in the spec or remove it.
- **m2 (part) · minor — orphan in the error body.** `:430-435` wraps to "…connection and try / again." *Fix:* `text-wrap: balance`, as the tagline already does.
- Note: the approved spec resolves CONTEXT's "two weights" brand as 700 + accent colour (the in-game brand is 600/700, both white). No finding — recorded for traceability.

### Pillar 5: Spacing (3/4)

Every spacing value is a multiple of 4 and sits on the declared scale: 64/24 shell padding, 32 stack gap, 24 card gap, 16 card padding and inner gaps, 8 button padding-y, 24 padding-x, 44 min-height, 4 radius. Rhythm is consistent (32 / 32 / 64 between sections).

- **m12 · minor — token drift.** `index.html:280` `.intro-cards { margin-top: 32px }` where the scale assigns **2xl 48px** to "card grid top margin". `:418-420` adds an undeclared `padding-bottom: 24px` override whenever the error box is shown. `:287` uses `calc(50% - 12px)` — correct half-gap math, but 12px is not a token. *Fix:* either set `margin-top: 48px` and drop the stack gap before the cards, or amend the scale's usage column.

### Pillar 6: Experience Design (2/4)

What is solid — and was verified against the real bundle: one pick → one `#boot-module` → one request; `replaceState` precedes the import; the game's own progress ring takes over within ~0.4 s locally (loader t=719 ms, `is-handoff` t=720, shell removed t=923) on a matching near-black, with **no white flash and no restyle**; broken stills degrade gracefully (16:9 box kept, neutral fill); the keyboard model matches the contract exactly.

- **M1 · major — loading hint and error box render below the fold.** `index.html:559-567` places `.intro-actions` and `.intro-error` *after* the cards. Measured: `LOADING WORLD` sits at y=833 (visible only on ≥850px-tall viewports); the `LINK FAILED` box is at **y=861–1020 at 1280×720** and **y=1140–1299 at 375×812**. `showError()` (`:602-617`) neither scrolls nor moves focus. A user who clicks a card still (the natural gesture — it is what is on screen) sees **nothing change** when the import fails. This undercuts D-14's "no silent failure" intent even though the markup is correct. *Fix:* see Top 3 #1.*
- **m1 · minor — stale chosen highlight.** `:626-627` adds `.intro-card--chosen` but nothing ever removes it. After a failed Metro pick, picking Ampang leaves **both** cards highlighted (verified: `["metro","ampang"]`), and the failed card keeps its "selected" border throughout the error state. *Fix:* clear the class from all cards at the top of `setBusy()` and in `showError()`.
- **m3 · minor (a11y) — focus is dropped and never restored.** Disabling the buttons (`:619-625`) blurs the activated one; `document.activeElement` becomes `<body>` and stays there through the error. Tab then lands on the *other* world's ENTER button before RETRY. *Fix:* `retry.focus()` in `showError()` (also resolves M1's visibility).
- **m4 · minor (a11y) — WR-04 is fixed, but a duplicate region remains.** The original defect no longer holds: `setState()` (`:592-600`) now writes real text and mutations were observed (`Ready → Loading world` at t=10 ms, `→ Load failed` at t=19 ms). However `.intro-hint` (`aria-live="polite"`, `:560`) re-sets its text in the **same task** (`:630`), so two polite regions fire at once → "Loading world" is announced twice. `.intro-error`'s `role="alert"` changes only `hidden` (`:611`), which not all AT announce. *Fix:* drop `aria-live` from the hint (keep `#boot-status` as the single announcer) and make its error message specific ("Couldn't load Metro. Retry available.").
- **m2 · minor — RETRY has no hover or active affordance.** `:436-454` styles rest and `:focus-visible` only; no `.intro-retry:hover` rule exists and hovering changes nothing, unlike the ENTER buttons which fill. *Fix:* mirror `.intro-button:hover` in destructive red, plus a 120 ms transition.
- **m15 · minor (motion) — loading is a static label with no watchdog.** `LOADING WORLD` has no animation and `importOnce()` (`:634-645`) has no timeout: a stalled request leaves both buttons disabled until the browser's own network timeout. *Fix:* a reduced-motion-aware pulse on the hint and a ~20 s watchdog that routes to `showError()`.
- **m6 · minor — no-JS shows dead buttons and hides the notice.** With JavaScript disabled the shell still renders (`data-ready="false"`), both ENTER buttons do nothing, and the `<noscript>` notice (`:505-507`) sits at [0,0,1280,18] **under** the fixed opaque shell (`elementFromPoint` at its centre returns `div#title-shell`), in default black text. *Fix:* `<noscript><style>#title-shell{display:none}</style>…</noscript>`, styled in the palette.
- **m7 · minor — `?nointro` deep link is unstyled and has no failure surface.** (a) The page background exists only via `body:has(#title-shell)` (`:158-163`); once the shell is removed the canvas is transparent → **white** until the bundle's loader mounts (`04-nointro-held-bundle.png`). On localhost this never painted in 5 navigations (loader mounted between 75 ms and 160 ms, before the first paint at 244 ms); it will on slower hosting or devices. (b) The shell is in every document and removed by script (`:680`), so under a slow link the title header paints first — verified with split delivery: header in the DOM and painted for the full 2.5 s gap, then gone. (c) A rejected import, or an unknown/missing world, leaves a blank page with no message and no retry (IN-03, still open). *Fix:* `html { background: #05070a; color-scheme: dark; }` unconditionally, and keep the shell mounted on the unknown-world branch as the code review proposed.
- **m9 · minor (a11y) — pinch-zoom disabled.** The viewport meta (`:6-9`, inherited from the captured head) carries `user-scalable=no, minimum-scale=1.0, maximum-scale=1.0` — WCAG 1.4.4. *Fix:* remove those three tokens.
- **m8 · minor — reduced-motion deletes the static scanline.** `:498-500` sets `background: none` under `prefers-reduced-motion`. The scanline is not animated, so there is no motion to reduce; the spec says only the fade/transition is disabled. *Fix:* drop the override (or amend the spec to make the removal explicit).*
- **m16 · minor (latent) — cascade hazard from reusing `tie()`'s class names.** If the 249 KB game stylesheet is ever present while the shell is mounted, **144 computed properties change**: stack `gap 32→0` and `width 960→608`, brand stacks at 92px/600, `AMPUNK` loses its accent, buttons go `opacity:0` and `border-radius:999px`, 10 text size/weight combos appear, and the shell inherits `pointer-events:none` — which makes RETRY unclickable (`<body> intercepts pointer events`). **Not reproducible in the real flow**: the bundle injects only a small inline `#app-loader` style and the shell is gone 200 ms later; stack gap stayed `32px` throughout. The defensive rule at `:265-274` covers the taglines only. *Fix (hardening):* raise the shell's selectors to `#title-shell …` or namespace them.
- **Observation (contract-sanctioned, no score impact):** a click anywhere on a card boots immediately and irreversibly. Convenient, but there is no way back to the title without a reload; restricting the click target to the still would reduce accidental boots.

---

## Cross-cutting: Motion & Responsive / Edge-case Matrix

| Case | Result | Evidence |
|---|---|---|
| Motion at rest | None by design (static paint, FCP 64 ms); hover 120 ms, handoff 200 ms | ✅ |
| Loading motion | None — static amber label (m15) | ⚠ |
| `prefers-reduced-motion: reduce` | Transitions 0s, handoff instant, layout identical; scanline removed (m8) | ⚠ |
| 320×568 | Brand clipped 13.6px each side, 14px horizontal overflow; tagline clamps to 2 lines as specified | ✗ M3 |
| 360×640 / 375×812 / 390×844 | Brand 6–21px from the edges; no overflow; Metro button in view, Ampang below the fold | ⚠ |
| 768×1024 (breakpoint) | 2-col, both buttons in view, no scroll | ✅ |
| 1280×720 / 1366×768 | Both buttons below the fold / sliced; hint and error off-screen | ✗ M1, M2 |
| 1280×800 / 1024×768 | Buttons in view by 9–16px; credit below the fold | ⚠ |
| 1920×1080 | Everything in view; 191px empty below | ✅ |
| 2560×1440 | 551px empty below (m11) | ⚠ |
| 200 % zoom (960×540, 683×384, 640×360) | Reflows to 1 column, no horizontal scroll; no CTA in view | ⚠ |
| 400 % zoom (320×180) | Same 14px overflow as 320px (M3) | ✗ |
| Windows high contrast (forced colors) | Focus and disabled states visible; chosen highlight invisible; rule invisible (m5) | ⚠ |
| No JavaScript | Dead buttons, hidden notice (m6) | ✗ |
| Fonts blocked | Gloock → Georgia confirmed; Orbitron → local font here, system-ui elsewhere | ✅ |
| Broken still | 16:9 box kept, neutral `#0d131a` fill, no broken icon | ✅ |
| Import failure after pick | Correct markup, off-screen on laptops and phones (M1) | ✗ |
| Import failure on `?nointro` | Blank page, no message (m7) | ✗ |
| No-WebGPU browser | Same handoff as the WebGPU run (shell removed ~340 ms after the pick); bundle falls back on its own | ✅ |

---

## What Held Up (verified, no finding)

- Import-once under Enter **and** Space; arrow keys never activate; exactly one `#boot-module` and one bundle request.
- Real handoff: shell fades into the game's own loader with no flash, no restyle, no layout jump.
- Focus rings on both the button and its card; zero `outline:none`.
- Pre-pick budget: 6 requests, no bundle/map/canvas/audio, FCP 64 ms.
- Copy contract 13/13, ZWSP proof-markers intact, verify's selectors all present and enabled at `data-ready="true"`.
- Broken stills and missing fonts degrade without layout collapse.

---

## Registry Safety

Registry audit: skipped — no `components.json`; `10-UI-SPEC.md` lists no third-party registries.

---

## Recommendation Count

- Priority fixes: **3** (M1, M2, M3)
- Minor recommendations: **17** (m1–m17) + **1** needing human review (m18)

**m18 · needs human review — scrollbars are unstyled.** The shell scrolls at almost every viewport below 1080p and sets no `scrollbar-color`/`color-scheme`. This headless Chrome uses overlay scrollbars (gutter 0), so a classic light track on the dark shell could be neither confirmed nor ruled out. *Check on desktop Chrome/Edge with classic scrollbars; if present, add `scrollbar-color: #34f5e9 #0d131a` and `color-scheme: dark`.*

---

## Files Audited

- `mods/ampang/overlay/index.html` — the audit target (737 lines; shell CSS `:140-502`, markup `:504-571`, loader `:573-735`)
- `mods/ampang/overlay/title/metro-still.webp`, `ampang-still.webp` — 1280×720, 49 KB / 45 KB
- `mods/ampang/overlay/assets/index-BF0aHqAk.js` `:1471-1482` — in-game `tie()` markup, for the reuse mandate
- `captures/live/assets/index-EZerhYt4.css` — 32 `.intro-*` rules (latent-cascade analysis only)
- `captures/live/fonts/orbitron-latin.woff2`, `gloock-latin.woff2`
- `toolkit/lib/serve.js` `:296-327` — read for the `no-store` header only; no selector changes proposed
- `toolkit/lib/verify.js` — read for selector dependencies only
- `.planning/phases/10-…/10-UI-SPEC.md`, `10-CONTEXT.md`, `10-REVIEW.md`, `10-REVIEW-FIX.md`

## Evidence Index

All frames are PNG under `.planning/ui-reviews/10-20261205-audit/` (git-ignored; safe to delete).

| Frame | Shows |
|---|---|
| `01-ready-1920x1080.png` | Reference Ready state |
| `01-ready-1366x768.png`, `01-ready-1280x720.png` | ENTER buttons sliced / off-screen (M2) |
| `01-ready-375x812.png`, `01-ready-320x568.png`, `04-brand-320x568.png` | Brand margins, then clipping (M3) |
| `02b-focus-card-ring.png`, `02-focus-2-arrow-ampang.png`, `02-hover-metro.png` | Focus and hover states |
| `02-chosen-1920x1080-top.png`, `02b-chosen-1280x720-asis.png` | Chosen state; hint out of view at 720p (M1) |
| `02b-error-1280x720-asis.png` vs `02b-error-1280x720-scrolled.png` | Silent failure, then the error after scrolling (M1) |
| `02b-error-375x812-asis.png`, `02b-error-1920x1080.png` | Error on phone / in view at 1080p |
| `02b-error-second-pick.png` | Both cards highlighted (m1) |
| `02b-handoff-midfade.png` | Handoff fade |
| `02-chosen-1920x1080-gamecss.png` | Latent restyle, simulated (m16) |
| `03-boot-3-shell-removed@0.5s.png` | Real boot: game loader takes over |
| `04-forced-colors-chosen.png`, `04-forced-colors-focus.png` | Windows HC (m5) |
| `04-nointro-held-bundle.png`, `04-slowlink-nointro-1-239ms.png` | White deep link / title flash (m7) |
| `04-nojs.png`, `04-reduced-motion-ready.png`, `04-broken-still.png`, `05-nofonts-360x640.png` | Edge cases |
| `05-ready-2560x1440.png` | Top-anchored composition (m11) |

---

_Reviewed: 2026-12-05 — gsd-ui-auditor. Evidence-based; every score cites measured values or frames above._
