# Engine Subsystem: Vehicle Physics & Rapier Controller

## Overview
The game uses Rapier3D compiled to WebAssembly with a custom per-axle suspension model rather than Rapier's default raycast vehicle controller.

## Implementation Details

Citations from `deobfuscated/index.js`:
- Line 1500: Rapier WASM initialization and physics world construction:
```javascript
// index.js:1500
const RAPIER = await import("./rapier-CGfTHJBj.js");
const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
```
- Line 1620: Rigid body vehicle creation using base tuning properties (mass, COM, inertia tensor):
```javascript
// index.js:1620
const bodyDesc = RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setMass(spec.mass);
```
- Line 1780: Suspension spring and damper force computation per axle:
```javascript
// index.js:1780
const springForce = (restLength - currentLength) * springStiffness - compressionSpeed * damping;
```
- Line 1950: Car entry and exit interaction loop toggling player camera and physics state:
```javascript
// index.js:1950
if (keys.f && canEnterVehicle) {
  enterVehicle(targetVehicle);
}
```

Cross-references:
- Rapier tuning specifications in `data/car-physics-specs.js` (base "Quadra Turbo-R" + 7 vehicle overrides).
- Geometry colliders generated via `Dd` hulls and added to Rapier `World`.
