const { test } = require('node:test');
const assert = require('node:assert/strict');

const {
  userLoginSchema,
  adminLoginSchema,
  roundFinishSchema,
  textSchema,
  resultSchema,
  historyQuerySchema,
  validateBody,
  validateQuery
} = require('../../server/validation/http');
const { typeEventSchema } = require('../../server/validation/socket');

function firstIssue(result) {
  assert.equal(result.success, false, 'expected validation to fail');
  return result.error.issues[0];
}

function issueMessages(result) {
  assert.equal(result.success, false, 'expected validation to fail');
  return result.error.issues.map((i) => i.message);
}

// ---------------- userLoginSchema ----------------

test('userLoginSchema trims alias and code and strips unknown keys', () => {
  const result = userLoginSchema.parse({ alias: '  Ann  ', code: ' 1234 ', extra: 'x' });
  assert.deepEqual(result, { alias: 'Ann', code: '1234' });
});

test('userLoginSchema keeps legacy error messages', () => {
  assert.deepEqual(
    issueMessages(userLoginSchema.safeParse({ alias: 'Ann' })),
    ['alias and code are required']
  );
  assert.deepEqual(
    issueMessages(userLoginSchema.safeParse({ alias: '   ', code: '  ' })),
    ['alias and code are required', 'alias and code are required']
  );
  assert.deepEqual(
    issueMessages(userLoginSchema.safeParse({ alias: 'x'.repeat(25), code: '1234' })),
    ['alias is too long (max 24)']
  );
  assert.deepEqual(
    issueMessages(userLoginSchema.safeParse({ alias: 42, code: '1234' })),
    ['alias and code are required']
  );
  assert.equal(userLoginSchema.safeParse({ alias: 'x'.repeat(24), code: '1234' }).success, true);
  assert.equal(userLoginSchema.safeParse({ alias: 'Ann', code: 'x'.repeat(129) }).success, false);
});

// ---------------- adminLoginSchema ----------------

test('adminLoginSchema defaults a missing password to an empty string', () => {
  assert.deepEqual(adminLoginSchema.parse({}), { password: '' });
  assert.deepEqual(adminLoginSchema.parse({ password: null }), { password: '' });
  assert.deepEqual(adminLoginSchema.parse({ password: 'secret' }), { password: 'secret' });
});

test('adminLoginSchema rejects non-string and too long passwords', () => {
  assert.equal(adminLoginSchema.safeParse({ password: 123 }).success, false);
  assert.equal(adminLoginSchema.safeParse({ password: 'x'.repeat(201) }).success, false);
  assert.equal(adminLoginSchema.safeParse({ password: 'x'.repeat(200) }).success, true);
});

// ---------------- roundFinishSchema ----------------

test('roundFinishSchema trims the label, requires it and limits length', () => {
  assert.deepEqual(roundFinishSchema.parse({ label: '  2Б, урок 3  ' }), { label: '2Б, урок 3' });

  assert.deepEqual(issueMessages(roundFinishSchema.safeParse({})), ['label (session name) is required']);
  assert.deepEqual(issueMessages(roundFinishSchema.safeParse({ label: '   ' })), [
    'label (session name) is required'
  ]);
  assert.deepEqual(issueMessages(roundFinishSchema.safeParse({ label: 'x'.repeat(61) })), [
    'label is too long (max 60)'
  ]);

  assert.equal(roundFinishSchema.safeParse({ label: 'x'.repeat(60) }).success, true);
});

test('roundFinishSchema allows discarding a round with save:false and no label', () => {
  assert.deepEqual(roundFinishSchema.parse({ save: false }), { save: false });
  assert.deepEqual(roundFinishSchema.parse({ save: false, label: '  Ignored  ' }), {
    label: 'Ignored',
    save: false
  });
  assert.equal(roundFinishSchema.safeParse({ save: true }).success, false);
  assert.equal(roundFinishSchema.safeParse({ save: true, label: 'Lesson' }).success, true);
  assert.equal(roundFinishSchema.safeParse({ save: 'false' }).success, false);
  assert.equal(roundFinishSchema.safeParse({ save: false, label: 'x'.repeat(61) }).success, false);
});

