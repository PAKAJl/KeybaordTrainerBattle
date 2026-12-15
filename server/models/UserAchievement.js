const mongoose = require('mongoose');

// An achievement unlocked by a student (one document per user + achievement).
const userAchievementSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true },
    achievementId: { type: String, required: true },
    unlockedAt: { type: Date, default: Date.now }
  },
  { versionKey: false }
);

userAchievementSchema.index({ userId: 1, achievementId: 1 }, { unique: true });

module.exports = mongoose.model('UserAchievement', userAchievementSchema);
