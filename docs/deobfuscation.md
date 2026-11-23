# Deobfuscated Bundle — Provenance & Regeneration

`deobfuscated/index.js` is the webcrack output for the live game bundle. It is the
cross-reference target for all engine docs (`docs/engine/*.md` cite it as
`deobfuscated/index.js:LINE`).

## Provenance

- **Input:** `captures/live/assets/index-BF0aHqAk.js` — the ~2 MB minified Vite
  production bundle (all game logic; version marker 3.15.0). Never modified.
- **Tool:** webcrack **2.16.0** (pinned — see fragility below).
- **Output shape:** a single file (~110,557 lines / ~2.9 MB). This bundle has no
  webpack-style module map, so webcrack's unpack step is a no-op; there is one
  output file, renamed from `deobfuscated.js` to `index.js` for a stable citation path.

## Regeneration

```
bash tools/deobfuscate.sh        # or: npm run deobfuscate
```

Regeneration is deterministic for a pinned webcrack version: re-running the script
on the same bundle produces a byte-identical file (verify with
`git diff --stat -- deobfuscated/index.js` after regenerating).

## Fragility contract

The bundle's identifiers (`Rm`, `Cp`, `zX`, `Dd`, …) are minified names preserved
by webcrack. They are **stable for this exact bundle + webcrack version** but
meaningless after a live-site rebuild — a rebuild re-minifies and reassigns every
name, and hashed asset filenames change too.

Therefore every engine doc claim must carry BOTH:

1. the semantic name + `deobfuscated/index.js:LINE` citation, and
2. a short **verbatim source snippet** (the actual code text).

The snippet is what lets a future rebuild re-locate the logic: grep the new
deobfuscated output for the snippet (e.g. `fetch(\`${Rm}map.json\`)` → search for
`map.json`), then update the line references. Docs without snippets rot silently;
docs with snippets survive.
