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
