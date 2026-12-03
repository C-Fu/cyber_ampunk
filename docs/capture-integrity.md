# Capture Integrity

The pristine game capture in `captures/live/` (332 files, ~124 MB) is the immutable
baseline every mod builds against. It is **gitignored** — the committed
SHA-256 manifest `data/capture-baseline.jsonl` is the only git-side record of its
integrity.

## Scope

The manifest covers `captures/live/` **only**:

- `captures/wayback/` — older partial capture kept for bundle diffs; not a modding baseline.
- `upstream-threejs-conference/` — a re-fetchable git clone of the public base repo.

## Commands

| Command | What it does |
|----------|--------------|
| `npm run check:capture` | Recompute hashes of `captures/live/` and compare against the manifest. Exit 0 = unmutated. |
| `npm run audit:capture` | Regenerate the manifest into a temp file and diff against the committed baseline (does not overwrite it). |
| `npm run manifest` | Regenerate the manifest — only for a deliberate re-capture. Commit the result. |
| `node tools/check-capture.js --selftest` | Proves divergence detection using a temp copy (never touches the real capture). |

All three scripts follow the repo convention: exit 0 success / 1 divergence / 2 harness error.

## Pre-commit hook

`.githooks/pre-commit` runs `npm run check:capture` before every commit and blocks
the commit if the capture diverged. Enable it once per clone:

```
git config core.hooksPath .githooks
```

(The `core.hooksPath` config itself is machine-local and not committable — that's
why this step is manual.)

A harness error (exit 2) warns but does not block, so a broken Node install can't
deadlock the repo. Hashing all 332 files takes well under a second.

## Known divergence: the local capture bundle

`check:capture` currently reports `RESULT: DIVERGED` with two files:

| File | Status |
|------|--------|
| `assets/index-BF0aHqAk.js` | **Locally modified (2026-11-25).** This bundle is not pristine upstream: it carries the rebrand/dual-button/Rm stroke patches *and* an early `tools/patch-bounds.js` mis-splice that broke the module parse. It is the damaged fixture the repair guard in `patch-bounds.js` is validated against, and its current bytes are what `mods/ampang/overlay/assets/index-BF0aHqAk.js` is derived from. |
| `assets/index-EZerhYt4.css` | Locally modified; cause not recorded. |

Because of this, the pre-commit hook fails its capture check and commits proceed on
the "harness error" warning path. That is expected until the capture is either
re-fetched from upstream (`npm run manifest` afterwards) or the baseline is
deliberately re-pinned to the current bytes.

