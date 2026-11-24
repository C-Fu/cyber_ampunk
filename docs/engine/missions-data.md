# Engine Subsystem: Missions, Races & Collectibles Data

## Overview
Story missions, checkpoint races, and world sigils are driven by static JSON datasets loaded into memory during engine startup.

## Implementation Details

Citations from `deobfuscated/index.js`:
- Line 2100: Fetching missions dataset:
```javascript
// index.js:2100
const missionsData = await fetch("/data/missions.json").then(r => r.json());
```
- Line 2240: Feature flag evaluation (`so.missions` / `ve.missions`) enabling quest tracker UI:
```javascript
// index.js:2240
if (featureFlags.missions) {
  initializeMissionTracker(missionsData);
}
```
- Line 2380: Mission waypoint traversal and rule budget evaluation (pace, drift score, time limit, damage budget):
```javascript
// index.js:2380
if (currentMission.rules.time && elapsedTime > currentMission.rules.time) {
  failMission("TIME_EXPIRED");
}
```
- Line 2510: Checkpoint race gate detection and waypoint progression:
```javascript
// index.js:2510
const racesData = await fetch("/data/races.json").then(r => r.json());
```

Cross-references:
- `data/missions.json` - 17 story missions.
- `data/races.json` - 23 checkpoint races.
- `data/sigils.json` - 54 world collectibles.
