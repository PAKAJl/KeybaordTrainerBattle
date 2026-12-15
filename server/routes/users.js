const express = require('express');
const User = require('../models/User');
const { isConnected } = require('../database/config');
const { AppError, asyncHandler } = require('../middleware/errors');
const { signUserToken } = require('../middleware/auth');
const { validateBody, userLoginSchema } = require('../validation/http');

const router = express.Router();

// In-memory fallback when DB is offline (logins lost on restart)
const memoryUsers = new Map(); // `${alias}|${code}` -> { _id, alias, code }

// POST /api/users/login { alias, code } — first login registers the student
router.post(
  '/login',
  validateBody(userLoginSchema),
  asyncHandler(async (req, res) => {
    const { alias, code } = req.body;

    if (isConnected()) {
      let user = await User.findOne({ alias });
      if (user) {
        if (user.code !== code) {
          throw new AppError(401, 'invalid_code', 'Неверный код доступа');
        }
      } else {
        user = await User.create({ alias, code });
      }
      return res.json({ userId: String(user._id), alias: user.alias, token: signUserToken(user) });
    }

    const key = `${alias}|${code}`;
    let user = memoryUsers.get(key);
    if (!user) {
      const aliasTaken = [...memoryUsers.values()].some((u) => u.alias === alias);
      if (aliasTaken) {
        throw new AppError(401, 'invalid_code', 'Неверный код доступа');
      }
      user = { _id: `mem-${memoryUsers.size + 1}`, alias, code };
      memoryUsers.set(key, user);
    }
    res.json({ userId: user._id, alias: user.alias, token: signUserToken(user) });
  })
);

module.exports = router;
