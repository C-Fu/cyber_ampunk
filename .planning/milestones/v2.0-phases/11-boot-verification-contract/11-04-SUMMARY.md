# Phase 11 Plan 04: Two-World Gate, Pristine Metro, MCP Summary

**`npm run verify:gate` runs the whole contract — ten rows across `builds/ampang` (shell) and a pristine `builds/metro` (real captured content, direct URL) — and exits 0 with every row PASS; a missing build exits 2 naming its deploy command.**

## Performance

- **Duration:** ~4 h
- **Started:** 2026-12-04T00:30Z
- **Completed:** 2026-12-04T04:10Z
- **Tasks:** 3
- **Files modified:** 12 (4 new)

## Accomplishments

- **Pristine `builds/metro` boots.** `deploy --pristine` now repairs the capture bundle's single broken hand-splice (see Deviations) and records it as `mod-manifest.json.bundleRepairs`; `captures/live` stays byte-pristine (`check:capture`: `checked 333 / matched 333 — RESULT: unmutated`).
- **Shell-less boot path proven** (`shellExpected:false`): `verify builds/metro --scenario boot --map-name metro` → PASS, `observedMapPath /maps/metro/map.json`, `observedMapName "metro"`, `directUrlBoot "?map=metro&nointro"`, no 90 s shell poll.
- **`select --direct-url` probes the worlds the build actually ships**, not a fixed pair: on `builds/ampang` both worlds (6/6 markers each), on `builds/metro` metro only — a world with no `maps/<w>/map.json` is skipped by construction instead of being probed into a manufactured 404 FAIL.
- **`tools/run-verify-gate.js`** — ten rows (ampang title/select/direct-url/walk/drive; metro boot/walk/drive/direct-url; serve contract), one JSON document, exit 0/1/2, `--only <substring>` → `PARTIAL` that cannot stand in for the gate.
- **MCP `verify_boot`** gained an optional `scenario` enum (`boot|walk|drive|title|select`, default `boot`); the pre-Phase-11 call shape `{build, mapName}` still returns `isError:false, ok:true, verdict:"PASS", scenario:"boot"`.
- **Docs / STATE / REQUIREMENTS / ROADMAP** record the scenarios, every marker name, the pristine path and the D-17 resolution (metro identity CLOSED).

## Files Created/Modified

- `toolkit/lib/deploy.js` — `repairCaptureSplice()` + `bundleRepairs` in the pristine manifest.
- `toolkit/lib/verify.js` — `availableWorlds` from the build's own map trees; `runDirectUrlScenario` iterates them and reports `evidence.worlds`.
- `tools/run-verify-gate.js` (new) — two-world gate.
- `tools/check-gate-scripts.js` (new) — asserts `verify:gate` and `verify:gate:selftest` exist.
- `tools/check-mcp-verify.js` (new) — MCP stdio handshake for the legacy `verify_boot` call.
- `tools/inspect-verdict.js` — shell-only markers (`shellReady`, `zwspMarkers`, `bundleIntroMounted`, `shellHandedOff`) no longer count as failures on a `shellExpected:false` verdict.
- `mcp/server.js` — optional `scenario` property; default behaviour unchanged.
- `package.json` — `verify:gate`, `verify:gate:selftest`.
- `docs/modding-guide.md` — verify/gate rows, `--pristine` notes, "What each scenario proves", D-17 both directions.
- `.planning/{STATE,REQUIREMENTS,ROADMAP}.md`.

## Decisions Made

- **World availability is a property of the build tree** (`maps/<w>/map.json` exists), not of the URL grammar. This is what lets `--direct-url` be honest on a one-world build (T-11-02) without weakening it: on `builds/ampang` it still proves both worlds.
- **The pristine repair is a build-side, signature-matched transform.** Only the exact `,VT=new Map(ko.map(…));` / `})();` / `,gj=` splice is touched; a future capture change no longer matches and must fail loudly at boot rather than be silently rewritten. The capture itself is never modified.
- **`serve-contract` runs as the gate's last row** (browser-free), so BOOT-05 is part of the same one-command matrix.

## Deviations from Plan

### Auto-fixed Issues

**[Rule 3 - Blocker] The pristine capture bundle cannot parse — the Ampang patch is spliced inside a list**
- **Found during:** Task 1 (first `builds/metro` boot)
- **Issue:** `captures/live/assets/index-BF0aHqAk.js` fails `node --check` (`SyntaxError: Unexpected token ','`, line 610). The hand-spliced Ampang data patch was injected after the last sigil of the statement `…,bb=…,ko=[ … ],VT=new Map(ko.map(…)),gj={…}`: the patch block opens at `…]}],VT=…` and closes with `})();` **before** the list's own `,gj=` declarator, so an orphan `})();` sits inside an array literal. The overlay bundle received its patch in a different place and ends `})();;function`, which is valid — which is why only the capture was unplayable.
- **Fix:** `deploy --pristine` rewrites exactly that splice: close `ko` where the patch hijacked it, run the patch as its own IIFE statement, re-declare the remaining bindings (`;const gj=…`). Verified by `node --check` on the deployed bundle ("YES") and a live boot (4 canvases, metro map fetched).
- **Files modified:** `toolkit/lib/deploy.js`
- **Verification:** `builds/metro --scenario boot|walk|drive|select --direct-url` all PASS; `check:capture` unmutated.
- **Committed in:** 9c68b9b

