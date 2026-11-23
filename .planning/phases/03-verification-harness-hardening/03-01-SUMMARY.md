# Plan 03-01 Summary: Verify Verb — Scenario Runner

**Status:** COMPLETE
**Commit:** 1ce654b
**Wave:** 1

## What was built
- `toolkit/lib/verify.js` — full verify pipeline: browser discovery → internal serve spawn → fresh-profile Chrome spawn (mktemp user-data-dir, headless=new) → CDP instrumentation (response/console/pageerror collectors) → scenario → verdict
- Boot/walk/drive scenarios with screenshot artifacts under builds/verify-artifacts/<run-id>/
- Two-sided fresh-profile probe (profileExistedBefore=false + profileUsed=true) — VER-01
- All-markers-required verdict logic: {booted, gpuAvailable, mapFetch200, mapNameMatches, metroLogPresent, hudSpeedDelta(drive)}

## Verification
- boot → PASS all markers (mapNameMatches 'test-overlay'), freshProfile true, 6.6s
- walk → PASS
- drive → PASS with hudSpeedDelta true (HUD text changes while driving), 3 screenshots

## Discoveries during execution (game automation knowledge — critical for Phase 6)
1. The title ENTER button starts DISABLED and enables when the gsap intro animation completes — must wait for `button.intro-button:not([disabled])` before clicking (a force-click on the disabled button does nothing).
2. After Enter, a shader-compile phase shows "COMPILING SHADERS" — must poll for it to clear before walking.
3. The Nyx story briefing ("INCOMING MESSAGE", LET'S RIDE button, class story-screen__go) must be dismissed — the screen listens for both clicks and ENTER, and the typewriter can swallow early inputs; drive both in a loop until the text leaves.
4. The game starts ON FOOT (walk mode); F enters the car (enter-car button with FE DRIVE text).
These are recorded here for Phase 6's end-to-end drive-through verify.
