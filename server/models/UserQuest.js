const mongoose = require('mongoose');

// A completed account quest (one document per user + quest).
const userQuestSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true },
    questId: { type: String, required: true },
    completedAt: { type: Date, default: Date.now }
  },
  { versionKey: false }
);

userQuestSchema.index({ userId: 1, questId: 1 }, { unique: true });

module.exports = mongoose.model('UserQuest', userQuestSchema);
