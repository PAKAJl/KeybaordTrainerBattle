// Progress storage: MongoDB implementation and in-memory fallback
// (used when DB_URI is not set and in unit tests).
const mongoose = require('mongoose');
const Result = require('../models/Result');
const UserAchievement = require('../models/UserAchievement');
const UserQuest = require('../models/UserQuest');
const User = require('../models/User');
const { isConnected } = require('../database/config');

function createMemoryProgressRepo() {
  let seq = 0;
  const results = [];
  const achievements = new Map(); // `${userId}|${achievementId}` -> record
  const quests = new Map(); // `${userId}|${questId}` -> record
  const userStats = new Map(); // userId -> stats

  return {
    async saveResult(data) {
      seq += 1;
      const createdAt = data.createdAt instanceof Date ? data.createdAt : new Date(data.createdAt || Date.now());
      const doc = { ...data, _id: `mem-res-${seq}`, createdAt };
      results.push(doc);
      return { ...doc };
    },

    async listResults(userId, { limit = 50, before } = {}) {
      const beforeTime = before ? new Date(before).getTime() : null;
      return results
        .filter((r) => r.userId === userId && (beforeTime === null || new Date(r.createdAt).getTime() < beforeTime))
        .slice()
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() || b._id.localeCompare(a._id))
        .slice(0, limit)
        .map((r) => ({ ...r }));
    },

    async getAchievements(userId) {
      return [...achievements.values()]
        .filter((a) => a.userId === userId)
        .sort((a, b) => new Date(a.unlockedAt) - new Date(b.unlockedAt))
        .map((a) => ({ achievementId: a.achievementId, unlockedAt: a.unlockedAt }));
    },

    async unlockAchievement(userId, achievementId, when = new Date()) {
      const key = `${userId}|${achievementId}`;
      if (!achievements.has(key)) {
        achievements.set(key, { userId, achievementId, unlockedAt: when });
      }
      const record = achievements.get(key);
      return { achievementId: record.achievementId, unlockedAt: record.unlockedAt };
    },

    async getQuests(userId) {
      return [...quests.values()]
        .filter((q) => q.userId === userId)
        .sort((a, b) => new Date(a.completedAt) - new Date(b.completedAt))
        .map((q) => ({ questId: q.questId, completedAt: q.completedAt }));
    },

    async completeQuest(userId, questId, when = new Date()) {
      const key = `${userId}|${questId}`;
      if (!quests.has(key)) {
        quests.set(key, { userId, questId, completedAt: when });
      }
      const record = quests.get(key);
      return { questId: record.questId, completedAt: record.completedAt };
    },

    async getUserStats(userId) {
      return { ...(userStats.get(userId) || {}) };
    },

    async updateUserStats(userId, stats) {
      userStats.set(userId, { ...stats });
      return { ...stats };
    }
  };
}

function createMongoProgressRepo() {
  return {
    async saveResult(data) {
      const doc = await Result.create(data);
      return doc.toObject();
    },

    async listResults(userId, { limit = 50, before } = {}) {
      const query = { userId };
      if (before) {
        const beforeDate = new Date(before);
        if (!Number.isNaN(beforeDate.getTime())) query.createdAt = { $lt: beforeDate };
      }
      return Result.find(query)
        .sort({ createdAt: -1, _id: -1 })
        .limit(limit)
        .lean();
    },

    async getAchievements(userId) {
      const docs = await UserAchievement.find({ userId }).sort({ unlockedAt: 1 }).lean();
      return docs.map((d) => ({ achievementId: d.achievementId, unlockedAt: d.unlockedAt }));
    },

    async unlockAchievement(userId, achievementId, when = new Date()) {
      try {
        const doc = await UserAchievement.findOneAndUpdate(
          { userId, achievementId },
          { $setOnInsert: { unlockedAt: when } },
          { upsert: true, new: true }
        ).lean();
        return { achievementId: doc.achievementId, unlockedAt: doc.unlockedAt };
      } catch (err) {
        if (err && err.code === 11000) {
          const existing = await UserAchievement.findOne({ userId, achievementId }).lean();
          if (existing) return { achievementId: existing.achievementId, unlockedAt: existing.unlockedAt };
        }
        throw err;
      }
    },

    async getQuests(userId) {
      const docs = await UserQuest.find({ userId }).sort({ completedAt: 1 }).lean();
      return docs.map((d) => ({ questId: d.questId, completedAt: d.completedAt }));
    },

    async completeQuest(userId, questId, when = new Date()) {
      try {
        const doc = await UserQuest.findOneAndUpdate(
          { userId, questId },
          { $setOnInsert: { completedAt: when } },
          { upsert: true, new: true }
        ).lean();
        return { questId: doc.questId, completedAt: doc.completedAt };
      } catch (err) {
        if (err && err.code === 11000) {
          const existing = await UserQuest.findOne({ userId, questId }).lean();
          if (existing) return { questId: existing.questId, completedAt: existing.completedAt };
        }
        throw err;
      }
    },

    async getUserStats(userId) {
      if (!mongoose.isValidObjectId(userId)) return {};
      const user = await User.findById(userId).lean();
      return user && user.stats ? user.stats : {};
    },

    async updateUserStats(userId, stats) {
      if (mongoose.isValidObjectId(userId)) {
        await User.updateOne({ _id: userId }, { $set: { stats } });
      }
      return stats;
    }
  };
}

const memoryRepo = createMemoryProgressRepo();
const mongoRepo = createMongoProgressRepo();

function activeRepo() {
  return isConnected() ? mongoRepo : memoryRepo;
}

module.exports = {
  createMemoryProgressRepo,
  createMongoProgressRepo,
  saveResult: (data) => activeRepo().saveResult(data),
  listResults: (userId, options) => activeRepo().listResults(userId, options),
  getAchievements: (userId) => activeRepo().getAchievements(userId),
  unlockAchievement: (userId, achievementId, when) => activeRepo().unlockAchievement(userId, achievementId, when),
  getQuests: (userId) => activeRepo().getQuests(userId),
  completeQuest: (userId, questId, when) => activeRepo().completeQuest(userId, questId, when),
  getUserStats: (userId) => activeRepo().getUserStats(userId),
  updateUserStats: (userId, stats) => activeRepo().updateUserStats(userId, stats)
};
