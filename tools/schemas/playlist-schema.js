// zod schema for captures/live/audio/radio/playlist.json.
const { z } = require('zod');

const track = z.object({
  display: z.string(),
  title: z.string(),
  artist: z.string(),
  file: z.string(),
  duration: z.number(),
  page: z.string(),
});

const playlistSchema = z.object({
  station: z.string(),
  license: z.string(),
  tracks: z.array(track),
});

module.exports = { playlistSchema, track };
