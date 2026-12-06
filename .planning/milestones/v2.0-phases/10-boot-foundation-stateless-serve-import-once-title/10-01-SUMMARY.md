# Phase 10 Plan 01: Stateless Serve & Deploy Routed Tree — Summary

**Container:** work inline (executor = orchestrator subagent, no worktrees)
**Completed:** 2026-12-03
**Tasks:** 3/3
**Files:** 4 modified

**One-liner:** `toolkit serve` is now a plain stateless static server (no map state, no mutation endpoint, request-path → file only) and `toolkit deploy` proves the routed two-world tree plus the pinned `data-entry` before writing `mod-manifest.json`.

## What Was Built

- `toolkit/lib/serve.js` — rewritten request handler:
  - removed the module-scope active-map variable and the entire map-switch mutation endpoint (now plain 404)
  - no path rewriting of any kind; `/maps/metro/…` and `/maps/ampang/…` resolve to their own files
  - document request (`/` or `/index.html`) whitelists `?map=` to `metro|ampang`; anything else → `400 bad world: <v>` and nothing is stored
  - traversal hardening: join then require `f === <root>/index.html` or `f.startsWith(root + path.sep)` → else 403
  - MIME additions `.ico` → `image/x-icon`, `.gltf` → `model/gltf+json`
- `toolkit/lib/deploy.js` — `deploy(mod, build, { map })`:
  - `--map` validated against `metro|ampang`
  - routed-tree check: both `maps/<w>/map.json` must exist in the produced build
  - entry guard: `index.html` must carry `data-entry="…"` and the file must exist
  - writes `<build>/mod-manifest.json` `{ mod, buildDefaultMap, maps, entry, deployedAt }`; returns `entry` + `buildDefaultMap`
- `toolkit/index.js` — `verbs.deploy` parses `--map <w>` (usage string updated)
- `tools/serve.mjs` — thin ESM shim: deprecation notice to stderr, delegates to `toolkit/lib/serve.js`, same single startup JSON object on stdout; no routing logic of its own

## Verification (observed)

Task 1 structural check:

```
serve.js ok
```

Task 2 HTTP probe (`C:\Users\C-Fu\AppData\Local\Temp\opencode\serve-probe.mjs`, throwaway, not committed) against `builds/ampang`:

```json
{
 "interleaved": [
  { "url": "/maps/ampang/map.json", "status": 200, "name": "ampang" },
  { "url": "/maps/metro/map.json",  "status": 200, "name": "ampang" },
  { "url": "/maps/ampang/map.json", "status": 200, "name": "ampang" },
  { "url": "/maps/metro/map.json",  "status": 200, "name": "ampang" }
 ],
 "control__map": { "status": 404, "body": "404 /__map/ampang" },
 "map_foo": { "status": 400, "body": "bad world: foo" },
 "map_metro": { "status": 200, "body": "<!doctype html>…" },
 "map_ampang": { "status": 200, "body": "<!doctype html>…" },
 "raw_traversal": { "status": 404, "body": "404 /package.json" },
 "encoded_traversal": { "status": 404, "body": "404 /package.json" },
 "encoded2": { "status": 404, "body": "404 /package.json" }
}
```

(Note: `maps/metro/map.json` in `builds/ampang` declares `name: "ampang"` — the known metro content-identity divergence, D-17, owned by Phase 11.)

`node -e` inline verify (Task 2 `<verify>`, port 8799): PASS — `{a:200,m:200,a2:200,m2:200,ctl:404,bad:400,ok:200}`.

Task 3, deploy at HEAD-before-entry (expected negative — proves the entry guard is live):

```json
{ "verb": "deploy", "ok": false, "build": "builds/ampang", "error": "index.html has no data-entry (boot loader attribute)" }
```

Shim:

```json
{"stdout":"{\"verb\":\"serve\",\"via\":\"tools/serve.mjs\",\"ok\":true,\"serving\":true,\"dir\":\"X:\\\\Donlod\\\\cyber-ampunk\\\\captures\\\\live\",\"port\":8798,\"host\":\"::\",\"url\":\"http://localhost:8798/\"}","stderr":"[deprecated] tools/serve.mjs delegates to toolkit serve; use node toolkit/index.js serve <dir> --port <n>","liveProbe":404}
```

Final `deploy --map ampang` (positive) is re-proven in 10-02 Task 3 after the shell page exists.

## Deviation from D-11(b)

`--map ampang` records the build default world and validates **both** route trees; it does **not** rename `maps/ampang` → `maps/metro`. The literal rename (CONTEXT D-11(b) suggestion, RESEARCH §2 flag) would hide metro and break the two-card title selector that D-16 requires to resolve in one build. The stateless property D-11 actually demands — no process-global map state, world resolved from the request path only — is fully satisfied: the bundle reads `?map=` once at module-eval into its own map-root constant and requests `/maps/<world>/…`; the server never parses or stores a world. Reversible: deploy flags + one manifest file.

## Deviations from Plan

- **Task 3 ordering:** the `deploy ok:true` half of Task 3's acceptance could not run yet because the overlay `index.html` still has no `data-entry` (Plan 10-02 Task 1 adds it). Deploy was run, its entry-guard failure recorded verbatim (above), and the positive-path proof is folded into 10-02 Task 3's browser/deploy probes. No marker was weakened.
- Comment wording in `serve.js` initially tripped the structural grep (`activeMap`/`__map` in prose); reworded so the file contains neither token. The guard is literal on purpose.

**Total deviations:** 1 procedural (deploy positive proof deferred to 10-02), 1 auto-fixed (comment wording). **Impact:** none on the contract.

## Self-Check: PASSED
