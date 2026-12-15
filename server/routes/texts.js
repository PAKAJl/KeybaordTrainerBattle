const express = require('express');
const Text = require('../models/Text');
const { isConnected } = require('../database/config');
const { asyncHandler } = require('../middleware/errors');
const defaultTexts = require('../../database/defaultTexts');

const router = express.Router();

// GET /api/texts — list of training texts (DB, or built-in fallback)
router.get(
  '/',
  asyncHandler(async (req, res) => {
    if (isConnected()) {
      const texts = await Text.find().lean();
      if (texts.length) return res.json(texts);
    }
    res.json(defaultTexts.map((t, i) => ({ _id: `default-${i}`, ...t })));
  })
);

module.exports = router;
