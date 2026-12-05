// zod schema for the game's map.json format (captures/live/maps/metro/map.json).
// Single source of truth per D-01 — schemas/map.schema.json is emitted from this.
// Flat placement arrays encode N entities at a fixed stride; strides are enforced
// here (consumers in deobfuscated/index.js decode them positionally).
const { z } = require('zod');

const bounds = z.object({
  minX: z.number(),
  maxX: z.number(),
  minZ: z.number(),
  maxZ: z.number(),
});

const flatFloats = (stride) =>
  z.array(z.number()).refine((a) => a.length % stride === 0, {
    message: `flat array length must be divisible by stride ${stride}`,
    path: [],
  });

const roadType = z.enum(['street', 'avenue', 'boulevard', 'runway']);

const road = z.object({
  points: z.array(z.tuple([z.number(), z.number()])),
  width: z.number(),
  type: roadType,
  a: z.number().int(),
  b: z.number().int(),
});

const mapSchema = z.object({
  version: z.number(),
  name: z.string(),
  scale: z.number(),
  image: z.tuple([z.number(), z.number()]),
  bounds,
  texture: z.object({
    url: z.string(),
    bounds,
    size: z.number(),
    roadRange: z.number(),
    landRange: z.number(),
  }),
  minimap: z.object({
    url: z.string(),
    bounds,
  }),
  groundY: z.number(),
  waterY: z.number(),
  spawn: z.object({
    position: z.tuple([z.number(), z.number()]),
    yaw: z.number(),
    road: z.number().int(),
  }),
  downtown: z.tuple([z.number(), z.number()]),
  // nodes: [x, z, w] per node (w = road width/lane weight)
  nodes: z.array(z.tuple([z.number(), z.number(), z.number()])),
  roads: z.array(road),
  // stride 5: [assetIdx, x, z, rotY, scale] (Dd default; y = groundY)
  buildings: flatFloats(5),
  towers: flatFloats(5),
  props: flatFloats(5),
  // stride 6: [assetIdx, x, yOff, z, rotY, scale] - the engine's `Dd` stride-6 layout (D-11):
  // z is at index 3, rotY (radians) at 4, scale at 5, and y = groundY + yOff (index 2).
  // Read from the instancer itself (bundle `Dd`, "const m=c===6?2:-1,A=c===6?3:2,g=A+1,b=A+2"):
  // t[U*c+g] (+4) is passed to setFromAxisAngle and t[U*c+b] (+5) multiplies width/depth/height.
  // (An earlier comment had the last two swapped; that was wrong - ORCH-01.)
  signs: flatFloats(6),
  landmarks: z.object({
    assets: z.array(z.string()),
    placements: flatFloats(6),
  }),
  // stride 4: [x, z, rotY, glowFlag] (MX repacks to stride-5; glowFlag -> seedOf 1/0)
  lamps: flatFloats(4),
  // stride 7: [x0,y0,z0, x1,y1,z1, sag] (y is a yOff; glow is row-index-derived)
  wires: flatFloats(7),
  // stride 7: [shape 0=square|1=portrait, x, yOff, z, rotY, width, height]
  screens: flatFloats(7),
  // stride 7: [x, z, yaw, width, depth, height, seed]
  fillers: flatFloats(7),
  highways: z.array(
    z.object({
      name: z.string(),
      width: z.number(),
      points: z.array(z.tuple([z.number(), z.number(), z.number()])),
    })
  ),
  bridges: z.array(
    z.object({
      width: z.number(),
      points: z.array(z.tuple([z.number(), z.number()])),
    })
  ),
  seawalls: z.array(z.array(z.tuple([z.number(), z.number()]))),
  // guardrail runs: [run, start, count] integer triples
  guardrails: z.array(z.tuple([z.number().int(), z.number().int(), z.number().int()])),
});

module.exports = { mapSchema, flatFloats, bounds, roadType, road };
