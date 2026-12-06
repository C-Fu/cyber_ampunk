---
phase: 10-boot-foundation-stateless-serve-import-once-title
plan: 03
subsystem: toolkit/verify
tags: [verify, probe, boot-02, boot-06, spike, nointro, audio]
requires: ["10-01", "10-02"]
provides:
  - shell-compatible world pick (replaceState wait, no waitForURL)
  - per-world map path marker (mapPathMatches) + single map load marker (mapJsonFetches)
  - shellHandedOff marker + zwspMarkers/pickUrl observables
  - runtime probe (intro/shell/HUD/story/AudioContext)
affects: [.planning/STATE.md open risks (D-08, D-09, metro identity)]
tech-stack:
  added: []
  patterns:
    - "page.addInitScript AudioContext instrumentation (observe only, never spoof)"
    - "one-document pick: waitForFunction on location.search + shell detach, never waitForURL"
key-files:
  created: []
  modified:
    - toolkit/lib/verify.js
key-decisions:
  - "mapJsonFetches must be exactly 1 in every scenario; a second fetch is a second map load (BOOT-02)."
  - "mapPathMatches requires the served path to be /maps/<--map-name>/map.json; when --map-name is omitted any world is accepted (the world then follows the shell default)."
  - "audioRunning is a drive-only marker; boot records audio state as probe data only (D-08 keeps boot PASS on existing markers)."
requirements-completed: [BOOT-02, BOOT-06]
duration: ~25 min
completed: 2026-12-03
coverage:
  - deliverable: "Verify speaks the static shell's language and asserts served path"
    verification: [{ kind: command, ref: "node toolkit/index.js verify builds/ampang --scenario boot --map-name ampang", status: pass }]
    human_judgment: false
  - deliverable: "Runtime probe: HUD reveal, no intro, story opening, AudioContext (D-08/D-09)"
    verification: [{ kind: command, ref: "node toolkit/index.js verify builds/ampang --scenario drive --map-name ampang", status: pass }]
    human_judgment: false
  - deliverable: "Engine audio actually audible on the first drive (human ears)"
    verification: []
    human_judgment: true
    rationale: "AudioContext reaches 'running' with one engine context, but whether the engine sound is audible/synthesised correctly can only be judged by a person."
---

# Phase 10 Plan 03: Verify Harness + Runtime Probe — Summary

**Verify now clicks the static shell (no navigation wait), proves the served map path is the requested world, counts map.json loads (exactly 1), and records a machine-readable probe of intro/HUD/story/AudioContext.**

## Performance

- **Duration:** ~25 min
- **Completed:** 2026-12-03
- **Tasks:** 2/2
- **Files modified:** 1 (`toolkit/lib/verify.js`)

## What changed in `toolkit/lib/verify.js`

1. **Pick** — polls `#title-shell[data-shell="static"][data-ready="true"]` + the world's button enabled; clicks it; waits `location.search` contains `map=<w>` **and** `nointro` via `waitForFunction` (no `waitForURL`); records `pickUrl`, `enteredWorld`, `shellReady`, `zwspMarkers`, `shellHandedOff` (waits `#title-shell` detached ≤15 s), `bootStatusState`.
2. **Walk/drive second-ENTER click** — only when a `button.intro-button` still exists (legacy path); with the static shell it is skipped entirely. No bare `page.keyboard.press('Enter')` as a guess.
3. **Per-world map check** — `expectedMapPath = /maps/<--map-name>/map.json` (null when `--map-name` omitted → any world accepted), `expectedMapName` read from **that world's** `map.json`. New `mapPathMatches` marker with a precise error message.
4. **`mapJsonFetches`** — counts `response` events matching `/maps/(metro|ampang)/map\.json$`; required `=== 1` in every scenario.
5. **AudioContext instrumentation** — `page.addInitScript` wraps `AudioContext`/`webkitAudioContext` to record each instance's state at construction and on `statechange`/`resume()`. Observation only.
6. **Probe** — after boot (and after the drive for drive): `introMounted`, `shellStillMounted`, `hudSignals` + `hudToken`, `storyOpened` + `storyToken`, `audioStates`, `audioInstances`, `audioRunningCount`, `audioStatesAfterDrive`, `audioRunningAfterDrive`, `audioGestureRequired`.
7. Drive PASS adds `audioRunning` (from the after-drive read).

## Verification (observed)

