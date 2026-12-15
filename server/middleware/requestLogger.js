const { randomUUID } = require('crypto');
const { logger: defaultLogger } = require('../lib/logger');

const MAX_REQUEST_ID_LENGTH = 100;

function getRequestId(req) {
  const incoming = req.headers['x-request-id'];
  if (typeof incoming === 'string' && incoming.trim() && incoming.length <= MAX_REQUEST_ID_LENGTH) {
    return incoming.trim();
  }
  return randomUUID();
}

function createRequestLogger(log = defaultLogger) {
  return function requestLogger(req, res, next) {
    // Only API requests are logged — static assets would be too noisy.
    if (!req.path.startsWith('/api')) return next();

    const requestId = getRequestId(req);
    const startedAt = process.hrtime.bigint();
    req.requestId = requestId;
    req.log = log.child({ requestId });
    res.setHeader('X-Request-Id', requestId);

    res.on('finish', () => {
      const ms = Math.round((Number(process.hrtime.bigint() - startedAt) / 1e6) * 10) / 10;
      const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
      log[level]('request', {
        requestId,
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        ms
      });
    });

    next();
  };
}

const requestLogger = createRequestLogger();

module.exports = { requestLogger, createRequestLogger };
