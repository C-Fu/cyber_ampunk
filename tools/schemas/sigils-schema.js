// zod schema for data/sigils.json (54 collectible sigils).
const { z } = require('zod');

const sigil = z.object({
  id: z.string(),
  icon: z.string(),
  name: z.string(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'expected #rrggbb hex color'),
  lore: z.string(),
  anchor: z.tuple([z.number(), z.number()]),
});

const sigilsSchema = z.array(sigil);

module.exports = { sigilsSchema, sigil };