Structural: `verify.js ok` (no `waitForURL`; `audioState`, `AudioContext`, `webkitAudioContext`, `mapPathMatches`, `mapJsonFetches`, `shellHandedOff`, `intro-button` present).

### `node toolkit/index.js verify builds/ampang --scenario boot --map-name ampang --pretty` → PASS

```json
{
  "verb": "verify",
  "ok": true,
  "scenario": "boot",
  "verdict": "PASS",
  "markers": {
    "booted": true,
    "gpuAvailable": true,
    "mapFetch200": true,
    "mapNameMatches": true,
    "mapPathMatches": true,
    "mapJsonFetches": 1,
    "shellHandedOff": true,
    "metroLogPresent": true,
    "observedMapName": "ampang",
    "observedMapPath": "/maps/ampang/map.json",
    "expectedMapName": "ampang",
    "expectedMapPath": "/maps/ampang/map.json",
    "enteredWorld": "ampang",
    "pickUrl": "http://localhost:55480/?map=ampang&nointro",
    "shellReady": true,
    "bootStatusState": null,
    "zwspMarkers": true
  },
  "probe": {
    "introMounted": false,
    "shellStillMounted": false,
    "hudSignals": true,
    "hudToken": "km/h",
    "storyOpened": false,
    "storyToken": null,
    "audioStates": ["running"],
    "audioInstances": 1,
    "audioRunningCount": 1,
    "audioGestureRequired": false,
    "audioNote": "states read from real AudioContext instances via addInitScript instrumentation"
  },
  "freshProfile": true,
  "profileUsed": true,
  "screenshots": ["builds\\verify-artifacts\\run-1796305368281\\boot.png"],
  "errors": [],
  "consoleErrors": 1,
  "durationMs": 8853
}
```

### `node toolkit/index.js verify builds/ampang --scenario drive --map-name ampang --pretty` → PASS

```json
{
  "verb": "verify",
  "ok": true,
  "scenario": "drive",
  "verdict": "PASS",
  "markers": {
    "booted": true,
    "gpuAvailable": true,
    "mapFetch200": true,
    "mapNameMatches": true,
    "mapPathMatches": true,
    "mapJsonFetches": 1,
    "shellHandedOff": true,
    "metroLogPresent": true,
    "hudSpeedDelta": true,
    "audioRunning": true,
    "observedMapName": "ampang",
    "observedMapPath": "/maps/ampang/map.json",
    "expectedMapName": "ampang",
    "expectedMapPath": "/maps/ampang/map.json",
    "enteredWorld": "ampang",
    "pickUrl": "http://localhost:51549/?map=ampang&nointro",
    "shellReady": true,
    "bootStatusState": null,
    "zwspMarkers": true
  },
  "probe": {
    "introMounted": false,
    "shellStillMounted": false,
    "hudSignals": true,
    "hudToken": "km/h",
    "storyOpened": false,
    "storyToken": null,
    "audioStates": ["running"],
    "audioInstances": 1,
    "audioRunningCount": 1,
    "audioGestureRequired": false,
    "audioNote": "states read from real AudioContext instances via addInitScript instrumentation",
    "audioStatesAfterDrive": ["running"],
    "audioRunningAfterDrive": true
  },
  "freshProfile": true,
  "profileUsed": true,
  "screenshots": [
    "builds\\verify-artifacts\\run-1796305241418\\boot.png",
    "builds\\verify-artifacts\\run-1796305241418\\walk.png",
    "builds\\verify-artifacts\\run-1796305241418\\drive.png"
  ],
  "errors": [],
  "consoleErrors": 1,
  "durationMs": 26166
}
```

Drive screenshot inspected: HUD speedometer (0 km/h, gear 1), minimap, NITRO hint, sigil signal — in-car on the Ampang map.

### `node toolkit/index.js verify builds/ampang --scenario boot --map-name metro --pretty` → PASS (path-checked)

```json
{
  "verdict": "PASS",
  "markers": {
    "booted": true, "gpuAvailable": true, "mapFetch200": true,
    "mapNameMatches": true, "mapPathMatches": true, "mapJsonFetches": 1,
    "shellHandedOff": true, "metroLogPresent": true,
    "observedMapName": "ampang", "observedMapPath": "/maps/metro/map.json",
    "expectedMapName": "ampang", "expectedMapPath": "/maps/metro/map.json",
    "enteredWorld": "metro", "pickUrl": "http://localhost:59841/?map=metro&nointro"
  },
  "errors": []
}
```

