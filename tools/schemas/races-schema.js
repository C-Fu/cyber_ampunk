// zod schema for data/races.json (23 checkpoint races).
const { z } = require('zod');
const { npcId } = require('./missions-schema.js');

// Same waypoint union as missions: plain tuples + object waypoints (at/deck).
const waypoint = z.union([
  z.tuple([z.number(), z.number()]),
  z.object({ at: z.tuple([z.number(), z.number()]) }).catchall(z.union([z.string(), z.boolean()])),
]);

const race = z.object({
  icon: z.string(),
  from: npcId,
  race: z.boolean(), // marker flag, true on all 23 captured races
  id: z.string(),
  name: z.string(),
  tier: z.number().int().min(1).max(3),
  brief: z.string(),
  start: z.tuple([z.number(), z.number()]),
  route: z.array(waypoint),
  rules: z.object({
    pace: z.number().optional(),
    slack: z.number().optional(),
  }).strict(),
});

const racesSchema = z.array(race);

module.exports = { racesSchema, race };
