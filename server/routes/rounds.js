const express = require('express');
const { verifyAdmin } = require('../middleware/auth');
const { AppError, asyncHandler } = require('../middleware/errors');
const { validateBody, roundFinishSchema } = require('../validation/http');
const roundService = require('../services/roundService');
const RoundManager = require('../rounds');

// roundManager is injected from app.js
function createRoundsRouter(roundManager) {
  const router = express.Router();

  // GET /api/rounds/bosses — available boss images from public/bosses
  router.get('/bosses', verifyAdmin, (req, res) => {
    res.json(RoundManager.listBossImages());
  });

  // POST /api/rounds/start — begin a new boss battle session (admin)
  router.post('/start', verifyAdmin, (req, res, next) => {
    try {
      const boss = req.body && typeof req.body === 'object' ? req.body.boss || req.body : {};
      const state = roundManager.start({
        name: boss.name,
        image: boss.image,
        maxHp: boss.maxHp,
        regen: boss.regen
      });
      res.json(state);
    } catch (err) {
      next(new AppError(400, 'round_start_failed', err.message || 'Failed to start session'));
    }
  });

  // POST /api/rounds/finish { label, save } — finish; save=false discards session
  router.post(
    '/finish',
    verifyAdmin,
    validateBody(roundFinishSchema),
    asyncHandler(async (req, res) => {
      const discard = req.body.save === false;
      const label = req.body.label || '';
      const snapshot = roundManager.finish(label || 'Без сохранения');
      if (!snapshot) {
        throw new AppError(400, 'no_active_round', 'No active session to finish');
      }
      if (discard) {
        return res.json({ ok: true, saved: null, discarded: true });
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
