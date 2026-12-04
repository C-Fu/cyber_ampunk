# LAST UPDATE — Resume Notes

**Written:** 2026-12-04 (before a scheduled machine restart)
**Repo:** `X:\Donlod\cyber-ampunk` · branch `master` · last commit `edc505a`
**Milestone:** v2.0 "Title-First Boot & Ampang Map v2" (phases 10–13)

---

## ⚠️ Before restarting this machine

A background agent (session `ses_dc1dc3df8ffeP7prRoW4zazDJ4`, "Finish Phase 12") was mid-run
when this file was written. It is working directly in the repo. On resume:

1. **Check whether it left the tree half-edited.** `git status --short` should match the snapshot
   in §3 below. If files changed after this file was written, the agent got further — read its
   state before acting.
2. **Nothing is lost either way.** All Phase 10/11 work is committed. Phase 12 plans 12-01..12-04
   are committed. The only uncommitted work is Phase 12 plan **12-05** (in progress).
3. If you are unsure, the safe move is `git stash push -u -m "wip 12-05 pre-restart"` and then
   re-dispatch the resume prompt in §5 (the agent re-derives 12-05 from its plan).

---

## 1. Where things stand

| Phase | Status |
|---|---|
| **10** Boot Foundation — Stateless Serve & Import-Once Title | ✅ Complete, verified, code-reviewed, 7 findings fixed |
| **11** Boot Verification Contract | ✅ Complete, verified, code-reviewed, blocker + 8 warnings fixed (10/10 gate) |
| **12** forma Adoption & Landmark Kit | ✅ **Complete + verified** (`12-VERIFICATION.md` status: passed) — review pending |
| **13** Density Polish, Motion & Budget Verification | 📝 Context captured (`13-CONTEXT.md`), **not planned, not executed** |

### Phase 12 progress detail
- **12-01 spike: PASSED.** forma-3d 0.4.2 pinned + headless CLI + MCP handshake proven;
  normalizer → kit merge → generate → deploy → boot works. KLCC twins + KL Tower render in the
  game's real camera. **The phase gate did not fire**, so 12-02..12-05 were allowed to run.
- **12-02:** `forma-build` verb, optional `gltf-validator`, generalized merge contract.
- **12-03:** KL Tower + Saloma Link.
- **12-04:** Ampang Point, 3 LRT stations (Cempaka, Cahaya, Pandan Indah), Batu Caves in forma.
  Gate row reported: 10/10 PASS, exit 0.
- **12-05 (in progress):** registration, LANDMARK-06 four-way name resolution at build **and**
  pack time, VER-06 minimap/landuse regeneration, docs/STATE/ROADMAP/REQUIREMENTS, final gate.

---

## 2. Resume status update (2026-12-04, after the restart)

**Phase 12 finished and the working tree is clean** (commits `afebb56`, `cd7935e`). The §3
snapshot below is historical — nothing is uncommitted any more, and `LAST_UPDATE.md` §5's resume
prompt is no longer needed.

Phase 12 gate evidence: `run-verify-gate.js` 10/10 PASS · `check-landmarks --all
--strict-ground` 9/9 · pack-time name resolution with negative fixtures · minimap/landuse
consistency 9/9 · `check:capture` unmutated 333/333.

**Next action: code review Phase 12, then plan Phase 13.** See §6.

---

## 2b. Original constraints (still binding)

From `.planning/phases/12-forma-adoption-landmark-kit/12-CONTEXT.md` (D-01..D-14):

- **D-11:** landmark stride is **6** (`[assetIdx, x, yOff, z, scale, rotY]`) — the engine is
  authoritative; correct `map-schema.js` toward 6, never the generator toward 5. *(The 12-05
  agent was already editing `tools/schemas/map-schema.js` — verify it went in this direction.)*
- **D-12:** **all landmark assets use the `twr_` prefix** — `twr_kl_tower`, `twr_saloma_link`,
  `twr_ampang_point`, `twr_lrt_cempaka`, `twr_lrt_cahaya`, `twr_lrt_pandan_indah`,
  `twr_batu_caves`. The plans still say `sign_lrt_*`; the rename was explicitly instructed.
  **Do not leave a mixed `twr_`/`sign_` set.** (Current uncommitted tree shows the rename in
  flight: `sign_lrt_*` files deleted, `twr_lrt_*` files added.)
- **D-13:** forma is GPL-3.0-or-later, accepted **as a dev tool only**; record in docs.
- **D-14:** `gltf-validator` is optional; absent ⇒ report `skipped (not installed)`, never a
  silent pass.

From Phase 10/11:
- `captures/live/` is **read-only**; `npm run check:capture` must show `RESULT: unmutated`.
- Never edit `mods/ampang/overlay/assets/index-BF0aHqAk.js`.
- Generator output (`kit.json`, `map.json`, minimap, landuse) comes **from the seed** — no
  hand-patched JSON to make a check pass.
- Every check must end in an exit code that follows its verdict (`tools/inspect-verdict.js`
  pattern), not a PowerShell expression.

---

## 3. Uncommitted working tree at the time of writing

