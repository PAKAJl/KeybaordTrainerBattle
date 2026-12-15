const mongoose = require('mongoose');

// One finished training attempt (stored for per-student progress).
const resultSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true },
    textId: { type: String, default: '' },
    roundId: { type: String, default: '' },
    cpm: { type: Number, default: 0 },
    accuracy: { type: Number, default: 0 },
    typedChars: { type: Number, default: 0 },
    errors: { type: Number, default: 0 },
    duration: { type: Number, default: 0 },
    maxCombo: { type: Number, default: 0 },
    completed: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now }
  },
  { versionKey: false }
);

resultSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('Result', resultSchema);
