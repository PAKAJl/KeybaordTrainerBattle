const express = require('express');
const User = require('../models/User');
const { isConnected } = require('../database/config');
const { signAdminToken, verifyAdmin } = require('../middleware/auth');
const { AppError, asyncHandler } = require('../middleware/errors');
const { validateBody, adminLoginSchema } = require('../validation/http');
const roundService = require('../services/roundService');

const router = express.Router();

// POST /api/admin/login { password }
router.post('/login', validateBody(adminLoginSchema), (req, res) => {
  const password = req.body.password;
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) {
    throw new AppError(500, 'admin_password_not_set', 'ADMIN_PASSWORD is not set on the server');
  }
  if (password !== expected) {
    throw new AppError(401, 'invalid_password', 'Неверный пароль');
  }
  res.json({ token: signAdminToken() });
});

// GET /api/admin/stats — dashboard aggregates
router.get(
  '/stats',
  verifyAdmin,
  asyncHandler(async (req, res) => {
    const archive = await roundService.listArchive(1000);
    const students = isConnected() ? await User.countDocuments() : 0;

    const rounds = archive.length;
    const sum = (fn) => archive.reduce((s, r) => s + (fn(r) || 0), 0);
    const avg = (fn) => (rounds ? Math.round(sum(fn) / rounds) : 0);

    res.json({
      students,
      rounds,
      totalChars: sum((r) => r.totalChars),
      avgCpm: avg((r) => r.avgCpm ?? (r.avgWpm ? r.avgWpm * 5 : 0)),
      avgAccuracy: avg((r) => r.avgAccuracy),
      totalParticipants: sum((r) => r.participantsCount)
    });
  })
);

module.exports = router;
