// Minimal structured logger with no external dependencies.
// Levels: error < warn < info < debug (LOG_LEVEL, default "info"; "silent" disables output).
// In production (NODE_ENV=production) lines are JSON; otherwise human-readable text.

const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };
const DEFAULT_LEVEL = 'info';

function normalizeMeta(meta) {
  if (meta === undefined || meta === null) return undefined;
  if (typeof meta !== 'object') return { meta };
  const out = {};
  for (const [key, value] of Object.entries(meta)) {
    if (value instanceof Error) {
      out[key] = { name: value.name, message: value.message, stack: value.stack };
    } else {
      out[key] = value;
    }
  }
  return out;
}

function safeStringify(obj) {
  try {
    return JSON.stringify(obj);
  } catch {
    return JSON.stringify({ ts: new Date().toISOString(), level: 'error', msg: 'unserializable log entry' });
  }
}

function formatValue(value) {
  if (typeof value === 'string') {
    return /^[\w./:-]+$/.test(value) ? value : JSON.stringify(value);
  }
  if (value === null || typeof value !== 'object') return String(value);
  return safeStringify(value);
}

function createLogger(options = {}) {
  const configured = options.level || process.env.LOG_LEVEL || DEFAULT_LEVEL;
  const threshold =
    configured === 'silent'
      ? -1
      : LEVELS[configured] !== undefined
        ? LEVELS[configured]
        : LEVELS[DEFAULT_LEVEL];
  const json = options.json !== undefined ? options.json : process.env.NODE_ENV === 'production';
  const sink =
    options.sink ||
    ((line, level) => {
      const stream = level === 'error' ? process.stderr : process.stdout;
      stream.write(`${line}\n`);
    });

  function build(bindings) {
    function emit(level, msg, meta) {
      if (LEVELS[level] > threshold) return;

      const ts = new Date().toISOString();
      const normalized = normalizeMeta(meta);
      let line;

      if (json) {
        const entry = { ts, level, msg, ...bindings, ...(normalized || {}) };
        line = safeStringify(entry);
      } else {
        const parts = [ts, `[${level}]`];
        const bindingPairs = Object.entries(bindings);
        if (bindingPairs.length) {
          parts.push(bindingPairs.map(([k, v]) => `${k}=${formatValue(v)}`).join(' '));
        }
        parts.push(String(msg));
        const metaPairs = Object.entries(normalized || {});
        if (metaPairs.length) {
          parts.push(metaPairs.map(([k, v]) => `${k}=${formatValue(v)}`).join(' '));
        }
        line = parts.join(' ');
      }

      sink(line, level);
    }

    return {
      error: (msg, meta) => emit('error', msg, meta),
      warn: (msg, meta) => emit('warn', msg, meta),
      info: (msg, meta) => emit('info', msg, meta),
      debug: (msg, meta) => emit('debug', msg, meta),
      child(extra) {
        return build({ ...bindings, ...extra });
      }
    };
  }

  return build(options.bindings || {});
}

const logger = createLogger();

module.exports = { createLogger, logger, LEVELS };
