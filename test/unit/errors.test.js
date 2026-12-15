const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  AppError,
  asyncHandler,
  notFoundHandler,
  createErrorHandler
} = require('../../server/middleware/errors');

function fakeLogger() {
  const calls = [];
  const record = (level) => (msg, meta) => calls.push({ level, msg, meta });
  return {
    calls,
    error: record('error'),
    warn: record('warn'),
    info: record('info'),
    debug: record('debug')
  };
}

function runErrorHandler(err, { headersSent = false } = {}) {
  const logger = fakeLogger();
  const handler = createErrorHandler(logger);
  const req = { requestId: 'req-1', method: 'POST', originalUrl: '/api/test' };
  const res = {
    headersSent,
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
  let nextArg;
  let nextCalled = false;
  handler(err, req, res, (arg) => {
    nextCalled = true;
    nextArg = arg;
  });
  return { logger, req, res, nextCalled, nextArg };
}

test('AppError carries status, code, message and details', () => {
  const err = new AppError(409, 'conflict', 'Already exists', [{ path: 'title' }]);
  assert.ok(err instanceof Error);
  assert.equal(err.status, 409);
  assert.equal(err.code, 'conflict');
  assert.equal(err.message, 'Already exists');
  assert.deepEqual(err.details, [{ path: 'title' }]);
});

test('asyncHandler forwards rejected promises to next', async () => {
  const boom = new Error('boom');
  const handler = asyncHandler(async () => {
    throw boom;
  });
  const received = await new Promise((resolve) => handler({}, {}, resolve));
  assert.equal(received, boom);
});

test('asyncHandler lets successful handlers resolve without calling next', async () => {
  let nextCalled = false;
  const handler = asyncHandler(async (req, res) => {
    res.done = true;
  });
  await handler({}, {}, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
});

test('notFoundHandler forwards a 404 AppError', () => {
  let received;
  notFoundHandler({}, {}, (err) => {
    received = err;
  });
  assert.equal(received.status, 404);
  assert.equal(received.code, 'not_found');
  assert.equal(received.message, 'Route not found');
});

test('unknown errors become a generic 500 without leaking details', () => {
  const secret = new Error('connection string mongodb://user:pass@host failed');
  const { res, logger } = runErrorHandler(secret);

  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.body, { error: 'Internal server error', code: 'internal_error' });
  assert.ok(!JSON.stringify(res.body).includes('mongodb'));
  assert.equal(res.body.stack, undefined);

  assert.equal(logger.calls.length, 1);
  assert.equal(logger.calls[0].level, 'error');
  assert.equal(logger.calls[0].meta.err, secret);
  assert.equal(logger.calls[0].meta.requestId, 'req-1');
  assert.equal(logger.calls[0].meta.path, '/api/test');
});

test('AppError keeps its status, code, message and details', () => {
  const err = new AppError(400, 'validation_error', 'bad input', [{ path: 'x', message: 'required' }]);
  const { res, logger } = runErrorHandler(err);

  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.body, {
    error: 'bad input',
    code: 'validation_error',
    details: [{ path: 'x', message: 'required' }]
  });
  assert.equal(logger.calls[0].level, 'warn');
  assert.equal(logger.calls[0].meta.code, 'validation_error');
});

test('AppError with a 5xx status keeps its safe message but is logged as an error', () => {
  const err = new AppError(503, 'db_unavailable', 'Database is not available');
  const { res, logger } = runErrorHandler(err);

  assert.equal(res.statusCode, 503);
  assert.deepEqual(res.body, { error: 'Database is not available', code: 'db_unavailable' });
  assert.equal(logger.calls[0].level, 'error');
});

test('body-parser invalid JSON becomes 400 invalid_json', () => {
  const err = new SyntaxError('Unexpected token } in JSON at position 5');
  err.status = 400;
  err.type = 'entity.parse.failed';
  const { res } = runErrorHandler(err);

  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.body, { error: 'Invalid JSON body', code: 'invalid_json' });
});

test('body-parser payload too large becomes 413 payload_too_large', () => {
  const err = new Error('request entity too large');
  err.status = 413;
  err.type = 'entity.too.large';
  const { res } = runErrorHandler(err);

  assert.equal(res.statusCode, 413);
  assert.deepEqual(res.body, { error: 'Request body is too large', code: 'payload_too_large' });
});

test('unknown 4xx errors keep their status as bad_request', () => {
  const err = new Error('malformed');
  err.status = 418;
  const { res } = runErrorHandler(err);

  assert.equal(res.statusCode, 418);
  assert.deepEqual(res.body, { error: 'malformed', code: 'bad_request' });
});

test('errors after headers were sent are passed to the default handler', () => {
  const err = new Error('late');
  const { res, nextCalled, nextArg } = runErrorHandler(err, { headersSent: true });

  assert.equal(nextCalled, true);
  assert.equal(nextArg, err);
  assert.equal(res.statusCode, null);
});

test('empty details are omitted from the response body', () => {
  const err = new AppError(401, 'invalid_code', 'Неверный код доступа');
  const { res } = runErrorHandler(err);
  assert.deepEqual(res.body, { error: 'Неверный код доступа', code: 'invalid_code' });
  assert.equal('details' in res.body, false);
});
