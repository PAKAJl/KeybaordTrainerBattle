const express = require('express');
const progressService = require('../services/progressService');
const { validateBody, validateQuery, resultSchema, resultsQuerySchema } = require('../validation/http');

const router = express.Router();

// Placeholder for the future per-student progress feature.
// Enabled later by implementing services/progressService.js.
router.get('/', validateQuery(resultsQuerySchema), async (req, res) => {
  const history = await progressService.getHistory(req.validatedQuery.userId);
  res.json({ supported: false, history });
});

// POST /api/results — attempt finished; stored only when the future
// progress feature is enabled in progressService.
router.post('/', validateBody(resultSchema), async (req, res) => {
  const { userId, textId, cpm, accuracy, typedChars, errors, duration } = req.body;
  await progressService.recordAttempt({
    userId,
    textId,
    cpm,
    accuracy,
    typedChars,
    errors,
    duration
  });
  res.json({ ok: true, stored: false });
});

module.exports = router;
