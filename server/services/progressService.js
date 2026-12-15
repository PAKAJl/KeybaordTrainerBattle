// Per-student progress: stores attempts, updates aggregate stats (streak, bests)
// and unlocks achievements. Works with any repository (Mongo or in-memory).
const progressRepo = require('../repositories/progressRepo');
const { evaluateAchievements } = require('./achievements');

const DEFAULT_STATS = Object.freeze({
  attempts: 0,
  totalChars: 0,
  bestCpm: 0,
  bestCombo: 0,
  streakDays: 0,
  lastPracticeDate: ''
});

function normalizeStats(stats) {
  const src = stats || {};
  return {
    attempts: Number(src.attempts) || 0,
    totalChars: Number(src.totalChars) || 0,
    bestCpm: Number(src.bestCpm) || 0,
    bestCombo: Number(src.bestCombo) || 0,
    streakDays: Number(src.streakDays) || 0,
    lastPracticeDate: typeof src.lastPracticeDate === 'string' ? src.lastPracticeDate : ''
  };
}

// Local calendar date as YYYY-MM-DD (server timezone).
function dateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function createProgressService(repo, { now = () => new Date() } = {}) {
  async function recordAttempt(input) {
    const nowDate = now();
    const attempt = {
      userId: String(input.userId),
      textId: String(input.textId || ''),
      roundId: String(input.roundId || ''),
      cpm: Math.max(0, Math.round(Number(input.cpm) || 0)),
      accuracy: Math.max(0, Math.round(Number(input.accuracy) || 0)),
      typedChars: Math.max(0, Math.round(Number(input.typedChars) || 0)),
      errors: Math.max(0, Math.round(Number(input.errors) || 0)),
      duration: Math.max(0, Math.round(Number(input.duration) || 0)),
      maxCombo: Math.max(0, Math.round(Number(input.maxCombo) || 0)),
      completed: Boolean(input.completed)
    };

    const result = await repo.saveResult({ ...attempt, createdAt: nowDate });

    const previous = normalizeStats(await repo.getUserStats(attempt.userId));
    const today = dateString(nowDate);
    const yesterdayDate = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() - 1);
    const yesterday = dateString(yesterdayDate);

    let streakDays;
    if (previous.lastPracticeDate === today) {
      streakDays = previous.streakDays || 1;
    } else if (previous.lastPracticeDate === yesterday) {
      streakDays = previous.streakDays + 1;
    } else {
      streakDays = 1;
    }

    const stats = {
      attempts: previous.attempts + 1,
      totalChars: previous.totalChars + attempt.typedChars,
      bestCpm: Math.max(previous.bestCpm, attempt.cpm),
      bestCombo: Math.max(previous.bestCombo, attempt.maxCombo),
      streakDays,
      lastPracticeDate: today
    };
    await repo.updateUserStats(attempt.userId, stats);

    const alreadyUnlocked = await repo.getAchievements(attempt.userId);
    const newlyUnlocked = evaluateAchievements({ attempt, stats, alreadyUnlocked });

    const unlocked = [];
    for (const achievementId of newlyUnlocked) {
      const record = await repo.unlockAchievement(attempt.userId, achievementId, nowDate);
      unlocked.push({ id: achievementId, unlockedAt: record.unlockedAt });
    }

    const achievements = (await repo.getAchievements(attempt.userId)).map((item) => ({
      id: item.achievementId,
      unlockedAt: item.unlockedAt
    }));

    return { result, unlocked, achievements, stats };
  }

  async function getHistory(userId, { limit = 50, before } = {}) {
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const items = await repo.listResults(String(userId), { limit: safeLimit + 1, before });
    const hasMore = items.length > safeLimit;
    return { items: hasMore ? items.slice(0, safeLimit) : items, hasMore };
  }

  async function getSummary(userId) {
    const stats = normalizeStats(await repo.getUserStats(String(userId)));
    const achievements = (await repo.getAchievements(String(userId))).map((item) => ({
      id: item.achievementId,
      unlockedAt: item.unlockedAt
    }));
    return { stats, achievements };
  }

  return { recordAttempt, getHistory, getSummary };
}

const progressService = createProgressService(progressRepo);

module.exports = { createProgressService, normalizeStats, DEFAULT_STATS, progressService };
