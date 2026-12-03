# Plan 01-02 Summary: Deobfuscated Bundle Tree

**Status:** COMPLETE
**Commits:** 2add2ca (tree), 4789340 (regen script + doc)
**Wave:** 1

## What was built
- `deobfuscated/index.js` — full webcrack 2.16.0 output of the live bundle (110,557 lines, ~2.9 MB), committed in full per D-02
- `tools/deobfuscate.sh` — pinned regen script (npm run deobfuscate)
- `docs/deobfuscation.md` — provenance + fragility contract (snippets must accompany line citations)

## Verification
- Constants survive and are locatable: `Rm = "/maps/metro/"` at :69444, `Cp = "/models/game/city/"` at :66238, `kit.json` fetch at :66282
- Regeneration is deterministic: re-ran `bash tools/deobfuscate.sh`, `git diff --stat` empty

## Decisions implemented
- D-02: full tree committed (not slices), regenerable via one documented pinned command

## Notes
- webcrack emits a single file for this bundle (no module map) — moved to `deobfuscated/index.js` for a stable citation path.
