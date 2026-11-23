#!/bin/bash
# Map-discovery directory experiment (SEL-01, layer 3).
# Copies the capture to a throwaway directory, adds a second maps/ampang/ entry,
# and runs the network probe against it. The pristine capture is NEVER written to.
# Usage: bash tools/experiment-map-discovery.sh
set -u

SRC="captures/live"
DST="experiments/map-discovery/live-copy"
AMPANG="$DST/maps/ampang"

if [ ! -d "$SRC" ]; then
  echo "ERROR: capture not found: $SRC" >&2
  exit 1
fi

echo "copying capture to throwaway dir (this takes a moment)..."
rm -rf "$DST"
mkdir -p "$(dirname "$DST")"
cp -r "$SRC" "$DST"

# Second map directory: copy of metro's map files under a new name.
mkdir -p "$AMPANG"
cp "$DST/maps/metro/map.json" "$AMPANG/map.json"
cp "$DST/maps/metro/landuse.webp" "$AMPANG/landuse.webp"
cp "$DST/maps/metro/minimap.webp" "$AMPANG/minimap.webp"
echo "created second map directory: $AMPANG"

cat <<EOF

Next steps (manual — requires a WebGPU-capable Chrome):

  1. Serve the throwaway copy:
       node tools/serve.mjs $DST 8766
  2. Launch Chrome with CDP (fresh profile):
       chrome --remote-debugging-port=9222 --user-data-dir=\$(mktemp -d)
  3. Run the probe against the throwaway copy:
       node tools/probe-map-discovery.js --url http://localhost:8766/ --out experiments/map-discovery/network-log.txt
  4. After the run, check whether the game fetched the new directory:

EOF

# If the log already exists (experiment already run), report the ampang fetch count.
if [ -f experiments/map-discovery/network-log.txt ]; then
  COUNT=$(grep -c 'maps/ampang' experiments/map-discovery/network-log.txt || true)
  echo "  network log already present: 'maps/ampang' fetched $COUNT time(s)"
  echo "  (expected 0 — map selection is compiled in; see docs/engine/map-discovery-verdict.md)"
else
  echo "  (no network log yet — run steps 1-3 first)"
fi
