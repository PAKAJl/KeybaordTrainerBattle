const { z } = require('zod');
const { AppError } = require('../middleware/errors');

const LANGS = ['ru', 'en'];
const LEVELS = ['easy', 'medium', 'hard'];

function trimmedString({ requiredMessage, maxMessage, min = 1, max }) {
  return z.preprocess(
    (value) => (typeof value === 'string' ? value.trim() : value),
    z
      .string({
        required_error: requiredMessage,
        invalid_type_error: requiredMessage || 'Expected a string'
      })
      .min(min, requiredMessage)
      .max(max, maxMessage)
  );
}

function numberField({ max, message, integer = false }) {
  const base = integer ? z.number({ invalid_type_error: message }).int(message) : z.number({ invalid_type_error: message });
  return z.preprocess((value) => {
    if (value === undefined || value === null || value === '') return 0;
    if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
      return Number(value);
    }
    return value;
  }, base.min(0, message).max(max, message).finite());
}

// ---------------- HTTP request schemas ----------------

const userLoginSchema = z.object({
  alias: trimmedString({
    min: 1,
    max: 24,
    requiredMessage: 'alias and code are required',
    maxMessage: 'alias is too long (max 24)'
  }),
  code: trimmedString({
    min: 1,
    max: 128,
    requiredMessage: 'alias and code are required',
    maxMessage: 'code is too long (max 128)'
  })
});

const adminLoginSchema = z.object({
  password: z.preprocess(
    (value) => (value === undefined || value === null ? '' : value),
    z.string({ invalid_type_error: 'password must be a string' }).max(200, 'password is too long (max 200)')
  )
});

const roundFinishSchema = z.object({
  label: trimmedString({
    min: 1,
    max: 60,
    requiredMessage: 'label (session name) is required',
    maxMessage: 'label is too long (max 60)'
  })
});

function optionalNumberLike(value) {
  if (value === undefined || value === null || value === '') return value;
  if (typeof value === 'string' && Number.isFinite(Number(value))) return Number(value);
  return value;
}

const bossConfigSchema = z.object({
  name: trimmedString({
    min: 1,
    max: 40,
    requiredMessage: 'Укажите имя босса',
    maxMessage: 'Имя босса слишком длинное (макс. 40)'
  }),
  image: trimmedString({
    min: 1,
    max: 200,
    requiredMessage: 'Выберите картинку босса из списка',
    maxMessage: 'Выберите картинку босса из списка'
  }),
  maxHp: z.preprocess(
    optionalNumberLike,
    z
      .number({ invalid_type_error: 'Здоровье босса должно быть больше 0' })
      .finite('Здоровье босса должно быть больше 0')
      .positive('Здоровье босса должно быть больше 0')
      .max(100000000, 'Слишком большое здоровье босса')
  ),
  regen: z
    .preprocess(
      optionalNumberLike,
      z
        .number({ invalid_type_error: 'Регенерация не может быть отрицательной' })
        .finite('Регенерация не может быть отрицательной')
        .min(0, 'Регенерация не может быть отрицательной')
        .max(1000000, 'Слишком большая регенерация')
    )
    .optional()
    .default(0)
});

// POST /api/rounds/start — boss config is optional (no boss => classic session)
const roundStartSchema = z.object({
  boss: bossConfigSchema.optional()
});

const textSchema = z.object({
  title: trimmedString({
    min: 1,
    max: 80,
    requiredMessage: 'title is required',
    maxMessage: 'title is too long (max 80)'
  }),
  content: trimmedString({
    min: 1,
    max: 20000,
    requiredMessage: 'content is required',
    maxMessage: 'content is too long (max 20000)'
  }),
  lang: z
    .enum(LANGS, { errorMap: () => ({ message: 'lang must be ru or en' }) })
    .default('ru'),
  level: z
    .enum(LEVELS, { errorMap: () => ({ message: 'level must be easy, medium or hard' }) })
    .default('easy')
});

const resultSchema = z.object({
  userId: trimmedString({
    min: 1,
    max: 64,
    requiredMessage: 'userId is required',
    maxMessage: 'userId is too long (max 64)'
  }),
  textId: z.preprocess(
    (value) => (value === undefined || value === null ? '' : value),
    z.string({ invalid_type_error: 'textId must be a string' }).trim().max(100, 'textId is too long (max 100)')
  ),
  cpm: numberField({ max: 3000, message: 'cpm must be a number between 0 and 3000' }),
  accuracy: numberField({ max: 100, message: 'accuracy must be a number between 0 and 100' }),
  typedChars: numberField({ max: 100000, integer: true, message: 'typedChars must be a number between 0 and 100000' }),
  errors: numberField({ max: 100000, integer: true, message: 'errors must be a number between 0 and 100000' }),
  duration: numberField({ max: 86400, message: 'duration must be a number between 0 and 86400' }),
  maxCombo: numberField({ max: 100000, integer: true, message: 'maxCombo must be a number between 0 and 100000' }),
  completed: z
    .boolean({ invalid_type_error: 'completed must be a boolean' })
    .optional()
    .default(false)
});

// GET /api/results?limit=&before= — own history pagination
const historyQuerySchema = z.object({
  limit: z.preprocess(
    (value) => {
      if (value === undefined || value === null || value === '') return undefined;
      const n = Number(value);
      return Number.isFinite(n) ? n : value;
    },
    z
      .number({ invalid_type_error: 'limit must be a number' })
      .int('limit must be an integer')
      .min(1, 'limit must be between 1 and 100')
      .max(100, 'limit must be between 1 and 100')
      .optional()
  ),
  before: z.preprocess(
    (value) => (value === undefined || value === null || value === '' ? undefined : value),
    z
      .string({ invalid_type_error: 'before must be a valid date' })
      .refine((s) => !Number.isNaN(Date.parse(s)), 'before must be a valid date')
      .optional()
  )
});

// ---------------- Validation middleware ----------------

function formatIssues(issues) {
  return issues.map((issue) => ({
    path: issue.path.length ? issue.path.join('.') : null,
    message: issue.message
  }));
}

function validate(schema, source) {
  return (req, res, next) => {
    const input = source === 'query' ? req.query : req.body;
    const result = schema.safeParse(input === undefined ? {} : input);
    if (!result.success) {
      const details = formatIssues(result.error.issues);
      const message = [...new Set(details.map((d) => d.message))].join('; ');
      return next(new AppError(400, 'validation_error', message || 'Invalid request', details));
    }
    if (source === 'query') {
      req.validatedQuery = result.data;
    } else {
      req.body = result.data;
    }
    next();
  };
}

const validateBody = (schema) => validate(schema, 'body');
const validateQuery = (schema) => validate(schema, 'query');

module.exports = {
  LANGS,
  LEVELS,
  userLoginSchema,
  adminLoginSchema,
  roundFinishSchema,
  bossConfigSchema,
  roundStartSchema,
  textSchema,
  resultSchema,
  historyQuerySchema,
  validateBody,
  validateQuery,
  formatIssues
};
