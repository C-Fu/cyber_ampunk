# Plan 16-04 SUMMARY — Three-world deploy, title card & still

**Plan:** 16-04 — Generator Roads, Spawn & Three-World Routing (Phase 16)
**Tasks:** 3/3 complete
**Executor note:** The dispatched executor was cancelled mid-plan after committing task 1; the orchestrator completed tasks 2–3 inline (user decision on the empty-collider patch was obtained before committing it). All plan commands/assertions ran as written or with documented PowerShell-safe equivalents.

## Commits

- `7608737` feat(16-04): add deployThreeWorld three-tree assembly for --map putrajaya_test (task 1)
- `6d85827` feat(16-04): add third title card and guard empty-collider splice in overlay entry (tasks 2 + scope decision)
- `a0c0a4d` feat(16-04): still capture tool with recorded solid fallback; card still + sidecar source (task 3)

## Verify results per task

- **Task 1 (deployThreeWorld):** committed by executor with per-tree assertions. Three-world deploy verified again in task 3: `deploy mods/ampang builds/putrajaya_test --map putrajaya_test` → `{"ok":true,"kind":"three-world","worlds":["ampang","metro","putrajaya_test"],"copiedFiles":344}`; `deploy mods/ampang builds/ampang --map ampang` → `{"ok":true,"kind":"ampang-base","worlds":["ampang","metro"],"copiedFiles":333}`. Metro tree sourced from pristine capture (never the overlay clone).
- **Task 2 (third card + tracer):** shell edited verbatim to UI-SPEC (flex `calc(33.333% - 16px)`, `<wbr>`/`overflow-wrap:anywhere`, `margin-top:auto` button pin, tagline `Three cities under the same rain. Pick your world.`, card `PUTRAJAYA_TEST`+U+200B, button `ENTER PUTRAJAYA_TEST`, `WORLDS`/`WORLDS_TEXT` entries); loader otherwise untouched (enter() order preserved). Tracer: `node toolkit/index.js verify builds/putrajaya_test --scenario select --map-name putrajaya_test` → **PASS** (`observedMapName putrajaya_test`, `mapPathMatches true`, `mapJsonFetches true`, `zeroOtherWorldFetches true`, `singleBundleRequest true`, `titleNotRemounted true`, `hudRevealed true`, zero console errors); buttonWorlds `["metro","ampang","putrajaya_test"]`. Boot scenario also re-run on the final build: **PASS** (9 s, HUD live, audio running).
  - Scope decision (user-approved 2026-12-07): the empty-lot world legitimately ships zero colliders (buildings are Phase 17) and the bundle's `GX()` merge crashes on an empty list → LINK FAILED. Accepted `tools/patch-empty-colliders.js` as a third guarded overlay splice (`if(!e.length)return null;` — the bundle's own null path for non-city worlds; counted anchor, `node --check`, `--check`/`--revert`, capture never touched; inert once Phase 17 colliders exist). PROJECT.md bundle-boundary constraint + Key Decisions amended; `patch-worlds --check` and `patch-empty-colliders --check` both report PATCHED on the same entry (splices compose).
- **Task 3 (still):** `tools/capture-putrajaya-still.js` written in the capture-landmarks recipe (fresh-profile Chrome, loopback ports, CDP only, gpu/base init scripts, THROUGH THE GLASS → story dismissal sequence mirroring verify.js). First two game-camera attempts produced near-black frames (mean luma 10, σ2) with the plain boot recipe; after the user requested a proper re-capture, the script was upgraded to the camera seam (serve --probe + announce hash + `__lmHook` pin of an oblique QA pose over the lake-facing Putra Mosque core) with a brightness judgement before accepting a frame. Result: **real game frame captured** (47,852 → final commit 47.8 KB, 1280×720 WebP, full tonal range), `still.source: "game-camera"` recorded in `generation-record.json`. Both builds redeployed with the still; task-3 probe exit 0 (still in overlay source + both build trees, `still.file` pinned, source recorded). The solid-fallback path remains in the tool and is exercised by the brightness guard (never silent).

## Notes

- The still is a replaceable overlay asset (reversibility: reversible) — re-running the capture with a working WebGPU screenshot path replaces it; no consumer hard-codes its bytes.
- STATE.md/ROADMAP.md untouched (orchestrator-owned). captures/live pristine (capture hook 333/333 on all commits).
