const express = require('express');
const { verifyAdmin } = require('../middleware/auth');
const { AppError, asyncHandler } = require('../middleware/errors');
const { validateBody, roundFinishSchema, roundStartSchema } = require('../validation/http');
const roundService = require('../services/roundService');
const RoundManager = require('../rounds');

// roundManager is injected from app.js
function createRoundsRouter(roundManager) {
  const router = express.Router();

  // GET /api/rounds/bosses — available boss images from public/bosses (admin)
  router.get('/bosses', verifyAdmin, (req, res) => {
    res.json(RoundManager.listBossImages());
  });

  // POST /api/rounds/start { boss? } — begin a new session (admin).
  // Without `boss` starts a classic session (chars/speed only); with `boss` — a boss battle.
  router.post(
    '/start',
    verifyAdmin,
    validateBody(roundStartSchema),
    asyncHandler(async (req, res) => {
      res.json(roundManager.start(req.body.boss));
    })
  );

  // POST /api/rounds/finish { label } — finish + autosave snapshot (admin)
  router.post(
    '/finish',
    verifyAdmin,
    validateBody(roundFinishSchema),
    asyncHandler(async (req, res) => {
      const snapshot = roundManager.finish(req.body.label);
      if (!snapshot) {
        throw new AppError(400, 'no_active_round', 'No active session to finish');
      }
      const saved = await roundService.saveRound(snapshot);
      res.json({ ok: true, saved });
    })
  );

  // GET /api/rounds/current — current session state
  router.get('/current', (req, res) => {
    res.json(roundManager.current());
  });

  // GET /api/rounds/archive — list of saved sessions, newest first (admin)
  router.get(
    '/archive',
    verifyAdmin,
    asyncHandler(async (req, res) => {
      res.json(await roundService.listArchive());
    })
  );

  return router;
}

module.exports = createRoundsRouter;
