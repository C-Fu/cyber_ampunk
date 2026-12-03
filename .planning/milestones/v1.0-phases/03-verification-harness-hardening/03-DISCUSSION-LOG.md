# Phase 3: Verification Harness Hardening - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.

**Date:** 2026-11-24
**Phase:** 3-Verification Harness Hardening
**Mode:** smart discuss (interactive questions unanswered — autonomous fallback per gsd-autonomous contract)

## Decisions (with classification)

| Area | Question | Selected | Classification |
|------|----------|----------|----------------|
| Browser launch | Spawn Chrome or connect to user-started? | Spawn with fresh temp --user-data-dir, headless-new, --headed debug | reversible — auto |
| Mod-marker evidence | What counts as PASS evidence? | map.json fetch 200 + response name match + [metro] console log + boot heuristics | costly — auto with note (defines PASS trust contract) |
| Artifacts & verdict shape | Verdict JSON shape + screenshot location? | {ok, verb, scenario, verdict, markers, screenshots, errors}; artifacts under builds/verify-artifacts/<run-id>/ (gitignored) | costly — auto with note (Phase 4/6 consume the shape) |
| Scenario scope | Which scenarios ship? | boot/walk/drive all three, --scenario flag | reversible — auto |

## Decided autonomously

[auto] [Browser launch] — Q: "Spawn Chrome or connect to user-started?" → Selected: "spawn with fresh temp --user-data-dir, headless-new default, --headed debug flag" (reversible technical — decided autonomously: swap the launch function; scenario code unaffected)
[auto] [Scenarios] — Q: "Which scenarios?" → Selected: "all three (boot/walk/drive), --scenario flag selects" (reversible technical — decided autonomously: additive; the runner is shared code)
[auto] [Preflight] — Q: "navigator.gpu preflight?" → Selected: "page.evaluate(() => !!navigator.gpu) after load; missing → FAIL with cited marker" (reversible technical — decided autonomously: one assertion line; add/remove freely)

## Deferred Ideas

None.