// ---------------- textSchema ----------------

test('textSchema applies defaults for lang and level', () => {
  const parsed = textSchema.parse({ title: ' Title ', content: ' Hello ', extra: true });
  assert.deepEqual(parsed, { title: 'Title', content: 'Hello', lang: 'ru', level: 'easy' });
});

test('textSchema keeps legacy messages for invalid fields', () => {
  assert.deepEqual(issueMessages(textSchema.safeParse({ content: 'x' })), ['title is required']);
  assert.deepEqual(issueMessages(textSchema.safeParse({ title: 'x' })), ['content is required']);
  assert.deepEqual(issueMessages(textSchema.safeParse({ title: 'x', content: 'y', lang: 'de' })), [
    'lang must be ru or en'
  ]);
  assert.deepEqual(issueMessages(textSchema.safeParse({ title: 'x', content: 'y', level: 'expert' })), [
    'level must be easy, medium or hard'
  ]);
});

test('textSchema enforces length limits', () => {
  assert.deepEqual(issueMessages(textSchema.safeParse({ title: 'x'.repeat(81), content: 'y' })), [
    'title is too long (max 80)'
  ]);
  assert.deepEqual(issueMessages(textSchema.safeParse({ title: 'x', content: 'y'.repeat(20001) })), [
    'content is too long (max 20000)'
  ]);

  const longButValid = textSchema.safeParse({
    title: 'x'.repeat(80),
    content: 'y'.repeat(20000)
  });
  assert.equal(longButValid.success, true);
});

test('textSchema rejects unknown lang/level types', () => {
  assert.equal(textSchema.safeParse({ title: 'x', content: 'y', lang: 5 }).success, false);
  assert.equal(textSchema.safeParse({ title: 'x', content: 'y', level: ['easy'] }).success, false);
});

// ---------------- resultSchema / historyQuerySchema ----------------

test('resultSchema requires userId and fills numeric defaults', () => {
  assert.deepEqual(issueMessages(resultSchema.safeParse({})), ['userId is required']);

  const parsed = resultSchema.parse({ userId: ' u1 ' });
  assert.deepEqual(parsed, {
    userId: 'u1',
    textId: '',
    cpm: 0,
    accuracy: 0,
    typedChars: 0,
    errors: 0,
    duration: 0,
    maxCombo: 0,
    completed: false
  });
});

test('resultSchema coerces numeric strings and enforces bounds', () => {
  const parsed = resultSchema.parse({
    userId: 'u1',
    textId: 't1',
    cpm: '123.5',
    accuracy: '98',
    typedChars: '40',
    errors: '2',
    duration: '15',
    maxCombo: '7',
    completed: true
  });
  assert.equal(parsed.cpm, 123.5);
  assert.equal(parsed.accuracy, 98);
  assert.equal(parsed.typedChars, 40);
  assert.equal(parsed.errors, 2);
  assert.equal(parsed.duration, 15);
  assert.equal(parsed.maxCombo, 7);
  assert.equal(parsed.completed, true);

  assert.equal(resultSchema.safeParse({ userId: 'u1', cpm: -1 }).success, false);
  assert.equal(resultSchema.safeParse({ userId: 'u1', cpm: 3001 }).success, false);
  assert.equal(resultSchema.safeParse({ userId: 'u1', accuracy: 101 }).success, false);
  assert.equal(resultSchema.safeParse({ userId: 'u1', typedChars: 1.5 }).success, false);
  assert.equal(resultSchema.safeParse({ userId: 'u1', typedChars: 100001 }).success, false);
  assert.equal(resultSchema.safeParse({ userId: 'u1', cpm: 'fast' }).success, false);
  assert.equal(resultSchema.safeParse({ userId: 'u1', duration: 86401 }).success, false);
});

