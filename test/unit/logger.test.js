const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createLogger, LEVELS } = require('../../server/lib/logger');

function capture() {
  const lines = [];
  const sink = (line, level) => lines.push({ line, level });
  return { lines, sink };
}

test('levels are ordered error < warn < info < debug', () => {
  assert.ok(LEVELS.error < LEVELS.warn);
  assert.ok(LEVELS.warn < LEVELS.info);
  assert.ok(LEVELS.info < LEVELS.debug);
});

test('JSON mode writes one parseable object per line with ts, level, msg, bindings and meta', () => {
  const { lines, sink } = capture();
  const log = createLogger({ level: 'debug', json: true, sink }).child({ service: 'test' });

  log.info('hello', { userId: 'u1', n: 3 });
  assert.equal(lines.length, 1);
  assert.equal(lines[0].level, 'info');

  const entry = JSON.parse(lines[0].line);
  assert.equal(entry.level, 'info');
  assert.equal(entry.msg, 'hello');
  assert.equal(entry.service, 'test');
  assert.equal(entry.userId, 'u1');
  assert.equal(entry.n, 3);
  assert.ok(!Number.isNaN(Date.parse(entry.ts)), 'ts must be an ISO date');
});

test('text mode is human-readable and includes bindings and meta', () => {
  const { lines, sink } = capture();
  const log = createLogger({ level: 'info', json: false, sink }).child({ requestId: 'req-1' });

  log.warn('request failed', { status: 400, message: 'two words' });
  assert.equal(lines.length, 1);
  assert.equal(lines[0].level, 'warn');
  const line = lines[0].line;
  assert.match(line, /\[warn\]/);
  assert.match(line, /requestId=req-1/);
  assert.match(line, /request failed/);
  assert.match(line, /status=400/);
  assert.match(line, /message="two words"/);
});

test('messages below the configured level are dropped', () => {
  const { lines, sink } = capture();
  const log = createLogger({ level: 'warn', json: true, sink });

  log.debug('d');
  log.info('i');
  assert.equal(lines.length, 0);

  log.warn('w');
  log.error('e');
  assert.deepEqual(
    lines.map((l) => l.level),
    ['warn', 'error']
  );
});

test('level "silent" disables all output', () => {
  const { lines, sink } = capture();
  const log = createLogger({ level: 'silent', json: true, sink });
  log.error('e');
  log.warn('w');
  log.info('i');
  log.debug('d');
  assert.equal(lines.length, 0);
});

test('invalid configured level falls back to info', () => {
  const { lines, sink } = capture();
  const log = createLogger({ level: 'verbose', json: true, sink });

  log.debug('hidden');
  log.info('shown');
  assert.equal(lines.length, 1);
  assert.equal(lines[0].level, 'info');
});

test('child loggers inherit parent bindings and can add their own', () => {
  const { lines, sink } = capture();
  const root = createLogger({ level: 'info', json: true, sink }).child({ app: 'kt' });
  const child = root.child({ requestId: 'abc' });

  child.info('inner');
  root.info('outer');

  const inner = JSON.parse(lines[0].line);
  const outer = JSON.parse(lines[1].line);
  assert.equal(inner.app, 'kt');
  assert.equal(inner.requestId, 'abc');
  assert.equal(outer.app, 'kt');
  assert.equal(outer.requestId, undefined);
});

test('Error instances in meta are serialized with name, message and stack', () => {
  const { lines, sink } = capture();
  const log = createLogger({ level: 'error', json: true, sink });

  log.error('boom', { err: new TypeError('bad value') });
  const entry = JSON.parse(lines[0].line);
  assert.equal(entry.err.name, 'TypeError');
  assert.equal(entry.err.message, 'bad value');
  assert.equal(typeof entry.err.stack, 'string');
});

test('circular metadata does not throw', () => {
  const { lines, sink } = capture();
  const log = createLogger({ level: 'info', json: true, sink });
  const meta = { name: 'loop' };
  meta.self = meta;

  assert.doesNotThrow(() => log.info('circular', meta));
  assert.equal(lines.length, 1);
  // Fallback line is still valid JSON
  const entry = JSON.parse(lines[0].line);
  assert.equal(entry.msg, 'unserializable log entry');
});

test('NODE_ENV=production switches default output to JSON; LOG_LEVEL controls default threshold', () => {
  const prevEnv = process.env.NODE_ENV;
  const prevLevel = process.env.LOG_LEVEL;
  try {
    delete process.env.NODE_ENV;
    process.env.LOG_LEVEL = 'error';
    const first = capture();
    const prod = createLogger({ sink: first.sink });
    prod.warn('skipped');
    prod.error('shown');
    assert.equal(first.lines.length, 1);
    assert.equal(first.lines[0].level, 'error');
    assert.match(first.lines[0].line, /\[error\] shown/, 'non-production output stays human-readable');

    process.env.NODE_ENV = 'production';
    process.env.LOG_LEVEL = 'info';
    const second = capture();
    const prodLog = createLogger({ sink: second.sink });
    prodLog.info('json by default');
    const entry = JSON.parse(second.lines[0].line);
    assert.equal(entry.msg, 'json by default');
  } finally {
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
    if (prevLevel === undefined) delete process.env.LOG_LEVEL;
    else process.env.LOG_LEVEL = prevLevel;
  }
});
