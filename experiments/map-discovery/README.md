# Map-Discovery Directory Experiment

SEL-01 evidence layer 3: does the game discover map directories dynamically?

**Setup:** `tools/experiment-map-discovery.sh` copies `captures/live/` to
`live-copy/` (throwaway — the pristine capture is never written to) and creates
`maps/ampang/` containing a copy of metro's `map.json`, `landuse.webp`, and
`minimap.webp`.

**Run:** serve `live-copy/` on :8766, boot the game in a CDP Chrome, and run
`tools/probe-map-discovery.js --url http://localhost:8766/`. The network log
lands at `network-log.txt` next to this README.

**Expected result** (per static RE): **nothing fetches `maps/ampang/`** — the
game's map path is the hardcoded constant `"/maps/metro/"`. The experiment
proves it against real runtime behavior rather than code reading alone.

This directory (except the network log, which the verdict doc excerpts) is
throwaway output and gitignored.
