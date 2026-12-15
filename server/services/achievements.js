// Server-side achievement rules (authoritative).
// UI metadata (icons, titles, tiers) lives in public/lib/achievements.mjs.
// Rules are evaluated against the finished attempt and the student's updated stats.
// `questOnly` achievements are granted by server/services/quests.js instead.

const ACHIEVEMENTS = [
  { id: 'first', tier: 'bronze', check: ({ attempt }) => attempt.typedChars >= 1 },
  { id: 'typist', tier: 'bronze', check: ({ attempt }) => attempt.typedChars >= 10 },
  { id: 'skilled', tier: 'bronze', check: ({ attempt }) => attempt.typedChars >= 100 },
  { id: 'hero', tier: 'silver', check: ({ attempt }) => attempt.typedChars >= 500 },
  { id: 'double', tier: 'bronze', check: ({ attempt }) => attempt.maxCombo >= 2 },
  { id: 'flawless', tier: 'silver', check: ({ attempt }) => attempt.maxCombo >= 10 },
  { id: 'balance', tier: 'gold', check: ({ attempt }) => attempt.maxCombo >= 25 },
  { id: 'the-end', tier: 'silver', check: ({ attempt }) => attempt.completed === true },
  { id: 'streak3', tier: 'silver', check: ({ stats }) => (Number(stats && stats.streakDays) || 0) >= 3 },

  // ---- Lifetime volume milestones ----
  {
    id: 'chars1000',
    tier: 'silver',
    check: ({ stats }) => (Number(stats && stats.totalChars) || 0) >= 1000
  },
  {
    id: 'chars5000',
    tier: 'gold',
    check: ({ stats }) => (Number(stats && stats.totalChars) || 0) >= 5000
  },
  {
    id: 'chars15000',
    tier: 'platinum',
    check: ({ stats }) => (Number(stats && stats.totalChars) || 0) >= 15000
  },

  // ---- Harder combo tiers ----
  { id: 'combo50', tier: 'gold', check: ({ attempt }) => attempt.maxCombo >= 50 },
  { id: 'combo100', tier: 'platinum', check: ({ attempt }) => attempt.maxCombo >= 100 },

  // ---- Speed tiers (need a meaningful sample so a lucky short burst doesn't count) ----
  {
    id: 'fast-fingers',
    tier: 'silver',
    check: ({ attempt }) => attempt.cpm >= 150 && attempt.typedChars >= 100
  },
  {
    id: 'turbo',
    tier: 'gold',
    check: ({ attempt }) => attempt.cpm >= 220 && attempt.typedChars >= 100
  },
  {
    id: 'lightning',
    tier: 'platinum',
    check: ({ attempt }) => attempt.cpm >= 280 && attempt.typedChars >= 100
  },

  // ---- Accuracy tiers ----
  {
    id: 'precise',
    tier: 'silver',
    check: ({ attempt }) =>
      attempt.completed === true && attempt.accuracy >= 98 && attempt.typedChars >= 50
  },
  {
    id: 'perfect',
    tier: 'gold',
    check: ({ attempt }) =>
      attempt.completed === true && attempt.accuracy >= 100 && attempt.typedChars >= 100
  },

  // ---- Long streaks ----
  {
    id: 'week-streak',
    tier: 'gold',
    check: ({ stats }) => (Number(stats && stats.streakDays) || 0) >= 7
  },
  {
    id: 'month-streak',
    tier: 'platinum',
    check: ({ stats }) => (Number(stats && stats.streakDays) || 0) >= 30
  },

  // ---- Regular practice / persistence ----
  {
    id: 'persistent',
    tier: 'silver',
    check: ({ stats }) => (Number(stats && stats.attempts) || 0) >= 10
  },
  {
    id: 'veteran',
    tier: 'gold',
    check: ({ stats }) => (Number(stats && stats.attempts) || 0) >= 50
  },
  {
    id: 'century',
    tier: 'platinum',
    check: ({ stats }) => (Number(stats && stats.attempts) || 0) >= 100
  },
  {
    id: 'finisher',
    tier: 'gold',
    check: ({ stats }) => (Number(stats && stats.completedAttempts) || 0) >= 10
  },

  // ---- Quest rewards (granted when the matching quest is completed) ----
  { id: 'quest-first-steps', tier: 'bronze', questOnly: true, check: () => false },
  { id: 'quest-combo', tier: 'silver', questOnly: true, check: () => false },
  { id: 'quest-accuracy', tier: 'silver', questOnly: true, check: () => false },
  { id: 'quest-speed', tier: 'silver', questOnly: true, check: () => false },
  { id: 'quest-marathon', tier: 'gold', questOnly: true, check: () => false },
  { id: 'quest-streak', tier: 'bronze', questOnly: true, check: () => false }
];

// Returns ids of achievements that are satisfied now but were not unlocked before.
// `alreadyUnlocked` may contain ids (strings) or objects with `achievementId`.
function evaluateAchievements({ attempt, stats, alreadyUnlocked = [] } = {}) {
  const unlocked = new Set(
    alreadyUnlocked.map((item) => (typeof item === 'string' ? item : item && item.achievementId))
  );
  const safeAttempt = attempt || {};
  const safeStats = stats || {};

  return ACHIEVEMENTS.filter(
    (achievement) =>
      !achievement.questOnly &&
      !unlocked.has(achievement.id) &&
      achievement.check({ attempt: safeAttempt, stats: safeStats })
  ).map((achievement) => achievement.id);
}

module.exports = { ACHIEVEMENTS, evaluateAchievements };
