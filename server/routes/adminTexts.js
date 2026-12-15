const express = require('express');
const mongoose = require('mongoose');
const Text = require('../models/Text');
const { isConnected } = require('../database/config');
const { verifyAdmin } = require('../middleware/auth');
const { AppError, asyncHandler } = require('../middleware/errors');
const { validateBody, textSchema } = require('../validation/http');

const router = express.Router();
router.use(verifyAdmin);

function requireDb(req, res, next) {
  if (!isConnected()) {
    return next(new AppError(503, 'db_unavailable', 'База данных недоступна — тексты нельзя редактировать'));
  }
  next();
}

function requireValidTextId(req, res, next) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return next(new AppError(400, 'invalid_id', 'Некорректный id'));
  }
  next();
}

// Notify connected clients that the text list changed
function notifyTextsChanged(req) {
  const io = req.app.get('io');
  if (io) io.emit('texts:changed');
}

// GET /api/admin/texts — list all texts
router.get(
  '/',
  requireDb,
  asyncHandler(async (req, res) => {
    const texts = await Text.find().sort({ lang: 1, level: 1, title: 1 }).lean();
    res.json(texts);
  })
);

// POST /api/admin/texts — create
router.post(
  '/',
  requireDb,
  validateBody(textSchema),
  asyncHandler(async (req, res) => {
    const data = req.body;
    const existing = await Text.findOne({ title: data.title });
    if (existing) {
      throw new AppError(409, 'text_title_taken', 'Текст с таким заголовком уже существует');
    }
    const created = await Text.create(data);
    notifyTextsChanged(req);
    res.status(201).json(created);
  })
);

// PUT /api/admin/texts/:id — update
router.put(
  '/:id',
  requireDb,
  requireValidTextId,
  validateBody(textSchema),
  asyncHandler(async (req, res) => {
    const data = req.body;
    const duplicate = await Text.findOne({ title: data.title, _id: { $ne: req.params.id } });
    if (duplicate) {
      throw new AppError(409, 'text_title_taken', 'Текст с таким заголовком уже существует');
    }
    const updated = await Text.findByIdAndUpdate(req.params.id, { $set: data }, { new: true });
    if (!updated) {
      throw new AppError(404, 'text_not_found', 'Текст не найден');
    }
    notifyTextsChanged(req);
    res.json(updated);
  })
);

// DELETE /api/admin/texts/:id — delete
router.delete(
  '/:id',
  requireDb,
  requireValidTextId,
  asyncHandler(async (req, res) => {
    const removed = await Text.findByIdAndDelete(req.params.id);
    if (!removed) {
      throw new AppError(404, 'text_not_found', 'Текст не найден');
    }
    notifyTextsChanged(req);
    res.json({ ok: true, removed: String(removed._id) });
  })
);

module.exports = router;
