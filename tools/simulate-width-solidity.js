// Width solidity simulation (Phase 14, GEO-04): offline boe landuse-solidity
// sim that locks the per-carriageway-way highway width table from measured
// centreline solidity on a synthetic shoreline leg plus the real pinned
// features leg. Paint recipe mirrored from tools/generate-minimap.js (base
// [1,255,0], water [1,0,0], curb/edge/asphalt layers, bridges last); the
// raster primitives makeCanvas/setPx/fillRect/strokeLine are copied from
// generate-minimap.js lines 47-80 because they are not exported there.
// sharp is never required: downsample/blur run on raw Uint8ClampedArray.
// Usage: node tools/simulate-width-solidity.js [--extract <dir>] [--out <dir>]
// Exit codes: 0 outputs written, 2 harness error.
const LOCK_THRESHOLD_PCT = 99;

function runSimulation() {
  throw new Error('width solidity simulation not implemented yet (RED)');
}

if (require.main === module) {
  try {
    runSimulation({});
  } catch (e) {
    console.error('HARNESS ERROR:', e);
    process.exit(2);
  }
}

module.exports = { runSimulation, LOCK_THRESHOLD_PCT };