Modified (M): `.planning/REQUIREMENTS.md`, `.planning/ROADMAP.md`, `.planning/STATE.md`,
`README.md`, `docs/engine/map-city-kit.md`, `docs/modding-guide.md`,
`mods/ampang/overlay/maps/{ampang,metro}/map.json`,
`mods/ampang/overlay/models/game/city/kit.{glb,json}`, `package.json`,
`toolkit/lib/forma-build.js`, `toolkit/lib/pack.js`, `tools/build-lrt-stations.js`,
`tools/capture-landmarks.js`, `tools/check-capture.js`, `tools/check-landmarks.js`,
`tools/check-lrt-bands.js`, `tools/check-lrt-names.js`, `tools/check-lrt-text.js`,
`tools/check-map-bounds.js`, `tools/generate-minimap.js`, `tools/landmarks/data.js`,
`tools/landmarks/forma.js`, `tools/landmarks/lrt-station.forma.tmpl`,
`tools/landmarks/normalize.js`, `tools/run-verify-gate.js`, `tools/schemas/map-schema.js`

Deleted (D): `assets-src/landmarks/sign_lrt_{cahaya,cempaka,pandan_indah}.glb` and `.opt.glb`,
`tools/landmarks/sign_lrt_*.forma`

Untracked (??): `assets-src/landmarks/landuse-reference.json`,
`assets-src/landmarks/twr_lrt_{cahaya,cempaka,pandan_indah}.glb` + `.opt.glb`,
`tools/check-glyph-legibility.js`, `tools/check-landmark-pack.js`,
`tools/check-minimap-landmarks.js`, `tools/check-requirements-12.js`,
`tools/landmarks/forma-run.mjs`, `tools/landmarks/glyphs.js`,
`tools/landmarks/twr_lrt_{cahaya,cempaka,pandan_indah}.forma`

No stashes exist. Nothing is pushed anywhere (there is no remote configured for this work).

---

## 4. How to verify the state after restart

```powershell
cd X:\Donlod\cyber-ampunk
git log --oneline -8
git status --short
npm run check:capture          # expect: checked N / matched N — RESULT: unmutated
node tools/run-verify-gate.js  # expect: exit 0, 10/10 PASS (needs builds/ampang + builds/metro)
```

If `builds/` were wiped or are stale, redeploy first:

```powershell
node toolkit/index.js deploy mods/ampang builds/ampang --map ampang
node toolkit/index.js deploy --pristine --from captures/live builds/metro
```

---

## 5. The exact next action (copy-paste)

Resume **Phase 12, plan 12-05**, then close the phase, by re-dispatching the subagent with this
prompt (same agent after restart is not possible — the session is gone; a fresh agent is fine):

> You are finishing GSD Phase 12 in `X:\Donlod\cyber-ampunk`. Plans 12-01..12-04 are committed
> (`9410dc6 7ac68fe 3e9b7b7 60f82f4 39c6fde edc505a`); the spike passed. There is an
> **uncommitted 12-05 working tree** (see `LAST_UPDATE.md` §3) — inspect it, keep what is good,
> and finish 12-05-PLAN.md.
> Rules: landmark stride 6 (fix the schema, not the generator); **all landmark assets `twr_`
> prefixed** — rename any remaining `sign_*`; generator output from the seed; `captures/live`
> read-only; run `node tools/run-verify-gate.js` (exit 0, 10/10) and `npm run check:capture`.
> Then write `12-05-SUMMARY.md` + `12-VERIFICATION.md` (status: passed|human_needed|gaps_found,
> one row per TOOL-01..04, LANDMARK-01..06, VER-06), update ROADMAP (Phase 11 row is stale —
> mark Complete), STATE, REQUIREMENTS traceability, and commit atomically with
> `gsd-sdk query commit`. Report honestly anything you could not verify.

---

## 6. After Phase 12 closes

1. Code review Phase 12 (`gsd-code-reviewer`) → fix findings (`gsd-code-fixer`) → re-run gate.
2. Plan **Phase 13** from `13-CONTEXT.md` (D-01..D-11) with `gsd-plan-phase`; note Phase 13 has
   "UI hint: yes" (`workflow.ui_phase: true`) → run `gsd-ui-phase 13` first.
   Key Phase 13 decisions already locked by the user:
   - Budget ceiling **relative to measured captured baseline** (≈ draw calls +15%, p95 frame
     time +10%), measured via a new `verify --scenario perf`, GPU-matched, fail-closed.
   - All density through **generator-seeded instancing**; buildings vary by palette/placement.
   - Station detail = forma statics + **instanced trains** on the corridor spline.
   - VER-04 proven by **two-frame pixel-diff** (train moves, Saloma LED cycles).
   - Extra ambient traffic instances are in scope.
   - **The capture has NO tree asset** — verified. Do not substitute a fake tree; follow D-10a/b.
3. Execute Phase 13, then milestone lifecycle: `gsd-audit-milestone` → `gsd-complete-milestone
   v2.0` → `gsd-cleanup`.

---

## 7. Environment notes for the resume

- Tools on PATH: `gsd-sdk`, `node`, `npm`, `git`. Windows + PowerShell.
- Chrome is used by `toolkit verify` via CDP (fresh profile). The verify gate takes ~2 minutes.
- Node 26/Windows quirk already worked around: `run-verify-gate.js` sets `process.exitCode` and
  drains instead of calling `process.exit(0)`.
- forma MCP is registered in the **user-level** OpenCode config
  (`C:\Users\C-Fu\.config\opencode\opencode.json`) — this is outside the repo and survives the
  restart; if it is missing, re-add with `opencode mcp add` (documented in `README.md`).
- Do not use `--nointro` shell detection when debugging builds/metro: it is the pristine
  capture and boots via direct URL `/?map=metro&nointro`.
