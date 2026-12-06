---
phase: 10
fixed_at: 2026-12-05T17:57:00+08:00
review_path: .planning/phases/10-boot-foundation-stateless-serve-import-once-title/10-UI-REVIEW.md
iteration: 1
findings_in_scope: 4
fixed: 4
skipped: 0
status: complete
---

# Phase 10: UI Review Fix Report

**Fixed at:** 2026-12-05T17:57:00+08:00
**Source review:** `.planning/phases/10-boot-foundation-stateless-serve-import-once-title/10-UI-REVIEW.md` (retroactive, advisory — 16/24, three majors)
**Iteration:** 1

**Summary:**
- Findings in scope: 4 — the three majors (M1 status off-screen, M2 ENTER buttons below the fold, M3 brand clipped) and the open WR-04 residual (the duplicate "loading" announcement).
- Fixed: 4. Each one carries a before/after measurement taken by the same instrument on the same seven viewports.
- Skipped: 0. Everything else the review recorded was left alone (see "Left alone").
- Commits, directly on `master`: `fb89531` (the gate), `a4c2704` (the fix + `10-UI-SPEC.md` amendment).
- Builds: `builds/shell-ui` (fixed) and `builds/shell-ui-prefix` (pre-fix baseline). Both were removed after the run, as was the ad-hoc server.

---

## Instrument: `tools/check-title-layout.js` (commit `fb89531`)

A self-contained gate. It boots a deployed shell in fresh-profile headless Chrome over
CDP (the `toolkit verify` launch recipe) and, at each viewport, drives four states with
real input:

| State | How it is produced | What must hold |
|---|---|---|
| Ready | page load, fonts settled | desktops: both ENTER buttons fully inside the viewport with no scrolling; every viewport: brand not clipped, no horizontal scroll, buttons reachable |
| Loading | a pick with the **bundle request stalled** | `LOADING WORLD` in view at the pick position, at the end of the scroll range and at the top; one import; one live announcement |
| Error | the stalled request is then **failed (404)** | `LINK FAILED` and RETRY in view, RETRY is `document.activeElement` with a painted ring, ENTER buttons still reachable |
| Recover | the bundle is unblocked and RETRY is activated | exactly one new bundle import, then the shell hands off |

```
node tools/check-title-layout.js [build-dir] [--shots <dir>] [--only <WxH>]
```

Exit codes follow the verdict: 0 PASS, 1 FAIL, 2 harness error. One JSON document on
stdout (`verdict`, `ok`, `markers`, `failedMarkers`, `errors`, per-viewport
measurements), so `node tools/inspect-verdict.js --run "node tools/check-title-layout.js <build>"`
works unchanged.

- **Viewports:** the six required — 1280×720, 1366×768, 1536×864, 1920×1080, 375×812,
  320×568 — plus 640×360, which is 1280×720 at 200 % zoom (the "usable at 200 % zoom"
  constraint needed a measurement).
- **Import counts are real network requests.** The gate serves the build from its own
  static server (the `toolkit/lib/serve.js` MIME map and `no-store` header) and counts,
  stalls and fails the hashed entry there. That keeps it independent of request-
  interception ordering and of whatever state `toolkit/` is in while it is edited.
- **Observations never gate.** `markers` holds only required-true booleans; a marker
  given a non-boolean throws (an `&&` chain ending in an object is not a PASS).
- Ports are OS-assigned ephemeral ports; 8899 is never used. Only processes the gate
  started are stopped.

---

## M1 — Silent failure in the viewport

**Files modified:** `mods/ampang/overlay/index.html` · **Commit:** `a4c2704` · **Spec:** amendment A2

