---
phase: 10
phase_name: Boot Foundation — Stateless Serve & Import-Once Title
verified_at: 2026-12-03
verifier: inline executor (no subagents)
status: passed
plans_verified: [10-01, 10-02, 10-03, 10-04]
---

# Phase 10 Verification

**Verdict: PASSED** — all seven phase requirements are satisfied on a freshly deployed
`builds/ampang`, proven by the toolkit gate, direct HTTP probes, a browser boot probe, and a
two-client concurrency probe. No verification marker was weakened; the single known divergence
(metro content identity, D-17) is out of scope and handed to Phase 11.

## Checklist

| Requirement | Status | Evidence |
|---|---|---|
| **BOOT-01** — static CYBER_AMPUNK title before any 3D; no WebGPU/map/kit/KTX2 activity pre-pick | ✅ | 10-02 boot probe `prePick`: `moduleScripts:0`, `canvases:0`, `bundleRequests:[]`, `mapRequests:[]`, `modelRequests:[]`, `ktx2Requests:[]`, shell `data-shell="static"` `data-ready="true"`, both buttons enabled; screenshots `builds/verify-artifacts/phase10-title/*.png` |
| **BOOT-02** — single document load: bundle imported exactly once, title never re-mounts, HUD reveals | ✅ | 10-02 probe `postPick`: `search:"?map=metro&nointro"`, `bootModules:1`, `titleShells:0` at 0 s and 10 s, `reenterModuleCount:1`; 10-04 gate `mapJsonFetches:1`, `shellHandedOff:true`, `hudSignals:true` (boot + drive + metro) |
| **BOOT-03** — selection deterministically matches the chosen world, no cross-world leakage | ✅ | 10-04 concurrency probe: 1 server, 2 interleaved clients × 24 requests, `noCrossLeakage:true`, `selfPathStable:true`, both worlds `200`; gate: ampang `observedMapPath:/maps/ampang/map.json`, metro `observedMapPath:/maps/metro/map.json` |
| **BOOT-06** — world-selection click synchronously resumes AudioContext; first drive has engine audio | ✅ (machine) | loader rewrites URL + imports synchronously inside the click; probe `audioStates:["running"]` at boot, drive `audioRunning:true`, `audioStatesAfterDrive:["running"]`; residual human listen noted |
| **BRAND-01** — Ampang button reads `ENTER AMPUNK` | ✅ | markup + live DOM `prePick.buttons[1].text === "ENTER AMPUNK"` |
| **BRAND-02** — internal id stays `ampang` (URL, `/maps/ampang/`, data, tests) | ✅ | `pickUrl:?map=ampang&nointro`, `expectedMapPath:/maps/ampang/map.json`, `deploy --map ampang`, mod id `ampang`; `/__map/ampang` correctly **404** (route removed in BOOT-05's Phase 11 scope — no rename involved) |
| **BRAND-03** — each world’s tagline reflects its cyberpunk KL / metro framing | ✅ | Card taglines Metro — rain-soaked neon megacity / Ampang — KLCC skyline under the same rain; card meta KLCC · NEON · LRT / JALAN AMPANG · RAIN · NEON; both names and taglines carry U+200B (live DOM prePick.zwsp = [true,true,true,true]). Source: mods/ampang/overlay/index.html |

## Gate evidence (clean deploy, re-run from a removed `builds/ampang`)

After `10-VERIFICATION.md` was written, `builds/ampang` was deleted and rebuilt from scratch:

```
node toolkit/index.js deploy mods/ampang builds/ampang --map ampang --pretty
→ {"verb":"deploy","ok":true,...,"entry":"/assets/index-BF0aHqAk.js","buildDefaultMap":"ampang","manifest":"mod-manifest.json"}

node toolkit/index.js verify builds/ampang --scenario boot --map-name ampang --pretty
→ "verdict": "PASS",  "mapPathMatches": true,  "mapJsonFetches": 1,  "shellHandedOff": true,
  probe "audioStates": ["running"], "audioRunningCount": 1,  "errors": []

node toolkit/index.js verify builds/ampang --scenario drive --map-name ampang --pretty
→ "verdict": "PASS",  "mapJsonFetches": 1,  "shellHandedOff": true,  "hudSpeedDelta": true,
  "audioRunning": true, "audioRunningAfterDrive": true,  "errors": []
```

Command table (the pre-`rm` run and the clean rebuild produced identical verdicts):

| Command | Verdict |
|---|---|
| `node toolkit/index.js deploy mods/ampang builds/ampang --map ampang --pretty` | `ok:true`, both map trees present, `entry:/assets/index-BF0aHqAk.js` |
| `node toolkit/index.js verify builds/ampang --scenario boot --map-name ampang --pretty` | **PASS** (all 8 markers + `zwspMarkers`) |
| `node toolkit/index.js verify builds/ampang --scenario drive --map-name ampang --pretty` | **PASS** (incl. `hudSpeedDelta`, `audioRunning`) |
| `node toolkit/index.js verify builds/ampang --scenario boot --map-name metro --pretty` | **PASS** — with documented D-17 divergence (`/maps/metro/map.json` declares `name:"ampang"`) |
| concurrency probe (1 server, 2 clients) | `ok:true`, `/__map/ampang` 404, `/?map=foo` 400, both valid worlds 200 |

Full verbatim JSON is in `10-04-SUMMARY.md`.

## Spike outcomes (D-08 / D-09)

| Question | Observed |
|---|---|
| Bundle intro mounted (`tie()`)? | No — `introMounted:false` in every scenario |
| Static shell still mounted after boot? | No — `shellStillMounted:false`, `shellHandedOff:true` |
| HUD revealed? | Yes — `hudSignals:true`, token `km/h`; drive screenshot shows speedometer/gear/minimap |
| Story opening on its own under `?nointro`? | No — `storyOpened:false`, no `INCOMING MESSAGE` / `LET'S RIDE` |
| AudioContext after boot / drive | `running` (one engine instance) — gesture chain holds |

No fallback was needed (no bundle patch, no story re-trigger, no audio escalation).

## Deviations / known divergences

- **D-17 metro content identity** — `builds/ampang/maps/metro/map.json` declares `name:"ampang"`
  (overlay's metro tree carries Ampang data). Recorded, not fixed; Phase 11 owns the policy.
- **D-11(b) literal rename** — `deploy --map` records the default world and validates both routed
  trees rather than renaming/deleting the other tree (documented in STATE.md and 10-01-SUMMARY).
- **Game stylesheet side effect** — the retained `/assets/index-EZerhYt4.css` preloads a missing
  `/audio/engine/v8.wav` (404 noise pre-pick only; no bundle/map/model/KTX2 request). Follow-up.
- **UI-SPEC detail deviations** (all visual, recorded in 10-02-SUMMARY §UI-SPEC conformance).

## human_verification

Only one item is a genuine human judgement:

1. **First drive audio.** Boot a fresh build (`node toolkit/index.js serve builds/ampang --port 8899`),
   open `http://localhost:8899/` in Chrome 113+ with WebGPU, click `ENTER AMPUNK`, wait for the HUD,
   press `f` then `w`. Expect: engine audio audible and pitch-tracking, no speech output required.
   Automated evidence: `audioStates:["running"]`, `audioRunning:true` (10-04 gate drive run).