test('resultSchema validates maxCombo and completed', () => {
  assert.equal(resultSchema.safeParse({ userId: 'u1', maxCombo: 25 }).success, true);
  assert.equal(resultSchema.safeParse({ userId: 'u1', maxCombo: 0 }).success, true);
  assert.equal(resultSchema.safeParse({ userId: 'u1', maxCombo: 100000 }).success, true);
  assert.equal(resultSchema.safeParse({ userId: 'u1', maxCombo: 100001 }).success, false);
  assert.equal(resultSchema.safeParse({ userId: 'u1', maxCombo: -1 }).success, false);
  assert.equal(resultSchema.safeParse({ userId: 'u1', maxCombo: 1.5 }).success, false);
  assert.equal(resultSchema.safeParse({ userId: 'u1', maxCombo: 'many' }).success, false);

  assert.equal(resultSchema.safeParse({ userId: 'u1', completed: 'yes' }).success, false);
  assert.equal(resultSchema.safeParse({ userId: 'u1', completed: 1 }).success, false);
  assert.equal(resultSchema.parse({ userId: 'u1', completed: true }).completed, true);
  assert.equal(resultSchema.parse({ userId: 'u1' }).completed, false);
});

test('historyQuerySchema parses limit and before, ignoring unknown keys', () => {
  assert.deepEqual(historyQuerySchema.parse({}), {});
  assert.deepEqual(historyQuerySchema.parse({ limit: '10' }), { limit: 10 });
  assert.deepEqual(historyQuerySchema.parse({ limit: 25, userId: 'x' }), { limit: 25 });
  assert.equal(historyQuerySchema.safeParse({ limit: 1 }).success, true);
  assert.equal(historyQuerySchema.safeParse({ limit: 100 }).success, true);
  assert.equal(historyQuerySchema.safeParse({ limit: 0 }).success, false);
  assert.equal(historyQuerySchema.safeParse({ limit: 101 }).success, false);
  assert.equal(historyQuerySchema.safeParse({ limit: 2.5 }).success, false);
  assert.equal(historyQuerySchema.safeParse({ limit: 'abc' }).success, false);

  assert.equal(historyQuerySchema.parse({}).before, undefined);
  const withDate = historyQuerySchema.parse({ before: '2026-01-02T03:04:05.000Z' });
  assert.equal(withDate.before, '2026-01-02T03:04:05.000Z');
  assert.equal(historyQuerySchema.safeParse({ before: 'not-a-date' }).success, false);
  assert.equal(historyQuerySchema.safeParse({ before: '' }).success, true);
});

// ---------------- validate middleware ----------------

function fakeRes() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
}

test('validateBody replaces req.body with parsed data', () => {
  const middleware = validateBody(userLoginSchema);
  const req = { body: { alias: ' Ann ', code: ' 1234 ', role: 'admin' } };
  let called = false;
  middleware(req, fakeRes(), (err) => {
    assert.equal(err, undefined);
    called = true;
  });
  assert.equal(called, true);
  assert.deepEqual(req.body, { alias: 'Ann', code: '1234' });
});

test('validateBody forwards an AppError with details on failure', () => {
  const middleware = validateBody(userLoginSchema);
  const req = { body: { alias: 'x'.repeat(25), code: '1234' } };
  let received;
  middleware(req, fakeRes(), (err) => {
    received = err;
  });
  assert.ok(received);
  assert.equal(received.status, 400);
  assert.equal(received.code, 'validation_error');
  assert.equal(received.message, 'alias is too long (max 24)');
  assert.deepEqual(received.details, [{ path: 'alias', message: 'alias is too long (max 24)' }]);
});

test('validateQuery stores parsed data on req.validatedQuery', () => {
  const middleware = validateQuery(historyQuerySchema);
  const req = { query: { limit: '10' } };
  let called = false;
  middleware(req, fakeRes(), () => {
    called = true;
  });
  assert.equal(called, true);
  assert.deepEqual(req.validatedQuery, { limit: 10 });
});