**[Rule 1 - Bug] `inspect-verdict --run` reported shell-only markers as failures on PASS verdicts**
- **Found during:** Task 1 (`metro --scenario boot` printed `verdict:"PASS"` with `failedMarkers:["shellReady","zwspMarkers","bundleIntroMounted"]`)
- **Issue:** `summarize()` treated every non-true boolean marker as blocking; `verify.js` records the shell markers as `false` on a shell-less build but does not require them.
- **Fix:** shell-only markers are skipped when the verdict carries `shellExpected:false`/`buildShell:false` (like the existing `worldsByteDistinct` rule).
- **Files modified:** `tools/inspect-verdict.js`
- **Verification:** metro and ampang boot runs both print `failedMarkers:[]`.
- **Committed in:** 9c68b9b

**[Rule 1 - Bug] `--direct-url` assumed two worlds on a one-world build**
- **Found during:** the post-Task-1 metro matrix
- **Issue:** `runDirectUrlScenario` always probed metro *and* ampang; on pristine `builds/metro` the ampang probe got a 404 and `hudRevealed:false` — a FAIL caused by probing content the build never ships.
- **Fix:** probe the build's own worlds (`fs.existsSync(maps/<w>/map.json)`), reported as `evidence.worlds`.
- **Files modified:** `toolkit/lib/verify.js`
- **Verification:** `builds/metro` direct-url PASS (metro only), `builds/ampang` direct-url PASS (both worlds).
- **Committed in:** 9c68b9b

---

**Total deviations:** 3 auto-fixed (1 blocker, 2 bugs)
**Impact on plan:** the plan's "pristine capture is verbatim" assumption did not hold for the shipped bundle; the repair is narrow, recorded, and captured-side integrity is unchanged.

## Issues Encountered

- PowerShell refuses `Rename-Item` to any path whose stem is the reserved device name (`metro`, `metro-pre`), so the missing-build negative is driven from Node (`builds/test-missing-build.js`): exit 2, `missing build metro: builds\metro — deploy it first: node toolkit/index.js deploy --pristine --from captures/live builds/metro`.

## User Setup Required

None.

## Next Phase Readiness

- Ready for Phase 12 (forma adoption & landmark kit).
- Concern carried: the bundle splice repair is pinned to this capture's exact signature — a re-captured bundle must re-derive it.

---

*Phase: 11-boot-verification-contract*
*Completed: 2026-12-04*

## Verification (observed output)

### 1. Deploys

```
$ node toolkit/index.js deploy mods/ampang builds/ampang --map ampang
{"verb":"deploy","ok":true,"build":"builds/ampang","copiedFiles":333,"worlds":["ampang","metro"],...}
$ node toolkit/index.js deploy --pristine --from captures/live builds/metro
{"verb":"deploy","ok":true,"pristine":true,"copiedFiles":333,"hasTitleShell":false,"maps":["metro"],
 "bundleRepairs":[{"file":"assets/index-BF0aHqAk.js","kind":"ampang-splice","count":1}]}
```

### 2. Shell-less boot (Task 1 acceptance)

```
$ node toolkit/index.js verify builds/metro --scenario boot --map-name metro
verdict PASS — buildShell:false, shellExpected:false, directUrlBoot:"?map=metro&nointro",
observedMapPath "/maps/metro/map.json", observedMapName "metro", bundleIntroMounted:false
$ node toolkit/index.js verify builds/ampang --scenario boot --map-name ampang
verdict PASS — shellExpected:true, shellHandedOff:true
```

### 3. Gate runner (Task 2 acceptance)

```
$ node tools/run-verify-gate.js      → exit 0
{ "gate":"phase-11","verdict":"PASS", rows: [
  ampang/title PASS, ampang/select PASS, ampang/direct-url PASS, ampang/walk PASS, ampang/drive PASS,
  metro/boot PASS, metro/walk PASS, metro/drive PASS, metro/direct-url PASS,
  serve-contract PASS ], durationMs: ~115000 }
$ node tools/run-verify-gate.js --only serve-contract   → exit 0, verdict "PARTIAL"
$ node tools/run-verify-gate.js --only nosuchrow        → exit 2 (HARNESS ERROR, row list printed)
$ (builds/metro hidden) node tools/run-verify-gate.js   → exit 2
  missing build metro: builds\metro — deploy it first:
    node toolkit/index.js deploy --pristine --from captures/live builds/metro
$ node tools/check-gate-scripts.js → verify:gate:true / verify:gate:selftest:true, exit 0
$ npm run verify:gate → exit 0, same ten PASS rows
```

### 4. MCP (Task 3 acceptance)

```
$ node tools/check-mcp-verify.js
{"isError":false,"ok":true,"verdict":"PASS","scenario":"boot",
 "schema":{"scenarios":["boot","walk","drive","title","select"],"defaultBoot":true}}
exit 0
```

### 5. Self-test and capture integrity

```
$ npm run verify:gate:selftest → exit 0
  (serve-contract self-check: pre-phase10-activeMap / literal-only-whitelist / traversal-leak all FAIL as required;
   title gate: control PASS, leaked FAIL, leakedAudio FAIL;
   select gate: control PASS, double-import FAIL, silent-audio FAIL, swapped-worlds FAIL)
$ npm run check:capture → checked 333 / matched 333 — RESULT: unmutated
```

## Self-Check: PASSED
