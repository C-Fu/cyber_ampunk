// zod schema for the game's city-kit format (captures/live/models/game/city/kit.json).
// Single source of truth per D-01 — schemas/kit.schema.json is emitted from this.
const { z } = require('zod');

// kit.json is 1-space indented; round-trip must use JSON.stringify(obj, null, 1).
const hullBox = z.tuple([
  z.number(), z.number(), z.number(),
  z.number(), z.number(), z.number(),
]);

const lods = z.array(
  z.object({
    node: z.string(),
    tris: z.number().int().positive(),
  })
);

const paletteEntry = z.object({
  name: z.string(),
  color: z.tuple([z.number(), z.number(), z.number()]),
  alpha: z.number(),
  emissive: z.tuple([z.number(), z.number(), z.number()]),
  roughness: z.number(),
  metalness: z.number(),
  texture: z.union([z.literal(0), z.literal(1)]),
  kind: z.number().int().min(0).max(5),
});

// buildings/towers carry hull collider boxes; props/signs do not (verified against
// the captured kit.json: every buildings/towers entry has hull, no props/signs entry does).
const hulled = z.object({
  name: z.string(),
  source: z.string(),
  width: z.number(),
  depth: z.number(),
  height: z.number(),
  hull: z.array(hullBox),
  lods,
});

const unhulled = z.object({
  name: z.string(),
  source: z.string(),
  width: z.number(),
  depth: z.number(),
  height: z.number(),
  lods,
});

const sign = unhulled.extend({
  mount: z.number(),
  style: z.enum(['blade', 'flat']),
  glow: z.tuple([z.number(), z.number(), z.number()]),
});

const kitSchema = z.object({
  version: z.number(),
  palette: z.array(paletteEntry),
  buildings: z.array(hulled),
  towers: z.array(hulled),
  props: z.array(unhulled),
  signs: z.array(sign),
});

module.exports = { kitSchema, paletteEntry, hulled, unhulled, sign, lods, hullBox };
