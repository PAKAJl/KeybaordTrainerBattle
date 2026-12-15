require('dotenv').config();

const os = require('os');
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const { connectDB } = require('./database/config');
const RoundManager = require('./rounds');
const { ensureSeedData } = require('../database/seedData');
const { logger } = require('./lib/logger');
const { verifyUserToken } = require('./middleware/auth');
const { requestLogger } = require('./middleware/requestLogger');
const { errorHandler, notFoundHandler } = require('./middleware/errors');
const { parseTypeEvent } = require('./validation/socket');

const textsRouter = require('./routes/texts');
const usersRouter = require('./routes/users');
const adminRouter = require('./routes/admin');
const adminTextsRouter = require('./routes/adminTexts');
const resultsRouter = require('./routes/results');
const createRoundsRouter = require('./routes/rounds');

const DEFAULT_PORT = 3000;
const HOST = '0.0.0.0';

// Best-effort LAN IP for log hints. In Docker this is the container IP, so
// NETWORK_IP from .env takes priority there.
function detectLanIp() {
  const nets = os.networkInterfaces();
  const candidates = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        candidates.push({ name, address: net.address });
      }
    }
  }
  const preferred =
    candidates.find((c) => c.name.startsWith('en') && /^192\.168\./.test(c.address)) ||
    candidates.find((c) => c.name.startsWith('en')) ||
    candidates.find((c) => /^192\.168\./.test(c.address)) ||
    candidates[0];
  return preferred ? preferred.address : 'localhost';
}

// Builds the Express + Socket.IO application without listening.
// Options (all optional) override env-based defaults — used by tests.
function createServer(options = {}) {
  const port = options.port !== undefined ? options.port : Number(process.env.PORT) || DEFAULT_PORT;
  const host = options.host || HOST;
  const dbUri = options.dbUri !== undefined ? options.dbUri : process.env.DB_URI;
  const autoSeed = options.autoSeed !== undefined ? options.autoSeed : process.env.AUTO_SEED === 'true';
  const withDemoUser =
    options.withDemoUser !== undefined ? options.withDemoUser : process.env.SEED_DEMO_USER === 'true';
  const lanIp = options.lanIp || process.env.NETWORK_IP || detectLanIp();
  const quiet = Boolean(options.quiet);

  const app = express();
  const server = http.createServer(app);
  // Allow cross-origin clients (e.g. frontend opened from another host/port).
  const io = new Server(server, { cors: { origin: true, methods: ['GET', 'POST'] } });

  // CORS for the REST API (reflects the request origin; JWT is sent via header, not cookies)
  app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', req.headers.origin || '*');
    res.header('Vary', 'Origin');
    res.header('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.header('Access-Control-Expose-Headers', 'X-Request-Id');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  // Request logging + requestId (must run before body parsing so bad JSON is logged too)
  app.use(requestLogger);
  app.use(express.json());

  // Static interfaces
  app.use('/admin', express.static(path.join(__dirname, '..', 'admin')));
  app.use('/user', express.static(path.join(__dirname, '..', 'user')));
  app.use('/public', express.static(path.join(__dirname, '..', 'public')));
  // Socket.IO client served locally (no CDN — works on Wi-Fi without internet)
  app.use(
    '/vendor',
    express.static(path.join(__dirname, '..', 'node_modules', 'socket.io', 'client-dist'))
  );

  // API
  const roundManager = new RoundManager(io);
  app.set('io', io);
  app.use('/api/texts', textsRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/admin/texts', adminTextsRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/results', resultsRouter);
  app.use('/api/rounds', createRoundsRouter(roundManager));

  app.get('/', (req, res) => {
    res.redirect('/user/');
  });

  // Unknown API routes → JSON 404; all errors → unified JSON response
  app.use('/api', notFoundHandler);
  app.use(errorHandler);

  // Realtime: authenticated students send batches of correct keystrokes (boss damage).
  // Admin dashboards connect without a token and stay read-only observers.
  io.use((socket, next) => {
    const token = socket.handshake && socket.handshake.auth ? socket.handshake.auth.token : undefined;
    const user = verifyUserToken(token);
    if (user) socket.data.user = user;
    next();
  });

  io.on('connection', (socket) => {
    // Late joiners get the current session state immediately
    socket.emit('round:state', roundManager.current());

    socket.on('type', (payload) => {
      const parsed = parseTypeEvent(payload);
      if (!parsed.success) {
        logger.debug('socket type event rejected', {
          socketId: socket.id,
          issues: parsed.error.issues.map((i) => `${i.path.join('.') || 'payload'}: ${i.message}`)
        });
        return;
      }
      const user = socket.data.user;
      if (!user) {
        logger.debug('socket type event without user token', { socketId: socket.id });
        return;
      }
      // Identity comes from the verified token; userId/alias from the payload are ignored.
      roundManager.addHit({
        userId: user.userId,
        alias: user.alias,
        chars: parsed.data.chars,
        cpm: parsed.data.cpm,
        accuracy: parsed.data.accuracy,
        streak: parsed.data.streak
      });
    });
  });

  async function start() {
    const connected = await connectDB(dbUri);
    if (connected && autoSeed) {
      try {
        await ensureSeedData({ withDemoUser });
      } catch (err) {
        logger.error('auto-seed failed', { err });
      }
    }

    await new Promise((resolve, reject) => {
      const onError = (err) => reject(err);
      server.once('error', onError);
      server.listen(port, host, () => {
        server.removeListener('error', onError);
        resolve();
      });
    });

    const actualPort = server.address().port;
    if (!quiet) {
      // Human-facing startup banner (kept as plain text even in JSON log mode).
      const addressNote = process.env.NETWORK_IP
        ? '  (address from NETWORK_IP — use the current Wi-Fi IP)'
        : '  (auto-detected LAN IP)';
      const banner = [
        '--------------------------------------------',
        '  Keyboard Trainer server running',
        `  Local:   http://localhost:${actualPort}/user`,
        `  Network: http://${lanIp}:${actualPort}/user`,
        `  Admin:   http://${lanIp}:${actualPort}/admin`,
        addressNote,
        '--------------------------------------------'
      ].join('\n');
      process.stdout.write(`${banner}\n`);
    }

    return server.address();
  }

  // Closes Socket.IO and the HTTP server (used by tests and graceful shutdown).
  function stop() {
    return new Promise((resolve) => {
      io.close(() => resolve());
    });
  }

  return { app, server, io, roundManager, start, stop };
}

if (require.main === module) {
  const instance = createServer();
  instance.start().catch((err) => {
    logger.error('server failed to start', { err });
    process.exit(1);
  });
}

module.exports = { createServer, detectLanIp };
