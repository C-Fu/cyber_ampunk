#!/bin/bash
# Regenerate the deobfuscated bundle tree with a pinned webcrack version.
# Usage: bash tools/deobfuscate.sh   (or: npm run deobfuscate)
set -u

BUNDLE="captures/live/assets/index-BF0aHqAk.js"
OUTDIR="deobfuscated"
WEBCRACK_VERSION="2.16.0"

if [ ! -f "$BUNDLE" ]; then
  echo "ERROR: bundle not found: $BUNDLE" >&2
  exit 1
fi

npx -y "webcrack@${WEBCRACK_VERSION}" -o "$OUTDIR" -f "$BUNDLE" || exit 1

# webcrack emits a single deobfuscated.js for this bundle (no module map to unpack).
# Keep the stable path deobfuscated/index.js for doc cross-references.
mv "$OUTDIR/deobfuscated.js" "$OUTDIR/index.js"

echo "regenerated: $OUTDIR/index.js ($(wc -l < "$OUTDIR/index.js") lines)"
