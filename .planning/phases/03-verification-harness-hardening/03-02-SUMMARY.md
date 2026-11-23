# Plan 03-02 Summary: Mod-Marker Hardening + Negative Tests

**Status:** COMPLETE
**Commits:** (with 03-01, 1ce654b — marker logic was built in the shared module; negative tests validated it)
**Wave:** 2

## What was validated
- Wrong-map-name negative: `verify builds/test --map-name wrong-name` → FAIL, errors: ["marker failed: mapNameMatches — observed served map name \"test-overlay\", expected \"wrong-name\""], exit 1. Proves the marker reads the SERVED response body (CDP response event), not the request or expectation.
- Broken-mod negative: deploy mods/test-broken → `verify builds/broken --scenario boot` → FAIL with markers {booted: false, metroLogPresent: false} + "boot error: failure text detected", exit 1. The schema-invalid map (buildings stride off-by-one + bad road type) breaks the game's metro builder — the game shows its LINK-FAILED style failure screen. The RESEARCH §4 open question is answered: the game does NOT tolerate the broken file; markers booted + metroLogPresent catch it directly, no fixture strengthening needed.

## Marker evidence chain (VER-02)
mapFetch200 (CDP response status) + mapNameMatches (response body name vs expected from --map-name or deployed file) + metroLogPresent (game's console.info("[metro]") city-build log) + booted (canvas/HUD heuristics) + gpuAvailable (navigator.gpu). PASS requires all true.

## Positive runs remain green
boot/walk/drive on builds/test all PASS after the negative-test runs.