**Applied fix.** The loading hint, the error alert and `#boot-status` leave the scrolling
`.intro-stack` for a new `.intro-status` region fixed to the bottom edge of the viewport.
The alert keeps `role="alert"`, its three strings and its red border, and lays out as one
row while it fits. `showError()` moves focus to RETRY (`.intro-retry:focus`, not
`:focus-visible`, because a script-moved focus does not match `:focus-visible` after a
mouse pick). Wherever the stacked alert could overlap the ENTER row (viewports under
960 px wide, or under 672 px tall) the shell's scroll range is extended in the error
state, so no button is trapped beneath it. `#boot-status` — the same
`<p aria-live="polite" data-state>` element, byte for byte — is unchanged in its hook.

**Before → after** (`y` ranges in CSS px, read at the pick position / at the top of the page):

| Viewport | `LINK FAILED` box — before | after | RETRY — before | after | `activeElement` |
|---|---|---|---|---|---|
| 1280×720 | y = 861.58–1020.38 at the top (off-screen) | **y = 659–720**, identical at every scroll position | y = 752.38–796.38 (off-screen) | **y = 668–712**, hit-testable | `<body>` → **RETRY** |
| 1366×768 | y = 865.11–1023.91 at the top | **y = 707–768** | y = 775.91–819.91 (cut) | **y = 716–760** | `<body>` → **RETRY** |
| 1536×864 | y = 865.11–1023.91 | **y = 803–864** (19 px clear of the ENTER row) | y = 856.91–900.91 (cut) | **y = 812–856** | `<body>` → **RETRY** |
| 1920×1080 | y = 865.11–1023.91, moved with the content | **y = 1019–1080**, pinned | y = 962.91–1006.91 | **y = 1028–1072** | `<body>` → **RETRY** |
| 375×812 | y = 1123.33–1282.13 at the top | **y = 670.2–812** | y = 1160.13–1204.13 | **y = 760–804** | `<body>` → **RETRY** |
| 320×568 | y = 1119.05–1301.84 at the top | **y = 402.2–568** | y = 1037.84–1081.84 | **y = 516–560** | `<body>` → **RETRY** |
| 640×360 | y = 1373.91–1532.70 at the top | **y = 242.2–360** | y = 1133.70–1177.70 | **y = 308–352** | `<body>` → **RETRY** |

`LOADING WORLD`, the same way: y = 829.58–846.38 at the top of a 720 px page before;
**y = 686.2–720 after, identical at the pick position, the end of the scroll range and the
top.** On the other viewports: 734.2–768, 830.2–864, 1046.2–1080, 778.2–812, 534.2–568,
326.2–360 — in every case the same rectangle at all three scroll positions.

Also measured, all seven viewports: the RETRY focus ring is painted
(`[255,79,94]` against the panel's `[5,7,10]`) in normal and in forced colours; Shift+Tab
from RETRY lands on the last ENTER button and Tab returns to RETRY; both ENTER buttons
stay reachable under the alert.

**Markers:** `*.error1.headingInView`, `.retryInView`, `.retryFocused`,
`.retryFocusRingPainted`, `.pinnedWhileScrolled`, `.retryFocusRingInForcedColors`,
`.tabOrderFromRetry`, `.enterButtonsReachable`; `*.loading1.loadingInView`,
`.pinnedWhileScrolled`.

---

## M2 — Primary CTAs below the fold

**Files modified:** `mods/ampang/overlay/index.html` · **Commit:** `a4c2704` · **Spec:** amendment A3

**Applied fix.** A short-viewport tier, `@media (min-width: 768px) and (max-height: 863px)`,
that steps the vertical rhythm down the spec's own scale and caps the still:
shell padding 64 → 32 px, stack gap 32 → 24 px, the card grid's extra top margin and the
credit's top margin 32 → 0 px, still `max-height: 176px` (`object-fit: cover`). Order,
typography, colours and the two-column composition are untouched. Composition on tall
viewports is identical.

**Before → after** (both ENTER buttons, `y` range):

| Viewport | before | after | Page scrolls in Ready? |
|---|---|---|---|
| 1280×720 | y = 736.58–780.58 — fully off-screen | **y = 572.45–616.45** | scrollHeight 950 → **720** (no) |
| 1366×768 | y = 740.11–784.11 — 23.9 px of 44 visible | **y = 575.98–619.98** | scrollHeight 953 → **768** (no) |
| 1536×864 | y = 740.11–784.11 | unchanged (untiered composition) | yes, as before (credit) |
| 1920×1080 | y = 740.11–784.11 | unchanged | no |
| 375×812 | Metro y = 587.16–631.16 in view; Ampang y = 998.33 below | Metro **y = 580.84–624.84**; Ampang y = 992.02 below, reachable | yes (one column) |
| 320×568 | Metro y = 597.02 below; Ampang y = 994.05 below | Metro y = 588.22 below; Ampang y = 985.25 below — both reachable | yes |
| 640×360 | both below | both below — reachable | yes |

**Markers:** `1280x720`, `1366x768`, `1536x864`, `1920x1080` `.ready.ctasInView`;
every row `.ready.buttonsReachable`.

---

## M3 — Brand clipped at ≤ 360 px

**Files modified:** `mods/ampang/overlay/index.html`, `10-UI-SPEC.md` · **Commit:** `a4c2704` · **Spec:** amendment A1

**Applied fix.** The Display token's clamp floor is amended in `10-UI-SPEC.md` (dated,
with the measured evidence), then applied: `clamp(2rem, min(7vw, 9vh), 4.25rem)` →
`clamp(1.5rem, min(7vw, 9vh), 4.25rem)`. Preferred and maximum values are untouched, so
every viewport ≥ 458 px wide renders exactly as before.

