const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createRequestLogger } = require('../../server/middleware/requestLogger');

function makeLogger() {
  const calls = [];
  const record = (level) => (msg, meta) => calls.push({ level, msg, meta });
  const base = {
    calls,
    error: record('error'),
    warn: record('warn'),
    info: record('info'),
    debug: record('debug'),
    child(extra) {
      return { ...base, bindings: extra };
    }
  };
  return base;
}

function makeReqRes({ path = '/api/texts', method = 'GET', url, statusCode = 200, headers = {} } = {}) {
  const req = { path, method, originalUrl: url || path, headers };
  const res = new EventEmitter();
  res.statusCode = statusCode;
  res.headers = {};
  res.setHeader = (name, value) => {
    res.headers[name] = value;
  };
  return { req, res };
}

test('non-API requests are skipped: no requestId and no log entry', () => {
  const log = makeLogger();
  const middleware = createRequestLogger(log);
  const { req, res } = makeReqRes({ path: '/user/index.html' });

  let called = false;
  middleware(req, res, () => {
    called = true;
  });
  res.emit('finish');

  assert.equal(called, true);
  assert.equal(req.requestId, undefined);
  assert.equal(log.calls.length, 0);
  assert.deepEqual(res.headers, {});
});

test('API requests get a requestId, an X-Request-Id header and one info log on finish', () => {
  const log = makeLogger();
  const middleware = createRequestLogger(log);
  const { req, res } = makeReqRes({ path: '/api/texts', method: 'GET', statusCode: 200 });

  middleware(req, res, () => {});
  assert.equal(typeof req.requestId, 'string');
  assert.ok(req.requestId.length >= 16);
  assert.equal(res.headers['X-Request-Id'], req.requestId);
  assert.equal(req.log.bindings.requestId, req.requestId);
  assert.equal(log.calls.length, 0, 'must log only after the response finished');

  res.emit('finish');
  assert.equal(log.calls.length, 1);
  const call = log.calls[0];
  assert.equal(call.level, 'info');
  assert.equal(call.msg, 'request');
  assert.equal(call.meta.requestId, req.requestId);
  assert.equal(call.meta.method, 'GET');
  assert.equal(call.meta.path, '/api/texts');
  assert.equal(call.meta.status, 200);
  assert.equal(typeof call.meta.ms, 'number');
  assert.ok(call.meta.ms >= 0);
});

test('incoming X-Request-Id is reused when valid and ignored when too long', () => {
  const log = makeLogger();
  const middleware = createRequestLogger(log);

  const valid = makeReqRes({ headers: { 'x-request-id': 'client-id-123' } });
  middleware(valid.req, valid.res, () => {});
  assert.equal(valid.req.requestId, 'client-id-123');

  const tooLong = makeReqRes({ headers: { 'x-request-id': 'x'.repeat(101) } });
  middleware(tooLong.req, tooLong.res, () => {});
  assert.notEqual(tooLong.req.requestId, 'x'.repeat(101));
  assert.equal(tooLong.req.requestId.length, 36);
});

test('log level depends on status code: 4xx → warn, 5xx → error', () => {
  const log = makeLogger();
  const middleware = createRequestLogger(log);

  const clientError = makeReqRes({ statusCode: 404 });
  middleware(clientError.req, clientError.res, () => {});
  clientError.res.emit('finish');

  const serverError = makeReqRes({ statusCode: 500 });
  middleware(serverError.req, serverError.res, () => {});
  serverError.res.emit('finish');

  assert.deepEqual(
    log.calls.map((c) => c.level),
    ['warn', 'error']
  );
});

test('each request receives a unique requestId', () => {
  const log = makeLogger();
  const middleware = createRequestLogger(log);
  const ids = new Set();
  for (let i = 0; i < 20; i += 1) {
    const { req, res } = makeReqRes();
    middleware(req, res, () => {});
    ids.add(req.requestId);
  }
  assert.equal(ids.size, 20);
});
