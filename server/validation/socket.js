const { z } = require('zod');

// Max correct chars accepted from one client in a single batch.
// The client flushes every ~180 ms, so 500 is far above normal usage.
const MAX_CHARS_PER_BATCH = 500;

const typeEventSchema = z.object({
  userId: z.string().trim().min(1, 'userId is required').max(64, 'userId is too long (max 64)'),
  alias: z.string().trim().max(64, 'alias is too long (max 64)').optional().default(''),
  chars: z
    .number({ invalid_type_error: 'chars must be a number' })
    .int('chars must be an integer')
    .min(1, 'chars must be at least 1')
    .max(MAX_CHARS_PER_BATCH, `chars must be at most ${MAX_CHARS_PER_BATCH}`),
  cpm: z
    .number({ invalid_type_error: 'cpm must be a number' })
    .min(0, 'cpm must be between 0 and 2000')
    .max(2000, 'cpm must be between 0 and 2000')
    .optional()
    .default(0),
  accuracy: z
    .number({ invalid_type_error: 'accuracy must be a number' })
    .min(0, 'accuracy must be between 0 and 100')
    .max(100, 'accuracy must be between 0 and 100')
    .optional()
    .default(0),
  // Current combo streak — used for boss damage calculation.
  streak: z
    .number({ invalid_type_error: 'streak must be a number' })
    .int('streak must be an integer')
    .min(0, 'streak must be between 0 and 100000')
    .max(100000, 'streak must be between 0 and 100000')
    .optional()
    .default(0)
});

function parseTypeEvent(payload) {
  return typeEventSchema.safeParse(payload);
}

module.exports = { typeEventSchema, parseTypeEvent, MAX_CHARS_PER_BATCH };
