const { logger: defaultLogger } = require('../lib/logger');

// Error with an HTTP status and a machine-readable code.
// `message` of AppError is considered safe to show to the client.
class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

// Wraps an async route handler so rejected promises reach the error middleware.
function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function notFoundHandler(req, res, next) {
  next(new AppError(404, 'not_found', 'Route not found'));
}

function normalizeError(err) {
  if (err instanceof AppError) {
    return { status: err.status, code: err.code, message: err.message, details: err.details };
  }

  // body-parser errors (invalid JSON, payload too large, ...)
  if (err && err.type === 'entity.parse.failed') {
    return { status: 400, code: 'invalid_json', message: 'Invalid JSON body' };
  }
  if (err && err.type === 'entity.too.large') {
    return { status: 413, code: 'payload_too_large', message: 'Request body is too large' };
  }

  // Other HTTP-aware errors (e.g. from libraries) keep their 4xx status only.
  const status = Number(err && (err.status || err.statusCode));
  if (Number.isInteger(status) && status >= 400 && status < 500) {
    return { status, code: 'bad_request', message: (err && err.message) || 'Bad request' };
  }

  return { status: 500, code: 'internal_error', message: 'Internal server error' };
}

function createErrorHandler(log = defaultLogger) {
  // Express recognizes error middleware by its 4-argument signature.
  return function errorHandler(err, req, res, next) {
    if (res.headersSent) {
      return next(err);
    }

    const { status, code, message, details } = normalizeError(err);
    const logMeta = {
      requestId: req.requestId,
      method: req.method,
      path: req.originalUrl,
      status,
      code
    };

    if (status >= 500) {
      log.error('unhandled request error', { ...logMeta, err });
    } else {
      log.warn('request failed', logMeta);
    }

    const body = { error: message, code };
    if (details !== undefined) body.details = details;
    res.status(status).json(body);
  };
}

const errorHandler = createErrorHandler();

module.exports = {
  AppError,
  asyncHandler,
  notFoundHandler,
  createErrorHandler,
  errorHandler
};