**Before → after:**

| Viewport | before | after |
|---|---|---|
| 320×568 | spans x = −21.12 … 326.13 (347.25 px wide at 32 px) — both end letters cut; shell scrolls horizontally (`scrollWidth` 326 > `clientWidth` 305) | **x = 22.28 … 282.72 (260.44 px at 24 px)**; `scrollWidth` 305 = `clientWidth` 305 |
| 375×812 | x = 6.38 … 353.63 at 32 px | **x = 37.56 … 322.42 at 26.25 px** |
| ≥ 458 px wide | 64.8 px / 703.16 px at 1280×720, 68 px / 737.89 px elsewhere | unchanged |

The brand is 10.851 px wide per px of font size (measured at two sizes), which is why the
floor could be chosen from evidence: at 24 px it is 260.44 px, inside the 272 px content
column of a 320 px viewport; the review's suggested 25.6 px would have been 277.8 px and
overhung that column by ~3 px per side.

**Markers:** `320x568.ready.brandNotClipped`, `.noHorizontalScroll` (asserted on every row).

---

## WR-04 residual — duplicate "loading" announcement

**Files modified:** `mods/ampang/overlay/index.html`, `10-UI-SPEC.md` · **Commit:** `a4c2704` · **Spec:** amendment A2

**Applied fix.** `.intro-hint` no longer carries `aria-live="polite"` and the loader no
longer rewrites its text on every pick. `#boot-status` — whose text-driven announcements
were the WR-04 fix — is the shell's single live region.

**Before → after** (live regions whose subtree changed in the pick task, on all seven
viewports): **before** `["boot-status", "intro-hint"]` — "Loading world" and
`LOADING WORLD`, two polite announcements; **after** `["boot-status"]` — one.

**Marker:** `*.loading1.announcedOnce`.

---

## Negative proof — the gate can fail

The pre-fix shell is commit `24f4a96` (`mods/ampang/overlay/index.html` blob `bdae27b1`,
SHA-256 `c1f0f2745fc1f3c9d020d66b2779e7073becc5b1f9b45b3ae21be6976932622f`). It was
deployed to `builds/shell-ui-prefix` and measured with the committed gate (`fb89531`):

