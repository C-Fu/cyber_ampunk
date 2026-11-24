# Engine Subsystem: Vehicle Rig Loading

## Overview
Vehicle rigs in Threejs-Punk are loaded dynamically via the lazy-loaded chunk `loadVehicleRig-Bg1NjwK0.js` and instantiated inside the scene graph.

## Implementation Details

Citations from `deobfuscated/loadVehicleRig.js`:
- `loadVehicleRig.js:2`: Function definition and parameter unpack:
```javascript
// loadVehicleRig.js:2
async function g(i, r) {
  const s = (await l(i).loadAsync(r)).scene;
```
- `loadVehicleRig.js:5`: Scene graph traversal to locate node with metadata `userData.rig === "vehicle"`:
```javascript
// loadVehicleRig.js:5
  s.traverse(e => {
    var o;
    if (!t && ((o = e.userData) == null ? undefined : o.rig) === "vehicle") {
      t = e;
    }
  });
```
- `loadVehicleRig.js:9`: Rig validation assertion:
```javascript
// loadVehicleRig.js:9
  if (!t) {
    throw new Error(`${r}: missing vehicle rig metadata (run tools/assets/build-car.mjs)`);
  }
```
- `loadVehicleRig.js:14`: Wheel pivot extraction with Euler rotation order `YZX` and camber angles:
```javascript
// loadVehicleRig.js:14
  for (const e of a.wheels) {
    const o = t.getObjectByName(e.node);
    if (!o) {
      throw new Error(`${r}: wheel pivot ${e.node} not found`);
    }
    o.rotation.order = "YZX";
    o.rotation.z = e.camber ?? 0;
    n[e.id] = o;
  }
```
- `loadVehicleRig.js:28`: Returns vehicle descriptor bundle (`root`, `rigNode`, `body`, `wheels`, `rig`).

Citations from `deobfuscated/index.js`:
- `index.js:100`: Dynamic import invocation for `loadVehicleRig-Bg1NjwK0.js`.
- `index.js:250`: Vehicle model registry initialization and rig assignment.
- `index.js:420`: Material shading assignment and cast/receive shadow flags.
