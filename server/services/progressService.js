// Per-student progress: stores attempts, updates aggregate stats (streak, bests,
// lifetime totals), unlocks achievements, completes quests and grants buffs.
// Works with any repository (Mongo or in-memory).
const progressRepo = require('../repositories/progressRepo');
const { evaluateAchievements } = require('./achievements');
const {
  buildQuestState,
  evaluateQuests,
  getBuffs,
  getQuestReward
} = require('./quests');

const DEFAULT_STATS = Object.freeze({
  attempts: 0,
  totalChars: 0,
  bestCpm: 0,
  bestCombo: 0,
  streakDays: 0,
  lastPracticeDate: '',
  totalErrors: 0,
  totalDuration: 0,
  completedAttempts: 0,
  accuracySum: 0,
  cpmSum: 0,
  bestCompletedAccuracy: 0
});

function normalizeStats(stats) {
  const src = stats || {};
  return {
    attempts: Number(src.attempts) || 0,
    totalChars: Number(src.totalChars) || 0,
    bestCpm: Number(src.bestCpm) || 0,
    bestCombo: Number(src.bestCombo) || 0,
    streakDays: Number(src.streakDays) || 0,
    lastPracticeDate: typeof src.lastPracticeDate === 'string' ? src.lastPracticeDate : '',
    totalErrors: Number(src.totalErrors) || 0,
    totalDuration: Number(src.totalDuration) || 0,
    completedAttempts: Number(src.completedAttempts) || 0,
    accuracySum: Number(src.accuracySum) || 0,
    cpmSum: Number(src.cpmSum) || 0,
    bestCompletedAccuracy: Number(src.bestCompletedAccuracy) || 0
  };
}

// Local calendar date as YYYY-MM-DD (server timezone).
function dateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function mapAchievements(records) {
  return (records || []).map((item) => ({
    id: item.achievementId,
    unlockedAt: item.unlockedAt
  }));
}

function mapSessionResult(item) {
  return {
    id: String(item._id || ''),
    textId: item.textId || '',
    roundId: item.roundId || '',
    cpm: Number(item.cpm) || 0,
    accuracy: Number(item.accuracy) || 0,
    typedChars: Number(item.typedChars) || 0,
    errors: Number(item.errors) || 0,
    duration: Number(item.duration) || 0,
    maxCombo: Number(item.maxCombo) || 0,
    completed: Boolean(item.completed),
    createdAt: item.createdAt
  };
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
      lastPracticeDate: today,
      totalErrors: previous.totalErrors + attempt.errors,
      totalDuration: previous.totalDuration + attempt.duration,
      completedAttempts: previous.completedAttempts + (attempt.completed ? 1 : 0),
      accuracySum: previous.accuracySum + attempt.accuracy,
      cpmSum: previous.cpmSum + attempt.cpm,
      bestCompletedAccuracy: attempt.completed
        ? Math.max(previous.bestCompletedAccuracy, attempt.accuracy)
        : previous.bestCompletedAccuracy
    };
    await repo.updateUserStats(attempt.userId, stats);

    const achievementRecords = await repo.getAchievements(attempt.userId);
    const alreadyUnlockedIds = new Set(achievementRecords.map((item) => item.achievementId));
    const ruleUnlocked = evaluateAchievements({
      attempt,
      stats,
      alreadyUnlocked: achievementRecords
    });

    // Quests are evaluated against lifetime stats; completing one immediately
    // unlocks its reward achievement and permanently activates its buff.
    const questRecordsBefore = await repo.getQuests(attempt.userId);
    const { newlyCompleted } = evaluateQuests(stats, questRecordsBefore);
    const newlyCompletedQuests = [];
    for (const quest of newlyCompleted) {
      const record = await repo.completeQuest(attempt.userId, quest.id, nowDate);
      newlyCompletedQuests.push({
        ...getQuestReward(quest.id),
        completedAt: record.completedAt
      });
    }
    const questRewardIds = newlyCompleted
      .map((quest) => quest.reward && quest.reward.achievementId)
      .filter((id) => id && !alreadyUnlockedIds.has(id));

    const newIds = [...new Set([...ruleUnlocked, ...questRewardIds])];
    const unlocked = [];
    for (const achievementId of newIds) {
      const record = await repo.unlockAchievement(attempt.userId, achievementId, nowDate);
      unlocked.push({ id: achievementId, unlockedAt: record.unlockedAt });
    }

    const achievements = mapAchievements(await repo.getAchievements(attempt.userId));
    const questRecordsAfter = await repo.getQuests(attempt.userId);
    const quests = buildQuestState(stats, questRecordsAfter);
    const buffs = getBuffs(questRecordsAfter);

    return { result, unlocked, achievements, stats, quests, newlyCompletedQuests, buffs };
  }

  async function getHistory(userId, { limit = 50, before } = {}) {
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const items = await repo.listResults(String(userId), { limit: safeLimit + 1, before });
    const hasMore = items.length > safeLimit;
    return { items: hasMore ? items.slice(0, safeLimit) : items, hasMore };
  }

  async function getSummary(userId) {
    const stats = normalizeStats(await repo.getUserStats(String(userId)));
    const achievements = mapAchievements(await repo.getAchievements(String(userId)));
    const questRecords = await repo.getQuests(String(userId));
    const quests = buildQuestState(stats, questRecords);
    const buffs = getBuffs(questRecords);
    return { stats, achievements, quests, buffs };
  }

  // Account page payload: lifetime averages + most recent training sessions.
  async function getAccount(userId, { recentLimit = 10 } = {}) {
    const summary = await getSummary(userId);
    const limit = Math.min(Math.max(Number(recentLimit) || 10, 1), 50);
    const recent = await repo.listResults(String(userId), { limit });
    const stats = summary.stats;
    const attempts = stats.attempts;
    return {
      stats: {
        ...stats,
        avgAccuracy: attempts ? Math.round(stats.accuracySum / attempts) : 0,
        avgCpm: attempts ? Math.round(stats.cpmSum / attempts) : 0,
        totalTime: stats.totalDuration
      },
      achievements: summary.achievements,
      quests: summary.quests,
      buffs: summary.buffs,
      recentSessions: recent.map(mapSessionResult)
    };
  }

  // Small permanent modifiers derived from completed quests (used by battles).
  async function getBattleBuffs(userId) {
    const questRecords = await repo.getQuests(String(userId));
    return getBuffs(questRecords).totals;
  }

  return { recordAttempt, getHistory, getSummary, getAccount, getBattleBuffs };
}

const progressService = createProgressService(progressRepo);

module.exports = {
  createProgressService,
  normalizeStats,
  DEFAULT_STATS,
  progressService
};
