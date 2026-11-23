# Phase 3: Verification Harness Hardening - Context

**Gathered:** 2026-11-24
**Status:** Ready for planning
**Discuss mode:** smart discuss (interactive questions unanswered this session — autonomous fallback; all decisions recorded with reversal paths)

<domain>
## Phase Boundary

`toolkit verify` becomes a trusted gate: fresh-profile Chrome launches (no stale PWA cache), mod-marker assertions (PASS means the mod actually loaded, not just booted), structured PASS/FAIL verdicts with screenshot artifacts for boot/walk/drive scenarios, and a negative test (broken mod → FAIL citing the failed assertion).

Out of scope: MCP layer (Phase 4), landmark assets to verify against (Phase 5/6 provide real markers), map content.

</domain>

<decisions>
## Implementation Decisions

### Browser launch strategy
- Verify SPAWNS the installed Chrome itself with a fresh temp `--user-data-dir` per run (doctor's browser-discovery list picks the executable), then connects over CDP. No manual user-started browser step. Headless-new mode by default; `--headed` flag for debugging. Fresh profile per run = VER-01 (cache/PWA cannot mask mods). — Reversibility: reversible — swap the launch function; scenario code unaffected.

### Mod-marker evidence
- PASS requires multi-source marker evidence (VER-02): (1) network log shows the map.json fetch with HTTP 200 AND the response body's `name` field equals the expected mod map name (read the response via CDP response event — proves the deployed map, not the cached one, was served); (2) console capture contains the game's `[metro]` build log (city actually constructed); (3) boot heuristics (canvas + HUD, Phase 1 pattern). A PASS with any marker missing = FAIL citing the missing marker. — Reversibility: costly — the marker set defines what every later phase's PASS means; loosening it later re-opens trust in past verdicts.

### Artifacts & verdict shape
- Verdict JSON: `{ok, verb:'verify', scenario: 'boot'|'walk'|'drive', verdict: 'PASS'|'FAIL', markers: {mapFetch, mapName, metroLog, boot}, screenshots: [paths], errors: [], durationMs}` — the Phase 4 MCP verify_boot tool wraps this shape (CLI-06). Screenshots land in `builds/verify-artifacts/<run-id>/` (gitignored); the verdict JSON is the durable evidence and is printed to stdout per the CLI contract. — Reversibility: costly — Phase 4 MCP + Phase 6 drive-through consume this shape; changing it re-touches both.

### Scenario scope
- All three scenarios ship (roadmap contract): boot (title → briefing), walk (ENTER + W movement, screenshots), drive (F car entry + W driving + HUD speed delta, from tools/verify-drive.js's proven sequence). Scenario runner takes `--scenario boot|walk|drive` (default boot).

### Decided autonomously
- [Browser launch] Q: "Spawn Chrome or connect to user-started?" → Selected: "spawn with fresh temp --user-data-dir, headless-new default, --headed debug flag" — swap the launch function; scenario code unaffected
- [Scenarios] Q: "Which scenarios?" → Selected: "all three (boot/walk/drive), --scenario flag selects" — additive; the runner is shared code
- [Preflight] Q: "navigator.gpu preflight?" → Selected: "page.evaluate(() => !!navigator.gpu) after load; missing → FAIL with cited marker" — one assertion line; add/remove freely

### the agent's Discretion
- Run-id format, temp-profile cleanup timing, marker ordering within the verdict JSON
- Whether walk/drive reuse one continuous page session or separate runs

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `tools/verify-drive.js` — the PROVEN drive sequence: waitForSelector('text=THROUGH THE GLASS'), Enter → 8s, W walk 3s, F car entry, W drive 5s+4s, HUD text delta check, screenshots. Port this sequence.
- `tools/verify-boot.js` — boot heuristics (canvas count, loader-text regex, LINK FAILED detection), console/pageerror/requestfailed capture.
- `tools/probe-map-discovery.js` — CDP request/response collectors with the /maps/ + /models/game/city/ filters; response-content reading pattern for map.json.
- `toolkit/lib/serve.js` — serve the deployed copy; verify composes with it.
- `toolkit/lib/doctor.js` — browser path discovery list to reuse for spawning.
- `deobfuscated/index.js:69829` — the game's `console.info("[metro]", {...})` build log (marker source).

### Established Patterns
- CLI JSON output contract ({ok, verb, ...}, exit 0/1/2, stdout purity)
- Exit-code discipline and HARNESS ERROR catch
- Screenshots to dated paths (tools/screenshots/ precedent — now builds/verify-artifacts/)

### Integration Points
- Phase 4 MCP verify_boot wraps this verb's verdict JSON
- Phase 6's end-to-end drive-through verify consumes the drive scenario with real landmark markers
- The negative test uses mods/test-broken (Phase 2 fixture) deployed

</code_context>

<specifics>
## Specific Ideas

- The broken-mod negative test: deploy mods/test-broken and expect verify to FAIL — but note its map.json is schema-invalid yet still loadable JSON (the game may boot on it!). The FAIL must come from the marker logic: the deployed map's `name` won't equal the expected one, or the mod's invalid stride crashes the metro builder (pageerror). Verify must handle "booted anyway" by still asserting markers.
- Fresh-profile probe (VER-01 criterion 1): assert the run's user-data-dir was newly created (no cache dir at spawn time) — a cheap cache-state probe.

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope.

</deferred>
