const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    alias: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true },
    createdAt: { type: Date, default: Date.now },
    // Per-student progress aggregates (see progressService)
    stats: {
      attempts: { type: Number, default: 0 },
      totalChars: { type: Number, default: 0 },
      bestCpm: { type: Number, default: 0 },
      bestCombo: { type: Number, default: 0 },
      streakDays: { type: Number, default: 0 },
      lastPracticeDate: { type: String, default: '' } // YYYY-MM-DD (server local date)
    }
  },
  { versionKey: false }
);

userSchema.index({ alias: 1, code: 1 }, { unique: true });

module.exports = mongoose.model('User', userSchema);
