// zod schema for data/missions.json (17 story missions). Data-driven from the
// captured originals; bundle cross-check documented as practice, not a gate.
const { z } = require('zod');

const npcId = z.enum(['pops', 'lux', 'fuse', 'rio', 'nyx']);

// Rule keys observed across all 17 captured missions (subsets per mission):
const missionRules = z.object({
  pace: z.number().optional(),
  slack: z.number().optional(),
  drift: z.number().optional(),
  time: z.number().optional(),
  zone: z.union([z.number(), z.string()]).optional(),
  damage: z.number().optional(),
  crashes: z.number().optional(),
  minSpeed: z.number().optional(),
  topSpeed: z.number().optional(),
  noNitro: z.boolean().optional(),
  smash: z.number().optional(),
  chain: z.number().optional(),
}).strict();

// Waypoints are plain [x,z] tuples; some carry extra fields (deck / raw / stop)
// observed in the captured data — kept as catch-all objects so modded missions
// can use them without schema churn.
const waypoint = z.union([
  z.tuple([z.number(), z.number()]),
  z.object({ at: z.tuple([z.number(), z.number()]) }).catchall(z.union([z.string(), z.boolean()])),
]);

const mission = z.object({
  id: z.string(),
  name: z.string(),
  icon: z.string(),
  tier: z.number().int().min(1).max(3),
  from: npcId,
  brief: z.string(),
  text: z.string(),
  start: z.tuple([z.number(), z.number()]),
  route: z.array(waypoint),
  rules: missionRules,
});

const missionsSchema = z.array(mission);

module.exports = { missionsSchema, mission, missionRules, npcId };