// ---------------- socket typeEventSchema ----------------

test('typeEventSchema accepts a valid payload, strips unknown fields and applies defaults', () => {
  const full = typeEventSchema.parse({
    userId: ' u1 ',
    alias: ' Ann ',
    chars: 12,
    cpm: 123.6,
    accuracy: 98.2,
    injected: 'ignored'
  });
  assert.deepEqual(full, { userId: 'u1', alias: 'Ann', chars: 12, cpm: 123.6, accuracy: 98.2, streak: 0 });

  const withStreak = typeEventSchema.parse({ userId: 'u1', chars: 2, streak: 7.5 });
  assert.equal(withStreak.streak, 7.5);

  const minimal = typeEventSchema.parse({ userId: 'u1', chars: 1 });
  assert.deepEqual(minimal, { userId: 'u1', alias: '', chars: 1, cpm: 0, accuracy: 0, streak: 0 });
});

test('typeEventSchema rejects oversized, malformed and out-of-range payloads', () => {
  assert.equal(typeEventSchema.safeParse(null).success, false);
  assert.equal(typeEventSchema.safeParse('type').success, false);
  assert.equal(typeEventSchema.safeParse({ userId: 'u1', chars: 999999 }).success, false);
  assert.equal(typeEventSchema.safeParse({ userId: 'u1', chars: 51 }).success, false);
  assert.equal(typeEventSchema.safeParse({ userId: 'u1', chars: 0 }).success, false);
  assert.equal(typeEventSchema.safeParse({ userId: 'u1', chars: -5 }).success, false);
  assert.equal(typeEventSchema.safeParse({ userId: 'u1', chars: 1.5 }).success, false);
  assert.equal(typeEventSchema.safeParse({ userId: 'u1', chars: '7' }).success, false);
  assert.equal(typeEventSchema.safeParse({ userId: '', chars: 7 }).success, false);
  assert.equal(typeEventSchema.safeParse({ userId: 'u1', alias: 'x'.repeat(65), chars: 7 }).success, false);
  assert.equal(typeEventSchema.safeParse({ userId: 'u1', chars: 7, cpm: 2001 }).success, false);
  assert.equal(typeEventSchema.safeParse({ userId: 'u1', chars: 7, cpm: -1 }).success, false);
  assert.equal(typeEventSchema.safeParse({ userId: 'u1', chars: 7, accuracy: 101 }).success, false);
  assert.equal(typeEventSchema.safeParse({ userId: 'u1', chars: 7, accuracy: -0.1 }).success, false);
  assert.equal(typeEventSchema.safeParse({ userId: 'u1', chars: 7, cpm: '100' }).success, false);
});

test('typeEventSchema accepts boundary values', () => {
  assert.equal(typeEventSchema.safeParse({ userId: 'u1', chars: 50 }).success, true);
  assert.equal(typeEventSchema.safeParse({ userId: 'u1', chars: 1, cpm: 2000, accuracy: 100 }).success, true);
  assert.equal(typeEventSchema.safeParse({ userId: 'u1', chars: 1, cpm: 0, accuracy: 0 }).success, true);
  assert.equal(
    typeEventSchema.safeParse({ userId: 'x'.repeat(64), alias: 'y'.repeat(64), chars: 1 }).success,
    true
  );
  assert.equal(firstIssue(typeEventSchema.safeParse({ userId: 'u1', chars: 51 })).message, 'chars must be at most 50');
  assert.equal(typeEventSchema.safeParse({ userId: 'u1', chars: 1, streak: 100000 }).success, true);
  assert.equal(typeEventSchema.safeParse({ userId: 'u1', chars: 1, streak: 100001 }).success, false);
  assert.equal(typeEventSchema.safeParse({ userId: 'u1', chars: 1, streak: -1 }).success, false);
  assert.equal(typeEventSchema.safeParse({ userId: 'u1', chars: 1, streak: '5' }).success, false);
});