```
> node tools/check-title-layout.js builds/shell-ui-prefix
exit code 1
verdict=FAIL  build=builds/shell-ui-prefix  sha256=c1f0f2745fc1f3c9  failed=117/280
markers: 280 total, 117 failed
  ctasInView                         2  [1280x720, 1366x768]
  pinnedWhileScrolled                26
  retryInView                        12
  retryFocused                       14
  retryFocusRingPainted              14
  retryFocusRingInForcedColors        7
  tabOrderFromRetry                   7
  announcedOnce                       7
  chosenPerceivableInForcedColors     7
  loadingShown                        7
  oneNewImport                        3
  handedOff                           3
  loadingInView                       3  [375x812, 320x568, 640x360]
  headingInView                       3  [375x812, 320x568, 640x360]
  brandNotClipped                     1  [320x568]
  noHorizontalScroll                  1  [320x568]
```

It fails where the brief requires and nowhere it should not:

- **Ready at 1280×720 and 1366×768** — `ctasInView` fails on exactly those two rows
  (`metro y=736.58..780.58 of 720`, `metro y=740.11..784.11 of 768`).
- **Error** — `retryInView` on every row but 1920×1080, `retryFocused` on all seven,
  and on the phones the heading itself is off-screen.
- **Brand** — `brandNotClipped` on 320×568 only.
- `1536×864` and `1920×1080` pass `ctasInView` on the pre-fix shell, as the review said.

The same command on the fixed build:

```
> node tools/check-title-layout.js builds/shell-ui
exit code 0
verdict=PASS  build=builds/shell-ui  sha256=39a1828ee74fd0de  failed=0/280
```

