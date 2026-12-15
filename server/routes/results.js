const express = require('express');
const { progressService } = require('../services/progressService');
const { verifyUser } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errors');
const {
  validateBody,
  validateQuery,
  resultSchema,
  historyQuerySchema
} = require('../validation/http');

const router = express.Router();

// All results endpoints require a valid student token; the student identity
// always comes from the token, never from the request body or query.
router.use(verifyUser);

// GET /api/results?limit=&before= — own attempt history, newest first
router.get(
  '/',
  validateQuery(historyQuerySchema),
  asyncHandler(async (req, res) => {
    const { limit, before } = req.validatedQuery;
    const { items, hasMore } = await progressService.getHistory(req.user.userId, { limit, before });
    res.json({ supported: true, history: items, hasMore });
  })
);

// GET /api/results/summary — aggregate stats, achievements, quests and buffs
router.get(
  '/summary',
  asyncHandler(async (req, res) => {
    res.json(await progressService.getSummary(req.user.userId));
  })
);

// GET /api/results/account — full account page payload:
// lifetime stats, recent sessions, achievements, quests and permanent buffs
router.get(
  '/account',
  asyncHandler(async (req, res) => {
    const account = await progressService.getAccount(req.user.userId, { recentLimit: 10 });
    res.json({ alias: req.user.alias, ...account });
  })
);

// POST /api/results — save a finished attempt, update stats and unlock achievements
router.post(
  '/',
  validateBody(resultSchema),
  asyncHandler(async (req, res) => {
    const attempt = { ...req.body, userId: req.user.userId };
    const { result, unlocked, achievements, stats, quests, newlyCompletedQuests, buffs } =
      await progressService.recordAttempt(attempt);
    res.json({
      ok: true,
      stored: true,
      resultId: String(result._id),
      unlocked,
      achievements,
      stats,
      quests,
      newlyCompletedQuests,
      buffs
    });
  })
);

module.exports = router;