**The metro pick serves `/maps/metro/map.json` and that file declares `"name":"ampang"`** — i.e. the harness now proves the shell/serve contract honestly, while the content identity divergence (D-17) shows as `observedMapName: "ampang"` for the metro world. D-17: Phase 11 owns the metro identity policy; Phase 10 does not restore metro content.

### Metro old-harness behaviour (pre-change baseline)

Before the per-world change, `--map-name metro` also PASSED, but only because the old code compared `observedMapName` against `maps/metro/map.json`'s own `"name":"ampang"` — i.e. it asserted Ampang data by name. The new code keeps the name comparison (vs the requested world's own file) and adds the path requirement, so it no longer mislabels a metro asset request as a name failure.

### No `--map-name` (compat)

First run after switching `mapPathMatches` from "must equal" to "must equal when requested, any world otherwise" produced `mapPathMatches: false, expectedMapPath: null` (shell default = metro → `/maps/metro/map.json`). Fixed; re-run → `PASS`, `mapPathMatches: true`, `errors: []`.

## Spike findings (D-08 / D-09)

| Question | Observed | Verdict |
|---|---|---|
| Bundle intro mounted (`tie()` / `.intro-container`)? | `introMounted: false` in every run (boot + drive) | **No bundle intro** — the static shell owns selection; `?nointro` reveal-only path works |
| Static shell still mounted after boot? | `shellStillMounted: false`, `shellHandedOff: true`, shell `pickUrl` shows `?map=<w>&nointro` | Removed once, never re-mounted |
| HUD revealed? | `hudSignals: true`, token `km/h`; drive screenshot shows speedometer/minimap/gear | **HUD revealed** under `?nointro` |
| Story opening (`INCOMING MESSAGE` / `LET'S RIDE`) on its own? | `storyOpened: false`, `storyToken: null` at boot; the drive run proceeded to walk/drive without the briefing loop having anything to dismiss | **Story opening does NOT auto-trigger** — matches RESEARCH §3 (reveal-only branch) |
| AudioContext state at boot | `audioStates: ["running"]`, 1 instance, `audioGestureRequired: false` | **Running on first boot — the click gesture chain (D-09) holds** |
| AudioContext after drive | `audioStatesAfterDrive: ["running"]` | Still running; `audioRunning: true` marker satisfied |

**Fallback needed?** No. Neither the story-briefing acceptance fallback (D-08) nor the audio escalation (D-09) was needed. No bundle patch was made (the entry file is untouched by this plan). Caveat: "running" is a Web Audio fact, not a proof of audible sound — a human listen on the first drive is the one residual judgement (recorded as human_judgment in coverage).

## Deviations from Plan

### Auto-fixed Issues

**[Rule 1 - Bug] `mapPathMatches` strictness without `--map-name`**
- Found during: Task 1 re-run
- Issue: `expectedMapPath` is null when `--map-name` is omitted, making the marker always false.
- Fix: when no world is requested, the path marker accepts the world the shell defaulted to (metro); with `--map-name` it is strict.
- Files modified: `toolkit/lib/verify.js`
- Verification: re-ran `verify --scenario boot` (no `--map-name`) → PASS, `errors: []`.

**[Rule 1 - Bug] Instrumentation must be installed before `page.goto`**
- Found during: Task 2 implementation
- Fix: `addInitScript` placed on the page before the first navigation.

**Total deviations:** 2 auto-fixed. **Impact:** none on marker strength (`mapPathMatches` is stricter, not weaker, for the gate commands which always pass `--map-name ampang`).

## Issues Encountered
- `bootStatusState` reads `null`: the shell (and its `#boot-status`) is removed on handoff before the drive branch reads it. The state transitions were captured independently in the 10-02 browser probe (`chosen` → `handoff`); verify's `shellHandedOff` + `#title-shell` detach is the equivalent signal here. Phase 11 may want to read the state inside the page's own detach callback via `addInitScript`.

## Next Phase Readiness
- Phase 11 can build on `probe.*`, `markers.mapJsonFetches`, `markers.mapPathMatches`, `markers.shellHandedOff`, `markers.zwspMarkers` for BOOT-04/05 and VER-01/02/05.
- Metro identity policy is the open item (D-17).

---
*Phase: 10-boot-foundation-stateless-serve-import-once-title*
*Completed: 2026-12-03*

## Self-Check: PASSED
