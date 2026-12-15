const express = require('express');
const { verifyAdmin } = require('../middleware/auth');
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
  router.post('/start', verifyAdmin, (req, res) => {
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
      res.status(400).json({ error: err.message || 'Failed to start session' });
    }
  });

  // POST /api/rounds/finish { label, save } — finish; save=false discards session
  router.post('/finish', verifyAdmin, async (req, res) => {
    const discard = req.body && req.body.save === false;
    const label = String(req.body.label || '').trim();
    if (!discard && !label) {
      return res.status(400).json({ error: 'label (session name) is required' });
    }
    const snapshot = roundManager.finish(label || 'Без сохранения');
    if (!snapshot) {
      return res.status(400).json({ error: 'No active session to finish' });
    }
    if (discard) {
      return res.json({ ok: true, saved: null, discarded: true });
    }
    try {
      const saved = await roundService.saveRound(snapshot);
      res.json({ ok: true, saved });
    } catch (err) {
      console.error('[rounds] save failed:', err.message);
      res.status(500).json({ error: 'Failed to save session' });
    }
  });

  // GET /api/rounds/current — current session state
  router.get('/current', (req, res) => {
    res.json(roundManager.current());
  });

  // GET /api/rounds/archive — list of saved sessions, newest first (admin)
  router.get('/archive', verifyAdmin, async (req, res) => {
    try {
      res.json(await roundService.listArchive());
    } catch (err) {
      console.error('[rounds] archive failed:', err.message);
      res.status(500).json({ error: 'Failed to load archive' });
    }
  });

  return router;
}

module.exports = createRoundsRouter;
