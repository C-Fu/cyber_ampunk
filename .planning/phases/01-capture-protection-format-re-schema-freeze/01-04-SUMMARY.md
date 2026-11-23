# Plan 01-04 Summary: Engine Doc + SEL-01 RE Verdict

**Status:** COMPLETE
**Commits:** cb5417b (docs+tools+evidence), bf35349 (playwright-core devDep)
**Wave:** 2 (depends on 01-02)

## What was built
- `docs/engine/map-city-kit.md` — map/city-kit engine doc: mode switch, map loading, kit loading + plaster triple (hardcoded), full placement-stride table, kit entry shapes, landmarks-are-kit-towers finding, cityApi surface, performance conventions. 9 in-range deobfuscated/index.js citations with verbatim snippets.
- `docs/engine/map-discovery-verdict.md` — SEL-01 verdict: **new maps cannot register without bundle changes; map path is hardcoded** (`Rm = "/maps/metro/"`, sole `maps/` occurrence; binary cityMode URL-param switch). All three evidence layers RUN and CONFIRMED (not pending).
- `tools/probe-map-discovery.js` — CDP network probe (request/response collectors, /maps/ + /models/game/city/ filters, expected-set check, log artifact)
- `tools/experiment-map-discovery.sh` — throwaway-copy directory experiment
- `experiments/map-discovery/README.md` + `network-log.txt` — committed evidence (dir otherwise gitignored)

## Runtime evidence actually collected this session
- Booted the experiment copy in headless CDP Chrome 157 (WebGPU-capable): outcome **booted**
- Fetched **exactly the 8 expected files** (map.json, landuse, minimap, kit.glb, kit.json, plaster ×3) — nothing else
- `maps/ampang` fetch count: **0** despite the directory existing with valid map files — directory enumeration does not exist
- Pristine capture untouched: check-capture.js exit 0 after the run

## Decisions implemented
- D-05: three evidence layers (static + runtime probe + directory experiment), throwaway copy only

## Notes for later phases
- The verdict's Consequences section is the Phase 6 SEL-02 planning input: map swap via serve-time path content works; dual-map in one deployment needs serve-time routing or the documented minimal UI patch fallback.
- Landmark authoring must target kit.glb/kit.json tower entries (no standalone landmark GLBs) — Phase 5 input.
- playwright-core was missing from the repo (previously used ad hoc); now a committed devDependency.