Three failures on the pre-fix shell are consequences rather than defects of their own and
are worth naming: `recover.oneNewImport` / `handedOff` on three rows fail because RETRY
was never focused, so Enter on it did nothing; `loadingShown` on the second pick fails
because both cards carried `.intro-card--chosen` (the review's m1).

An earlier draft of the gate produced a FAIL that was *not* this one — it mis-counted
requests across viewports, passed `tabOrderFromRetry` from a coincidental focus, and
reported a focus ring my own Tab key had created. Those instrument defects were fixed
before any of the numbers above were recorded.

---

## Scenario verdicts (Phase 11 contract, `builds/shell-ui` deployed from `a4c2704`)

| Command | Verdict | Exit | Markers |
|---|---|---|---|
| `verify builds/shell-ui --scenario title` | **PASS** | 0 | 9/9 — `titleShellReady`, `noMapBeforePick`, `noKitBeforePick`, `noKtx2BeforePick`, `noBundleBeforePick`, `noCanvasBeforePick`, `noWebGpuBeforePick`, `gpuProbeLive`, `noAudioBeforePick`; 8 pre-pick requests, none of them bundle, map, kit, KTX2, GPU or audio |
| `verify builds/shell-ui --scenario select --map-name ampang` | **PASS** | 0 | 11/11 — `mapJsonFetches`, `mapPathMatches`, `mapNameMatches`, `zeroMetroFetches`, `titleNotRemounted`, `audioRunning`, `audioInstances`, `audioNodesCreated`, `singleBundleRequest` (1 execution), `noRenavigation`, `hudRevealed` |
| `verify builds/shell-ui --scenario select --direct-url` | **PASS** | 0 | 14/14, seven per world — `noShellOnDirect`, `singleBundleRequest`, `mapJsonFetches`, `mapPathMatches`, `hudRevealed`, `noRenavigation`, `gpuAdapterRequested` |

`tools/run-verify-gate.js` was not run, as instructed. `npm run check:capture` prints
`RESULT: unmutated` (333 / 333) before each commit.

---

## Hard constraints held

| Constraint | Evidence |
|---|---|
| Hooks byte-compatible | `static.hooksByteCompatible`: `#title-shell[data-shell="static"][data-ready]`, the `#boot-status` element markup (unchanged byte for byte), both ZWSP proof-marker pairs, `data-entry`; `title` and `select` PASS |
| All 13 copy strings byte-exact | `static.copy13ByteExact` in `index.html` and `ready.copy13ByteExact` in the DOM, on all seven viewports |
| Ampang button label | `ENTER AMPUNK`, byte-identical to the pre-fix blob (see "For a human") |
| `?nointro` renders no shell | `--direct-url`: `noShellOnDirect` on both worlds |
| No module script before the pick; nothing new fetched | `static.nothingNewBeforePick` (two scripts, two font preloads, two stills, no stylesheet link); `title` scenario 9/9 |
| One import per pick; double-click safe | `singleImport` ×14, `doubleClickSafe` ×7 (a double click on the picked button, a click on the other, a click on the card still: 0 extra requests); select `singleBundleRequest` |
| RETRY starts exactly one new import | `recover.oneNewImport` ×7 — four by mouse click, three by Enter on the focused RETRY — each followed by `handedOff` |
| Visible focus ring | `enterFocusRingPainted` ×7, `retryFocusRingPainted` ×14, `retryFocusRingInForcedColors` ×7 |
| `prefers-reduced-motion` respected | `reducedMotionRespected` ×7 — 0 s transitions, no animation, layout identical |
| Usable at 200 % zoom | the 640×360 row passes end to end |
| Chosen state perceivable under forced colors | `chosenPerceivableInForcedColors` ×7 — amendment A4 |
| Keyboard operation | `firstTabStopIsEnterMetro`, `arrowKeysRoveWithoutActivating` (0 imports), `tabOrderFromRetry` ×7; picks by mouse, Enter and Space across the rows |
| Inline CSS, no build step, no new fonts | `twoFontFaces`, `noStylesheetLink`; no file added to `mods/ampang/overlay/` |

---

## Decisions that differ from the brief's examples

Each was taken on a measurement and is recorded in `10-UI-SPEC.md`.

1. **Tier boundary 863 px, not the example 820 px.** The untiered ENTER row sits at
   y = 740.11–784.11 and the docked alert needs 61 px more. 864 px is the first height
   that clears both; with 820 px every height from 821 to 845 px would show the alert over
   the ENTER buttons. 1536×864 keeps the untiered composition, as intended.
2. **Brand floor 1.5rem, not the review's 1.6rem** — see M3.
3. **The alert is a docked row on the shell's 960 px column**, not the review's
   "move the status row above the cards": the brief's decision was that status must not
   depend on document flow, which a row above the cards still would.
4. **`.intro-card--chosen` is now exclusive.** The forced-colors cue (a hard constraint)
   reads that class, and in the shell's own recovery path — fail, then pick the other
   world — both cards carried it. The loader now clears the stale highlight first. This
   resolves the review's m1 as a dependency; it was not sought out.
5. **The old `padding-bottom: 24px` error override is replaced** by the two scroll-range
   rules above. It existed for the in-flow box and has no meaning once the box is docked.
6. **The loading hint is now a bordered box** docked like the alert (amber 1 px, within
   the "amber only for the loading hint" rule) so it reads against the cards beneath it.

---

## Left alone

The other recorded minors were not touched: m2 (RETRY hover), m6 (no-JS), m7
(`?nointro` deep-link styling and its blank failure page), m8 (scanline under reduced
motion), m9 (pinch zoom), m10 (stills with baked-in HUD), m11 (top-anchored composition),
m12 (spacing drift), m13 (undeclared colours), m14 (error copy assumes a network cause),
m15 (no watchdog), m16 (cascade hardening), m17 (letter-spacing), m18 (scrollbars, needs a
human). m3 and m4 are each half resolved by M1 and the WR-04 fix — focus moves to RETRY,
and the duplicate region is gone; the remaining halves are untouched.

---

## For a human

1. **The Ampang button label is `ENTER AMPUNK`**, and it is byte-identical before and
   after this fix. It is stated in code points because this spelling is easy to misread,
   and I misread it myself: my first reading of the shell took the label for
   `ENTER AMPANG`, I typed that into the gate's constant, and the gate's own byte-exact
   check rejected it. Every label quoted in this report has since been verified by code
   point.

   | Source | Label | Code points of the last word |
   |---|---|---|
   | `mods/ampang/overlay/index.html` (worktree, `24f4a96`, `a4c2704`) | `ENTER AMPUNK` | `41 4d 50 55 4e 4b` |
   | `10-UI-SPEC.md`, `10-CONTEXT.md`, `REQUIREMENTS.md`, `ROADMAP.md` | `ENTER AMPUNK` | `41 4d 50 55 4e 4b` |
   | in-game `tie()` in `assets/index-BF0aHqAk.js`, `tools/patch-dual-buttons.js`, `tools/test-title-buttons.js` | `ENTER AMPANG` | `41 4d 50 41 4e 47` |

   The shell and every planning document spell the world with the brand's letters; the
   game's own intro and the two legacy tools that built it spell it with the world id's.
   The contract follows the shell, so `ENTER AMPUNK` is what the gate asserts. Whether
   the in-game button should be made to match is a copy decision that was not mine to
   make, so it is recorded here instead. No harness code asserted the static shell's
   label before this gate — `toolkit/lib/verify.js` selects by `data-world`, and the only
   other label strings under `tools/` are the two legacy tools above.

2. **Classic scrollbars.** This headless Chrome reserves a 15 px gutter whenever the
   shell scrolls (`clientWidth` 1265 of 1280, 305 of 320). The review measured with overlay
   scrollbars, which is why its 320 px margins read −13.6 and mine read −21.12. With the
   gutter, the 320 px content column is 257 px and the fixed brand (260.44 px) overhangs
   it by ~1.7 px per side; it stays inside the viewport and nothing scrolls horizontally.
   On overlay-scrollbar platforms it sits inside the column. m18 (unstyled scrollbars) is
   unchanged and still needs a look on desktop Chrome/Edge.

3. **Phones.** The Ampang ENTER button is below the fold at 375×812, and both buttons are
   at 320×568 and 640×360 — reachable by scrolling, as the review noted, and not in this
   fix's scope. The brand is no longer clipped at any of them.

4. **`handoffStatusSeen: false`** in the `select` scenario's evidence is pre-existing and
   not a marker: that latch polls only after the HUD wait, seconds after the shell's
   200 ms handoff window. The gate latches the same state through a page-side observer on
   every viewport (`handoffStatusSeen: true` ×7).

5. **Screen-reader speech is inferred from DOM mutations**, not tested with a real AT,
   and forced colors is CDP emulation — the same limits as the review.

---

## Evidence

Local, under the git-ignored `builds/verify-artifacts/ui-fix-10/` (safe to delete; every
number that matters is inline above):

| Path | Holds |
|---|---|
| `before.json`, `before\*.png` | pre-fix verdict (FAIL, 117/280) and 35 frames |
| `after.json`, `after\*.png` | fixed verdict (PASS, 280/280) and 35 frames |
| `gate-run.json` | the one-command `inspect-verdict --run` form, exit 0 |
| `scenario-title.json`, `scenario-select.json`, `scenario-direct-url.json` | the three contract verdicts |

Frames are named `<width>x<height>-1-ready`, `-2-loading`, `-2-loading-forced-colors`,
`-3-error`, `-3-error-forced-colors`.

---

## Notes on execution

- Work was done directly on `master` alongside another agent. Every commit was checked
  for a clean index before and its file list after; `fb89531` holds one file and
  `a4c2704` holds two. Nothing of the other agent's was staged, reverted or cleaned.
- `captures/live/`, `toolkit/`, the existing `tools/` files, the bundle, `builds/ampang`,
  `builds/metro` and the Phase 12 / 13 planning files were not modified.
- No scenario failed for a reason outside these files.
- `builds/shell-ui`, `builds/shell-ui-prefix` and the ad-hoc server were removed when the
  run ended.

---

_Fixed: 2026-12-05T17:57:00+08:00_
_Fixer: OpenCode (subagent)_
_Iteration: 1_
