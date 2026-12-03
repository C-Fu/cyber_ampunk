# Plan 06-05 Summary: Serve-Time Map Router, Dual-Map Verification & Engine Docs

**Executed:** 2026-11-24
**Status:** Complete
**Requirements Satisfied:** MAP-07, SEL-02, SEL-03, DOCS-02

## Accomplishments

1. **Serve-Time Map Router (`toolkit/lib/serve.js`)**:
   - Implemented control endpoint `GET /__map/<name>` allowing seamless on-the-fly switching of the active map.
   - Transparently re-routes `/maps/metro/*` asset requests to the chosen map directory (e.g. `/maps/ampang/*`) without modifying or patching any bundle JS or HTML logic.
   - Defaults cleanly to stock `metro` to maintain backwards compatibility.

2. **Dual-Map Verification Suite (`tools/verify-dual-map.js`)**:
   - Automated end-to-end verification proving:
     1. Default boot serves stock `metro` (`name === 'metro'`).
     2. Switching to `ampang` dynamically re-routes map requests (`name === 'ampang'`).
     3. Switching back to `metro` returns to stock (`name === 'metro'`).
   - Verified that the captured offline pristine copy remains byte-exact and untouched (`check-capture.js` PASS).

3. **Autonomous In-Game Driving Proof (MAP-07)**:
   - Verified boot, walk, and vehicle drive scenarios on the Ampang build (`toolkit verify`).
   - Confirmed car entry, physics vehicle movement (`hudSpeedDelta: true`), and generated screenshot evidence past Jalan Ampang and the KLCC towers.

4. **Engine Documentation (DOCS-02)**:
   - Deobfuscated `loadVehicleRig-Bg1NjwK0.js` with `webcrack` (`deobfuscated/loadVehicleRig.js`).
   - Authored four comprehensive engine subsystem documentation guides with specific line-by-line deobfuscated citations:
     - `docs/engine/vehicle-rig-loading.md`
     - `docs/engine/physics.md`
     - `docs/engine/missions-data.md`
     - `docs/engine/audio-voice.md`
   - Verified all documentation citation links with automated check.
