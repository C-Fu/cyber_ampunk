// zod schema for captures/live/audio/voice/manifest.json.
// Keys are FNV-1a hashes of "npcId|lineText"; values carry duration + voice file stem.
const { z } = require('zod');

const voiceLine = z.object({
  dur: z.number(),
  v: z.string(),
});

const voiceManifestSchema = z.object({
  lines: z.record(z.string(), voiceLine),
});

module.exports = { voiceManifestSchema, voiceLine };
